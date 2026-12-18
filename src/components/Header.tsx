import React from 'react';
import { Settings, ChevronDown } from 'lucide-react';
import { Language } from '../types';
import { getTranslation } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';
import { DigitalCalculatorIcon } from './DigitalCalculatorIcon';

interface HeaderProps {
  lang: Language;
  onToggleLang: () => void;
  onOpenCalculator: () => void;
  onOpenSettings: () => void;
  showSpacesBar?: boolean;
  activeWorkspaceName?: string;
  isSynced?: boolean;
  onOpenManageSpaces?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  onToggleLang,
  onOpenCalculator,
  onOpenSettings,
  showSpacesBar = false,
  activeWorkspaceName = 'Personal',
  isSynced = true,
  onOpenManageSpaces,
}) => {
  const displayKhataName =
    activeWorkspaceName === 'Personal'
      ? lang === 'hi'
        ? 'घर का हिसाब'
        : 'Personal Khata'
      : activeWorkspaceName;

  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-2xs w-full max-w-full overflow-x-hidden">
      {/* Row 1: Compact Anti-Collision Flexbox Header */}
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 px-3 py-2 w-full sm:px-6">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <BrandLogo size="compact" className="w-8 h-8 shrink-0" />
          <span className="text-base font-bold truncate whitespace-nowrap text-slate-900 leading-tight">
            {lang === 'hi' ? 'हिसाब किताब' : 'Hisab Kitab'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Compact Language Toggle Pill: EN / हि */}
          <button
            type="button"
            onClick={onToggleLang}
            title="Switch Hindi / English"
            aria-label="Toggle Language"
            className="px-2.5 py-1 text-xs font-semibold whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {lang === 'hi' ? 'हि / EN' : 'EN / हि'}
          </button>

          {/* Compact Digital Calculator Icon Button */}
          <button
            type="button"
            onClick={onOpenCalculator}
            title={lang === 'hi' ? 'कैलकुलेटर' : 'Shop Calculator'}
            aria-label="Shop Calculator"
            data-testid="header-calculator-btn"
            className="w-9 h-9 shrink-0 flex items-center justify-center text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <DigitalCalculatorIcon />
          </button>

          {/* Compact Settings Gear Icon Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            title={getTranslation(lang, 'settings')}
            aria-label="Settings"
            data-testid="header-settings-btn"
            className="w-9 h-9 shrink-0 flex items-center justify-center text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4 text-slate-700" />
          </button>

          <PWAInstallButton />
        </div>
      </div>

      {/* Sub-Row (Only shown when Spaces feature toggle is ON) */}
      {showSpacesBar && onOpenManageSpaces && (
        <div className="bg-slate-50/90 border-t border-slate-100 px-3 sm:px-6 py-1.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenManageSpaces}
              title={lang === 'hi' ? 'खाता बदलें या नया जोड़ें' : 'Switch or Add Khata Space'}
              aria-label="Switch Khata Space"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-black text-emerald-950 transition-colors cursor-pointer"
            >
              <span>📒 {displayKhataName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </button>

            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isSynced ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>
                {isSynced
                  ? lang === 'hi'
                    ? 'क्लाउड सुरक्षित'
                    : 'Cloud Synced'
                  : lang === 'hi'
                  ? 'सिंक जारी'
                  : 'Syncing'}
              </span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
