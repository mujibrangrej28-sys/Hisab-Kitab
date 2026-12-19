import { Capacitor } from '@capacitor/core';
import type { jsPDF as JsPDFType } from 'jspdf';
import type { Language, Transaction, Wallet, Workspace } from '../types';

export type StatementPeriodType = 'month' | 'year' | 'custom';
export type StatementTxTypeFilter = 'all' | 'expense' | 'income' | 'transfer';

export interface StatementFilterOptions {
  periodType: StatementPeriodType;
  year?: number; // e.g., 2026
  month?: number; // 1-12
  fromDate?: string; // local YYYY-MM-DD
  toDate?: string; // local YYYY-MM-DD
  spaceId?: string; // 'all' or specific workspaceId
  txType?: StatementTxTypeFilter;
}

export interface PaymentModeSummary {
  mode: string;
  count: number;
  totalSpent: number;
  totalReceived: number;
  totalTransfers: number;
  totalAmount: number;
}

export interface StatementSummary {
  totalSpent: number;
  totalReceived: number;
  totalTransfers: number;
  netBalance: number;
  count: number;
  byPaymentMode: Record<string, PaymentModeSummary>;
}

export interface StatementTxLike {
  id?: string;
  date?: string;
  timestamp?: number;
  createdAt?: number;
}

const BARE_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_NAMES_HI = [
  'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatDatePartsLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Timezone-safe local YYYY-MM-DD resolver for Statement filtering & display.
 * - Bare "YYYY-MM-DD" strings are returned as-is (ZERO UTC day shift).
 * - Numeric epoch timestamps or ISO timestamps are formatted using local Date parts.
 */
export function toLocalYYYYMMDD(tx: StatementTxLike | string | number): string {
  if (typeof tx === 'string') {
    const trimmed = tx.trim();
    if (BARE_DATE_REGEX.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return formatDatePartsLocal(parsed);
    return formatDatePartsLocal(new Date());
  }

  if (typeof tx === 'number') {
    const d = new Date(tx);
    return Number.isNaN(d.getTime()) ? formatDatePartsLocal(new Date()) : formatDatePartsLocal(d);
  }

  if (typeof tx.date === 'string') {
    const trimmed = tx.date.trim();
    if (BARE_DATE_REGEX.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return formatDatePartsLocal(parsed);
  }

  if (typeof tx.timestamp === 'number' && Number.isFinite(tx.timestamp)) {
    const d = new Date(tx.timestamp);
    if (!Number.isNaN(d.getTime())) return formatDatePartsLocal(d);
  }

  if (typeof tx.createdAt === 'number' && Number.isFinite(tx.createdAt)) {
    const d = new Date(tx.createdAt);
    if (!Number.isNaN(d.getTime())) return formatDatePartsLocal(d);
  }

  return formatDatePartsLocal(new Date());
}

export function formatStatementDisplayDate(dateStr: string): string {
  const m = BARE_DATE_REGEX.exec((dateStr || '').trim());
  if (!m) return dateStr;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatStatementItemLabel(tx: Transaction): string {
  const primary =
    (tx.itemName && tx.itemName.trim()) ||
    (tx.vendor && tx.vendor.trim()) ||
    (tx.shopName && tx.shopName.trim()) ||
    (tx.note && tx.note.trim()) ||
    (tx.type === 'TRANSFER'
      ? 'Wallet Transfer'
      : tx.type === 'INCOME'
      ? 'Income'
      : tx.type === 'UDHAAR_GIVEN'
      ? 'Udhaar Given'
      : tx.type === 'UDHAAR_TAKEN'
      ? 'Udhaar Taken'
      : 'Entry');

  if (tx.quantity && tx.quantity > 0) {
    const qtyPart = `${tx.quantity}${tx.unit ? ` ${tx.unit}` : ''}`.trim();
    if (!primary.toLowerCase().includes(qtyPart.toLowerCase())) {
      return `${primary} (${qtyPart})`;
    }
  }
  return primary;
}

export function getStatementPeriodLabel(
  options: StatementFilterOptions,
  lang: Language = 'en'
): string {
  const now = new Date();
  const year = options.year ?? now.getFullYear();
  const month = Math.min(12, Math.max(1, options.month ?? now.getMonth() + 1));

  if (options.periodType === 'month') {
    const mName = lang === 'hi' ? MONTH_NAMES_HI[month - 1] : MONTH_NAMES_EN[month - 1];
    return `${mName} ${year}`;
  }
  if (options.periodType === 'year') {
    return lang === 'hi' ? `पूरा साल ${year}` : `Full Year ${year}`;
  }
  const from = options.fromDate ? formatStatementDisplayDate(options.fromDate) : '...';
  const to = options.toDate ? formatStatementDisplayDate(options.toDate) : '...';
  return `${from} – ${to}`;
}

export function getStatementFileName(options: StatementFilterOptions): string {
  const now = new Date();
  const year = options.year ?? now.getFullYear();
  const month = String(Math.min(12, Math.max(1, options.month ?? now.getMonth() + 1))).padStart(
    2,
    '0'
  );
  if (options.periodType === 'month') {
    return `Hisab-Kitab-Statement-${year}-${month}.pdf`;
  }
  if (options.periodType === 'year') {
    return `Hisab-Kitab-Statement-${year}.pdf`;
  }
  return 'Hisab-Kitab-Statement-custom.pdf';
}

export function getAvailableStatementYears(transactions: Transaction[]): number[] {
  const currentYear = new Date().getFullYear();
  const years = new Set<number>([currentYear]);
  for (const tx of transactions) {
    const ds = toLocalYYYYMMDD(tx);
    const y = Number(ds.slice(0, 4));
    if (Number.isFinite(y) && y >= 2000 && y <= 2100) {
      years.add(y);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Pure filter function returning matching transactions sorted chronologically (oldest -> newest).
 */
export function filterStatementTransactions<T extends Transaction>(
  transactions: T[],
  options: StatementFilterOptions
): T[] {
  const now = new Date();
  const targetYear = options.year ?? now.getFullYear();
  const targetMonth = Math.min(12, Math.max(1, options.month ?? now.getMonth() + 1));
  const targetYM = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
  const targetYearPrefix = `${targetYear}-`;

  const fromDate = (options.fromDate || '').trim();
  const toDate = (options.toDate || '').trim();
  const spaceId = options.spaceId || 'all';
  const txType = options.txType || 'all';

  const matched = transactions.filter((tx) => {
    if (spaceId !== 'all' && tx.workspaceId !== spaceId) {
      return false;
    }

    if (txType !== 'all') {
      if (txType === 'expense' && tx.type !== 'EXPENSE') return false;
      if (txType === 'income' && tx.type !== 'INCOME') return false;
      if (txType === 'transfer' && tx.type !== 'TRANSFER') return false;
    }

    const ds = toLocalYYYYMMDD(tx);
    if (options.periodType === 'month') {
      return ds.startsWith(targetYM);
    }
    if (options.periodType === 'year') {
      return ds.startsWith(targetYearPrefix);
    }
    // Custom range
    if (fromDate && ds < fromDate) return false;
    if (toDate && ds > toDate) return false;
    return true;
  });

  // Sort chronologically (oldest -> newest, bank-statement style) with stable tie-break
  return [...matched].sort((a, b) => {
    const da = toLocalYYYYMMDD(a);
    const db = toLocalYYYYMMDD(b);
    if (da !== db) return da.localeCompare(db);
    const ta = a.timestamp || a.createdAt || 0;
    const tb = b.timestamp || b.createdAt || 0;
    if (ta !== tb) return ta - tb;
    return (a.id || '').localeCompare(b.id || '');
  });
}

/**
 * Pure summary engine.
 * Strictly tracks TRANSFER transactions in `totalTransfers` and EXCLUDES them from
 * `totalSpent` and `totalReceived` so `netBalance = totalReceived - totalSpent` stays exact.
 */
export function computeStatementSummary(
  filteredTxs: Transaction[],
  resolvePaymentMode?: (tx: Transaction) => string
): StatementSummary {
  let totalSpent = 0;
  let totalReceived = 0;
  let totalTransfers = 0;
  const byPaymentMode: Record<string, PaymentModeSummary> = {};

  for (const tx of filteredTxs) {
    const amt = Number.isFinite(Number(tx.amount)) ? Number(tx.amount) : 0;
    const mode =
      (resolvePaymentMode ? resolvePaymentMode(tx) : '') ||
      tx.walletId ||
      'Cash';

    if (!byPaymentMode[mode]) {
      byPaymentMode[mode] = {
        mode,
        count: 0,
        totalSpent: 0,
        totalReceived: 0,
        totalTransfers: 0,
        totalAmount: 0,
      };
    }

    const bucket = byPaymentMode[mode];
    bucket.count += 1;
    bucket.totalAmount = round2(bucket.totalAmount + amt);

    if (tx.type === 'TRANSFER') {
      totalTransfers = round2(totalTransfers + amt);
      bucket.totalTransfers = round2(bucket.totalTransfers + amt);
    } else if (tx.type === 'EXPENSE') {
      totalSpent = round2(totalSpent + amt);
      bucket.totalSpent = round2(bucket.totalSpent + amt);
    } else if (tx.type === 'INCOME') {
      totalReceived = round2(totalReceived + amt);
      bucket.totalReceived = round2(bucket.totalReceived + amt);
    }
  }

  return {
    totalSpent,
    totalReceived,
    totalTransfers,
    netBalance: round2(totalReceived - totalSpent),
    count: filteredTxs.length,
    byPaymentMode,
  };
}

/**
 * Deterministically splits statement rows across A4 pages.
 */
export function paginateStatementRows<T>(
  rows: T[],
  firstPageRows: number = 22,
  nextPageRows: number = 30
): T[][] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const safeFirst = Math.max(1, firstPageRows);
  const safeNext = Math.max(1, nextPageRows);

  const pages: T[][] = [];
  pages.push(rows.slice(0, safeFirst));

  let offset = safeFirst;
  while (offset < rows.length) {
    pages.push(rows.slice(offset, offset + safeNext));
    offset += safeNext;
  }

  return pages;
}

/**
 * Safe Canvas ellipsis truncation helper so long Hindi/Marwari names never overlap columns.
 */
export function fitText(
  ctx: Pick<CanvasRenderingContext2D, 'measureText'>,
  text: string,
  maxWidth: number
): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  const ellipsis = '…';
  let low = 0;
  let high = clean.length;
  let best = ellipsis;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = clean.slice(0, mid).trimEnd() + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

function formatINRPlain(amount: number): string {
  const rounded = round2(Math.abs(amount));
  try {
    return `₹${rounded.toLocaleString('en-IN', {
      minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  } catch {
    return `₹${rounded}`;
  }
}

async function waitForFontsReady(timeoutMs = 500): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.ready) {
    return;
  }
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // proceed safely with OS fallback fonts
  }
}

export interface GenerateStatementPdfParams {
  transactions: Transaction[];
  wallets: Wallet[];
  workspaces: Workspace[];
  options: StatementFilterOptions;
  lang?: Language;
}

const PDF_FONT_STACK =
  '"Noto Sans Devanagari", "Kohinoor Devanagari", system-ui, -apple-system, sans-serif';
const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 60;
const TABLE_W = PAGE_W - MARGIN_X * 2; // 1120px

// Column widths summing to 1120px
const COL_IDX_W = 60;
const COL_DATE_W = 160;
const COL_ITEM_W = 500;
const COL_MODE_W = 190;
const COL_AMT_W = 210;

function buildWalletLookup(wallets: Wallet[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const w of wallets) {
    map.set(w.id, w.name);
  }
  return map;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function generateStatementPdfDocument(
  params: GenerateStatementPdfParams
): Promise<{ pdf: JsPDFType; fileName: string; pageCount: number; rowCount: number }> {
  const { transactions, wallets, workspaces, options, lang = 'hi' } = params;
  await waitForFontsReady(500);
  const { jsPDF } = await import('jspdf');

  const walletMap = buildWalletLookup(wallets);
  const resolveMode = (tx: Transaction) => walletMap.get(tx.walletId) || 'Cash';
  const filtered = filterStatementTransactions(transactions, options);
  const summary = computeStatementSummary(filtered, resolveMode);
  const pages = paginateStatementRows(filtered, 22, 30);
  const totalPages = Math.max(1, pages.length);
  const periodLabel = getStatementPeriodLabel(options, lang);
  const spaceLabel =
    options.spaceId && options.spaceId !== 'all'
      ? workspaces.find((w) => w.id === options.spaceId)?.name || 'Selected Space'
      : lang === 'hi'
      ? 'सभी स्पेस (All Spaces)'
      : 'All Spaces';

  const generatedStr = new Date().toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Single reusable canvas (constant low RAM even for 20+ page yearly statements)
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for PDF generation.');
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let globalRowNum = 0;

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const pageRows = pages[pageIdx] || [];
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = 52;

    if (pageIdx === 0) {
      // Emerald Brand Banner
      drawRoundedRect(ctx, MARGIN_X, y, TABLE_W, 130, 14);
      ctx.fillStyle = '#047857';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 34px ${PDF_FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText('Hisab Kitab — Account Statement', MARGIN_X + 30, y + 54);

      ctx.fillStyle = '#D1FAE5';
      ctx.font = `600 22px ${PDF_FONT_STACK}`;
      ctx.fillText(
        fitText(ctx, `${periodLabel}  ·  ${spaceLabel}`, TABLE_W - 320),
        MARGIN_X + 30,
        y + 96
      );

      ctx.fillStyle = '#ECFDF5';
      ctx.font = `500 17px ${PDF_FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(`Generated: ${generatedStr}`, MARGIN_X + TABLE_W - 28, y + 48);
      ctx.fillText(`${summary.count} Entries`, MARGIN_X + TABLE_W - 28, y + 96);
      ctx.textAlign = 'left';

      y += 156;

      // 3-Card Summary Strip
      const cardGap = 20;
      const cardW = (TABLE_W - cardGap * 2) / 3;
      const cardH = 112;

      const cards = [
        {
          label: 'Total Spent / कुल खर्च',
          value: formatINRPlain(summary.totalSpent),
          bg: '#FEF2F2',
          border: '#FECACA',
          text: '#B91C1C',
        },
        {
          label: 'Total Received / कुल जमा',
          value: formatINRPlain(summary.totalReceived),
          bg: '#ECFDF5',
          border: '#A7F3D0',
          text: '#047857',
        },
        {
          label: 'Net Balance / शुद्ध शेष',
          value: `${summary.netBalance < 0 ? '-' : ''}${formatINRPlain(summary.netBalance)}`,
          bg: '#F1F5F9',
          border: '#CBD5E1',
          text: '#0F172A',
        },
      ];

      cards.forEach((c, idx) => {
        const cx = MARGIN_X + idx * (cardW + cardGap);
        drawRoundedRect(ctx, cx, y, cardW, cardH, 12);
        ctx.fillStyle = c.bg;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = c.border;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `600 18px ${PDF_FONT_STACK}`;
        ctx.textAlign = 'left';
        ctx.fillText(fitText(ctx, c.label, cardW - 36), cx + 18, y + 40);

        ctx.fillStyle = c.text;
        ctx.font = `700 32px ${PDF_FONT_STACK}`;
        ctx.fillText(fitText(ctx, c.value, cardW - 36), cx + 18, y + 86);
      });

      y += cardH + 22;

      // Payment Mode Compact Strip
      const modeSummaryParts = Object.values(summary.byPaymentMode).map(
        (m) => `${m.mode}: ${formatINRPlain(m.totalAmount)} (${m.count})`
      );
      if (summary.totalTransfers > 0) {
        modeSummaryParts.push(`Transfers (excl. spent/received): ${formatINRPlain(summary.totalTransfers)}`);
      }
      const modeLine =
        modeSummaryParts.length > 0
          ? `Payment Modes: ${modeSummaryParts.join('  ·  ')}`
          : 'No transactions in selected period.';

      drawRoundedRect(ctx, MARGIN_X, y, TABLE_W, 46, 8);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.font = `600 17px ${PDF_FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, modeLine, TABLE_W - 28), MARGIN_X + 14, y + 29);

      y += 66;
    } else {
      // Continuation page compact header
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 24px ${PDF_FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(`Hisab Kitab — ${periodLabel}`, MARGIN_X, y + 24);
      ctx.fillStyle = '#64748B';
      ctx.font = `500 18px ${PDF_FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(spaceLabel, MARGIN_X + TABLE_W, y + 24);
      ctx.textAlign = 'left';
      y += 44;
    }

    // Table Header
    const headerH = 54;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(MARGIN_X, y, TABLE_W, headerH);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 19px ${PDF_FONT_STACK}`;
    let colX = MARGIN_X;
    ctx.textAlign = 'left';
    ctx.fillText('#', colX + 12, y + 34);
    colX += COL_IDX_W;
    ctx.fillText('Date / तारीख', colX + 10, y + 34);
    colX += COL_DATE_W;
    ctx.fillText('Product / Item + Qty', colX + 12, y + 34);
    colX += COL_ITEM_W;
    ctx.fillText('Paid Via / माध्यम', colX + 10, y + 34);
    colX += COL_MODE_W;
    ctx.textAlign = 'right';
    ctx.fillText('Amount / राशि (₹)', colX + COL_AMT_W - 14, y + 34);
    ctx.textAlign = 'left';

    y += headerH;

    // Table Rows
    const rowH = 50;
    if (pageRows.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = `600 22px ${PDF_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText('No matching entries found.', MARGIN_X + TABLE_W / 2, y + 70);
      ctx.textAlign = 'left';
    } else {
      pageRows.forEach((tx, idx) => {
        globalRowNum += 1;
        if (idx % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(MARGIN_X, y, TABLE_W, rowH);
        }

        // Row bottom divider
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X, y + rowH);
        ctx.lineTo(MARGIN_X + TABLE_W, y + rowH);
        ctx.stroke();

        const ds = formatStatementDisplayDate(toLocalYYYYMMDD(tx));
        const itemLabel = formatStatementItemLabel(tx);
        const modeLabel = resolveMode(tx);

        let amtLabel = formatINRPlain(tx.amount);
        let amtColor = '#B91C1C';
        if (tx.type === 'INCOME') {
          amtLabel = `+${formatINRPlain(tx.amount)}`;
          amtColor = '#047857';
        } else if (tx.type === 'EXPENSE') {
          amtLabel = `-${formatINRPlain(tx.amount)}`;
          amtColor = '#B91C1C';
        } else if (tx.type === 'TRANSFER') {
          amtLabel = `${formatINRPlain(tx.amount)} (Transfer)`;
          amtColor = '#475569';
        } else if (tx.type === 'UDHAAR_GIVEN') {
          amtLabel = `${formatINRPlain(tx.amount)} (उधार दिया)`;
          amtColor = '#B45309';
        } else if (tx.type === 'UDHAAR_TAKEN') {
          amtLabel = `${formatINRPlain(tx.amount)} (उधार लिया)`;
          amtColor = '#1D4ED8';
        }

        let rx = MARGIN_X;
        ctx.fillStyle = '#64748B';
        ctx.font = `500 18px ${PDF_FONT_STACK}`;
        ctx.textAlign = 'left';
        ctx.fillText(String(globalRowNum), rx + 12, y + 32);
        rx += COL_IDX_W;

        ctx.fillStyle = '#334155';
        ctx.font = `600 18px ${PDF_FONT_STACK}`;
        ctx.fillText(fitText(ctx, ds, COL_DATE_W - 18), rx + 10, y + 32);
        rx += COL_DATE_W;

        ctx.fillStyle = '#0F172A';
        ctx.font = `600 19px ${PDF_FONT_STACK}`;
        ctx.fillText(fitText(ctx, itemLabel, COL_ITEM_W - 22), rx + 12, y + 32);
        rx += COL_ITEM_W;

        ctx.fillStyle = '#475569';
        ctx.font = `500 17px ${PDF_FONT_STACK}`;
        ctx.fillText(fitText(ctx, modeLabel, COL_MODE_W - 18), rx + 10, y + 32);
        rx += COL_MODE_W;

        ctx.fillStyle = amtColor;
        ctx.font = `700 19px ${PDF_FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(fitText(ctx, amtLabel, COL_AMT_W - 18), rx + COL_AMT_W - 14, y + 32);
        ctx.textAlign = 'left';

        y += rowH;
      });
    }

    // Footer
    const footerY = PAGE_H - 46;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, footerY - 24);
    ctx.lineTo(MARGIN_X + TABLE_W, footerY - 24);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `500 17px ${PDF_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `Page ${pageIdx + 1} of ${totalPages}  ·  Generated by Hisab Kitab`,
      PAGE_W / 2,
      footerY
    );
    ctx.textAlign = 'left';

    if (pageIdx > 0) {
      pdf.addPage();
    }
    const imgData = canvas.toDataURL('image/jpeg', 0.9);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  }

  return {
    pdf,
    fileName: getStatementFileName(options),
    pageCount: totalPages,
    rowCount: filtered.length,
  };
}

/**
 * Android 11–16 FileProvider-safe PDF export & share, with instant Blob download on Web.
 */
export async function downloadOrShareStatementPdf(
  params: GenerateStatementPdfParams
): Promise<{ mode: 'native-share' | 'web-download'; fileName: string; pageCount: number }> {
  const { pdf, fileName, pageCount } = await generateStatementPdfDocument(params);

  if (Capacitor.isNativePlatform()) {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const dataUri = pdf.output('datauristring');
    const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;

    // 1. ALWAYS write first to Directory.Cache (100% FileProvider-safe on Android 11–16)
    const cacheResult = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: Directory.Cache,
    });

    // 2. Best-effort permanent copy to Directory.Documents (never blocks sharing)
    try {
      await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Documents,
      });
    } catch {
      // Scoped storage may restrict Documents writes; Cache copy handles sharing cleanly
    }

    // 3. Launch native Share sheet immediately
    try {
      await Share.share({
        title: fileName,
        files: [cacheResult.uri],
      });
    } catch {
      await Share.share({
        title: fileName,
        url: cacheResult.uri,
      });
    }

    return { mode: 'native-share', fileName, pageCount };
  }

  // Web Browser: instant Blob URL <a download>
  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { mode: 'web-download', fileName, pageCount };
}
