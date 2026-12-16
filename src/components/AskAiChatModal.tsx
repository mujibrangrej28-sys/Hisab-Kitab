import React, { useState, useEffect, useRef } from 'react';
import { X, Sparkles, Send, Bot, User } from 'lucide-react';
import { Wallet, Category, Transaction, Workspace, Language } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { parseHinglishText } from '../utils/nlpParser';
import { formatUnitShort } from '../utils/localHisabAI';
import {
  askGeminiHisabAssistant,
} from '../utils/geminiClient';
import {
  getHonestAiStatusDisplay,
  resolveEffectiveApiKey,
  isAcceptableApiKey,
  type HonestAiStatusDisplay,
} from '../utils/apiOverride';

interface AskAiChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: Workspace;
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  totalBalance: number;
  monthlyExpense: number;
  monthlyIncome: number;
  lang: Language;
  onAddTransaction?: (tx: Transaction) => void;
}

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
}

export const AskAiChatModal: React.FC<AskAiChatModalProps> = ({
  isOpen,
  onClose,
  workspace,
  wallets,
  categories,
  transactions,
  totalBalance,
  monthlyExpense,
  monthlyIncome,
  lang,
  onAddTransaction,
}) => {
  const [question, setQuestion] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [honestStatus, setHonestStatus] = useState<HonestAiStatusDisplay>(() =>
    getHonestAiStatusDisplay()
  );

  const buildWelcomeMessage = (wsName: string, currentLang: Language): ChatMessage => ({
    id: 'welcome',
    sender: 'ai',
    text:
      currentLang === 'hi'
        ? `नमस्ते! मैं आपके "${wsName}" स्पेस का स्मार्ट हिसाब सहायक हूँ। आप मुझसे अपने बैलेंस, इस महीने के खर्च, किसी सामान ("शक्कर कितने की लाए?") या उधार के बारे में पूछ सकते हैं, या सीधे कहें: "300 रुपये शक्कर के लिख दो"।`
        : `Hi! I'm your Hisab AI assistant for the "${wsName}" space. Ask me about your balances, monthly spending, item costs ("शक्कर कितने की लाए?"), or Udhaar, or say "300 रुपये शक्कर के लिख दो" to log an entry directly.`,
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    buildWelcomeMessage(workspace.name, lang),
  ]);

  // Dynamically keep the welcome message synced to the active Space name & language
  useEffect(() => {
    setMessages((prev) => {
      const updatedWelcome = buildWelcomeMessage(workspace.name, lang);
      if (prev.length <= 1) {
        return [updatedWelcome];
      }
      return [updatedWelcome, ...prev.slice(1)];
    });
  }, [workspace.id, workspace.name, lang]);

  // Auto-scroll to latest message when opened or when messages change
  useEffect(() => {
    if (isOpen) {
      setHonestStatus(getHonestAiStatusDisplay());
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  if (!isOpen) return null;

  /**
   * Builds a rich live context string of the active Space's wallet balances,
   * monthly totals, pending Udhaar, and itemized transactions (including item details & shop names).
   */
  const buildLiveSpaceContext = (): string => {
    const walletStr = wallets
      .map((w) => `${w.name} (${w.type}): ₹${w.initialBalance}`)
      .join(', ');

    const givenUdhaar = transactions
      .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
      .reduce((acc, t) => acc + t.amount, 0);
    const takenUdhaar = transactions
      .filter((t) => t.type === 'UDHAAR_TAKEN' && !t.isSettled)
      .reduce((acc, t) => acc + t.amount, 0);

    const recentTxLines = transactions
      .slice(0, 40)
      .map((tx) => {
        const d = new Date(tx.timestamp).toISOString().split('T')[0];
        const itemsStr =
          tx.items && tx.items.length > 0
            ? tx.items
                .map(
                  (it) =>
                    `${it.itemName} (${it.quantity}${it.unit}, rate ₹${it.rate}, price ₹${it.amount})`
                )
                .join(' + ')
            : tx.itemName
            ? `${tx.itemName} (${tx.quantity || 1}${tx.unit || 'pcs'}, ₹${tx.amount})`
            : tx.vendor || tx.note || 'Entry';
        const shopStr = tx.shopName ? ` [Shop: ${tx.shopName}]` : '';
        return `- [${d}] ${tx.type}: ₹${tx.amount} | ${itemsStr}${shopStr}`;
      })
      .join('\n');

    return [
      `Active Space/Khata: "${workspace.name}"`,
      `Total Balance: ₹${totalBalance}`,
      `Wallets: ${walletStr || 'None'}`,
      `Monthly Expense: ₹${monthlyExpense} | Monthly Income: ₹${monthlyIncome}`,
      `Pending Udhaar — To Receive (Lent): ₹${givenUdhaar} | To Pay (Borrowed): ₹${takenUdhaar}`,
      `Live Transactions (${transactions.length} total):\n${recentTxLines || 'No transactions recorded yet.'}`,
    ].join('\n');
  };

  const generateSmartAnswer = (q: string): string => {
    const trimmed = q.trim();
    const lower = trimmed.toLowerCase();
    const catMap = new Map(categories.map((c) => [c.id, c]));

    // 1. Friendly Greeting Intent ("Hi", "Hello", "Namaste", "Hey")
    if (
      /^(\s*)(hi+|hello+|hey+|namaste|namaskar|hola|ram ram|jai shree krishna|salam|नमस्ते|हेलो|हाय)(\s*[!.,?]*)$/i.test(
        trimmed
      )
    ) {
      return lang === 'hi'
        ? `नमस्ते! 👋 मैं आपके "${workspace.name}" स्पेस के लिए तैयार हूँ। आप पूछ सकते हैं:\n• "मेरा कुल खर्च कितना है?"\n• "शक्कर कितने की लाए?"\n• या सीधे लिखें: "300 रुपये शक्कर के लिख दो"`
        : `Hello! 👋 I'm ready to help with your "${workspace.name}" space. Try asking:\n• "Is mahine kitna kharch hua?"\n• "Shakkar kitne ki laye?"\n• Or log directly: "300 rupaye shakkar ke likh do"`;
    }

    // 2. Action Command Intent (e.g., "300 रुपये शक्कर के लिख दो", "200 chai ke likho")
    const isQuestion =
      /[?？]/.test(trimmed) ||
      /\b(kitna|kitne|kaha|kahan|kis|kaun|kya|kab|how much|which|what|where|summary|status|batao|बताओ|कितना|कितने|किस|कहाँ)\b/i.test(
        lower
      );
    const hasActionVerb =
      /\b(likho|likh|likhdo|add|jodo|dal|daal|save|entry|log|diye|diya|liye|liya|aayi|aaya|paid|spent|लिखो|लिख|जोड़ो)\b/i.test(
        lower
      );

    const parsed = parseHinglishText(trimmed);
    if (!isQuestion && parsed.amount && parsed.amount > 0 && (hasActionVerb || parsed.confidence >= 0.7)) {
      const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
      const matchedWallet =
        (parsed.walletSuggestion &&
          wallets.find((w) =>
            w.name.toLowerCase().includes(parsed.walletSuggestion!.toLowerCase())
          )) ||
        cashWallet;

      const generalCat =
        categories.find((c) => c.name.toLowerCase().includes('general')) ||
        categories[0];
      const matchedCat =
        (parsed.categorySuggestion &&
          categories.find((c) =>
            c.name.toLowerCase().includes(parsed.categorySuggestion!.toLowerCase())
          )) ||
        generalCat;

      const entryNote =
        parsed.itemName ||
        parsed.vendor ||
        parsed.categorySuggestion ||
        trimmed
          .replace(/\b(likho|likh|add|karo|jodo|save|entry|rs\.?|inr|₹|\d+)\b/gi, '')
          .trim() ||
        'Hisab Entry';

      if (onAddTransaction) {
        const newTx: Transaction = {
          id: `tx-ai-${Date.now()}`,
          workspaceId: workspace.id,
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
        onAddTransaction(newTx);

        const typeLabel =
          parsed.type === 'INCOME'
            ? lang === 'hi'
              ? 'पैसा आया'
              : 'Income'
            : parsed.type === 'UDHAAR_GIVEN'
            ? lang === 'hi'
              ? 'उधार दिया'
              : 'Udhaar Given'
            : parsed.type === 'UDHAAR_TAKEN'
            ? lang === 'hi'
              ? 'उधार लिया'
              : 'Udhaar Taken'
            : lang === 'hi'
            ? 'खर्च'
            : 'Expense';

        const qtyBadge =
          parsed.quantity && parsed.unit
            ? ` (${parsed.quantity} ${formatUnitShort(parsed.unit, lang)})`
            : '';
        const shopBadge = parsed.shopName ? ` · 🏪 ${parsed.shopName}` : '';

        return lang === 'hi'
          ? `✅ "${workspace.name}" में ${formatIndianCurrency(parsed.amount)} (${typeLabel}) — "${entryNote}${qtyBadge}"${shopBadge} [${matchedWallet?.name || 'नकद'}] सफलतापूर्वक दर्ज कर लिया गया है!`
          : `✅ Added ${formatIndianCurrency(parsed.amount)} (${typeLabel}) for "${entryNote}${qtyBadge}"${shopBadge} via ${matchedWallet?.name || 'Cash'} in "${workspace.name}"!`;
      }
    }

    // 3. Item-specific lookup (e.g., "शक्कर कितने की लाए?", "नमकीन पर कितना खर्च हुआ?")
    const matchedItemRecords: { itemName: string; qty: number; unit: string; amount: number; shop?: string }[] = [];
    for (const tx of transactions) {
      if (tx.items && tx.items.length > 0) {
        for (const it of tx.items) {
          if (it.itemName && lower.includes(it.itemName.toLowerCase())) {
            matchedItemRecords.push({
              itemName: it.itemName,
              qty: it.quantity,
              unit: formatUnitShort(it.unit, lang),
              amount: it.amount,
              shop: tx.shopName,
            });
          }
        }
      } else if (tx.itemName && lower.includes(tx.itemName.toLowerCase())) {
        matchedItemRecords.push({
          itemName: tx.itemName,
          qty: tx.quantity || 1,
          unit: formatUnitShort(tx.unit, lang),
          amount: tx.amount,
          shop: tx.shopName,
        });
      }
    }
    if (matchedItemRecords.length > 0) {
      const totalItemAmt = matchedItemRecords.reduce((s, r) => s + r.amount, 0);
      const details = matchedItemRecords
        .map((r) => `${r.itemName} ${r.qty}${r.unit} = ₹${r.amount}${r.shop ? ` (${r.shop})` : ''}`)
        .join(', ');
      return lang === 'hi'
        ? `"${workspace.name}" में पाया गया विवरण: ${details} (कुल: ${formatIndianCurrency(totalItemAmt)})।`
        : `Found in "${workspace.name}": ${details} (Total: ${formatIndianCurrency(totalItemAmt)}).`;
    }

    // 4. Top Category Query
    if (
      lower.includes('category') ||
      lower.includes('zyada') ||
      lower.includes('jyada') ||
      lower.includes('most') ||
      lower.includes('highest') ||
      lower.includes('कहाँ') ||
      lower.includes('किस') ||
      lower.includes('कैटेगरी') ||
      lower.includes('श्रेणी')
    ) {
      const expenses = transactions.filter((t) => t.type === 'EXPENSE');
      if (expenses.length === 0) {
        return lang === 'hi'
          ? `अभी "${workspace.name}" में कोई खर्च दर्ज नहीं है।`
          : `No expenses have been logged in "${workspace.name}" yet.`;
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
        lang === 'hi'
          ? topCat?.hindiName || topCat?.name || 'सामान्य'
          : topCat?.name || 'General';
      return lang === 'hi'
        ? `"${workspace.name}" में आपका सबसे अधिक खर्च "${catName}" श्रेणी में ${formatIndianCurrency(topAmt)} हुआ है (कुल मासिक खर्च: ${formatIndianCurrency(monthlyExpense)})।`
        : `Your highest spending category in "${workspace.name}" is "${catName}" at ${formatIndianCurrency(topAmt)} (Total monthly spent: ${formatIndianCurrency(monthlyExpense)}).`;
    }

    // 5. Udhaar / Lending Query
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
        ? `"${workspace.name}" उधार खाता स्थिति — आपको लेने हैं: ${formatIndianCurrency(given)} · आपको देने हैं: ${formatIndianCurrency(taken)}।`
        : `Udhaar Status in "${workspace.name}" — You Lent (to receive): ${formatIndianCurrency(given)} · You Borrowed (to pay): ${formatIndianCurrency(taken)}.`;
    }

    // 6. Monthly Spending Query
    if (
      lower.includes('kharch') ||
      lower.includes('spent') ||
      lower.includes('expense') ||
      lower.includes('mahine') ||
      lower.includes('month') ||
      lower.includes('खर्च') ||
      lower.includes('महीने')
    ) {
      const expenseCount = transactions.filter((t) => t.type === 'EXPENSE').length;
      return lang === 'hi'
        ? `"${workspace.name}" में इस महीने कुल खर्च ${formatIndianCurrency(monthlyExpense)} है (${expenseCount} खर्च एंट्री) और कुल आमदनी ${formatIndianCurrency(monthlyIncome)} है।`
        : `In "${workspace.name}", your spending this month is ${formatIndianCurrency(monthlyExpense)} across ${expenseCount} expense entries, and total income is ${formatIndianCurrency(monthlyIncome)}.`;
    }

    // 7. Balance / Wallets Query
    if (
      lower.includes('balance') ||
      lower.includes('wallet') ||
      lower.includes('बैलेंस') ||
      lower.includes('kitna paisa')
    ) {
      const walletSummary = wallets
        .map((w) => `${w.name}: ${formatIndianCurrency(w.initialBalance)}`)
        .join(' · ');
      return lang === 'hi'
        ? `"${workspace.name}" में आपका कुल बैलेंस ${formatIndianCurrency(totalBalance)} है। वॉलेट अनुसार विवरण: ${walletSummary || 'कोई वॉलेट नहीं'}।`
        : `Your current "${workspace.name}" Balance is ${formatIndianCurrency(totalBalance)}. Breakdown by wallet: ${walletSummary || 'No wallets'}.`;
    }

    // 8. Helpful Contextual Fallback
    const net = monthlyIncome - monthlyExpense;
    return lang === 'hi'
      ? `"${workspace.name}" का सारांश: कुल बैलेंस ${formatIndianCurrency(totalBalance)} · इस महीने का खर्च ${formatIndianCurrency(monthlyExpense)} · आमदनी ${formatIndianCurrency(monthlyIncome)} · शुद्ध बचत ${formatIndianCurrency(net)}। (नया हिसाब जोड़ने के लिए लिखें: "300 रुपये शक्कर के लिख दो")`
      : `Summary for "${workspace.name}": Total Balance is ${formatIndianCurrency(totalBalance)} · Spent: ${formatIndianCurrency(monthlyExpense)} · Income: ${formatIndianCurrency(monthlyIncome)} · Net Savings: ${formatIndianCurrency(net)}. (Tip: Type "300 rupaye shakkar ke likh do" to log an expense directly!)`;
  };

  const handleAsk = async (textToAsk: string) => {
    const clean = textToAsk.trim();
    if (!clean || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean,
    };

    const aiMsgId = `a-${Date.now() + 1}`;
    setQuestion('');

    // Primary Path: Call configured Direct Client-Side AI Router if key is set and device is online
    const hasConfiguredKey = isAcceptableApiKey(resolveEffectiveApiKey());
    if (hasConfiguredKey && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      setIsSending(true);
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: aiMsgId,
          sender: 'ai',
          text:
            lang === 'hi'
              ? `✨ ${honestStatus.providerLabel} सोच रहा है...`
              : `✨ ${honestStatus.providerLabel} is thinking...`,
        },
      ]);

      try {
        const liveContext = buildLiveSpaceContext();
        const timeoutPromise = new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), 25000)
        );
        const geminiRes = await Promise.race([
          askGeminiHisabAssistant(clean, liveContext, lang, (partialReply) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === aiMsgId ? { ...m, text: partialReply } : m))
            );
          }),
          timeoutPromise,
        ]);

        if (geminiRes) {
          if (
            geminiRes.action &&
            geminiRes.action.type === 'ADD_TRANSACTION' &&
            onAddTransaction
          ) {
            const act = geminiRes.action;
            const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
            const onlineWallet = wallets.find((w) => w.type !== 'CASH') || cashWallet;
            const chosenWallet = act.paymentMode === 'UPI' ? onlineWallet : cashWallet;
            const generalCat =
              categories.find((c) => c.name.toLowerCase().includes('general')) ||
              categories[0];

            const q = act.quantity && act.quantity > 0 ? act.quantity : 1;
            const u = act.unit || 'kg';
            const r =
              act.rate && act.rate > 0
                ? act.rate
                : Number(((act.amount || 0) / q).toFixed(2));
            const itemLabel = act.itemName || act.vendor || clean;

            const newTx: Transaction = {
              id: `tx-gemini-ai-${Date.now()}`,
              workspaceId: workspace.id,
              amount: act.amount || 0,
              type: act.txType || 'EXPENSE',
              timestamp: Date.now(),
              walletId: chosenWallet?.id || 'w-cash',
              categoryId: generalCat?.id || 'c-general',
              vendor: itemLabel,
              shopName: act.shopName || undefined,
              itemName: act.itemName || itemLabel,
              quantity: q,
              unit: u,
              rate: r,
              items: [
                {
                  id: `item-ai-${Date.now()}`,
                  itemName: act.itemName || itemLabel,
                  quantity: q,
                  unit: u,
                  rate: r,
                  amount: act.amount || 0,
                },
              ],
              note: clean,
              isVoiceLogged: false,
              isSmsParsed: false,
              isSettled:
                act.txType === 'UDHAAR_GIVEN' || act.txType === 'UDHAAR_TAKEN'
                  ? false
                  : undefined,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            onAddTransaction(newTx);
          }

          setMessages((prev) =>
            prev.map((m) => (m.id === aiMsgId ? { ...m, text: geminiRes.reply } : m))
          );
          return;
        }

        // If Gemini call failed or timed out, fall back immediately to local smart parser
        const fallbackReply = generateSmartAnswer(clean);
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: fallbackReply } : m))
        );
      } catch {
        const fallbackReply = generateSmartAnswer(clean);
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: fallbackReply } : m))
        );
      } finally {
        setHonestStatus(getHonestAiStatusDisplay());
        setIsSending(false);
      }
      return;
    }

    // Offline Fallback: Local intent & analytics engine
    const localReply = generateSmartAnswer(clean);
    setMessages((prev) => [...prev, userMsg, { id: aiMsgId, sender: 'ai', text: localReply }]);
  };

  const suggestions =
    lang === 'hi'
      ? [
          'मेरा कुल खर्च कितना है?',
          'शक्कर कितने की लाए?',
          '300 रुपये शक्कर के लिख दो',
          'मेरा उधार कितना है?',
        ]
      : [
          'Is mahine kitna kharch hua?',
          'Shakkar kitne ki laye?',
          '300 rupaye shakkar ke likh do',
          'Udhaar kitna hai?',
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ask AI Financial Assistant"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {lang === 'hi' ? 'Ask AI · स्मार्ट हिसाब चैट' : 'Ask AI · Smart Hisab Assistant'}
                </h3>
                <span
                  data-testid="ask-ai-status-badge"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black max-w-full truncate ${
                    honestStatus.connected
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-rose-100 text-rose-800 border-rose-300'
                  }`}
                >
                  <span className="truncate">{honestStatus.badgeText}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {lang === 'hi'
                  ? `सक्रिय खाता: ${workspace.name} · ${honestStatus.providerLabel} (${honestStatus.model})`
                  : `Scoped to ${workspace.name} Space · ${honestStatus.providerLabel} (${honestStatus.model})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask AI Chat"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages Feed (with pt-4 overflow-y-auto so top chat bubble is never clipped) */}
        <div className="flex-1 overflow-y-auto pt-4 px-4 pb-4 space-y-3 bg-slate-50/50 max-h-[55vh]">
          {messages.map((m) => (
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
                {m.sender === 'ai' ? <Bot className="w-4 h-4" /> : <User className="w-3.5 h-3.5" />}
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
          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Prompts */}
        <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={isSending}
              onClick={() => handleAsk(s)}
              className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-[11px] font-medium text-slate-700 whitespace-nowrap transition-colors shrink-0 cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(question);
          }}
          className="p-3.5 border-t border-slate-100 bg-white flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'पूछें या लिखें: "300 रुपये शक्कर के लिख दो"...'
                : 'Ask a question or type "300 rupaye shakkar ke likh do"...'
            }
            className="flex-1 px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
          />
          <button
            type="submit"
            disabled={!question.trim() || isSending}
            aria-label="Send question"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'पूछें' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
