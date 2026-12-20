import { Language, Transaction, Wallet, Workspace } from '../types';
import { formatIndianCurrency } from './formatters';
import {
  formatLocalYYYYMMDD,
  formatLocalYYYYMM,
  formatMilkQty,
  getMonthMilkSummary,
  loadMilkTrackerData,
  type MilkTrackerData,
} from './milkTracker';
import { normalizeItemName, sanitizePureItemName, stripEdgePostpositions } from './itemNameNormalizer';
import {
  extractMemberRolesFromText,
  getDefaultPaidByName,
  resolveMemberAliasToFullName,
  type MemberProfile,
} from './memberOptions';
import {
  extractBillingPeriodFromText,
  hasExplicitPaymentDay,
  stripMonthFromItemName,
} from './billingPeriodParser';

export type FastBotActionType =
  | 'ADD_ENTRY'
  | 'ADD_BATCH_ENTRIES'
  | 'ADD_UDHAAR'
  | 'SETTLE_UDHAAR'
  | 'DELETE_ENTRY'
  | 'NAVIGATE'
  | 'SWITCH_SPACE'
  | 'CHANGE_SETTING'
  | 'OPEN_SCANNER';

export type FastBotNavTab =
  | 'dashboard'
  | 'transactions'
  | 'family'
  | 'udhaar'
  | 'recurring'
  | 'calendar'
  | 'settings'
  | 'summary';

export interface FastBotCommand {
  type: FastBotActionType;
  payload?: Record<string, unknown>;
}

export interface FastBotLocalInput {
  query: string;
  lang: Language;
  wallets: Wallet[];
  transactions: Transaction[];
  monthlyExpense: number;
  monthlyIncome: number;
  totalBalance: number;
  activeWorkspaceName: string;
  milkData?: MilkTrackerData;
  now?: number;
  memberProfiles?: MemberProfile[];
  boughtForExtras?: string[];
  defaultPaidByMemberId?: string;
}

export interface OfflineBillCardItem {
  name: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  paymentMode: 'CASH' | 'UPI';
  paidBy?: string;
  boughtFor?: string;
}

export interface OfflineBillCard {
  title: string;
  items: OfflineBillCardItem[];
  grandTotal: number;
}

export type Layer1RouteResult =
  | {
      handled: true;
      reply: string;
      action?: FastBotCommand;
      undoable?: boolean;
      batchItems?: OfflineBillCardItem[];
      billCard?: OfflineBillCard;
    }
  | {
      handled: false;
    };

export function getOfflineGeneralChatReply(lang: Language): string {
  return lang === 'hi'
    ? 'अभी इंटरनेट बंद है — ऑफलाइन मोड में आप बोलकर/लिखकर एंट्री, मल्टी-आइटम बिल, बैलेंस, उधार, दूध का बिल और ML Kit बिल स्कैन चला सकते हैं। सामान्य AI चैट नेट आने पर चलेगी।'
    : "You're offline — in Offline Mode you can use voice/text entries, multi-item bills, balance, udhaar, milk bill, and ML Kit bill scan. General AI chat resumes when online.";
}

/**
 * Compact system prompt kept strictly under 120 words for minimal token latency.
 */
export const FAST_BOT_SYSTEM_PROMPT = `Fast Hisab AI for "Hisab Kitab". Reply briefly (1-2 sentences, ₹). Hindi: pure Devanagari only, no Roman Hinglish, no JSON.
Weights: पाव=250g(आधा=125,सवा=313,डेढ़/डेट=375,पौने2=438,ढाई=625,तीन=750,साढ़े3=875,पौने4=938), धड़ी=5kg, मन=40kg, कट्टा=Bag, बे=2(unit), रोकड़ा=cash.
STT/Math: 5o=50, 3:45किलो=3.75kg, "आज की डेट"=date. Total("2 किलो 30 रुपये"=₹30) vs rate("30 रुपये किलो"=₹60); skip missing/clock("4:30") price.
Optional 1 end line: [[CMD:{"type":"ADD_ENTRY|ADD_UDHAAR|SETTLE_UDHAAR|DELETE_ENTRY|NAVIGATE|SWITCH_SPACE|CHANGE_SETTING|OPEN_SCANNER","payload":{}}]]
ADD_ENTRY:{txType:"EXPENSE|INCOME",amount,itemName,paymentMode:"CASH|UPI"} ADD_UDHAAR:{txType:"UDHAAR_GIVEN|UDHAAR_TAKEN",amount,personName,paymentMode} SETTLE_UDHAAR:{personName,amount?} DELETE_ENTRY:{transactionId?,query?} NAVIGATE:{tab:"dashboard|transactions|family|udhaar|recurring|calendar|settings|summary"} SWITCH_SPACE:{spaceName} CHANGE_SETTING:{setting:"lang|appMode",value:"hi|en|simple|pro"} OPEN_SCANNER:{}`;

export interface ParsedVoiceEntry {
  status: 'valid' | 'incomplete' | 'not_entry';
  itemName?: string;
  quantity?: number;       // Rounded display quantity (e.g., 313 gm for 312.5 gm)
  exactGrams?: number;     // Exact grams used for math (e.g., 312.5 gm)
  unit?: string;
  amount?: number;
  rate?: number;
  paymentMode?: 'cash' | 'upi';
  weightLabel?: string;
  missingReason?: string;
  paidBy?: string;
  boughtFor?: string;
  billingPeriod?: string;
}

// Unicode-safe boundaries (NEVER use JS \b around Devanagari words)
const LB = '(?:^|[\\s,₹(/+-])';
const RB = '(?=$|[\\s,./!?)₹+-])';
const LB_CAP = '(^|[\\s,₹(/+-])';

const HINDI_NUM_WORDS: Record<string, number> = {
  'एक': 1, 'इक': 1, 'one': 1,
  'दो': 2, 'two': 2,
  'तीन': 3, 'three': 3,
  'चार': 4, 'four': 4,
  'पांच': 5, 'पाँच': 5, 'five': 5,
  'छह': 6, 'छः': 6, 'छे': 6, 'six': 6,
  'सात': 7, 'seven': 7,
  'आठ': 8, 'eight': 8,
  'नौ': 9, 'nine': 9,
  'दस': 10, 'ten': 10,
  'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'पन्द्रह': 15,
  'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'पैंतीस': 35, 'चालीस': 40, 'पैंतालीस': 45,
  'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'पचहत्तर': 75, 'अस्सी': 80, 'नब्बे': 90, 'सौ': 100,
};

const UNIT_MAP: Record<string, string> = {
  'किलोग्राम': 'kg', 'किलो': 'kg', 'किग्रा': 'kg', 'kgs': 'kg', 'kg': 'kg', 'kilo': 'kg', 'kilos': 'kg',
  'ग्राम': 'gm', 'ग्रा': 'gm', 'grams': 'gm', 'gram': 'gm', 'gms': 'gm', 'gm': 'gm', 'g': 'gm',
  'लीटर': 'Ltr', 'लिटर': 'Ltr', 'litres': 'Ltr', 'liters': 'Ltr', 'litre': 'Ltr', 'liter': 'Ltr', 'ltrs': 'Ltr', 'ltr': 'Ltr', 'l': 'Ltr',
  'मिलीलीटर': 'ml', 'मिली': 'ml', 'ml': 'ml',
  'पीस': 'Pcs', 'नग': 'Pcs', 'pieces': 'Pcs', 'piece': 'Pcs', 'pcs': 'Pcs', 'pc': 'Pcs',
  'पैकेट': 'Pkt', 'पैकिट': 'Pkt', 'पैक': 'Pkt', 'packets': 'Pkt', 'packet': 'Pkt', 'pkts': 'Pkt', 'pkt': 'Pkt', 'packs': 'Pkt', 'pack': 'Pkt',
  'कट्टा': 'Bag', 'बोरी': 'Bag', 'बैग': 'Bag', 'bags': 'Bag', 'bag': 'Bag',
  'दर्जन': 'Dozen', 'dozen': 'Dozen', 'doz': 'Dozen',
};

const UNIT_PATTERN = Object.keys(UNIT_MAP).sort((a, b) => b.length - a.length).join('|');
const ASCII_UNIT_PATTERN = 'kgs|kg|kilos|kilo|grams|gram|gms|gm|g|litres|liters|litre|liter|ltrs|ltr|l|ml|pieces|piece|pcs|pc|packets|packet|pkts|pkt|packs|pack|bags|bag|dozen|doz';
const NUM_WORD_PATTERN = Object.keys(HINDI_NUM_WORDS).sort((a, b) => b.length - a.length).join('|');
const WEIGHT_CONTEXT_UNITS = '(?:पाव|पाइया|पावा|पव्वा|किलो|किग्रा|किलोग्राम|ग्राम|लीटर|लिटर|सौ|हजार|दर्जन|धड़ी|मन|कट्टा|बोरी|बैग|kg|kgs|kilo|gm|g|ltr|litre|liter|dozen)';
const CLOCK_WEIGHT_UNITS = '(?:पाव|किलो|किग्रा|किलोग्राम|kg|kgs|kilo|लीटर|लिटर|ltr|litre|liter|दर्जन|dozen)';

function parseNumToken(token: string): number {
  const t = token.trim().toLowerCase();
  return HINDI_NUM_WORDS[t] !== undefined ? HINDI_NUM_WORDS[t] : parseFloat(t);
}

/**
 * Context-Safe Pre-Normalization Pipeline (Exact Order):
 * 1. Devanagari digits & Unicode fractions
 * 2. STT letter-zero typo fix (e.g., "5o kilo" -> "50 kilo")
 * 3. Context-aware STT mishearing fixes ("डेट पाव" -> "डेढ़ पाव", never touching "आज की डेट")
 * 4. Google STT clock-time weight conversion ("3:45 किलो" -> "3.75 किलो")
 * 5. Spoken Hindi/Marwari/Hinglish hundreds & thousands
 */
function normalizeDigits(input: string): string {
  const devMap: Record<string, string> = {
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  };

  // Step 1: Digits & Unicode Fractions
  let s = String(input || '')
    .replace(/[०-९]/g, (d) => devMap[d] || d)
    .replace(/(\d+)\s*½/g, '$1.5')
    .replace(/½/g, '0.5')
    .replace(/(\d+)\s*¼/g, '$1.25')
    .replace(/¼/g, '0.25')
    .replace(/(\d+)\s*¾/g, '$1.75')
    .replace(/¾/g, '0.75')
    .trim();

  if (!s) return '';

  // Step 2: STT Letter-Zero Typo Fix ("5o kilo" -> "50 kilo")
  s = s.replace(
    new RegExp(`${LB_CAP}(\\d+)[oO](?=\\s|$|kg|kilo|gm|g|ltr|litre|liter|rs|₹)`, 'gi'),
    '$1$20'
  );

  // Step 2b: Standalone Hindi-script English count words (Unicode-bounded so "वनस्पति घी" is untouched)
  const hindiScriptEnglishCounts: Array<[string, string]> = [
    ['वन', '1'],
    ['टू', '2'],
    ['थ्री', '3'],
    ['फ़ोर', '4'],
    ['फोर', '4'],
    ['फ़ाइव', '5'],
    ['फाइव', '5'],
    ['सिक्स', '6'],
    ['सेवन', '7'],
    ['एट', '8'],
    ['नाइन', '9'],
    ['टेन', '10'],
  ];
  for (const [word, digit] of hindiScriptEnglishCounts) {
    s = s.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'gu'),
      digit
    );
  }

  // Step 3: Context-Aware STT Mishearing Fixes
  // "डेट/डेड/डेढ/देढ़/dedh" -> "डेढ़" ONLY when followed by whitespace + unit/weight/scale word
  s = s.replace(
    new RegExp(`${LB_CAP}(?:डेट|डेड|डेढ|देढ़|देढ|dedh|derh|ded)(?=\\s+${WEIGHT_CONTEXT_UNITS}${RB})`, 'gi'),
    '$1डेढ़'
  );
  // Marwari "बे/दुई" -> "2" ONLY when followed by whitespace + unit/weight/scale word (never "बेसन"/"बेचा")
  s = s.replace(
    new RegExp(`${LB_CAP}(?:बे|दुई)(?=\\s+${WEIGHT_CONTEXT_UNITS}${RB})`, 'gi'),
    '$12'
  );
  // Offline Hindi STT: "दड़ी|धडी" -> "धड़ी" ONLY when preceded by a digit or Hindi count word
  s = s.replace(
    new RegExp(`${LB_CAP}(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s*(?:दड़ी|धडी)${RB}`, 'gi'),
    '$1$2 धड़ी'
  );
  // Hindi/Marwari/Hinglish weight & fraction variants with Unicode-safe boundaries
  s = s
    .replace(new RegExp(`${LB_CAP}(?:दाई|धाई|अढ़ाई|अढाई|dhai|adhai)${RB}`, 'gi'), '$1ढाई')
    .replace(new RegExp(`${LB_CAP}(?:सबा|सवाँ|sava|sawa)${RB}`, 'gi'), '$1सवा')
    .replace(new RegExp(`${LB_CAP}(?:पोने|पोना|पौना|पौनो|पाउने|paune|pauna|pone|pona)${RB}`, 'gi'), '$1पौने')
    .replace(new RegExp(`${LB_CAP}(?:साढे|साडे|साड़े|sadhe|saadhe|sade)${RB}`, 'gi'), '$1साढ़े')
    .replace(new RegExp(`${LB_CAP}(?:आधो|आदो|आधी|आधे|aadha|adha|aadhi)${RB}`, 'gi'), '$1आधा')
    .replace(new RegExp(`${LB_CAP}(?:पाइया|पईया|पावा|पाओ|पाऊ|पव्वा|पावभर|paav|pav|pao|pau|pauwa)${RB}`, 'gi'), '$1पाव');

  // Step 4: Google STT Clock-Time Weight Conversion ("3:45 किलो" -> "3.75 किलो", "1:30 किलो" -> "1.5 किलो")
  s = s.replace(
    new RegExp(`${LB_CAP}(\\d+):(15|30|45)(?=\\s*${CLOCK_WEIGHT_UNITS}${RB})`, 'gi'),
    (_full, prefix: string, hStr: string, mStr: string) => {
      const h = parseInt(hStr, 10);
      const frac = mStr === '15' ? 0.25 : mStr === '30' ? 0.5 : 0.75;
      return `${prefix}${h + frac}`;
    }
  );

  // Step 5: Spoken Hindi/Marwari/Hinglish Hundreds & Thousands (Longest phrases FIRST)
  const numTok = `(?:\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})`;
  const safeParse = (tok: string) => {
    const n = parseNumToken(tok);
    return Number.isFinite(n) ? n : NaN;
  };

  // Thousands first
  s = s
    .replace(new RegExp(`${LB_CAP}सवा\\s+हजार${RB}`, 'gi'), '$11250')
    .replace(new RegExp(`${LB_CAP}डेढ़\\s+हजार${RB}`, 'gi'), '$11500')
    .replace(new RegExp(`${LB_CAP}ढाई\\s+हजार${RB}`, 'gi'), '$12500')
    .replace(new RegExp(`${LB_CAP}साढ़े\\s+(${numTok})\\s+हजार${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 1000 + 500}` : _m;
    })
    .replace(new RegExp(`${LB_CAP}पौने\\s+(${numTok})\\s+हजार${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 1000 - 250}` : _m;
    })
    .replace(new RegExp(`${LB_CAP}(${numTok})\\s+हजार${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 1000}` : _m;
    });

  // Hundreds next
  s = s
    .replace(new RegExp(`${LB_CAP}पौने\\s+(?:दो|2)\\s+सौ${RB}`, 'gi'), '$1175')
    .replace(new RegExp(`${LB_CAP}सवा\\s+सौ${RB}`, 'gi'), '$1125')
    .replace(new RegExp(`${LB_CAP}डेढ़\\s+सौ${RB}`, 'gi'), '$1150')
    .replace(new RegExp(`${LB_CAP}ढाई\\s+सौ${RB}`, 'gi'), '$1250')
    .replace(new RegExp(`${LB_CAP}सवा\\s+(${numTok})\\s+सौ${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 100 + 25}` : _m;
    })
    .replace(new RegExp(`${LB_CAP}साढ़े\\s+(${numTok})\\s+सौ${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 100 + 50}` : _m;
    })
    .replace(new RegExp(`${LB_CAP}पौने\\s+(${numTok})\\s+सौ${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 100 - 25}` : _m;
    })
    .replace(new RegExp(`${LB_CAP}(${numTok})\\s+सौ${RB}`, 'gi'), (_m, pre, nStr) => {
      const n = safeParse(nStr);
      return Number.isFinite(n) ? `${pre}${n * 100}` : _m;
    });

  return s.replace(/\s+/g, ' ').trim();
}

export const normalizeHindiNumbers = normalizeDigits;

function resolveUnit(phrase: string): string {
  if (/(?:लीटर|लिटर|ltr|litre|liter)/i.test(phrase)) return 'Ltr';
  if (/(?:दर्जन|dozen|doz)/i.test(phrase)) return 'Dozen';
  return 'kg';
}

// Strict longest-first Marwari / Hindi / Hinglish / English Paav, Bulk & Fraction extractor
export function extractMarwariWeight(workingInput: string): {
  remaining: string;
  found: boolean;
  displayQty: number;
  exactKg: number;
  unit: string;
  label?: string;
} {
  let working = workingInput;
  const kgLtrDozenPat = '(?:किलोग्राम|किलो|किग्रा|kgs|kg|kilos|kilo|लीटर|लिटर|litres|liters|litre|liter|ltrs|ltr|दर्जन|dozen|doz)';

  const exactPaavRules: Array<{ regex: RegExp; grams: number; unit?: string; displayQty?: number; label: string }> = [
    // 1. Compound & longest Paav phrases FIRST (critical!)
    { regex: new RegExp(`${LB}पौने\\s*(?:चार|4)\\s*पाव${RB}`, 'i'), grams: 937.5, label: 'पौने चार पाव' },
    { regex: new RegExp(`${LB}साढ़े\\s*(?:तीन|3)\\s*पाव${RB}`, 'i'), grams: 875, label: 'साढ़े तीन पाव' },
    { regex: new RegExp(`${LB}सवा\\s*(?:तीन|3)\\s*पाव${RB}`, 'i'), grams: 812.5, label: 'सवा तीन पाव' },
    { regex: new RegExp(`${LB}पौने\\s*(?:तीन|3)\\s*पाव${RB}`, 'i'), grams: 687.5, label: 'पौने तीन पाव' },
    { regex: new RegExp(`${LB}(?:सवा\\s*आधा\\s*(?:किलो|kg)|ढाई\\s*पाव)${RB}`, 'i'), grams: 625, label: 'ढाई पाव' },
    { regex: new RegExp(`${LB}सवा\\s*(?:दो|2)\\s*पाव${RB}`, 'i'), grams: 562.5, label: 'सवा दो पाव' },
    { regex: new RegExp(`${LB}पौने\\s*(?:दो|2)\\s*पाव${RB}`, 'i'), grams: 437.5, label: 'पौने दो पाव' },
    { regex: new RegExp(`${LB}डेढ़\\s*पाव${RB}`, 'i'), grams: 375, label: 'डेढ़ पाव' },
    { regex: new RegExp(`${LB}सवा\\s*पाव${RB}`, 'i'), grams: 312.5, label: 'सवा पाव' },
    { regex: new RegExp(`${LB}आधा\\s*पाव${RB}`, 'i'), grams: 125, label: 'आधा पाव' },
    { regex: new RegExp(`${LB}(?:चार|4)\\s*पाव${RB}`, 'i'), grams: 1000, unit: 'kg', displayQty: 1, label: 'एक किलो' },
    { regex: new RegExp(`${LB}(?:तीन|3)\\s*पाव${RB}`, 'i'), grams: 750, label: 'तीन पाव' },
    { regex: new RegExp(`${LB}(?:दो|2)\\s*पाव${RB}`, 'i'), grams: 500, label: 'आधा किलो' },
    { regex: new RegExp(`${LB}(?:एक|1)\\s*पाव${RB}`, 'i'), grams: 250, label: '1 पाव' },
    { regex: new RegExp(`${LB}पाव(?:\\s*भर|\\s*किलो)?(?!\\s*भाजी|\\s*bhaji)${RB}`, 'i'), grams: 250, label: '1 पाव' },
  ];

  for (const rule of exactPaavRules) {
    const m = working.match(rule.regex);
    if (m) {
      working = working.replace(m[0], ' ');
      const unit = rule.unit ?? 'gm';
      const displayQty = rule.displayQty ?? Math.round(rule.grams);
      return { remaining: working, found: true, displayQty, exactKg: rule.grams / 1000, unit, label: rule.label };
    }
  }

  // 2. Decimal/Numeric Paav (e.g. "3.75 पाव" from "3:45 पाव")
  const numPaavMatch = working.match(new RegExp(`${LB}(\\d+(?:\\.\\d+)?)\\s*पाव${RB}`, 'i'));
  if (numPaavMatch) {
    const count = parseFloat(numPaavMatch[1]);
    const grams = count * 250;
    working = working.replace(numPaavMatch[0], ' ');
    return {
      remaining: working,
      found: true,
      displayQty: Math.round(grams),
      exactKg: grams / 1000,
      unit: 'gm',
      label: `${count} पाव`,
    };
  }

  // 3. Traditional Marwari/Rajasthani Bulk Units & Standard Fractions
  const kiloRules: Array<{ regex: RegExp; calc: (m: RegExpMatchArray) => { qty: number; u: string; label?: string } }> = [
    // Marwari bulk units: धड़ी = 5 kg, मन = 40 kg
    {
      regex: new RegExp(`${LB}(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s*धड़ी${RB}`, 'i'),
      calc: (m) => {
        const n = parseNumToken(m[1]);
        return { qty: n * 5, u: 'kg', label: `${n} धड़ी` };
      },
    },
    {
      regex: new RegExp(`${LB}धड़ी${RB}`, 'i'),
      calc: () => ({ qty: 5, u: 'kg', label: '1 धड़ी' }),
    },
    {
      regex: new RegExp(`${LB}(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s*मन${RB}`, 'i'),
      calc: (m) => {
        const n = parseNumToken(m[1]);
        return { qty: n * 40, u: 'kg', label: `${n} मन` };
      },
    },
    {
      regex: new RegExp(`${LB}मन${RB}`, 'i'),
      calc: () => ({ qty: 40, u: 'kg', label: '1 मन' }),
    },
    // English multi-word fractions
    {
      regex: new RegExp(`${LB}(two\\s+and\\s+a\\s+half)\\s*${kgLtrDozenPat}${RB}`, 'i'),
      calc: (m) => ({ qty: 2.5, u: resolveUnit(m[0]), label: m[1] }),
    },
    {
      regex: new RegExp(`${LB}(one\\s+and\\s+a\\s+half)\\s*${kgLtrDozenPat}${RB}`, 'i'),
      calc: (m) => ({ qty: 1.5, u: resolveUnit(m[0]), label: m[1] }),
    },
    {
      regex: new RegExp(`${LB}(three\\s+quarters?|3\\s*\\/\\s*4)\\s*${kgLtrDozenPat}${RB}`, 'i'),
      calc: (m) => ({ qty: 0.75, u: resolveUnit(m[0]), label: m[1] }),
    },
    {
      regex: new RegExp(`${LB}(quarter|1\\s*\\/\\s*4)\\s*${kgLtrDozenPat}${RB}`, 'i'),
      calc: (m) => ({ qty: 0.25, u: resolveUnit(m[0]), label: m[1] }),
    },
    {
      regex: new RegExp(`${LB}(half)\\s*${kgLtrDozenPat}${RB}`, 'i'),
      calc: (m) => ({ qty: 0.5, u: resolveUnit(m[0]), label: m[1] }),
    },
    // Hindi compound fractions
    {
      regex: new RegExp(`${LB}साढ़े\\s*(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s*(${kgLtrDozenPat})${RB}`, 'i'),
      calc: (m) => ({ qty: parseNumToken(m[1]) + 0.5, u: resolveUnit(m[2]) }),
    },
    {
      regex: new RegExp(`${LB}सवा\\s*(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s*(${kgLtrDozenPat})${RB}`, 'i'),
      calc: (m) => ({ qty: parseNumToken(m[1]) + 0.25, u: resolveUnit(m[2]) }),
    },
    {
      regex: new RegExp(`${LB}पौने\\s*(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s*(${kgLtrDozenPat})${RB}`, 'i'),
      calc: (m) => ({ qty: Math.max(0.25, parseNumToken(m[1]) - 0.25), u: resolveUnit(m[2]) }),
    },
    {
      regex: new RegExp(`${LB}(आधा|डेढ़|ढाई|सवा|पौने)\\s*(${kgLtrDozenPat})${RB}`, 'i'),
      calc: (m) => {
        const map: Record<string, number> = {
          'आधा': 0.5,
          'डेढ़': 1.5,
          'ढाई': 2.5,
          'सवा': 1.25,
          'पौने': 0.75,
        };
        return { qty: map[m[1]] ?? 0.5, u: resolveUnit(m[2]), label: `${m[1]} ${m[2]}` };
      },
    },
    // Zero-space ASCII units like "500g", "2kg", "1.5ltr", "250ml"
    {
      regex: new RegExp(`${LB}(\\d+(?:\\.\\d+)?)(${ASCII_UNIT_PATTERN})${RB}`, 'i'),
      calc: (m) => ({ qty: parseFloat(m[1]), u: UNIT_MAP[m[2].toLowerCase()] || m[2] }),
    },
    // Standard "<num> <unit>"
    {
      regex: new RegExp(`${LB}(\\d+(?:\\.\\d+)?|${NUM_WORD_PATTERN})\\s+(${UNIT_PATTERN})${RB}`, 'i'),
      calc: (m) => ({ qty: parseNumToken(m[1]), u: UNIT_MAP[m[2].toLowerCase()] || m[2] }),
    },
    // Compact Devanagari/ASCII unit directly after number
    {
      regex: new RegExp(`${LB}(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})${RB}`, 'i'),
      calc: (m) => ({ qty: parseFloat(m[1]), u: UNIT_MAP[m[2].toLowerCase()] || m[2] }),
    },
  ];

  for (const rule of kiloRules) {
    const m = working.match(rule.regex);
    if (m) {
      const { qty, u, label } = rule.calc(m);
      working = working.replace(m[0], ' ');
      const exactKg = (u === 'gm' || u === 'ml') ? qty / 1000 : qty;
      const displayQty = (u === 'gm' || u === 'ml') ? Math.round(qty) : qty;
      return { remaining: working, found: true, displayQty, exactKg, unit: u, label };
    }
  }

  return { remaining: working, found: false, displayQty: 1, exactKg: 1, unit: 'Pcs' };
}

// 0ms Exact Local Math & Rate Calculator (Stops LLM addition/subtraction/rate hallucinations)
export function evaluateLocalShopMath(rawInput: string): string | null {
  const text = normalizeDigits(rawInput);
  if (!text) return null;

  // A. Direct arithmetic calculation: "250 + 375 - 120", "45 गुना 8", "500 भाग 4"
  const mathExpr = ` ${text} `
    .replace(/(?:कितना|कितने|होगा|होते|हैं|बताओ|calculate|calc|=|\?)/gi, ' ')
    .replace(new RegExp(`${LB_CAP}(?:जोड़|प्लस|plus)${RB}`, 'gi'), '$1 + ')
    .replace(new RegExp(`${LB_CAP}(?:घटा|माइनस|बाकी|minus)${RB}`, 'gi'), '$1 - ')
    .replace(new RegExp(`${LB_CAP}(?:गुणा|गुना|into|x|×)${RB}`, 'gi'), '$1 * ')
    .replace(new RegExp(`${LB_CAP}(?:भाग|बटा|divide|÷)${RB}`, 'gi'), '$1 / ')
    .replace(/(\d)\s*[×xX]\s*(\d)/g, '$1 * $2')
    .replace(/(\d)\s*÷\s*(\d)/g, '$1 / $2')
    .replace(/\s+/g, ' ')
    .trim();

  if (/^[\d.\s+\-*/()]+$/.test(mathExpr) && /[+\-*/]/.test(mathExpr)) {
    try {
      const result = Function(`"use strict"; return (${mathExpr})`)();
      if (typeof result === 'number' && Number.isFinite(result)) {
        const cleanRes = Number.isInteger(result) ? result : Number(result.toFixed(2));
        return `🧮 ${mathExpr.replace(/\*/g, '×').replace(/\//g, '÷')} = ${cleanRes}`;
      }
    } catch {
      // fall through
    }
  }

  // B. Weight × Rate price question (without saving entry): e.g. "सवा पाव 80 रुपये किलो कितना होगा?"
  if (/(कितना|कितने|भाव|कीमत|price|cost|total|बताओ|होगा|होता|\?)/i.test(text) && !/(लिखो|जोड़ो|डालो|ऐड|add|save)/i.test(text)) {
    const wt = extractMarwariWeight(` ${text} `);
    const rateMatch = wt.remaining.match(
      /(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:रुपये|रुपए|रूपये|रु\.?|rupees?|₹|rs\.?)?\s*(?:प्रति|पर|\/|के भाव|वाला)?\s*(?:किलो|किग्रा|kg|kilo|लीटर|लिटर|ltr|भाव)/i
    );
    if (wt.found && rateMatch) {
      const rate = parseFloat(rateMatch[1]);
      const exactPrice = rate * wt.exactKg;
      const roundedPrice = Math.round(exactPrice);
      const wtDesc = wt.unit === 'gm' ? `~${wt.displayQty} gm` : `${wt.displayQty} ${wt.unit}`;
      return `🧮 ${wt.label ? `${wt.label} (${wtDesc})` : wtDesc} × ₹${rate}/${wt.unit === 'Ltr' ? 'Ltr' : 'kg'} = ₹${roundedPrice} (सटीक: ₹${exactPrice.toFixed(2)})`;
    }
  }

  return null;
}

export function parseLocalShopEntry(
  rawInput: string,
  appLang: 'hi' | 'en' = 'hi',
  options?: {
    memberProfiles?: MemberProfile[];
    boughtForExtras?: string[];
  }
): ParsedVoiceEntry {
  const normalizedInput = normalizeDigits(rawInput);
  if (!normalizedInput) return { status: 'not_entry' };

  // 0. Extract member Paid By / Bought For roles first (protected by Udhaar guard inside helper)
  const roleExtraction =
    options?.memberProfiles && options.memberProfiles.length > 0
      ? extractMemberRolesFromText(
          normalizedInput,
          options.memberProfiles,
          options.boughtForExtras
        )
      : { cleanedText: normalizedInput, matchedPaidBy: undefined, matchedBoughtFor: undefined };
  const roleText = roleExtraction.cleanedText;
  if (!roleText) return { status: 'not_entry' };

  // 0b. Extract monthly billing period AFTER member roles & BEFORE nonEntryPattern/qty/amount
  const billingExtraction = extractBillingPeriodFromText(roleText);
  const text = billingExtraction.cleanedText;
  if (!text) return { status: 'not_entry' };

  // 1. Do not intercept questions, navigation, Udhaar, or income commands
  const nonEntryPattern = /(बताओ|कितना|कितने|क्या|कहाँ|कब|दिखाओ|खोलो|बैलेंस|बेलेंस|बैलंस|balans|balance|total|today|आज का|महीने|महिने|माह|हफ्ते|उधार|उदार|उधारी|udhaar|udhar|बाकी|खाते में|खाता|सेटेल|settle|माफ|हटाओ|डिलीट|delete|स्कैन|scan|आए|मिले|सैलरी|salary|income|received|वापस|wapas|क्यों|why|compare)/i;
  if (nonEntryPattern.test(text)) {
    return { status: 'not_entry' };
  }

  let working = ` ${text} `;

  // 2. Extract Payment Mode
  let paymentMode: 'cash' | 'upi' = 'cash';
  const upiRegex = new RegExp(`${LB}(?:upi|यूपीआई|ऑनलाइन|online|bank|बैंक|फोनपे|phonepe|gpay|गूगल\\s*पे|paytm|पेटीएम)${RB}`, 'gi');
  const cashRegex = new RegExp(`${LB}(?:cash|कैश|नकद|नकदी|नगद|रोकड़ा|रोकड़ा|rokda|nakad)${RB}`, 'gi');
  if (upiRegex.test(working)) {
    paymentMode = 'upi';
    working = working.replace(upiRegex, ' ');
  } else {
    working = working.replace(cashRegex, ' ');
  }

  // 3. Extract primary Marwari/Hindi/English weight FIRST so a second "<num> किलो" is cleanly recognized as rate-per-unit
  const wt = extractMarwariWeight(working);
  const quantity = wt.displayQty;
  const unit = wt.unit;
  const hasQtyUnit = wt.found;
  const exactKg = wt.exactKg;
  const exactGrams =
    hasQtyUnit && (unit === 'gm' || unit === 'ml')
      ? Number((exactKg * 1000).toFixed(2))
      : undefined;
  working = wt.remaining;

  // 3b. Strip redundant duplicate weight tokens (e.g. "तीन पाव शक्कर 750 ग्राम 40 रुपए" -> never treat 750 as ₹750)
  // Note: strictly gm/g/ml ONLY so implicit rates like "80 किलो" continue to work untouched.
  if (hasQtyUnit) {
    const redundantGramRegex = new RegExp(
      `${LB}\\d+(?:\\.\\d+)?\\s*(?:ग्राम|ग्रा\\.?|gm|gms|grams?|g|ml|मिली|मिलीलीटर|मिलीलिटर)${RB}`,
      'gi'
    );
    working = working.replace(redundantGramRegex, ' ');
  }

  // 4. Disambiguate Per-Unit Rate vs Total Price on the remaining text
  let explicitRate: number | undefined;
  const rateUnitPattern = '(?:किलोग्राम|किलो|किग्रा|kgs|kg|kilos|kilo|लीटर|लिटर|litres|liters|litre|liter|ltrs|ltr|दर्जन|dozen|doz|पैकेट|पैकिट|पैक|packets|packet|pkts|pkt|packs|pack|पीस|नग|pcs|pc)';
  const rateCurrencyWords = '(?:रुपये|रुपए|रूपये|रुपीस|रुपीज़|रुपीज|रु\\.?|ruppes|rupes|rupis|rupaye|rupaiye|rupay|rupees?|rupee|₹|rs\\.?)';
  const explicitRateRegex = new RegExp(
    `(?:(?:₹|rs\\.?|inr)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\\/|प्रति|पर|per|each|@|के भाव|भाव|वाला)?\\s*${rateUnitPattern}${RB})|` +
      `(?:(?:₹|rs\\.?|inr)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:प्रति|पर|per|each|@)(?:\\s+${rateCurrencyWords})?${RB})|` +
      `(?:${LB}(\\d+(?:\\.\\d+)?)\\s*${rateCurrencyWords}\\s*(?:प्रति|पर|per|each|\\/|के भाव|भाव|वाला)?\\s*${rateUnitPattern}${RB})|` +
      `(?:${LB}(\\d+(?:\\.\\d+)?)\\s*${rateCurrencyWords}\\s*(?:प्रति|पर|per|each|@)(?:\\s+${rateCurrencyWords})?${RB})|` +
      `(?:${LB}(\\d+(?:\\.\\d+)?)\\s*(?:के भाव|रुपये भाव|per\\s*kg|\\/kg|\\/ltr|\\/pkt|प्रति|पर|per|each)${RB})`,
    'i'
  );
  const rateMatch = working.match(explicitRateRegex);
  if (rateMatch) {
    const rNum = rateMatch[1] || rateMatch[2] || rateMatch[3] || rateMatch[4] || rateMatch[5];
    if (rNum) {
      explicitRate = parseFloat(rNum);
      working = working.replace(rateMatch[0], ' ');
    }
  }

  // Implicit per-unit rate when primary weight was already extracted (e.g. "पौने चार पाव टमाटर 80 किलो")
  if (!explicitRate && hasQtyUnit) {
    const implicitRateRegex = new RegExp(
      `${LB}(\\d+(?:\\.\\d+)?)\\s*(?:वाला\\s*)?${rateUnitPattern}${RB}`,
      'i'
    );
    const implicitMatch = working.match(implicitRateRegex);
    if (implicitMatch && implicitMatch[1]) {
      explicitRate = parseFloat(implicitMatch[1]);
      working = working.replace(implicitMatch[0], ' ');
    }
  }

  // Convert remaining standalone spoken number words (e.g. "बीस रुपये") before extracting total rupee amount
  const remainingWordRegex = new RegExp(`${LB_CAP}(${NUM_WORD_PATTERN})${RB}`, 'gi');
  working = working.replace(remainingWordRegex, (_m, pre: string, w: string) => {
    const val = HINDI_NUM_WORDS[w.toLowerCase()];
    return val !== undefined ? `${pre}${val}` : _m;
  });

  // 5. Compute Amount from Rate OR extract Total Price (with ambiguous clock-time guard)
  let amount: number | undefined;
  if (explicitRate && explicitRate > 0) {
    amount = hasQtyUnit
      ? Number((explicitRate * exactKg).toFixed(2))
      : explicitRate;
  } else {
    // Priority 1: Explicit Currency ("₹300", "300 रुपये", "100 rupees", "rs 50")
    const currencyPrefixMatch = working.match(
      new RegExp(`${LB}(?:₹|rs\\.?|inr)\\s*(\\d+(?:\\.\\d+)?)(?!:)`, 'i')
    );
    const currencySuffixMatch = !currencyPrefixMatch
      ? working.match(
          new RegExp(`(?<!:)${LB}(\\d+(?:\\.\\d+)?)\\s*(?:रुपये|रुपए|रूपये|रुपीस|रुपीज़|रुपीज|रुपया|रु\\.?|ruppes|rupes|rupis|rupaye|rupaiye|rupay|rupees?|rupee|rs\\.?|₹)${RB}`, 'i')
        )
      : null;

    if (currencyPrefixMatch?.[1]) {
      amount = parseFloat(currencyPrefixMatch[1]);
      working = working.replace(currencyPrefixMatch[0], ' ');
    } else if (currencySuffixMatch?.[1]) {
      amount = parseFloat(currencySuffixMatch[1]);
      working = working.replace(currencySuffixMatch[0], ' ');
    } else {
      // Priority 2: Ambiguous Clock-Time Guard (e.g. "3:45 किलो शक्कर 4:30" -> NEVER split 4:30 into ₹4/₹3)
      const clockMatch = working.match(/\d+:\d+/);
      if (clockMatch) {
        return {
          status: 'incomplete',
          weightLabel: wt.label,
          missingReason: `⚠️ कीमत साफ नहीं मिली ("${clockMatch[0]}") — कृपया रुपये साफ़ बोलें या लिखें`,
        };
      }

      // Priority 3: Standalone Bare Number (strictly bounded, never glued to letters or colons)
      const bareMatch = working.match(
        new RegExp(`(?:^|[\\s,(₹])(\\d+(?:\\.\\d+)?)(?=$|[\\s,.)!?₹])`)
      );
      if (bareMatch?.[1]) {
        amount = parseFloat(bareMatch[1]);
        working = working.replace(bareMatch[0], ' ');
      }
    }
  }

  // 5b. Safe Repeated-Currency Deduplication (e.g. "₹22 के तास 22 रुपए के" -> strips repeated "22 रुपए" ONLY)
  // NEVER strips partial digits (e.g. 220) and NEVER strips bare numbers belonging to quantity/weight.
  if (amount && Number.isFinite(amount) && amount > 0) {
    const amountStr = Number.isInteger(amount) ? String(amount) : String(amount);
    const escAmt = amountStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const repeatPrefixCurrency = new RegExp(
      `(?:^|(?<=[\\s,/+-]))(?:₹|rs\\.?|inr)\\s*${escAmt}(?=$|[\\s,./!?)₹+-])`,
      'gi'
    );
    const repeatSuffixCurrency = new RegExp(
      `(?:^|(?<=[\\s,/+-]))${escAmt}\\s*(?:रुपये|रुपए|रूपये|रुपीस|रुपीज़|रुपीज|रुपया|रु\\.?|ruppes|rupes|rupis|rupaye|rupaiye|rupay|rupees?|rupee|rs\\.?|₹)(?=$|[\\s,./!?)₹+-])`,
      'gi'
    );
    working = working.replace(repeatPrefixCurrency, ' ').replace(repeatSuffixCurrency, ' ');
  }

  // 6. Clean remaining text for Item Name (preserving middle postpositions in phrases like "ताश के पत्ते" / "दूध का बिल")
  const multiWordPhrases = new RegExp(
    `${LB}(?:ले\\s*आयो|लिख\\s*दे|लिख\\s*दो|जोड़\\s*दे|जोड़\\s*दो|बिल\\s*बनाओ|बिल\\s*बना\\s*दो|बिल\\s*बना|bill\\s*banao|bill\\s*bana|make\\s*(?:a\\s+)?bill|के\\s*लिए|ऐड\\s*करो)${RB}`,
    'gi'
  );
  // Keep standalone postpositions (का/की/के/को/में/से/पर) out of global removal so edge-only trimming handles them safely
  const fillerWords = new RegExp(
    `${LB}(?:ruppes|rupes|rupis|rupaye|rupaiye|rupay|rupees?|rupee|rs\\.?|रुपये|रुपए|रूपये|रुपीस|रुपीज़|रुपीज|रुपया|रु\\.?|लिया|ली|लिए|लिये|लियो|लायो|खरीदा|खरीदी|खरीदे|खरीदियो|खरीद्यो|दियो|दिया|लाया|लाए|लिखो|जोड़ो|डालो|खर्च|खर्चा|खरच|भाव|रेट|add|paid|spent|bought|for|of|₹)${RB}`,
    'gi'
  );
  const strayUnitWords = new RegExp(
    `${LB}(?:ग्राम|ग्रा\\.?|किलोग्राम|किलो|किग्रा|लीटर|लिटर|मिलीलीटर|मिली|gms|gm|grams?|kg|kgs|kilos|kilo|ltrs|ltr|ml|pcs|g)${RB}`,
    'gi'
  );
  const cleanedRawItem = working
    .replace(multiWordPhrases, ' ')
    .replace(fillerWords, ' ')
    .replace(strayUnitWords, ' ')
    .replace(/[₹,.:;!?-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const itemName = sanitizePureItemName(cleanedRawItem, {
    extractedUnit: hasQtyUnit ? unit : undefined,
  });

  // 7. Zero-Garbage Save Guards
  const isOnlyUnitWord = itemName !== '' && Boolean(UNIT_MAP[itemName.toLowerCase()]);

  if (hasQtyUnit && (!amount || amount <= 0)) {
    const qtyLabel =
      exactGrams !== undefined && exactGrams !== quantity
        ? `${wt.label ? `${wt.label} (~${quantity} ${unit})` : `~${quantity} ${unit}`}`
        : `${wt.label ? `${wt.label} (${quantity} ${unit})` : `${quantity} ${unit}`}`;
    const label = itemName && !isOnlyUnitWord ? `${itemName} (${qtyLabel})` : qtyLabel;
    return {
      status: 'incomplete',
      weightLabel: wt.label,
      missingReason: `⚠️ "${label}" की कीमत नहीं मिली। कृपया रुपये भी बताएं — जैसे: "10 किलो आलू 500 रुपये"`,
    };
  }

  if (!amount || amount <= 0) {
    return { status: 'not_entry' };
  }

  if (!itemName || isOnlyUnitWord) {
    const qtyHint = hasQtyUnit ? `${quantity} ${unit} ` : '';
    return {
      status: 'incomplete',
      weightLabel: wt.label,
      missingReason: hasQtyUnit
        ? `⚠️ सामान का नाम नहीं मिला — कृपया लिखें कि ${qtyHint}(₹${amount}) किस सामान के हैं?`
        : `⚠️ ₹${amount} के लिए सामान का नाम नहीं मिला। कृपया नाम भी बताएं — जैसे: "₹${amount} चाय"`,
    };
  }

  if (/\d/.test(itemName)) {
    return { status: 'not_entry' };
  }

  const normalizedItemName = normalizeItemName(itemName, appLang) || itemName;

  const finalRate = explicitRate
    ? explicitRate
    : (exactKg > 0 ? Number((amount / exactKg).toFixed(2)) : amount);

  return {
    status: 'valid',
    itemName: normalizedItemName,
    quantity,
    exactGrams,
    unit,
    amount: Number(amount.toFixed(2)),
    rate: finalRate,
    paymentMode,
    weightLabel: wt.label,
    ...(roleExtraction.matchedPaidBy ? { paidBy: roleExtraction.matchedPaidBy } : {}),
    ...(roleExtraction.matchedBoughtFor ? { boughtFor: roleExtraction.matchedBoughtFor } : {}),
    ...(billingExtraction.billingPeriod ? { billingPeriod: billingExtraction.billingPeriod } : {}),
  };
}

const BILL_REQUEST_PREFIX_REGEX =
  /^\s*(?:बिल\s*बनाओ|बिल\s*बना\s*दो|बिल\s*बना|make\s+(?:a\s+)?bill|bill\s+banao|bill\s+bana)(?:\s*(?:का|की|के|for|:|-|–))?\s+/i;

const MULTI_ITEM_SEPARATOR_REGEX =
  /\s*(?:,|\n|\s+और\s+|\s+तथा\s+|\s+and\s+|\s+\+\s+)\s*/i;

/**
 * Splits comma / और / तथा / and / + lists into individual items and parses each via `parseLocalShopEntry`.
 */
export function parseMultiItemEntries(
  rawInput: string,
  appLang: 'hi' | 'en' = 'hi',
  options?: {
    memberProfiles?: MemberProfile[];
    boughtForExtras?: string[];
  }
): {
  isBillRequest: boolean;
  items: OfflineBillCardItem[];
  grandTotal: number;
  paidBy?: string;
  boughtFor?: string;
} {
  const original = String(rawInput || '').trim();
  const isBillRequest = BILL_REQUEST_PREFIX_REGEX.test(original);
  const rawBody = isBillRequest
    ? original.replace(BILL_REQUEST_PREFIX_REGEX, '').trim()
    : original;

  // CRITICAL: Extract full-message Paid By / Bought For BEFORE splitting multi-item lists
  const roleExtraction =
    options?.memberProfiles && options.memberProfiles.length > 0
      ? extractMemberRolesFromText(rawBody, options.memberProfiles, options.boughtForExtras)
      : { cleanedText: rawBody, matchedPaidBy: undefined, matchedBoughtFor: undefined };
  const body = roleExtraction.cleanedText;

  // Split only when a clear multi-item separator is present
  if (!MULTI_ITEM_SEPARATOR_REGEX.test(body)) {
    return {
      isBillRequest,
      items: [],
      grandTotal: 0,
      ...(roleExtraction.matchedPaidBy ? { paidBy: roleExtraction.matchedPaidBy } : {}),
      ...(roleExtraction.matchedBoughtFor ? { boughtFor: roleExtraction.matchedBoughtFor } : {}),
    };
  }

  const segments = body
    .split(MULTI_ITEM_SEPARATOR_REGEX)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (segments.length < 2) {
    return {
      isBillRequest,
      items: [],
      grandTotal: 0,
      ...(roleExtraction.matchedPaidBy ? { paidBy: roleExtraction.matchedPaidBy } : {}),
      ...(roleExtraction.matchedBoughtFor ? { boughtFor: roleExtraction.matchedBoughtFor } : {}),
    };
  }

  const parsedItems: OfflineBillCardItem[] = [];
  for (const seg of segments) {
    const parsed = parseLocalShopEntry(seg, appLang, options);
    if (parsed.status === 'valid' && parsed.amount && parsed.amount > 0 && parsed.itemName) {
      const paidBy = parsed.paidBy || roleExtraction.matchedPaidBy;
      const boughtFor = parsed.boughtFor || roleExtraction.matchedBoughtFor;
      parsedItems.push({
        name: parsed.itemName,
        quantity: parsed.quantity ?? 1,
        unit: parsed.unit ?? 'Pcs',
        rate: parsed.rate ?? parsed.amount,
        amount: Number(parsed.amount.toFixed(2)),
        paymentMode: parsed.paymentMode === 'upi' ? 'UPI' : 'CASH',
        ...(paidBy ? { paidBy } : {}),
        ...(boughtFor ? { boughtFor } : {}),
      });
    }
  }

  const grandTotal = Number(
    parsedItems.reduce((sum, it) => sum + it.amount, 0).toFixed(2)
  );
  return {
    isBillRequest,
    items: parsedItems,
    grandTotal,
    ...(roleExtraction.matchedPaidBy ? { paidBy: roleExtraction.matchedPaidBy } : {}),
    ...(roleExtraction.matchedBoughtFor ? { boughtFor: roleExtraction.matchedBoughtFor } : {}),
  };
}

/**
 * Layer 1: 0ms Instant Local Command Router (Zero Network Wait)
 * Executes local math & Paav rate calculations, multi-item entries & bill builder,
 * instant offline queries (balance, today, month, udhaar, milk bill, recent entries),
 * navigation, and single entries locally.
 */
export function routeLayer1Local(input: FastBotLocalInput): Layer1RouteResult {
  const raw = normalizeDigits(input.query || '').trim();
  if (!raw) return { handled: false };

  const lower = raw.toLowerCase();
  const isHi = input.lang === 'hi';
  const nowMs = input.now ?? Date.now();
  const nowDate = new Date(nowMs);
  const hasDigits = /\d+/.test(lower);
  const hasWeightOrHindiNum = new RegExp(
    `${LB}(?:पाव|आधा|डेढ़|ढाई|सवा|पौने|साढ़े|धड़ी|मन|किलो|किलोग्राम|किग्रा|ग्राम|लीटर|लिटर|${NUM_WORD_PATTERN})${RB}`,
    'i'
  ).test(raw);

  // 0. 0ms Deterministic Math & Marwari Weight×Rate Calculator (Before LLM, Bill Split & Balance Queries)
  const localMathReply = evaluateLocalShopMath(raw);
  if (localMathReply) {
    return { handled: true, reply: localMathReply };
  }

  // 1. Instant Offline Queries (Balance, Today, Month, Udhaar, Milk Bill, Recent Entries)
  // 1A. Milk Bill Query ("दूध का बिल", "दुध का बिल", "दूध का हिसाब", "milk bill")
  if (
    /(दूध|दुध|milk)\s*(का|के|की)?\s*(बिल|हिसाब|bill|hisab|kitna|कितना|कुल|total|pending|बाकी)/i.test(lower) &&
    !hasDigits
  ) {
    const milk =
      input.milkData ||
      (typeof localStorage !== 'undefined' ? loadMilkTrackerData(nowDate) : null);
    if (!milk) {
      return {
        handled: true,
        reply: isHi
          ? '🥛 दूध का डेटा उपलब्ध नहीं है। दूध का हिसाब टैब से शुरुआत करें।'
          : '🥛 Milk Tracker data is unavailable right now.',
      };
    }
    const todayStr = formatLocalYYYYMMDD(nowDate);
    const ym = formatLocalYYYYMM(nowDate);
    const summary = getMonthMilkSummary(ym, milk, todayStr);
    const u = milk.config.unit;
    const reply = isHi
      ? `🥛 इस महीने का दूध बिल (${ym}): कुल ${formatMilkQty(summary.totalMilk)} ${u} · बिल ${formatIndianCurrency(summary.totalBill)} · बाकी ${formatIndianCurrency(summary.pendingAmount)}`
      : `🥛 Milk Bill (${ym}): Total ${formatMilkQty(summary.totalMilk)} ${u} · Bill ${formatIndianCurrency(summary.totalBill)} · Pending ${formatIndianCurrency(summary.pendingAmount)}`;
    return { handled: true, reply };
  }

  // 1B. Udhaar Queries ("उधार बताओ", "कुल उधार", "उदार बताओ", "<नाम> का उधार", "udhaar balance")
  const personUdhaarMatch = raw.match(
    /^([A-Za-z\u0900-\u097F\s]{2,28}?)\s+(?:का|की|के|ji\s+ka|ka|ki|ke)\s+(?:उधार|उदार|उधारी|बाकी|खाता|udhaar|udhar)(?:\s+(?:बताओ|कितना|दिखाओ|check|batao|kitna))?$/i
  );
  const isGeneralUdhaarQuery =
    /(pending\s*udhaar|total\s*udhaar|udhaar\s*kitna|udhar\s*kitna|kitna\s*udhaar|kitna\s*udhar|udhaar\s*batao|udhar\s*batao|उधार\s*कितना|उदार\s*कितना|कितना\s*उधार|कितना\s*उदार|उधार\s*बताओ|उदार\s*बताओ|कुल\s*उधार|कुल\s*उदार|उधार\s*बाकी|उदार\s*बाकी|बाकी\s*उधार|बाकी\s*उदार|लेना\s*देना\s*कितना|उधारी\s*बताओ)/i.test(
      lower
    );
  const isExcludedPersonName = (name: string) =>
    /^(कुल|मेरा|आज|इस|कितना|कितने|बाकी|total|pending|my|all)$/i.test(name.trim());

  if (personUdhaarMatch && !hasDigits && !isExcludedPersonName(personUdhaarMatch[1])) {
    const personQuery = personUdhaarMatch[1].trim();
    const personLower = personQuery.toLowerCase();
    const matches = input.transactions.filter(
      (t) =>
        (t.type === 'UDHAAR_GIVEN' || t.type === 'UDHAAR_TAKEN') &&
        !t.isSettled &&
        `${t.vendor || ''} ${t.note || ''} ${t.shopName || ''}`.toLowerCase().includes(personLower)
    );
    const recv = matches
      .filter((t) => t.type === 'UDHAAR_GIVEN')
      .reduce((sum, t) => sum + t.amount, 0);
    const pay = matches
      .filter((t) => t.type === 'UDHAAR_TAKEN')
      .reduce((sum, t) => sum + t.amount, 0);

    if (matches.length === 0) {
      return {
        handled: true,
        reply: isHi
          ? `🤝 "${personQuery}" का कोई बाकी उधार नहीं मिला।`
          : `🤝 No pending Udhaar found for "${personQuery}".`,
      };
    }

    const reply = isHi
      ? `🤝 ${personQuery} का उधार — लेना है: ${formatIndianCurrency(recv)} · देना है: ${formatIndianCurrency(pay)}`
      : `🤝 ${personQuery}'s Udhaar — To Receive: ${formatIndianCurrency(recv)} · To Pay: ${formatIndianCurrency(pay)}`;
    return { handled: true, reply };
  }

  if (isGeneralUdhaarQuery && !hasDigits) {
    const toReceive = input.transactions
      .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
      .reduce((sum, t) => sum + t.amount, 0);
    const toPay = input.transactions
      .filter((t) => t.type === 'UDHAAR_TAKEN' && !t.isSettled)
      .reduce((sum, t) => sum + t.amount, 0);

    const reply = isHi
      ? `🤝 बाकी उधार — लेना है: ${formatIndianCurrency(toReceive)} · देना है: ${formatIndianCurrency(toPay)}`
      : `🤝 Pending Udhaar — To Receive: ${formatIndianCurrency(toReceive)} · To Pay: ${formatIndianCurrency(toPay)}`;

    return { handled: true, reply };
  }

  // 1C. Recent Entries ("आखिरी एंट्री", "last entries", "recent transactions")
  if (
    /(आखिरी\s*एंट्री|आखिरी\s*हिसाब|लास्ट\s*एंट्री|last\s*entr|recent\s*entr|recent\s*transaction|aakhiri\s*entry)/i.test(
      lower
    ) &&
    !hasDigits
  ) {
    const recent = [...input.transactions]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 5);
    if (recent.length === 0) {
      return {
        handled: true,
        reply: isHi
          ? '📋 अभी कोई एंट्री दर्ज नहीं है।'
          : '📋 No entries recorded yet.',
      };
    }
    const lines = recent.map((t) => {
      const label = t.itemName || t.vendor || t.note || t.type;
      return `• ${label}: ${formatIndianCurrency(t.amount)}`;
    });
    const reply = isHi
      ? `📋 आखिरी ${recent.length} एंट्री:\n${lines.join('\n')}`
      : `📋 Last ${recent.length} entries:\n${lines.join('\n')}`;
    return { handled: true, reply };
  }

  // 1D. Today's Expense (timezone-safe local YYYY-MM-DD comparison)
  if (
    /(आज\s*का\s*(?:खर्च|खर्चा|खरच|हिसाब)|आज\s*कितना|आज\s*(?:खर्च|खर्चा|खरच)|aaj\s*ka\s*kharch|aaj\s*kitna|today'?s?\s*spend|today\s*expense|today\s*spent|\btoday\b)/i.test(
      lower
    ) &&
    !hasDigits
  ) {
    const todayLocal = formatLocalYYYYMMDD(nowDate);
    const todayExpenses = input.transactions.filter(
      (t) => t.type === 'EXPENSE' && formatLocalYYYYMMDD(new Date(t.timestamp)) === todayLocal
    );
    const todayTotal = todayExpenses.reduce((sum, t) => sum + t.amount, 0);

    const reply = isHi
      ? `📅 आज का खर्च: ${formatIndianCurrency(todayTotal)} (${todayExpenses.length} एंट्री)`
      : `📅 Today's Spending: ${formatIndianCurrency(todayTotal)} (${todayExpenses.length} ${
          todayExpenses.length === 1 ? 'entry' : 'entries'
        })`;

    return { handled: true, reply };
  }

  // 1E. This Month's Expense (with top 3 items)
  if (
    /(इस\s*(?:महीने|महिने|माह)|(?:महीने|महिने|माह)\s*का\s*(?:खर्च|खर्चा|खरच)|मासिक\s*(?:खर्च|खर्चा)|is\s*mahine|mahine\s*ka\s*kharch|this\s*month|monthly\s*spend|monthly\s*total|monthly\s*spent)/i.test(
      lower
    ) &&
    !hasDigits
  ) {
    const ym = formatLocalYYYYMM(nowDate);
    const monthExpenses = input.transactions.filter(
      (t) => t.type === 'EXPENSE' && formatLocalYYYYMM(new Date(t.timestamp)) === ym
    );
    const totalsByItem = new Map<string, number>();
    for (const tx of monthExpenses) {
      const name = (tx.itemName || tx.vendor || tx.note || 'Item').trim();
      totalsByItem.set(name, (totalsByItem.get(name) || 0) + tx.amount);
    }
    const top3 = [...totalsByItem.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([n, amt]) => `${n} ${formatIndianCurrency(amt)}`)
      .join(', ');

    const net = input.monthlyIncome - input.monthlyExpense;
    const reply = isHi
      ? `📆 इस महीने (${input.activeWorkspaceName}) — खर्च: ${formatIndianCurrency(
          input.monthlyExpense
        )} · आमदनी: ${formatIndianCurrency(input.monthlyIncome)} · बचत: ${formatIndianCurrency(net)}${
          top3 ? `\n🔝 टॉप: ${top3}` : ''
        }`
      : `📆 This Month (${input.activeWorkspaceName}) — Spent: ${formatIndianCurrency(
          input.monthlyExpense
        )} · Income: ${formatIndianCurrency(input.monthlyIncome)} · Net: ${formatIndianCurrency(net)}${
          top3 ? `\n🔝 Top: ${top3}` : ''
        }`;

    return { handled: true, reply };
  }

  // 1F. Balance / Summary ("बैलेंस बताओ", "बेलेंस", "बैलंस", "balans", "कितना पैसा बचा", "हिसाब बताओ")
  if (
    /(बैलेंस|बेलेंस|बैलंस|balans|कुल\s*बैलेंस|कैश\s*कितना|बैंक\s*कितना|कितना\s*पैसा\s*बचा|हिसाब\s*बताओ|balance|wallet\s*balance|total\s*balance|kitna\s*paisa)/i.test(
      lower
    ) &&
    !hasDigits
  ) {
    const cashBal = input.wallets
      .filter((w) => w.type === 'CASH')
      .reduce((s, w) => s + w.initialBalance, 0);
    const onlineBal = input.wallets
      .filter((w) => w.type !== 'CASH')
      .reduce((s, w) => s + w.initialBalance, 0);
    const net = input.monthlyIncome - input.monthlyExpense;

    const reply = isHi
      ? `💰 कुल बैलेंस (${input.activeWorkspaceName}): ${formatIndianCurrency(
          input.totalBalance
        )} · खर्च: ${formatIndianCurrency(input.monthlyExpense)} · आमदनी: ${formatIndianCurrency(
          input.monthlyIncome
        )} (Cash: ${formatIndianCurrency(cashBal)} · Bank/UPI: ${formatIndianCurrency(onlineBal)}, बचत: ${formatIndianCurrency(net)})`
      : `💰 Total Balance (${input.activeWorkspaceName}): ${formatIndianCurrency(
          input.totalBalance
        )} · Spent: ${formatIndianCurrency(input.monthlyExpense)} · Received: ${formatIndianCurrency(
          input.monthlyIncome
        )} (Cash: ${formatIndianCurrency(cashBal)} · Bank/UPI: ${formatIndianCurrency(onlineBal)})`;

    return { handled: true, reply };
  }

  // 1G. Offline Multi-Item Entry & Offline Bill Builder ("बिल बनाओ ...", "2 किलो आलू 60 रुपये, 1 किलो प्याज 40 रुपये")
  const memberOpts =
    input.memberProfiles && input.memberProfiles.length > 0
      ? {
          memberProfiles: input.memberProfiles,
          boughtForExtras: input.boughtForExtras,
        }
      : undefined;
  const defaultPaidByName =
    input.memberProfiles && input.memberProfiles.length > 0
      ? getDefaultPaidByName(input.memberProfiles, input.defaultPaidByMemberId)
      : undefined;
  const fullRoleExtraction = memberOpts
    ? extractMemberRolesFromText(raw, memberOpts.memberProfiles, memberOpts.boughtForExtras)
    : { cleanedText: raw, matchedPaidBy: undefined, matchedBoughtFor: undefined };

  const formatRoleSuffix = (paidBy?: string, boughtFor?: string): string => {
    const parts: string[] = [];
    if (paidBy) parts.push(`Paid by: ${paidBy}`);
    if (boughtFor) parts.push(`For: ${boughtFor}`);
    return parts.length > 0 ? ` · ${parts.join(' · ')}` : '';
  };

  const multi = parseMultiItemEntries(input.query || '', input.lang, memberOpts);
  if (multi.items.length >= 2) {
    const resolvedMultiPaidBy = multi.paidBy || defaultPaidByName;
    const multiItemsWithPaidBy = resolvedMultiPaidBy
      ? multi.items.map((it) => (it.paidBy ? it : { ...it, paidBy: resolvedMultiPaidBy }))
      : multi.items;
    const roleSuffix = formatRoleSuffix(resolvedMultiPaidBy, multi.boughtFor);
    const breakdown = multiItemsWithPaidBy
      .map((it) => {
        const hasUnit = !(it.quantity === 1 && it.unit === 'Pcs');
        const qtyStr = hasUnit ? ` (${it.quantity} ${it.unit})` : '';
        return `• ${it.name}${qtyStr}: ${formatIndianCurrency(it.amount)}`;
      })
      .join('\n');

    if (multi.isBillRequest) {
      const reply = isHi
        ? `🧾 बिल तैयार (${multiItemsWithPaidBy.length} सामान${roleSuffix}) — कुल: ${formatIndianCurrency(multi.grandTotal)}`
        : `🧾 Bill Ready (${multiItemsWithPaidBy.length} items${roleSuffix}) — Grand Total: ${formatIndianCurrency(multi.grandTotal)}`;
      return {
        handled: true,
        reply,
        billCard: {
          title: isHi ? 'ऑफलाइन बिल' : 'Offline Bill',
          items: multiItemsWithPaidBy,
          grandTotal: multi.grandTotal,
        },
      };
    }

    const reply = isHi
      ? `✅ ${multiItemsWithPaidBy.length} आइटम जुड़ गए${roleSuffix} — कुल: ${formatIndianCurrency(multi.grandTotal)}\n${breakdown}`
      : `✅ Saved ${multiItemsWithPaidBy.length} items${roleSuffix} — Total: ${formatIndianCurrency(multi.grandTotal)}\n${breakdown}`;
    return {
      handled: true,
      reply,
      undoable: true,
      batchItems: multiItemsWithPaidBy,
      action: {
        type: 'ADD_BATCH_ENTRIES',
        payload: {
          items: multiItemsWithPaidBy,
          grandTotal: multi.grandTotal,
          ...(resolvedMultiPaidBy ? { paidBy: resolvedMultiPaidBy } : {}),
          ...(multi.boughtFor ? { boughtFor: multi.boughtFor } : {}),
        },
      },
    };
  }

  // 2. Instant Simple & Qty/Rate Entry via Marwari/Hindi Paav & rate-first parser (`parseLocalShopEntry`)
  const hasQuestionOrCmdWords =
    /(\?|space|स्पेस|change|switch)/i.test(lower);

  if (!hasQuestionOrCmdWords && (hasDigits || hasWeightOrHindiNum)) {
    const parsed = parseLocalShopEntry(
      fullRoleExtraction.cleanedText || input.query || '',
      input.lang,
      memberOpts
    );
    if (parsed.status === 'incomplete' && parsed.missingReason) {
      return {
        handled: true,
        reply: parsed.missingReason,
      };
    }

    if (
      parsed.status === 'valid' &&
      parsed.amount &&
      parsed.amount > 0 &&
      parsed.itemName
    ) {
      const wordCount = parsed.itemName.split(/\s+/).length;
      if (wordCount <= 5) {
        const paymentMode: 'CASH' | 'UPI' =
          parsed.paymentMode === 'upi' ? 'UPI' : 'CASH';
        const modeLabel = paymentMode === 'UPI' ? 'UPI' : 'Cash';
        const matchedPaidBy =
          parsed.paidBy || fullRoleExtraction.matchedPaidBy || defaultPaidByName;
        const matchedBoughtFor = parsed.boughtFor || fullRoleExtraction.matchedBoughtFor;
        const roleSuffix = formatRoleSuffix(matchedPaidBy, matchedBoughtFor);
        const periodSuffix = parsed.billingPeriod ? ` · ${parsed.billingPeriod}` : '';
        const hasQtyUnit = !(parsed.quantity === 1 && parsed.unit === 'Pcs');
        const qtyLabel = hasQtyUnit
          ? ` (${parsed.quantity} ${parsed.unit}${periodSuffix} · ${modeLabel}${roleSuffix})`
          : ` (${modeLabel}${periodSuffix}${roleSuffix})`;
        return {
          handled: true,
          reply: `✅ ₹${parsed.amount} ${parsed.itemName}${qtyLabel} जुड़ गया`,
          undoable: true,
          action: {
            type: 'ADD_ENTRY',
            payload: {
              txType: 'EXPENSE',
              amount: parsed.amount,
              itemName: parsed.itemName,
              quantity: parsed.quantity,
              unit: parsed.unit,
              rate: parsed.rate,
              paymentMode,
              ...(matchedPaidBy ? { paidBy: matchedPaidBy } : {}),
              ...(matchedBoughtFor ? { boughtFor: matchedBoughtFor } : {}),
              ...(parsed.billingPeriod ? { billingPeriod: parsed.billingPeriod } : {}),
            },
          },
        };
      }
    }
  }

  // 3. Instant Navigation & Scanner (short direct navigation commands without numbers, questions, or mutation verbs)
  const hasNonNavigationActionOrQuestion =
    /(सेटेल|settle|चुकता|माफ|delete|हटा|mitao|remove|wapas|वापस|kitna|कितना|क्या|kya|क्यों|why|kaun|कौन|किस|kis|लिखो|likho|jodo|जोड़ो|diye|diya|liye|liya|\?)/i.test(
      lower
    );
  if (!hasDigits && !hasNonNavigationActionOrQuestion && raw.length <= 42) {
    if (/(स्कैन|बिल\s*स्कैन|scan\s*bill|bill\s*scan|\bscan\b|\bscanner\b|\bbill\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '📷 बिल स्कैनर खोल रहा हूँ...' : '📷 Opening Bill Scanner...',
        action: { type: 'OPEN_SCANNER', payload: {} },
      };
    }

    if (/(सेटिंग|सेटिंग्स|\bsettings?\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '⚙️ सेटिंग्स खोल रहा हूँ...' : '⚙️ Opening Settings...',
        action: { type: 'NAVIGATE', payload: { tab: 'settings' } },
      };
    }

    if (/(कैलेंडर|\bcalendar\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '📅 कैलेंडर खोल रहा हूँ...' : '📅 Opening Calendar...',
        action: { type: 'NAVIGATE', payload: { tab: 'calendar' } },
      };
    }

    if (/(लेजर|ट्रांजेक्शन|\bledger\b|\btransactions?\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '📒 लेजर खोल रहा हूँ...' : '📒 Opening Ledger...',
        action: { type: 'NAVIGATE', payload: { tab: 'transactions' } },
      };
    }

    if (/(रिपोर्ट|सारांश|\bsummary\b|\breport\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '📊 रिपोर्ट सारांश खोल रहा हूँ...' : '📊 Opening Summary Report...',
        action: { type: 'NAVIGATE', payload: { tab: 'summary' } },
      };
    }

    if (/(फैमिली|परिवार|\bfamily\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '👨‍👩‍👧 फैमिली खाता खोल रहा हूँ...' : '👨‍👩‍👧 Opening Family Khata...',
        action: { type: 'NAVIGATE', payload: { tab: 'family' } },
      };
    }

    if (/(रिकरिंग|\brecurring\b|\bemi\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '🔁 रिकरिंग बिल खोल रहा हूँ...' : '🔁 Opening Recurring Bills...',
        action: { type: 'NAVIGATE', payload: { tab: 'recurring' } },
      };
    }

    if (/(होम|डैशबोर्ड|\bhome\b|\bdashboard\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '🏠 होम स्क्रीन पर जा रहा हूँ...' : '🏠 Going to Home Dashboard...',
        action: { type: 'NAVIGATE', payload: { tab: 'dashboard' } },
      };
    }

    if (/(उधार|\budhaar\b|\budhar\b)/i.test(lower)) {
      return {
        handled: true,
        reply: isHi ? '🤝 उधार खाता खोल रहा हूँ...' : '🤝 Opening Udhaar Khata...',
        action: { type: 'NAVIGATE', payload: { tab: 'udhaar' } },
      };
    }
  }

  return { handled: false };
}

/**
 * Strips everything starting from `[[CMD:` (and partial trailing `[[C` prefixes during live SSE streaming)
 * so the user never sees raw command tag tokens flicker in the chat bubble.
 */
export function stripCmdTagForDisplay(rawText: string): string {
  if (!rawText) return '';
  const fullIdx = rawText.indexOf('[[CMD:');
  const base = fullIdx !== -1 ? rawText.slice(0, fullIdx) : rawText;
  // Also trim incomplete trailing `[[CMD:` prefix while streaming tokens chunk-by-chunk
  const strippedPartial = base.replace(/\s*\[\[(?:C(?:M(?:D)?)?)?$/i, '');
  return strippedPartial.trim();
}

const VALID_CMD_TYPES = new Set<FastBotActionType>([
  'ADD_ENTRY',
  'ADD_BATCH_ENTRIES',
  'ADD_UDHAAR',
  'SETTLE_UDHAAR',
  'DELETE_ENTRY',
  'NAVIGATE',
  'SWITCH_SPACE',
  'CHANGE_SETTING',
  'OPEN_SCANNER',
]);

/**
 * Extracts `[[CMD:{...}]]` at the end of a completed Layer 2 response.
 */
export function parseCmdEndTag(rawText: string): {
  visibleText: string;
  command: FastBotCommand | null;
} {
  const visibleText = stripCmdTagForDisplay(rawText);
  const cmdStart = rawText.indexOf('[[CMD:');
  if (cmdStart === -1) {
    return { visibleText, command: null };
  }

  const afterTag = rawText.slice(cmdStart + '[[CMD:'.length);
  const endMarkerIdx = afterTag.indexOf(']]');
  const jsonCandidate = (
    endMarkerIdx !== -1 ? afterTag.slice(0, endMarkerIdx) : afterTag
  ).trim();

  try {
    const parsed = JSON.parse(jsonCandidate) as {
      type?: string;
      payload?: Record<string, unknown>;
    };
    if (parsed && typeof parsed.type === 'string' && VALID_CMD_TYPES.has(parsed.type as FastBotActionType)) {
      return {
        visibleText,
        command: {
          type: parsed.type as FastBotActionType,
          payload:
            parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {},
        },
      };
    }
  } catch {
    // ignore malformed command JSON; keep clean visible text
  }

  return { visibleText, command: null };
}

/**
 * Builds an ultra-compact context payload for Layer 2:
 * - Current Cash / Bank+UPI balances
 * - Monthly total In / Out
 * - Pending Udhaar totals + up to 4 unsettled names
 * - Last 8 transactions (1 compact line each)
 */
export function buildCompactFastAiContext(params: {
  workspaceName: string;
  workspaces: Workspace[];
  wallets: Wallet[];
  transactions: Transaction[];
  monthlyIncome: number;
  monthlyExpense: number;
  now?: number;
  memberProfiles?: MemberProfile[];
  boughtForExtras?: string[];
  defaultPaidByMemberId?: string;
}): string {
  const nowDate = new Date(params.now ?? Date.now());
  const todayLocal = formatLocalYYYYMMDD(nowDate);
  const yesterdayDate = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
  const yesterdayLocal = formatLocalYYYYMMDD(yesterdayDate);

  const cashBal = params.wallets
    .filter((w) => w.type === 'CASH')
    .reduce((s, w) => s + w.initialBalance, 0);
  const bankUpiBal = params.wallets
    .filter((w) => w.type !== 'CASH')
    .reduce((s, w) => s + w.initialBalance, 0);

  const unsettledUdhaar = params.transactions.filter(
    (t) => (t.type === 'UDHAAR_GIVEN' || t.type === 'UDHAAR_TAKEN') && !t.isSettled
  );
  const toReceive = unsettledUdhaar
    .filter((t) => t.type === 'UDHAAR_GIVEN')
    .reduce((s, t) => s + t.amount, 0);
  const toPay = unsettledUdhaar
    .filter((t) => t.type === 'UDHAAR_TAKEN')
    .reduce((s, t) => s + t.amount, 0);

  const udhaarList = unsettledUdhaar
    .slice(0, 4)
    .map(
      (t) =>
        `${t.id}|${t.vendor || t.note || 'Person'}|${t.type === 'UDHAAR_GIVEN' ? 'GIVEN' : 'TAKEN'}|₹${t.amount}`
    )
    .join('; ');

  const last8 = params.transactions
    .slice(0, 8)
    .map((t) => {
      const d = formatLocalYYYYMMDD(new Date(t.timestamp)).slice(5, 10);
      const label = t.itemName || t.vendor || t.note || t.type;
      return `${t.id}|${d}|${t.type}|₹${t.amount}|${label}`;
    })
    .join('\n');

  const spaceNames = params.workspaces.map((w) => w.name).join(', ');
  const memberSummary =
    params.memberProfiles && params.memberProfiles.length > 0
      ? `Members: ${params.memberProfiles
          .map((m) => (m.aliases.length > 0 ? `${m.name} [${m.aliases.join('/')}]` : m.name))
          .join(', ')}`
      : '';
  const boughtForSummary =
    params.boughtForExtras && params.boughtForExtras.length > 0
      ? `ForTargets: ${params.boughtForExtras.join(', ')}`
      : '';

  const defaultPaidBy =
    params.memberProfiles && params.memberProfiles.length > 0
      ? getDefaultPaidByName(params.memberProfiles, params.defaultPaidByMemberId)
      : undefined;

  return [
    `Date: today=${todayLocal}, yesterday=${yesterdayLocal} (STT: तास/ताश/टॉस=टोस्ट; pure itemName only, no ₹/prices/edge के-का-की; pkt unit for पैकेट; note=""; Monthly bills e.g. "नवंबर महीने का दूध का बिल": pure itemName/items[0].name="दूध", billingPeriod="नवंबर बिल", date=today unless explicit payment day like कल or 15 नवंबर को)`,
    `Space:${params.workspaceName} (All:${spaceNames || params.workspaceName})`,
    ...(memberSummary ? [memberSummary] : []),
    ...(defaultPaidBy ? [`DefaultPaidBy: ${defaultPaidBy}`] : []),
    ...(boughtForSummary ? [boughtForSummary] : []),
    `Bal: Cash=₹${cashBal}, Bank/UPI=₹${bankUpiBal}, Total=₹${cashBal + bankUpiBal}`,
    `Month: In=₹${params.monthlyIncome}, Out=₹${params.monthlyExpense}`,
    `Udhaar: Receive=₹${toReceive}, Pay=₹${toPay}${udhaarList ? ` [${udhaarList}]` : ''}`,
    `Last8:\n${last8 || 'None'}`,
  ].join('\n');
}

export interface SanitizedLayer2Tx {
  itemName: string;
  amount: number;
  type: 'expense' | 'income' | 'transfer';
  txType: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  paymentMode: 'cash' | 'upi' | 'bank' | 'card';
  date: string; // local YYYY-MM-DD
  timestamp: number; // local epoch MS matching date
  spaceId: string;
  shopName?: string;
  paidBy?: string;
  boughtFor?: string;
  billingPeriod?: string;
  items?: Array<Record<string, unknown>>;
  updatedAt: string;
}

const BARE_YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidLocalYMD(ymd: string): boolean {
  const m = BARE_YMD_RE.exec(ymd);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const check = new Date(y, mo - 1, d);
  return check.getFullYear() === y && check.getMonth() === mo - 1 && check.getDate() === d;
}

function localYMDToEpochMs(ymd: string, nowDate: Date): number {
  const m = BARE_YMD_RE.exec(ymd);
  if (!m) return nowDate.getTime();
  return new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    nowDate.getHours(),
    nowDate.getMinutes(),
    nowDate.getSeconds(),
    nowDate.getMilliseconds()
  ).getTime();
}

/**
 * Mandatory Layer 2 Gemini transaction sanitizer gate.
 * - Coerces amount to finite positive number (returns null otherwise).
 * - Normalizes type (strict lowercase + enum txType) & paymentMode (default 'cash').
 * - Fixes stale hallucinated LLM years (e.g. 2024/2025 when prompt has no 4-digit year) to local today,
 *   while preserving valid current-year dates like yesterday when the user said "कल".
 * - Runs stripEdgePostpositions + normalizeItemName on itemName.
 * - Always enforces spaceId = activeSpaceId and ISO updatedAt.
 */
export function sanitizeLayer2Transaction(
  rawPayload: Record<string, unknown>,
  options: {
    activeSpaceId: string;
    rawQuery?: string;
    appLang?: Language;
    now?: number;
    memberProfiles?: MemberProfile[];
    boughtForExtras?: string[];
    defaultPaidByMemberId?: string;
  }
): SanitizedLayer2Tx | null {
  const amount = Number(rawPayload?.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const nowDate = new Date(options.now ?? Date.now());
  const todayLocal = formatLocalYYYYMMDD(nowDate);
  const currentLocalYear = nowDate.getFullYear();
  const appLang = options.appLang ?? 'hi';
  const rawQuery = String(options.rawQuery || '');
  const queryHasExplicitYear = /\b(19|20)\d{2}\b/.test(rawQuery);

  // Type normalization (accepts rawPayload.txType OR rawPayload.type, case-insensitive)
  const rawType = String(rawPayload?.txType ?? rawPayload?.type ?? 'expense')
    .trim()
    .toLowerCase();
  let type: 'expense' | 'income' | 'transfer' = 'expense';
  let txType: 'EXPENSE' | 'INCOME' | 'TRANSFER' = 'EXPENSE';
  if (rawType === 'income') {
    type = 'income';
    txType = 'INCOME';
  } else if (rawType === 'transfer') {
    type = 'transfer';
    txType = 'TRANSFER';
  }

  // Payment mode normalization
  const rawMode = String(rawPayload?.paymentMode ?? 'cash')
    .trim()
    .toLowerCase();
  let paymentMode: 'cash' | 'upi' | 'bank' | 'card' = 'cash';
  if (rawMode === 'upi' || rawMode === 'online' || rawMode === 'gpay' || rawMode === 'phonepe' || rawMode === 'paytm') {
    paymentMode = 'upi';
  } else if (rawMode === 'bank') {
    paymentMode = 'bank';
  } else if (rawMode === 'card') {
    paymentMode = 'card';
  }

  // Billing period rescue from user prompt, rawPayload.billingPeriod, itemName, and items[]
  const queryBilling = extractBillingPeriodFromText(rawQuery);
  const rawBillingPeriod =
    typeof rawPayload?.billingPeriod === 'string' && rawPayload.billingPeriod.trim()
      ? rawPayload.billingPeriod.trim()
      : undefined;
  const hasBillHint =
    /(?:^|[^\p{L}\p{N}])(?:बिल|bill)(?=$|[^\p{L}\p{N}])/iu.test(rawQuery) ||
    Boolean(rawBillingPeriod && /बिल|bill/i.test(rawBillingPeriod));
  let billingPeriod: string | undefined = rawBillingPeriod || queryBilling.billingPeriod;

  // Item name normalization (month strip + pure item name sanitization + edge postposition trim + Hindi STT dictionary)
  const rawItem = String(rawPayload?.itemName || rawPayload?.vendor || rawQuery || '').trim();
  const rawUnitHint =
    typeof rawPayload?.unit === 'string' && rawPayload.unit.trim() ? rawPayload.unit.trim() : undefined;
  const strippedItemMonth = stripMonthFromItemName(rawItem, hasBillHint);
  if (!billingPeriod && strippedItemMonth.extractedPeriod) {
    billingPeriod = strippedItemMonth.extractedPeriod;
  }
  const pureRaw = sanitizePureItemName(strippedItemMonth.cleanedName, { extractedUnit: rawUnitHint });
  const cleanedItem =
    normalizeItemName(pureRaw, appLang) || stripEdgePostpositions(pureRaw) || 'Entry';

  // Sanitize rawPayload.items[] labels (handles BOTH itemName and name keys returned by Gemini)
  let sanitizedItems: Array<Record<string, unknown>> | undefined;
  if (Array.isArray(rawPayload?.items)) {
    sanitizedItems = rawPayload.items.map((rawIt) => {
      if (!rawIt || typeof rawIt !== 'object') return rawIt as Record<string, unknown>;
      const obj = rawIt as Record<string, unknown>;
      const rawLineLabel = String(obj.itemName ?? obj.name ?? '').trim();
      const lineUnit =
        typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim() : rawUnitHint;
      const lineMonth = stripMonthFromItemName(rawLineLabel, hasBillHint);
      if (!billingPeriod && lineMonth.extractedPeriod) {
        billingPeriod = lineMonth.extractedPeriod;
      }
      const linePure = sanitizePureItemName(lineMonth.cleanedName, { extractedUnit: lineUnit });
      const lineClean =
        normalizeItemName(linePure, appLang) || stripEdgePostpositions(linePure) || cleanedItem;
      return {
        ...obj,
        ...(typeof obj.itemName === 'string' ? { itemName: lineClean } : {}),
        ...(typeof obj.name === 'string' ? { name: lineClean } : {}),
        ...(typeof obj.itemName !== 'string' && typeof obj.name !== 'string'
          ? { itemName: lineClean }
          : {}),
      };
    });
  }

  // Date validation & stale LLM year guard + Today-Date Lock for monthly bills
  const rawDateStr = typeof rawPayload?.date === 'string' ? rawPayload.date.trim() : '';
  let finalDate = todayLocal;
  if (billingPeriod && !hasExplicitPaymentDay(rawQuery)) {
    finalDate = todayLocal;
  } else if (isValidLocalYMD(rawDateStr)) {
    const parsedYear = Number(rawDateStr.slice(0, 4));
    if (parsedYear === currentLocalYear || queryHasExplicitYear) {
      finalDate = rawDateStr;
    }
  } else if (/(?:^|[\s,.;:!?'"])कल(?:$|[\s,.;:!?'"])|\byesterday\b/i.test(rawQuery)) {
    const yDate = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
    finalDate = formatLocalYYYYMMDD(yDate);
  }

  const shopName =
    typeof rawPayload?.shopName === 'string' && rawPayload.shopName.trim()
      ? rawPayload.shopName.trim()
      : undefined;

  // Resolve paidBy / boughtFor aliases to full saved names when memberProfiles are available
  let paidBy: string | undefined;
  let boughtFor: string | undefined;
  if (options.memberProfiles && options.memberProfiles.length > 0) {
    const rawPaidBy = typeof rawPayload?.paidBy === 'string' ? rawPayload.paidBy.trim() : '';
    const rawBoughtFor = typeof rawPayload?.boughtFor === 'string' ? rawPayload.boughtFor.trim() : '';
    const queryRoles = extractMemberRolesFromText(
      rawQuery,
      options.memberProfiles,
      options.boughtForExtras
    );

    paidBy =
      resolveMemberAliasToFullName(rawPaidBy, options.memberProfiles, options.boughtForExtras) ||
      queryRoles.matchedPaidBy ||
      (rawPaidBy || undefined) ||
      getDefaultPaidByName(options.memberProfiles, options.defaultPaidByMemberId);

    boughtFor =
      resolveMemberAliasToFullName(rawBoughtFor, options.memberProfiles, options.boughtForExtras) ||
      queryRoles.matchedBoughtFor ||
      (rawBoughtFor || undefined);
  }

  return {
    itemName: cleanedItem,
    amount: Number(amount.toFixed(2)),
    type,
    txType,
    paymentMode,
    date: finalDate,
    timestamp: localYMDToEpochMs(finalDate, nowDate),
    spaceId: options.activeSpaceId,
    shopName,
    ...(paidBy ? { paidBy } : {}),
    ...(boughtFor ? { boughtFor } : {}),
    ...(billingPeriod ? { billingPeriod } : {}),
    ...(sanitizedItems ? { items: sanitizedItems } : {}),
    updatedAt: nowDate.toISOString(),
  };
}

/**
 * Matches target transaction(s) for destructive / settlement confirmation cards (DELETE_ENTRY / SETTLE_UDHAAR).
 */
export function findTargetTransactionsForCommand(
  command: FastBotCommand,
  transactions: Transaction[]
): Transaction[] {
  const payload = command.payload || {};
  const txId = typeof payload.transactionId === 'string' ? payload.transactionId.trim() : '';

  if (command.type === 'SETTLE_UDHAAR') {
    const unsettled = transactions.filter(
      (t) => (t.type === 'UDHAAR_GIVEN' || t.type === 'UDHAAR_TAKEN') && !t.isSettled
    );
    if (txId) {
      const exact = unsettled.find((t) => t.id === txId);
      if (exact) return [exact];
    }
    const person = String(payload.personName || payload.query || '')
      .trim()
      .toLowerCase();
    const amt = Number(payload.amount);
    if (person) {
      const matches = unsettled.filter((t) => {
        const nameHaystack = `${t.vendor || ''} ${t.note || ''}`.toLowerCase();
        const matchesName = nameHaystack.includes(person);
        const matchesAmt = !amt || Number.isNaN(amt) || t.amount === amt;
        return matchesName && matchesAmt;
      });
      if (matches.length > 0) return matches.slice(0, 3);
    }
    return unsettled.slice(0, 1);
  }

  if (command.type === 'DELETE_ENTRY') {
    if (txId) {
      const exact = transactions.find((t) => t.id === txId);
      if (exact) return [exact];
    }
    const q = String(payload.query || payload.itemName || payload.personName || '')
      .trim()
      .toLowerCase();
    if (q) {
      const matches = transactions.filter((t) => {
        const haystack = `${t.itemName || ''} ${t.vendor || ''} ${t.note || ''} ${t.shopName || ''}`.toLowerCase();
        return haystack.includes(q);
      });
      if (matches.length > 0) return matches.slice(0, 3);
    }
    // If user said "delete last entry", pick latest transaction
    return transactions.slice(0, 1);
  }

  return [];
}
