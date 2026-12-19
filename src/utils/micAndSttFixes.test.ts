import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildCompactFastAiContext,
  parseLocalShopEntry,
  sanitizeLayer2Transaction,
} from './fastBotRouter';
import {
  cancelActiveVoiceRecognition,
  resetVoiceInputForTest,
  setVoiceInputOverridesForTest,
  startVoiceRecognition,
} from './voiceInput';

test('1. repeated currency price + Hindi STT तास -> टोस्ट ("₹22 के तास 22 रुपए के")', () => {
  const res = parseLocalShopEntry('₹22 के तास 22 रुपए के', 'hi');
  assert.equal(res.status, 'valid');
  if (res.status === 'valid') {
    assert.equal(res.amount, 22);
    assert.equal(res.itemName, 'टोस्ट');
  }
});

test('2. Hindi STT टॉस and ताश map to टोस्ट with exact amount', () => {
  const toss = parseLocalShopEntry('20 रुपये के टॉस', 'hi');
  assert.equal(toss.status, 'valid');
  if (toss.status === 'valid') {
    assert.equal(toss.amount, 20);
    assert.equal(toss.itemName, 'टोस्ट');
  }

  const taash = parseLocalShopEntry('30 रुपए का ताश', 'hi');
  assert.equal(taash.status, 'valid');
  if (taash.status === 'valid') {
    assert.equal(taash.amount, 30);
    assert.equal(taash.itemName, 'टोस्ट');
  }
});

test('3. playing cards phrase preserved ("50 रुपये के ताश के पत्ते")', () => {
  const res = parseLocalShopEntry('50 रुपये के ताश के पत्ते', 'hi');
  assert.equal(res.status, 'valid');
  if (res.status === 'valid') {
    assert.equal(res.amount, 50);
    assert.equal(res.itemName, 'ताश के पत्ते');
  }
});

test('4. Hindi/Rajasthani grocery STT fixes (चाय पति -> चाय पत्ती, छास -> छाछ)', () => {
  const tea = parseLocalShopEntry('50 रुपये की चाय पति', 'hi');
  assert.equal(tea.status, 'valid');
  if (tea.status === 'valid') {
    assert.equal(tea.amount, 50);
    assert.equal(tea.itemName, 'चाय पत्ती');
  }

  const chhaach = parseLocalShopEntry('40 की छास', 'hi');
  assert.equal(chhaach.status, 'valid');
  if (chhaach.status === 'valid') {
    assert.equal(chhaach.amount, 40);
    assert.equal(chhaach.itemName, 'छाछ');
  }
});

test('5. repeated numeric value that is a quantity is NOT stripped ("22 किलो आलू 22 रुपये")', () => {
  const res = parseLocalShopEntry('22 किलो आलू 22 रुपये', 'hi');
  assert.equal(res.status, 'valid');
  if (res.status === 'valid') {
    assert.equal(res.quantity, 22);
    assert.equal(res.unit, 'kg');
    assert.equal(res.amount, 22);
    assert.equal(res.itemName, 'आलू');
  }
});

test('6. sanitizeLayer2Transaction fixes stale year, casing, postposition, and STT; preserves valid yesterday', () => {
  const fixedNow = new Date(2026, 11, 19, 10, 30, 0).getTime(); // 2026-12-19 local
  const sanitized = sanitizeLayer2Transaction(
    { itemName: 'के तास', amount: '22', type: 'Expense', date: '2024-05-01' },
    {
      activeSpaceId: 'space-home',
      rawQuery: '22 के तास',
      appLang: 'hi',
      now: fixedNow,
    }
  );
  assert.ok(sanitized);
  assert.equal(sanitized.itemName, 'टोस्ट');
  assert.equal(sanitized.amount, 22);
  assert.equal(sanitized.type, 'expense');
  assert.equal(sanitized.txType, 'EXPENSE');
  assert.equal(sanitized.date, '2026-12-19');
  assert.equal(sanitized.spaceId, 'space-home');

  const yesterdayTx = sanitizeLayer2Transaction(
    { itemName: 'दूध', amount: 60, type: 'expense', paymentMode: 'UPI', date: '2026-12-18' },
    {
      activeSpaceId: 'space-home',
      rawQuery: 'कल 60 का दूध',
      appLang: 'hi',
      now: fixedNow,
    }
  );
  assert.ok(yesterdayTx);
  assert.equal(yesterdayTx.date, '2026-12-18');
  assert.equal(yesterdayTx.paymentMode, 'upi');

  const yesterdayFallback = sanitizeLayer2Transaction(
    { itemName: 'दूध', amount: 60, type: 'expense' },
    {
      activeSpaceId: 'space-home',
      rawQuery: 'कल 60 का दूध',
      appLang: 'hi',
      now: fixedNow,
    }
  );
  assert.ok(yesterdayFallback);
  assert.equal(yesterdayFallback.date, '2026-12-18');

  // Verify compact context injects local today/yesterday dates
  const ctx = buildCompactFastAiContext({
    workspaceName: 'Home',
    workspaces: [],
    wallets: [],
    transactions: [],
    monthlyIncome: 0,
    monthlyExpense: 0,
    now: fixedNow,
  });
  assert.ok(ctx.includes('today=2026-12-19'));
  assert.ok(ctx.includes('yesterday=2026-12-18'));
});

test('7. sequential Android patchers register both plugins in one onCreate with ready watchdog & retry', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hisab-patcher-test-'));
  try {
    const androidAppDir = path.join(tmpDir, 'android', 'app');
    const mainJavaDir = path.join(androidAppDir, 'src', 'main', 'java', 'com', 'example', 'hisab');
    fs.mkdirSync(mainJavaDir, { recursive: true });

    const capConfigPath = path.join(tmpDir, 'capacitor.config.json');
    fs.writeFileSync(
      capConfigPath,
      JSON.stringify({ appId: 'com.example.hisab', appName: 'Hisab Kitab' }),
      'utf8'
    );

    fs.writeFileSync(
      path.join(androidAppDir, 'build.gradle'),
      `android {\n}\ndependencies {\n    implementation "androidx.appcompat:appcompat:1.7.0"\n}\n`,
      'utf8'
    );

    const mainActivityPath = path.join(mainJavaDir, 'MainActivity.java');
    fs.writeFileSync(
      mainActivityPath,
      `package com.example.hisab;\n\nimport com.getcapacitor.BridgeActivity;\n\npublic class MainActivity extends BridgeActivity {}\n`,
      'utf8'
    );

    const env = {
      ...process.env,
      ANDROID_APP_DIR: androidAppDir,
      CAPACITOR_CONFIG_PATH: capConfigPath,
    };

    execFileSync('node', ['scripts/patch-android-mlkit.mjs'], {
      cwd: process.cwd(),
      env,
      stdio: 'pipe',
    });
    execFileSync('node', ['scripts/patch-android-offline-speech.mjs'], {
      cwd: process.cwd(),
      env,
      stdio: 'pipe',
    });

    const patchedMainActivity = fs.readFileSync(mainActivityPath, 'utf8');
    const onCreateMatches = patchedMainActivity.match(/void\s+onCreate\s*\(/g) || [];
    assert.equal(onCreateMatches.length, 1, 'Expected exactly one onCreate in MainActivity.java');
    assert.ok(patchedMainActivity.includes('OfflineBillOcrPlugin.class'));
    assert.ok(patchedMainActivity.includes('OfflineSpeechPlugin.class'));

    const pluginPath = path.join(mainJavaDir, 'OfflineSpeechPlugin.java');
    assert.ok(fs.existsSync(pluginPath), 'OfflineSpeechPlugin.java should be generated');
    const pluginSource = fs.readFileSync(pluginPath, 'utf8');
    assert.ok(pluginSource.includes('onReadyForSpeech'));
    assert.ok(pluginSource.includes('clearReadyWatchdog'));
    assert.ok(pluginSource.includes('READY_WATCHDOG_MS'));
    assert.ok(pluginSource.includes('ERROR_RECOGNIZER_BUSY'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('8. voiceInput waits for real listeningState="started" and cancels late start after abort', async () => {
  const listeners = new Map<string, Array<(ev: unknown) => void>>();
  let cancelCalls = 0;
  let startCalls = 0;
  let onStartCount = 0;

  const mockOffline = {
    async checkOfflineSupport() {
      return {
        isAvailable: true,
        supportsOnDevice: true,
        hindiOfflineReady: true,
        englishOfflineReady: true,
        platformSdk: 34,
      };
    },
    async startListening() {
      startCalls += 1;
      return { started: true };
    },
    async stopListening() {
      return { stopped: true };
    },
    async cancelListening() {
      cancelCalls += 1;
      return { cancelled: true };
    },
    async openLanguageSettings() {},
    async addListener(eventName: string, handler: (ev: unknown) => void) {
      const arr = listeners.get(eventName) || [];
      arr.push(handler);
      listeners.set(eventName, arr);
      return {
        async remove() {
          const cur = listeners.get(eventName) || [];
          listeners.set(
            eventName,
            cur.filter((h) => h !== handler)
          );
        },
      };
    },
  };

  setVoiceInputOverridesForTest({
    isNative: true,
    offlinePlugin: mockOffline as never,
    nativePlugin: {
      async available() {
        return { available: true };
      },
      async checkPermissions() {
        return { speechRecognition: 'granted' };
      },
      async requestPermissions() {
        return { speechRecognition: 'granted' };
      },
      async start() {},
      async stop() {},
      async addListener() {
        return { async remove() {} };
      },
    },
  });

  try {
    await startVoiceRecognition({
      language: 'hi',
      onStarting: () => {},
      onStart: () => {
        onStartCount += 1;
      },
      onResult: () => {},
      onError: () => {},
    });

    assert.equal(startCalls, 1);
    assert.equal(onStartCount, 0, 'Must NOT emit onStart before native listeningState="started"');

    // Emit late "started" after cancel
    cancelActiveVoiceRecognition();
    await new Promise((r) => setTimeout(r, 10));
    const stateListeners = listeners.get('listeningState') || [];
    for (const fn of stateListeners) {
      fn({ status: 'started' });
    }
    assert.equal(onStartCount, 0, 'Cancelled session must NOT trigger onStart on late event');
    assert.ok(cancelCalls >= 1, 'Expected cancelListening to be called');
  } finally {
    resetVoiceInputForTest();
  }
});
