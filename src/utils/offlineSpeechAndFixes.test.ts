import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseLocalShopEntry } from './fastBotRouter';
import { normalizeItemName } from './itemNameNormalizer';
import { parseOcrBillText } from './offlineBillOcr';
import {
  startVoiceRecognition,
  cancelActiveVoiceRecognition,
  setVoiceInputOverridesForTest,
  resetVoiceInputForTest,
  OFFLINE_NO_SPEECH_MATCH_HI,
  OFFLINE_NO_SPEECH_MATCH_EN,
  type NativeSpeechRecognitionPlugin,
  type OfflineSpeechNativePlugin,
} from './voiceInput';

describe('Offline itemNameNormalizer & Hindi conversion', () => {
  it('converts Hinglish/Marwari grocery staples & typos cleanly into Hindi Devanagari', () => {
    const c1 = parseLocalShopEntry('10 kilo sakar 300 rupees');
    assert.equal(c1.status, 'valid');
    assert.equal(c1.quantity, 10);
    assert.equal(c1.unit, 'kg');
    assert.equal(c1.amount, 300);
    assert.equal(c1.itemName, 'शक्कर');

    const c2 = parseLocalShopEntry('2 kilo aalu 60 ruppes');
    assert.equal(c2.status, 'valid');
    assert.equal(c2.quantity, 2);
    assert.equal(c2.unit, 'kg');
    assert.equal(c2.amount, 60);
    assert.equal(c2.itemName, 'आलू');

    const c3 = parseLocalShopEntry('1 kilo pyaj 40 rs');
    assert.equal(c3.status, 'valid');
    assert.equal(c3.itemName, 'प्याज');

    const c4 = parseLocalShopEntry('500 gm tamater 20 rupees');
    assert.equal(c4.status, 'valid');
    assert.equal(c4.quantity, 500);
    assert.equal(c4.unit, 'gm');
    assert.equal(c4.amount, 20);
    assert.equal(c4.itemName, 'टमाटर');

    const c5 = parseLocalShopEntry('1 ltr sarso tel 160 rupees');
    assert.equal(c5.status, 'valid');
    assert.equal(c5.quantity, 1);
    assert.equal(c5.unit, 'Ltr');
    assert.equal(c5.amount, 160);
    assert.equal(c5.itemName, 'सरसों तेल');
  });

  it('respects appLang for pure English words while always converting Hinglish to Hindi', () => {
    const hiSugar = parseLocalShopEntry('half kg sugar 25 rupees', 'hi');
    assert.equal(hiSugar.itemName, 'शक्कर');
    const enSugar = parseLocalShopEntry('half kg sugar 25 rupees', 'en');
    assert.equal(enSugar.itemName, 'Sugar');

    // Hinglish ALWAYS converts to Hindi even in EN mode
    const enSakar = parseLocalShopEntry('1 kg sakar 45 rs', 'en');
    assert.equal(enSakar.itemName, 'शक्कर');

    // Fuzzy typo + Devanagari typo fixes
    assert.equal(normalizeItemName('shakkr', 'hi'), 'शक्कर');
    assert.equal(normalizeItemName('chavl', 'hi'), 'चावल');
    assert.equal(normalizeItemName('biskut', 'hi'), 'बिस्किट');
    assert.equal(normalizeItemName('शकर', 'hi'), 'शक्कर');
    assert.equal(normalizeItemName('आलु', 'hi'), 'आलू');
    assert.equal(normalizeItemName('दुध', 'hi'), 'दूध');
    assert.equal(normalizeItemName('टमातर', 'hi'), 'टमाटर');
    assert.equal(normalizeItemName('पिआज', 'hi'), 'प्याज');
    assert.equal(normalizeItemName('प्याज़', 'hi'), 'प्याज');
    assert.equal(normalizeItemName('दहि', 'hi'), 'दही');
    assert.equal(normalizeItemName('घीं', 'hi'), 'घी');
  });

  it('never falsely corrupts person/custom names via fuzzy matching', () => {
    const r1 = parseLocalShopEntry('500 rs ramesh');
    assert.equal(r1.status, 'valid');
    assert.equal(r1.itemName, 'ramesh');

    const r2 = parseLocalShopEntry('200 rs meera');
    assert.equal(r2.status, 'valid');
    assert.equal(r2.itemName, 'meera');

    const r3 = parseLocalShopEntry('100 rs rani');
    assert.equal(r3.status, 'valid');
    assert.equal(r3.itemName, 'rani');

    const r4 = parseLocalShopEntry('500 rs chanda');
    assert.equal(r4.status, 'valid');
    assert.equal(r4.itemName, 'chanda');
  });

  it('normalizes OCR bill item names according to appLang', () => {
    const receipt = 'Kirana Store\nSugar 2 kg 90\nMilk 1 ltr 60\nGrand Total 150';
    const hiRes = parseOcrBillText(receipt, 'hi');
    assert.equal(hiRes.items[0].name, 'शक्कर');
    assert.equal(hiRes.items[1].name, 'दूध');
    const enRes = parseOcrBillText(receipt, 'en');
    assert.equal(enRes.items[0].name, 'Sugar');
    assert.equal(enRes.items[1].name, 'Milk');
  });
});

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

describe('Offline native speech controller, rmsLevel & no-nag error 7 handling', () => {
  function makeMockNative(): NativeSpeechRecognitionPlugin {
    return {
      available: async () => ({ available: true }),
      checkPermissions: async () => ({ speechRecognition: 'granted' }),
      requestPermissions: async () => ({ speechRecognition: 'granted' }),
      start: async () => {
        throw new Error('Online plugin must not be called in offline mode');
      },
      stop: async () => {},
      addListener: async () => ({ remove: async () => {} }),
      removeAllListeners: async () => {},
    };
  }

  it('routes offline speech with fallbackLanguage, emits rmsLevel, and discards partial on cancel', async () => {
    resetVoiceInputForTest();
    let startOpts: any = null;
    let cancelCalled = 0;
    let gotRms = -1;
    let submitted: string | null = null;
    let ended = 0;
    const listeners = new Map<string, (data: any) => void>();

    const mockOffline: OfflineSpeechNativePlugin = {
      startListening: async (opts) => {
        startOpts = opts;
        listeners.get('listeningState')?.({ status: 'started' });
        listeners.get('rmsLevel')?.({ rms: 6.5 });
      },
      stopListening: async () => {},
      cancelListening: async () => {
        cancelCalled += 1;
      },
      checkOfflineSupport: async () => ({
        onDeviceAvailable: true,
        installedLanguages: ['hi-IN', 'en-IN'],
        supportedLanguages: ['hi-IN', 'en-IN'],
        hiInstalled: true,
        enInstalled: true,
      }),
      downloadOfflineModel: async () => ({ triggered: true }),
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
      nativePlugin: makeMockNative(),
      offlinePlugin: mockOffline,
    });

    try {
      await startVoiceRecognition({
        language: 'hi-IN',
        offlineZeroPartialTimeoutMs: 5000,
        onRmsChange: (r) => {
          gotRms = r;
        },
        onResult: (txt) => {
          submitted = txt;
        },
        onEnd: () => {
          ended += 1;
        },
      });

      assert.equal(startOpts?.fallbackLanguage, 'en-IN');
      assert.equal(gotRms, 6.5);

      listeners.get('partialResults')?.({ text: '2 किलो आलू' });
      cancelActiveVoiceRecognition();
      listeners.get('finalResults')?.({ matches: ['2 किलो आलू 50 रुपये'] });

      assert.ok(cancelCalled >= 1);
      assert.equal(submitted, null);
      assert.ok(ended >= 1);
    } finally {
      resetVoiceInputForTest();
    }
  });

  it('does NOT nag Download Hindi Pack on error 7 when hiInstalled is true (HI & EN)', async () => {
    resetVoiceInputForTest();
    const listeners = new Map<string, (data: any) => void>();
    let gotErr = '';
    let gotPackFlag = true;

    const mockOffline: OfflineSpeechNativePlugin = {
      startListening: async () => {
        listeners.get('listeningState')?.({ status: 'started' });
        listeners.get('speechError')?.({ code: 7, message: 'No speech match found' });
      },
      stopListening: async () => {},
      cancelListening: async () => {},
      checkOfflineSupport: async () => ({
        onDeviceAvailable: true,
        installedLanguages: ['hi-IN'],
        supportedLanguages: ['hi-IN'],
        hiInstalled: true,
        enInstalled: false,
      }),
      downloadOfflineModel: async () => ({ triggered: true }),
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
      nativePlugin: makeMockNative(),
      offlinePlugin: mockOffline,
      offlineSupport: {
        onDeviceAvailable: true,
        installedLanguages: ['hi-IN'],
        supportedLanguages: ['hi-IN'],
        hiInstalled: true,
        enInstalled: false,
      },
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
      assert.equal(gotPackFlag, false);
      assert.equal(gotErr, OFFLINE_NO_SPEECH_MATCH_HI);

      await startVoiceRecognition({
        language: 'en-IN',
        onResult: () => {},
        onError: (msg, meta) => {
          gotErr = msg;
          gotPackFlag = Boolean(meta?.offlinePackNeeded);
        },
      });
      assert.equal(gotPackFlag, false);
      assert.equal(gotErr, OFFLINE_NO_SPEECH_MATCH_EN);
    } finally {
      resetVoiceInputForTest();
    }
  });

  it('surfaces offlinePackNeeded when offline recognizer reports error code 13', async () => {
    resetVoiceInputForTest();
    const listeners = new Map<string, (data: any) => void>();
    let gotErr = '';
    let gotPackFlag = false;

    const mockOffline: OfflineSpeechNativePlugin = {
      startListening: async () => {
        listeners.get('listeningState')?.({ status: 'started' });
        listeners.get('speechError')?.({ code: 13, message: 'LANGUAGE_UNAVAILABLE' });
      },
      stopListening: async () => {},
      cancelListening: async () => {},
      checkOfflineSupport: async () => ({
        onDeviceAvailable: true,
        installedLanguages: [],
        supportedLanguages: ['hi-IN'],
        hiInstalled: false,
        enInstalled: false,
      }),
      downloadOfflineModel: async () => ({ triggered: true }),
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
      nativePlugin: makeMockNative(),
      offlinePlugin: mockOffline,
      offlineSupport: {
        onDeviceAvailable: true,
        installedLanguages: [],
        supportedLanguages: ['hi-IN'],
        hiInstalled: false,
        enInstalled: false,
      },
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
