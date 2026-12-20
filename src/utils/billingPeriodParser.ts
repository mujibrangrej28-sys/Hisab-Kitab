const UB_START = '(?<![\\p{L}\\p{N}])';
const UB_END = '(?![\\p{L}\\p{N}])';

const FULL_MONTH_MAP: Array<{ pattern: string; labelHi: string }> = [
  { pattern: 'जनवरी|january', labelHi: 'जनवरी' },
  { pattern: 'फरवरी|फ़रवरी|february', labelHi: 'फरवरी' },
  { pattern: 'मार्च|march', labelHi: 'मार्च' },
  { pattern: 'अप्रैल|april', labelHi: 'अप्रैल' },
  { pattern: 'मई', labelHi: 'मई' },
  { pattern: 'जून|june', labelHi: 'जून' },
  { pattern: 'जुलाई|july', labelHi: 'जुलाई' },
  { pattern: 'अगस्त|august', labelHi: 'अगस्त' },
  { pattern: 'सितंबर|सितम्बर|september', labelHi: 'सितंबर' },
  { pattern: 'अक्टूबर|अक्तूबर|october', labelHi: 'अक्टूबर' },
  { pattern: 'नवंबर|नवम्बर|november', labelHi: 'नवंबर' },
  { pattern: 'दिसंबर|दिसम्बर|december', labelHi: 'दिसंबर' },
];

const SHORT_LATIN_MONTH_MAP: Array<{ pattern: string; labelHi: string }> = [
  { pattern: 'jan', labelHi: 'जनवरी' },
  { pattern: 'feb', labelHi: 'फरवरी' },
  { pattern: 'mar', labelHi: 'मार्च' },
  { pattern: 'apr', labelHi: 'अप्रैल' },
  { pattern: 'may', labelHi: 'मई' },
  { pattern: 'jun', labelHi: 'जून' },
  { pattern: 'jul', labelHi: 'जुलाई' },
  { pattern: 'aug', labelHi: 'अगस्त' },
  { pattern: 'sept|sep', labelHi: 'सितंबर' },
  { pattern: 'oct', labelHi: 'अक्टूबर' },
  { pattern: 'nov', labelHi: 'नवंबर' },
  { pattern: 'dec', labelHi: 'दिसंबर' },
];

const FULL_MONTH_UNION = FULL_MONTH_MAP.map((m) => m.pattern).join('|');
const SHORT_MONTH_UNION = SHORT_LATIN_MONTH_MAP.map((m) => m.pattern).join('|');
const ALL_MONTH_UNION = `${FULL_MONTH_UNION}|${SHORT_MONTH_UNION}`;

const MONTH_UNIT_WORD = '(?:महीने|महिने|महीना|माह|months?)';
const POSTPOSITION_WORD = '(?:का|की|के|को|ka|ki|ke|of)';
const BILL_WORD = '(?:बिल|bill)';
const SHORT_MONTH_ANCHOR =
  '(?:months?|bill|rent|fees?|ka|ki|ke|mahina|mahine|mah|महीने|महिने|महीना|माह|बिल|का|की|के|किराया|फीस)';

const RELATIVE_BILL_RE = new RegExp(
  `${UB_START}(?:पिछले\\s*(?:महीने|महिने|माह)\\s*(?:का|की|के)?\\s*${BILL_WORD}|last\\s+month'?s?\\s+${BILL_WORD})${UB_END}`,
  'iu'
);
const RELATIVE_MONTH_RE = new RegExp(
  `${UB_START}(?:पिछले\\s*(?:महीने|महिने|माह)(?:\\s*(?:का|की|के))?|last\\s+month(?:'s)?)${UB_END}`,
  'iu'
);

const STANDALONE_BILL_RE = new RegExp(`${UB_START}${BILL_WORD}${UB_END}`, 'iu');
const SPECIFIC_DAY_MONTH_RE = new RegExp(
  `${UB_START}(?:0?[1-9]|[12][0-9]|3[01])(?:st|nd|rd|th)?\\s+(?:${ALL_MONTH_UNION})${UB_END}`,
  'iu'
);
const EXPLICIT_PAYMENT_DAY_RE = new RegExp(
  `${UB_START}(?:कल|परसों|yesterday|(?:0?[1-9]|[12][0-9]|3[01])(?:st|nd|rd|th)?\\s+(?:${ALL_MONTH_UNION}))${UB_END}`,
  'iu'
);

const NON_ITEM_TOKENS_RE = new RegExp(
  `${UB_START}(?:\\d+(?:\\.\\d+)?|₹|rs\\.?|inr|रुपये|रुपए|रूपये|रुपीस|रुपीज़|रुपीज|रुपया|रु\\.?|rupees?|rupee|rupaye|ruppes|rupes|किलोग्राम|किलो|किग्रा|ग्राम|ग्रा\\.?|लीटर|लिटर|मिलीलीटर|मिली|पैकेट|पैकिट|पैक|पीस|नग|बोरी|कट्टा|दर्जन|पाव|आधा|डेढ़|डेट|ढाई|सवा|पौने|साढ़े|धड़ी|मन|kgs?|kilos?|gms?|grams?|ltrs?|litres?|liters?|ml|pkts?|packets?|packs?|pcs?|pc|bag|bags|dozen|doz|का|की|के|को|में|से|पर|ने|ka|ki|ke|ko|me|se|par|of|for|cash|upi|कैश|नकद|नगद|ऑनलाइन|online|रोकड़ा|लिया|ली|लिए|लिये|दिया|दियो|लाया|लायो|खरीदा|खरीदी|खरीदे|लिखो|जोड़ो|डालो|खर्च|खर्चा|बिल|bill|महीने|महिने|महीना|माह|months?|पिछले|last|add|paid|spent|bought)${UB_END}`,
  'giu'
);

function mapMonthTokenToHindi(token: string): string | undefined {
  const lower = token.trim().toLowerCase();
  for (const entry of FULL_MONTH_MAP) {
    const alts = entry.pattern.split('|');
    if (alts.includes(lower)) return entry.labelHi;
  }
  for (const entry of SHORT_LATIN_MONTH_MAP) {
    const alts = entry.pattern.split('|');
    if (alts.includes(lower)) return entry.labelHi;
  }
  return undefined;
}

function hasRemainingItemText(candidate: string): boolean {
  const stripped = candidate
    .replace(NON_ITEM_TOKENS_RE, ' ')
    .replace(/[\s,.:;!?/\\()+-]+/g, ' ')
    .trim();
  return stripped.length > 0 && /[\p{L}]/u.test(stripped);
}

function stripStandaloneBillWithGuard(working: string): string {
  const billWithPrePostRe = new RegExp(
    `(?:${UB_START}${POSTPOSITION_WORD}\\s+)?${UB_START}${BILL_WORD}${UB_END}`,
    'giu'
  );
  const candidate = working
    .replace(billWithPrePostRe, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return hasRemainingItemText(candidate) ? candidate : working.replace(/\s+/g, ' ').trim();
}

function trimEdgeConnectorWords(text: string): string {
  return text
    .replace(/^\s*(?:का|की|के|को|में|से|ka|ki|ke|of)\s+/giu, '')
    .replace(/\s+(?:का|की|के|को|में|से|ka|ki|ke|of)\s*$/giu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasExplicitPaymentDay(text: string): boolean {
  if (!text) return false;
  return EXPLICIT_PAYMENT_DAY_RE.test(text);
}

export interface ExtractedBillingPeriod {
  billingPeriod?: string;
  cleanedText: string;
}

/**
 * Pure, order-independent billing period extractor for monthly bills.
 * Guards against:
 * - Specific-day dates (e.g. "15 नवंबर को", "20 Dec")
 * - Short English month false positives (e.g. "machhar mar dawai", "jan seva")
 * - Hindi pronoun "मैं" vs month "मई"
 * - Empty item names when only "<month> महीने का बिल <amount>" is spoken
 */
export function extractBillingPeriodFromText(text: string): ExtractedBillingPeriod {
  const original = String(text || '').trim();
  if (!original) return { billingPeriod: undefined, cleanedText: '' };

  // Specific-day date guard (e.g. "15 नवंबर", "20 Dec", "5 दिसंबर को")
  if (SPECIFIC_DAY_MONTH_RE.test(original)) {
    return { billingPeriod: undefined, cleanedText: original };
  }

  const hasBillKeyword = STANDALONE_BILL_RE.test(original);

  // 1. Relative phrases ("पिछले महीने का बिल", "last month bill", "पिछले महीने का किराया")
  const relBillMatch = original.match(RELATIVE_BILL_RE);
  if (relBillMatch) {
    let working = original.replace(relBillMatch[0], ' ').replace(/\s+/g, ' ').trim();
    if (!hasRemainingItemText(working)) {
      working = `${working} बिल`.replace(/\s+/g, ' ').trim();
    }
    return {
      billingPeriod: 'पिछला बिल',
      cleanedText: trimEdgeConnectorWords(working),
    };
  }

  const relMonthMatch = original.match(RELATIVE_MONTH_RE);
  if (relMonthMatch) {
    let working = original.replace(relMonthMatch[0], ' ').replace(/\s+/g, ' ').trim();
    if (hasBillKeyword) {
      working = stripStandaloneBillWithGuard(working);
    }
    return {
      billingPeriod: hasBillKeyword ? 'पिछला बिल' : 'पिछला माह',
      cleanedText: trimEdgeConnectorWords(working),
    };
  }

  // 2. Full Hindi/English month phrase match
  const fullMonthPhraseRe = new RegExp(
    `${UB_START}(${FULL_MONTH_UNION})(?:\\s+${MONTH_UNIT_WORD})?(?:\\s+${POSTPOSITION_WORD})?(?:\\s+${BILL_WORD})?${UB_END}`,
    'iu'
  );
  const fullMatch = original.match(fullMonthPhraseRe);
  if (fullMatch && fullMatch[1]) {
    const monthHi = mapMonthTokenToHindi(fullMatch[1]);
    if (monthHi) {
      const billingPeriod = `${monthHi} ${hasBillKeyword ? 'बिल' : 'माह'}`;
      let working = original.replace(fullMatch[0], ' ').replace(/\s+/g, ' ').trim();
      if (hasBillKeyword) {
        working = stripStandaloneBillWithGuard(working);
        if (!hasRemainingItemText(working)) {
          working = `${working} बिल`.replace(/\s+/g, ' ').trim();
        }
      }
      return {
        billingPeriod,
        cleanedText: trimEdgeConnectorWords(working),
      };
    }
  }

  // 3. Short English abbreviation match — ONLY when directly paired with a billing/month anchor
  const shortAfterAnchorRe = new RegExp(
    `${UB_START}(${SHORT_MONTH_UNION})\\s+(?:${MONTH_UNIT_WORD}\\s+)?(?:${POSTPOSITION_WORD}\\s+)?(${SHORT_MONTH_ANCHOR})${UB_END}`,
    'iu'
  );
  const shortMatch = original.match(shortAfterAnchorRe);
  if (shortMatch && shortMatch[1]) {
    const anchor = shortMatch[2].toLowerCase();
    const monthHi = mapMonthTokenToHindi(shortMatch[1]);
    if (monthHi) {
      const billingPeriod = `${monthHi} ${hasBillKeyword ? 'बिल' : 'माह'}`;
      // Preserve rent/fees/किराया/फीस item nouns while removing the month token and month/bill connectors
      const preserveAnchor = /^(?:rent|fees?|किराया|फीस)$/i.test(anchor);
      const replacement = preserveAnchor ? ` ${shortMatch[2]} ` : ' ';
      let working = original.replace(shortMatch[0], replacement).replace(/\s+/g, ' ').trim();
      if (hasBillKeyword) {
        working = stripStandaloneBillWithGuard(working);
        if (!hasRemainingItemText(working)) {
          working = `${working} बिल`.replace(/\s+/g, ' ').trim();
        }
      }
      return {
        billingPeriod,
        cleanedText: trimEdgeConnectorWords(working),
      };
    }
  }

  // Short English month immediately following "bill"/"rent"/"fees" (e.g. "bill nov", "milk bill dec")
  const shortBeforeAnchorRe = new RegExp(
    `${UB_START}(${BILL_WORD}|rent|fees?|किराया|फीस)\\s+(${SHORT_MONTH_UNION})${UB_END}`,
    'iu'
  );
  const shortRevMatch = original.match(shortBeforeAnchorRe);
  if (shortRevMatch && shortRevMatch[2]) {
    const leadWord = shortRevMatch[1];
    const monthHi = mapMonthTokenToHindi(shortRevMatch[2]);
    if (monthHi) {
      const billingPeriod = `${monthHi} ${hasBillKeyword ? 'बिल' : 'माह'}`;
      const preserveLead = /^(?:rent|fees?|किराया|फीस)$/i.test(leadWord);
      let working = original
        .replace(shortRevMatch[0], preserveLead ? ` ${leadWord} ` : ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (hasBillKeyword) {
        working = stripStandaloneBillWithGuard(working);
        if (!hasRemainingItemText(working)) {
          working = `${working} बिल`.replace(/\s+/g, ' ').trim();
        }
      }
      return {
        billingPeriod,
        cleanedText: trimEdgeConnectorWords(working),
      };
    }
  }

  return { billingPeriod: undefined, cleanedText: original };
}

/**
 * Cleans month glue off an item name (e.g. "दूध नवंबर" -> "दूध", "नवंबर दूध" -> "दूध")
 * for sanitizing both tx.itemName and tx.items[i] labels safely.
 */
export function stripMonthFromItemName(
  name: string,
  hasBillHint?: boolean
): { cleanedName: string; extractedPeriod?: string } {
  const original = String(name || '').trim();
  if (!original) return { cleanedName: '' };

  if (SPECIFIC_DAY_MONTH_RE.test(original)) {
    return { cleanedName: original };
  }

  // First try full billing-period extraction
  const hasBillWord = Boolean(hasBillHint) || STANDALONE_BILL_RE.test(original);
  const ext = extractBillingPeriodFromText(original);
  if (ext.billingPeriod) {
    let label = ext.billingPeriod;
    if (hasBillHint && label.endsWith(' माह')) {
      label = label.replace(/ माह$/, ' बिल');
    }
    const cleaned = trimEdgeConnectorWords(ext.cleanedText);
    return {
      cleanedName: cleaned || (hasBillWord ? 'बिल' : original),
      extractedPeriod: label,
    };
  }

  // Fallback for trailing/leading short Latin month glued directly onto an item name (e.g. "Milk Nov")
  const shortGlueRe = new RegExp(
    `(?:^\\s*(${SHORT_MONTH_UNION})\\s+|\\s+(${SHORT_MONTH_UNION})\\s*$)`,
    'iu'
  );
  const glueMatch = original.match(shortGlueRe);
  if (glueMatch && hasBillHint) {
    const token = glueMatch[1] || glueMatch[2];
    const monthHi = token ? mapMonthTokenToHindi(token) : undefined;
    if (monthHi) {
      const cleaned = trimEdgeConnectorWords(original.replace(glueMatch[0], ' '));
      if (cleaned) {
        return {
          cleanedName: cleaned,
          extractedPeriod: `${monthHi} बिल`,
        };
      }
    }
  }

  return { cleanedName: original };
}
