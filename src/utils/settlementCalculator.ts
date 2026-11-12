/**
 * Family Khata Debt Simplification & Settlement Calculator
 * Computes pairwise "Who Owes Whom" using min-cash-flow algorithm.
 * 100% on-device, zero API cost.
 */

import { Member, Transaction } from '../types';

export interface SettlementSuggestion {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amount: number;
}

export function calculateFamilySettlements(
  members: Member[],
  transactions: Transaction[]
): SettlementSuggestion[] {
  if (members.length < 2) return [];

  const memberMap = new Map(members.map((m) => [m.id, m]));

  // Calculate net balance for each member:
  // net = (amount member paid for others) - (amount others paid for member)
  const netBalances = new Map<string, number>();
  members.forEach((m) => netBalances.set(m.id, 0));

  for (const tx of transactions) {
    if (tx.type === 'EXPENSE' && tx.paidByMemberId && tx.boughtForMemberId) {
      // If someone paid for someone else
      if (tx.paidByMemberId !== tx.boughtForMemberId) {
        const payerCurrent = netBalances.get(tx.paidByMemberId) || 0;
        const beneficiaryCurrent = netBalances.get(tx.boughtForMemberId) || 0;
        netBalances.set(tx.paidByMemberId, payerCurrent + tx.amount);
        netBalances.set(tx.boughtForMemberId, beneficiaryCurrent - tx.amount);
      }
    } else if (tx.type === 'TRANSFER' && tx.paidByMemberId && tx.boughtForMemberId) {
      // Direct reimbursement transfer
      const payerCurrent = netBalances.get(tx.paidByMemberId) || 0;
      const beneficiaryCurrent = netBalances.get(tx.boughtForMemberId) || 0;
      netBalances.set(tx.paidByMemberId, payerCurrent + tx.amount);
      netBalances.set(tx.boughtForMemberId, beneficiaryCurrent - tx.amount);
    }
  }

  // Separate creditors (positive net) and debtors (negative net)
  interface PersonBalance {
    id: string;
    balance: number;
  }

  const creditors: PersonBalance[] = [];
  const debtors: PersonBalance[] = [];

  netBalances.forEach((balance, id) => {
    // Round to 2 decimals to avoid floating point issues
    const rounded = Math.round(balance * 100) / 100;
    if (rounded > 1) {
      creditors.push({ id, balance: rounded });
    } else if (rounded < -1) {
      debtors.push({ id, balance: -rounded }); // store positive magnitude
    }
  });

  creditors.sort((a, b) => b.balance - a.balance);
  debtors.sort((a, b) => b.balance - a.balance);

  const suggestions: SettlementSuggestion[] = [];

  let i = 0; // debtor index
  let j = 0; // creditor index

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];

    const settleAmount = Math.min(debtor.balance, creditor.balance);
    if (settleAmount > 1) {
      const fromName = memberMap.get(debtor.id)?.name || 'Member';
      const toName = memberMap.get(creditor.id)?.name || 'Member';

      suggestions.push({
        fromMemberId: debtor.id,
        fromMemberName: fromName,
        toMemberId: creditor.id,
        toMemberName: toName,
        amount: Math.round(settleAmount),
      });
    }

    debtor.balance -= settleAmount;
    creditor.balance -= settleAmount;

    if (debtor.balance <= 1) i++;
    if (creditor.balance <= 1) j++;
  }

  return suggestions;
}
