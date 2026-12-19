import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseOcrBillText,
  savePendingBillScan,
  loadPendingBillScans,
  removePendingBillScan,
  PENDING_BILL_SCANS_KEY,
} from './offlineBillOcr';
import {
  parseLocalShopEntry,
  parseMultiItemEntries,
  routeLayer1Local,
  getOfflineGeneralChatReply,
  normalizeHindiNumbers,
} from './fastBotRouter';
import {
  formatOfflineVoiceError,
  OFFLINE_VOICE_PACK_GUIDANCE_HI,
  OFFLINE_VOICE_PACK_GUIDANCE_EN,
} from './voiceInput';
import type { Transaction, Wallet } from '../types';
import {
  getDefaultMilkTrackerData,
  formatLocalYYYYMMDD,
  type MilkTrackerData,
} from './milkTracker';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
  });
  return store;
}

const SAMPLE_WALLETS: Wallet[] = [
  {
    id: 'w-cash',
    workspaceId: 'ws-1',
    name: 'Cash',
    type: 'CASH',
    initialBalance: 1500,
    colorHex: '#059669',
    iconName: 'Banknote',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'w-upi',
    workspaceId: 'ws-1',
    name: 'Bank/UPI',
    type: 'UPI',
    initialBalance: 3500,
    colorHex: '#0d9488',
    iconName: 'Smartphone',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: 0,
    updatedAt: 0,
  },
];

const FIXED_NOW_DATE = new Date(2026, 11, 18, 12, 0, 0); // 2026-12-18 local noon
const FIXED_NOW_MS = FIXED_NOW_DATE.getTime();
const TODAY_STR = formatLocalYYYYMMDD(FIXED_NOW_DATE);

const SAMPLE_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-1',
    workspaceId: 'ws-1',
    amount: 220,
    type: 'EXPENSE',
    timestamp: FIXED_NOW_MS,
    walletId: 'w-cash',
    categoryId: 'c-groc',
    vendor: 'Atta',
    itemName: 'Atta',
    note: 'Atta 5kg',
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: FIXED_NOW_MS,
    updatedAt: FIXED_NOW_MS,
  },
  {
    id: 'tx-2',
    workspaceId: 'ws-1',
    amount: 80,
    type: 'EXPENSE',
    timestamp: FIXED_NOW_MS - 3600 * 1000,
    walletId: 'w-upi',
    categoryId: 'c-groc',
    vendor: 'Chai',
    itemName: 'Chai',
    note: 'Tea',
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: FIXED_NOW_MS - 3600 * 1000,
    updatedAt: FIXED_NOW_MS - 3600 * 1000,
  },
  {
    id: 'tx-3',
    workspaceId: 'ws-1',
    amount: 500,
    type: 'UDHAAR_GIVEN',
    timestamp: FIXED_NOW_MS - 86400 * 1000,
    walletId: 'w-cash',
    categoryId: 'c-udhaar',
    vendor: 'Ramesh',
    note: 'Ramesh ko diye',
    isSettled: false,
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: FIXED_NOW_MS - 86400 * 1000,
    updatedAt: FIXED_NOW_MS - 86400 * 1000,
  },
  {
    id: 'tx-4',
    workspaceId: 'ws-1',
    amount: 200,
    type: 'UDHAAR_TAKEN',
    timestamp: FIXED_NOW_MS - 86400 * 2000,
    walletId: 'w-cash',
    categoryId: 'c-udhaar',
    vendor: 'Suresh',
    note: 'Suresh se liye',
    isSettled: false,
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: FIXED_NOW_MS - 86400 * 2000,
    updatedAt: FIXED_NOW_MS - 86400 * 2000,
  },
];

function makeSampleMilkData(): MilkTrackerData {
  const base = getDefaultMilkTrackerData(FIXED_NOW_DATE);
  return {
    ...base,
    config: {
      ...base.config,
      enabled: true,
      unit: 'kg',
      defaultMorning: 0,
      defaultEvening: 0,
      startDate: TODAY_STR,
      rateHistory: [{ effectiveFrom: '2026-12-01', rate: 60 }],
    },
    overrides: {
      [TODAY_STR]: {
        morning: 1,
        evening: 1,
      },
    },
    payments: {},
  };
}

test('1. parseOcrBillText extracts vendor, items, and grand total from English & Hindi Devanagari receipts', () => {
  const englishReceipt = [
    'Sharma Kirana Store',
    'Date: 18/12/2026',
    'GSTIN: 08ABCDE1234F1Z5',
    'Mobile: 9876543210',
    'Atta 5 kg 220',
    'Sugar 2 kg 90',
    'Milk 1 Ltr 60',
    'Grand Total ₹370',
  ].join('\n');

  const enParsed = parseOcrBillText(englishReceipt);
  assert.equal(enParsed.vendor, 'Sharma Kirana Store');
  assert.equal(enParsed.items.length, 3);
  assert.equal(enParsed.totalAmount, 370);
  assert.equal(enParsed.confidence, 'high');
  assert.equal(enParsed.items[0].name, 'आटा');
  assert.equal(enParsed.items[0].quantity, 5);
  assert.equal(enParsed.items[0].unit, 'kg');
  assert.equal(enParsed.items[0].amount, 220);
  assert.equal(enParsed.items[1].name, 'शक्कर');
  assert.equal(enParsed.items[2].name, 'दूध');

  const hindiReceipt = [
    'गणेश जनरल स्टोर',
    'दिनांक: १८/१२/२०२६',
    'आटा 5 किलो ₹180',
    'चीनी 1 किलो ₹45',
    'चाय पत्ती 200 ग्राम ₹20',
    'कुल योग ₹२४५',
  ].join('\n');

  const hiParsed = parseOcrBillText(hindiReceipt);
  assert.equal(hiParsed.vendor, 'गणेश जनरल स्टोर');
  assert.equal(hiParsed.items.length, 3);
  assert.equal(hiParsed.totalAmount, 245);
  assert.equal(hiParsed.confidence, 'high');
});

test('2. Offline multi-item parsing extracts 2 items totaling ₹100', () => {
  const input = '2 किलो आलू 60 रुपये, 1 किलो प्याज 40 रुपये';
  const multi = parseMultiItemEntries(input);
  assert.equal(multi.isBillRequest, false);
  assert.equal(multi.items.length, 2);
  assert.equal(multi.grandTotal, 100);
  assert.equal(multi.items[0].name, 'आलू');
  assert.equal(multi.items[0].quantity, 2);
  assert.equal(multi.items[0].unit, 'kg');
  assert.equal(multi.items[0].amount, 60);
  assert.equal(multi.items[1].name, 'प्याज');
  assert.equal(multi.items[1].amount, 40);

  const routed = routeLayer1Local({
    query: input,
    lang: 'hi',
    wallets: SAMPLE_WALLETS,
    transactions: SAMPLE_TRANSACTIONS,
    monthlyExpense: 300,
    monthlyIncome: 5000,
    totalBalance: 5000,
    activeWorkspaceName: 'Home',
    now: FIXED_NOW_MS,
  });
  assert.equal(routed.handled, true);
  if (routed.handled) {
    assert.equal(routed.action?.type, 'ADD_BATCH_ENTRIES');
    assert.equal(routed.batchItems?.length, 2);
    assert.equal(routed.undoable, true);
    assert.match(routed.reply, /100/);
  }
});

test('3. Offline bill builder ("बिल बनाओ ...") returns itemized bill card totaling ₹75', () => {
  const input = 'बिल बनाओ 1 किलो शक्कर 45 और आधा किलो दूध 30';
  const multi = parseMultiItemEntries(input);
  assert.equal(multi.isBillRequest, true);
  assert.equal(multi.items.length, 2);
  assert.equal(multi.grandTotal, 75);

  const routed = routeLayer1Local({
    query: input,
    lang: 'hi',
    wallets: SAMPLE_WALLETS,
    transactions: SAMPLE_TRANSACTIONS,
    monthlyExpense: 300,
    monthlyIncome: 5000,
    totalBalance: 5000,
    activeWorkspaceName: 'Shop',
    now: FIXED_NOW_MS,
  });
  assert.equal(routed.handled, true);
  if (routed.handled) {
    assert.ok(routed.billCard, 'Expected billCard for बिल बनाओ request');
    assert.equal(routed.billCard?.items.length, 2);
    assert.equal(routed.billCard?.grandTotal, 75);
    assert.equal(routed.action, undefined, 'Bill builder should wait for 1-tap Save All');
  }
});

test('4. Offline queries (balance, today, milk bill, udhaar, person udhaar, recent) compute locally without Gemini', () => {
  const milkData = makeSampleMilkData();
  const baseInput = {
    lang: 'hi' as const,
    wallets: SAMPLE_WALLETS,
    transactions: SAMPLE_TRANSACTIONS,
    monthlyExpense: 300,
    monthlyIncome: 5000,
    totalBalance: 5000,
    activeWorkspaceName: 'Home',
    milkData,
    now: FIXED_NOW_MS,
  };

  const bal = routeLayer1Local({ ...baseInput, query: 'बैलेंस बताओ' });
  assert.equal(bal.handled, true);
  if (bal.handled) assert.match(bal.reply, /5,000/);

  const balPhonetic = routeLayer1Local({ ...baseInput, query: 'बेलेंस बताओ' });
  assert.equal(balPhonetic.handled, true);
  if (balPhonetic.handled) assert.match(balPhonetic.reply, /5,000/);

  const today = routeLayer1Local({ ...baseInput, query: 'आज का खर्च' });
  assert.equal(today.handled, true);
  if (today.handled) {
    assert.match(today.reply, /300/);
    assert.match(today.reply, /2/);
  }

  const milk = routeLayer1Local({ ...baseInput, query: 'दूध का बिल' });
  assert.equal(milk.handled, true);
  if (milk.handled) {
    assert.match(milk.reply, /2 kg/);
    assert.match(milk.reply, /120/);
  }

  const udhaar = routeLayer1Local({ ...baseInput, query: 'उधार बताओ' });
  assert.equal(udhaar.handled, true);
  if (udhaar.handled) {
    assert.match(udhaar.reply, /500/);
    assert.match(udhaar.reply, /200/);
  }

  const rameshUdhaar = routeLayer1Local({ ...baseInput, query: 'Ramesh का उधार' });
  assert.equal(rameshUdhaar.handled, true);
  if (rameshUdhaar.handled) {
    assert.match(rameshUdhaar.reply, /500/);
  }

  const recent = routeLayer1Local({ ...baseInput, query: 'आखिरी एंट्री' });
  assert.equal(recent.handled, true);
  if (recent.handled) {
    assert.match(recent.reply, /Atta/);
    assert.match(recent.reply, /Chai/);
  }

  // Non-parseable general query returns clean offline message
  const offlineMsg = getOfflineGeneralChatReply('hi');
  assert.match(offlineMsg, /ऑफलाइन मोड/);
  assert.match(offlineMsg, /ML Kit/);
});

test('5. Offline Marwari phonetic fixes parse cleanly without corrupting unrelated words', () => {
  const dhadi = parseLocalShopEntry('1 दड़ी गेहूं 150 रुपये');
  assert.equal(dhadi.status, 'valid');
  assert.equal(dhadi.quantity, 5);
  assert.equal(dhadi.unit, 'kg');
  assert.equal(dhadi.amount, 150);
  assert.equal(dhadi.itemName, 'गेहूं');

  const aado = parseLocalShopEntry('आदो किलो शक्कर 25 रुपये');
  assert.equal(aado.status, 'valid');
  assert.equal(aado.quantity, 0.5);
  assert.equal(aado.unit, 'kg');
  assert.equal(aado.amount, 25);
  assert.equal(aado.itemName, 'शक्कर');

  // Must NOT corrupt unrelated words containing दड़ी without a preceding count
  assert.equal(normalizeHindiNumbers('मेरी दड़ी कहानी'), 'मेरी दड़ी कहानी');
});

test('6. Offline pending bill scan queue persists & offline voice guidance activates when offline', () => {
  const store = installMockLocalStorage();
  const saved = savePendingBillScan({
    dataUrl: 'data:image/jpeg;base64,AAA',
    base64Data: 'AAA',
    mimeType: 'image/jpeg',
    receiptPath: 'receipts/offline_1.jpg',
    note: 'Handwritten bill',
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.count, 1);
  assert.ok(store.get(PENDING_BILL_SCANS_KEY));
  assert.equal(loadPendingBillScans().length, 1);

  const afterRemove = removePendingBillScan(saved.scan!.id);
  assert.equal(afterRemove.length, 0);

  const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    });
    assert.equal(formatOfflineVoiceError('network error', 'hi-IN'), OFFLINE_VOICE_PACK_GUIDANCE_HI);
    assert.equal(formatOfflineVoiceError('error code 2', 'en-IN'), OFFLINE_VOICE_PACK_GUIDANCE_EN);
  } finally {
    if (origDescriptor) {
      Object.defineProperty(globalThis, 'navigator', origDescriptor);
    }
  }
});
