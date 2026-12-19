import React, { useMemo, useState } from 'react';
import { X, FileText, Download, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { Language, Transaction, Wallet, Workspace } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import {
  type StatementPeriodType,
  type StatementTxTypeFilter,
  type StatementFilterOptions,
  toLocalYYYYMMDD,
  formatStatementDisplayDate,
  formatStatementItemLabel,
  getAvailableStatementYears,
  filterStatementTransactions,
  computeStatementSummary,
  downloadOrShareStatementPdf,
} from '../utils/statementPdfGenerator';

interface StatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  wallets: Wallet[];
  workspaces: Workspace[];
  activeWorkspaceId: string;
  lang: Language;
  onGeneratingPdfChange?: (generating: boolean) => void;
}

const MONTH_OPTIONS = [
  { value: 1, en: 'Jan', hi: 'जनवरी' },
  { value: 2, en: 'Feb', hi: 'फ़रवरी' },
  { value: 3, en: 'Mar', hi: 'मार्च' },
  { value: 4, en: 'Apr', hi: 'अप्रैल' },
  { value: 5, en: 'May', hi: 'मई' },
  { value: 6, en: 'Jun', hi: 'जून' },
  { value: 7, en: 'Jul', hi: 'जुलाई' },
  { value: 8, en: 'Aug', hi: 'अगस्त' },
  { value: 9, en: 'Sep', hi: 'सितंबर' },
  { value: 10, en: 'Oct', hi: 'अक्टूबर' },
  { value: 11, en: 'Nov', hi: 'नवंबर' },
  { value: 12, en: 'Dec', hi: 'दिसंबर' },
];

export const StatementModal: React.FC<StatementModalProps> = ({
  isOpen,
  onClose,
  transactions,
  wallets,
  workspaces,
  activeWorkspaceId,
  lang,
  onGeneratingPdfChange,
}) => {
  const isHi = lang === 'hi';
  const now = useMemo(() => new Date(), []);
  const todayLocalStr = useMemo(() => {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [now]);
  const monthStartStr = useMemo(() => {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01`;
  }, [now]);

  const [periodType, setPeriodType] = useState<StatementPeriodType>('month');
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [fromDate, setFromDate] = useState<string>(monthStartStr);
  const [toDate, setToDate] = useState<string>(todayLocalStr);
  const [spaceScope, setSpaceScope] = useState<'current' | 'all'>('current');
  const [txType, setTxType] = useState<StatementTxTypeFilter>('all');

  const [isGenerating, setIsGenerating] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const availableYears = useMemo(
    () => getAvailableStatementYears(transactions),
    [transactions]
  );

  const walletMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of wallets) {
      map.set(w.id, w.name);
    }
    return map;
  }, [wallets]);

  const filterOptions: StatementFilterOptions = useMemo(
    () => ({
      periodType,
      year: selectedYear,
      month: selectedMonth,
      fromDate,
      toDate,
      spaceId: spaceScope === 'all' ? 'all' : activeWorkspaceId,
      txType,
    }),
    [periodType, selectedYear, selectedMonth, fromDate, toDate, spaceScope, activeWorkspaceId, txType]
  );

  const filteredTxs = useMemo(
    () => filterStatementTransactions(transactions, filterOptions),
    [transactions, filterOptions]
  );

  const summary = useMemo(
    () =>
      computeStatementSummary(
        filteredTxs,
        (tx) => walletMap.get(tx.walletId) || 'Cash'
      ),
    [filteredTxs, walletMap]
  );

  if (!isOpen) return null;

  const handleDownloadPdf = async () => {
    if (filteredTxs.length === 0 || isGenerating) return;
    setExportNotice(null);
    setIsGenerating(true);
    onGeneratingPdfChange?.(true);
    try {
      const res = await downloadOrShareStatementPdf({
        transactions,
        wallets,
        workspaces,
        options: filterOptions,
        lang,
      });
      setExportNotice({
        type: 'success',
        text: isHi
          ? res.mode === 'native-share'
            ? `✅ PDF तैयार (${res.pageCount} पेज): ${res.fileName}`
            : `✅ PDF डाउनलोड हो गया: ${res.fileName}`
          : res.mode === 'native-share'
          ? `✅ PDF ready to share (${res.pageCount} page${res.pageCount > 1 ? 's' : ''}): ${res.fileName}`
          : `✅ Downloaded ${res.fileName}`,
      });
    } catch (err) {
      setExportNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isHi
            ? 'PDF बनाने में समस्या आई।'
            : 'Failed to generate statement PDF.',
      });
    } finally {
      setIsGenerating(false);
      onGeneratingPdfChange?.(false);
    }
  };

  return (
    <div
      data-testid="statement-modal-overlay"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        data-testid="statement-modal"
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header with Single X Close */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-slate-50/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {isHi ? 'खाता स्टेटमेंट (PDF)' : 'Account Statement (PDF)'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {isHi
                  ? 'महीने, साल या तारीख चुनकर स्टेटमेंट देखें और PDF लें'
                  : 'Monthly, Yearly or Custom Date Range PDF'}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="statement-close-btn"
            onClick={onClose}
            aria-label="Close statement"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3.5">
          {/* Period Selector Pills (Android WebView safe - NO <input type="month">) */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
            {(
              [
                { id: 'month', label: isHi ? 'महीना' : 'Monthly' },
                { id: 'year', label: isHi ? 'साल' : 'Yearly' },
                { id: 'custom', label: isHi ? 'तारीख' : 'Custom' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`statement-period-${tab.id}`}
                onClick={() => {
                  setPeriodType(tab.id);
                  setExportNotice(null);
                }}
                className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  periodType === tab.id
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Date Controls */}
          {periodType === 'month' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {isHi ? 'महीना (Month)' : 'Month'}
                </label>
                <select
                  data-testid="statement-month-select"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {isHi ? `${m.hi} (${m.en})` : m.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {isHi ? 'साल (Year)' : 'Year'}
                </label>
                <select
                  data-testid="statement-year-select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {periodType === 'year' && (
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                {isHi ? 'साल चुनें (Year)' : 'Select Year'}
              </label>
              <select
                data-testid="statement-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodType === 'custom' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {isHi ? 'कब से (From)' : 'From Date'}
                </label>
                <input
                  type="date"
                  data-testid="statement-from-date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {isHi ? 'कब तक (To)' : 'To Date'}
                </label>
                <input
                  type="date"
                  data-testid="statement-to-date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                />
              </div>
            </div>
          )}

          {/* Compact Space & Type Filters */}
          <div className="grid grid-cols-2 gap-2.5">
            <select
              data-testid="statement-space-filter"
              value={spaceScope}
              onChange={(e) => setSpaceScope(e.target.value === 'all' ? 'all' : 'current')}
              aria-label="Filter by space"
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
            >
              <option value="current">
                {workspaces.find((w) => w.id === activeWorkspaceId)?.name || 'Current Space'}
              </option>
              <option value="all">{isHi ? 'सभी स्पेस (All Spaces)' : 'All Spaces'}</option>
            </select>

            <select
              data-testid="statement-type-filter"
              value={txType}
              onChange={(e) => setTxType(e.target.value as StatementTxTypeFilter)}
              aria-label="Filter by transaction type"
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
            >
              <option value="all">{isHi ? 'सभी (All)' : 'All Types'}</option>
              <option value="expense">{isHi ? 'खर्च (Spent)' : 'Spent'}</option>
              <option value="income">{isHi ? 'आया (Received)' : 'Received'}</option>
              <option value="transfer">{isHi ? 'ट्रांसफर (Transfer)' : 'Transfer'}</option>
            </select>
          </div>

          {/* Live Summary Strip */}
          <div
            data-testid="statement-summary-strip"
            className="grid grid-cols-3 gap-2"
          >
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-center">
              <div className="text-[10px] font-bold text-rose-700">
                {isHi ? 'कुल खर्च' : 'Spent'}
              </div>
              <div className="text-xs sm:text-sm font-black text-rose-800 truncate">
                {formatIndianCurrency(summary.totalSpent)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
              <div className="text-[10px] font-bold text-emerald-700">
                {isHi ? 'कुल जमा' : 'Received'}
              </div>
              <div className="text-xs sm:text-sm font-black text-emerald-800 truncate">
                {formatIndianCurrency(summary.totalReceived)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-center">
              <div className="text-[10px] font-bold text-slate-600">
                {isHi ? `शेष (${summary.count})` : `Balance (${summary.count})`}
              </div>
              <div className="text-xs sm:text-sm font-black text-slate-900 truncate">
                {summary.netBalance < 0 ? '-' : ''}
                {formatIndianCurrency(Math.abs(summary.netBalance))}
              </div>
            </div>
          </div>

          {exportNotice && (
            <div
              data-testid="statement-export-notice"
              className={`p-2.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                exportNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {exportNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-snug break-words">{exportNotice.text}</span>
            </div>
          )}

          {/* In-App Statement Preview Table */}
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
            {filteredTxs.length === 0 ? (
              <div
                data-testid="statement-empty-state"
                className="py-10 px-4 text-center space-y-1"
              >
                <p className="text-sm font-bold text-slate-700">
                  {isHi ? 'इस अवधि में कोई एंट्री नहीं मिली' : 'No entries found for this period'}
                </p>
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'दूसरा महीना, साल या तारीख चुनकर देखें।'
                    : 'Try selecting a different month, year, or date range.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-900 text-white text-[10px] sm:text-[11px] font-bold">
                    <tr>
                      <th className="px-2.5 py-2 whitespace-nowrap">{isHi ? 'डेट' : 'Date'}</th>
                      <th className="px-2.5 py-2">{isHi ? 'प्रोडक्ट का नाम' : 'Item / Product'}</th>
                      <th className="px-2.5 py-2 whitespace-nowrap">{isHi ? 'किस तरह' : 'Paid Via'}</th>
                      <th className="px-2.5 py-2 text-right whitespace-nowrap">{isHi ? 'पैसे' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px] sm:text-xs">
                    {filteredTxs.map((tx) => {
                      const ds = formatStatementDisplayDate(toLocalYYYYMMDD(tx));
                      const itemLabel = formatStatementItemLabel(tx);
                      const modeLabel = walletMap.get(tx.walletId) || 'Cash';
                      const isIncome = tx.type === 'INCOME';
                      const isExpense = tx.type === 'EXPENSE';
                      const isTransfer = tx.type === 'TRANSFER';

                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/80">
                          <td className="px-2.5 py-2 text-slate-600 font-medium whitespace-nowrap">
                            {ds}
                          </td>
                          <td className="px-2.5 py-2 text-slate-900 font-semibold max-w-[160px] sm:max-w-[240px] truncate">
                            {itemLabel}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700">
                              {modeLabel}
                            </span>
                          </td>
                          <td
                            className={`px-2.5 py-2 text-right font-bold whitespace-nowrap ${
                              isIncome
                                ? 'text-emerald-700'
                                : isExpense
                                ? 'text-rose-700'
                                : isTransfer
                                ? 'text-slate-600'
                                : 'text-amber-700'
                            }`}
                          >
                            {isIncome ? '+' : isExpense ? '-' : ''}
                            {formatIndianCurrency(tx.amount)}
                            {isTransfer ? ' ⇄' : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Action Bar inside Statement Modal */}
        <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/95">
          <button
            type="button"
            data-testid="statement-download-pdf-btn"
            disabled={filteredTxs.length === 0 || isGenerating}
            onClick={() => void handleDownloadPdf()}
            className="w-full py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Download className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isGenerating
                ? isHi
                  ? 'PDF तैयार हो रहा है...'
                  : 'Generating PDF...'
                : isHi
                ? '📄 PDF डाउनलोड / शेयर करें'
                : '📄 Download / Share PDF'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
