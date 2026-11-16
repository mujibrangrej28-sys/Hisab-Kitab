import React from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  ChevronRight,
  PenLine,
  Trash2,
  Pencil,
  ReceiptText,
} from 'lucide-react';
import { Transaction, Category, Wallet, Member, Language } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { getTranslation } from '../utils/i18n';

interface RecentTransactionsPreviewProps {
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  members: Member[];
  lang: Language;
  onViewAll: () => void;
  onAddManualEntry: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
}

export const RecentTransactionsPreview: React.FC<RecentTransactionsPreviewProps> = ({
  transactions,
  categories,
  wallets,
  members,
  lang,
  onViewAll,
  onAddManualEntry,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

  const recentFour = [...transactions]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 4);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* Header with generous gap so "Last 4 entries" and "View All >" never crowd or overlap */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <ReceiptText className="w-4 h-4 text-emerald-600 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 whitespace-nowrap">
            {getTranslation(lang, 'recentTransactions')}
          </h3>
          <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            · {getTranslation(lang, 'last4Entries')}
          </span>
        </div>

        <button
          type="button"
          onClick={onViewAll}
          className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 ml-2"
        >
          <span>{getTranslation(lang, 'viewAll')}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {recentFour.length === 0 ? (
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
        <div className="divide-y divide-slate-100">
          {recentFour.map((tx) => {
            const cat = categoryMap.get(tx.categoryId);
            const wallet = walletMap.get(tx.walletId);
            const dstWallet = tx.destinationWalletId
              ? walletMap.get(tx.destinationWalletId)
              : undefined;
            const payer = memberMap.get(tx.paidByMemberId || '');
            const isIncome = tx.type === 'INCOME' || tx.type === 'UDHAAR_TAKEN';
            const isTransfer = tx.type === 'TRANSFER';

            return (
              <div
                key={tx.id}
                className="px-4 sm:px-5 py-3 flex items-center justify-between hover:bg-slate-50/70 transition-colors gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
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

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {tx.vendor ||
                          (lang === 'hi' ? cat?.hindiName || cat?.name : cat?.name) ||
                          'Entry'}
                      </span>
                      {tx.shopName && (
                        <span className="text-[10px] text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded font-semibold whitespace-nowrap shrink-0">
                          🏪 {tx.shopName}
                        </span>
                      )}
                      {tx.isVoiceLogged && (
                        <span className="text-[10px] text-emerald-700 font-medium whitespace-nowrap shrink-0">
                          · Voice AI
                        </span>
                      )}
                      {tx.isSmsParsed && (
                        <span className="text-[10px] text-blue-700 font-medium whitespace-nowrap shrink-0">
                          · Bank SMS
                        </span>
                      )}
                    </div>
                    {tx.items && tx.items.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        {tx.items.map((it) => (
                          <span
                            key={it.id}
                            className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200"
                          >
                            {it.itemName} {it.quantity}
                            {it.unit} (₹{it.amount})
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                      <span>{formatDate(tx.timestamp, 'short')}</span>
                      <span>·</span>
                      {isTransfer ? (
                        <span>
                          {wallet?.name || 'Wallet'} → {dstWallet?.name || 'Wallet'}
                        </span>
                      ) : (
                        <>
                          <span>
                            {lang === 'hi'
                              ? cat?.hindiName || cat?.name || 'सामान्य'
                              : cat?.name || 'General'}
                          </span>
                          <span>·</span>
                          <span>{wallet?.name || 'Cash'}</span>
                        </>
                      )}
                      {payer && !isTransfer && (
                        <>
                          <span>·</span>
                          <span className="text-slate-700 font-medium">By: {payer.name}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <div className="text-right mr-1">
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
                    {tx.note && (
                      <span className="block text-[10px] text-slate-400 max-w-[110px] truncate">
                        {tx.note}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    title={getTranslation(lang, 'editEntry')}
                    aria-label={`Edit ${tx.vendor || cat?.name || 'entry'}`}
                    className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTransaction(tx.id)}
                    title={getTranslation(lang, 'deleteEntry')}
                    aria-label={`Delete ${tx.vendor || cat?.name || 'entry'}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
