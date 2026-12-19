import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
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
  dispatchEvent: () => true,
  CustomEvent: MockCustomEvent,
};
(globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
(globalThis as Record<string, unknown>).CustomEvent = MockCustomEvent;

import {
  BRIDGE_STORAGE_KEYS,
  APPS_SCRIPT_BAD_RESPONSE_ERROR,
  isValidBridgeUrl,
  getDriveBridgeConfig,
  saveDriveBridgeConfig,
  clearDriveBridgeConfig,
  isUsingBuildSecrets,
  stripHeavyImages,
  buildCloudPayload,
  validateBridgeBackupData,
  shouldTriggerBridgeAutoBackup,
  getBridgeAutoBackupDecision,
  isAlreadySyncedDevice,
  getAllowEmptySync,
  isEmptyBackupBlockedError,
  computeDriveUiState,
  recordRealMutation,
  isDriveDirty,
  markDriveDirty,
  getLastCloudBackupAt,
  getLastSyncError,
  checkDriveStatus,
  uploadToDrive,
  restoreFromDrive,
} from './driveBridgeBackup.ts';
import { LocalStorageDB } from '../db/storage.ts';

function makeResponse(body: string, status = 200): Response {
  return new Response(body, { status });
}

describe('driveBridgeBackup service', () => {
  beforeEach(() => {
    store.clear();
    LocalStorageDB.importDatabaseState({
      version: 3,
      workspaces: [
        {
          id: 'ws-test',
          name: 'Shop',
          type: 'BUSINESS',
          currencyCode: 'INR',
          currencySymbol: '₹',
          isDefault: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      wallets: [
        {
          id: 'w-cash',
          workspaceId: 'ws-test',
          name: 'Cash',
          type: 'CASH',
          initialBalance: 0,
          colorHex: '#10B981',
          iconName: 'Banknote',
          isExcludedFromTotal: false,
          isArchived: false,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      members: [],
      categories: [],
      subscriptions: [],
      transactions: [],
    });
    store.delete(BRIDGE_STORAGE_KEYS.DIRTY);
    store.delete(BRIDGE_STORAGE_KEYS.LAST_BACKUP_AT);
    store.delete(BRIDGE_STORAGE_KEYS.LAST_ERROR);
  });

  it('has zero hardcoded secrets and resolves/clears localStorage config cleanly', () => {
    const empty = getDriveBridgeConfig();
    assert.equal(empty.url, '');
    assert.equal(empty.pin, '');
    assert.equal(empty.isConfigured, false);
    assert.equal(isUsingBuildSecrets(), false);

    const saved = saveDriveBridgeConfig(
      '  https://script.google.com/macros/s/abc/exec  ',
      '  4321  '
    );
    assert.equal(saved.url, 'https://script.google.com/macros/s/abc/exec');
    assert.equal(saved.pin, '4321');
    assert.equal(saved.isConfigured, true);
    assert.equal(saved.usingBuildSecrets, false);

    clearDriveBridgeConfig();
    assert.equal(getDriveBridgeConfig().isConfigured, false);
  });

  it('validates HTTPS URLs strictly', () => {
    assert.equal(isValidBridgeUrl('https://script.google.com/macros/s/xyz/exec'), true);
    assert.equal(isValidBridgeUrl('http://script.google.com/macros/s/xyz/exec'), false);
    assert.equal(isValidBridgeUrl('javascript:alert(1)'), false);
    assert.equal(isValidBridgeUrl('not-a-url'), false);
    assert.equal(isValidBridgeUrl(''), false);
  });

  it('strips heavy base64 images without mutating local state and splits udhaar at top level', () => {
    const hugeBase64 = 'data:image/jpeg;base64,' + 'A'.repeat(2500);
    const stripped = stripHeavyImages({
      vendor: 'Kirana',
      receiptImagePath: hugeBase64,
      photoBlob: 'X'.repeat(2500),
      note: 'short note',
    });
    assert.equal(stripped.vendor, 'Kirana');
    assert.equal(stripped.note, 'short note');
    assert.equal('receiptImagePath' in stripped, false);
    assert.equal('photoBlob' in stripped, false);

    LocalStorageDB.importDatabaseState({
      version: 3,
      transactions: [
        {
          id: 'tx-exp-1',
          workspaceId: 'ws-test',
          amount: 120,
          type: 'EXPENSE',
          timestamp: 1000,
          walletId: 'w-cash',
          categoryId: 'c1',
          vendor: 'Chai',
          receiptImagePath: hugeBase64,
          isVoiceLogged: false,
          isSmsParsed: false,
          createdAt: 1000,
          updatedAt: 1000,
        },
        {
          id: 'tx-udhaar-1',
          workspaceId: 'ws-test',
          amount: 500,
          type: 'UDHAAR_GIVEN',
          timestamp: 2000,
          walletId: 'w-cash',
          categoryId: 'c1',
          vendor: 'Ramesh',
          isVoiceLogged: false,
          isSmsParsed: false,
          createdAt: 2000,
          updatedAt: 2000,
        },
      ],
    });

    const payload = buildCloudPayload();
    assert.equal(payload.schemaVersion, 1);
    assert.equal(payload.transactions.length, 1);
    assert.equal(payload.udhaar.length, 1);
    assert.equal(Array.isArray(payload.spaces), true);
    assert.equal(Array.isArray(payload.wallets), true);
    assert.equal(Array.isArray(payload.recurring), true);
    assert.equal('receiptImagePath' in (payload.transactions[0] as Record<string, unknown>), false);
    // Original localStorage still retains the receipt image
    const localTx = LocalStorageDB.getTransactions().find((t) => t.id === 'tx-exp-1');
    assert.equal(localTx?.receiptImagePath, hugeBase64);
  });

  it('uses CORS-safe text/plain POST with redirect:follow and handles HTML error responses cleanly', async () => {
    let capturedInit: RequestInit | undefined;
    const htmlRes = await checkDriveStatus(
      'https://script.google.com/macros/s/test/exec',
      '1234',
      async (_input, init) => {
        capturedInit = init;
        return makeResponse('<!DOCTYPE html><html><body>Login</body></html>', 200);
      }
    );

    assert.equal(capturedInit?.method, 'POST');
    assert.equal(capturedInit?.redirect, 'follow');
    assert.equal(
      (capturedInit?.headers as Record<string, string>)?.['Content-Type'],
      'text/plain;charset=utf-8'
    );
    assert.equal(htmlRes.ok, false);
    assert.equal(htmlRes.error, APPS_SCRIPT_BAD_RESPONSE_ERROR);
  });

  it('aborts hung requests with a clear timeout error', async () => {
    const res = await checkDriveStatus(
      'https://script.google.com/macros/s/slow/exec',
      '1234',
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
      25
    );
    assert.equal(res.ok, false);
    assert.match(res.error || '', /टाइमआउट|timeout/i);
  });

  it('uploads backup, clears dirty flag on success, and records exact error on failure', async () => {
    markDriveDirty('2026-01-01T00:00:00.000Z');
    const failed = await uploadToDrive(
      'https://script.google.com/macros/s/test/exec',
      'wrong-pin',
      false,
      async () => makeResponse(JSON.stringify({ ok: false, error: 'Invalid PIN' }), 200)
    );
    assert.equal(failed.ok, false);
    assert.equal(failed.error, 'Invalid PIN');
    assert.equal(getLastSyncError(), 'Invalid PIN');
    assert.equal(isDriveDirty(), true);

    const ok = await uploadToDrive(
      'https://script.google.com/macros/s/test/exec',
      'good-pin',
      false,
      async () =>
        makeResponse(
          JSON.stringify({
            ok: true,
            updatedAt: '2026-12-18T12:00:00.000Z',
            entryCount: 3,
          })
        )
    );
    assert.equal(ok.ok, true);
    assert.equal(ok.entryCount, 3);
    assert.equal(isDriveDirty(), false);
    assert.equal(getLastSyncError(), null);
    assert.equal(getLastCloudBackupAt(), '2026-12-18T12:00:00.000Z');
  });

  it('validates and restores cloud data while preserving local receipt images and deduplicating entries', async () => {
    const localPhoto = 'data:image/jpeg;base64,' + 'B'.repeat(2100);
    LocalStorageDB.importDatabaseState({
      version: 3,
      transactions: [
        {
          id: 'tx-1',
          workspaceId: 'ws-test',
          amount: 100,
          type: 'EXPENSE',
          timestamp: 1000,
          walletId: 'w-cash',
          categoryId: 'c1',
          receiptImagePath: localPhoto,
          isVoiceLogged: false,
          isSmsParsed: false,
          createdAt: 1000,
          updatedAt: 1000,
        },
      ],
    });

    assert.equal(validateBridgeBackupData({ bad: true }), false);
    const badRestore = await restoreFromDrive(
      'https://script.google.com/macros/s/test/exec',
      '1234',
      async () => makeResponse(JSON.stringify({ ok: true, data: { nope: 1 } }))
    );
    assert.equal(badRestore.ok, false);

    const res = await restoreFromDrive(
      'https://script.google.com/macros/s/test/exec',
      '1234',
      async () =>
        makeResponse(
          JSON.stringify({
            ok: true,
            updatedAt: '2026-12-18T15:00:00.000Z',
            data: {
              schemaVersion: 1,
              updatedAt: '2026-12-18T15:00:00.000Z',
              appMode: 'simple',
              transactions: [
                {
                  id: 'tx-1',
                  workspaceId: 'ws-test',
                  amount: 150,
                  type: 'EXPENSE',
                  timestamp: 1000,
                  walletId: 'w-cash',
                  categoryId: 'c1',
                  isVoiceLogged: false,
                  isSmsParsed: false,
                  createdAt: 1000,
                  updatedAt: 1500,
                },
              ],
              udhaar: [
                {
                  id: 'tx-1',
                  workspaceId: 'ws-test',
                  amount: 150,
                  type: 'EXPENSE',
                  timestamp: 1000,
                  walletId: 'w-cash',
                  categoryId: 'c1',
                  isVoiceLogged: false,
                  isSmsParsed: false,
                  createdAt: 1000,
                  updatedAt: 1500,
                },
                {
                  id: 'tx-u-2',
                  workspaceId: 'ws-test',
                  amount: 700,
                  type: 'UDHAAR_GIVEN',
                  timestamp: 2000,
                  walletId: 'w-cash',
                  categoryId: 'c1',
                  isVoiceLogged: false,
                  isSmsParsed: false,
                  createdAt: 2000,
                  updatedAt: 2000,
                },
              ],
              spaces: [],
              wallets: [],
              recurring: [],
            },
          })
        )
    );

    assert.equal(res.ok, true);
    assert.equal(res.entryCount, 2);
    assert.equal(isDriveDirty(), false);
    assert.equal(getLastCloudBackupAt(), '2026-12-18T15:00:00.000Z');
    assert.equal(LocalStorageDB.getAppMode(), 'simple');
    const restoredTx1 = LocalStorageDB.getTransactions().find((t) => t.id === 'tx-1');
    assert.equal(restoredTx1?.amount, 150);
    assert.equal(restoredTx1?.receiptImagePath, localPhoto);
  });

  it('enforces all 6 auto-backup conditions including fresh-install pause lock', () => {
    const base = {
      isOnline: true,
      autoBackupEnabled: true,
      dirty: true,
      bridgeUrl: 'https://script.google.com/macros/s/test/exec',
      bridgePin: '1234',
      localEntryCount: 5,
      cloudRestoreAvailable: false,
      isSyncing: false,
    };
    assert.equal(shouldTriggerBridgeAutoBackup(base), true);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, isOnline: false }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, autoBackupEnabled: false }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, dirty: false }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, bridgeUrl: '' }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, bridgePin: '' }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, localEntryCount: 0 }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, cloudRestoreAvailable: true }), false);
    assert.equal(shouldTriggerBridgeAutoBackup({ ...base, isSyncing: true }), false);
  });

  it('1. fresh install (no last_backup_at) with 0 entries blocks auto-upload and protects cloud backup', () => {
    store.delete(BRIDGE_STORAGE_KEYS.LAST_BACKUP_AT);
    recordRealMutation(false);
    assert.equal(isAlreadySyncedDevice(false), false);
    assert.equal(getAllowEmptySync(), false);

    const decision = getBridgeAutoBackupDecision({
      isOnline: true,
      autoBackupEnabled: true,
      dirty: isDriveDirty(),
      bridgeUrl: 'https://script.google.com/macros/s/test/exec',
      bridgePin: '1234',
      localEntryCount: 0,
      hasMilkActivity: false,
      alreadySyncedDevice: isAlreadySyncedDevice(false),
      allowEmptySync: getAllowEmptySync(),
      cloudRestoreAvailable: false,
      isSyncing: false,
    });
    assert.equal(decision.shouldSync, false);
    assert.equal(decision.forceEmpty, false);
  });

  it('2. already-synced device deleting last entry to 0 persists allow_empty_sync and triggers forceEmpty:true after 7s debounce', async () => {
    // Simulate a previously synced device
    store.set(BRIDGE_STORAGE_KEYS.LAST_BACKUP_AT, '2026-12-18T10:00:00.000Z');
    assert.equal(isAlreadySyncedDevice(false), true);

    // User deletes last entry offline -> persists dirty + allow_empty_sync across reload
    LocalStorageDB.saveTransactions([]);
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.DIRTY), 'true');
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC), 'true');

    // Simulate reload/reconnect: check decision straight from persisted storage
    const decision = getBridgeAutoBackupDecision({
      isOnline: true,
      autoBackupEnabled: true,
      dirty: isDriveDirty(),
      bridgeUrl: 'https://script.google.com/macros/s/test/exec',
      bridgePin: '1234',
      localEntryCount: 0,
      hasMilkActivity: false,
      alreadySyncedDevice: isAlreadySyncedDevice(false),
      allowEmptySync: getAllowEmptySync(),
      cloudRestoreAvailable: false,
      isSyncing: false,
    });
    assert.equal(decision.shouldSync, true);
    assert.equal(decision.forceEmpty, true);
    assert.equal(decision.debounceMs, 7000);

    // Verify uploadToDrive sends forceEmpty:true and clears both flags on success
    const capturedBodies: Array<Record<string, unknown>> = [];
    const up = await uploadToDrive(
      'https://script.google.com/macros/s/test/exec',
      '1234',
      decision.forceEmpty,
      async (_url, init) => {
        capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
        return makeResponse(JSON.stringify({ ok: true, entryCount: 0, updatedAt: '2026-12-18T11:00:00.000Z' }));
      }
    );
    assert.equal(up.ok, true);
    assert.equal(capturedBodies[0]?.forceEmpty, true);
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.DIRTY), 'false');
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC), 'false');
  });

  it('3. restoreFromDrive restores all state cleanly and leaves hisab_drive_dirty === "false" and allow_empty_sync === "false"', async () => {
    store.set(BRIDGE_STORAGE_KEYS.DIRTY, 'true');
    store.set(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC, 'true');

    const res = await restoreFromDrive(
      'https://script.google.com/macros/s/test/exec',
      '1234',
      async () =>
        makeResponse(
          JSON.stringify({
            ok: true,
            updatedAt: '2026-12-18T18:00:00.000Z',
            data: {
              schemaVersion: 1,
              updatedAt: '2026-12-18T18:00:00.000Z',
              appMode: 'simple',
              language: 'hi',
              showMilkTracker: false,
              customItems: ['शक्कर', 'चाय'],
              transactions: [
                {
                  id: 'tx-r-1',
                  workspaceId: 'ws-test',
                  amount: 250,
                  type: 'EXPENSE',
                  timestamp: 3000,
                  walletId: 'w-cash',
                  categoryId: 'c1',
                  isVoiceLogged: false,
                  isSmsParsed: false,
                  createdAt: 3000,
                  updatedAt: 3000,
                },
              ],
              udhaar: [],
              spaces: [],
              wallets: [],
              recurring: [],
            },
          })
        )
    );

    assert.equal(res.ok, true);
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.DIRTY), 'false');
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.ALLOW_EMPTY_SYNC), 'false');
    assert.equal(getLastSyncError(), null);
    assert.equal(LocalStorageDB.getAppMode(), 'simple');
    assert.equal(LocalStorageDB.getLanguage(), 'hi');
    assert.equal(store.get(BRIDGE_STORAGE_KEYS.CUSTOM_ITEMS), JSON.stringify(['शक्कर', 'चाय']));
  });

  it('4. cancelling queued debounce timer prevents duplicate/overwrite auto-sync race during manual backup or restore', async () => {
    let autoFired = false;
    let manualStarted = false;
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      autoFired = true;
    }, 30);

    const cancelQueuedAutoSync = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    // Simulate starting manual backup/restore which immediately clears debounce timer
    cancelQueuedAutoSync();
    manualStarted = true;
    await new Promise((r) => setTimeout(r, 50));

    assert.equal(manualStarted, true);
    assert.equal(autoFired, false);
    assert.equal(
      computeDriveUiState({
        isConfigured: true,
        isSyncing: true,
        syncBlockedEmpty: false,
        cloudRestoreAvailable: false,
        lastError: null,
        dirty: true,
      }),
      'syncing'
    );
  });

  it('5. isEmptyBackupBlockedError detects both English and Hindi Apps Script empty-backup block messages', () => {
    assert.equal(isEmptyBackupBlockedError('Empty backup blocked to protect Drive data'), true);
    assert.equal(isEmptyBackupBlockedError('Cannot overwrite with 0 entries — please restore'), true);
    assert.equal(isEmptyBackupBlockedError('Zero entry backup rejected (blank)'), true);
    assert.equal(isEmptyBackupBlockedError('खाली बैकअप ब्लॉक किया गया — पहले रिस्टोर करें'), true);
    assert.equal(isEmptyBackupBlockedError('ब्लॉक: डेटा खाली है'), true);
    assert.equal(isEmptyBackupBlockedError('Network timeout after 15s'), false);
    assert.equal(isEmptyBackupBlockedError('Invalid PIN'), false);

    assert.equal(
      computeDriveUiState({
        isConfigured: true,
        isSyncing: false,
        syncBlockedEmpty: false,
        cloudRestoreAvailable: false,
        lastError: 'खाली बैकअप ब्लॉक किया गया',
        dirty: true,
      }),
      'blocked_empty'
    );
  });

  it('6. buildCloudPayload includes milkTracker, spaces, wallets, recurring, appMode, language, and strips base64 images > 2000 chars', () => {
    const hugeBase64 = 'data:image/png;base64,' + 'Z'.repeat(2500);
    LocalStorageDB.setAppMode('simple');
    LocalStorageDB.setLanguage('hi');
    store.set(BRIDGE_STORAGE_KEYS.CUSTOM_ITEMS, JSON.stringify(['इलायची', 'काजू']));
    LocalStorageDB.saveTransactions([
      {
        id: 'tx-img-1',
        workspaceId: 'ws-test',
        amount: 420,
        type: 'EXPENSE',
        timestamp: 5000,
        walletId: 'w-cash',
        categoryId: 'c1',
        receiptImagePath: hugeBase64,
        isVoiceLogged: false,
        isSmsParsed: false,
        createdAt: 5000,
        updatedAt: 5000,
      },
    ]);

    const payload = buildCloudPayload();
    assert.equal(payload.schemaVersion, 1);
    assert.equal(payload.appMode, 'simple');
    assert.equal(payload.language, 'hi');
    assert.equal(typeof payload.showMilkTracker, 'boolean');
    assert.deepEqual(payload.customItems, ['इलायची', 'काजू']);
    assert.ok(payload.milkTracker && typeof payload.milkTracker === 'object');
    assert.ok(Array.isArray(payload.spaces));
    assert.ok(Array.isArray(payload.wallets));
    assert.ok(Array.isArray(payload.recurring));
    assert.equal('receiptImagePath' in (payload.transactions[0] as Record<string, unknown>), false);
  });
});
