import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsvRows,
  getEffectiveUnitQty,
  recalcItemLine,
  getDueAutoLogEntries,
  RecurringRule,
} from './coreFixes';

test('parseCsvRows parses RFC-4180 quoted commas, escaped quotes, BOM and CRLF', () => {
  const csv = [
    '\uFEFFDate,Type,Amount,Item,Qty_Unit,Rate,Shop,Category,Wallet,Paid By,Bought For,Vendor,Note',
    '2026-12-01,EXPENSE,450,"Sugar, Loose","5 kg",90,"Sharma, Sons","Groceries & Vegetables","Cash / Rokda","Self (You)","","Sharma ""Main"" Store","Monthly, ration"',
    '2026-12-02,TRANSFER,1000,"","","","","Utilities & Bills","Bank Account","","","Transfer: Bank Account -> Cash / Rokda","ATM withdrawal"',
  ].join('\r\n');

  const rows = parseCsvRows(csv);
  assert.equal(rows.length, 2);

  assert.equal(rows[0]['date'], '2026-12-01');
  assert.equal(rows[0]['type'], 'EXPENSE');
  assert.equal(rows[0]['amount'], '450');
  assert.equal(rows[0]['item'], 'Sugar, Loose');
  assert.equal(rows[0]['shop'], 'Sharma, Sons');
  assert.equal(rows[0]['category'], 'Groceries & Vegetables');
  assert.equal(rows[0]['wallet'], 'Cash / Rokda');
  assert.equal(rows[0]['vendor'], 'Sharma "Main" Store');
  assert.equal(rows[0]['note'], 'Monthly, ration');

  assert.equal(rows[1]['type'], 'TRANSFER');
  assert.equal(rows[1]['amount'], '1000');
  assert.equal(rows[1]['note'], 'ATM withdrawal');
});

test('getEffectiveUnitQty and recalcItemLine handle gm/kg and ml/ltr consistently', () => {
  assert.equal(getEffectiveUnitQty(500, 'gm'), 0.5);
  assert.equal(getEffectiveUnitQty(250, 'ml'), 0.25);
  assert.equal(getEffectiveUnitQty(2, 'kg'), 2);

  // 500gm costing ₹400 -> ₹800/kg
  const byAmt = recalcItemLine(
    { quantity: 500, unit: 'gm', rate: 0, amount: 400 },
    'amount'
  );
  assert.equal(byAmt.rate, 800);

  // 250gm at ₹800/kg -> ₹200
  const byQty = recalcItemLine(
    { quantity: 250, unit: 'gm', rate: 800, amount: 400 },
    'quantity'
  );
  assert.equal(byQty.amount, 200);

  // Changing unit from kg to gm keeps amount 400 -> recalculates rate to 400 / 0.5 = 800
  const byUnitWithAmt = recalcItemLine(
    { quantity: 500, unit: 'gm', rate: 1, amount: 400 },
    'unit'
  );
  assert.equal(byUnitWithAmt.rate, 800);

  // Changing unit with no amount uses rate * effQty
  const byUnitNoAmt = recalcItemLine(
    { quantity: 500, unit: 'gm', rate: 800, amount: 0 },
    'unit'
  );
  assert.equal(byUnitNoAmt.amount, 400);
});

test('getDueAutoLogEntries returns only due active rules not logged in current month', () => {
  const rules: RecurringRule[] = [
    {
      id: 'r1',
      title: 'House Rent',
      amount: 12000,
      type: 'expense',
      walletId: 'w-bank',
      category: 'c-rent',
      dueDay: 5,
      autoLog: true,
    },
    {
      id: 'r2',
      title: 'Already Logged',
      amount: 1500,
      type: 'expense',
      walletId: 'w-upi',
      category: 'c-bills',
      dueDay: 10,
      autoLog: true,
      lastLoggedMonth: '2026-12',
    },
    {
      id: 'r3',
      title: 'Future Due Day',
      amount: 999,
      type: 'expense',
      walletId: 'w-upi',
      category: 'c-bills',
      dueDay: 25,
      autoLog: true,
    },
    {
      id: 'r4',
      title: 'Disabled AutoLog',
      amount: 500,
      type: 'expense',
      walletId: 'w-cash',
      category: 'c-bills',
      dueDay: 1,
      autoLog: false,
    },
  ];

  const { currentMonth, dueRules } = getDueAutoLogEntries(
    rules,
    new Date('2026-12-16T10:00:00Z')
  );
  assert.equal(currentMonth, '2026-12');
  assert.deepEqual(
    dueRules.map((r) => r.id),
    ['r1']
  );
});
