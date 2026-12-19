import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction, Workspace, Wallet } from '../types';
import {
  type SyncableAppState,
  mergeCloudAndLocalState,
  clearDeletedTombstone,
  saveDeletedRecords,
  loadDeletedRecords,
} from './multiDeviceSync';
import { runSafeTwoWayPullMergePush, BRIDGE_STORAGE_KEYS } from './driveBridgeBackup';
import type { MilkTrackerData } from './milkTracker';

const BASE_NOW_MS = Date.parse('2026-12-20T12:00:00.000Z');

function makeSpace(id: string, name: string, updatedAt?: string): Workspace {
  return {
    id,
    name,
    type: 'PERSONAL',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: id === 'ws-1',
    createdAt: Date.parse('2026-01-01T00:00:00.000Z'),
    updatedAt: updatedAt ?? '2026-12-01T10:00:00.000Z',
  };
}

function makeWallet(id: string, name: string, workspaceId = 'ws-1', updatedAt?: string): Wallet {
  return {
    id,
    workspaceId,
    name,
    type: 'CASH',
    initialBalance: 0,
    colorHex: '#10b981',
    iconName: 'Wallet',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: Date.parse('2026-01-01T00:00:00.000Z'),
    updatedAt: updatedAt ?? '2026-12-01T10:00:00.000Z',
  };
}

function makeTx(
  id: string,
  overrides: Partial<Transaction> = {}
): Transaction {
  return {
    id,
    workspaceId: 'ws-1',
    amount: 100,
    type: 'EXPENSE',
    timestamp: Date.parse('2026-12-19T10:00:00.000Z'),
    walletId: 'w-cash',
    categoryId: 'cat-food',
    itemName: `Item ${id}`,
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: Date.parse('2026-12-19T10:00:00.000Z'),
    updatedAt: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

function makeMilk(overrides: Partial<MilkTrackerData> = {}): MilkTrackerData {
  return {
    config: {
      enabled: true,
      unit: 'kg',
      defaultMorning: 0,
      defaultEvening: 0,
      startDate: '2026-12-01',
      rateHistory: [{ effectiveFrom: '2026-12-01', rate: 60 }],
    },
    overrides: {},
    payments: {},
    ...overrides,
  };
}

function makeState(overrides: Partial<SyncableAppState> = {}): SyncableAppState {
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-19T10:00:00.000Z',
    appMode: 'simple',
    language: 'hi',
    showMilkTracker: true,
    transactions: [],
    udhaar: [],
    spaces: [makeSpace('ws-1', 'Ghar')],
    wallets: [makeWallet('w-cash', 'Cash')],
    recurring: [],
    members: [],
    categories: [],
    milkTracker: makeMilk(),
    deletedRecords: {},
    ...overrides,
  };
}

function installMockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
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
  (globalThis as Record<string, unknown>).window = {
    localStorage: mockLocalStorage,
  };
  return store;
}

function teardownMockLocalStorage(): void {
  delete (globalThis as Record<string, unknown>).window;
}

describe('multiDeviceSync', () => {
  it('1. preserves distinct entries added on Phone A and Phone B', () => {
    const phoneA = makeState({
      transactions: [makeTx('tx-x', { itemName: 'शक्कर', amount: 120 })],
    });
    const phoneB = makeState({
      transactions: [makeTx('tx-y', { itemName: 'आलू', amount: 60 })],
    });

    const result = mergeCloudAndLocalState(phoneB, phoneA, { nowMs: BASE_NOW_MS });
    const ids = result.mergedState.transactions.map((t) => t.id).sort();
    assert.deepEqual(ids, ['tx-x', 'tx-y']);
    assert.equal(result.localChanged, true);
    assert.equal(result.cloudNeedsPush, true);
    assert.equal(result.addedCount, 1);
  });

  it('2. respects deletion tombstones so deleted entries never resurrect', () => {
    const phoneA = makeState({
      transactions: [],
      deletedRecords: { 'tx-x': '2026-12-19T12:00:00.000Z' },
    });
    const phoneB = makeState({
      transactions: [
        makeTx('tx-x', { updatedAt: '2026-12-19T10:00:00.000Z' }),
        makeTx('tx-y', { updatedAt: '2026-12-19T11:00:00.000Z' }),
      ],
    });

    const result = mergeCloudAndLocalState(phoneB, phoneA, { nowMs: BASE_NOW_MS });
    const ids = result.mergedState.transactions.map((t) => t.id);
    assert.deepEqual(ids, ['tx-y']);
    assert.equal(result.deletedCount, 1);
    assert.equal(result.mergedState.deletedRecords?.['tx-x'], '2026-12-19T12:00:00.000Z');
  });

  it('3. allows 5-second UNDO to beat tombstone by clearing tombstone and bumping updatedAt', () => {
    const store = installMockLocalStorage();
    try {
      saveDeletedRecords({ 'tx-x': '2026-12-19T12:00:00.000Z' }, BASE_NOW_MS);
      clearDeletedTombstone('tx-x');
      assert.equal(loadDeletedRecords(BASE_NOW_MS)['tx-x'], undefined);

      // Even if remote cloud still carries the older tombstone, bumped updatedAt keeps entry alive
      const phoneLocal = makeState({
        transactions: [
          makeTx('tx-x', {
            itemName: 'दूध',
            updatedAt: '2026-12-19T12:00:04.000Z',
          }),
        ],
        deletedRecords: loadDeletedRecords(BASE_NOW_MS),
      });
      const phoneCloud = makeState({
        transactions: [],
        deletedRecords: { 'tx-x': '2026-12-19T12:00:00.000Z' },
      });

      const result = mergeCloudAndLocalState(phoneLocal, phoneCloud, { nowMs: BASE_NOW_MS });
      assert.deepEqual(
        result.mergedState.transactions.map((t) => t.id),
        ['tx-x']
      );
      assert.equal(result.cloudNeedsPush, true);
      assert.ok(store.has('hisab_deleted_records'));
    } finally {
      teardownMockLocalStorage();
    }
  });

  it('4. resolves concurrent edit conflict using the newer updatedAt timestamp', () => {
    const localOlder = makeState({
      transactions: [
        makeTx('tx-1', {
          amount: 150,
          itemName: 'चाय पत्ती',
          updatedAt: '2026-12-19T10:00:00.000Z',
        }),
      ],
    });
    const cloudNewer = makeState({
      transactions: [
        makeTx('tx-1', {
          amount: 220,
          itemName: 'चाय पत्ती',
          updatedAt: '2026-12-19T14:30:00.000Z',
        }),
      ],
    });

    const result1 = mergeCloudAndLocalState(localOlder, cloudNewer, { nowMs: BASE_NOW_MS });
    assert.equal(result1.mergedState.transactions[0].amount, 220);
    assert.equal(result1.updatedCount, 1);

    const localNewer = makeState({
      transactions: [
        makeTx('tx-1', {
          amount: 300,
          itemName: 'चाय पत्ती',
          updatedAt: '2026-12-19T16:00:00.000Z',
        }),
      ],
    });
    const result2 = mergeCloudAndLocalState(localNewer, cloudNewer, { nowMs: BASE_NOW_MS });
    assert.equal(result2.mergedState.transactions[0].amount, 300);
    assert.equal(result2.cloudNeedsPush, true);
  });

  it('5. preserves local base64 receipt image when cloud copy stripped it without flagging push', () => {
    const localReceipt = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/localReceiptPayload';
    const local = makeState({
      transactions: [
        makeTx('tx-bill', {
          amount: 450,
          receiptImagePath: localReceipt,
          updatedAt: '2026-12-19T10:00:00.000Z',
        }),
      ],
    });
    const cloud = makeState({
      transactions: [
        makeTx('tx-bill', {
          amount: 450,
          receiptImagePath: undefined,
          updatedAt: '2026-12-19T10:00:00.000Z',
        }),
      ],
    });

    const result = mergeCloudAndLocalState(local, cloud, { nowMs: BASE_NOW_MS });
    assert.equal(result.mergedState.transactions[0].receiptImagePath, localReceipt);
    assert.equal(result.cloudNeedsPush, false);
    assert.equal(result.localChanged, false);
  });

  it('6. performs granular Milk Tracker merge and unions extraEntries cleanly', () => {
    const phoneA = makeState({
      milkTracker: makeMilk({
        config: {
          enabled: true,
          unit: 'kg',
          defaultMorning: 1,
          defaultEvening: 1,
          startDate: '2026-12-01',
          rateHistory: [{ effectiveFrom: '2026-12-01', rate: 68 }],
          configUpdatedAt: '2026-12-19T11:00:00.000Z',
        },
        overrides: {
          '2026-12-19': {
            morning: 1.5,
            evening: 1,
            updatedAt: '2026-12-19T15:00:00.000Z',
            extraEntries: [{ id: 'ext-a', label: 'Afternoon', qty: 0.5, time: '14:00' }],
          },
        },
      }),
    });

    const phoneB = makeState({
      transactions: [makeTx('tx-grocery', { itemName: 'प्याज', amount: 80 })],
      milkTracker: makeMilk({
        config: {
          enabled: false,
          unit: 'kg',
          defaultMorning: 0,
          defaultEvening: 0,
          startDate: '2026-12-19',
          rateHistory: [{ effectiveFrom: '2026-12-19', rate: 60 }],
        },
        overrides: {
          '2026-12-19': {
            morning: 1,
            evening: 1,
            updatedAt: '2026-12-19T09:00:00.000Z',
            extraEntries: [{ id: 'ext-b', label: 'Evening Extra', qty: 0.25, time: '19:00' }],
          },
        },
      }),
    });

    const result = mergeCloudAndLocalState(phoneB, phoneA, { nowMs: BASE_NOW_MS });
    assert.deepEqual(
      result.mergedState.transactions.map((t) => t.id),
      ['tx-grocery']
    );
    assert.equal(result.mergedState.milkTracker?.config.rateHistory[0].rate, 68);
    assert.equal(result.mergedState.milkTracker?.config.defaultMorning, 1);
    // Keep local device's enabled toggle preference untouched
    assert.equal(result.mergedState.milkTracker?.config.enabled, false);
    assert.equal(result.mergedState.milkTracker?.overrides['2026-12-19'].morning, 1.5);
    const extraIds = (result.mergedState.milkTracker?.overrides['2026-12-19'].extraEntries || []).map(
      (e) => e.id
    );
    assert.deepEqual(extraIds, ['ext-a', 'ext-b']);
    assert.equal(result.cloudNeedsPush, true);
  });

  it('7. keeps per-phone UI preferences (language, appMode) strictly local during merge', () => {
    const local = makeState({
      language: 'en',
      appMode: 'pro',
      showMilkTracker: false,
    });
    const cloud = makeState({
      language: 'hi',
      appMode: 'simple',
      showMilkTracker: true,
      transactions: [makeTx('tx-new')],
    });

    const result = mergeCloudAndLocalState(local, cloud, { nowMs: BASE_NOW_MS });
    assert.equal(result.mergedState.language, 'en');
    assert.equal(result.mergedState.appMode, 'pro');
    assert.equal(result.mergedState.showMilkTracker, false);
    assert.deepEqual(
      result.mergedState.transactions.map((t) => t.id),
      ['tx-new']
    );
  });

  it('8. guarantees zero ping-pong loop when absorbing identical remote state', () => {
    const store = installMockLocalStorage();
    try {
      store.set(BRIDGE_STORAGE_KEYS.DIRTY, 'false');
      const phoneA = makeState({
        updatedAt: '2026-12-19T18:00:00.000Z',
        language: 'hi',
        appMode: 'simple',
        transactions: [makeTx('tx-1', { amount: 500 })],
      });
      const phoneBInitial = makeState({
        updatedAt: '2026-12-19T10:00:00.000Z',
        language: 'en',
        appMode: 'pro',
        transactions: [],
      });

      const firstPass = mergeCloudAndLocalState(phoneBInitial, phoneA, { nowMs: BASE_NOW_MS });
      assert.equal(firstPass.localChanged, true);
      assert.equal(firstPass.cloudNeedsPush, false);

      const secondPass = mergeCloudAndLocalState(firstPass.mergedState, phoneA, {
        nowMs: BASE_NOW_MS + 45_000,
      });
      assert.equal(secondPass.localChanged, false);
      assert.equal(secondPass.cloudNeedsPush, false);
      assert.equal(store.get(BRIDGE_STORAGE_KEYS.DIRTY), 'false');
    } finally {
      teardownMockLocalStorage();
    }
  });

  it('9. aborts push immediately when pull fails in runSafeTwoWayPullMergePush', async () => {
    let pushCalled = false;
    const outcome = await runSafeTwoWayPullMergePush({
      url: 'https://script.google.com/macros/s/test/exec',
      pin: '1234',
      pullFn: async () => ({ status: 'error', error: 'Network down' }),
      pushFn: async () => {
        pushCalled = true;
        return { ok: true };
      },
      getLocalState: () => makeState({ transactions: [makeTx('tx-1')] }),
      mergeFn: (local, cloud) => mergeCloudAndLocalState(local, cloud, { nowMs: BASE_NOW_MS }),
    });

    assert.equal(outcome.status, 'error');
    assert.equal(outcome.error, 'Network down');
    assert.equal(outcome.pushed, false);
    assert.equal(pushCalled, false);
  });

  it('10. falls back activeSpaceId to first remaining space when active space is deleted remotely', () => {
    const local = makeState({
      spaces: [
        makeSpace('ws-1', 'Ghar'),
        makeSpace('ws-2', 'Dukan'),
      ],
    });
    const cloud = makeState({
      spaces: [makeSpace('ws-1', 'Ghar')],
      deletedRecords: { 'ws-2': '2026-12-19T13:00:00.000Z' },
    });

    const result = mergeCloudAndLocalState(local, cloud, {
      activeSpaceId: 'ws-2',
      nowMs: BASE_NOW_MS,
    });
    assert.deepEqual(
      result.mergedState.spaces.map((s) => s.id),
      ['ws-1']
    );
    assert.equal(result.nextActiveSpaceId, 'ws-1');
    assert.equal(result.localChanged, true);
  });
});
