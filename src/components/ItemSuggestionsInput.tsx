import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface ItemSuggestionsInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  suggestions: string[];
  placeholder?: string;
  inputClassName?: string;
  inputTestId?: string;
  toggleTestId?: string;
  dropdownTestId?: string;
  ariaLabel?: string;
  resetKey?: string | number | boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

/**
 * Touch-safe Item Name input with a strictly manual-only suggestions dropdown.
 * - NEVER uses native <datalist> or autoFocus.
 * - Starts closed on mount and whenever `resetKey` changes.
 * - NEVER opens on focus or typing; opens ONLY when tapping the chevron toggle.
 * - Closes cleanly on outside `pointerdown` via container ref (no fragile onBlur timers).
 */
export const ItemSuggestionsInput: React.FC<ItemSuggestionsInputProps> = ({
  value,
  onChange,
  suggestions,
  placeholder,
  inputClassName = '',
  inputTestId,
  toggleTestId,
  dropdownTestId,
  ariaLabel,
  resetKey,
  inputRef,
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Always reset to closed when modal opens/switches entry
  useEffect(() => {
    setIsDropdownOpen(false);
  }, [resetKey]);

  // Outside-click / touch-safe dismiss via document pointerdown
  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
    };
  }, [isDropdownOpen]);

  const filteredSuggestions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return suggestions;
    return suggestions.filter((s) => s.toLowerCase().includes(q));
  }, [suggestions, value]);

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        value={value}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={ariaLabel}
        data-testid={inputTestId}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full pr-10 ${inputClassName}`}
      />

      <button
        type="button"
        aria-label="Toggle item suggestions"
        aria-expanded={isDropdownOpen}
        data-testid={toggleTestId}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setIsDropdownOpen((open) => !open)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
      >
        <ChevronDown
          className={`w-4 h-4 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isDropdownOpen && filteredSuggestions.length > 0 && (
        <div
          role="listbox"
          data-testid={dropdownTestId}
          className="absolute left-0 right-0 top-full mt-1 z-40 max-h-48 overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-lg py-1"
        >
          {filteredSuggestions.map((item) => (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={value === item}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(item);
                setIsDropdownOpen(false);
              }}
              className={`w-full text-left px-3.5 py-2 text-xs sm:text-sm font-semibold hover:bg-emerald-50 hover:text-emerald-900 active:bg-emerald-100 cursor-pointer ${
                value === item ? 'bg-emerald-50 text-emerald-900' : 'text-slate-800'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
