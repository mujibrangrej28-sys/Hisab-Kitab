import React, { useState, useRef } from 'react';
import { Transaction, Wallet, Category, Member, Language } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { parseHinglishText } from '../utils/nlpParser';
import { startVoiceRecognition } from '../utils/voiceInput';
import {
  Plus,
  Minus,
  HandCoins,
  Mic,
  MicOff,
  Edit2,
  Trash2,
  Check,
  X,
  Banknote,
  Smartphone,
} from 'lucide-react';

interface SimpleModeViewProps {
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
  members: Member[];
  activeWorkspaceId: string;
  totalBalance: number;
  lang: Language;
  onSaveTransaction: (tx: Transaction) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
}

type SimpleFormType = 'INCOME' | 'EXPENSE' | 'UDHAAR';

export const SimpleModeView: React.FC<SimpleModeViewProps> = ({
  transactions,
  wallets,
  categories,
  members,
  activeWorkspaceId,
  totalBalance,
  lang,
  onSaveTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
}) => {
  const [activeForm, setActiveForm] = useState<SimpleFormType | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI'>('CASH');
  const [udhaarDirection, setUdhaarDirection] = useState<'UDHAAR_GIVEN' | 'UDHAAR_TAKEN'>(
    'UDHAAR_GIVEN'
  );
  const [isListening, setIsListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const noteInputRef = useRef<HTMLInputElement>(null);
  const stopVoiceRef = useRef<(() => void) | null>(null);

  const totalIncome = transactions
    .filter((tx) => tx.type === 'INCOME' || tx.type === 'UDHAAR_TAKEN')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalExpense = transactions
    .filter((tx) => tx.type === 'EXPENSE' || tx.type === 'UDHAAR_GIVEN')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const openEntryBox = (type: SimpleFormType) => {
    setEditingTx(null);
    setActiveForm(type);
    setAmount('');
    setNote('');
    setPaymentMode('CASH');
    setUdhaarDirection('UDHAAR_GIVEN');
    setVoiceHint(null);
  };

  const openEditBox = (tx: Transaction) => {
    setEditingTx(tx);
    if (tx.type === 'INCOME') {
      setActiveForm('INCOME');
    } else if (tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN') {
      setActiveForm('UDHAAR');
      setUdhaarDirection(tx.type);
    } else {
      setActiveForm('EXPENSE');
    }
    setAmount(String(tx.amount));
    setNote(tx.vendor || tx.note || '');
    const txWallet = wallets.find((w) => w.id === tx.walletId);
    setPaymentMode(txWallet && txWallet.type !== 'CASH' ? 'UPI' : 'CASH');
    setVoiceHint(null);
  };

  const closeForm = () => {
    if (stopVoiceRef.current) {
      stopVoiceRef.current();
      stopVoiceRef.current = null;
    }
    setIsListening(false);
    setActiveForm(null);
    setEditingTx(null);
    setVoiceHint(null);
  };

  const handleVoiceMicTap = async () => {
    if (isListening) {
      if (stopVoiceRef.current) {
        stopVoiceRef.current();
        stopVoiceRef.current = null;
      }
      setIsListening(false);
      return;
    }

    setVoiceHint(null);
    const stopFn = await startVoiceRecognition({
      language: lang === 'hi' ? 'hi-IN' : 'en-IN',
      onStart: () => setIsListening(true),
      onEnd: () => setIsListening(false),
      onFallbackToKeyboard: () => {
        setIsListening(false);
        setVoiceHint(
          lang === 'hi'
            ? 'नीचे बॉक्स में फोन कीबोर्ड के माइक (🎤) का उपयोग करें या सीधे लिखें'
            : 'Tap your phone keyboard mic (🎤) below or type directly'
        );
        setTimeout(() => {
          noteInputRef.current?.focus();
        }, 80);
      },
      onResult: (transcript) => {
        setNote(transcript);
        const parsed = parseHinglishText(transcript);
        if (parsed.amount && parsed.amount > 0) {
          setAmount(String(parsed.amount));
        }
        if (parsed.vendor) {
          setNote(parsed.vendor);
        }
        if (
          parsed.walletSuggestion &&
          parsed.walletSuggestion.toLowerCase() !== 'cash'
        ) {
          setPaymentMode('UPI');
        } else if (/\b(upi|gpay|phonepe|paytm|online|bank)\b/i.test(transcript)) {
          setPaymentMode('UPI');
        }
      },
    });
    stopVoiceRef.current = stopFn;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0 || !activeForm) return;

    const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
    const upiWallet =
      wallets.find((w) => w.type !== 'CASH') || cashWallet;
    const selectedWalletId =
      paymentMode === 'UPI' ? upiWallet?.id || 'w-cash' : cashWallet?.id || 'w-cash';

    const generalCategory =
      categories.find((c) => c.name.toLowerCase().includes('general')) ||
      categories[0];

    const finalType: Transaction['type'] =
      activeForm === 'INCOME'
        ? 'INCOME'
        : activeForm === 'UDHAAR'
        ? udhaarDirection
        : 'EXPENSE';

    const cleanNote =
      note.trim() ||
      (finalType === 'INCOME'
        ? lang === 'hi'
          ? 'पैसा आया'
          : 'Income'
        : finalType === 'EXPENSE'
        ? lang === 'hi'
          ? 'पैसा गया'
          : 'Expense'
        : lang === 'hi'
        ? 'उधार'
        : 'Udhaar');

    const selfMember = members.find((m) => m.isSelf) || members[0];

    if (editingTx) {
      onUpdateTransaction({
        ...editingTx,
        amount: numericAmount,
        type: finalType,
        walletId: selectedWalletId,
        categoryId: editingTx.categoryId || generalCategory?.id || 'c-general',
        vendor: cleanNote,
        note: cleanNote,
        updatedAt: Date.now(),
      });
    } else {
      const newTx: Transaction = {
        id: `tx-simple-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        amount: numericAmount,
        type: finalType,
        categoryId: generalCategory?.id || 'c-general',
        walletId: selectedWalletId,
        paidByMemberId: selfMember?.id,
        vendor: cleanNote,
        note: cleanNote,
        timestamp: Date.now(),
        isVoiceLogged: false,
        isSmsParsed: false,
        isSettled:
          finalType === 'UDHAAR_GIVEN' || finalType === 'UDHAAR_TAKEN' ? false : undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      onSaveTransaction(newTx);
    }

    closeForm();
  };

  return (
    <div className="space-y-4 pb-10">
      {/* 1. Clean Summary Card */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs">
        <div className="text-center pb-4 border-b border-slate-100">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            कुल बैलेंस (Total Balance)
          </p>
          <p className="text-3xl font-black text-slate-900 mt-1 tracking-tight font-mono tabular-nums">
            {formatIndianCurrency(totalBalance)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-4">
          <div className="bg-emerald-50/80 border border-emerald-100 rounded-2xl p-3 text-center">
            <p className="text-[11px] font-bold text-emerald-800">
              कुल आया (Income)
            </p>
            <p className="text-lg font-black text-emerald-700 mt-0.5 font-mono tabular-nums">
              {formatIndianCurrency(totalIncome)}
            </p>
          </div>
          <div className="bg-rose-50/80 border border-rose-100 rounded-2xl p-3 text-center">
            <p className="text-[11px] font-bold text-rose-800">
              कुल गया (Expense)
            </p>
            <p className="text-lg font-black text-rose-700 mt-0.5 font-mono tabular-nums">
              {formatIndianCurrency(totalExpense)}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Three Big, Clear Action Buttons */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => openEntryBox('INCOME')}
          className={`flex flex-col items-center justify-center p-4 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 cursor-pointer ${
            activeForm === 'INCOME'
              ? 'bg-emerald-700 text-white border-emerald-900 ring-2 ring-emerald-300'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
          }`}
        >
          <Plus className="w-6 h-6 mb-1 stroke-[2.5]" />
          <span className="text-sm font-black leading-tight">+ पैसा आया</span>
          <span className="text-[10px] opacity-90 font-semibold mt-0.5">Income</span>
        </button>

        <button
          type="button"
          onClick={() => openEntryBox('EXPENSE')}
          className={`flex flex-col items-center justify-center p-4 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 cursor-pointer ${
            activeForm === 'EXPENSE'
              ? 'bg-rose-700 text-white border-rose-900 ring-2 ring-rose-300'
              : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700'
          }`}
        >
          <Minus className="w-6 h-6 mb-1 stroke-[2.5]" />
          <span className="text-sm font-black leading-tight">- पैसा गया</span>
          <span className="text-[10px] opacity-90 font-semibold mt-0.5">Expense</span>
        </button>

        <button
          type="button"
          onClick={() => openEntryBox('UDHAAR')}
          className={`flex flex-col items-center justify-center p-4 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 cursor-pointer ${
            activeForm === 'UDHAAR'
              ? 'bg-amber-600 text-white border-amber-800 ring-2 ring-amber-300'
              : 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600'
          }`}
        >
          <HandCoins className="w-6 h-6 mb-1 stroke-[2.2]" />
          <span className="text-sm font-black leading-tight">उधार</span>
          <span className="text-[10px] opacity-90 font-semibold mt-0.5">Udhaar</span>
        </button>
      </div>

      {/* 3. Clean 3-Field Entry Box */}
      {activeForm && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-3xl p-5 border-2 border-slate-900 shadow-lg space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              {editingTx ? (
                <span>हिसाब बदलें (Edit Entry)</span>
              ) : activeForm === 'INCOME' ? (
                <span className="text-emerald-700">+ पैसा आया (Add Income)</span>
              ) : activeForm === 'EXPENSE' ? (
                <span className="text-rose-700">- पैसा गया (Add Expense)</span>
              ) : (
                <span className="text-amber-700">उधार लिखें (Add Udhaar)</span>
              )}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close entry form"
              className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {activeForm === 'UDHAAR' && (
            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setUdhaarDirection('UDHAAR_GIVEN')}
                className={`py-2 rounded-lg text-xs font-bold transition-all ${
                  udhaarDirection === 'UDHAAR_GIVEN'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                उधार दिया (Lent)
              </button>
              <button
                type="button"
                onClick={() => setUdhaarDirection('UDHAAR_TAKEN')}
                className={`py-2 rounded-lg text-xs font-bold transition-all ${
                  udhaarDirection === 'UDHAAR_TAKEN'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                उधार लिया (Borrowed)
              </button>
            </div>
          )}

          {/* Field 1: रकम (Amount ₹) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              1. रकम (Amount ₹)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-4 text-xl font-black text-slate-400">₹</span>
              <input
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                required
                className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-2xl font-black font-mono tabular-nums text-slate-900 focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {/* Field 2: किसलिए / नाम (Note/Person) + Big Mic Icon */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              2. किसलिए / नाम (Note / Person)
            </label>
            <div className="relative flex items-center gap-2">
              <input
                ref={noteInputRef}
                type="text"
                inputMode="text"
                value={note}
                onChange={(e) => {
                  const val = e.target.value;
                  setNote(val);
                  if (!amount) {
                    const parsed = parseHinglishText(val);
                    if (parsed.amount && parsed.amount > 0) {
                      setAmount(String(parsed.amount));
                    }
                  }
                }}
                placeholder="जैसे: दूध, चाय, रमेश (या माइक दबाएं)"
                className="flex-1 px-4 py-3.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm sm:text-base font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
              />
              <button
                type="button"
                onClick={handleVoiceMicTap}
                title="बोल कर लिखें (Voice Input)"
                aria-label="बोल कर लिखें (Voice Input)"
                className={`p-3.5 rounded-2xl flex items-center justify-center transition-all shadow-xs shrink-0 cursor-pointer ${
                  isListening
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {isListening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </button>
            </div>
            {voiceHint && (
              <p className="text-[11px] text-emerald-700 font-semibold mt-1.5">
                {voiceHint}
              </p>
            )}
          </div>

          {/* Field 3: नकद (Cash) / ऑनलाइन (UPI) Toggle */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              3. भुगतान का तरीका (Cash / UPI)
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPaymentMode('CASH')}
                className={`py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 border-2 transition-all cursor-pointer ${
                  paymentMode === 'CASH'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Banknote className="w-4 h-4" />
                नकद (Cash)
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('UPI')}
                className={`py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 border-2 transition-all cursor-pointer ${
                  paymentMode === 'UPI'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                ऑनलाइन (UPI)
              </button>
            </div>
          </div>

          {/* Save Button */}
          <button
            type="submit"
            disabled={!amount || Number(amount) <= 0}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black rounded-2xl text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <Check className="w-5 h-5 stroke-[2.5]" />
            सेव करें (Save Entry)
          </button>
        </form>
      )}

      {/* 4. Clean List of Recent Entries Below */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-3 px-1">
          <h3 className="text-sm font-black text-slate-900">
            हाल का हिसाब (Recent Entries)
          </h3>
          <span className="text-xs font-bold text-slate-400">
            {transactions.length} {lang === 'hi' ? 'एंट्री' : 'entries'}
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
            <p className="text-sm font-bold text-slate-600">
              अभी कोई हिसाब नहीं लिखा गया है
            </p>
            <p className="text-xs text-slate-400 mt-1">
              ऊपर दिए गए + पैसा आया या - पैसा गया बटन को दबाकर शुरुआत करें
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {transactions.slice(0, 25).map((tx) => {
              const isPositive = tx.type === 'INCOME' || tx.type === 'UDHAAR_TAKEN';
              const isUdhaar = tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN';
              const txWallet = wallets.find((w) => w.id === tx.walletId);
              const modeLabel =
                txWallet && txWallet.type !== 'CASH'
                  ? 'ऑनलाइन (UPI)'
                  : 'नकद (Cash)';

              return (
                <div
                  key={tx.id}
                  className="py-3 px-1 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          isUdhaar
                            ? 'bg-amber-500'
                            : isPositive
                            ? 'bg-emerald-500'
                            : 'bg-rose-500'
                        }`}
                      />
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {tx.vendor || tx.note || 'हिसाब'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 pl-4 text-[11px] font-medium text-slate-500">
                      <span>{modeLabel}</span>
                      <span>•</span>
                      <span>
                        {new Date(tx.timestamp).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                      {isUdhaar && (
                        <>
                          <span>•</span>
                          <span className="text-amber-700 font-bold">
                            {tx.type === 'UDHAAR_GIVEN' ? 'उधार दिया' : 'उधार लिया'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-sm font-black font-mono tabular-nums ${
                        isUdhaar
                          ? 'text-amber-600'
                          : isPositive
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {isPositive ? '+' : '-'} {formatIndianCurrency(tx.amount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => openEditBox(tx)}
                      title="Edit"
                      aria-label="Edit entry"
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {deleteConfirmId === tx.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteTransaction(tx.id);
                          setDeleteConfirmId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[10px] font-black cursor-pointer"
                      >
                        हटाएं?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(tx.id)}
                        title="Delete"
                        aria-label="Delete entry"
                        className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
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
