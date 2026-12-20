import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBillingPeriodFromText,
  stripMonthFromItemName,
} from './billingPeriodParser';
import {
  parseLocalShopEntry,
  routeLayer1Local,
  sanitizeLayer2Transaction,
} from './fastBotRouter';
import { formatLocalYYYYMMDD } from './milkTracker';
import type { Wallet } from '../types';

const TEST_WALLETS: Wallet[] = [
  {
    id: 'w-cash',
    workspaceId: 'ws-personal',
    name: 'Cash',
    type: 'CASH',
    initialBalance: 5000,
    colorHex: '#10b981',
    iconName: 'Banknote',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: 1700000000000,
  },
];

const FIXED_NOW = new Date(2026, 11, 20, 10, 30, 0).getTime(); // 2026-12-20 local
const TODAY_YMD = formatLocalYYYYMMDD(new Date(FIXED_NOW));

test('1. "नवंबर महीने का दूध का बिल 57 लीटर 2280 रुपये" extracts pure दूध, 57 Ltr, ₹2280, billingPeriod नवंबर बिल', () => {
  const parsed = parseLocalShopEntry('नवंबर महीने का दूध का बिल 57 लीटर 2280 रुपये', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'दूध');
  assert.equal(parsed.quantity, 57);
  assert.equal(parsed.unit, 'Ltr');
  assert.equal(parsed.amount, 2280);
  assert.equal(parsed.billingPeriod, 'नवंबर बिल');

  const routed = routeLayer1Local({
    query: 'नवंबर महीने का दूध का बिल 57 लीटर 2280 रुपये',
    lang: 'hi',
    wallets: TEST_WALLETS,
    transactions: [],
    monthlyExpense: 0,
    monthlyIncome: 0,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now: FIXED_NOW,
  });
  assert.equal(routed.handled, true);
  assert.equal(routed.action?.type, 'ADD_ENTRY');
  assert.equal(routed.action?.payload?.itemName, 'दूध');
  assert.equal(routed.action?.payload?.billingPeriod, 'नवंबर बिल');
  assert.ok(routed.reply.includes('नवंबर बिल'));
});

test('2. "दूध नवंबर महीने का बिल 57 लीटर 2280 रुपये" extracts pure दूध and नवंबर बिल', () => {
  const parsed = parseLocalShopEntry('दूध नवंबर महीने का बिल 57 लीटर 2280 रुपये', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'दूध');
  assert.equal(parsed.quantity, 57);
  assert.equal(parsed.unit, 'Ltr');
  assert.equal(parsed.amount, 2280);
  assert.equal(parsed.billingPeriod, 'नवंबर बिल');
});

test('3. "दूध का बिल नवंबर महीने का 57 लीटर 2280 रुपये" extracts pure दूध and नवंबर बिल', () => {
  const parsed = parseLocalShopEntry('दूध का बिल नवंबर महीने का 57 लीटर 2280 रुपये', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'दूध');
  assert.equal(parsed.quantity, 57);
  assert.equal(parsed.unit, 'Ltr');
  assert.equal(parsed.amount, 2280);
  assert.equal(parsed.billingPeriod, 'नवंबर बिल');
});

test('4. "november ka dudh ka bill 2280" normalizes Hinglish dudh -> दूध with billingPeriod नवंबर बिल', () => {
  const parsed = parseLocalShopEntry('november ka dudh ka bill 2280', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'दूध');
  assert.equal(parsed.amount, 2280);
  assert.equal(parsed.billingPeriod, 'नवंबर बिल');
});

test('5. "नवंबर महीने का बिजली बिल 800 रुपये" extracts बिजली and नवंबर बिल', () => {
  const parsed = parseLocalShopEntry('नवंबर महीने का बिजली बिल 800 रुपये', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'बिजली');
  assert.equal(parsed.amount, 800);
  assert.equal(parsed.billingPeriod, 'नवंबर बिल');
});

test('6. "नवंबर महीने का किराया 5000 रुपये" extracts किराया and नवंबर माह (no बिल keyword)', () => {
  const parsed = parseLocalShopEntry('नवंबर महीने का किराया 5000 रुपये', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'किराया');
  assert.equal(parsed.amount, 5000);
  assert.equal(parsed.billingPeriod, 'नवंबर माह');
});

test('7. Empty-Item Guard: "नवंबर महीने का बिल 800 रुपये" keeps itemName बिल instead of failing', () => {
  const parsed = parseLocalShopEntry('नवंबर महीने का बिल 800 रुपये', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.itemName, 'बिल');
  assert.equal(parsed.amount, 800);
  assert.equal(parsed.billingPeriod, 'नवंबर बिल');
});

test('8. No-Month & Specific-Date Guards keep itemName untouched and billingPeriod undefined', () => {
  const noMonth = parseLocalShopEntry('दूध का बिल 2280 रुपये', 'hi');
  assert.equal(noMonth.status, 'valid');
  assert.equal(noMonth.itemName, 'दूध का बिल');
  assert.equal(noMonth.amount, 2280);
  assert.equal(noMonth.billingPeriod, undefined);

  const specificDate = extractBillingPeriodFromText('15 नवंबर को 500 रुपये आलू');
  assert.equal(specificDate.billingPeriod, undefined);
  assert.equal(specificDate.cleanedText, '15 नवंबर को 500 रुपये आलू');
});

test('9. Short-Month False-Positive Guard: "100 रुपये machhar mar dawai" never triggers मार्च', () => {
  const ext = extractBillingPeriodFromText('100 रुपये machhar mar dawai');
  assert.equal(ext.billingPeriod, undefined);

  const parsed = parseLocalShopEntry('100 रुपये machhar mar dawai', 'hi');
  assert.equal(parsed.status, 'valid');
  assert.equal(parsed.billingPeriod, undefined);

  // Hindi pronoun "मैं" must never trigger "मई"
  const maiPronoun = extractBillingPeriodFromText('मैं 50 रुपये चाय लाया');
  assert.equal(maiPronoun.billingPeriod, undefined);
});

test('10. Offline milk query and multi-item bill builder remain 100% unaffected', () => {
  const milkQuery = routeLayer1Local({
    query: 'दूध का बिल',
    lang: 'hi',
    wallets: TEST_WALLETS,
    transactions: [],
    monthlyExpense: 0,
    monthlyIncome: 0,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now: FIXED_NOW,
  });
  assert.equal(milkQuery.handled, true);
  assert.equal(milkQuery.action, undefined);
  assert.ok(milkQuery.reply.includes('दूध'));

  const billBuild = routeLayer1Local({
    query: 'बिल बनाओ 1 किलो शक्कर 45 और आधा किलो दूध 30',
    lang: 'hi',
    wallets: TEST_WALLETS,
    transactions: [],
    monthlyExpense: 0,
    monthlyIncome: 0,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now: FIXED_NOW,
  });
  assert.equal(billBuild.handled, true);
  assert.ok(billBuild.billCard);
  assert.equal(billBuild.billCard.items.length, 2);
  assert.equal(billBuild.billCard.grandTotal, 75);
});

test('11. Layer 2 Sanitizer rescues itemName, items[0].name, billingPeriod, and locks date to today', () => {
  const stripped = stripMonthFromItemName('दूध नवंबर', true);
  assert.equal(stripped.cleanedName, 'दूध');
  assert.equal(stripped.extractedPeriod, 'नवंबर बिल');

  const sanitized = sanitizeLayer2Transaction(
    {
      itemName: 'दूध नवंबर',
      items: [{ name: 'दूध नवंबर', quantity: 57, unit: 'Ltr', total: 2280 }],
      amount: 2280,
      date: '2026-11-30',
      paymentMode: 'CASH',
    },
    {
      activeSpaceId: 'ws-personal',
      rawQuery: 'नवंबर महीने का दूध का बिल 57 लीटर 2280',
      appLang: 'hi',
      now: FIXED_NOW,
    }
  );
  assert.ok(sanitized);
  assert.equal(sanitized.itemName, 'दूध');
  assert.equal(sanitized.billingPeriod, 'नवंबर बिल');
  assert.equal(sanitized.date, TODAY_YMD);
  assert.ok(sanitized.items && sanitized.items.length === 1);
  assert.equal(sanitized.items[0].name, 'दूध');
});
