import { Language, Transaction, Wallet, Workspace } from '../types';
import { formatIndianCurrency } from './formatters';

export type FastBotActionType =
  | 'ADD_ENTRY'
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
  now?: number;
}

export type Layer1RouteResult =
  | {
      handled: true;
      reply: string;
      action?: FastBotCommand;
      undoable?: boolean;
    }
  | {
      handled: false;
    };

/**
 * Compact system prompt kept strictly under 120 words for minimal token latency.
 */
export const FAST_BOT_SYSTEM_PROMPT = `You are Fast Hisab AI for the Indian ledger app "Hisab Kitab".
Keep replies short and conversational (1-2 brief sentences with ₹ amounts) for natural speech.
When replying in Hindi, write the ENTIRE sentence in clean Devanagari Hindi (write loanwords in Devanagari like रिकॉर्ड, बैलेंस, कैश, स्कैन, एंट्री; NEVER mix Roman Hinglish words inside Hindi replies). Never output JSON in visible text.
ONLY if executing an app action, append ONE line at the end:
[[CMD:{"type":"ADD_ENTRY|ADD_UDHAAR|SETTLE_UDHAAR|DELETE_ENTRY|NAVIGATE|SWITCH_SPACE|CHANGE_SETTING|OPEN_SCANNER","payload":{}}]]
Payloads:
- ADD_ENTRY: {txType:"EXPENSE"|"INCOME", amount, itemName, paymentMode:"CASH"|"UPI"}
- ADD_UDHAAR: {txType:"UDHAAR_GIVEN"|"UDHAAR_TAKEN", amount, personName, paymentMode:"CASH"|"UPI"}
- SETTLE_UDHAAR: {personName, amount?}
- DELETE_ENTRY: {transactionId?, query?}
- NAVIGATE: {tab:"dashboard"|"transactions"|"family"|"udhaar"|"recurring"|"calendar"|"settings"|"summary"}
- SWITCH_SPACE: {spaceName}
- CHANGE_SETTING: {setting:"lang"|"appMode", value:"hi"|"en"|"simple"|"pro"}
- OPEN_SCANNER: {}`;

export interface ParsedVoiceEntry {
  status: 'valid' | 'incomplete' | 'not_entry';
  itemName?: string;
  quantity?: number;
  unit?: string;
  amount?: number;
  rate?: number;
  paymentMode?: 'cash' | 'upi';
  missingReason?: string;
}

const UNIT_MAP: Record<string, string> = {
  'किलोग्राम': 'kg', 'किलो': 'kg', 'किग्रा': 'kg', 'kgs': 'kg', 'kg': 'kg', 'kilo': 'kg',
  'ग्राम': 'gm', 'ग्रा': 'gm', 'grams': 'gm', 'gram': 'gm', 'gms': 'gm', 'gm': 'gm', 'g': 'gm',
  'लीटर': 'Ltr', 'लिटर': 'Ltr', 'litre': 'Ltr', 'liter': 'Ltr', 'ltr': 'Ltr', 'l': 'Ltr',
  'मिलीलीटर': 'ml', 'मिली': 'ml', 'ml': 'ml',
  'पीस': 'Pcs', 'नग': 'Pcs', 'piece': 'Pcs', 'pcs': 'Pcs', 'pc': 'Pcs',
  'पैकेट': 'Pkt', 'packet': 'Pkt', 'pkt': 'Pkt',
  'बोरी': 'Bag', 'बैग': 'Bag', 'bag': 'Bag',
  'दर्जन': 'Dozen', 'dozen': 'Dozen',
};

const UNIT_PATTERN = Object.keys(UNIT_MAP)
  .sort((a, b) => b.length - a.length)
  .join('|');

const HINDI_NUMBER_WORDS: Record<string, number> = {
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5,
  'छह': 6, 'छः': 6, 'छे': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'ग्यारह': 11, 'बारह': 12, 'पंद्रह': 15, 'पन्द्रह': 15, 'बीस': 20,
  'पच्चीस': 25, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60,
  'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90, 'सौ': 100,
};

function parseWordOrNumber(token: string): number | null {
  const clean = token.trim();
  if (/^\d+(?:\.\d+)?$/.test(clean)) return parseFloat(clean);
  return HINDI_NUMBER_WORDS[clean] ?? null;
}

const NUMBER_TOKEN_PATTERN = `(?:\\d+(?:\\.\\d+)?|${Object.keys(HINDI_NUMBER_WORDS).join('|')})`;

export function normalizeHindiNumbers(input: string): string {
  const devMap: Record<string, string> = {
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  };
  let text = ` ${String(input || '').replace(/[०-९]/g, (d) => devMap[d] || d)} `;

  // Unicode fractions
  text = text
    .replace(/(\d+)\s*½/g, '$1.5')
    .replace(/½/g, '0.5')
    .replace(/(\d+)\s*¼/g, '$1.25')
    .replace(/¼/g, '0.25')
    .replace(/(\d+)\s*¾/g, '$1.75')
    .replace(/¾/g, '0.75');

  // Colloquial "पाव" fractions (guard against "पाव भाजी" / "पावभाजी")
  text = text.replace(/(?<=^|\s)आधा\s+पाव(?=\s|$|[.,!?])/gi, ' 125 ग्राम ');
  text = text.replace(
    new RegExp(`(?<=^|\\s)(${NUMBER_TOKEN_PATTERN})\\s+पाव(?!\\s*भाजी)(?=\\s|$|[.,!?])`, 'gi'),
    (_m, numTok: string) => {
      const n = parseWordOrNumber(numTok);
      if (n === null || n <= 0) return _m;
      const grams = Math.round(n * 250);
      if (grams >= 1000 && grams % 1000 === 0) {
        return ` ${grams / 1000} किलो `;
      }
      return ` ${grams} ग्राम `;
    }
  );
  text = text.replace(/(?<=^|\s)पाव\s*(?:भर|किलो)(?=\s|$|[.,!?])/gi, ' 250 ग्राम ');
  text = text.replace(/(?<=^|\s)पाव(?!\s*भाजी|\s*bhaji)(?=\s|$|[.,!?])/gi, ' 250 ग्राम ');

  // Compound Hindi fractions: साढ़े <N> = N + 0.5, सवा <N> = N + 0.25, पौने <N> = N - 0.25
  text = text.replace(
    new RegExp(`(?<=^|\\s)(?:साढ़े|साढे)\\s+(${NUMBER_TOKEN_PATTERN})(?=\\s|$|[.,!?])`, 'gi'),
    (_m, numTok: string) => {
      const n = parseWordOrNumber(numTok);
      return n !== null ? ` ${n + 0.5} ` : _m;
    }
  );
  text = text.replace(
    new RegExp(`(?<=^|\\s)सवा\\s+(${NUMBER_TOKEN_PATTERN})(?=\\s|$|[.,!?])`, 'gi'),
    (_m, numTok: string) => {
      const n = parseWordOrNumber(numTok);
      return n !== null ? ` ${n + 0.25} ` : _m;
    }
  );
  text = text.replace(
    new RegExp(`(?<=^|\\s)(?:पौने|पौना)\\s+(${NUMBER_TOKEN_PATTERN})(?=\\s|$|[.,!?])`, 'gi'),
    (_m, numTok: string) => {
      const n = parseWordOrNumber(numTok);
      return n !== null && n >= 1 ? ` ${n - 0.25} ` : _m;
    }
  );

  // Standalone Hindi fractions (before units or items)
  text = text
    .replace(/(?<=^|\s)(?:डेढ़|डेढ)(?=\s|$|[.,!?])/g, ' 1.5 ')
    .replace(/(?<=^|\s)ढाई(?=\s|$|[.,!?])/g, ' 2.5 ')
    .replace(/(?<=^|\s)सवा(?=\s|$|[.,!?])/g, ' 1.25 ')
    .replace(/(?<=^|\s)(?:पौने|पौना)(?=\s|$|[.,!?])/g, ' 0.75 ')
    .replace(/(?<=^|\s)(?:आधा|आधी|आधे)(?=\s|$|[.,!?])/g, ' 0.5 ');

  // Convert remaining standalone Hindi number words to digits
  const wordKeys = Object.keys(HINDI_NUMBER_WORDS).sort((a, b) => b.length - a.length);
  const wordRegex = new RegExp(`(?<=^|\\s)(${wordKeys.join('|')})(?=\\s|$|[.,!?])`, 'g');
  text = text.replace(wordRegex, (_m, w: string) => ` ${HINDI_NUMBER_WORDS[w]} `);

  return text.replace(/\s+/g, ' ').trim();
}

export function parseLocalShopEntry(rawInput: string): ParsedVoiceEntry {
  const text = normalizeHindiNumbers(rawInput);
  if (!text) return { status: 'not_entry' };

  // 1. Do not intercept questions, navigation, Udhaar, or income commands
  const nonEntryPattern = /(बताओ|कितना|कितने|क्या|कहाँ|कब|दिखाओ|खोलो|बैलेंस|balance|total|today|आज का|महीने|हफ्ते|उधार|udhaar|udhar|सेटेल|settle|माफ|हटाओ|डिलीट|delete|स्कैन|scan|आए|मिले|सैलरी|salary|income|received|वापस|wapas|क्यों|why|compare)/i;
  if (nonEntryPattern.test(text)) {
    return { status: 'not_entry' };
  }

  let working = ` ${text} `;

  // 2. Extract Payment Mode
  let paymentMode: 'cash' | 'upi' = 'cash';
  if (/(?:^|\s)(upi|यूपीआई|ऑनलाइन|online|bank|बैंक|फोनपे|phonepe|gpay|paytm)(?=\s|$|[.,!?])/i.test(working)) {
    paymentMode = 'upi';
    working = working.replace(/(?:^|\s)(upi|यूपीआई|ऑनलाइन|online|bank|बैंक|फोनपे|phonepe|gpay|paytm)(?=\s|$|[.,!?])/gi, ' ');
  } else {
    working = working.replace(/(?:^|\s)(cash|कैश|नकद|नगद|रोकड़ा|rokda|nakad)(?=\s|$|[.,!?])/gi, ' ');
  }

  // 3. Extract EXPLICIT per-unit rate first (e.g., "₹80 किलो", "80 रुपये किलो", "80/kg", "80 के भाव")
  let explicitRate: number | undefined;
  const rateUnitPattern = '(किलोग्राम|किलो|किग्रा|kg|kilo|लीटर|लिटर|ltr|litre|liter|दर्जन|dozen|पीस|pcs)';
  const explicitRateRegex = new RegExp(
    `(?:(?:₹|rs\\.?|inr)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\\/|प्रति|पर|per)?\\s*${rateUnitPattern})|(?:(\\d+(?:\\.\\d+)?)\\s*(?:रुपये|रुपए|रूपये|₹|rs\\.?)\\s*(?:प्रति|पर|per|\\/)?\\s*${rateUnitPattern})|(?:(\\d+(?:\\.\\d+)?)\\s*(?:के भाव|रुपये भाव|per\\s*kg|\\/kg|\\/ltr))`,
    'i'
  );
  const rateMatch = working.match(explicitRateRegex);
  if (rateMatch) {
    const rNum = rateMatch[1] || rateMatch[3] || rateMatch[5];
    if (rNum) {
      explicitRate = parseFloat(rNum);
      working = working.replace(rateMatch[0], ' ');
    }
  }

  // 4. CRITICAL: Extract Quantity + Unit BEFORE extracting total rupee amount
  let quantity = 1;
  let unit = 'Pcs';
  let hasQtyUnit = false;

  const qtyUnitRegex = new RegExp(
    `(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})(?=\\s|$|[.,!?])`,
    'i'
  );
  const qtyMatch = working.match(qtyUnitRegex);
  if (qtyMatch) {
    quantity = parseFloat(qtyMatch[1]);
    unit = UNIT_MAP[qtyMatch[2].toLowerCase()] || qtyMatch[2];
    hasQtyUnit = true;
    working = working.replace(qtyMatch[0], ' ');
  }

  // 4b. Implicit per-unit rate after qty+unit was already extracted (e.g. "100 ग्राम टमाटर 80 किलो")
  if (!explicitRate && hasQtyUnit) {
    const implicitRateRegex = new RegExp(
      `(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*${rateUnitPattern}(?=\\s|$|[.,!?])`,
      'i'
    );
    const implicitMatch = working.match(implicitRateRegex);
    if (implicitMatch && implicitMatch[1]) {
      explicitRate = parseFloat(implicitMatch[1]);
      working = working.replace(implicitMatch[0], ' ');
    }
  }

  // 5. Compute Amount from explicit/implicit rate OR extract remaining Rupee Amount
  let amount: number | undefined;
  const effectiveQty = (unit === 'gm' || unit === 'ml') ? quantity / 1000 : quantity;

  if (explicitRate && explicitRate > 0) {
    amount = hasQtyUnit
      ? Number((explicitRate * effectiveQty).toFixed(2))
      : explicitRate;
  } else {
    const amountRegex = /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:रुपये|रुपए|रूपये|रुपया|rs\.?|₹)?/i;
    const amtMatch = working.match(amountRegex);
    if (amtMatch) {
      const rawNum = amtMatch[1] || amtMatch[2];
      if (rawNum) {
        amount = parseFloat(rawNum);
        working = working.replace(amtMatch[0], ' ');
      }
    }
  }

  // 6. Clean remaining text for Item Name
  const fillerWords = /(?:^|\s)(का|की|के|को|में|से|पर|के लिए|रुपये|रुपए|रूपये|रुपया|भाव|रेट|rs\.?|₹|लिखो|लिख दो|जोड़ो|जोड़ दो|डालो|ऐड करो|खर्च|add|paid|spent|for|of)(?=\s|$|[.,!?])/gi;
  const itemName = working
    .replace(fillerWords, ' ')
    .replace(/[₹,.:;!?-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 7. Strict Guards (NEVER save "₹8 ग्राम", "आधा पाव", or unit words as items)
  const isOnlyUnitWord = itemName !== '' && Boolean(UNIT_MAP[itemName.toLowerCase()]);

  if (hasQtyUnit && (!amount || amount <= 0)) {
    const label = itemName && !isOnlyUnitWord ? `${itemName} (${quantity} ${unit})` : `${quantity} ${unit}`;
    return {
      status: 'incomplete',
      missingReason: `⚠️ "${label}" की कीमत नहीं मिली। कृपया रुपये भी बताएं — जैसे: "10 किलो आलू 500 रुपये"`,
    };
  }

  if (!amount || amount <= 0) {
    return { status: 'not_entry' };
  }

  if (!itemName || isOnlyUnitWord) {
    return {
      status: 'incomplete',
      missingReason: `⚠️ ₹${amount} के लिए सामान का नाम नहीं मिला। कृपया नाम भी बताएं — जैसे: "₹${amount} चाय"`,
    };
  }

  const finalRate = explicitRate
    ? explicitRate
    : (effectiveQty > 0 ? Number((amount / effectiveQty).toFixed(2)) : amount);

  return {
    status: 'valid',
    itemName,
    quantity,
    unit,
    amount: Number(amount.toFixed(2)),
    rate: finalRate,
    paymentMode,
  };
}

/**
 * Layer 1: 0ms Instant Local Command Router (Zero Network Wait)
 * Executes common navigation, balance/totals queries, and direct `<amount> <item> [cash|upi]` entries locally.
 */
export function routeLayer1Local(input: FastBotLocalInput): Layer1RouteResult {
  const raw = normalizeHindiNumbers(input.query || '').trim();
  if (!raw) return { handled: false };

  const lower = raw.toLowerCase();
  const isHi = input.lang === 'hi';
  const nowMs = input.now ?? Date.now();
  const hasDigits = /\d+/.test(lower);

  // 1. Instant Balance & Totals Queries (must run BEFORE standalone Udhaar/Home navigation)
  if (
    /(pending\s*udhaar|udhaar\s*kitna|udhar\s*kitna|kitna\s*udhaar|kitna\s*udhar|उधार\s*कितना|कितना\s*उधार|उधार\s*बाकी|बाकी\s*उधार|लेना\s*देना\s*कितना)/i.test(
      lower
    )
  ) {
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

  if (
    /(आज\s*का\s*खर्च|आज\s*कितना|आज\s*खर्च|aaj\s*ka\s*kharch|aaj\s*kitna|today'?s?\s*spend|today\s*expense|\btoday\b)/i.test(
      lower
    ) &&
    !hasDigits
  ) {
    const todayStr = new Date(nowMs).toDateString();
    const todayExpenses = input.transactions.filter(
      (t) => t.type === 'EXPENSE' && new Date(t.timestamp).toDateString() === todayStr
    );
    const todayTotal = todayExpenses.reduce((sum, t) => sum + t.amount, 0);

    const reply = isHi
      ? `📅 आज का खर्च: ${formatIndianCurrency(todayTotal)} (${todayExpenses.length} एंट्री)`
      : `📅 Today's Spending: ${formatIndianCurrency(todayTotal)} (${todayExpenses.length} ${
          todayExpenses.length === 1 ? 'entry' : 'entries'
        })`;

    return { handled: true, reply };
  }

  if (
    /(इस\s*महीने|महीने\s*का\s*खर्च|मासिक\s*खर्च|is\s*mahine|this\s*month|monthly\s*spend|monthly\s*total)/i.test(
      lower
    ) &&
    !hasDigits
  ) {
    const net = input.monthlyIncome - input.monthlyExpense;
    const reply = isHi
      ? `📆 इस महीने (${input.activeWorkspaceName}) — खर्च: ${formatIndianCurrency(
          input.monthlyExpense
        )} · आमदनी: ${formatIndianCurrency(input.monthlyIncome)} · बचत: ${formatIndianCurrency(net)}`
      : `📆 This Month (${input.activeWorkspaceName}) — Spent: ${formatIndianCurrency(
          input.monthlyExpense
        )} · Income: ${formatIndianCurrency(input.monthlyIncome)} · Net: ${formatIndianCurrency(net)}`;

    return { handled: true, reply };
  }

  if (
    /(बैलेंस|कुल\s*बैलेंस|कैश\s*कितना|बैंक\s*कितना|balance|wallet\s*balance|total\s*balance|kitna\s*paisa)/i.test(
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

    const reply = isHi
      ? `💰 कुल बैलेंस (${input.activeWorkspaceName}): ${formatIndianCurrency(
          input.totalBalance
        )} (Cash: ${formatIndianCurrency(cashBal)} · Bank/UPI: ${formatIndianCurrency(onlineBal)})`
      : `💰 Total Balance (${input.activeWorkspaceName}): ${formatIndianCurrency(
          input.totalBalance
        )} (Cash: ${formatIndianCurrency(cashBal)} · Bank/UPI: ${formatIndianCurrency(onlineBal)})`;

    return { handled: true, reply };
  }

  // 2. Instant Simple & Qty/Rate Entry via unit-first & rate-first parser (`parseLocalShopEntry`)
  const hasQuestionOrCmdWords =
    /(\?|space|स्पेस|change|switch)/i.test(lower);

  if (!hasQuestionOrCmdWords && hasDigits) {
    const parsed = parseLocalShopEntry(input.query || '');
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
        const hasQtyUnit = !(parsed.quantity === 1 && parsed.unit === 'Pcs');
        const qtyLabel = hasQtyUnit ? ` (${parsed.quantity} ${parsed.unit} · ${modeLabel})` : ` (${modeLabel})`;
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
}): string {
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
      const d = new Date(t.timestamp).toISOString().slice(5, 10);
      const label = t.itemName || t.vendor || t.note || t.type;
      return `${t.id}|${d}|${t.type}|₹${t.amount}|${label}`;
    })
    .join('\n');

  const spaceNames = params.workspaces.map((w) => w.name).join(', ');

  return [
    `Space:${params.workspaceName} (All:${spaceNames || params.workspaceName})`,
    `Bal: Cash=₹${cashBal}, Bank/UPI=₹${bankUpiBal}, Total=₹${cashBal + bankUpiBal}`,
    `Month: In=₹${params.monthlyIncome}, Out=₹${params.monthlyExpense}`,
    `Udhaar: Receive=₹${toReceive}, Pay=₹${toPay}${udhaarList ? ` [${udhaarList}]` : ''}`,
    `Last8:\n${last8 || 'None'}`,
  ].join('\n');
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
