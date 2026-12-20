import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Home,
  HandCoins,
  History,
  Plus,
  Camera,
  Eye,
  EyeOff,
  SlidersHorizontal,
  MessageSquare,
  Calendar as CalendarIcon,
  Repeat,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Pencil,
  Check,
  X,
  Trash2,
  ArrowDownLeft,
} from 'lucide-react';
import { App as CapacitorApp } from '@capacitor/app';
import {
  Workspace,
  Wallet,
  Member,
  Category,
  Transaction,
  TransactionType,
  Subscription,
  SyncStatus,
  Language,
  AppMode,
} from './types';
import { LocalStorageDB } from './db/storage';
import { Header } from './components/Header';
import { MonthYearFilter } from './components/WalletBar';
import { CategoryBreakdownChart } from './components/CategoryBreakdownChart';
import { FamilyKhataView } from './components/FamilyKhataView';
import { UdhaarKhataView } from './components/UdhaarKhataView';
import { RecurringView } from './components/RecurringView';
import { CalendarView } from './components/CalendarView';
import { TransactionListView } from './components/TransactionListView';
import { QuickAddModal, ManualEntryPrefill } from './components/QuickAddModal';
import { VoiceAiOverlay } from './components/VoiceAiOverlay';
import { FloatingRobotAssistant } from './components/FloatingRobotAssistant';
import { ManageSpacesModal } from './components/ManageSpacesModal';
import { BankSmsModal } from './components/BankSmsModal';
import { OcrReceiptModal } from './components/OcrReceiptModal';
import { SyncBackupModal } from './components/SyncBackupModal';
import { BiometricModal } from './components/BiometricModal';
import { AppWidgetModal } from './components/AppWidgetModal';
import { ReportModal } from './components/ReportModal';
import { WalletTransferModal } from './components/WalletTransferModal';
import { AddMemberModal } from './components/AddMemberModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { RecentTransactionsPreview } from './components/RecentTransactionsPreview';
import { SimpleModeView } from './components/SimpleModeView';
import { RobotFace } from './components/RobotFace';
import { ShopCalculatorModal } from './components/ShopCalculatorModal';
import { MilkTrackerModal } from './components/MilkTrackerModal';
import { StatementModal } from './components/StatementModal';
import {
  type MilkTrackerData,
  loadMilkTrackerData,
  saveMilkTrackerData,
  updateMilkConfig,
  hasMilkData,
  getTodayLocalYYYYMMDD,
  getCurrentLocalYYYYMM,
  getDayMilkEntry,
  getMonthMilkSummary,
  formatMilkQty,
} from './utils/milkTracker';
import { formatIndianCurrency } from './utils/formatters';
import { getTranslation } from './utils/i18n';
import { getDueAutoLogEntries, RecurringRule } from './utils/coreFixes';
import { getBotProfile, BotProfile, RobotExpressionState } from './utils/botProfile';
import { FastBotNavTab } from './utils/fastBotRouter';
import { checkServerGeminiStatus } from './utils/geminiClient';
import {
  loadPendingBillScans,
  type PendingBillScan,
} from './utils/offlineBillOcr';
import {
  type CloudRestoreAvailable,
  getDriveBridgeConfig,
  getAutoBackupEnabled,
  isDriveDirty,
  isAlreadySyncedDevice,
  getAllowEmptySync,
  getLastCloudBackupAt,
  getLastSyncError,
  getLocalEntryCount,
  isEmptyBackupBlockedError,
  computeDriveUiState,
  getBridgeAutoBackupDecision,
  recordRealMutation,
  clearDriveDirty,
  setLastSyncError,
  buildLocalSyncableState,
  applyMergedStateToStorage,
  fetchFromDriveResult,
  sanitizeSyncablePayloadForCloud,
  uploadPayloadToDrive,
  restoreFromDrive,
} from './utils/driveBridgeBackup';
import {
  type SyncableAppState,
  mergeCloudAndLocalState,
  recordDeletedTombstone,
  recordDeletedTombstones,
  clearDeletedTombstone,
  saveLedgerResetAt,
  loadLastCloudUpdatedAt,
  saveLastCloudUpdatedAt,
  stampRecordUpdatedAt,
} from './utils/multiDeviceSync';
import {
  getVisibleFeatures,
  saveVisibleFeatures,
  VISIBLE_FEATURE_ITEMS,
  type VisibleFeatures,
  type VisibleFeatureKey,
} from './utils/visibleFeatures';
import {
  type MemberProfile,
  loadMemberProfiles,
  saveMemberProfiles,
  loadBoughtForExtras,
  saveBoughtForExtras,
  loadDefaultPaidByMemberId,
  saveDefaultPaidByMemberId,
  getMemberShortBadge,
  syncMemberProfilesToWorkspaceMembers,
} from './utils/memberOptions';

export default function App() {
  // Navigation, Experience Mode & Persisted Localization
  const [appMode, setAppMode] = useState<AppMode>(() => LocalStorageDB.getAppMode());
  const [simpleSubTab, setSimpleSubTab] = useState<'HOME' | 'HISTORY'>('HOME');
  const [isSimpleModalOpen, setIsSimpleModalOpen] = useState(false);
  const [currentTab, setCurrentTab] = useState<
    'dashboard' | 'transactions' | 'family' | 'udhaar' | 'recurring' | 'calendar'
  >('dashboard');
  const [lang, setLang] = useState<Language>(() => LocalStorageDB.getLanguage());
  const [hideBalance, setHideBalance] = useState(false);
  const [visibleFeatures, setVisibleFeatures] = useState<VisibleFeatures>(() =>
    getVisibleFeatures()
  );
  const [showFeaturesChecklist, setShowFeaturesChecklist] = useState(false);
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [walletNameInput, setWalletNameInput] = useState('');
  const [milkData, setMilkData] = useState<MilkTrackerData>(() => loadMilkTrackerData());
  const [isMilkModalOpen, setIsMilkModalOpen] = useState(false);
  const [walletBalInput, setWalletBalInput] = useState('');

  const handleToggleVisibleFeature = (key: VisibleFeatureKey) => {
    setVisibleFeatures((prev) => {
      const updated = saveVisibleFeatures({ [key]: !prev[key] });
      if (key === 'udhaarTab' && !updated.udhaarTab) {
        if (currentTab === 'udhaar') setCurrentTab('dashboard');
      }
      return updated;
    });
  };

  const handleToggleLang = () => {
    setLang((prev) => {
      const next: Language = prev === 'en' ? 'hi' : 'en';
      LocalStorageDB.setLanguage(next);
      return next;
    });
  };

  const handleChangeAppMode = (mode: AppMode) => {
    LocalStorageDB.setAppMode(mode);
    setAppMode(mode);
  };

  // Selected Month/Year filter for Dashboard stats
  const [selectedPeriod, setSelectedPeriod] = useState<MonthYearFilter>(() => {
    const now = new Date();
    return { month: now.getMonth(), year: now.getFullYear() };
  });

  // Core Data States (initialized via v3 migration check at ₹0, Personal Space)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('ws-personal');
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [memberProfiles, setMemberProfiles] = useState<MemberProfile[]>(() =>
    loadMemberProfiles()
  );
  const [boughtForExtras, setBoughtForExtras] = useState<string[]>(() =>
    loadBoughtForExtras()
  );
  const [defaultPaidByMemberId, setDefaultPaidByMemberId] = useState<string | undefined>(() =>
    loadDefaultPaidByMemberId()
  );
  const [selectedMemberFilter, setSelectedMemberFilter] = useState<string>('all');
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    lastSyncedAt: undefined,
    isSyncing: false,
    driveConnected: false,
    driveEmail: undefined,
    backupSizeBytes: 0,
    statusMessage: 'Local Storage Only',
    pendingChangesCount: 0,
  });

  // Settings & Modals
  const [smsParserEnabled, setSmsParserEnabled] = useState(() =>
    LocalStorageDB.getSmsParserEnabled()
  );
  const [isLocked, setIsLocked] = useState(() => LocalStorageDB.getAppLockEnabled());
  const handleToggleSmsParser = (enabled: boolean) => {
    LocalStorageDB.setSmsParserEnabled(enabled);
    setSmsParserEnabled(enabled);
  };
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [manualEntryPrefill, setManualEntryPrefill] = useState<ManualEntryPrefill | null>(null);

  // Dedicated Voice AI Overlay, Fixed Bot Bottom Sheet & Manage Spaces
  const [isVoiceOverlayOpen, setIsVoiceOverlayOpen] = useState(false);
  const [isBotSheetOpen, setIsBotSheetOpen] = useState(false);
  const [botExpressionState, setBotExpressionState] = useState<RobotExpressionState>('idle');
  const [isManageSpacesOpen, setIsManageSpacesOpen] = useState(false);
  const [botProfile, setBotProfile] = useState<BotProfile>(() => getBotProfile());

  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  const [pendingBillScansCount, setPendingBillScansCount] = useState<number>(() =>
    loadPendingBillScans().length
  );
  const [pendingScanToProcess, setPendingScanToProcess] =
    useState<PendingBillScan | null>(null);
  const [isAppOnline, setIsAppOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );

  useEffect(() => {
    const onOnline = () => {
      setIsAppOnline(true);
      setPendingBillScansCount(loadPendingBillScans().length);
    };
    const onOffline = () => setIsAppOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleOpenPendingBillScan = () => {
    const scans = loadPendingBillScans();
    setPendingBillScansCount(scans.length);
    if (scans.length > 0) {
      setPendingScanToProcess(scans[0]);
      setIsOcrModalOpen(true);
    }
  };
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncModalTab, setSyncModalTab] = useState<'GENERAL' | 'BACKUP' | 'DEVELOPER'>('GENERAL');
  const [isStatementModalOpen, setIsStatementModalOpen] = useState(false);
  const [isWidgetModalOpen, setIsWidgetModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);

  // Shop Calculator Modal state & bidirectional integration
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [calculatorInitialAmount, setCalculatorInitialAmount] = useState<string>('');
  const [calculatorSource, setCalculatorSource] = useState<'header' | 'quickAdd' | 'simple'>('header');
  const calculatorSourceRef = useRef<'header' | 'quickAdd' | 'simple'>(calculatorSource);
  calculatorSourceRef.current = calculatorSource;
  const appModeRef = useRef<AppMode>(appMode);
  appModeRef.current = appMode;
  const [quickAddExternalCalcPrice, setQuickAddExternalCalcPrice] = useState<{
    amount: number;
    seq: number;
  } | null>(null);
  const [simpleExternalCalcPrice, setSimpleExternalCalcPrice] = useState<{
    amount: number;
    mode: 'apply' | 'open';
    seq: number;
  } | null>(null);

  // Undo delete support (strict 5-second auto-dismiss timer)
  const [recentlyDeletedTx, setRecentlyDeletedTx] = useState<Transaction | null>(null);
  const [undoToastSeq, setUndoToastSeq] = useState(0);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const processMonthlyAutoLogs = () => {
    const allSubs = LocalStorageDB.getSubscriptions();
    if (allSubs.length === 0) return;

    const rules: RecurringRule[] = allSubs.map((sub) => ({
      id: sub.id,
      title: sub.title,
      amount: sub.amount,
      type: 'expense',
      walletId: sub.walletId,
      category: sub.categoryId,
      dueDay: sub.billingCycleDay,
      autoLog: Boolean(sub.isActive && sub.autoLogEnabled),
      lastLoggedMonth: sub.lastAutoLoggedMonth,
    }));

    const { currentMonth, dueRules } = getDueAutoLogEntries(rules, new Date());
    if (dueRules.length === 0) return;

    const existingTxIds = new Set(LocalStorageDB.getTransactions().map((t) => t.id));
    const dueIds = new Set(dueRules.map((r) => r.id));

    allSubs.forEach((sub) => {
      if (!dueIds.has(sub.id)) return;
      const autoTxId = `tx-autolog-${sub.id}-${currentMonth}`;
      if (!existingTxIds.has(autoTxId)) {
        const autoTx: Transaction = {
          id: autoTxId,
          workspaceId: sub.workspaceId,
          amount: sub.amount,
          type: 'EXPENSE',
          timestamp: Date.now(),
          walletId: sub.walletId,
          categoryId: sub.categoryId,
          paidByMemberId: sub.paidByMemberId,
          vendor: sub.title,
          note: `Auto-logged monthly recurring bill (${currentMonth})`,
          isVoiceLogged: false,
          isSmsParsed: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        LocalStorageDB.addTransactionWithBalance(autoTx);
      }
    });

    const updatedSubs = allSubs.map((sub) =>
      dueIds.has(sub.id) ? { ...sub, lastAutoLoggedMonth: currentMonth } : sub
    );
    LocalStorageDB.saveSubscriptions(updatedSubs);
  };

  // Load initial data (pass suppressDirty on initial hydration, resume, or restore)
  const loadData = (opts?: { suppressDirty?: boolean }) => {
    if (opts?.suppressDirty) {
      suppressDirtyRef.current = true;
    }
    LocalStorageDB.ensureMigrated();
    processMonthlyAutoLogs();
    const ws = LocalStorageDB.getWorkspaces();
    const activeId = LocalStorageDB.getActiveWorkspaceId();
    setWorkspaces(ws);
    setActiveWorkspaceId(activeId);

    setWallets(LocalStorageDB.getWallets(activeId));
    setMembers(LocalStorageDB.getMembers(activeId));
    setMemberProfiles(loadMemberProfiles());
    setBoughtForExtras(loadBoughtForExtras());
    setDefaultPaidByMemberId(loadDefaultPaidByMemberId());
    setCategories(LocalStorageDB.getCategories(activeId));
    setTransactions(LocalStorageDB.getTransactions(activeId));
    setSubscriptions(LocalStorageDB.getSubscriptions(activeId));
    setSyncStatus(LocalStorageDB.getSyncStatus());
    setMilkData(loadMilkTrackerData());
  };

  useEffect(() => {
    loadData({ suppressDirty: true });
    void checkServerGeminiStatus();

    // Anti-kill lifecycle sync hook & Auto-Lock on background/resume
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        LocalStorageDB.generateBackupSnapshot();
        if (LocalStorageDB.getAppLockEnabled()) {
          setIsLocked(true);
        }
      } else if (document.visibilityState === 'visible') {
        const prevTxCount = LocalStorageDB.getTransactions(LocalStorageDB.getActiveWorkspaceId()).length;
        processMonthlyAutoLogs();
        const nextTx = LocalStorageDB.getTransactions(LocalStorageDB.getActiveWorkspaceId());
        if (nextTx.length !== prevTxCount) {
          suppressDirtyRef.current = true;
          setTransactions(nextTx);
          setSubscriptions(LocalStorageDB.getSubscriptions(LocalStorageDB.getActiveWorkspaceId()));
          setWallets(LocalStorageDB.getWallets(LocalStorageDB.getActiveWorkspaceId()));
        }
        setSyncStatus(LocalStorageDB.getSyncStatus());
      }
    };

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        LocalStorageDB.generateBackupSnapshot();
        if (LocalStorageDB.getAppLockEnabled()) {
          setIsLocked(true);
        }
      } else {
        setSyncStatus(LocalStorageDB.getSyncStatus());
      }
    })
      .then((h) => {
        appStateHandle = h;
      })
      .catch(() => {
        // Ignore on web browsers
      });

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      appStateHandle?.remove().catch(() => {});
    };
  }, []);

  // Hardware Android Back Button & Escape key handler: close any open modal before exiting the app
  useEffect(() => {
    const closeTopModalIfOpen = (): boolean => {
      if (isCalculatorOpen) {
        setIsCalculatorOpen(false);
        return true;
      }
      if (isBotSheetOpen) {
        setIsBotSheetOpen(false);
        return true;
      }
      if (isVoiceOverlayOpen) {
        setIsVoiceOverlayOpen(false);
        return true;
      }
      if (isQuickAddOpen) {
        setIsQuickAddOpen(false);
        setEditingTransaction(null);
        setManualEntryPrefill(null);
        return true;
      }
      if (isManageSpacesOpen) {
        setIsManageSpacesOpen(false);
        return true;
      }
      if (isStatementModalOpen) {
        setIsStatementModalOpen(false);
        return true;
      }
      if (isSyncModalOpen) {
        setIsSyncModalOpen(false);
        return true;
      }
      if (isSmsModalOpen) {
        setIsSmsModalOpen(false);
        return true;
      }
      if (isOcrModalOpen) {
        setIsOcrModalOpen(false);
        return true;
      }
      if (isWidgetModalOpen) {
        setIsWidgetModalOpen(false);
        return true;
      }
      if (isReportModalOpen) {
        setIsReportModalOpen(false);
        return true;
      }
      if (isTransferModalOpen) {
        setIsTransferModalOpen(false);
        return true;
      }
      if (isAddMemberModalOpen) {
        setIsAddMemberModalOpen(false);
        return true;
      }
      return false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTopModalIfOpen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    let listenerHandle: { remove: () => Promise<void> } | null = null;
    CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const handled = closeTopModalIfOpen();
      if (!handled) {
        if (currentTab !== 'dashboard') {
          setCurrentTab('dashboard');
        } else if (!canGoBack) {
          CapacitorApp.exitApp();
        }
      }
    })
      .then((h) => {
        listenerHandle = h;
      })
      .catch(() => {
        // Ignore on web browsers where native CapacitorApp listener is no-op
      });

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (listenerHandle) {
        listenerHandle.remove().catch(() => {});
      }
    };
  }, [
    isCalculatorOpen,
    isBotSheetOpen,
    isVoiceOverlayOpen,
    isQuickAddOpen,
    isManageSpacesOpen,
    isStatementModalOpen,
    isSyncModalOpen,
    isSmsModalOpen,
    isOcrModalOpen,
    isWidgetModalOpen,
    isReportModalOpen,
    isTransferModalOpen,
    isAddMemberModalOpen,
    currentTab,
  ]);

  const handleSelectWorkspace = (id: string) => {
    LocalStorageDB.setActiveWorkspaceId(id);
    setActiveWorkspaceId(id);
    setWallets(LocalStorageDB.getWallets(id));
    setMembers(LocalStorageDB.getMembers(id));
    setCategories(LocalStorageDB.getCategories(id));
    setTransactions(LocalStorageDB.getTransactions(id));
    setSubscriptions(LocalStorageDB.getSubscriptions(id));
  };

  // Customizable Space CRUD Handlers
  const handleAddWorkspace = (name: string) => {
    const created = LocalStorageDB.addWorkspace(name);
    mutationVersionRef.current += 1;
    handleSelectWorkspace(created.id);
    setWorkspaces(LocalStorageDB.getWorkspaces());
  };

  const handleRenameWorkspace = (id: string, newName: string) => {
    const iso = new Date().toISOString();
    const updated = LocalStorageDB.getWorkspaces().map((ws) =>
      ws.id === id ? { ...ws, name: newName.trim() || ws.name, updatedAt: iso } : ws
    );
    LocalStorageDB.saveWorkspaces(updated);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleDeleteWorkspace = (id: string) => {
    const iso = new Date().toISOString();
    const idsToTombstone = [
      id,
      ...LocalStorageDB.getWallets()
        .filter((w) => w.workspaceId === id)
        .map((w) => w.id),
      ...LocalStorageDB.getTransactions()
        .filter((t) => t.workspaceId === id)
        .map((t) => t.id),
      ...LocalStorageDB.getSubscriptions()
        .filter((s) => s.workspaceId === id)
        .map((s) => s.id),
    ];
    recordDeletedTombstones(idsToTombstone, iso);
    LocalStorageDB.deleteWorkspace(id);
    mutationVersionRef.current += 1;
    loadData();
  };

  // Transaction CRUD with atomic wallet balance recalculation + ISO updatedAt & tombstones
  const handleSaveTransaction = (tx: Transaction) => {
    const iso = new Date().toISOString();
    const scopedTx: Transaction = stampRecordUpdatedAt(
      {
        ...tx,
        workspaceId: tx.workspaceId || activeWorkspaceId,
      },
      iso
    );
    clearDeletedTombstone(scopedTx.id);
    LocalStorageDB.addTransactionWithBalance(scopedTx);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleUpdateTransaction = (tx: Transaction) => {
    const iso = new Date().toISOString();
    const scopedTx: Transaction = stampRecordUpdatedAt(
      {
        ...tx,
        workspaceId: tx.workspaceId || activeWorkspaceId,
      },
      iso
    );
    clearDeletedTombstone(scopedTx.id);
    LocalStorageDB.updateTransactionWithBalance(scopedTx);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleDeleteTransaction = (id: string) => {
    const deleted = LocalStorageDB.deleteTransactionWithBalance(id);
    if (deleted) {
      recordDeletedTombstone(id, new Date().toISOString());
      mutationVersionRef.current += 1;
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
      setRecentlyDeletedTx(deleted);
      setUndoToastSeq((s) => s + 1);
      undoTimerRef.current = setTimeout(() => {
        setRecentlyDeletedTx(null);
        undoTimerRef.current = null;
      }, 5000);
      loadData();
    }
  };

  const handleUndoDelete = () => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    if (recentlyDeletedTx) {
      // CRITICAL 5-Second UNDO Rule: clear tombstone AND bump updatedAt so restored entry beats any older tombstone
      const iso = new Date().toISOString();
      clearDeletedTombstone(recentlyDeletedTx.id);
      const restored = stampRecordUpdatedAt(recentlyDeletedTx, iso);
      LocalStorageDB.addTransactionWithBalance(restored);
      mutationVersionRef.current += 1;
      setRecentlyDeletedTx(null);
      loadData();
    }
  };

  const handleUpdateCategory = (category: Category) => {
    LocalStorageDB.updateCategory(category);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleUpdateWalletBalance = (walletId: string, newBalance: number) => {
    const iso = new Date().toISOString();
    LocalStorageDB.updateWalletBalance(walletId, newBalance);
    const stamped = LocalStorageDB.getWallets().map((w) =>
      w.id === walletId ? { ...w, updatedAt: iso } : w
    );
    LocalStorageDB.saveWallets(stamped);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleRenameWallet = (walletId: string, newName: string) => {
    const iso = new Date().toISOString();
    LocalStorageDB.renameWallet(walletId, newName);
    const stamped = LocalStorageDB.getWallets().map((w) =>
      w.id === walletId ? { ...w, updatedAt: iso } : w
    );
    LocalStorageDB.saveWallets(stamped);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleDeleteWallet = (walletId: string) => {
    recordDeletedTombstone(walletId, new Date().toISOString());
    LocalStorageDB.deleteWallet(walletId, activeWorkspaceId);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleCreateCustomWallet = (name: string): Wallet => {
    const newWallet: Wallet = stampRecordUpdatedAt({
      id: `w-custom-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      name,
      type: 'CASH',
      initialBalance: 0,
      colorHex: '#059669',
      iconName: 'Wallet',
      isExcludedFromTotal: false,
      isArchived: false,
      createdAt: Date.now(),
      updatedAt: new Date().toISOString(),
    });
    LocalStorageDB.addWallet(newWallet);
    mutationVersionRef.current += 1;
    loadData();
    return newWallet;
  };

  const handleCreateCustomCategory = (name: string, txType: TransactionType): Category => {
    const catType: Category['type'] =
      txType === 'INCOME'
        ? 'INCOME'
        : txType === 'UDHAAR_GIVEN' || txType === 'UDHAAR_TAKEN'
        ? 'UDHAAR'
        : 'EXPENSE';
    const newCat: Category = {
      id: `c-custom-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      name,
      hindiName: name,
      type: catType,
      iconName: 'Tag',
      colorHex: '#0D9488',
      isSystemDefault: false,
      sortOrder: categories.length + 1,
    };
    LocalStorageDB.addCategory(newCat);
    mutationVersionRef.current += 1;
    loadData();
    return newCat;
  };

  const handleResetAllToZero = () => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const iso = new Date().toISOString();
    const clearedIds = LocalStorageDB.getTransactions().map((t) => t.id);
    if (clearedIds.length > 0) {
      recordDeletedTombstones(clearedIds, iso);
    }
    saveLedgerResetAt(iso);
    LocalStorageDB.resetAllDataToZero();
    mutationVersionRef.current += 1;
    setRecentlyDeletedTx(null);
    loadData();
  };

  const handleSaveTransfer = (
    sourceWalletId: string,
    destWalletId: string,
    amount: number,
    note?: string
  ) => {
    const allWallets = LocalStorageDB.getWallets(activeWorkspaceId);
    const src = allWallets.find((w) => w.id === sourceWalletId);
    const dst = allWallets.find((w) => w.id === destWalletId);

    const newTx: Transaction = stampRecordUpdatedAt({
      id: `tx-xfer-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount,
      type: 'TRANSFER',
      timestamp: Date.now(),
      walletId: sourceWalletId,
      destinationWalletId: destWalletId,
      categoryId: categories[0]?.id || 'c-bills',
      vendor: `Transfer: ${src?.name || 'Source'} → ${dst?.name || 'Destination'}`,
      note: note || `Transferred from ${src?.name} to ${dst?.name}`,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: new Date().toISOString(),
    });
    LocalStorageDB.addTransactionWithBalance(newTx);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleAddWallet = (wallet: Wallet) => {
    LocalStorageDB.addWallet(stampRecordUpdatedAt(wallet));
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleAddMember = (member: Member) => {
    const allMembers = LocalStorageDB.getMembers();
    allMembers.push(member);
    LocalStorageDB.saveMembers(allMembers);
    mutationVersionRef.current += 1;
    loadData();
  };

  const handleChangeMemberProfiles = (nextProfiles: MemberProfile[]) => {
    const nowIso = new Date().toISOString();
    const saved = saveMemberProfiles(nextProfiles, { updatedAt: nowIso, markDirty: true });
    setMemberProfiles(saved);

    // If the currently saved default member was deleted, reassign to first remaining member
    if (
      defaultPaidByMemberId &&
      !saved.some((p) => p.id === defaultPaidByMemberId) &&
      saved[0]?.id
    ) {
      const nextDefaultId = saveDefaultPaidByMemberId(saved[0].id, {
        updatedAt: nowIso,
        markDirty: true,
      });
      setDefaultPaidByMemberId(nextDefaultId);
    }

    // Keep workspace Member records aligned so existing Family Khata / Reports / CSV stay connected
    const allMembers = LocalStorageDB.getMembers();
    const wsId = activeWorkspaceIdRef.current;
    const otherMembers = allMembers.filter((m) => m.workspaceId !== wsId);
    const existingWsMembers = allMembers.filter((m) => m.workspaceId === wsId);
    const projected = syncMemberProfilesToWorkspaceMembers(saved, existingWsMembers, wsId);
    LocalStorageDB.saveMembers([...otherMembers, ...projected]);
    setMembers(projected);

    mutationVersionRef.current += 1;
    recordRealMutation(Boolean(cloudRestoreAvailableRef.current), nowIso);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hisab:local-data-dirty'));
    }
    setSyncStatus(LocalStorageDB.getSyncStatus());
  };

  const handleChangeDefaultPaidByMemberId = (id: string) => {
    const nowIso = new Date().toISOString();
    const savedId = saveDefaultPaidByMemberId(id, { updatedAt: nowIso, markDirty: true });
    setDefaultPaidByMemberId(savedId);
    mutationVersionRef.current += 1;
    recordRealMutation(Boolean(cloudRestoreAvailableRef.current), nowIso);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hisab:local-data-dirty'));
    }
    setSyncStatus(LocalStorageDB.getSyncStatus());
  };

  useEffect(() => {
    if (selectedMemberFilter === 'all') return;
    if (!memberProfiles.some((p) => p.id === selectedMemberFilter)) {
      setSelectedMemberFilter('all');
    }
  }, [memberProfiles, selectedMemberFilter]);

  const handleChangeBoughtForExtras = (nextExtras: string[]) => {
    const nowIso = new Date().toISOString();
    const saved = saveBoughtForExtras(nextExtras, { updatedAt: nowIso, markDirty: true });
    setBoughtForExtras(saved);
    mutationVersionRef.current += 1;
    recordRealMutation(Boolean(cloudRestoreAvailableRef.current), nowIso);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hisab:local-data-dirty'));
    }
    setSyncStatus(LocalStorageDB.getSyncStatus());
  };

  const [cloudRestoreAvailable, setCloudRestoreAvailable] = useState<CloudRestoreAvailable | null>(null);
  const [restoreBannerDismissed, setRestoreBannerDismissed] = useState(false);
  const [isRestoringFromBanner, setIsRestoringFromBanner] = useState(false);
  const [syncBlockedEmpty, setSyncBlockedEmpty] = useState(false);
  const [syncToastMsg, setSyncToastMsg] = useState<string | null>(null);
  const syncToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cloudRestoreAvailableRef = useRef<CloudRestoreAvailable | null>(null);
  const hasCheckedStartupCloudRef = useRef(false);
  const isHydratedRef = useRef(false);
  const suppressDirtyRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncBlockedEmptyRef = useRef(false);

  // Race-free multi-device sync refs
  const latestStateRef = useRef<SyncableAppState | null>(null);
  const mutationVersionRef = useRef(0);
  const activeWorkspaceIdRef = useRef(activeWorkspaceId);
  const botExpressionStateRef = useRef<RobotExpressionState>(botExpressionState);
  const isGeneratingPdfRef = useRef(false);
  const lastAutoPullAtRef = useRef(0);
  const langRef = useRef<Language>(lang);

  useEffect(() => {
    cloudRestoreAvailableRef.current = cloudRestoreAvailable;
  }, [cloudRestoreAvailable]);

  useEffect(() => {
    syncBlockedEmptyRef.current = syncBlockedEmpty;
  }, [syncBlockedEmpty]);

  useEffect(() => {
    activeWorkspaceIdRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  useEffect(() => {
    botExpressionStateRef.current = botExpressionState;
  }, [botExpressionState]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    latestStateRef.current = buildLocalSyncableState();
  }, [transactions, subscriptions, wallets, workspaces, milkData, appMode, lang, botProfile]);

  useEffect(() => {
    return () => {
      if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
    };
  }, []);

  const showSyncToast = (msg: string) => {
    if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
    setSyncToastMsg(msg);
    syncToastTimerRef.current = setTimeout(() => {
      setSyncToastMsg(null);
      syncToastTimerRef.current = null;
    }, 3500);
  };

  const cancelQueuedAutoSync = () => {
    if (autoSyncTimerRef.current) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  };

  const acquireSyncLock = (): boolean => {
    cancelQueuedAutoSync();
    if (syncInFlightRef.current) return false;
    syncInFlightRef.current = true;
    setSyncStatus((prev) => ({ ...prev, isSyncing: true }));
    return true;
  };

  const releaseSyncLock = () => {
    syncInFlightRef.current = false;
    syncDriveStatusSnapshot();
  };

  const syncDriveStatusSnapshot = () => {
    const cfg = getDriveBridgeConfig();
    const lastIso = getLastCloudBackupAt();
    const lastErr = getLastSyncError();
    const dirty = isDriveDirty();
    const hasConflict = Boolean(cloudRestoreAvailableRef.current);
    const uiState = computeDriveUiState({
      isConfigured: cfg.isConfigured,
      isSyncing: syncInFlightRef.current,
      syncBlockedEmpty: syncBlockedEmptyRef.current,
      cloudRestoreAvailable: hasConflict,
      lastError: lastErr,
      dirty,
    });
    const statusMessage =
      uiState === 'syncing'
        ? 'Syncing...'
        : uiState === 'blocked_empty'
        ? 'Sync Blocked — Action Needed'
        : uiState === 'restore_available'
        ? 'Sync Blocked — Action Needed'
        : uiState === 'error'
        ? lastErr || 'Sync Failed'
        : uiState === 'pending'
        ? 'Pending Sync'
        : uiState === 'synced'
        ? 'Drive Auto-Backup Active'
        : 'Local Storage Only';

    const updated: SyncStatus = {
      lastSyncedAt: lastIso ? new Date(lastIso).getTime() : undefined,
      isSyncing: syncInFlightRef.current,
      driveConnected: cfg.isConfigured,
      driveEmail: undefined,
      backupSizeBytes: new Blob([LocalStorageDB.generateBackupSnapshot()]).size,
      pendingChangesCount: dirty ? 1 : 0,
      statusMessage,
    };
    LocalStorageDB.saveSyncStatus(updated);
    setSyncStatus(updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hisab:drive-sync-updated'));
    }
  };

  // Restore handler: suppresses dirty-tracking useEffect on the post-restore render pass
  const handleDataRestored = () => {
    cancelQueuedAutoSync();
    suppressDirtyRef.current = true;
    setSyncBlockedEmpty(false);
    syncBlockedEmptyRef.current = false;
    setCloudRestoreAvailable(null);
    cloudRestoreAvailableRef.current = null;
    loadData({ suppressDirty: true });
    setAppMode(LocalStorageDB.getAppMode());
    setLang(LocalStorageDB.getLanguage());
    setBotProfile(getBotProfile());
    latestStateRef.current = buildLocalSyncableState();
    syncDriveStatusSnapshot();
  };

  /**
   * Race-free Multi-Device 2-Way Auto-Sync (Pull -> Merge -> Push).
   * Safety Rule #1: NEVER push when pull fails.
   * Safety Rule #2: Re-read freshest local state AFTER pull resolves & guard clearDriveDirty with mutationVersionRef.
   */
  const syncNow = async (opts?: {
    reason?: 'manual' | 'auto-push' | 'auto-pull' | 'launch' | 'online';
    forceEmpty?: boolean;
  }) => {
    const reason = opts?.reason || 'manual';
    const forceEmpty = Boolean(opts?.forceEmpty);
    cancelQueuedAutoSync();
    if (syncInFlightRef.current) return;
    if (reason !== 'manual') {
      if (botExpressionStateRef.current === 'listening' || isGeneratingPdfRef.current) {
        return;
      }
    }

    const cfg = getDriveBridgeConfig();
    if (!cfg.isConfigured) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    syncInFlightRef.current = true;
    setSyncStatus((prev) => ({ ...prev, isSyncing: true }));
    let followUpNeeded = false;

    try {
      lastAutoPullAtRef.current = Date.now();
      const pullRes = await fetchFromDriveResult(cfg.url, cfg.pin);

      // CRITICAL Safety Rule #1: Abort immediately if pull failed — NEVER overwrite Drive blindly
      if (pullRes.status === 'error') {
        if (reason !== 'auto-pull' && reason !== 'launch') {
          setLastSyncError(pullRes.error);
        }
        return;
      }

      // CRITICAL Safety Rule #2: Capture freshest state & mutation version AFTER pull resolves
      const versionBeforeUpload = mutationVersionRef.current;
      const freshLocal = buildLocalSyncableState();
      latestStateRef.current = freshLocal;
      const dirtyNow = isDriveDirty();
      const currentLang = langRef.current;

      if (pullRes.status === 'ok') {
        const cloudData = pullRes.data;
        const cloudUpdatedAt = pullRes.updatedAt || cloudData.updatedAt;
        const cloudHasData =
          cloudData.transactions.length > 0 ||
          cloudData.udhaar.length > 0 ||
          hasMilkData(cloudData.milkTracker);

        const isBrandNewEmptyInstall =
          freshLocal.transactions.length === 0 &&
          freshLocal.udhaar.length === 0 &&
          !hasMilkData(freshLocal.milkTracker) &&
          !getLastCloudBackupAt();

        // Brand-new empty install hydration: pull cloud data + UI preferences seamlessly
        if (isBrandNewEmptyInstall && cloudHasData) {
          suppressDirtyRef.current = true;
          applyMergedStateToStorage(cloudData as unknown as SyncableAppState, {
            applyUiPreferences: true,
            cloudUpdatedAt,
          });
          setCloudRestoreAvailable(null);
          cloudRestoreAvailableRef.current = null;
          setSyncBlockedEmpty(false);
          syncBlockedEmptyRef.current = false;
          clearDriveDirty(cloudUpdatedAt || new Date().toISOString());
          loadData({ suppressDirty: true });
          setAppMode(LocalStorageDB.getAppMode());
          setLang(LocalStorageDB.getLanguage());
          setBotProfile(getBotProfile());
          showSyncToast(
            currentLang === 'hi'
              ? '☁️ Google Drive से खाता सिंक हो गया'
              : '☁️ Account synced from Google Drive'
          );
          return;
        }

        // Fast skip if cloud hasn't changed and local is clean
        if (
          !dirtyNow &&
          reason === 'auto-pull' &&
          cloudUpdatedAt &&
          cloudUpdatedAt === loadLastCloudUpdatedAt()
        ) {
          return;
        }

        const mergeRes = mergeCloudAndLocalState(
          freshLocal,
          cloudData as unknown as SyncableAppState,
          { activeSpaceId: activeWorkspaceIdRef.current }
        );

        if (mergeRes.localChanged) {
          suppressDirtyRef.current = true;
          applyMergedStateToStorage(mergeRes.mergedState, {
            nextActiveSpaceId: mergeRes.nextActiveSpaceId,
            applyUiPreferences: false,
            cloudUpdatedAt,
          });
          setCloudRestoreAvailable(null);
          cloudRestoreAvailableRef.current = null;
          loadData({ suppressDirty: true });
          latestStateRef.current = buildLocalSyncableState();

          const totalRemoteChanges =
            mergeRes.addedCount + mergeRes.updatedCount + mergeRes.deletedCount;
          if (totalRemoteChanges > 0 && reason !== 'launch') {
            showSyncToast(
              currentLang === 'hi'
                ? `🔄 दूसरे फोन से ${totalRemoteChanges} बदलाव सिंक हुए`
                : `🔄 Synced ${totalRemoteChanges} update${totalRemoteChanges > 1 ? 's' : ''} from another device`
            );
          }
        } else if (cloudUpdatedAt) {
          saveLastCloudUpdatedAt(cloudUpdatedAt);
        }

        const shouldPush = mergeRes.cloudNeedsPush || forceEmpty;
        if (shouldPush) {
          const mergedCount =
            mergeRes.mergedState.transactions.length + mergeRes.mergedState.udhaar.length;
          const alreadySynced = isAlreadySyncedDevice(false);
          const allowEmpty = getAllowEmptySync() || forceEmpty;
          if (
            mergedCount === 0 &&
            !hasMilkData(mergeRes.mergedState.milkTracker) &&
            !allowEmpty &&
            !alreadySynced
          ) {
            setSyncBlockedEmpty(true);
            syncBlockedEmptyRef.current = true;
            return;
          }

          const payload = sanitizeSyncablePayloadForCloud(mergeRes.mergedState);
          const upRes = await uploadPayloadToDrive(
            cfg.url,
            cfg.pin,
            payload,
            forceEmpty || (mergedCount === 0 && allowEmpty),
            fetch,
            undefined,
            { skipClearDirty: true }
          );
          if (upRes.ok) {
            setSyncBlockedEmpty(false);
            syncBlockedEmptyRef.current = false;
            setCloudRestoreAvailable(null);
            cloudRestoreAvailableRef.current = null;
            if (mutationVersionRef.current === versionBeforeUpload) {
              clearDriveDirty(upRes.updatedAt);
            } else {
              followUpNeeded = true;
            }
          } else if (isEmptyBackupBlockedError(upRes.error)) {
            setSyncBlockedEmpty(true);
            syncBlockedEmptyRef.current = true;
          }
        } else if (mutationVersionRef.current === versionBeforeUpload && !forceEmpty) {
          clearDriveDirty(cloudUpdatedAt || new Date().toISOString());
          setSyncBlockedEmpty(false);
          syncBlockedEmptyRef.current = false;
        }
      } else {
        // Cloud is empty
        if (reason === 'auto-pull' && !dirtyNow) return;
        const localCount = freshLocal.transactions.length + freshLocal.udhaar.length;
        const shouldPushEmpty =
          localCount > 0 ||
          hasMilkData(freshLocal.milkTracker) ||
          forceEmpty ||
          (isAlreadySyncedDevice(false) && getAllowEmptySync());
        if (!shouldPushEmpty) return;

        const payload = sanitizeSyncablePayloadForCloud(freshLocal);
        const upRes = await uploadPayloadToDrive(
          cfg.url,
          cfg.pin,
          payload,
          forceEmpty || (localCount === 0 && getAllowEmptySync()),
          fetch,
          undefined,
          { skipClearDirty: true }
        );
        if (upRes.ok) {
          setSyncBlockedEmpty(false);
          syncBlockedEmptyRef.current = false;
          if (mutationVersionRef.current === versionBeforeUpload) {
            clearDriveDirty(upRes.updatedAt);
          } else {
            followUpNeeded = true;
          }
        } else if (isEmptyBackupBlockedError(upRes.error)) {
          setSyncBlockedEmpty(true);
          syncBlockedEmptyRef.current = true;
        }
      }
    } finally {
      syncInFlightRef.current = false;
      syncDriveStatusSnapshot();
      if (followUpNeeded && typeof navigator !== 'undefined' && navigator.onLine) {
        autoSyncTimerRef.current = setTimeout(() => {
          autoSyncTimerRef.current = null;
          void syncNow({ reason: 'auto-push' });
        }, 1500);
      }
    }
  };

  const handleTriggerSync = async (forceEmpty = false) => {
    await syncNow({ reason: 'manual', forceEmpty });
  };

  const handleBannerRestoreNow = async () => {
    cancelQueuedAutoSync();
    const cfg = getDriveBridgeConfig();
    if (!cfg.isConfigured || isRestoringFromBanner || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsRestoringFromBanner(true);
    setSyncStatus((prev) => ({ ...prev, isSyncing: true }));
    try {
      const res = await restoreFromDrive(cfg.url, cfg.pin);
      if (res.ok) {
        setRestoreBannerDismissed(false);
        handleDataRestored();
      } else {
        setSyncModalTab('BACKUP');
        setIsSyncModalOpen(true);
      }
    } finally {
      syncInFlightRef.current = false;
      setIsRestoringFromBanner(false);
      syncDriveStatusSnapshot();
    }
  };

  // App Launch Auto-Sync (hydrates brand-new installs automatically & merges existing phones)
  useEffect(() => {
    if (hasCheckedStartupCloudRef.current) return;
    hasCheckedStartupCloudRef.current = true;

    const cfg = getDriveBridgeConfig();
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : false;
    if (!isOnline || !cfg.isConfigured || !getAutoBackupEnabled()) return;

    void syncNow({ reason: 'launch' });
  }, []);

  // Track real user mutations across ALL persisted state without triggering on startup or restore
  useEffect(() => {
    if (!isHydratedRef.current) {
      if (workspaces.length === 0) return;
      isHydratedRef.current = true;
      suppressDirtyRef.current = false;
      return;
    }
    if (suppressDirtyRef.current) {
      // Consumed strictly inside the effect on the post-restore/merge render pass
      suppressDirtyRef.current = false;
      return;
    }
    mutationVersionRef.current += 1;
    recordRealMutation(Boolean(cloudRestoreAvailableRef.current));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hisab:local-data-dirty'));
    }
  }, [transactions, subscriptions, wallets, workspaces, milkData, appMode, lang, botProfile]);

  // Battery-safe 2-way auto-sync: debounced push + focus/visibility (10s throttle) + online + 45s foreground interval
  useEffect(() => {
    const getDecision = () => {
      const cfg = getDriveBridgeConfig();
      const hasConflict = Boolean(cloudRestoreAvailableRef.current);
      return getBridgeAutoBackupDecision({
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
        autoBackupEnabled: getAutoBackupEnabled(),
        dirty: isDriveDirty(),
        bridgeUrl: cfg.url,
        bridgePin: cfg.pin,
        localEntryCount: getLocalEntryCount(),
        hasMilkActivity: hasMilkData(loadMilkTrackerData()),
        alreadySyncedDevice: isAlreadySyncedDevice(hasConflict),
        allowEmptySync: getAllowEmptySync(),
        cloudRestoreAvailable: hasConflict,
        isSyncing: syncInFlightRef.current,
      });
    };

    const canAutoPull = (): boolean => {
      const cfg = getDriveBridgeConfig();
      return (
        cfg.isConfigured &&
        getAutoBackupEnabled() &&
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        !syncInFlightRef.current &&
        botExpressionStateRef.current !== 'listening' &&
        !isGeneratingPdfRef.current
      );
    };

    const runAutoBackupIfEligible = () => {
      const decision = getDecision();
      if (decision.shouldSync) {
        void syncNow({ reason: 'auto-push', forceEmpty: decision.forceEmpty });
      }
    };

    const scheduleDebouncedBackup = () => {
      cancelQueuedAutoSync();
      const decision = getDecision();
      const waitMs = decision.debounceMs > 0 ? decision.debounceMs : 6000;
      if (!decision.shouldSync) return;
      autoSyncTimerRef.current = setTimeout(() => {
        autoSyncTimerRef.current = null;
        runAutoBackupIfEligible();
      }, waitMs);
    };

    const handleOnline = () => {
      cancelQueuedAutoSync();
      if (isDriveDirty()) {
        runAutoBackupIfEligible();
      } else if (canAutoPull()) {
        void syncNow({ reason: 'online' });
      }
    };

    const triggerThrottledResumePull = () => {
      if (document.visibilityState !== 'visible') return;
      if (isDriveDirty()) {
        cancelQueuedAutoSync();
        runAutoBackupIfEligible();
        return;
      }
      if (!canAutoPull()) return;
      if (Date.now() - lastAutoPullAtRef.current < 10_000) return;
      void syncNow({ reason: 'auto-pull' });
    };

    let pollInterval: ReturnType<typeof setInterval> | null = null;
    const startPollIfVisible = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
      if (document.visibilityState === 'visible') {
        pollInterval = setInterval(() => {
          if (document.visibilityState !== 'visible') return;
          if (isDriveDirty()) {
            runAutoBackupIfEligible();
          } else if (canAutoPull()) {
            void syncNow({ reason: 'auto-pull' });
          }
        }, 45_000);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
        return;
      }
      startPollIfVisible();
      triggerThrottledResumePull();
    };

    startPollIfVisible();
    window.addEventListener('hisab:local-data-dirty', scheduleDebouncedBackup);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', triggerThrottledResumePull);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (pollInterval) clearInterval(pollInterval);
      window.removeEventListener('hisab:local-data-dirty', scheduleDebouncedBackup);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', triggerThrottledResumePull);
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelQueuedAutoSync();
    };
  }, []);

  const handleChangeMilkData = (next: MilkTrackerData) => {
    const saved = saveMilkTrackerData(next);
    setMilkData(saved);
  };

  const handleToggleMilkTracker = (enabled: boolean) => {
    const saved = saveMilkTrackerData(updateMilkConfig(milkData, { enabled }));
    setMilkData(saved);
  };

  const milkSummaryLabel = useMemo(() => {
    const todayStr = getTodayLocalYYYYMMDD();
    const ym = getCurrentLocalYYYYMM();
    const todayEntry = getDayMilkEntry(todayStr, milkData, todayStr);
    const monthSum = getMonthMilkSummary(ym, milkData, todayStr);
    const u = milkData.config.unit;
    if (
      milkData.config.defaultMorning === 0 &&
      milkData.config.defaultEvening === 0 &&
      monthSum.totalMilk === 0
    ) {
      return `0 ${u} · ₹0`;
    }
    return lang === 'hi'
      ? `आज: ${formatMilkQty(todayEntry.total)} ${u} · माह: ${formatIndianCurrency(monthSum.totalBill)}`
      : `Today: ${formatMilkQty(todayEntry.total)} ${u} · Mo: ${formatIndianCurrency(monthSum.totalBill)}`;
  }, [milkData, lang]);

  const openManualAddModal = () => {
    setEditingTransaction(null);
    setManualEntryPrefill(null);
    setIsQuickAddOpen(true);
  };

  const openEditTransactionModal = (tx: Transaction) => {
    setEditingTransaction(tx);
    setManualEntryPrefill(null);
    setIsQuickAddOpen(true);
  };

  const handleExportCsvDirect = () => {
    const csvStr = LocalStorageDB.exportTransactionsToCsv(activeWorkspaceId);
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hisab_kitab_${activeWorkspaceId}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Strict Space-scoped state (never mixes data across Spaces)
  const scopedWallets = useMemo(
    () => wallets.filter((w) => w.workspaceId === activeWorkspaceId),
    [wallets, activeWorkspaceId]
  );
  const scopedMembers = useMemo(
    () => members.filter((m) => m.workspaceId === activeWorkspaceId),
    [members, activeWorkspaceId]
  );
  const scopedCategories = useMemo(
    () => categories.filter((c) => c.workspaceId === activeWorkspaceId),
    [categories, activeWorkspaceId]
  );
  const scopedTransactions = useMemo(
    () => transactions.filter((t) => t.workspaceId === activeWorkspaceId),
    [transactions, activeWorkspaceId]
  );
  const scopedSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.workspaceId === activeWorkspaceId),
    [subscriptions, activeWorkspaceId]
  );

  const activeWorkspace: Workspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ||
    workspaces[0] || {
      id: 'ws-personal',
      name: 'Personal',
      type: 'PERSONAL',
      currency: 'INR',
      createdAt: Date.now(),
    };

  // Build available Month/Year options (last 6 months + any months present in transactions + All Time)
  const availablePeriods = useMemo<{ label: string; month: number; year: number }[]>(() => {
    const monthNamesShort = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const seen = new Set<string>();
    const list: { label: string; month: number; year: number }[] = [];
    const now = new Date();

    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push({
          label: `${monthNamesShort[d.getMonth()]} ${d.getFullYear()}`,
          month: d.getMonth(),
          year: d.getFullYear(),
        });
      }
    }

    scopedTransactions.forEach((tx) => {
      const d = new Date(tx.timestamp);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push({
          label: `${monthNamesShort[d.getMonth()]} ${d.getFullYear()}`,
          month: d.getMonth(),
          year: d.getFullYear(),
        });
      }
    });

    list.sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));
    list.push({
      label: lang === 'hi' ? 'सभी महीने' : 'All Time',
      month: -1,
      year: now.getFullYear(),
    });
    return list;
  }, [scopedTransactions, lang]);

  // Financial calculations scoped strictly to active Space, selected period & Paid By member filter
  const totalBalance = useMemo(
    () =>
      scopedWallets
        .filter((w) => !w.isExcludedFromTotal)
        .reduce((acc, w) => acc + w.initialBalance, 0),
    [scopedWallets]
  );

  const activeFilterProfile = useMemo(
    () =>
      selectedMemberFilter === 'all'
        ? null
        : memberProfiles.find((p) => p.id === selectedMemberFilter) || null,
    [selectedMemberFilter, memberProfiles]
  );

  const filteredScopedTransactions = useMemo(() => {
    if (!activeFilterProfile) return scopedTransactions;
    const targetName = activeFilterProfile.name.trim().toLowerCase();
    const aliasSet = new Set(activeFilterProfile.aliases.map((a) => a.trim().toLowerCase()));
    const matchingMemberIds = new Set<string>([activeFilterProfile.id]);
    for (const m of scopedMembers) {
      if (m.name.trim().toLowerCase() === targetName) {
        matchingMemberIds.add(m.id);
      }
    }
    return scopedTransactions.filter((t) => {
      if (t.paidByMemberId && matchingMemberIds.has(t.paidByMemberId)) return true;
      const paidByStr = (t.paidBy || '').trim().toLowerCase();
      if (!paidByStr) return false;
      return paidByStr === targetName || aliasSet.has(paidByStr);
    });
  }, [activeFilterProfile, scopedTransactions, scopedMembers]);

  const periodTransactions = useMemo(() => {
    if (selectedPeriod.month === -1) return scopedTransactions;
    return scopedTransactions.filter((t) => {
      const d = new Date(t.timestamp);
      return d.getMonth() === selectedPeriod.month && d.getFullYear() === selectedPeriod.year;
    });
  }, [scopedTransactions, selectedPeriod]);

  const filteredPeriodTransactions = useMemo(() => {
    if (selectedPeriod.month === -1) return filteredScopedTransactions;
    return filteredScopedTransactions.filter((t) => {
      const d = new Date(t.timestamp);
      return d.getMonth() === selectedPeriod.month && d.getFullYear() === selectedPeriod.year;
    });
  }, [filteredScopedTransactions, selectedPeriod]);

  const monthlyExpense = useMemo(
    () =>
      filteredPeriodTransactions
        .filter((t) => t.type === 'EXPENSE')
        .reduce((acc, t) => acc + t.amount, 0),
    [filteredPeriodTransactions]
  );

  const monthlyIncome = useMemo(
    () =>
      filteredPeriodTransactions
        .filter((t) => t.type === 'INCOME')
        .reduce((acc, t) => acc + t.amount, 0),
    [filteredPeriodTransactions]
  );

  const displayedBalance = activeFilterProfile ? monthlyIncome - monthlyExpense : totalBalance;

  const handleCloseCalculator = useCallback(() => {
    setIsCalculatorOpen(false);
  }, []);

  const handleApplyCalculatorAmount = useCallback((amt: number) => {
    const seq = Date.now();
    setIsCalculatorOpen(false);
    const src = calculatorSourceRef.current;
    if (src === 'quickAdd') {
      setQuickAddExternalCalcPrice({ amount: amt, seq });
      return;
    }
    if (src === 'simple') {
      setSimpleExternalCalcPrice({ amount: amt, mode: 'apply', seq });
      return;
    }
    if (appModeRef.current === 'simple') {
      setSimpleSubTab('HOME');
      setSimpleExternalCalcPrice({ amount: amt, mode: 'open', seq });
    } else {
      setEditingTransaction(null);
      setManualEntryPrefill({ amount: amt });
      setIsQuickAddOpen(true);
    }
  }, []);

  const isHi = lang === 'hi';

  const paidByFilterBar =
    memberProfiles.length > 0 ? (
      <div
        data-testid="home-paid-by-filter-bar"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
      >
        <button
          type="button"
          data-testid="paid-by-filter-all"
          onClick={() => setSelectedMemberFilter('all')}
          className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
            selectedMemberFilter === 'all'
              ? 'bg-emerald-700 text-white border-emerald-700'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {isHi ? 'सभी (All)' : 'All (सभी)'}
        </button>
        {memberProfiles.map((profile) => {
          const isSelected = selectedMemberFilter === profile.id;
          const badge = getMemberShortBadge(profile.name, memberProfiles);
          return (
            <button
              key={profile.id}
              type="button"
              data-testid={`paid-by-filter-${profile.id}`}
              onClick={() => setSelectedMemberFilter(profile.id)}
              title={profile.name}
              className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {badge}
            </button>
          );
        })}
      </div>
    ) : null;
  const hasAnyOverlayModalOpen =
    isCalculatorOpen ||
    isQuickAddOpen ||
    isVoiceOverlayOpen ||
    isManageSpacesOpen ||
    isSmsModalOpen ||
    isOcrModalOpen ||
    isStatementModalOpen ||
    isSyncModalOpen ||
    isWidgetModalOpen ||
    isReportModalOpen ||
    isTransferModalOpen ||
    isAddMemberModalOpen;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100/70 text-slate-900 flex flex-col font-sans pb-28 antialiased selection:bg-emerald-500 selection:text-white">
      {/* Compact Top Header */}
      <Header
        lang={lang}
        onToggleLang={handleToggleLang}
        onOpenCalculator={() => {
          setCalculatorSource('header');
          setCalculatorInitialAmount('');
          setIsCalculatorOpen(true);
        }}
        onOpenSettings={() => {
          setSyncModalTab('GENERAL');
          setIsSyncModalOpen(true);
        }}
        showSpacesBar={appMode === 'pro' && visibleFeatures.spaces}
        activeWorkspaceName={activeWorkspace.name}
        isSynced={!syncStatus.isSyncing}
        onOpenManageSpaces={() => setIsManageSpacesOpen(true)}
      />

      {/* Main Viewport Container */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-3.5 sm:px-6 py-4 pb-28">
        {recentlyDeletedTx &&
          recentlyDeletedTx.workspaceId === activeWorkspaceId &&
          currentTab !== 'transactions' &&
          !(appMode === 'simple' && simpleSubTab === 'HISTORY') && (
            <div
              data-testid="global-undo-toast"
              className="relative overflow-hidden mb-3 bg-slate-900 text-white px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 shadow-lg text-xs"
            >
              <span className="min-w-0 truncate">
                Deleted{' '}
                {recentlyDeletedTx.vendor ||
                  recentlyDeletedTx.itemName ||
                  recentlyDeletedTx.note ||
                  'transaction'}{' '}
                <span className="text-slate-400 font-mono text-[11px]">(5s)</span>
              </span>
              <button
                type="button"
                data-testid="global-undo-btn"
                onClick={handleUndoDelete}
                className="font-bold text-emerald-400 hover:text-emerald-300 uppercase tracking-wider text-[11px] shrink-0 cursor-pointer"
              >
                {getTranslation(lang, 'undo')}
              </button>
              <div
                key={undoToastSeq}
                className="undo-progress-bar"
                aria-hidden="true"
              />
            </div>
          )}

        {syncToastMsg && (
          <div
            data-testid="multi-device-sync-toast"
            className="mb-3 bg-emerald-800 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md text-center"
          >
            {syncToastMsg}
          </div>
        )}

          {cloudRestoreAvailable && !restoreBannerDismissed && transactions.length === 0 && (
            <div
              data-testid="top-cloud-restore-notice"
              className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2.5 flex-wrap shadow-2xs"
            >
              <span className="text-xs font-bold text-amber-950 leading-snug">
                Google Drive में {cloudRestoreAvailable.entryCount} एंट्री का बैकअप मिला — क्या रिस्टोर करना है?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="top-restore-now-btn"
                  disabled={isRestoringFromBanner}
                  onClick={() => void handleBannerRestoreNow()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-[11px] font-black cursor-pointer"
                >
                  {isRestoringFromBanner ? 'Restoring...' : 'Restore Now'}
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreBannerDismissed(true)}
                  aria-label="Dismiss restore notice"
                  className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

        {appMode === 'simple' ? (
          simpleSubTab === 'HISTORY' ? (
            <TransactionListView
              key={activeWorkspaceId}
              transactions={scopedTransactions}
              categories={scopedCategories}
              wallets={scopedWallets}
              members={scopedMembers}
              memberProfiles={memberProfiles}
              lang={lang}
              onEditTransaction={openEditTransactionModal}
              onDeleteTransaction={handleDeleteTransaction}
              onUndoDelete={handleUndoDelete}
              canUndo={Boolean(recentlyDeletedTx)}
              undoToastKey={undoToastSeq}
              deletedTxTitle={recentlyDeletedTx?.vendor || recentlyDeletedTx?.note}
              onExportCsv={handleExportCsvDirect}
              onImportCsv={() => {
                setSyncModalTab('BACKUP');
                setIsSyncModalOpen(true);
              }}
              onOpenReport={() => setIsReportModalOpen(true)}
            />
          ) : (
            <div className="space-y-3">
              {paidByFilterBar}
              <SimpleModeView
                transactions={filteredScopedTransactions}
                wallets={scopedWallets}
                categories={scopedCategories}
                members={scopedMembers}
                activeWorkspaceId={activeWorkspaceId}
                lang={lang}
              onSaveTransaction={handleSaveTransaction}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenOcrScanner={() => setIsOcrModalOpen(true)}
              onModalOpenChange={setIsSimpleModalOpen}
              onOpenCalculator={(currentPriceStr) => {
                setCalculatorSource('simple');
                setCalculatorInitialAmount(currentPriceStr);
                setIsCalculatorOpen(true);
              }}
              externalCalcPrice={simpleExternalCalcPrice}
              milkEnabled={milkData.config.enabled}
              milkSummaryLabel={milkSummaryLabel}
              onOpenMilkTracker={() => setIsMilkModalOpen(true)}
              pendingBillScansCount={isAppOnline ? pendingBillScansCount : 0}
              onOpenPendingBillScan={handleOpenPendingBillScan}
            />
            </div>
          )
        ) : (
          <>
            {/* Tab 1: Minimal Clean Default Home Dashboard */}
            {currentTab === 'dashboard' && (
              <div className="space-y-3.5">

                {/* Optional Spaces Switcher Strip (Hidden by default unless toggled ON) */}
                {visibleFeatures.spaces && (
                  <div
                    data-testid="home-spaces-strip"
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
                  >
                    <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shrink-0">
                      {workspaces.map((ws) => (
                        <button
                          key={ws.id}
                          type="button"
                          onClick={() => handleSelectWorkspace(ws.id)}
                          className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                            activeWorkspaceId === ws.id
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {ws.name}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setIsManageSpacesOpen(true)}
                        className="px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        {getTranslation(lang, 'addSpace')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Paid By Member Filter Bar */}
                {paidByFilterBar}

                {/* 1. Spent-First Hero Summary Card (This Month Spent on Top, Received & Balance underneath) */}
                <div
                  data-testid="home-balance-card"
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                        <span>
                          {isHi ? 'इस महीने का कुल खर्च (Spent)' : 'This Month Spent (कुल खर्च)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setHideBalance((h) => !h)}
                          aria-label={hideBalance ? 'Show Amounts' : 'Hide Amounts'}
                          className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                        >
                          {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <div
                        data-testid="home-total-spent"
                        className="text-3xl font-black tracking-tight text-rose-700 font-mono tabular-nums mt-0.5"
                      >
                        {hideBalance ? '₹ ••••••' : formatIndianCurrency(monthlyExpense)}
                      </div>
                    </div>

                    {visibleFeatures.monthlyBudget && (
                      <select
                        aria-label="Select Month and Year"
                        value={`${selectedPeriod.year}-${selectedPeriod.month}`}
                        onChange={(e) => {
                          const [y, m] = e.target.value.split('-').map(Number);
                          setSelectedPeriod({ year: y, month: m });
                        }}
                        className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 cursor-pointer"
                      >
                        {availablePeriods.map((p) => (
                          <option key={`${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Two Clean Side-by-Side Stat Pills: ↓ Received & Balance (compact, zero clipping) */}
                  <div className="grid grid-cols-2 gap-2">
                    <div
                      data-testid="home-total-received"
                      className="px-2.5 sm:px-3 py-2 rounded-xl bg-emerald-50/80 border border-emerald-100 flex items-center justify-between gap-1.5 min-w-0"
                    >
                      <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1 whitespace-nowrap">
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="whitespace-nowrap">{isHi ? 'आया' : 'Received'}</span>
                      </span>
                      <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-emerald-700 shrink-0 whitespace-nowrap">
                        {hideBalance ? '••••' : formatIndianCurrency(monthlyIncome)}
                      </span>
                    </div>

                    <div
                      data-testid="home-total-balance"
                      className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-1.5 min-w-0"
                    >
                      <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
                        {isHi ? 'बचा' : 'Balance'}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-black font-mono tabular-nums shrink-0 whitespace-nowrap ${
                          displayedBalance >= 0 ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {hideBalance ? '••••' : formatIndianCurrency(displayedBalance)}
                      </span>
                    </div>
                  </div>

                  {/* Optional Wallets Split Row (Hidden by default unless toggled ON) */}
                  {visibleFeatures.walletsSplit && (
                    <div
                      data-testid="home-wallets-split"
                      className="pt-2 border-t border-slate-100 flex items-center gap-2 overflow-x-auto flex-nowrap no-scrollbar pr-3"
                    >
                      <span className="text-[11px] font-bold text-slate-500 shrink-0">
                        {getTranslation(lang, 'walletsLabel')}
                      </span>
                      {scopedWallets.map((wallet) => {
                        const isEditing = editingWalletId === wallet.id;
                        return (
                          <div
                            key={wallet.id}
                            className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs shrink-0"
                          >
                            {isEditing ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (walletNameInput.trim()) {
                                    handleRenameWallet(wallet.id, walletNameInput.trim());
                                  }
                                  const parsed = parseFloat(walletBalInput);
                                  if (!isNaN(parsed)) {
                                    handleUpdateWalletBalance(wallet.id, parsed);
                                  }
                                  setEditingWalletId(null);
                                }}
                                className="flex items-center gap-1"
                              >
                                <input
                                  type="text"
                                  value={walletNameInput}
                                  onChange={(e) => setWalletNameInput(e.target.value)}
                                  aria-label="Wallet name"
                                  className="w-20 px-1 py-0.5 text-xs rounded border border-slate-300 bg-white"
                                />
                                <input
                                  type="number"
                                  step="any"
                                  value={walletBalInput}
                                  onChange={(e) => setWalletBalInput(e.target.value)}
                                  aria-label={`Balance for ${wallet.name}`}
                                  className="w-16 px-1 py-0.5 text-xs font-mono rounded border border-emerald-400 bg-white"
                                  autoFocus
                                />
                                <button
                                  type="submit"
                                  aria-label="Save wallet"
                                  className="p-0.5 text-emerald-700 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                {scopedWallets.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleDeleteWallet(wallet.id);
                                      setEditingWalletId(null);
                                    }}
                                    aria-label="Delete wallet"
                                    className="p-0.5 text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditingWalletId(null)}
                                  aria-label="Cancel wallet edit"
                                  className="p-0.5 text-slate-400 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : (
                              <>
                                <span className="font-semibold text-slate-700">{wallet.name}</span>
                                <span className="font-mono font-bold text-slate-900">
                                  {hideBalance ? '••••' : formatIndianCurrency(wallet.initialBalance)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWalletId(wallet.id);
                                    setWalletNameInput(wallet.name);
                                    setWalletBalInput(String(wallet.initialBalance));
                                  }}
                                  aria-label={`Edit ${wallet.name}`}
                                  className="text-slate-400 hover:text-emerald-700 p-0.5 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setIsTransferModalOpen(true)}
                        className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        + {getTranslation(lang, 'addWallet')}
                      </button>
                    </div>
                  )}
                </div>

                {/* 2. Two Primary Action Buttons Side-by-Side: + Add Item & Scan Bill */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="home-add-item-btn"
                    onClick={openManualAddModal}
                    className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm shadow-sm active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.8]" />
                    <span>{isHi ? 'सामान जोड़ें' : 'Add Item'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="home-scan-bill-btn"
                    onClick={() => {
                      setPendingScanToProcess(null);
                      setIsOcrModalOpen(true);
                    }}
                    className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Camera className="w-4 h-4 stroke-[2.3]" />
                    <span>{isHi ? 'बिल स्कैन' : 'Scan Bill'}</span>
                  </button>
                </div>

                {/* Compact 1-tap Scan Pending Bill pill (visible ONLY when online with saved offline scans) */}
                {isAppOnline && pendingBillScansCount > 0 && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      data-testid="home-scan-pending-bill-pill"
                      onClick={handleOpenPendingBillScan}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs font-black shadow-2xs transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-amber-700" />
                      <span>
                        {isHi
                          ? `पेंडिंग बिल स्कैन करें (${pendingBillScansCount})`
                          : `Scan Pending Bill (${pendingBillScansCount})`}
                      </span>
                    </button>
                  </div>
                )}

                {/* Slim Daily Milk Tracker Entry Card (Pro Mode) */}
                {milkData.config.enabled && (
                  <button
                    type="button"
                    data-testid="home-milk-tracker-btn"
                    onClick={() => setIsMilkModalOpen(true)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-white hover:bg-emerald-50/60 border border-slate-200 shadow-2xs flex items-center justify-between gap-2 transition-colors active:scale-[0.99] cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-black text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span>🥛</span>
                      <span>{isHi ? 'दूध का हिसाब' : 'Milk Tracker'}</span>
                    </span>
                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg whitespace-nowrap tabular-nums">
                      {milkSummaryLabel}
                    </span>
                  </button>
                )}

                {/* 3. Centered "+ Show More Features" Pill + Enabled Tool Shortcuts */}
                <div className="space-y-2">
                  <div className="mx-auto flex justify-center">
                    <button
                      type="button"
                      data-testid="toggle-more-features-btn"
                      onClick={() => setShowFeaturesChecklist((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-slate-50 border border-slate-300 text-xs font-bold text-slate-700 shadow-2xs transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        {isHi ? '+ और फीचर दिखाएं' : '+ Show More Features'}
                      </span>
                      {showFeaturesChecklist ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                      )}
                    </button>
                  </div>

                  {(visibleFeatures.bankSms ||
                    visibleFeatures.calendar ||
                    visibleFeatures.recurring) && (
                    <div
                      data-testid="home-quick-module-pills"
                      className="flex flex-wrap items-center justify-center gap-2"
                    >
                      {visibleFeatures.bankSms && (
                        <button
                          type="button"
                          data-testid="shortcut-bank-sms"
                          onClick={() => setIsSmsModalOpen(true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-800 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{isHi ? 'बैंक SMS' : 'Bank SMS'}</span>
                        </button>
                      )}

                      {visibleFeatures.calendar && (
                        <button
                          type="button"
                          data-testid="shortcut-calendar"
                          onClick={() => setCurrentTab('calendar')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-xs font-bold text-indigo-800 cursor-pointer"
                        >
                          <CalendarIcon className="w-3.5 h-3.5" />
                          <span>{isHi ? 'कैलेंडर' : 'Calendar'}</span>
                        </button>
                      )}

                      {visibleFeatures.recurring && (
                        <button
                          type="button"
                          data-testid="shortcut-recurring"
                          onClick={() => setCurrentTab('recurring')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-800 cursor-pointer"
                        >
                          <Repeat className="w-3.5 h-3.5" />
                          <span>{isHi ? 'रिकरिंग / EMI' : 'Recurring'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Inline ON/OFF Feature Toggle Checklist */}
                  {showFeaturesChecklist && (
                    <div
                      data-testid="home-feature-checklist"
                      className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2"
                    >
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-extrabold text-slate-800">
                          {isHi ? 'होम स्क्रीन फीचर चुनें' : 'Toggle Extra Features'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsReportModalOpen(true)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                          <span>{isHi ? 'रिपोर्ट देखें' : 'Summary Report'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {VISIBLE_FEATURE_ITEMS.map((item) => {
                          const on = visibleFeatures[item.key];
                          return (
                            <button
                              key={item.key}
                              type="button"
                              data-testid={`home-feature-toggle-${item.key}`}
                              onClick={() => handleToggleVisibleFeature(item.key)}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left cursor-pointer"
                            >
                              <div className="min-w-0 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                                <span>{item.emoji}</span>
                                <span className="truncate">
                                  {isHi ? item.labelHi : item.labelEn}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                                  on
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {on ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional Monthly Budget & Category Chart (Hidden by default unless toggled ON) */}
                {visibleFeatures.monthlyBudget && (
                  <div data-testid="home-monthly-budget">
                    <CategoryBreakdownChart
                      transactions={periodTransactions}
                      categories={scopedCategories}
                      lang={lang}
                      onUpdateCategory={handleUpdateCategory}
                    />
                  </div>
                )}

                {/* 4. Clean Recent Shop Items List */}
                <RecentTransactionsPreview
                  transactions={filteredScopedTransactions}
                  categories={scopedCategories}
                  wallets={scopedWallets}
                  members={scopedMembers}
                  memberProfiles={memberProfiles}
                  activeSpaceId={activeWorkspaceId}
                  selectedMemberFilter={selectedMemberFilter}
                  lang={lang}
                  onViewAll={() => setCurrentTab('transactions')}
                  onAddManualEntry={openManualAddModal}
                  onEditTransaction={openEditTransactionModal}
                  onDeleteTransaction={handleDeleteTransaction}
                />
              </div>
            )}

        {/* Tab 2: Full Transactions Ledger */}
        {currentTab === 'transactions' && (
          <TransactionListView
            key={activeWorkspaceId}
            transactions={scopedTransactions}
            categories={scopedCategories}
            wallets={scopedWallets}
            members={scopedMembers}
            memberProfiles={memberProfiles}
            lang={lang}
            onEditTransaction={openEditTransactionModal}
            onDeleteTransaction={handleDeleteTransaction}
            onUndoDelete={handleUndoDelete}
            canUndo={Boolean(recentlyDeletedTx)}
            undoToastKey={undoToastSeq}
            deletedTxTitle={recentlyDeletedTx?.vendor || recentlyDeletedTx?.note}
            onExportCsv={handleExportCsvDirect}
            onImportCsv={() => {
              setSyncModalTab('BACKUP');
              setIsSyncModalOpen(true);
            }}
            onOpenReport={() => setIsReportModalOpen(true)}
          />
        )}

        {/* Tab 3: Family Khata (Member-wise Isolation) */}
        {currentTab === 'family' && (
          <FamilyKhataView
            key={activeWorkspaceId}
            members={scopedMembers}
            transactions={scopedTransactions}
            categories={scopedCategories}
            wallets={scopedWallets}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onOpenAddMember={() => setIsAddMemberModalOpen(true)}
            onAddTransaction={handleSaveTransaction}
          />
        )}

        {/* Tab 4: Udhaar Khata (Lending & Borrowing Ledger) */}
        {currentTab === 'udhaar' && (
          <UdhaarKhataView
            key={activeWorkspaceId}
            transactions={scopedTransactions}
            wallets={scopedWallets}
            categories={scopedCategories}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onUpdateTransaction={handleUpdateTransaction}
            onAddTransaction={handleSaveTransaction}
            onEditTransaction={openEditTransactionModal}
          />
        )}

        {/* Tab 5: Recurring EMIs & Rent */}
        {currentTab === 'recurring' && (
          <RecurringView
            key={activeWorkspaceId}
            subscriptions={scopedSubscriptions}
            wallets={scopedWallets}
            categories={scopedCategories}
            members={scopedMembers}
            activeWorkspaceId={activeWorkspaceId}
            onUpdateSubscription={(sub) => {
              const all = LocalStorageDB.getSubscriptions();
              const stamped = stampRecordUpdatedAt(sub);
              const idx = all.findIndex((s) => s.id === sub.id);
              if (idx >= 0) all[idx] = stamped;
              LocalStorageDB.saveSubscriptions(all);
              mutationVersionRef.current += 1;
              loadData();
            }}
            onAddSubscription={(sub) => {
              const all = LocalStorageDB.getSubscriptions();
              all.unshift(stampRecordUpdatedAt(sub));
              LocalStorageDB.saveSubscriptions(all);
              mutationVersionRef.current += 1;
              loadData();
            }}
            onLogTransaction={handleSaveTransaction}
          />
        )}

        {/* Tab 6: Calendar View */}
        {currentTab === 'calendar' && (
          <CalendarView
            key={activeWorkspaceId}
            transactions={scopedTransactions}
            categories={scopedCategories}
            wallets={scopedWallets}
          />
        )}
          </>
        )}
      </main>

      {/* Strict 3-Column Symmetric Bottom Navigation Bar (Home | Centered Hisab AI | Udhaar or History) */}
      {!isLocked && (
        <nav
          aria-label="Primary Bottom Navigation"
          className="fixed bottom-0 left-0 right-0 z-30 w-full max-w-full bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="max-w-md mx-auto grid grid-cols-3 items-center h-16">
            {/* Column 1 (Left): Home */}
            <button
              type="button"
              data-testid="nav-home-btn"
              onClick={() => {
                setIsSyncModalOpen(false);
                setIsBotSheetOpen(false);
                if (appMode === 'simple') {
                  setSimpleSubTab('HOME');
                } else {
                  setCurrentTab('dashboard');
                }
              }}
              className={`h-full flex flex-col items-center justify-end pb-2 gap-1 rounded-xl transition-colors cursor-pointer ${
                !isSyncModalOpen &&
                !isBotSheetOpen &&
                (appMode === 'simple'
                  ? simpleSubTab === 'HOME'
                  : currentTab === 'dashboard')
                  ? 'text-emerald-700 font-bold'
                  : 'text-slate-500 hover:text-slate-800 font-semibold'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] leading-none whitespace-nowrap">
                {lang === 'hi' ? 'होम' : 'Home'}
              </span>
            </button>

            {/* Column 2 (Dead Center): Elevated Circular Hisab AI Robot Button */}
            <button
              type="button"
              data-testid="nav-hisab-ai-btn"
              onClick={() => {
                setIsSyncModalOpen(false);
                setIsBotSheetOpen(true);
              }}
              className="h-full flex flex-col items-center justify-end pb-2 cursor-pointer group"
            >
              <div
                className={`w-14 h-14 -mt-5 rounded-full bg-emerald-600 group-hover:bg-emerald-700 ring-4 ring-white shadow-lg flex items-center justify-center transition-transform group-active:scale-95 ${
                  isBotSheetOpen ? 'brightness-110' : ''
                }`}
              >
                <RobotFace
                  profile={botProfile}
                  state={botExpressionState}
                  size="header"
                  className="w-10 h-10"
                />
              </div>
              <span
                className={`text-[11px] leading-none mt-1 whitespace-nowrap ${
                  isBotSheetOpen
                    ? 'text-emerald-700 font-extrabold'
                    : 'text-slate-700 font-bold'
                }`}
              >
                Hisab AI
              </span>
            </button>

            {/* Column 3 (Right): Always History in Simple Mode; Udhaar (if enabled) OR History in Pro Mode */}
            {appMode === 'pro' && visibleFeatures.udhaarTab ? (
              <button
                type="button"
                data-testid="nav-udhaar-btn"
                onClick={() => {
                  setIsSyncModalOpen(false);
                  setIsBotSheetOpen(false);
                  setCurrentTab('udhaar');
                }}
                className={`h-full flex flex-col items-center justify-end pb-2 gap-1 rounded-xl transition-colors cursor-pointer ${
                  !isSyncModalOpen && !isBotSheetOpen && currentTab === 'udhaar'
                    ? 'text-amber-600 font-bold'
                    : 'text-slate-500 hover:text-slate-800 font-semibold'
                }`}
              >
                <HandCoins className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {lang === 'hi' ? 'उधार' : 'Udhaar'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="nav-history-btn"
                onClick={() => {
                  setIsSyncModalOpen(false);
                  setIsBotSheetOpen(false);
                  if (appMode === 'simple') {
                    setSimpleSubTab('HISTORY');
                  } else {
                    setCurrentTab('transactions');
                  }
                }}
                className={`h-full flex flex-col items-center justify-end pb-2 gap-1 rounded-xl transition-colors cursor-pointer ${
                  !isSyncModalOpen &&
                  !isBotSheetOpen &&
                  (appMode === 'simple'
                    ? simpleSubTab === 'HISTORY'
                    : currentTab === 'transactions')
                    ? 'text-emerald-700 font-bold'
                    : 'text-slate-500 hover:text-slate-800 font-semibold'
                }`}
              >
                <History className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {lang === 'hi' ? 'लेजर' : 'History'}
                </span>
              </button>
            )}
          </div>
        </nav>
      )}

      {/* Modals & Overlays (suppressed while locked) */}
      {!isLocked && (
        <>
          {/* Separate Manual Entry & Edit Transaction Modal (No Voice AI inside) */}
          <QuickAddModal
            key={`qa-${activeWorkspaceId}`}
            isOpen={isQuickAddOpen}
            onClose={() => {
              setIsQuickAddOpen(false);
              setEditingTransaction(null);
              setManualEntryPrefill(null);
            }}
            wallets={scopedWallets}
            members={scopedMembers}
            categories={scopedCategories}
            transactions={scopedTransactions}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            editingTransaction={editingTransaction}
            initialPrefill={manualEntryPrefill}
            onSaveTransaction={handleSaveTransaction}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onCreateCustomWallet={handleCreateCustomWallet}
            onCreateCustomCategory={handleCreateCustomCategory}
            onOpenCalculator={(currentExpr) => {
              setCalculatorSource('quickAdd');
              setCalculatorInitialAmount(currentExpr);
              setIsCalculatorOpen(true);
            }}
            externalCalcPrice={quickAddExternalCalcPrice}
            memberProfiles={memberProfiles}
            boughtForExtras={boughtForExtras}
            defaultPaidByMemberId={defaultPaidByMemberId}
            onChangeMemberProfiles={handleChangeMemberProfiles}
            onChangeBoughtForExtras={handleChangeBoughtForExtras}
            onChangeDefaultPaidByMemberId={handleChangeDefaultPaidByMemberId}
          />

          <ShopCalculatorModal
            isOpen={isCalculatorOpen}
            lang={lang}
            initialAmount={calculatorInitialAmount}
            onClose={handleCloseCalculator}
            onApplyAmount={handleApplyCalculatorAmount}
          />

          {/* Google-Style Voice AI + Ask Hisab AI Bottom Overlay */}
          <VoiceAiOverlay
            isOpen={isVoiceOverlayOpen}
            onClose={() => setIsVoiceOverlayOpen(false)}
            workspace={activeWorkspace}
            wallets={scopedWallets}
            members={scopedMembers}
            categories={scopedCategories}
            transactions={scopedTransactions}
            totalBalance={totalBalance}
            monthlyExpense={monthlyExpense}
            monthlyIncome={monthlyIncome}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onConfirmSave={handleSaveTransaction}
            onEditInManualForm={(prefill) => {
              setIsVoiceOverlayOpen(false);
              setEditingTransaction(null);
              setManualEntryPrefill(prefill);
              setIsQuickAddOpen(true);
            }}
          />

          {/* Fixed Bottom Sheet Robot Assistant & Compact Side Voice Mic Button */}
          <FloatingRobotAssistant
            isOpen={isBotSheetOpen}
            onOpen={() => setIsBotSheetOpen(true)}
            onClose={() => setIsBotSheetOpen(false)}
            hideSideMic={hasAnyOverlayModalOpen || isSimpleModalOpen}
            onRobotStateChange={setBotExpressionState}
            workspace={activeWorkspace}
            workspaces={workspaces}
            totalBalance={totalBalance}
            monthlyExpense={monthlyExpense}
            monthlyIncome={monthlyIncome}
            wallets={scopedWallets}
            categories={scopedCategories}
            members={scopedMembers}
            memberProfiles={memberProfiles}
            boughtForExtras={boughtForExtras}
            defaultPaidByMemberId={defaultPaidByMemberId}
            transactions={scopedTransactions}
            lang={lang}
            milkData={milkData}
            botProfile={botProfile}
            onBotProfileChange={setBotProfile}
            onAddTransaction={handleSaveTransaction}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onOpenScanner={() => {
              setIsBotSheetOpen(false);
              setIsOcrModalOpen(true);
            }}
            onNavigate={(tab: FastBotNavTab) => {
              if (tab === 'settings') {
                setIsBotSheetOpen(false);
                setSyncModalTab('GENERAL');
                setIsSyncModalOpen(true);
                return;
              }
              if (tab === 'summary') {
                setIsBotSheetOpen(false);
                setIsReportModalOpen(true);
                return;
              }
              if (tab === 'udhaar') {
                if (appMode === 'simple') {
                  handleChangeAppMode('pro');
                }
                setCurrentTab('udhaar');
                return;
              }
              if (tab === 'dashboard') {
                if (appMode === 'simple') {
                  setSimpleSubTab('HOME');
                } else {
                  setCurrentTab('dashboard');
                }
                return;
              }
              if (tab === 'transactions') {
                if (appMode === 'simple') {
                  setSimpleSubTab('HISTORY');
                } else {
                  setCurrentTab('transactions');
                }
                return;
              }
              if (appMode === 'simple') {
                handleChangeAppMode('pro');
              }
              setCurrentTab(tab);
            }}
            onSwitchSpace={(spaceName: string) => {
              const target = spaceName.trim().toLowerCase();
              const matched =
                workspaces.find((w) => w.name.toLowerCase() === target) ||
                workspaces.find((w) => w.name.toLowerCase().includes(target));
              if (matched) {
                handleSelectWorkspace(matched.id);
                return matched;
              }
              return null;
            }}
            onChangeSetting={(setting, value) => {
              if (setting === 'lang' && (value === 'hi' || value === 'en')) {
                LocalStorageDB.setLanguage(value);
                setLang(value);
                return true;
              }
              if (setting === 'appMode') {
                const lowerVal = value.trim().toLowerCase();
                if (lowerVal === 'simple') {
                  handleChangeAppMode('simple');
                  return true;
                }
                if (lowerVal === 'pro' || lowerVal === 'professional') {
                  handleChangeAppMode('pro');
                  return true;
                }
              }
              return false;
            }}
          />

          {/* Manage Spaces Modal */}
          <ManageSpacesModal
            isOpen={isManageSpacesOpen}
            onClose={() => setIsManageSpacesOpen(false)}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onSelectWorkspace={handleSelectWorkspace}
            onAddWorkspace={handleAddWorkspace}
            onRenameWorkspace={handleRenameWorkspace}
            onDeleteWorkspace={handleDeleteWorkspace}
          />

          <BankSmsModal
            key={`sms-${activeWorkspaceId}`}
            isOpen={isSmsModalOpen}
            onClose={() => setIsSmsModalOpen(false)}
            wallets={scopedWallets}
            categories={scopedCategories}
            activeWorkspaceId={activeWorkspaceId}
            smsParserEnabled={smsParserEnabled}
            onToggleSmsParser={handleToggleSmsParser}
            onSaveTransaction={handleSaveTransaction}
          />

          <OcrReceiptModal
            key={`ocr-${activeWorkspaceId}`}
            isOpen={isOcrModalOpen}
            onClose={() => {
              setIsOcrModalOpen(false);
              setPendingScanToProcess(null);
            }}
            wallets={scopedWallets}
            categories={scopedCategories}
            transactions={scopedTransactions}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onSaveTransaction={handleSaveTransaction}
            pendingScanToProcess={pendingScanToProcess}
            onPendingScansChange={setPendingBillScansCount}
          />

          <SyncBackupModal
            isOpen={isSyncModalOpen}
            initialTab={syncModalTab}
            onClose={() => setIsSyncModalOpen(false)}
            syncStatus={syncStatus}
            onTriggerSync={handleTriggerSync}
            onDataRestored={handleDataRestored}
            onResetAllToZero={handleResetAllToZero}
            activeWorkspaceId={activeWorkspaceId}
            smsParserEnabled={smsParserEnabled}
            onToggleSmsParser={handleToggleSmsParser}
            onLockNow={() => setIsLocked(true)}
            appMode={appMode}
            onChangeAppMode={handleChangeAppMode}
            onOpenManageSpaces={() => setIsManageSpacesOpen(true)}
            onOpenWalletTransfer={() => setIsTransferModalOpen(true)}
            visibleFeatures={visibleFeatures}
            onToggleVisibleFeature={handleToggleVisibleFeature}
            onOpenShareReport={() => setIsReportModalOpen(true)}
            lang={lang}
            onToggleLang={handleToggleLang}
            cloudRestoreAvailable={cloudRestoreAvailable}
            onSetCloudRestoreAvailable={(info) => {
              setCloudRestoreAvailable(info);
              cloudRestoreAvailableRef.current = info;
              if (info) setRestoreBannerDismissed(false);
              syncDriveStatusSnapshot();
            }}
            syncBlockedEmpty={syncBlockedEmpty}
            onSetSyncBlockedEmpty={(blocked) => {
              setSyncBlockedEmpty(blocked);
              syncBlockedEmptyRef.current = blocked;
              syncDriveStatusSnapshot();
            }}
            onCancelQueuedAutoSync={cancelQueuedAutoSync}
            onAcquireSyncLock={acquireSyncLock}
            onReleaseSyncLock={releaseSyncLock}
            onSyncStateChanged={syncDriveStatusSnapshot}
            milkTrackerEnabled={milkData.config.enabled}
            onToggleMilkTracker={handleToggleMilkTracker}
            onOpenStatement={() => setIsStatementModalOpen(true)}
            onSyncNow={(forceEmpty) => syncNow({ reason: 'manual', forceEmpty })}
          />

          <StatementModal
            isOpen={isStatementModalOpen}
            onClose={() => setIsStatementModalOpen(false)}
            transactions={LocalStorageDB.getTransactions()}
            wallets={LocalStorageDB.getWallets()}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onGeneratingPdfChange={(gen) => {
              isGeneratingPdfRef.current = gen;
            }}
          />

          <MilkTrackerModal
            isOpen={isMilkModalOpen}
            onClose={() => setIsMilkModalOpen(false)}
            lang={lang}
            milkData={milkData}
            onChangeMilkData={handleChangeMilkData}
            transactions={scopedTransactions}
            wallets={scopedWallets}
            categories={scopedCategories}
            members={scopedMembers}
            activeWorkspaceId={activeWorkspaceId}
            onSaveTransaction={handleSaveTransaction}
            onUpdateTransaction={handleUpdateTransaction}
          />

          <AppWidgetModal
            key={`widget-${activeWorkspaceId}`}
            isOpen={isWidgetModalOpen}
            onClose={() => setIsWidgetModalOpen(false)}
            wallets={scopedWallets}
            categories={scopedCategories}
            members={scopedMembers}
            activeWorkspaceId={activeWorkspaceId}
            totalBalance={totalBalance}
            monthlyExpense={monthlyExpense}
            onSaveTransaction={handleSaveTransaction}
          />

          <ReportModal
            key={`report-${activeWorkspaceId}`}
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            workspace={activeWorkspace}
            transactions={scopedTransactions}
            categories={scopedCategories}
            wallets={scopedWallets}
            members={scopedMembers}
            lang={lang}
          />

          <WalletTransferModal
            key={`xfer-${activeWorkspaceId}`}
            isOpen={isTransferModalOpen}
            onClose={() => setIsTransferModalOpen(false)}
            wallets={scopedWallets}
            activeWorkspaceId={activeWorkspaceId}
            initialTab="NEW_WALLET"
            onSaveTransfer={handleSaveTransfer}
            onAddWallet={handleAddWallet}
          />

          <AddMemberModal
            key={`member-${activeWorkspaceId}`}
            isOpen={isAddMemberModalOpen}
            onClose={() => setIsAddMemberModalOpen(false)}
            activeWorkspaceId={activeWorkspaceId}
            onAddMember={handleAddMember}
          />

          <OfflineIndicator />
        </>
      )}

      {/* Biometric Lock Guard (highest z-index, cannot be bypassed) */}
      <BiometricModal isOpen={isLocked} onUnlock={() => setIsLocked(false)} />
    </div>
  );
}
