import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BOUGHT_FOR_EXTRAS,
  DEFAULT_MEMBER_PROFILES,
  addMemberProfile,
  buildSafeSelectOptions,
  cloneDefaultMemberProfiles,
  deleteMemberProfile,
  extractMemberRolesFromText,
  parseAliasInput,
  resolveMemberAliasToFullName,
  updateMemberProfile,
  type MemberProfile,
} from './memberOptions';
import {
  buildCompactFastAiContext,
  parseLocalShopEntry,
  parseMultiItemEntries,
  routeLayer1Local,
  sanitizeLayer2Transaction,
} from './fastBotRouter';
import { mergeCloudAndLocalState, type SyncableAppState } from './multiDeviceSync';

const MRR_NAME = 'मुजीबुर रहमान रंगरेज';

function makeProfilesWithMRR(): MemberProfile[] {
  const added = addMemberProfile(cloneDefaultMemberProfiles(), MRR_NAME, 'MRR');
  assert.equal(added.ok, true);
  return added.profiles;
}

function makeBaseSyncState(overrides: Partial<SyncableAppState> = {}): SyncableAppState {
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-19T00:00:00.000Z',
    appMode: 'pro',
    language: 'hi',
    transactions: [],
    udhaar: [],
    spaces: [
      {
        id: 'ws-personal',
        name: 'Personal',
        type: 'PERSONAL',
        currencyCode: 'INR',
        currencySymbol: '₹',
        isDefault: true,
        createdAt: 1000,
        updatedAt: '2026-12-19T00:00:00.000Z',
      },
    ],
    wallets: [],
    recurring: [],
    members: [],
    categories: [],
    deletedRecords: {},
    ...overrides,
  };
}

test('1. Delete & Edit Defaults + Last-Member Guard', () => {
  let profiles = cloneDefaultMemberProfiles();
  assert.equal(profiles.length, DEFAULT_MEMBER_PROFILES.length);

  // Delete Papa (Dad) and Mummy (Mom)
  const delDad = deleteMemberProfile(profiles, 'dad');
  assert.equal(delDad.ok, true);
  profiles = delDad.profiles;
  assert.equal(profiles.some((p) => p.name === 'Papa (Dad)'), false);

  const delMom = deleteMemberProfile(profiles, 'mom');
  assert.equal(delMom.ok, true);
  profiles = delMom.profiles;
  assert.equal(profiles.some((p) => p.name === 'Mummy (Mom)'), false);

  // Rename Self (You)
  const renSelf = updateMemberProfile(profiles, 'self', 'Mujib', 'MJ');
  assert.equal(renSelf.ok, true);
  profiles = renSelf.profiles;
  assert.equal(profiles.find((p) => p.id === 'self')?.name, 'Mujib');

  // Delete Bhaiya -> leaves 1 member
  const delBhaiya = deleteMemberProfile(profiles, 'bhaiya');
  assert.equal(delBhaiya.ok, true);
  profiles = delBhaiya.profiles;
  assert.equal(profiles.length, 1);

  // Deleting last remaining 1 member MUST be blocked
  const delLast = deleteMemberProfile(profiles, profiles[0].id);
  assert.equal(delLast.ok, false);
  assert.equal(delLast.profiles.length, 1);
});

test('2. Regex Metacharacter Safety (parentheses & dots never throw)', () => {
  const added = addMemberProfile(cloneDefaultMemberProfiles(), 'A.K. (Boss)', 'M.R.R.');
  assert.equal(added.ok, true);
  assert.doesNotThrow(() => {
    const r1 = extractMemberRolesFromText('50 रुपये चाय Papa (Dad) ने दिए', added.profiles);
    assert.equal(r1.matchedPaidBy, 'Papa (Dad)');
    const r2 = extractMemberRolesFromText('60 रुपये दूध M.R.R. के नाम लिखो', added.profiles);
    assert.equal(r2.matchedPaidBy, 'A.K. (Boss)');
    const r3 = extractMemberRolesFromText('100 रुपये बिल A.K. (Boss) के लिए', added.profiles);
    assert.equal(r3.matchedBoughtFor, 'A.K. (Boss)');
  });
});

test('3. Short-Form Voice Entry (Latin MRR)', () => {
  const profiles = makeProfilesWithMRR();
  const res = parseLocalShopEntry('₹100 की शक्कर 2 किलो MRR के नाम पर लिखो', 'hi', {
    memberProfiles: profiles,
    boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
  });
  assert.equal(res.status, 'valid');
  assert.equal(res.amount, 100);
  assert.equal(res.quantity, 2);
  assert.equal(res.unit, 'kg');
  assert.equal(res.itemName, 'शक्कर');
  assert.equal(res.paidBy, MRR_NAME);

  // Also confirm routeLayer1Local reply shows Paid by confirmation
  const routed = routeLayer1Local({
    query: '₹100 की शक्कर 2 किलो MRR के नाम पर लिखो',
    lang: 'hi',
    wallets: [],
    transactions: [],
    monthlyExpense: 0,
    monthlyIncome: 0,
    totalBalance: 0,
    activeWorkspaceName: 'Personal',
    memberProfiles: profiles,
    boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
  });
  assert.equal(routed.handled, true);
  if (routed.handled) {
    assert.ok(routed.reply.includes(`Paid by: ${MRR_NAME}`));
    assert.equal(routed.action?.payload?.paidBy, MRR_NAME);
  }
});

test('4. Hindi STT Spoken Acronym (एम आर आर, एम.आर.आर., M.R.R.)', () => {
  const profiles = makeProfilesWithMRR();
  const opts = { memberProfiles: profiles, boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS };

  const spaced = parseLocalShopEntry('100 रुपये की शक्कर 2 किलो एम आर आर के नाम पर लिखो', 'hi', opts);
  assert.equal(spaced.status, 'valid');
  assert.equal(spaced.amount, 100);
  assert.equal(spaced.quantity, 2);
  assert.equal(spaced.unit, 'kg');
  assert.equal(spaced.itemName, 'शक्कर');
  assert.equal(spaced.paidBy, MRR_NAME);

  const dottedHi = parseLocalShopEntry('100 रुपये शक्कर एम.आर.आर. के नाम लिखो', 'hi', opts);
  assert.equal(dottedHi.status, 'valid');
  assert.equal(dottedHi.amount, 100);
  assert.equal(dottedHi.itemName, 'शक्कर');
  assert.equal(dottedHi.paidBy, MRR_NAME);

  const dottedEn = parseLocalShopEntry('50 रुपये आलू M.R.R. ने दिए', 'hi', opts);
  assert.equal(dottedEn.status, 'valid');
  assert.equal(dottedEn.amount, 50);
  assert.equal(dottedEn.itemName, 'आलू');
  assert.equal(dottedEn.paidBy, MRR_NAME);
});

test('5. Start-of-Sentence Hindi Phrasing ("MRR ने 100 रुपये की शक्कर 2 किलो खरीदी")', () => {
  const profiles = makeProfilesWithMRR();
  const res = parseLocalShopEntry('MRR ने 100 रुपये की शक्कर 2 किलो खरीदी', 'hi', {
    memberProfiles: profiles,
    boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
  });
  assert.equal(res.status, 'valid');
  assert.equal(res.amount, 100);
  assert.equal(res.quantity, 2);
  assert.equal(res.unit, 'kg');
  assert.equal(res.itemName, 'शक्कर');
  assert.equal(res.paidBy, MRR_NAME);
});

test('6. Multi-Item Paid-By Propagation', () => {
  const profiles = makeProfilesWithMRR();
  const multi = parseMultiItemEntries(
    '2 किलो आलू 60 रुपये और 1 किलो प्याज 40 रुपये MRR के नाम पर लिखो',
    'hi',
    {
      memberProfiles: profiles,
      boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
    }
  );
  assert.equal(multi.items.length, 2);
  assert.equal(multi.paidBy, MRR_NAME);
  assert.equal(multi.items[0].paidBy, MRR_NAME);
  assert.equal(multi.items[1].paidBy, MRR_NAME);
  assert.equal(multi.items[0].name, 'आलू');
  assert.equal(multi.items[1].name, 'प्याज');
});

test('7. Bought For Alias ("60 रुपये दवाई MRR के लिए")', () => {
  const profiles = makeProfilesWithMRR();
  const res = parseLocalShopEntry('60 रुपये दवाई MRR के लिए', 'hi', {
    memberProfiles: profiles,
    boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
  });
  assert.equal(res.status, 'valid');
  assert.equal(res.amount, 60);
  assert.equal(res.itemName, 'दवाई');
  assert.equal(res.boughtFor, MRR_NAME);
});

test('8. Udhaar Safety Guard ("500 रुपये MRR से उधार लिए")', () => {
  const profiles = makeProfilesWithMRR();
  const roles = extractMemberRolesFromText('500 रुपये MRR से उधार लिए', profiles);
  assert.equal(roles.matchedPaidBy, undefined);
  assert.equal(roles.matchedBoughtFor, undefined);
  assert.equal(roles.cleanedText, '500 रुपये MRR से उधार लिए');

  const parsed = parseLocalShopEntry('500 रुपये MRR से उधार लिए', 'hi', {
    memberProfiles: profiles,
  });
  assert.equal(parsed.status, 'not_entry');
});

test('9. Reserved Short-Form Blocking & Historical Name Safety', () => {
  assert.deepEqual(parseAliasInput('k, kg, rs, am, MRR'), ['MRR']);
  const opts = buildSafeSelectOptions(['Self (You)', 'Bhaiya (Brother)'], 'Papa (Dad)');
  assert.deepEqual(opts, ['Self (You)', 'Bhaiya (Brother)', 'Papa (Dad)']);
});

test('10. Layer 2 Alias Resolution & Prompt Context', () => {
  const profiles = makeProfilesWithMRR();
  assert.equal(resolveMemberAliasToFullName('MRR', profiles), MRR_NAME);
  assert.equal(resolveMemberAliasToFullName('एम आर आर', profiles), MRR_NAME);

  const sanitized = sanitizeLayer2Transaction(
    { itemName: 'शक्कर', amount: 100, type: 'expense', paidBy: 'MRR', boughtFor: 'एम आर आर' },
    {
      activeSpaceId: 'ws-personal',
      rawQuery: '100 की शक्कर MRR के नाम',
      appLang: 'hi',
      memberProfiles: profiles,
      boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
    }
  );
  assert.ok(sanitized);
  assert.equal(sanitized.paidBy, MRR_NAME);
  assert.equal(sanitized.boughtFor, MRR_NAME);

  const ctx = buildCompactFastAiContext({
    workspaceName: 'Personal',
    workspaces: [],
    wallets: [],
    transactions: [],
    monthlyIncome: 0,
    monthlyExpense: 0,
    memberProfiles: profiles,
    boughtForExtras: DEFAULT_BOUGHT_FOR_EXTRAS,
  });
  assert.ok(ctx.includes(`${MRR_NAME} [MRR]`));
  assert.ok(ctx.includes('Entire Household'));
});

test('11. Multi-Device Sync & Old-APK Safety', () => {
  // Phone A deletes Papa (Dad) and adds MRR
  const phoneAProfiles = deleteMemberProfile(makeProfilesWithMRR(), 'dad').profiles;
  const phoneA = makeBaseSyncState({
    memberProfiles: phoneAProfiles,
    boughtForExtras: ['Entire Household', 'Shop'],
    memberProfilesUpdatedAt: '2026-12-19T10:00:00.000Z',
  });

  // Phone B still has older default memberProfiles
  const phoneB = makeBaseSyncState({
    memberProfiles: cloneDefaultMemberProfiles(),
    boughtForExtras: ['Entire Household'],
    memberProfilesUpdatedAt: '2026-12-19T08:00:00.000Z',
  });

  // Merge Phone B (local) with Phone A (cloud) -> Phone B adopts deletion + MRR
  const syncToB = mergeCloudAndLocalState(phoneB, phoneA);
  assert.equal(syncToB.localChanged, true);
  assert.equal(syncToB.mergedState.memberProfiles?.some((p) => p.name === 'Papa (Dad)'), false);
  assert.equal(syncToB.mergedState.memberProfiles?.some((p) => p.name === MRR_NAME), true);
  assert.deepEqual(syncToB.mergedState.boughtForExtras, ['Entire Household', 'Shop']);

  // Merge Phone A (local) with older APK cloud backup lacking memberProfiles -> keeps Phone A & pushes
  const oldApkCloud = makeBaseSyncState({});
  const oldApkMerge = mergeCloudAndLocalState(phoneA, oldApkCloud);
  assert.equal(oldApkMerge.cloudNeedsPush, true);
  assert.equal(oldApkMerge.mergedState.memberProfiles?.some((p) => p.name === MRR_NAME), true);
  assert.equal(oldApkMerge.mergedState.memberProfiles?.some((p) => p.name === 'Papa (Dad)'), false);
  assert.deepEqual(oldApkMerge.mergedState.boughtForExtras, ['Entire Household', 'Shop']);
});
