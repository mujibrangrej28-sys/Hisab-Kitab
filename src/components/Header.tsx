import React from 'react';
import { Smartphone, Settings } from 'lucide-react';
import { Language } from '../types';
import { getTranslation } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  lang: Language;
  onToggleLang: () => void;
  onOpenSettings: () => void;
  onOpenWidget: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  onToggleLang,
  onOpenSettings,
  onOpenWidget,
}) => {
  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-2xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Zone 1: Brand Wordmark with Book & Pen Logo */}
        <div className="flex items-center gap-2.5 shrink-0">
          <BrandLogo size="md" />
          <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {getTranslation(lang, 'appName')}
          </span>
        </div>

        {/* Zone 2: Clean Utilities (Widget, Language Toggle, Settings Gear, PWA Install) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenWidget}
            title="Home Screen Quick-Add Widget"
            aria-label="Quick Widget"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Smartphone className="w-4 h-4 text-emerald-600" />
            <span className="hidden md:inline">
              {lang === 'hi' ? 'क्विक विजेट' : 'Quick Widget'}
            </span>
          </button>

          {/* Active Language Toggle: हिन्दी / EN */}
          <button
            type="button"
            onClick={onToggleLang}
            title="Toggle Hindi / English"
            aria-label="Toggle Language"
            className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            {lang === 'en' ? 'हिन्दी / EN' : 'EN / हिन्दी'}
          </button>

          {/* Settings Gear (App Lock, Backup/Restore, PIN & Reset) */}
          <button
            type="button"
            onClick={onOpenSettings}
            title={getTranslation(lang, 'settings')}
            aria-label="Settings"
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
          >
            <Settings className="w-4 h-4 text-slate-700" />
            <span className="hidden sm:inline">{getTranslation(lang, 'settings')}</span>
          </button>

          <PWAInstallButton />
        </div>
      </div>
    </header>
  );
};
