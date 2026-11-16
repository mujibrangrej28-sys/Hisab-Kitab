import React from 'react';
import {
  X,
  Printer,
  FileSpreadsheet,
  Download,
  Store,
  Package,
} from 'lucide-react';
import { Transaction, Category, Wallet, Member, Workspace, Language } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { LocalStorageDB } from '../db/storage';
import { computeShopAndItemSummary, formatUnitShort } from '../utils/localHisabAI';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: Workspace;
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  members: Member[];
  lang?: Language;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  workspace,
  transactions,
  categories,
  wallets,
  members,
  lang = 'en',
}) => {
  if (!isOpen) return null;
  const isHi = lang === 'hi';

  const totalExpense = transactions
    .filter((t) => t.type === 'EXPENSE')
    .reduce((acc, t) => acc + t.amount, 0);

  const totalIncome = transactions
    .filter((t) => t.type === 'INCOME')
    .reduce((acc, t) => acc + t.amount, 0);

  const pendingUdhaarGiven = transactions
    .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
    .reduce((acc, t) => acc + t.amount, 0);

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const { shopSummary, itemSummary } = computeShopAndItemSummary(transactions, lang);

  // Member contributions
  const memberBreakdown = members.map((m) => {
    const paid = transactions
      .filter((t) => t.paidByMemberId === m.id && t.type === 'EXPENSE')
      .reduce((acc, t) => acc + t.amount, 0);
    return {
      member: m,
      paid,
      pct: totalExpense > 0 ? (paid / totalExpense) * 100 : 0,
    };
  });

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    const csvStr = LocalStorageDB.exportTransactionsToCsv(workspace.id);
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hisab_kitab_statement_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 print:border-none print:shadow-none print:w-full print:max-w-none">
        {/* Header - Hidden in print */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/80 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                {isHi
                  ? '📊 दुकान व सामान वार खर्च रिपोर्ट (Hisab Summary)'
                  : '📊 Shop-Wise & Item-Wise Expense Summary'}
              </h3>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'किस दुकान और किस सामान पर कितना खर्च हुआ · PDF / WhatsApp शेयर'
                  : 'Total spending grouped by Shop Name & Top Items · Print or export to PDF/CSV'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Statement Document */}
        <div className="p-5 sm:p-8 space-y-6 text-slate-900 max-h-[75vh] overflow-y-auto print:max-h-none">
          {/* Statement Letterhead */}
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                HISAB KITAB
              </h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {isHi
                  ? 'मासिक घर एवं दुकान हिसाब रिपोर्ट'
                  : 'Monthly Family Ledger & Shop/Item Expense Report'}
              </p>
              <div className="text-xs text-slate-600 mt-2">
                <span>{isHi ? 'खाता (Space): ' : 'Workspace: '}</span>
                <strong>{workspace.name}</strong>
              </div>
            </div>

            <div className="text-right text-xs text-slate-500">
              <p>
                {isHi ? 'तारीख: ' : 'Generated: '}
                <strong>{new Date().toLocaleDateString('en-IN')}</strong>
              </p>
              <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                Verified On-Device
              </p>
            </div>
          </div>

          {/* Executive Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                {isHi ? 'कुल आया' : 'Total Inflow'}
              </span>
              <span className="text-base font-bold font-mono text-emerald-600 tabular-nums">
                {formatIndianCurrency(totalIncome)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                {isHi ? 'कुल खर्च' : 'Total Expenses'}
              </span>
              <span className="text-base font-bold font-mono text-rose-600 tabular-nums">
                {formatIndianCurrency(totalExpense)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                {isHi ? 'बचत' : 'Net Savings'}
              </span>
              <span className="text-base font-bold font-mono text-slate-900 tabular-nums">
                {formatIndianCurrency(totalIncome - totalExpense)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                {isHi ? 'उधार बाकी' : 'Outside Udhaar'}
              </span>
              <span className="text-base font-bold font-mono text-amber-600 tabular-nums">
                {formatIndianCurrency(pendingUdhaarGiven)}
              </span>
            </div>
          </div>

          {/* NEW: Shop-Wise & Item-Wise Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Shop-Wise Spending (किस दुकान पर कितना खर्च) */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  {isHi
                    ? 'किस दुकान पर कितना खर्च (Shop-Wise)'
                    : 'Shop-Wise Spending'}
                </span>
              </h4>
              {shopSummary.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  {isHi
                    ? 'अभी किसी दुकान का खर्च दर्ज नहीं है'
                    : 'No shop expenses recorded yet'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200/70">
                  {shopSummary.slice(0, 8).map((s) => (
                    <div
                      key={s.shopName}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 block truncate">
                          🏪 {s.shopName}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {s.txCount} {isHi ? 'बिल' : 'bills'}
                        </span>
                      </div>
                      <span className="font-mono font-black text-rose-700 shrink-0">
                        {formatIndianCurrency(s.totalAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Items Spending (किस सामान पर कितना खर्च) */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {isHi
                    ? 'किस सामान पर कितना खर्च (Top Items)'
                    : 'Top Items Spending'}
                </span>
              </h4>
              {itemSummary.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  {isHi
                    ? 'अभी किसी सामान का खर्च दर्ज नहीं है'
                    : 'No item expenses recorded yet'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200/70">
                  {itemSummary.slice(0, 8).map((it) => (
                    <div
                      key={it.itemName}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 block truncate">
                          📦 {it.itemName}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {it.totalQty} {formatUnitShort(it.unit, lang)} ({it.count}{' '}
                          {isHi ? 'बार' : 'times'})
                        </span>
                      </div>
                      <span className="font-mono font-black text-emerald-700 shrink-0">
                        {formatIndianCurrency(it.totalAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Member Attribution Table */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {isHi
                ? 'सदस्य वार खर्च विवरण'
                : 'Member-Wise Contribution & Expenditure'}
            </h4>
            <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th className="p-2.5">Member Name</th>
                  <th className="p-2.5">Role</th>
                  <th className="p-2.5 text-right">Expenses Paid (₹)</th>
                  <th className="p-2.5 text-right">% of Budget</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {memberBreakdown.map((row) => (
                  <tr key={row.member.id}>
                    <td className="p-2.5 font-medium">{row.member.name}</td>
                    <td className="p-2.5 text-slate-500">{row.member.relationship}</td>
                    <td className="p-2.5 text-right font-mono font-semibold tabular-nums">
                      {formatIndianCurrency(row.paid)}
                    </td>
                    <td className="p-2.5 text-right font-mono text-slate-600 tabular-nums">
                      {row.pct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Recent Major Transactions */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Itemized Transaction Ledger ({transactions.length} Total)
            </h4>
            <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Item / Shop / Details</th>
                  <th className="p-2.5">Paid By</th>
                  <th className="p-2.5 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.slice(0, 12).map((tx) => (
                  <tr key={tx.id}>
                    <td className="p-2.5 text-slate-500">{formatDate(tx.timestamp, 'short')}</td>
                    <td className="p-2.5">
                      <span className="font-semibold">
                        {tx.vendor || tx.itemName || 'Expense'}
                        {tx.shopName ? ` (${tx.shopName})` : ''}
                      </span>
                      {tx.items && tx.items.length > 0 ? (
                        <span className="text-emerald-700 font-mono block text-[11px]">
                          {tx.items
                            .map((i) => `${i.itemName}: ${i.quantity} ${i.unit} × ₹${i.rate} = ₹${i.amount}`)
                            .join(', ')}
                        </span>
                      ) : (
                        tx.note && <span className="text-slate-400 block text-[11px]">{tx.note}</span>
                      )}
                    </td>
                    <td className="p-2.5 text-slate-600">
                      {memberMap.get(tx.paidByMemberId || '')?.name || 'Household'}
                    </td>
                    <td
                      className={`p-2.5 text-right font-mono font-bold tabular-nums ${
                        tx.type === 'INCOME' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.type === 'INCOME' ? '+' : '-'} {formatIndianCurrency(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Statement Footer */}
          <div className="border-t border-slate-200 pt-4 flex items-center justify-between text-[11px] text-slate-400">
            <span>Hisab Kitab · 100% Serverless & Offline-First</span>
            <span>Page 1 of 1</span>
          </div>
        </div>

        {/* Action Controls - Hidden in print */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5 print:hidden">
          <button
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
          >
            Close
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `📒 *Hisab Kitab (${workspace.name})*\n• Total Income: ${formatIndianCurrency(
                totalIncome
              )}\n• Total Expense: ${formatIndianCurrency(
                totalExpense
              )}\n• Net Balance: ${formatIndianCurrency(
                totalIncome - totalExpense
              )}\n• Pending Udhaar: ${formatIndianCurrency(pendingUdhaarGiven)}${
                transactions.length > 0
                  ? '\n\n*Recent Entries:*\n' +
                    transactions
                      .slice(0, 5)
                      .map(
                        (t) =>
                          `- ${t.vendor || t.itemName || 'Entry'}${
                            t.shopName ? ` (${t.shopName})` : ''
                          }: ${formatIndianCurrency(t.amount)}`
                      )
                      .join('\n')
                  : ''
              }`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 shadow-2xs"
          >
            <span>📤 WhatsApp Share</span>
          </a>
          <button
            onClick={handleExportCsv}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Download CSV</span>
          </button>
          <button
            onClick={handlePrint}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
