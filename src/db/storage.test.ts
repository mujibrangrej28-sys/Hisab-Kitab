import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalStorageDB } from './storage';

test('LocalStorageDB initializes single default "Personal" space with ₹0 wallets', () => {
  LocalStorageDB.ensureMigrated();
  LocalStorageDB.resetAllDataToZero();

  const workspaces = LocalStorageDB.getWorkspaces();
  assert.equal(workspaces.length, 1);
  assert.equal(workspaces[0].name, 'Personal');
  assert.equal(workspaces[0].id, 'ws-personal');

  const wallets = LocalStorageDB.getWallets('ws-personal');
  assert.ok(wallets.length >= 3);
  for (const w of wallets) {
    assert.equal(w.initialBalance, 0, `Wallet ${w.name} should start at ₹0`);
  }

  const txs = LocalStorageDB.getTransactions('ws-personal');
  assert.equal(txs.length, 0);
});

test('LocalStorageDB supports dynamic Space creation, rename, delete, and strict data isolation', () => {
  LocalStorageDB.resetAllDataToZero();

  // Create a second Space ("Home")
  const homeSpace = LocalStorageDB.addWorkspace('Home', 'FAMILY');
  assert.equal(LocalStorageDB.getWorkspaces().length, 2);
  assert.equal(LocalStorageDB.getActiveWorkspaceId(), homeSpace.id);

  // Add an expense in "Personal"
  const personalWallets = LocalStorageDB.getWallets('ws-personal');
  LocalStorageDB.addTransactionWithBalance({
    id: 'tx-pers-1',
    workspaceId: 'ws-personal',
    amount: 125000,
    type: 'EXPENSE',
    timestamp: Date.now(),
    walletId: personalWallets[0].id,
    categoryId: 'c-groceries',
    vendor: 'Personal Expense',
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  // Verify "Home" space has 0 transactions and ₹0 wallet balances
  assert.equal(LocalStorageDB.getTransactions(homeSpace.id).length, 0);
  for (const w of LocalStorageDB.getWallets(homeSpace.id)) {
    assert.equal(w.initialBalance, 0);
  }

  // Verify "Personal" wallet balance updated to -125000
  const updatedPersonalWallets = LocalStorageDB.getWallets('ws-personal');
  assert.equal(updatedPersonalWallets[0].initialBalance, -125000);

  // Edit transaction amount from 125000 to 50000 and verify wallet balance recalculates to -50000
  LocalStorageDB.updateTransactionWithBalance({
    id: 'tx-pers-1',
    workspaceId: 'ws-personal',
    amount: 50000,
    type: 'EXPENSE',
    timestamp: Date.now(),
    walletId: personalWallets[0].id,
    categoryId: 'c-groceries',
    vendor: 'Personal Expense Edited',
    isVoiceLogged: false,
    isSmsParsed: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  assert.equal(LocalStorageDB.getWallets('ws-personal')[0].initialBalance, -50000);

  // Delete transaction and verify wallet balance returns to 0
  LocalStorageDB.deleteTransactionWithBalance('tx-pers-1');
  assert.equal(LocalStorageDB.getWallets('ws-personal')[0].initialBalance, 0);

  // Rename and delete Space
  LocalStorageDB.renameWorkspace(homeSpace.id, 'My Office');
  assert.equal(
    LocalStorageDB.getWorkspaces().find((w) => w.id === homeSpace.id)?.name,
    'My Office'
  );

  const afterDelete = LocalStorageDB.deleteWorkspace(homeSpace.id);
  assert.equal(afterDelete.workspaces.length, 1);
  assert.equal(afterDelete.activeWorkspaceId, 'ws-personal');

  // Cannot delete the last remaining Space
  const lastAttempt = LocalStorageDB.deleteWorkspace('ws-personal');
  assert.equal(lastAttempt.workspaces.length, 1);
});

test('LocalStorageDB persists Simple Mode vs Professional Mode and includes General / Others category', () => {
  LocalStorageDB.resetAllDataToZero();
  assert.equal(LocalStorageDB.getAppMode(), 'pro');

  LocalStorageDB.setAppMode('simple');
  assert.equal(LocalStorageDB.getAppMode(), 'simple');

  LocalStorageDB.setAppMode('pro');
  assert.equal(LocalStorageDB.getAppMode(), 'pro');

  // Legacy values migrate cleanly
  LocalStorageDB.setAppMode('SIMPLE');
  assert.equal(LocalStorageDB.getAppMode(), 'simple');
  LocalStorageDB.setAppMode('PROFESSIONAL');
  assert.equal(LocalStorageDB.getAppMode(), 'pro');

  const cats = LocalStorageDB.getCategories('ws-personal');
  assert.ok(cats.some((c) => c.name === 'General / Others'));

  LocalStorageDB.setLanguage('hi');
  assert.equal(LocalStorageDB.getLanguage(), 'hi');
  LocalStorageDB.setLanguage('en');
  assert.equal(LocalStorageDB.getLanguage(), 'en');
});

