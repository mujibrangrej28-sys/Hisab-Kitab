import type { Member } from '../types';

export interface MemberProfile {
  id: string;
  name: string;
  aliases: string[];
}

export interface MemberCrudResult {
  ok: boolean;
  profiles: MemberProfile[];
  error?: string;
}

export interface BoughtForCrudResult {
  ok: boolean;
  extras: string[];
  error?: string;
}

export interface ExtractedMemberRoles {
  matchedPaidBy?: string;
  matchedBoughtFor?: string;
  cleanedText: string;
}

export const MEMBER_STORAGE_KEYS = {
  PROFILES: 'hisab_member_profiles',
  BOUGHT_FOR_EXTRAS: 'hisab_bought_for_extras',
  UPDATED_AT: 'hisab_member_profiles_updated_at',
  DEFAULT_PAID_BY_ID: 'hisab_default_paid_by_id',
} as const;

export const MANAGE_NAMES_SENTINEL = '__MANAGE_NAMES__';

export const DEFAULT_MEMBER_PROFILES: MemberProfile[] = [
  { id: 'self', name: 'Self (You)', aliases: [] },
  { id: 'dad', name: 'Papa (Dad)', aliases: [] },
  { id: 'mom', name: 'Mummy (Mom)', aliases: [] },
  { id: 'bhaiya', name: 'Bhaiya (Brother)', aliases: [] },
];

export const DEFAULT_BOUGHT_FOR_EXTRAS: string[] = ['Entire Household'];

const RESERVED_ALIAS_TOKENS = new Set([
  'kg',
  'gm',
  'rs',
  'ml',
  'pc',
  'ltr',
  'ka',
  'ke',
  'ki',
  'ko',
  'se',
  'ne',
  'no',
  'to',
  'by',
  'for',
  'cash',
  'upi',
  'am',
  'pm',
]);

const STANDALONE_GROCERY_UNIT_STOP_TOKENS = new Set([
  'kg', 'kgs', 'kilo', 'kilos', 'gm', 'gms', 'gram', 'grams', 'ltr', 'ltrs', 'liter', 'litre',
  'ml', 'pc', 'pcs', 'piece', 'pieces', 'pkt', 'pkts', 'pack', 'packs', 'packet', 'packets',
  'bag', 'bags', 'dozen', 'doz', 'rs', 'inr', 'rupee', 'rupees', 'rupaye',
  'किलो', 'किग्रा', 'ग्राम', 'लीटर', 'लिटर', 'मिली', 'पीस', 'नग', 'पैकेट', 'पैकिट', 'पैक', 'बोरी', 'कट्टा', 'दर्जन',
  'दूध', 'आलू', 'प्याज', 'टमाटर', 'शक्कर', 'चीनी', 'नमक', 'तेल', 'घी', 'दाल', 'चावल', 'आटा', 'सब्जी', 'सब्ज़ी',
  'चाय', 'पनीर', 'दही', 'रोटी', 'पेन', 'ब्रेड', 'टोस्ट', 'बिस्किट', 'साबुन', 'दवाई', 'रुपये', 'रुपए', 'रुपीस', 'रुपया', 'रु',
  'आज', 'कल', 'कुल', 'बिल', 'खर्च', 'हिसाब', 'उधार', 'कैश', 'नकद',
]);

const LATIN_TO_DEVANAGARI_LETTER: Record<string, string[]> = {
  A: ['ए'],
  B: ['बी'],
  C: ['सी'],
  D: ['डी'],
  E: ['ई'],
  F: ['एफ'],
  G: ['जी'],
  H: ['एच'],
  I: ['आई'],
  J: ['जे'],
  K: ['के'],
  L: ['एल'],
  M: ['एम'],
  N: ['एन'],
  O: ['ओ'],
  P: ['पी'],
  Q: ['क्यू'],
  R: ['आर'],
  S: ['एस'],
  T: ['टी'],
  U: ['यू'],
  V: ['वी'],
  W: ['डब्ल्यू'],
  X: ['एक्स'],
  Y: ['वाई'],
  Z: ['जेड', 'ज़ेड'],
};

const AVATAR_COLORS = [
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
  '#EA580C',
  '#4F46E5',
];

const UDHAAR_GUARD_RE =
  /(?<![\p{L}\p{N}])(?:उधार|उधारी|udhaar|udhar|बाकी|लोन|loan|borrowed|lent)(?![\p{L}\p{N}])/iu;

const UB_START = '(?<![\\p{L}\\p{N}])';
const UB_END = '(?![\\p{L}\\p{N}])';

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

export function cloneDefaultMemberProfiles(): MemberProfile[] {
  return DEFAULT_MEMBER_PROFILES.map((p) => ({
    id: p.id,
    name: p.name,
    aliases: [...p.aliases],
  }));
}

export function escapeRegExp(str: string): string {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseAliasInput(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const parts = raw.split(/[,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const part of parts) {
    const trimmed = part.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2) continue;
    const lower = trimmed.toLowerCase();
    if (RESERVED_ALIAS_TOKENS.has(lower)) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(trimmed);
  }
  return out;
}

export function sanitizeMemberProfiles(raw: unknown): MemberProfile[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const valid: MemberProfile[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().replace(/\s+/g, ' ') : '';
    if (!id || !name) continue;
    const lowerName = name.toLowerCase();
    if (seenIds.has(id) || seenNames.has(lowerName)) continue;

    const rawAliases = Array.isArray(obj.aliases) ? obj.aliases : [];
    const cleanedAliases = parseAliasInput(
      rawAliases.filter((a): a is string => typeof a === 'string').join(',')
    );

    seenIds.add(id);
    seenNames.add(lowerName);
    valid.push({ id, name, aliases: cleanedAliases });
  }

  return valid.length > 0 ? valid : null;
}

export function sanitizeBoughtForExtras(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const seen = new Set<string>();
  const valid: string[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    valid.push(trimmed);
  }

  return valid.length > 0 ? valid : null;
}

export function loadMemberProfiles(): MemberProfile[] {
  const raw = readStorage(MEMBER_STORAGE_KEYS.PROFILES);
  if (!raw) return cloneDefaultMemberProfiles();
  try {
    const parsed = JSON.parse(raw);
    return sanitizeMemberProfiles(parsed) || cloneDefaultMemberProfiles();
  } catch {
    return cloneDefaultMemberProfiles();
  }
}

export function saveMemberProfiles(
  profiles: MemberProfile[],
  options?: { updatedAt?: string; markDirty?: boolean }
): MemberProfile[] {
  const clean = sanitizeMemberProfiles(profiles) || cloneDefaultMemberProfiles();
  writeStorage(MEMBER_STORAGE_KEYS.PROFILES, JSON.stringify(clean));
  if (options?.markDirty !== false) {
    const ts = options?.updatedAt || new Date().toISOString();
    saveMemberProfilesUpdatedAt(ts);
  } else if (options?.updatedAt) {
    saveMemberProfilesUpdatedAt(options.updatedAt);
  }
  return clean;
}

export function loadBoughtForExtras(): string[] {
  const raw = readStorage(MEMBER_STORAGE_KEYS.BOUGHT_FOR_EXTRAS);
  if (!raw) return [...DEFAULT_BOUGHT_FOR_EXTRAS];
  try {
    const parsed = JSON.parse(raw);
    return sanitizeBoughtForExtras(parsed) || [...DEFAULT_BOUGHT_FOR_EXTRAS];
  } catch {
    return [...DEFAULT_BOUGHT_FOR_EXTRAS];
  }
}

export function saveBoughtForExtras(
  extras: string[],
  options?: { updatedAt?: string; markDirty?: boolean }
): string[] {
  const clean = sanitizeBoughtForExtras(extras) || [...DEFAULT_BOUGHT_FOR_EXTRAS];
  writeStorage(MEMBER_STORAGE_KEYS.BOUGHT_FOR_EXTRAS, JSON.stringify(clean));
  if (options?.markDirty !== false) {
    const ts = options?.updatedAt || new Date().toISOString();
    saveMemberProfilesUpdatedAt(ts);
  } else if (options?.updatedAt) {
    saveMemberProfilesUpdatedAt(options.updatedAt);
  }
  return clean;
}

export function loadMemberProfilesUpdatedAt(): string | undefined {
  const raw = readStorage(MEMBER_STORAGE_KEYS.UPDATED_AT);
  if (!raw || !raw.trim()) return undefined;
  const parsed = Date.parse(raw.trim());
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

export function saveMemberProfilesUpdatedAt(isoTimestamp?: string): void {
  if (!isoTimestamp) {
    removeStorage(MEMBER_STORAGE_KEYS.UPDATED_AT);
    return;
  }
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) return;
  writeStorage(MEMBER_STORAGE_KEYS.UPDATED_AT, new Date(parsed).toISOString());
}

export function hasCustomMemberProfilesStored(): boolean {
  return Boolean(readStorage(MEMBER_STORAGE_KEYS.PROFILES));
}

export function loadDefaultPaidByMemberId(): string | undefined {
  const raw = readStorage(MEMBER_STORAGE_KEYS.DEFAULT_PAID_BY_ID);
  const trimmed = raw ? raw.trim() : '';
  return trimmed || undefined;
}

export function saveDefaultPaidByMemberId(
  id: string | undefined,
  options?: { updatedAt?: string; markDirty?: boolean }
): string | undefined {
  const clean = id ? id.trim() : '';
  if (!clean) {
    removeStorage(MEMBER_STORAGE_KEYS.DEFAULT_PAID_BY_ID);
  } else {
    writeStorage(MEMBER_STORAGE_KEYS.DEFAULT_PAID_BY_ID, clean);
  }
  if (options?.markDirty !== false) {
    const ts = options?.updatedAt || new Date().toISOString();
    saveMemberProfilesUpdatedAt(ts);
  } else if (options?.updatedAt) {
    saveMemberProfilesUpdatedAt(options.updatedAt);
  }
  return clean || undefined;
}

/**
 * Returns the explicit default Paid By member's full name if valid,
 * falling back safely to the first available member profile.
 */
export function getDefaultPaidByName(
  memberProfiles: MemberProfile[],
  defaultPaidByMemberId?: string | null
): string | undefined {
  if (!Array.isArray(memberProfiles) || memberProfiles.length === 0) return undefined;
  const targetId = (defaultPaidByMemberId || '').trim();
  if (targetId) {
    const found = memberProfiles.find((p) => p.id === targetId);
    if (found?.name) return found.name;
  }
  return memberProfiles[0]?.name;
}

/**
 * Returns a crisp short display badge for a Paid By member:
 * 1. First explicit alias (uppercased for ASCII, kept intact for Devanagari)
 * 2. Up to 3 uppercase initials if ASCII name has 2+ words (e.g. "MUJIBUR RAHMAN RANGREJ" -> "MRR")
 * 3. First complete word without slicing Devanagari matras (e.g. "चाचा जी" -> "चाचा")
 */
export function getMemberShortBadge(
  paidByName: string | undefined | null,
  memberProfiles: MemberProfile[] = []
): string {
  const rawName = (paidByName || '').trim();
  if (!rawName) return '';

  const lower = rawName.toLowerCase();
  const profile = memberProfiles.find(
    (p) =>
      p.name.trim().toLowerCase() === lower ||
      p.aliases.some((a) => a.trim().toLowerCase() === lower)
  );

  if (profile && Array.isArray(profile.aliases) && profile.aliases.length > 0) {
    const firstAlias = (profile.aliases[0] || '').trim();
    if (firstAlias) {
      return /^[\x00-\x7F]+$/.test(firstAlias) ? firstAlias.toUpperCase() : firstAlias;
    }
  }

  const displaySource = (profile?.name || rawName).trim();
  const words = displaySource.split(/\s+/).filter(Boolean);
  const isAsciiOnly = /^[\x00-\x7F]+$/.test(displaySource.replace(/[()]/g, ''));
  if (isAsciiOnly && words.length >= 2) {
    const initials = words
      .map((w) => w.replace(/[^A-Za-z0-9]/g, '')[0] || '')
      .filter(Boolean)
      .slice(0, 3)
      .join('')
      .toUpperCase();
    if (initials.length >= 2) return initials;
  }

  // Return complete first word so Devanagari combining matras are never broken
  return words[0] || displaySource;
}

function makeMemberId(name: string, existing: MemberProfile[]): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 16);
  const base = slug || 'member';
  const ids = new Set(existing.map((m) => m.id));
  if (!ids.has(base)) return base;
  return `${base}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
}

function findAliasOwner(
  alias: string,
  profiles: MemberProfile[],
  excludeId?: string
): MemberProfile | undefined {
  const lower = alias.toLowerCase();
  for (const p of profiles) {
    if (excludeId && p.id === excludeId) continue;
    if (p.name.toLowerCase() === lower) return p;
    if (p.aliases.some((a) => a.toLowerCase() === lower)) return p;
  }
  return undefined;
}

export function addMemberProfile(
  profiles: MemberProfile[],
  rawName: string,
  rawAliasInput = ''
): MemberCrudResult {
  const name = (rawName || '').trim().replace(/\s+/g, ' ');
  if (!name) {
    return { ok: false, profiles, error: 'Please enter a valid name.' };
  }
  if (profiles.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, profiles, error: `"${name}" already exists.` };
  }

  const aliases = parseAliasInput(rawAliasInput);
  for (const alias of aliases) {
    const owner = findAliasOwner(alias, profiles);
    if (owner) {
      return {
        ok: false,
        profiles,
        error: `Short form "${alias}" is already used by "${owner.name}".`,
      };
    }
  }

  const newProfile: MemberProfile = {
    id: makeMemberId(name, profiles),
    name,
    aliases,
  };
  return {
    ok: true,
    profiles: [...profiles, newProfile],
  };
}

export function updateMemberProfile(
  profiles: MemberProfile[],
  id: string,
  rawName: string,
  rawAliasInput = ''
): MemberCrudResult {
  const idx = profiles.findIndex((p) => p.id === id);
  if (idx === -1) {
    return { ok: false, profiles, error: 'Member not found.' };
  }
  const name = (rawName || '').trim().replace(/\s+/g, ' ');
  if (!name) {
    return { ok: false, profiles, error: 'Please enter a valid name.' };
  }
  if (profiles.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, profiles, error: `"${name}" already exists.` };
  }

  const aliases = parseAliasInput(rawAliasInput).filter(
    (a) => a.toLowerCase() !== name.toLowerCase()
  );
  for (const alias of aliases) {
    const owner = findAliasOwner(alias, profiles, id);
    if (owner) {
      return {
        ok: false,
        profiles,
        error: `Short form "${alias}" is already used by "${owner.name}".`,
      };
    }
  }

  const next = profiles.map((p) => (p.id === id ? { ...p, name, aliases } : p));
  return { ok: true, profiles: next };
}

export function deleteMemberProfile(
  profiles: MemberProfile[],
  id: string
): MemberCrudResult {
  if (profiles.length <= 1) {
    return {
      ok: false,
      profiles,
      error: 'At least 1 name is required.',
    };
  }
  const next = profiles.filter((p) => p.id !== id);
  if (next.length === profiles.length) {
    return { ok: false, profiles, error: 'Member not found.' };
  }
  return { ok: true, profiles: next };
}

export function addBoughtForExtra(extras: string[], rawName: string): BoughtForCrudResult {
  const name = (rawName || '').trim().replace(/\s+/g, ' ');
  if (!name) {
    return { ok: false, extras, error: 'Please enter a valid name.' };
  }
  if (extras.some((x) => x.toLowerCase() === name.toLowerCase())) {
    return { ok: false, extras, error: `"${name}" already exists.` };
  }
  return { ok: true, extras: [...extras, name] };
}

export function updateBoughtForExtra(
  extras: string[],
  oldName: string,
  rawNewName: string
): BoughtForCrudResult {
  const newName = (rawNewName || '').trim().replace(/\s+/g, ' ');
  if (!newName) {
    return { ok: false, extras, error: 'Please enter a valid name.' };
  }
  const idx = extras.findIndex((x) => x === oldName);
  if (idx === -1) {
    return { ok: false, extras, error: 'Item not found.' };
  }
  if (
    extras.some((x, i) => i !== idx && x.toLowerCase() === newName.toLowerCase())
  ) {
    return { ok: false, extras, error: `"${newName}" already exists.` };
  }
  const next = [...extras];
  next[idx] = newName;
  return { ok: true, extras: next };
}

export function deleteBoughtForExtra(
  extras: string[],
  targetName: string
): BoughtForCrudResult {
  if (extras.length <= 1) {
    return {
      ok: false,
      extras,
      error: 'At least 1 target is required.',
    };
  }
  const next = extras.filter((x) => x !== targetName);
  if (next.length === extras.length) {
    return { ok: false, extras, error: 'Item not found.' };
  }
  return { ok: true, extras: next };
}

/**
 * Ensures an older transaction's historical paidBy/boughtFor value stays selectable
 * even if that member was later renamed or deleted.
 */
export function buildSafeSelectOptions(names: string[], currentValue?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (!name) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  const trimmed = (currentValue || '').trim();
  if (trimmed && trimmed !== MANAGE_NAMES_SENTINEL && !seen.has(trimmed)) {
    out.push(trimmed);
  }
  return out;
}

/**
 * Builds regex pattern strings for a candidate Latin acronym (2-6 ASCII letters)
 * covering compact, spaced, dotted Latin AND Devanagari letter-by-letter STT expansions.
 * E.g. "MRR" matches: "MRR", "M R R", "M.R.R.", "M. R. R.", "एमआरआर", "एम आर आर", "एम.आर.आर."
 */
export function expandLatinAcronymToDevanagariPatterns(acronym: string): string[] {
  const compact = (acronym || '').replace(/[\s.\-]/g, '').toUpperCase();
  if (!/^[A-Z]{2,6}$/.test(compact)) return [];

  const letters = compact.split('');
  const sep = '(?:[.\\s\\-]*\\s*|[.\\s\\-]+)?';
  // Allow optional spaces/dots between letters; disallow trailing dots inside the boundary check.
  const latinPattern = letters.map((ch) => escapeRegExp(ch)).join('[.\\s\\-]*');
  const devParts = letters.map((ch) => {
    const options = LATIN_TO_DEVANAGARI_LETTER[ch];
    if (!options || options.length === 0) return escapeRegExp(ch);
    return options.length === 1
      ? escapeRegExp(options[0])
      : `(?:${options.map(escapeRegExp).join('|')})`;
  });
  const devPattern = devParts.join(sep);

  // Return plain optional-dot forms (note: optional trailing dot handled in candidate matcher)
  return [latinPattern, devPattern];
}

interface AliasCandidate {
  canonicalName: string;
  rawText: string;
  pattern: string; // regex-ready pattern (NO outer boundaries)
  sortLen: number;
}

function buildCandidates(
  memberProfiles: MemberProfile[],
  boughtForExtras: string[] = [],
  includeExtras = false
): AliasCandidate[] {
  const candidates: AliasCandidate[] = [];
  const seenPatterns = new Set<string>();

  const pushCandidate = (canonicalName: string, rawText: string, pattern: string, sortLen: number) => {
    const key = `${canonicalName}::${pattern}`;
    if (seenPatterns.has(key)) return;
    seenPatterns.add(key);
    candidates.push({ canonicalName, rawText, pattern, sortLen });
  };

  for (const profile of memberProfiles) {
    if (!profile?.name) continue;
    const forms = [profile.name, ...(Array.isArray(profile.aliases) ? profile.aliases : [])];

    for (const form of forms) {
      const trimmed = (form || '').trim();
      if (!trimmed) continue;

      pushCandidate(profile.name, trimmed, escapeRegExp(trimmed), trimmed.length);

      // Handle dotted Latin acronyms like "M.R.R." -> strip dots to check 2-6 ASCII letters
      const strippedAcronym = trimmed.replace(/[\s.\-]/g, '');
      if (/^[A-Za-z]{2,6}$/.test(strippedAcronym)) {
        const expanded = expandLatinAcronymToDevanagariPatterns(strippedAcronym);
        for (const pat of expanded) {
          pushCandidate(profile.name, trimmed, pat, Math.max(trimmed.length, strippedAcronym.length));
        }
      }
    }
  }

  if (includeExtras) {
    for (const extra of boughtForExtras) {
      const trimmed = (extra || '').trim();
      if (!trimmed) continue;
      pushCandidate(trimmed, trimmed, escapeRegExp(trimmed), trimmed.length);
    }
  }

  // Sort longest-first so longer names/aliases always match before shorter substrings
  candidates.sort((a, b) => b.sortLen - a.sortLen);
  return candidates;
}

function buildCandidateAlternation(candidates: AliasCandidate[]): string {
  return candidates.map((c) => `(?:${c.pattern}\\.?)`).join('|');
}

function matchCandidateFromValue(
  rawValue: string,
  candidates: AliasCandidate[]
): string | undefined {
  const trimmed = (rawValue || '').trim();
  if (!trimmed || candidates.length === 0) return undefined;

  const lower = trimmed.toLowerCase();
  const compactLower = lower.replace(/[\s.\-]/g, '');

  for (const c of candidates) {
    if (c.canonicalName.toLowerCase() === lower) return c.canonicalName;
    if (c.rawText.toLowerCase() === lower) return c.canonicalName;
  }

  for (const c of candidates) {
    const re = new RegExp(`^\\s*(?:${c.pattern})\\.?\\s*$`, 'iu');
    if (re.test(trimmed)) return c.canonicalName;
    if (/^[a-z]{2,6}$/.test(compactLower)) {
      const cCompact = c.rawText.toLowerCase().replace(/[\s.\-]/g, '');
      if (cCompact === compactLower) return c.canonicalName;
    }
  }

  return undefined;
}

export function resolveMemberAliasToFullName(
  value: string | undefined | null,
  memberProfiles: MemberProfile[],
  boughtForExtras: string[] = []
): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const candidates = buildCandidates(memberProfiles, boughtForExtras, true);
  return matchCandidateFromValue(value, candidates);
}

function tidyCleanedText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/(?:^[\s,.;:–\-]+|[\s,.;:–\-]+$)/g, '')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ',')
    .trim();
}

/**
 * Extracts spoken/typed `paidBy` and `boughtFor` roles from Hindi/Hinglish/English text
 * using Unicode-safe token boundaries and automatic Latin->Devanagari acronym expansion.
 * Protects Udhaar sentences unconditionally.
 */
export function extractMemberRolesFromText(
  text: string,
  memberProfiles: MemberProfile[],
  boughtForExtras: string[] = []
): ExtractedMemberRoles {
  const original = String(text || '').trim();
  if (!original || !memberProfiles || memberProfiles.length === 0) {
    return { cleanedText: original };
  }

  // Udhaar Protection Guard: NEVER misroute loan/udhaar queries into paidBy/boughtFor expenses
  if (UDHAAR_GUARD_RE.test(original)) {
    return { cleanedText: original };
  }

  const paidByCandidates = buildCandidates(memberProfiles, boughtForExtras, false);
  const boughtForCandidates = buildCandidates(memberProfiles, boughtForExtras, true);

  let working = original;
  let matchedPaidBy: string | undefined;
  let matchedBoughtFor: string | undefined;

  // Match a single role phrase against sorted candidates so we know exactly which canonical name won
  const tryMatchAndStrip = (
    candidates: AliasCandidate[],
    buildRegex: (candPattern: string) => RegExp
  ): string | undefined => {
    for (const c of candidates) {
      const re = buildRegex(`(?:${c.pattern})`);
      if (re.test(working)) {
        working = working.replace(re, ' ');
        return c.canonicalName;
      }
    }
    return undefined;
  };

  // --- Paid By Patterns ---
  // Note: optional trailing dot `(?:\\.)?` allows "M.R.R. ने दिए" and "एम.आर.आर. के नाम"
  if (paidByCandidates.length > 0) {
    // 1. "<member> के नाम (पर|से)? (लिखो|लिख दो|...)"
    matchedPaidBy = tryMatchAndStrip(
      paidByCandidates,
      (pat) =>
        new RegExp(
          `${UB_START}${pat}\\.?\\s*के\\s*नाम(?:\\s*(?:पर|से))?(?:\\s*(?:लिखो|लिख\\s*दो|लिख\\s*दे|लिखना|जोड़ो|जोड़\\s*दो|डालो|डाल\\s*दो|करो|कर\\s*दो))?${UB_END}`,
          'iu'
        )
    );

    // 2. "<member> ke naam (par|se)? (likho|likh do|...)"
    if (!matchedPaidBy) {
      matchedPaidBy = tryMatchAndStrip(
        paidByCandidates,
        (pat) =>
          new RegExp(
            `${UB_START}${pat}\\.?\\s*ke\\s*naam(?:\\s*(?:par|se))?(?:\\s*(?:likho|likh\\s*do|likh\\s*de|jod\\s*do|daal\\s*do|karo))?${UB_END}`,
            'iu'
          )
      );
    }

    // 3. "<member> ने (दिए|दिया|दी|पे किया|पेड किया|खर्च किया|खर्च किए|खरीदा|खरीदी|लाया|लाए|लियो|दियो)"
    if (!matchedPaidBy) {
      matchedPaidBy = tryMatchAndStrip(
        paidByCandidates,
        (pat) =>
          new RegExp(
            `${UB_START}${pat}\\.?\\s*ने\\s*(?:दिए|दिया|दी|पे\\s*किया|पेड\\s*किया|खर्च\\s*किया|खर्च\\s*किए|खरीदा|खरीदी|लाया|लाए|लियो|दियो)${UB_END}`,
            'iu'
          )
      );
    }

    // 4. "<member> ne (diye|diya|di|paid|pay kiya|kharch kiya)"
    if (!matchedPaidBy) {
      matchedPaidBy = tryMatchAndStrip(
        paidByCandidates,
        (pat) =>
          new RegExp(
            `${UB_START}${pat}\\.?\\s*ne\\s*(?:diye|diya|di|paid|pay\\s*kiya|kharch\\s*kiya)${UB_END}`,
            'iu'
          )
      );
    }

    // 5. Start-of-sentence "^<member> ने " when an expense amount/item follows
    if (!matchedPaidBy) {
      const hasAmountSignal = /\d|रुप|₹|rs\.?|पाव|आधा|डेढ़|ढाई|सवा|पौने|साढ़े|किलो/i.test(working);
      if (hasAmountSignal) {
        matchedPaidBy = tryMatchAndStrip(
          paidByCandidates,
          (pat) => new RegExp(`^\\s*${pat}\\.?\\s*ने\\s+`, 'iu')
        );
      }
    }

    // 6. "(paid by|pay by|by) <member>"
    if (!matchedPaidBy) {
      matchedPaidBy = tryMatchAndStrip(
        paidByCandidates,
        (pat) =>
          new RegExp(
            `${UB_START}(?:paid\\s+by|pay\\s+by|by)\\s+${pat}\\.?(?![\\p{L}\\p{N}])`,
            'iu'
          )
      );
    }
  }

  // --- Bought For Patterns ---
  if (boughtForCandidates.length > 0) {
    // 1. "<member or extra> के लिए"
    matchedBoughtFor = tryMatchAndStrip(
      boughtForCandidates,
      (pat) => new RegExp(`${UB_START}${pat}\\.?\\s*के\\s*लिए${UB_END}`, 'iu')
    );

    // 2. "<member or extra> ke liye"
    if (!matchedBoughtFor) {
      matchedBoughtFor = tryMatchAndStrip(
        boughtForCandidates,
        (pat) => new RegExp(`${UB_START}${pat}\\.?\\s*ke\\s*liye${UB_END}`, 'iu')
      );
    }

    // 3. "(bought for|for) <member or extra>"
    if (!matchedBoughtFor) {
      matchedBoughtFor = tryMatchAndStrip(
        boughtForCandidates,
        (pat) =>
          new RegExp(
            `${UB_START}(?:bought\\s+for|for)\\s+${pat}\\.?(?![\\p{L}\\p{N}])`,
            'iu'
          )
      );
    }
  }

  // --- Standalone Start/End Alias Fallback ---
  // Only runs when no explicit Paid By phrase matched AND sentence is NOT Udhaar (guarded above).
  // Matches explicit aliases (+ auto-expanded Latin/Devanagari acronym forms) at start (^) or end ($).
  if (!matchedPaidBy && memberProfiles.length > 0) {
    const aliasOnlyCandidates: AliasCandidate[] = [];
    const seenAliasKeys = new Set<string>();
    const pushAliasCand = (canonicalName: string, rawText: string, pattern: string, sortLen: number) => {
      const key = `${canonicalName}::${pattern}`;
      if (seenAliasKeys.has(key)) return;
      seenAliasKeys.add(key);
      aliasOnlyCandidates.push({ canonicalName, rawText, pattern, sortLen });
    };

    for (const profile of memberProfiles) {
      if (!profile?.name || !Array.isArray(profile.aliases)) continue;
      for (const alias of profile.aliases) {
        const trimmed = (alias || '').trim();
        if (trimmed.length < 2) continue;
        const aliasLower = trimmed.toLowerCase();
        if (RESERVED_ALIAS_TOKENS.has(aliasLower) || STANDALONE_GROCERY_UNIT_STOP_TOKENS.has(aliasLower)) {
          continue;
        }
        pushAliasCand(profile.name, trimmed, escapeRegExp(trimmed), trimmed.length);
        const strippedAcronym = trimmed.replace(/[\s.\-]/g, '');
        if (/^[A-Za-z]{2,6}$/.test(strippedAcronym)) {
          const expanded = expandLatinAcronymToDevanagariPatterns(strippedAcronym);
          for (const pat of expanded) {
            pushAliasCand(profile.name, trimmed, pat, Math.max(trimmed.length, strippedAcronym.length));
          }
        }
      }
    }

    aliasOnlyCandidates.sort((a, b) => b.sortLen - a.sortLen);
    const trimmedWorking = tidyCleanedText(working);

    for (const c of aliasOnlyCandidates) {
      // Check end of trimmed text first ("50 रुपये आलू ए बी आर", "100 रुपये शक्कर MRR")
      const endRe = new RegExp(`(?:^|\\s)${UB_START}(?:${c.pattern})\\.?\\s*$`, 'iu');
      if (endRe.test(trimmedWorking)) {
        const remainder = tidyCleanedText(trimmedWorking.replace(endRe, ' '));
        if (remainder.length > 0) {
          matchedPaidBy = c.canonicalName;
          working = remainder;
          break;
        }
      }
      // Check start of trimmed text ("एम आर आर 50 रुपये आलू", "MRR 50 rs potato")
      const startRe = new RegExp(`^\\s*(?:${c.pattern})\\.?${UB_END}(?:\\s|$)`, 'iu');
      if (startRe.test(trimmedWorking)) {
        const remainder = tidyCleanedText(trimmedWorking.replace(startRe, ' '));
        if (remainder.length > 0) {
          matchedPaidBy = c.canonicalName;
          working = remainder;
          break;
        }
      }
    }
  }

  // Keep reference to helper so TypeScript never warns about unused helper
  void buildCandidateAlternation;

  return {
    matchedPaidBy,
    matchedBoughtFor,
    cleanedText: tidyCleanedText(working),
  };
}

function makeAvatarInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || 'ME';
}

/**
 * Projects MemberProfile[] onto workspace-scoped Member[] records so existing
 * Transaction.paidByMemberId / boughtForMemberId, Family Khata, Reports, and CSV stay intact.
 */
export function syncMemberProfilesToWorkspaceMembers(
  profiles: MemberProfile[],
  existingWorkspaceMembers: Member[],
  workspaceId: string
): Member[] {
  const safeProfiles = sanitizeMemberProfiles(profiles) || cloneDefaultMemberProfiles();
  const byExactId = new Map<string, Member>();
  const byLowerName = new Map<string, Member>();

  for (const m of existingWorkspaceMembers) {
    byExactId.set(m.id, m);
    byLowerName.set(m.name.trim().toLowerCase(), m);
  }

  const usedIds = new Set<string>();
  const now = Date.now();

  return safeProfiles.map((profile, idx) => {
    const existing =
      byExactId.get(profile.id) ||
      existingWorkspaceMembers.find(
        (m) => !usedIds.has(m.id) && m.id.endsWith(`-${profile.id}`)
      ) ||
      existingWorkspaceMembers.find(
        (m) => !usedIds.has(m.id) && m.id.endsWith(profile.id)
      ) ||
      byLowerName.get(profile.name.toLowerCase());

    if (existing && !usedIds.has(existing.id)) {
      usedIds.add(existing.id);
      return {
        ...existing,
        workspaceId,
        name: profile.name,
        avatarInitials: existing.name === profile.name ? existing.avatarInitials : makeAvatarInitials(profile.name),
      };
    }

    const newId = `m-${workspaceId}-${profile.id}`;
    usedIds.add(newId);
    return {
      id: newId,
      workspaceId,
      name: profile.name,
      relationship: idx === 0 ? 'Self' : 'Family',
      avatarColorHex: AVATAR_COLORS[idx % AVATAR_COLORS.length],
      avatarInitials: makeAvatarInitials(profile.name),
      phoneNumber: '',
      isSelf: idx === 0,
      createdAt: now + idx,
    };
  });
}

export function findMemberIdByNameOrAlias(
  nameOrAlias: string | undefined | null,
  members: Member[],
  profiles: MemberProfile[]
): string | undefined {
  if (!nameOrAlias) return undefined;
  const resolved = resolveMemberAliasToFullName(nameOrAlias, profiles) || nameOrAlias.trim();
  const lower = resolved.toLowerCase();
  const byName = members.find((m) => m.name.trim().toLowerCase() === lower);
  if (byName) return byName.id;
  const profile = profiles.find((p) => p.name.trim().toLowerCase() === lower);
  if (profile) {
    const byIdSuffix = members.find(
      (m) => m.id === profile.id || m.id.endsWith(`-${profile.id}`) || m.id.endsWith(profile.id)
    );
    if (byIdSuffix) return byIdSuffix.id;
  }
  return undefined;
}
