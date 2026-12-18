import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
const dispatched: string[] = [];

const mockLocalStorage = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

class MockCustomEvent {
  type: string;
  constructor(type: string) {
    this.type = type;
  }
}

(globalThis as Record<string, unknown>).window = {
  localStorage: mockLocalStorage,
  dispatchEvent: (ev: Event) => {
    dispatched.push(ev.type);
    return true;
  },
  CustomEvent: MockCustomEvent,
};
(globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
(globalThis as Record<string, unknown>).CustomEvent = MockCustomEvent;

import {
  MILK_TRACKER_STORAGE_KEY,
  formatLocalYYYYMMDD,
  formatLocalYYYYMM,
  getDefaultMilkTrackerData,
  loadMilkTrackerData,
  saveMilkTrackerData,
  resolveMilkRateForDate,
  updateMilkConfig,
  setMilkDayOverride,
  setMilkMonthPayment,
  getDayMilkEntry,
  getMonthMilkSummary,
  getMultiMonthPendingSummary,
  hasMilkData,
  validateMilkTrackerData,
} from './milkTracker.ts';
import {
  buildCloudPayload,
  applyBridgeBackupData,
  shouldTriggerBridgeAutoBackup,
} from './driveBridgeBackup.ts';

describe('milkTracker engine', () => {
  beforeEach(() => {
    store.clear();
    dispatched.length = 0;
  });

  it('formats local dates cleanly without UTC off-by-one shift', () => {
    // Local 12:30 AM (in IST this is previous day in UTC, must still use local date!)
    const localMidnight = new Date(2026, 11, 19, 0, 30, 0);
    assert.equal(formatLocalYYYYMMDD(localMidnight), '2026-12-19');
    assert.equal(formatLocalYYYYMM(localMidnight), '2026-12');
  });

  it('starts fresh installs clean at 0/0 with today startDate, zero bill, empty status, and hasMilkData false', () => {
    const now = new Date(2026, 11, 18, 9, 0, 0);
    const fresh = getDefaultMilkTrackerData(now);
    assert.equal(fresh.config.defaultMorning, 0);
    assert.equal(fresh.config.defaultEvening, 0);
    assert.equal(fresh.config.startDate, '2026-12-18');
    assert.equal(fresh.config.unit, 'kg');
    assert.deepEqual(fresh.config.rateHistory, [{ effectiveFrom: '2026-12-18', rate: 60 }]);
    assert.equal(hasMilkData(fresh), false);

    const todayEntry = getDayMilkEntry('2026-12-18', fresh, '2026-12-18');
    assert.equal(todayEntry.status, 'empty');
    assert.equal(todayEntry.total, 0);
    assert.equal(todayEntry.amount, 0);

    const summary = getMonthMilkSummary('2026-12', fresh, '2026-12-18');
    assert.equal(summary.totalMilk, 0);
    assert.equal(summary.totalBill, 0);
    assert.equal(summary.pendingAmount, 0);
    assert.equal(summary.activeDaysCount, 0);

    // Manually logging milk on a 0+0 default config marks that day non-empty and counts 1 billed day
    const withEntry = setMilkDayOverride(fresh, '2026-12-18', { morning: 1, evening: 0 });
    assert.equal(hasMilkData(withEntry), true);
    const updatedDay = getDayMilkEntry('2026-12-18', withEntry, '2026-12-18');
    assert.equal(updatedDay.status, 'extra');
    assert.equal(updatedDay.total, 1);
    const updatedSum = getMonthMilkSummary('2026-12', withEntry, '2026-12-18');
    assert.equal(updatedSum.totalMilk, 1);
    assert.equal(updatedSum.totalBill, 60);
    assert.equal(updatedSum.activeDaysCount, 1);
  });

  it('resolves rateHistory forward only and falls back safely to earliest rate (never ₹0)', () => {
    const base = getDefaultMilkTrackerData(new Date(2026, 11, 1));
    // Start date is 2026-12-01 at ₹60
    const updated = updateMilkConfig(
      base,
      {
        startDate: '2026-11-01', // moved earlier than initial rateHistory!
        newRate: 70,
        rateEffectiveFrom: '2026-12-10',
      },
      '2026-12-18'
    );

    // Date before all rateHistory entries must fall back to ₹60 (NOT ₹0!)
    assert.equal(resolveMilkRateForDate('2026-11-05', updated.config), 60);
    // Date on 2026-12-09 must still be ₹60
    assert.equal(resolveMilkRateForDate('2026-12-09', updated.config), 60);
    // Date from 2026-12-10 onward must be ₹70
    assert.equal(resolveMilkRateForDate('2026-12-10', updated.config), 70);
    assert.equal(resolveMilkRateForDate('2026-12-18', updated.config), 70);
  });

  it('computes inactive, future, regular, extra, less, and absent days accurately and cleans default overrides', () => {
    let data = getDefaultMilkTrackerData(new Date(2026, 11, 18));
    data = updateMilkConfig(
      data,
      { startDate: '2026-12-05', defaultMorning: 1, defaultEvening: 1 },
      '2026-12-18'
    );

    assert.equal(getDayMilkEntry('2026-12-04', data, '2026-12-18').status, 'inactive');
    assert.equal(getDayMilkEntry('2026-12-04', data, '2026-12-18').total, 0);

    assert.equal(getDayMilkEntry('2026-12-19', data, '2026-12-18').status, 'future');
    assert.equal(getDayMilkEntry('2026-12-19', data, '2026-12-18').total, 0);

    const reg = getDayMilkEntry('2026-12-06', data, '2026-12-18');
    assert.equal(reg.status, 'regular');
    assert.equal(reg.total, 2);
    assert.equal(reg.amount, 120);

    data = setMilkDayOverride(data, '2026-12-07', { morning: 1.5, evening: 1, note: 'Guests' });
    const extra = getDayMilkEntry('2026-12-07', data, '2026-12-18');
    assert.equal(extra.status, 'extra');
    assert.equal(extra.total, 2.5);
    assert.equal(extra.amount, 150);

    data = setMilkDayOverride(data, '2026-12-08', { morning: 0, evening: 0 });
    const absent = getDayMilkEntry('2026-12-08', data, '2026-12-18');
    assert.equal(absent.status, 'absent');
    assert.equal(absent.total, 0);

    // Resetting back to defaults with empty note removes override key cleanly
    data = setMilkDayOverride(data, '2026-12-07', { morning: 1, evening: 1, note: '' });
    assert.equal('2026-12-07' in data.overrides, false);
  });

  it('computes monthly & multi-month pending totals cleanly with rounding safety', () => {
    let data = getDefaultMilkTrackerData(new Date(2026, 10, 1));
    data = updateMilkConfig(
      data,
      { startDate: '2026-11-29', defaultMorning: 0.75, defaultEvening: 0.75, newRate: 60, rateEffectiveFrom: '2026-11-29' },
      '2026-12-02'
    );
    // Nov active: 29, 30 (2 days * 1.5 kg = 3 kg = ₹180)
    // Dec active: 1, 2 (2 days * 1.5 kg = 3 kg = ₹180)
    const nov = getMonthMilkSummary('2026-11', data, '2026-12-02');
    assert.equal(nov.totalMilk, 3);
    assert.equal(nov.totalBill, 180);
    assert.equal(nov.pendingAmount, 180);

    const pending2 = getMultiMonthPendingSummary(data, '2026-12-02');
    assert.equal(pending2.unpaidMonthsCount, 2);
    assert.equal(pending2.totalPendingAmount, 360);

    // Partial payment of ₹100 in November
    data = setMilkMonthPayment(data, '2026-11', { paidAmount: 100 });
    const novAfter = getMonthMilkSummary('2026-11', data, '2026-12-02');
    assert.equal(novAfter.pendingAmount, 80);
    const pendingAfter = getMultiMonthPendingSummary(data, '2026-12-02');
    assert.equal(pendingAfter.totalPendingAmount, 260);
    assert.equal(pendingAfter.unpaidMonthsCount, 2);
  });

  it('persists safely, marks Drive dirty, and integrates with Drive Bridge backup & restore without crashing on old backups', () => {
    const fresh = getDefaultMilkTrackerData(new Date(2026, 11, 18));
    assert.equal(hasMilkData(fresh), false);

    const modified = setMilkDayOverride(fresh, '2026-12-10', { morning: 2, evening: 1, note: 'Party' });
    saveMilkTrackerData(modified);
    assert.equal(store.get('hisab_drive_dirty'), 'true');
    assert.equal(dispatched.includes('hisab:local-data-dirty'), true);
    assert.equal(dispatched.includes('hisab:milk-tracker-updated'), true);
    assert.equal(hasMilkData(loadMilkTrackerData()), true);
    assert.equal(validateMilkTrackerData(loadMilkTrackerData()), true);

    // Auto-backup triggers even if main transactions are 0 when milk has data
    assert.equal(
      shouldTriggerBridgeAutoBackup({
        isOnline: true,
        autoBackupEnabled: true,
        dirty: true,
        bridgeUrl: 'https://script.google.com/macros/s/abc/exec',
        bridgePin: '1234',
        localEntryCount: 0,
        hasMilkActivity: true,
        cloudRestoreAvailable: false,
      }),
      true
    );

    const payload = buildCloudPayload();
    assert.equal(payload.milkTracker?.overrides['2026-12-10']?.morning, 2);

    // Clear and restore from cloud payload with milkTracker
    store.delete(MILK_TRACKER_STORAGE_KEY);
    const ok1 = applyBridgeBackupData(payload);
    assert.equal(ok1.ok, true);
    assert.equal(loadMilkTrackerData().overrides['2026-12-10']?.evening, 1);

    // Restoring an OLDER backup without milkTracker keeps existing milk data intact without crashing
    const oldPayload = { ...payload };
    delete oldPayload.milkTracker;
    const ok2 = applyBridgeBackupData(oldPayload);
    assert.equal(ok2.ok, true);
    assert.equal(loadMilkTrackerData().overrides['2026-12-10']?.note, 'Party');
  });

  it('supports backward-compatible extraEntries, filters qty<=0, updates totals, and cleans up default overrides', () => {
    let data = getDefaultMilkTrackerData(new Date(2026, 11, 18));
    data = updateMilkConfig(
      data,
      { startDate: '2026-12-10', defaultMorning: 1, defaultEvening: 1 },
      '2026-12-12'
    );

    // Old override without extraEntries defaults safely to []
    data = setMilkDayOverride(data, '2026-12-10', { morning: 1, evening: 1, note: 'Old note' });
    const oldDay = getDayMilkEntry('2026-12-10', data, '2026-12-12');
    assert.deepEqual(oldDay.extraEntries, []);
    assert.equal(oldDay.extraTotal, 0);
    assert.equal(oldDay.total, 2);

    // Add Afternoon (1) + Night (0.5) + zero-qty entry (must be filtered out)
    data = setMilkDayOverride(data, '2026-12-11', {
      morning: 1,
      evening: 1,
      extraEntries: [
        { id: 'ex1', label: 'Afternoon', time: '14:30', qty: 1 },
        { id: 'ex2', label: 'Night', time: '22:00', qty: 0.5 },
        { id: 'ex_zero', label: 'Invalid', qty: 0 },
      ],
    });
    const extraDay = getDayMilkEntry('2026-12-11', data, '2026-12-12');
    assert.equal(extraDay.extraEntries.length, 2);
    assert.equal(extraDay.extraTotal, 1.5);
    assert.equal(extraDay.total, 3.5);
    assert.equal(extraDay.amount, 210);
    assert.equal(extraDay.status, 'extra');
    assert.equal(extraDay.isOverride, true);

    // Month summary includes extraTotal in totalMilk, totalBill, and pendingAmount
    // Active days: 10 (2), 11 (3.5), 12 (2) = 7.5 kg * ₹60 = ₹450
    const summary = getMonthMilkSummary('2026-12', data, '2026-12-12');
    assert.equal(summary.extraTotal, 1.5);
    assert.equal(summary.totalMilk, 7.5);
    assert.equal(summary.totalBill, 450);
    assert.equal(summary.pendingAmount, 450);

    // Saving default morning/evening with no note and empty extraEntries deletes override key
    data = setMilkDayOverride(data, '2026-12-11', {
      morning: 1,
      evening: 1,
      extraEntries: [{ id: 'ex_only_zero', label: 'Afternoon', qty: 0 }],
    });
    assert.equal('2026-12-11' in data.overrides, false);

    // Saving non-default extra entry marks Drive dirty & round-trips in cloud payload
    data = setMilkDayOverride(data, '2026-12-12', {
      morning: 1,
      evening: 1,
      extraEntries: [{ id: 'ex3', label: 'दोपहर', time: '14:15', qty: 1 }],
    });
    saveMilkTrackerData(data);
    assert.equal(store.get('hisab_drive_dirty'), 'true');
    const cloud = buildCloudPayload();
    assert.equal(cloud.milkTracker?.overrides['2026-12-12']?.extraEntries?.[0]?.time, '14:15');
  });
});
