/**
 * Safe, zero-eval inline calculator parser for Hisab Kitab Amount inputs.
 * Supports +, -, *, ×, ÷, / and decimal numbers (e.g. "50+120+30" -> 200, "150*3" -> 450).
 */
export function evaluateMathExpression(raw: string): number | null {
  if (!raw || typeof raw !== 'string') return null;

  // Normalize Devanagari digits & math symbols
  const normalized = raw
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[₹,\s]/g, '')
    .replace(/[+\-*/.]+$/, ''); // Strip trailing incomplete operator

  if (!normalized) return null;

  // Only allow digits, decimal points, and +, -, *, /
  if (!/^[0-9.+\-*/]+$/.test(normalized)) {
    return null;
  }

  // Tokenize into numbers and operators
  const tokens: (number | string)[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (
      (ch === '+' || ch === '-') &&
      (i === 0 || typeof tokens[tokens.length - 1] === 'string')
    ) {
      // Unary sign attached to number
      let numStr = ch;
      i++;
      while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
        numStr += normalized[i];
        i++;
      }
      const val = parseFloat(numStr);
      if (isNaN(val)) return null;
      tokens.push(val);
    } else if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
        numStr += normalized[i];
        i++;
      }
      const val = parseFloat(numStr);
      if (isNaN(val)) return null;
      tokens.push(val);
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push(ch);
      i++;
    } else {
      return null;
    }
  }

  if (tokens.length === 0 || typeof tokens[0] !== 'number') return null;

  // Pass 1: * and /
  const pass1: (number | string)[] = [tokens[0]];
  for (let j = 1; j < tokens.length; j += 2) {
    const op = tokens[j];
    const nextVal = tokens[j + 1];
    if (typeof nextVal !== 'number') break;

    if (op === '*') {
      const prev = pass1.pop() as number;
      pass1.push(prev * nextVal);
    } else if (op === '/') {
      if (nextVal === 0) return null;
      const prev = pass1.pop() as number;
      pass1.push(prev / nextVal);
    } else {
      pass1.push(op, nextVal);
    }
  }

  // Pass 2: + and -
  let result = pass1[0] as number;
  for (let j = 1; j < pass1.length; j += 2) {
    const op = pass1[j];
    const nextVal = pass1[j + 1] as number;
    if (op === '+') result += nextVal;
    else if (op === '-') result -= nextVal;
  }

  if (!Number.isFinite(result)) return null;
  return Math.round(result * 100) / 100;
}

export function hasMathOperators(raw: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim().replace(/^[+-]/, '');
  return /[+\-*×/÷]/.test(trimmed);
}
