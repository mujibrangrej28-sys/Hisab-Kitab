import React, { useState, useEffect, useMemo } from 'react';
import { X, Delete, Check } from 'lucide-react';
import { Language } from '../types';
import { DigitalCalculatorIcon } from './DigitalCalculatorIcon';
import {
  PAAV_QUICK_CHIPS,
  PaavQuickChip,
  evaluateShopCalculatorExpression,
  computePaavRateTotal,
  formatCalcNumber,
} from '../utils/shopCalculator';

interface ShopCalculatorModalProps {
  isOpen: boolean;
  lang: Language;
  initialAmount?: string | number;
  onClose: () => void;
  onApplyAmount: (amount: number) => void;
}

const KEYPAD_ROWS: Array<Array<{ label: string; value: string; kind: 'fn' | 'op' | 'num' | 'eq' }>> = [
  [
    { label: 'C', value: 'C', kind: 'fn' },
    { label: '⌫', value: 'BACK', kind: 'fn' },
    { label: '%', value: '%', kind: 'fn' },
    { label: '÷', value: '÷', kind: 'op' },
  ],
  [
    { label: '7', value: '7', kind: 'num' },
    { label: '8', value: '8', kind: 'num' },
    { label: '9', value: '9', kind: 'num' },
    { label: '×', value: '×', kind: 'op' },
  ],
  [
    { label: '4', value: '4', kind: 'num' },
    { label: '5', value: '5', kind: 'num' },
    { label: '6', value: '6', kind: 'num' },
    { label: '-', value: '-', kind: 'op' },
  ],
  [
    { label: '1', value: '1', kind: 'num' },
    { label: '2', value: '2', kind: 'num' },
    { label: '3', value: '3', kind: 'num' },
    { label: '+', value: '+', kind: 'op' },
  ],
  [
    { label: '00', value: '00', kind: 'num' },
    { label: '0', value: '0', kind: 'num' },
    { label: '.', value: '.', kind: 'num' },
    { label: '=', value: '=', kind: 'eq' },
  ],
];

export const ShopCalculatorModal: React.FC<ShopCalculatorModalProps> = React.memo(({
  isOpen,
  lang,
  initialAmount,
  onClose,
  onApplyAmount,
}) => {
  const isHi = lang === 'hi';
  const [expression, setExpression] = useState('');
  const [selectedChip, setSelectedChip] = useState<PaavQuickChip | null>(null);
  const [ratePerKg, setRatePerKg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const initStr =
      initialAmount !== undefined && initialAmount !== null && String(initialAmount).trim() !== ''
        ? String(initialAmount).replace(/[₹,\s]/g, '').trim()
        : '';
    setExpression(initStr && initStr !== '0' ? initStr : '');
    setSelectedChip(null);
    setRatePerKg('');
  }, [isOpen, initialAmount]);

  const evaluatedResult = useMemo(
    () => evaluateShopCalculatorExpression(expression),
    [expression]
  );

  const paavRateTotal = useMemo(() => {
    const rate = parseFloat(ratePerKg);
    if (!selectedChip || !Number.isFinite(rate) || rate <= 0) return null;
    return computePaavRateTotal(selectedChip.exactGrams, rate);
  }, [selectedChip, ratePerKg]);

  const finalNumericAmount = useMemo(() => {
    if (paavRateTotal !== null && paavRateTotal > 0 && !expression) {
      return paavRateTotal;
    }
    if (evaluatedResult !== null && evaluatedResult > 0) {
      return Number(evaluatedResult.toFixed(2));
    }
    return 0;
  }, [evaluatedResult, paavRateTotal, expression]);

  const applyPaavRateToExpression = (chip: PaavQuickChip | null, rateStr: string) => {
    const rate = parseFloat(rateStr);
    if (chip && Number.isFinite(rate) && rate > 0) {
      const total = computePaavRateTotal(chip.exactGrams, rate);
      setExpression(String(total));
    }
  };

  const handleKeyPress = (val: string) => {
    if (val === 'C') {
      setExpression('');
      setSelectedChip(null);
      setRatePerKg('');
      return;
    }
    if (val === 'BACK') {
      setExpression((prev) => prev.slice(0, -1));
      return;
    }
    if (val === '=') {
      if (evaluatedResult !== null) {
        setExpression(String(evaluatedResult));
      }
      return;
    }

    const isOp = val === '+' || val === '-' || val === '×' || val === '÷';
    setExpression((prev) => {
      if (!prev) {
        if (val === '+' || val === '×' || val === '÷' || val === '%') return prev;
        if (val === '.') return '0.';
        if (val === '00') return '0';
        return val;
      }

      const lastChar = prev.slice(-1);
      const lastIsOp = lastChar === '+' || lastChar === '-' || lastChar === '×' || lastChar === '÷';

      if (isOp && lastIsOp) {
        return prev.slice(0, -1) + val;
      }
      if (val === '%') {
        if (lastIsOp || lastChar === '%' || lastChar === '.') return prev;
        return prev + '%';
      }
      if (val === '.') {
        const lastSegment = prev.split(/[+\-×÷]/).pop() || '';
        if (lastSegment.includes('.')) return prev;
        if (!lastSegment || lastSegment.endsWith('%')) return prev + '0.';
      }
      return prev + val;
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'INPUT') {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'Escape') {
        onClose();
      } else if (/^[0-9]$/.test(e.key)) {
        handleKeyPress(e.key);
      } else if (e.key === '+') {
        handleKeyPress('+');
      } else if (e.key === '-') {
        handleKeyPress('-');
      } else if (e.key === '*') {
        handleKeyPress('×');
      } else if (e.key === '/') {
        e.preventDefault();
        handleKeyPress('÷');
      } else if (e.key === '%') {
        handleKeyPress('%');
      } else if (e.key === '.') {
        handleKeyPress('.');
      } else if (e.key === 'Backspace') {
        handleKeyPress('BACK');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        if (evaluatedResult !== null) {
          setExpression(String(evaluatedResult));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, evaluatedResult, onClose]);

  if (!isOpen) return null;

  const displayResultText =
    evaluatedResult !== null
      ? `₹ ${formatCalcNumber(evaluatedResult)}`
      : expression
      ? '…'
      : '₹ 0';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 transition-opacity duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Hisab Kitab Calculator"
      data-testid="shop-calculator-modal"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md shadow-lg border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/90 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-800 text-emerald-100 flex items-center justify-center">
              <DigitalCalculatorIcon />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                {isHi ? 'हिसाब किताब कैलकुलेटर' : 'Hisab Kitab Calculator'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isHi ? 'पाव-किलो भाव और तेज़ जोड़-घटाव' : 'Quick Paav rates & shop arithmetic'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculator"
            data-testid="calc-close-icon-btn"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Display Screen */}
        <div className="px-4 pt-3 pb-2.5 bg-slate-900 text-white shrink-0">
          <div
            data-testid="calc-expression-display"
            className="text-right text-xs font-mono text-slate-400 min-h-[18px] truncate"
          >
            {selectedChip && paavRateTotal !== null
              ? `${selectedChip.label} (${selectedChip.exactGrams}g) × ₹${ratePerKg}/kg`
              : expression || '0'}
          </div>
          <div
            data-testid="calc-result-display"
            className="text-right text-3xl font-black font-mono tabular-nums tracking-tight text-emerald-400 mt-0.5 truncate"
          >
            {displayResultText}
          </div>
        </div>

        {/* Compact Marwari Paav Quick-Rate Strip */}
        <div className="px-3.5 py-2.5 bg-emerald-50/70 border-b border-emerald-100 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-emerald-900">
              {isHi ? 'पाव / किलो तेज़ भाव' : 'Marwari Paav Quick-Rate'}
            </span>
            <div className="flex items-center gap-1.5">
              <label htmlFor="calc-paav-rate-input" className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                ₹/kg
              </label>
              <input
                id="calc-paav-rate-input"
                type="number"
                step="any"
                inputMode="decimal"
                value={ratePerKg}
                onChange={(e) => {
                  const nextRate = e.target.value;
                  setRatePerKg(nextRate);
                  applyPaavRateToExpression(selectedChip, nextRate);
                }}
                placeholder="80"
                data-testid="calc-rate-per-kg-input"
                className="w-20 px-2 py-1 text-xs font-black font-mono rounded-lg border border-emerald-300 bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {PAAV_QUICK_CHIPS.map((chip) => {
              const active = selectedChip?.id === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-testid={`calc-chip-${chip.id}`}
                  onClick={() => {
                    setSelectedChip(chip);
                    applyPaavRateToExpression(chip, ratePerKg);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border transition-colors shrink-0 cursor-pointer touch-manipulation ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-emerald-200 hover:bg-emerald-100/70'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Keypad */}
        <div className="p-3 bg-slate-50 grid grid-cols-4 gap-2 shrink-0">
          {KEYPAD_ROWS.flat().map((btn) => {
            const style =
              btn.kind === 'eq'
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white font-black'
                : btn.kind === 'op'
                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-black'
                : btn.kind === 'fn'
                ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold'
                : 'bg-white hover:bg-slate-100 text-slate-900 font-black border border-slate-200';

            return (
              <button
                key={btn.label}
                type="button"
                data-testid={`calc-key-${btn.value}`}
                onClick={() => handleKeyPress(btn.value)}
                className={`h-12 rounded-xl text-lg flex items-center justify-center active:opacity-80 cursor-pointer touch-manipulation select-none ${style}`}
              >
                {btn.value === 'BACK' ? <Delete className="w-5 h-5" /> : btn.label}
              </button>
            );
          })}
        </div>

        {/* Bottom Action Row: Close + Add to Entry */}
        <div className="p-3 border-t border-slate-200 bg-white grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="calc-close-btn"
            onClick={onClose}
            className="py-3 px-4 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm cursor-pointer touch-manipulation"
          >
            {isHi ? 'बंद करें' : 'Close'}
          </button>
          <button
            type="button"
            data-testid="calc-add-to-entry-btn"
            disabled={finalNumericAmount <= 0}
            onClick={() => {
              if (finalNumericAmount > 0) {
                onApplyAmount(finalNumericAmount);
              }
            }}
            className="py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer touch-manipulation"
          >
            <Check className="w-4 h-4 stroke-[2.6]" />
            <span className="truncate">
              {isHi ? '+ ₹ जोड़ें' : '+ Add to Entry'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
});

ShopCalculatorModal.displayName = 'ShopCalculatorModal';
