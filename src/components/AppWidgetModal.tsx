import React, { useState } from 'react';
import {
  X,
  Smartphone,
  Plus,
  Coffee,
  Fuel,
  Milk,
  Car,
  ShoppingBag,
  Mic,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { Wallet, Category, Transaction, Member } from '../types';
import { formatIndianCurrency } from '../utils/formatters';

interface AppWidgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  categories: Category[];
  members: Member[];
  activeWorkspaceId: string;
  totalBalance: number;
  monthlyExpense: number;
  onSaveTransaction: (tx: Transaction) => void;
}

const WIDGET_QUICK_ACTIONS = [
  {
    title: 'Chai / Nashta',
    amount: 30,
    categoryName: 'Dining & Chai',
    icon: Coffee,
    color: '#F59E0B',
  },
  {
    title: 'Doodh / Milk',
    amount: 66,
    categoryName: 'Milk & Dairy',
    icon: Milk,
    color: '#06B6D4',
  },
  {
    title: 'Auto / Metro',
    amount: 80,
    categoryName: 'Fuel & Transport',
    icon: Car,
    color: '#6366F1',
  },
  {
    title: 'Daily Sabzi',
    amount: 150,
    categoryName: 'Groceries & Vegetables',
    icon: ShoppingBag,
    color: '#10B981',
  },
  {
    title: 'Petrol 2-Wheeler',
    amount: 200,
    categoryName: 'Fuel & Transport',
    icon: Fuel,
    color: '#EF4444',
  },
  {
    title: 'Petrol Car',
    amount: 1000,
    categoryName: 'Fuel & Transport',
    icon: Fuel,
    color: '#EF4444',
  },
];

export const AppWidgetModal: React.FC<AppWidgetModalProps> = ({
  isOpen,
  onClose,
  wallets,
  categories,
  members,
  activeWorkspaceId,
  totalBalance,
  monthlyExpense,
  onSaveTransaction,
}) => {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleQuickWidgetLog = (action: typeof WIDGET_QUICK_ACTIONS[0]) => {
    const matchedCategory =
      categories.find((c) => c.name.toLowerCase().includes(action.categoryName.toLowerCase())) ||
      categories[0];

    const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
    const selfMember = members.find((m) => m.isSelf) || members[0];

    const newTx: Transaction = {
      id: `tx-widget-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: action.amount,
      type: 'EXPENSE',
      timestamp: Date.now(),
      walletId: cashWallet.id,
      categoryId: matchedCategory.id,
      paidByMemberId: selfMember?.id,
      vendor: action.title,
      note: `1-Tap Home Screen Widget: ${action.title}`,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onSaveTransaction(newTx);
    setSuccessMessage(`Logged ${formatIndianCurrency(action.amount)} for ${action.title}!`);
    setTimeout(() => {
      setSuccessMessage(null);
    }, 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Home Screen "Quick Add" Widget
              </h3>
              <p className="text-xs text-slate-500">
                Log daily family expenses in 1 tap without opening the main app
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Simulated Android / iOS Home Screen Widget (4x2) */}
          <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-xl space-y-4 border border-slate-800">
            {/* Widget Top Bar */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                  HK
                </div>
                <span className="text-xs font-bold text-slate-200 tracking-tight">
                  Hisab Kitab Widget
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">Balance</span>
                <span className="text-xs font-bold font-mono text-emerald-400 tabular-nums">
                  {formatIndianCurrency(totalBalance)}
                </span>
              </div>
            </div>

            {/* Quick 1-Tap Buttons */}
            <div className="grid grid-cols-3 gap-2">
              {WIDGET_QUICK_ACTIONS.map((action, idx) => {
                const IconComponent = action.icon;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleQuickWidgetLog(action)}
                    className="p-2.5 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 rounded-xl text-left transition-transform active:scale-95 flex flex-col justify-between h-20"
                  >
                    <div className="flex items-center justify-between w-full">
                      <IconComponent className="w-4 h-4" style={{ color: action.color }} />
                      <span className="text-[10px] text-slate-400 font-mono">1-Tap</span>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-200 block truncate">
                        {action.title}
                      </span>
                      <span className="text-xs font-bold font-mono text-white tabular-nums">
                        ₹{action.amount}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {successMessage && (
            <div className="p-3 bg-emerald-600 text-white text-xs font-semibold rounded-xl text-center shadow-xs animate-in fade-in">
              {successMessage}
            </div>
          )}

          <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <strong>Widget Protocol:</strong> This widget bypasses main SQLite boot latency,
            committing instant records with atomic WAL checkpoints directly to the local ledger.
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
