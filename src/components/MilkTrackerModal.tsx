import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Settings,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Category, Language, Member, Transaction, Wallet } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import {
  type MilkTrackerData,
  type MilkExtraEntry,
  type MilkUnit,
  getTodayLocalYYYYMMDD,
  getCurrentLocalYYYYMM,
  getDaysInYearMonth,
  shiftYearMonth,
  formatMilkQty,
  getDayMilkEntry,
  getMonthMilkSummary,
  getMultiMonthPendingSummary,
  resolveMilkRateForDate,
  updateMilkConfig,
  setMilkDayOverride,
  clearMilkDayOverride,
  setMilkMonthPayment,
  round2,
} from '../utils/milkTracker';

interface MilkTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  milkData: MilkTrackerData;
  onChangeMilkData: (next: MilkTrackerData) => void;
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
  members: Member[];
  activeWorkspaceId: string;
  onSaveTransaction: (tx: Transaction) => void;
  onUpdateTransaction: (tx: Transaction) => void;
}

const QUICK_QTY_CHIPS = [0, 0.5, 0.75, 1, 1.25, 1.5, 2];
const EXTRA_QTY_CHIPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const EXTRA_SLOT_PRESETS: Array<{ labelEn: string; labelHi: string }> = [
  { labelEn: 'Afternoon', labelHi: 'दोपहर' },
  { labelEn: 'Night', labelHi: 'रात' },
  { labelEn: 'Other', labelHi: 'अन्य' },
];

const WEEKDAYS_HI = ['रवि', 'सोम', 'मंग', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatMonthLabel(yearMonth: string, lang: Language): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  return new Date(y, m - 1, 1).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function formatShortDate(dateStr: string, lang: Language): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function formatFullDate(dateStr: string, lang: Language): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export const MilkTrackerModal: React.FC<MilkTrackerModalProps> = ({
  isOpen,
  onClose,
  lang,
  milkData,
  onChangeMilkData,
  transactions,
  wallets,
  categories,
  members,
  activeWorkspaceId,
  onSaveTransaction,
  onUpdateTransaction,
}) => {
  const isHi = lang === 'hi';
  const todayStr = getTodayLocalYYYYMMDD();
  const [activeMonth, setActiveMonth] = useState<string>(() => getCurrentLocalYYYYMM());

  // Settings panel state
  const [showSettings, setShowSettings] = useState(false);
  const [cfgUnit, setCfgUnit] = useState<MilkUnit>(milkData.config.unit);
  const [cfgMorning, setCfgMorning] = useState<string>(String(milkData.config.defaultMorning));
  const [cfgEvening, setCfgEvening] = useState<string>(String(milkData.config.defaultEvening));
  const [cfgStartDate, setCfgStartDate] = useState<string>(milkData.config.startDate);
  const [cfgNewRate, setCfgNewRate] = useState<string>(() =>
    String(resolveMilkRateForDate(todayStr, milkData.config))
  );
  const [cfgRateEffective, setCfgRateEffective] = useState<string>(todayStr);
  const [settingsSavedNotice, setSettingsSavedNotice] = useState<string | null>(null);

  // Day editor bottom sheet state
  const [editingDateStr, setEditingDateStr] = useState<string | null>(null);
  const [dayMorningStr, setDayMorningStr] = useState<string>('1');
  const [dayEveningStr, setDayEveningStr] = useState<string>('1');
  const [dayExtraEntries, setDayExtraEntries] = useState<Array<{ id: string; label: string; time: string; qtyStr: string }>>([]);
  const [dayNote, setDayNote] = useState<string>('');

  // Bill payment modal state
  const [showPaymentSheet, setShowPaymentSheet] = useState(false);
  const [paymentAmountStr, setPaymentAmountStr] = useState<string>('');
  const [syncToLedger, setSyncToLedger] = useState<boolean>(true);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const currentToday = getTodayLocalYYYYMMDD();
      setCfgUnit(milkData.config.unit);
      setCfgMorning(String(milkData.config.defaultMorning));
      setCfgEvening(String(milkData.config.defaultEvening));
      setCfgStartDate(milkData.config.startDate);
      setCfgNewRate(String(resolveMilkRateForDate(currentToday, milkData.config)));
      setCfgRateEffective(currentToday);
      setSettingsSavedNotice(null);
      setPaymentNotice(null);
    }
  }, [isOpen, milkData.config]);

  const monthSummary = useMemo(
    () => getMonthMilkSummary(activeMonth, milkData, todayStr),
    [activeMonth, milkData, todayStr]
  );

  const multiPending = useMemo(
    () => getMultiMonthPendingSummary(milkData, todayStr),
    [milkData, todayStr]
  );

  const todayRate = resolveMilkRateForDate(todayStr, milkData.config);

  const calendarCells = useMemo(() => {
    const [y, m] = activeMonth.split('-').map(Number);
    const firstWeekday = new Date(y, m - 1, 1).getDay(); // 0=Sun
    const daysCount = getDaysInYearMonth(activeMonth);
    const blanks = Array.from({ length: firstWeekday }, (_, i) => ({
      type: 'blank' as const,
      key: `blank-${i}`,
    }));
    const days = Array.from({ length: daysCount }, (_, i) => {
      const dayNum = i + 1;
      const dateStr = `${activeMonth}-${String(dayNum).padStart(2, '0')}`;
      return {
        type: 'day' as const,
        key: dateStr,
        dayNum,
        entry: getDayMilkEntry(dateStr, milkData, todayStr),
      };
    });
    return [...blanks, ...days];
  }, [activeMonth, milkData, todayStr]);

  if (!isOpen) return null;

  const openDayEditor = (dateStr: string) => {
    const entry = getDayMilkEntry(dateStr, milkData, todayStr);
    if (entry.status === 'inactive') return;
    setEditingDateStr(dateStr);
    if (entry.status === 'future') {
      setDayMorningStr(String(milkData.config.defaultMorning));
      setDayEveningStr(String(milkData.config.defaultEvening));
      setDayExtraEntries([]);
      setDayNote('');
    } else {
      setDayMorningStr(String(entry.morning));
      setDayEveningStr(String(entry.evening));
      setDayExtraEntries(
        (entry.extraEntries || []).map((ex) => ({
          id: ex.id,
          label: ex.label,
          time: ex.time || '',
          qtyStr: String(ex.qty),
        }))
      );
      setDayNote(entry.note || '');
    }
  };

  const handleAddExtraEntry = () => {
    setDayExtraEntries((prev) => [
      ...prev,
      {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: isHi ? 'दोपहर' : 'Afternoon',
        time: '',
        qtyStr: '1',
      },
    ]);
  };

  const handleUpdateExtraEntry = (
    id: string,
    patch: Partial<{ label: string; time: string; qtyStr: string }>
  ) => {
    setDayExtraEntries((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemoveExtraEntry = (id: string) => {
    setDayExtraEntries((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const mQty = Math.max(0, Number(cfgMorning) || 0);
    const eQty = Math.max(0, Number(cfgEvening) || 0);
    const parsedRate = Number(cfgNewRate);
    const next = updateMilkConfig(
      milkData,
      {
        unit: cfgUnit,
        defaultMorning: mQty,
        defaultEvening: eQty,
        startDate: cfgStartDate,
        newRate: Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : undefined,
        rateEffectiveFrom: cfgRateEffective || todayStr,
      },
      todayStr
    );
    onChangeMilkData(next);
    setSettingsSavedNotice(isHi ? 'सेटिंग्स सेव हो गईं!' : 'Milk settings saved!');
    setTimeout(() => setSettingsSavedNotice(null), 2500);
    setShowSettings(false);
  };

  const handleSaveDayOverride = () => {
    if (!editingDateStr) return;
    const mVal = Math.max(0, Number(dayMorningStr) || 0);
    const eVal = Math.max(0, Number(dayEveningStr) || 0);
    const cleanExtras: MilkExtraEntry[] = dayExtraEntries
      .map((ex) => ({
        id: ex.id,
        label: ex.label.trim() || (isHi ? 'दोपहर' : 'Afternoon'),
        ...(ex.time.trim() ? { time: ex.time.trim() } : {}),
        qty: round2(Math.max(0, Number(ex.qtyStr) || 0)),
      }))
      .filter((ex) => ex.qty > 0);
    const next = setMilkDayOverride(milkData, editingDateStr, {
      morning: mVal,
      evening: eVal,
      note: dayNote,
      extraEntries: cleanExtras,
    });
    onChangeMilkData(next);
    setEditingDateStr(null);
  };

  const handleResetDay = () => {
    if (!editingDateStr) return;
    setDayExtraEntries([]);
    setDayNote('');
    const next = clearMilkDayOverride(milkData, editingDateStr);
    onChangeMilkData(next);
    setEditingDateStr(null);
  };

  const handleMarkZeroDay = () => {
    if (!editingDateStr) return;
    setDayExtraEntries([]);
    const next = setMilkDayOverride(milkData, editingDateStr, {
      morning: 0,
      evening: 0,
      note: dayNote.trim() || (isHi ? 'दूध बंद' : 'No milk'),
      extraEntries: [],
    });
    onChangeMilkData(next);
    setEditingDateStr(null);
  };

  const openPaymentModal = () => {
    const existing = milkData.payments[activeMonth];
    const defaultAmt =
      existing && existing.paidAmount > 0 ? existing.paidAmount : monthSummary.totalBill;
    setPaymentAmountStr(defaultAmt > 0 ? String(defaultAmt) : '');
    setSyncToLedger(true);
    setPaymentNotice(null);
    setShowPaymentSheet(true);
  };

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    const paidAmount = round2(Math.max(0, Number(paymentAmountStr) || 0));
    const existingPayment = milkData.payments[activeMonth];
    let linkedTxId = existingPayment?.transactionId;

    if (syncToLedger && paidAmount > 0) {
      const existingTx = linkedTxId
        ? transactions.find((t) => t.id === linkedTxId)
        : undefined;
      const monthLabel = formatMonthLabel(activeMonth, lang);
      const dairyCat =
        categories.find(
          (c) =>
            c.name.toLowerCase().includes('milk') ||
            c.name.toLowerCase().includes('dairy') ||
            c.hindiName?.includes('दूध')
        ) || categories[0];
      const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
      const selfMember = members.find((m) => m.isSelf) || members[0];
      const qtySummary = `${formatMilkQty(monthSummary.totalMilk)} ${milkData.config.unit}`;

      if (existingTx) {
        onUpdateTransaction({
          ...existingTx,
          amount: paidAmount,
          vendor: isHi ? `दूध का बिल (${monthLabel})` : `Milk Bill (${monthLabel})`,
          note: `${qtySummary} · ${activeMonth}`,
          quantity: monthSummary.totalMilk,
          unit: milkData.config.unit === 'Ltr' ? 'ltr' : 'kg',
          updatedAt: Date.now(),
        });
      } else {
        const newTxId = `tx-milk-${activeMonth}-${Date.now()}`;
        linkedTxId = newTxId;
        onSaveTransaction({
          id: newTxId,
          workspaceId: activeWorkspaceId,
          amount: paidAmount,
          type: 'EXPENSE',
          timestamp: Date.now(),
          walletId: cashWallet?.id || 'w-cash',
          categoryId: dairyCat?.id || 'c-dairy',
          paidByMemberId: selfMember?.id,
          vendor: isHi ? `दूध का बिल (${monthLabel})` : `Milk Bill (${monthLabel})`,
          itemName: isHi ? 'दूध बिल' : 'Milk Bill',
          quantity: monthSummary.totalMilk,
          unit: milkData.config.unit === 'Ltr' ? 'ltr' : 'kg',
          note: `${qtySummary} · ${activeMonth}`,
          isVoiceLogged: false,
          isSmsParsed: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
    }

    const next = setMilkMonthPayment(milkData, activeMonth, {
      paidAmount,
      paidAt: new Date().toISOString(),
      transactionId: linkedTxId,
    });
    onChangeMilkData(next);
    setShowPaymentSheet(false);
    setPaymentNotice(
      paidAmount > 0
        ? isHi
          ? `₹${paidAmount} पेमेंट सेव हो गया!`
          : `Saved payment of ${formatIndianCurrency(paidAmount)}!`
        : isHi
        ? 'पेमेंट हट गया।'
        : 'Payment cleared.'
    );
    setTimeout(() => setPaymentNotice(null), 2500);
  };

  const editingRate = editingDateStr
    ? resolveMilkRateForDate(editingDateStr, milkData.config)
    : todayRate;
  const previewMorning = Math.max(0, Number(dayMorningStr) || 0);
  const previewEvening = Math.max(0, Number(dayEveningStr) || 0);
  const previewExtraTotal = round2(
    dayExtraEntries.reduce((sum, ex) => sum + Math.max(0, Number(ex.qtyStr) || 0), 0)
  );
  const previewTotal = round2(previewMorning + previewEvening + previewExtraTotal);
  const previewAmount = round2(previewTotal * editingRate);

  const existingMonthPayment = milkData.payments[activeMonth];
  const hasLinkedTxInLedger = Boolean(
    existingMonthPayment?.transactionId &&
      transactions.some((t) => t.id === existingMonthPayment.transactionId)
  );
  const weekdays = isHi ? WEEKDAYS_HI : WEEKDAYS_EN;
  const unit = milkData.config.unit;

  return (
    <div
      data-testid="milk-tracker-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[94vh] overflow-hidden">
        {/* 1. Compact Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 sm:px-5 py-3 border-b border-slate-100 bg-emerald-50/60">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
              <span>🥛</span>
              <span className="truncate">
                {isHi ? 'दूध का हिसाब' : 'Milk Tracker'}
              </span>
            </h2>
            <p className="text-[11px] font-medium text-slate-600 truncate">
              {formatMilkQty(milkData.config.defaultMorning)}+
              {formatMilkQty(milkData.config.defaultEvening)} {unit} · ₹{todayRate}/{unit} ·{' '}
              {isHi ? 'शुरू' : 'From'} {formatShortDate(milkData.config.startDate, lang)}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="milk-settings-toggle-btn"
              onClick={() => setShowSettings((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                showSettings
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{isHi ? 'सेटिंग' : 'Settings'}</span>
            </button>

            <button
              type="button"
              data-testid="milk-modal-close-btn"
              onClick={onClose}
              aria-label="Close Milk Tracker"
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-3">
          {settingsSavedNotice && (
            <div className="p-2 rounded-lg bg-emerald-600 text-white text-xs font-bold text-center">
              {settingsSavedNotice}
            </div>
          )}
          {paymentNotice && (
            <div
              data-testid="milk-payment-notice"
              className="p-2 rounded-lg bg-emerald-600 text-white text-xs font-bold text-center"
            >
              {paymentNotice}
            </div>
          )}

          {/* Collapsible Settings Panel */}
          {showSettings && (
            <form
              onSubmit={handleSaveSettings}
              data-testid="milk-settings-panel"
              className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
            >
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                    {isHi ? 'सुबह नियमित' : 'Morning Qty'}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    data-testid="milk-cfg-morning"
                    value={cfgMorning}
                    onChange={(e) => setCfgMorning(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                    {isHi ? 'शाम नियमित' : 'Evening Qty'}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    data-testid="milk-cfg-evening"
                    value={cfgEvening}
                    onChange={(e) => setCfgEvening(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                    {isHi ? 'इकाई' : 'Unit'}
                  </label>
                  <select
                    data-testid="milk-cfg-unit"
                    value={cfgUnit}
                    onChange={(e) => setCfgUnit(e.target.value as MilkUnit)}
                    className="w-full px-2 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    <option value="kg">kg</option>
                    <option value="Ltr">Ltr</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                    {isHi ? 'नया भाव (₹)' : 'New Rate (₹)'}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    data-testid="milk-cfg-rate"
                    value={cfgNewRate}
                    onChange={(e) => setCfgNewRate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                    {isHi ? 'कब से लागू (Effective)' : 'Effective Date'}
                  </label>
                  <input
                    type="date"
                    data-testid="milk-cfg-rate-effective"
                    value={cfgRateEffective}
                    onChange={(e) => setCfgRateEffective(e.target.value)}
                    className="w-full px-2 py-1.5 text-[11px] font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                  {isHi ? 'शुरू तारीख (Start Date)' : 'Start Date (शुरू तारीख)'}
                </label>
                <input
                  type="date"
                  data-testid="milk-cfg-start-date"
                  value={cfgStartDate}
                  onChange={(e) => setCfgStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  {isHi
                    ? 'नया भाव सिर्फ चुनी हुई तारीख से आगे लागू होगा; पुराने महीनों का बिल नहीं बदलेगा।'
                    : 'Rate changes apply forward only; past months stay untouched.'}
                </p>
              </div>

              <button
                type="submit"
                data-testid="milk-save-settings-btn"
                className="w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer"
              >
                {isHi ? 'Save Settings (सेटिंग सेव करें)' : 'Save Settings'}
              </button>
            </form>
          )}

          {/* 2. Month Switcher */}
          <div className="flex items-center justify-between gap-2 bg-slate-100 rounded-xl p-1">
            <button
              type="button"
              data-testid="milk-prev-month-btn"
              onClick={() => setActiveMonth((m) => shiftYearMonth(m, -1))}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-0.5 shadow-2xs cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{isHi ? 'पिछला' : 'Prev'}</span>
            </button>

            <span
              data-testid="milk-active-month-label"
              className="text-xs sm:text-sm font-black text-slate-900 truncate"
            >
              {formatMonthLabel(activeMonth, lang)}
            </span>

            <button
              type="button"
              data-testid="milk-next-month-btn"
              onClick={() => setActiveMonth((m) => shiftYearMonth(m, 1))}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-0.5 shadow-2xs cursor-pointer"
            >
              <span>{isHi ? 'अगला' : 'Next'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Live Bill Summary Card */}
          <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-100 min-w-0">
                <div className="text-[10px] font-bold text-emerald-800 truncate">
                  {isHi ? 'कुल दूध' : 'Total Milk'}
                </div>
                <div
                  data-testid="milk-month-total-qty"
                  className="text-sm font-black font-mono tabular-nums text-emerald-950"
                >
                  {formatMilkQty(monthSummary.totalMilk)} {unit}
                </div>
                <div className="text-[9px] font-semibold text-emerald-700 tabular-nums truncate">
                  {formatMilkQty(monthSummary.morningTotal)}+{formatMilkQty(monthSummary.eveningTotal)}
                  {monthSummary.extraTotal > 0 ? `+${formatMilkQty(monthSummary.extraTotal)}` : ''}
                </div>
              </div>

              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 min-w-0">
                <div className="text-[10px] font-bold text-slate-600 truncate">
                  {isHi ? 'महीने का बिल' : 'Month Bill'}
                </div>
                <div
                  data-testid="milk-month-total-bill"
                  className="text-sm font-black font-mono tabular-nums text-slate-900"
                >
                  {formatIndianCurrency(monthSummary.totalBill)}
                </div>
                <div className="text-[9px] font-semibold text-slate-500 truncate">
                  {monthSummary.activeDaysCount} {isHi ? 'दिन' : 'days'}
                </div>
              </div>

              <div
                className={`p-2 rounded-lg border min-w-0 ${
                  monthSummary.pendingAmount > 0
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-emerald-50 border-emerald-200'
                }`}
              >
                <div
                  className={`text-[10px] font-bold truncate ${
                    monthSummary.pendingAmount > 0 ? 'text-amber-800' : 'text-emerald-800'
                  }`}
                >
                  {monthSummary.pendingAmount > 0
                    ? isHi
                      ? 'बकाया'
                      : 'Pending'
                    : isHi
                    ? 'जमा'
                    : 'Paid'}
                </div>
                <div
                  data-testid="milk-month-pending-amt"
                  className={`text-sm font-black font-mono tabular-nums ${
                    monthSummary.pendingAmount > 0 ? 'text-amber-950' : 'text-emerald-800'
                  }`}
                >
                  {monthSummary.pendingAmount > 0
                    ? formatIndianCurrency(monthSummary.pendingAmount)
                    : formatIndianCurrency(monthSummary.paidAmount)}
                </div>
                <div className="text-[9px] font-semibold text-slate-600 truncate tabular-nums">
                  {monthSummary.paidAmount > 0
                    ? `${isHi ? 'जमा' : 'Paid'}: ₹${formatMilkQty(monthSummary.paidAmount)}`
                    : monthSummary.pendingAmount > 0
                    ? isHi
                      ? 'बाकी है'
                      : 'Unpaid'
                    : '✓ Clear'}
                </div>
              </div>
            </div>

            {multiPending.unpaidMonthsCount >= 2 && (
              <div
                data-testid="milk-multimonth-pending-strip"
                className="px-2.5 py-1.5 rounded-lg bg-amber-100 border border-amber-300 flex items-center justify-between gap-2 text-[11px] font-bold text-amber-950"
              >
                <span className="inline-flex items-center gap-1 min-w-0">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="truncate">
                    कुल बकाया ({multiPending.unpaidMonthsCount} महीने):{' '}
                    {formatIndianCurrency(multiPending.totalPendingAmount)}
                  </span>
                </span>
              </div>
            )}

            <button
              type="button"
              data-testid="milk-pay-bill-btn"
              onClick={openPaymentModal}
              className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>
                {existingMonthPayment && existingMonthPayment.paidAmount > 0
                  ? isHi
                    ? 'पेमेंट बदलें (Edit Payment)'
                    : 'Edit Payment'
                  : isHi
                  ? 'बिल जमा करें (Pay Bill)'
                  : 'Pay Bill'}
              </span>
            </button>
          </div>

          {/* Empty Setup Hint when default is 0+0 and month has 0 milk */}
          {milkData.config.defaultMorning === 0 &&
            milkData.config.defaultEvening === 0 &&
            monthSummary.totalMilk === 0 && (
              <div
                data-testid="milk-empty-setup-hint"
                className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-600 text-center leading-snug"
              >
                {isHi
                  ? 'रोज़ का नियमित दूध सेट करने के लिए ऊपर ⚙️ Settings दबाएं, या किसी भी तारीख पर टैप करके जोड़ें'
                  : 'Tap ⚙️ Settings above to set daily milk, or tap any date to log'}
              </div>
            )}

          {/* 3. Zero-Overflow 7-Column Calendar Grid */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-7 gap-1 text-center">
              {weekdays.map((wd) => (
                <div
                  key={wd}
                  className="text-[10px] font-bold text-slate-500 py-0.5 truncate"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div data-testid="milk-calendar-grid" className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                if (cell.type === 'blank') {
                  return <div key={cell.key} className="min-h-[50px]" />;
                }
                const { dayNum, entry } = cell;
                const isToday = entry.dateStr === todayStr;
                const isInactive = entry.status === 'inactive';
                const isFuture = entry.status === 'future';
                const isEmpty = entry.status === 'empty';

                let cellStyle =
                  'bg-emerald-50/80 border-emerald-200 text-emerald-950 hover:bg-emerald-100/70';
                if (isInactive || isFuture) {
                  cellStyle = 'bg-slate-50 border-slate-100 text-slate-400';
                } else if (isEmpty) {
                  cellStyle =
                    'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100/80';
                } else if (entry.status === 'extra') {
                  cellStyle =
                    'bg-blue-50 border-blue-400 text-blue-950 hover:bg-blue-100/70';
                } else if (entry.status === 'absent' || entry.status === 'less') {
                  cellStyle =
                    'bg-rose-50/80 border-rose-200 text-rose-900 hover:bg-rose-100/70';
                }

                const splitRaw = `${formatMilkQty(entry.morning)}+${formatMilkQty(entry.evening)}`;
                const hasExtraTimed = entry.extraTotal > 0;
                let bottomBadge = '';
                if (!isInactive && !isFuture && !isEmpty) {
                  if (hasExtraTimed) {
                    const extraSplit = `${splitRaw}+`;
                    if (entry.morning > 0 && entry.evening > 0 && extraSplit.length <= 6) {
                      bottomBadge = extraSplit;
                    } else if (entry.morning > 0) {
                      bottomBadge = isHi ? 'सु+' : 'AM+';
                    } else if (entry.evening > 0) {
                      bottomBadge = isHi ? 'शा+' : 'PM+';
                    } else {
                      bottomBadge = `+${formatMilkQty(entry.extraTotal)}`.length <= 6 ? `+${formatMilkQty(entry.extraTotal)}` : '+';
                    }
                  } else if (entry.morning > 0 && entry.evening > 0) {
                    bottomBadge = splitRaw.length <= 6 ? splitRaw : '•';
                  } else if (entry.morning > 0) {
                    bottomBadge = isHi ? 'सु' : 'AM';
                  } else if (entry.evening > 0) {
                    bottomBadge = isHi ? 'शा' : 'PM';
                  } else if (entry.isOverride) {
                    bottomBadge = '•';
                  }
                }

                return (
                  <button
                    key={cell.key}
                    type="button"
                    data-testid={`milk-day-cell-${entry.dateStr}`}
                    disabled={isInactive}
                    onClick={() => openDayEditor(entry.dateStr)}
                    className={`min-h-[52px] px-0.5 py-1 rounded-lg border flex flex-col items-center justify-between transition-all overflow-hidden ${cellStyle} ${
                      isToday ? 'ring-2 ring-slate-900 ring-offset-0' : ''
                    } ${isInactive ? 'cursor-not-allowed opacity-60' : 'cursor-pointer active:scale-95'}`}
                  >
                    <span className="text-[10px] font-semibold leading-none opacity-80">
                      {dayNum}
                    </span>
                    <span className="text-xs font-black leading-none tabular-nums">
                      {isInactive || isFuture || isEmpty ? '—' : formatMilkQty(entry.total)}
                    </span>
                    <span className="text-[9px] font-bold leading-none tabular-nums opacity-75 h-[9px] whitespace-nowrap">
                      {bottomBadge}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Compact Color Legend */}
            <div className="flex items-center justify-center flex-wrap gap-2.5 pt-1 text-[10px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-300" />
                {isHi ? 'नियमित' : 'Regular'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-100 border border-blue-400" />
                {isHi ? 'अतिरिक्त' : 'Extra'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 border border-rose-300" />
                {isHi ? 'कम / बंद' : 'Less / 0'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs border-2 border-slate-900" />
                {isHi ? 'आज' : 'Today'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Scroll-Safe 1-Tap Day Editor Bottom Sheet */}
      {editingDateStr && (
        <div
          data-testid="milk-day-editor-sheet"
          className="fixed inset-0 z-60 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 max-h-[88vh] flex flex-col overflow-hidden">
            {/* Fixed Header */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-white">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  {formatFullDate(editingDateStr, lang)}
                </h3>
                <p className="text-[11px] font-semibold text-slate-500">
                  {isHi ? 'उस दिन का भाव' : 'Rate'}: ₹{editingRate}/{unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDateStr(null)}
                aria-label="Close day editor"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5">
              {/* Morning Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    {isHi ? 'सुबह (Morning)' : 'Morning (सुबह)'}
                  </span>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    data-testid="milk-day-morning-input"
                    value={dayMorningStr}
                    onChange={(e) => setDayMorningStr(e.target.value)}
                    className="w-20 px-2 py-1 text-xs font-mono font-bold text-right rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_QTY_CHIPS.map((q) => (
                    <button
                      key={`am-${q}`}
                      type="button"
                      data-testid={`milk-morning-chip-${q}`}
                      onClick={() => setDayMorningStr(String(q))}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        Number(dayMorningStr) === q
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Evening Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    {isHi ? 'शाम (Evening)' : 'Evening (शाम)'}
                  </span>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    data-testid="milk-day-evening-input"
                    value={dayEveningStr}
                    onChange={(e) => setDayEveningStr(e.target.value)}
                    className="w-20 px-2 py-1 text-xs font-mono font-bold text-right rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_QTY_CHIPS.map((q) => (
                    <button
                      key={`pm-${q}`}
                      type="button"
                      data-testid={`milk-evening-chip-${q}`}
                      onClick={() => setDayEveningStr(String(q))}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        Number(dayEveningStr) === q
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* On-Demand Extra Entry Cards (Only shown when added) */}
              {dayExtraEntries.length > 0 && (
                <div className="space-y-2">
                  {dayExtraEntries.map((ex, idx) => (
                    <div
                      key={ex.id}
                      data-testid={`milk-extra-entry-card-${idx}`}
                      className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2"
                    >
                      {/* Row 1: Presets + Label + Time + Remove */}
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <div className="flex items-center gap-1 flex-wrap">
                          {EXTRA_SLOT_PRESETS.map((preset) => {
                            const targetLabel = isHi ? preset.labelHi : preset.labelEn;
                            const isActive =
                              ex.label === preset.labelEn || ex.label === preset.labelHi;
                            return (
                              <button
                                key={preset.labelEn}
                                type="button"
                                data-testid={`milk-extra-preset-${idx}-${preset.labelEn.toLowerCase()}`}
                                onClick={() =>
                                  handleUpdateExtraEntry(ex.id, { label: targetLabel })
                                }
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                                  isActive
                                    ? 'bg-blue-700 text-white border-blue-700'
                                    : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-100'
                                }`}
                              >
                                {isHi ? `${preset.labelHi}` : `${preset.labelEn}`}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          data-testid={`milk-extra-remove-${idx}`}
                          onClick={() => handleRemoveExtraEntry(ex.id)}
                          aria-label="Remove extra entry"
                          className="w-6 h-6 rounded-md bg-white hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-700 text-xs font-black flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          data-testid={`milk-extra-label-input-${idx}`}
                          value={ex.label}
                          onChange={(e) =>
                            handleUpdateExtraEntry(ex.id, { label: e.target.value })
                          }
                          placeholder="Afternoon / दोपहर"
                          className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 bg-white text-slate-900"
                        />
                        <input
                          type="time"
                          data-testid={`milk-extra-time-input-${idx}`}
                          value={ex.time}
                          onChange={(e) =>
                            handleUpdateExtraEntry(ex.id, { time: e.target.value })
                          }
                          aria-label="Extra delivery time"
                          className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-blue-200 bg-white text-slate-900"
                        />
                      </div>

                      {/* Row 2: Quantity Chips + Decimal Input */}
                      <div className="flex items-center gap-1.5">
                        <div className="flex flex-wrap gap-1 flex-1 min-w-0">
                          {EXTRA_QTY_CHIPS.map((q) => (
                            <button
                              key={`${ex.id}-q-${q}`}
                              type="button"
                              data-testid={`milk-extra-chip-${idx}-${q}`}
                              onClick={() =>
                                handleUpdateExtraEntry(ex.id, { qtyStr: String(q) })
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                                Number(ex.qtyStr) === q
                                  ? 'bg-blue-700 text-white border-blue-700'
                                  : 'bg-white text-slate-700 border-blue-200 hover:bg-blue-100'
                              }`}
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          data-testid={`milk-extra-qty-input-${idx}`}
                          value={ex.qtyStr}
                          onChange={(e) =>
                            handleUpdateExtraEntry(ex.id, { qtyStr: e.target.value })
                          }
                          className="w-16 px-2 py-1 text-xs font-mono font-bold text-right rounded-lg border border-blue-200 bg-white text-slate-900 shrink-0"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Compact On-Demand "+ Add Extra Milk" Button */}
              <button
                type="button"
                data-testid="milk-add-extra-btn"
                onClick={handleAddExtraEntry}
                className="w-full py-2 px-3 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/40 hover:bg-blue-50 text-blue-800 text-xs font-bold transition-colors cursor-pointer"
              >
                + Add Extra Milk (दोपहर / अन्य जोड़ें)
              </button>

              {/* Live Calculation Preview */}
              <div
                data-testid="milk-day-preview"
                className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center text-xs font-black text-emerald-950"
              >
                {isHi ? 'आज का कुल' : 'Day Total'}: {formatMilkQty(previewTotal)} {unit} ·{' '}
                {formatIndianCurrency(previewAmount)}
                {previewExtraTotal > 0 && (
                  <span className="ml-1 text-[11px] font-bold text-blue-700">
                    (+{formatMilkQty(previewExtraTotal)} {isHi ? 'अतिरिक्त' : 'extra'})
                  </span>
                )}
              </div>

              {/* Optional Note */}
              <input
                type="text"
                data-testid="milk-day-note-input"
                value={dayNote}
                onChange={(e) => setDayNote(e.target.value)}
                placeholder={isHi ? 'नोट (वैकल्पिक, जैसे मेहमान आए, खीर के लिए)' : 'Note (optional, e.g., Guests, Kheer)'}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
              />
            </div>

            {/* Pinned Footer (Always Visible on Mobile) */}
            <div className="shrink-0 px-4 py-3 border-t border-slate-100 bg-white space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="milk-day-absent-btn"
                  onClick={handleMarkZeroDay}
                  className="py-2 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold cursor-pointer"
                >
                  {isHi ? 'दूध बंद (0)' : 'No Milk (0)'}
                </button>
                <button
                  type="button"
                  data-testid="milk-day-reset-btn"
                  onClick={handleResetDay}
                  className="py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isHi ? 'नियमित करें' : 'Reset'}</span>
                </button>
              </div>

              <button
                type="button"
                data-testid="milk-day-save-btn"
                onClick={handleSaveDayOverride}
                className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer"
              >
                {isHi ? 'Save (सेव करें)' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smart Non-Duplicating Bill Payment Sheet */}
      {showPaymentSheet && (
        <div
          data-testid="milk-payment-sheet"
          className="fixed inset-0 z-60 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
        >
          <form
            onSubmit={handleSavePayment}
            className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-sm shadow-2xl border border-slate-200 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900">
                {isHi ? 'दूध बिल पेमेंट' : 'Milk Bill Payment'} ·{' '}
                {formatMonthLabel(activeMonth, lang)}
              </h3>
              <button
                type="button"
                onClick={() => setShowPaymentSheet(false)}
                aria-label="Close payment sheet"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex items-center justify-between">
              <span>{isHi ? 'कुल बिल' : 'Total Bill'}:</span>
              <span className="font-mono font-black text-slate-900">
                {formatIndianCurrency(monthSummary.totalBill)}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                {isHi ? 'जमा की गई रकम (₹)' : 'Paid Amount (₹)'}
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                data-testid="milk-payment-amount-input"
                value={paymentAmountStr}
                onChange={(e) => setPaymentAmountStr(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-mono font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
              />
            </div>

            <label className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                data-testid="milk-sync-ledger-checkbox"
                checked={syncToLedger}
                onChange={(e) => setSyncToLedger(e.target.checked)}
                className="mt-0.5 accent-emerald-700"
              />
              <span className="text-[11px] font-bold text-emerald-950 leading-snug">
                {hasLinkedTxInLedger ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      {isHi
                        ? 'मुख्य हिसाब की मौजूदा एंट्री अपडेट करें (डुप्लिकेट नहीं बनेगा)'
                        : 'Update existing linked ledger entry (no duplicate)'}
                    </span>
                  </span>
                ) : isHi ? (
                  'मुख्य हिसाब में खर्च जोड़ें (Sync 1 entry in Ledger)'
                ) : (
                  'Sync 1 expense entry in main Ledger'
                )}
              </span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                data-testid="milk-save-payment-btn"
                className="flex-1 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer"
              >
                {isHi ? 'Save Payment' : 'Save Payment'}
              </button>
              <button
                type="button"
                onClick={() => setShowPaymentSheet(false)}
                className="px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
