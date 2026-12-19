import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ItemUnit } from '../types';
import { normalizeHindiNumbers } from './fastBotRouter';
import { normalizeItemName } from './itemNameNormalizer';

export interface OfflineBillOcrBlock {
  text: string;
  lines: string[];
}

export interface OfflineBillOcrResponse {
  text: string;
  blocks?: OfflineBillOcrBlock[];
}

export interface OfflineBillOcrPlugin {
  recognizeText(options: { base64Image: string }): Promise<OfflineBillOcrResponse>;
}

export const OfflineBillOcr = registerPlugin<OfflineBillOcrPlugin>('OfflineBillOcr');

export const PENDING_BILL_SCANS_KEY = 'hisab_pending_bill_scans';
const MAX_PENDING_SCANS = 5;

export interface PendingBillScan {
  id: string;
  dataUrl: string;
  base64Data: string;
  mimeType: string;
  receiptPath: string;
  savedAt: string;
  note?: string;
}

export interface ParsedOcrBillItem {
  name: string;
  quantity: number;
  unit: ItemUnit;
  rate: number;
  amount: number;
}

export interface ParsedOcrBillResult {
  vendor: string;
  items: ParsedOcrBillItem[];
  totalAmount: number;
  confidence: 'high' | 'low';
  rawText: string;
}

export function isNativeOfflineOcrAvailable(): boolean {
  try {
    return (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

export async function runOfflineBillOcr(base64Image: string): Promise<OfflineBillOcrResponse> {
  if (!base64Image || !base64Image.trim()) {
    throw new Error('No image data provided for offline OCR.');
  }
  return OfflineBillOcr.recognizeText({ base64Image });
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

function toAsciiDigits(text: string): string {
  return String(text || '').replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d);
}

const OCR_TOTAL_REGEX =
  /(grand\s*total|net\s*total|net\s*amount|total\s*payable|amount\s*payable|bill\s*amount|payable|\btotal\b|कुल\s*योग|कुल\s*राशि|कुल\s*रकम|बिल\s*राशि|देय\s*राशि|महायोग|कुल|योग)/i;

const OCR_SKIP_LINE_REGEX =
  /(gstin|gst\s*no|tax\s*invoice|cash\s*memo|invoice\s*no|bill\s*no|receipt\s*no|date\s*:|time\s*:|ph\s*:|phone|mob|mobile|tel\s*:|whatsapp|thank\s*you|thanks|visit\s*again|e\.?\s*&\s*o\.?e|signature|authorised|customer|name\s*:|address|addr|pin\s*code|fssai|pan\s*no|cgst|sgst|igst|subtotal|sub\s*total|discount|round\s*off|cash\s*received|change\s*due|item\s+qty|sr\.?\s*no|particulars|description|दिनांक|तारीख|मोबाइल|फोन|बिल\s*नंबर|धन्यवाद|हस्ताक्षर|पता)/i;

const UNIT_TOKEN_MAP: Record<string, ItemUnit> = {
  'किलोग्राम': 'kg', 'किलो': 'kg', 'किग्रा': 'kg', 'kgs': 'kg', 'kg': 'kg', 'kilo': 'kg', 'kilos': 'kg',
  'ग्राम': 'gm', 'ग्रा': 'gm', 'grams': 'gm', 'gram': 'gm', 'gms': 'gm', 'gm': 'gm', 'g': 'gm',
  'लीटर': 'ltr', 'लिटर': 'ltr', 'litres': 'ltr', 'liters': 'ltr', 'litre': 'ltr', 'liter': 'ltr', 'ltrs': 'ltr', 'ltr': 'ltr', 'l': 'ltr',
  'मिलीलीटर': 'ml', 'मिली': 'ml', 'ml': 'ml',
  'पैकेट': 'pcs', 'packets': 'pcs', 'packet': 'pcs', 'pkt': 'pcs',
  'कट्टा': 'bag', 'बोरी': 'bag', 'बैग': 'bag', 'bags': 'bag', 'bag': 'bag',
  'पीस': 'pcs', 'नग': 'pcs', 'pieces': 'pcs', 'piece': 'pcs', 'pcs': 'pcs', 'pc': 'pcs',
  'दर्जन': 'pcs', 'dozen': 'pcs', 'doz': 'pcs',
};

const OCR_UNIT_KEYS = Object.keys(UNIT_TOKEN_MAP).sort((a, b) => b.length - a.length).join('|');
const OCR_RB = '(?=$|[\\s,./!?)₹:;\\-])';
const OCR_LB = '(?:^|[\\s,(₹:/\\-])';

function extractQtyAndUnit(segment: string): {
  quantity: number;
  unit: ItemUnit;
  cleaned: string;
  found: boolean;
} {
  let s = segment;

  // Handle Marwari "पाव" variants inside OCR receipts
  const paavRules: Array<{ re: RegExp; qty: number; unit: ItemUnit }> = [
    { re: new RegExp(`${OCR_LB}डेढ़\\s*पाव${OCR_RB}`, 'i'), qty: 375, unit: 'gm' },
    { re: new RegExp(`${OCR_LB}सवा\\s*पाव${OCR_RB}`, 'i'), qty: 313, unit: 'gm' },
    { re: new RegExp(`${OCR_LB}आधा\\s*पाव${OCR_RB}`, 'i'), qty: 125, unit: 'gm' },
    { re: new RegExp(`${OCR_LB}(?:तीन|3)\\s*पाव${OCR_RB}`, 'i'), qty: 750, unit: 'gm' },
    { re: new RegExp(`${OCR_LB}(?:दो|2)\\s*पाव${OCR_RB}`, 'i'), qty: 500, unit: 'gm' },
    { re: new RegExp(`${OCR_LB}(?:एक|1)?\\s*पाव${OCR_RB}`, 'i'), qty: 250, unit: 'gm' },
  ];
  for (const r of paavRules) {
    const m = s.match(r.re);
    if (m) {
      s = s.replace(m[0], ' ');
      return { quantity: r.qty, unit: r.unit, cleaned: s.replace(/\s+/g, ' ').trim(), found: true };
    }
  }

  // Handle "धड़ी" / "मन"
  const dhadiMatch = s.match(new RegExp(`${OCR_LB}(\\d+(?:\\.\\d+)?)?\\s*धड़ी${OCR_RB}`, 'i'));
  if (dhadiMatch) {
    const n = dhadiMatch[1] ? parseFloat(dhadiMatch[1]) : 1;
    s = s.replace(dhadiMatch[0], ' ');
    return { quantity: n * 5, unit: 'kg', cleaned: s.replace(/\s+/g, ' ').trim(), found: true };
  }

  // Handle "आधा किलो/लीटर"
  const halfUnitMatch = s.match(new RegExp(`${OCR_LB}(आधा|डेढ़|ढाई)\\s*(${OCR_UNIT_KEYS})${OCR_RB}`, 'i'));
  if (halfUnitMatch) {
    const map: Record<string, number> = { 'आधा': 0.5, 'डेढ़': 1.5, 'ढाई': 2.5 };
    const unit = UNIT_TOKEN_MAP[halfUnitMatch[2].toLowerCase()] || 'kg';
    s = s.replace(halfUnitMatch[0], ' ');
    return {
      quantity: map[halfUnitMatch[1]] ?? 0.5,
      unit,
      cleaned: s.replace(/\s+/g, ' ').trim(),
      found: true,
    };
  }

  // Standard "<number> <unit>" or "<number><unit>"
  const stdMatch = s.match(new RegExp(`${OCR_LB}(\\d+(?:\\.\\d+)?)\\s*(${OCR_UNIT_KEYS})${OCR_RB}`, 'i'));
  if (stdMatch) {
    const qty = parseFloat(stdMatch[1]);
    const unit = UNIT_TOKEN_MAP[stdMatch[2].toLowerCase()] || 'pcs';
    s = s.replace(stdMatch[0], ' ');
    return {
      quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
      unit,
      cleaned: s.replace(/\s+/g, ' ').trim(),
      found: true,
    };
  }

  return { quantity: 1, unit: 'pcs', cleaned: s.trim(), found: false };
}

function parseCurrencyValue(line: string): number | null {
  // Look for explicit currency amount first (ignoring 10-digit phones / dates)
  const clean = toAsciiDigits(line).replace(/,/g, '');
  const curMatches = [
    ...clean.matchAll(/(?:₹|rs\.?|inr|रु\.?)\s*(\d{1,6}(?:\.\d{1,2})?)/gi),
    ...clean.matchAll(/(\d{1,6}(?:\.\d{1,2})?)\s*(?:₹|rs\.?|\/-|रुपये|रुपए|रु\.?)/gi),
  ];
  if (curMatches.length > 0) {
    const val = parseFloat(curMatches[curMatches.length - 1][1]);
    if (Number.isFinite(val) && val > 0 && val <= 500000) {
      return Number(val.toFixed(2));
    }
  }

  // Fallback: trailing standalone number on the line (avoiding dates like 18/12/2026 or 10-digit phones)
  const noDates = clean
    .replace(/\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b/g, ' ')
    .replace(/\b\d{10,}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ');
  const trailMatch = noDates.match(/(\d{1,6}(?:\.\d{1,2})?)\s*$/);
  if (trailMatch) {
    const val = parseFloat(trailMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 500000) {
      return Number(val.toFixed(2));
    }
  }
  return null;
}

function isLikelyVendorHeader(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 60) return false;
  if (OCR_SKIP_LINE_REGEX.test(trimmed)) return false;
  if (OCR_TOTAL_REGEX.test(trimmed)) return false;
  if (/\d{6,}/.test(trimmed)) return false; // Phone/GST/PIN-like line
  if (/[₹]|\brs\.?\b/i.test(trimmed)) return false;
  if (/\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b/.test(trimmed)) return false;
  // Must contain alphabetic or Devanagari letters (not just numbers/symbols)
  const letters = trimmed.match(/[A-Za-z\u0900-\u097F]/g) || [];
  return letters.length >= 3;
}

function cleanItemName(raw: string): string {
  return raw
    .replace(/^\s*\d{1,2}\s*[.)\-:]\s*/, '') // leading serial number "1. "
    .replace(/[₹:|]+/g, ' ')
    .replace(/\b(?:rs\.?|inr|रु\.?|\/-|रुपये|रुपए)\b/gi, ' ')
    .replace(/\s+[x×*]\s*/gi, ' ')
    .replace(/[\-–—]+$/g, ' ')
    .replace(/^[\-–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function calcEffectiveQty(quantity: number, unit: ItemUnit): number {
  if (unit === 'gm' || unit === 'ml') return quantity / 1000;
  return quantity;
}

/**
 * Pure deterministic receipt parser for Hindi, Marwari, and English OCR text.
 */
export function parseOcrBillText(
  rawText: string,
  appLang: 'hi' | 'en' = 'hi'
): ParsedOcrBillResult {
  const raw = String(rawText || '');
  const lines = raw
    .split(/\r?\n/)
    .map((l) => toAsciiDigits(l).trim())
    .filter((l) => l.length > 0);

  let vendor = '';
  let explicitTotal = 0;
  const items: ParsedOcrBillItem[] = [];
  const plausibleAmounts: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Pick first clean store/vendor header from top 4 lines
    if (!vendor && i < 4 && isLikelyVendorHeader(line)) {
      vendor = line.replace(/\s+/g, ' ').trim();
      continue;
    }

    // Prioritize explicit Total / Grand Total / कुल योग / बिल राशि lines
    if (OCR_TOTAL_REGEX.test(line)) {
      // Skip "subtotal" / "sub total" when looking for final grand total
      if (/sub\s*total|उप\s*योग/i.test(line)) {
        continue;
      }
      const totalCandidate = parseCurrencyValue(line);
      if (totalCandidate && totalCandidate > 0) {
        explicitTotal = totalCandidate;
      } else if (i + 1 < lines.length) {
        const nextLineTotal = parseCurrencyValue(lines[i + 1]);
        if (nextLineTotal && nextLineTotal > 0) {
          explicitTotal = nextLineTotal;
        }
      }
      continue;
    }

    if (OCR_SKIP_LINE_REGEX.test(line)) {
      continue;
    }

    // Strip dates, phone numbers, clock times before parsing item lines
    const sanitized = line
      .replace(/\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b/g, ' ')
      .replace(/\b\d{10,}\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}(?:\s*[APap][Mm])?\b/g, ' ')
      .trim();

    if (!sanitized) continue;

    // Must contain at least one letter/Devanagari character to be an item line
    if (!/[A-Za-z\u0900-\u097F]/.test(sanitized)) continue;

    // Normalize Marwari/Hindi fraction & number variants for qty extraction
    const normalizedLine = normalizeHindiNumbers(sanitized);

    // Track plausible currency amounts for fallback total
    const currencyHit = sanitized.match(/(?:₹|rs\.?|inr|रु\.?)\s*(\d{1,6}(?:\.\d{1,2})?)/i);
    if (currencyHit?.[1]) {
      const cVal = parseFloat(currencyHit[1]);
      if (Number.isFinite(cVal) && cVal > 0 && cVal <= 500000) {
        plausibleAmounts.push(cVal);
      }
    }

    // Check trailing amount: "... 120", "... ₹120", "... 120/-", "... Rs. 120.00"
    let amount = 0;
    let body = normalizedLine;

    const trailingAmountMatch = body.match(
      /(?:₹|rs\.?|inr|रु\.?)?\s*(\d{1,6}(?:\.\d{1,2})?)\s*(?:\/-|₹|rs\.?|रुपये|रुपए|रु\.?)?\s*$/i
    );
    if (!trailingAmountMatch) continue;

    amount = parseFloat(trailingAmountMatch[1]);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 500000) continue;

    body = body.slice(0, trailingAmountMatch.index ?? body.length).trim();
    plausibleAmounts.push(amount);

    // Check for "qty x rate" leftover on body (e.g. "2 x 40")
    const qtyRateMatch = body.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i);
    let parsedRate = 0;
    let explicitQty = 0;
    if (qtyRateMatch) {
      explicitQty = parseFloat(qtyRateMatch[1]);
      parsedRate = parseFloat(qtyRateMatch[2]);
      body = body.replace(qtyRateMatch[0], ' ').trim();
    }

    const qtyInfo = extractQtyAndUnit(body);
    let name = cleanItemName(qtyInfo.cleaned);

    // If a trailing standalone rate number remained right before the total (e.g. "Sugar 2 kg 45 90")
    const trailingRateMatch = name.match(/(\d+(?:\.\d+)?)\s*$/);
    if (trailingRateMatch && qtyInfo.found && !parsedRate) {
      const maybeRate = parseFloat(trailingRateMatch[1]);
      if (Number.isFinite(maybeRate) && maybeRate > 0) {
        const expectedTotal = maybeRate * calcEffectiveQty(qtyInfo.quantity, qtyInfo.unit);
        if (Math.abs(expectedTotal - amount) <= 1.5) {
          parsedRate = maybeRate;
          name = name.slice(0, trailingRateMatch.index ?? name.length).trim();
        }
      }
    }

    // Handle left-side price fallback if body became empty
    if (!name || !/[A-Za-z\u0900-\u097F]/.test(name)) continue;

    const finalQty = explicitQty > 0 && !qtyInfo.found ? explicitQty : qtyInfo.quantity;
    const finalUnit: ItemUnit = qtyInfo.unit;
    const effQty = calcEffectiveQty(finalQty, finalUnit);
    const finalRate =
      parsedRate > 0
        ? Number(parsedRate.toFixed(2))
        : effQty > 0
        ? Number((amount / effQty).toFixed(2))
        : Number(amount.toFixed(2));

    const normalizedName = normalizeItemName(name, appLang) || name;

    items.push({
      name: normalizedName,
      quantity: finalQty,
      unit: finalUnit,
      rate: finalRate,
      amount: Number(amount.toFixed(2)),
    });
  }

  const itemsSum = Number(items.reduce((sum, it) => sum + it.amount, 0).toFixed(2));
  const largestPlausible = plausibleAmounts.length > 0 ? Math.max(...plausibleAmounts) : 0;

  let totalAmount = 0;
  if (explicitTotal > 0) {
    totalAmount = Number(explicitTotal.toFixed(2));
  } else if (itemsSum > 0) {
    totalAmount = itemsSum;
  } else if (largestPlausible > 0) {
    totalAmount = Number(largestPlausible.toFixed(2));
  }

  const confidence: 'high' | 'low' =
    totalAmount > 0 && (items.length > 0 || explicitTotal > 0) ? 'high' : 'low';

  return {
    vendor,
    items,
    totalAmount,
    confidence,
    rawText: raw,
  };
}

// =============================================================================
// Offline Pending AI Scan Queue (`hisab_pending_bill_scans`)
// =============================================================================

export function loadPendingBillScans(): PendingBillScan[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_BILL_SCANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingBillScan =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.base64Data === 'string' &&
        typeof item.dataUrl === 'string'
    );
  } catch {
    return [];
  }
}

export function getPendingBillScanCount(): number {
  return loadPendingBillScans().length;
}

export function savePendingBillScan(
  scan: Omit<PendingBillScan, 'id' | 'savedAt'>
): { ok: boolean; scan?: PendingBillScan; count: number; error?: string } {
  if (typeof localStorage === 'undefined') {
    return { ok: false, count: 0, error: 'Storage unavailable' };
  }
  const existing = loadPendingBillScans();
  const entry: PendingBillScan = {
    ...scan,
    id: `pending-scan-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    savedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, MAX_PENDING_SCANS);
  try {
    localStorage.setItem(PENDING_BILL_SCANS_KEY, JSON.stringify(next));
    return { ok: true, scan: entry, count: next.length };
  } catch (err) {
    // Retry with fewer cached items if storage quota is tight
    const trimmed = [entry];
    try {
      localStorage.setItem(PENDING_BILL_SCANS_KEY, JSON.stringify(trimmed));
      return { ok: true, scan: entry, count: trimmed.length };
    } catch {
      return {
        ok: false,
        count: existing.length,
        error: err instanceof Error ? err.message : 'Storage quota exceeded',
      };
    }
  }
}

export function removePendingBillScan(id: string): PendingBillScan[] {
  if (typeof localStorage === 'undefined') return [];
  const next = loadPendingBillScans().filter((s) => s.id !== id);
  try {
    localStorage.setItem(PENDING_BILL_SCANS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
  return next;
}
