import React, { useState, useEffect, useRef } from 'react';
import { X, Send, User, Mic, Palette, Volume2, VolumeX } from 'lucide-react';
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
  parseLocalShopEntry,
  evaluateLocalShopMath,
  getOfflineGeneralChatReply,
  stripCmdTagForDisplay,
  parseCmdEndTag,
  buildCompactFastAiContext,
  findTargetTransactionsForCommand,
  sanitizeLayer2Transaction,
  type FastBotCommand,
  type FastBotNavTab,
  type OfflineBillCard,
} from '../utils/fastBotRouter';
import type { MilkTrackerData } from '../utils/milkTracker';
import {
  loadMemberProfiles,
  loadBoughtForExtras,
  loadDefaultPaidByMemberId,
  getDefaultPaidByName,
  findMemberIdByNameOrAlias,
  type MemberProfile,
} from '../utils/memberOptions';
import {
  BOT_ACCENT_STYLES,
  ROBOT_HEAD_OPTIONS,
  ROBOT_EYE_OPTIONS,
  ROBOT_MOUTH_OPTIONS,
  ROBOT_ACCESSORY_OPTIONS,
  saveBotProfile,
  getBotAutoSpeak,
  saveBotAutoSpeak,
  type BotProfile,
  type BotAccentId,
  type RobotExpressionState,
} from '../utils/botProfile';
import {
  unlockSpeechSynthesis,
} from '../utils/botSpeech';
import {
  speakText,
  stopSpeaking,
  getTtsEngineLabel,
  getBotVoiceLang,
  saveBotVoiceLang,
  getBotVoiceGender,
  saveBotVoiceGender,
  type BotVoiceLang,
  type BotVoiceGender,
} from '../utils/ttsEngine';
import { RobotFace } from './RobotFace';
import { useSharedVoiceController } from '../hooks/useSharedVoiceController';
import {
  downloadOfflineVoiceModel,
  openAndroidVoiceSettings,
  OFFLINE_NO_SPEECH_MATCH_HI,
  OFFLINE_NO_SPEECH_MATCH_EN,
  OFFLINE_VOICE_PACK_GUIDANCE_HI,
  OFFLINE_VOICE_PACK_GUIDANCE_EN,
} from '../utils/voiceInput';

interface FloatingRobotAssistantProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  hideSideMic?: boolean;
  onRobotStateChange?: (state: RobotExpressionState) => void;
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
  milkData?: MilkTrackerData;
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
    ids?: string[];
    label: string;
    undone?: boolean;
  };
  billCard?: OfflineBillCard & {
    saved?: boolean;
    copied?: boolean;
  };
  pendingConfirm?: PendingConfirmState;
}

const QUICK_TAP_PILLS = [
  'बैलेंस बताओ',
  'आज का खर्च',
  '₹100 चाय कैश',
  'बिल स्कैन करो',
];

export const FloatingRobotAssistant: React.FC<FloatingRobotAssistantProps> = ({
  isOpen,
  onOpen,
  onClose,
  hideSideMic = false,
  onRobotStateChange,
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
  milkData,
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
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => getBotAutoSpeak());
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [voiceLang, setVoiceLang] = useState<BotVoiceLang>(() => getBotVoiceLang());
  const [voiceGender, setVoiceGender] = useState<BotVoiceGender>(() => getBotVoiceGender());
  const ttsEngineLabel = getTtsEngineLabel();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const handleAskRef = useRef<(text: string, isVoice?: boolean) => void>(() => {});
  const wasOpenRef = useRef(isOpen);

  const [offlinePackNotice, setOfflinePackNotice] = useState<string | null>(null);

  const {
    voicePhase,
    isStarting,
    isListening,
    voiceError,
    voiceErrorCode,
    offlinePackNeeded,
    rmsLevel,
    offlineSupport,
    refreshOfflineSupport,
    setVoiceError,
    setOfflinePackNeeded,
    startVoice,
    stopVoice,
    cancelVoiceImmediate,
    cancelListening,
    toggleVoice,
  } = useSharedVoiceController({
    onBeforeStart: () => {
      setIsSpeaking(false);
      setOfflinePackNotice(null);
    },
    onPartialResult: (partial) => {
      setQuestion(partial);
    },
    onResult: (finalText) => {
      handleAskRef.current(finalText, true);
    },
    onFallbackToKeyboard: () => {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    },
  });

  const handleCancelMicForTyping = () => {
    if (isListening || isStarting || voicePhase !== 'idle') {
      cancelListening();
      setQuestion('');
    }
  };

  const handleDownloadOfflinePack = async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOfflinePackNotice(
        lang === 'hi'
          ? 'पैक डाउनलोड करने के लिए पहले 1 मिनट के लिए इंटरनेट या Wi-Fi चालू करें, फिर यह बटन दबाएं।'
          : 'Turn on internet or Wi-Fi briefly, then tap Download again.'
      );
      return;
    }
    const res = await downloadOfflineVoiceModel('hi-IN');
    if (res.ok) {
      setOfflinePackNotice(
        lang === 'hi'
          ? 'हिंदी ऑफलाइन पैक डाउनलोड शुरू हो गया — पूरा होने पर नेट बंद करके आज़माएं।'
          : 'Hindi offline voice pack download started — try offline once complete.'
      );
      setTimeout(() => {
        void refreshOfflineSupport();
      }, 5000);
    } else {
      setOfflinePackNotice(
        res.message ||
          (lang === 'hi'
            ? 'डाउनलोड शुरू नहीं हो सका — सेटिंग खोलकर जोड़ें।'
            : 'Could not start download — open Voice Settings instead.')
      );
    }
  };

  const [honestStatus, setHonestStatus] = useState<HonestAiStatusDisplay>(() =>
    getHonestAiStatusDisplay()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setOfflinePackNotice(null);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const theme =
    BOT_ACCENT_STYLES[botProfile.colorTheme || botProfile.accentColor] ||
    BOT_ACCENT_STYLES.emerald;

  const robotState: RobotExpressionState = isListening
    ? 'listening'
    : isStarting || isSending
    ? 'thinking'
    : isSpeaking
    ? 'speaking'
    : 'idle';

  useEffect(() => {
    onRobotStateChange?.(robotState);
  }, [robotState, onRobotStateChange]);

  const buildWelcomeMessage = (
    wsName: string,
    currentLang: Language,
    botName: string
  ): ChatMessage => ({
    id: 'welcome',
    sender: 'ai',
    text:
      currentLang === 'hi'
        ? `नमस्ते! मैं ${botName} हूँ (${wsName})। टाइप या बोलकर पूछें — "150 दूध कैश", "बैलेंस", या कोई भी हिसाब सवाल।`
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
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 40);
    }
  }, [isOpen, messages.length, showCustomizer]);

  // Keep latest bot replies visible above the soft keyboard on Android/iOS
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || !window.visualViewport) return;
    const onViewportResize = () => {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      }, 50);
    };
    window.visualViewport.addEventListener('resize', onViewportResize);
    return () => {
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, [isOpen]);

  useEffect(() => {
    if (wasOpenRef.current && !isOpen) {
      cancelVoiceImmediate();
      streamAbortRef.current?.abort();
      streamAbortRef.current = null;
      stopSpeaking();
      setIsSpeaking(false);
      setShowCustomizer(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, cancelVoiceImmediate]);

  useEffect(() => {
    return () => {
      cancelVoiceImmediate();
      streamAbortRef.current?.abort();
      stopSpeaking();
    };
  }, [cancelVoiceImmediate]);

  const triggerAutoSpeakIfEnabled = (replyText: string) => {
    if (!autoSpeak || !replyText.trim()) return;
    setVoiceError(null);
    void speakText(replyText, {
      voiceLang,
      voiceGender,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: (err) => setVoiceError(err),
    });
  };

  const handleReplayMessage = (replyText: string) => {
    if (!replyText.trim()) return;
    setVoiceError(null);
    void speakText(replyText, {
      voiceLang,
      voiceGender,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: (err) => setVoiceError(err),
    });
  };

  const handleCloseSheet = () => {
    cancelVoiceImmediate();
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    stopSpeaking();
    setIsSpeaking(false);
    setShowCustomizer(false);
    onClose();
  };

  const handleToggleAutoSpeak = () => {
    const next = !autoSpeak;
    setAutoSpeak(next);
    saveBotAutoSpeak(next);
    if (!next) {
      stopSpeaking();
      setIsSpeaking(false);
    } else {
      unlockSpeechSynthesis();
    }
  };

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
    updatedAt?: string | number;
    spaceId?: string;
    paidBy?: string;
    boughtFor?: string;
    billingPeriod?: string;
  }): Transaction | null => {
    if (!onAddTransaction || !params.amount || !Number.isFinite(params.amount) || params.amount <= 0) {
      return null;
    }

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
    const onlineWallet = wallets.find((w) => w.type === 'UPI' || w.type !== 'CASH') || cashWallet;
    const bankWallet = wallets.find((w) => w.type === 'BANK_ACCOUNT') || onlineWallet;
    const cardWallet = wallets.find((w) => w.type === 'CREDIT_CARD') || onlineWallet;
    const chosenWallet =
      params.paymentMode === 'UPI'
        ? onlineWallet
        : params.paymentMode === 'BANK'
        ? bankWallet
        : params.paymentMode === 'CARD'
        ? cardWallet
        : cashWallet;
    const generalCat =
      categories.find((c) => c.name.toLowerCase().includes('general')) || categories[0];

    const isUdhaar =
      params.txType === 'UDHAAR_GIVEN' || params.txType === 'UDHAAR_TAKEN';

    const cleanAmount = Number(params.amount.toFixed(2));
    const cleanQty = params.quantity && params.quantity > 0 ? params.quantity : 1;
    const cleanUnit = normalizeTxUnit(params.unit);
    const cleanRate = params.rate && params.rate > 0 ? Number(params.rate.toFixed(2)) : cleanAmount;
    const nowMs = Date.now();
    const txTimestamp =
      typeof params.timestamp === 'number' && Number.isFinite(params.timestamp)
        ? params.timestamp
        : nowMs;

    const newTx: Transaction = {
      id: `tx-fast-${nowMs}-${Math.floor(Math.random() * 1000)}`,
      workspaceId: params.spaceId || workspace.id,
      amount: cleanAmount,
      type: params.txType,
      timestamp: txTimestamp,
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
      updatedAt: params.updatedAt ?? new Date(nowMs).toISOString(),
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

  const generateLocalFallbackAnswer = (
    q: string
  ): { reply: string; undoTx?: ChatMessage['undoTx'] } => {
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

    const mathReply = evaluateLocalShopMath(trimmed);
    if (mathReply) {
      return { reply: mathReply };
    }

    const effProfiles = getEffectiveMemberProfiles();
    const effExtras = getEffectiveBoughtForExtras();
    const shopEntry = parseLocalShopEntry(trimmed, lang, {
      memberProfiles: effProfiles,
      boughtForExtras: effExtras,
    });
    if (shopEntry.status === 'incomplete' && shopEntry.missingReason) {
      return { reply: shopEntry.missingReason };
    }
    if (shopEntry.status === 'valid' && shopEntry.amount && shopEntry.itemName) {
      const mode: 'CASH' | 'UPI' = shopEntry.paymentMode === 'upi' ? 'UPI' : 'CASH';
      const created = createAndSaveEntry({
        txType: 'EXPENSE',
        amount: shopEntry.amount,
        label: shopEntry.itemName,
        paymentMode: mode,
        quantity: shopEntry.quantity,
        unit: shopEntry.unit,
        rate: shopEntry.rate,
        rawNote: '',
        paidBy: shopEntry.paidBy,
        boughtFor: shopEntry.boughtFor,
      });
      if (created) {
        const hasQtyUnit = !(shopEntry.quantity === 1 && shopEntry.unit === 'Pcs');
        const qtyStr = hasQtyUnit ? ` (${shopEntry.quantity} ${shopEntry.unit})` : '';
        const roleBits: string[] = [];
        if (shopEntry.paidBy) roleBits.push(`Paid by: ${shopEntry.paidBy}`);
        if (shopEntry.boughtFor) roleBits.push(`For: ${shopEntry.boughtFor}`);
        const roleStr = roleBits.length > 0 ? ` · ${roleBits.join(' · ')}` : '';
        return {
          reply: `✅ ${formatIndianCurrency(created.amount)} ${shopEntry.itemName}${qtyStr} (${
            mode === 'UPI' ? 'UPI' : 'Cash'
          }${roleStr}) जुड़ गया`,
          undoTx: { id: created.id, label: `₹${created.amount} ${shopEntry.itemName}` },
        };
      }
    }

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
            )} · खर्च ${formatIndianCurrency(
              monthlyExpense
            )} · आमदनी ${formatIndianCurrency(monthlyIncome)} · बचत ${formatIndianCurrency(net)}`
          : `${workspace.name}: Balance ${formatIndianCurrency(
              totalBalance
            )} · Spent ${formatIndianCurrency(
              monthlyExpense
            )} · Received ${formatIndianCurrency(monthlyIncome)}`,
    };
  };

  const handleAsk = async (textToAsk: string, isVoice = false) => {
    const clean = textToAsk.trim();
    if (!clean || isSending) return;

    // Stop any active mic session + prevent echo & unlock Android WebView speech on user send gesture
    cancelVoiceImmediate();
    stopSpeaking();
    setIsSpeaking(false);
    unlockSpeechSynthesis();

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean,
    };
    const aiMsgId = `a-${Date.now() + 1}`;
    setQuestion('');

    // LAYER 1: 0ms Instant Local Command Router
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
      milkData,
      memberProfiles: effProfiles,
      boughtForExtras: effExtras,
      defaultPaidByMemberId: effDefaultPaidById,
    });

    if (layer1.handled) {
      let undoTx: ChatMessage['undoTx'] | undefined;
      let billCard: ChatMessage['billCard'] | undefined;

      if (layer1.billCard) {
        billCard = { ...layer1.billCard, saved: false, copied: false };
      } else if (layer1.action?.type === 'ADD_BATCH_ENTRIES' && layer1.batchItems?.length) {
        const createdIds: string[] = [];
        let savedTotal = 0;
        for (const it of layer1.batchItems) {
          const created = createAndSaveEntry({
            txType: 'EXPENSE',
            amount: it.amount,
            label: it.name,
            paymentMode: it.paymentMode,
            quantity: it.quantity,
            unit: it.unit,
            rate: it.rate,
            rawNote: '',
            isVoice,
            paidBy: it.paidBy,
            boughtFor: it.boughtFor,
          });
          if (created) {
            createdIds.push(created.id);
            savedTotal += created.amount;
          }
        }
        if (createdIds.length > 0 && layer1.undoable) {
          undoTx = {
            id: createdIds[0],
            ids: createdIds,
            label: `${createdIds.length} items (${formatIndianCurrency(savedTotal)})`,
          };
        }
      } else if (layer1.action?.type === 'ADD_ENTRY') {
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
          billCard,
        },
      ]);
      triggerAutoSpeakIfEnabled(layer1.reply);
      return;
    }

    // LAYER 2: Ultra-Fast Server Streaming AI (when online)
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      setIsSending(true);
      const controller = new AbortController();
      streamAbortRef.current = controller;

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
          triggerAutoSpeakIfEnabled(finalReply);
        } else {
          const fallback = generateLocalFallbackAnswer(clean);
          const errNote = res.error ? `(${res.error})` : '';
          const finalText = `${fallback.reply}${errNote ? `\n⚠️ ${errNote}` : ''}`;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiMsgId
                ? {
                    ...m,
                    text: finalText,
                    undoTx: fallback.undoTx,
                  }
                : m
            )
          );
          triggerAutoSpeakIfEnabled(fallback.reply);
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
        triggerAutoSpeakIfEnabled(fallback.reply);
      } finally {
        streamAbortRef.current = null;
        setHonestStatus(getHonestAiStatusDisplay());
        setIsSending(false);
      }
      return;
    }

    // Offline Guard: never fire failing Gemini fetch when offline
    const offlineReply = getOfflineGeneralChatReply(lang);
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: aiMsgId, sender: 'ai', text: offlineReply },
    ]);
    triggerAutoSpeakIfEnabled(offlineReply);
  };

  handleAskRef.current = (text: string, isVoiceFlag?: boolean) => {
    void handleAsk(text, isVoiceFlag);
  };

  const handleSideMicTap = () => {
    setShowCustomizer(false);
    onOpen();
    if (voicePhase === 'idle') {
      const listenLang = voiceLang === 'en' ? 'en-IN' : 'hi-IN';
      void startVoice(listenLang);
    }
  };

  const handleToggleMic = async () => {
    const listenLang = voiceLang === 'en' ? 'en-IN' : 'hi-IN';
    await toggleVoice(listenLang);
  };

  const handleUndoTransaction = (msgId: string, txId: string, txIds?: string[]) => {
    const idsToDelete = txIds && txIds.length > 0 ? txIds : [txId];
    idsToDelete.forEach((id) => onDeleteTransaction?.(id));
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

  const handleSaveBillCard = (msgId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    if (!msg?.billCard || msg.billCard.saved) return;
    const createdIds: string[] = [];
    for (const it of msg.billCard.items) {
      const created = createAndSaveEntry({
        txType: 'EXPENSE',
        amount: it.amount,
        label: it.name,
        paymentMode: it.paymentMode,
        quantity: it.quantity,
        unit: it.unit,
        rate: it.rate,
        rawNote: '',
        paidBy: it.paidBy,
        boughtFor: it.boughtFor,
      });
      if (created) createdIds.push(created.id);
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.billCard
          ? {
              ...m,
              billCard: { ...m.billCard, saved: true },
              undoTx:
                createdIds.length > 0
                  ? {
                      id: createdIds[0],
                      ids: createdIds,
                      label: `${createdIds.length} bill items (${formatIndianCurrency(
                        m.billCard.grandTotal
                      )})`,
                    }
                  : undefined,
            }
          : m
      )
    );
  };

  const handleCopyShareBillCard = async (msgId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    if (!msg?.billCard) return;
    const lines = [
      `🧾 ${msg.billCard.title} (${workspace.name})`,
      ...msg.billCard.items.map((it) => {
        const hasUnit = !(it.quantity === 1 && it.unit === 'Pcs');
        return `• ${it.name}${hasUnit ? ` (${it.quantity} ${it.unit})` : ''}: ${formatIndianCurrency(
          it.amount
        )}`;
      }),
      `----------------`,
      `${lang === 'hi' ? 'कुल योग' : 'Grand Total'}: ${formatIndianCurrency(
        msg.billCard.grandTotal
      )}`,
    ];
    const billText = lines.join('\n');
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: msg.billCard.title, text: billText });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(billText);
      }
    } catch {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(billText);
        }
      } catch {
        // ignore clipboard denial in headless browsers
      }
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.billCard
          ? { ...m, billCard: { ...m.billCard, copied: true } }
          : m
      )
    );
    setTimeout(() => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.billCard
            ? { ...m, billCard: { ...m.billCard, copied: false } }
            : m
        )
      );
    }, 2000);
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
    <>
      {/* High-z-index floating mic error pill above Home floating mic when drawer is closed */}
      {!isOpen && !hideSideMic && voiceError && (
        <div
          data-testid="home-voice-error-pill"
          role="alert"
          className="fixed bottom-[8.25rem] right-3 z-50 max-w-[260px] rounded-xl bg-rose-50 border border-rose-300 shadow-lg px-2.5 py-2 flex items-start gap-2 text-[11px] font-bold text-rose-800"
        >
          <span className="flex-1 leading-snug break-words">{voiceError}</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleSideMicTap}
              data-testid="home-voice-retry-btn"
              className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                setVoiceError(null);
                setOfflinePackNeeded(false);
              }}
              aria-label="Dismiss voice error"
              className="text-rose-500 hover:text-rose-800 px-0.5 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ONE Compact Fixed Side Voice Mic Button (Stationary Icon-Only, Auto-Hides when Sheet/Modal Open) */}
      {!isOpen && !hideSideMic && (
        <button
          type="button"
          data-testid="side-voice-mic-btn"
          onClick={handleSideMicTap}
          aria-label={lang === 'hi' ? 'बोलकर हिसाब पूछें' : 'Speak to Hisab AI'}
          title={lang === 'hi' ? 'बोलकर हिसाब पूछें' : 'Speak to Hisab AI'}
          className={`fixed bottom-20 right-3 z-40 w-11 h-11 rounded-full shadow-lg border-2 border-white flex items-center justify-center transition-transform active:scale-95 cursor-pointer ${theme.solidBg} ${theme.solidHoverBg} ${theme.solidText}`}
        >
          <Mic className="w-5 h-5" />
        </button>
      )}

      {/* ONE Fixed Non-Moving Bottom Sheet Drawer */}
      {isOpen && (
        <>
          {/* Dim Backdrop */}
          <div
            data-testid="robot-sheet-backdrop"
            onClick={handleCloseSheet}
            className="fixed inset-0 z-50 bg-slate-950/45"
            aria-hidden="true"
          />

          <div
            data-testid="robot-bottom-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={botProfile.name}
            className="fixed inset-x-0 bottom-0 z-50 w-full max-w-md mx-auto h-[72vh] rounded-t-2xl bg-white shadow-2xl border-t border-x border-slate-200 flex flex-col overflow-hidden"
          >
            {/* Stationary Bottom Sheet Header */}
            <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <RobotFace profile={botProfile} state={robotState} size="header" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3
                      data-testid="fast-bot-title"
                      className="text-xs font-extrabold text-slate-900 whitespace-nowrap shrink-0"
                    >
                      {botProfile.name}
                    </h3>
                    {isSpeaking ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold animate-pulse shrink-0 whitespace-nowrap">
                        Speaking...
                      </span>
                    ) : isStarting ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[9px] font-bold animate-pulse shrink-0 whitespace-nowrap">
                        Starting...
                      </span>
                    ) : isListening ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-bold animate-pulse shrink-0 whitespace-nowrap">
                        Listening...
                      </span>
                    ) : isSending ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[9px] font-bold animate-pulse shrink-0 whitespace-nowrap">
                        Thinking...
                      </span>
                    ) : !isOnline ? (
                      <span
                        data-testid="ai-offline-mode-pill"
                        className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold shrink-0 whitespace-nowrap"
                      >
                        Offline Mode
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[10px] text-slate-500 truncate">
                    {!isOnline
                      ? lang === 'hi'
                        ? 'ऑफलाइन · स्थानीय हिसाब और बिल चालू'
                        : 'Offline · Local Hisab & Bill Builder ready'
                      : `${honestStatus.connected ? 'Ready' : 'Offline'} · ${honestStatus.model}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Auto-Speak Mute Toggle */}
                <button
                  type="button"
                  onClick={handleToggleAutoSpeak}
                  data-testid="toggle-autospeak-btn"
                  aria-label={autoSpeak ? 'Mute Auto Voice' : 'Unmute Auto Voice'}
                  title={autoSpeak ? 'Auto Voice: ON' : 'Auto Voice: Muted'}
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-colors cursor-pointer ${
                    autoSpeak
                      ? `${theme.softBg} ${theme.softBorder} ${theme.softText}`
                      : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  {autoSpeak ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>

                {/* Edit Robot Face & Voice Selector */}
                <button
                  type="button"
                  onClick={() => setShowCustomizer((v) => !v)}
                  data-testid="toggle-bot-customizer"
                  aria-label="Edit Robot"
                  title="Edit Robot Face & Voice"
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-colors cursor-pointer ${
                    showCustomizer
                      ? `${theme.softBg} ${theme.softBorder} ${theme.softText}`
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>

                {/* Close Bottom Sheet */}
                <button
                  type="button"
                  onClick={handleCloseSheet}
                  data-testid="close-robot-sheet"
                  aria-label="Close Robot Assistant"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Live Robot Face Customizer Panel */}
            {showCustomizer ? (
              <div
                data-testid="bot-customizer-panel"
                className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50 text-xs"
              >
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-slate-200">
                  <RobotFace profile={botProfile} state="speaking" size="preview" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <label className="block text-[10px] font-bold text-slate-500">
                      Robot Name
                    </label>
                    <input
                      type="text"
                      value={botProfile.name}
                      maxLength={24}
                      onChange={(e) => handleUpdateBotProfile({ name: e.target.value })}
                      aria-label="Bot Name"
                      className="w-full px-2 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                </div>

                {/* Head Shape */}
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 mb-1">
                    Head Shape
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {ROBOT_HEAD_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`robot-head-${opt.id}`}
                        onClick={() => handleUpdateBotProfile({ headShape: opt.id })}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          botProfile.headShape === opt.id
                            ? `${theme.solidBg} ${theme.solidText} border-transparent`
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Eye Style */}
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 mb-1">
                    Eyes
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {ROBOT_EYE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`robot-eye-${opt.id}`}
                        onClick={() => handleUpdateBotProfile({ eyeStyle: opt.id })}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          botProfile.eyeStyle === opt.id
                            ? `${theme.solidBg} ${theme.solidText} border-transparent`
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mouth Style */}
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 mb-1">
                    Mouth (Speaking Animation)
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {ROBOT_MOUTH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`robot-mouth-${opt.id}`}
                        onClick={() => handleUpdateBotProfile({ mouthStyle: opt.id })}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          botProfile.mouthStyle === opt.id
                            ? `${theme.solidBg} ${theme.solidText} border-transparent`
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accessory */}
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 mb-1">
                    Accessory
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {ROBOT_ACCESSORY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`robot-accessory-${opt.id}`}
                        onClick={() => handleUpdateBotProfile({ accessory: opt.id })}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          botProfile.accessory === opt.id
                            ? `${theme.solidBg} ${theme.solidText} border-transparent`
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Theme */}
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 mb-1">
                    Color Theme
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {(['emerald', 'indigo', 'violet', 'amber', 'rose'] as BotAccentId[]).map(
                      (col) => {
                        const cTheme = BOT_ACCENT_STYLES[col];
                        return (
                          <button
                            key={col}
                            type="button"
                            data-testid={`bot-color-option-${col}`}
                            onClick={() =>
                              handleUpdateBotProfile({
                                colorTheme: col,
                                accentColor: col,
                              })
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer ${
                              botProfile.colorTheme === col
                                ? `${cTheme.solidBg} ${cTheme.solidText} border-transparent`
                                : 'bg-white border-slate-200 text-slate-700'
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

                {/* Voice Language & Gender Toggles + Diagnostics */}
                <div data-testid="bot-voice-selector-section" className="space-y-2 pt-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-[10px] font-bold text-slate-500">
                      आवाज़ की भाषा / Voice Language
                    </span>
                    <span
                      data-testid="bot-tts-engine-label"
                      className="text-[10px] font-bold text-slate-600"
                    >
                      Engine: {ttsEngineLabel}
                    </span>
                  </div>

                  {/* Row 1: Voice Language */}
                  <div
                    data-testid="voice-lang-toggles"
                    className="grid grid-cols-3 gap-1"
                  >
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'hi', label: 'हिंदी' },
                        { id: 'en', label: 'English' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`voice-lang-${opt.id}`}
                        onClick={() => setVoiceLang(saveBotVoiceLang(opt.id))}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                          voiceLang === opt.id
                            ? `${theme.solidBg} ${theme.solidText} border-transparent`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Row 2: Voice Gender */}
                  <div>
                    <span className="block text-[10px] font-bold text-slate-500 mb-1">
                      आवाज़ / Voice Gender
                    </span>
                    <div
                      data-testid="voice-gender-toggles"
                      className="grid grid-cols-2 gap-1"
                    >
                      {(
                        [
                          { id: 'female', label: '👩 Female (महिला)' },
                          { id: 'male', label: '👨 Male (पुरुष)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`voice-gender-${opt.id}`}
                          onClick={() => setVoiceGender(saveBotVoiceGender(opt.id))}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                            voiceGender === opt.id
                              ? `${theme.solidBg} ${theme.solidText} border-transparent`
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="bot-voice-test-btn"
                    onClick={() => {
                      setVoiceError(null);
                      unlockSpeechSynthesis();
                      const sampleText =
                        voiceLang === 'en'
                          ? 'Hello, Hisab Kitab voice is active.'
                          : 'नमस्ते, हिसाब किताब की आवाज़ चालू है';
                      void speakText(sampleText, {
                        voiceLang,
                        voiceGender,
                        onStart: () => setIsSpeaking(true),
                        onEnd: () => setIsSpeaking(false),
                        onError: (err) => setVoiceError(err),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800 cursor-pointer"
                  >
                    🔊 Test Voice
                  </button>

                  {voiceError && (
                    <div
                      data-testid="bot-voice-error-banner"
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold break-words"
                    >
                      {voiceError}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setVoiceError(null);
                    setShowCustomizer(false);
                  }}
                  className={`w-full py-1.5 rounded-lg text-xs font-bold ${theme.solidBg} ${theme.solidText} cursor-pointer`}
                >
                  Done Editing
                </button>
              </div>
            ) : (
              <>
                {/* Scrollable Messages Feed */}
                <div className="flex-1 overflow-y-auto px-3 pt-3 pb-2 flex flex-col justify-start gap-2 bg-slate-50/50">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex items-start gap-2 ${
                        m.sender === 'user' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      {m.sender === 'ai' ? (
                        <RobotFace
                          profile={botProfile}
                          state="idle"
                          size="header"
                          className="w-6 h-6 shrink-0"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-slate-900 text-white">
                          <User className="w-3 h-3" />
                        </div>
                      )}

                      <div className="max-w-[84%] space-y-1">
                        <div
                          className={`px-2.5 py-2 rounded-xl text-[11px] leading-relaxed whitespace-pre-line ${
                            m.sender === 'ai'
                              ? 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                              : `${theme.solidBg} ${theme.solidText} font-medium`
                          }`}
                        >
                          <span>{m.text}</span>
                        </div>

                        {/* Offline Itemized Bill Card (`बिल बनाओ`) */}
                        {m.billCard && (
                          <div
                            data-testid="offline-bill-card"
                            className="p-2.5 rounded-xl bg-white border border-emerald-300 shadow-2xs space-y-2 text-[11px]"
                          >
                            <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                              <span className="font-black text-slate-900">
                                🧾 {m.billCard.title}
                              </span>
                              <span className="text-[10px] font-bold text-slate-500">
                                {m.billCard.items.length} {lang === 'hi' ? 'सामान' : 'items'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {m.billCard.items.map((it, idx) => {
                                const hasUnit = !(it.quantity === 1 && it.unit === 'Pcs');
                                return (
                                  <div
                                    key={`${it.name}-${idx}`}
                                    className="flex items-center justify-between gap-2 text-slate-700"
                                  >
                                    <span className="truncate">
                                      {it.name}
                                      {hasUnit ? ` (${it.quantity} ${it.unit})` : ''}
                                    </span>
                                    <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                                      {formatIndianCurrency(it.amount)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-slate-300 font-black text-emerald-800">
                              <span>{lang === 'hi' ? 'कुल योग' : 'Grand Total'}</span>
                              <span className="font-mono tabular-nums">
                                {formatIndianCurrency(m.billCard.grandTotal)}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                              <button
                                type="button"
                                disabled={m.billCard.saved}
                                data-testid="bill-card-save-all-btn"
                                onClick={() => handleSaveBillCard(m.id)}
                                className="py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-100 disabled:text-emerald-800 text-white text-[10px] font-black cursor-pointer whitespace-nowrap"
                              >
                                {m.billCard.saved
                                  ? lang === 'hi'
                                    ? '✅ सेव हो गया'
                                    : '✅ Saved All'
                                  : lang === 'hi'
                                  ? 'सब हिसाब में जोड़ें'
                                  : 'Save All'}
                              </button>
                              <button
                                type="button"
                                data-testid="bill-card-share-btn"
                                onClick={() => void handleCopyShareBillCard(m.id)}
                                className="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                              >
                                {m.billCard.copied
                                  ? lang === 'hi'
                                    ? '✅ कॉपी हो गया'
                                    : '✅ Copied'
                                  : 'Copy / Share Bill'}
                              </button>
                            </div>
                          </div>
                        )}

                        {m.sender === 'ai' && (m.text !== '...' || (m.undoTx && !m.undoTx.undone)) && (
                          <div className="flex items-center gap-1.5 pl-0.5">
                            {m.text !== '...' && (
                              <button
                                type="button"
                                onClick={() => handleReplayMessage(m.text)}
                                data-testid={`replay-voice-${m.id}`}
                                aria-label="Replay reply"
                                title={lang === 'hi' ? 'फिर से सुनें' : 'Replay reply'}
                                className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 cursor-pointer"
                              >
                                <span>🔊</span>
                              </button>
                            )}
                            {m.undoTx && !m.undoTx.undone && onDeleteTransaction && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUndoTransaction(m.id, m.undoTx!.id, m.undoTx!.ids)
                                }
                                data-testid={`undo-tx-${m.id}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                              >
                                <span>↩️ Undo</span>
                              </button>
                            )}
                          </div>
                        )}

                        {m.pendingConfirm && !m.pendingConfirm.resolved && (
                          <div
                            data-testid="confirm-action-card"
                            className="p-2 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5 text-[10px]"
                          >
                            <div className="font-bold text-amber-950">
                              {m.pendingConfirm.type === 'SETTLE_UDHAAR'
                                ? 'Confirm Udhaar Settlement:'
                                : 'Confirm Entry Deletion:'}
                            </div>
                            <div className="space-y-0.5 text-amber-900 font-mono">
                              {m.pendingConfirm.targets.map((tx) => (
                                <div key={tx.id}>
                                  • {tx.vendor || tx.itemName || tx.note || tx.type} —{' '}
                                  {formatIndianCurrency(tx.amount)}
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleConfirmPendingAction(m.id, true)}
                                data-testid="confirm-action-yes"
                                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                              >
                                ✅ Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmPendingAction(m.id, false)}
                                data-testid="confirm-action-no"
                                className="px-2 py-1 rounded-lg bg-white text-slate-700 border border-slate-300 font-bold cursor-pointer"
                              >
                                ❌ Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        {m.pendingConfirm?.resolved === 'confirmed' && (
                          <div className="text-[10px] font-bold text-emerald-700 pl-1">
                            ✅ Confirmed
                          </div>
                        )}
                        {m.pendingConfirm?.resolved === 'cancelled' && (
                          <div className="text-[10px] font-bold text-slate-500 pl-1">
                            ❌ Cancelled
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                {/* Honest Starting / Listening Indicator & Stop Button */}
                {isStarting && (
                  <div
                    data-testid="voice-starting-banner"
                    className="px-3 py-1.5 border-t border-amber-200 bg-amber-50 flex items-center justify-between gap-2 shrink-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                      <span className="text-[11px] font-bold text-amber-900 truncate">
                        {lang === 'hi' ? 'माइक खुल रहा है...' : 'Starting mic...'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        cancelListening();
                        setQuestion('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                    >
                      {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                    </button>
                  </div>
                )}

                {isListening && (
                  <div
                    data-testid="voice-listening-banner"
                    className="px-3 py-1.5 border-t border-rose-200 bg-rose-50 flex items-center justify-between gap-2 shrink-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {/* Live mic RMS audio equalizer bars */}
                      <div
                        data-testid="voice-rms-bars"
                        aria-hidden="true"
                        className="flex items-end gap-[2px] h-4 w-4 shrink-0"
                      >
                        {[0.45, 0.9, 1.0, 0.6].map((factor, idx) => {
                          const lvl = Math.max(0.2, Math.min(1, rmsLevel * factor + (rmsLevel === 0 ? 0.12 : 0.18)));
                          const px = Math.round(4 + lvl * 11);
                          return (
                            <span
                              key={idx}
                              className="w-[3px] rounded-full bg-rose-600 transition-all duration-100"
                              style={{ height: `${px}px` }}
                            />
                          );
                        })}
                      </div>
                      <span className="text-[11px] font-bold text-rose-900 truncate">
                        {question.trim()
                          ? lang === 'hi'
                            ? `सुन रहा है: "${question}"`
                            : `Hearing: "${question}"`
                          : lang === 'hi'
                          ? 'सुन रहा हूँ... बोलिए'
                          : 'Listening... speak now'}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="voice-stop-pill-btn"
                      onClick={handleToggleMic}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                    >
                      {lang === 'hi' ? '⏹️ रोकें' : '⏹️ Stop'}
                    </button>
                  </div>
                )}

                {voiceError && (() => {
                  const isNoMatchOrTimeout = voiceErrorCode === 7 || voiceErrorCode === 6;
                  const isPackMissingCode =
                    voiceErrorCode === 12 ||
                    voiceErrorCode === 13 ||
                    voiceErrorCode === 1 ||
                    voiceErrorCode === 2;
                  const hiInstalled = Boolean(offlineSupport?.hiInstalled);
                  const shouldShowDownload =
                    isPackMissingCode ||
                    (offlinePackNeeded && (!hiInstalled || !isNoMatchOrTimeout));
                  const unifiedBannerMsg = isNoMatchOrTimeout
                    ? lang === 'hi'
                      ? OFFLINE_NO_SPEECH_MATCH_HI
                      : OFFLINE_NO_SPEECH_MATCH_EN
                    : isPackMissingCode
                    ? lang === 'hi'
                      ? OFFLINE_VOICE_PACK_GUIDANCE_HI
                      : OFFLINE_VOICE_PACK_GUIDANCE_EN
                    : voiceError;

                  return (
                    <div
                      data-testid="chat-voice-error-banner"
                      role="alert"
                      className="px-3 py-2 border-t border-rose-300 bg-rose-50 space-y-1.5 shrink-0 text-[11px] font-bold text-rose-800"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex-1 leading-snug break-words">{unifiedBannerMsg}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-testid="chat-voice-retry-btn"
                            onClick={() => {
                              setVoiceError(null);
                              setOfflinePackNeeded(false);
                              setOfflinePackNotice(null);
                              void startVoice(voiceLang === 'en' ? 'en-IN' : 'hi-IN');
                            }}
                            className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold whitespace-nowrap cursor-pointer"
                          >
                            {lang === 'hi' ? 'फिर कोशिश करें' : 'Retry'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVoiceError(null);
                              setOfflinePackNeeded(false);
                              setOfflinePackNotice(null);
                            }}
                            aria-label={lang === 'hi' ? 'एरर बंद करें' : 'Dismiss voice error'}
                            className="text-rose-500 hover:text-rose-800 px-1 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      {shouldShowDownload && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            data-testid="download-offline-pack-btn"
                            onClick={() => void handleDownloadOfflinePack()}
                            className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                          >
                            {lang === 'hi'
                              ? '⬇️ हिंदी पैक डाउनलोड करें'
                              : '⬇️ Download Hindi Pack'}
                          </button>
                          <button
                            type="button"
                            data-testid="open-voice-settings-btn"
                            onClick={() => void openAndroidVoiceSettings()}
                            className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-[10px] font-bold cursor-pointer"
                          >
                            {lang === 'hi' ? '⚙️ सेटिंग खोलें' : '⚙️ Voice Settings'}
                          </button>
                        </div>
                      )}

                      {offlinePackNotice && (
                        <p
                          data-testid="offline-pack-notice"
                          className="text-[10px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded-md px-2 py-1 leading-snug"
                        >
                          {offlinePackNotice}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Quick-Tap Pills */}
                <div className="px-2.5 py-1.5 border-t border-slate-100 bg-white flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                  {QUICK_TAP_PILLS.map((pill) => (
                    <button
                      key={pill}
                      type="button"
                      disabled={isSending}
                      onClick={() => {
                        cancelListening();
                        handleAsk(pill);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {pill}
                    </button>
                  ))}
                </div>

                {/* Input Bar + Mic + Send */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    cancelListening();
                    handleAsk(question);
                  }}
                  className="px-2.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-slate-100 bg-white flex items-center gap-1.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    aria-label={
                      isListening || isStarting ? 'Stop voice input' : 'Voice input'
                    }
                    data-testid="fast-bot-mic-btn"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 cursor-pointer ${
                      isListening
                        ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                        : isStarting
                        ? 'bg-amber-500 text-white border-amber-500 animate-pulse'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    <Mic className={`w-3.5 h-3.5 ${isListening ? 'animate-pulse' : ''}`} />
                  </button>

                  <input
                    ref={inputRef}
                    type="text"
                    data-testid="floating-robot-input"
                    value={question}
                    onPointerDown={handleCancelMicForTyping}
                    onFocus={() => {
                      handleCancelMicForTyping();
                      setTimeout(() => {
                        messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
                      }, 80);
                    }}
                    onChange={(e) => {
                      if (isListening || isStarting) {
                        cancelListening();
                      }
                      setQuestion(e.target.value);
                    }}
                    placeholder={
                      lang === 'hi'
                        ? '"150 दूध कैश", "बैलेंस"...'
                        : '"150 milk cash", "balance"...'
                    }
                    className={`flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 text-slate-900 ${theme.ringFocus}`}
                  />

                  <button
                    type="submit"
                    disabled={!question.trim() || isSending}
                    aria-label="Send question"
                    data-testid="robot-send-btn"
                    className={`h-8 px-2.5 rounded-lg disabled:opacity-40 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer ${theme.solidBg} ${theme.solidHoverBg} ${theme.solidText}`}
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </form>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
};
