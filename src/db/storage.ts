import {
  Workspace,
  Wallet,
  Member,
  Category,
  Transaction,
  Subscription,
  SyncStatus,
  AppMode,
  Language,
} from '../types';
import {
  loadMilkTrackerData,
  saveMilkTrackerData,
  validateMilkTrackerData,
} from '../utils/milkTracker';

const CURRENT_SCHEMA_VERSION = '6';

const STORAGE_KEYS = {
  SCHEMA_VERSION: 'hisab_kitab_schema_version',
  WORKSPACES: 'hisab_kitab_workspaces_v3',
  WALLETS: 'hisab_kitab_wallets_v3',
  MEMBERS: 'hisab_kitab_members_v3',
  CATEGORIES: 'hisab_kitab_categories_v3',
  TRANSACTIONS: 'hisab_kitab_transactions_v3',
  SUBSCRIPTIONS: 'hisab_kitab_subscriptions_v3',
  ACTIVE_WORKSPACE_ID: 'hisab_kitab_active_workspace_v3',
  SYNC_STATUS: 'hisab_kitab_sync_status_v3',
  SETTINGS: 'hisab_kitab_settings_v3',
  APP_PIN: 'hisab_kitab_app_pin_v3',
  APP_LOCK_ENABLED: 'hisab_kitab_app_lock_enabled_v3',
  SMS_PARSER_ENABLED: 'hisab_kitab_sms_parser_enabled_v3',
  APP_MODE: 'hisab_app_mode',
  LEGACY_APP_MODE: 'hisab_kitab_app_mode_v3',
  LANGUAGE: 'hisab_kitab_language_v3',
  DRIVE_DIRTY: 'hisab_drive_dirty',
  LOCAL_UPDATED_AT: 'hisab_local_updated_at',
};

const LEGACY_KEYS = [
  'hisab_kitab_workspaces_v1',
  'hisab_kitab_wallets_v1',
  'hisab_kitab_members_v1',
  'hisab_kitab_categories_v1',
  'hisab_kitab_transactions_v1',
  'hisab_kitab_subscriptions_v1',
  'hisab_kitab_active_workspace_v1',
  'hisab_kitab_sync_status_v1',
  'hisab_kitab_settings_v1',
  'hisab_kitab_workspaces_v2',
  'hisab_kitab_wallets_v2',
  'hisab_kitab_members_v2',
  'hisab_kitab_categories_v2',
  'hisab_kitab_transactions_v2',
  'hisab_kitab_subscriptions_v2',
  'hisab_kitab_active_workspace_v2',
];

// Memory fallback for Node environments / testing
const memoryStore = new Map<string, string>();
const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // ignore
    }
    return memoryStore.get(key) || null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch {
      // ignore
    }
    memoryStore.set(key, value);
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
    } catch {
      // ignore
    }
    memoryStore.delete(key);
  },
};

let suppressDirtyFlag = false;

function markLocalStorageDirty(): void {
  if (suppressDirtyFlag) return;
  const iso = new Date().toISOString();
  safeStorage.setItem(STORAGE_KEYS.DRIVE_DIRTY, 'true');
  safeStorage.setItem(STORAGE_KEYS.LOCAL_UPDATED_AT, iso);
  if (safeStorage.getItem('hisab_drive_last_backup_at')) {
    safeStorage.setItem('hisab_drive_allow_empty_sync', 'true');
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('hisab:local-data-dirty', { detail: { updatedAt: iso } }));
    }
  } catch {
    // ignore in non-DOM test environments
  }
}

export function createDefaultWalletsForWorkspace(workspaceId: string, prefix: string): Wallet[] {
  const now = Date.now();
  return [
    {
      id: `${prefix}cash`,
      workspaceId,
      name: 'Cash / Rokda',
      type: 'CASH',
      initialBalance: 0,
      colorHex: '#10B981',
      iconName: 'Banknote',
      isExcludedFromTotal: false,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${prefix}bank`,
      workspaceId,
      name: 'Bank Account',
      type: 'BANK_ACCOUNT',
      accountNumberLast4: '4821',
      initialBalance: 0,
      colorHex: '#2563EB',
      iconName: 'Landmark',
      isExcludedFromTotal: false,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${prefix}upi`,
      workspaceId,
      name: 'UPI / GPay',
      type: 'UPI',
      initialBalance: 0,
      colorHex: '#8B5CF6',
      iconName: 'Smartphone',
      isExcludedFromTotal: false,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDefaultMembersForWorkspace(workspaceId: string, prefix: string): Member[] {
  const now = Date.now();
  return [
    {
      id: `${prefix}self`,
      workspaceId,
      name: 'Self (You)',
      relationship: 'Self',
      avatarColorHex: '#2563EB',
      avatarInitials: 'ME',
      phoneNumber: '',
      isSelf: true,
      createdAt: now,
    },
    {
      id: `${prefix}dad`,
      workspaceId,
      name: 'Papa (Dad)',
      relationship: 'Father',
      avatarColorHex: '#059669',
      avatarInitials: 'DA',
      phoneNumber: '',
      isSelf: false,
      createdAt: now,
    },
    {
      id: `${prefix}mom`,
      workspaceId,
      name: 'Mummy (Mom)',
      relationship: 'Mother',
      avatarColorHex: '#D97706',
      avatarInitials: 'MO',
      phoneNumber: '',
      isSelf: false,
      createdAt: now,
    },
    {
      id: `${prefix}bhaiya`,
      workspaceId,
      name: 'Bhaiya (Brother)',
      relationship: 'Brother',
      avatarColorHex: '#7C3AED',
      avatarInitials: 'BH',
      phoneNumber: '',
      isSelf: false,
      createdAt: now,
    },
  ];
}

export function createDefaultCategoriesForWorkspace(workspaceId: string, prefix: string): Category[] {
  return [
    {
      id: `${prefix}general`,
      workspaceId,
      name: 'General / Others',
      hindiName: 'सामान्य / अन्य',
      type: 'EXPENSE',
      iconName: 'Tag',
      colorHex: '#64748B',
      isSystemDefault: true,
      sortOrder: 0,
    },
    {
      id: `${prefix}groceries`,
      workspaceId,
      name: 'Groceries & Vegetables',
      hindiName: 'सब्जी व राशन',
      type: 'EXPENSE',
      iconName: 'ShoppingBag',
      colorHex: '#10B981',
      isSystemDefault: true,
      sortOrder: 1,
      monthlyBudgetLimit: 15000,
    },
    {
      id: `${prefix}dairy`,
      workspaceId,
      name: 'Milk & Dairy',
      hindiName: 'दूध व डेयरी',
      type: 'EXPENSE',
      iconName: 'Milk',
      colorHex: '#06B6D4',
      isSystemDefault: true,
      sortOrder: 2,
      monthlyBudgetLimit: 4000,
    },
    {
      id: `${prefix}dining`,
      workspaceId,
      name: 'Dining & Chai',
      hindiName: 'चाय व नाश्ता',
      type: 'EXPENSE',
      iconName: 'Coffee',
      colorHex: '#F59E0B',
      isSystemDefault: true,
      sortOrder: 3,
      monthlyBudgetLimit: 5000,
    },
    {
      id: `${prefix}transport`,
      workspaceId,
      name: 'Fuel & Transport',
      hindiName: 'पेट्रोल व वाहन',
      type: 'EXPENSE',
      iconName: 'Fuel',
      colorHex: '#EF4444',
      isSystemDefault: true,
      sortOrder: 4,
      monthlyBudgetLimit: 6000,
    },
    {
      id: `${prefix}bills`,
      workspaceId,
      name: 'Utilities & Bills',
      hindiName: 'बिजली व बिल',
      type: 'EXPENSE',
      iconName: 'Zap',
      colorHex: '#6366F1',
      isSystemDefault: true,
      sortOrder: 5,
      monthlyBudgetLimit: 8000,
    },
    {
      id: `${prefix}medical`,
      workspaceId,
      name: 'Medical & Healthcare',
      hindiName: 'दवाई व डॉक्टर',
      type: 'EXPENSE',
      iconName: 'HeartPulse',
      colorHex: '#EC4899',
      isSystemDefault: true,
      sortOrder: 6,
      monthlyBudgetLimit: 4000,
    },
    {
      id: `${prefix}rent`,
      workspaceId,
      name: 'Housing & Rent',
      hindiName: 'मकान किराया',
      type: 'EXPENSE',
      iconName: 'Home',
      colorHex: '#8B5CF6',
      isSystemDefault: true,
      sortOrder: 7,
      monthlyBudgetLimit: 25000,
    },
    {
      id: `${prefix}salary`,
      workspaceId,
      name: 'Salary & Income',
      hindiName: 'वेतन व आय',
      type: 'INCOME',
      iconName: 'TrendingUp',
      colorHex: '#10B981',
      isSystemDefault: true,
      sortOrder: 8,
    },
    {
      id: `${prefix}udhaar`,
      workspaceId,
      name: 'Udhaar / Lending',
      hindiName: 'उधार खाता',
      type: 'UDHAAR',
      iconName: 'HandCoins',
      colorHex: '#F97316',
      isSystemDefault: true,
      sortOrder: 9,
    },
  ];
}

// Default seed data: strictly a single "Personal" Space with ₹0 balances
export const INITIAL_WORKSPACES: Workspace[] = [
  {
    id: 'ws-personal',
    name: 'Personal',
    type: 'PERSONAL',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export const INITIAL_WALLETS: Wallet[] = createDefaultWalletsForWorkspace('ws-personal', 'w-');
export const INITIAL_MEMBERS: Member[] = createDefaultMembersForWorkspace('ws-personal', 'm-');
export const INITIAL_CATEGORIES: Category[] = createDefaultCategoriesForWorkspace('ws-personal', 'c-');
export const INITIAL_TRANSACTIONS: Transaction[] = [];
export const INITIAL_SUBSCRIPTIONS: Subscription[] = [];

export class LocalStorageDB {
  /**
   * One-time migration to v4 (single default "Personal" space & ₹0 balances, wipes any legacy dummy spaces/balances)
   */
  static ensureMigrated(): boolean {
    const storedVersion = safeStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION);
    if (storedVersion === CURRENT_SCHEMA_VERSION) {
      return false;
    }

    LEGACY_KEYS.forEach((legacyKey) => {
      safeStorage.removeItem(legacyKey);
    });

    suppressDirtyFlag = true;
    try {
      this.saveWorkspaces(INITIAL_WORKSPACES);
      this.saveWallets(INITIAL_WALLETS.map((w) => ({ ...w, initialBalance: 0 })));
      this.saveMembers(INITIAL_MEMBERS);
      this.saveCategories(INITIAL_CATEGORIES);
      this.saveTransactions([]);
      this.saveSubscriptions([]);
      safeStorage.setItem(STORAGE_KEYS.ACTIVE_WORKSPACE_ID, 'ws-personal');
      safeStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);
    } finally {
      suppressDirtyFlag = false;
    }
    return true;
  }

  /**
   * User-triggered full reset of all balances and transactions back to ₹0
   * Keeps user's custom spaces and wallets intact while wiping balances & transactions to ₹0
   */
  static resetAllDataToZero(): void {
    const currentWorkspaces = this.getWorkspaces();
    const workspacesToKeep = currentWorkspaces.length > 0 ? currentWorkspaces : INITIAL_WORKSPACES;
    this.saveWorkspaces(workspacesToKeep);

    const existingWallets = this.getWallets();
    if (existingWallets.length > 0) {
      this.saveWallets(
        existingWallets.map((w) => ({ ...w, initialBalance: 0, updatedAt: Date.now() }))
      );
    } else {
      this.saveWallets(INITIAL_WALLETS.map((w) => ({ ...w, initialBalance: 0, updatedAt: Date.now() })));
    }

    this.saveTransactions([]);
    this.saveSubscriptions([]);
    safeStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);

    const currentSync = this.getSyncStatus();
    this.saveSyncStatus({
      ...currentSync,
      backupSizeBytes: 0,
      pendingChangesCount: 0,
      statusMessage: 'All data reset to ₹0',
    });
  }

  static getWorkspaces(): Workspace[] {
    this.ensureMigrated();
    const data = safeStorage.getItem(STORAGE_KEYS.WORKSPACES);
    if (!data) {
      this.saveWorkspaces(INITIAL_WORKSPACES);
      return INITIAL_WORKSPACES;
    }
    try {
      const parsed: Workspace[] = JSON.parse(data);
      return parsed.length > 0 ? parsed : INITIAL_WORKSPACES;
    } catch {
      return INITIAL_WORKSPACES;
    }
  }

  static saveWorkspaces(list: Workspace[]) {
    safeStorage.setItem(STORAGE_KEYS.WORKSPACES, JSON.stringify(list));
    markLocalStorageDirty();
  }

  static getActiveWorkspaceId(): string {
    this.ensureMigrated();
    const id = safeStorage.getItem(STORAGE_KEYS.ACTIVE_WORKSPACE_ID);
    const ws = this.getWorkspaces();
    if (id && ws.some((w) => w.id === id)) {
      return id;
    }
    const fallbackId = ws[0]?.id || 'ws-personal';
    safeStorage.setItem(STORAGE_KEYS.ACTIVE_WORKSPACE_ID, fallbackId);
    return fallbackId;
  }

  static setActiveWorkspaceId(id: string) {
    safeStorage.setItem(STORAGE_KEYS.ACTIVE_WORKSPACE_ID, id);
  }

  /**
   * Creates a new customizable Space with isolated default wallets, categories, and members
   */
  static addWorkspace(name: string, type: Workspace['type'] = 'PERSONAL'): Workspace {
    const trimmed = name.trim();
    const now = Date.now();
    const id = `ws-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const prefix = `${id}-`;

    const newWs: Workspace = {
      id,
      name: trimmed || 'New Space',
      type,
      currencyCode: 'INR',
      currencySymbol: '₹',
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    };

    const allWs = this.getWorkspaces();
    allWs.push(newWs);
    this.saveWorkspaces(allWs);

    // Seed isolated wallets, members, and categories for this new Space
    const allWallets = this.getWallets();
    this.saveWallets([...allWallets, ...createDefaultWalletsForWorkspace(id, `w-${prefix}`)]);

    const allMembers = this.getMembers();
    this.saveMembers([...allMembers, ...createDefaultMembersForWorkspace(id, `m-${prefix}`)]);

    const allCats = this.getCategories();
    this.saveCategories([...allCats, ...createDefaultCategoriesForWorkspace(id, `c-${prefix}`)]);

    this.setActiveWorkspaceId(id);
    return newWs;
  }

  static renameWorkspace(workspaceId: string, newName: string): Workspace[] {
    const trimmed = newName.trim();
    if (!trimmed) return this.getWorkspaces();
    const updated = this.getWorkspaces().map((ws) =>
      ws.id === workspaceId ? { ...ws, name: trimmed, updatedAt: Date.now() } : ws
    );
    this.saveWorkspaces(updated);
    return updated;
  }

  /**
   * Deletes a Space and cascades deletion of its isolated data.
   * Always preserves at least 1 Space.
   */
  static deleteWorkspace(workspaceId: string): {
    workspaces: Workspace[];
    activeWorkspaceId: string;
  } {
    const allWs = this.getWorkspaces();
    if (allWs.length <= 1) {
      return { workspaces: allWs, activeWorkspaceId: allWs[0].id };
    }

    const remainingWs = allWs.filter((ws) => ws.id !== workspaceId);
    this.saveWorkspaces(remainingWs);

    // Cascade delete isolated entities for this Space
    this.saveWallets(this.getWallets().filter((w) => w.workspaceId !== workspaceId));
    this.saveMembers(this.getMembers().filter((m) => m.workspaceId !== workspaceId));
    this.saveCategories(this.getCategories().filter((c) => c.workspaceId !== workspaceId));
    this.saveTransactions(this.getTransactions().filter((t) => t.workspaceId !== workspaceId));
    this.saveSubscriptions(this.getSubscriptions().filter((s) => s.workspaceId !== workspaceId));

    const currentActive = this.getActiveWorkspaceId();
    const nextActive =
      currentActive === workspaceId || !remainingWs.some((w) => w.id === currentActive)
        ? remainingWs[0].id
        : currentActive;
    this.setActiveWorkspaceId(nextActive);

    return { workspaces: remainingWs, activeWorkspaceId: nextActive };
  }

  static getWallets(workspaceId?: string): Wallet[] {
    this.ensureMigrated();
    const data = safeStorage.getItem(STORAGE_KEYS.WALLETS);
    const list: Wallet[] = data ? JSON.parse(data) : INITIAL_WALLETS;
    if (!data) this.saveWallets(INITIAL_WALLETS);
    if (!workspaceId) return list;

    const scoped = list.filter((w) => w.workspaceId === workspaceId);
    // If a custom space somehow has 0 wallets, seed its default wallets automatically
    if (scoped.length === 0) {
      const seeded = createDefaultWalletsForWorkspace(workspaceId, `w-${workspaceId}-`);
      const merged = [...list, ...seeded];
      this.saveWallets(merged);
      return seeded;
    }
    return scoped;
  }

  static saveWallets(list: Wallet[]) {
    safeStorage.setItem(STORAGE_KEYS.WALLETS, JSON.stringify(list));
    markLocalStorageDirty();
  }

  static addWallet(wallet: Wallet): Wallet {
    const all = this.getWallets();
    all.push(wallet);
    this.saveWallets(all);
    return wallet;
  }

  static renameWallet(walletId: string, newName: string): Wallet[] {
    const trimmed = newName.trim();
    if (!trimmed) return this.getWallets();
    const updated = this.getWallets().map((w) =>
      w.id === walletId ? { ...w, name: trimmed, updatedAt: Date.now() } : w
    );
    this.saveWallets(updated);
    return updated;
  }

  static deleteWallet(walletId: string, workspaceId: string): Wallet[] {
    const all = this.getWallets();
    const inSpace = all.filter((w) => w.workspaceId === workspaceId);
    // Always keep at least 1 wallet in the Space
    if (inSpace.length <= 1) {
      return all;
    }
    const filtered = all.filter((w) => w.id !== walletId);
    this.saveWallets(filtered);
    return filtered;
  }

  static updateWalletBalance(walletId: string, newBalance: number): Wallet[] {
    const safeVal = Number.isFinite(newBalance) ? Number(newBalance.toFixed(2)) : 0;
    const all = this.getWallets();
    const updated = all.map((w) =>
      w.id === walletId ? { ...w, initialBalance: safeVal, updatedAt: Date.now() } : w
    );
    this.saveWallets(updated);
    return updated;
  }

  static adjustWalletBalance(walletId: string, delta: number): Wallet[] {
    if (!Number.isFinite(delta) || delta === 0) return this.getWallets();
    const all = this.getWallets();
    const updated = all.map((w) =>
      w.id === walletId
        ? {
            ...w,
            initialBalance: Number(((w.initialBalance || 0) + delta).toFixed(2)),
            updatedAt: Date.now(),
          }
        : w
    );
    this.saveWallets(updated);
    return updated;
  }

  /**
   * Computes wallet balance deltas for a transaction (supports EXPENSE, INCOME, TRANSFER, UDHAAR_GIVEN, UDHAAR_TAKEN).
   * Note: When an Udhaar transaction is marked `isSettled === true`, the lent/borrowed principal has been returned,
   * so its net cash impact on the wallet is 0!
   */
  static applyTransactionEffect(tx: Transaction, direction: 1 | -1 = 1): void {
    const amt = Number(tx.amount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    if (tx.type === 'TRANSFER') {
      if (tx.walletId) {
        this.adjustWalletBalance(tx.walletId, -amt * direction);
      }
      if (tx.destinationWalletId) {
        this.adjustWalletBalance(tx.destinationWalletId, amt * direction);
      }
      return;
    }

    if (tx.type === 'EXPENSE') {
      if (tx.walletId) this.adjustWalletBalance(tx.walletId, -amt * direction);
      return;
    }

    if (tx.type === 'INCOME') {
      if (tx.walletId) this.adjustWalletBalance(tx.walletId, amt * direction);
      return;
    }

    if (tx.type === 'UDHAAR_GIVEN') {
      // If unsettled, money left the wallet (-amt). If settled, money was returned (net 0).
      if (!tx.isSettled && tx.walletId) {
        this.adjustWalletBalance(tx.walletId, -amt * direction);
      }
      return;
    }

    if (tx.type === 'UDHAAR_TAKEN') {
      // If unsettled, borrowed money entered the wallet (+amt). If settled, it was paid back (net 0).
      if (!tx.isSettled && tx.walletId) {
        this.adjustWalletBalance(tx.walletId, amt * direction);
      }
      return;
    }
  }

  static getMembers(workspaceId?: string): Member[] {
    this.ensureMigrated();
    const data = safeStorage.getItem(STORAGE_KEYS.MEMBERS);
    const list: Member[] = data ? JSON.parse(data) : INITIAL_MEMBERS;
    if (!data) this.saveMembers(INITIAL_MEMBERS);
    if (!workspaceId) return list;

    const scoped = list.filter((m) => m.workspaceId === workspaceId);
    if (scoped.length === 0) {
      const seeded = createDefaultMembersForWorkspace(workspaceId, `m-${workspaceId}-`);
      const merged = [...list, ...seeded];
      this.saveMembers(merged);
      return seeded;
    }
    return scoped;
  }

  static saveMembers(list: Member[]) {
    safeStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify(list));
    markLocalStorageDirty();
  }

  static getCategories(workspaceId?: string): Category[] {
    this.ensureMigrated();
    const data = safeStorage.getItem(STORAGE_KEYS.CATEGORIES);
    const list: Category[] = data ? JSON.parse(data) : INITIAL_CATEGORIES;
    if (!data) this.saveCategories(INITIAL_CATEGORIES);
    if (!workspaceId) return list;

    const scoped = list.filter((c) => c.workspaceId === workspaceId);
    if (scoped.length === 0) {
      const seeded = createDefaultCategoriesForWorkspace(workspaceId, `c-${workspaceId}-`);
      const merged = [...list, ...seeded];
      this.saveCategories(merged);
      return seeded;
    }
    return scoped;
  }

  static saveCategories(list: Category[]) {
    safeStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(list));
    markLocalStorageDirty();
  }

  static addCategory(category: Category): Category {
    const all = this.getCategories();
    all.push(category);
    this.saveCategories(all);
    return category;
  }

  static updateCategory(category: Category) {
    const all = this.getCategories();
    const index = all.findIndex((c) => c.id === category.id);
    if (index >= 0) {
      all[index] = category;
      this.saveCategories(all);
    }
    return category;
  }

  static getTransactions(workspaceId?: string): Transaction[] {
    this.ensureMigrated();
    const data = safeStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
    const list: Transaction[] = data ? JSON.parse(data) : INITIAL_TRANSACTIONS;
    if (!data) this.saveTransactions(INITIAL_TRANSACTIONS);
    return workspaceId ? list.filter((t) => t.workspaceId === workspaceId) : list;
  }

  static saveTransactions(list: Transaction[]) {
    safeStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(list));
    markLocalStorageDirty();
  }

  static addTransaction(tx: Transaction) {
    const all = this.getTransactions();
    all.unshift(tx);
    this.saveTransactions(all);
    return tx;
  }

  static deleteTransaction(id: string) {
    const all = this.getTransactions();
    const filtered = all.filter((t) => t.id !== id);
    this.saveTransactions(filtered);
    return filtered;
  }

  static updateTransaction(tx: Transaction) {
    const all = this.getTransactions();
    const index = all.findIndex((t) => t.id === tx.id);
    if (index >= 0) {
      all[index] = tx;
      this.saveTransactions(all);
    }
    return tx;
  }

  /**
   * High-integrity transaction mutations that automatically synchronize wallet balances
   */
  static addTransactionWithBalance(tx: Transaction): Transaction {
    this.addTransaction(tx);
    this.applyTransactionEffect(tx, 1);
    return tx;
  }

  static deleteTransactionWithBalance(id: string): Transaction | null {
    const all = this.getTransactions();
    const existing = all.find((t) => t.id === id) || null;
    if (existing) {
      this.applyTransactionEffect(existing, -1);
      this.saveTransactions(all.filter((t) => t.id !== id));
    }
    return existing;
  }

  static updateTransactionWithBalance(updatedTx: Transaction): Transaction {
    const all = this.getTransactions();
    const index = all.findIndex((t) => t.id === updatedTx.id);
    if (index >= 0) {
      const oldTx = all[index];
      // Reverse old transaction's wallet impact and apply the new one
      this.applyTransactionEffect(oldTx, -1);
      all[index] = updatedTx;
      this.saveTransactions(all);
      this.applyTransactionEffect(updatedTx, 1);
    }
    return updatedTx;
  }

  static getSubscriptions(workspaceId?: string): Subscription[] {
    this.ensureMigrated();
    const data = safeStorage.getItem(STORAGE_KEYS.SUBSCRIPTIONS);
    const list: Subscription[] = data ? JSON.parse(data) : INITIAL_SUBSCRIPTIONS;
    if (!data) this.saveSubscriptions(INITIAL_SUBSCRIPTIONS);
    return workspaceId ? list.filter((s) => s.workspaceId === workspaceId) : list;
  }

  static saveSubscriptions(list: Subscription[]) {
    safeStorage.setItem(STORAGE_KEYS.SUBSCRIPTIONS, JSON.stringify(list));
    markLocalStorageDirty();
  }

  static getAppPin(): string {
    const pin = safeStorage.getItem(STORAGE_KEYS.APP_PIN);
    return pin && /^\d{4}$/.test(pin) ? pin : '1234';
  }

  static setAppPin(pin: string): void {
    if (/^\d{4}$/.test(pin)) {
      safeStorage.setItem(STORAGE_KEYS.APP_PIN, pin);
    }
  }

  static getAppLockEnabled(): boolean {
    return safeStorage.getItem(STORAGE_KEYS.APP_LOCK_ENABLED) === 'true';
  }

  static setAppLockEnabled(enabled: boolean): void {
    safeStorage.setItem(STORAGE_KEYS.APP_LOCK_ENABLED, enabled ? 'true' : 'false');
  }

  static getSmsParserEnabled(): boolean {
    const raw = safeStorage.getItem(STORAGE_KEYS.SMS_PARSER_ENABLED);
    return raw === null ? true : raw === 'true';
  }

  static setSmsParserEnabled(enabled: boolean): void {
    safeStorage.setItem(STORAGE_KEYS.SMS_PARSER_ENABLED, enabled ? 'true' : 'false');
  }

  static getAppMode(): AppMode {
    const raw =
      safeStorage.getItem(STORAGE_KEYS.APP_MODE) ??
      safeStorage.getItem(STORAGE_KEYS.LEGACY_APP_MODE);
    const normalized = (raw || '').trim().toLowerCase();
    return normalized === 'simple' ? 'simple' : 'pro';
  }

  static setAppMode(mode: AppMode | 'SIMPLE' | 'PROFESSIONAL'): void {
    const normalized: AppMode =
      String(mode).trim().toLowerCase() === 'simple' ? 'simple' : 'pro';
    safeStorage.setItem(STORAGE_KEYS.APP_MODE, normalized);
    markLocalStorageDirty();
  }

  static getLanguage(): Language {
    const raw = safeStorage.getItem(STORAGE_KEYS.LANGUAGE);
    return raw === 'hi' ? 'hi' : 'en';
  }

  static setLanguage(lang: Language): void {
    safeStorage.setItem(STORAGE_KEYS.LANGUAGE, lang);
    markLocalStorageDirty();
  }

  static getSyncStatus(): SyncStatus {
    const data = safeStorage.getItem(STORAGE_KEYS.SYNC_STATUS);
    if (!data) {
      const initial: SyncStatus = {
        lastSyncedAt: undefined,
        lastBackupHash: undefined,
        pendingChangesCount: 0,
        isSyncing: false,
        driveConnected: false,
        driveEmail: undefined,
        backupSizeBytes: 0,
        statusMessage: 'Local Storage Only',
      };
      this.saveSyncStatus(initial);
      return initial;
    }
    const parsed = JSON.parse(data) as SyncStatus;
    // Ensure stale hardcoded demo email is not shown unless real OAuth email exists
    if (parsed.driveEmail === 'mujibrangrej28@gmail.com' && !parsed.lastBackupHash?.startsWith('oauth-')) {
      return {
        ...parsed,
        driveConnected: false,
        driveEmail: undefined,
        statusMessage: 'Local Storage Only',
      };
    }
    return parsed;
  }

  static saveSyncStatus(status: SyncStatus) {
    safeStorage.setItem(STORAGE_KEYS.SYNC_STATUS, JSON.stringify(status));
  }

  /**
   * Generates a complete JSON snapshot for Google Drive AppData (.bak)
   */
  static generateBackupSnapshot(): string {
    const snapshot = {
      version: 3,
      timestamp: Date.now(),
      workspaces: this.getWorkspaces(),
      wallets: this.getWallets(),
      members: this.getMembers(),
      categories: this.getCategories(),
      transactions: this.getTransactions(),
      subscriptions: this.getSubscriptions(),
      milkTracker: loadMilkTrackerData(),
    };
    return JSON.stringify(snapshot, null, 2);
  }

  /**
   * Restores data from a .bak snapshot file
   */
  static restoreFromBackupSnapshot(jsonString: string): boolean {
    try {
      const data = JSON.parse(jsonString);
      if (data.transactions && Array.isArray(data.transactions)) {
        suppressDirtyFlag = true;
        try {
          if (data.workspaces) this.saveWorkspaces(data.workspaces);
          if (data.wallets) this.saveWallets(data.wallets);
          if (data.members) this.saveMembers(data.members);
          if (data.categories) this.saveCategories(data.categories);
          if (data.transactions) this.saveTransactions(data.transactions);
          if (data.subscriptions) this.saveSubscriptions(data.subscriptions);
          if (data.milkTracker !== undefined && validateMilkTrackerData(data.milkTracker)) {
            saveMilkTrackerData(data.milkTracker, { markDirty: false });
          }
          safeStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);
        } finally {
          suppressDirtyFlag = false;
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  static exportDatabaseState() {
    return {
      version: 3,
      timestamp: Date.now(),
      workspaces: this.getWorkspaces(),
      wallets: this.getWallets(),
      members: this.getMembers(),
      categories: this.getCategories(),
      transactions: this.getTransactions(),
      subscriptions: this.getSubscriptions(),
      milkTracker: loadMilkTrackerData(),
    };
  }

  static runWithoutDirty<T>(fn: () => T): T {
    const prev = suppressDirtyFlag;
    suppressDirtyFlag = true;
    try {
      return fn();
    } finally {
      suppressDirtyFlag = prev;
    }
  }

  static importDatabaseState(data: any): boolean {
    if (data && data.transactions && Array.isArray(data.transactions)) {
      return this.runWithoutDirty(() => {
        if (data.workspaces) this.saveWorkspaces(data.workspaces);
        if (data.wallets) this.saveWallets(data.wallets);
        if (data.members) this.saveMembers(data.members);
        if (data.categories) this.saveCategories(data.categories);
        if (data.subscriptions) this.saveSubscriptions(data.subscriptions);
        this.saveTransactions(data.transactions);
        if (data.milkTracker !== undefined && validateMilkTrackerData(data.milkTracker)) {
          saveMilkTrackerData(data.milkTracker, { markDirty: false });
        }
        safeStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);
        return true;
      });
    }
    return false;
  }

  /**
   * Exports transactions to CSV string
   */
  static exportTransactionsToCsv(workspaceId: string): string {
    const txs = this.getTransactions(workspaceId);
    const wallets = this.getWallets(workspaceId);
    const members = this.getMembers(workspaceId);
    const categories = this.getCategories(workspaceId);

    const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
    const memberMap = new Map(members.map((m) => [m.id, m.name]));
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

    const esc = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const headers = [
      'Date',
      'Type',
      'Amount',
      'Item',
      'Qty_Unit',
      'Rate',
      'Shop',
      'Category',
      'Wallet',
      'Paid By',
      'Bought For',
      'Vendor',
      'Note',
    ];
    const rows = txs.map((t) => [
      new Date(t.timestamp).toISOString().split('T')[0],
      t.type,
      t.amount,
      esc(t.itemName || ''),
      esc(t.quantity ? `${t.quantity} ${t.unit || ''}`.trim() : ''),
      t.rate || '',
      esc(t.shopName || ''),
      esc(categoryMap.get(t.categoryId) || ''),
      esc(walletMap.get(t.walletId) || ''),
      esc(memberMap.get(t.paidByMemberId || '') || ''),
      esc(memberMap.get(t.boughtForMemberId || '') || ''),
      esc(
        t.type === 'TRANSFER' && t.destinationWalletId
          ? `Transfer: ${walletMap.get(t.walletId) || 'Source'} -> ${walletMap.get(t.destinationWalletId) || 'Destination'}`
          : t.vendor || ''
      ),
      esc(t.note || ''),
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
