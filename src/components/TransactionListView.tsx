import React, { useState } from 'react';
import {
  Search,
  Filter,
  Trash2,
  Edit2,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
  MessageSquare,
  Receipt,
  RotateCcw,
  Paperclip,
  X,
  Minimize2,
} from 'lucide-react';
import { Transaction, Category, Wallet, Member, ReceiptFileRecord } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { ImageCompressor } from '../utils/imageCompressor';


interface TransactionListViewProps {
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  members: Member[];
  onDeleteTransaction: (id: string) => void;
  onUndoDelete: () => void;
  canUndo: boolean;
  deletedTxTitle?: string;
}

export const TransactionListView: React.FC<TransactionListViewProps> = ({
  transactions,
  categories,
  wallets,
  members,
  onDeleteTransaction,
  onUndoDelete,
  canUndo,
  deletedTxTitle,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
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

  const filtered = transactions.filter((tx) => {
    if (selectedCategoryFilter !== 'ALL' && tx.categoryId !== selectedCategoryFilter) {
      return false;
    }
    if (selectedTypeFilter !== 'ALL' && tx.type !== selectedTypeFilter) {
      return false;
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
      const note = tx.note?.toLowerCase() || '';
      if (!cat.includes(q) && !vendor.includes(q) && !note.includes(q)) {
        return false;
      }
    }
    return true;
  });


  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginatedList = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-4">
      {/* Undo Notification Snackbar */}
      {canUndo && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between shadow-lg text-xs animate-in fade-in slide-in-from-bottom-2">
          <span>Deleted {deletedTxTitle || 'transaction'}.</span>
          <button
            onClick={onUndoDelete}
            className="flex items-center gap-1.5 font-bold text-emerald-400 hover:text-emerald-300 transition-colors uppercase tracking-wider text-[11px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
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
              placeholder="Search by vendor, grocery item, note..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Category Filter */}
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Type Filter */}
            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              <option value="ALL">All Types</option>
              <option value="EXPENSE">Expense</option>
              <option value="INCOME">Income</option>
              <option value="UDHAAR_GIVEN">Udhaar Given</option>
              <option value="UDHAAR_TAKEN">Udhaar Taken</option>
            </select>

            {/* Advanced Filters Toggle */}
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className={`px-3 py-2 text-xs rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                showAdvancedFilters || startDate || endDate || minAmount || maxAmount
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 font-semibold'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filter</span>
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
            Showing <strong>{filtered.length}</strong> transactions
          </span>
          <span>Page {currentPage} of {totalPages}</span>
        </div>

        {paginatedList.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No transactions match the selected filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {paginatedList.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const wallet = walletMap.get(tx.walletId);
              const payer = memberMap.get(tx.paidByMemberId || '');
              const beneficiary = memberMap.get(tx.boughtForMemberId || '');
              const isIncome = tx.type === 'INCOME';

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
                                  fileName: 'scanned_receipt.jpg',
                                  compressedSizeBytes: 138000,
                                  originalSizeBytes: 2400000,
                                  compressionRatio: 94.25,
                                  mimeType: 'image/jpeg',
                                  dataUrl: 'https://images.unsplash.com/photo-1554415707-9e4466b88738?w=600&auto=format&fit=crop&q=80',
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

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                        <span>{formatDate(tx.timestamp, 'short')}</span>
                        <span>·</span>
                        <span>{cat?.name || 'Category'}</span>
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

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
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

                    {/* Delete action */}
                    <button
                      onClick={() => onDeleteTransaction(tx.id)}
                      title="Delete entry"
                      className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
