import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  X,
  Check,
  Pencil,
  AlertCircle,
  Sparkles,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  Wallet,
  Member,
  Category,
  Transaction,
  TransactionType,
  Language,
} from '../types';
import { parseHinglishText } from '../utils/nlpParser';
import { formatIndianCurrency } from '../utils/formatters';
import { startVoiceRecognition } from '../utils/voiceInput';
import { getTranslation } from '../utils/i18n';

interface VoiceAiOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  members: Member[];
  categories: Category[];
  activeWorkspaceId: string;
  lang: Language;
  onConfirmSave: (tx: Transaction) => void;
  onEditInManualForm: (prefill: {
    amount: number | '';
    type: TransactionType;
    walletId: string;
    categoryId: string;
    vendor: string;
    note: string;
  }) => void;
}

export const VoiceAiOverlay: React.FC<VoiceAiOverlayProps> = ({
  isOpen,
  onClose,
  wallets,
  members,
  categories,
  activeWorkspaceId,
  lang,
  onConfirmSave,
  onEditInManualForm,
}) => {
  const [stage, setStage] = useState<'LISTENING' | 'REVIEW'>('LISTENING');
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const stopListeningRef = useRef<(() => void) | null>(null);

  // Parsed Review State
  const [parsedAmount, setParsedAmount] = useState<number>(0);
  const [parsedType, setParsedType] = useState<TransactionType>('EXPENSE');
  const [parsedWalletId, setParsedWalletId] = useState<string>(wallets[0]?.id || '');
  const [parsedCategoryId, setParsedCategoryId] = useState<string>(categories[0]?.id || '');
  const [parsedVendor, setParsedVendor] = useState<string>('');
  const [parsedNote, setParsedNote] = useState<string>('');

  const findBestWallet = (suggestion: string | null): Wallet => {
    const fallback = wallets[0];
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
    const fallback = categories[0];
    if (suggestion) {
      const matched = categories.find(
        (c) =>
          c.name.toLowerCase().includes(suggestion.toLowerCase()) ||
          c.hindiName.toLowerCase().includes(suggestion.toLowerCase())
      );
      if (matched) return matched;
    }
    if (txType === 'INCOME') {
      return categories.find((c) => c.type === 'INCOME') || fallback;
    }
    if (txType === 'UDHAAR_GIVEN' || txType === 'UDHAAR_TAKEN') {
      return categories.find((c) => c.type === 'UDHAAR') || fallback;
    }
    return fallback;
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
    setParsedVendor(parsed.vendor || '');
    setParsedNote(clean);
    setStage('REVIEW');
  };

  const beginListening = async () => {
    stopListeningRef.current?.();
    setErrorMessage(null);
    setStage('LISTENING');
    setIsListening(true);

    const stopFn = await startVoiceRecognition({
      language: lang === 'hi' ? 'hi-IN' : 'en-IN',
      onStart: () => {
        setIsListening(true);
        setErrorMessage(null);
      },
      onResult: (heardText) => {
        setIsListening(false);
        processTranscriptToReview(heardText);
      },
      onError: (msg) => {
        setIsListening(false);
        setErrorMessage(msg);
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
      setErrorMessage(null);
      setStage('LISTENING');
      return;
    }

    const timer = setTimeout(() => {
      beginListening();
    }, 100);

    return () => {
      clearTimeout(timer);
      stopListeningRef.current?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedWallet = wallets.find((w) => w.id === parsedWalletId) || wallets[0];
  const selectedCategory = categories.find((c) => c.id === parsedCategoryId) || categories[0];
  const selfMember = members.find((m) => m.isSelf) || members[0];

  const getTypeBadgeLabel = (t: TransactionType) => {
    switch (t) {
      case 'INCOME':
        return lang === 'hi' ? 'आमदनी (Income)' : 'Income';
      case 'UDHAAR_GIVEN':
        return lang === 'hi' ? 'उधार दिया (Udhaar Given)' : 'Udhaar Given';
      case 'UDHAAR_TAKEN':
        return lang === 'hi' ? 'उधार लिया (Udhaar Taken)' : 'Udhaar Taken';
      case 'TRANSFER':
        return lang === 'hi' ? 'ट्रांसफर (Transfer)' : 'Transfer';
      default:
        return lang === 'hi' ? 'खर्च (Expense)' : 'Expense';
    }
  };

  const handleConfirmAndSave = () => {
    if (!parsedAmount || parsedAmount <= 0) {
      setErrorMessage(
        lang === 'hi'
          ? 'रकम स्पष्ट नहीं हुई। कृपया "Edit" दबाएं या फिर से बोलें।'
          : 'Amount was not detected. Tap "Edit" to enter the amount or speak again.'
      );
      return;
    }

    const newTx: Transaction = {
      id: `tx-voice-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: parsedAmount,
      type: parsedType,
      timestamp: Date.now(),
      walletId: selectedWallet?.id || 'w-cash',
      categoryId: selectedCategory?.id || 'c-groceries',
      paidByMemberId: selfMember?.id,
      vendor: parsedVendor || selectedCategory?.name || 'Voice Entry',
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
      vendor: parsedVendor,
      note: parsedNote,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Google Style Voice AI Assistant"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden animate-in slide-in-from-bottom-4 duration-200">
        {/* Grab Handle + Top Header */}
        <div className="pt-2.5 pb-3 px-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'hi' ? 'वॉइस AI हिसाब (Voice AI)' : 'Hisab Voice AI'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {getTranslation(lang, 'voicePromptSub')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice overlay"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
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
                    } else {
                      beginListening();
                    }
                  }}
                  aria-label={isListening ? 'Stop listening' : 'Start listening'}
                  className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 ${
                    isListening
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {isListening ? <Mic className="w-7 h-7" /> : <MicOff className="w-7 h-7" />}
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
                    ? 'माइक दबाकर बोलें या नीचे वाक्य चुनें'
                    : 'Tap the mic to speak or try a voice phrase below'}
                </p>
              </div>

              {/* Clean Error Handling if Browser Mic Permission is Denied */}
              {errorMessage && (
                <div className="flex items-start gap-2 text-left p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block">{errorMessage}</span>
                    <span className="text-[11px] text-amber-800">
                      {lang === 'hi'
                        ? 'आप नीचे दिए गए बॉक्स में सीधे हिंग्लिश वाक्य टाइप या टैप करके भी टेस्ट कर सकते हैं।'
                        : 'You can also type or tap a spoken Hinglish phrase below to parse immediately.'}
                    </span>
                  </div>
                </div>
              )}

              {/* Live Speech-to-Text Preview / Direct Phrase Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (transcript.trim()) {
                    processTranscriptToReview(transcript);
                  }
                }}
                className="flex items-center gap-2 pt-1"
              >
                <input
                  type="text"
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder='e.g. "GPay se 250 doodh ke liye"'
                  aria-label="Live voice transcript"
                  className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
                />
                <button
                  type="submit"
                  disabled={!transcript.trim()}
                  aria-label="Parse spoken phrase"
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'पार्स करें' : 'Parse'}</span>
                </button>
              </form>

              {/* Quick Voice Simulation Chips */}
              <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
                {[
                  'GPay se 250 doodh ke liye',
                  'Cash se 500 sabzi mandi',
                  'Salary 50000 bank me aaye',
                  'Sharma ji ko 2000 udhaar diye',
                ].map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => processTranscriptToReview(phrase)}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-600 border border-slate-200 transition-colors"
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
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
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

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      {getTranslation(lang, 'category')}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {lang === 'hi'
                        ? selectedCategory?.hindiName || selectedCategory?.name
                        : selectedCategory?.name || 'General'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      {getTranslation(lang, 'paymentWallet')}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {selectedWallet?.name || 'Cash'}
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

              {errorMessage && (
                <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {errorMessage}
                </p>
              )}

              {/* Action Row: Small "Edit" button + Prominent 1-Tap "Confirm & Save" button */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{getTranslation(lang, 'editButton')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleConfirmAndSave}
                  className="flex-1 py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-transform active:scale-98"
                >
                  <Check className="w-4 h-4" />
                  <span>{getTranslation(lang, 'confirmAndSave')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
