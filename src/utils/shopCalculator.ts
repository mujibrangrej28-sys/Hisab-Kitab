/**
 * Safe, zero-eval Shop Calculator arithmetic & Marwari Paav quick-rate utilities.
 */

export interface PaavQuickChip {
  id: string;
  label: string;
  exactGrams: number;
  displayGrams: number;
}

export const PAAV_QUICK_CHIPS: PaavQuickChip[] = [
  { id: '1-paav', label: '1 पाव 250g', exactGrams: 250, displayGrams: 250 },
  { id: 'sawa-paav', label: 'सवा पाव ~313g', exactGrams: 312.5, displayGrams: 313 },
  { id: 'dedh-paav', label: 'डेढ़ पाव 375g', exactGrams: 375, displayGrams: 375 },
  { id: 'paune-do-paav', label: 'पौने 2 पाव ~438g', exactGrams: 437.5, displayGrams: 438 },
  { id: 'half-kg', label: '½ kg', exactGrams: 500, displayGrams: 500 },
  { id: 'dhai-paav', label: 'ढाई पाव 625g', exactGrams: 625, displayGrams: 625 },
  { id: '3-paav', label: '3 पाव 750g', exactGrams: 750, displayGrams: 750 },
  { id: 'sawa-3-paav', label: 'सवा 3 पाव ~813g', exactGrams: 812.5, displayGrams: 813 },
  { id: 'sadhe-3-paav', label: 'साढ़े 3 पाव 875g', exactGrams: 875, displayGrams: 875 },
  { id: 'paune-4-paav', label: 'पौने 4 पाव ~938g', exactGrams: 937.5, displayGrams: 938 },
];

/**
 * Cleans floating-point arithmetic drift (e.g. 0.1 + 0.2 -> 0.3).
 */
export function roundCalcFloat(num: number): number {
  if (!Number.isFinite(num)) return 0;
  const rounded = Number(num.toPrecision(12));
  return Number(rounded.toFixed(6));
}

/**
 * Safely evaluates calculator expressions supporting +, -, *, ×, ÷, /, and % without eval().
 * Percentage behavior:
 * - "200 + 10%" -> 220 (10% of 200 added)
 * - "200 - 10%" -> 180 (10% of 200 subtracted)
 * - "200 * 10%" -> 20 (200 * 0.1)
 * - "200 / 50%" -> 400 (200 / 0.5)
 * - "50%" -> 0.5
 */
export function evaluateShopCalculatorExpression(raw: string): number | null {
  if (!raw || typeof raw !== 'string') return null;

  const cleaned = raw
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[₹,\s]/g, '')
    .replace(/[+\-*/.]+$/, '');

  if (!cleaned) return null;
  if (!/^[0-9.+\-*/%]+$/.test(cleaned)) return null;

  type Token =
    | { kind: 'num'; value: number; isPercent: boolean }
    | { kind: 'op'; op: '+' | '-' | '*' | '/' };

  const tokens: Token[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (
      (ch === '+' || ch === '-') &&
      (tokens.length === 0 || tokens[tokens.length - 1].kind === 'op')
    ) {
      let numStr = ch;
      i++;
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        numStr += cleaned[i];
        i++;
      }
      if (numStr === '+' || numStr === '-' || numStr.endsWith('.')) {
        if (numStr === '+' || numStr === '-') return null;
      }
      const parsed = parseFloat(numStr);
      if (Number.isNaN(parsed)) return null;
      let isPercent = false;
      if (cleaned[i] === '%') {
        isPercent = true;
        i++;
      }
      tokens.push({ kind: 'num', value: parsed, isPercent });
    } else if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        if (cleaned[i] === '.') dotCount++;
        if (dotCount > 1) return null;
        numStr += cleaned[i];
        i++;
      }
      const parsed = parseFloat(numStr);
      if (Number.isNaN(parsed)) return null;
      let isPercent = false;
      if (cleaned[i] === '%') {
        isPercent = true;
        i++;
      }
      tokens.push({ kind: 'num', value: parsed, isPercent });
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      if (tokens.length === 0 || tokens[tokens.length - 1].kind === 'op') {
        return null;
      }
      tokens.push({ kind: 'op', op: ch });
      i++;
    } else {
      return null;
    }
  }

  if (tokens.length === 0) return null;
  if (tokens[tokens.length - 1].kind === 'op') tokens.pop();
  if (tokens.length === 0 || tokens[0].kind !== 'num') return null;

  // Standalone single number (e.g., "50%" -> 0.5)
  const firstToken = tokens[0];
  const initialVal = firstToken.isPercent ? firstToken.value / 100 : firstToken.value;

  // Pass 1: resolve * and / precedence first while preserving isPercent metadata on + / -
  type P1Item =
    | { kind: 'num'; value: number; isPercent: boolean }
    | { kind: 'op'; op: '+' | '-' };
  const p1Tokens: P1Item[] = [{ kind: 'num', value: initialVal, isPercent: false }];

  for (let idx = 1; idx < tokens.length; idx += 2) {
    const opTok = tokens[idx];
    const numTok = tokens[idx + 1];
    if (!opTok || opTok.kind !== 'op' || !numTok || numTok.kind !== 'num') break;

    if (opTok.op === '*' || opTok.op === '/') {
      const prev = p1Tokens.pop() as { kind: 'num'; value: number; isPercent: boolean };
      const rhs = numTok.isPercent ? numTok.value / 100 : numTok.value;
      if (opTok.op === '*') {
        p1Tokens.push({ kind: 'num', value: roundCalcFloat(prev.value * rhs), isPercent: false });
      } else {
        if (rhs === 0) return null;
        p1Tokens.push({ kind: 'num', value: roundCalcFloat(prev.value / rhs), isPercent: false });
      }
    } else {
      p1Tokens.push({ kind: 'op', op: opTok.op });
      p1Tokens.push({ kind: 'num', value: numTok.value, isPercent: numTok.isPercent });
    }
  }

  let acc = (p1Tokens[0] as { kind: 'num'; value: number }).value;
  for (let idx = 1; idx < p1Tokens.length; idx += 2) {
    const opItem = p1Tokens[idx] as { kind: 'op'; op: '+' | '-' };
    const rhsItem = p1Tokens[idx + 1] as { kind: 'num'; value: number; isPercent: boolean };
    const delta = rhsItem.isPercent ? roundCalcFloat((acc * rhsItem.value) / 100) : rhsItem.value;
    acc = opItem.op === '+' ? roundCalcFloat(acc + delta) : roundCalcFloat(acc - delta);
  }

  if (!Number.isFinite(acc)) return null;
  return roundCalcFloat(acc);
}

/**
 * Computes exact ₹ total from exact grams and ₹/kg rate (e.g. 312.5g at ₹80/kg = ₹25).
 */
export function computePaavRateTotal(exactGrams: number, ratePerKg: number): number {
  if (!Number.isFinite(exactGrams) || !Number.isFinite(ratePerKg) || exactGrams <= 0 || ratePerKg <= 0) {
    return 0;
  }
  return Number(((exactGrams / 1000) * ratePerKg).toFixed(2));
}

export function formatCalcNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = roundCalcFloat(val);
  // Display up to 2 decimal places if fractional rupees, otherwise clean integer
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('en-IN');
  }
  return Number(rounded.toFixed(4)).toLocaleString('en-IN', { maximumFractionDigits: 4 });
}
