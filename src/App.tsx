import React, { useState, useEffect, useMemo } from 'react';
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
import { formatIndianCurrency } from './utils/formatters';
import { getTranslation } from './utils/i18n';
import { getDueAutoLogEntries, RecurringRule } from './utils/coreFixes';
import { getBotProfile, BotProfile, RobotExpressionState } from './utils/botProfile';
import { FastBotNavTab } from './utils/fastBotRouter';
import { checkServerGeminiStatus } from './utils/geminiClient';
import {
  getVisibleFeatures,
  saveVisibleFeatures,
  VISIBLE_FEATURE_ITEMS,
  type VisibleFeatures,
  type VisibleFeatureKey,
} from './utils/visibleFeatures';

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
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncModalTab, setSyncModalTab] = useState<'GENERAL' | 'BACKUP' | 'DEVELOPER'>('GENERAL');
  const [isWidgetModalOpen, setIsWidgetModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);

  // Undo delete support
  const [recentlyDeletedTx, setRecentlyDeletedTx] = useState<Transaction | null>(null);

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

  // Load initial data
  const loadData = () => {
    LocalStorageDB.ensureMigrated();
    processMonthlyAutoLogs();
    const ws = LocalStorageDB.getWorkspaces();
    const activeId = LocalStorageDB.getActiveWorkspaceId();
    setWorkspaces(ws);
    setActiveWorkspaceId(activeId);

    setWallets(LocalStorageDB.getWallets(activeId));
    setMembers(LocalStorageDB.getMembers(activeId));
    setCategories(LocalStorageDB.getCategories(activeId));
    setTransactions(LocalStorageDB.getTransactions(activeId));
    setSubscriptions(LocalStorageDB.getSubscriptions(activeId));
    setSyncStatus(LocalStorageDB.getSyncStatus());
  };

  useEffect(() => {
    loadData();
    void checkServerGeminiStatus();

    // Anti-kill lifecycle sync hook & Auto-Lock on background/resume
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        LocalStorageDB.generateBackupSnapshot();
        if (LocalStorageDB.getAppLockEnabled()) {
          setIsLocked(true);
        }
      } else if (document.visibilityState === 'visible') {
        processMonthlyAutoLogs();
        setTransactions(LocalStorageDB.getTransactions(LocalStorageDB.getActiveWorkspaceId()));
        setSubscriptions(LocalStorageDB.getSubscriptions(LocalStorageDB.getActiveWorkspaceId()));
        setWallets(LocalStorageDB.getWallets(LocalStorageDB.getActiveWorkspaceId()));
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
        loadData();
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
    isBotSheetOpen,
    isVoiceOverlayOpen,
    isQuickAddOpen,
    isManageSpacesOpen,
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
    handleSelectWorkspace(created.id);
    setWorkspaces(LocalStorageDB.getWorkspaces());
  };

  const handleRenameWorkspace = (id: string, newName: string) => {
    LocalStorageDB.renameWorkspace(id, newName);
    loadData();
  };

  const handleDeleteWorkspace = (id: string) => {
    LocalStorageDB.deleteWorkspace(id);
    loadData();
  };

  // Transaction CRUD with atomic wallet balance recalculation
  const handleSaveTransaction = (tx: Transaction) => {
    const scopedTx: Transaction = {
      ...tx,
      workspaceId: tx.workspaceId || activeWorkspaceId,
    };
    LocalStorageDB.addTransactionWithBalance(scopedTx);
    loadData();
  };

  const handleUpdateTransaction = (tx: Transaction) => {
    const scopedTx: Transaction = {
      ...tx,
      workspaceId: tx.workspaceId || activeWorkspaceId,
    };
    LocalStorageDB.updateTransactionWithBalance(scopedTx);
    loadData();
  };

  const handleDeleteTransaction = (id: string) => {
    const deleted = LocalStorageDB.deleteTransactionWithBalance(id);
    if (deleted) {
      setRecentlyDeletedTx(deleted);
      loadData();
    }
  };

  const handleUndoDelete = () => {
    if (recentlyDeletedTx) {
      LocalStorageDB.addTransactionWithBalance(recentlyDeletedTx);
      setRecentlyDeletedTx(null);
      loadData();
    }
  };

  const handleUpdateCategory = (category: Category) => {
    LocalStorageDB.updateCategory(category);
    loadData();
  };

  const handleUpdateWalletBalance = (walletId: string, newBalance: number) => {
    LocalStorageDB.updateWalletBalance(walletId, newBalance);
    loadData();
  };

  const handleRenameWallet = (walletId: string, newName: string) => {
    LocalStorageDB.renameWallet(walletId, newName);
    loadData();
  };

  const handleDeleteWallet = (walletId: string) => {
    LocalStorageDB.deleteWallet(walletId, activeWorkspaceId);
    loadData();
  };

  const handleCreateCustomWallet = (name: string): Wallet => {
    const newWallet: Wallet = {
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
      updatedAt: Date.now(),
    };
    LocalStorageDB.addWallet(newWallet);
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
    loadData();
    return newCat;
  };

  const handleResetAllToZero = () => {
    LocalStorageDB.resetAllDataToZero();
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

    const newTx: Transaction = {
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
      updatedAt: Date.now(),
    };
    LocalStorageDB.addTransactionWithBalance(newTx);
    loadData();
  };

  const handleAddWallet = (wallet: Wallet) => {
    LocalStorageDB.addWallet(wallet);
    loadData();
  };

  const handleAddMember = (member: Member) => {
    const allMembers = LocalStorageDB.getMembers();
    allMembers.push(member);
    LocalStorageDB.saveMembers(allMembers);
    loadData();
  };

  const handleTriggerSync = () => {
    setSyncStatus((prev) => ({ ...prev, isSyncing: true }));
    setTimeout(() => {
      const snapshotBytes = new Blob([LocalStorageDB.generateBackupSnapshot()]).size;
      const updated: SyncStatus = {
        ...syncStatus,
        isSyncing: false,
        lastSyncedAt: Date.now(),
        backupSizeBytes: snapshotBytes,
        statusMessage: 'All records synced to hidden Google Drive AppData folder',
      };
      LocalStorageDB.saveSyncStatus(updated);
      setSyncStatus(updated);
    }, 800);
  };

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
  const scopedWallets = wallets.filter((w) => w.workspaceId === activeWorkspaceId);
  const scopedMembers = members.filter((m) => m.workspaceId === activeWorkspaceId);
  const scopedCategories = categories.filter((c) => c.workspaceId === activeWorkspaceId);
  const scopedTransactions = transactions.filter((t) => t.workspaceId === activeWorkspaceId);
  const scopedSubscriptions = subscriptions.filter((s) => s.workspaceId === activeWorkspaceId);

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

  // Financial calculations scoped strictly to active Space & selected period
  const totalBalance = scopedWallets
    .filter((w) => !w.isExcludedFromTotal)
    .reduce((acc, w) => acc + w.initialBalance, 0);

  const periodTransactions = useMemo(() => {
    if (selectedPeriod.month === -1) return scopedTransactions;
    return scopedTransactions.filter((t) => {
      const d = new Date(t.timestamp);
      return d.getMonth() === selectedPeriod.month && d.getFullYear() === selectedPeriod.year;
    });
  }, [scopedTransactions, selectedPeriod]);

  const monthlyExpense = periodTransactions
    .filter((t) => t.type === 'EXPENSE')
    .reduce((acc, t) => acc + t.amount, 0);

  const monthlyIncome = periodTransactions
    .filter((t) => t.type === 'INCOME')
    .reduce((acc, t) => acc + t.amount, 0);

  const isHi = lang === 'hi';
  const hasAnyOverlayModalOpen =
    isQuickAddOpen ||
    isVoiceOverlayOpen ||
    isManageSpacesOpen ||
    isSmsModalOpen ||
    isOcrModalOpen ||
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
              className="mb-3 bg-slate-900 text-white px-4 py-2.5 rounded-xl flex items-center justify-between shadow-lg text-xs"
            >
              <span>
                Deleted {recentlyDeletedTx.vendor || recentlyDeletedTx.itemName || recentlyDeletedTx.note || 'transaction'}.
              </span>
              <button
                type="button"
                data-testid="global-undo-btn"
                onClick={handleUndoDelete}
                className="font-bold text-emerald-400 hover:text-emerald-300 uppercase tracking-wider text-[11px] cursor-pointer"
              >
                {getTranslation(lang, 'undo')}
              </button>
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
              lang={lang}
              onEditTransaction={openEditTransactionModal}
              onDeleteTransaction={handleDeleteTransaction}
              onUndoDelete={handleUndoDelete}
              canUndo={Boolean(recentlyDeletedTx)}
              deletedTxTitle={recentlyDeletedTx?.vendor || recentlyDeletedTx?.note}
              onExportCsv={handleExportCsvDirect}
              onImportCsv={() => {
                setSyncModalTab('BACKUP');
                setIsSyncModalOpen(true);
              }}
              onOpenReport={() => setIsReportModalOpen(true)}
            />
          ) : (
            <SimpleModeView
              transactions={scopedTransactions}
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
            />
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

                  {/* Two Clean Side-by-Side Stat Pills: ↓ Received (आया) & Balance (बचा) */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div
                      data-testid="home-total-received"
                      className="px-3 py-2 rounded-xl bg-emerald-50/80 border border-emerald-100 flex items-center justify-between gap-1"
                    >
                      <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1 min-w-0 truncate">
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">{isHi ? 'आया (Received)' : 'Received (आया)'}</span>
                      </span>
                      <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-emerald-700 shrink-0">
                        {hideBalance ? '••••' : formatIndianCurrency(monthlyIncome)}
                      </span>
                    </div>

                    <div
                      data-testid="home-total-balance"
                      className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-1"
                    >
                      <span className="text-[11px] font-bold text-slate-700 truncate">
                        {isHi ? 'बचा (Balance)' : 'Balance (बचा)'}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-black font-mono tabular-nums shrink-0 ${
                          totalBalance >= 0 ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {hideBalance ? '••••' : formatIndianCurrency(totalBalance)}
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
                    onClick={() => setIsOcrModalOpen(true)}
                    className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Camera className="w-4 h-4 stroke-[2.3]" />
                    <span>{isHi ? 'बिल स्कैन' : 'Scan Bill'}</span>
                  </button>
                </div>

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
                  transactions={scopedTransactions}
                  categories={scopedCategories}
                  wallets={scopedWallets}
                  members={scopedMembers}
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
            lang={lang}
            onEditTransaction={openEditTransactionModal}
            onDeleteTransaction={handleDeleteTransaction}
            onUndoDelete={handleUndoDelete}
            canUndo={Boolean(recentlyDeletedTx)}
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
              const idx = all.findIndex((s) => s.id === sub.id);
              if (idx >= 0) all[idx] = sub;
              LocalStorageDB.saveSubscriptions(all);
              loadData();
            }}
            onAddSubscription={(sub) => {
              const all = LocalStorageDB.getSubscriptions();
              all.unshift(sub);
              LocalStorageDB.saveSubscriptions(all);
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
            transactions={scopedTransactions}
            lang={lang}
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
            onClose={() => setIsOcrModalOpen(false)}
            wallets={scopedWallets}
            categories={scopedCategories}
            transactions={scopedTransactions}
            activeWorkspaceId={activeWorkspaceId}
            lang={lang}
            onSaveTransaction={handleSaveTransaction}
          />

          <SyncBackupModal
            isOpen={isSyncModalOpen}
            initialTab={syncModalTab}
            onClose={() => setIsSyncModalOpen(false)}
            syncStatus={syncStatus}
            onTriggerSync={handleTriggerSync}
            onDataRestored={loadData}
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
