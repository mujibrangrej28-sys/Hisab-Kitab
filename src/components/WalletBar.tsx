import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Wallet as WalletIcon,
  CreditCard,
  Smartphone,
  Banknote,
  Landmark,
  Plus,
  MessageSquare,
  Receipt,
  Pencil,
  Check,
  X,
  PenLine,
  Settings2,
  Trash2,
  Calendar,
} from 'lucide-react';
import { Wallet, Workspace, Language } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';

export interface MonthYearFilter {
  month: number; // 0-11, or -1 for All Time
  year: number;
}

interface WalletBarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onOpenManageSpaces: () => void;
  wallets: Wallet[];
  totalBalance: number;
  monthlyExpense: number;
  monthlyIncome: number;
  selectedPeriod: MonthYearFilter;
  availablePeriods: { label: string; month: number; year: number }[];
  onSelectPeriod: (period: MonthYearFilter) => void;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  lang: Language;
  onOpenManualAdd: () => void;
  onOpenSmsParser: () => void;
  onOpenOcr: () => void;
  onOpenWalletTransfer: () => void;
  onUpdateWalletBalance: (walletId: string, newBalance: number) => void;
  onRenameWallet: (walletId: string, newName: string) => void;
  onDeleteWallet: (walletId: string) => void;
}

export const WalletBar: React.FC<WalletBarProps> = ({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onOpenManageSpaces,
  wallets,
  totalBalance,
  monthlyExpense,
  monthlyIncome,
  selectedPeriod,
  availablePeriods,
  onSelectPeriod,
  hideBalance,
  onToggleHideBalance,
  lang,
  onOpenManualAdd,
  onOpenSmsParser,
  onOpenOcr,
  onOpenWalletTransfer,
  onUpdateWalletBalance,
  onRenameWallet,
  onDeleteWallet,
}) => {
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [walletNameInput, setWalletNameInput] = useState<string>('');
  const [balanceInput, setBalanceInput] = useState<string>('');

  const getWalletIcon = (type: string) => {
    switch (type) {
      case 'CASH':
        return <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />;
      case 'BANK_ACCOUNT':
        return <Landmark className="w-4 h-4 text-blue-600 shrink-0" />;
      case 'CREDIT_CARD':
        return <CreditCard className="w-4 h-4 text-rose-600 shrink-0" />;
      case 'UPI':
        return <Smartphone className="w-4 h-4 text-purple-600 shrink-0" />;
      default:
        return <WalletIcon className="w-4 h-4 text-slate-600 shrink-0" />;
    }
  };

  const handleStartEdit = (wallet: Wallet) => {
    setEditingWalletId(wallet.id);
    setWalletNameInput(wallet.name);
    setBalanceInput(String(wallet.initialBalance));
  };

  const handleSaveEdit = (walletId: string) => {
    if (walletNameInput.trim()) {
      onRenameWallet(walletId, walletNameInput.trim());
    }
    const parsed = parseFloat(balanceInput);
    if (!isNaN(parsed)) {
      onUpdateWalletBalance(walletId, parsed);
    }
    setEditingWalletId(null);
  };

  const netSavings = monthlyIncome - monthlyExpense;
  const activeWorkspace = workspaces.find((ws) => ws.id === activeWorkspaceId) || workspaces[0];
  const spaceName = activeWorkspace?.name || 'Personal';

  return (
    <div className="bg-slate-50 border-b border-slate-200 py-3.5 px-4 sm:px-6 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto space-y-3">
        {/* Row 1: Customizable Space Selector (hidden scrollbar + "+ Add" pill + Manage icon) & Clean Action Row */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 max-w-full overflow-x-auto no-scrollbar py-0.5">
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {getTranslation(lang, 'spaceLabel')}
              </span>
              <button
                type="button"
                onClick={onOpenManageSpaces}
                title={getTranslation(lang, 'manageSpaces')}
                aria-label="Manage Spaces"
                className="p-1 text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 rounded-md transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shrink-0">
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    activeWorkspaceId === ws.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {ws.name}
                </button>
              ))}

              <button
                type="button"
                onClick={onOpenManageSpaces}
                className="px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {getTranslation(lang, 'addSpace')}
              </button>
            </div>
          </div>

          {/* Clean Action Row: + Manual Entry, Bank SMS, Scan Bill, and Compact Month/Year Selector */}
          <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto justify-between lg:justify-end">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onOpenManualAdd}
                className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors shadow-xs whitespace-nowrap"
              >
                <PenLine className="w-3.5 h-3.5 text-emerald-400" />
                <span>{getTranslation(lang, 'manualEntry')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSmsParser}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-2xs whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                <span>{getTranslation(lang, 'smsParser')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenOcr}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-2xs whitespace-nowrap"
              >
                <Receipt className="w-3.5 h-3.5 text-amber-600" />
                <span>{getTranslation(lang, 'scanReceipt')}</span>
              </button>
            </div>

            {/* Compact Month/Year Selector Dropdown */}
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 shadow-2xs shrink-0">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <select
                aria-label="Select Month and Year"
                value={`${selectedPeriod.year}-${selectedPeriod.month}`}
                onChange={(e) => {
                  const [y, m] = e.target.value.split('-').map(Number);
                  onSelectPeriod({ year: y, month: m });
                }}
                className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none cursor-pointer pr-1"
              >
                {availablePeriods.map((p) => (
                  <option key={`${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Row 2: Compact Summary Cards — Dynamic "[Active Space Name] Balance" on top + 2-column Spent & Income grid */}
        <div className="space-y-2.5">
          {/* Main Balance Card */}
          <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-1.5 text-xs font-semibold text-slate-600">
                <span className="whitespace-nowrap">
                  {spaceName} {getTranslation(lang, 'balanceSuffix')}
                </span>
                <button
                  type="button"
                  onClick={onToggleHideBalance}
                  title={
                    hideBalance
                      ? getTranslation(lang, 'showBalance')
                      : getTranslation(lang, 'hideBalance')
                  }
                  aria-label={hideBalance ? 'Show Balance' : 'Hide Balance'}
                  className="text-slate-400 hover:text-slate-700 transition-colors p-0.5"
                >
                  {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums mt-0.5">
                {hideBalance ? '₹ ••••••' : formatIndianCurrency(totalBalance)}
              </div>
              <span className="text-[11px] text-slate-400">
                {getTranslation(lang, 'acrossActiveWallets')}
              </span>
            </div>

            <div className="text-right shrink-0 pl-3 border-l border-slate-100">
              <span className="text-[11px] font-medium text-slate-500 block">
                {getTranslation(lang, 'netSavings')}
              </span>
              <span
                className={`text-sm sm:text-base font-bold font-mono tabular-nums ${
                  netSavings >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {hideBalance ? '₹ ••••' : formatIndianCurrency(netSavings)}
              </span>
              <span className="text-[10px] text-slate-400 block">
                {getTranslation(lang, 'monthlyNet')}
              </span>
            </div>
          </div>

          {/* Compact 2-Column Grid: This Month Spent | Income Received */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center">
              <span className="text-[11px] sm:text-xs font-medium text-slate-500">
                {getTranslation(lang, 'monthlyExpense')}
              </span>
              <div className="text-base sm:text-xl font-bold tracking-tight text-rose-600 font-mono tabular-nums mt-0.5">
                {hideBalance ? '₹ ••••••' : formatIndianCurrency(monthlyExpense)}
              </div>
            </div>

            <div className="bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center">
              <span className="text-[11px] sm:text-xs font-medium text-slate-500">
                {getTranslation(lang, 'monthlyIncome')}
              </span>
              <div className="text-base sm:text-xl font-bold tracking-tight text-emerald-600 font-mono tabular-nums mt-0.5">
                {hideBalance ? '₹ ••••••' : formatIndianCurrency(monthlyIncome)}
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Customizable Wallet Pills per Space (Edit Name/Balance, Delete, + Add Wallet) */}
        <div className="flex items-center gap-2 overflow-x-auto flex-nowrap no-scrollbar pb-0.5 pr-3 w-full max-w-full">
          <span className="text-xs font-medium text-slate-500 shrink-0">
            {getTranslation(lang, 'walletsLabel')}
          </span>
          {wallets.map((wallet) => {
            const isEditing = editingWalletId === wallet.id;

            return (
              <div
                key={wallet.id}
                className="flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs shrink-0 shadow-2xs"
              >
                {getWalletIcon(wallet.type)}

                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSaveEdit(wallet.id);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={walletNameInput}
                      onChange={(e) => setWalletNameInput(e.target.value)}
                      placeholder="Wallet name"
                      aria-label="Wallet name"
                      className="w-24 px-1.5 py-0.5 text-xs font-medium border border-slate-300 rounded focus:outline-none focus:border-emerald-500 text-slate-900 bg-white"
                    />
                    <span className="text-slate-400 font-mono">₹</span>
                    <input
                      type="number"
                      step="any"
                      value={balanceInput}
                      onChange={(e) => setBalanceInput(e.target.value)}
                      aria-label={`Balance for ${wallet.name}`}
                      className="w-20 px-1.5 py-0.5 text-xs font-mono font-bold border border-emerald-400 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 text-slate-900 bg-emerald-50/40"
                      autoFocus
                    />
                    <button
                      type="submit"
                      title="Save wallet changes"
                      aria-label={`Save changes for ${wallet.name}`}
                      className="p-1 text-emerald-700 hover:bg-emerald-100 rounded transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    {wallets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteWallet(wallet.id);
                          setEditingWalletId(null);
                        }}
                        title={`Delete ${wallet.name}`}
                        aria-label={`Delete ${wallet.name}`}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingWalletId(null)}
                      title="Cancel edit"
                      aria-label="Cancel wallet edit"
                      className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="font-medium text-slate-800">{wallet.name}</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        wallet.initialBalance < 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {hideBalance ? '••••' : formatIndianCurrency(wallet.initialBalance)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(wallet)}
                      title={`Edit ${wallet.name}`}
                      aria-label={`Edit ${wallet.name} balance`}
                      className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-colors"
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
            onClick={onOpenWalletTransfer}
            className="flex items-center gap-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold shrink-0 transition-colors shadow-2xs whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{getTranslation(lang, 'addWallet')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
