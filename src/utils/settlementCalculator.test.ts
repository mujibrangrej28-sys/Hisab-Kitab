import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFamilySettlements } from './settlementCalculator';
import { Member, Transaction } from '../types';

test('calculateFamilySettlements correctly computes who owes whom', () => {
  const members: Member[] = [
    {
      id: 'm1',
      workspaceId: 'ws1',
      name: 'Papa',
      relationship: 'Father',
      avatarColorHex: '#10B981',
      avatarInitials: 'PA',
      isSelf: false,
      createdAt: 1000,
    },
    {
      id: 'm2',
      workspaceId: 'ws1',
      name: 'Bhaiya',
      relationship: 'Brother',
      avatarColorHex: '#3B82F6',
      avatarInitials: 'BH',
      isSelf: false,
      createdAt: 1000,
    },
  ];

  // Papa pays 1000 for Bhaiya
  const txs: Transaction[] = [
    {
      id: 't1',
      workspaceId: 'ws1',
      amount: 1000,
      type: 'EXPENSE',
      timestamp: Date.now(),
      walletId: 'w1',
      categoryId: 'c1',
      paidByMemberId: 'm1',
      boughtForMemberId: 'm2',
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  const settlements = calculateFamilySettlements(members, txs);
  assert.equal(settlements.length, 1);
  assert.equal(settlements[0].fromMemberId, 'm2'); // Bhaiya owes
  assert.equal(settlements[0].toMemberId, 'm1'); // to Papa
  assert.equal(settlements[0].amount, 1000);
});
