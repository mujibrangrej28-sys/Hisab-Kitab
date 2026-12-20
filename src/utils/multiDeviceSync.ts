import type { AppMode, Language, Transaction, Workspace, Wallet, Subscription, Member, Category } from '../types';
import type { BotProfile } from './botProfile';
import {
  type MilkTrackerData,
  type MilkConfig,
  type MilkDayOverride,
  type MilkExtraEntry,
  type MilkMonthPayment,
  getDefaultMilkTrackerData,
  sanitizeExtraEntries,
} from './milkTracker';
import {
  type MemberProfile,
  sanitizeMemberProfiles,
  sanitizeBoughtForExtras,
} from './memberOptions';

export const SYNC_STORAGE_KEYS = {
  DELETED_RECORDS: 'hisab_deleted_records',
  LEDGER_RESET_AT: 'hisab_ledger_reset_at',
  LAST_CLOUD_UPDATED_AT: 'hisab_drive_last_cloud_updated_at',
} as const;

export const EPOCH_FALLBACK_ISO = '1970-01-01T00:00:00.000Z';
export const TOMBSTONE_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

export interface SyncableAppState {
  schemaVersion?: 1;
  updatedAt?: string;
  appMode?: AppMode;
  language?: Language;
  showMilkTracker?: boolean;
  botProfile?: BotProfile;
  customItems?: string[];
  transactions: Transaction[];
  udhaar: Transaction[];
  spaces: Workspace[];
  wallets: Wallet[];
  recurring: Subscription[];
  members?: Member[];
  memberProfiles?: MemberProfile[];
  boughtForExtras?: string[];
  memberProfilesUpdatedAt?: string;
  defaultPaidByMemberId?: string;
  categories?: Category[];
  milkTracker?: MilkTrackerData;
  deletedRecords?: Record<string, string>;
  ledgerResetAt?: string;
}

export interface MergeCloudLocalOptions {
  activeSpaceId?: string;
  nowMs?: number;
}

export interface MergeCloudLocalResult {
  mergedState: SyncableAppState;
  localChanged: boolean;
  cloudNeedsPush: boolean;
  addedCount: number;
  updatedCount: number;
  deletedCount: number;
  nextActiveSpaceId: string;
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

export function toIsoTimestamp(value?: string | number | null): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed) {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed)) {
        return new Date(parsed).toISOString();
      }
    }
    return EPOCH_FALLBACK_ISO;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value).toISOString();
  }
  return EPOCH_FALLBACK_ISO;
}

export function compareIsoTimestamps(
  a?: string | number | null,
  b?: string | number | null
): number {
  const aMs = Date.parse(toIsoTimestamp(a));
  const bMs = Date.parse(toIsoTimestamp(b));
  return aMs - bMs;
}

export function pruneDeletedRecords(
  records?: Record<string, string> | null,
  nowMs: number = Date.now()
): Record<string, string> {
  const pruned: Record<string, string> = {};
  if (!records || typeof records !== 'object') return pruned;
  const cutoffMs = nowMs - TOMBSTONE_MAX_AGE_MS;

  for (const [id, rawIso] of Object.entries(records)) {
    if (!id || typeof rawIso !== 'string') continue;
    const parsedMs = Date.parse(rawIso);
    if (!Number.isFinite(parsedMs)) continue;
    if (parsedMs >= cutoffMs) {
      pruned[id] = new Date(parsedMs).toISOString();
    }
  }
  return pruned;
}

export function loadDeletedRecords(nowMs: number = Date.now()): Record<string, string> {
  const raw = readStorage(SYNC_STORAGE_KEYS.DELETED_RECORDS);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return pruneDeletedRecords(parsed, nowMs);
  } catch {
    return {};
  }
}

export function saveDeletedRecords(
  records: Record<string, string>,
  nowMs: number = Date.now()
): Record<string, string> {
  const pruned = pruneDeletedRecords(records, nowMs);
  writeStorage(SYNC_STORAGE_KEYS.DELETED_RECORDS, JSON.stringify(pruned));
  return pruned;
}

export function recordDeletedTombstone(
  id: string,
  isoTimestamp?: string
): Record<string, string> {
  const current = loadDeletedRecords();
  if (!id) return current;
  current[id] = isoTimestamp ? toIsoTimestamp(isoTimestamp) : new Date().toISOString();
  return saveDeletedRecords(current);
}

export function recordDeletedTombstones(
  ids: string[],
  isoTimestamp?: string
): Record<string, string> {
  const current = loadDeletedRecords();
  const ts = isoTimestamp ? toIsoTimestamp(isoTimestamp) : new Date().toISOString();
  for (const id of ids) {
    if (id) current[id] = ts;
  }
  return saveDeletedRecords(current);
}

export function clearDeletedTombstone(id: string): Record<string, string> {
  const current = loadDeletedRecords();
  if (id && id in current) {
    delete current[id];
    return saveDeletedRecords(current);
  }
  return current;
}

export function loadLedgerResetAt(): string | undefined {
  const raw = readStorage(SYNC_STORAGE_KEYS.LEDGER_RESET_AT);
  if (!raw) return undefined;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

export function saveLedgerResetAt(isoTimestamp?: string): void {
  if (!isoTimestamp) {
    removeStorage(SYNC_STORAGE_KEYS.LEDGER_RESET_AT);
    return;
  }
  writeStorage(SYNC_STORAGE_KEYS.LEDGER_RESET_AT, toIsoTimestamp(isoTimestamp));
}

export function loadLastCloudUpdatedAt(): string | undefined {
  const raw = readStorage(SYNC_STORAGE_KEYS.LAST_CLOUD_UPDATED_AT);
  if (!raw || !raw.trim()) return undefined;
  return raw.trim();
}

export function saveLastCloudUpdatedAt(isoTimestamp?: string): void {
  if (!isoTimestamp) {
    removeStorage(SYNC_STORAGE_KEYS.LAST_CLOUD_UPDATED_AT);
    return;
  }
  writeStorage(SYNC_STORAGE_KEYS.LAST_CLOUD_UPDATED_AT, isoTimestamp.trim());
}

export function stampRecordUpdatedAt<T extends { updatedAt?: string | number }>(
  record: T,
  isoTimestamp?: string
): T {
  return {
    ...record,
    updatedAt: isoTimestamp ? toIsoTimestamp(isoTimestamp) : new Date().toISOString(),
  };
}

function isUdhaarTx(tx: Transaction): boolean {
  return tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN';
}

function isTombstoned(
  id: string,
  itemUpdatedAt: string | number | undefined,
  deletedRecords: Record<string, string>,
  ledgerResetAt?: string
): boolean {
  const itemIso = toIsoTimestamp(itemUpdatedAt);
  const deletedIso = deletedRecords[id];
  if (deletedIso && compareIsoTimestamps(deletedIso, itemIso) >= 0) {
    return true;
  }
  if (ledgerResetAt && compareIsoTimestamps(ledgerResetAt, itemIso) >= 0) {
    return true;
  }
  return false;
}

function isDataImage(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

function mergeTwoTransactions(
  localTx: Transaction,
  cloudTx: Transaction
): { merged: Transaction; winner: 'local' | 'cloud' } {
  const cmp = compareIsoTimestamps(localTx.updatedAt, cloudTx.updatedAt);
  const winner = cmp > 0 ? 'local' : 'cloud';
  const base = winner === 'local' ? { ...localTx } : { ...cloudTx };

  // Local Base64 Receipt Protection: always preserve local full receipt image if cloud copy stripped it
  const localReceipt = localTx.receiptImagePath;
  const cloudReceipt = cloudTx.receiptImagePath;
  if (
    isDataImage(localReceipt) &&
    (!cloudReceipt || !isDataImage(cloudReceipt) || localReceipt.length > cloudReceipt.length)
  ) {
    base.receiptImagePath = localReceipt;
  }

  return { merged: base, winner };
}

function mergeDeletedMaps(
  localMap?: Record<string, string>,
  cloudMap?: Record<string, string>,
  nowMs: number = Date.now()
): Record<string, string> {
  const combined: Record<string, string> = {};
  for (const source of [localMap, cloudMap]) {
    if (!source || typeof source !== 'object') continue;
    for (const [id, rawIso] of Object.entries(source)) {
      if (!id || typeof rawIso !== 'string') continue;
      const iso = toIsoTimestamp(rawIso);
      if (iso === EPOCH_FALLBACK_ISO) continue;
      if (!combined[id] || compareIsoTimestamps(iso, combined[id]) > 0) {
        combined[id] = iso;
      }
    }
  }
  return pruneDeletedRecords(combined, nowMs);
}

function mergeLedgerResetAt(localReset?: string, cloudReset?: string): string | undefined {
  const hasLocal = Boolean(localReset && toIsoTimestamp(localReset) !== EPOCH_FALLBACK_ISO);
  const hasCloud = Boolean(cloudReset && toIsoTimestamp(cloudReset) !== EPOCH_FALLBACK_ISO);
  if (hasLocal && hasCloud) {
    return compareIsoTimestamps(localReset, cloudReset) >= 0
      ? toIsoTimestamp(localReset)
      : toIsoTimestamp(cloudReset);
  }
  if (hasLocal) return toIsoTimestamp(localReset);
  if (hasCloud) return toIsoTimestamp(cloudReset);
  return undefined;
}

function mergeEntityArrayById<T extends { id: string; updatedAt?: string | number }>(
  localList: T[],
  cloudList: T[],
  deletedRecords: Record<string, string>,
  ledgerResetAt?: string
): {
  merged: T[];
  addedFromCloud: number;
  updatedFromCloud: number;
  deletedFromLocal: number;
} {
  const localMap = new Map<string, T>();
  for (const item of localList) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      localMap.set(item.id, item);
    }
  }

  const cloudMap = new Map<string, T>();
  for (const item of cloudList) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      cloudMap.set(item.id, item);
    }
  }

  const allIds = new Set<string>([...localMap.keys(), ...cloudMap.keys()]);
  const merged: T[] = [];
  let addedFromCloud = 0;
  let updatedFromCloud = 0;
  let deletedFromLocal = 0;

  for (const id of allIds) {
    const lItem = localMap.get(id);
    const cItem = cloudMap.get(id);

    const lDead = lItem ? isTombstoned(id, lItem.updatedAt, deletedRecords, ledgerResetAt) : true;
    const cDead = cItem ? isTombstoned(id, cItem.updatedAt, deletedRecords, ledgerResetAt) : true;

    if (lItem && lDead && (!cItem || cDead)) {
      deletedFromLocal++;
      continue;
    }

    if (lItem && !lDead && cItem && !cDead) {
      const cmp = compareIsoTimestamps(lItem.updatedAt, cItem.updatedAt);
      if (cmp > 0) {
        merged.push(lItem);
      } else {
        merged.push(cItem);
        if (canonicalizeValue(lItem) !== canonicalizeValue(cItem)) {
          updatedFromCloud++;
        }
      }
      continue;
    }

    if (lItem && !lDead) {
      merged.push(lItem);
      continue;
    }

    if (cItem && !cDead) {
      merged.push(cItem);
      addedFromCloud++;
    }
  }

  merged.sort((a, b) => a.id.localeCompare(b.id));
  return { merged, addedFromCloud, updatedFromCloud, deletedFromLocal };
}

function mergeStaticEntityArrayById<T extends { id: string }>(
  localList: T[],
  cloudList: T[],
  deletedRecords: Record<string, string>
): T[] {
  const map = new Map<string, T>();
  for (const item of cloudList) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      if (!deletedRecords[item.id]) {
        map.set(item.id, item);
      }
    }
  }
  for (const item of localList) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      if (!deletedRecords[item.id]) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.id.localeCompare(b.id));
}

function mergeExtraEntries(
  localExtras?: MilkExtraEntry[],
  cloudExtras?: MilkExtraEntry[]
): MilkExtraEntry[] {
  const cleanLocal = sanitizeExtraEntries(localExtras);
  const cleanCloud = sanitizeExtraEntries(cloudExtras);
  const byKey = new Map<string, MilkExtraEntry>();

  for (const entry of [...cleanCloud, ...cleanLocal]) {
    const key = entry.id || `${entry.label}|${entry.time || ''}|${entry.qty}`;
    if (!byKey.has(key)) {
      byKey.set(key, entry);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.id.localeCompare(b.id));
}

function isUntouchedDefaultMilkConfig(cfg: MilkConfig): boolean {
  return (
    cfg.defaultMorning === 0 &&
    cfg.defaultEvening === 0 &&
    !cfg.configUpdatedAt
  );
}

function mergeMilkTrackerData(
  localMilk?: MilkTrackerData,
  cloudMilk?: MilkTrackerData
): {
  merged: MilkTrackerData | undefined;
  changesFromCloud: number;
} {
  if (!localMilk && !cloudMilk) return { merged: undefined, changesFromCloud: 0 };
  if (!localMilk && cloudMilk) {
    return { merged: cloudMilk, changesFromCloud: 1 };
  }
  if (localMilk && !cloudMilk) {
    return { merged: localMilk, changesFromCloud: 0 };
  }

  const l = localMilk || getDefaultMilkTrackerData();
  const c = cloudMilk || getDefaultMilkTrackerData();
  let changesFromCloud = 0;

  // Merge config using configUpdatedAt (prefer configured device over untouched 0+0 default)
  let mergedConfig: MilkConfig;
  const lUntouched = isUntouchedDefaultMilkConfig(l.config);
  const cUntouched = isUntouchedDefaultMilkConfig(c.config);
  if (lUntouched && !cUntouched) {
    mergedConfig = { ...c.config, enabled: l.config.enabled };
    changesFromCloud++;
  } else if (!lUntouched && cUntouched) {
    mergedConfig = { ...l.config };
  } else {
    const cmp = compareIsoTimestamps(l.config.configUpdatedAt, c.config.configUpdatedAt);
    if (cmp > 0) {
      mergedConfig = { ...l.config };
    } else {
      // Keep local `enabled` toggle preference local during background sync
      mergedConfig = { ...c.config, enabled: l.config.enabled };
      if (canonicalizeValue(l.config) !== canonicalizeValue(mergedConfig)) {
        changesFromCloud++;
      }
    }
  }

  // Merge overrides per YYYY-MM-DD date key (deduplicate/union extraEntries)
  const mergedOverrides: Record<string, MilkDayOverride> = {};
  const allDates = new Set<string>([
    ...Object.keys(l.overrides || {}),
    ...Object.keys(c.overrides || {}),
  ]);

  for (const dateKey of Array.from(allDates).sort()) {
    const lOv = l.overrides?.[dateKey];
    const cOv = c.overrides?.[dateKey];
    if (lOv && cOv) {
      const cmp = compareIsoTimestamps(lOv.updatedAt, cOv.updatedAt);
      const base = cmp > 0 ? { ...lOv } : { ...cOv };
      const unionExtras = mergeExtraEntries(lOv.extraEntries, cOv.extraEntries);
      if (unionExtras.length > 0) {
        base.extraEntries = unionExtras;
      } else {
        delete base.extraEntries;
      }
      mergedOverrides[dateKey] = base;
      if (canonicalizeValue(lOv) !== canonicalizeValue(base)) {
        changesFromCloud++;
      }
    } else if (lOv) {
      mergedOverrides[dateKey] = lOv;
    } else if (cOv) {
      mergedOverrides[dateKey] = cOv;
      changesFromCloud++;
    }
  }

  // Merge payments per YYYY-MM month key
  const mergedPayments: Record<string, MilkMonthPayment> = {};
  const allMonths = new Set<string>([
    ...Object.keys(l.payments || {}),
    ...Object.keys(c.payments || {}),
  ]);

  for (const ymKey of Array.from(allMonths).sort()) {
    const lPm = l.payments?.[ymKey];
    const cPm = c.payments?.[ymKey];
    if (lPm && cPm) {
      const cmp = compareIsoTimestamps(lPm.updatedAt, cPm.updatedAt);
      const winner = cmp > 0 ? lPm : cPm;
      mergedPayments[ymKey] = winner;
      if (canonicalizeValue(lPm) !== canonicalizeValue(winner)) {
        changesFromCloud++;
      }
    } else if (lPm) {
      mergedPayments[ymKey] = lPm;
    } else if (cPm) {
      mergedPayments[ymKey] = cPm;
      changesFromCloud++;
    }
  }

  return {
    merged: {
      config: mergedConfig,
      overrides: mergedOverrides,
      payments: mergedPayments,
    },
    changesFromCloud,
  };
}

function mergeCustomItems(localItems?: string[], cloudItems?: string[]): string[] | undefined {
  if (localItems === undefined && cloudItems === undefined) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...(localItems || []), ...(cloudItems || [])]) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

function canonicalizeValue(val: unknown): string {
  return JSON.stringify(normalizeForCanonical(val));
}

function normalizeForCanonical(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => normalizeForCanonical(item));
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(val as Record<string, unknown>).sort();
    for (const key of keys) {
      // Ignore local-only base64 receipt images & volatile undefineds
      if (key === 'receiptImagePath') {
        const raw = (val as Record<string, unknown>)[key];
        if (raw === undefined || raw === '' || isDataImage(raw)) continue;
      }
      const v = (val as Record<string, unknown>)[key];
      if (v === undefined) continue;
      out[key] = normalizeForCanonical(v);
    }
    return out;
  }
  return val;
}

function buildCanonicalStateFingerprint(state: SyncableAppState): string {
  const combinedTxs = dedupeTxList([...(state.transactions || []), ...(state.udhaar || [])]);
  const regularTxs = combinedTxs
    .filter((t) => !isUdhaarTx(t))
    .sort((a, b) => a.id.localeCompare(b.id));
  const udhaarTxs = combinedTxs
    .filter((t) => isUdhaarTx(t))
    .sort((a, b) => a.id.localeCompare(b.id));

  const spaces = [...(state.spaces || [])].sort((a, b) => a.id.localeCompare(b.id));
  const wallets = [...(state.wallets || [])].sort((a, b) => a.id.localeCompare(b.id));
  const recurring = [...(state.recurring || [])].sort((a, b) => a.id.localeCompare(b.id));
  const members = [...(state.members || [])].sort((a, b) => a.id.localeCompare(b.id));
  const categories = [...(state.categories || [])].sort((a, b) => a.id.localeCompare(b.id));
  const customItems = state.customItems ? [...state.customItems].sort() : undefined;

  // Strip local UI preference `milkTracker.config.enabled` from fingerprint so per-phone toggle doesn't ping-pong
  let milkNormalized: unknown = undefined;
  if (state.milkTracker) {
    const { enabled: _ignoredEnabled, ...restCfg } = state.milkTracker.config;
    milkNormalized = {
      config: restCfg,
      overrides: state.milkTracker.overrides || {},
      payments: state.milkTracker.payments || {},
    };
  }

  return canonicalizeValue({
    transactions: regularTxs,
    udhaar: udhaarTxs,
    spaces,
    wallets,
    recurring,
    members,
    ...(state.memberProfiles !== undefined ? { memberProfiles: state.memberProfiles } : {}),
    ...(state.boughtForExtras !== undefined ? { boughtForExtras: state.boughtForExtras } : {}),
    ...(state.memberProfilesUpdatedAt !== undefined
      ? { memberProfilesUpdatedAt: state.memberProfilesUpdatedAt }
      : {}),
    ...(state.defaultPaidByMemberId !== undefined
      ? { defaultPaidByMemberId: state.defaultPaidByMemberId }
      : {}),
    categories,
    ...(customItems !== undefined ? { customItems } : {}),
    ...(milkNormalized !== undefined ? { milkTracker: milkNormalized } : {}),
    deletedRecords: state.deletedRecords || {},
    ...(state.ledgerResetAt ? { ledgerResetAt: state.ledgerResetAt } : {}),
  });
}

function dedupeTxList(list: Transaction[]): Transaction[] {
  const map = new Map<string, Transaction>();
  for (const item of list) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Pure, deterministic 2-way merge engine for multi-device sync across 2-3 phones.
 * Preserves per-phone UI preferences (language, appMode, botProfile, showMilkTracker),
 * local base64 receipts, tombstones, ledgerResetAt, and granular Milk Tracker edits.
 */
export function mergeCloudAndLocalState(
  local: SyncableAppState,
  cloud: SyncableAppState,
  options: MergeCloudLocalOptions = {}
): MergeCloudLocalResult {
  const nowMs = options.nowMs ?? Date.now();

  // 1. Merge tombstones (latest timestamp per ID, pruned > 60 days) & ledgerResetAt
  const mergedDeletedRecords = mergeDeletedMaps(local.deletedRecords, cloud.deletedRecords, nowMs);
  const mergedLedgerResetAt = mergeLedgerResetAt(local.ledgerResetAt, cloud.ledgerResetAt);

  // 2. Merge transactions & udhaar strictly by ID with tombstone + reset + receipt protection
  const localCombinedMap = new Map<string, Transaction>();
  for (const tx of [...(local.transactions || []), ...(local.udhaar || [])]) {
    if (tx && typeof tx === 'object' && typeof tx.id === 'string' && tx.id) {
      localCombinedMap.set(tx.id, tx);
    }
  }
  const cloudCombinedMap = new Map<string, Transaction>();
  for (const tx of [...(cloud.transactions || []), ...(cloud.udhaar || [])]) {
    if (tx && typeof tx === 'object' && typeof tx.id === 'string' && tx.id) {
      cloudCombinedMap.set(tx.id, tx);
    }
  }

  const allTxIds = new Set<string>([...localCombinedMap.keys(), ...cloudCombinedMap.keys()]);
  const mergedAllTxs: Transaction[] = [];
  let addedCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;

  for (const id of allTxIds) {
    const lTx = localCombinedMap.get(id);
    const cTx = cloudCombinedMap.get(id);

    const lDead = lTx
      ? isTombstoned(id, lTx.updatedAt, mergedDeletedRecords, mergedLedgerResetAt)
      : true;
    const cDead = cTx
      ? isTombstoned(id, cTx.updatedAt, mergedDeletedRecords, mergedLedgerResetAt)
      : true;

    if (lTx && lDead && (!cTx || cDead)) {
      deletedCount++;
      continue;
    }

    if (lTx && !lDead && cTx && !cDead) {
      const { merged, winner } = mergeTwoTransactions(lTx, cTx);
      mergedAllTxs.push(merged);
      if (winner === 'cloud' && canonicalizeValue(lTx) !== canonicalizeValue(merged)) {
        updatedCount++;
      }
      continue;
    }

    if (lTx && !lDead) {
      mergedAllTxs.push(lTx);
      continue;
    }

    if (cTx && !cDead) {
      mergedAllTxs.push(cTx);
      addedCount++;
    }
  }

  mergedAllTxs.sort((a, b) => {
    const diff = (b.timestamp || 0) - (a.timestamp || 0);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  const mergedTransactions = mergedAllTxs.filter((tx) => !isUdhaarTx(tx));
  const mergedUdhaar = mergedAllTxs.filter((tx) => isUdhaarTx(tx));

  // 3. Merge spaces, wallets, recurring strictly by ID (never merge distinct IDs by name)
  const spaceRes = mergeEntityArrayById<Workspace>(
    local.spaces || [],
    cloud.spaces || [],
    mergedDeletedRecords
  );
  // Ensure at least one space survives if somehow all spaces got tombstoned
  const finalSpaces =
    spaceRes.merged.length > 0
      ? spaceRes.merged
      : (local.spaces || []).length > 0
      ? [local.spaces[0]]
      : (cloud.spaces || []).length > 0
      ? [cloud.spaces[0]]
      : [];

  const walletRes = mergeEntityArrayById<Wallet>(
    local.wallets || [],
    cloud.wallets || [],
    mergedDeletedRecords
  );
  const recurringRes = mergeEntityArrayById<Subscription>(
    local.recurring || [],
    cloud.recurring || [],
    mergedDeletedRecords
  );
  const mergedMembers = mergeStaticEntityArrayById<Member>(
    local.members || [],
    cloud.members || [],
    mergedDeletedRecords
  );
  const mergedCategories = mergeStaticEntityArrayById<Category>(
    local.categories || [],
    cloud.categories || [],
    mergedDeletedRecords
  );

  addedCount += spaceRes.addedFromCloud + walletRes.addedFromCloud + recurringRes.addedFromCloud;
  updatedCount +=
    spaceRes.updatedFromCloud + walletRes.updatedFromCloud + recurringRes.updatedFromCloud;
  deletedCount +=
    spaceRes.deletedFromLocal + walletRes.deletedFromLocal + recurringRes.deletedFromLocal;

  // 4. Granular milkTracker merge
  const milkRes = mergeMilkTrackerData(local.milkTracker, cloud.milkTracker);
  if (milkRes.changesFromCloud > 0) {
    updatedCount += milkRes.changesFromCloud;
  }

  // 5. Merge customItems union
  const mergedCustomItems = mergeCustomItems(local.customItems, cloud.customItems);

  // 5b. Backward-safe Member Profiles, Bought For Extras & Default Paid By merge (old-APK safe)
  let mergedMemberProfiles: MemberProfile[] | undefined;
  let mergedBoughtForExtras: string[] | undefined;
  let mergedMemberProfilesUpdatedAt: string | undefined;
  let mergedDefaultPaidByMemberId: string | undefined;
  const hasAnyMemberProfileField =
    local.memberProfiles !== undefined ||
    cloud.memberProfiles !== undefined ||
    local.boughtForExtras !== undefined ||
    cloud.boughtForExtras !== undefined ||
    local.memberProfilesUpdatedAt !== undefined ||
    cloud.memberProfilesUpdatedAt !== undefined ||
    local.defaultPaidByMemberId !== undefined ||
    cloud.defaultPaidByMemberId !== undefined;

  if (hasAnyMemberProfileField) {
    const cleanLocalProfiles = sanitizeMemberProfiles(local.memberProfiles) || undefined;
    const cleanCloudProfiles = sanitizeMemberProfiles(cloud.memberProfiles) || undefined;
    const cleanLocalExtras = sanitizeBoughtForExtras(local.boughtForExtras) || undefined;
    const cleanCloudExtras = sanitizeBoughtForExtras(cloud.boughtForExtras) || undefined;
    const cleanLocalDefaultId =
      typeof local.defaultPaidByMemberId === 'string' && local.defaultPaidByMemberId.trim()
        ? local.defaultPaidByMemberId.trim()
        : undefined;
    const cleanCloudDefaultId =
      typeof cloud.defaultPaidByMemberId === 'string' && cloud.defaultPaidByMemberId.trim()
        ? cloud.defaultPaidByMemberId.trim()
        : undefined;
    const localHasTs = Boolean(
      local.memberProfilesUpdatedAt &&
        toIsoTimestamp(local.memberProfilesUpdatedAt) !== EPOCH_FALLBACK_ISO
    );
    const cloudHasTs = Boolean(
      cloud.memberProfilesUpdatedAt &&
        toIsoTimestamp(cloud.memberProfilesUpdatedAt) !== EPOCH_FALLBACK_ISO
    );

    if (localHasTs && cleanCloudProfiles === undefined && cleanCloudDefaultId === undefined) {
      // Old-APK Protection: cloud backup came from an older APK without memberProfiles/defaultPaidByMemberId
      mergedMemberProfiles = cleanLocalProfiles;
      mergedBoughtForExtras = cleanLocalExtras;
      mergedDefaultPaidByMemberId = cleanLocalDefaultId;
      mergedMemberProfilesUpdatedAt = toIsoTimestamp(local.memberProfilesUpdatedAt);
    } else if (!localHasTs && (cleanCloudProfiles !== undefined || cleanCloudDefaultId !== undefined)) {
      // Local is untouched default; adopt cloud memberProfiles & defaultPaidByMemberId cleanly
      mergedMemberProfiles = cleanCloudProfiles ?? cleanLocalProfiles;
      mergedBoughtForExtras = cleanCloudExtras ?? cleanLocalExtras;
      mergedDefaultPaidByMemberId = cleanCloudDefaultId ?? cleanLocalDefaultId;
      mergedMemberProfilesUpdatedAt = cloudHasTs
        ? toIsoTimestamp(cloud.memberProfilesUpdatedAt)
        : undefined;
      updatedCount += 1;
    } else if (localHasTs && cloudHasTs) {
      const cmp = compareIsoTimestamps(
        local.memberProfilesUpdatedAt,
        cloud.memberProfilesUpdatedAt
      );
      if (cmp >= 0) {
        mergedMemberProfiles = cleanLocalProfiles ?? cleanCloudProfiles;
        mergedBoughtForExtras = cleanLocalExtras ?? cleanCloudExtras;
        mergedDefaultPaidByMemberId = cleanLocalDefaultId ?? cleanCloudDefaultId;
        mergedMemberProfilesUpdatedAt = toIsoTimestamp(local.memberProfilesUpdatedAt);
      } else {
        mergedMemberProfiles = cleanCloudProfiles ?? cleanLocalProfiles;
        mergedBoughtForExtras = cleanCloudExtras ?? cleanLocalExtras;
        mergedDefaultPaidByMemberId = cleanCloudDefaultId ?? cleanLocalDefaultId;
        mergedMemberProfilesUpdatedAt = toIsoTimestamp(cloud.memberProfilesUpdatedAt);
        if (
          canonicalizeValue(cleanLocalProfiles) !== canonicalizeValue(mergedMemberProfiles) ||
          canonicalizeValue(cleanLocalExtras) !== canonicalizeValue(mergedBoughtForExtras) ||
          canonicalizeValue(cleanLocalDefaultId) !== canonicalizeValue(mergedDefaultPaidByMemberId)
        ) {
          updatedCount += 1;
        }
      }
    } else if (cleanLocalProfiles !== undefined) {
      mergedMemberProfiles = cleanLocalProfiles;
      mergedBoughtForExtras = cleanLocalExtras ?? cleanCloudExtras;
      mergedDefaultPaidByMemberId = cleanLocalDefaultId ?? cleanCloudDefaultId;
      mergedMemberProfilesUpdatedAt = local.memberProfilesUpdatedAt;
    } else if (cleanCloudProfiles !== undefined) {
      mergedMemberProfiles = cleanCloudProfiles;
      mergedBoughtForExtras = cleanCloudExtras ?? cleanLocalExtras;
      mergedDefaultPaidByMemberId = cleanCloudDefaultId ?? cleanLocalDefaultId;
      mergedMemberProfilesUpdatedAt = cloud.memberProfilesUpdatedAt;
    } else {
      mergedBoughtForExtras = cleanLocalExtras ?? cleanCloudExtras;
      mergedDefaultPaidByMemberId = cleanLocalDefaultId ?? cleanCloudDefaultId;
      mergedMemberProfilesUpdatedAt =
        local.memberProfilesUpdatedAt ?? cloud.memberProfilesUpdatedAt;
    }

    // Ensure mergedDefaultPaidByMemberId always references a valid merged profile when profiles exist
    if (
      mergedDefaultPaidByMemberId &&
      mergedMemberProfiles &&
      mergedMemberProfiles.length > 0 &&
      !mergedMemberProfiles.some((p) => p.id === mergedDefaultPaidByMemberId)
    ) {
      mergedDefaultPaidByMemberId = mergedMemberProfiles[0].id;
    }
  }

  // 6. Preserve per-phone UI preferences strictly from LOCAL during background merge
  const mergedState: SyncableAppState = {
    schemaVersion: 1,
    updatedAt: new Date(nowMs).toISOString(),
    appMode: local.appMode,
    language: local.language,
    showMilkTracker: local.showMilkTracker,
    botProfile: local.botProfile,
    ...(mergedCustomItems !== undefined ? { customItems: mergedCustomItems } : {}),
    transactions: mergedTransactions,
    udhaar: mergedUdhaar,
    spaces: finalSpaces,
    wallets: walletRes.merged,
    recurring: recurringRes.merged,
    members: mergedMembers,
    ...(mergedMemberProfiles !== undefined ? { memberProfiles: mergedMemberProfiles } : {}),
    ...(mergedBoughtForExtras !== undefined ? { boughtForExtras: mergedBoughtForExtras } : {}),
    ...(mergedMemberProfilesUpdatedAt !== undefined
      ? { memberProfilesUpdatedAt: mergedMemberProfilesUpdatedAt }
      : {}),
    ...(mergedDefaultPaidByMemberId !== undefined
      ? { defaultPaidByMemberId: mergedDefaultPaidByMemberId }
      : {}),
    categories: mergedCategories,
    ...(milkRes.merged !== undefined ? { milkTracker: milkRes.merged } : {}),
    deletedRecords: mergedDeletedRecords,
    ...(mergedLedgerResetAt ? { ledgerResetAt: mergedLedgerResetAt } : {}),
  };

  // 7. Compute safe activeSpaceId fallback if deleted on another phone
  const desiredActiveSpaceId = options.activeSpaceId;
  const nextActiveSpaceId =
    desiredActiveSpaceId && finalSpaces.some((s) => s.id === desiredActiveSpaceId)
      ? desiredActiveSpaceId
      : finalSpaces[0]?.id || 'ws-personal';

  // 8. Canonical diff flags (zero ping-pong loops)
  const localFp = buildCanonicalStateFingerprint(local);
  const cloudFp = buildCanonicalStateFingerprint(cloud);
  const mergedFp = buildCanonicalStateFingerprint(mergedState);

  const activeSpaceChanged =
    Boolean(desiredActiveSpaceId) && nextActiveSpaceId !== desiredActiveSpaceId;

  return {
    mergedState,
    localChanged: localFp !== mergedFp || activeSpaceChanged,
    cloudNeedsPush: cloudFp !== mergedFp,
    addedCount,
    updatedCount,
    deletedCount,
    nextActiveSpaceId,
  };
}
