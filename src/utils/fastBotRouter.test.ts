import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAST_BOT_SYSTEM_PROMPT,
  routeLayer1Local,
  parseLocalShopEntry,
  extractMarwariWeight,
  evaluateLocalShopMath,
  stripCmdTagForDisplay,
  parseCmdEndTag,
  buildCompactFastAiContext,
  findTargetTransactionsForCommand,
} from './fastBotRouter';
import {
  getBotProfile,
  saveBotProfile,
  resetBotProfileForTest,
  getBotAutoSpeak,
  saveBotAutoSpeak,
  HISAB_BOT_PROFILE_KEY,
} from './botProfile';
import {
  DEFAULT_VISIBLE_FEATURES,
  getVisibleFeatures,
  saveVisibleFeatures,
  resetVisibleFeaturesForTest,
  HISAB_VISIBLE_FEATURES_KEY,
} from './visibleFeatures';
import {
  cleanTextForSpeech,
  sanitizeTextForSpeech,
  detectSpeechLang,
  selectBestVoiceForLang,
  getSelectableBotVoices,
  saveBotVoice,
  getSavedBotVoice,
  speakBotReply,
  setVoicesForTest,
  resetBotSpeechForTest,
  HISAB_BOT_VOICE_KEY,
} from './botSpeech';
import { Transaction, Wallet, Workspace } from '../types';

const now = new Date('2026-12-16T10:00:00').getTime();

const mockWallets: Wallet[] = [
  {
    id: 'w-cash',
    workspaceId: 'ws-personal',
    name: 'Cash',
    type: 'CASH',
    initialBalance: 1200,
    colorHex: '#10B981',
    iconName: 'Banknote',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'w-upi',
    workspaceId: 'ws-personal',
    name: 'UPI',
    type: 'UPI',
    initialBalance: 3800,
    colorHex: '#8B5CF6',
    iconName: 'Smartphone',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  },
];

const mockWorkspaces: Workspace[] = [
  {
    id: 'ws-personal',
    name: 'Personal',
    type: 'PERSONAL',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'ws-shop',
    name: 'Dukan',
    type: 'BUSINESS',
    currencyCode: 'INR',
    currencySymbol: '₹',
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  },
];

const mockTxs: Transaction[] = Array.from({ length: 12 }, (_, idx) => ({
  id: `tx-${idx + 1}`,
  workspaceId: 'ws-personal',
  amount: (idx + 1) * 100,
  type: idx === 0 ? 'UDHAAR_GIVEN' : idx === 1 ? 'UDHAAR_TAKEN' : 'EXPENSE',
  timestamp: idx === 2 ? now : now - (idx + 1) * 86_400_000,
  walletId: 'w-cash',
  categoryId: 'c-general',
  vendor: idx === 0 ? 'Ramesh' : idx === 1 ? 'Suresh' : `Item ${idx + 1}`,
  itemName: idx >= 2 ? `Item ${idx + 1}` : undefined,
  isVoiceLogged: false,
  isSmsParsed: false,
  isSettled: false,
  createdAt: now,
  updatedAt: now,
}));

test('Layer 1 instant navigation routes screen commands in 0ms', () => {
  const cases: Array<[string, string]> = [
    ['उधार', 'udhaar'],
    ['settings', 'settings'],
    ['कैलेंडर', 'calendar'],
    ['लेजर', 'transactions'],
    ['summary', 'summary'],
    ['होम', 'dashboard'],
  ];

  for (const [query, expectedTab] of cases) {
    const res = routeLayer1Local({
      query,
      lang: 'hi',
      wallets: mockWallets,
      transactions: mockTxs,
      monthlyExpense: 2500,
      monthlyIncome: 10000,
      totalBalance: 5000,
      activeWorkspaceName: 'Personal',
      now,
    });
    assert.equal(res.handled, true, `Failed on ${query}`);
    assert.equal(res.action?.type, 'NAVIGATE');
    assert.equal(res.action?.payload?.tab, expectedTab);
  }

  const scanRes = routeLayer1Local({
    query: 'बिल स्कैन करो',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(scanRes.handled, true);
  assert.equal(scanRes.action?.type, 'OPEN_SCANNER');
});

test('Layer 1 instant balance & totals queries compute exact ₹ amounts', () => {
  const bal = routeLayer1Local({
    query: 'बैलेंस बताओ',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(bal.handled, true);
  assert.match(bal.reply, /5,000/);
  assert.match(bal.reply, /1,200/);
  assert.match(bal.reply, /3,800/);

  const today = routeLayer1Local({
    query: 'आज का खर्च',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(today.handled, true);
  assert.match(today.reply, /300/);

  const month = routeLayer1Local({
    query: 'इस महीने',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(month.handled, true);
  assert.match(month.reply, /2,500/);
  assert.match(month.reply, /10,000/);

  const udhaar = routeLayer1Local({
    query: 'उधार कितना',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(udhaar.handled, true);
  assert.match(udhaar.reply, /100/);
  assert.match(udhaar.reply, /200/);
});

test('Layer 1 instant simple entry logs Cash & UPI directly and falls back on complex queries', () => {
  const cashEntry = routeLayer1Local({
    query: '150 दूध कैश',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(cashEntry.handled, true);
  assert.equal(cashEntry.reply, '✅ ₹150 दूध (Cash) जुड़ गया');
  assert.equal(cashEntry.undoable, true);
  assert.equal(cashEntry.action?.type, 'ADD_ENTRY');
  assert.equal(cashEntry.action?.payload?.paymentMode, 'CASH');

  const upiEntry = routeLayer1Local({
    query: '50 chai upi',
    lang: 'en',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(upiEntry.handled, true);
  assert.equal(upiEntry.reply, '✅ ₹50 chai (UPI) जुड़ गया');
  assert.equal(upiEntry.action?.payload?.paymentMode, 'UPI');

  // Complex analytical & settlement queries must pass through to Layer 2 (handled: false)
  const complex = routeLayer1Local({
    query: 'पिछले हफ्ते से ज्यादा खर्च क्यों हुआ?',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(complex.handled, false);

  const settleQuery = routeLayer1Local({
    query: 'Ramesh ka udhaar settle karo',
    lang: 'en',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(settleQuery.handled, false);
});

test('parseLocalShopEntry and routeLayer1Local prevent saving "8 ग्राम" as ₹8 and compute qty/rate entries accurately', () => {
  // 1. Incomplete unit-only input -> NEVER saves -₹8
  const incompleteGram = parseLocalShopEntry('8 ग्राम');
  assert.equal(incompleteGram.status, 'incomplete');
  assert.match(incompleteGram.missingReason || '', /8 gm/);

  const routeIncomplete = routeLayer1Local({
    query: '8 ग्राम',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(routeIncomplete.handled, true);
  assert.equal(routeIncomplete.action, undefined);
  assert.match(routeIncomplete.reply, /कीमत नहीं मिली/);

  // 2. "10 किलो आलू 500" -> qty=10 kg, amount=500, rate=50
  const potato = parseLocalShopEntry('10 किलो आलू 500');
  assert.equal(potato.status, 'valid');
  assert.equal(potato.itemName, 'आलू');
  assert.equal(potato.quantity, 10);
  assert.equal(potato.unit, 'kg');
  assert.equal(potato.amount, 500);
  assert.equal(potato.rate, 50);

  const routePotato = routeLayer1Local({
    query: '10 किलो आलू 500',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(routePotato.handled, true);
  assert.equal(routePotato.action?.type, 'ADD_ENTRY');
  assert.equal(routePotato.action?.payload?.amount, 500);
  assert.equal(routePotato.action?.payload?.quantity, 10);
  assert.equal(routePotato.action?.payload?.unit, 'kg');
  assert.equal(routePotato.action?.payload?.rate, 50);

  // 3. "100 ग्राम टमाटर ₹80 किलो" -> qty=100 gm, rate=80/kg, amount=₹8
  const tomato = parseLocalShopEntry('100 ग्राम टमाटर ₹80 किलो');
  assert.equal(tomato.status, 'valid');
  assert.equal(tomato.itemName, 'टमाटर');
  assert.equal(tomato.quantity, 100);
  assert.equal(tomato.unit, 'gm');
  assert.equal(tomato.rate, 80);
  assert.equal(tomato.amount, 8);

  const routeTomato = routeLayer1Local({
    query: '100 ग्राम टमाटर ₹80 किलो',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(routeTomato.handled, true);
  assert.equal(routeTomato.action?.type, 'ADD_ENTRY');
  assert.equal(routeTomato.action?.payload?.amount, 8);
  assert.equal(routeTomato.action?.payload?.quantity, 100);
  assert.equal(routeTomato.action?.payload?.unit, 'gm');
  assert.equal(routeTomato.action?.payload?.rate, 80);

  // 4. Amount without item name -> incomplete
  const noItem = parseLocalShopEntry('₹100');
  assert.equal(noItem.status, 'incomplete');
  assert.match(noItem.missingReason || '', /सामान का नाम नहीं मिला/);

  // 5. Complete Hindi Fraction & Colloquial Quantity cases
  // आधा पाव (125 gm)
  const aadhaPavIncomplete = parseLocalShopEntry('आधा पाव');
  assert.equal(aadhaPavIncomplete.status, 'incomplete');
  assert.match(aadhaPavIncomplete.missingReason || '', /125 gm/);

  const routeAadhaPavIncomplete = routeLayer1Local({
    query: 'आधा पाव',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(routeAadhaPavIncomplete.handled, true);
  assert.equal(routeAadhaPavIncomplete.action, undefined);

  const aadhaPavValid = parseLocalShopEntry('आधा पाव अदरक 25');
  assert.equal(aadhaPavValid.status, 'valid');
  assert.equal(aadhaPavValid.quantity, 125);
  assert.equal(aadhaPavValid.unit, 'gm');
  assert.equal(aadhaPavValid.amount, 25);
  assert.equal(aadhaPavValid.itemName, 'अदरक');

  // पाव / पाव भर / पाव किलो (250 gm)
  const pavBhar = parseLocalShopEntry('पाव भर मटर 30');
  assert.equal(pavBhar.status, 'valid');
  assert.equal(pavBhar.quantity, 250);
  assert.equal(pavBhar.unit, 'gm');
  assert.equal(pavBhar.amount, 30);

  const pavKilo = parseLocalShopEntry('पाव किलो मिर्च 20');
  assert.equal(pavKilo.status, 'valid');
  assert.equal(pavKilo.quantity, 250);
  assert.equal(pavKilo.unit, 'gm');
  assert.equal(pavKilo.amount, 20);

  // <N> पाव -> दो पाव (500 gm), तीन पाव (750 gm), चार पाव (1 kg)
  const doPav = parseLocalShopEntry('दो पाव प्याज 30');
  assert.equal(doPav.status, 'valid');
  assert.equal(doPav.quantity, 500);
  assert.equal(doPav.unit, 'gm');
  assert.equal(doPav.amount, 30);

  const teenPav = parseLocalShopEntry('तीन पाव गोभी 45');
  assert.equal(teenPav.status, 'valid');
  assert.equal(teenPav.quantity, 750);
  assert.equal(teenPav.unit, 'gm');
  assert.equal(teenPav.amount, 45);

  const charPav = parseLocalShopEntry('चार पाव टमाटर 60');
  assert.equal(charPav.status, 'valid');
  assert.equal(charPav.quantity, 1);
  assert.equal(charPav.unit, 'kg');
  assert.equal(charPav.amount, 60);

  // साढ़े / सवा / पौने / डेढ़ / ढाई
  const sadheTeen = parseLocalShopEntry('साढ़े तीन किलो आलू 140');
  assert.equal(sadheTeen.status, 'valid');
  assert.equal(sadheTeen.quantity, 3.5);
  assert.equal(sadheTeen.unit, 'kg');
  assert.equal(sadheTeen.amount, 140);
  assert.equal(sadheTeen.rate, 40);

  const sawaDo = parseLocalShopEntry('सवा दो किलो चीनी 90');
  assert.equal(sawaDo.status, 'valid');
  assert.equal(sawaDo.quantity, 2.25);
  assert.equal(sawaDo.unit, 'kg');
  assert.equal(sawaDo.amount, 90);
  assert.equal(sawaDo.rate, 40);

  const pauneDo = parseLocalShopEntry('पौने दो किलो चावल 140');
  assert.equal(pauneDo.status, 'valid');
  assert.equal(pauneDo.quantity, 1.75);
  assert.equal(pauneDo.unit, 'kg');
  assert.equal(pauneDo.amount, 140);
  assert.equal(pauneDo.rate, 80);

  const dedhLtr = parseLocalShopEntry('डेढ़ लीटर दूध 90');
  assert.equal(dedhLtr.status, 'valid');
  assert.equal(dedhLtr.quantity, 1.5);
  assert.equal(dedhLtr.unit, 'Ltr');
  assert.equal(dedhLtr.amount, 90);

  const dhaiKg = parseLocalShopEntry('ढाई किलो आटा 100');
  assert.equal(dhaiKg.status, 'valid');
  assert.equal(dhaiKg.quantity, 2.5);
  assert.equal(dhaiKg.unit, 'kg');
  assert.equal(dhaiKg.amount, 100);

  // Implicit per-unit rate without ₹ sign ("100 ग्राम टमाटर 80 किलो")
  const implicitTomato = parseLocalShopEntry('100 ग्राम टमाटर 80 किलो');
  assert.equal(implicitTomato.status, 'valid');
  assert.equal(implicitTomato.itemName, 'टमाटर');
  assert.equal(implicitTomato.quantity, 100);
  assert.equal(implicitTomato.unit, 'gm');
  assert.equal(implicitTomato.rate, 80);
  assert.equal(implicitTomato.amount, 8);
});

test('extractMarwariWeight & evaluateLocalShopMath handle all Paav fractions, exactGrams, and 0ms arithmetic', () => {
  // 1. All 15 longest-first Marwari Paav weights
  const cases: Array<[string, number, string, number, string]> = [
    ['पौने चार पाव', 938, 'gm', 0.9375, 'पौने चार पाव'],
    ['साढ़े तीन पाव', 875, 'gm', 0.875, 'साढ़े तीन पाव'],
    ['सवा तीन पाव', 813, 'gm', 0.8125, 'सवा तीन पाव'],
    ['पौने तीन पाव', 688, 'gm', 0.6875, 'पौने तीन पाव'],
    ['ढाई पाव', 625, 'gm', 0.625, 'ढाई पाव'],
    ['सवा आधा किलो', 625, 'gm', 0.625, 'ढाई पाव'],
    ['सवा दो पाव', 563, 'gm', 0.5625, 'सवा दो पाव'],
    ['पौने दो पाव', 438, 'gm', 0.4375, 'पौने दो पाव'],
    ['डेढ़ पाव', 375, 'gm', 0.375, 'डेढ़ पाव'],
    ['सवा पाव', 313, 'gm', 0.3125, 'सवा पाव'],
    ['आधा पाव', 125, 'gm', 0.125, 'आधा पाव'],
    ['चार पाव', 1, 'kg', 1, 'एक किलो'],
    ['तीन पाव', 750, 'gm', 0.75, 'तीन पाव'],
    ['दो पाव', 500, 'gm', 0.5, 'आधा किलो'],
    ['एक पाव', 250, 'gm', 0.25, '1 पाव'],
    ['पाव भर', 250, 'gm', 0.25, '1 पाव'],
  ];

  for (const [phrase, expectedDisp, expectedUnit, expectedKg, expectedLabel] of cases) {
    const wt = extractMarwariWeight(` ${phrase} टमाटर `);
    assert.equal(wt.found, true, `Should match ${phrase}`);
    assert.equal(wt.displayQty, expectedDisp, `Display qty mismatch for ${phrase}`);
    assert.equal(wt.unit, expectedUnit, `Unit mismatch for ${phrase}`);
    assert.equal(wt.exactKg, expectedKg, `Exact kg mismatch for ${phrase}`);
    assert.equal(wt.label, expectedLabel, `Label mismatch for ${phrase}`);
  }

  // "पाव भाजी" must NOT be treated as 250 gm weight
  const pavBhaji = parseLocalShopEntry('पाव भाजी 120');
  assert.equal(pavBhaji.status, 'valid');
  assert.equal(pavBhaji.itemName, 'पाव भाजी');
  assert.equal(pavBhaji.amount, 120);
  assert.equal(pavBhaji.unit, 'Pcs');

  // 2. Exact math uses 312.5 gm (0.3125 kg) NOT rounded 313 gm -> 80 * 0.3125 = ₹25 exact!
  const sawaPavTomato = parseLocalShopEntry('सवा पाव टमाटर 80 रुपये किलो');
  assert.equal(sawaPavTomato.status, 'valid');
  assert.equal(sawaPavTomato.itemName, 'टमाटर');
  assert.equal(sawaPavTomato.quantity, 313);
  assert.equal(sawaPavTomato.exactGrams, 312.5);
  assert.equal(sawaPavTomato.unit, 'gm');
  assert.equal(sawaPavTomato.rate, 80);
  assert.equal(sawaPavTomato.amount, 25);

  const pauneDoPavTomato = parseLocalShopEntry('पौने दो पाव टमाटर 80 रुपये किलो');
  assert.equal(pauneDoPavTomato.status, 'valid');
  assert.equal(pauneDoPavTomato.quantity, 438);
  assert.equal(pauneDoPavTomato.exactGrams, 437.5);
  assert.equal(pauneDoPavTomato.amount, 35);

  // Incomplete pure Hindi phrase without digits ("सवा पाव") NEVER saves an entry
  const sawaPavRoute = routeLayer1Local({
    query: 'सवा पाव',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(sawaPavRoute.handled, true);
  assert.equal(sawaPavRoute.action, undefined);
  assert.match(sawaPavRoute.reply, /कीमत नहीं मिली/);

  // 3. Zero-error arithmetic & Weight×Rate calculator in 0ms
  assert.equal(evaluateLocalShopMath('250 + 375 - 120'), '🧮 250 + 375 - 120 = 505');
  assert.equal(evaluateLocalShopMath('45 गुना 8'), '🧮 45 × 8 = 360');
  assert.equal(evaluateLocalShopMath('500 भाग 4'), '🧮 500 ÷ 4 = 125');
  assert.equal(evaluateLocalShopMath('२५० + १२५'), '🧮 250 + 125 = 375');

  const rateQuestion = evaluateLocalShopMath('सवा पाव 80 रुपये किलो कितना होगा?');
  assert.equal(rateQuestion, '🧮 सवा पाव (~313 gm) × ₹80/kg = ₹25 (सटीक: ₹25.00)');

  const pauneCharQuestion = evaluateLocalShopMath('पौने चार पाव 80 रुपये किलो कितना होगा?');
  assert.equal(pauneCharQuestion, '🧮 पौने चार पाव (~938 gm) × ₹80/kg = ₹75 (सटीक: ₹75.00)');

  // Route Layer 1 executes arithmetic & rate questions in 0ms without saving an entry
  const routedMath = routeLayer1Local({
    query: 'सवा पाव 80 रुपये किलो कितना होगा?',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(routedMath.handled, true);
  assert.equal(routedMath.action, undefined);
  assert.match(routedMath.reply, /= ₹25/);

  // Shop entry with 'रुपये' saves as ADD_ENTRY instead of triggering rate calculator
  const routedSawaPavEntry = routeLayer1Local({
    query: 'सवा पाव टमाटर 80 रुपये किलो',
    lang: 'hi',
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyExpense: 2500,
    monthlyIncome: 10000,
    totalBalance: 5000,
    activeWorkspaceName: 'Personal',
    now,
  });
  assert.equal(routedSawaPavEntry.handled, true);
  assert.equal(routedSawaPavEntry.action?.type, 'ADD_ENTRY');
  assert.equal(routedSawaPavEntry.action?.payload?.amount, 25);
  assert.equal(routedSawaPavEntry.action?.payload?.quantity, 313);
  assert.equal(routedSawaPavEntry.action?.payload?.unit, 'gm');
  assert.equal(routedSawaPavEntry.action?.payload?.itemName, 'टमाटर');
});

test('Layer 2 system prompt is <120 words and compact context limits to last 8 transactions', () => {
  const wordCount = FAST_BOT_SYSTEM_PROMPT.trim().split(/\s+/).length;
  assert.ok(wordCount < 120, `System prompt word count was ${wordCount}`);

  const ctx = buildCompactFastAiContext({
    workspaceName: 'Personal',
    workspaces: mockWorkspaces,
    wallets: mockWallets,
    transactions: mockTxs,
    monthlyIncome: 10000,
    monthlyExpense: 2500,
  });
  assert.match(ctx, /Cash=₹1200/);
  assert.match(ctx, /Bank\/UPI=₹3800/);
  assert.match(ctx, /tx-8\|/);
  assert.doesNotMatch(ctx, /tx-9\|/);
});

test('stripCmdTagForDisplay & parseCmdEndTag cleanly hide streaming tags and parse actions', () => {
  assert.equal(stripCmdTagForDisplay('रमेश का उधार दर्ज किया [[CMD:{"type'), 'रमेश का उधार दर्ज किया');
  assert.equal(stripCmdTagForDisplay('हो गया [[C'), 'हो गया');

  const parsed = parseCmdEndTag(
    'रमेश को ₹500 उधार जोड़ा।\n[[CMD:{"type":"ADD_UDHAAR","payload":{"txType":"UDHAAR_GIVEN","amount":500,"personName":"Ramesh","paymentMode":"CASH"}}]]'
  );
  assert.equal(parsed.visibleText, 'रमेश को ₹500 उधार जोड़ा।');
  assert.equal(parsed.command?.type, 'ADD_UDHAAR');
  assert.equal(parsed.command?.payload?.personName, 'Ramesh');

  const targets = findTargetTransactionsForCommand(
    { type: 'SETTLE_UDHAAR', payload: { personName: 'ramesh' } },
    mockTxs
  );
  assert.equal(targets.length, 1);
  assert.equal(targets[0].id, 'tx-1');
});

test('streamFastHisabAi streams SSE from server /api/gemini/stream on Web Preview and falls back to direct Gemini SSE on Capacitor Native APK', async () => {
  const { streamFastHisabAi } = await import('./geminiClient');
  const {
    saveHisabAiConfig,
    setNativePlatformForTest,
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

  saveHisabAiConfig({
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
  });

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedBody: Record<string, unknown> = {};

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body || '{}'));

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        if (capturedUrl.includes('streamGenerateContent')) {
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"APK SSE OK"}]}}]}\n\n'
            )
          );
        } else {
          controller.enqueue(
            encoder.encode(
              'data: {"text":"रमेश को ₹500 ","modelUsed":"gemini-4-hydrogen"}\n\n'
            )
          );
          controller.enqueue(
            encoder.encode(
              'data: {"text":"उधार जुड़ा। [[CMD:{\\"type\\":\\"ADD_UDHAAR\\",\\"payload\\":{\\"amount\\":500,\\"personName\\":\\"Ramesh\\"}}]","modelUsed":"gemini-4-hydrogen"}\n\n'
            )
          );
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  }) as typeof fetch;

  const observedVisibleChunks: string[] = [];
  try {
    const res = await streamFastHisabAi({
      systemPrompt: FAST_BOT_SYSTEM_PROMPT,
      contextText: 'Space:Personal',
      userMessage: 'Ramesh ko 500 udhaar likho',
      history: [{ role: 'user', text: 'hi' }, { role: 'model', text: 'hello' }],
      onChunk: (visible) => observedVisibleChunks.push(visible),
    });

    assert.equal(res.ok, true);
    assert.equal(capturedUrl, '/api/gemini/stream');
    assert.equal(capturedBody.model, 'gemini-4-hydrogen');
    assert.equal(capturedBody.temperature, 0.2);
    assert.equal(capturedBody.maxOutputTokens, 180);
    assert.ok(observedVisibleChunks.length >= 2);
    assert.ok(observedVisibleChunks.every((v) => !v.includes('[[CMD:')));

    // Native APK SSE fallback
    setNativePlatformForTest(true);
    const nativeRes = await streamFastHisabAi({
      systemPrompt: FAST_BOT_SYSTEM_PROMPT,
      contextText: 'Space:Personal',
      userMessage: 'Balance?',
      configOverride: { apiKey: 'test-native-sse-token' },
    });
    assert.equal(nativeRes.ok, true);
    assert.equal(nativeRes.text, 'APK SSE OK');
    assert.equal(nativeRes.modelUsed, 'gemini-3.5-flash-lite');
    assert.match(capturedUrl, /gemini-3\.5-flash-lite:streamGenerateContent\?alt=sse/);
  } finally {
    globalThis.fetch = originalFetch;
    resetInMemoryAiCacheForTest();
  }
});


test('botProfile stores robot face traits, colorTheme, name, position bounds, and autospeak default', () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };
  resetBotProfileForTest();

  const def = getBotProfile();
  assert.equal(def.name, 'Hisab AI');
  assert.equal(def.headShape, 'round');
  assert.equal(def.eyeStyle, 'dots');
  assert.equal(def.mouthStyle, 'eq');
  assert.equal(def.accessory, 'single');
  assert.equal(def.colorTheme, 'emerald');
  assert.equal(def.iconId, 'spark');
  assert.equal(def.accentColor, 'emerald');

  const updated = saveBotProfile({
    name: 'Munim Ji',
    headShape: 'hex',
    eyeStyle: 'visor',
    mouthStyle: 'wave',
    accessory: 'headset',
    colorTheme: 'indigo',
    iconId: 'munim',
    accentColor: 'indigo',
  });
  assert.equal(updated.name, 'Munim Ji');
  assert.equal(updated.headShape, 'hex');
  assert.equal(updated.eyeStyle, 'visor');
  assert.equal(updated.mouthStyle, 'wave');
  assert.equal(updated.accessory, 'headset');
  assert.equal(updated.colorTheme, 'indigo');
  assert.ok(store.get(HISAB_BOT_PROFILE_KEY)?.includes('Munim Ji'));

  resetBotProfileForTest();
  const reloaded = getBotProfile();
  assert.equal(reloaded.name, 'Munim Ji');
  assert.equal(reloaded.headShape, 'hex');
  assert.equal(reloaded.accessory, 'headset');

  // Auto-speak defaults to true and persists false when muted
  assert.equal(getBotAutoSpeak(), true);
  saveBotAutoSpeak(false);
  resetBotProfileForTest();
  assert.equal(getBotAutoSpeak(), false);
});

test('visibleFeatures defaults to minimal Home layout and persists toggles in hisab_visible_features', () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };
  resetVisibleFeaturesForTest();

  const def = getVisibleFeatures();
  assert.deepEqual(def, DEFAULT_VISIBLE_FEATURES);
  assert.equal(def.spaces, false);
  assert.equal(def.walletsSplit, false);
  assert.equal(def.bankSms, false);
  assert.equal(def.monthlyBudget, false);
  assert.equal(def.calendar, false);
  assert.equal(def.recurring, false);
  assert.equal(def.udhaarTab, true);

  const toggled = saveVisibleFeatures({ walletsSplit: true, monthlyBudget: true });
  assert.equal(toggled.walletsSplit, true);
  assert.equal(toggled.monthlyBudget, true);
  assert.equal(toggled.spaces, false);
  assert.ok(store.get(HISAB_VISIBLE_FEATURES_KEY)?.includes('"walletsSplit":true'));

  resetVisibleFeaturesForTest();
  const reloaded = getVisibleFeatures();
  assert.equal(reloaded.walletsSplit, true);
  assert.equal(reloaded.monthlyBudget, true);
});

test('cleanTextForSpeech normalizes Hindi & English TTS text, detects Devanagari vs Latin, and picks best hi-IN/en-IN voice with rate 0.94', () => {
  // 1. Hindi normalization: ₹ / Rs., markdown, brackets, slashes, emojis, [[CMD:...]], and mixed loanwords
  const dirtyHi =
    '✅ **₹150** दूध (`Cash`/`UPI`) जुड़ गया! Rs. 500 Balance, 2kg, 500gm, 1Ltr, 3Pcs Bill Record Entry Scan Udhaar [[CMD:{"type":"ADD_ENTRY"}]]';
  const cleanHi = cleanTextForSpeech(dirtyHi);
  assert.equal(sanitizeTextForSpeech(dirtyHi), cleanHi);
  assert.doesNotMatch(cleanHi, /\[|\]|\(|\)|\*|`|₹|✅|CMD|\//);
  assert.match(cleanHi, /150 रुपये/);
  assert.match(cleanHi, /500 रुपये/);
  assert.match(cleanHi, /कैश या यू पी आई/);
  assert.match(cleanHi, /2 किलो/);
  assert.match(cleanHi, /500 ग्राम/);
  assert.match(cleanHi, /1 लीटर/);
  assert.match(cleanHi, /3 पीस/);
  assert.match(cleanHi, /बैलेंस/);
  assert.match(cleanHi, /बिल/);
  assert.match(cleanHi, /रिकॉर्ड/);
  assert.match(cleanHi, /एंट्री/);
  assert.match(cleanHi, /स्कैन/);
  assert.match(cleanHi, /उधार/);

  // 2. English normalization: ₹500 / Rs. 500 -> rupees without Devanagari mixing
  const cleanEn = cleanTextForSpeech('Your Balance is ₹1,200 (Cash/UPI) and Rs. 500 Udhaar.');
  assert.equal(cleanEn, 'Your Balance is 1200 rupees Cash or UPI and 500 rupees Udhaar');

  // 3. Script detection: Devanagari -> hi-IN, pure English/Latin -> en-IN
  assert.equal(detectSpeechLang(cleanHi), 'hi-IN');
  assert.equal(detectSpeechLang('Your balance is ₹5,000 today.'), 'en-IN');
  assert.equal(detectSpeechLang('Aaj 500 kharch hua.'), 'en-IN');

  // 4. Priority voice selection + hisab_bot_voice persistence + speakBotReply rate/pitch
  const store = new Map<string, string>();
  const spokenUtterances: Array<{
    text: string;
    lang: string;
    rate: number;
    pitch: number;
    voice: SpeechSynthesisVoice | null;
  }> = [];

  class MockUtterance {
    text: string;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    voice: SpeechSynthesisVoice | null = null;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance;

  const mockVoices = [
    { name: 'Generic Hindi', lang: 'hi-IN', voiceURI: 'hi-generic' },
    { name: 'Google हिन्दी', lang: 'hi-IN', voiceURI: 'hi-google' },
    { name: 'Google UK English', lang: 'en-GB', voiceURI: 'en-gb-google' },
    { name: 'Google India English', lang: 'en-IN', voiceURI: 'en-in-google' },
  ] as unknown as SpeechSynthesisVoice[];

  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    speechSynthesis: {
      getVoices: () => mockVoices,
      addEventListener: () => {},
      onvoiceschanged: null,
      resume: () => {},
      cancel: () => {},
      speak: (u: MockUtterance) => {
        spokenUtterances.push({
          text: u.text,
          lang: u.lang,
          rate: u.rate,
          pitch: u.pitch,
          voice: u.voice,
        });
        u.onstart?.();
        u.onend?.();
      },
    },
  };

  resetBotSpeechForTest();
  setVoicesForTest(mockVoices);

  // Selectable dropdown excludes en-GB and keeps hi-IN & en-IN voices
  const selectable = getSelectableBotVoices();
  assert.equal(selectable.length, 3);
  assert.equal(selectable.some((v) => v.lang === 'en-GB'), false);

  // Priority picks Google हिन्दी for hi-IN and Google India English for en-IN
  assert.equal(selectBestVoiceForLang('hi-IN', mockVoices)?.name, 'Google हिन्दी');
  assert.equal(selectBestVoiceForLang('en-IN', mockVoices)?.name, 'Google India English');

  // Saved hisab_bot_voice overrides when compatible
  saveBotVoice('hi-generic');
  assert.equal(store.get(HISAB_BOT_VOICE_KEY), 'hi-generic');
  assert.equal(getSavedBotVoice(), 'hi-generic');
  assert.equal(selectBestVoiceForLang('hi-IN', mockVoices)?.name, 'Generic Hindi');

  // Speak Devanagari Hindi -> uses saved hi-IN voice with rate 0.94 & pitch 1.0
  const okHi = speakBotReply('₹500 दूध कैश जुड़ गया');
  assert.equal(okHi, true);
  assert.equal(spokenUtterances[0].lang, 'hi-IN');
  assert.equal(spokenUtterances[0].rate, 0.94);
  assert.equal(spokenUtterances[0].pitch, 1.0);
  assert.equal(spokenUtterances[0].voice?.name, 'Generic Hindi');

  // Speak pure English -> picks en-IN voice instead of forcing Hindi voice
  const okEn = speakBotReply('Balance is ₹500.');
  assert.equal(okEn, true);
  assert.equal(spokenUtterances[1].lang, 'en-IN');
  assert.equal(spokenUtterances[1].rate, 0.94);
  assert.equal(spokenUtterances[1].pitch, 1.0);
  assert.equal(spokenUtterances[1].voice?.name, 'Google India English');

  resetBotSpeechForTest();
});

test('ttsEngine routes native Android TTS and Web Speech with language & male/female toggles + pitch fallback', async () => {
  const {
    speakText,
    stopSpeaking,
    getTtsEngineLabel,
    getBotVoiceLang,
    saveBotVoiceLang,
    getBotVoiceGender,
    saveBotVoiceGender,
    HISAB_BOT_VOICE_LANG_KEY,
    HISAB_BOT_VOICE_GENDER_KEY,
    setTtsEngineOverridesForTest,
    resetTtsEngineForTest,
  } = await import('./ttsEngine');

  const store = new Map<string, string>();
  const events: string[] = [];
  const nativeCalls: Array<{
    text: string;
    lang?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    category?: string;
    voice?: number;
  }> = [];
  let nativeStopCount = 0;
  let webCancelCount = 0;
  let shouldThrowNative = false;
  let mockNativeVoices: Array<{ name: string; lang: string }> = [];

  class MockUtterance {
    text: string;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    voice: SpeechSynthesisVoice | null = null;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((ev: Event & { error?: string }) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance;

  const spokenWeb: Array<{ text: string; lang: string; rate: number; pitch: number }> = [];
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    speechSynthesis: {
      getVoices: () => [
        { name: 'Google हिन्दी', lang: 'hi-IN', voiceURI: 'hi-google' },
        { name: 'Google India English', lang: 'en-IN', voiceURI: 'en-in-google' },
      ],
      addEventListener: () => {},
      onvoiceschanged: null,
      resume: () => {},
      cancel: () => {
        webCancelCount += 1;
      },
      speak: (u: MockUtterance) => {
        spokenWeb.push({ text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch });
        u.onstart?.();
        u.onend?.();
      },
    },
  };

  setTtsEngineOverridesForTest({
    isNative: true,
    nativePlugin: {
      stop: async () => {
        nativeStopCount += 1;
      },
      getSupportedVoices: async () => ({ voices: mockNativeVoices }),
      speak: async (opts) => {
        if (shouldThrowNative) {
          throw new Error('TTS engine unavailable on device');
        }
        nativeCalls.push(opts);
      },
    },
  });

  try {
    resetTtsEngineForTest();
    setTtsEngineOverridesForTest({
      isNative: true,
      nativePlugin: {
        stop: async () => {
          nativeStopCount += 1;
        },
        getSupportedVoices: async () => ({ voices: mockNativeVoices }),
        speak: async (opts) => {
          if (shouldThrowNative) {
            throw new Error('TTS engine unavailable on device');
          }
          nativeCalls.push(opts);
        },
      },
    });

    // Defaults: 'hi' and 'female'
    assert.equal(getBotVoiceLang(), 'hi');
    assert.equal(getBotVoiceGender(), 'female');
    assert.equal(getTtsEngineLabel(), 'Native Android TTS');

    // Single-voice / empty-voice female pitch fallback (pitch: 1.14, rate: 0.96)
    const okHiFemale = await speakText('✅ ₹500 दूध कैश जुड़ गया [[CMD:{"type":"ADD"}]]', {
      onStart: () => events.push('start'),
      onEnd: () => events.push('end'),
      onError: (err) => events.push(`error:${err}`),
    });

    assert.equal(okHiFemale, true);
    assert.ok(nativeStopCount >= 2);
    assert.equal(nativeCalls.length, 1);
    assert.equal(nativeCalls[0].lang, 'hi-IN');
    assert.equal(nativeCalls[0].rate, 0.96);
    assert.equal(nativeCalls[0].pitch, 1.14);
    assert.equal(nativeCalls[0].volume, 1.0);
    assert.equal(nativeCalls[0].category, 'ambient');
    assert.match(nativeCalls[0].text, /500 रुपये/);
    assert.deepEqual(events, ['start', 'end']);

    // Male toggle + persistence -> pitch: 0.78, rate: 0.92 when only 1 voice exists
    saveBotVoiceGender('male');
    saveBotVoiceLang('en');
    assert.equal(store.get(HISAB_BOT_VOICE_GENDER_KEY), 'male');
    assert.equal(store.get(HISAB_BOT_VOICE_LANG_KEY), 'en');

    await speakText('Hello! Hisab Kitab voice is active.');
    assert.equal(nativeCalls[1].lang, 'en-IN');
    assert.equal(nativeCalls[1].pitch, 0.78);
    assert.equal(nativeCalls[1].rate, 0.92);

    // Multi-voice native device: selects actual male Hindi voice index cleanly
    saveBotVoiceLang('auto');
    mockNativeVoices = [
      { name: 'Hindi Female Swara', lang: 'hi-IN' },
      { name: 'Hindi Male Madhur', lang: 'hi-IN' },
    ];
    await speakText('नमस्ते, हिसाब किताब');
    assert.equal(nativeCalls[2].lang, 'hi-IN');
    assert.equal(nativeCalls[2].voice, 1);
    assert.equal(nativeCalls[2].pitch, 1.0);

    // Native error -> reports exact error to onError and falls back to Web Speech with male prosody
    shouldThrowNative = true;
    saveBotVoiceLang('auto');
    const errEvents: string[] = [];
    const okFallback = await speakText('Your balance is ₹1,200.', {
      onStart: () => errEvents.push('start'),
      onEnd: () => errEvents.push('end'),
      onError: (err) => errEvents.push(`err:${err}`),
    });
    assert.equal(okFallback, true);
    assert.ok(errEvents.includes('err:TTS engine unavailable on device'));
    assert.equal(spokenWeb.length, 1);
    assert.equal(spokenWeb[0].lang, 'en-IN');
    assert.equal(spokenWeb[0].pitch, 0.78);
    assert.equal(spokenWeb[0].rate, 0.92);

    // stopSpeaking calls BOTH native stop & web cancel
    const prevNativeStops = nativeStopCount;
    const prevWebCancels = webCancelCount;
    stopSpeaking();
    assert.equal(nativeStopCount, prevNativeStops + 1);
    assert.equal(webCancelCount, prevWebCancels + 1);

    // Web platform label & female prosody check
    saveBotVoiceGender('female');
    setTtsEngineOverridesForTest({ isNative: false });
    assert.equal(getTtsEngineLabel(), 'Web Speech API');
    const okWebDirect = await speakText('नमस्ते, हिसाब किताब की आवाज़ चालू है');
    assert.equal(okWebDirect, true);
    assert.equal(spokenWeb[spokenWeb.length - 1].lang, 'hi-IN');
    assert.equal(spokenWeb[spokenWeb.length - 1].pitch, 1.14);
    assert.equal(spokenWeb[spokenWeb.length - 1].rate, 0.96);
  } finally {
    resetTtsEngineForTest();
    resetBotSpeechForTest();
  }
});

test('voiceInput uses 2-stage native strategy (popup:false -> popup:true fallback), ignores OEM false-negative available(), and reports exact inline errors', async () => {
  const {
    startVoiceRecognition,
    setVoiceInputOverridesForTest,
    resetVoiceInputForTest,
  } = await import('./voiceInput');

  const startCalls: Array<{
    language?: string;
    partialResults?: boolean;
    popup?: boolean;
    maxResults?: number;
    prompt?: string;
  }> = [];
  const listeners = new Map<string, (data: unknown) => void>();
  let permissionResult: 'granted' | 'denied' = 'granted';
  let checkPermResult: 'granted' | 'denied' | 'prompt' = 'prompt';
  let isAvailable = true;
  let stopCalled = 0;
  let failStage1 = false;
  let failStage2 = false;
  let stage2Matches: string[] = [];
  let startAttempts = 0;

  setVoiceInputOverridesForTest({
    isNative: true,
    nativePlugin: {
      available: async () => ({ available: isAvailable }),
      checkPermissions: async () => ({ speechRecognition: checkPermResult }),
      requestPermissions: async () => ({ speechRecognition: permissionResult }),
      removeAllListeners: async () => {
        listeners.clear();
      },
      addListener: async (eventName, cb) => {
        listeners.set(eventName, cb);
        return {
          remove: async () => {
            listeners.delete(eventName);
          },
        };
      },
      start: async (opts) => {
        startAttempts += 1;
        startCalls.push(opts);
        if (failStage1 && startAttempts === 1) {
          throw new Error('Recognizer busy');
        }
        if (failStage2 && opts.popup === true) {
          throw new Error('Activity unavailable');
        }
        if (opts.popup === true) {
          return { matches: stage2Matches };
        }
        return { matches: [] };
      },
      stop: async () => {
        stopCalled += 1;
        listeners.get('listeningState')?.({ status: 'stopped' });
      },
    },
  });

  try {
    // 1. Stage 1 silent mode + streaming partialResults + single-submit guard
    const partials: string[] = [];
    const results: string[] = [];
    const errors: string[] = [];
    let endedCount = 0;
    let startedCount = 0;
    let listeningCount = 0;

    const stopFn = await startVoiceRecognition({
      language: 'hi-IN',
      preStartDelayMs: 0,
      retryDelayMs: 0,
      onStarting: () => {
        startedCount += 1;
      },
      onStart: () => {
        listeningCount += 1;
      },
      onPartialResult: (p) => partials.push(p),
      onResult: (r) => results.push(r),
      onError: (e) => errors.push(e),
      onEnd: () => {
        endedCount += 1;
      },
    });

    assert.equal(startedCount, 1);
    assert.equal(listeningCount, 1);
    assert.equal(startCalls.length, 1);
    assert.equal(startCalls[0].popup, false);
    assert.equal(startCalls[0].partialResults, true);
    assert.equal(startCalls[0].maxResults, 3);
    assert.equal(startCalls[0].language, 'hi-IN');
    assert.equal(stopCalled, 1);

    listeners.get('partialResults')?.({ matches: ['100 ग्राम'] });
    listeners.get('partialResults')?.({ matches: ['100 ग्राम टमाटर 80 रुपये किलो'] });
    assert.deepEqual(partials, ['100 ग्राम', '100 ग्राम टमाटर 80 रुपये किलो']);

    stopFn();
    listeners.get('listeningState')?.({ status: 'stopped' });
    assert.equal(stopCalled, 2);
    assert.deepEqual(results, ['100 ग्राम टमाटर 80 रुपये किलो']);
    assert.equal(endedCount, 1);
    assert.equal(errors.length, 0);

    // 2. Stage 1 fails -> automatic Stage 2 popup:true fallback submits result.matches[0]
    failStage1 = true;
    stage2Matches = ['2 किलो आलू 60 रुपये'];
    startAttempts = 0;
    checkPermResult = 'granted';
    const retryResults: string[] = [];
    const retryErrors: string[] = [];
    await startVoiceRecognition({
      language: 'hi-IN',
      preStartDelayMs: 0,
      retryDelayMs: 0,
      onResult: (r) => retryResults.push(r),
      onError: (e) => retryErrors.push(e),
    });
    assert.equal(startAttempts, 2);
    assert.equal(startCalls[startCalls.length - 1].popup, true);
    assert.equal(startCalls[startCalls.length - 1].partialResults, false);
    assert.equal(retryErrors.length, 0);
    assert.deepEqual(retryResults, ['2 किलो आलू 60 रुपये']);

    // 3. Both Stage 1 & Stage 2 fail -> surfaces exact native error message
    failStage2 = true;
    startAttempts = 0;
    const bothFailErrors: string[] = [];
    await startVoiceRecognition({
      language: 'hi-IN',
      preStartDelayMs: 0,
      retryDelayMs: 0,
      onResult: () => {},
      onError: (e) => bothFailErrors.push(e),
    });
    assert.equal(bothFailErrors.length, 1);
    assert.match(bothFailErrors[0], /Activity unavailable/);
    assert.match(bothFailErrors[0], /Recognizer busy/);
    failStage1 = false;
    failStage2 = false;

    // 4. available() returning false does NOT hard-abort (OEM false-negative protection)
    isAvailable = false;
    const prevAvailCalls = startCalls.length;
    const availResults: string[] = [];
    const availErrors: string[] = [];
    const stopAvail = await startVoiceRecognition({
      language: 'hi-IN',
      preStartDelayMs: 0,
      retryDelayMs: 0,
      onResult: (r) => availResults.push(r),
      onError: (e) => availErrors.push(e),
    });
    assert.equal(startCalls.length, prevAvailCalls + 1);
    assert.equal(availErrors.length, 0);
    listeners.get('partialResults')?.({ matches: ['50 दूध'] });
    stopAvail();
    assert.deepEqual(availResults, ['50 दूध']);
    isAvailable = true;

    // 5. Permission denied shows exact Settings guidance and NEVER calls start()
    checkPermResult = 'prompt';
    permissionResult = 'denied';
    const prevStartCount = startCalls.length;
    const deniedErrors: string[] = [];
    await startVoiceRecognition({
      language: 'hi-IN',
      preStartDelayMs: 0,
      retryDelayMs: 0,
      onResult: () => {},
      onError: (e) => deniedErrors.push(e),
    });
    assert.equal(startCalls.length, prevStartCount);
    assert.equal(deniedErrors.length, 1);
    assert.match(deniedErrors[0], /Settings > Apps > Hisab Kitab > Permissions/);
  } finally {
    resetVoiceInputForTest();
  }
});

test('parseLocalShopEntry handles all 12 mandatory Marwari, Hindi, Hinglish, English & STT-glitch cases', () => {
  // 1. "5o kilo sakar 100 rupees" -> 50 kg sakar, ₹100
  const c1 = parseLocalShopEntry('5o kilo sakar 100 rupees');
  assert.equal(c1.status, 'valid');
  if (c1.status === 'valid') {
    assert.equal(c1.quantity, 50);
    assert.equal(c1.unit, 'kg');
    assert.equal(c1.amount, 100);
    assert.equal(c1.itemName?.toLowerCase(), 'sakar');
  }

  // 2. "डेट पाव शक्कर ₹300" -> 375 gm शक्कर, ₹300
  const c2 = parseLocalShopEntry('डेट पाव शक्कर ₹300');
  assert.equal(c2.status, 'valid');
  if (c2.status === 'valid') {
    assert.equal(c2.quantity, 375);
    assert.equal(c2.unit, 'gm');
    assert.equal(c2.amount, 300);
    assert.equal(c2.itemName, 'शक्कर');
  }

  // 3. "आज की डेट का खर्च बताओ" -> must NOT corrupt "डेट" into "डेढ़" or emit ADD_ENTRY
  const c3 = parseLocalShopEntry('आज की डेट का खर्च बताओ');
  assert.equal(c3.status, 'not_entry');
  const r3 = routeLayer1Local({
    query: 'आज की डेट का खर्च बताओ',
    lang: 'hi',
    wallets: [],
    transactions: [],
    monthlyExpense: 0,
    monthlyIncome: 0,
    totalBalance: 0,
    activeWorkspaceName: 'Personal',
  });
  assert.notEqual(r3.handled ? r3.action?.type : undefined, 'ADD_ENTRY');

  // 4. "3:45 किलो शक्कर" -> incomplete (asks for price, never logs ₹3)
  const c4 = parseLocalShopEntry('3:45 किलो शक्कर');
  assert.equal(c4.status, 'incomplete');
  if (c4.status === 'incomplete') {
    assert.ok(!/₹\s*3\b/.test(c4.missingReason ?? ''));
  }

  // 5. "3:45 किलो शक्कर 450 रुपये" -> 3.75 kg शक्कर, ₹450
  const c5 = parseLocalShopEntry('3:45 किलो शक्कर 450 रुपये');
  assert.equal(c5.status, 'valid');
  if (c5.status === 'valid') {
    assert.equal(c5.quantity, 3.75);
    assert.equal(c5.unit, 'kg');
    assert.equal(c5.amount, 450);
    assert.equal(c5.itemName, 'शक्कर');
  }

  // 6. "3:45 किलो शक्कर 4:30" -> incomplete mentioning 4:30, never logs ₹3
  const c6 = parseLocalShopEntry('3:45 किलो शक्कर 4:30');
  assert.equal(c6.status, 'incomplete');
  if (c6.status === 'incomplete') {
    assert.ok((c6.missingReason ?? '').includes('4:30'));
    assert.ok(!/₹\s*3\b/.test(c6.missingReason ?? ''));
  }

  // 7. "सवा पाव काजू 800 रुपये किलो" -> 313 gm काजू, ₹250
  const c7 = parseLocalShopEntry('सवा पाव काजू 800 रुपये किलो');
  assert.equal(c7.status, 'valid');
  if (c7.status === 'valid') {
    assert.equal(c7.quantity, 313);
    assert.equal(c7.unit, 'gm');
    assert.equal(c7.amount, 250);
    assert.equal(c7.itemName, 'काजू');
  }

  // 8. "पौने चार पाव टमाटर 80 किलो" -> 938 gm टमाटर, ₹75
  const c8 = parseLocalShopEntry('पौने चार पाव टमाटर 80 किलो');
  assert.equal(c8.status, 'valid');
  if (c8.status === 'valid') {
    assert.equal(c8.quantity, 938);
    assert.equal(c8.unit, 'gm');
    assert.equal(c8.amount, 75);
    assert.equal(c8.itemName, 'टमाटर');
  }

  // 9. "2 किलो आलू 30 रुपये" -> 2 kg आलू, ₹30 total
  const c9 = parseLocalShopEntry('2 किलो आलू 30 रुपये');
  assert.equal(c9.status, 'valid');
  if (c9.status === 'valid') {
    assert.equal(c9.quantity, 2);
    assert.equal(c9.unit, 'kg');
    assert.equal(c9.amount, 30);
  }

  // 10. "2 किलो आलू 30 रुपये किलो" -> 2 kg आलू, ₹60 total
  const c10 = parseLocalShopEntry('2 किलो आलू 30 रुपये किलो');
  assert.equal(c10.status, 'valid');
  if (c10.status === 'valid') {
    assert.equal(c10.quantity, 2);
    assert.equal(c10.unit, 'kg');
    assert.equal(c10.amount, 60);
  }

  // 11. "आधो किलो आलू डेढ़ सौ रुपये रोकड़ा" -> 0.5 kg आलू, ₹150, cash
  const c11 = parseLocalShopEntry('आधो किलो आलू डेढ़ सौ रुपये रोकड़ा');
  assert.equal(c11.status, 'valid');
  if (c11.status === 'valid') {
    assert.equal(c11.quantity, 0.5);
    assert.equal(c11.unit, 'kg');
    assert.equal(c11.amount, 150);
    assert.equal(c11.paymentMode, 'cash');
    assert.equal(c11.itemName, 'आलू');
  }

  // 12. "1 धड़ी गेहूं 150 रुपये" -> 5 kg गेहूं, ₹150
  const c12 = parseLocalShopEntry('1 धड़ी गेहूं 150 रुपये');
  assert.equal(c12.status, 'valid');
  if (c12.status === 'valid') {
    assert.equal(c12.quantity, 5);
    assert.equal(c12.unit, 'kg');
    assert.equal(c12.amount, 150);
    assert.equal(c12.itemName, 'गेहूं');
  }
});



