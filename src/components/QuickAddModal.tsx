import React, { useState, useEffect } from 'react';
import {
  X,
  Mic,
  MicOff,
  Sparkles,
  ArrowRight,
  Check,
  Calendar,
  Wallet as WalletIcon,
  User,
  Tag,
  CreditCard,
} from 'lucide-react';
import { Wallet, Member, Category, Transaction, TransactionType } from '../types';
import { parseHinglishText } from '../utils/nlpParser';
import { formatIndianCurrency } from '../utils/formatters';

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  members: Member[];
  categories: Category[];
  activeWorkspaceId: string;
  onSaveTransaction: (tx: Transaction) => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  wallets,
  members,
  categories,
  activeWorkspaceId,
  onSaveTransaction,
}) => {
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [recognitionError, setRecognitionError] = useState<string | null>(null);

  // Form states populated by NLP or manually
  const [amount, setAmount] = useState<number | ''>('');
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedPaidById, setSelectedPaidById] = useState<string>('');
  const [selectedBoughtForId, setSelectedBoughtForId] = useState<string>('');
  const [vendor, setVendor] = useState<string>('');
  const [note, setNote] = useState<string>('');

  // Default initial selections
  useEffect(() => {
    if (wallets.length > 0 && !selectedWalletId) {
      setSelectedWalletId(wallets[0].id);
    }
    if (categories.length > 0 && !selectedCategoryId) {
      setSelectedCategoryId(categories[0].id);
    }
    if (members.length > 0 && !selectedPaidById) {
      const self = members.find((m) => m.isSelf) || members[0];
      setSelectedPaidById(self.id);
    }
  }, [wallets, categories, members, selectedWalletId, selectedCategoryId, selectedPaidById]);

  // Real-time NLP parsing whenever inputText updates
  useEffect(() => {
    if (!inputText.trim()) return;

    const parsed = parseHinglishText(inputText);

    if (parsed.amount) {
      setAmount(parsed.amount);
    }
    if (parsed.type) {
      setType(parsed.type);
    }

    // Match Payer Member
    if (parsed.payerName) {
      const matchedMember = members.find(
        (m) =>
          m.name.toLowerCase().includes(parsed.payerName!.toLowerCase()) ||
          m.relationship.toLowerCase().includes(parsed.payerName!.toLowerCase())
      );
      if (matchedMember) {
        setSelectedPaidById(matchedMember.id);
      }
    }

    // Match Beneficiary Member
    if (parsed.beneficiaryName) {
      const matchedBeneficiary = members.find(
        (m) =>
          m.name.toLowerCase().includes(parsed.beneficiaryName!.toLowerCase()) ||
          m.relationship.toLowerCase().includes(parsed.beneficiaryName!.toLowerCase())
      );
      if (matchedBeneficiary) {
        setSelectedBoughtForId(matchedBeneficiary.id);
      }
    }

    // Match Wallet
    if (parsed.walletSuggestion) {
      const matchedWallet = wallets.find((w) =>
        w.name.toLowerCase().includes(parsed.walletSuggestion!.toLowerCase())
      );
      if (matchedWallet) {
        setSelectedWalletId(matchedWallet.id);
      }
    }

    // Match Category
    if (parsed.categorySuggestion) {
      const matchedCategory = categories.find((c) =>
        c.name.toLowerCase().includes(parsed.categorySuggestion!.toLowerCase())
      );
      if (matchedCategory) {
        setSelectedCategoryId(matchedCategory.id);
      }
    }

    if (parsed.vendor) {
      setVendor(parsed.vendor);
    }

    setNote(inputText);
  }, [inputText, members, wallets, categories]);

  // Speech Recognition (Web Speech API)
  const toggleListening = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setRecognitionError(
        'Speech recognition not supported in this browser. Please type or use quick chips below.'
      );
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'hi-IN'; // Hinglish / Hindi speech recognition

      recognition.onstart = () => {
        setIsListening(true);
        setRecognitionError(null);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setInputText(transcript);
        setIsListening(false);
      };

      recognition.onerror = (event: any) => {
        setRecognitionError(`Voice recognition error: ${event.error}. You can type directly.`);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch (err: any) {
      setRecognitionError(err.message || 'Voice error');
      setIsListening(false);
    }
  };

  const handleApplySample = (sample: string) => {
    setInputText(sample);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = typeof amount === 'number' ? amount : parseFloat(amount);
    if (!numericAmount || isNaN(numericAmount) || numericAmount <= 0) {
      return;
    }

    const newTx: Transaction = {
      id: `tx-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: numericAmount,
      type,
      timestamp: Date.now(),
      walletId: selectedWalletId || wallets[0]?.id || 'w-cash',
      categoryId: selectedCategoryId || categories[0]?.id || 'c-groceries',
      paidByMemberId: selectedPaidById || undefined,
      boughtForMemberId: selectedBoughtForId || undefined,
      vendor: vendor.trim() || undefined,
      note: note.trim() || undefined,
      isVoiceLogged: Boolean(inputText),
      isSmsParsed: false,
      isSettled: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onSaveTransaction(newTx);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Log Hisab with On-Device NLP
              </h3>
              <p className="text-xs text-slate-500">
                Speak or type in natural Hinglish — zero external APIs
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

        {/* Modal Body */}
        <div className="p-6 space-y-5">
          {/* Natural Hinglish Input with Voice Button */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <label htmlFor="hinglish-input">Speak or Type Hinglish Sentence:</label>
              <span className="text-[11px] text-slate-400">Offline Regex + Entity Engine</span>
            </div>

            <div className="relative flex items-center">
              <input
                id="hinglish-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder='e.g., "Papa ne 500 cash diye sabzi ke"'
                className="w-full pr-12 pl-3.5 py-3 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900 bg-white"
                autoFocus
              />
              <button
                type="button"
                onClick={toggleListening}
                title={isListening ? 'Stop Listening' : 'Speak in Hinglish'}
                className={`absolute right-2 p-2 rounded-lg transition-colors ${
                  isListening
                    ? 'bg-rose-500 text-white animate-pulse'
                    : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>

            {isListening && (
              <div className="flex items-center gap-2 justify-center py-2 px-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs font-semibold text-emerald-800">
                <span>Listening in Hinglish...</span>
                <div className="flex items-center gap-1 h-4">
                  <span className="w-1 bg-emerald-600 rounded-full animate-bounce [animation-delay:0ms] h-2.5" />
                  <span className="w-1 bg-emerald-600 rounded-full animate-bounce [animation-delay:150ms] h-4" />
                  <span className="w-1 bg-emerald-600 rounded-full animate-bounce [animation-delay:300ms] h-2" />
                  <span className="w-1 bg-emerald-600 rounded-full animate-bounce [animation-delay:75ms] h-3.5" />
                  <span className="w-1 bg-emerald-600 rounded-full animate-bounce [animation-delay:200ms] h-3" />
                </div>
              </div>
            )}

            {recognitionError && (
              <p className="text-xs text-amber-600 mt-1">{recognitionError}</p>
            )}

            {/* Quick 1-tap samples */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[11px] text-slate-500">Try quick:</span>
              <button
                type="button"
                onClick={() => handleApplySample('Papa ne 500 cash diye sabzi ke')}
                className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                "Papa ne 500 cash diye sabzi ke"
              </button>
              <button
                type="button"
                onClick={() => handleApplySample('1200 petrol cash bhaiya')}
                className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                "1200 petrol cash bhaiya"
              </button>
              <button
                type="button"
                onClick={() => handleApplySample('GPay se 250 doodh ke liye')}
                className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                "GPay se 250 doodh ke liye"
              </button>
              <button
                type="button"
                onClick={() => handleApplySample('Sharma ji ko 5000 udhaar diye')}
                className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                "Sharma ji ko 5000 udhaar diye"
              </button>
            </div>
          </div>

          <div className="h-px bg-slate-100" />

          {/* Parsed & Editable Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Amount and Type Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount (₹) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 font-bold">₹</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={amount}
                    onChange={(e) =>
                      setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    placeholder="0.00"
                    className="w-full pl-8 pr-3 py-2 text-base font-bold font-mono tabular-nums rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Transaction Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as TransactionType)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800 bg-white"
                >
                  <option value="EXPENSE">Expense (खर्च)</option>
                  <option value="INCOME">Income (आमदनी)</option>
                  <option value="UDHAAR_GIVEN">Udhaar Given (उधार दिया)</option>
                  <option value="UDHAAR_TAKEN">Udhaar Taken (उधार लिया)</option>
                  <option value="TRANSFER">Wallet Transfer</option>
                </select>
              </div>
            </div>

            {/* Wallet and Category Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Wallet
                </label>
                <select
                  value={selectedWalletId}
                  onChange={(e) => setSelectedWalletId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800 bg-white"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatIndianCurrency(w.initialBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800 bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.hindiName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Family Khata: Paid By and Bought For */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Paid By (किसने दिया)
                </label>
                <select
                  value={selectedPaidById}
                  onChange={(e) => setSelectedPaidById(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.relationship})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bought For (किसके लिए)
                </label>
                <select
                  value={selectedBoughtForId}
                  onChange={(e) => setSelectedBoughtForId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                >
                  <option value="">Entire Family (पूरा परिवार)</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Vendor and Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Vendor / Store (Optional)
                </label>
                <input
                  type="text"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="e.g. Subzi Mandi, Reliance, GPay"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Note / Item Details
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. 5kg Aloo, Pyaz"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save to Hisab Kitab</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
