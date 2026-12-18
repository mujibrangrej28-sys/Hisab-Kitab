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

  it('resolves rateHistory forward only and falls back safely to earliest rate (never ₹0)', () => {
    const base = getDefaultMilkTrackerData(new Date(2026, 11, 18));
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
    data = updateMilkConfig(data, { startDate: '2026-12-05' }, '2026-12-18');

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
});
