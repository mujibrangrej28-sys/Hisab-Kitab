import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseLocalShopEntry } from './fastBotRouter';
import {
  startVoiceRecognition,
  cancelActiveVoiceRecognition,
  setVoiceInputOverridesForTest,
  resetVoiceInputForTest,
  type NativeSpeechRecognitionPlugin,
  type OfflineSpeechNativePlugin,
} from './voiceInput';

describe('Rupee typos, redundant weights, stray units, and empty item guards', () => {
  it('parses "2 kilo आलू 70 ruppes" cleanly with exact qty, unit, amount, and itemName', () => {
    const res = parseLocalShopEntry('2 kilo आलू 70 ruppes');
    assert.equal(res.status, 'valid');
    assert.equal(res.quantity, 2);
    assert.equal(res.unit, 'kg');
    assert.equal(res.amount, 70);
    assert.equal(res.itemName, 'आलू');
  });

  it('rejects "2 kilo 70 ruppes" as incomplete and never logs "ruppes" as itemName', () => {
    const res = parseLocalShopEntry('2 kilo 70 ruppes');
    assert.equal(res.status, 'incomplete');
    assert.ok(res.missingReason && res.missingReason.includes('सामान का नाम नहीं मिला'));
    assert.equal(res.itemName, undefined);
  });

  it('parses "तीन पाव शक्कर 750 ग्राम 40 रुपए" without mistaking 750 ग्राम for ₹750', () => {
    const res = parseLocalShopEntry('तीन पाव शक्कर 750 ग्राम 40 रुपए');
    assert.equal(res.status, 'valid');
    assert.equal(res.quantity, 750);
    assert.equal(res.unit, 'gm');
    assert.equal(res.amount, 40);
    assert.equal(res.itemName, 'शक्कर');
  });

  it('rejects "तीन पाव शक्कर 750 ग्राम" as incomplete and never logs ₹750', () => {
    const res = parseLocalShopEntry('तीन पाव शक्कर 750 ग्राम');
    assert.equal(res.status, 'incomplete');
    assert.equal(res.amount, undefined);
    assert.ok(res.missingReason && res.missingReason.includes('कीमत नहीं मिली'));
  });
});

describe('Offline native speech controller & instant cancel semantics', () => {
  it('checks permissions, routes offline speech to OfflineSpeech plugin, and discards partial on cancel', async () => {
    resetVoiceInputForTest();
    let permChecked = 0;
    let cancelCalled = 0;
    let startCalled = 0;
    let submitted: string | null = null;
    let ended = 0;
    const listeners = new Map<string, (data: any) => void>();

    const mockNative: NativeSpeechRecognitionPlugin = {
      available: async () => ({ available: true }),
      checkPermissions: async () => {
        permChecked += 1;
        return { speechRecognition: 'granted' };
      },
      requestPermissions: async () => ({ speechRecognition: 'granted' }),
      start: async () => {
        throw new Error('Online plugin must not be called in offline mode');
      },
      stop: async () => {},
      addListener: async () => ({ remove: async () => {} }),
      removeAllListeners: async () => {},
    };

    const mockOffline: OfflineSpeechNativePlugin = {
      startListening: async () => {
        startCalled += 1;
        listeners.get('listeningState')?.({ status: 'started' });
      },
      stopListening: async () => {},
      cancelListening: async () => {
        cancelCalled += 1;
      },
      downloadOfflineModel: async () => ({ started: true }),
      openVoiceSettings: async () => {},
      addListener: async (eventName, cb) => {
        listeners.set(eventName, cb);
        return { remove: async () => {} };
      },
      removeAllListeners: async () => {
        listeners.clear();
      },
    };

    setVoiceInputOverridesForTest({
      isNative: true,
      nativePlugin: mockNative,
      offlinePlugin: mockOffline,
    });

    try {
      await startVoiceRecognition({
        language: 'hi-IN',
        offlineZeroPartialTimeoutMs: 5000,
        onResult: (txt) => {
          submitted = txt;
        },
        onEnd: () => {
          ended += 1;
        },
      });

      assert.equal(permChecked, 1);
      assert.equal(startCalled, 1);

      listeners.get('partialResults')?.({ matches: ['2 किलो आलू'] });
      cancelActiveVoiceRecognition();
      listeners.get('finalResults')?.({ matches: ['2 किलो आलू 50 रुपये'] });

      assert.ok(cancelCalled >= 1);
      assert.equal(submitted, null, 'Cancelled voice session must discard transcript');
      assert.ok(ended >= 1);
    } finally {
      resetVoiceInputForTest();
    }
  });

  it('surfaces offlinePackNeeded when offline recognizer reports error code 13', async () => {
    resetVoiceInputForTest();
    const listeners = new Map<string, (data: any) => void>();
    let gotErr = '';
    let gotPackFlag = false;

    const mockNative: NativeSpeechRecognitionPlugin = {
      available: async () => ({ available: true }),
      checkPermissions: async () => ({ speechRecognition: 'granted' }),
      requestPermissions: async () => ({ speechRecognition: 'granted' }),
      start: async () => {},
      stop: async () => {},
      addListener: async () => ({ remove: async () => {} }),
      removeAllListeners: async () => {},
    };

    const mockOffline: OfflineSpeechNativePlugin = {
      startListening: async () => {
        listeners.get('listeningState')?.({ status: 'started' });
        listeners.get('speechError')?.({ code: 13, message: 'LANGUAGE_UNAVAILABLE' });
      },
      stopListening: async () => {},
      cancelListening: async () => {},
      downloadOfflineModel: async () => ({ started: true }),
      openVoiceSettings: async () => {},
      addListener: async (eventName, cb) => {
        listeners.set(eventName, cb);
        return { remove: async () => {} };
      },
      removeAllListeners: async () => {
        listeners.clear();
      },
    };

    setVoiceInputOverridesForTest({
      isNative: true,
      nativePlugin: mockNative,
      offlinePlugin: mockOffline,
    });

    try {
      await startVoiceRecognition({
        language: 'hi-IN',
        onResult: () => {},
        onError: (msg, meta) => {
          gotErr = msg;
          gotPackFlag = Boolean(meta?.offlinePackNeeded);
        },
      });

      assert.equal(gotPackFlag, true);
      assert.ok(gotErr.includes('Hindi (भारत)'));
    } finally {
      resetVoiceInputForTest();
    }
  });
});
