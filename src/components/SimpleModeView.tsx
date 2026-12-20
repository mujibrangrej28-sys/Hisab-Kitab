import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Transaction,
  Wallet,
  Category,
  Member,
  Language,
  ItemUnit,
} from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { getItemAndShopSuggestions } from '../utils/localHisabAI';
import { DigitalCalculatorIcon } from './DigitalCalculatorIcon';
import { ItemSuggestionsInput } from './ItemSuggestionsInput';
import {
  Plus,
  Camera,
  Pencil,
  Trash2,
  Check,
  X,
  ShoppingBag,
} from 'lucide-react';

interface SimpleModeViewProps {
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
  members: Member[];
  activeWorkspaceId: string;
  lang: Language;
  onSaveTransaction: (tx: Transaction) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onOpenOcrScanner?: () => void;
  onModalOpenChange?: (isOpen: boolean) => void;
  onOpenCalculator?: (currentPriceStr: string) => void;
  externalCalcPrice?: { amount: number; mode: 'apply' | 'open'; seq: number } | null;
  milkEnabled?: boolean;
  milkSummaryLabel?: string;
  onOpenMilkTracker?: () => void;
  pendingBillScansCount?: number;
  onOpenPendingBillScan?: () => void;
}

type SimpleUnit = 'kg' | 'gm' | 'Pcs' | 'Pkt' | 'Ltr';

const SIMPLE_UNITS: Array<{ value: SimpleUnit; labelEn: string; labelHi: string }> = [
  { value: 'kg', labelEn: 'kg', labelHi: 'kg (किलो)' },
  { value: 'gm', labelEn: 'gm', labelHi: 'gm (ग्राम)' },
  { value: 'Pcs', labelEn: 'Pcs', labelHi: 'Pcs (पीस)' },
  { value: 'Pkt', labelEn: 'Pkt', labelHi: 'Pkt (पैकेट)' },
  { value: 'Ltr', labelEn: 'Ltr', labelHi: 'Ltr (लीटर)' },
];

function toSimpleUnit(raw?: string): SimpleUnit {
  const u = (raw || '').trim().toLowerCase();
  if (u === 'gm') return 'gm';
  if (u === 'ltr' || u === 'ml') return 'Ltr';
  if (u === 'pkt' || u === 'packet' || u === 'packets' || u === 'पैकेट') return 'Pkt';
  if (u === 'pcs' || u === 'bag') return 'Pcs';
  return 'kg';
}

function toStoredItemUnit(u: SimpleUnit): ItemUnit {
  if (u === 'Pcs') return 'pcs';
  if (u === 'Pkt') return 'pkt';
  if (u === 'Ltr') return 'ltr';
  return u;
}

function formatDisplayUnit(unit?: string): string {
  const u = (unit || '').trim().toLowerCase();
  if (u === 'pcs') return 'Pcs';
  if (u === 'pkt' || u === 'packet' || u === 'packets') return 'pkt';
  if (u === 'ltr') return 'Ltr';
  if (u === 'gm') return 'gm';
  if (u === 'kg') return 'kg';
  if (u === 'ml') return 'ml';
  if (u === 'bag') return 'Bag';
  return unit || 'Pcs';
}

export const SimpleModeView: React.FC<SimpleModeViewProps> = ({
  transactions,
  wallets,
  categories,
  members,
  activeWorkspaceId,
  lang,
  onSaveTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onOpenOcrScanner,
  onModalOpenChange,
  onOpenCalculator,
  externalCalcPrice,
  milkEnabled = false,
  milkSummaryLabel = '',
  onOpenMilkTracker,
  pendingBillScansCount = 0,
  onOpenPendingBillScan,
}) => {
  const isHi = lang === 'hi';

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<SimpleUnit>('kg');
  const [priceStr, setPriceStr] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const itemInputRef = useRef<HTMLInputElement>(null);
  const lastCalcSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!externalCalcPrice || externalCalcPrice.seq === lastCalcSeqRef.current) return;
    lastCalcSeqRef.current = externalCalcPrice.seq;
    const nextPrice = String(externalCalcPrice.amount);
    if (externalCalcPrice.mode === 'open') {
      setEditingTx(null);
      setItemName('');
      setQuantity('1');
      setUnit('kg');
      setPriceStr(nextPrice);
      setFormError(null);
      setShowDeleteConfirm(false);
      setIsModalOpen(true);
      onModalOpenChange?.(true);
    } else {
      setFormError(null);
      setPriceStr(nextPrice);
    }
  }, [externalCalcPrice, onModalOpenChange]);

  const { itemSuggestions } = useMemo(
    () => getItemAndShopSuggestions(transactions, lang),
    [transactions, lang]
  );

  // Compute Total Spent (कुल खर्च) + Today's & This Month's counts cleanly (no negative balances or Received clutter)
  const { totalSpent, todayCount, monthCount } = useMemo(() => {
    const now = new Date();
    const todayStr = now.toDateString();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();

    let spent = 0;
    let tCount = 0;
    let mCount = 0;

    for (const tx of transactions) {
      if (tx.type === 'EXPENSE') {
        spent += Number(tx.amount) || 0;
      }
      const d = new Date(tx.timestamp);
      if (d.toDateString() === todayStr) {
        tCount++;
      }
      if (d.getMonth() === curMonth && d.getFullYear() === curYear) {
        mCount++;
      }
    }

    return { totalSpent: spent, todayCount: tCount, monthCount: mCount };
  }, [transactions]);

  const recentItems = useMemo(
    () =>
      [...transactions]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 20),
    [transactions]
  );

  const setModalVisible = (open: boolean) => {
    setIsModalOpen(open);
    onModalOpenChange?.(open);
  };

  const openAddModal = () => {
    setEditingTx(null);
    setItemName('');
    setQuantity('1');
    setUnit('kg');
    setPriceStr('');
    setFormError(null);
    setShowDeleteConfirm(false);
    setModalVisible(true);
  };

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setItemName(tx.itemName || tx.vendor || tx.note || '');
    setQuantity(String(tx.quantity && tx.quantity > 0 ? tx.quantity : 1));
    setUnit(toSimpleUnit(tx.unit));
    setPriceStr(String(tx.amount || ''));
    setFormError(null);
    setShowDeleteConfirm(false);
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
    setEditingTx(null);
    setFormError(null);
    setShowDeleteConfirm(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = parseFloat(priceStr);
    if (!numericPrice || isNaN(numericPrice) || numericPrice <= 0) {
      setFormError(isHi ? 'कृपया सही रुपये लिखें' : 'Please enter a valid price');
      return;
    }

    const cleanName = itemName.trim() || (isHi ? 'सामान' : 'Item');
    const numericQty = parseFloat(quantity);
    const cleanQty = !isNaN(numericQty) && numericQty > 0 ? numericQty : 1;
    const storedUnit = toStoredItemUnit(unit);
    const effectiveQty = storedUnit === 'gm' ? cleanQty / 1000 : cleanQty;
    const computedRate =
      effectiveQty > 0 ? Number((numericPrice / effectiveQty).toFixed(2)) : numericPrice;

    const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
    const generalCat =
      categories.find((c) => c.name.toLowerCase().includes('general')) || categories[0];
    const selfMember = members.find((m) => m.isSelf) || members[0];

    const txPayload: Transaction = {
      id: editingTx?.id || `tx-simple-${Date.now()}`,
      workspaceId: editingTx?.workspaceId || activeWorkspaceId,
      amount: Number(numericPrice.toFixed(2)),
      type: editingTx?.type || 'EXPENSE',
      timestamp: editingTx?.timestamp || Date.now(),
      walletId: editingTx?.walletId || cashWallet?.id || 'w-cash',
      destinationWalletId: editingTx?.destinationWalletId,
      categoryId: editingTx?.categoryId || generalCat?.id || 'c-general',
      paidByMemberId: editingTx?.paidByMemberId || selfMember?.id,
      boughtForMemberId: editingTx?.boughtForMemberId,
      vendor: cleanName,
      shopName: editingTx?.shopName,
      itemName: cleanName,
      quantity: cleanQty,
      unit: storedUnit,
      rate: computedRate,
      items: [
        {
          id: editingTx?.items?.[0]?.id || `item-${Date.now()}`,
          itemName: cleanName,
          quantity: cleanQty,
          unit: storedUnit,
          rate: computedRate,
          amount: Number(numericPrice.toFixed(2)),
        },
      ],
      counterpartyPhone: editingTx?.counterpartyPhone,
      note: editingTx?.note || `${cleanName} · ${cleanQty} ${unit}`,
      receiptImagePath: editingTx?.receiptImagePath,
      isVoiceLogged: editingTx?.isVoiceLogged || false,
      isSmsParsed: editingTx?.isSmsParsed || false,
      isSettled: editingTx?.isSettled,
      dueDate: editingTx?.dueDate,
      createdAt: editingTx?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    if (editingTx) {
      onUpdateTransaction(txPayload);
    } else {
      onSaveTransaction(txPayload);
    }

    closeModal();
  };

  return (
    <div className="space-y-4 pb-24" data-testid="simple-mode-home">
      {/* 1. Super-Clean Total Spent Card ONLY (No Received, No negative Balance, No jargon) */}
      <div
        data-testid="simple-spent-card"
        className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs text-center space-y-2"
      >
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
          {isHi ? 'कुल खर्च (Total Spent)' : 'Total Spent (कुल खर्च)'}
        </p>
        <p
          data-testid="simple-total-spent-value"
          className="text-3xl sm:text-4xl font-black tracking-tight text-rose-700 font-mono tabular-nums"
        >
          {formatIndianCurrency(totalSpent)}
        </p>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
          <span>
            {isHi ? `आज: ${todayCount} सामान` : `Today: ${todayCount} ${todayCount === 1 ? 'item' : 'items'}`}
          </span>
          <span className="text-slate-300">•</span>
          <span>
            {isHi ? `इस महीने: ${monthCount} सामान` : `This month: ${monthCount} ${monthCount === 1 ? 'item' : 'items'}`}
          </span>
        </div>
      </div>

      {/* 2. Two Big Primary Action Buttons */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          data-testid="simple-add-item-btn"
          onClick={openAddModal}
          className="flex items-center justify-center gap-2 py-4 px-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm shadow-sm active:scale-[0.98] transition-all cursor-pointer"
        >
          <Plus className="w-5 h-5 stroke-[2.8] shrink-0" />
          <span className="truncate">
            {isHi ? 'सामान लिखें' : 'Add Item'}
          </span>
        </button>

        <button
          type="button"
          data-testid="simple-scan-bill-btn"
          onClick={() => onOpenOcrScanner?.()}
          className="flex items-center justify-center gap-2 py-4 px-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-black text-sm shadow-sm active:scale-[0.98] transition-all cursor-pointer"
        >
          <Camera className="w-5 h-5 stroke-[2.2] shrink-0" />
          <span className="truncate">{isHi ? 'बिल स्कैन' : 'Scan Bill'}</span>
        </button>
      </div>

      {/* Compact 1-tap Scan Pending Bill pill (only shown online when queued bills exist) */}
      {pendingBillScansCount > 0 && onOpenPendingBillScan && (
        <div className="flex justify-center">
          <button
            type="button"
            data-testid="simple-scan-pending-bill-pill"
            onClick={onOpenPendingBillScan}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs font-black shadow-2xs transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-amber-700" />
            <span>
              {isHi
                ? `पेंडिंग बिल स्कैन करें (${pendingBillScansCount})`
                : `Scan Pending Bill (${pendingBillScansCount})`}
            </span>
          </button>
        </div>
      )}

      {/* Slim Daily Milk Tracker Entry Card */}
      {milkEnabled && onOpenMilkTracker && (
        <button
          type="button"
          data-testid="simple-milk-tracker-btn"
          onClick={onOpenMilkTracker}
          className="w-full px-3.5 py-2.5 rounded-2xl bg-white hover:bg-emerald-50/60 border border-slate-200 shadow-2xs flex items-center justify-between gap-2 transition-colors active:scale-[0.99] cursor-pointer"
        >
          <span className="text-xs sm:text-sm font-black text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap">
            <span>🥛</span>
            <span>{isHi ? 'दूध का हिसाब' : 'Milk Tracker'}</span>
          </span>
          {milkSummaryLabel && (
            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg whitespace-nowrap tabular-nums">
              {milkSummaryLabel}
            </span>
          )}
        </button>
      )}

      {/* 3. Clean Recent Shop Items List (आलू · 10 kg · ₹500, Edit ✏️ only) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-emerald-700 shrink-0" />
            <h3 className="text-sm font-black text-slate-900">
              {isHi ? 'हाल का सामान' : 'Recent Shop Items'}
            </h3>
          </div>
          <span className="text-xs font-bold text-slate-400">
            {recentItems.length} {isHi ? 'आइटम' : recentItems.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {recentItems.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-bold text-slate-600">
              {isHi ? 'अभी कोई सामान नहीं लिखा है' : 'No shop items recorded yet'}
            </p>
            <p className="text-xs text-slate-400">
              {isHi
                ? 'ऊपर "+ सामान लिखें" दबाकर अपना पहला सामान जोड़ें'
                : 'Tap "+ Add Item" above to save your first entry'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentItems.map((tx) => {
              const label = tx.itemName || tx.vendor || tx.note || (isHi ? 'सामान' : 'Item');
              const hasQty = tx.quantity !== undefined && tx.quantity > 0;
              const unitStr = formatDisplayUnit(tx.unit);

              return (
                <div
                  key={tx.id}
                  data-testid={`simple-item-row-${tx.id}`}
                  onClick={() => openEditModal(tx)}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {label}
                      {hasQty ? (
                        <span className="text-slate-500 font-semibold">
                          {' '}
                          · {tx.quantity} {unitStr}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {new Date(tx.timestamp).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-sm font-black font-mono tabular-nums text-slate-900">
                      {formatIndianCurrency(tx.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(tx);
                      }}
                      aria-label={`Edit ${label}`}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Ultra-Simple 3-Field Add / Edit Item Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingTx ? 'Edit Item' : 'Add Item'}
          onClick={closeModal}
        >
          <div
            data-testid="simple-add-item-modal"
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-base font-black text-slate-900">
                {editingTx
                  ? isHi
                    ? 'सामान बदलें'
                    : 'Edit Item'
                  : isHi
                  ? 'नया सामान जोड़ें'
                  : 'Add Item'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                  {formError}
                </div>
              )}

              {/* Field 1: Item Name (सामान) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isHi ? 'सामान (Item Name)' : 'Item Name (सामान)'}
                </label>
                <ItemSuggestionsInput
                  inputRef={itemInputRef}
                  value={itemName}
                  onChange={(val) => setItemName(val)}
                  suggestions={itemSuggestions}
                  placeholder={isHi ? 'जैसे: आलू, दूध, शक्कर' : 'e.g. Potato, Milk, Sugar'}
                  ariaLabel={isHi ? 'सामान' : 'Item Name'}
                  inputTestId="simple-input-item"
                  toggleTestId="simple-item-suggestions-toggle"
                  dropdownTestId="simple-item-suggestions-list"
                  resetKey={`${isModalOpen}-${editingTx?.id || 'new'}`}
                  inputClassName="px-3.5 py-3 rounded-2xl border-2 border-slate-200 focus:border-emerald-600 focus:outline-none text-sm font-bold text-slate-900"
                />
              </div>

              {/* Field 2: Qty + Unit (kg / gm / Pcs / Ltr) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isHi ? 'मात्रा (Qty)' : 'Quantity (मात्रा)'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="1"
                    data-testid="simple-input-qty"
                    className="w-full px-3.5 py-3 rounded-2xl border-2 border-slate-200 focus:border-emerald-600 focus:outline-none text-sm font-black font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isHi ? 'इकाई (Unit)' : 'Unit'}
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as SimpleUnit)}
                    data-testid="simple-input-unit"
                    className="w-full px-3 py-3 rounded-2xl border-2 border-slate-200 focus:border-emerald-600 focus:outline-none text-sm font-bold bg-white text-slate-900"
                  >
                    {SIMPLE_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {isHi ? u.labelHi : u.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Field 3: Price ₹ (रुपये) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isHi ? 'रुपये (Price ₹) *' : 'Price ₹ (रुपये) *'}
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    required
                    value={priceStr}
                    onChange={(e) => {
                      setFormError(null);
                      setPriceStr(e.target.value);
                    }}
                    placeholder="0"
                    data-testid="simple-input-price"
                    className="w-full pl-9 pr-12 py-3 rounded-2xl border-2 border-slate-200 focus:border-emerald-600 focus:outline-none text-xl font-black font-mono tabular-nums text-slate-900"
                  />
                  {onOpenCalculator && (
                    <button
                      type="button"
                      data-testid="simple-open-calculator-btn"
                      onClick={() => onOpenCalculator(priceStr)}
                      aria-label="Open Shop Calculator"
                      title={isHi ? 'कैलकुलेटर खोलें' : 'Open Shop Calculator'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <DigitalCalculatorIcon />
                    </button>
                  )}
                </div>
              </div>

              <button
                type="submit"
                data-testid="simple-save-btn"
                className="w-full py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[2.8]" />
                <span>{isHi ? 'सेव करें' : 'Save'}</span>
              </button>

              {editingTx && (
                <button
                  type="button"
                  data-testid="simple-modal-delete-entry-btn"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="w-full py-2.5 px-4 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Entry / एंट्री हटाएं</span>
                </button>
              )}
            </form>

            {showDeleteConfirm && editingTx && (
              <div
                data-testid="simple-delete-confirm-modal"
                role="dialog"
                aria-modal="true"
                aria-label="Confirm delete entry"
                className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
                onClick={() => setShowDeleteConfirm(false)}
              >
                <div
                  className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                      <Trash2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900">
                        क्या आप इस एंट्री को हटाना चाहते हैं? / Delete this entry?
                      </h4>
                      <p className="text-xs text-slate-500 mt-1 truncate">
                        {editingTx.itemName || editingTx.vendor || editingTx.note || 'Entry'} ·{' '}
                        {formatIndianCurrency(editingTx.amount)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      data-testid="simple-delete-confirm-cancel"
                      onClick={() => setShowDeleteConfirm(false)}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="simple-delete-confirm-yes"
                      onClick={() => {
                        const idToDelete = editingTx.id;
                        setShowDeleteConfirm(false);
                        onDeleteTransaction(idToDelete);
                        closeModal();
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Yes, Delete
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
