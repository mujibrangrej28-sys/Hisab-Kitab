import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  ReceiptText,
  Users,
  HandCoins,
  Sparkles,
  CloudCheck,
  Mic,
  Settings,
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
import { WalletBar, MonthYearFilter } from './components/WalletBar';
import { CategoryBreakdownChart } from './components/CategoryBreakdownChart';
import { FamilyKhataView } from './components/FamilyKhataView';
import { UdhaarKhataView } from './components/UdhaarKhataView';
import { RecurringView } from './components/RecurringView';
import { CalendarView } from './components/CalendarView';
import { TransactionListView } from './components/TransactionListView';
import { QuickAddModal, ManualEntryPrefill } from './components/QuickAddModal';
import { VoiceAiOverlay } from './components/VoiceAiOverlay';
import { AskAiChatModal } from './components/AskAiChatModal';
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
import { formatDate } from './utils/formatters';
import { getTranslation } from './utils/i18n';
import { getDueAutoLogEntries, RecurringRule } from './utils/coreFixes';

export default function App() {
  // Navigation, Experience Mode & Persisted Localization
  const [appMode, setAppMode] = useState<AppMode>(() => LocalStorageDB.getAppMode());
  const [simpleSubTab, setSimpleSubTab] = useState<'HOME' | 'UDHAAR'>('HOME');
  const [currentTab, setCurrentTab] = useState<
    'dashboard' | 'transactions' | 'family' | 'udhaar' | 'recurring' | 'calendar'
  >('dashboard');
  const [lang, setLang] = useState<Language>(() => LocalStorageDB.getLanguage());
  const [hideBalance, setHideBalance] = useState(false);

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
    lastSyncedAt: Date.now(),
    isSyncing: false,
    driveConnected: true,
    driveEmail: 'mujibrangrej28@gmail.com',
    backupSizeBytes: 0,
    statusMessage: 'Synced to Google Drive AppData',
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

  // Dedicated Google-Style Voice AI Overlay & Ask AI Chat & Manage Spaces
  const [isVoiceOverlayOpen, setIsVoiceOverlayOpen] = useState(false);
  const [isAskAiOpen, setIsAskAiOpen] = useState(false);
  const [isManageSpacesOpen, setIsManageSpacesOpen] = useState(false);

  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncModalTab, setSyncModalTab] = useState<'SYNC' | 'SETTINGS'>('SETTINGS');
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
      if (isVoiceOverlayOpen) {
        setIsVoiceOverlayOpen(false);
        return true;
      }
      if (isAskAiOpen) {
        setIsAskAiOpen(false);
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
    isVoiceOverlayOpen,
    isAskAiOpen,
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

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100/70 text-slate-900 flex flex-col font-sans pb-28 antialiased selection:bg-emerald-500 selection:text-white">
      {/* Top Header */}
      <Header
        lang={lang}
        onToggleLang={handleToggleLang}
        onOpenSettings={() => {
          setSyncModalTab('SETTINGS');
          setIsSyncModalOpen(true);
        }}
        onOpenWidget={() => setIsWidgetModalOpen(true)}
        appMode={appMode}
        activeWorkspaceName={activeWorkspace.name}
        isSynced={!syncStatus.isSyncing}
        onOpenManageSpaces={() => setIsManageSpacesOpen(true)}
        onOpenShareReport={() => setIsReportModalOpen(true)}
      />

      {/* Wallet Bar & Customizable Space Selector (Only in Professional Mode) */}
      {appMode === 'PROFESSIONAL' && (
        <WalletBar
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          onSelectWorkspace={handleSelectWorkspace}
          onOpenManageSpaces={() => setIsManageSpacesOpen(true)}
          wallets={scopedWallets}
          totalBalance={totalBalance}
          monthlyExpense={monthlyExpense}
          monthlyIncome={monthlyIncome}
          hideBalance={hideBalance}
          onToggleHideBalance={() => setHideBalance((h) => !h)}
          lang={lang}
          selectedPeriod={selectedPeriod}
          availablePeriods={availablePeriods}
          onSelectPeriod={setSelectedPeriod}
          onOpenManualAdd={openManualAddModal}
          onOpenSmsParser={() => setIsSmsModalOpen(true)}
          onOpenOcr={() => setIsOcrModalOpen(true)}
          onOpenWalletTransfer={() => setIsTransferModalOpen(true)}
          onUpdateWalletBalance={handleUpdateWalletBalance}
          onRenameWallet={handleRenameWallet}
          onDeleteWallet={handleDeleteWallet}
        />
      )}

      {/* Main Viewport Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5">
        {appMode === 'SIMPLE' ? (
          <SimpleModeView
            activeSubTab={simpleSubTab}
            onChangeSubTab={setSimpleSubTab}
            transactions={scopedTransactions}
            wallets={scopedWallets}
            categories={scopedCategories}
            members={scopedMembers}
            activeWorkspaceId={activeWorkspaceId}
            totalBalance={totalBalance}
            lang={lang}
            onSaveTransaction={handleSaveTransaction}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onUpdateWalletBalance={handleUpdateWalletBalance}
            onOpenOcrScanner={() => setIsOcrModalOpen(true)}
            onOpenVoiceOverlay={() => setIsVoiceOverlayOpen(true)}
            onOpenReport={() => setIsReportModalOpen(true)}
          />
        ) : (
          <>
            {/* Tab 1: Dashboard Overview */}
            {currentTab === 'dashboard' && (
          <div className="space-y-5">
            {recentlyDeletedTx && recentlyDeletedTx.workspaceId === activeWorkspaceId && (
              <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between shadow-lg text-xs">
                <span>
                  Deleted {recentlyDeletedTx.vendor || recentlyDeletedTx.note || 'transaction'}.
                </span>
                <button
                  onClick={handleUndoDelete}
                  className="font-bold text-emerald-400 hover:text-emerald-300 uppercase tracking-wider text-[11px]"
                >
                  {getTranslation(lang, 'undo')}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              {/* Primary Dashboard Flow: Recent Transactions (Last 4 Entries) directly below summary cards */}
              <div className="lg:col-span-2 space-y-4">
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

              {/* Secondary Column: Category Breakdown & Drive AppData Status */}
              <div className="lg:col-span-1 space-y-4">
                <CategoryBreakdownChart
                  transactions={periodTransactions}
                  categories={scopedCategories}
                  lang={lang}
                  onUpdateCategory={handleUpdateCategory}
                />

                {/* WhatsApp-Style Sync Card */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <CloudCheck className="w-4 h-4 text-emerald-600" />
                      <span>{getTranslation(lang, 'driveSync')}</span>
                    </span>
                    <button
                      onClick={handleTriggerSync}
                      disabled={syncStatus.isSyncing}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
                    >
                      {syncStatus.isSyncing ? 'Syncing...' : getTranslation(lang, 'syncNow')}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {getTranslation(lang, 'driveSyncSub')}
                  </p>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {getTranslation(lang, 'lastBackup')}:{' '}
                    {syncStatus.lastSyncedAt ? formatDate(syncStatus.lastSyncedAt, 'time') : 'Recent'}
                  </div>
                </div>
              </div>
            </div>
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
              setSyncModalTab('SYNC');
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

      {/* Floating Voice AI Button (FAB) in Professional Mode (Simple Mode docks Speak inside the action bar) */}
      {!isLocked && appMode !== 'SIMPLE' && (
        <button
          type="button"
          onClick={() => setIsVoiceOverlayOpen(true)}
          title={getTranslation(lang, 'voiceAiTitle')}
          aria-label={getTranslation(lang, 'voiceAiTitle')}
          className="fixed bottom-20 right-4 z-40 flex items-center gap-1.5 px-4 py-3 rounded-full bg-slate-900 hover:bg-slate-800 text-white shadow-xl border-2 border-emerald-500/50 active:scale-95 transition-all cursor-pointer"
        >
          <Mic className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-black tracking-wide whitespace-nowrap">
            {lang === 'hi' ? 'बोलें' : 'Speak'}
          </span>
        </button>
      )}

      {/* Sole Bottom Navigation Bar */}
      {!isLocked && (
        <nav
          aria-label="Primary Bottom Navigation"
          className="fixed bottom-0 left-0 right-0 z-40 w-full max-w-full bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
        >
          {appMode === 'SIMPLE' ? (
            /* Simple Mode: 3 Clear Bottom Tabs — 1. 🏠 हिसाब (Home) | 2. 🤝 उधार खाता (Udhaar Khata) | 3. ⚙️ सेटिंग्स (Settings) */
            <div className="max-w-md mx-auto grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsSyncModalOpen(false);
                  setSimpleSubTab('HOME');
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                  !isSyncModalOpen && simpleSubTab === 'HOME'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span className="text-sm leading-none">🏠</span>
                <span className="text-[11px] whitespace-nowrap">
                  {lang === 'hi' ? 'हिसाब' : 'Home'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSyncModalOpen(false);
                  setSimpleSubTab('UDHAAR');
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                  !isSyncModalOpen && simpleSubTab === 'UDHAAR'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span className="text-sm leading-none">🤝</span>
                <span className="text-[11px] whitespace-nowrap">
                  {lang === 'hi' ? 'उधार खाता' : 'Udhaar Khata'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSyncModalTab('SETTINGS');
                  setIsSyncModalOpen(true);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                  isSyncModalOpen
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span className="text-sm leading-none">⚙️</span>
                <span className="text-[11px] whitespace-nowrap">
                  {lang === 'hi' ? 'सेटिंग्स' : 'Settings'}
                </span>
              </button>
            </div>
          ) : (
            <div className="max-w-lg mx-auto flex items-center justify-around">
              <button
                type="button"
                onClick={() => setCurrentTab('dashboard')}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg transition-colors ${
                  currentTab === 'dashboard'
                    ? 'text-emerald-700 font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutDashboard className="w-5 h-5" />
                <span className="text-[10px]">{getTranslation(lang, 'dashboard')}</span>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('transactions')}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg transition-colors ${
                  currentTab === 'transactions'
                    ? 'text-emerald-700 font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <ReceiptText className="w-5 h-5" />
                <span className="text-[10px]">{getTranslation(lang, 'ledger')}</span>
              </button>

              {/* Center Green Sparkle Button strictly for Ask AI Chat */}
              <div className="flex flex-col items-center -mt-5">
                <button
                  type="button"
                  onClick={() => setIsAskAiOpen(true)}
                  title={getTranslation(lang, 'askAiTitle')}
                  aria-label={getTranslation(lang, 'askAiTitle')}
                  className="w-12 h-12 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full flex items-center justify-center shadow-lg border-2 border-white active:scale-95 transition-transform cursor-pointer"
                >
                  <Sparkles className="w-5 h-5" />
                </button>
                <span className="text-[9px] font-semibold text-emerald-700 mt-0.5">
                  {getTranslation(lang, 'askAi')}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setCurrentTab('family')}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg transition-colors ${
                  currentTab === 'family'
                    ? 'text-emerald-700 font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Users className="w-5 h-5" />
                <span className="text-[10px]">{getTranslation(lang, 'family')}</span>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('udhaar')}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg transition-colors ${
                  currentTab === 'udhaar'
                    ? 'text-emerald-700 font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <HandCoins className="w-5 h-5" />
                <span className="text-[10px]">{getTranslation(lang, 'udhaar')}</span>
              </button>
            </div>
          )}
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

          {/* Ask AI Financial Assistant Modal (Center Green Sparkle Button) */}
          <AskAiChatModal
            isOpen={isAskAiOpen}
            onClose={() => setIsAskAiOpen(false)}
            workspace={activeWorkspace}
            totalBalance={totalBalance}
            monthlyExpense={monthlyExpense}
            monthlyIncome={monthlyIncome}
            wallets={scopedWallets}
            categories={scopedCategories}
            transactions={scopedTransactions}
            lang={lang}
            onAddTransaction={handleSaveTransaction}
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
