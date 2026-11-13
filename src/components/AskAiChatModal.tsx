import React, { useState } from 'react';
import { X, Sparkles, Send, Bot, User } from 'lucide-react';
import { Wallet, Category, Transaction, Workspace, Language } from '../types';
import { formatIndianCurrency } from '../utils/formatters';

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
}) => {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'ai',
      text:
        lang === 'hi'
          ? `नमस्ते! मैं आपके "${workspace.name}" स्पेस का स्मार्ट हिसाब सहायक हूँ। आप मुझसे अपने बैलेंस, इस महीने के खर्च, या उधार के बारे में कुछ भी पूछ सकते हैं।`
          : `Hi! I'm your Hisab AI assistant for the "${workspace.name}" space. Ask me anything about your balances, monthly spending, top categories, or pending Udhaar.`,
    },
  ]);

  if (!isOpen) return null;

  const generateSmartAnswer = (q: string): string => {
    const lower = q.toLowerCase();
    const catMap = new Map(categories.map((c) => [c.id, c]));

    // 1. Balance / Wallets query
    if (lower.includes('balance') || lower.includes('wallet') || lower.includes('बैलेंस') || lower.includes('kitna paisa')) {
      const walletSummary = wallets
        .map((w) => `${w.name}: ${formatIndianCurrency(w.initialBalance)}`)
        .join(' · ');
      return lang === 'hi'
        ? `"${workspace.name}" में आपका कुल बैलेंस ${formatIndianCurrency(totalBalance)} है। वॉलेट अनुसार विवरण: ${walletSummary || 'कोई वॉलेट नहीं'}।`
        : `Your current ${workspace.name} Balance is ${formatIndianCurrency(totalBalance)}. Breakdown by wallet: ${walletSummary || 'No wallets'}.`;
    }

    // 2. Top Category / Where did I spend most
    if (lower.includes('category') || lower.includes('most') || lower.includes('highest') || lower.includes('कहाँ') || lower.includes('किस')) {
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
      const catName = lang === 'hi' ? topCat?.hindiName || topCat?.name : topCat?.name || 'General';
      return lang === 'hi'
        ? `आपका सबसे अधिक खर्च "${catName}" श्रेणी में ${formatIndianCurrency(topAmt)} हुआ है (कुल खर्च: ${formatIndianCurrency(monthlyExpense)})।`
        : `Your highest spending category in ${workspace.name} is "${catName}" at ${formatIndianCurrency(topAmt)} (Selected month spent: ${formatIndianCurrency(monthlyExpense)}).`;
    }

    // 3. Udhaar / Lending query
    if (lower.includes('udhaar') || lower.includes('lent') || lower.includes('borrow') || lower.includes('उधार')) {
      const given = transactions
        .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
        .reduce((acc, t) => acc + t.amount, 0);
      const taken = transactions
        .filter((t) => t.type === 'UDHAAR_TAKEN' && !t.isSettled)
        .reduce((acc, t) => acc + t.amount, 0);
      return lang === 'hi'
        ? `उधार खाता स्थिति — आपको लेने हैं (You Lent): ${formatIndianCurrency(given)} · आपको देने हैं (You Borrowed): ${formatIndianCurrency(taken)}।`
        : `Udhaar Status in ${workspace.name} — You Lent (to receive): ${formatIndianCurrency(given)} · You Borrowed (to pay): ${formatIndianCurrency(taken)}.`;
    }

    // 4. Default Spend / Income / Savings overview
    const net = monthlyIncome - monthlyExpense;
    return lang === 'hi'
      ? `"${workspace.name}" का सारांश: कुल बैलेंस ${formatIndianCurrency(totalBalance)} · इस महीने का खर्च ${formatIndianCurrency(monthlyExpense)} · आमदनी ${formatIndianCurrency(monthlyIncome)} · शुद्ध बचत ${formatIndianCurrency(net)} (कुल ${transactions.length} लेन-देन)।`
      : `Summary for "${workspace.name}": Total Balance is ${formatIndianCurrency(totalBalance)} · Spent: ${formatIndianCurrency(monthlyExpense)} · Income: ${formatIndianCurrency(monthlyIncome)} · Net Savings: ${formatIndianCurrency(net)} across ${transactions.length} transactions.`;
  };

  const handleAsk = (textToAsk: string) => {
    const clean = textToAsk.trim();
    if (!clean) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean,
    };
    const aiMsg: ChatMessage = {
      id: `a-${Date.now() + 1}`,
      sender: 'ai',
      text: generateSmartAnswer(clean),
    };
    setMessages((prev) => [...prev, userMsg, aiMsg]);
    setQuestion('');
  };

  const suggestions =
    lang === 'hi'
      ? [
          'मेरा कुल बैलेंस और वॉलेट स्थिति क्या है?',
          'इस महीने सबसे ज्यादा खर्च किस श्रेणी में हुआ?',
          'मेरा उधार खाता (लेना/देना) कितना बाकी है?',
          'इस महीने की कुल बचत और खर्च बताएं',
        ]
      : [
          'What is my current balance across wallets?',
          'Which category has the highest spending?',
          'How much pending Udhaar do I have?',
          'Show my monthly expense & savings summary',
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
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'hi' ? 'Ask AI · स्मार्ट हिसाब चैट' : 'Ask AI · Smart Hisab Assistant'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'hi'
                  ? `सक्रिय स्पेस: ${workspace.name} (100% ऑन-डिवाइस विश्लेषण)`
                  : `Scoped to ${workspace.name} Space · Instant insights`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask AI Chat"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50 max-h-[55vh]">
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
                className={`px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed max-w-[82%] ${
                  m.sender === 'ai'
                    ? 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                    : 'bg-emerald-600 text-white font-medium'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
        </div>

        {/* Suggested Prompts */}
        <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => handleAsk(s)}
              className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-[11px] font-medium text-slate-700 whitespace-nowrap transition-colors shrink-0"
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
                ? 'अपने खर्च या बैलेंस के बारे में पूछें...'
                : 'Ask about your expenses, balances, or Udhaar...'
            }
            className="flex-1 px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
          />
          <button
            type="submit"
            disabled={!question.trim()}
            aria-label="Send question"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'पूछें' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
