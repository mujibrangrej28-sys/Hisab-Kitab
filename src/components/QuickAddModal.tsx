import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Check,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  PenLine,
  Calendar,
  ChevronDown,
  ChevronUp,
  Trash2,
  Pencil,
} from 'lucide-react';
import {
  Wallet,
  Member,
  Category,
  Transaction,
  TransactionType,
  Language,
  ItemUnit,
  ItemizedLineItem,
} from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';
import { evaluateMathExpression, hasMathOperators } from '../utils/mathEval';
import {
  MANAGE_NAMES_SENTINEL,
  loadMemberProfiles,
  saveMemberProfiles,
  loadBoughtForExtras,
  saveBoughtForExtras,
  loadDefaultPaidByMemberId,
  saveDefaultPaidByMemberId,
  getDefaultPaidByName,
  buildSafeSelectOptions,
  findMemberIdByNameOrAlias,
  type MemberProfile,
} from '../utils/memberOptions';
import { ManageMemberNamesModal } from './ManageMemberNamesModal';
import {
  UNIT_OPTIONS,
  formatUnitShort,
  getRateColumnLabel,
  getItemAndShopSuggestions,
  findPreviousItemRate,
} from '../utils/localHisabAI';
import { recalcItemLine } from '../utils/coreFixes';
import { DigitalCalculatorIcon } from './DigitalCalculatorIcon';
import { ItemSuggestionsInput } from './ItemSuggestionsInput';

const CUSTOM_OPTION_VALUE = '__CUSTOM__';

export interface ManualEntryPrefill {
  amount?: number | '';
  type?: TransactionType;
  walletId?: string;
  destinationWalletId?: string;
  categoryId?: string;
  vendor?: string;
  shopName?: string;
  itemName?: string;
  quantity?: number;
  unit?: ItemUnit;
  rate?: number;
  items?: ItemizedLineItem[];
  note?: string;
}

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  members: Member[];
  categories: Category[];
  transactions?: Transaction[];
  activeWorkspaceId: string;
  lang: Language;
  editingTransaction?: Transaction | null;
  initialPrefill?: ManualEntryPrefill | null;
  onSaveTransaction: (tx: Transaction) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onDeleteTransaction?: (id: string) => void;
  onCreateCustomWallet: (name: string) => Wallet;
  onCreateCustomCategory: (name: string, type: TransactionType) => Category;
  onOpenCalculator?: (currentAmountExpr: string) => void;
  externalCalcPrice?: { amount: number; seq: number } | null;
  memberProfiles?: MemberProfile[];
  boughtForExtras?: string[];
  defaultPaidByMemberId?: string;
  onChangeMemberProfiles?: (next: MemberProfile[]) => void;
  onChangeBoughtForExtras?: (next: string[]) => void;
  onChangeDefaultPaidByMemberId?: (id: string) => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  wallets,
  members,
  categories,
  transactions = [],
  activeWorkspaceId,
  lang,
  editingTransaction,
  initialPrefill,
  onSaveTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onCreateCustomWallet,
  onCreateCustomCategory,
  onOpenCalculator,
  externalCalcPrice,
  memberProfiles: propMemberProfiles,
  boughtForExtras: propBoughtForExtras,
  defaultPaidByMemberId: propDefaultPaidByMemberId,
  onChangeMemberProfiles,
  onChangeBoughtForExtras,
  onChangeDefaultPaidByMemberId,
}) => {
  const isHi = lang === 'hi';

  const [activeTab, setActiveTab] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Core 3 Upfront Fields: Item Name, Qty + Unit, Price ₹
  const [itemName, setItemName] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('1');
  const [unit, setUnit] = useState<ItemUnit>('kg');
  const [rateExpr, setRateExpr] = useState<string>('');
  const [amountExpr, setAmountExpr] = useState<string>('');
  const [addedItems, setAddedItems] = useState<ItemizedLineItem[]>([]);
  const [shopName, setShopName] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [billingPeriod, setBillingPeriod] = useState<string>('');

  // Date State
  const [datePreset, setDatePreset] = useState<'TODAY' | 'YESTERDAY' | 'CUSTOM'>('TODAY');
  const [customDateStr, setCustomDateStr] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );

  // Wallet, Category, Member Attribution
  const [selectedWalletId, setSelectedWalletId] = useState<string>(wallets[0]?.id || '');
  const [destinationWalletId, setDestinationWalletId] = useState<string>(
    wallets[1]?.id || wallets[0]?.id || ''
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(categories[0]?.id || '');
  const [localMemberProfiles, setLocalMemberProfiles] = useState<MemberProfile[]>(() =>
    propMemberProfiles && propMemberProfiles.length > 0 ? propMemberProfiles : loadMemberProfiles()
  );
  const [localBoughtForExtras, setLocalBoughtForExtras] = useState<string[]>(() =>
    propBoughtForExtras && propBoughtForExtras.length > 0 ? propBoughtForExtras : loadBoughtForExtras()
  );
  const [localDefaultPaidById, setLocalDefaultPaidById] = useState<string | undefined>(() =>
    propDefaultPaidByMemberId ?? loadDefaultPaidByMemberId()
  );
  const effectiveProfiles =
    propMemberProfiles && propMemberProfiles.length > 0 ? propMemberProfiles : localMemberProfiles;
  const effectiveBoughtForExtras =
    propBoughtForExtras && propBoughtForExtras.length > 0 ? propBoughtForExtras : localBoughtForExtras;
  const effectiveDefaultPaidById = propDefaultPaidByMemberId ?? localDefaultPaidById;

  const [selectedPaidByName, setSelectedPaidByName] = useState<string>(
    () => getDefaultPaidByName(effectiveProfiles, effectiveDefaultPaidById) || 'Self (You)'
  );
  const [selectedBoughtForName, setSelectedBoughtForName] = useState<string>(
    () => effectiveBoughtForExtras[0] || 'Entire Household'
  );
  const [manageNamesOpen, setManageNamesOpen] = useState(false);
  const [manageNamesTab, setManageNamesTab] = useState<'people' | 'boughtFor'>('people');
  const [manageNamesTrigger, setManageNamesTrigger] = useState<'paidBy' | 'boughtFor'>('paidBy');

  // Custom / Manual inputs
  const [customWalletName, setCustomWalletName] = useState('');
  const [customDestWalletName, setCustomDestWalletName] = useState('');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [editingUdhaarType, setEditingUdhaarType] = useState<'UDHAAR_GIVEN' | 'UDHAAR_TAKEN' | null>(
    null
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const { itemSuggestions, shopSuggestions } = useMemo(
    () => getItemAndShopSuggestions(transactions, lang),
    [transactions, lang]
  );

  const prevItemRateHint = useMemo(
    () => findPreviousItemRate(itemName, transactions),
    [itemName, transactions]
  );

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

  const latestListsRef = React.useRef({
    wallets,
    categories,
    members,
    profiles: effectiveProfiles,
    extras: effectiveBoughtForExtras,
    defaultPaidById: effectiveDefaultPaidById,
  });
  latestListsRef.current = {
    wallets,
    categories,
    members,
    profiles: effectiveProfiles,
    extras: effectiveBoughtForExtras,
    defaultPaidById: effectiveDefaultPaidById,
  };

  useEffect(() => {
    setShowDeleteConfirm(false);
    setManageNamesOpen(false);
    if (!isOpen) {
      setFormError(null);
      return;
    }
    const {
      wallets: curWallets,
      categories: curCategories,
      members: curMembers,
      profiles: curProfiles,
      extras: curExtras,
      defaultPaidById: curDefaultPaidById,
    } = latestListsRef.current;

    if (editingTransaction) {
      const editTab =
        editingTransaction.type === 'INCOME'
          ? 'INCOME'
          : editingTransaction.type === 'TRANSFER'
          ? 'TRANSFER'
          : 'EXPENSE';
      setEditingUdhaarType(
        editingTransaction.type === 'UDHAAR_GIVEN' || editingTransaction.type === 'UDHAAR_TAKEN'
          ? editingTransaction.type
          : null
      );
      setActiveTab(editTab);
      setShowMoreDetails(
        editTab === 'TRANSFER' ||
          Boolean(editingTransaction.shopName) ||
          Boolean(editingTransaction.note) ||
          Boolean(editingTransaction.billingPeriod) ||
          Boolean(editingTransaction.items && editingTransaction.items.length > 1)
      );
      setCustomWalletName('');
      setCustomDestWalletName('');
      setCustomCategoryName('');

      if (editingTransaction.items && editingTransaction.items.length > 1) {
        const last = editingTransaction.items[editingTransaction.items.length - 1];
        setAddedItems(editingTransaction.items.slice(0, -1));
        setItemName(last.itemName);
        setQuantity(String(last.quantity || 1));
        setUnit(last.unit || 'kg');
        setRateExpr(String(last.rate || last.amount));
        setAmountExpr(String(last.amount));
      } else {
        setAddedItems([]);
        setItemName(editingTransaction.itemName || editingTransaction.vendor || '');
        setQuantity(String(editingTransaction.quantity || 1));
        setUnit(editingTransaction.unit || 'kg');
        setRateExpr(
          editingTransaction.rate
            ? String(editingTransaction.rate)
            : String(editingTransaction.amount)
        );
        setAmountExpr(String(editingTransaction.amount));
      }

      setShopName(editingTransaction.shopName || '');
      setNote(editingTransaction.note || '');
      setBillingPeriod(editingTransaction.billingPeriod || '');
      setDatePreset('CUSTOM');
      setCustomDateStr(new Date(editingTransaction.timestamp).toISOString().split('T')[0]);
      setSelectedWalletId(editingTransaction.walletId || getFallbackWalletId(curWallets));
      setDestinationWalletId(
        editingTransaction.destinationWalletId || curWallets[1]?.id || curWallets[0]?.id || ''
      );
      setSelectedCategoryId(
        editingTransaction.categoryId || getFallbackCategoryId(curCategories, editTab)
      );
      const txPaidByMemberName = editingTransaction.paidByMemberId
        ? curMembers.find((m) => m.id === editingTransaction.paidByMemberId)?.name
        : undefined;
      setSelectedPaidByName(
        editingTransaction.paidBy ||
          txPaidByMemberName ||
          curProfiles[0]?.name ||
          'Self (You)'
      );
      const txBoughtForMemberName = editingTransaction.boughtForMemberId
        ? curMembers.find((m) => m.id === editingTransaction.boughtForMemberId)?.name
        : undefined;
      setSelectedBoughtForName(
        editingTransaction.boughtFor ||
          txBoughtForMemberName ||
          curExtras[0] ||
          'Entire Household'
      );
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
      setShowMoreDetails(preTab !== 'EXPENSE' || Boolean(initialPrefill.shopName));
      setAddedItems([]);
      setItemName(initialPrefill.itemName || initialPrefill.vendor || '');
      setQuantity(String(initialPrefill.quantity || 1));
      setUnit(initialPrefill.unit || 'kg');
      setRateExpr(
        initialPrefill.rate
          ? String(initialPrefill.rate)
          : initialPrefill.amount
          ? String(initialPrefill.amount)
          : ''
      );
      setAmountExpr(
        initialPrefill.amount !== undefined && initialPrefill.amount !== ''
          ? String(initialPrefill.amount)
          : ''
      );
      setShopName(initialPrefill.shopName || '');
      setNote(initialPrefill.note || '');
      setBillingPeriod('');
      setDatePreset('TODAY');
      setCustomDateStr(new Date().toISOString().split('T')[0]);
      setSelectedWalletId(initialPrefill.walletId || getFallbackWalletId(curWallets));
      setDestinationWalletId(
        initialPrefill.destinationWalletId || curWallets[1]?.id || curWallets[0]?.id || ''
      );
      setSelectedCategoryId(
        initialPrefill.categoryId || getFallbackCategoryId(curCategories, preTab)
      );
      return;
    }

    // Minimal clean default state: strictly 3 fields upfront
    setEditingUdhaarType(null);
    setActiveTab('EXPENSE');
    setShowMoreDetails(false);
    setCustomWalletName('');
    setCustomDestWalletName('');
    setCustomCategoryName('');
    setAddedItems([]);
    setItemName('');
    setQuantity('1');
    setUnit('kg');
    setRateExpr('');
    setAmountExpr('');
    setShopName('');
    setNote('');
    setBillingPeriod('');
    setDatePreset('TODAY');
    setCustomDateStr(new Date().toISOString().split('T')[0]);
    setSelectedWalletId((prev) =>
      prev && curWallets.some((w) => w.id === prev) ? prev : getFallbackWalletId(curWallets)
    );
    setDestinationWalletId(curWallets[1]?.id || curWallets[0]?.id || '');
    setSelectedCategoryId(getFallbackCategoryId(curCategories, 'EXPENSE'));
    setSelectedPaidByName(
      getDefaultPaidByName(curProfiles, curDefaultPaidById) || 'Self (You)'
    );
    setSelectedBoughtForName(curExtras[0] || 'Entire Household');
  }, [isOpen, editingTransaction, initialPrefill]);

  const lastCalcSeqRef = React.useRef<number>(0);
  useEffect(() => {
    if (!isOpen || !externalCalcPrice) return;
    if (externalCalcPrice.seq === lastCalcSeqRef.current) return;
    lastCalcSeqRef.current = externalCalcPrice.seq;
    const nextVal = String(externalCalcPrice.amount);
    setFormError(null);
    setAmountExpr(nextVal);
    const q = parseFloat(quantity);
    if (externalCalcPrice.amount > 0 && !isNaN(q) && q > 0) {
      const res = recalcItemLine(
        { quantity: q, unit, rate: 0, amount: externalCalcPrice.amount },
        'amount'
      );
      setRateExpr(String(res.rate));
    }
  }, [isOpen, externalCalcPrice, quantity, unit]);

  const evaluatedCurrentAmount = useMemo(
    () => evaluateMathExpression(amountExpr),
    [amountExpr]
  );

  const addedItemsSum = useMemo(
    () => addedItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0),
    [addedItems]
  );

  const grandTotalAmount = useMemo(() => {
    const curr =
      evaluatedCurrentAmount !== null && evaluatedCurrentAmount > 0
        ? evaluatedCurrentAmount
        : 0;
    return Number((addedItemsSum + curr).toFixed(2));
  }, [addedItemsSum, evaluatedCurrentAmount]);

  if (!isOpen) return null;

  const handleSelectTab = (tab: 'EXPENSE' | 'INCOME' | 'TRANSFER') => {
    setActiveTab(tab);
    setFormError(null);
    if (selectedCategoryId !== CUSTOM_OPTION_VALUE) {
      setSelectedCategoryId(getFallbackCategoryId(categories, tab));
    }
  };

  const handleQtyChange = (val: string) => {
    setQuantity(val);
    const q = parseFloat(val);
    const r = parseFloat(rateExpr) || 0;
    const currAmt = evaluateMathExpression(amountExpr) || 0;
    if (!isNaN(q) && q > 0) {
      if (r > 0) {
        const res = recalcItemLine({ quantity: q, unit, rate: r, amount: currAmt }, 'quantity');
        setAmountExpr(String(res.amount));
      } else if (currAmt > 0) {
        const res = recalcItemLine({ quantity: q, unit, rate: 0, amount: currAmt }, 'amount');
        setRateExpr(String(res.rate));
      }
    }
  };

  const handleUnitChange = (nextUnit: ItemUnit) => {
    setUnit(nextUnit);
    const q = parseFloat(quantity) || 1;
    const r = parseFloat(rateExpr) || 0;
    const currAmt = evaluateMathExpression(amountExpr) || 0;
    if (currAmt > 0) {
      const res = recalcItemLine({ quantity: q, unit: nextUnit, rate: r, amount: currAmt }, 'unit');
      setRateExpr(String(res.rate));
    } else if (r > 0) {
      const res = recalcItemLine({ quantity: q, unit: nextUnit, rate: r, amount: 0 }, 'unit');
      setAmountExpr(String(res.amount));
    }
  };

  const handleRateChange = (val: string) => {
    setRateExpr(val);
    const r = parseFloat(val);
    const q = parseFloat(quantity) || 1;
    if (!isNaN(r) && r > 0 && q > 0) {
      const res = recalcItemLine({ quantity: q, unit, rate: r, amount: 0 }, 'rate');
      setAmountExpr(String(res.amount));
    }
  };

  const handleAmountChange = (val: string) => {
    setFormError(null);
    setAmountExpr(val);
    const evaluated = evaluateMathExpression(val);
    const q = parseFloat(quantity);
    if (evaluated !== null && evaluated > 0 && !isNaN(q) && q > 0) {
      const res = recalcItemLine({ quantity: q, unit, rate: 0, amount: evaluated }, 'amount');
      setRateExpr(String(res.rate));
    }
  };

  const handleAddMoreItem = () => {
    const currAmt =
      evaluatedCurrentAmount !== null
        ? evaluatedCurrentAmount
        : parseFloat(amountExpr) || 0;
    if (currAmt <= 0) return;

    const q = parseFloat(quantity) || 1;
    const r =
      parseFloat(rateExpr) ||
      recalcItemLine({ quantity: q, unit, rate: 0, amount: currAmt }, 'amount').rate;
    const cleanName =
      itemName.trim() ||
      note.trim() ||
      (isHi ? `सामान ${addedItems.length + 1}` : `Item ${addedItems.length + 1}`);

    setAddedItems((prev) => [
      ...prev,
      {
        id: `qa-item-${Date.now()}-${prev.length + 1}`,
        itemName: cleanName,
        quantity: q,
        unit,
        rate: r,
        amount: currAmt,
      },
    ]);
    setItemName('');
    setQuantity('1');
    setRateExpr('');
    setAmountExpr('');
  };

  const safeWalletSelectValue =
    selectedWalletId === CUSTOM_OPTION_VALUE || wallets.some((w) => w.id === selectedWalletId)
      ? selectedWalletId
      : getFallbackWalletId(wallets);

  const safeCategorySelectValue =
    selectedCategoryId === CUSTOM_OPTION_VALUE ||
    categories.some((c) => c.id === selectedCategoryId)
      ? selectedCategoryId
      : getFallbackCategoryId(categories, activeTab);

  const resolveTimestamp = (): number => {
    if (datePreset === 'TODAY') return Date.now();
    if (datePreset === 'YESTERDAY') return Date.now() - 86400000;
    if (customDateStr) {
      const parsed = new Date(`${customDateStr}T12:00:00`).getTime();
      if (!isNaN(parsed)) return parsed;
    }
    return Date.now();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const currentAmt =
      evaluatedCurrentAmount !== null
        ? evaluatedCurrentAmount
        : parseFloat(amountExpr) || 0;

    const finalItems: ItemizedLineItem[] = [...addedItems];
    if (currentAmt > 0 && activeTab !== 'TRANSFER') {
      const q = parseFloat(quantity) || 1;
      const r =
        parseFloat(rateExpr) ||
        recalcItemLine({ quantity: q, unit, rate: 0, amount: currentAmt }, 'amount').rate;
      const cleanItem =
        itemName.trim() ||
        note.trim() ||
        (activeTab === 'INCOME' ? (isHi ? 'आमदनी' : 'Income') : isHi ? 'सामान' : 'Expense');
      finalItems.push({
        id: `qa-item-${Date.now()}-${finalItems.length + 1}`,
        itemName: cleanItem,
        quantity: q,
        unit,
        rate: r,
        amount: currentAmt,
      });
    }

    const rawAmt =
      finalItems.length > 0
        ? finalItems.reduce((s, it) => s + it.amount, 0)
        : currentAmt;

    if (!rawAmt || isNaN(rawAmt) || rawAmt <= 0) {
      setFormError(
        isHi
          ? 'कृपया ₹0 से अधिक मान्य रकम दर्ज करें।'
          : 'Please enter a valid amount greater than ₹0.'
      );
      return;
    }

    let finalWalletId = safeWalletSelectValue;
    if (finalWalletId === CUSTOM_OPTION_VALUE) {
      if (!customWalletName.trim()) {
        setFormError(
          isHi ? 'कृपया कस्टम वॉलेट का नाम लिखें।' : 'Please enter a custom wallet name.'
        );
        return;
      }
      const createdWallet = onCreateCustomWallet(customWalletName.trim());
      finalWalletId = createdWallet.id;
    }

    const timestamp = resolveTimestamp();

    if (activeTab === 'TRANSFER') {
      let finalDestId = destinationWalletId;
      if (finalDestId === CUSTOM_OPTION_VALUE) {
        if (!customDestWalletName.trim()) {
          setFormError(
            isHi
              ? 'कृपया गंतव्य वॉलेट का नाम लिखें।'
              : 'Please enter a destination wallet name.'
          );
          return;
        }
        const createdDest = onCreateCustomWallet(customDestWalletName.trim());
        finalDestId = createdDest.id;
      }

      if (!finalDestId || finalWalletId === finalDestId) {
        setFormError(
          isHi
            ? 'ट्रांसफर के लिए दो अलग-अलग वॉलेट चुनें।'
            : 'Please select two different wallets for Transfer.'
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
        timestamp,
        walletId: finalWalletId,
        destinationWalletId: finalDestId,
        categoryId: categories[0]?.id || 'c-bills',
        vendor:
          shopName.trim() ||
          `${srcWallet?.name || 'Wallet'} → ${dstWallet?.name || customDestWalletName || 'Wallet'}`,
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

    let finalCategoryId = safeCategorySelectValue;
    if (finalCategoryId === CUSTOM_OPTION_VALUE) {
      if (!customCategoryName.trim()) {
        setFormError(
          isHi
            ? 'कृपया कस्टम श्रेणी का नाम लिखें।'
            : 'Please enter a custom category name.'
        );
        return;
      }
      const createdCat = onCreateCustomCategory(customCategoryName.trim(), activeTab);
      finalCategoryId = createdCat.id;
    }

    const firstItem = finalItems[0];
    const cleanShop = shopName.trim();
    const cleanVendor =
      finalItems.length > 1
        ? `${firstItem.itemName} +${finalItems.length - 1}`
        : firstItem?.itemName || itemName.trim() || cleanShop || undefined;

    const itemizedSummary =
      finalItems.length > 0
        ? finalItems
            .map(
              (it) =>
                `${it.itemName}: ${it.quantity} ${formatUnitShort(it.unit, lang)} × ₹${it.rate} = ₹${it.amount}`
            )
            .join(' | ')
        : '';

    const effectiveType: TransactionType = editingUdhaarType || activeTab;
    const paidByMemberId = findMemberIdByNameOrAlias(selectedPaidByName, members, effectiveProfiles);
    const isHouseholdBoughtFor =
      !selectedBoughtForName ||
      selectedBoughtForName.trim().toLowerCase() === 'entire household' ||
      selectedBoughtForName === effectiveBoughtForExtras[0] &&
        !findMemberIdByNameOrAlias(selectedBoughtForName, members, effectiveProfiles);
    const boughtForMemberId = isHouseholdBoughtFor
      ? undefined
      : findMemberIdByNameOrAlias(selectedBoughtForName, members, effectiveProfiles);

    const txObj: Transaction = {
      id: editingTransaction?.id || `tx-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: rawAmt,
      type: effectiveType,
      timestamp,
      walletId: finalWalletId,
      categoryId: finalCategoryId,
      paidByMemberId,
      boughtForMemberId,
      paidBy: selectedPaidByName || getDefaultPaidByName(effectiveProfiles, effectiveDefaultPaidById),
      boughtFor: selectedBoughtForName || undefined,
      vendor: cleanVendor,
      shopName: cleanShop || undefined,
      itemName: firstItem?.itemName || itemName.trim() || undefined,
      quantity: firstItem?.quantity,
      unit: firstItem?.unit,
      rate: firstItem?.rate,
      items: finalItems.length > 0 ? finalItems : undefined,
      counterpartyPhone: editingTransaction?.counterpartyPhone,
      dueDate: editingTransaction?.dueDate,
      note: note.trim() || itemizedSummary || undefined,
      billingPeriod: billingPeriod.trim() || undefined,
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
    setCustomDestWalletName('');
    setCustomCategoryName('');
    setFormError(null);
    onClose();
  };

  const parsedRatePreview = parseFloat(rateExpr) || 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingTransaction ? 'Edit Transaction' : 'Add Item Form'}
    >
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Compact Sticky Modal Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-slate-100 bg-slate-50/95">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-800 text-emerald-100 flex items-center justify-center shrink-0">
              <PenLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {editingTransaction
                  ? getTranslation(lang, 'editEntry')
                  : isHi
                  ? 'नया सामान जोड़ें'
                  : 'Add Item'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {isHi ? 'सामान, मात्रा और दाम लिखें' : 'Enter item, quantity & price'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Minimal Form Body */}
        <form
          id="manual-entry-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4"
        >
          {/* Added Multi-Items Cart (only if user added >1 items) */}
          {addedItems.length > 0 && activeTab !== 'TRANSFER' && (
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                <span>
                  {isHi
                    ? `🛒 जोड़े गए सामान (${addedItems.length})`
                    : `🛒 Added Items (${addedItems.length})`}
                </span>
                <span className="font-mono font-black">
                  {formatIndianCurrency(addedItemsSum)}
                </span>
              </div>
              {addedItems.map((it, idx) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs"
                >
                  <span className="font-semibold text-slate-800">
                    {idx + 1}. {it.itemName} ({it.quantity} {formatUnitShort(it.unit, lang)} × ₹
                    {it.rate})
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold font-mono text-emerald-700">
                      {formatIndianCurrency(it.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAddedItems((prev) => prev.filter((r) => r.id !== it.id))
                      }
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Field 1: Item Name (सामान का नाम) */}
          {activeTab !== 'TRANSFER' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'सामान का नाम (Item Name)' : 'Item Name (सामान का नाम)'}
              </label>
              <ItemSuggestionsInput
                value={itemName}
                onChange={(val) => setItemName(val)}
                suggestions={itemSuggestions}
                placeholder={isHi ? 'जैसे: शक्कर, दूध, आटा' : 'e.g. Milk, Sugar, Atta'}
                ariaLabel={isHi ? 'सामान का नाम' : 'Item Name'}
                inputTestId="qa-item-name-input"
                toggleTestId="qa-item-suggestions-toggle"
                dropdownTestId="qa-item-suggestions-list"
                resetKey={`${isOpen}-${editingTransaction?.id || 'new'}`}
                inputClassName="px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
              />

              {prevItemRateHint && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setUnit(prevItemRateHint.unit);
                      setRateExpr(String(prevItemRateHint.rate));
                      const q = parseFloat(quantity) || 1;
                      const res = recalcItemLine(
                        {
                          quantity: q,
                          unit: prevItemRateHint.unit,
                          rate: prevItemRateHint.rate,
                          amount: 0,
                        },
                        'rate'
                      );
                      setAmountExpr(String(res.amount));
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold cursor-pointer"
                  >
                    <span>
                      💡 पिछला भाव: ₹{prevItemRateHint.rate}/
                      {formatUnitShort(prevItemRateHint.unit, lang)}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Field 2: Qty + Unit (kg / gm / Pcs / Ltr / ml / bag) */}
          {activeTab !== 'TRANSFER' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isHi ? 'मात्रा (Qty)' : 'Quantity'}
                </label>
                <input
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => handleQtyChange(e.target.value)}
                  placeholder="1"
                  aria-label="Quantity"
                  className="w-full px-3 py-2.5 text-sm font-bold font-mono rounded-xl border border-slate-300 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isHi ? 'इकाई (Unit)' : 'Unit'}
                </label>
                <select
                  value={unit}
                  onChange={(e) => handleUnitChange(e.target.value as ItemUnit)}
                  aria-label="Unit"
                  className="w-full px-3 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {isHi ? u.labelHi : u.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Field 3: Price ₹ (रुपये) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                {isHi ? 'रुपये (Price ₹)' : 'Price ₹ (रुपये)'} *
              </label>
              <div className="flex items-center gap-1.5">
                {parsedRatePreview > 0 && activeTab !== 'TRANSFER' && (
                  <span
                    data-testid="live-rate-badge"
                    className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md"
                  >
                    ₹{parsedRatePreview}/{formatUnitShort(unit === 'gm' ? 'kg' : unit === 'ml' ? 'ltr' : unit, lang)}
                  </span>
                )}
                {hasMathOperators(amountExpr) && evaluatedCurrentAmount !== null && (
                  <span className="text-xs font-black font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    = {formatIndianCurrency(evaluatedCurrentAmount)}
                  </span>
                )}
              </div>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-2.5 text-slate-400 font-bold text-base">
                ₹
              </span>
              <input
                type="text"
                inputMode="decimal"
                required={addedItems.length === 0}
                value={amountExpr}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder="0"
                aria-label="Price in Rupees"
                className="w-full pl-8 pr-12 py-2.5 text-lg font-bold font-mono tabular-nums rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
              />
              {onOpenCalculator && (
                <button
                  type="button"
                  data-testid="qa-open-calculator-btn"
                  onClick={() => onOpenCalculator(amountExpr)}
                  aria-label="Open Shop Calculator"
                  title={isHi ? 'कैलकुलेटर खोलें' : 'Open Shop Calculator'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <DigitalCalculatorIcon />
                </button>
              )}
            </div>
          </div>

          {/* Collapsible "+ More Details (दुकान / तारीख / नोट)" Toggle */}
          <button
            type="button"
            data-testid="toggle-more-details-btn"
            onClick={() => setShowMoreDetails((v) => !v)}
            className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center justify-between transition-colors cursor-pointer"
          >
            <span>
              {showMoreDetails
                ? isHi
                  ? 'कम विवरण दिखाएं'
                  : 'Hide Extra Details'
                : '+ More Details (दुकान / तारीख / नोट)'}
            </span>
            {showMoreDetails ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {/* Collapsed Extra Details Section */}
          {showMoreDetails && (
            <div
              data-testid="more-details-section"
              className="space-y-3.5 p-3.5 rounded-xl bg-slate-50/80 border border-slate-200"
            >
              {/* Entry Type Tabs: Expense | Income | Transfer */}
              {editingUdhaarType ? (
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-amber-50 rounded-xl border border-amber-200">
                  <button
                    type="button"
                    onClick={() => setEditingUdhaarType('UDHAAR_GIVEN')}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                      editingUdhaarType === 'UDHAAR_GIVEN'
                        ? 'bg-emerald-600 text-white'
                        : 'text-amber-900'
                    }`}
                  >
                    {getTranslation(lang, 'udhaarGiven')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUdhaarType('UDHAAR_TAKEN')}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                      editingUdhaarType === 'UDHAAR_TAKEN'
                        ? 'bg-rose-600 text-white'
                        : 'text-amber-900'
                    }`}
                  >
                    {getTranslation(lang, 'udhaarTaken')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-white rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleSelectTab('EXPENSE')}
                    className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${
                      activeTab === 'EXPENSE'
                        ? 'bg-rose-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>{getTranslation(lang, 'expense')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('INCOME')}
                    className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${
                      activeTab === 'INCOME'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>{getTranslation(lang, 'income')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('TRANSFER')}
                    className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer ${
                      activeTab === 'TRANSFER'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>{getTranslation(lang, 'transfer')}</span>
                  </button>
                </div>
              )}

              {/* 2-Way Rate Input + Add More Items */}
              {activeTab !== 'TRANSFER' && (
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {getRateColumnLabel(unit, lang)}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={rateExpr}
                      onChange={(e) => handleRateChange(e.target.value)}
                      placeholder="0"
                      aria-label="Rate per unit"
                      className="w-full px-3 py-2 text-xs font-bold font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddMoreItem}
                    disabled={!evaluatedCurrentAmount || evaluatedCurrentAmount <= 0}
                    className="px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 border border-emerald-300 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    + Add Another Item
                  </button>
                </div>
              )}

              {/* Shop Name & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {getTranslation(lang, 'vendorStore')}
                  </label>
                  <input
                    type="text"
                    list="qa-shop-suggestions"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder={isHi ? 'दुकान का नाम' : 'Shop name (optional)'}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                  />
                  <datalist id="qa-shop-suggestions">
                    {shopSuggestions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {getTranslation(lang, 'noteDetails')}
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={isHi ? 'नोट लिखें' : 'Optional note'}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                  />
                </div>
              </div>

              {/* Optional Billing Period / Month Bill */}
              {activeTab !== 'TRANSFER' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {isHi
                      ? 'महीने का बिल — वैकल्पिक (Bill Month / Period)'
                      : 'Bill Month / Period (महीने का बिल — वैकल्पिक)'}
                  </label>
                  <input
                    type="text"
                    data-testid="quick-add-billing-period-input"
                    value={billingPeriod}
                    onChange={(e) => setBillingPeriod(e.target.value)}
                    placeholder={isHi ? 'जैसे: नवंबर बिल' : 'e.g. Nov Bill'}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                  />
                </div>
              )}

              {/* Payment Mode / Wallet & Category */}
              {activeTab === 'TRANSFER' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {getTranslation(lang, 'fromWallet')}
                    </label>
                    <select
                      value={safeWalletSelectValue}
                      onChange={(e) => setSelectedWalletId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatIndianCurrency(w.initialBalance)})
                        </option>
                      ))}
                      <option value={CUSTOM_OPTION_VALUE}>+ Custom</option>
                    </select>
                    {safeWalletSelectValue === CUSTOM_OPTION_VALUE && (
                      <input
                        type="text"
                        value={customWalletName}
                        onChange={(e) => setCustomWalletName(e.target.value)}
                        placeholder="Source wallet..."
                        className="mt-1 w-full px-2 py-1 text-xs rounded border border-blue-300 bg-white"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {getTranslation(lang, 'toWallet')}
                    </label>
                    <select
                      value={destinationWalletId}
                      onChange={(e) => setDestinationWalletId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatIndianCurrency(w.initialBalance)})
                        </option>
                      ))}
                      <option value={CUSTOM_OPTION_VALUE}>+ Custom</option>
                    </select>
                    {destinationWalletId === CUSTOM_OPTION_VALUE && (
                      <input
                        type="text"
                        value={customDestWalletName}
                        onChange={(e) => setCustomDestWalletName(e.target.value)}
                        placeholder="Dest wallet..."
                        className="mt-1 w-full px-2 py-1 text-xs rounded border border-blue-300 bg-white"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {getTranslation(lang, 'paymentWallet')}
                    </label>
                    <select
                      value={safeWalletSelectValue}
                      onChange={(e) => setSelectedWalletId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatIndianCurrency(w.initialBalance)})
                        </option>
                      ))}
                      <option value={CUSTOM_OPTION_VALUE}>+ Custom</option>
                    </select>
                    {safeWalletSelectValue === CUSTOM_OPTION_VALUE && (
                      <input
                        type="text"
                        value={customWalletName}
                        onChange={(e) => setCustomWalletName(e.target.value)}
                        placeholder="Custom wallet..."
                        className="mt-1 w-full px-2 py-1 text-xs rounded border border-emerald-300 bg-white"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {getTranslation(lang, 'category')}
                    </label>
                    <select
                      value={safeCategorySelectValue}
                      onChange={(e) => setSelectedCategoryId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isHi ? c.hindiName || c.name : c.name}
                        </option>
                      ))}
                      <option value={CUSTOM_OPTION_VALUE}>+ Custom</option>
                    </select>
                    {safeCategorySelectValue === CUSTOM_OPTION_VALUE && (
                      <input
                        type="text"
                        value={customCategoryName}
                        onChange={(e) => setCustomCategoryName(e.target.value)}
                        placeholder="Custom category..."
                        className="mt-1 w-full px-2 py-1 text-xs rounded border border-emerald-300 bg-white"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Member Attribution */}
              {activeTab !== 'TRANSFER' && (() => {
                const profileNames = effectiveProfiles.map((p) => p.name);
                const paidByOptions = buildSafeSelectOptions(profileNames, selectedPaidByName);
                const boughtForBase = [...effectiveBoughtForExtras, ...profileNames];
                const boughtForOptions = buildSafeSelectOptions(
                  boughtForBase,
                  selectedBoughtForName
                );
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        data-testid="quick-add-edit-names-btn"
                        onClick={() => {
                          setManageNamesTrigger('paidBy');
                          setManageNamesTab('people');
                          setManageNamesOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 px-2 py-0.5 rounded-md hover:bg-emerald-50 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{isHi ? 'नाम एडिट करें' : 'Edit Names'}</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          {getTranslation(lang, 'paidBy')}
                        </label>
                        <select
                          data-testid="quick-add-paid-by-select"
                          value={selectedPaidByName}
                          onChange={(e) => {
                            if (e.target.value === MANAGE_NAMES_SENTINEL) {
                              e.target.value = selectedPaidByName;
                              setManageNamesTrigger('paidBy');
                              setManageNamesTab('people');
                              setManageNamesOpen(true);
                              return;
                            }
                            setSelectedPaidByName(e.target.value);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                        >
                          {paidByOptions.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                          <option value={MANAGE_NAMES_SENTINEL}>
                            {isHi ? '+ नाम जोड़ें / बदलें...' : '+ Add / Edit Name...'}
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          {getTranslation(lang, 'boughtFor')}
                        </label>
                        <select
                          data-testid="quick-add-bought-for-select"
                          value={selectedBoughtForName}
                          onChange={(e) => {
                            if (e.target.value === MANAGE_NAMES_SENTINEL) {
                              e.target.value = selectedBoughtForName;
                              setManageNamesTrigger('boughtFor');
                              setManageNamesTab('people');
                              setManageNamesOpen(true);
                              return;
                            }
                            setSelectedBoughtForName(e.target.value);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                        >
                          {boughtForOptions.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                          <option value={MANAGE_NAMES_SENTINEL}>
                            {isHi ? '+ नाम जोड़ें / बदलें...' : '+ Add / Edit Name...'}
                          </option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Date Picker */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                <button
                  type="button"
                  onClick={() => setDatePreset('TODAY')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                    datePreset === 'TODAY'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {isHi ? 'आज' : 'Today'}
                </button>
                <button
                  type="button"
                  onClick={() => setDatePreset('YESTERDAY')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                    datePreset === 'YESTERDAY'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {isHi ? 'कल' : 'Yesterday'}
                </button>
                <input
                  type="date"
                  value={customDateStr}
                  onChange={(e) => {
                    setCustomDateStr(e.target.value);
                    setDatePreset('CUSTOM');
                  }}
                  aria-label="Transaction Date"
                  className="px-2 py-1 rounded-lg text-xs font-bold border border-slate-200 bg-white text-slate-700"
                />
              </div>
            </div>
          )}

          {formError && (
            <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}

          {editingTransaction && onDeleteTransaction && (
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                data-testid="modal-delete-entry-btn"
                onClick={() => setShowDeleteConfirm(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Entry / एंट्री हटाएं</span>
              </button>
            </div>
          )}
        </form>

        {/* Sticky Bottom Save Action Bar */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-slate-100 bg-white flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {getTranslation(lang, 'cancel')}
          </button>
          <button
            type="submit"
            form="manual-entry-form"
            data-testid="quick-add-save-btn"
            className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>
              {editingTransaction
                ? getTranslation(lang, 'saveChanges')
                : getTranslation(lang, 'save')}
              {grandTotalAmount > 0 ? ` (${formatIndianCurrency(grandTotalAmount)})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* 2-Step Delete Confirmation Modal */}
      {showDeleteConfirm && editingTransaction && onDeleteTransaction && (
        <div
          data-testid="delete-confirm-modal"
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
                  {editingTransaction.itemName ||
                    editingTransaction.vendor ||
                    editingTransaction.note ||
                    'Entry'}{' '}
                  · {formatIndianCurrency(editingTransaction.amount)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                data-testid="delete-confirm-cancel"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="delete-confirm-yes"
                onClick={() => {
                  const idToDelete = editingTransaction.id;
                  setShowDeleteConfirm(false);
                  onDeleteTransaction(idToDelete);
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <ManageMemberNamesModal
        isOpen={manageNamesOpen}
        initialTab={manageNamesTab}
        lang={lang}
        memberProfiles={effectiveProfiles}
        boughtForExtras={effectiveBoughtForExtras}
        defaultPaidByMemberId={effectiveDefaultPaidById}
        onClose={() => setManageNamesOpen(false)}
        onChangeDefaultPaidByMemberId={(id) => {
          if (onChangeDefaultPaidByMemberId) {
            onChangeDefaultPaidByMemberId(id);
          } else {
            const savedId = saveDefaultPaidByMemberId(id, { markDirty: true });
            setLocalDefaultPaidById(savedId);
          }
          if (!editingTransaction) {
            const match = effectiveProfiles.find((p) => p.id === id);
            if (match) setSelectedPaidByName(match.name);
          }
        }}
        onChangeProfiles={(next, meta) => {
          if (onChangeMemberProfiles) {
            onChangeMemberProfiles(next);
          } else {
            const saved = saveMemberProfiles(next);
            setLocalMemberProfiles(saved);
          }
          if (meta?.addedName) {
            if (manageNamesTrigger === 'paidBy') {
              setSelectedPaidByName(meta.addedName);
            } else {
              setSelectedBoughtForName(meta.addedName);
            }
          }
          if (meta?.deletedName && !editingTransaction) {
            if (selectedPaidByName === meta.deletedName) {
              setSelectedPaidByName(next[0]?.name || 'Self (You)');
            }
            if (selectedBoughtForName === meta.deletedName) {
              setSelectedBoughtForName(effectiveBoughtForExtras[0] || next[0]?.name || 'Entire Household');
            }
          }
        }}
        onChangeExtras={(next, meta) => {
          if (onChangeBoughtForExtras) {
            onChangeBoughtForExtras(next);
          } else {
            const saved = saveBoughtForExtras(next);
            setLocalBoughtForExtras(saved);
          }
          if (meta?.addedName) {
            setSelectedBoughtForName(meta.addedName);
          }
          if (meta?.deletedName && !editingTransaction && selectedBoughtForName === meta.deletedName) {
            setSelectedBoughtForName(next[0] || effectiveProfiles[0]?.name || 'Entire Household');
          }
        }}
      />
    </div>
  );
};
