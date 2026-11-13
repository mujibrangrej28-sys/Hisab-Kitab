import React, { useState } from 'react';
import {
  Users,
  User,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  Sparkles,
  Search,
  UserPlus,
  HandCoins,
  CheckCircle2,
  MessageCircle,
  ArrowRight,
} from 'lucide-react';
import { Member, Transaction, Category, Wallet, Language } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { calculateFamilySettlements, SettlementSuggestion } from '../utils/settlementCalculator';
import { getTranslation } from '../utils/i18n';

interface FamilyKhataViewProps {
  members: Member[];
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  activeWorkspaceId: string;
  lang?: Language;
  onOpenAddMember?: () => void;
  onAddTransaction?: (tx: Transaction) => void;
}

export const FamilyKhataView: React.FC<FamilyKhataViewProps> = ({
  members,
  transactions,
  categories,
  wallets,
  activeWorkspaceId,
  lang = 'en',
  onOpenAddMember,
  onAddTransaction,
}) => {
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [settledNotice, setSettledNotice] = useState<string | null>(null);

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

  // Calculate member stats
  const memberStats = members.map((member) => {
    // What this member paid for household
    const totalPaid = transactions
      .filter((t) => t.paidByMemberId === member.id && t.type === 'EXPENSE')
      .reduce((acc, t) => acc + t.amount, 0);

    // What was bought specifically for this member
    const totalBoughtFor = transactions
      .filter((t) => t.boughtForMemberId === member.id && t.type === 'EXPENSE')
      .reduce((acc, t) => acc + t.amount, 0);

    // Income contributed
    const totalIncome = transactions
      .filter((t) => t.paidByMemberId === member.id && t.type === 'INCOME')
      .reduce((acc, t) => acc + t.amount, 0);

    return {
      ...member,
      totalPaid,
      totalBoughtFor,
      totalIncome,
      netContribution: totalPaid + totalIncome - totalBoughtFor,
    };
  });

  // Calculate pairwise who-owes-whom settlements
  const allSettlements = calculateFamilySettlements(members, transactions);
  const relevantSettlements =
    selectedMemberId === 'all'
      ? allSettlements
      : allSettlements.filter(
          (s) => s.fromMemberId === selectedMemberId || s.toMemberId === selectedMemberId
        );

  const handleSettleUp = (s: SettlementSuggestion) => {
    if (!onAddTransaction) return;

    const fromMember = memberMap.get(s.fromMemberId);
    const toMember = memberMap.get(s.toMemberId);

    const newTx: Transaction = {
      id: `tx-settle-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: s.amount,
      type: 'TRANSFER',
      timestamp: Date.now(),
      walletId: wallets[0]?.id || 'w-cash',
      categoryId: categories[0]?.id || 'c-bills',
      paidByMemberId: s.fromMemberId,
      boughtForMemberId: s.toMemberId,
      vendor: `${fromMember?.name} → ${toMember?.name} (Reimbursement)`,
      note: `Hisaab Chuktā: ${fromMember?.name} reimbursed ${toMember?.name} in full`,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onAddTransaction(newTx);
    setSettledNotice(
      `✓ Successfully recorded ${formatIndianCurrency(s.amount)} settlement from ${s.fromMemberName} to ${s.toMemberName}!`
    );
    setTimeout(() => setSettledNotice(null), 4000);
  };

  const getWhatsAppSettlementUrl = (s: SettlementSuggestion) => {
    const formattedAmt = formatIndianCurrency(s.amount);
    const msg = `Namaste ${s.fromMemberName} ji, Hisab Kitab Family Ledger se update: ${s.toMemberName} ji ke hisaab ka ${formattedAmt} pending balance chukta karne ka anurodh hai. Dhanyawad! 🙏`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  // Filter transactions for isolated ledger
  const filteredTransactions = transactions.filter((t) => {
    if (selectedMemberId !== 'all') {
      const isPayer = t.paidByMemberId === selectedMemberId;
      const isBeneficiary = t.boughtForMemberId === selectedMemberId;
      if (!isPayer && !isBeneficiary) return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const cat = categoryMap.get(t.categoryId)?.name.toLowerCase() || '';
      const note = t.note?.toLowerCase() || '';
      const vendor = t.vendor?.toLowerCase() || '';
      if (!cat.includes(q) && !note.includes(q) && !vendor.includes(q)) return false;
    }
    return true;
  });

  const activeMember = members.find((m) => m.id === selectedMemberId);
  const activeStats = memberStats.find((m) => m.id === selectedMemberId);

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {getTranslation(lang, 'familyKhataTitle')}
          </h2>
          <p className="text-xs text-slate-500">
            {getTranslation(lang, 'familyKhataSub')}
          </p>
        </div>

        {onOpenAddMember && (
          <button
            onClick={onOpenAddMember}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors shadow-2xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{getTranslation(lang, 'addFamilyMember')}</span>
          </button>
        )}
      </div>

      {/* Member Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          onClick={() => setSelectedMemberId('all')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
            selectedMemberId === 'all'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{getTranslation(lang, 'allHousehold')}</span>
        </button>

        {memberStats.map((member) => (
          <button
            key={member.id}
            onClick={() => setSelectedMemberId(member.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
              selectedMemberId === member.id
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] text-white font-bold"
              style={{ backgroundColor: member.avatarColorHex }}
            >
              {member.avatarInitials}
            </div>
            <span>{member.name}</span>
            <span
              className={`text-[11px] font-mono tabular-nums ${
                selectedMemberId === member.id ? 'text-emerald-100' : 'text-slate-500'
              }`}
            >
              ({formatIndianCurrency(member.totalPaid)})
            </span>
          </button>
        ))}
      </div>

      {settledNotice && (
        <div className="p-3 bg-emerald-700 text-white text-xs font-semibold rounded-xl text-center shadow-xs">
          {settledNotice}
        </div>
      )}

      {/* Smart Settlement Matrix (Who Owes Whom / Hisaab Chuktā) */}
      {relevantSettlements.length > 0 && (
        <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-200/80 text-amber-800 flex items-center justify-center">
                <HandCoins className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-amber-950">
                  Hisaab Chuktā · Smart Settlement Matrix
                </h3>
                <p className="text-[11px] text-amber-800">
                  Recommended reimbursements to balance household contributions
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
              {relevantSettlements.length} Pending
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            {relevantSettlements.map((s, idx) => (
              <div
                key={idx}
                className="bg-white p-3 rounded-xl border border-amber-200/80 shadow-2xs flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-slate-800 truncate">{s.fromMemberName}</span>
                  <span className="text-slate-400 text-[10px]">owes</span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="font-semibold text-emerald-800 truncate">{s.toMemberName}</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-amber-900 tabular-nums">
                    {formatIndianCurrency(s.amount)}
                  </span>

                  <a
                    href={getWhatsAppSettlementUrl(s)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Send WhatsApp notice"
                    className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                  </a>

                  {onAddTransaction && (
                    <button
                      onClick={() => handleSettleUp(s)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors whitespace-nowrap"
                    >
                      Settle Up
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Isolated Member Summary Card (if specific member selected) */}
      {activeMember && activeStats && (
        <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-bold text-base shadow-xs"
                style={{ backgroundColor: activeMember.avatarColorHex }}
              >
                {activeMember.avatarInitials}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{activeMember.name}</h3>
                <span className="text-xs text-slate-500">
                  {activeMember.relationship} · Isolated Family Ledger
                </span>
              </div>
            </div>

            <div className="text-right">
              <span className="text-xs text-slate-400 block">Total Expenses Paid</span>
              <span className="text-xl font-bold font-mono text-slate-900 tabular-nums">
                {formatIndianCurrency(activeStats.totalPaid)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-slate-500 block mb-0.5">Paid by {activeMember.name}</span>
              <span className="text-base font-bold font-mono text-emerald-700 tabular-nums">
                {formatIndianCurrency(activeStats.totalPaid)}
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-slate-500 block mb-0.5">Bought for {activeMember.name}</span>
              <span className="text-base font-bold font-mono text-blue-700 tabular-nums">
                {formatIndianCurrency(activeStats.totalBoughtFor)}
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-slate-500 block mb-0.5">Net Contribution</span>
              <span
                className={`text-base font-bold font-mono tabular-nums ${
                  activeStats.netContribution >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {formatIndianCurrency(activeStats.netContribution)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Transactions in Isolated Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4 flex-wrap">
          <h3 className="text-sm font-bold text-slate-900">
            {selectedMemberId === 'all'
              ? 'Household Transactions'
              : `${activeMember?.name}'s Isolated Records`}
          </h3>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search in ledger..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 text-slate-800"
            />
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No transaction records found for this member tab.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const wallet = walletMap.get(tx.walletId);
              const isIncome = tx.type === 'INCOME';
              const payer = memberMap.get(tx.paidByMemberId || '');
              const beneficiary = memberMap.get(tx.boughtForMemberId || '');

              return (
                <div
                  key={tx.id}
                  className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50/70 transition-colors gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isIncome ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isIncome ? (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-rose-600" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {tx.vendor || cat?.name || 'Expense'}
                        </span>
                        {tx.isVoiceLogged && (
                          <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.2 rounded-md font-medium">
                            Voice AI
                          </span>
                        )}
                        {tx.isSmsParsed && (
                          <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded-md font-medium">
                            Bank SMS
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                        <span>{formatDate(tx.timestamp, 'short')}</span>
                        <span>·</span>
                        <span>{cat?.name || 'General'}</span>
                        <span>·</span>
                        <span>{wallet?.name || 'Cash'}</span>
                        {payer && (
                          <>
                            <span>·</span>
                            <span className="text-slate-700 font-medium">By: {payer.name}</span>
                          </>
                        )}
                        {beneficiary && (
                          <>
                            <span>·</span>
                            <span className="text-slate-500">For: {beneficiary.name}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-bold font-mono tabular-nums ${
                        isIncome ? 'text-emerald-600' : 'text-slate-900'
                      }`}
                    >
                      {isIncome ? '+' : '-'} {formatIndianCurrency(tx.amount)}
                    </span>
                    {tx.note && (
                      <span className="block text-[11px] text-slate-400 max-w-[150px] truncate">
                        {tx.note}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
