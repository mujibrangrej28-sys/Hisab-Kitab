import React, { useState } from 'react';
import { Edit2, AlertTriangle, CheckCircle2, TrendingUp, X, Sparkles } from 'lucide-react';
import { Category, Transaction } from '../types';
import { formatIndianCurrency } from '../utils/formatters';

interface CategoryBreakdownChartProps {
  transactions: Transaction[];
  categories: Category[];
  onUpdateCategory?: (category: Category) => void;
}

export const CategoryBreakdownChart: React.FC<CategoryBreakdownChartProps> = ({
  transactions,
  categories,
  onUpdateCategory,
}) => {
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [newBudgetInput, setNewBudgetInput] = useState<string>('');

  // Filter for expenses in current month
  const expenses = transactions.filter((t) => t.type === 'EXPENSE');
  const totalExpense = expenses.reduce((acc, t) => acc + t.amount, 0);

  // Aggregate by category
  const categoryMap = new Map<string, number>();
  expenses.forEach((t) => {
    categoryMap.set(t.categoryId, (categoryMap.get(t.categoryId) || 0) + t.amount);
  });

  const breakdown = categories
    .map((cat) => {
      const spent = categoryMap.get(cat.id) || 0;
      const budget = cat.monthlyBudgetLimit || 0;
      const percentageOfTotal = totalExpense > 0 ? (spent / totalExpense) * 100 : 0;
      const budgetUsagePercentage = budget > 0 ? (spent / budget) * 100 : null;
      return {
        ...cat,
        spent,
        budget,
        percentageOfTotal,
        budgetUsagePercentage,
      };
    })
    .sort((a, b) => b.spent - a.spent);

  const activeCategories = breakdown.filter((c) => c.spent > 0 || c.budget > 0);

  const handleOpenEdit = (cat: Category) => {
    setEditingCategory(cat);
    setNewBudgetInput(cat.monthlyBudgetLimit ? cat.monthlyBudgetLimit.toString() : '');
  };

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !onUpdateCategory) return;
    const limit = parseFloat(newBudgetInput);
    const updated: Category = {
      ...editingCategory,
      monthlyBudgetLimit: !isNaN(limit) && limit >= 0 ? limit : undefined,
    };
    onUpdateCategory(updated);
    setEditingCategory(null);
  };

  if (activeCategories.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
        No expense records logged for category breakdown.
      </div>
    );
  }

  return (
    <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">Spending by Category & Monthly Budgets</h3>
            <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              Smart Alerts
            </span>
          </div>
          <p className="text-xs text-slate-500">Live household expenditures vs allocated spending caps</p>
        </div>
        <div className="text-right">
          <span className="text-xs text-slate-400 block">Total Spent</span>
          <span className="text-sm font-bold font-mono text-slate-900 tabular-nums">
            {formatIndianCurrency(totalExpense)}
          </span>
        </div>
      </div>

      {/* Stacked Global Progress Bar */}
      <div className="w-full h-3 rounded-full bg-slate-100 flex overflow-hidden">
        {breakdown
          .filter((item) => item.spent > 0)
          .map((item) => (
            <div
              key={item.id}
              title={`${item.name}: ${formatIndianCurrency(item.spent)} (${item.percentageOfTotal.toFixed(1)}%)`}
              style={{
                width: `${item.percentageOfTotal}%`,
                backgroundColor: item.colorHex,
              }}
              className="h-full transition-all duration-300"
            />
          ))}
      </div>

      {/* Category List with budget status bars */}
      <div className="space-y-3 pt-1">
        {activeCategories.map((item) => {
          const isOverBudget = item.budget > 0 && item.spent > item.budget;
          const isNearLimit = item.budget > 0 && item.spent >= item.budget * 0.8 && !isOverBudget;

          return (
            <div
              key={item.id}
              className={`p-2.5 rounded-lg border transition-colors ${
                isOverBudget
                  ? 'border-rose-200 bg-rose-50/30'
                  : isNearLimit
                  ? 'border-amber-200 bg-amber-50/20'
                  : 'border-slate-100 bg-slate-50/40 hover:bg-slate-50/80'
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.colorHex }}
                  />
                  <span className="font-semibold text-slate-800">{item.name}</span>
                  <span className="text-slate-400 hidden sm:inline text-[11px]">({item.hindiName})</span>
                  {isOverBudget && (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      Exceeded Limit
                    </span>
                  )}
                  {isNearLimit && (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                      Warning (80%+)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatIndianCurrency(item.spent)}
                    </span>
                    {item.budget > 0 && (
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums ml-1">
                        / {formatIndianCurrency(item.budget)}
                      </span>
                    )}
                  </div>
                  {onUpdateCategory && (
                    <button
                      onClick={() => handleOpenEdit(item)}
                      title="Adjust monthly budget limit"
                      className="p-1 text-slate-400 hover:text-slate-600 rounded hover:bg-slate-200/60"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Progress bar per category */}
              {item.budget > 0 ? (
                <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden flex">
                  <div
                    style={{
                      width: `${Math.min(item.budgetUsagePercentage || 0, 100)}%`,
                      backgroundColor: isOverBudget ? '#e11d48' : isNearLimit ? '#f59e0b' : item.colorHex,
                    }}
                    className="h-full rounded-full transition-all duration-300"
                  />
                </div>
              ) : (
                <div className="flex justify-between items-center text-[10px] text-slate-400">
                  <span>{item.percentageOfTotal.toFixed(1)}% of total household expense</span>
                  <button
                    onClick={() => handleOpenEdit(item)}
                    className="text-emerald-700 hover:underline cursor-pointer"
                  >
                    + Set Monthly Budget
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Budget Limit Editor Modal */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: editingCategory.colorHex }}
                />
                <h4 className="text-sm font-bold text-slate-900">
                  Edit Budget: {editingCategory.name}
                </h4>
              </div>
              <button
                onClick={() => setEditingCategory(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBudget} className="mt-4 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Monthly Budget Cap (₹ INR)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-sm font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={newBudgetInput}
                    onChange={(e) => setNewBudgetInput(e.target.value)}
                    placeholder="e.g. 15000"
                    className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                    autoFocus
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Enter 0 or leave empty to disable budget limit for this category.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 shadow-xs"
                >
                  Save Budget
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
