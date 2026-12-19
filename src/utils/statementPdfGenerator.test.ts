import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../types';
import {
  toLocalYYYYMMDD,
  filterStatementTransactions,
  computeStatementSummary,
  paginateStatementRows,
} from './statementPdfGenerator';

function makeTx(
  id: string,
  overrides: Partial<Transaction> = {}
): Transaction {
  const defaultTs = new Date(2026, 11, 15, 10, 30, 0).getTime(); // Dec 15, 2026 local
  return {
    id,
    workspaceId: 'ws-ghar',
    amount: 100,
    type: 'EXPENSE',
    timestamp: defaultTs,
    walletId: 'w-cash',
    categoryId: 'cat-general',
    itemName: `Entry ${id}`,
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: defaultTs,
    ...overrides,
  };
}

describe('statementPdfGenerator', () => {
  it('11. toLocalYYYYMMDD preserves bare YYYY-MM-DD without UTC day shift and formats local dates', () => {
    assert.equal(toLocalYYYYMMDD('2026-12-01'), '2026-12-01');
    assert.equal(toLocalYYYYMMDD({ date: '2026-01-31' }), '2026-01-31');

    const localMidnight = new Date(2026, 11, 5, 0, 15, 0).getTime();
    assert.equal(toLocalYYYYMMDD(localMidnight), '2026-12-05');
    assert.equal(toLocalYYYYMMDD({ timestamp: localMidnight }), '2026-12-05');

    const localLateNight = new Date(2026, 11, 31, 23, 55, 0).getTime();
    assert.equal(toLocalYYYYMMDD({ createdAt: localLateNight }), '2026-12-31');
  });

  it('12. monthly filter returns only matching month entries sorted chronologically', () => {
    const txs: Transaction[] = [
      makeTx('tx-nov', { timestamp: new Date(2026, 10, 30, 20, 0).getTime(), amount: 50 }),
      makeTx('tx-dec-20', { timestamp: new Date(2026, 11, 20, 9, 0).getTime(), amount: 200 }),
      makeTx('tx-dec-02', { timestamp: new Date(2026, 11, 2, 18, 0).getTime(), amount: 150 }),
      makeTx('tx-jan-2027', { timestamp: new Date(2027, 0, 1, 8, 0).getTime(), amount: 300 }),
    ];

    const filtered = filterStatementTransactions(txs, {
      periodType: 'month',
      year: 2026,
      month: 12,
      spaceId: 'all',
      txType: 'all',
    });

    assert.deepEqual(
      filtered.map((t) => t.id),
      ['tx-dec-02', 'tx-dec-20']
    );
  });

  it('13. yearly filter includes all 2026 entries across months and excludes 2025/2027', () => {
    const txs: Transaction[] = [
      makeTx('tx-2025', { timestamp: new Date(2025, 11, 31, 23, 0).getTime() }),
      makeTx('tx-2026-jan', { timestamp: new Date(2026, 0, 1, 0, 30).getTime() }),
      makeTx('tx-2026-jun', { timestamp: new Date(2026, 5, 15, 12, 0).getTime() }),
      makeTx('tx-2026-dec', { timestamp: new Date(2026, 11, 31, 23, 0).getTime() }),
      makeTx('tx-2027', { timestamp: new Date(2027, 0, 1, 0, 30).getTime() }),
    ];

    const filtered = filterStatementTransactions(txs, {
      periodType: 'year',
      year: 2026,
      spaceId: 'all',
    });

    assert.deepEqual(
      filtered.map((t) => t.id),
      ['tx-2026-jan', 'tx-2026-jun', 'tx-2026-dec']
    );
  });

  it('14. custom range + space filter computes exact totals and excludes TRANSFER from spent/received', () => {
    const txs: Transaction[] = [
      makeTx('tx-exp', {
        workspaceId: 'ws-dukan',
        type: 'EXPENSE',
        amount: 400,
        walletId: 'w-upi',
        timestamp: new Date(2026, 11, 10, 10, 0).getTime(),
      }),
      makeTx('tx-inc', {
        workspaceId: 'ws-dukan',
        type: 'INCOME',
        amount: 1000,
        walletId: 'w-cash',
        timestamp: new Date(2026, 11, 12, 11, 0).getTime(),
      }),
      makeTx('tx-trf', {
        workspaceId: 'ws-dukan',
        type: 'TRANSFER',
        amount: 500,
        walletId: 'w-cash',
        destinationWalletId: 'w-upi',
        timestamp: new Date(2026, 11, 13, 12, 0).getTime(),
      }),
      makeTx('tx-other-space', {
        workspaceId: 'ws-ghar',
        type: 'EXPENSE',
        amount: 999,
        walletId: 'w-cash',
        timestamp: new Date(2026, 11, 12, 15, 0).getTime(),
      }),
      makeTx('tx-out-of-range', {
        workspaceId: 'ws-dukan',
        type: 'EXPENSE',
        amount: 777,
        walletId: 'w-cash',
        timestamp: new Date(2026, 11, 25, 15, 0).getTime(),
      }),
    ];

    const filtered = filterStatementTransactions(txs, {
      periodType: 'custom',
      fromDate: '2026-12-10',
      toDate: '2026-12-15',
      spaceId: 'ws-dukan',
      txType: 'all',
    });

    assert.deepEqual(
      filtered.map((t) => t.id),
      ['tx-exp', 'tx-inc', 'tx-trf']
    );

    const summary = computeStatementSummary(filtered, (tx) =>
      tx.walletId === 'w-upi' ? 'UPI' : 'Cash'
    );

    assert.equal(summary.totalSpent, 400);
    assert.equal(summary.totalReceived, 1000);
    assert.equal(summary.totalTransfers, 500);
    assert.equal(summary.netBalance, 600);
    assert.equal(summary.count, 3);
    assert.equal(summary.byPaymentMode.UPI.totalSpent, 400);
    assert.equal(summary.byPaymentMode.Cash.totalReceived, 1000);
    assert.equal(summary.byPaymentMode.Cash.totalTransfers, 500);
    assert.equal(summary.byPaymentMode.Cash.totalSpent, 0);
  });

  it('15. paginateStatementRows chunks 65 rows into 22 + 30 + 13 without dropping or duplicating rows', () => {
    const rows = Array.from({ length: 65 }, (_, i) => i + 1);
    const pages = paginateStatementRows(rows, 22, 30);

    assert.equal(pages.length, 3);
    assert.equal(pages[0].length, 22);
    assert.equal(pages[1].length, 30);
    assert.equal(pages[2].length, 13);
    assert.deepEqual(pages.flat(), rows);
  });
});
