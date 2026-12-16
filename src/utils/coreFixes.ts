// src/utils/coreFixes.ts

// 1. RFC-4180 Compliant CSV Parser (Handles commas inside quotes, 13 columns & Transfer type)
export function parseCsvRows(csvText: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  const nonEmpty = rows.filter(r => r.some(cell => cell !== ''));
  if (nonEmpty.length < 2) return [];

  const headers = nonEmpty[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  return nonEmpty.slice(1).map(cols => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

// 2. Unified Gram/Kg & ML/Ltr 2-Way Rate Calculator (Same across Simple & Pro modes)
export function getEffectiveUnitQty(qty: number, unit: string): number {
  const safeQty = Number(qty) || 0;
  const u = (unit || '').toLowerCase().trim();
  if (u === 'gm' || u === 'g' || u === 'gram' || u === 'ml') {
    return safeQty / 1000;
  }
  return safeQty;
}

export function recalcItemLine(
  item: { quantity: number; unit: string; rate: number; amount: number },
  changedField: 'quantity' | 'unit' | 'rate' | 'amount'
) {
  const effQty = getEffectiveUnitQty(item.quantity, item.unit);

  if (changedField === 'amount') {
    const rate = effQty > 0 ? Number((item.amount / effQty).toFixed(2)) : 0;
    return { ...item, rate };
  }

  if (changedField === 'unit') {
    if (item.amount > 0 && effQty > 0) {
      return { ...item, rate: Number((item.amount / effQty).toFixed(2)) };
    }
    return { ...item, amount: Math.round(item.rate * effQty) };
  }

  const amount = Math.round(item.rate * effQty);
  return { ...item, amount };
}

// 3. Monthly Recurring Auto-Log Engine (Runs automatically on boot & date check)
export interface RecurringRule {
  id: string;
  title: string;
  amount: number;
  type: 'expense' | 'income';
  walletId: string;
  category: string;
  dueDay: number;
  autoLog: boolean;
  lastLoggedMonth?: string;
}

export function getDueAutoLogEntries(rules: RecurringRule[], now = new Date()) {
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const todayDay = now.getDate();

  const dueRules = rules.filter(
    r => r.autoLog && todayDay >= (Number(r.dueDay) || 1) && r.lastLoggedMonth !== currentMonth
  );

  return { currentMonth, dueRules };
}
