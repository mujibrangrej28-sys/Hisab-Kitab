import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  X,
  Check,
  Pencil,
  Sparkles,
  RotateCcw,
  Send,
  Bot,
  User,
} from 'lucide-react';
import {
  Wallet,
  Member,
  Category,
  Transaction,
  TransactionType,
  Language,
  Workspace,
  ItemUnit,
  ItemizedLineItem,
} from '../types';
import { parseHinglishText } from '../utils/nlpParser';
import { formatUnitShort } from '../utils/localHisabAI';
import { formatIndianCurrency } from '../utils/formatters';
import { startVoiceRecognition } from '../utils/voiceInput';
import { getTranslation } from '../utils/i18n';
import { askGeminiHisabAssistant } from '../utils/geminiClient';

interface VoiceAiOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  workspace?: Workspace;
  wallets: Wallet[];
  members: Member[];
  categories: Category[];
  transactions?: Transaction[];
  totalBalance?: number;
  monthlyExpense?: number;
  monthlyIncome?: number;
  activeWorkspaceId: string;
  lang: Language;
  initialTab?: 'VOICE' | 'ASK_AI';
  onConfirmSave: (tx: Transaction) => void;
  onEditInManualForm: (prefill: {
    amount: number | '';
    type: TransactionType;
    walletId: string;
    categoryId: string;
    vendor: string;
    shopName?: string;
    itemName?: string;
    quantity?: number;
    unit?: ItemUnit;
    rate?: number;
    items?: ItemizedLineItem[];
    note: string;
  }) => void;
}

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
}

export const VoiceAiOverlay: React.FC<VoiceAiOverlayProps> = ({
  isOpen,
  onClose,
  workspace,
  wallets,
  members,
  categories,
  transactions = [],
  totalBalance = 0,
  monthlyExpense = 0,
  monthlyIncome = 0,
  activeWorkspaceId,
  lang,
  initialTab = 'VOICE',
  onConfirmSave,
  onEditInManualForm,
}) => {
  const [activeTab, setActiveTab] = useState<'VOICE' | 'ASK_AI'>(initialTab);
  const [stage, setStage] = useState<'LISTENING' | 'REVIEW'>('LISTENING');
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const stopListeningRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Parsed Review State
  const [parsedAmount, setParsedAmount] = useState<number>(0);
  const [parsedType, setParsedType] = useState<TransactionType>('EXPENSE');
  const [parsedWalletId, setParsedWalletId] = useState<string>(wallets[0]?.id || '');
  const [parsedCategoryId, setParsedCategoryId] = useState<string>(categories[0]?.id || '');
  const [parsedVendor, setParsedVendor] = useState<string>('');
  const [parsedShopName, setParsedShopName] = useState<string>('');
  const [parsedItemName, setParsedItemName] = useState<string>('');
  const [parsedQuantity, setParsedQuantity] = useState<number | undefined>(undefined);
  const [parsedUnit, setParsedUnit] = useState<ItemUnit | undefined>(undefined);
  const [parsedRate, setParsedRate] = useState<number | undefined>(undefined);
  const [parsedItems, setParsedItems] = useState<ItemizedLineItem[] | undefined>(undefined);
  const [parsedNote, setParsedNote] = useState<string>('');

  // Ask AI Chat State
  const wsName = workspace?.name || (lang === 'hi' ? 'घर का हिसाब' : 'Personal');
  const [chatQuestion, setChatQuestion] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  const buildWelcomeMsg = (spaceName: string, currentLang: Language): ChatMessage => ({
    id: 'welcome',
    sender: 'ai',
    text:
      currentLang === 'hi'
        ? `नमस्ते! मैं आपके "${spaceName}" खाते का स्मार्ट सहायक हूँ। आप बैलेंस, खर्च या उधार पूछ सकते हैं, या सीधे लिखें: "200 चाय के लिखो"।`
        : `Hi! I'm your Hisab AI assistant for "${spaceName}". Ask about your balances, spending, or Udhaar, or type "200 chai ke likho" to log an entry.`,
  });

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => [
    buildWelcomeMsg(wsName, lang),
  ]);

  useEffect(() => {
    setChatMessages((prev) => {
      const w = buildWelcomeMsg(wsName, lang);
      return prev.length <= 1 ? [w] : [w, ...prev.slice(1)];
    });
  }, [wsName, lang]);

  useEffect(() => {
    if (isOpen && activeTab === 'ASK_AI') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, isOpen, activeTab]);

  const findBestWallet = (suggestion: string | null): Wallet => {
    const fallback = wallets.find((w) => w.type === 'CASH') || wallets[0];
    if (!suggestion) return fallback;
    const s = suggestion.toLowerCase();
    const byName = wallets.find((w) => w.name.toLowerCase().includes(s));
    if (byName) return byName;
    if (s.includes('cash')) return wallets.find((w) => w.type === 'CASH') || fallback;
    if (s.includes('upi') || s.includes('gpay')) return wallets.find((w) => w.type === 'UPI') || fallback;
    if (s.includes('card') || s.includes('credit'))
      return wallets.find((w) => w.type === 'CREDIT_CARD') || fallback;
    if (s.includes('bank') || s.includes('sbi') || s.includes('hdfc'))
      return wallets.find((w) => w.type === 'BANK_ACCOUNT') || fallback;
    return fallback;
  };

  const findBestCategory = (suggestion: string | null, txType: TransactionType): Category => {
    const generalCat =
      categories.find((c) => c.name.toLowerCase().includes('general')) || categories[0];
    if (suggestion) {
      const matched = categories.find(
        (c) =>
          c.name.toLowerCase().includes(suggestion.toLowerCase()) ||
          c.hindiName.toLowerCase().includes(suggestion.toLowerCase())
      );
      if (matched) return matched;
    }
    if (txType === 'INCOME') {
      return categories.find((c) => c.type === 'INCOME') || generalCat;
    }
    if (txType === 'UDHAAR_GIVEN' || txType === 'UDHAAR_TAKEN') {
      return categories.find((c) => c.type === 'UDHAAR') || generalCat;
    }
    return generalCat;
  };

  const processTranscriptToReview = (rawPhrase: string) => {
    const clean = rawPhrase.trim();
    if (!clean) return;
    setTranscript(clean);
    const parsed = parseHinglishText(clean);
    const bestWallet = findBestWallet(parsed.walletSuggestion);
    const bestCat = findBestCategory(parsed.categorySuggestion, parsed.type);

    setParsedAmount(parsed.amount && parsed.amount > 0 ? parsed.amount : 0);
    setParsedType(parsed.type);
    setParsedWalletId(bestWallet?.id || wallets[0]?.id || '');
    setParsedCategoryId(bestCat?.id || categories[0]?.id || '');
    setParsedVendor(parsed.itemName || parsed.vendor || '');
    setParsedShopName(parsed.shopName || '');
    setParsedItemName(parsed.itemName || '');
    setParsedQuantity(parsed.quantity ?? undefined);
    setParsedUnit(parsed.unit ?? undefined);
    setParsedRate(parsed.rate ?? undefined);
    setParsedItems(parsed.items);
    setParsedNote(clean);
    setStage('REVIEW');
  };

  const beginListening = async () => {
    stopListeningRef.current?.();
    setStage('LISTENING');
    setIsListening(true);

    const stopFn = await startVoiceRecognition({
      language: lang === 'hi' ? 'hi-IN' : 'en-IN',
      onStart: () => {
        setIsListening(true);
      },
      onPartialResult: (partialText) => {
        setTranscript(partialText);
      },
      onResult: (heardText) => {
        setIsListening(false);
        processTranscriptToReview(heardText);
      },
      onFallbackToKeyboard: () => {
        setIsListening(false);
        setTimeout(() => {
          inputRef.current?.focus();
        }, 50);
      },
      onEnd: () => {
        setIsListening(false);
      },
    });

    stopListeningRef.current = stopFn;
  };

  useEffect(() => {
    if (!isOpen) {
      stopListeningRef.current?.();
      stopListeningRef.current = null;
      setIsListening(false);
      setTranscript('');
      setStage('LISTENING');
      return;
    }

    setActiveTab(initialTab);
    if (initialTab === 'VOICE') {
      const timer = setTimeout(() => {
        beginListening();
      }, 100);
      return () => {
        clearTimeout(timer);
        stopListeningRef.current?.();
      };
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const selectedWallet = wallets.find((w) => w.id === parsedWalletId) || wallets[0];
  const selectedCategory = categories.find((c) => c.id === parsedCategoryId) || categories[0];
  const selfMember = members.find((m) => m.isSelf) || members[0];

  const getTypeBadgeLabel = (t: TransactionType) => {
    switch (t) {
      case 'INCOME':
        return lang === 'hi' ? 'पैसा आया' : 'Money In';
      case 'UDHAAR_GIVEN':
        return lang === 'hi' ? 'उधार दिया' : 'Udhaar Given';
      case 'UDHAAR_TAKEN':
        return lang === 'hi' ? 'उधार लिया' : 'Udhaar Taken';
      case 'TRANSFER':
        return lang === 'hi' ? 'ट्रांसफर' : 'Transfer';
      default:
        return lang === 'hi' ? 'पैसा गया' : 'Money Out';
    }
  };

  const handleConfirmAndSave = () => {
    if (!parsedAmount || parsedAmount <= 0) {
      handleOpenEdit();
      return;
    }

    const newTx: Transaction = {
      id: `tx-voice-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: parsedAmount,
      type: parsedType,
      timestamp: Date.now(),
      walletId: selectedWallet?.id || 'w-cash',
      categoryId: selectedCategory?.id || 'c-general',
      paidByMemberId: selfMember?.id,
      vendor: parsedItemName || parsedVendor || selectedCategory?.name || 'Voice Entry',
      shopName: parsedShopName || undefined,
      itemName: parsedItemName || undefined,
      quantity: parsedQuantity,
      unit: parsedUnit,
      rate: parsedRate,
      items: parsedItems,
      note: parsedNote,
      isVoiceLogged: true,
      isSmsParsed: false,
      isSettled: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onConfirmSave(newTx);
    onClose();
  };

  const handleOpenEdit = () => {
    onEditInManualForm({
      amount: parsedAmount > 0 ? parsedAmount : '',
      type: parsedType,
      walletId: selectedWallet?.id || '',
      categoryId: selectedCategory?.id || '',
      vendor: parsedItemName || parsedVendor,
      shopName: parsedShopName || undefined,
      itemName: parsedItemName || undefined,
      quantity: parsedQuantity,
      unit: parsedUnit,
      rate: parsedRate,
      items: parsedItems,
      note: parsedNote,
    });
    onClose();
  };

  const generateSmartAnswer = (q: string): string => {
    const trimmed = q.trim();
    const lower = trimmed.toLowerCase();
    const catMap = new Map(categories.map((c) => [c.id, c]));

    if (
      /^(\s*)(hi+|hello+|hey+|namaste|namaskar|hola|ram ram|नमस्ते|हेलो|हाय)(\s*[!.,?]*)$/i.test(
        trimmed
      )
    ) {
      return lang === 'hi'
        ? `नमस्ते! 👋 मैं आपके "${wsName}" खाते के लिए तैयार हूँ। आप पूछ सकते हैं:\n• "इस महीने कितना खर्च हुआ?"\n• "उधार कितना बाकी है?"\n• या सीधे लिखें: "200 चाय के लिखो"`
        : `Hello! 👋 I'm ready to help with "${wsName}". Try asking:\n• "Is mahine kitna kharch hua?"\n• "Udhaar kitna hai?"\n• Or log directly: "200 chai ke likho"`;
    }

    const isQuestion =
      /[?？]/.test(trimmed) ||
      /\b(kitna|kitne|kaha|kahan|kis|kaun|kya|kab|how much|which|what|where|summary|status|batao|बताओ|कितना|किस|कहाँ)\b/i.test(
        lower
      );
    const hasActionVerb =
      /\b(likho|likh|likhdo|add|jodo|dal|daal|save|entry|log|diye|diya|liye|liya|aayi|aaya|paid|spent|लिखो|जोड़ो)\b/i.test(
        lower
      );

    const parsed = parseHinglishText(trimmed);
    if (!isQuestion && parsed.amount && parsed.amount > 0 && (hasActionVerb || parsed.confidence >= 0.7)) {
      const matchedWallet = findBestWallet(parsed.walletSuggestion);
      const matchedCat = findBestCategory(parsed.categorySuggestion, parsed.type);
      const entryNote =
        parsed.itemName ||
        parsed.vendor ||
        parsed.categorySuggestion ||
        trimmed.replace(/\b(likho|likh|add|karo|jodo|save|entry|rs\.?|inr|₹|\d+)\b/gi, '').trim() ||
        'Hisab Entry';

      const newTx: Transaction = {
        id: `tx-ai-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        amount: parsed.amount,
        type: parsed.type,
        timestamp: Date.now(),
        walletId: matchedWallet?.id || 'w-cash',
        categoryId: matchedCat?.id || 'c-general',
        vendor: entryNote,
        shopName: parsed.shopName || undefined,
        itemName: parsed.itemName || undefined,
        quantity: parsed.quantity ?? undefined,
        unit: parsed.unit ?? undefined,
        rate: parsed.rate ?? undefined,
        items: parsed.items,
        note: trimmed,
        isVoiceLogged: false,
        isSmsParsed: false,
        isSettled:
          parsed.type === 'UDHAAR_GIVEN' || parsed.type === 'UDHAAR_TAKEN' ? false : undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      onConfirmSave(newTx);

      const qtyBadge =
        parsed.quantity && parsed.unit
          ? ` (${parsed.quantity} ${formatUnitShort(parsed.unit, lang)})`
          : '';
      const shopBadge = parsed.shopName ? ` · 🏪 ${parsed.shopName}` : '';

      return lang === 'hi'
        ? `✅ "${wsName}" में ${formatIndianCurrency(parsed.amount)} — "${entryNote}${qtyBadge}"${shopBadge} (${matchedWallet?.name || 'नकद'}) दर्ज कर लिया गया है!`
        : `✅ Logged ${formatIndianCurrency(parsed.amount)} for "${entryNote}${qtyBadge}"${shopBadge} via ${matchedWallet?.name || 'Cash'} in "${wsName}"!`;
    }

    if (
      lower.includes('category') ||
      lower.includes('zyada') ||
      lower.includes('jyada') ||
      lower.includes('most') ||
      lower.includes('highest') ||
      lower.includes('कहाँ') ||
      lower.includes('किस')
    ) {
      const expenses = transactions.filter((t) => t.type === 'EXPENSE');
      if (expenses.length === 0) {
        return lang === 'hi'
          ? `अभी "${wsName}" में कोई खर्च दर्ज नहीं है।`
          : `No expenses have been logged in "${wsName}" yet.`;
      }
      const totals = new Map<string, number>();
      expenses.forEach((t) => {
        totals.set(t.categoryId, (totals.get(t.categoryId) || 0) + t.amount);
      });
      let topCatId = '';
      let topAmt = 0;
      totals.forEach((amt, cid) => {
        if (amt > topAmt) {
          topAmt = amt;
          topCatId = cid;
        }
      });
      const topCat = catMap.get(topCatId);
      const catName =
        lang === 'hi' ? topCat?.hindiName || topCat?.name || 'सामान्य' : topCat?.name || 'General';
      return lang === 'hi'
        ? `"${wsName}" में सबसे अधिक खर्च "${catName}" में ${formatIndianCurrency(topAmt)} हुआ है।`
        : `Highest spending in "${wsName}" is "${catName}" at ${formatIndianCurrency(topAmt)}.`;
    }

    if (
      lower.includes('udhaar') ||
      lower.includes('udhar') ||
      lower.includes('lent') ||
      lower.includes('borrow') ||
      lower.includes('उधार') ||
      lower.includes('लेना') ||
      lower.includes('देना')
    ) {
      const given = transactions
        .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
        .reduce((acc, t) => acc + t.amount, 0);
      const taken = transactions
        .filter((t) => t.type === 'UDHAAR_TAKEN' && !t.isSettled)
        .reduce((acc, t) => acc + t.amount, 0);
      return lang === 'hi'
        ? `उधार बाकी — लेना है: ${formatIndianCurrency(given)} · देना है: ${formatIndianCurrency(taken)}।`
        : `Pending Udhaar — To Receive: ${formatIndianCurrency(given)} · To Pay: ${formatIndianCurrency(taken)}.`;
    }

    if (
      lower.includes('kharch') ||
      lower.includes('spent') ||
      lower.includes('expense') ||
      lower.includes('mahine') ||
      lower.includes('खर्च')
    ) {
      return lang === 'hi'
        ? `"${wsName}" में इस महीने कुल खर्च ${formatIndianCurrency(monthlyExpense)} और कुल आया ${formatIndianCurrency(monthlyIncome)} है।`
        : `In "${wsName}", total spent this month is ${formatIndianCurrency(monthlyExpense)} and total income is ${formatIndianCurrency(monthlyIncome)}.`;
    }

    return lang === 'hi'
      ? `"${wsName}" सारांश: कुल बैलेंस ${formatIndianCurrency(totalBalance)} · खर्च ${formatIndianCurrency(monthlyExpense)} · आया ${formatIndianCurrency(monthlyIncome)}।`
      : `"${wsName}" Summary: Total Balance ${formatIndianCurrency(totalBalance)} · Spent ${formatIndianCurrency(monthlyExpense)} · Income ${formatIndianCurrency(monthlyIncome)}.`;
  };

  const handleSendChat = async (textToAsk: string) => {
    const clean = textToAsk.trim();
    if (!clean) return;
    const aiMsgId = `a-${Date.now() + 1}`;
    setChatMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text: clean },
      {
        id: aiMsgId,
        sender: 'ai',
        text: lang === 'hi' ? '✨ Gemini AI सोच रहा है...' : '✨ Thinking...',
      },
    ]);
    setChatQuestion('');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const localReply = generateSmartAnswer(clean);
      setChatMessages((prev) =>
        prev.map((m) => (m.id === aiMsgId ? { ...m, text: localReply } : m))
      );
      return;
    }

    const summaryContext = [
      `Space: "${wsName}"`,
      `Total Balance: ₹${totalBalance}`,
      `Monthly Expense: ₹${monthlyExpense} | Monthly Income: ₹${monthlyIncome}`,
      `Wallets: ${wallets.map((w) => `${w.name}: ₹${w.initialBalance}`).join(', ')}`,
    ].join('\n');

    const res = await askGeminiHisabAssistant(
      clean,
      summaryContext,
      lang,
      (partial) => {
        setChatMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: partial } : m))
        );
      }
    ).catch(() => null);

    if (res?.reply) {
      if (res.action?.type === 'ADD_TRANSACTION' && typeof res.action.amount === 'number' && res.action.amount > 0) {
        const act = res.action;
        const actionAmount: number = act.amount!;
        const chosenWallet =
          act.paymentMode === 'UPI'
            ? wallets.find((w) => w.type !== 'CASH') || wallets[0]
            : wallets.find((w) => w.type === 'CASH') || wallets[0];
        const generalCat =
          categories.find((c) => c.name.toLowerCase().includes('general')) ||
          categories[0];
        onConfirmSave({
          id: `tx-voice-ai-${Date.now()}`,
          workspaceId: activeWorkspaceId,
          amount: actionAmount,
          type: act.txType || 'EXPENSE',
          timestamp: Date.now(),
          walletId: chosenWallet?.id || 'w-cash',
          categoryId: generalCat?.id || 'c-general',
          vendor: act.itemName || act.vendor || clean,
          shopName: act.shopName,
          itemName: act.itemName,
          quantity: act.quantity,
          unit: act.unit,
          rate: act.rate,
          note: clean,
          isVoiceLogged: false,
          isSmsParsed: false,
          isSettled:
            act.txType === 'UDHAAR_GIVEN' || act.txType === 'UDHAAR_TAKEN'
              ? false
              : undefined,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      setChatMessages((prev) =>
        prev.map((m) => (m.id === aiMsgId ? { ...m, text: res.reply } : m))
      );
      return;
    }

    const fallbackReply = generateSmartAnswer(clean);
    setChatMessages((prev) =>
      prev.map((m) => (m.id === aiMsgId ? { ...m, text: fallbackReply } : m))
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Google Style Voice AI Assistant"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Top Header + 2 Clear Tabs: 🎤 बोलकर हिसाब लिखें | 🤖 AI से पूछें */}
        <div className="pt-3 pb-2.5 px-4 sm:px-5 border-b border-slate-100 bg-slate-50/90 shrink-0 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Sparkles className="w-3.5 h-3.5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'hi' ? 'स्मार्ट वॉइस और AI सहायक' : 'Smart Voice & Hisab AI'}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close voice overlay"
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 2 Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/75 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('VOICE');
                beginListening();
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'VOICE'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>🎤</span>
              <span>{lang === 'hi' ? 'बोलकर हिसाब लिखें' : 'Voice Entry'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopListeningRef.current?.();
                setIsListening(false);
                setActiveTab('ASK_AI');
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'ASK_AI'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>🤖</span>
              <span>{lang === 'hi' ? 'AI से पूछें' : 'Ask Hisab AI'}</span>
            </button>
          </div>
        </div>

        {activeTab === 'VOICE' ? (
          <div className="p-5 space-y-4 overflow-y-auto">
            {stage === 'LISTENING' ? (
              <div className="space-y-4 text-center py-2">
                {/* Animated Google-Style Listening Wave / Orb */}
                <div className="relative flex items-center justify-center py-3">
                  {isListening && (
                    <>
                      <span className="absolute w-24 h-24 rounded-full bg-emerald-400/25 animate-ping" />
                      <span className="absolute w-20 h-20 rounded-full bg-emerald-500/20 animate-pulse" />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isListening) {
                        stopListeningRef.current?.();
                        setIsListening(false);
                        inputRef.current?.focus();
                      } else {
                        beginListening();
                      }
                    }}
                    aria-label={isListening ? 'Stop listening' : 'Start listening'}
                    className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer ${
                      isListening
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-emerald-400 hover:bg-slate-800'
                    }`}
                  >
                    <Mic className="w-7 h-7" />
                  </button>
                </div>

                {/* Animated 4-bar Equalizer when listening */}
                {isListening && (
                  <div className="flex items-center justify-center gap-1.5 h-5">
                    <span className="w-1.5 bg-emerald-500 rounded-full animate-bounce [animation-delay:0ms] h-3" />
                    <span className="w-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:120ms] h-5" />
                    <span className="w-1.5 bg-amber-500 rounded-full animate-bounce [animation-delay:240ms] h-3.5" />
                    <span className="w-1.5 bg-rose-500 rounded-full animate-bounce [animation-delay:80ms] h-4" />
                  </div>
                )}

                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {isListening
                      ? getTranslation(lang, 'listeningTitle')
                      : lang === 'hi'
                      ? 'बोलें या नीचे कीबोर्ड के माइक (🎤) से लिखें'
                      : 'Speak or use your keyboard mic below'}
                  </p>
                </div>

                {/* Live Speech-to-Text Preview / Keyboard Voice Typing Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (transcript.trim()) {
                      processTranscriptToReview(transcript);
                    }
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <div className="relative flex-1">
                    <input
                      ref={inputRef}
                      type="text"
                      inputMode="text"
                      value={transcript}
                      onChange={(e) => setTranscript(e.target.value)}
                      placeholder={
                        lang === 'hi'
                          ? 'जैसे: "GPay से 250 दूध के लिए"'
                          : 'e.g. "GPay se 250 doodh ke liye"'
                      }
                      aria-label="Live voice transcript"
                      className="w-full pl-3.5 pr-9 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        inputRef.current?.focus();
                        beginListening();
                      }}
                      title="Voice input"
                      aria-label="Activate microphone"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-emerald-600 hover:text-emerald-700"
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={!transcript.trim()}
                    aria-label="Parse spoken phrase"
                    className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'आगे बढ़ें' : 'Next'}</span>
                  </button>
                </form>

                {/* Quick Voice Simulation Chips */}
                <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
                  {[
                    'Sharma dukan se 20 kilo shakkar 880 rupaye me cash laye',
                    'शर्मा दुकान से 20 किलो शक्कर 880 में',
                    'GPay se 250 doodh ke liye',
                    'Ramesh ko 500 udhaar diye',
                  ].map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => processTranscriptToReview(phrase)}
                      className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
                    >
                      "{phrase}"
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Compact "Review & Confirm" Card */
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{getTranslation(lang, 'reviewAndConfirm')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={beginListening}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{getTranslation(lang, 'tryAgain')}</span>
                  </button>
                </div>

                {/* Heard Quote */}
                <div className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs text-slate-700 italic">
                  "{transcript}"
                </div>

                {/* Extracted Details Card */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                    <div>
                      <span className="text-[11px] font-medium text-slate-500 block">
                        {getTranslation(lang, 'amount')}
                      </span>
                      <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {formatIndianCurrency(parsedAmount)}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                        parsedType === 'INCOME'
                          ? 'bg-emerald-100 text-emerald-800'
                          : parsedType === 'UDHAAR_GIVEN' || parsedType === 'UDHAAR_TAKEN'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {getTypeBadgeLabel(parsedType)}
                    </span>
                  </div>

                  {/* Extracted Itemized Breakdown */}
                  {(parsedItemName || parsedShopName) && (
                    <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
                      {parsedItemName && (
                        <div>
                          <span className="text-[10px] font-bold text-emerald-700 block">
                            {lang === 'hi' ? 'सामान व मात्रा' : 'Item & Qty'}
                          </span>
                          <span className="font-black text-slate-900">
                            {parsedItemName}
                            {parsedQuantity
                              ? ` (${parsedQuantity} ${formatUnitShort(parsedUnit, lang)}${
                                  parsedRate ? ` × ₹${parsedRate}` : ''
                                })`
                              : ''}
                          </span>
                        </div>
                      )}
                      {parsedShopName && (
                        <div>
                          <span className="text-[10px] font-bold text-emerald-700 block">
                            {lang === 'hi' ? 'दुकान / स्थान' : 'Shop / Vendor'}
                          </span>
                          <span className="font-black text-slate-900">🏪 {parsedShopName}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-400 block">
                        {getTranslation(lang, 'category')}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {lang === 'hi'
                          ? selectedCategory?.hindiName || selectedCategory?.name
                          : selectedCategory?.name || 'General / Others'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">
                        {getTranslation(lang, 'paymentWallet')}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {selectedWallet?.name || 'Cash / Rokda'}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[11px] text-slate-400 block">
                        {getTranslation(lang, 'noteDetails')}
                      </span>
                      <span className="font-medium text-slate-700">{parsedNote}</span>
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    className="px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{getTranslation(lang, 'editButton')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmAndSave}
                    className="flex-1 py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-transform active:scale-98 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{getTranslation(lang, 'confirmAndSave')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Tab 2: 🤖 AI से पूछें (Ask Hisab AI) */
          <div className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto pt-4 px-4 pb-4 space-y-3 bg-slate-50/50 max-h-[48vh]">
              {chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-start gap-2.5 ${
                    m.sender === 'user' ? 'flex-row-reverse' : ''
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs ${
                      m.sender === 'ai'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    {m.sender === 'ai' ? (
                      <Bot className="w-4 h-4" />
                    ) : (
                      <User className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed max-w-[82%] whitespace-pre-line ${
                      m.sender === 'ai'
                        ? 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                        : 'bg-emerald-600 text-white font-medium'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <div className="px-4 py-2 border-t border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {(lang === 'hi'
                ? [
                    'इस महीने कितना खर्च हुआ?',
                    '200 चाय के लिखो',
                    'उधार कितना बाकी है?',
                    'किस कैटेगरी में सबसे ज्यादा खर्च है?',
                  ]
                : [
                    'Is mahine kitna kharch hua?',
                    '200 chai ke likho',
                    'Udhaar kitna hai?',
                    'Kis category me sabse zyada kharch hai?',
                  ]
              ).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleSendChat(s)}
                  className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-[11px] font-medium text-slate-700 whitespace-nowrap transition-colors shrink-0 cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat(chatQuestion);
              }}
              className="p-3.5 border-t border-slate-100 bg-white flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={chatQuestion}
                onChange={(e) => setChatQuestion(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'पूछें या लिखें: "200 चाय के लिखो"...'
                    : 'Ask or type "200 chai ke likho"...'
                }
                className="flex-1 px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
              />
              <button
                type="submit"
                disabled={!chatQuestion.trim()}
                aria-label="Send AI question"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'पूछें' : 'Ask'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
