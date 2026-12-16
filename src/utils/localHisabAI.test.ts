import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLocalHisabText,
  parseMultilingualReceiptText,
  findPreviousItemRate,
  computeShopAndItemSummary,
  getEffectiveQuantity,
  calculateRateFromPrice,
  calculatePriceFromRate,
  getRateColumnLabel,
} from './localHisabAI';
import { Transaction } from '../types';

test('getEffectiveQuantity, calculateRateFromPrice & calculatePriceFromRate: handles gm and ml vs kg and ltr accurately', () => {
  // 500 gm = 0.5 kg, 250 gm = 0.25 kg
  assert.equal(getEffectiveQuantity(500, 'gm'), 0.5);
  assert.equal(getEffectiveQuantity(250, 'gm'), 0.25);
  assert.equal(getEffectiveQuantity(500, 'ml'), 0.5);
  assert.equal(getEffectiveQuantity(2.5, 'kg'), 2.5);

  // If 500 gm costs ₹400, Rate (₹/kg) = 400 / 0.5 = ₹800/kg
  assert.equal(calculateRateFromPrice(400, 500, 'gm'), 800);
  // If 500 gm costs ₹500, Rate (₹/kg) = 500 / 0.5 = ₹1000/kg
  assert.equal(calculateRateFromPrice(500, 500, 'gm'), 1000);
  // If 2.5 kg costs ₹300, Rate (₹/kg) = 300 / 2.5 = ₹120/kg
  assert.equal(calculateRateFromPrice(300, 2.5, 'kg'), 120);

  // If Qty: 500 gm at Rate: ₹800/kg, Price (₹) = Math.round(800 * 0.5) = ₹400
  assert.equal(calculatePriceFromRate(800, 500, 'gm'), 400);
  // If Qty: 500 gm at Rate: ₹1000/kg, Price (₹) = Math.round(1000 * 0.5) = ₹500
  assert.equal(calculatePriceFromRate(1000, 500, 'gm'), 500);
  // If Qty: 2.5 kg at Rate: ₹120/kg, Price (₹) = ₹300
  assert.equal(calculatePriceFromRate(120, 2.5, 'kg'), 300);

  assert.equal(getRateColumnLabel('kg'), 'Rate (₹/kg)');
  assert.equal(getRateColumnLabel('gm'), 'Rate (₹/kg)');
  assert.equal(getRateColumnLabel('ltr'), 'Rate (₹/Ltr)');
  assert.equal(getRateColumnLabel('ml'), 'Rate (₹/Ltr)');
  assert.equal(getRateColumnLabel('pcs'), 'Rate (₹/Pc)');
});

test('parseLocalHisabText: "Sharma dukan se 20 kilo shakkar 880 rupaye me cash laye"', () => {
  const res = parseLocalHisabText(
    'Sharma dukan se 20 kilo shakkar 880 rupaye me cash laye'
  );
  assert.equal(res.shopName, 'Sharma dukan');
  assert.equal(res.itemName, 'shakkar');
  assert.equal(res.quantity, 20);
  assert.equal(res.unit, 'kg');
  assert.equal(res.amount, 880);
  assert.equal(res.rate, 44);
  assert.equal(res.paymentMode, 'CASH');
  assert.equal(res.walletSuggestion, 'Cash');
  assert.equal(res.type, 'EXPENSE');
  assert.equal(res.items?.length, 1);
  assert.equal(res.items?.[0].itemName, 'shakkar');
  assert.equal(res.items?.[0].quantity, 20);
  assert.equal(res.items?.[0].unit, 'kg');
  assert.equal(res.items?.[0].rate, 44);
  assert.equal(res.items?.[0].amount, 880);
});

test('parseLocalHisabText: Hindi Devanagari "शर्मा दुकान से 20 किलो शक्कर 880 में"', () => {
  const res = parseLocalHisabText('शर्मा दुकान से 20 किलो शक्कर 880 में');
  assert.equal(res.shopName, 'शर्मा दुकान');
  assert.equal(res.itemName, 'शक्कर');
  assert.equal(res.quantity, 20);
  assert.equal(res.unit, 'kg');
  assert.equal(res.amount, 880);
  assert.equal(res.rate, 44);
  assert.equal(res.type, 'EXPENSE');
});

test('parseLocalHisabText: Rate-based calculation "Gupta kirana se 5 kg aata 45 ke bhav se gpay"', () => {
  const res = parseLocalHisabText('Gupta kirana se 5 kg aata 45 ke bhav se gpay');
  assert.equal(res.shopName, 'Gupta kirana');
  assert.equal(res.itemName, 'aata');
  assert.equal(res.quantity, 5);
  assert.equal(res.unit, 'kg');
  assert.equal(res.rate, 45);
  assert.equal(res.amount, 225);
  assert.equal(res.paymentMode, 'UPI');
});

test('parseMultilingualReceiptText: parses Hindi and English itemized receipt lines', () => {
  const sampleText = `शर्मा किराना स्टोर
Date: 2026-11-13
शक्कर 20 किलो = ₹880
चाय पत्ती 2 पैकेट = ₹240
Atta 5 kg @ 48 = ₹240
Total: ₹1360`;

  const parsed = parseMultilingualReceiptText(sampleText);
  assert.equal(parsed.shopName, 'शर्मा किराना स्टोर');
  assert.equal(parsed.dateStr, '2026-11-13');
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.items[0].itemName, 'शक्कर');
  assert.equal(parsed.items[0].quantity, 20);
  assert.equal(parsed.items[0].unit, 'kg');
  assert.equal(parsed.items[0].rate, 44);
  assert.equal(parsed.items[0].amount, 880);
  assert.equal(parsed.totalAmount, 1360);
});

test('parseLocalHisabText: never puts quantity into amount when price is omitted ("10 kilo shakkar")', () => {
  const res = parseLocalHisabText('10 kilo shakkar');
  assert.equal(res.quantity, 10);
  assert.equal(res.unit, 'kg');
  assert.equal(res.itemName, 'shakkar');
  assert.equal(res.amount, null);
});

test('parseLocalHisabText: spoken rate "20 kilo shakkar 44 rupaye kilo" auto-calculates 880', () => {
  const res = parseLocalHisabText('20 kilo shakkar 44 rupaye kilo');
  assert.equal(res.quantity, 20);
  assert.equal(res.unit, 'kg');
  assert.equal(res.rate, 44);
  assert.equal(res.amount, 880);
});

test('parseLocalHisabText: Hindi spoken words "दस किलो शक्कर पांच सौ में" and "आधा किलो चाय सवा सौ में"', () => {
  const res1 = parseLocalHisabText('दस किलो शक्कर पांच सौ में');
  assert.equal(res1.quantity, 10);
  assert.equal(res1.unit, 'kg');
  assert.equal(res1.amount, 500);
  assert.equal(res1.rate, 50);

  const res2 = parseLocalHisabText('आधा किलो चाय सवा सौ में');
  assert.equal(res2.quantity, 0.5);
  assert.equal(res2.unit, 'kg');
  assert.equal(res2.amount, 125);
  assert.equal(res2.rate, 250);

  const res3 = parseLocalHisabText('पाव भर इलायची डेढ़ सौ रुपये');
  assert.equal(res3.quantity, 250);
  assert.equal(res3.unit, 'gm');
  assert.equal(res3.amount, 150);
});

test('parseMultilingualReceiptText: ignores 10-digit mobile numbers and GSTIN', () => {
  const billWithPhoneAndGst = `गुप्ता जनरल स्टोर
Mob: 9876543210 | GSTIN: 07AAAAA0000A1Z5
शक्कर 10 किलो = ₹440
Total: ₹440`;
  const parsed = parseMultilingualReceiptText(billWithPhoneAndGst);
  assert.equal(parsed.shopName, 'गुप्ता जनरल स्टोर');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].amount, 440);
  assert.equal(parsed.totalAmount, 440);
});

test('parseMultilingualReceiptText: parses Indian kirana slip with left-side prices, fractions, and per-kg rate for grams', () => {
  const kiranaSlip = `300 | शक्कर 2½ kg
400 | नमकीन 500g
20 | चीज
90 | चाय पत्ती`;
  const parsed = parseMultilingualReceiptText(kiranaSlip);
  assert.equal(parsed.shopName, '');
  assert.equal(parsed.items.length, 4);

  assert.equal(parsed.items[0].itemName, 'शक्कर');
  assert.equal(parsed.items[0].quantity, 2.5);
  assert.equal(parsed.items[0].unit, 'kg');
  assert.equal(parsed.items[0].rate, 120);
  assert.equal(parsed.items[0].amount, 300);

  assert.equal(parsed.items[1].itemName, 'नमकीन');
  assert.equal(parsed.items[1].quantity, 500);
  assert.equal(parsed.items[1].unit, 'gm');
  assert.equal(parsed.items[1].rate, 800);
  assert.equal(parsed.items[1].amount, 400);

  assert.equal(parsed.items[2].itemName, 'चीज');
  assert.equal(parsed.items[2].quantity, 1);
  assert.equal(parsed.items[2].unit, 'pcs');
  assert.equal(parsed.items[2].rate, 20);
  assert.equal(parsed.items[2].amount, 20);

  assert.equal(parsed.items[3].itemName, 'चाय पत्ती');
  assert.equal(parsed.items[3].quantity, 1);
  assert.equal(parsed.items[3].unit, 'pcs');
  assert.equal(parsed.items[3].rate, 90);
  assert.equal(parsed.items[3].amount, 90);

  assert.equal(parsed.totalAmount, 810);
});

test('findPreviousItemRate & computeShopAndItemSummary: returns previous rate hint and shop/item summaries', () => {
  const sampleTxs: Transaction[] = [
    {
      id: 'tx-1',
      workspaceId: 'ws-personal',
      amount: 300,
      type: 'EXPENSE',
      timestamp: new Date('2026-11-14T12:00:00Z').getTime(),
      walletId: 'w-cash',
      categoryId: 'c-groceries',
      vendor: 'शक्कर',
      shopName: 'शर्मा किराना',
      itemName: 'शक्कर',
      quantity: 2.5,
      unit: 'kg',
      rate: 120,
      items: [
        {
          id: 'it-1',
          itemName: 'शक्कर',
          quantity: 2.5,
          unit: 'kg',
          rate: 120,
          amount: 300,
        },
      ],
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  const hint = findPreviousItemRate('शक्कर', sampleTxs);
  assert.ok(hint);
  assert.equal(hint.rate, 120);
  assert.equal(hint.unit, 'kg');

  const summary = computeShopAndItemSummary(sampleTxs, 'hi');
  assert.equal(summary.shopSummary.length, 1);
  assert.equal(summary.shopSummary[0].shopName, 'शर्मा किराना');
  assert.equal(summary.shopSummary[0].totalAmount, 300);
  assert.equal(summary.itemSummary.length, 1);
  assert.equal(summary.itemSummary[0].itemName, 'शक्कर');
  assert.equal(summary.itemSummary[0].totalAmount, 300);
});

test('Hybrid AI Router: routes Web Preview to /api/gemini/generate first, OpenRouter/Custom directly, and APK/404/custom-key to direct Gemini REST', async () => {
  const {
    getPreferredGeminiModel,
    setPreferredGeminiModel,
    callGeminiVisionAndChat,
    routeDirectAiRequest,
    testDirectAiConnection,
  } = await import('./geminiClient');
  const {
    saveHisabAiConfig,
    setNativePlatformForTest,
    setEnvGeminiApiKeyForTest,
    resolveDirectClientApiKey,
    isAcceptableApiKey,
    getHonestAiStatusDisplay,
    resetInMemoryAiCacheForTest,
  } = await import('./apiOverride');

  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };
  resetInMemoryAiCacheForTest();
  setNativePlatformForTest(false);

  // Verify acceptable key formats (AQ., AIza, sk-or-)
  assert.equal(isAcceptableApiKey('AQ.Ab8RN6I0Hf3W7vI7EGOLGO'), true);
  assert.equal(isAcceptableApiKey('AIzaSyTestKey12345'), true);
  assert.equal(isAcceptableApiKey('sk-or-v1-test-key-123'), true);
  assert.equal(isAcceptableApiKey('short'), false);

  setPreferredGeminiModel('gemini-2.0-flash');
  assert.equal(getPreferredGeminiModel(), 'gemini-4-hydrogen');

  setPreferredGeminiModel('gemini-1.5-pro');
  assert.equal(getPreferredGeminiModel(), 'gemini-4-hydrogen');

  saveHisabAiConfig({
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
  });

  const originalFetch = globalThis.fetch;
  let calledUrls: string[] = [];
  let lastHeaders: Record<string, string> | undefined;
  let lastBody: Record<string, unknown> = {};

  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const url = String(input);
    calledUrls.push(url);
    lastHeaders = init?.headers as Record<string, string> | undefined;
    lastBody = JSON.parse(String(init?.body || '{}'));

    if (url === '/api/gemini/generate') {
      return new Response(
        JSON.stringify({
          ok: true,
          text: 'SERVER_GEMINI_OK',
          modelUsed: 'gemini-3.5-flash-lite',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes(':generateContent?key=')) {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'DIRECT_REST_OK' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'DIRECT_COMPAT_OK' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    // Branch 1: Web Preview (`provider === 'gemini'` with NO custom key entered) -> /api/gemini/generate FIRST
    setEnvGeminiApiKeyForTest('AIzaSyEnvFallbackKey123456');
    assert.equal(resolveDirectClientApiKey(), 'AIzaSyEnvFallbackKey123456');

    const resGemini = await callGeminiVisionAndChat({ prompt: 'ping' });
    assert.equal(resGemini.ok, true);
    assert.equal(resGemini.text, 'SERVER_GEMINI_OK');
    assert.deepEqual(calledUrls, ['/api/gemini/generate']);
    assert.equal(lastBody.model, 'gemini-3.5-flash-lite');
    assert.equal('apiKey' in lastBody, false);
    assert.equal(lastHeaders?.Authorization, undefined);

    // Branch 2: OpenRouter -> direct /chat/completions
    calledUrls = [];
    saveHisabAiConfig({
      provider: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'openrouter/free',
      apiKey: 'sk-or-v1-test-openrouter-key',
    });
    assert.equal(resolveDirectClientApiKey(), 'sk-or-v1-test-openrouter-key');
    const resOr = await routeDirectAiRequest({
      prompt: 'ping',
    });
    assert.equal(resOr.ok, true);
    assert.equal(resOr.text, 'DIRECT_COMPAT_OK');
    assert.deepEqual(calledUrls, ['https://openrouter.ai/api/v1/chat/completions']);

    // Branch 3: Capacitor Native APK with baked VITE_GEMINI_API_KEY (no localStorage key) -> direct Gemini REST
    calledUrls = [];
    saveHisabAiConfig({
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      apiKey: '',
    });
    setNativePlatformForTest(true);
    setEnvGeminiApiKeyForTest('  AIzaSyNativeBakedKey999  ');
    assert.equal(resolveDirectClientApiKey(), 'AIzaSyNativeBakedKey999');

    const resNative = await routeDirectAiRequest({ prompt: 'ping' });
    assert.equal(resNative.ok, true);
    assert.equal(resNative.text, 'DIRECT_REST_OK');
    assert.equal(resNative.modelUsed, 'gemini-3.5-flash-lite');
    assert.deepEqual(calledUrls, [
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=AIzaSyNativeBakedKey999',
    ]);
    assert.equal(getHonestAiStatusDisplay().connected, true);
    assert.match(getHonestAiStatusDisplay().badgeText, /^Active \(Google Gemini · gemini-3\.5-flash-lite\)/);

    // Branch 3b: Both localStorage key AND VITE_GEMINI_API_KEY missing -> exact error
    setEnvGeminiApiKeyForTest('');
    assert.equal(resolveDirectClientApiKey(), '');
    const resMissing = await routeDirectAiRequest({ prompt: 'ping' });
    assert.equal(resMissing.ok, false);
    assert.match(
      resMissing.error || '',
      /Direct Gemini fallback requires an API key in native runtime config/
    );

    // Branch 4: Web Preview where /api/gemini/generate returns 404 -> falls back to VITE_GEMINI_API_KEY direct REST
    setNativePlatformForTest(false);
    setEnvGeminiApiKeyForTest('AIzaSyFallbackAfter404');
    calledUrls = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calledUrls.push(url);
      if (url === '/api/gemini/generate') {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'FALLBACK_AFTER_404_OK' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const resFallback404 = await routeDirectAiRequest({ prompt: 'ping' });
    assert.equal(resFallback404.ok, true);
    assert.equal(resFallback404.text, 'FALLBACK_AFTER_404_OK');
    assert.deepEqual(calledUrls, [
      '/api/gemini/generate',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=AIzaSyFallbackAfter404',
    ]);

    // Branch 5: User pastes a custom key in Google Gemini tab -> Save & Test API hits direct :generateContent?key=... and shows Active
    calledUrls = [];
    const customTestRes = await testDirectAiConnection(
      {
        provider: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        model: 'gemini-3.5-flash-lite',
        apiKey: 'AQ.Ab8RN6UserCustomKey123',
      },
      'hi'
    );
    assert.equal(customTestRes.ok, true);
    assert.match(customTestRes.message, /Active \(Google Gemini · gemini-3\.5-flash-lite\)/);
    assert.deepEqual(calledUrls, [
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=AQ.Ab8RN6UserCustomKey123',
    ]);
    assert.equal(resolveDirectClientApiKey(), 'AQ.Ab8RN6UserCustomKey123');
    assert.match(getHonestAiStatusDisplay().badgeText, /^Active \(Google Gemini · gemini-3\.5-flash-lite\)/);
  } finally {
    globalThis.fetch = originalFetch;
    resetInMemoryAiCacheForTest();
  }
});



