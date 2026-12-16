import React, { useState } from 'react';
import {
  Repeat,
  Calendar,
  CheckCircle2,
  Plus,
  Play,
  Clock,
  Sparkles,
} from 'lucide-react';
import { Subscription, Wallet, Category, Transaction, Member } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';

interface RecurringViewProps {
  subscriptions: Subscription[];
  wallets: Wallet[];
  categories: Category[];
  members: Member[];
  activeWorkspaceId: string;
  onUpdateSubscription: (sub: Subscription) => void;
  onAddSubscription: (sub: Subscription) => void;
  onLogTransaction: (tx: Transaction) => void;
}

export const RecurringView: React.FC<RecurringViewProps> = ({
  subscriptions,
  wallets,
  categories,
  members,
  activeWorkspaceId,
  onUpdateSubscription,
  onAddSubscription,
  onLogTransaction,
}) => {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [loggedNotice, setLoggedNotice] = useState<string | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [cycleDay, setCycleDay] = useState(5);
  const [selectedWalletId, setSelectedWalletId] = useState(wallets[0]?.id || 'w-cash');
  const [selectedCategoryId, setSelectedCategoryId] = useState(categories[0]?.id || 'c-rent');

  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const totalMonthlyCommitment = subscriptions
    .filter((s) => s.isActive)
    .reduce((acc, s) => acc + s.amount, 0);

  const handleManualLogNow = (sub: Subscription) => {
    const newTx: Transaction = {
      id: `tx-rec-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: sub.amount,
      type: 'EXPENSE',
      timestamp: Date.now(),
      walletId: sub.walletId,
      categoryId: sub.categoryId,
      paidByMemberId: sub.paidByMemberId,
      vendor: sub.title,
      note: `Auto-logged recurring bill (${sub.frequency})`,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onLogTransaction(newTx);
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    onUpdateSubscription({
      ...sub,
      lastAutoLoggedMonth: currentMonth,
    });
    setLoggedNotice(`Logged payment for "${sub.title}" (${formatIndianCurrency(sub.amount)})!`);
    setTimeout(() => setLoggedNotice(null), 2500);
  };

  const handleToggleAutoLog = (sub: Subscription) => {
    onUpdateSubscription({
      ...sub,
      autoLogEnabled: !sub.autoLogEnabled,
    });
  };

  const handleCreateSubscription = (e: React.FormEvent) => {
    e.preventDefault();
    const num = typeof amount === 'number' ? amount : parseFloat(amount);
    if (!num || num <= 0 || !title.trim()) return;

    const newSub: Subscription = {
      id: `sub-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      title: title.trim(),
      amount: num,
      frequency: 'MONTHLY',
      billingCycleDay: cycleDay,
      nextDueDate: Date.now() + 15 * 86400000,
      walletId: selectedWalletId,
      categoryId: selectedCategoryId,
      autoLogEnabled: true,
      notifyBeforeDays: 2,
      isActive: true,
      createdAt: Date.now(),
    };

    onAddSubscription(newSub);
    setTitle('');
    setAmount('');
    setIsAddOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Monthly EMIs, Rent & Recurring Bills
          </h2>
          <p className="text-xs text-slate-500">
            Auto-log recurring household commitments without manual logging
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Add Recurring Bill</span>
        </button>
      </div>

      {/* KPI strip */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
        <div>
          <span className="text-xs font-medium text-slate-500 block">
            Total Fixed Monthly Commitment
          </span>
          <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {formatIndianCurrency(totalMonthlyCommitment)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-xs text-slate-400 block">Active Subscriptions</span>
          <span className="text-base font-semibold text-emerald-700 font-mono">
            {subscriptions.filter((s) => s.isActive).length} items
          </span>
        </div>
      </div>

      {loggedNotice && (
        <div className="p-3 bg-emerald-600 text-white text-xs font-semibold rounded-xl text-center shadow-xs">
          {loggedNotice}
        </div>
      )}

      {/* Add Subscription Form */}
      {isAddOpen && (
        <form
          onSubmit={handleCreateSubscription}
          className="bg-white p-5 rounded-2xl border-2 border-emerald-500/30 shadow-md space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">New Recurring Commitment</h3>
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Subscription / Bill Name *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. SBI Home Loan EMI, House Rent"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                value={amount}
                onChange={(e) =>
                  setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                }
                placeholder="₹ 0.00"
                className="w-full px-3 py-2 text-xs font-bold font-mono rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Day of Month (1 - 31)
              </label>
              <input
                type="number"
                min="1"
                max="31"
                value={cycleDay}
                onChange={(e) => setCycleDay(parseInt(e.target.value) || 1)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Debit Wallet</label>
              <select
                value={selectedWalletId}
                onChange={(e) => setSelectedWalletId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs"
            >
              Save Recurring Bill
            </button>
          </div>
        </form>
      )}

      {/* Subscriptions List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {subscriptions.map((sub) => {
          const wallet = walletMap.get(sub.walletId);
          const category = categoryMap.get(sub.categoryId);

          return (
            <div
              key={sub.id}
              className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{sub.title}</h4>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                    <span>{category?.name || 'Bills'}</span>
                    <span>·</span>
                    <span>{wallet?.name || 'Wallet'}</span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-base font-bold font-mono text-slate-900 tabular-nums">
                    {formatIndianCurrency(sub.amount)}
                  </span>
                  <span className="text-[10px] text-slate-400 block font-medium">
                    Monthly on day {sub.billingCycleDay}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                <button
                  onClick={() => handleToggleAutoLog(sub)}
                  className={`flex items-center gap-1 text-[11px] font-semibold transition-colors ${
                    sub.autoLogEnabled ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>{sub.autoLogEnabled ? 'Auto-Log Enabled' : 'Auto-Log Off'}</span>
                </button>

                <button
                  onClick={() => handleManualLogNow(sub)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md transition-colors"
                >
                  <Play className="w-3 h-3 text-emerald-600" />
                  <span>Log This Month Now</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
