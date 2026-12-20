export type WorkspaceType = 'FAMILY' | 'BUSINESS' | 'PERSONAL';

export interface Workspace {
  id: string;
  name: string;
  type: WorkspaceType;
  currencyCode: string;
  currencySymbol: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt?: string | number;
}

export type WalletType = 'CASH' | 'BANK_ACCOUNT' | 'CREDIT_CARD' | 'UPI' | 'WALLET';

export interface Wallet {
  id: string;
  workspaceId: string;
  name: string;
  type: WalletType;
  initialBalance: number;
  accountNumberLast4?: string;
  colorHex: string;
  iconName: string;
  isExcludedFromTotal: boolean;
  isArchived: boolean;
  createdAt: number;
  updatedAt?: string | number;
}

export interface Member {
  id: string;
  workspaceId: string;
  name: string;
  relationship: string; // e.g. "Father", "Mother", "Self", "Brother", "Sister", "Friend"
  avatarColorHex: string;
  avatarInitials: string;
  phoneNumber?: string;
  isSelf: boolean;
  createdAt: number;
}

export type TransactionType =
  | 'EXPENSE'
  | 'INCOME'
  | 'TRANSFER'
  | 'UDHAAR_GIVEN'
  | 'UDHAAR_TAKEN';

export interface Category {
  id: string;
  workspaceId: string;
  name: string;
  hindiName: string;
  type: 'EXPENSE' | 'INCOME' | 'UDHAAR';
  iconName: string;
  colorHex: string;
  isSystemDefault: boolean;
  sortOrder: number;
  monthlyBudgetLimit?: number; // Optional monthly spending budget limit
}

export interface ReceiptFileRecord {
  id: string;
  fileName: string;
  compressedSizeBytes: number;
  originalSizeBytes: number;
  compressionRatio: number;
  mimeType: string;
  dataUrl: string;
  uploadedAt: number;
}


export type ItemUnit = 'kg' | 'gm' | 'ltr' | 'ml' | 'pcs' | 'pkt' | 'bag';

export interface ItemizedLineItem {
  id: string;
  itemName: string;
  quantity: number;
  unit: ItemUnit;
  rate: number;
  amount: number;
}

export interface Transaction {
  id: string;
  workspaceId: string;
  amount: number;
  type: TransactionType;
  timestamp: number; // Epoch MS
  walletId: string;
  destinationWalletId?: string; // for transfer
  categoryId: string;
  paidByMemberId?: string;
  boughtForMemberId?: string;
  paidBy?: string;
  boughtFor?: string;
  vendor?: string;
  shopName?: string;
  itemName?: string;
  quantity?: number;
  unit?: ItemUnit;
  rate?: number;
  items?: ItemizedLineItem[];
  counterpartyPhone?: string;
  note?: string;
  billingPeriod?: string;
  receiptImagePath?: string;
  isVoiceLogged: boolean;
  isSmsParsed: boolean;
  rawSmsBody?: string;
  isSettled?: boolean; // for udhaar
  dueDate?: number; // for udhaar / bills
  createdAt: number;
  updatedAt?: string | number;
}

export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export interface Subscription {
  id: string;
  workspaceId: string;
  title: string;
  amount: number;
  frequency: RecurrenceFrequency;
  billingCycleDay: number; // 1-31
  nextDueDate: number;
  walletId: string;
  categoryId: string;
  paidByMemberId?: string;
  autoLogEnabled: boolean;
  lastAutoLoggedMonth?: string; // YYYY-MM format
  notifyBeforeDays: number;
  isActive: boolean;
  createdAt: number;
  updatedAt?: string | number;
}

export interface SyncStatus {
  lastSyncedAt?: number;
  lastBackupHash?: string;
  pendingChangesCount: number;
  isSyncing: boolean;
  driveConnected: boolean;
  driveEmail?: string;
  backupSizeBytes: number;
  statusMessage: string;
}

export interface ParsedHinglishResult {
  rawText: string;
  amount: number | null;
  type: TransactionType;
  payerName: string | null;
  beneficiaryName: string | null;
  vendor: string | null;
  shopName?: string | null;
  itemName?: string | null;
  quantity?: number | null;
  unit?: ItemUnit | null;
  rate?: number | null;
  items?: ItemizedLineItem[];
  paymentMode?: 'CASH' | 'UPI';
  categorySuggestion: string | null;
  walletSuggestion: string | null;
  dateSuggestion?: number;
  confidence: number; // 0 to 1
}

export type Language = 'en' | 'hi';

export type AppMode = 'simple' | 'pro';

