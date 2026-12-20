import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  PenLine,
  Pencil,
  ReceiptText,
} from 'lucide-react';
import { Transaction, Category, Wallet, Member, Language } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';
import { formatUnitShort } from '../utils/localHisabAI';
import { getMemberShortBadge, type MemberProfile } from '../utils/memberOptions';

interface RecentTransactionsPreviewProps {
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  members: Member[];
  memberProfiles?: MemberProfile[];
  activeSpaceId?: string;
  selectedMemberFilter?: string;
  lang: Language;
  onViewAll: () => void;
  onAddManualEntry: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction?: (id: string) => void;
}

export const RecentTransactionsPreview: React.FC<RecentTransactionsPreviewProps> = ({
  transactions,
  categories,
  wallets,
  members,
  memberProfiles = [],
  activeSpaceId,
  selectedMemberFilter = 'all',
  lang,
  onViewAll,
  onAddManualEntry,
  onEditTransaction,
}) => {
  const [visibleCount, setVisibleCount] = useState(4);

  useEffect(() => {
    setVisibleCount(4);
  }, [activeSpaceId, selectedMemberFilter]);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const sortedTransactions = useMemo(
    () => [...transactions].sort((a, b) => b.timestamp - a.timestamp),
    [transactions]
  );

  const count = sortedTransactions.length;
  const visibleRows = sortedTransactions.slice(0, visibleCount);
  const remainingCount = Math.max(0, count - visibleRows.length);
  const isHi = lang === 'hi';

  const countSubtitle =
    count === 0
      ? ''
      : isHi
      ? `${visibleRows.length} / ${count} एंट्री`
      : `Showing ${visibleRows.length} of ${count}`;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* Clean Header: Title + Showing X of Y (top-right View All removed) */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <ReceiptText className="w-4 h-4 text-emerald-600 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 whitespace-nowrap">
            {getTranslation(lang, 'recentTransactions')}
          </h3>
          {countSubtitle && (
            <span
              data-testid="recent-transactions-subtitle"
              className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
            >
              {countSubtitle}
            </span>
          )}
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <div className="p-6 text-center space-y-2.5">
          <p className="text-xs text-slate-500">
            {getTranslation(lang, 'noTransactionsYet')}
          </p>
          <button
            type="button"
            onClick={onAddManualEntry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>{getTranslation(lang, 'manualEntry')}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="divide-y divide-slate-100">
            {visibleRows.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const wallet = walletMap.get(tx.walletId);
              const dstWallet = tx.destinationWalletId
                ? walletMap.get(tx.destinationWalletId)
                : undefined;
              const payerMember = memberMap.get(tx.paidByMemberId || '');
              const payerFullName = tx.paidBy || payerMember?.name;
              const paidByBadge = !tx.type.startsWith('UDHAAR_') && tx.type !== 'TRANSFER'
                ? getMemberShortBadge(payerFullName, memberProfiles)
                : '';

              const isIncome = tx.type === 'INCOME' || tx.type === 'UDHAAR_TAKEN';
              const isTransfer = tx.type === 'TRANSFER';
              const isSingleItem = Boolean(tx.items && tx.items.length === 1);
              const isMultiItem = Boolean(tx.items && tx.items.length > 1);

              const displayTitle = isSingleItem
                ? tx.items![0].itemName || tx.itemName || tx.vendor || 'Entry'
                : tx.itemName ||
                  tx.vendor ||
                  (isHi ? cat?.hindiName || cat?.name : cat?.name) ||
                  'Entry';

              const singleQty = isSingleItem ? tx.items![0].quantity : tx.quantity;
              const singleUnit = isSingleItem ? tx.items![0].unit : tx.unit;
              const showSingleQtyPill =
                !isTransfer &&
                !isMultiItem &&
                typeof singleQty === 'number' &&
                singleQty > 0 &&
                !(singleQty === 1 && (!singleUnit || singleUnit === 'pcs'));

              return (
                <div
                  key={tx.id}
                  data-testid={`recent-tx-row-${tx.id}`}
                  className="px-4 sm:px-5 py-3 flex items-start justify-between hover:bg-slate-50/70 transition-colors gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                      className={`w-8 h-8 mt-0.5 rounded-lg flex items-center justify-center shrink-0 ${
                        isTransfer
                          ? 'bg-blue-100 text-blue-700'
                          : isIncome
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isTransfer ? (
                        <ArrowRightLeft className="w-4 h-4 text-blue-600" />
                      ) : isIncome ? (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-rose-600" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5 flex-wrap">
                        <span className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug break-words line-clamp-2">
                          {displayTitle}
                        </span>
                        {tx.shopName && (
                          <span className="text-[10px] text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded font-semibold whitespace-nowrap shrink-0">
                            {tx.shopName}
                          </span>
                        )}
                      </div>

                      {isMultiItem && tx.items && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {tx.items.map((it) => (
                            <span
                              key={it.id}
                              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200"
                            >
                              {it.itemName} {it.quantity} {formatUnitShort(it.unit, lang)} (₹{it.amount})
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                        <span className="whitespace-nowrap">
                          {formatDate(tx.timestamp, 'short')}
                        </span>
                        {showSingleQtyPill && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[10px] whitespace-nowrap font-mono">
                            {singleQty} {formatUnitShort(singleUnit, lang)}
                          </span>
                        )}
                        {tx.billingPeriod && tx.billingPeriod.trim() && (
                          <span
                            data-testid={`recent-tx-billing-period-${tx.id}`}
                            className="bg-amber-50 text-amber-800 border border-amber-200 font-semibold px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap"
                          >
                            {tx.billingPeriod.trim()}
                          </span>
                        )}
                        {paidByBadge && (
                          <span
                            data-testid={`recent-tx-paidby-badge-${tx.id}`}
                            className="bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap"
                          >
                            {paidByBadge}
                          </span>
                        )}
                        <span className="text-slate-400">
                          {isTransfer
                            ? `${wallet?.name || 'Wallet'} → ${dstWallet?.name || 'Wallet'}`
                            : isHi
                            ? cat?.hindiName || cat?.name || 'सामान्य'
                            : cat?.name || 'General'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: ONLY crisp amount + Edit pencil (never tx.note) */}
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 pt-0.5">
                    <span
                      className={`text-xs sm:text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                        isTransfer
                          ? 'text-blue-700'
                          : isIncome
                          ? 'text-emerald-600'
                          : 'text-slate-900'
                      }`}
                    >
                      {isTransfer ? '' : isIncome ? '+ ' : '- '}
                      {formatIndianCurrency(tx.amount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      title={getTranslation(lang, 'editEntry')}
                      aria-label={`Edit ${displayTitle}`}
                      className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Footer: View More (+10), Show Less, and Open Full Ledger */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50/70 border-t border-slate-100 space-y-2">
            {remainingCount > 0 && (
              <button
                type="button"
                data-testid="recent-transactions-view-more"
                onClick={() => setVisibleCount((prev) => prev + 10)}
                className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>
                  {isHi
                    ? `और देखें (${remainingCount} और)`
                    : `View More (${remainingCount} और देखें)`}
                </span>
              </button>
            )}

            <div className="flex items-center justify-between gap-3">
              {visibleCount > 4 ? (
                <button
                  type="button"
                  data-testid="recent-transactions-show-less"
                  onClick={() => setVisibleCount(4)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>{isHi ? 'कम दिखाएं' : 'Show Less'}</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                data-testid="recent-transactions-open-full-ledger"
                onClick={onViewAll}
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                <span>{isHi ? 'पूरा खाता खोलें' : 'Open Full Ledger (पूरा खाता)'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
