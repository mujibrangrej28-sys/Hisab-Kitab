import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAST_BOT_SYSTEM_PROMPT,
  parseLocalShopEntry,
  routeLayer1Local,
  buildCompactFastAiContext,
  sanitizeLayer2Transaction,
} from './fastBotRouter';
import { sanitizePureItemName } from './itemNameNormalizer';
import {
  getMemberShortBadge,
  getDefaultPaidByName,
  extractMemberRolesFromText,
  type MemberProfile,
} from './memberOptions';
import { mergeCloudAndLocalState, type SyncableAppState } from './multiDeviceSync';
import type { Wallet, Workspace } from '../types';

const TEST_WALLETS: Wallet[] = [
  {
    id: 'w-cash',
    workspaceId: 'ws-personal',
    name: 'Cash',
    type: 'CASH',
    initialBalance: 1000,
    colorHex: '#10b981',
    iconName: 'Banknote',
    isExcludedFromTotal: false,
    isArchived: false,
    createdAt: 1700000000000,
  },
];

const TEST_WORKSPACES: Workspace[] = [
  {
    id: 'ws-personal',
    name: 'Personal',
    type: 'PERSONAL',
    currencyCode: 'INR',
    currencySymbol: '₹',
    createdAt: 1700000000000,
    isDefault: true,
  },
];

const TEST_PROFILES: MemberProfile[] = [
  { id: 'mrr', name: 'MUJIBUR RAHMAN RANGREJ', aliases: ['MRR'] },
  { id: 'abr', name: 'AMEER BAKS RANGREJ', aliases: ['ABR'] },
  { id: 'chacha', name: 'चाचा जी', aliases: [] },
];

test('1. "चीज़ ₹20 की" and "₹20 की चीज़" parse pure itemName without currency leak and empty note on Layer 2 sanitizer', () => {
  const a = parseLocalShopEntry('चीज़ ₹20 की', 'hi');
  assert.equal(a.status, 'valid');
  assert.equal(a.amount, 20);
  assert.equal(a.itemName, 'चीज़');

  const b = parseLocalShopEntry('₹20 की चीज़', 'hi');
  assert.equal(b.status, 'valid');
  assert.equal(b.amount, 20);
  assert.equal(b.itemName, 'चीज़');

  const l2 = sanitizeLayer2Transaction(
    { txType: 'EXPENSE', amount: 20, itemName: 'चीज़ ₹20 की', paymentMode: 'CASH' },
    { activeSpaceId: 'ws-personal', appLang: 'hi' }
  );
  assert.ok(l2);
  assert.equal(l2.amount, 20);
  assert.equal(l2.itemName, 'चीज़');
});

test('2. "दो पैकेट पेन के ₹50" parses Pkt unit with derived rate 25', () => {
  const res = parseLocalShopEntry('दो पैकेट पेन के ₹50', 'hi');
  assert.equal(res.status, 'valid');
  assert.equal(res.itemName, 'पेन');
  assert.equal(res.quantity, 2);
  assert.equal(res.unit, 'Pkt');
  assert.equal(res.rate, 25);
  assert.equal(res.amount, 50);
});

test('3. Per-packet rate multiplication handles both "₹25 पर रुपीस टू पैकेट" and "₹25 पर पैकेट 2 पैकेट"', () => {
  const a = parseLocalShopEntry('डोम्स पेन पैकेट ₹25 पर रुपीस टू पैकेट', 'hi');
  assert.equal(a.status, 'valid');
  assert.equal(a.itemName, 'डोम्स पेन');
  assert.equal(a.quantity, 2);
  assert.equal(a.unit, 'Pkt');
  assert.equal(a.rate, 25);
  assert.equal(a.amount, 50);

  const b = parseLocalShopEntry('डोम्स पेन ₹25 पर पैकेट 2 पैकेट', 'hi');
  assert.equal(b.status, 'valid');
  assert.equal(b.itemName, 'डोम्स पेन');
  assert.equal(b.quantity, 2);
  assert.equal(b.unit, 'Pkt');
  assert.equal(b.rate, 25);
  assert.equal(b.amount, 50);
});

test('4. sanitizePureItemName strips prices/postpositions while preserving legitimate product phrases', () => {
  assert.equal(sanitizePureItemName('चीज़ ₹20 की'), 'चीज़');
  assert.equal(sanitizePureItemName('दूध पैकेट'), 'दूध पैकेट');
  assert.equal(sanitizePureItemName('वनस्पति घी'), 'वनस्पति घी');
});

test('5. getMemberShortBadge produces crisp initials without slicing Devanagari matras', () => {
  assert.equal(getMemberShortBadge('MUJIBUR RAHMAN RANGREJ', TEST_PROFILES), 'MRR');
  assert.equal(getMemberShortBadge('AMEER BAKS RANGREJ', TEST_PROFILES), 'ABR');
  assert.equal(getMemberShortBadge('चाचा जी', TEST_PROFILES), 'चाचा');
  assert.equal(getMemberShortBadge('RAHUL KUMAR SHARMA', []), 'RKS');
});

test('6. Default Paid By applies explicit defaultPaidByMemberId when no member is spoken', () => {
  const res = routeLayer1Local({
    query: '100 रुपये शक्कर 2 किलो',
    lang: 'hi',
    wallets: TEST_WALLETS,
    transactions: [],
    monthlyExpense: 0,
    monthlyIncome: 0,
    totalBalance: 1000,
    activeWorkspaceName: 'Personal',
    memberProfiles: TEST_PROFILES,
    defaultPaidByMemberId: 'abr',
  });
  assert.equal(res.handled, true);
  assert.equal(res.action?.type, 'ADD_ENTRY');
  assert.equal(res.action?.payload?.paidBy, 'AMEER BAKS RANGREJ');
});

test('7. Short-form override beats default Paid By in phrase and standalone start/end forms', () => {
  const phrases: Array<{ text: string; expected: string }> = [
    { text: '100 रुपये शक्कर MRR के नाम पर लिखो', expected: 'MUJIBUR RAHMAN RANGREJ' },
    { text: '100 रुपये शक्कर MRR', expected: 'MUJIBUR RAHMAN RANGREJ' },
    { text: 'एम आर आर 50 रुपये आलू', expected: 'MUJIBUR RAHMAN RANGREJ' },
    { text: '50 रुपये पेन ए बी आर', expected: 'AMEER BAKS RANGREJ' },
  ];

  for (const { text, expected } of phrases) {
    const res = routeLayer1Local({
      query: text,
      lang: 'hi',
      wallets: TEST_WALLETS,
      transactions: [],
      monthlyExpense: 0,
      monthlyIncome: 0,
      totalBalance: 1000,
      activeWorkspaceName: 'Personal',
      memberProfiles: TEST_PROFILES,
      defaultPaidByMemberId: 'abr',
    });
    assert.equal(res.handled, true, `Expected handled for: ${text}`);
    assert.equal(res.action?.type, 'ADD_ENTRY', `Expected ADD_ENTRY for: ${text}`);
    assert.equal(res.action?.payload?.paidBy, expected, `Wrong paidBy for: ${text}`);
  }
});

test('8. Udhaar safety guard stays intact and deleting default member falls back to first remaining member', () => {
  const udhaar = extractMemberRolesFromText('500 रुपये MRR से उधार लिए', TEST_PROFILES);
  assert.equal(udhaar.matchedPaidBy, undefined);

  const remaining = TEST_PROFILES.filter((p) => p.id !== 'abr');
  assert.equal(getDefaultPaidByName(remaining, 'abr'), 'MUJIBUR RAHMAN RANGREJ');
});

test('9. multiDeviceSync propagates defaultPaidByMemberId-only updates without breaking older cloud payloads', () => {
  const base: SyncableAppState = {
    schemaVersion: 1,
    transactions: [],
    udhaar: [],
    spaces: TEST_WORKSPACES,
    wallets: TEST_WALLETS,
    recurring: [],
    members: [],
    categories: [],
    memberProfiles: TEST_PROFILES,
    boughtForExtras: ['Entire Household'],
    memberProfilesUpdatedAt: '2026-12-01T10:00:00.000Z',
    defaultPaidByMemberId: 'mrr',
  };

  const phoneACloud: SyncableAppState = {
    ...base,
    memberProfilesUpdatedAt: '2026-12-02T10:00:00.000Z',
    defaultPaidByMemberId: 'abr',
  };

  const mergeToPhoneB = mergeCloudAndLocalState(base, phoneACloud, {
    nowMs: Date.parse('2026-12-02T10:01:00.000Z'),
  });
  assert.equal(mergeToPhoneB.mergedState.defaultPaidByMemberId, 'abr');
  assert.equal(mergeToPhoneB.localChanged, true);
  assert.equal(mergeToPhoneB.cloudNeedsPush, false);
  assert.ok(mergeToPhoneB.updatedCount >= 1);

  // Older cloud APK payload omitting memberProfiles & defaultPaidByMemberId must NOT wipe local
  const oldApkCloud: SyncableAppState = {
    schemaVersion: 1,
    transactions: [],
    udhaar: [],
    spaces: TEST_WORKSPACES,
    wallets: TEST_WALLETS,
    recurring: [],
    members: [],
    categories: [],
  };
  const mergeWithOldApk = mergeCloudAndLocalState(phoneACloud, oldApkCloud, {
    nowMs: Date.parse('2026-12-02T10:02:00.000Z'),
  });
  assert.equal(mergeWithOldApk.mergedState.defaultPaidByMemberId, 'abr');
  assert.deepEqual(mergeWithOldApk.mergedState.memberProfiles, TEST_PROFILES);
});

test('10. FAST_BOT_SYSTEM_PROMPT stays strictly under 120 words and compact context emits DefaultPaidBy', () => {
  const wordCount = FAST_BOT_SYSTEM_PROMPT.trim().split(/\s+/).filter(Boolean).length;
  assert.ok(wordCount < 120, `FAST_BOT_SYSTEM_PROMPT has ${wordCount} words (must be < 120)`);

  const ctx = buildCompactFastAiContext({
    workspaceName: 'Personal',
    workspaces: TEST_WORKSPACES,
    wallets: TEST_WALLETS,
    transactions: [],
    monthlyIncome: 0,
    monthlyExpense: 0,
    memberProfiles: TEST_PROFILES,
    defaultPaidByMemberId: 'abr',
  });
  assert.ok(ctx.includes('DefaultPaidBy: AMEER BAKS RANGREJ'));
});
