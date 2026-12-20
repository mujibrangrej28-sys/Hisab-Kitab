import React, { useState } from 'react';
import {
  Search,
  Filter,
  Pencil,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  RotateCcw,
  Paperclip,
  X,
  Minimize2,
  Receipt,
  Download,
  Upload,
  Printer,
} from 'lucide-react';
import { Transaction, Category, Wallet, Member, ReceiptFileRecord, Language } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { ImageCompressor } from '../utils/imageCompressor';
import { getTranslation } from '../utils/i18n';
import { formatUnitShort } from '../utils/localHisabAI';
import { getMemberShortBadge, type MemberProfile } from '../utils/memberOptions';

interface TransactionListViewProps {
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  members: Member[];
  memberProfiles?: MemberProfile[];
  lang?: Language;
  onEditTransaction?: (tx: Transaction) => void;
  onDeleteTransaction?: (id: string) => void;
  onUndoDelete: () => void;
  canUndo: boolean;
  undoToastKey?: number;
  deletedTxTitle?: string;
  onExportCsv?: () => void;
  onImportCsv?: () => void;
  onOpenReport?: () => void;
}

const FALLBACK_RECEIPT_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="440" viewBox="0 0 360 440">
      <rect width="360" height="440" rx="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="28" y="28" width="304" height="48" rx="8" fill="#ecfdf5"/>
      <text x="180" y="57" font-family="monospace" font-size="15" font-weight="bold" fill="#047857" text-anchor="middle">HISAB KITAB DIGITAL RECEIPT</text>
      <line x1="28" y1="96" x2="332" y2="96" stroke="#cbd5e1" stroke-dasharray="4 4"/>
      <text x="36" y="130" font-family="monospace" font-size="12" fill="#475569">Offline Scanned Bill Record</text>
      <text x="36" y="160" font-family="monospace" font-size="12" fill="#64748b">Stored in Local Receipt Vault</text>
    </svg>`
  );

export const TransactionListView: React.FC<TransactionListViewProps> = ({
  transactions,
  categories,
  wallets,
  members,
  memberProfiles = [],
  lang = 'en',
  onEditTransaction,
  onUndoDelete,
  canUndo,
  undoToastKey = 0,
  deletedTxTitle,
  onExportCsv,
  onImportCsv,
  onOpenReport,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
  const [selectedPaidByFilter, setSelectedPaidByFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [viewingReceipt, setViewingReceipt] = useState<ReceiptFileRecord | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minAmount, setMinAmount] = useState<number | ''>('');
  const [maxAmount, setMaxAmount] = useState<number | ''>('');
  const pageSize = 15;

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

  const sortedTransactions = [...transactions].sort((a, b) => b.timestamp - a.timestamp);

  const filtered = sortedTransactions.filter((tx) => {
    if (selectedCategoryFilter !== 'ALL' && tx.categoryId !== selectedCategoryFilter) {
      return false;
    }
    if (selectedTypeFilter !== 'ALL' && tx.type !== selectedTypeFilter) {
      return false;
    }
    if (selectedPaidByFilter !== 'ALL') {
      const targetLower = selectedPaidByFilter.toLowerCase();
      const txPaidByName = (tx.paidBy || memberMap.get(tx.paidByMemberId || '')?.name || '')
        .trim()
        .toLowerCase();
      const profileMatch = memberProfiles.find(
        (p) => p.name.trim().toLowerCase() === targetLower
      );
      const idMatch =
        profileMatch &&
        Boolean(
          tx.paidByMemberId &&
            (tx.paidByMemberId === profileMatch.id ||
              tx.paidByMemberId.endsWith(`-${profileMatch.id}`))
        );
      if (txPaidByName !== targetLower && !idMatch) {
        return false;
      }
    }
    if (startDate) {
      const startMs = new Date(startDate).getTime();
      if (tx.timestamp < startMs) return false;
    }
    if (endDate) {
      const endMs = new Date(endDate).getTime() + 86400000;
      if (tx.timestamp > endMs) return false;
    }
    if (typeof minAmount === 'number' && minAmount > 0) {
      if (tx.amount < minAmount) return false;
    }
    if (typeof maxAmount === 'number' && maxAmount > 0) {
      if (tx.amount > maxAmount) return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const cat = categoryMap.get(tx.categoryId)?.name.toLowerCase() || '';
      const vendor = tx.vendor?.toLowerCase() || '';
      const shop = tx.shopName?.toLowerCase() || '';
      const item = tx.itemName?.toLowerCase() || '';
      const itemsMatch = (tx.items || []).some((it) =>
        it.itemName.toLowerCase().includes(q)
      );
      const note = tx.note?.toLowerCase() || '';
      if (
        !cat.includes(q) &&
        !vendor.includes(q) &&
        !shop.includes(q) &&
        !item.includes(q) &&
        !itemsMatch &&
        !note.includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginatedList = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-4">
      {/* Ledger Export & Statement Bar */}
      {(onExportCsv || onImportCsv || onOpenReport) && (
        <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {getTranslation(lang, 'spaceLedgerTitle')}
            </h2>
            <p className="text-[11px] text-slate-500">
              {getTranslation(lang, 'spaceLedgerSub')}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {onExportCsv && (
              <button
                type="button"
                onClick={onExportCsv}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{getTranslation(lang, 'exportCsv')}</span>
              </button>
            )}
            {onImportCsv && (
              <button
                type="button"
                onClick={onImportCsv}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{getTranslation(lang, 'importCsv')}</span>
              </button>
            )}
            {onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors shadow-2xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{getTranslation(lang, 'exportPdf')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Undo Notification Snackbar */}
      {canUndo && (
        <div
          data-testid="ledger-undo-toast"
          className="relative overflow-hidden bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between gap-3 shadow-lg text-xs"
        >
          <span className="min-w-0 truncate">
            Deleted {deletedTxTitle || 'transaction'}{' '}
            <span className="text-slate-400 font-mono text-[11px]">(5s)</span>
          </span>
          <button
            type="button"
            onClick={onUndoDelete}
            className="flex items-center gap-1.5 font-bold text-emerald-400 hover:text-emerald-300 transition-colors uppercase tracking-wider text-[11px] shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{getTranslation(lang, 'undo')}</span>
          </button>
          <div
            key={undoToastKey}
            className="undo-progress-bar"
            aria-hidden="true"
          />
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative w-full sm:flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={getTranslation(lang, 'searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
            {/* Category Filter */}
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              data-testid="ledger-category-filter"
              className="flex-[1.35] min-w-[132px] sm:flex-none sm:w-auto px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              <option value="ALL">{getTranslation(lang, 'allCategories')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {lang === 'hi' && c.hindiName ? `${c.name} (${c.hindiName})` : c.name}
                </option>
              ))}
            </select>

            {/* Type Filter */}
            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              data-testid="ledger-type-filter"
              className="flex-1 min-w-[96px] sm:flex-none sm:w-auto px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              <option value="ALL">{getTranslation(lang, 'allTypes')}</option>
              <option value="EXPENSE">{getTranslation(lang, 'expenseTab')}</option>
              <option value="INCOME">{getTranslation(lang, 'incomeTab')}</option>
              <option value="TRANSFER">{getTranslation(lang, 'transferTab')}</option>
              <option value="UDHAAR_GIVEN">Udhaar Given</option>
              <option value="UDHAAR_TAKEN">Udhaar Taken</option>
            </select>

            {/* Paid By Member Filter */}
            {memberProfiles.length > 0 && (
              <select
                value={selectedPaidByFilter}
                onChange={(e) => {
                  setSelectedPaidByFilter(e.target.value);
                  setCurrentPage(1);
                }}
                data-testid="ledger-paidby-filter"
                className="flex-1 min-w-[104px] sm:flex-none sm:w-auto px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-700"
              >
                <option value="ALL">
                  {lang === 'hi' ? 'सभी सदस्य' : 'All Members'}
                </option>
                {memberProfiles.map((p) => {
                  const badge = getMemberShortBadge(p.name, memberProfiles);
                  return (
                    <option key={p.id} value={p.name}>
                      {badge && badge !== p.name ? `${badge} · ${p.name}` : p.name}
                    </option>
                  );
                })}
              </select>
            )}

            {/* Advanced Filters Toggle */}
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className={`px-2.5 py-2 text-xs rounded-lg border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                showAdvancedFilters || startDate || endDate || minAmount || maxAmount
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 font-semibold'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{getTranslation(lang, 'filter')}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Filters Drawer */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Min Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                value={minAmount}
                onChange={(e) =>
                  setMinAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                }
                placeholder="₹ 0"
                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Max Amount (₹)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  value={maxAmount}
                  onChange={(e) =>
                    setMaxAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                  }
                  placeholder="₹ 50000"
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-slate-800"
                />
                {(startDate || endDate || minAmount || maxAmount) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                      setMinAmount('');
                      setMaxAmount('');
                    }}
                    className="text-[11px] text-rose-600 hover:underline shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Transaction Records List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            {getTranslation(lang, 'showingTransactions')} <strong>{filtered.length}</strong>
          </span>
          <span>
            Page {currentPage} of {totalPages}
          </span>
        </div>

        {paginatedList.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {getTranslation(lang, 'noTransactionsMatch')}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {paginatedList.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const wallet = walletMap.get(tx.walletId);
              const destWallet = tx.destinationWalletId
                ? walletMap.get(tx.destinationWalletId)
                : undefined;
              const payer = memberMap.get(tx.paidByMemberId || '');
              const payerFullName = tx.paidBy || payer?.name;
              const paidByBadge =
                !tx.type.startsWith('UDHAAR_') && tx.type !== 'TRANSFER'
                  ? getMemberShortBadge(payerFullName, memberProfiles)
                  : '';
              const beneficiary = memberMap.get(tx.boughtForMemberId || '');
              const isIncome = tx.type === 'INCOME' || tx.type === 'UDHAAR_TAKEN';
              const isTransfer = tx.type === 'TRANSFER';
              const isSingleItem = Boolean(tx.items && tx.items.length === 1);
              const isMultiItem = Boolean(tx.items && tx.items.length > 1);
              const displayTitle = isSingleItem
                ? tx.items![0].itemName || tx.itemName || tx.vendor || 'Entry'
                : tx.itemName ||
                  tx.vendor ||
                  (lang === 'hi' ? cat?.hindiName || cat?.name : cat?.name) ||
                  (isTransfer ? 'Wallet Transfer' : 'Expense');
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
                  className="px-4 sm:px-5 py-3.5 flex items-start justify-between hover:bg-slate-50/70 transition-colors gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 mt-0.5 rounded-xl flex items-center justify-center shrink-0 ${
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
                      <div className="flex items-start gap-2 flex-wrap">
                        <span className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug break-words line-clamp-2">
                          {displayTitle}
                        </span>
                        {tx.shopName && (
                          <span className="text-[10px] text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded-md font-semibold whitespace-nowrap shrink-0">
                            {tx.shopName}
                          </span>
                        )}
                        {tx.receiptImagePath && (
                          <button
                            type="button"
                            onClick={() => {
                              const rec = ImageCompressor.getReceiptRecord(tx.receiptImagePath!);
                              if (rec) {
                                setViewingReceipt(rec);
                              } else {
                                setViewingReceipt({
                                  id: tx.id,
                                  fileName: 'scanned_receipt.svg',
                                  compressedSizeBytes: 12000,
                                  originalSizeBytes: 120000,
                                  compressionRatio: 90,
                                  mimeType: 'image/svg+xml',
                                  dataUrl: FALLBACK_RECEIPT_SVG,
                                  uploadedAt: tx.timestamp,
                                });
                              }
                            }}
                            className="flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded-md font-medium transition-colors cursor-pointer"
                            title="View compressed receipt photo"
                          >
                            <Paperclip className="w-2.5 h-2.5" />
                            <span>Receipt</span>
                          </button>
                        )}
                      </div>

                      {isMultiItem && tx.items && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {tx.items.map((it) => (
                            <span
                              key={it.id}
                              className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200"
                            >
                              {it.itemName} {it.quantity}{' '}
                              {formatUnitShort(it.unit, lang)} (₹{it.amount})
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
                            data-testid={`ledger-tx-billing-period-${tx.id}`}
                            className="bg-amber-50 text-amber-800 border border-amber-200 font-semibold px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap"
                          >
                            {tx.billingPeriod.trim()}
                          </span>
                        )}
                        {paidByBadge && (
                          <span
                            data-testid={`ledger-tx-paidby-badge-${tx.id}`}
                            className="bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap"
                          >
                            {paidByBadge}
                          </span>
                        )}
                        <span className="text-slate-400">
                          {isTransfer
                            ? `${wallet?.name || 'Source'} → ${destWallet?.name || 'Destination'}`
                            : `${lang === 'hi' ? cat?.hindiName || cat?.name || 'सामान्य' : cat?.name || 'Category'} · ${wallet?.name || 'Cash'}`}
                        </span>
                        {beneficiary && (
                          <span className="text-slate-500">
                            For: {beneficiary.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: ONLY crisp amount + Edit pencil (never tx.note) */}
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <span
                      className={`text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                        isTransfer
                          ? 'text-blue-600'
                          : isIncome
                          ? 'text-emerald-600'
                          : 'text-slate-900'
                      }`}
                    >
                      {isTransfer ? '⇄' : isIncome ? '+' : '-'} {formatIndianCurrency(tx.amount)}
                    </span>

                    {onEditTransaction && (
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        title={getTranslation(lang, 'editEntry')}
                        aria-label={`Edit ${displayTitle}`}
                        className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs bg-slate-50/50">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              className="px-3 py-1 rounded-md border border-slate-200 bg-white disabled:opacity-40"
            >
              Previous
            </button>
            <span>
              Page {currentPage} of {totalPages}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              className="px-3 py-1 rounded-md border border-slate-200 bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Compressed Receipt Viewer Modal */}
      {viewingReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-amber-600" />
                <h4 className="text-sm font-bold text-slate-900">Attached Bill / Receipt</h4>
              </div>
              <button
                onClick={() => setViewingReceipt(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Image Preview Container */}
              <div className="w-full max-h-80 bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex items-center justify-center">
                <img
                  src={viewingReceipt.dataUrl}
                  alt={viewingReceipt.fileName}
                  className="max-h-80 w-auto object-contain"
                />
              </div>

              {/* Compression Ratio Stats */}
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between text-xs text-emerald-950">
                <div className="flex items-center gap-1.5">
                  <Minimize2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="font-semibold">Client-Side Compression:</span>
                </div>
                <span className="font-mono font-bold tabular-nums">
                  {(viewingReceipt.originalSizeBytes / 1024).toFixed(0)} KB →{' '}
                  {(viewingReceipt.compressedSizeBytes / 1024).toFixed(0)} KB (
                  {viewingReceipt.compressionRatio.toFixed(0)}% saved)
                </span>
              </div>

              <div className="flex justify-between items-center text-xs text-slate-500 pt-1">
                <span>{viewingReceipt.fileName}</span>
                <button
                  type="button"
                  onClick={() => setViewingReceipt(null)}
                  className="px-4 py-1.5 bg-slate-800 text-white rounded-lg hover:bg-slate-700 font-medium"
                >
                  {getTranslation(lang, 'close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
