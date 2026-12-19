export const MILK_TRACKER_STORAGE_KEY = 'hisab_milk_tracker';
const DRIVE_DIRTY_KEY = 'hisab_drive_dirty';
const LOCAL_UPDATED_AT_KEY = 'hisab_local_updated_at';

export type MilkUnit = 'kg' | 'Ltr';

export interface MilkRateHistoryEntry {
  effectiveFrom: string; // local YYYY-MM-DD
  rate: number;
}

export interface MilkConfig {
  enabled: boolean;
  unit: MilkUnit;
  defaultMorning: number;
  defaultEvening: number;
  startDate: string; // local YYYY-MM-DD
  rateHistory: MilkRateHistoryEntry[];
  configUpdatedAt?: string; // ISO string for multi-device sync
}

export interface MilkExtraEntry {
  id: string;
  label: string;
  time?: string;
  qty: number;
}

export interface MilkDayOverride {
  morning: number;
  evening: number;
  note?: string;
  customRate?: number;
  extraEntries?: MilkExtraEntry[];
  updatedAt?: string; // ISO string for multi-device sync
}

export interface MilkMonthPayment {
  paidAmount: number;
  paidAt: string; // ISO string
  transactionId?: string;
  updatedAt?: string; // ISO string for multi-device sync
}

export interface MilkTrackerData {
  config: MilkConfig;
  overrides: Record<string, MilkDayOverride>; // key: local YYYY-MM-DD
  payments: Record<string, MilkMonthPayment>; // key: local YYYY-MM
}

export type MilkDayStatus = 'inactive' | 'future' | 'empty' | 'regular' | 'extra' | 'less' | 'absent';

export interface MilkDayEntry {
  dateStr: string;
  morning: number;
  evening: number;
  extraEntries: MilkExtraEntry[];
  extraTotal: number;
  total: number;
  rate: number;
  amount: number;
  note?: string;
  isOverride: boolean;
  status: MilkDayStatus;
}

export interface MilkMonthSummary {
  yearMonth: string;
  totalMilk: number;
  morningTotal: number;
  eveningTotal: number;
  extraTotal: number;
  totalBill: number;
  paidAmount: number;
  pendingAmount: number;
  extraDaysCount: number;
  absentDaysCount: number;
  activeDaysCount: number;
}

export interface MilkMultiMonthPendingSummary {
  totalPendingAmount: number;
  unpaidMonthsCount: number;
  unpaidMonths: Array<{ yearMonth: string; pendingAmount: number; totalBill: number }>;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMilkQty(value: number): string {
  const r = round2(value);
  return String(r);
}

/**
 * Timezone-safe local YYYY-MM-DD formatter (ZERO UTC off-by-one bugs).
 */
export function formatLocalYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Timezone-safe local YYYY-MM formatter.
 */
export function formatLocalYYYYMM(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayLocalYYYYMMDD(now: Date = new Date()): string {
  return formatLocalYYYYMMDD(now);
}

export function getCurrentLocalYYYYMM(now: Date = new Date()): string {
  return formatLocalYYYYMM(now);
}

export function parseLocalYYYYMMDD(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function isValidLocalDateStr(dateStr: unknown): dateStr is string {
  return typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

export function isValidYearMonthStr(ym: unknown): ym is string {
  return typeof ym === 'string' && /^\d{4}-\d{2}$/.test(ym);
}

export function getDaysInYearMonth(yearMonth: string): number {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return getCurrentLocalYYYYMM();
  const shifted = new Date(y, m - 1 + deltaMonths, 1);
  return formatLocalYYYYMM(shifted);
}

export function getMonthFirstDayLocal(now: Date = new Date()): string {
  return formatLocalYYYYMMDD(new Date(now.getFullYear(), now.getMonth(), 1));
}

export function sortRateHistory(entries: MilkRateHistoryEntry[]): MilkRateHistoryEntry[] {
  return [...entries]
    .filter((e) => isValidLocalDateStr(e.effectiveFrom) && Number.isFinite(e.rate) && e.rate > 0)
    .map((e) => ({ effectiveFrom: e.effectiveFrom, rate: round2(e.rate) }))
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

export function getDefaultMilkTrackerData(now: Date = new Date()): MilkTrackerData {
  const startDate = getTodayLocalYYYYMMDD(now);
  return {
    config: {
      enabled: true,
      unit: 'kg',
      defaultMorning: 0,
      defaultEvening: 0,
      startDate,
      rateHistory: [{ effectiveFrom: startDate, rate: 60 }],
    },
    overrides: {},
    payments: {},
  };
}

function sanitizeNumberNonNeg(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return round2(num);
}

export function sanitizeExtraEntries(raw: unknown): MilkExtraEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: MilkExtraEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const qty = round2(Number(rec.qty));
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 48)
        : `ex_${Date.now()}_${i}`;
    const label =
      typeof rec.label === 'string' && rec.label.trim()
        ? rec.label.trim().slice(0, 40)
        : 'Extra';
    const time =
      typeof rec.time === 'string' && /^\d{2}:\d{2}$/.test(rec.time.trim())
        ? rec.time.trim()
        : undefined;
    result.push({
      id,
      label,
      ...(time ? { time } : {}),
      qty,
    });
  }
  return result;
}

export function validateMilkTrackerData(raw: unknown): raw is MilkTrackerData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (!obj.config || typeof obj.config !== 'object') return false;
  const cfg = obj.config as Record<string, unknown>;
  if (cfg.unit !== 'kg' && cfg.unit !== 'Ltr') return false;
  if (!isValidLocalDateStr(cfg.startDate)) return false;
  if (!Array.isArray(cfg.rateHistory) || cfg.rateHistory.length === 0) return false;
  if (obj.overrides !== undefined && (typeof obj.overrides !== 'object' || obj.overrides === null || Array.isArray(obj.overrides))) {
    return false;
  }
  if (obj.payments !== undefined && (typeof obj.payments !== 'object' || obj.payments === null || Array.isArray(obj.payments))) {
    return false;
  }
  return true;
}

export function sanitizeMilkTrackerData(raw: unknown, now: Date = new Date()): MilkTrackerData {
  const defaults = getDefaultMilkTrackerData(now);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const rawCfg = (obj.config && typeof obj.config === 'object'
    ? obj.config
    : {}) as Record<string, unknown>;

  const startDate = isValidLocalDateStr(rawCfg.startDate)
    ? rawCfg.startDate
    : defaults.config.startDate;
  const sortedRates = Array.isArray(rawCfg.rateHistory)
    ? sortRateHistory(rawCfg.rateHistory as MilkRateHistoryEntry[])
    : [];
  const rateHistory =
    sortedRates.length > 0 ? sortedRates : [{ effectiveFrom: startDate, rate: 60 }];

  const overrides: Record<string, MilkDayOverride> = {};
  if (obj.overrides && typeof obj.overrides === 'object' && !Array.isArray(obj.overrides)) {
    for (const [dateKey, val] of Object.entries(obj.overrides as Record<string, unknown>)) {
      if (!isValidLocalDateStr(dateKey) || !val || typeof val !== 'object') continue;
      const ov = val as Record<string, unknown>;
      const extraEntries = sanitizeExtraEntries(ov.extraEntries);
      const entry: MilkDayOverride = {
        morning: sanitizeNumberNonNeg(ov.morning, 0),
        evening: sanitizeNumberNonNeg(ov.evening, 0),
      };
      if (typeof ov.note === 'string' && ov.note.trim()) {
        entry.note = ov.note.trim().slice(0, 120);
      }
      if (ov.customRate !== undefined && ov.customRate !== null && ov.customRate !== '') {
        const cr = Number(ov.customRate);
        if (Number.isFinite(cr) && cr > 0) {
          entry.customRate = round2(cr);
        }
      }
      if (extraEntries.length > 0) {
        entry.extraEntries = extraEntries;
      }
      if (typeof ov.updatedAt === 'string' && ov.updatedAt.trim()) {
        entry.updatedAt = ov.updatedAt.trim();
      }
      overrides[dateKey] = entry;
    }
  }

  const payments: Record<string, MilkMonthPayment> = {};
  if (obj.payments && typeof obj.payments === 'object' && !Array.isArray(obj.payments)) {
    for (const [ymKey, val] of Object.entries(obj.payments as Record<string, unknown>)) {
      if (!isValidYearMonthStr(ymKey) || !val || typeof val !== 'object') continue;
      const pm = val as Record<string, unknown>;
      const paidAmount = sanitizeNumberNonNeg(pm.paidAmount, 0);
      if (paidAmount <= 0 && typeof pm.transactionId !== 'string') continue;
      payments[ymKey] = {
        paidAmount,
        paidAt: typeof pm.paidAt === 'string' && pm.paidAt ? pm.paidAt : new Date().toISOString(),
        transactionId:
          typeof pm.transactionId === 'string' && pm.transactionId.trim()
            ? pm.transactionId.trim()
            : undefined,
        ...(typeof pm.updatedAt === 'string' && pm.updatedAt.trim()
          ? { updatedAt: pm.updatedAt.trim() }
          : {}),
      };
    }
  }

  return {
    config: {
      enabled: typeof rawCfg.enabled === 'boolean' ? rawCfg.enabled : true,
      unit: rawCfg.unit === 'Ltr' ? 'Ltr' : 'kg',
      defaultMorning: sanitizeNumberNonNeg(rawCfg.defaultMorning, 0),
      defaultEvening: sanitizeNumberNonNeg(rawCfg.defaultEvening, 0),
      startDate,
      rateHistory,
      ...(typeof rawCfg.configUpdatedAt === 'string' && rawCfg.configUpdatedAt.trim()
        ? { configUpdatedAt: rawCfg.configUpdatedAt.trim() }
        : {}),
    },
    overrides,
    payments,
  };
}

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore
  }
}

export function loadMilkTrackerData(now: Date = new Date()): MilkTrackerData {
  const raw = readStorage(MILK_TRACKER_STORAGE_KEY);
  if (!raw) return getDefaultMilkTrackerData(now);
  try {
    return sanitizeMilkTrackerData(JSON.parse(raw), now);
  } catch {
    return getDefaultMilkTrackerData(now);
  }
}

export function saveMilkTrackerData(
  data: MilkTrackerData,
  options?: { markDirty?: boolean }
): MilkTrackerData {
  const clean = sanitizeMilkTrackerData(data);
  writeStorage(MILK_TRACKER_STORAGE_KEY, JSON.stringify(clean));

  const shouldMarkDirty = options?.markDirty !== false;
  if (shouldMarkDirty) {
    const iso = new Date().toISOString();
    writeStorage(DRIVE_DIRTY_KEY, 'true');
    writeStorage(LOCAL_UPDATED_AT_KEY, iso);
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('hisab:local-data-dirty', { detail: { updatedAt: iso } }));
      }
    } catch {
      // ignore
    }
  }

  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('hisab:milk-tracker-updated'));
    }
  } catch {
    // ignore
  }

  return clean;
}

export function hasMilkData(data?: MilkTrackerData | null): boolean {
  if (!data) return false;
  if (Object.keys(data.overrides || {}).length > 0) return true;
  if (Object.keys(data.payments || {}).length > 0) return true;
  const cfg = data.config;
  if (!cfg) return false;
  if (cfg.defaultMorning === 0 && cfg.defaultEvening === 0) return false;
  return true;
}

/**
 * Rate resolution with fallback to earliest known rate (NEVER returns ₹0 for past startDates).
 */
export function resolveMilkRateForDate(
  dateStr: string,
  config: MilkConfig,
  override?: MilkDayOverride
): number {
  if (override?.customRate !== undefined && Number.isFinite(override.customRate) && override.customRate > 0) {
    return round2(override.customRate);
  }
  const sorted = sortRateHistory(config.rateHistory);
  if (sorted.length === 0) return 60;

  let chosen = sorted[0].rate;
  for (const entry of sorted) {
    if (entry.effectiveFrom <= dateStr) {
      chosen = entry.rate;
    } else {
      break;
    }
  }
  return round2(chosen);
}

export function getDayMilkEntry(
  dateStr: string,
  data: MilkTrackerData,
  todayStr: string = getTodayLocalYYYYMMDD()
): MilkDayEntry {
  const { config, overrides } = data;
  const override = overrides[dateStr];
  const rate = resolveMilkRateForDate(dateStr, config, override);

  if (dateStr < config.startDate) {
    return {
      dateStr,
      morning: 0,
      evening: 0,
      extraEntries: [],
      extraTotal: 0,
      total: 0,
      rate,
      amount: 0,
      isOverride: false,
      status: 'inactive',
    };
  }

  if (dateStr > todayStr && !override) {
    return {
      dateStr,
      morning: 0,
      evening: 0,
      extraEntries: [],
      extraTotal: 0,
      total: 0,
      rate,
      amount: 0,
      isOverride: false,
      status: 'future',
    };
  }

  const morning = override ? sanitizeNumberNonNeg(override.morning, 0) : config.defaultMorning;
  const evening = override ? sanitizeNumberNonNeg(override.evening, 0) : config.defaultEvening;
  const extraEntries = override ? sanitizeExtraEntries(override.extraEntries) : [];
  const extraTotal = round2(extraEntries.reduce((sum, e) => sum + e.qty, 0));
  const total = round2(morning + evening + extraTotal);
  const amount = round2(total * rate);
  const defaultTotal = round2(config.defaultMorning + config.defaultEvening);

  let status: MilkDayStatus = 'regular';
  if (total === 0) {
    status = defaultTotal === 0 ? 'empty' : 'absent';
  } else if (total > defaultTotal) {
    status = 'extra';
  } else if (total < defaultTotal) {
    status = 'less';
  }

  return {
    dateStr,
    morning,
    evening,
    extraEntries,
    extraTotal,
    total,
    rate,
    amount,
    note: override?.note,
    isOverride: Boolean(override) || extraTotal > 0,
    status,
  };
}

export function getMonthMilkSummary(
  yearMonth: string,
  data: MilkTrackerData,
  todayStr: string = getTodayLocalYYYYMMDD()
): MilkMonthSummary {
  const days = getDaysInYearMonth(yearMonth);
  let totalMilk = 0;
  let morningTotal = 0;
  let eveningTotal = 0;
  let extraTotal = 0;
  let totalBill = 0;
  let extraDaysCount = 0;
  let absentDaysCount = 0;
  let activeDaysCount = 0;

  for (let d = 1; d <= days; d++) {
    const dateStr = `${yearMonth}-${String(d).padStart(2, '0')}`;
    const entry = getDayMilkEntry(dateStr, data, todayStr);
    if (entry.status === 'inactive' || entry.status === 'future') continue;

    if (entry.total > 0) activeDaysCount++;
    morningTotal = round2(morningTotal + entry.morning);
    eveningTotal = round2(eveningTotal + entry.evening);
    extraTotal = round2(extraTotal + entry.extraTotal);
    totalMilk = round2(totalMilk + entry.total);
    totalBill = round2(totalBill + entry.amount);

    if (entry.status === 'extra') extraDaysCount++;
    if (entry.status === 'absent') absentDaysCount++;
  }

  const paidAmount = round2(data.payments[yearMonth]?.paidAmount || 0);
  const pendingAmount = round2(Math.max(0, totalBill - paidAmount));

  return {
    yearMonth,
    totalMilk,
    morningTotal,
    eveningTotal,
    extraTotal,
    totalBill,
    paidAmount,
    pendingAmount,
    extraDaysCount,
    absentDaysCount,
    activeDaysCount,
  };
}

export function getMultiMonthPendingSummary(
  data: MilkTrackerData,
  todayStr: string = getTodayLocalYYYYMMDD()
): MilkMultiMonthPendingSummary {
  const startMonth = data.config.startDate.slice(0, 7);
  const currentMonth = todayStr.slice(0, 7);

  if (!isValidYearMonthStr(startMonth) || startMonth > currentMonth) {
    return { totalPendingAmount: 0, unpaidMonthsCount: 0, unpaidMonths: [] };
  }

  let totalPendingAmount = 0;
  const unpaidMonths: Array<{ yearMonth: string; pendingAmount: number; totalBill: number }> = [];

  let cursor = startMonth;
  let guard = 0;
  while (cursor <= currentMonth && guard < 120) {
    const summary = getMonthMilkSummary(cursor, data, todayStr);
    if (summary.pendingAmount > 0) {
      totalPendingAmount = round2(totalPendingAmount + summary.pendingAmount);
      unpaidMonths.push({
        yearMonth: cursor,
        pendingAmount: summary.pendingAmount,
        totalBill: summary.totalBill,
      });
    }
    cursor = shiftYearMonth(cursor, 1);
    guard++;
  }

  return {
    totalPendingAmount,
    unpaidMonthsCount: unpaidMonths.length,
    unpaidMonths,
  };
}

export function updateMilkConfig(
  data: MilkTrackerData,
  updates: {
    enabled?: boolean;
    unit?: MilkUnit;
    defaultMorning?: number;
    defaultEvening?: number;
    startDate?: string;
    newRate?: number;
    rateEffectiveFrom?: string;
  },
  todayStr: string = getTodayLocalYYYYMMDD()
): MilkTrackerData {
  const nextConfig: MilkConfig = {
    ...data.config,
    rateHistory: [...data.config.rateHistory],
  };

  if (typeof updates.enabled === 'boolean') nextConfig.enabled = updates.enabled;
  if (updates.unit === 'kg' || updates.unit === 'Ltr') nextConfig.unit = updates.unit;
  if (updates.defaultMorning !== undefined) {
    nextConfig.defaultMorning = sanitizeNumberNonNeg(updates.defaultMorning, nextConfig.defaultMorning);
  }
  if (updates.defaultEvening !== undefined) {
    nextConfig.defaultEvening = sanitizeNumberNonNeg(updates.defaultEvening, nextConfig.defaultEvening);
  }
  if (isValidLocalDateStr(updates.startDate)) {
    nextConfig.startDate = updates.startDate;
  }

  if (updates.newRate !== undefined && Number.isFinite(updates.newRate) && updates.newRate > 0) {
    const effectiveFrom = isValidLocalDateStr(updates.rateEffectiveFrom)
      ? updates.rateEffectiveFrom
      : todayStr;
    const cleanRate = round2(updates.newRate);
    const filtered = nextConfig.rateHistory.filter((r) => r.effectiveFrom !== effectiveFrom);
    filtered.push({ effectiveFrom, rate: cleanRate });
    nextConfig.rateHistory = sortRateHistory(filtered);
  }

  nextConfig.configUpdatedAt = new Date().toISOString();

  return {
    ...data,
    config: nextConfig,
  };
}

export function setMilkDayOverride(
  data: MilkTrackerData,
  dateStr: string,
  override: {
    morning: number;
    evening: number;
    note?: string;
    customRate?: number;
    extraEntries?: MilkExtraEntry[];
  }
): MilkTrackerData {
  const morning = sanitizeNumberNonNeg(override.morning, 0);
  const evening = sanitizeNumberNonNeg(override.evening, 0);
  const note = typeof override.note === 'string' && override.note.trim() ? override.note.trim().slice(0, 120) : undefined;
  const customRate =
    override.customRate !== undefined && Number.isFinite(override.customRate) && override.customRate > 0
      ? round2(override.customRate)
      : undefined;
  const extraEntries = sanitizeExtraEntries(override.extraEntries);

  const nextOverrides = { ...data.overrides };
  const isDefault =
    morning === data.config.defaultMorning &&
    evening === data.config.defaultEvening &&
    !note &&
    customRate === undefined &&
    extraEntries.length === 0;

  if (isDefault) {
    delete nextOverrides[dateStr];
  } else {
    nextOverrides[dateStr] = {
      morning,
      evening,
      ...(note ? { note } : {}),
      ...(customRate !== undefined ? { customRate } : {}),
      ...(extraEntries.length > 0 ? { extraEntries } : {}),
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    ...data,
    overrides: nextOverrides,
  };
}

export function clearMilkDayOverride(data: MilkTrackerData, dateStr: string): MilkTrackerData {
  if (!(dateStr in data.overrides)) return data;
  const nextOverrides = { ...data.overrides };
  delete nextOverrides[dateStr];
  return {
    ...data,
    overrides: nextOverrides,
  };
}

export function setMilkMonthPayment(
  data: MilkTrackerData,
  yearMonth: string,
  payment: { paidAmount: number; paidAt?: string; transactionId?: string }
): MilkTrackerData {
  const nextPayments = { ...data.payments };
  const paidAmount = sanitizeNumberNonNeg(payment.paidAmount, 0);
  if (paidAmount <= 0 && !payment.transactionId) {
    delete nextPayments[yearMonth];
  } else {
    nextPayments[yearMonth] = {
      paidAmount,
      paidAt: payment.paidAt || new Date().toISOString(),
      ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    ...data,
    payments: nextPayments,
  };
}
