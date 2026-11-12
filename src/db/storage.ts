import {
  Workspace,
  Wallet,
  Member,
  Category,
  Transaction,
  Subscription,
  SyncStatus,
} from '../types';

const STORAGE_KEYS = {
  WORKSPACES: 'hisab_kitab_workspaces_v1',
  WALLETS: 'hisab_kitab_wallets_v1',
  MEMBERS: 'hisab_kitab_members_v1',
  CATEGORIES: 'hisab_kitab_categories_v1',
  TRANSACTIONS: 'hisab_kitab_transactions_v1',
  SUBSCRIPTIONS: 'hisab_kitab_subscriptions_v1',
  ACTIVE_WORKSPACE_ID: 'hisab_kitab_active_workspace_v1',
  SYNC_STATUS: 'hisab_kitab_sync_status_v1',
  SETTINGS: 'hisab_kitab_settings_v1',
};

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


// Default seed data
export const INITIAL_WORKSPACES: Workspace[] = [
  {
    id: 'ws-family',
    name: 'Family Home',
    type: 'FAMILY',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: true,
    createdAt: Date.now() - 30 * 86400000,
    updatedAt: Date.now(),
  },
  {
    id: 'ws-shop',
    name: 'Sharma General Store',
    type: 'BUSINESS',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: false,
    createdAt: Date.now() - 20 * 86400000,
    updatedAt: Date.now(),
  },
  {
    id: 'ws-personal',
    name: 'Personal Wallet',
    type: 'PERSONAL',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: false,
    createdAt: Date.now() - 10 * 86400000,
    updatedAt: Date.now(),
  },
];

export const INITIAL_WALLETS: Wallet[] = [
  {
    id: 'w-cash',
    workspaceId: 'ws-family',
    name: 'Cash / Rokda',
    type: 'CASH',
    initialBalance: 14200,
    colorHex: '#10B981',
    iconName: 'Banknote',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: Date.now() - 30 * 86400000,
    updatedAt: Date.now(),
  },
  {
    id: 'w-sbi',
    workspaceId: 'ws-family',
    name: 'SBI Savings A/C',
    type: 'BANK_ACCOUNT',
    accountNumberLast4: '4821',
    initialBalance: 68450,
    colorHex: '#2563EB',
    iconName: 'Landmark',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: Date.now() - 30 * 86400000,
    updatedAt: Date.now(),
  },
  {
    id: 'w-hdfc',
    workspaceId: 'ws-family',
    name: 'HDFC Regalia Card',
    type: 'CREDIT_CARD',
    accountNumberLast4: '9012',
    initialBalance: -12800,
    colorHex: '#DC2626',
    iconName: 'CreditCard',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: Date.now() - 30 * 86400000,
    updatedAt: Date.now(),
  },
  {
    id: 'w-gpay',
    workspaceId: 'ws-family',
    name: 'UPI / GPay & Paytm',
    type: 'UPI',
    initialBalance: 4200,
    colorHex: '#8B5CF6',
    iconName: 'Smartphone',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: Date.now() - 30 * 86400000,
    updatedAt: Date.now(),
  },
];

export const INITIAL_MEMBERS: Member[] = [
  {
    id: 'm-self',
    workspaceId: 'ws-family',
    name: 'Self (You)',
    relationship: 'Self',
    avatarColorHex: '#2563EB',
    avatarInitials: 'ME',
    phoneNumber: '+919876543210',
    isSelf: true,
    createdAt: Date.now() - 30 * 86400000,
  },
  {
    id: 'm-dad',
    workspaceId: 'ws-family',
    name: 'Papa (Dad)',
    relationship: 'Father',
    avatarColorHex: '#059669',
    avatarInitials: 'DA',
    phoneNumber: '+919811122233',
    isSelf: false,
    createdAt: Date.now() - 30 * 86400000,
  },
  {
    id: 'm-mom',
    workspaceId: 'ws-family',
    name: 'Mummy (Mom)',
    relationship: 'Mother',
    avatarColorHex: '#D97706',
    avatarInitials: 'MO',
    phoneNumber: '+919822233344',
    isSelf: false,
    createdAt: Date.now() - 30 * 86400000,
  },
  {
    id: 'm-bhaiya',
    workspaceId: 'ws-family',
    name: 'Bhaiya (Brother)',
    relationship: 'Brother',
    avatarColorHex: '#7C3AED',
    avatarInitials: 'BH',
    phoneNumber: '+919833344455',
    isSelf: false,
    createdAt: Date.now() - 30 * 86400000,
  },
  {
    id: 'm-didi',
    workspaceId: 'ws-family',
    name: 'Didi (Sister)',
    relationship: 'Sister',
    avatarColorHex: '#DB2777',
    avatarInitials: 'DI',
    phoneNumber: '+919844455566',
    isSelf: false,
    createdAt: Date.now() - 30 * 86400000,
  },
];

export const INITIAL_CATEGORIES: Category[] = [
  {
    id: 'c-groceries',
    workspaceId: 'ws-family',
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
    id: 'c-dairy',
    workspaceId: 'ws-family',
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
    id: 'c-dining',
    workspaceId: 'ws-family',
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
    id: 'c-transport',
    workspaceId: 'ws-family',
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
    id: 'c-bills',
    workspaceId: 'ws-family',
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
    id: 'c-medical',
    workspaceId: 'ws-family',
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
    id: 'c-rent',
    workspaceId: 'ws-family',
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
    id: 'c-salary',
    workspaceId: 'ws-family',
    name: 'Salary & Income',
    hindiName: 'वेतन व आय',
    type: 'INCOME',
    iconName: 'TrendingUp',
    colorHex: '#10B981',
    isSystemDefault: true,
    sortOrder: 8,
  },
  {
    id: 'c-udhaar',
    workspaceId: 'ws-family',
    name: 'Udhaar / Lending',
    hindiName: 'उधार खाता',
    type: 'UDHAAR',
    iconName: 'HandCoins',
    colorHex: '#F97316',
    isSystemDefault: true,
    sortOrder: 9,
  },
];

const now = Date.now();
const day = 86400000;

export const INITIAL_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-1',
    workspaceId: 'ws-family',
    amount: 75000,
    type: 'INCOME',
    timestamp: now - 11 * day,
    walletId: 'w-sbi',
    categoryId: 'c-salary',
    paidByMemberId: 'm-self',
    boughtForMemberId: 'm-self',
    vendor: 'Tech Corp India Ltd',
    note: 'Monthly salary credited',
    isVoiceLogged: false,
    isSmsParsed: true,
    rawSmsBody: 'SBI: Your A/C 4821 credited with Rs 75,000.00 on 01-Nov-26 via NEFT from TECH CORP',
    createdAt: now - 11 * day,
    updatedAt: now - 11 * day,
  },
  {
    id: 'tx-2',
    workspaceId: 'ws-family',
    amount: 15000,
    type: 'EXPENSE',
    timestamp: now - 10 * day,
    walletId: 'w-sbi',
    categoryId: 'c-rent',
    paidByMemberId: 'm-dad',
    boughtForMemberId: 'm-self',
    vendor: 'Gupta Landlord',
    note: 'House rent for November',
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: now - 10 * day,
    updatedAt: now - 10 * day,
  },
  {
    id: 'tx-3',
    workspaceId: 'ws-family',
    amount: 540,
    type: 'EXPENSE',
    timestamp: now - 4 * day,
    walletId: 'w-cash',
    categoryId: 'c-groceries',
    paidByMemberId: 'm-dad',
    boughtForMemberId: 'm-mom',
    vendor: 'Subzi Mandi Stall 4',
    note: 'Aloo, Pyaz, Tamatar and green sabzi',
    isVoiceLogged: true,
    isSmsParsed: false,
    createdAt: now - 4 * day,
    updatedAt: now - 4 * day,
  },
  {
    id: 'tx-4',
    workspaceId: 'ws-family',
    amount: 240,
    type: 'EXPENSE',
    timestamp: now - 3 * day,
    walletId: 'w-gpay',
    categoryId: 'c-dairy',
    paidByMemberId: 'm-bhaiya',
    boughtForMemberId: 'm-mom',
    vendor: 'Amul Milk Booth',
    note: '4 packets Amul Gold milk',
    isVoiceLogged: false,
    isSmsParsed: true,
    createdAt: now - 3 * day,
    updatedAt: now - 3 * day,
  },
  {
    id: 'tx-5',
    workspaceId: 'ws-family',
    amount: 2200,
    type: 'EXPENSE',
    timestamp: now - 2 * day,
    walletId: 'w-gpay',
    categoryId: 'c-transport',
    paidByMemberId: 'm-self',
    boughtForMemberId: 'm-self',
    vendor: 'Indian Oil Petrol Pump',
    note: 'Car full tank petrol',
    isVoiceLogged: false,
    isSmsParsed: true,
    rawSmsBody: 'Rs 2,200.00 spent on UPI from SBI 4821 to INDIAN OIL CORP',
    createdAt: now - 2 * day,
    updatedAt: now - 2 * day,
  },
  {
    id: 'tx-6',
    workspaceId: 'ws-family',
    amount: 1180,
    type: 'EXPENSE',
    timestamp: now - 1 * day,
    walletId: 'w-hdfc',
    categoryId: 'c-bills',
    paidByMemberId: 'm-self',
    boughtForMemberId: 'm-self',
    vendor: 'Airtel Broadband',
    note: 'Fiber 200Mbps bill',
    isVoiceLogged: false,
    isSmsParsed: true,
    createdAt: now - 1 * day,
    updatedAt: now - 1 * day,
  },
  {
    id: 'tx-7',
    workspaceId: 'ws-family',
    amount: 5000,
    type: 'UDHAAR_GIVEN',
    timestamp: now - 6 * day,
    walletId: 'w-sbi',
    categoryId: 'c-udhaar',
    paidByMemberId: 'm-dad',
    vendor: 'Sharma Ji (Neighbor)',
    note: 'Emergency medical loan to Sharma Ji',
    isSettled: false,
    dueDate: now + 14 * day,
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: now - 6 * day,
    updatedAt: now - 6 * day,
  },
  {
    id: 'tx-8',
    workspaceId: 'ws-family',
    amount: 1500,
    type: 'UDHAAR_TAKEN',
    timestamp: now - 5 * day,
    walletId: 'w-cash',
    categoryId: 'c-udhaar',
    paidByMemberId: 'm-bhaiya',
    vendor: 'Ramesh Kirana',
    note: 'Monthly credit tab at grocery store',
    isSettled: false,
    dueDate: now + 5 * day,
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: now - 5 * day,
    updatedAt: now - 5 * day,
  },
];

export const INITIAL_SUBSCRIPTIONS: Subscription[] = [
  {
    id: 'sub-1',
    workspaceId: 'ws-family',
    title: 'House Rent (Gupta Ji)',
    amount: 15000,
    frequency: 'MONTHLY',
    billingCycleDay: 1,
    nextDueDate: now + 18 * day,
    walletId: 'w-sbi',
    categoryId: 'c-rent',
    paidByMemberId: 'm-dad',
    autoLogEnabled: true,
    notifyBeforeDays: 2,
    isActive: true,
    createdAt: now - 30 * day,
  },
  {
    id: 'sub-2',
    workspaceId: 'ws-family',
    title: 'SBI Home Loan EMI',
    amount: 18450,
    frequency: 'MONTHLY',
    billingCycleDay: 5,
    nextDueDate: now + 22 * day,
    walletId: 'w-sbi',
    categoryId: 'c-bills',
    paidByMemberId: 'm-self',
    autoLogEnabled: true,
    notifyBeforeDays: 3,
    isActive: true,
    createdAt: now - 30 * day,
  },
  {
    id: 'sub-3',
    workspaceId: 'ws-family',
    title: 'Airtel Fiber 200Mbps',
    amount: 1180,
    frequency: 'MONTHLY',
    billingCycleDay: 15,
    nextDueDate: now + 3 * day,
    walletId: 'w-hdfc',
    categoryId: 'c-bills',
    paidByMemberId: 'm-self',
    autoLogEnabled: true,
    notifyBeforeDays: 2,
    isActive: true,
    createdAt: now - 30 * day,
  },
];

// Helper to access LocalStorage safely
export class LocalStorageDB {
  static getWorkspaces(): Workspace[] {
    const data = safeStorage.getItem(STORAGE_KEYS.WORKSPACES);
    if (!data) {
      this.saveWorkspaces(INITIAL_WORKSPACES);
      return INITIAL_WORKSPACES;
    }
    return JSON.parse(data);
  }

  static saveWorkspaces(list: Workspace[]) {
    safeStorage.setItem(STORAGE_KEYS.WORKSPACES, JSON.stringify(list));
  }

  static getActiveWorkspaceId(): string {
    const id = safeStorage.getItem(STORAGE_KEYS.ACTIVE_WORKSPACE_ID);
    return id || 'ws-family';
  }

  static setActiveWorkspaceId(id: string) {
    safeStorage.setItem(STORAGE_KEYS.ACTIVE_WORKSPACE_ID, id);
  }

  static getWallets(workspaceId?: string): Wallet[] {
    const data = safeStorage.getItem(STORAGE_KEYS.WALLETS);
    const list: Wallet[] = data ? JSON.parse(data) : INITIAL_WALLETS;
    if (!data) this.saveWallets(INITIAL_WALLETS);
    return workspaceId ? list.filter((w) => w.workspaceId === workspaceId) : list;
  }

  static saveWallets(list: Wallet[]) {
    safeStorage.setItem(STORAGE_KEYS.WALLETS, JSON.stringify(list));
  }

  static getMembers(workspaceId?: string): Member[] {
    const data = safeStorage.getItem(STORAGE_KEYS.MEMBERS);
    const list: Member[] = data ? JSON.parse(data) : INITIAL_MEMBERS;
    if (!data) this.saveMembers(INITIAL_MEMBERS);
    return workspaceId ? list.filter((m) => m.workspaceId === workspaceId) : list;
  }

  static saveMembers(list: Member[]) {
    safeStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify(list));
  }

  static getCategories(workspaceId?: string): Category[] {
    const data = safeStorage.getItem(STORAGE_KEYS.CATEGORIES);
    const list: Category[] = data ? JSON.parse(data) : INITIAL_CATEGORIES;
    if (!data) this.saveCategories(INITIAL_CATEGORIES);
    return workspaceId ? list.filter((c) => c.workspaceId === workspaceId) : list;
  }

  static saveCategories(list: Category[]) {
    safeStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(list));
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
    const data = safeStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
    const list: Transaction[] = data ? JSON.parse(data) : INITIAL_TRANSACTIONS;
    if (!data) this.saveTransactions(INITIAL_TRANSACTIONS);
    return workspaceId ? list.filter((t) => t.workspaceId === workspaceId) : list;
  }

  static saveTransactions(list: Transaction[]) {
    safeStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(list));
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

  static getSubscriptions(workspaceId?: string): Subscription[] {
    const data = safeStorage.getItem(STORAGE_KEYS.SUBSCRIPTIONS);
    const list: Subscription[] = data ? JSON.parse(data) : INITIAL_SUBSCRIPTIONS;
    if (!data) this.saveSubscriptions(INITIAL_SUBSCRIPTIONS);
    return workspaceId ? list.filter((s) => s.workspaceId === workspaceId) : list;
  }

  static saveSubscriptions(list: Subscription[]) {
    safeStorage.setItem(STORAGE_KEYS.SUBSCRIPTIONS, JSON.stringify(list));
  }

  static getSyncStatus(): SyncStatus {
    const data = safeStorage.getItem(STORAGE_KEYS.SYNC_STATUS);
    if (!data) {
      const initial: SyncStatus = {
        lastSyncedAt: Date.now() - 3600000,
        lastBackupHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        pendingChangesCount: 0,
        isSyncing: false,
        driveConnected: true,
        driveEmail: 'mujibrangrej28@gmail.com',
        backupSizeBytes: 42800,
        statusMessage: 'Synced to Google Drive AppData folder',
      };
      this.saveSyncStatus(initial);
      return initial;
    }
    return JSON.parse(data);
  }

  static saveSyncStatus(status: SyncStatus) {
    safeStorage.setItem(STORAGE_KEYS.SYNC_STATUS, JSON.stringify(status));
  }

  /**
   * Generates a complete JSON snapshot for Google Drive AppData (.bak)
   */
  static generateBackupSnapshot(): string {
    const snapshot = {
      version: 1,
      timestamp: Date.now(),
      workspaces: this.getWorkspaces(),
      wallets: this.getWallets(),
      members: this.getMembers(),
      categories: this.getCategories(),
      transactions: this.getTransactions(),
      subscriptions: this.getSubscriptions(),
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
        if (data.workspaces) this.saveWorkspaces(data.workspaces);
        if (data.wallets) this.saveWallets(data.wallets);
        if (data.members) this.saveMembers(data.members);
        if (data.categories) this.saveCategories(data.categories);
        if (data.transactions) this.saveTransactions(data.transactions);
        if (data.subscriptions) this.saveSubscriptions(data.subscriptions);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  static exportDatabaseState() {
    return {
      version: 1,
      timestamp: Date.now(),
      workspaces: this.getWorkspaces(),
      wallets: this.getWallets(),
      members: this.getMembers(),
      categories: this.getCategories(),
      transactions: this.getTransactions(),
      subscriptions: this.getSubscriptions(),
    };
  }

  static importDatabaseState(data: any): boolean {
    if (data && data.transactions && Array.isArray(data.transactions)) {
      if (data.workspaces) this.saveWorkspaces(data.workspaces);
      if (data.wallets) this.saveWallets(data.wallets);
      if (data.members) this.saveMembers(data.members);
      if (data.categories) this.saveCategories(data.categories);
      if (data.subscriptions) this.saveSubscriptions(data.subscriptions);
      this.saveTransactions(data.transactions);
      return true;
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

    const headers = [
      'Date',
      'Type',
      'Amount',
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
      `"${categoryMap.get(t.categoryId) || ''}"`,
      `"${walletMap.get(t.walletId) || ''}"`,
      `"${memberMap.get(t.paidByMemberId || '') || ''}"`,
      `"${memberMap.get(t.boughtForMemberId || '') || ''}"`,
      `"${t.vendor || ''}"`,
      `"${t.note || ''}"`,
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
