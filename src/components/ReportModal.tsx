import React from 'react';
import {
  X,
  Printer,
  FileSpreadsheet,
  Download,
  Building2,
  Calendar,
  CheckCircle2,
} from 'lucide-react';
import { Transaction, Category, Wallet, Member, Workspace } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';
import { LocalStorageDB } from '../db/storage';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: Workspace;
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  members: Member[];
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  workspace,
  transactions,
  categories,
  wallets,
  members,
}) => {
  if (!isOpen) return null;

  const totalExpense = transactions
    .filter((t) => t.type === 'EXPENSE')
    .reduce((acc, t) => acc + t.amount, 0);

  const totalIncome = transactions
    .filter((t) => t.type === 'INCOME')
    .reduce((acc, t) => acc + t.amount, 0);

  const pendingUdhaarGiven = transactions
    .filter((t) => t.type === 'UDHAAR_GIVEN' && !t.isSettled)
    .reduce((acc, t) => acc + t.amount, 0);

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 print:border-none print:shadow-none print:w-full print:max-w-none">
        {/* Header - Hidden in print */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80 print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Family Household Financial Statement
              </h3>
              <p className="text-xs text-slate-500">
                Official statement for November 2026 · Print or export to PDF/Excel
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Statement Document */}
        <div className="p-8 space-y-6 text-slate-900">
          {/* Statement Letterhead */}
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">HISAB KITAB</h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Monthly Family Ledger & Expense Report
              </p>
              <div className="text-xs text-slate-600 mt-2">
                <span>Workspace: </span>
                <strong>{workspace.name}</strong>
              </div>
            </div>

            <div className="text-right text-xs text-slate-500">
              <p>Period: <strong>November 2026</strong></p>
              <p>Generated: <strong>{new Date().toLocaleDateString('en-IN')}</strong></p>
              <p className="text-[11px] text-emerald-700 font-semibold mt-1">Verified On-Device</p>
            </div>
          </div>

          {/* Executive Summary Cards */}
          <div className="grid grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                Total Inflow
              </span>
              <span className="text-base font-bold font-mono text-emerald-600 tabular-nums">
                {formatIndianCurrency(totalIncome)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                Total Expenses
              </span>
              <span className="text-base font-bold font-mono text-rose-600 tabular-nums">
                {formatIndianCurrency(totalExpense)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                Net Savings
              </span>
              <span className="text-base font-bold font-mono text-slate-900 tabular-nums">
                {formatIndianCurrency(totalIncome - totalExpense)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase tracking-wider block">
                Outside Udhaar
              </span>
              <span className="text-base font-bold font-mono text-amber-600 tabular-nums">
                {formatIndianCurrency(pendingUdhaarGiven)}
              </span>
            </div>
          </div>

          {/* Member Attribution Table */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Member-Wise Contribution & Expenditure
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
