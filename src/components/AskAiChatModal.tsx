import React, { useState, useEffect, useRef } from 'react';
import { X, Send, User, Mic, Palette } from 'lucide-react';
import { Wallet, Category, Transaction, Workspace, Language, TransactionType, ItemUnit, Member } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { parseHinglishText } from '../utils/nlpParser';
import { formatUnitShort } from '../utils/localHisabAI';
import {
  streamFastHisabAi,
  checkServerGeminiStatus,
} from '../utils/geminiClient';
import {
  getHonestAiStatusDisplay,
  type HonestAiStatusDisplay,
} from '../utils/apiOverride';
import {
  FAST_BOT_SYSTEM_PROMPT,
  routeLayer1Local,
  stripCmdTagForDisplay,
  parseCmdEndTag,
  buildCompactFastAiContext,
  findTargetTransactionsForCommand,
  sanitizeLayer2Transaction,
  type FastBotCommand,
  type FastBotNavTab,
} from '../utils/fastBotRouter';
import {
  BOT_ACCENT_STYLES,
  BOT_ICON_OPTIONS,
  saveBotProfile,
  type BotProfile,
  type BotIconId,
  type BotAccentId,
} from '../utils/botProfile';
import { BotBadge } from './BotAvatar';
import { useSharedVoiceController } from '../hooks/useSharedVoiceController';
import {
  loadMemberProfiles,
  loadBoughtForExtras,
  loadDefaultPaidByMemberId,
  getDefaultPaidByName,
  findMemberIdByNameOrAlias,
  type MemberProfile,
} from '../utils/memberOptions';

interface AskAiChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: Workspace;
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  members?: Member[];
  memberProfiles?: MemberProfile[];
  boughtForExtras?: string[];
  defaultPaidByMemberId?: string;
  transactions: Transaction[];
  totalBalance: number;
  monthlyExpense: number;
  monthlyIncome: number;
  lang: Language;
  botProfile: BotProfile;
  onBotProfileChange: (profile: BotProfile) => void;
  onAddTransaction?: (tx: Transaction) => void;
  onUpdateTransaction?: (tx: Transaction) => void;
  onDeleteTransaction?: (id: string) => void;
  onNavigate?: (tab: FastBotNavTab) => void;
  onSwitchSpace?: (spaceName: string) => Workspace | null;
  onChangeSetting?: (setting: 'lang' | 'appMode', value: string) => boolean;
  onOpenScanner?: () => void;
}

interface PendingConfirmState {
  type: 'SETTLE_UDHAAR' | 'DELETE_ENTRY';
  targets: Transaction[];
  resolved?: 'confirmed' | 'cancelled';
}

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  undoTx?: {
    id: string;
    label: string;
    undone?: boolean;
  };
  pendingConfirm?: PendingConfirmState;
}

const QUICK_TAP_PILLS = [
  'बैलेंस बताओ',
  'आज का खर्च',
  '₹100 चाय कैश',
  'बिल स्कैन करो',
];

export const AskAiChatModal: React.FC<AskAiChatModalProps> = ({
  isOpen,
  onClose,
  workspace,
  workspaces,
  wallets,
  categories,
  members = [],
  memberProfiles,
  boughtForExtras,
  defaultPaidByMemberId,
  transactions,
  totalBalance,
  monthlyExpense,
  monthlyIncome,
  lang,
  botProfile,
  onBotProfileChange,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onNavigate,
  onSwitchSpace,
  onChangeSetting,
  onOpenScanner,
}) => {
  const [question, setQuestion] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [showCustomizer, setShowCustomizer] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const handleAskRef = useRef<(text: string, isVoice?: boolean) => void>(() => {});

  const {
    isStarting,
    isListening,
    voiceError,
    setVoiceError,
    startVoice,
    stopVoice,
    cancelVoiceImmediate,
    toggleVoice,
  } = useSharedVoiceController({
    onPartialResult: (partial) => {
      setQuestion(partial);
    },
    onResult: (finalText) => {
      handleAskRef.current(finalText, true);
    },
    onFallbackToKeyboard: () => {
      inputRef.current?.focus();
    },
  });

  const [honestStatus, setHonestStatus] = useState<HonestAiStatusDisplay>(() =>
    getHonestAiStatusDisplay()
  );

  const theme = BOT_ACCENT_STYLES[botProfile.accentColor] || BOT_ACCENT_STYLES.emerald;

  const buildWelcomeMessage = (
    wsName: string,
    currentLang: Language,
    botName: string
  ): ChatMessage => ({
    id: 'welcome',
    sender: 'ai',
    text:
      currentLang === 'hi'
        ? `नमस्ते! मैं ${botName} हूँ (${wsName})। टाइप या बोलकर पूछें — "150 दूध कैश", "बैलेंस बताओ", "उधार खाता", या कोई भी हिसाब सवाल।`
        : `Hi! I'm ${botName} (${wsName}). Try "150 milk cash", "balance", "udhaar", or ask any Hisab question.`,
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    buildWelcomeMessage(workspace.name, lang, botProfile.name),
  ]);

  useEffect(() => {
    setMessages((prev) => {
      const updatedWelcome = buildWelcomeMessage(workspace.name, lang, botProfile.name);
      if (prev.length <= 1) return [updatedWelcome];
      return [updatedWelcome, ...prev.slice(1)];
    });
  }, [workspace.id, workspace.name, lang, botProfile.name]);

  useEffect(() => {
    if (isOpen) {
      setHonestStatus(getHonestAiStatusDisplay());
      void checkServerGeminiStatus().then(() => {
        setHonestStatus(getHonestAiStatusDisplay());
      });
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else {
      cancelVoiceImmediate();
      streamAbortRef.current?.abort();
      streamAbortRef.current = null;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingMsgId(null);
    }
  }, [isOpen, cancelVoiceImmediate]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      cancelVoiceImmediate();
      streamAbortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [cancelVoiceImmediate]);

  if (!isOpen) return null;

  const normalizeTxUnit = (rawUnit?: unknown): ItemUnit => {
    const u = String(rawUnit || '').trim().toLowerCase();
    if (u === 'kg') return 'kg';
    if (u === 'gm') return 'gm';
    if (u === 'ltr' || u === 'l') return 'ltr';
    if (u === 'ml') return 'ml';
    if (u === 'pkt' || u === 'packet' || u === 'packets' || u === 'pack' || u === 'पैकेट' || u === 'पैकिट' || u === 'पैक') return 'pkt';
    if (u === 'bag') return 'bag';
    return 'pcs';
  };

  const getEffectiveMemberProfiles = (): MemberProfile[] =>
    memberProfiles && memberProfiles.length > 0 ? memberProfiles : loadMemberProfiles();
  const getEffectiveBoughtForExtras = (): string[] =>
    boughtForExtras && boughtForExtras.length > 0 ? boughtForExtras : loadBoughtForExtras();
  const getEffectiveDefaultPaidById = (): string | undefined =>
    defaultPaidByMemberId ?? loadDefaultPaidByMemberId();

  const createAndSaveEntry = (params: {
    txType: TransactionType;
    amount: number;
    label: string;
    paymentMode: 'CASH' | 'UPI' | 'BANK' | 'CARD';
    quantity?: number;
    unit?: string;
    rate?: number;
    shopName?: string;
    rawNote: string;
    isVoice?: boolean;
    timestamp?: number;
    updatedAt?: string;
    spaceId?: string;
    paidBy?: string;
    boughtFor?: string;
    billingPeriod?: string;
  }): Transaction | null => {
    if (!onAddTransaction || !Number.isFinite(params.amount) || params.amount <= 0) return null;

    const effProfiles = getEffectiveMemberProfiles();
    const effPaidBy =
      params.paidBy || getDefaultPaidByName(effProfiles, getEffectiveDefaultPaidById());
    const paidByMemberId = findMemberIdByNameOrAlias(effPaidBy, members, effProfiles);
    const isHousehold =
      !params.boughtFor || params.boughtFor.trim().toLowerCase() === 'entire household';
    const boughtForMemberId = isHousehold
      ? undefined
      : findMemberIdByNameOrAlias(params.boughtFor, members, effProfiles);

    const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
    const bankWallet = wallets.find((w) => w.type === 'BANK_ACCOUNT');
    const cardWallet = wallets.find((w) => w.type === 'CREDIT_CARD');
    const onlineWallet =
      wallets.find((w) => w.type === 'UPI' || w.type === 'WALLET') ||
      bankWallet ||
      wallets.find((w) => w.type !== 'CASH') ||
      cashWallet;
    const chosenWallet =
      params.paymentMode === 'BANK'
        ? bankWallet || onlineWallet
        : params.paymentMode === 'CARD'
          ? cardWallet || onlineWallet
          : params.paymentMode === 'UPI'
            ? onlineWallet
            : cashWallet;
    const generalCat =
      categories.find((c) => c.name.toLowerCase().includes('general')) || categories[0];

    const isUdhaar =
      params.txType === 'UDHAAR_GIVEN' || params.txType === 'UDHAAR_TAKEN';

    const cleanAmount = Number(params.amount.toFixed(2));
    const cleanQty = params.quantity && params.quantity > 0 ? params.quantity : 1;
    const cleanUnit = normalizeTxUnit(params.unit);
    const cleanRate = params.rate && params.rate > 0 ? Number(params.rate.toFixed(2)) : cleanAmount;
    const ts =
      typeof params.timestamp === 'number' && Number.isFinite(params.timestamp)
        ? params.timestamp
        : Date.now();
    const updatedIso = params.updatedAt || new Date().toISOString();
    const nowMs = Date.now();

    const newTx: Transaction = {
      id: `tx-fast-${nowMs}-${Math.floor(Math.random() * 1000)}`,
      workspaceId: params.spaceId || workspace.id,
      amount: cleanAmount,
      type: params.txType,
      timestamp: ts,
      walletId: chosenWallet?.id || 'w-cash',
      categoryId: generalCat?.id || 'c-general',
      paidByMemberId: isUdhaar ? undefined : paidByMemberId,
      boughtForMemberId: isUdhaar ? undefined : boughtForMemberId,
      paidBy: isUdhaar ? undefined : effPaidBy,
      boughtFor: isUdhaar ? undefined : params.boughtFor || undefined,
      vendor: params.label,
      shopName: params.shopName || undefined,
      itemName: isUdhaar ? undefined : params.label,
      quantity: isUdhaar ? undefined : cleanQty,
      unit: isUdhaar ? undefined : cleanUnit,
      rate: isUdhaar ? undefined : cleanRate,
      items: isUdhaar
        ? undefined
        : [
            {
              id: `item-fast-${nowMs}-${Math.floor(Math.random() * 1000)}`,
              itemName: params.label,
              quantity: cleanQty,
              unit: cleanUnit,
              rate: cleanRate,
              amount: cleanAmount,
            },
          ],
      note: '',
      ...(params.billingPeriod ? { billingPeriod: params.billingPeriod } : {}),
      isVoiceLogged: Boolean(params.isVoice),
      isSmsParsed: false,
      isSettled: isUdhaar ? false : undefined,
      createdAt: nowMs,
      updatedAt: updatedIso,
    };

    onAddTransaction(newTx);
    return newTx;
  };

  const executeLayer2Command = (
    cmd: FastBotCommand,
    rawQuery: string,
    isVoice = false
  ): {
    undoTx?: ChatMessage['undoTx'];
    pendingConfirm?: PendingConfirmState;
  } => {
    const payload = cmd.payload || {};

    if (cmd.type === 'ADD_ENTRY') {
      const sanitized = sanitizeLayer2Transaction(payload, {
        activeSpaceId: workspace.id,
        rawQuery,
        appLang: lang,
        memberProfiles: getEffectiveMemberProfiles(),
        boughtForExtras: getEffectiveBoughtForExtras(),
        defaultPaidByMemberId: getEffectiveDefaultPaidById(),
      });
      if (!sanitized) return {};

      const mode: 'CASH' | 'UPI' | 'BANK' | 'CARD' =
        sanitized.paymentMode === 'upi'
          ? 'UPI'
          : sanitized.paymentMode === 'bank'
            ? 'BANK'
            : sanitized.paymentMode === 'card'
              ? 'CARD'
              : 'CASH';
      const created = createAndSaveEntry({
        txType: sanitized.txType,
        amount: sanitized.amount,
        label: sanitized.itemName,
        paymentMode: mode,
        quantity: Number(payload.quantity) > 0 ? Number(payload.quantity) : undefined,
        unit: typeof payload.unit === 'string' ? payload.unit : undefined,
        rate: Number(payload.rate) > 0 ? Number(payload.rate) : undefined,
        shopName: sanitized.shopName,
        rawNote: '',
        isVoice,
        timestamp: sanitized.timestamp,
        updatedAt: sanitized.updatedAt,
        spaceId: sanitized.spaceId,
        paidBy: sanitized.paidBy,
        boughtFor: sanitized.boughtFor,
        billingPeriod: sanitized.billingPeriod,
      });
      if (created) {
        return { undoTx: { id: created.id, label: `₹${created.amount} ${sanitized.itemName}` } };
      }
      return {};
    }

    if (cmd.type === 'ADD_UDHAAR') {
      const amt = Math.round(Number(payload.amount) || 0);
      const person = String(payload.personName || payload.vendor || 'Person').trim();
      const txType: TransactionType =
        payload.txType === 'UDHAAR_TAKEN' ? 'UDHAAR_TAKEN' : 'UDHAAR_GIVEN';
      const mode: 'CASH' | 'UPI' =
        String(payload.paymentMode || '').toUpperCase() === 'UPI' ? 'UPI' : 'CASH';
      const created = createAndSaveEntry({
        txType,
        amount: amt,
        label: person,
        paymentMode: mode,
        rawNote: '',
      });
      if (created) {
        return { undoTx: { id: created.id, label: `₹${created.amount} ${person}` } };
      }
      return {};
    }

    if (cmd.type === 'SETTLE_UDHAAR' || cmd.type === 'DELETE_ENTRY') {
      const targets = findTargetTransactionsForCommand(cmd, transactions);
      if (targets.length > 0) {
        return {
          pendingConfirm: {
            type: cmd.type,
            targets,
          },
        };
      }
      return {};
    }

    if (cmd.type === 'OPEN_SCANNER') {
      onOpenScanner?.();
      return {};
    }

    if (cmd.type === 'NAVIGATE') {
      const tab = String(payload.tab || 'dashboard') as FastBotNavTab;
      onNavigate?.(tab);
      return {};
    }

    if (cmd.type === 'SWITCH_SPACE') {
      const spaceName = String(payload.spaceName || '').trim();
      if (spaceName) onSwitchSpace?.(spaceName);
      return {};
    }

    if (cmd.type === 'CHANGE_SETTING') {
      const setting = String(payload.setting || '') as 'lang' | 'appMode';
      const value = String(payload.value || '');
      if (setting && value) onChangeSetting?.(setting, value);
      return {};
    }

    return {};
  };

  /**
   * Offline / unconfigured fallback parser so Ask AI remains useful even without a key.
   */
  const generateLocalFallbackAnswer = (q: string): { reply: string; undoTx?: ChatMessage['undoTx'] } => {
    const trimmed = q.trim();
    const lower = trimmed.toLowerCase();

    const isQuestion =
      /[?？]/.test(trimmed) ||
      /\b(kitna|kitne|kaha|kahan|kis|kaun|kya|kab|how much|which|what|where|summary|status|batao)\b/i.test(
        lower
      );
    const hasActionVerb =
      /\b(likho|likh|likhdo|add|jodo|dal|daal|save|entry|log|diye|diya|liye|liya|aayi|aaya|paid|spent|लिखो|लिख|जोड़ो)\b/i.test(
        lower
      );

    const parsed = parseHinglishText(trimmed);
    if (!isQuestion && parsed.amount && parsed.amount > 0 && (hasActionVerb || parsed.confidence >= 0.7)) {
      const label =
        parsed.itemName ||
        parsed.vendor ||
        parsed.categorySuggestion ||
        'Hisab Entry';
      const created = createAndSaveEntry({
        txType: parsed.type,
        amount: parsed.amount,
        label,
        paymentMode: parsed.paymentMode === 'UPI' ? 'UPI' : 'CASH',
        shopName: parsed.shopName || undefined,
        rawNote: '',
      });
      if (created) {
        const qtyStr =
          parsed.quantity && parsed.unit
            ? ` (${parsed.quantity}${formatUnitShort(parsed.unit, lang)})`
            : '';
        return {
          reply: `✅ ${formatIndianCurrency(created.amount)} ${label}${qtyStr} (${
            parsed.paymentMode === 'UPI' ? 'UPI' : 'Cash'
          }) जुड़ गया`,
          undoTx: { id: created.id, label: `₹${created.amount} ${label}` },
        };
      }
    }

    const net = monthlyIncome - monthlyExpense;
    return {
      reply:
        lang === 'hi'
          ? `${workspace.name} सारांश: बैलेंस ${formatIndianCurrency(
              totalBalance
            )} · माह खर्च ${formatIndianCurrency(
              monthlyExpense
            )} · आमदनी ${formatIndianCurrency(monthlyIncome)} · बचत ${formatIndianCurrency(net)}`
          : `${workspace.name}: Balance ${formatIndianCurrency(
              totalBalance
            )} · Month Out ${formatIndianCurrency(
              monthlyExpense
            )} · In ${formatIndianCurrency(monthlyIncome)}`,
    };
  };

  const handleAsk = async (textToAsk: string, isVoice = false) => {
    const clean = textToAsk.trim();
    if (!clean || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean,
    };
    const aiMsgId = `a-${Date.now() + 1}`;
    setQuestion('');

    // LAYER 1: 0ms Instant Local Command Router (Zero Network Wait)
    const effProfiles = getEffectiveMemberProfiles();
    const effExtras = getEffectiveBoughtForExtras();
    const effDefaultPaidById = getEffectiveDefaultPaidById();
    const layer1 = routeLayer1Local({
      query: clean,
      lang,
      wallets,
      transactions,
      monthlyExpense,
      monthlyIncome,
      totalBalance,
      activeWorkspaceName: workspace.name,
      memberProfiles: effProfiles,
      boughtForExtras: effExtras,
      defaultPaidByMemberId: effDefaultPaidById,
    });

    if (layer1.handled) {
      let undoTx: ChatMessage['undoTx'] | undefined;

      if (layer1.action?.type === 'ADD_ENTRY') {
        const p = layer1.action.payload || {};
        const amt = Number(p.amount) || 0;
        const label = String(p.itemName || clean);
        const mode: 'CASH' | 'UPI' = p.paymentMode === 'UPI' ? 'UPI' : 'CASH';
        const created = createAndSaveEntry({
          txType: 'EXPENSE',
          amount: amt,
          label,
          paymentMode: mode,
          quantity: typeof p.quantity === 'number' ? p.quantity : undefined,
          unit: typeof p.unit === 'string' ? p.unit : undefined,
          rate: typeof p.rate === 'number' ? p.rate : undefined,
          rawNote: '',
          isVoice,
          paidBy: typeof p.paidBy === 'string' ? p.paidBy : undefined,
          boughtFor: typeof p.boughtFor === 'string' ? p.boughtFor : undefined,
          billingPeriod: typeof p.billingPeriod === 'string' ? p.billingPeriod : undefined,
        });
        if (created && layer1.undoable) {
          undoTx = { id: created.id, label: `₹${created.amount} ${label}` };
        }
      } else if (layer1.action?.type === 'OPEN_SCANNER') {
        onOpenScanner?.();
      } else if (layer1.action?.type === 'NAVIGATE') {
        const tab = String(layer1.action.payload?.tab || 'dashboard') as FastBotNavTab;
        onNavigate?.(tab);
      }

      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: aiMsgId,
          sender: 'ai',
          text: layer1.reply,
          undoTx,
        },
      ]);
      return;
    }

    // LAYER 2: Ultra-Fast Server Streaming AI (when online)
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      setIsSending(true);
      const controller = new AbortController();
      streamAbortRef.current = controller;

      // Keep only last 2 chat turns (up to 4 prior messages)
      const recentHistory = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-4)
        .map((m) => ({
          role: m.sender === 'user' ? ('user' as const) : ('model' as const),
          text: m.text,
        }));

      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: aiMsgId,
          sender: 'ai',
          text: '...',
        },
      ]);

      try {
        const compactContext = buildCompactFastAiContext({
          workspaceName: workspace.name,
          workspaces,
          wallets,
          transactions,
          monthlyIncome,
          monthlyExpense,
          memberProfiles: effProfiles,
          boughtForExtras: effExtras,
          defaultPaidByMemberId: effDefaultPaidById,
        });

        const res = await streamFastHisabAi({
          systemPrompt: FAST_BOT_SYSTEM_PROMPT,
          contextText: compactContext,
          userMessage: clean,
          history: recentHistory,
          signal: controller.signal,
          onChunk: (visibleSoFar) => {
            if (!visibleSoFar) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === aiMsgId ? { ...m, text: visibleSoFar } : m))
            );
          },
        });

        if (res.ok && res.text) {
          const parsed = parseCmdEndTag(res.text);
          const extra = parsed.command
            ? executeLayer2Command(parsed.command, clean, isVoice)
            : {};

          const finalReply =
            parsed.visibleText ||
            (parsed.command?.type === 'ADD_ENTRY' || parsed.command?.type === 'ADD_UDHAAR'
              ? `✅ ${extra.undoTx?.label || 'Entry'} जुड़ गया`
              : stripCmdTagForDisplay(res.text) || '✅ Done');

          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiMsgId
                ? {
                    ...m,
                    text: finalReply,
                    undoTx: extra.undoTx,
                    pendingConfirm: extra.pendingConfirm,
                  }
                : m
            )
          );
        } else {
          const fallback = generateLocalFallbackAnswer(clean);
          const errNote = res.error ? `(${res.error})` : '';
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiMsgId
                ? {
                    ...m,
                    text: `${fallback.reply}${errNote ? `\n⚠️ ${errNote}` : ''}`,
                    undoTx: fallback.undoTx,
                  }
                : m
            )
          );
        }
      } catch {
        const fallback = generateLocalFallbackAnswer(clean);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? { ...m, text: fallback.reply, undoTx: fallback.undoTx }
              : m
          )
        );
      } finally {
        streamAbortRef.current = null;
        setHonestStatus(getHonestAiStatusDisplay());
        setIsSending(false);
      }
      return;
    }

    // Offline / No Key Fallback
    const fallback = generateLocalFallbackAnswer(clean);
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: aiMsgId, sender: 'ai', text: fallback.reply, undoTx: fallback.undoTx },
    ]);
  };

  handleAskRef.current = (text: string, isVoiceFlag?: boolean) => {
    void handleAsk(text, isVoiceFlag);
  };

  const handleToggleMic = async () => {
    await toggleVoice('hi-IN');
  };

  const handleSpeakMessage = (msgId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[✅↩️💰📅📆🤝📷⚙️📒📊🏠🔁⚠️]/g, '').trim();
    if (!cleanText) return;
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = /[\u0900-\u097F]/.test(cleanText) ? 'hi-IN' : 'en-IN';
    utterance.rate = 1.05;
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleUndoTransaction = (msgId: string, txId: string) => {
    onDeleteTransaction?.(txId);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.undoTx
          ? {
              ...m,
              undoTx: { ...m.undoTx, undone: true },
              text: `${m.text}\n↩️ Undone (${m.undoTx.label})`,
            }
          : m
      )
    );
  };

  const handleConfirmPendingAction = (msgId: string, approve: boolean) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    const pending = targetMsg?.pendingConfirm;
    if (!pending || pending.resolved) return;

    if (!approve) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.pendingConfirm
            ? {
                ...m,
                pendingConfirm: { ...m.pendingConfirm, resolved: 'cancelled' },
              }
            : m
        )
      );
      return;
    }

    if (pending.type === 'SETTLE_UDHAAR') {
      pending.targets.forEach((tx) => {
        onUpdateTransaction?.({
          ...tx,
          isSettled: true,
          updatedAt: Date.now(),
        });
      });
    } else if (pending.type === 'DELETE_ENTRY') {
      pending.targets.forEach((tx) => {
        onDeleteTransaction?.(tx.id);
      });
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.pendingConfirm
          ? {
              ...m,
              pendingConfirm: { ...m.pendingConfirm, resolved: 'confirmed' },
            }
          : m
      )
    );
  };

  const handleUpdateBotProfile = (patch: Partial<BotProfile>) => {
    const saved = saveBotProfile(patch);
    onBotProfileChange(saved);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ask AI Financial Assistant"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BotBadge
              iconId={botProfile.iconId}
              accentColor={botProfile.accentColor}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3
                  data-testid="fast-bot-title"
                  className="text-sm font-bold text-slate-900 truncate"
                >
                  {botProfile.name}
                </h3>
                <span
                  data-testid="ask-ai-status-badge"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold max-w-full truncate ${
                    honestStatus.connected
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-rose-100 text-rose-800 border-rose-300'
                  }`}
                >
                  <span className="truncate">{honestStatus.badgeText}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {workspace.name} · {honestStatus.providerLabel} · {honestStatus.model}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowCustomizer((v) => !v)}
              aria-label="Customize Bot"
              title="Customize Bot Icon & Color"
              data-testid="toggle-bot-customizer"
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border text-xs transition-colors cursor-pointer ${
                showCustomizer
                  ? `${theme.softBg} ${theme.softBorder} ${theme.softText}`
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Palette className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ask AI Chat"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Fast Bot Icon, Color & Name Switcher */}
        {showCustomizer && (
          <div
            data-testid="bot-customizer-panel"
            className="px-4 py-3 border-b border-slate-200 bg-slate-50 space-y-2.5 shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-slate-700 shrink-0">
                Bot Name
              </label>
              <input
                type="text"
                value={botProfile.name}
                maxLength={24}
                onChange={(e) => handleUpdateBotProfile({ name: e.target.value })}
                aria-label="Bot Name"
                className="flex-1 max-w-[200px] px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-900"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 shrink-0">
                Icon
              </span>
              <div className="flex items-center gap-1.5">
                {BOT_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleUpdateBotProfile({ iconId: opt.id as BotIconId })}
                    data-testid={`bot-icon-option-${opt.id}`}
                    aria-label={`Select ${opt.label} icon`}
                    title={opt.label}
                    className={`p-1.5 rounded-xl border cursor-pointer ${
                      botProfile.iconId === opt.id
                        ? `${theme.softBg} ${theme.softBorder} ring-2 ring-offset-1 ring-slate-300`
                        : 'bg-white border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <BotBadge
                      iconId={opt.id}
                      accentColor={botProfile.accentColor}
                      size="sm"
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 shrink-0">
                Accent
              </span>
              <div className="flex items-center gap-1.5">
                {(['emerald', 'indigo', 'violet', 'amber'] as BotAccentId[]).map(
                  (col) => {
                    const cTheme = BOT_ACCENT_STYLES[col];
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => handleUpdateBotProfile({ accentColor: col })}
                        data-testid={`bot-color-option-${col}`}
                        aria-label={`Select ${cTheme.label} color`}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer ${
                          botProfile.accentColor === col
                            ? `${cTheme.solidBg} ${cTheme.solidText} border-transparent`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${cTheme.dotColor}`} />
                        <span>{cTheme.label}</span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto pt-4 px-4 pb-4 space-y-3 bg-slate-50/50 max-h-[54vh]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-2.5 ${
                m.sender === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              {m.sender === 'ai' ? (
                <BotBadge
                  iconId={botProfile.iconId}
                  accentColor={botProfile.accentColor}
                  size="sm"
                />
              ) : (
                <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs bg-slate-900 text-white">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}

              <div className="max-w-[82%] space-y-1.5">
                <div
                  className={`px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line ${
                    m.sender === 'ai'
                      ? 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                      : `${theme.solidBg} ${theme.solidText} font-medium`
                  }`}
                >
                  <span>{m.text}</span>
                </div>

                {/* Bot Message Utility Row: Optional 🔊 TTS + 1-Tap ↩️ Undo */}
                {m.sender === 'ai' && m.text && m.text !== '...' && (
                  <div className="flex items-center gap-1.5 flex-wrap pl-1">
                    <button
                      type="button"
                      onClick={() => handleSpeakMessage(m.id, m.text)}
                      aria-label="Speak message"
                      title="Listen"
                      data-testid={`speak-msg-${m.id}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                        speakingMsgId === m.id
                          ? `${theme.softBg} ${theme.softText} ${theme.softBorder}`
                          : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{speakingMsgId === m.id ? '⏹️ Stop' : '🔊'}</span>
                    </button>

                    {m.undoTx && !m.undoTx.undone && onDeleteTransaction && (
                      <button
                        type="button"
                        onClick={() => handleUndoTransaction(m.id, m.undoTx!.id)}
                        data-testid={`undo-tx-${m.id}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                      >
                        <span>↩️ Undo</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Safe Inline Confirm / Cancel Card for SETTLE_UDHAAR or DELETE_ENTRY */}
                {m.pendingConfirm && !m.pendingConfirm.resolved && (
                  <div
                    data-testid="confirm-action-card"
                    className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-[11px]"
                  >
                    <div className="font-bold text-amber-950">
                      {m.pendingConfirm.type === 'SETTLE_UDHAAR'
                        ? 'Confirm Udhaar Settlement:'
                        : 'Confirm Entry Deletion:'}
                    </div>
                    <div className="space-y-1 text-amber-900 font-mono text-[10px]">
                      {m.pendingConfirm.targets.map((tx) => (
                        <div key={tx.id}>
                          • {tx.vendor || tx.itemName || tx.note || tx.type} —{' '}
                          {formatIndianCurrency(tx.amount)}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmPendingAction(m.id, true)}
                        data-testid="confirm-action-yes"
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>✅ Confirm</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmPendingAction(m.id, false)}
                        data-testid="confirm-action-no"
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold cursor-pointer"
                      >
                        ❌ Cancel
                      </button>
                    </div>
                  </div>
                )}

                {m.pendingConfirm?.resolved === 'confirmed' && (
                  <div className="text-[10px] font-bold text-emerald-700 pl-1">
                    ✅ Action confirmed &amp; applied.
                  </div>
                )}
                {m.pendingConfirm?.resolved === 'cancelled' && (
                  <div className="text-[10px] font-bold text-slate-500 pl-1">
                    ❌ Action cancelled — nothing changed.
                  </div>
                )}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Honest Starting / Listening / Error Banners right above Quick Chips */}
        {isStarting && (
          <div
            data-testid="voice-starting-banner"
            className="px-3 py-1.5 border-t border-amber-200 bg-amber-50 flex items-center justify-between gap-2 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
              <span className="text-[11px] font-bold text-amber-900 truncate">
                माइक खुल रहा है... / Starting mic...
              </span>
            </div>
            <button
              type="button"
              onClick={stopVoice}
              className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[10px] font-bold shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {isListening && (
          <div
            data-testid="voice-listening-banner"
            className="px-3 py-1.5 border-t border-rose-200 bg-rose-50 flex items-center justify-between gap-2 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping shrink-0" />
              <span className="text-[11px] font-bold text-rose-900 truncate">
                {question.trim()
                  ? question
                  : lang === 'hi'
                  ? 'सुन रहा हूँ... बोलिए'
                  : 'Listening... speak now'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleToggleMic}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold animate-pulse shrink-0 cursor-pointer"
            >
              ⏹️ Stop
            </button>
          </div>
        )}

        {voiceError && (
          <div
            data-testid="chat-voice-error-banner"
            role="alert"
            className="px-3 py-2 border-t border-rose-300 bg-rose-50 flex items-center justify-between gap-2 shrink-0 text-[11px] font-bold text-rose-800"
          >
            <span className="flex-1 leading-snug break-words">{voiceError}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="chat-voice-retry-btn"
                onClick={() => {
                  setVoiceError(null);
                  void startVoice('hi-IN');
                }}
                className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                aria-label="Dismiss voice error"
                className="text-rose-500 hover:text-rose-800 px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* 4 Quick-Tap Action Pills */}
        <div className="px-3.5 py-2 border-t border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {QUICK_TAP_PILLS.map((pill) => (
            <button
              key={pill}
              type="button"
              disabled={isSending}
              onClick={() => handleAsk(pill)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 whitespace-nowrap transition-colors shrink-0 cursor-pointer"
            >
              {pill}
            </button>
          ))}
        </div>

        {/* Input Bar with 1-Tap 🎙️ Mic (hi-IN) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(question);
          }}
          className="p-3 border-t border-slate-100 bg-white flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            onClick={handleToggleMic}
            aria-label={isListening || isStarting ? 'Stop voice input' : 'Voice input'}
            title={
              isListening
                ? 'Listening (hi-IN)... Tap to stop'
                : isStarting
                ? 'Starting...'
                : 'Speak in Hindi / Hinglish (hi-IN)'
            }
            data-testid="fast-bot-mic-btn"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
              isListening
                ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                : isStarting
                ? 'bg-amber-500 text-white border-amber-500 animate-pulse'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
            }`}
          >
            <Mic className={`w-4 h-4 ${isListening ? 'animate-pulse' : ''}`} />
          </button>

          <input
            ref={inputRef}
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'जैसे: "150 दूध कैश", "बैलेंस", "उधार"...'
                : 'Try "150 milk cash", "balance", "udhaar"...'
            }
            className={`flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 text-slate-900 ${theme.ringFocus}`}
          />

          <button
            type="submit"
            disabled={!question.trim() || isSending}
            aria-label="Send question"
            className={`min-h-[40px] px-3.5 py-2 rounded-xl disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${theme.solidBg} ${theme.solidHoverBg} ${theme.solidText}`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'भेजें' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
