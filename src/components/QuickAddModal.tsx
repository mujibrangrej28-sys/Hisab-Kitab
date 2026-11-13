import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  PenLine,
} from 'lucide-react';
import {
  Wallet,
  Member,
  Category,
  Transaction,
  TransactionType,
  Language,
} from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';

const CUSTOM_OPTION_VALUE = '__CUSTOM__';

export interface ManualEntryPrefill {
  amount?: number | '';
  type?: TransactionType;
  walletId?: string;
  destinationWalletId?: string;
  categoryId?: string;
  vendor?: string;
  note?: string;
}

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  members: Member[];
  categories: Category[];
  activeWorkspaceId: string;
  lang: Language;
  editingTransaction?: Transaction | null;
  initialPrefill?: ManualEntryPrefill | null;
  onSaveTransaction: (tx: Transaction) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onCreateCustomWallet: (name: string) => Wallet;
  onCreateCustomCategory: (name: string, type: TransactionType) => Category;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  wallets,
  members,
  categories,
  activeWorkspaceId,
  lang,
  editingTransaction,
  initialPrefill,
  onSaveTransaction,
  onUpdateTransaction,
  onCreateCustomWallet,
  onCreateCustomCategory,
}) => {
  // 3 Top Tabs: Expense | Income | Transfer
  const [activeTab, setActiveTab] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [amount, setAmount] = useState<number | ''>('');
  const [selectedWalletId, setSelectedWalletId] = useState<string>(wallets[0]?.id || '');
  const [destinationWalletId, setDestinationWalletId] = useState<string>(
    wallets[1]?.id || wallets[0]?.id || ''
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(categories[0]?.id || '');
  const [selectedPaidById, setSelectedPaidById] = useState<string>(
    (members.find((m) => m.isSelf) || members[0])?.id || ''
  );
  const [selectedBoughtForId, setSelectedBoughtForId] = useState<string>('');
  const [vendor, setVendor] = useState<string>('');
  const [note, setNote] = useState<string>('');

  // Custom / Manual inputs
  const [customWalletName, setCustomWalletName] = useState('');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const getFallbackWalletId = (list: Wallet[]) =>
    (list.find((w) => w.type === 'CASH') || list[0])?.id || '';
  const getFallbackCategoryId = (list: Category[], tab: 'EXPENSE' | 'INCOME' | 'TRANSFER') => {
    if (tab === 'INCOME') {
      return (list.find((c) => c.type === 'INCOME') || list[0])?.id || '';
    }
    return (
      (
        list.find((c) => c.name.toLowerCase().includes('general')) ||
        list.find((c) => c.type === 'EXPENSE') ||
        list[0]
      )?.id || ''
    );
  };

  useEffect(() => {
    if (!isOpen) {
      setFormError(null);
      return;
    }

    if (editingTransaction) {
      const editTab =
        editingTransaction.type === 'INCOME'
          ? 'INCOME'
          : editingTransaction.type === 'TRANSFER'
          ? 'TRANSFER'
          : 'EXPENSE';
      setActiveTab(editTab);
      setAmount(editingTransaction.amount);
      setSelectedWalletId(editingTransaction.walletId || getFallbackWalletId(wallets));
      setDestinationWalletId(
        editingTransaction.destinationWalletId || wallets[1]?.id || wallets[0]?.id || ''
      );
      setSelectedCategoryId(
        editingTransaction.categoryId || getFallbackCategoryId(categories, editTab)
      );
      setSelectedPaidById(
        editingTransaction.paidByMemberId ||
          (members.find((m) => m.isSelf) || members[0])?.id ||
          ''
      );
      setSelectedBoughtForId(editingTransaction.boughtForMemberId || '');
      setVendor(editingTransaction.vendor || '');
      setNote(editingTransaction.note || '');
      return;
    }

    if (initialPrefill) {
      const preTab =
        initialPrefill.type === 'INCOME'
          ? 'INCOME'
          : initialPrefill.type === 'TRANSFER'
          ? 'TRANSFER'
          : 'EXPENSE';
      setActiveTab(preTab);
      setAmount(initialPrefill.amount ?? '');
      setSelectedWalletId(initialPrefill.walletId || getFallbackWalletId(wallets));
      setDestinationWalletId(
        initialPrefill.destinationWalletId || wallets[1]?.id || wallets[0]?.id || ''
      );
      setSelectedCategoryId(
        initialPrefill.categoryId || getFallbackCategoryId(categories, preTab)
      );
      setVendor(initialPrefill.vendor || '');
      setNote(initialPrefill.note || '');
      return;
    }

    // Default clean form state
    setActiveTab('EXPENSE');
    setAmount('');
    setSelectedWalletId((prev) =>
      prev && wallets.some((w) => w.id === prev) ? prev : getFallbackWalletId(wallets)
    );
    setDestinationWalletId(wallets[1]?.id || wallets[0]?.id || '');
    setSelectedCategoryId((prev) =>
      prev && categories.some((c) => c.id === prev)
        ? prev
        : getFallbackCategoryId(categories, 'EXPENSE')
    );
    setSelectedPaidById((members.find((m) => m.isSelf) || members[0])?.id || '');
    setSelectedBoughtForId('');
    setVendor('');
    setNote('');
  }, [isOpen, editingTransaction, initialPrefill, wallets, categories, members]);

  // Switch default category when switching between Expense and Income tabs
  const handleSelectTab = (tab: 'EXPENSE' | 'INCOME' | 'TRANSFER') => {
    setActiveTab(tab);
    setFormError(null);
    if (selectedCategoryId !== CUSTOM_OPTION_VALUE) {
      setSelectedCategoryId(getFallbackCategoryId(categories, tab));
    }
  };

  if (!isOpen) return null;

  const safeWalletSelectValue =
    selectedWalletId === CUSTOM_OPTION_VALUE || wallets.some((w) => w.id === selectedWalletId)
      ? selectedWalletId
      : getFallbackWalletId(wallets);

  const safeCategorySelectValue =
    selectedCategoryId === CUSTOM_OPTION_VALUE ||
    categories.some((c) => c.id === selectedCategoryId)
      ? selectedCategoryId
      : getFallbackCategoryId(categories, activeTab);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmt = typeof amount === 'number' ? amount : parseFloat(String(amount));
    if (!rawAmt || isNaN(rawAmt) || rawAmt <= 0) {
      setFormError(
        lang === 'hi'
          ? 'कृपया ₹0 से अधिक मान्य रकम दर्ज करें।'
          : 'Please enter a valid amount greater than ₹0.'
      );
      return;
    }

    let finalWalletId = safeWalletSelectValue;
    if (finalWalletId === CUSTOM_OPTION_VALUE) {
      if (!customWalletName.trim()) {
        setFormError(
          lang === 'hi' ? 'कृपया कस्टम वॉलेट का नाम लिखें।' : 'Please enter a custom wallet name.'
        );
        return;
      }
      const createdWallet = onCreateCustomWallet(customWalletName.trim());
      finalWalletId = createdWallet.id;
    }

    // Handle Wallet Transfer tab
    if (activeTab === 'TRANSFER') {
      let finalDestId = destinationWalletId;
      if (finalDestId === CUSTOM_OPTION_VALUE) {
        if (!customCategoryName.trim()) {
          setFormError(
            lang === 'hi'
              ? 'कृपया गंतव्य वॉलेट का नाम लिखें।'
              : 'Please enter a destination wallet name.'
          );
          return;
        }
        const createdDest = onCreateCustomWallet(customCategoryName.trim());
        finalDestId = createdDest.id;
      }

      if (!finalDestId || finalWalletId === finalDestId) {
        setFormError(
          lang === 'hi'
            ? 'ट्रांसफर के लिए दो अलग-अलग वॉलेट चुनें (या "+ Custom / Manual" से नया वॉलेट बनाएं)।'
            : 'Please select two different wallets for Transfer (or choose "+ Custom / Manual" to create one).'
        );
        return;
      }

      const srcWallet = wallets.find((w) => w.id === finalWalletId);
      const dstWallet = wallets.find((w) => w.id === finalDestId);

      const transferTx: Transaction = {
        id: editingTransaction?.id || `tx-xfer-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        amount: rawAmt,
        type: 'TRANSFER',
        timestamp: editingTransaction?.timestamp || Date.now(),
        walletId: finalWalletId,
        destinationWalletId: finalDestId,
        categoryId: categories[0]?.id || 'c-bills',
        vendor:
          vendor.trim() ||
          `${srcWallet?.name || 'Wallet'} → ${dstWallet?.name || customCategoryName || 'Wallet'}`,
        note: note.trim() || undefined,
        isVoiceLogged: false,
        isSmsParsed: false,
        createdAt: editingTransaction?.createdAt || Date.now(),
        updatedAt: Date.now(),
      };

      if (editingTransaction) {
        onUpdateTransaction(transferTx);
      } else {
        onSaveTransaction(transferTx);
      }
      onClose();
      return;
    }

    // Expense or Income tab
    let finalCategoryId = safeCategorySelectValue;
    if (finalCategoryId === CUSTOM_OPTION_VALUE) {
      if (!customCategoryName.trim()) {
        setFormError(
          lang === 'hi'
            ? 'कृपया कस्टम श्रेणी का नाम लिखें।'
            : 'Please enter a custom category name.'
        );
        return;
      }
      const createdCat = onCreateCustomCategory(customCategoryName.trim(), activeTab);
      finalCategoryId = createdCat.id;
    }

    const txObj: Transaction = {
      id: editingTransaction?.id || `tx-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: rawAmt,
      type: activeTab,
      timestamp: editingTransaction?.timestamp || Date.now(),
      walletId: finalWalletId,
      categoryId: finalCategoryId,
      paidByMemberId: selectedPaidById || undefined,
      boughtForMemberId: selectedBoughtForId || undefined,
      vendor: vendor.trim() || undefined,
      note: note.trim() || undefined,
      isVoiceLogged: editingTransaction?.isVoiceLogged || false,
      isSmsParsed: editingTransaction?.isSmsParsed || false,
      isSettled: editingTransaction?.isSettled || false,
      createdAt: editingTransaction?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    if (editingTransaction) {
      onUpdateTransaction(txObj);
    } else {
      onSaveTransaction(txObj);
    }

    setCustomWalletName('');
    setCustomCategoryName('');
    setFormError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingTransaction ? 'Edit Transaction' : 'Manual Entry Form'}
    >
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden">
        {/* Compact Sticky Modal Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-100 bg-slate-50/95">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-emerald-400 flex items-center justify-center shrink-0">
              <PenLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {editingTransaction
                  ? getTranslation(lang, 'editEntry')
                  : getTranslation(lang, 'manualEntry').replace(/^\+\s*/, '')}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {lang === 'hi'
                  ? 'खर्च, आमदनी या वॉलेट ट्रांसफर दर्ज करें'
                  : 'Log cash/offline expense, income, or inter-wallet transfer'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Clean Mode Tabs: Expense | Income | Transfer */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 bg-white">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => handleSelectTab('EXPENSE')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'EXPENSE'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{getTranslation(lang, 'expense')}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('INCOME')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'INCOME'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>{getTranslation(lang, 'income')}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('TRANSFER')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'TRANSFER'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{getTranslation(lang, 'transfer')}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Manual Form Body (Zero AI mic clutter inside) */}
        <form
          id="manual-entry-form"
          onSubmit={handleSubmit}
          className="flex-1 max-h-[80vh] overflow-y-auto p-4 sm:p-6 space-y-4"
        >
          {/* Amount Field */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {getTranslation(lang, 'amount')} *
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-2.5 text-slate-400 font-bold text-base">
                ₹
              </span>
              <input
                type="number"
                step="any"
                required
                value={amount}
                onChange={(e) => {
                  setFormError(null);
                  setAmount(e.target.value === '' ? '' : parseFloat(e.target.value));
                }}
                placeholder="0.00"
                autoFocus
                className="w-full pl-8 pr-3 py-2.5 text-lg font-bold font-mono tabular-nums rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
              />
            </div>
          </div>

          {activeTab === 'TRANSFER' ? (
            /* Transfer Wallets Row (Moves money between two wallets without changing Total Income/Spent) */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-blue-50/50 border border-blue-200">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {getTranslation(lang, 'fromWallet')}
                </label>
                <select
                  value={safeWalletSelectValue}
                  onChange={(e) => {
                    setFormError(null);
                    setSelectedWalletId(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-slate-800"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatIndianCurrency(w.initialBalance)})
                    </option>
                  ))}
                  <option value={CUSTOM_OPTION_VALUE}>+ Custom / Manual</option>
                </select>

                {safeWalletSelectValue === CUSTOM_OPTION_VALUE && (
                  <input
                    type="text"
                    value={customWalletName}
                    onChange={(e) => setCustomWalletName(e.target.value)}
                    placeholder="New source wallet name..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-blue-300 bg-white text-slate-900"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {getTranslation(lang, 'toWallet')}
                </label>
                <select
                  value={destinationWalletId}
                  onChange={(e) => {
                    setFormError(null);
                    setDestinationWalletId(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-slate-800"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatIndianCurrency(w.initialBalance)})
                    </option>
                  ))}
                  <option value={CUSTOM_OPTION_VALUE}>+ Custom / Manual</option>
                </select>

                {destinationWalletId === CUSTOM_OPTION_VALUE && (
                  <input
                    type="text"
                    value={customCategoryName}
                    onChange={(e) => setCustomCategoryName(e.target.value)}
                    placeholder="New destination wallet name..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-blue-300 bg-white text-slate-900"
                  />
                )}
              </div>

              <p className="sm:col-span-2 text-[11px] text-blue-800">
                {lang === 'hi'
                  ? 'वॉलेट ट्रांसफर से केवल दोनों वॉलेट का बैलेंस अपडेट होता है; कुल खर्च या कुल आमदनी नहीं बदलती।'
                  : 'Transfers move funds between wallets in this Space without affecting Total Spent or Income Received.'}
              </p>
            </div>
          ) : (
            /* Expense / Income Wallet & Category Row */
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    {getTranslation(lang, 'paymentWallet')}
                  </label>
                  <select
                    value={safeWalletSelectValue}
                    onChange={(e) => {
                      setFormError(null);
                      setSelectedWalletId(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800 bg-white"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatIndianCurrency(w.initialBalance)})
                      </option>
                    ))}
                    <option value={CUSTOM_OPTION_VALUE}>+ Custom / Manual (खुद लिखें)</option>
                  </select>

                  {safeWalletSelectValue === CUSTOM_OPTION_VALUE && (
                    <div className="flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <input
                        type="text"
                        value={customWalletName}
                        onChange={(e) => setCustomWalletName(e.target.value)}
                        placeholder="Enter custom wallet name..."
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-emerald-300 bg-emerald-50/40 focus:outline-none text-slate-900"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    {getTranslation(lang, 'category')}
                  </label>
                  <select
                    value={safeCategorySelectValue}
                    onChange={(e) => {
                      setFormError(null);
                      setSelectedCategoryId(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800 bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'hi' ? `${c.hindiName} (${c.name})` : `${c.name} (${c.hindiName})`}
                      </option>
                    ))}
                    <option value={CUSTOM_OPTION_VALUE}>+ Custom / Manual (खुद लिखें)</option>
                  </select>

                  {safeCategorySelectValue === CUSTOM_OPTION_VALUE && (
                    <div className="flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <input
                        type="text"
                        value={customCategoryName}
                        onChange={(e) => setCustomCategoryName(e.target.value)}
                        placeholder="Enter custom category name..."
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-emerald-300 bg-emerald-50/40 focus:outline-none text-slate-900"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Member Attribution: Paid By and Bought For */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {getTranslation(lang, 'paidBy')}
                  </label>
                  <select
                    value={selectedPaidById}
                    onChange={(e) => setSelectedPaidById(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name.toLowerCase().includes(m.relationship.toLowerCase())
                          ? m.name
                          : `${m.name} (${m.relationship})`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {getTranslation(lang, 'boughtFor')}
                  </label>
                  <select
                    value={selectedBoughtForId}
                    onChange={(e) => setSelectedBoughtForId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                  >
                    <option value="">{getTranslation(lang, 'entireFamily')}</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}

          {/* Vendor and Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {getTranslation(lang, 'vendorStore')}
              </label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                placeholder="e.g. Subzi Mandi, Amul Booth"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {getTranslation(lang, 'noteDetails')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. 2L milk, Aloo Pyaz"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800"
              />
            </div>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}
        </form>

        {/* Sticky Bottom Action Bar */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-slate-100 bg-white flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors"
          >
            {getTranslation(lang, 'cancel')}
          </button>
          <button
            type="submit"
            form="manual-entry-form"
            className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>
              {editingTransaction
                ? getTranslation(lang, 'saveChanges')
                : getTranslation(lang, 'save')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
