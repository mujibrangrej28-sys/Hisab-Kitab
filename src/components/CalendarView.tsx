import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';
import { Transaction, Category, Wallet } from '../types';
import { formatIndianCurrency, formatDate } from '../utils/formatters';

interface CalendarViewProps {
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
}

const toLocalDateKey = (dateOrTs: Date | number): string => {
  const d = typeof dateOrTs === 'number' ? new Date(dateOrTs) : dateOrTs;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

export const CalendarView: React.FC<CalendarViewProps> = ({
  transactions,
  categories,
  wallets,
}) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(
    toLocalDateKey(new Date())
  );

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sunday

  // Aggregate transactions by local date string YYYY-MM-DD
  const txByDate = new Map<string, Transaction[]>();
  transactions.forEach((tx) => {
    const dStr = toLocalDateKey(tx.timestamp);
    if (!txByDate.has(dStr)) {
      txByDate.set(dStr, []);
    }
    txByDate.get(dStr)!.push(tx);
  });

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // Selected date transactions
  const selectedDayTxs = txByDate.get(selectedDateStr) || [];
  const selectedDayExpense = selectedDayTxs
    .filter((t) => t.type === 'EXPENSE')
    .reduce((acc, t) => acc + t.amount, 0);

  return (
    <div className="space-y-6">
      {/* Calendar Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {monthNames[month]} {year}
          </h2>
          <p className="text-xs text-slate-500">
            Interactive calendar view with transaction markers
          </p>
        </div>

        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1 shadow-2xs">
          <button
            onClick={handlePrevMonth}
            className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold px-2 text-slate-800">
            {monthNames[month].slice(0, 3)}
          </span>
          <button
            onClick={handleNextMonth}
            className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-400 mb-2">
          <span>Sun</span>
          <span>Mon</span>
          <span>Tue</span>
          <span>Wed</span>
          <span>Thu</span>
          <span>Fri</span>
          <span>Sat</span>
        </div>

        {/* Calendar days */}
        <div className="grid grid-cols-7 gap-1">
          {/* Empty cells before month start */}
          {Array.from({ length: firstDayIndex }).map((_, i) => (
            <div key={`empty-${i}`} className="h-16 sm:h-20 p-1 bg-slate-50/50 rounded-xl" />
          ))}

          {/* Days in month */}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const dayNum = i + 1;
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(
              dayNum
            ).padStart(2, '0')}`;
            const dayTxs = txByDate.get(dateStr) || [];
            const hasExpense = dayTxs.some((t) => t.type === 'EXPENSE');
            const hasIncome = dayTxs.some((t) => t.type === 'INCOME');
            const isSelected = selectedDateStr === dateStr;

            const dayTotalExpense = dayTxs
              .filter((t) => t.type === 'EXPENSE')
              .reduce((acc, t) => acc + t.amount, 0);

            return (
              <button
                key={dateStr}
                onClick={() => setSelectedDateStr(dateStr)}
                className={`h-16 sm:h-20 p-1.5 rounded-xl border flex flex-col justify-between text-left transition-colors relative ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50/40 shadow-xs ring-1 ring-emerald-600'
                    : 'border-slate-100 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-xs font-semibold ${
                      isSelected ? 'text-emerald-800' : 'text-slate-700'
                    }`}
                  >
                    {dayNum}
                  </span>

                  {/* Transaction Dots */}
                  <div className="flex items-center gap-1">
                    {hasExpense && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                    {hasIncome && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                  </div>
                </div>

                {/* Daily Total Amount */}
                {dayTotalExpense > 0 && (
                  <span className="text-[10px] font-mono font-semibold text-rose-600 truncate tabular-nums">
                    ₹{dayTotalExpense >= 1000 ? `${(dayTotalExpense / 1000).toFixed(1)}k` : dayTotalExpense}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-emerald-600" />
            <h3 className="text-xs font-bold text-slate-900">
              Transactions on {selectedDateStr} ({selectedDayTxs.length})
            </h3>
          </div>
          {selectedDayExpense > 0 && (
            <span className="text-xs font-bold font-mono text-rose-600 tabular-nums">
              Spent: {formatIndianCurrency(selectedDayExpense)}
            </span>
          )}
        </div>

        {selectedDayTxs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No transactions logged on this day.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {selectedDayTxs.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const wallet = walletMap.get(tx.walletId);
              const isIncome = tx.type === 'INCOME';

              return (
                <div
                  key={tx.id}
                  className="px-5 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      {tx.vendor || cat?.name || 'Expense'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {wallet?.name || 'Cash'} {tx.note ? `· ${tx.note}` : ''}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold font-mono tabular-nums ${
                      isIncome ? 'text-emerald-600' : 'text-slate-900'
                    }`}
                  >
                    {isIncome ? '+' : '-'} {formatIndianCurrency(tx.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
