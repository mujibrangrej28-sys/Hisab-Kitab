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
- CHANGE_SETTING: {setting:"lang"|"appMode", value:"hi"|"en"|"SIMPLE"|"PROFESSIONAL"}
- OPEN_SCANNER: {}`;

function normalizeHindiNumbers(str: string): string {
  const map: Record<string, string> = {
    '०': '0',
    '१': '1',
    '२': '2',
    '३': '3',
    '४': '4',
    '५': '5',
    '६': '6',
    '७': '7',
    '८': '8',
    '९': '9',
  };
  return str.replace(/[०-९]/g, (c) => map[c] ?? c);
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

  // 2. Instant Simple Entry: `<amount> <item> [cash|कैश|upi|ऑनलाइन]`
  const hasUdhaarOrIncomeOrCmdWords =
    /(उधार|udhaar|udhar|सेटेल|settle|माफ|delete|हटा|mitao|remove|salary|सैलरी|income|आमदनी|मिला|wapas|वापस|space|स्पेस|change|switch|\?|कितना|kitna|क्या|kya|क्यों|why|compare)/i.test(
      lower
    );

  if (!hasUdhaarOrIncomeOrCmdWords && hasDigits) {
    let matchedAmount: number | null = null;
    let rawDesc = '';
    let explicitPayment: 'CASH' | 'UPI' | null = null;

    // Pattern A: "150 दूध कैश" / "₹100 चाय कैश" / "50 chai upi"
    const mStart = raw.match(
      /^[₹]?\s*(\d+(?:\.\d{1,2})?)\s*(?:₹|rs\.?|inr|रुपये|रुपए|rupaye)?\s+(.+)$/i
    );
    if (mStart) {
      matchedAmount = Math.round(Number(mStart[1]));
      rawDesc = mStart[2].trim();
    } else {
      // Pattern B: "दूध 150 कैश" / "chai 50 upi"
      const mEnd = raw.match(
        /^([a-zA-Z\u0900-\u097F][a-zA-Z\u0900-\u097F\s]{1,28}?)\s+[₹]?\s*(\d+(?:\.\d{1,2})?)(?:\s*(?:₹|rs\.?|रुपये|rupaye))?(?:\s+(cash|कैश|नकद|rokda|upi|gpay|phonepe|paytm|online|ऑनलाइन|बैंक|bank))?$/i
      );
      if (mEnd) {
        matchedAmount = Math.round(Number(mEnd[2]));
        rawDesc = [mEnd[1], mEnd[3]].filter(Boolean).join(' ').trim();
      }
    }

    if (matchedAmount && matchedAmount > 0 && rawDesc) {
      if (/\b(upi|gpay|phonepe|paytm|online|bank)\b|(ऑनलाइन|बैंक|यूपीआई)/i.test(rawDesc)) {
        explicitPayment = 'UPI';
      } else if (/\b(cash|rokda|nakad)\b|(कैश|नकद)/i.test(rawDesc)) {
        explicitPayment = 'CASH';
      }

      const cleanedItem = rawDesc
        .replace(
          /\b(cash|rokda|nakad|upi|gpay|phonepe|paytm|online|bank|rs\.?|inr|rupaye)\b/gi,
          ' '
        )
        .replace(/(कैश|नकद|ऑनलाइन|बैंक|यूपीआई|रुपये|रुपए|के|का|की|में)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      // Only treat as a crisp instant simple entry if item name is 1-4 words (complex multi-item sentences go to Layer 2 AI)
      const wordCount = cleanedItem ? cleanedItem.split(/\s+/).length : 0;
      if (cleanedItem && wordCount >= 1 && wordCount <= 4) {
        const paymentMode: 'CASH' | 'UPI' = explicitPayment || 'CASH';
        const modeLabel = paymentMode === 'UPI' ? 'UPI' : 'Cash';
        return {
          handled: true,
          reply: `✅ ₹${matchedAmount} ${cleanedItem} (${modeLabel}) जुड़ गया`,
          undoable: true,
          action: {
            type: 'ADD_ENTRY',
            payload: {
              txType: 'EXPENSE',
              amount: matchedAmount,
              itemName: cleanedItem,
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
