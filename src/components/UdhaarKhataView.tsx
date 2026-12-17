import React, { useState } from 'react';
import {
  HandCoins,
  Send,
  CheckCircle2,
  Clock,
  Plus,
  Phone,
  MessageCircle,
  Pencil,
} from 'lucide-react';
import { Transaction, Wallet, Category, Language } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';

interface UdhaarKhataViewProps {
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
  activeWorkspaceId: string;
  lang?: Language;
  onUpdateTransaction: (tx: Transaction) => void;
  onAddTransaction: (tx: Transaction) => void;
  onEditTransaction?: (tx: Transaction) => void;
}

export const UdhaarKhataView: React.FC<UdhaarKhataViewProps> = ({
  transactions,
  wallets,
  categories,
  activeWorkspaceId,
  lang = 'en',
  onUpdateTransaction,
  onAddTransaction,
  onEditTransaction,
}) => {
  const [filterType, setFilterType] = useState<'ALL' | 'GIVEN' | 'TAKEN'>('ALL');
  const [isAddOpen, setIsAddOpen] = useState(false);

  // New Udhaar state
  const [personName, setPersonName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [udhaarType, setUdhaarType] = useState<'UDHAAR_GIVEN' | 'UDHAAR_TAKEN'>('UDHAAR_GIVEN');
  const [note, setNote] = useState('');
  const [dueDays, setDueDays] = useState(14);

  // Filter Udhaar transactions
  const udhaarList = transactions.filter(
    (t) => t.type === 'UDHAAR_GIVEN' || t.type === 'UDHAAR_TAKEN'
  );

  const displayedList = udhaarList.filter((t) => {
    if (filterType === 'GIVEN') return t.type === 'UDHAAR_GIVEN';
    if (filterType === 'TAKEN') return t.type === 'UDHAAR_TAKEN';
    return true;
  });

  // Calculate totals
  const totalGiven = udhaarList
    .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
    .reduce((acc, t) => acc + t.amount, 0);

  const totalTaken = udhaarList
    .filter((t) => t.type === 'UDHAAR_TAKEN' && !t.isSettled)
    .reduce((acc, t) => acc + t.amount, 0);

  const handleToggleSettled = (tx: Transaction) => {
    onUpdateTransaction({
      ...tx,
      isSettled: !tx.isSettled,
      updatedAt: Date.now(),
    });
  };

  const handleCreateUdhaar = (e: React.FormEvent) => {
    e.preventDefault();
    const num = typeof amount === 'number' ? amount : parseFloat(amount);
    if (!num || num <= 0 || !personName.trim()) return;

    const udhaarCategory =
      categories.find((c) => c.type === 'UDHAAR') || categories[0];

    const newTx: Transaction = {
      id: `tx-udh-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: num,
      type: udhaarType,
      timestamp: Date.now(),
      walletId: wallets[0]?.id || 'w-cash',
      categoryId: udhaarCategory.id,
      vendor: personName.trim(),
      counterpartyPhone: phoneNumber.trim() || undefined,
      note: note.trim() || undefined,
      isSettled: false,
      dueDate: Date.now() + dueDays * 86400000,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onAddTransaction(newTx);
    setPersonName('');
    setPhoneNumber('');
    setAmount('');
    setNote('');
    setIsAddOpen(false);
  };

  const generateWhatsAppReminderUrl = (tx: Transaction) => {
    const person = tx.vendor || 'Friend';
    const formattedAmt = formatIndianCurrency(tx.amount);
    const message = `Namaste ${person} ji, Hisab Kitab se vinamra anurodh: ${formattedAmt} ka pending hisab baki hai. Kripya samay milte hi check kar lein. Dhanyawad! 🙏`;
    const cleanDigits = (tx.counterpartyPhone || '').replace(/\D/g, '');
    const waPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
    return waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

  return (
    <div className="space-y-6">
      {/* Header and Stats */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {getTranslation(lang, 'udhaarKhataTitle')}
          </h2>
          <p className="text-xs text-slate-500">
            {getTranslation(lang, 'udhaarKhataSub')}
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>{getTranslation(lang, 'newUdhaarEntry')}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 block mb-1">
            {getTranslation(lang, 'youLent')}
          </span>
          <div className="text-2xl font-bold font-mono text-emerald-600 tabular-nums">
            {formatIndianCurrency(totalGiven)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Money given to relatives, friends & neighbors
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 block mb-1">
            {getTranslation(lang, 'youBorrowed')}
          </span>
          <div className="text-2xl font-bold font-mono text-rose-600 tabular-nums">
            {formatIndianCurrency(totalTaken)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Store tabs, friend borrowings to return
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          onClick={() => setFilterType('ALL')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            filterType === 'ALL'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All ({udhaarList.length})
        </button>
        <button
          onClick={() => setFilterType('GIVEN')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            filterType === 'GIVEN'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Lent / Given ({udhaarList.filter((t) => t.type === 'UDHAAR_GIVEN').length})
        </button>
        <button
          onClick={() => setFilterType('TAKEN')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            filterType === 'TAKEN'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Borrowed / Taken ({udhaarList.filter((t) => t.type === 'UDHAAR_TAKEN').length})
        </button>
      </div>

      {/* Add New Udhaar Drawer/Card if open */}
      {isAddOpen && (
        <form
          onSubmit={handleCreateUdhaar}
          className="bg-white p-5 rounded-2xl border-2 border-amber-500/30 shadow-md space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">Add Outside Udhaar Record</h3>
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Person / Store Name *
              </label>
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="e.g., Sharma Ji, Ramesh Kirana"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WhatsApp / Phone No.
              </label>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g., 9876543210"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Udhaar Amount (₹) *
              </label>
              <input
                type="number"
                required
                value={amount}
                onChange={(e) =>
                  setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                }
                placeholder="₹ 0.00"
                className="w-full px-3 py-2 text-xs font-bold font-mono rounded-lg border border-slate-300 text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Direction / Type
              </label>
              <select
                value={udhaarType}
                onChange={(e) => setUdhaarType(e.target.value as any)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              >
                <option value="UDHAAR_GIVEN">Maine Diya (Lent / Receive back)</option>
                <option value="UDHAAR_TAKEN">Maine Liya (Borrowed / Return back)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Due in (Days)
              </label>
              <input
                type="number"
                value={dueDays}
                onChange={(e) => setDueDays(parseInt(e.target.value) || 7)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purpose / Reason
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Emergency medical loan"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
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
              className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs"
            >
              Save Udhaar Entry
            </button>
          </div>
        </form>
      )}

      {/* Udhaar Ledger Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {displayedList.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No outside Udhaar entries recorded.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayedList.map((tx) => {
              const isGiven = tx.type === 'UDHAAR_GIVEN';

              return (
                <div
                  key={tx.id}
                  className={`p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 transition-colors ${
                    tx.isSettled ? 'bg-slate-50/70 opacity-75' : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        tx.isSettled
                          ? 'bg-slate-200 text-slate-600'
                          : isGiven
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      <HandCoins className="w-4 h-4" />
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {tx.vendor || 'Counterparty'}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            tx.isSettled
                              ? 'bg-slate-200 text-slate-700'
                              : isGiven
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {tx.isSettled ? 'Settled (चुकता)' : isGiven ? 'You Lent' : 'You Borrowed'}
                        </span>
                      </div>

                      <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500 mt-1">
                        <span>Date: {formatDate(tx.timestamp, 'short')}</span>
                        {tx.counterpartyPhone && (
                          <>
                            <span>·</span>
                            <span className="flex items-center gap-1 text-slate-600 font-mono">
                              <Phone className="w-3 h-3" /> {tx.counterpartyPhone}
                            </span>
                          </>
                        )}
                        {tx.dueDate && (
                          <>
                            <span>·</span>
                            <span className="flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3 h-3" /> Due: {formatDate(tx.dueDate, 'short')}
                            </span>
                          </>
                        )}
                        {tx.note && (
                          <>
                            <span>·</span>
                            <span className="text-slate-600">{tx.note}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0">
                    <div className="text-right">
                      <span
                        className={`text-base font-bold font-mono tabular-nums ${
                          tx.isSettled
                            ? 'text-slate-500 line-through'
                            : isGiven
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                        }`}
                      >
                        {formatIndianCurrency(tx.amount)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* WhatsApp Reminder Button */}
                      {isGiven && !tx.isSettled && (
                        <a
                          href={generateWhatsAppReminderUrl(tx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Send polite payment reminder on WhatsApp"
                          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>WhatsApp</span>
                        </a>
                      )}

                      {/* Settle Toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleSettled(tx)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          tx.isSettled
                            ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                        }`}
                      >
                        {tx.isSettled ? 'Reopen' : 'Mark Settled'}
                      </button>

                      {/* Edit Entry (Delete lives safely inside Edit modal) */}
                      {onEditTransaction && (
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          title={getTranslation(lang, 'editEntry')}
                          aria-label={`Edit ${tx.vendor || 'Udhaar entry'}`}
                          className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
