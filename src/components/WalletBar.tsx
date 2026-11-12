import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Building2,
  Wallet as WalletIcon,
  CreditCard,
  Smartphone,
  Banknote,
  Landmark,
  Plus,
  MessageSquare,
  Receipt,
  Download,
  Upload,
} from 'lucide-react';
import { Wallet, Workspace, Language } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';

interface WalletBarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  wallets: Wallet[];
  totalBalance: number;
  monthlyExpense: number;
  monthlyIncome: number;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  lang: Language;
  onOpenSmsParser: () => void;
  onOpenOcr: () => void;
  onExportCsv: () => void;
  onImportCsv: () => void;
  onOpenWalletTransfer: () => void;
}

export const WalletBar: React.FC<WalletBarProps> = ({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  wallets,
  totalBalance,
  monthlyExpense,
  monthlyIncome,
  hideBalance,
  onToggleHideBalance,
  lang,
  onOpenSmsParser,
  onOpenOcr,
  onExportCsv,
  onImportCsv,
  onOpenWalletTransfer,
}) => {
  const getWalletIcon = (type: string) => {
    switch (type) {
      case 'CASH':
        return <Banknote className="w-4 h-4 text-emerald-600" />;
      case 'BANK_ACCOUNT':
        return <Landmark className="w-4 h-4 text-blue-600" />;
      case 'CREDIT_CARD':
        return <CreditCard className="w-4 h-4 text-rose-600" />;
      case 'UPI':
        return <Smartphone className="w-4 h-4 text-purple-600" />;
      default:
        return <WalletIcon className="w-4 h-4 text-slate-600" />;
    }
  };

  const netSavings = monthlyIncome - monthlyExpense;

  return (
    <div className="bg-slate-50 border-b border-slate-200 py-4 px-4 sm:px-6 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Row 1: Workspace selector & Quick Tool Actions */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Space:
            </span>
            <div className="flex items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-lg">
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  onClick={() => onSelectWorkspace(ws.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    activeWorkspaceId === ws.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ws.name}
                </button>
              ))}
            </div>
          </div>

          {/* Quick zero-cost edge AI tools */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={onOpenSmsParser}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-xs"
            >
              <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
              <span>{getTranslation(lang, 'smsParser')}</span>
            </button>

            <button
              onClick={onOpenOcr}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors shadow-xs"
            >
              <Receipt className="w-3.5 h-3.5 text-amber-600" />
              <span>{getTranslation(lang, 'scanReceipt')}</span>
            </button>

            <button
              onClick={onExportCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors shadow-xs"
              title="Download CSV report"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">CSV</span>
            </button>

            <button
              onClick={onImportCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors shadow-xs"
              title="Import historical transactions CSV"
            >
              <Upload className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Import</span>
            </button>
          </div>
        </div>

        {/* Row 2: Household Summary Banner */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          {/* Total Balance with 👁️ toggle */}
          <div className="flex flex-col justify-center">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-1">
              <span>{getTranslation(lang, 'totalBalance')}</span>
              <button
                onClick={onToggleHideBalance}
                title={hideBalance ? getTranslation(lang, 'showBalance') : getTranslation(lang, 'hideBalance')}
                className="text-slate-400 hover:text-slate-700 transition-colors p-0.5"
              >
                {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {hideBalance ? '₹ ••••••' : formatIndianCurrency(totalBalance)}
            </div>
            <span className="text-[11px] text-slate-400 mt-0.5">Across all active wallets</span>
          </div>

          {/* This Month Spent */}
          <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-4 flex flex-col justify-center">
            <span className="text-xs font-medium text-slate-500 mb-1">
              {getTranslation(lang, 'monthlyExpense')}
            </span>
            <div className="text-xl font-bold tracking-tight text-rose-600 font-mono tabular-nums">
              {hideBalance ? '₹ ••••••' : formatIndianCurrency(monthlyExpense)}
            </div>
            <span className="text-[11px] text-slate-400 mt-0.5">November 2026</span>
          </div>

          {/* Income Received */}
          <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-4 flex flex-col justify-center">
            <span className="text-xs font-medium text-slate-500 mb-1">
              {getTranslation(lang, 'monthlyIncome')}
            </span>
            <div className="text-xl font-bold tracking-tight text-emerald-600 font-mono tabular-nums">
              {hideBalance ? '₹ ••••••' : formatIndianCurrency(monthlyIncome)}
            </div>
            <span className="text-[11px] text-slate-400 mt-0.5">Salary & credits</span>
          </div>

          {/* Net Household Savings */}
          <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-4 flex flex-col justify-center">
            <span className="text-xs font-medium text-slate-500 mb-1">
              {getTranslation(lang, 'netSavings')}
            </span>
            <div
              className={`text-xl font-bold tracking-tight font-mono tabular-nums ${
                netSavings >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {hideBalance ? '₹ ••••••' : formatIndianCurrency(netSavings)}
            </div>
            <span className="text-[11px] text-slate-400 mt-0.5">Available liquidity</span>
          </div>
        </div>

        {/* Row 3: Individual Wallet Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 w-full max-w-full">
          <span className="text-xs font-medium text-slate-500 shrink-0">Wallets:</span>
          {wallets.map((wallet) => (
            <div
              key={wallet.id}
              className="flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs shrink-0 shadow-2xs"
            >
              {getWalletIcon(wallet.type)}
              <span className="font-medium text-slate-800">{wallet.name}</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  wallet.initialBalance < 0 ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {hideBalance ? '••••' : formatIndianCurrency(wallet.initialBalance)}
              </span>
            </div>
          ))}

          <button
            onClick={onOpenWalletTransfer}
            className="flex items-center gap-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold shrink-0 transition-colors shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Transfer / Add Wallet</span>
          </button>
        </div>
      </div>
    </div>
  );
};
