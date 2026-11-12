import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  ReceiptText,
  Users,
  HandCoins,
  Repeat,
  Calendar as CalendarIcon,
  Sparkles,
  CloudCheck,
  ShieldCheck,
  ArrowUpRight,
  TrendingDown,
  TrendingUp,
  RotateCcw,
} from 'lucide-react';
import {
  Workspace,
  Wallet,
  Member,
  Category,
  Transaction,
  Subscription,
  SyncStatus,
  Language,
} from './types';
import { LocalStorageDB } from './db/storage';
import { Header } from './components/Header';
import { WalletBar } from './components/WalletBar';
import { CategoryBreakdownChart } from './components/CategoryBreakdownChart';
import { FamilyKhataView } from './components/FamilyKhataView';
import { UdhaarKhataView } from './components/UdhaarKhataView';
import { RecurringView } from './components/RecurringView';
import { CalendarView } from './components/CalendarView';
import { TransactionListView } from './components/TransactionListView';
import { QuickAddModal } from './components/QuickAddModal';
import { BankSmsModal } from './components/BankSmsModal';
import { OcrReceiptModal } from './components/OcrReceiptModal';
import { SyncBackupModal } from './components/SyncBackupModal';
import { BiometricModal } from './components/BiometricModal';
import { AppWidgetModal } from './components/AppWidgetModal';
import { ReportModal } from './components/ReportModal';
import { WalletTransferModal } from './components/WalletTransferModal';
import { AddMemberModal } from './components/AddMemberModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { formatIndianCurrency, formatDate } from './utils/formatters';
import { getTranslation } from './utils/i18n';

export default function App() {
  // Navigation & Localization
  const [currentTab, setCurrentTab] = useState<'dashboard' | 'transactions' | 'family' | 'udhaar' | 'recurring' | 'calendar'>('dashboard');
  const [lang, setLang] = useState<Language>('en');
  const [hideBalance, setHideBalance] = useState(false);

  // Core Data States
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('ws-family');
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    lastSyncedAt: Date.now() - 3600000,
    isSyncing: false,
    driveConnected: true,
    driveEmail: 'mujibrangrej28@gmail.com',
    backupSizeBytes: 42800,
    statusMessage: 'Synced to Google Drive AppData',
    pendingChangesCount: 0,
  });

  // Settings & Modals
  const [smsParserEnabled, setSmsParserEnabled] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isWidgetModalOpen, setIsWidgetModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);

  // Undo delete support
  const [recentlyDeletedTx, setRecentlyDeletedTx] = useState<Transaction | null>(null);

  // Load initial data
  const loadData = () => {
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

    // Anti-kill lifecycle sync hook: listen for visibility changes (onPause/onResume)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // App backgrounded (onPause) - create local backup snapshot
        LocalStorageDB.generateBackupSnapshot();
      } else if (document.visibilityState === 'visible') {
        // App foregrounded (onResume) - refresh status
        setSyncStatus(LocalStorageDB.getSyncStatus());
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleSelectWorkspace = (id: string) => {
    LocalStorageDB.setActiveWorkspaceId(id);
    setActiveWorkspaceId(id);
    setWallets(LocalStorageDB.getWallets(id));
    setMembers(LocalStorageDB.getMembers(id));
    setCategories(LocalStorageDB.getCategories(id));
    setTransactions(LocalStorageDB.getTransactions(id));
    setSubscriptions(LocalStorageDB.getSubscriptions(id));
  };

  const handleSaveTransaction = (tx: Transaction) => {
    LocalStorageDB.addTransaction(tx);
    loadData();
  };

  const handleDeleteTransaction = (id: string) => {
    const target = transactions.find((t) => t.id === id);
    if (target) {
      setRecentlyDeletedTx(target);
      LocalStorageDB.deleteTransaction(id);
      loadData();
    }
  };

  const handleUndoDelete = () => {
    if (recentlyDeletedTx) {
      LocalStorageDB.addTransaction(recentlyDeletedTx);
      setRecentlyDeletedTx(null);
      loadData();
    }
  };

  const handleUpdateTransaction = (tx: Transaction) => {
    LocalStorageDB.updateTransaction(tx);
    loadData();
  };

  const handleUpdateCategory = (category: Category) => {
    LocalStorageDB.updateCategory(category);
    loadData();
  };


  const handleSaveTransfer = (
    sourceWalletId: string,
    destWalletId: string,
    amount: number,
    note?: string
  ) => {
    const allWallets = LocalStorageDB.getWallets();
    const src = allWallets.find((w) => w.id === sourceWalletId);
    const dst = allWallets.find((w) => w.id === destWalletId);
    if (src) src.initialBalance -= amount;
    if (dst) dst.initialBalance += amount;
    LocalStorageDB.saveWallets(allWallets);

    const newTx: Transaction = {
      id: `tx-xfer-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount,
      type: 'TRANSFER',
      timestamp: Date.now(),
      walletId: sourceWalletId,
      destinationWalletId: destWalletId,
      categoryId: categories[0]?.id || 'c-bills',
      vendor: `Transfer to ${dst?.name || 'Wallet'}`,
      note: note || `Transferred from ${src?.name} to ${dst?.name}`,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    LocalStorageDB.addTransaction(newTx);
    loadData();
  };

  const handleAddWallet = (wallet: Wallet) => {
    const allWallets = LocalStorageDB.getWallets();
    allWallets.push(wallet);
    LocalStorageDB.saveWallets(allWallets);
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
      const updated: SyncStatus = {
        ...syncStatus,
        isSyncing: false,
        lastSyncedAt: Date.now(),
        backupSizeBytes: 44200,
        statusMessage: 'All records synced to hidden Google Drive AppData folder',
      };
      LocalStorageDB.saveSyncStatus(updated);
      setSyncStatus(updated);
    }, 1200);
  };

  // Financial calculations
  const totalBalance = wallets
    .filter((w) => !w.isExcludedFromTotal)
    .reduce((acc, w) => acc + w.initialBalance, 0);

  const monthlyExpense = transactions
    .filter((t) => t.type === 'EXPENSE')
    .reduce((acc, t) => acc + t.amount, 0);

  const monthlyIncome = transactions
    .filter((t) => t.type === 'INCOME')
    .reduce((acc, t) => acc + t.amount, 0);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100/70 text-slate-900 flex flex-col font-sans pb-24 lg:pb-8 antialiased selection:bg-emerald-500 selection:text-white">
      {/* Top Header */}
      <Header
        currentTab={currentTab}
        onTabChange={(t) => setCurrentTab(t as any)}
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
        syncStatus={syncStatus}
        onOpenSync={() => setIsSyncModalOpen(true)}
        onOpenQuickAdd={() => setIsQuickAddOpen(true)}
        onOpenSmsParser={() => setIsSmsModalOpen(true)}
        onOpenOcr={() => setIsOcrModalOpen(true)}
        onOpenReport={() => setIsReportModalOpen(true)}
        onOpenWidget={() => setIsWidgetModalOpen(true)}
        isLocked={isLocked}
        onToggleLock={() => setIsLocked((prev) => !prev)}
      />

      {/* Wallet Bar & Workspace Selector */}
      <WalletBar
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onSelectWorkspace={handleSelectWorkspace}
        wallets={wallets}
        totalBalance={totalBalance}
        monthlyExpense={monthlyExpense}
        monthlyIncome={monthlyIncome}
        hideBalance={hideBalance}
        onToggleHideBalance={() => setHideBalance((h) => !h)}
        lang={lang}
        onOpenSmsParser={() => setIsSmsModalOpen(true)}
        onOpenOcr={() => setIsOcrModalOpen(true)}
        onExportCsv={() => setIsSyncModalOpen(true)}
        onImportCsv={() => setIsSyncModalOpen(true)}
        onOpenWalletTransfer={() => setIsTransferModalOpen(true)}
      />

      {/* Main Viewport Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {/* Tab 1: Dashboard Overview */}
        {currentTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Left Column: Spending Breakdown Donut / Bars */}
              <div className="lg:col-span-1 space-y-4">
                <CategoryBreakdownChart
                  transactions={transactions}
                  categories={categories}
                  onUpdateCategory={handleUpdateCategory}
                />

                {/* WhatsApp-Style Sync Card */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <CloudCheck className="w-4 h-4 text-emerald-600" />
                      <span>Drive AppData Sync</span>
                    </span>
                    <button
                      onClick={handleTriggerSync}
                      disabled={syncStatus.isSyncing}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
                    >
                      {syncStatus.isSyncing ? 'Syncing...' : 'Sync Now'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Local database checkpointed to encrypted snapshot. Survives aggressive OEM battery killers.
                  </p>
                  <div className="text-[10px] text-slate-400 font-mono">
                    Last backup: {syncStatus.lastSyncedAt ? formatDate(syncStatus.lastSyncedAt, 'time') : 'Recent'}
                  </div>
                </div>
              </div>

              {/* Right 2 Columns: Recent Transactions & Quick Ledger Actions */}
              <div className="lg:col-span-2 space-y-4">
                <TransactionListView
                  transactions={transactions}
                  categories={categories}
                  wallets={wallets}
                  members={members}
                  onDeleteTransaction={handleDeleteTransaction}
                  onUndoDelete={handleUndoDelete}
                  canUndo={Boolean(recentlyDeletedTx)}
                  deletedTxTitle={recentlyDeletedTx?.vendor || recentlyDeletedTx?.note}
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Full Transactions Ledger */}
        {currentTab === 'transactions' && (
          <TransactionListView
            transactions={transactions}
            categories={categories}
            wallets={wallets}
            members={members}
            onDeleteTransaction={handleDeleteTransaction}
            onUndoDelete={handleUndoDelete}
            canUndo={Boolean(recentlyDeletedTx)}
            deletedTxTitle={recentlyDeletedTx?.vendor || recentlyDeletedTx?.note}
          />
        )}

        {/* Tab 3: Family Khata (Member-wise Isolation) */}
        {currentTab === 'family' && (
          <FamilyKhataView
            members={members}
            transactions={transactions}
            categories={categories}
            wallets={wallets}
            onOpenAddMember={() => setIsAddMemberModalOpen(true)}
            onAddTransaction={handleSaveTransaction}
          />
        )}

        {/* Tab 4: Udhaar Khata (Lending & Borrowing Ledger) */}
        {currentTab === 'udhaar' && (
          <UdhaarKhataView
            transactions={transactions}
            wallets={wallets}
            categories={categories}
            activeWorkspaceId={activeWorkspaceId}
            onUpdateTransaction={handleUpdateTransaction}
            onAddTransaction={handleSaveTransaction}
          />
        )}

        {/* Tab 5: Recurring EMIs & Rent */}
        {currentTab === 'recurring' && (
          <RecurringView
            subscriptions={subscriptions}
            wallets={wallets}
            categories={categories}
            members={members}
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
            transactions={transactions}
            categories={categories}
            wallets={wallets}
          />
        )}
      </main>

      {/* Floating Bottom Quick Action for Mobile Ergonomics */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 w-full max-w-full bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] flex items-center justify-around">
        <button
          onClick={() => setCurrentTab('dashboard')}
          className={`flex flex-col items-center gap-0.5 ${
            currentTab === 'dashboard' ? 'text-emerald-700 font-bold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[10px]">Dashboard</span>
        </button>

        <button
          onClick={() => setCurrentTab('transactions')}
          className={`flex flex-col items-center gap-0.5 ${
            currentTab === 'transactions' ? 'text-emerald-700 font-bold' : 'text-slate-500'
          }`}
        >
          <ReceiptText className="w-5 h-5" />
          <span className="text-[10px]">Ledger</span>
        </button>

        {/* Center Quick Add Action */}
        <button
          onClick={() => setIsQuickAddOpen(true)}
          className="w-12 h-12 -mt-5 bg-emerald-600 text-white rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-transform"
        >
          <Sparkles className="w-6 h-6" />
        </button>

        <button
          onClick={() => setCurrentTab('family')}
          className={`flex flex-col items-center gap-0.5 ${
            currentTab === 'family' ? 'text-emerald-700 font-bold' : 'text-slate-500'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px]">Family</span>
        </button>

        <button
          onClick={() => setCurrentTab('udhaar')}
          className={`flex flex-col items-center gap-0.5 ${
            currentTab === 'udhaar' ? 'text-emerald-700 font-bold' : 'text-slate-500'
          }`}
        >
          <HandCoins className="w-5 h-5" />
          <span className="text-[10px]">Udhaar</span>
        </button>
      </div>

      {/* Modals & Dialogs */}
      <QuickAddModal
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        wallets={wallets}
        members={members}
        categories={categories}
        activeWorkspaceId={activeWorkspaceId}
        onSaveTransaction={handleSaveTransaction}
      />

      <BankSmsModal
        isOpen={isSmsModalOpen}
        onClose={() => setIsSmsModalOpen(false)}
        wallets={wallets}
        categories={categories}
        activeWorkspaceId={activeWorkspaceId}
        smsParserEnabled={smsParserEnabled}
        onToggleSmsParser={setSmsParserEnabled}
        onSaveTransaction={handleSaveTransaction}
      />

      <OcrReceiptModal
        isOpen={isOcrModalOpen}
        onClose={() => setIsOcrModalOpen(false)}
        wallets={wallets}
        categories={categories}
        activeWorkspaceId={activeWorkspaceId}
        onSaveTransaction={handleSaveTransaction}
      />

      <SyncBackupModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        syncStatus={syncStatus}
        onTriggerSync={handleTriggerSync}
        onDataRestored={loadData}
        activeWorkspaceId={activeWorkspaceId}
      />

      {/* Phase 2: Home Screen Quick Add Widget Modal */}
      <AppWidgetModal
        isOpen={isWidgetModalOpen}
        onClose={() => setIsWidgetModalOpen(false)}
        wallets={wallets}
        categories={categories}
        members={members}
        activeWorkspaceId={activeWorkspaceId}
        totalBalance={totalBalance}
        monthlyExpense={monthlyExpense}
        onSaveTransaction={handleSaveTransaction}
      />

      {/* Phase 2: Printable PDF Statement & Excel Export Modal */}
      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        workspace={workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0]}
        transactions={transactions}
        categories={categories}
        wallets={wallets}
        members={members}
      />

      {/* Phase 2: Inter-Wallet Transfer & Add Wallet Modal */}
      <WalletTransferModal
        isOpen={isTransferModalOpen}
        onClose={() => setIsTransferModalOpen(false)}
        wallets={wallets}
        activeWorkspaceId={activeWorkspaceId}
        onSaveTransfer={handleSaveTransfer}
        onAddWallet={handleAddWallet}
      />

      {/* Phase 2: Add Family Member Modal */}
      <AddMemberModal
        isOpen={isAddMemberModalOpen}
        onClose={() => setIsAddMemberModalOpen(false)}
        activeWorkspaceId={activeWorkspaceId}
        onAddMember={handleAddMember}
      />

      {/* Offline Status Toast */}
      <OfflineIndicator />

      {/* Biometric Lock Guard */}
      <BiometricModal
        isOpen={isLocked}
        onUnlock={() => setIsLocked(false)}
      />
    </div>
  );
}
