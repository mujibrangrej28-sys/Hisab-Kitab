import { LocalStorageDB } from '../db/storage';
import { AppMode, Transaction } from '../types';
import { getBotProfile, saveBotProfile, type BotProfile } from './botProfile';
import {
  type MilkTrackerData,
  loadMilkTrackerData,
  saveMilkTrackerData,
  validateMilkTrackerData,
} from './milkTracker';
import {
  type SyncableAppState,
  loadDeletedRecords,
  saveDeletedRecords,
  loadLedgerResetAt,
  saveLedgerResetAt,
  saveLastCloudUpdatedAt,
} from './multiDeviceSync';
import {
  type MemberProfile,
  hasCustomMemberProfilesStored,
  loadMemberProfiles,
  loadBoughtForExtras,
  loadMemberProfilesUpdatedAt,
  loadDefaultPaidByMemberId,
  saveMemberProfiles,
  saveBoughtForExtras,
  saveMemberProfilesUpdatedAt,
  saveDefaultPaidByMemberId,
  sanitizeMemberProfiles,
  sanitizeBoughtForExtras,
} from './memberOptions';

export const BRIDGE_STORAGE_KEYS = {
  URL: 'hisab_drive_bridge_url',
  PIN: 'hisab_drive_bridge_pin',
  DIRTY: 'hisab_drive_dirty',
  ALLOW_EMPTY_SYNC: 'hisab_drive_allow_empty_sync',
  AUTO_BACKUP: 'hisab_drive_autobackup',
  LAST_BACKUP_AT: 'hisab_drive_last_backup_at',
  LAST_ERROR: 'hisab_drive_last_error',
  LOCAL_UPDATED_AT: 'hisab_local_updated_at',
  CUSTOM_ITEMS: 'hisab_custom_items',
} as const;

export const BRIDGE_TIMEOUT_MS = 15000;
const MAX_IMAGE_FIELD_LENGTH = 2000;

export const APPS_SCRIPT_BAD_RESPONSE_ERROR =
  'Apps Script से गलत जवाब मिला — URL और Deploy Access (Anyone) जांचें';

export type DriveUiState =
  | 'unconfigured'
  | 'syncing'
  | 'blocked_empty'
  | 'restore_available'
  | 'error'
  | 'pending'
  | 'synced';

export interface AutoBackupDecision {
  shouldSync: boolean;
  forceEmpty: boolean;
  debounceMs: number;
}

export interface DriveBridgeConfig {
  url: string;
  pin: string;
  isConfigured: boolean;
  usingBuildSecrets: boolean;
}

export interface CloudRestoreAvailable {
  entryCount: number;
  updatedAt?: string;
}

export interface DriveBridgePayload {
  schemaVersion: 1;
  updatedAt: string;
  appMode: AppMode;
  language?: 'en' | 'hi';
  showMilkTracker?: boolean;
  botProfile?: BotProfile;
  customItems?: string[];
  transactions: unknown[];
  udhaar: unknown[];
  spaces: unknown[];
  wallets: unknown[];
  recurring: unknown[];
  members?: unknown[];
  memberProfiles?: MemberProfile[];
  boughtForExtras?: string[];
  memberProfilesUpdatedAt?: string;
  defaultPaidByMemberId?: string;
  categories?: unknown[];
  milkTracker?: MilkTrackerData;
  deletedRecords?: Record<string, string>;
  ledgerResetAt?: string;
}

export type FetchFromDriveResult =
  | { status: 'ok'; data: DriveBridgePayload; updatedAt?: string }
  | { status: 'empty' }
  | { status: 'error'; error: string };

export interface DriveStatusResult {
  ok: boolean;
  exists?: boolean;
  entryCount?: number;
  updatedAt?: string;
  sizeBytes?: number;
  error?: string;
}

export interface DriveUploadResult {
  ok: boolean;
  updatedAt?: string;
  entryCount?: number;
  error?: string;
}

export interface DriveRestoreResult {
  ok: boolean;
  entryCount?: number;
  updatedAt?: string;
  data?: DriveBridgePayload;
  error?: string;
}

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

function readEnvVar(name: 'VITE_DRIVE_BRIDGE_URL' | 'VITE_DRIVE_BRIDGE_PIN'): string {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    return (env?.[name] || '').trim();
  } catch {
    return '';
  }
}

export function isValidBridgeUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getBridgeUrl(): string {
  return (readStorage(BRIDGE_STORAGE_KEYS.URL) || '').trim() || readEnvVar('VITE_DRIVE_BRIDGE_URL');
}

export function getBridgePin(): string {
  return (readStorage(BRIDGE_STORAGE_KEYS.PIN) || '').trim() || readEnvVar('VITE_DRIVE_BRIDGE_PIN');
}

export function isUsingBuildSecrets(): boolean {
  const localUrl = (readStorage(BRIDGE_STORAGE_KEYS.URL) || '').trim();
  const localPin = (readStorage(BRIDGE_STORAGE_KEYS.PIN) || '').trim();
  const envUrl = readEnvVar('VITE_DRIVE_BRIDGE_URL');
  const envPin = readEnvVar('VITE_DRIVE_BRIDGE_PIN');
  return !localUrl && !localPin && Boolean(envUrl && envPin);
}

export function getDriveBridgeConfig(): DriveBridgeConfig {
  const url = getBridgeUrl();
  const pin = getBridgePin();
  return {
    url,
    pin,
    isConfigured: Boolean(url && pin),
    usingBuildSecrets: isUsingBuildSecrets(),
  };
}

export function saveDriveBridgeConfig(url: string, pin: string): DriveBridgeConfig {
  const cleanUrl = (url || '').trim();
  const cleanPin = (pin || '').trim();
  if (cleanUrl) {
    writeStorage(BRIDGE_STORAGE_KEYS.URL, cleanUrl);
  } else {
    removeStorage(BRIDGE_STORAGE_KEYS.URL);
  }
  if (cleanPin) {
    writeStorage(BRIDGE_STORAGE_KEYS.PIN, cleanPin);
  } else {
    removeStorage(BRIDGE_STORAGE_KEYS.PIN);
  }
  if (cleanUrl && cleanPin && readStorage(BRIDGE_STORAGE_KEYS.AUTO_BACKUP) === null) {
    setAutoBackupEnabled(true);
  }
  return getDriveBridgeConfig();
}

export function clearDriveBridgeConfig(): void {
  removeStorage(BRIDGE_STORAGE_KEYS.URL);
  removeStorage(BRIDGE_STORAGE_KEYS.PIN);
  removeStorage(BRIDGE_STORAGE_KEYS.LAST_ERROR);
}

export function getAutoBackupEnabled(): boolean {
  const raw = readStorage(BRIDGE_STORAGE_KEYS.AUTO_BACKUP);
  if (raw === null) return true;
  return raw !== 'false';
}

export function setAutoBackupEnabled(enabled: boolean): void {
  writeStorage(BRIDGE_STORAGE_KEYS.AUTO_BACKUP, enabled ? 'true' : 'false');
}

export function isAlreadySyncedDevice(cloudRestoreAvailable = false): boolean {
  return Boolean(readStorage(BRIDGE_STORAGE_KEYS.LAST_BACKUP_AT)) && !cloudRestoreAvailable;
}

export function getAllowEmptySync(): boolean {
  return readStorage(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC) === 'true';
}

export function setAllowEmptySync(allow: boolean): void {
  writeStorage(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC, allow ? 'true' : 'false');
}

export function isDriveDirty(): boolean {
  return readStorage(BRIDGE_STORAGE_KEYS.DIRTY) === 'true';
}

export function markDriveDirty(isoTimestamp?: string, cloudRestoreAvailable = false): string {
  const ts = isoTimestamp || new Date().toISOString();
  writeStorage(BRIDGE_STORAGE_KEYS.DIRTY, 'true');
  writeStorage(BRIDGE_STORAGE_KEYS.LOCAL_UPDATED_AT, ts);
  if (isAlreadySyncedDevice(cloudRestoreAvailable)) {
    writeStorage(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC, 'true');
  }
  return ts;
}

export function recordRealMutation(cloudRestoreAvailable = false, isoTimestamp?: string): string {
  return markDriveDirty(isoTimestamp, cloudRestoreAvailable);
}

export function clearDriveDirty(backupIsoTimestamp?: string): string {
  const ts = backupIsoTimestamp || new Date().toISOString();
  writeStorage(BRIDGE_STORAGE_KEYS.DIRTY, 'false');
  writeStorage(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC, 'false');
  writeStorage(BRIDGE_STORAGE_KEYS.LAST_BACKUP_AT, ts);
  removeStorage(BRIDGE_STORAGE_KEYS.LAST_ERROR);
  return ts;
}

export function isEmptyBackupBlockedError(errMsg: string | null | undefined): boolean {
  const msg = (errMsg || '').trim().toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('empty') ||
    msg.includes('blank') ||
    msg.includes('0 entry') ||
    msg.includes('0 entries') ||
    msg.includes('zero') ||
    msg.includes('block') ||
    msg.includes('restore') ||
    msg.includes('खाली') ||
    msg.includes('ब्लॉक') ||
    msg.includes('रिस्टोर')
  );
}

export function computeDriveUiState(params: {
  isConfigured: boolean;
  isSyncing: boolean;
  syncBlockedEmpty: boolean;
  cloudRestoreAvailable: boolean;
  lastError: string | null;
  dirty: boolean;
}): DriveUiState {
  if (!params.isConfigured) return 'unconfigured';
  if (params.isSyncing) return 'syncing';
  if (params.syncBlockedEmpty || (params.lastError && isEmptyBackupBlockedError(params.lastError))) {
    return 'blocked_empty';
  }
  if (params.cloudRestoreAvailable) return 'restore_available';
  if (params.lastError && params.lastError.trim()) return 'error';
  if (params.dirty) return 'pending';
  return 'synced';
}

export function getLastCloudBackupAt(): string | null {
  return readStorage(BRIDGE_STORAGE_KEYS.LAST_BACKUP_AT);
}

export function getLastSyncError(): string | null {
  return readStorage(BRIDGE_STORAGE_KEYS.LAST_ERROR);
}

export function setLastSyncError(message: string | null): void {
  if (message && message.trim()) {
    writeStorage(BRIDGE_STORAGE_KEYS.LAST_ERROR, message.trim());
  } else {
    removeStorage(BRIDGE_STORAGE_KEYS.LAST_ERROR);
  }
}

export function getLocalEntryCount(): number {
  return LocalStorageDB.getTransactions().length;
}

export function getBridgeAutoBackupDecision(params: {
  isOnline: boolean;
  autoBackupEnabled: boolean;
  dirty: boolean;
  bridgeUrl: string;
  bridgePin: string;
  localEntryCount: number;
  hasMilkActivity?: boolean;
  alreadySyncedDevice?: boolean;
  allowEmptySync?: boolean;
  cloudRestoreAvailable: boolean;
  isSyncing?: boolean;
}): AutoBackupDecision {
  const baseEligible =
    Boolean(params.isOnline) &&
    Boolean(params.autoBackupEnabled) &&
    Boolean(params.dirty) &&
    Boolean(params.bridgeUrl && params.bridgeUrl.trim()) &&
    Boolean(params.bridgePin && params.bridgePin.trim()) &&
    !params.cloudRestoreAvailable &&
    !params.isSyncing;

  if (!baseEligible) {
    return { shouldSync: false, forceEmpty: false, debounceMs: 0 };
  }

  const hasTxOrUdhaar = params.localEntryCount > 0;
  // Case A: normal non-empty transaction/udhaar backup (6s debounce)
  if (hasTxOrUdhaar) {
    return { shouldSync: true, forceEmpty: false, debounceMs: 6000 };
  }

  // Case B: already-synced device with intentional deletion to 0 or non-tx edit (7s debounce > 5s UNDO toast)
  if (params.alreadySyncedDevice && params.allowEmptySync) {
    return { shouldSync: true, forceEmpty: true, debounceMs: 7000 };
  }

  // Case C: fresh install with Milk-only data (forceEmpty: false so server still protects existing ledger)
  if (!params.alreadySyncedDevice && Boolean(params.hasMilkActivity)) {
    return { shouldSync: true, forceEmpty: false, debounceMs: 6000 };
  }

  // Case D: fresh install completely empty -> strictly blocked
  return { shouldSync: false, forceEmpty: false, debounceMs: 0 };
}

export function shouldTriggerBridgeAutoBackup(params: {
  isOnline: boolean;
  autoBackupEnabled: boolean;
  dirty: boolean;
  bridgeUrl: string;
  bridgePin: string;
  localEntryCount: number;
  hasMilkActivity?: boolean;
  alreadySyncedDevice?: boolean;
  allowEmptySync?: boolean;
  cloudRestoreAvailable: boolean;
  isSyncing?: boolean;
}): boolean {
  return getBridgeAutoBackupDecision(params).shouldSync;
}

export function stripHeavyImages<T>(value: T): T {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/')) {
      return '' as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripHeavyImages(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === 'string') {
        const lowerKey = k.toLowerCase();
        const isImageKey =
          lowerKey.includes('image') ||
          lowerKey.includes('photo') ||
          lowerKey.includes('dataurl') ||
          lowerKey.includes('receipt');
        if (v.startsWith('data:image/') || (isImageKey && v.length > MAX_IMAGE_FIELD_LENGTH)) {
          continue;
        }
      }
      out[k] = stripHeavyImages(v);
    }
    return out as T;
  }
  return value;
}

function isUdhaarTransaction(tx: Transaction): boolean {
  return tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN';
}

function readCustomItemsFromStorage(): string[] | undefined {
  const raw = readStorage(BRIDGE_STORAGE_KEYS.CUSTOM_ITEMS);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
  } catch {
    // ignore invalid json
  }
  return undefined;
}

export function buildCloudPayload(): DriveBridgePayload {
  const state = LocalStorageDB.exportDatabaseState();
  const allTxs = Array.isArray(state.transactions) ? state.transactions : [];
  const regularTxs = allTxs.filter((tx) => !isUdhaarTransaction(tx));
  const udhaarTxs = allTxs.filter((tx) => isUdhaarTransaction(tx));
  const milkTracker = loadMilkTrackerData();
  const customItems = readCustomItemsFromStorage();
  const deletedRecords = loadDeletedRecords();
  const ledgerResetAt = loadLedgerResetAt();
  const memberProfilesUpdatedAt = loadMemberProfilesUpdatedAt();
  const defaultPaidByMemberId = loadDefaultPaidByMemberId();
  const includeMembersMeta =
    hasCustomMemberProfilesStored() || Boolean(memberProfilesUpdatedAt) || Boolean(defaultPaidByMemberId);

  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    appMode: LocalStorageDB.getAppMode(),
    language: LocalStorageDB.getLanguage(),
    showMilkTracker: Boolean(milkTracker?.config?.enabled ?? true),
    botProfile: stripHeavyImages(getBotProfile()),
    ...(customItems !== undefined ? { customItems } : {}),
    transactions: stripHeavyImages(regularTxs),
    udhaar: stripHeavyImages(udhaarTxs),
    spaces: stripHeavyImages(state.workspaces || []),
    wallets: stripHeavyImages(state.wallets || []),
    recurring: stripHeavyImages(state.subscriptions || []),
    members: stripHeavyImages(state.members || []),
    ...(includeMembersMeta
      ? {
          memberProfiles: loadMemberProfiles(),
          boughtForExtras: loadBoughtForExtras(),
          ...(memberProfilesUpdatedAt ? { memberProfilesUpdatedAt } : {}),
          ...(defaultPaidByMemberId ? { defaultPaidByMemberId } : {}),
        }
      : {}),
    categories: stripHeavyImages(state.categories || []),
    milkTracker,
    ...(Object.keys(deletedRecords).length > 0 ? { deletedRecords } : {}),
    ...(ledgerResetAt ? { ledgerResetAt } : {}),
  };
}

export function buildLocalSyncableState(): SyncableAppState {
  const state = LocalStorageDB.exportDatabaseState();
  const allTxs = Array.isArray(state.transactions) ? state.transactions : [];
  const milkTracker = loadMilkTrackerData();
  const customItems = readCustomItemsFromStorage();
  const deletedRecords = loadDeletedRecords();
  const ledgerResetAt = loadLedgerResetAt();
  const memberProfilesUpdatedAt = loadMemberProfilesUpdatedAt();
  const defaultPaidByMemberId = loadDefaultPaidByMemberId();
  const includeMembersMeta =
    hasCustomMemberProfilesStored() || Boolean(memberProfilesUpdatedAt) || Boolean(defaultPaidByMemberId);

  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    appMode: LocalStorageDB.getAppMode(),
    language: LocalStorageDB.getLanguage(),
    showMilkTracker: Boolean(milkTracker?.config?.enabled ?? true),
    botProfile: getBotProfile(),
    ...(customItems !== undefined ? { customItems } : {}),
    transactions: allTxs.filter((tx) => !isUdhaarTransaction(tx)),
    udhaar: allTxs.filter((tx) => isUdhaarTransaction(tx)),
    spaces: state.workspaces || [],
    wallets: state.wallets || [],
    recurring: state.subscriptions || [],
    members: state.members || [],
    ...(includeMembersMeta
      ? {
          memberProfiles: loadMemberProfiles(),
          boughtForExtras: loadBoughtForExtras(),
          ...(memberProfilesUpdatedAt ? { memberProfilesUpdatedAt } : {}),
          ...(defaultPaidByMemberId ? { defaultPaidByMemberId } : {}),
        }
      : {}),
    categories: state.categories || [],
    milkTracker,
    deletedRecords,
    ...(ledgerResetAt ? { ledgerResetAt } : {}),
  };
}

export function applyMergedStateToStorage(
  merged: SyncableAppState,
  options?: { nextActiveSpaceId?: string; applyUiPreferences?: boolean; cloudUpdatedAt?: string }
): void {
  const allTxs = [...(merged.transactions || []), ...(merged.udhaar || [])];

  LocalStorageDB.importDatabaseState({
    version: 3,
    workspaces: merged.spaces,
    wallets: merged.wallets,
    members: merged.members,
    categories: merged.categories,
    subscriptions: merged.recurring,
    transactions: allTxs,
  });

  LocalStorageDB.runWithoutDirty(() => {
    if (options?.nextActiveSpaceId) {
      LocalStorageDB.setActiveWorkspaceId(options.nextActiveSpaceId);
    }
    if (options?.applyUiPreferences) {
      if (merged.appMode === 'simple' || merged.appMode === 'pro') {
        LocalStorageDB.setAppMode(merged.appMode);
      }
      if (merged.language === 'en' || merged.language === 'hi') {
        LocalStorageDB.setLanguage(merged.language);
      }
      if (merged.botProfile && typeof merged.botProfile === 'object') {
        saveBotProfile(merged.botProfile as Partial<BotProfile>);
      }
    }
    if (Array.isArray(merged.customItems)) {
      writeStorage(BRIDGE_STORAGE_KEYS.CUSTOM_ITEMS, JSON.stringify(merged.customItems));
    }
    if (merged.milkTracker && validateMilkTrackerData(merged.milkTracker)) {
      saveMilkTrackerData(merged.milkTracker, { markDirty: false });
    }
    const cleanProfiles = sanitizeMemberProfiles(merged.memberProfiles);
    if (cleanProfiles) {
      saveMemberProfiles(cleanProfiles, {
        markDirty: false,
        updatedAt: merged.memberProfilesUpdatedAt,
      });
    }
    const cleanExtras = sanitizeBoughtForExtras(merged.boughtForExtras);
    if (cleanExtras) {
      saveBoughtForExtras(cleanExtras, {
        markDirty: false,
        updatedAt: merged.memberProfilesUpdatedAt,
      });
    }
    if (merged.memberProfilesUpdatedAt) {
      saveMemberProfilesUpdatedAt(merged.memberProfilesUpdatedAt);
    }
    if (merged.defaultPaidByMemberId) {
      saveDefaultPaidByMemberId(merged.defaultPaidByMemberId, {
        markDirty: false,
        updatedAt: merged.memberProfilesUpdatedAt,
      });
    }
    saveDeletedRecords(merged.deletedRecords || {});
    saveLedgerResetAt(merged.ledgerResetAt);
    if (options?.cloudUpdatedAt) {
      saveLastCloudUpdatedAt(options.cloudUpdatedAt);
    }
  });
}

export function validateBridgeBackupData(raw: unknown): raw is DriveBridgePayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  const hasTx = Array.isArray(obj.transactions);
  const hasUdhaar = Array.isArray(obj.udhaar);
  if (!hasTx && !hasUdhaar) return false;
  const optionalArrays = ['spaces', 'workspaces', 'wallets', 'recurring', 'subscriptions', 'members', 'categories'];
  for (const key of optionalArrays) {
    if (obj[key] !== undefined && !Array.isArray(obj[key])) {
      return false;
    }
  }
  return true;
}

function mergeTransactionsForRestore(raw: Record<string, unknown>): Transaction[] {
  const txList = Array.isArray(raw.transactions) ? (raw.transactions as Transaction[]) : [];
  const udhaarList = Array.isArray(raw.udhaar) ? (raw.udhaar as Transaction[]) : [];
  const localReceiptById = new Map<string, string>();
  for (const localTx of LocalStorageDB.getTransactions()) {
    if (localTx.id && localTx.receiptImagePath) {
      localReceiptById.set(localTx.id, localTx.receiptImagePath);
    }
  }

  const seen = new Set<string>();
  const combined: Transaction[] = [];
  for (const item of [...txList, ...udhaarList]) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id ? item.id : `restored-${combined.length}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const preservedReceipt = item.receiptImagePath || localReceiptById.get(id);
    combined.push(
      preservedReceipt ? { ...item, id, receiptImagePath: preservedReceipt } : { ...item, id }
    );
  }
  return combined;
}

export function applyBridgeBackupData(
  data: unknown,
  updatedAt?: string
): { ok: boolean; entryCount: number; updatedAt: string } {
  if (!validateBridgeBackupData(data)) {
    return { ok: false, entryCount: 0, updatedAt: '' };
  }
  const obj = data as unknown as Record<string, unknown>;
  const mergedTransactions = mergeTransactionsForRestore(obj);
  const workspaces = Array.isArray(obj.spaces)
    ? obj.spaces
    : Array.isArray(obj.workspaces)
    ? obj.workspaces
    : undefined;
  const subscriptions = Array.isArray(obj.recurring)
    ? obj.recurring
    : Array.isArray(obj.subscriptions)
    ? obj.subscriptions
    : undefined;

  const ok = LocalStorageDB.importDatabaseState({
    version: 3,
    workspaces,
    wallets: Array.isArray(obj.wallets) ? obj.wallets : undefined,
    members: Array.isArray(obj.members) ? obj.members : undefined,
    categories: Array.isArray(obj.categories) ? obj.categories : undefined,
    subscriptions,
    transactions: mergedTransactions,
  });

  if (!ok) {
    return { ok: false, entryCount: 0, updatedAt: '' };
  }

  LocalStorageDB.runWithoutDirty(() => {
    if (obj.appMode === 'simple' || obj.appMode === 'pro') {
      LocalStorageDB.setAppMode(obj.appMode);
    }
    if (obj.language === 'en' || obj.language === 'hi') {
      LocalStorageDB.setLanguage(obj.language);
    }
    if (obj.botProfile && typeof obj.botProfile === 'object') {
      saveBotProfile(obj.botProfile as Partial<BotProfile>);
    }
    if (Array.isArray(obj.customItems)) {
      const cleanItems = obj.customItems.filter((item): item is string => typeof item === 'string');
      writeStorage(BRIDGE_STORAGE_KEYS.CUSTOM_ITEMS, JSON.stringify(cleanItems));
    }
    if (obj.milkTracker !== undefined && validateMilkTrackerData(obj.milkTracker)) {
      const mergedMilk =
        typeof obj.showMilkTracker === 'boolean'
          ? { ...obj.milkTracker, config: { ...obj.milkTracker.config, enabled: obj.showMilkTracker } }
          : obj.milkTracker;
      saveMilkTrackerData(mergedMilk, { markDirty: false });
    } else if (typeof obj.showMilkTracker === 'boolean') {
      const currentMilk = loadMilkTrackerData();
      saveMilkTrackerData(
        { ...currentMilk, config: { ...currentMilk.config, enabled: obj.showMilkTracker } },
        { markDirty: false }
      );
    }
    const cleanProfiles = sanitizeMemberProfiles(obj.memberProfiles);
    const updatedTs =
      typeof obj.memberProfilesUpdatedAt === 'string' ? obj.memberProfilesUpdatedAt : undefined;
    if (cleanProfiles) {
      saveMemberProfiles(cleanProfiles, { markDirty: false, updatedAt: updatedTs });
    }
    const cleanExtras = sanitizeBoughtForExtras(obj.boughtForExtras);
    if (cleanExtras) {
      saveBoughtForExtras(cleanExtras, { markDirty: false, updatedAt: updatedTs });
    }
    if (updatedTs) {
      saveMemberProfilesUpdatedAt(updatedTs);
    }
    if (typeof obj.defaultPaidByMemberId === 'string' && obj.defaultPaidByMemberId.trim()) {
      saveDefaultPaidByMemberId(obj.defaultPaidByMemberId.trim(), {
        markDirty: false,
        updatedAt: updatedTs,
      });
    }
  });

  const finalUpdatedAt =
    updatedAt ||
    (typeof obj.updatedAt === 'string' && obj.updatedAt) ||
    new Date().toISOString();
  if (obj.deletedRecords && typeof obj.deletedRecords === 'object' && !Array.isArray(obj.deletedRecords)) {
    saveDeletedRecords(obj.deletedRecords as Record<string, string>);
  }
  if (typeof obj.ledgerResetAt === 'string' && obj.ledgerResetAt) {
    saveLedgerResetAt(obj.ledgerResetAt);
  }
  saveLastCloudUpdatedAt(finalUpdatedAt);
  clearDriveDirty(finalUpdatedAt);
  return { ok: true, entryCount: mergedTransactions.length, updatedAt: finalUpdatedAt };
}

async function postToBridge(
  url: string,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BRIDGE_TIMEOUT_MS
): Promise<{ ok: boolean; json?: Record<string, unknown>; error?: string }> {
  const cleanUrl = (url || '').trim();
  if (!isValidBridgeUrl(cleanUrl)) {
    return {
      ok: false,
      error: 'कृपया सही HTTPS Google Apps Script URL डालें (https://script.google.com/.../exec)',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(cleanUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return { ok: false, error: APPS_SCRIPT_BAD_RESPONSE_ERROR };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: APPS_SCRIPT_BAD_RESPONSE_ERROR };
    }

    const json = parsed as Record<string, unknown>;
    if (!response.ok || json.ok === false) {
      const serverErr =
        typeof json.error === 'string' && json.error.trim()
          ? json.error.trim()
          : `Drive Bridge error (HTTP ${response.status})`;
      return { ok: false, error: serverErr };
    }

    return { ok: true, json };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'कनेक्शन टाइमआउट (15s) — इंटरनेट स्पीड जांचें और दोबारा कोशिश करें',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error connecting to Drive Bridge.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function checkDriveStatus(
  url: string,
  pin: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BRIDGE_TIMEOUT_MS
): Promise<DriveStatusResult> {
  const cleanPin = (pin || '').trim();
  if (!cleanPin) {
    return { ok: false, error: 'कृपया Secret PIN डालें।' };
  }
  const res = await postToBridge(url, { action: 'status', pin: cleanPin }, fetchImpl, timeoutMs);
  if (!res.ok || !res.json) {
    return { ok: false, error: res.error || APPS_SCRIPT_BAD_RESPONSE_ERROR };
  }
  return {
    ok: true,
    exists: Boolean(res.json.exists),
    entryCount: typeof res.json.entryCount === 'number' ? res.json.entryCount : 0,
    updatedAt: typeof res.json.updatedAt === 'string' ? res.json.updatedAt : undefined,
    sizeBytes: typeof res.json.sizeBytes === 'number' ? res.json.sizeBytes : undefined,
  };
}

export async function fetchFromDriveResult(
  url: string,
  pin: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BRIDGE_TIMEOUT_MS
): Promise<FetchFromDriveResult> {
  const cleanPin = (pin || '').trim();
  if (!cleanPin) {
    return { status: 'error', error: 'कृपया Secret PIN डालें।' };
  }
  const res = await postToBridge(url, { action: 'restore', pin: cleanPin }, fetchImpl, timeoutMs);
  if (!res.ok || !res.json) {
    const errText = res.error || APPS_SCRIPT_BAD_RESPONSE_ERROR;
    const isExplicitEmpty =
      /no backup|not found|backup file not found|doesn't exist|no cloud backup|कोई बैकअप नहीं/i.test(
        errText
      ) && !/pin|timeout|टाइमआउट|html|apps script|network|http/i.test(errText);
    if (isExplicitEmpty) {
      return { status: 'empty' };
    }
    return { status: 'error', error: errText };
  }

  if (
    res.json.exists === false ||
    res.json.data === null ||
    res.json.data === undefined
  ) {
    return { status: 'empty' };
  }

  const cloudData = res.json.data;
  if (!validateBridgeBackupData(cloudData)) {
    return {
      status: 'error',
      error: 'बैकअप डेटा अमान्य है — कोई लोकल डेटा नहीं बदला गया।',
    };
  }

  const cloudUpdatedAt =
    typeof res.json.updatedAt === 'string' && res.json.updatedAt
      ? res.json.updatedAt
      : cloudData.updatedAt;

  return { status: 'ok', data: cloudData, updatedAt: cloudUpdatedAt };
}

export function sanitizeSyncablePayloadForCloud(state: SyncableAppState): DriveBridgePayload {
  const deletedRecords = state.deletedRecords || {};
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    appMode: state.appMode || LocalStorageDB.getAppMode(),
    language: state.language || LocalStorageDB.getLanguage(),
    showMilkTracker: Boolean(state.showMilkTracker ?? state.milkTracker?.config?.enabled ?? true),
    botProfile: stripHeavyImages(state.botProfile || getBotProfile()),
    ...(state.customItems !== undefined ? { customItems: state.customItems } : {}),
    transactions: stripHeavyImages(state.transactions || []),
    udhaar: stripHeavyImages(state.udhaar || []),
    spaces: stripHeavyImages(state.spaces || []),
    wallets: stripHeavyImages(state.wallets || []),
    recurring: stripHeavyImages(state.recurring || []),
    members: stripHeavyImages(state.members || []),
    ...(state.memberProfiles !== undefined ? { memberProfiles: state.memberProfiles } : {}),
    ...(state.boughtForExtras !== undefined ? { boughtForExtras: state.boughtForExtras } : {}),
    ...(state.memberProfilesUpdatedAt !== undefined
      ? { memberProfilesUpdatedAt: state.memberProfilesUpdatedAt }
      : {}),
    ...(state.defaultPaidByMemberId !== undefined
      ? { defaultPaidByMemberId: state.defaultPaidByMemberId }
      : {}),
    categories: stripHeavyImages(state.categories || []),
    ...(state.milkTracker ? { milkTracker: state.milkTracker } : {}),
    ...(Object.keys(deletedRecords).length > 0 ? { deletedRecords } : {}),
    ...(state.ledgerResetAt ? { ledgerResetAt: state.ledgerResetAt } : {}),
  };
}

export async function uploadPayloadToDrive(
  url: string,
  pin: string,
  payload: DriveBridgePayload,
  forceEmpty = false,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BRIDGE_TIMEOUT_MS,
  options?: { skipClearDirty?: boolean }
): Promise<DriveUploadResult> {
  const cleanPin = (pin || '').trim();
  if (!cleanPin) {
    const error = 'कृपया Secret PIN डालें।';
    setLastSyncError(error);
    return { ok: false, error };
  }
  const totalEntries = payload.transactions.length + payload.udhaar.length;
  const res = await postToBridge(
    url,
    { action: 'backup', pin: cleanPin, data: payload, forceEmpty },
    fetchImpl,
    timeoutMs
  );
  if (!res.ok || !res.json) {
    const error = res.error || APPS_SCRIPT_BAD_RESPONSE_ERROR;
    setLastSyncError(error);
    return { ok: false, error };
  }
  const savedAt =
    typeof res.json.updatedAt === 'string' && res.json.updatedAt
      ? res.json.updatedAt
      : payload.updatedAt;
  const entryCount =
    typeof res.json.entryCount === 'number' ? res.json.entryCount : totalEntries;
  saveLastCloudUpdatedAt(savedAt);
  if (!options?.skipClearDirty) {
    clearDriveDirty(savedAt);
  }
  return { ok: true, updatedAt: savedAt, entryCount };
}

export async function runSafeTwoWayPullMergePush(params: {
  url: string;
  pin: string;
  forceEmpty?: boolean;
  pullFn?: () => Promise<FetchFromDriveResult>;
  pushFn?: (payload: DriveBridgePayload, forceEmpty: boolean) => Promise<DriveUploadResult>;
  getLocalState: () => SyncableAppState;
  mergeFn: (local: SyncableAppState, cloud: SyncableAppState) => {
    mergedState: SyncableAppState;
    localChanged: boolean;
    cloudNeedsPush: boolean;
  };
  onMergedLocal?: (merged: SyncableAppState) => void;
  shouldPushWhenEmpty?: boolean;
}): Promise<{
  status: 'error' | 'merged_only' | 'merged_and_pushed' | 'pushed_empty' | 'skipped';
  error?: string;
  pushed: boolean;
}> {
  const pullRes = params.pullFn
    ? await params.pullFn()
    : await fetchFromDriveResult(params.url, params.pin);

  // CRITICAL Safety Rule #1: NEVER push when pull fails!
  if (pullRes.status === 'error') {
    setLastSyncError(pullRes.error);
    return { status: 'error', error: pullRes.error, pushed: false };
  }

  const freshLocal = params.getLocalState();

  if (pullRes.status === 'empty') {
    if (params.shouldPushWhenEmpty || params.forceEmpty) {
      const payload = sanitizeSyncablePayloadForCloud(freshLocal);
      const up = params.pushFn
        ? await params.pushFn(payload, Boolean(params.forceEmpty))
        : await uploadPayloadToDrive(params.url, params.pin, payload, Boolean(params.forceEmpty));
      if (!up.ok) {
        return { status: 'error', error: up.error, pushed: true };
      }
      return { status: 'pushed_empty', pushed: true };
    }
    return { status: 'skipped', pushed: false };
  }

  const cloudAsSyncable = pullRes.data as unknown as SyncableAppState;
  const mergeRes = params.mergeFn(freshLocal, cloudAsSyncable);
  if (mergeRes.localChanged) {
    params.onMergedLocal?.(mergeRes.mergedState);
  }

  if (mergeRes.cloudNeedsPush || params.forceEmpty) {
    const payload = sanitizeSyncablePayloadForCloud(mergeRes.mergedState);
    const up = params.pushFn
      ? await params.pushFn(payload, Boolean(params.forceEmpty))
      : await uploadPayloadToDrive(params.url, params.pin, payload, Boolean(params.forceEmpty));
    if (!up.ok) {
      return { status: 'error', error: up.error, pushed: true };
    }
    return { status: 'merged_and_pushed', pushed: true };
  }

  return { status: 'merged_only', pushed: false };
}

export async function uploadToDrive(
  url: string,
  pin: string,
  forceEmpty = false,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BRIDGE_TIMEOUT_MS
): Promise<DriveUploadResult> {
  const data = buildCloudPayload();
  return uploadPayloadToDrive(url, pin, data, forceEmpty, fetchImpl, timeoutMs);
}

export async function restoreFromDrive(
  url: string,
  pin: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BRIDGE_TIMEOUT_MS
): Promise<DriveRestoreResult> {
  const cleanPin = (pin || '').trim();
  if (!cleanPin) {
    return { ok: false, error: 'कृपया Secret PIN डालें।' };
  }
  const res = await postToBridge(url, { action: 'restore', pin: cleanPin }, fetchImpl, timeoutMs);
  if (!res.ok || !res.json) {
    return { ok: false, error: res.error || APPS_SCRIPT_BAD_RESPONSE_ERROR };
  }
  const cloudData = res.json.data;
  if (!validateBridgeBackupData(cloudData)) {
    return {
      ok: false,
      error: 'बैकअप डेटा अमान्य है — कोई लोकल डेटा नहीं बदला गया।',
    };
  }
  const cloudUpdatedAt =
    typeof res.json.updatedAt === 'string' ? res.json.updatedAt : cloudData.updatedAt;
  const applied = applyBridgeBackupData(cloudData, cloudUpdatedAt);
  if (!applied.ok) {
    return {
      ok: false,
      error: 'लोकल डेटाबेस में रिस्टोर करते समय समस्या आई।',
    };
  }
  return {
    ok: true,
    entryCount: applied.entryCount,
    updatedAt: applied.updatedAt,
    data: cloudData,
  };
}
