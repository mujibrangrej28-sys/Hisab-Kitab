import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalStorageDB } from './storage';

test('LocalStorageDB initializes default workspaces and transactions', () => {
  const workspaces = LocalStorageDB.getWorkspaces();
  assert.ok(workspaces.length >= 1);
  assert.equal(workspaces[0].name, 'Family Home');

  const txs = LocalStorageDB.getTransactions('ws-family');
  assert.ok(txs.length >= 5);

  const snapshot = LocalStorageDB.generateBackupSnapshot();
  assert.ok(snapshot.includes('Family Home'));
  assert.ok(snapshot.includes('Groceries & Vegetables'));

  // Test CSV export
  const csv = LocalStorageDB.exportTransactionsToCsv('ws-family');
  assert.ok(csv.includes('Date,Type,Amount,Category,Wallet'));
});
