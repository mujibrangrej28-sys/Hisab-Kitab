import React, { useState, useRef, useMemo } from 'react';
import {
  Transaction,
  Wallet,
  Category,
  Member,
  Language,
  ItemUnit,
  ItemizedLineItem,
} from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { parseBankSms } from '../utils/nlpParser';
import {
  UNIT_OPTIONS,
  formatUnitShort,
  parseLocalHisabText,
  getItemAndShopSuggestions,
  findPreviousItemRate,
  calculateRateFromPrice,
  calculatePriceFromRate,
  getRateColumnLabel,
} from '../utils/localHisabAI';
import { startVoiceRecognition } from '../utils/voiceInput';
import { evaluateMathExpression, hasMathOperators } from '../utils/mathEval';
import { ImageCompressor } from '../utils/imageCompressor';
import {
  Plus,
  Minus,
  HandCoins,
  Camera,
  Mic,
  MicOff,
  Edit2,
  Trash2,
  Check,
  X,
  Banknote,
  Smartphone,
  Search,
  Calendar,
  FileImage,
  MessageCircle,
  CheckCircle2,
  Pencil,
  MessageSquareText,
  Store,
  Package,
  BarChart3,
} from 'lucide-react';

interface SimpleModeViewProps {
  activeSubTab: 'HOME' | 'UDHAAR';
  onChangeSubTab: (tab: 'HOME' | 'UDHAAR') => void;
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
  onUpdateWalletBalance: (walletId: string, newBalance: number) => void;
  onOpenOcrScanner?: () => void;
  onOpenVoiceOverlay?: () => void;
  onOpenReport?: () => void;
}

type SimpleFormType = 'INCOME' | 'EXPENSE' | 'UDHAAR';
type DatePreset = 'TODAY' | 'YESTERDAY' | 'CUSTOM';
type ListDateFilter = 'ALL' | 'TODAY' | 'MONTH';

export const SimpleModeView: React.FC<SimpleModeViewProps> = ({
  activeSubTab,
  onChangeSubTab,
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
  onUpdateWalletBalance,
  onOpenOcrScanner,
  onOpenVoiceOverlay,
  onOpenReport,
}) => {
  const isHi = lang === 'hi';

  // Inline Cash / Bank Balance Editing
  const [editingWalletType, setEditingWalletType] = useState<'CASH' | 'BANK' | null>(null);
  const [walletBalanceInput, setWalletBalanceInput] = useState('');

  // Form & Structured Itemized Entry States
  const [activeForm, setActiveForm] = useState<SimpleFormType | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Current Item Row Being Entered
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState<string>('1');
  const [unit, setUnit] = useState<ItemUnit>('kg');
  const [rateExpr, setRateExpr] = useState<string>('');
  const [amountExpr, setAmountExpr] = useState('');

  // Multi-Item Cart List ("+ और सामान जोड़ें")
  const [addedItems, setAddedItems] = useState<ItemizedLineItem[]>([]);

  // Shop / Vendor & Udhaar Person Fields
  const [shopName, setShopName] = useState('');
  const [note, setNote] = useState('');
  const [personName, setPersonName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI'>('CASH');
  const [udhaarDirection, setUdhaarDirection] = useState<'UDHAAR_GIVEN' | 'UDHAAR_TAKEN'>(
    'UDHAAR_GIVEN'
  );
  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [customDateStr, setCustomDateStr] = useState(() =>
    new Date().toISOString().split('T')[0]
  );

  // Bill Photo Attachment & Viewer State + Full Entry Details Modal
  const [attachedReceiptPath, setAttachedReceiptPath] = useState<string | undefined>(undefined);
  const [attachedReceiptPreviewUrl, setAttachedReceiptPreviewUrl] = useState<string | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [isFormPhotoZoomOpen, setIsFormPhotoZoomOpen] = useState(false);
  const [viewingReceiptTx, setViewingReceiptTx] = useState<Transaction | null>(null);
  const [selectedDetailTx, setSelectedDetailTx] = useState<Transaction | null>(null);

  // SMS Quick Paste Drawer inside Simple Mode
  const [isSmsPasteOpen, setIsSmsPasteOpen] = useState(false);
  const [smsText, setSmsText] = useState('');

  // Search & Date Filter for Recent Entries
  const [searchQuery, setSearchQuery] = useState('');
  const [listDateFilter, setListDateFilter] = useState<ListDateFilter>('ALL');

  // Voice & Edit Delete Confirmation
  const [isListening, setIsListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [showEditDeleteConfirm, setShowEditDeleteConfirm] = useState(false);

  const itemInputRef = useRef<HTMLInputElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const entryFormRef = useRef<HTMLFormElement>(null);
  const formCameraInputRef = useRef<HTMLInputElement>(null);
  const formGalleryInputRef = useRef<HTMLInputElement>(null);
  const stopVoiceRef = useRef<(() => void) | null>(null);

  // Auto-complete suggestions from history + defaults
  const { itemSuggestions, shopSuggestions } = useMemo(
    () => getItemAndShopSuggestions(transactions, lang),
    [transactions, lang]
  );

  // Smart Previous Rate Memory (पिछला भाव)
  const prevItemRateHint = useMemo(
    () => findPreviousItemRate(itemName, transactions),
    [itemName, transactions]
  );

  // Wallets breakdown: Cash vs Bank/UPI
  const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
  const onlineWallets = wallets.filter((w) => w.type !== 'CASH');
  const primaryOnlineWallet = onlineWallets[0] || cashWallet;

  const cashBalance = wallets
    .filter((w) => w.type === 'CASH')
    .reduce((sum, w) => sum + w.initialBalance, 0);
  const onlineBalance = wallets
    .filter((w) => w.type !== 'CASH')
    .reduce((sum, w) => sum + w.initialBalance, 0);

  // Income, Expense & Pending Udhaar calculations
  const totalIncome = transactions
    .filter((tx) => tx.type === 'INCOME')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalExpense = transactions
    .filter((tx) => tx.type === 'EXPENSE')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const pendingUdhaarToReceive = transactions
    .filter((tx) => tx.type === 'UDHAAR_GIVEN' && !tx.isSettled)
    .reduce((sum, tx) => sum + tx.amount, 0);

  const pendingUdhaarToPay = transactions
    .filter((tx) => tx.type === 'UDHAAR_TAKEN' && !tx.isSettled)
    .reduce((sum, tx) => sum + tx.amount, 0);

  // Live Evaluated Amount for Current Item + Added Multi-Items Total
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

  const handleQtyChange = (val: string) => {
    setQuantity(val);
    const q = parseFloat(val);
    const r = parseFloat(rateExpr);
    if (!isNaN(q) && q > 0) {
      if (!isNaN(r) && r > 0) {
        setAmountExpr(String(calculatePriceFromRate(r, q, unit)));
      } else {
        const currAmt = evaluateMathExpression(amountExpr);
        if (currAmt && currAmt > 0) {
          setRateExpr(String(calculateRateFromPrice(currAmt, q, unit)));
        }
      }
    }
  };

  const handleRateChange = (val: string) => {
    setRateExpr(val);
    const r = parseFloat(val);
    const q = parseFloat(quantity) || 1;
    if (!isNaN(r) && r > 0 && q > 0) {
      setAmountExpr(String(calculatePriceFromRate(r, q, unit)));
    }
  };

  const handleAmountChange = (val: string) => {
    setAmountExpr(val);
    const evaluated = evaluateMathExpression(val);
    const q = parseFloat(quantity);
    if (evaluated !== null && evaluated > 0 && !isNaN(q) && q > 0) {
      setRateExpr(String(calculateRateFromPrice(evaluated, q, unit)));
    }
  };

  // Apply 100% Offline Hinglish NLP when user speaks or types a full sentence into Item Name / Note
  const applySmartNlpFromSentence = (sentence: string) => {
    const parsed = parseLocalHisabText(sentence);
    if (parsed.itemName) {
      setItemName(parsed.itemName);
    }
    if (parsed.quantity && parsed.quantity > 0) {
      setQuantity(String(parsed.quantity));
    }
    if (parsed.unit) {
      setUnit(parsed.unit);
    }
    if (parsed.rate && parsed.rate > 0) {
      setRateExpr(String(parsed.rate));
    }
    if (parsed.amount && parsed.amount > 0) {
      setAmountExpr(String(parsed.amount));
    }
    if (parsed.shopName) {
      setShopName(parsed.shopName);
    }
    if (parsed.vendor && activeForm === 'UDHAAR') {
      setPersonName(parsed.vendor);
    }
    if (parsed.paymentMode) {
      setPaymentMode(parsed.paymentMode);
    }
  };

  // "+ और सामान जोड़ें (Add More Items)" handler
  const handleAddMoreItemToBill = () => {
    const currAmt =
      evaluatedCurrentAmount !== null
        ? evaluatedCurrentAmount
        : parseFloat(amountExpr) || 0;
    if (currAmt <= 0) return;

    const q = parseFloat(quantity) || 1;
    const r = parseFloat(rateExpr) || Number((currAmt / q).toFixed(2));
    const cleanName =
      itemName.trim() ||
      note.trim() ||
      (isHi ? `सामान ${addedItems.length + 1}` : `Item ${addedItems.length + 1}`);

    const newItem: ItemizedLineItem = {
      id: `item-${Date.now()}-${addedItems.length + 1}`,
      itemName: cleanName,
      quantity: q,
      unit,
      rate: r,
      amount: currAmt,
    };

    setAddedItems((prev) => [...prev, newItem]);
    // Reset current item row for the next item under the same shop bill
    setItemName('');
    setQuantity('1');
    setRateExpr('');
    setAmountExpr('');
    itemInputRef.current?.focus();
  };

  const handleRemoveAddedItem = (id: string) => {
    setAddedItems((prev) => prev.filter((it) => it.id !== id));
  };

  const openEntryBox = (type: SimpleFormType) => {
    setEditingTx(null);
    setActiveForm(type);
    setItemName('');
    setQuantity('1');
    setUnit('kg');
    setRateExpr('');
    setAmountExpr('');
    setAddedItems([]);
    setShopName('');
    setNote('');
    setPersonName('');
    setPhoneNumber('');
    setPaymentMode('CASH');
    setUdhaarDirection('UDHAAR_GIVEN');
    setDatePreset('TODAY');
    setCustomDateStr(new Date().toISOString().split('T')[0]);
    setAttachedReceiptPath(undefined);
    setAttachedReceiptPreviewUrl(null);
    setVoiceHint(null);
    setShowEditDeleteConfirm(false);
    setTimeout(() => {
      entryFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const openEditBox = (tx: Transaction) => {
    setShowEditDeleteConfirm(false);
    setEditingTx(tx);
    if (tx.type === 'INCOME') {
      setActiveForm('INCOME');
    } else if (tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN') {
      setActiveForm('UDHAAR');
      setUdhaarDirection(tx.type);
    } else {
      setActiveForm('EXPENSE');
    }

    if (tx.items && tx.items.length > 1) {
      const last = tx.items[tx.items.length - 1];
      setAddedItems(tx.items.slice(0, -1));
      setItemName(last.itemName);
      setQuantity(String(last.quantity || 1));
      setUnit(last.unit || 'kg');
      setRateExpr(String(last.rate || last.amount));
      setAmountExpr(String(last.amount));
    } else {
      setAddedItems([]);
      setItemName(tx.itemName || tx.vendor || '');
      setQuantity(String(tx.quantity || 1));
      setUnit(tx.unit || 'kg');
      setRateExpr(tx.rate ? String(tx.rate) : String(tx.amount));
      setAmountExpr(String(tx.amount));
    }

    setShopName(tx.shopName || '');
    setPersonName(tx.vendor || '');
    setPhoneNumber(tx.counterpartyPhone || '');
    setNote(tx.note || tx.vendor || '');

    const txWallet = wallets.find((w) => w.id === tx.walletId);
    setPaymentMode(txWallet && txWallet.type !== 'CASH' ? 'UPI' : 'CASH');
    setDatePreset('CUSTOM');
    setCustomDateStr(new Date(tx.timestamp).toISOString().split('T')[0]);
    setAttachedReceiptPath(tx.receiptImagePath);
    if (tx.receiptImagePath) {
      const rec = ImageCompressor.getReceiptRecord(tx.receiptImagePath);
      setAttachedReceiptPreviewUrl(rec?.dataUrl || null);
    } else {
      setAttachedReceiptPreviewUrl(null);
    }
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
    setAddedItems([]);
    setVoiceHint(null);
    setShowEditDeleteConfirm(false);
  };

  // Handle Inline Wallet Balance Edit Save
  const handleSaveWalletBalance = (e: React.FormEvent) => {
    e.preventDefault();
    const evaluated = evaluateMathExpression(walletBalanceInput);
    const val = evaluated !== null ? evaluated : parseFloat(walletBalanceInput) || 0;

    if (editingWalletType === 'CASH' && cashWallet) {
      onUpdateWalletBalance(cashWallet.id, val);
    } else if (editingWalletType === 'BANK' && primaryOnlineWallet) {
      const otherOnlineSum = onlineWallets
        .slice(1)
        .reduce((sum, w) => sum + w.initialBalance, 0);
      onUpdateWalletBalance(primaryOnlineWallet.id, val - otherOnlineSum);
    }
    setEditingWalletType(null);
    setWalletBalanceInput('');
  };

  // Handle Mini Calculator Button Tap (+, -, ×, =)
  const handleCalcOperatorTap = (op: '+' | '-' | '×' | '=') => {
    if (op === '=') {
      if (evaluatedCurrentAmount !== null && evaluatedCurrentAmount > 0) {
        setAmountExpr(String(evaluatedCurrentAmount));
      }
      return;
    }
    setAmountExpr((prev) => {
      const clean = prev.trim();
      if (!clean) return '';
      if (/[+\-×*/]$/.test(clean)) {
        return clean.slice(0, -1) + op;
      }
      return clean + op;
    });
    amountInputRef.current?.focus();
  };

  // Handle Photo Attachment inside Entry Form (Camera or Gallery)
  const handleFormPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Immediately reset input value so selecting the same gallery image twice always triggers onChange
    e.target.value = '';
    if (!file) return;

    setIsCompressingPhoto(true);
    try {
      const compressed = await ImageCompressor.compressImageFile(file, 960, 0.78);
      setAttachedReceiptPath(compressed.receiptPath);
      setAttachedReceiptPreviewUrl(compressed.record.dataUrl);
    } catch (err) {
      console.error('Bill compression error:', err);
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  // Handle Bank SMS Paste in Simple Mode
  const handleParseSmsPaste = (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsText.trim()) return;
    const parsedSms = parseBankSms(smsText);
    const fallbackHinglish = parseLocalHisabText(smsText);

    const extractedAmount = parsedSms.amount || fallbackHinglish.amount || 0;
    const extractedType = parsedSms.isBankSms ? parsedSms.type : fallbackHinglish.type;
    const extractedVendor =
      parsedSms.vendor ||
      fallbackHinglish.itemName ||
      fallbackHinglish.vendor ||
      (isHi ? 'बैंक SMS एंट्री' : 'Bank SMS Entry');

    setIsSmsPasteOpen(false);
    setSmsText('');
    openEntryBox(extractedType === 'INCOME' ? 'INCOME' : 'EXPENSE');
    if (extractedAmount > 0) {
      setAmountExpr(String(extractedAmount));
    }
    setItemName(extractedVendor);
    setShopName(parsedSms.bankName || fallbackHinglish.shopName || '');
    setNote(extractedVendor);
    setPaymentMode('UPI');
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
      language: isHi ? 'hi-IN' : 'en-IN',
      onStart: () => setIsListening(true),
      onPartialResult: (partial) => {
        setItemName(partial);
      },
      onError: (err) => {
        setIsListening(false);
        setVoiceHint(err);
      },
      onEnd: () => setIsListening(false),
      onFallbackToKeyboard: () => {
        setIsListening(false);
        setVoiceHint(
          isHi
            ? 'नीचे बॉक्स में बोलकर या लिखकर दर्ज करें (जैसे: शर्मा दुकान से 20 किलो शक्कर 880 में)'
            : 'Use your keyboard mic (🎤) or type e.g. "Sharma dukan se 20 kilo shakkar 880 me"'
        );
        setTimeout(() => {
          itemInputRef.current?.focus();
        }, 80);
      },
      onResult: (transcript) => {
        setNote(transcript);
        applySmartNlpFromSentence(transcript);
      },
    });
    stopVoiceRef.current = stopFn;
  };

  const resolveSelectedTimestamp = (): number => {
    const now = new Date();
    if (datePreset === 'TODAY') {
      return Date.now();
    }
    if (datePreset === 'YESTERDAY') {
      return Date.now() - 86400000;
    }
    if (customDateStr) {
      const parsed = new Date(`${customDateStr}T12:00:00`);
      if (!isNaN(parsed.getTime())) {
        return parsed.getTime();
      }
    }
    return now.getTime();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeForm) return;

    const currentAmt =
      evaluatedCurrentAmount !== null
        ? evaluatedCurrentAmount
        : parseFloat(amountExpr) || 0;

    // Combine addedItems + current item row if currentAmt > 0
    const finalItems: ItemizedLineItem[] = [...addedItems];
    if (currentAmt > 0 && activeForm !== 'UDHAAR') {
      const q = parseFloat(quantity) || 1;
      const r = parseFloat(rateExpr) || Number((currentAmt / q).toFixed(2));
      const cleanItem =
        itemName.trim() ||
        note.trim() ||
        (activeForm === 'INCOME'
          ? isHi
            ? 'पैसा आया'
            : 'Income'
          : isHi
          ? 'सामान'
          : 'Item');

      finalItems.push({
        id: `item-${Date.now()}-${finalItems.length + 1}`,
        itemName: cleanItem,
        quantity: q,
        unit,
        rate: r,
        amount: currentAmt,
      });
    }

    const numericAmount =
      finalItems.length > 0
        ? finalItems.reduce((s, it) => s + it.amount, 0)
        : currentAmt;

    if (!numericAmount || numericAmount <= 0) return;

    const selectedWalletId =
      paymentMode === 'UPI'
        ? primaryOnlineWallet?.id || 'w-upi'
        : cashWallet?.id || 'w-cash';

    const generalCategory =
      categories.find((c) => c.name.toLowerCase().includes('general')) ||
      categories[0];
    const udhaarCategory =
      categories.find((c) => c.type === 'UDHAAR') || generalCategory;

    const finalType: Transaction['type'] =
      activeForm === 'INCOME'
        ? 'INCOME'
        : activeForm === 'UDHAAR'
        ? udhaarDirection
        : 'EXPENSE';

    const firstItem = finalItems[0];
    const cleanShop = shopName.trim();

    const cleanVendor =
      activeForm === 'UDHAAR'
        ? personName.trim() || note.trim() || (isHi ? 'उधार खाता' : 'Udhaar Entry')
        : finalItems.length > 1
        ? `${firstItem.itemName} +${finalItems.length - 1}`
        : firstItem?.itemName ||
          itemName.trim() ||
          cleanShop ||
          note.trim() ||
          (finalType === 'INCOME'
            ? isHi
              ? 'पैसा आया'
              : 'Money In'
            : isHi
            ? 'पैसा गया'
            : 'Money Out');

    const itemizedSummary =
      finalItems.length > 0
        ? finalItems
            .map(
              (it) =>
                `${it.itemName}: ${it.quantity} ${formatUnitShort(it.unit, lang)} × ₹${it.rate} = ₹${it.amount}`
            )
            .join(' | ')
        : '';

    const cleanNote =
      note.trim() ||
      (cleanShop && itemizedSummary
        ? `${cleanShop} — ${itemizedSummary}`
        : itemizedSummary || cleanVendor);

    const timestamp = resolveSelectedTimestamp();
    const selfMember = members.find((m) => m.isSelf) || members[0];

    const txPayload: Transaction = {
      id: editingTx?.id || `tx-simple-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: numericAmount,
      type: finalType,
      categoryId:
        editingTx?.categoryId ||
        (activeForm === 'UDHAAR' ? udhaarCategory?.id : generalCategory?.id) ||
        'c-general',
      walletId: selectedWalletId,
      paidByMemberId: editingTx?.paidByMemberId || selfMember?.id,
      vendor: cleanVendor,
      shopName: cleanShop || undefined,
      itemName: firstItem?.itemName || itemName.trim() || undefined,
      quantity: firstItem?.quantity,
      unit: firstItem?.unit,
      rate: firstItem?.rate,
      items: finalItems.length > 0 ? finalItems : undefined,
      counterpartyPhone: phoneNumber.trim() || undefined,
      note: cleanNote,
      receiptImagePath: attachedReceiptPath,
      timestamp,
      isVoiceLogged: editingTx?.isVoiceLogged || false,
      isSmsParsed: editingTx?.isSmsParsed || false,
      isSettled:
        finalType === 'UDHAAR_GIVEN' || finalType === 'UDHAAR_TAKEN'
          ? editingTx?.isSettled ?? false
          : undefined,
      createdAt: editingTx?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    if (editingTx) {
      onUpdateTransaction(txPayload);
    } else {
      onSaveTransaction(txPayload);
    }

    closeForm();
  };

  // Filtered Recent Transactions (Search across itemName, shopName, items, vendor, note + Date Filter)
  const filteredTransactions = useMemo(() => {
    const now = new Date();
    return transactions.filter((tx) => {
      if (listDateFilter === 'TODAY') {
        const d = new Date(tx.timestamp);
        if (
          d.getDate() !== now.getDate() ||
          d.getMonth() !== now.getMonth() ||
          d.getFullYear() !== now.getFullYear()
        ) {
          return false;
        }
      } else if (listDateFilter === 'MONTH') {
        const d = new Date(tx.timestamp);
        if (d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear()) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchVendor = (tx.vendor || '').toLowerCase().includes(q);
        const matchShop = (tx.shopName || '').toLowerCase().includes(q);
        const matchItem = (tx.itemName || '').toLowerCase().includes(q);
        const matchItemsArray = (tx.items || []).some((it) =>
          it.itemName.toLowerCase().includes(q)
        );
        const matchNote = (tx.note || '').toLowerCase().includes(q);
        const matchAmt = String(tx.amount).includes(q);
        return (
          matchVendor ||
          matchShop ||
          matchItem ||
          matchItemsArray ||
          matchNote ||
          matchAmt
        );
      }

      return true;
    });
  }, [transactions, listDateFilter, searchQuery]);

  // Udhaar Transactions for Tab 2 (🤝 उधार खाता)
  const udhaarTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) => tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN'
      ),
    [transactions]
  );

  const buildWhatsAppReminderUrl = (tx: Transaction) => {
    const person = tx.vendor || (isHi ? 'मित्र' : 'Friend');
    const amtStr = formatIndianCurrency(tx.amount);
    const msg = isHi
      ? `नमस्ते ${person} जी, हिसाब किताब से विनम्र याद दिलाना: ${amtStr} का उधार हिसाब बाकी है। कृपया सुविधा अनुसार चेक कर लें। धन्यवाद! 🙏`
      : `Hello ${person}, gentle reminder from Hisab Kitab: pending balance of ${amtStr} is due. Kindly check at your convenience. Thank you! 🙏`;
    const cleanPhone = (tx.counterpartyPhone || '').replace(/\D/g, '');
    const phoneParam =
      cleanPhone.length === 10
        ? `91${cleanPhone}`
        : cleanPhone.length > 10
        ? cleanPhone
        : '';
    return phoneParam
      ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-3 pb-28">
      {/* Two separate hidden file inputs: Camera (with capture="environment") vs Gallery (without capture) */}
      <input
        ref={formCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFormPhotoFile}
        className="hidden"
      />
      <input
        ref={formGalleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFormPhotoFile}
        className="hidden"
      />

      {activeSubTab === 'UDHAAR' ? (
        /* =====================================================================
           SIMPLE MODE TAB 2: 🤝 उधार खाता (Udhaar Khata)
           ===================================================================== */
        <div className="space-y-4">
          {/* Udhaar Summary Card */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>🤝</span>
                <span>{isHi ? 'उधार खाता' : 'Udhaar Khata'}</span>
              </h2>
              <button
                type="button"
                onClick={() => openEntryBox('UDHAAR')}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{isHi ? 'नया उधार लिखें' : 'Add Udhaar'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-rose-50/80 border border-rose-200 rounded-2xl p-3.5 text-center">
                <p className="text-[11px] font-bold text-rose-800">
                  {isHi ? 'आपको लेने हैं' : 'To Receive'}
                </p>
                <p className="text-xl font-black text-rose-700 mt-1 font-mono tabular-nums">
                  {formatIndianCurrency(pendingUdhaarToReceive)}
                </p>
              </div>
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3.5 text-center">
                <p className="text-[11px] font-bold text-emerald-800">
                  {isHi ? 'आपको देने हैं' : 'To Pay'}
                </p>
                <p className="text-xl font-black text-emerald-700 mt-1 font-mono tabular-nums">
                  {formatIndianCurrency(pendingUdhaarToPay)}
                </p>
              </div>
            </div>
          </div>

          {activeForm && renderEntryForm()}

          {/* Person-wise Udhaar List */}
          <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-3 px-1">
              <h3 className="text-sm font-black text-slate-900">
                {isHi ? 'उधार की सूची' : 'Udhaar Records'}
              </h3>
              <span className="text-xs font-bold text-slate-400">
                {udhaarTransactions.length} {isHi ? 'हिसाब' : 'entries'}
              </span>
            </div>

            {udhaarTransactions.length === 0 ? (
              <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <p className="text-sm font-bold text-slate-600">
                  {isHi ? 'अभी कोई उधार बाकी नहीं है' : 'No Udhaar entries yet'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {isHi
                    ? 'ऊपर "नया उधार लिखें" बटन दबाकर उधार दर्ज करें'
                    : 'Tap "Add Udhaar" above to record money lent or borrowed'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {udhaarTransactions.map((tx) => {
                  const isGiven = tx.type === 'UDHAAR_GIVEN';
                  return (
                    <div
                      key={tx.id}
                      className={`py-3.5 px-1 flex flex-col gap-2.5 ${
                        tx.isSettled ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                tx.isSettled
                                  ? 'bg-slate-400'
                                  : isGiven
                                  ? 'bg-rose-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                            <span className="text-sm font-black text-slate-900 truncate">
                              {tx.vendor || (isHi ? 'व्यक्ति' : 'Person')}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                tx.isSettled
                                  ? 'bg-slate-200 text-slate-700'
                                  : isGiven
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {tx.isSettled
                                ? isHi
                                  ? 'चुकता हो गया'
                                  : 'Settled'
                                : isGiven
                                ? isHi
                                  ? 'लेना बाकी'
                                  : 'To Receive'
                                : isHi
                                ? 'देना बाकी'
                                : 'To Pay'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 pl-4 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>
                              {new Date(tx.timestamp).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                              })}
                            </span>
                            {tx.note && tx.note !== tx.vendor && (
                              <>
                                <span>•</span>
                                <span>{tx.note}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <span
                          className={`text-base font-black font-mono tabular-nums shrink-0 ${
                            tx.isSettled
                              ? 'text-slate-400 line-through'
                              : isGiven
                              ? 'text-rose-600'
                              : 'text-emerald-600'
                          }`}
                        >
                          {formatIndianCurrency(tx.amount)}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pl-4">
                        {!tx.isSettled && (
                          <a
                            href={buildWhatsAppReminderUrl(tx)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{isHi ? 'WhatsApp याद दिलाएं' : 'WhatsApp Reminder'}</span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTransaction({
                              ...tx,
                              isSettled: !tx.isSettled,
                              updatedAt: Date.now(),
                            })
                          }
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1 transition-colors cursor-pointer ${
                            tx.isSettled
                              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {tx.isSettled
                              ? isHi
                                ? 'वापस खोलें'
                                : 'Reopen'
                              : isHi
                              ? 'चुकता करें'
                              : 'Settle / Mark Paid'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditBox(tx)}
                          aria-label="Edit Udhaar"
                          className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* =====================================================================
           SIMPLE MODE TAB 1: 🏠 हिसाब (Home)
           ===================================================================== */
        <>
          {/* 1. Balance Card (Total, Cash/Bank Editable Pills, Income/Expense, Udhaar Strip) */}
          <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs space-y-2.5">
            <div className="text-center pb-2.5 border-b border-slate-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {isHi ? 'कुल बैलेंस' : 'Total Balance'}
              </p>
              <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-0.5 tracking-tight font-mono tabular-nums">
                {formatIndianCurrency(totalBalance)}
              </p>

              {/* Cash vs Bank/UPI Interactive Edit Pills */}
              <div className="grid grid-cols-2 gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingWalletType('CASH');
                    setWalletBalanceInput(String(cashBalance));
                  }}
                  aria-label="Edit Cash Balance"
                  className="flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-emerald-50/60 border border-slate-200 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-500 block">
                      💵 {isHi ? 'नकद' : 'Cash'}
                    </span>
                    <span className="text-xs font-black font-mono tabular-nums text-slate-900">
                      {formatIndianCurrency(cashBalance)}
                    </span>
                  </div>
                  <Pencil className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingWalletType('BANK');
                    setWalletBalanceInput(String(onlineBalance));
                  }}
                  aria-label="Edit Bank UPI Balance"
                  className="flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-500 block">
                      📱 {isHi ? 'बैंक / UPI' : 'Bank / UPI'}
                    </span>
                    <span className="text-xs font-black font-mono tabular-nums text-slate-900">
                      {formatIndianCurrency(onlineBalance)}
                    </span>
                  </div>
                  <Pencil className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                </button>
              </div>

              {editingWalletType && (
                <form
                  onSubmit={handleSaveWalletBalance}
                  className="mt-2.5 p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200 flex items-center gap-2 text-left"
                >
                  <div className="flex-1 min-w-0">
                    <label className="block text-[10px] font-bold text-emerald-950 mb-1">
                      {editingWalletType === 'CASH'
                        ? isHi
                          ? '💵 नया नकद बैलेंस सेट करें (₹)'
                          : '💵 Set Current Cash Balance (₹)'
                        : isHi
                        ? '📱 नया बैंक / UPI बैलेंस सेट करें (₹)'
                        : '📱 Set Current Bank / UPI Balance (₹)'}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={walletBalanceInput}
                      onChange={(e) => setWalletBalanceInput(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-1.5 text-sm font-black font-mono rounded-xl border border-emerald-300 bg-white text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 mt-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                  >
                    {isHi ? 'सेव' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingWalletType(null)}
                    className="p-2 mt-4 rounded-xl bg-white text-slate-500 hover:text-slate-800 border border-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>

            {/* Income & Expense Row */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-emerald-50/80 border border-emerald-100 rounded-2xl py-2 px-3 text-center">
                <p className="text-[11px] font-bold text-emerald-800">
                  {isHi ? 'कुल आया' : 'Money In'}
                </p>
                <p className="text-base sm:text-lg font-black text-emerald-700 mt-0.5 font-mono tabular-nums">
                  {formatIndianCurrency(totalIncome)}
                </p>
              </div>
              <div className="bg-rose-50/80 border border-rose-100 rounded-2xl py-2 px-3 text-center">
                <p className="text-[11px] font-bold text-rose-800">
                  {isHi ? 'कुल गया' : 'Money Out'}
                </p>
                <p className="text-base sm:text-lg font-black text-rose-700 mt-0.5 font-mono tabular-nums">
                  {formatIndianCurrency(totalExpense)}
                </p>
              </div>
            </div>

            {/* Single-line Non-Wrapping Strip: 🤝 उधार बाकी: लेना ₹0 | देना ₹0 */}
            <button
              type="button"
              onClick={() => onChangeSubTab('UDHAAR')}
              className="w-full py-2 px-3 rounded-2xl bg-amber-50/90 hover:bg-amber-100/80 border border-amber-200/90 flex items-center justify-between whitespace-nowrap text-xs font-bold text-amber-950 transition-colors cursor-pointer gap-2"
            >
              <span className="flex items-center gap-1 shrink-0">
                <span>🤝</span>
                <span>{isHi ? 'उधार बाकी:' : 'Pending Udhaar:'}</span>
              </span>
              <span className="font-mono font-black tabular-nums whitespace-nowrap">
                {isHi ? 'लेना' : 'Receive'} {formatIndianCurrency(pendingUdhaarToReceive)}{' '}
                <span className="text-amber-400 mx-0.5">|</span> {isHi ? 'देना' : 'Pay'}{' '}
                {formatIndianCurrency(pendingUdhaarToPay)}
              </span>
            </button>
          </div>

          {/* 2. Clean 2x2 Action Buttons Grid */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openEntryBox('INCOME')}
              className={`flex flex-col items-center justify-center py-3 px-3 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 cursor-pointer ${
                activeForm === 'INCOME'
                  ? 'bg-emerald-700 text-white border-emerald-900 ring-2 ring-emerald-300'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
              }`}
            >
              <Plus className="w-5 h-5 mb-0.5 stroke-[2.8]" />
              <span className="text-xs sm:text-sm font-black whitespace-nowrap">
                {isHi ? 'पैसा आया' : 'Money In'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openEntryBox('EXPENSE')}
              className={`flex flex-col items-center justify-center py-3 px-3 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 cursor-pointer ${
                activeForm === 'EXPENSE'
                  ? 'bg-rose-700 text-white border-rose-900 ring-2 ring-rose-300'
                  : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700'
              }`}
            >
              <Minus className="w-5 h-5 mb-0.5 stroke-[2.8]" />
              <span className="text-xs sm:text-sm font-black whitespace-nowrap">
                {isHi ? 'पैसा गया' : 'Money Out'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openEntryBox('UDHAAR')}
              className={`flex flex-col items-center justify-center py-3 px-3 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 cursor-pointer ${
                activeForm === 'UDHAAR'
                  ? 'bg-amber-600 text-white border-amber-800 ring-2 ring-amber-300'
                  : 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600'
              }`}
            >
              <HandCoins className="w-5 h-5 mb-0.5 stroke-[2.3]" />
              <span className="text-xs sm:text-sm font-black whitespace-nowrap">
                {isHi ? 'उधार लिखें' : 'Udhaar / Credit'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenOcrScanner) {
                  onOpenOcrScanner();
                } else {
                  openEntryBox('EXPENSE');
                }
              }}
              className="flex flex-col items-center justify-center py-3 px-3 rounded-2xl font-bold shadow-xs transition-all active:scale-95 border-2 bg-teal-600 hover:bg-teal-700 text-white border-teal-700 cursor-pointer"
            >
              <Camera className="w-5 h-5 mb-0.5 stroke-[2.3]" />
              <span className="text-xs sm:text-sm font-black whitespace-nowrap">
                {isHi ? 'बिल स्कैन' : 'Scan Bill'}
              </span>
            </button>
          </div>

          {/* Quick SMS Paste + Docked Speak Action Bar (Zero Overlap) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5 min-w-0">
              <MessageSquareText className="w-4 h-4 text-teal-600 shrink-0" />
              <span className="truncate">
                {isHi ? 'SMS या बोलकर एंट्री करें:' : 'Quick SMS or Voice Entry:'}
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsSmsPasteOpen((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-black flex items-center gap-1 cursor-pointer"
              >
                <span>📋 {isHi ? 'SMS पेस्ट करें' : 'Paste SMS'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onOpenVoiceOverlay) {
                    onOpenVoiceOverlay();
                  } else {
                    openEntryBox('EXPENSE');
                    setTimeout(() => handleVoiceMicTap(), 120);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-emerald-500/40 text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{isHi ? 'बोलें' : 'Speak'}</span>
              </button>
            </div>
          </div>

          {isSmsPasteOpen && (
            <form
              onSubmit={handleParseSmsPaste}
              className="bg-white rounded-2xl p-4 border border-teal-300 shadow-sm space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800">
                  {isHi
                    ? 'बैंक SMS यहाँ पेस्ट करें (रकम अपने आप निकल जाएगी)'
                    : 'Paste Bank / UPI SMS below to auto-extract amount'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsSmsPasteOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                rows={2}
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                placeholder="e.g. Rs 450 debited from A/C XX4821 via UPI to AMUL DAIRY..."
                className="w-full p-2.5 text-xs rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
              />
              <button
                type="submit"
                disabled={!smsText.trim()}
                className="w-full py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
              >
                {isHi ? 'SMS से हिसाब भरें' : 'Extract & Fill Entry'}
              </button>
            </form>
          )}

          {/* 3. Structured Itemized Entry Form (खाने) */}
          {activeForm && renderEntryForm()}

          {/* 4. Recent Entries List with Search, Date Filter, Rich Itemized Badges & Bill Viewer (pb-28 prevents any FAB overlap) */}
          <div className="bg-white rounded-3xl p-4 pb-28 border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between px-1 gap-2">
              <h3 className="text-sm font-black text-slate-900">
                {isHi ? 'हाल का हिसाब' : 'Recent Entries'}
              </h3>
              <div className="flex items-center gap-2">
                {onOpenReport && (
                  <button
                    type="button"
                    onClick={onOpenReport}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                  >
                    <BarChart3 className="w-3 h-3 text-emerald-700" />
                    <span>{isHi ? 'रिपोर्ट' : 'Summary'}</span>
                  </button>
                )}
                <span className="text-xs font-bold text-slate-400">
                  {filteredTransactions.length} {isHi ? 'हिसाब' : 'entries'}
                </span>
              </div>
            </div>

            {/* Search & Date Filter Strip */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isHi
                      ? 'सामान या दुकान का नाम खोजें...'
                      : 'Search item or shop name...'
                  }
                  className="w-full pl-9 pr-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', labelHi: 'सब', labelEn: 'All' },
                    { id: 'TODAY', labelHi: 'आज', labelEn: 'Today' },
                    { id: 'MONTH', labelHi: 'इस महीने', labelEn: 'This Month' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setListDateFilter(f.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      listDateFilter === f.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {isHi ? f.labelHi : f.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <p className="text-sm font-bold text-slate-600">
                  {isHi
                    ? 'अभी कोई हिसाब नहीं लिखा गया है'
                    : 'No entries recorded yet'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {isHi
                    ? 'ऊपर दिए गए "पैसा आया" या "पैसा गया" बटन को दबाकर शुरुआत करें'
                    : 'Tap "Money In" or "Money Out" above to add your first entry'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredTransactions.slice(0, 30).map((tx) => {
                  const isPositive = tx.type === 'INCOME' || tx.type === 'UDHAAR_TAKEN';
                  const isUdhaar =
                    tx.type === 'UDHAAR_GIVEN' || tx.type === 'UDHAAR_TAKEN';
                  const txWallet = wallets.find((w) => w.id === tx.walletId);
                  const modeLabel =
                    txWallet && txWallet.type !== 'CASH'
                      ? isHi
                        ? 'ऑनलाइन'
                        : 'UPI / Bank'
                      : isHi
                      ? 'नकद'
                      : 'Cash';

                  const txItems =
                    tx.items && tx.items.length > 0
                      ? tx.items
                      : tx.itemName && tx.quantity
                      ? [
                          {
                            id: tx.id,
                            itemName: tx.itemName,
                            quantity: tx.quantity,
                            unit: tx.unit || 'pcs',
                            rate: tx.rate || tx.amount,
                            amount: tx.amount,
                          },
                        ]
                      : [];

                  return (
                    <div
                      key={tx.id}
                      onClick={() => setSelectedDetailTx(tx)}
                      className="py-3.5 px-1 flex flex-col gap-1.5 hover:bg-slate-50/80 rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                isUdhaar
                                  ? 'bg-amber-500'
                                  : isPositive
                                  ? 'bg-emerald-500'
                                  : 'bg-rose-500'
                              }`}
                            />
                            <p className="text-sm font-black text-slate-900 truncate">
                              {tx.vendor || tx.itemName || tx.note || (isHi ? 'हिसाब' : 'Entry')}
                            </p>
                            {tx.shopName && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold flex items-center gap-1 shrink-0">
                                <Store className="w-2.5 h-2.5 text-slate-500" />
                                <span>{tx.shopName}</span>
                              </span>
                            )}
                            {tx.receiptImagePath && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingReceiptTx(tx);
                                }}
                                className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <FileImage className="w-3 h-3" />
                                <span>{isHi ? 'बिल देखें' : 'View Bill'}</span>
                              </button>
                            )}
                          </div>

                          {/* Rich Itemized Badges (Item, Qty + Unit, Rate & Price) */}
                          {txItems.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pl-4 mt-1.5">
                              {txItems.map((it) => (
                                <span
                                  key={it.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50/90 text-emerald-900 border border-emerald-200 text-[10px] font-bold font-mono"
                                >
                                  <Package className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                                  <span>
                                    {it.itemName} {it.quantity}
                                    {formatUnitShort(it.unit, lang)} (₹{it.amount})
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-2 mt-1 pl-4 text-[11px] font-medium text-slate-500">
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
                                  {tx.type === 'UDHAAR_GIVEN'
                                    ? isHi
                                      ? 'उधार दिया'
                                      : 'Lent'
                                    : isHi
                                    ? 'उधार लिया'
                                    : 'Borrowed'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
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
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Tap Entry for Full Receipt & Item Details Modal */}
      {selectedDetailTx && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Full Receipt & Item Details"
          onClick={() => setSelectedDetailTx(null)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-slate-900 truncate">
                  {selectedDetailTx.vendor ||
                    selectedDetailTx.itemName ||
                    (isHi ? 'पूरा बिल विवरण' : 'Full Entry & Receipt Details')}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {new Date(selectedDetailTx.timestamp).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                  {selectedDetailTx.shopName ? ` • 🏪 ${selectedDetailTx.shopName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailTx(null)}
                className="p-1.5 rounded-full bg-slate-200/70 text-slate-600 hover:bg-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {/* Total Amount Summary Banner */}
              <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {isHi ? 'कुल रकम' : 'Total Amount'}
                  </span>
                  <span className="text-xl font-black font-mono text-emerald-400">
                    {formatIndianCurrency(selectedDetailTx.amount)}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-800 text-xs font-bold text-slate-200">
                  {wallets.find((w) => w.id === selectedDetailTx.walletId)?.type !== 'CASH'
                    ? isHi
                      ? '📱 ऑनलाइन (UPI)'
                      : '📱 UPI / Bank'
                    : isHi
                    ? '💵 नकद (Cash)'
                    : '💵 Cash'}
                </span>
              </div>

              {/* Itemized Breakdown Table */}
              {(() => {
                const detailItems: ItemizedLineItem[] =
                  selectedDetailTx.items && selectedDetailTx.items.length > 0
                    ? selectedDetailTx.items
                    : selectedDetailTx.itemName
                    ? [
                        {
                          id: selectedDetailTx.id,
                          itemName: selectedDetailTx.itemName,
                          quantity: selectedDetailTx.quantity || 1,
                          unit: selectedDetailTx.unit || 'pcs',
                          rate: selectedDetailTx.rate || selectedDetailTx.amount,
                          amount: selectedDetailTx.amount,
                        },
                      ]
                    : [];

                if (detailItems.length === 0) return null;

                return (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 text-slate-700 font-black">
                        <tr>
                          <th className="p-2.5">{isHi ? 'सामान' : 'Item'}</th>
                          <th className="p-2.5 text-center">{isHi ? 'मात्रा' : 'Qty'}</th>
                          <th className="p-2.5 text-right">{isHi ? 'भाव' : 'Rate'}</th>
                          <th className="p-2.5 text-right">{isHi ? 'कुल' : 'Price'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detailItems.map((it) => (
                          <tr key={it.id}>
                            <td className="p-2.5 font-bold text-slate-900">{it.itemName}</td>
                            <td className="p-2.5 text-center font-mono text-slate-600">
                              {it.quantity} {formatUnitShort(it.unit, lang)}
                            </td>
                            <td className="p-2.5 text-right font-mono text-slate-600">
                              ₹{it.rate}
                            </td>
                            <td className="p-2.5 text-right font-mono font-black text-emerald-700">
                              ₹{it.amount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              {selectedDetailTx.note && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <span className="font-bold block text-slate-500 mb-0.5">
                    {isHi ? 'विवरण / नोट:' : 'Note:'}
                  </span>
                  <span>{selectedDetailTx.note}</span>
                </div>
              )}

              {/* Attached Full-Screen Bill Photo if present */}
              {selectedDetailTx.receiptImagePath && (
                <div className="space-y-1.5">
                  <span className="text-xs font-black text-slate-700 block">
                    {isHi ? '📷 जुड़ा हुआ बिल फोटो:' : '📷 Attached Receipt Photo:'}
                  </span>
                  {(() => {
                    const rec = ImageCompressor.getReceiptRecord(
                      selectedDetailTx.receiptImagePath
                    );
                    if (rec?.dataUrl) {
                      return (
                        <img
                          src={rec.dataUrl}
                          alt="Attached Bill"
                          className="w-full max-h-64 object-contain rounded-2xl border border-slate-200 bg-slate-900 p-2"
                        />
                      );
                    }
                    return null;
                  })()}
                </div>
              )}
            </div>

            {/* 1-Tap WhatsApp Share / Edit / Delete Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `📒 *Hisab Kitab Bill*\n• ${
                    selectedDetailTx.shopName
                      ? `Shop: ${selectedDetailTx.shopName}\n• `
                      : ''
                  }Date: ${new Date(selectedDetailTx.timestamp).toLocaleDateString(
                    'en-IN'
                  )}\n• Total: ${formatIndianCurrency(selectedDetailTx.amount)}${
                    selectedDetailTx.items && selectedDetailTx.items.length > 0
                      ? '\n\n*Items:*\n' +
                        selectedDetailTx.items
                          .map(
                            (i) =>
                              `- ${i.itemName}: ${i.quantity}${formatUnitShort(
                                i.unit,
                                lang
                              )} = ₹${i.amount}`
                          )
                          .join('\n')
                      : ''
                  }`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp Share</span>
              </a>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const txToEdit = selectedDetailTx;
                    setSelectedDetailTx(null);
                    openEditBox(txToEdit);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-black flex items-center gap-1 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>{isHi ? 'सुधारें' : 'Edit'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Bill Photo Viewer Modal */}
      {viewingReceiptTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">
                  {viewingReceiptTx.shopName ||
                    viewingReceiptTx.vendor ||
                    (isHi ? 'बिल फोटो' : 'Attached Bill Photo')}
                </h4>
                <p className="text-xs font-mono font-bold text-emerald-700">
                  {formatIndianCurrency(viewingReceiptTx.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReceiptTx(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-900 flex items-center justify-center max-h-[70vh] overflow-auto">
              {(() => {
                const rec = viewingReceiptTx.receiptImagePath
                  ? ImageCompressor.getReceiptRecord(viewingReceiptTx.receiptImagePath)
                  : null;
                if (rec?.dataUrl) {
                  return (
                    <img
                      src={rec.dataUrl}
                      alt="Bill receipt"
                      className="max-w-full max-h-[62vh] object-contain rounded-xl"
                    />
                  );
                }
                return (
                  <div className="py-12 text-center text-white text-xs">
                    {isHi ? 'बिल फोटो सुरक्षित है' : 'Receipt reference stored'}:{' '}
                    {viewingReceiptTx.receiptImagePath}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function renderEntryForm() {
    const isUdhaarForm = activeForm === 'UDHAAR';

    return (
      <form
        ref={entryFormRef}
        onSubmit={handleSave}
        className="bg-white rounded-3xl p-5 border-2 border-slate-900 shadow-lg space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            {editingTx ? (
              <span>{isHi ? 'हिसाब बदलें' : 'Edit Entry'}</span>
            ) : activeForm === 'INCOME' ? (
              <span className="text-emerald-700">
                {isHi ? '➕ पैसा आया' : '➕ Money In'}
              </span>
            ) : activeForm === 'EXPENSE' ? (
              <span className="text-rose-700">
                {isHi ? '➖ पैसा गया (सामान व खर्च)' : '➖ Money Out (Itemized)'}
              </span>
            ) : (
              <span className="text-amber-700">
                {isHi ? '🤝 उधार लिखें' : '🤝 Udhaar / Credit'}
              </span>
            )}
          </h3>
          <button
            type="button"
            onClick={closeForm}
            aria-label="Close entry form"
            className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Crystal-Clear Udhaar Radio Tabs when Udhaar is selected */}
        {isUdhaarForm && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setUdhaarDirection('UDHAAR_GIVEN')}
              className={`p-3 rounded-2xl text-xs font-black text-left border-2 transition-all cursor-pointer ${
                udhaarDirection === 'UDHAAR_GIVEN'
                  ? 'bg-rose-50 text-rose-900 border-rose-600 shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              🔴 {isHi ? 'मैंने पैसे दिए (मुझे वापस लेने हैं)' : 'I Gave Money (To Receive Back)'}
            </button>
            <button
              type="button"
              onClick={() => setUdhaarDirection('UDHAAR_TAKEN')}
              className={`p-3 rounded-2xl text-xs font-black text-left border-2 transition-all cursor-pointer ${
                udhaarDirection === 'UDHAAR_TAKEN'
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-600 shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              🟢 {isHi ? 'मैंने पैसे लिए (मुझे वापस देने हैं)' : 'I Took Money (To Pay Back)'}
            </button>
          </div>
        )}

        {/* Added Multi-Items List Preview if user tapped "+ और सामान जोड़ें" */}
        {addedItems.length > 0 && (
          <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-emerald-950">
                {isHi
                  ? `🛒 बिल में जोड़े गए सामान (${addedItems.length}):`
                  : `🛒 Items Added to Bill (${addedItems.length}):`}
              </span>
              <span className="text-xs font-black font-mono text-emerald-800">
                {formatIndianCurrency(addedItemsSum)}
              </span>
            </div>
            <div className="space-y-1.5">
              {addedItems.map((it, idx) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs"
                >
                  <span className="font-bold text-slate-800">
                    {idx + 1}. {it.itemName}{' '}
                    <span className="text-slate-500 font-mono">
                      ({it.quantity} {formatUnitShort(it.unit, lang)} × ₹{it.rate})
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-black font-mono text-emerald-700">
                      {formatIndianCurrency(it.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAddedItem(it.id)}
                      className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {isUdhaarForm ? (
          /* Udhaar Specific Person Name & Optional WhatsApp Phone Number */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHi ? 'किसका नाम *' : 'Person Name *'}
              </label>
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder={isHi ? 'जैसे: रमेश, शर्मा जी' : 'e.g. Ramesh, Sharma Ji'}
                className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHi ? 'मोबाइल नंबर (WhatsApp के लिए)' : 'Phone Number (for WhatsApp)'}
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder={isHi ? '10 अंकों का नंबर (वैकल्पिक)' : '10-digit mobile (optional)'}
                className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-mono text-slate-900 focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>
        ) : (
          /* =================================================================
             STRUCTURED ITEMIZED BOXES (खाने 1 to 5) FOR EXPENSE / INCOME
             ================================================================= */
          <>
            {/* Box 1: सामान का नाम (Item Name) with Auto-Complete + Voice Mic */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                {activeForm === 'INCOME'
                  ? isHi
                    ? '1. किस काम से पैसा आया / विवरण'
                    : '1. Income Source / Item'
                  : isHi
                  ? '1. सामान का नाम'
                  : '1. Item Name'}
              </label>
              <div className="relative flex items-center gap-2">
                <input
                  ref={itemInputRef}
                  type="text"
                  list="hisab-item-suggestions"
                  value={itemName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setItemName(val);
                    // If user types or voice-types a full sentence with numbers, auto-parse it!
                    if (/\d+\s*(?:kilo|kg|gm|ltr|packet|pcs|किलो|ग्राम|लीटर|पैकेट|रुपये|rupaye|में)/i.test(val)) {
                      applySmartNlpFromSentence(val);
                    }
                  }}
                  placeholder={
                    isHi
                      ? 'जैसे: शक्कर, दूध, आटा (या पूरा वाक्य बोलें)'
                      : 'e.g. Shakkar, Milk, Atta (or speak full sentence)'
                  }
                  className="flex-1 px-3.5 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-bold text-slate-900 focus:outline-none focus:border-slate-900"
                />
                <datalist id="hisab-item-suggestions">
                  {itemSuggestions.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>

                <button
                  type="button"
                  onClick={handleVoiceMicTap}
                  title={isHi ? 'बोल कर लिखें' : 'Voice Input'}
                  aria-label="Voice Input"
                  className={`p-2.5 rounded-2xl flex items-center justify-center transition-all shadow-xs shrink-0 cursor-pointer ${
                    isListening
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              </div>

              {/* Smart Previous Rate Memory (पिछला भाव) Pill */}
              {prevItemRateHint && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setUnit(prevItemRateHint.unit);
                      setRateExpr(String(prevItemRateHint.rate));
                      const q = parseFloat(quantity) || 1;
                      if (prevItemRateHint.unit === 'gm') {
                        setAmountExpr(String(Math.round(prevItemRateHint.rate)));
                      } else {
                        setAmountExpr(String(Math.round(q * prevItemRateHint.rate)));
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black cursor-pointer"
                  >
                    <span>
                      💡 पिछला भाव: ₹{prevItemRateHint.rate}/
                      {formatUnitShort(prevItemRateHint.unit, lang)} (
                      {prevItemRateHint.dateLabel})
                    </span>
                  </button>
                </div>
              )}

              {/* Quick Auto-Suggest Item Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                {itemSuggestions.slice(0, 6).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setItemName(sug)}
                    className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-[11px] font-bold text-slate-600 border border-slate-200 shrink-0 cursor-pointer"
                  >
                    {sug}
                  </button>
                ))}
              </div>
              {voiceHint && (
                <p className="text-[11px] text-emerald-700 font-semibold">{voiceHint}</p>
              )}
            </div>

            {/* Box 2: मात्रा और इकाई (Quantity + Unit Selector) & Rate per Unit */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isHi ? '2. मात्रा' : '2. Quantity'}
                </label>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => handleQtyChange(e.target.value)}
                  placeholder="1"
                  aria-label="Quantity"
                  className="w-full px-3 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-black font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isHi ? 'इकाई' : 'Unit'}
                </label>
                <select
                  value={unit}
                  onChange={(e) => {
                    const nextU = e.target.value as ItemUnit;
                    setUnit(nextU);
                    const q = parseFloat(quantity) || 1;
                    const r = parseFloat(rateExpr);
                    const currAmt = evaluateMathExpression(amountExpr);
                    if (!isNaN(r) && r > 0 && q > 0) {
                      setAmountExpr(String(calculatePriceFromRate(r, q, nextU)));
                    } else if (currAmt && currAmt > 0 && q > 0) {
                      setRateExpr(String(calculateRateFromPrice(currAmt, q, nextU)));
                    }
                  }}
                  aria-label="Unit selector"
                  className="w-full px-2 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:border-slate-900"
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {isHi ? u.labelHi : u.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {getRateColumnLabel(unit, lang)}
                </label>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={rateExpr}
                  onChange={(e) => handleRateChange(e.target.value)}
                  placeholder={isHi ? 'भाव ₹' : 'Rate ₹'}
                  aria-label="Rate per unit"
                  className="w-full px-3 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-black font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>
          </>
        )}

        {/* Box 3: कुल रकम (Total Amount ₹) + Built-in Mini Calculator Strip (+, -, ×, =) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700">
              {isHi ? '3. कुल रकम (₹) *' : '3. Total Amount (₹) *'}
            </label>
            {hasMathOperators(amountExpr) && evaluatedCurrentAmount !== null && (
              <span className="text-xs font-black font-mono text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                = {formatIndianCurrency(evaluatedCurrentAmount)}
              </span>
            )}
          </div>

          <div className="relative flex items-center">
            <span className="absolute left-4 text-xl font-black text-slate-400">₹</span>
            <input
              ref={amountInputRef}
              type="text"
              inputMode="decimal"
              value={amountExpr}
              onChange={(e) => handleAmountChange(e.target.value)}
              onBlur={() => {
                if (
                  hasMathOperators(amountExpr) &&
                  evaluatedCurrentAmount !== null &&
                  evaluatedCurrentAmount > 0
                ) {
                  setAmountExpr(String(evaluatedCurrentAmount));
                }
              }}
              placeholder={isHi ? '0 (जैसे: 50+120+30)' : '0 (e.g. 50+120+30)'}
              required={addedItems.length === 0}
              className="w-full pl-10 pr-4 py-3 bg-slate-50 border-2 border-slate-200 rounded-2xl text-2xl font-black font-mono tabular-nums text-slate-900 focus:outline-none focus:border-slate-900"
            />
          </div>

          {/* Inline Mini Calculator Strip: +, -, ×, = + "+ और सामान जोड़ें" Button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 mr-0.5">
                {isHi ? 'कैलकुलेटर:' : 'Calc:'}
              </span>
              {(['+', '-', '×', '='] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => handleCalcOperatorTap(op)}
                  aria-label={`Calculator ${op}`}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black font-mono border transition-colors cursor-pointer ${
                    op === '='
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                  }`}
                >
                  {op}
                </button>
              ))}
            </div>

            {!isUdhaarForm && (
              <button
                type="button"
                onClick={handleAddMoreItemToBill}
                disabled={!evaluatedCurrentAmount || evaluatedCurrentAmount <= 0}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 border border-emerald-300 text-xs font-black flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>+ Add More Items (और सामान जोड़ें)</span>
              </button>
            )}
          </div>
        </div>

        {/* Box 4: दुकान / स्थान का नाम (Shop / Vendor & Location) or Udhaar Note */}
        {!isUdhaarForm ? (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              {isHi ? '4. दुकान / स्थान का नाम' : '4. Shop / Vendor & Location'}
            </label>
            <input
              type="text"
              list="hisab-shop-suggestions"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="दुकान का नाम लिखें (वैकल्पिक)"
              className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
            />
            <datalist id="hisab-shop-suggestions">
              {shopSuggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              {shopSuggestions.slice(0, 5).map((shop) => (
                <button
                  key={shop}
                  type="button"
                  onClick={() => setShopName(shop)}
                  className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-teal-50 hover:text-teal-900 text-[11px] font-bold text-slate-600 border border-slate-200 shrink-0 cursor-pointer"
                >
                  🏪 {shop}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isHi ? 'किसलिए / विवरण' : 'Note / Reason'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isHi ? 'जैसे: राशन या जरूरत के लिए' : 'e.g. For groceries or emergency'}
              className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
            />
          </div>
        )}

        {/* Date Selector Pill (📅 आज / कल / Custom Date) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <button
              type="button"
              onClick={() => setDatePreset('TODAY')}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold border cursor-pointer ${
                datePreset === 'TODAY'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              📅 {isHi ? 'आज' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => setDatePreset('YESTERDAY')}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold border cursor-pointer ${
                datePreset === 'YESTERDAY'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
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
              aria-label="Select custom date"
              className={`px-2 py-1 rounded-xl text-xs font-bold border ${
                datePreset === 'CUSTOM'
                  ? 'border-slate-900 bg-slate-100 text-slate-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            />
          </div>
        </div>

        {/* Dedicated Bill Photo Box with Two Side-by-Side Buttons: 1) Camera 2) Gallery */}
        <div className="p-3 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-teal-950">
              {isCompressingPhoto
                ? isHi
                  ? '⏳ फोटो जुड़ रही है...'
                  : '⏳ Attaching photo...'
                : isHi
                ? '📸 बिल फोटो जोड़ें (कैमरा या गैलरी):'
                : '📸 Attach Bill Photo (Camera or Gallery):'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => formCameraInputRef.current?.click()}
              className="py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <span>{isHi ? '📷 कैमरे से खींचें' : '📷 Take Photo'}</span>
            </button>

            <button
              type="button"
              onClick={() => formGalleryInputRef.current?.click()}
              className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <span>{isHi ? '🖼️ गैलरी से चुनें' : '🖼️ Choose Gallery'}</span>
            </button>
          </div>

          {attachedReceiptPreviewUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-teal-300">
              <button
                type="button"
                onClick={() => setIsFormPhotoZoomOpen(true)}
                className="flex items-center gap-2.5 text-left cursor-pointer group"
              >
                <img
                  src={attachedReceiptPreviewUrl}
                  alt="Attached bill thumbnail"
                  className="w-12 h-12 rounded-lg object-cover border border-teal-300"
                />
                <div>
                  <span className="text-xs font-black text-teal-950 block group-hover:underline">
                    {isHi ? '🔍 ज़ूम देखें (Tap to Zoom)' : '🔍 Tap to Zoom Photo'}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 block">
                    {isHi ? '✓ बिल फोटो जुड़ चुका है' : '✓ Bill photo attached'}
                  </span>
                </div>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => formGalleryInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[11px] font-black cursor-pointer"
                >
                  {isHi ? '🔄 फोटो बदलें' : '🔄 Replace'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedReceiptPath(undefined);
                    setAttachedReceiptPreviewUrl(null);
                  }}
                  aria-label="Remove attached photo"
                  className="p-1 text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Full-Screen Zoom Modal for Manual Form Attached Photo */}
        {isFormPhotoZoomOpen && attachedReceiptPreviewUrl && (
          <div
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
            onClick={() => setIsFormPhotoZoomOpen(false)}
          >
            <div
              className="bg-slate-900 rounded-2xl max-w-md w-full overflow-hidden border border-slate-700"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-white">
                <span className="text-xs font-bold">
                  {isHi ? 'बिल फोटो प्रीव्यू' : 'Bill Photo Preview'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsFormPhotoZoomOpen(false)}
                  className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 flex items-center justify-center max-h-[72vh] overflow-auto">
                <img
                  src={attachedReceiptPreviewUrl}
                  alt="Zoomed bill preview"
                  className="max-w-full max-h-[65vh] object-contain rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {/* Box 5: 💵 नकद (Cash) vs 📱 ऑनलाइन (UPI/Bank) Toggle */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            {isHi ? '5. भुगतान का तरीका' : '5. Payment Method'}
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
              <span>💵 {isHi ? 'नकद' : 'Cash'}</span>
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
              <span>📱 {isHi ? 'ऑनलाइन (UPI)' : 'Online (UPI)'}</span>
            </button>
          </div>
        </div>

        {/* Save Button showing Grand Total */}
        <button
          type="submit"
          disabled={grandTotalAmount <= 0}
          className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black rounded-2xl text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
        >
          <Check className="w-5 h-5 stroke-[2.5]" />
          <span>
            {isHi ? 'सेव करें' : 'Save Entry'}
            {grandTotalAmount > 0 ? ` (${formatIndianCurrency(grandTotalAmount)})` : ''}
          </span>
        </button>

        {editingTx && (
          <button
            type="button"
            data-testid="simple-modal-delete-entry-btn"
            onClick={() => setShowEditDeleteConfirm(true)}
            className="w-full py-2.5 px-4 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>🗑️ Delete Entry / एंट्री हटाएं</span>
          </button>
        )}

        {showEditDeleteConfirm && editingTx && (
          <div
            data-testid="simple-delete-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm delete entry"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
            onClick={() => setShowEditDeleteConfirm(false)}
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
                  onClick={() => setShowEditDeleteConfirm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="simple-delete-confirm-yes"
                  onClick={() => {
                    const idToDelete = editingTx.id;
                    setShowEditDeleteConfirm(false);
                    onDeleteTransaction(idToDelete);
                    closeForm();
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Yes, Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </form>
    );
  }
};
