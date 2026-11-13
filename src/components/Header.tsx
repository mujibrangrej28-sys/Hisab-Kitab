import React from 'react';
import { Smartphone, Settings, Share2, ChevronDown } from 'lucide-react';
import { Language, AppMode } from '../types';
import { getTranslation } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  lang: Language;
  onToggleLang: () => void;
  onOpenSettings: () => void;
  onOpenWidget: () => void;
  appMode?: AppMode;
  activeWorkspaceName?: string;
  isSynced?: boolean;
  onOpenManageSpaces?: () => void;
  onOpenShareReport?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  onToggleLang,
  onOpenSettings,
  onOpenWidget,
  appMode = 'PROFESSIONAL',
  activeWorkspaceName = 'Personal',
  isSynced = true,
  onOpenManageSpaces,
  onOpenShareReport,
}) => {
  const displayKhataName =
    activeWorkspaceName === 'Personal'
      ? lang === 'hi'
        ? 'घर का हिसाब'
        : 'Personal Khata'
      : activeWorkspaceName;

  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-2xs">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 min-h-14 flex items-center justify-between gap-2">
        {/* Zone 1: Brand Wordmark + Active Khata Pill (stacked cleanly in Simple Mode so it never clips on 390px screens) */}
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo size="md" />
          <div className="flex flex-col min-w-0">
            <span className="text-sm sm:text-base font-black tracking-tight text-slate-900 leading-tight truncate">
              {lang === 'hi' ? 'हिसाब किताब' : 'Hisab Kitab'}
            </span>

            {appMode === 'SIMPLE' && onOpenManageSpaces && (
              <button
                type="button"
                onClick={onOpenManageSpaces}
                title={lang === 'hi' ? 'खाता बदलें या नया जोड़ें' : 'Switch or Add Khata Space'}
                aria-label="Switch Khata Space"
                className="mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-950 transition-colors w-fit max-w-[180px] cursor-pointer"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isSynced ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  title={
                    isSynced
                      ? lang === 'hi'
                        ? 'क्लाउड बैकअप सुरक्षित'
                        : 'Cloud Backup Synced'
                      : 'Sync Pending'
                  }
                />
                <span className="truncate">📒 {displayKhataName}</span>
                <ChevronDown className="w-3 h-3 text-emerald-700 shrink-0" />
              </button>
            )}
          </div>
        </div>

        {/* Zone 2: Utilities */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {appMode === 'PROFESSIONAL' && (
            <button
              type="button"
              onClick={onOpenWidget}
              title="Home Screen Quick-Add Widget"
              aria-label="Quick Widget"
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4 text-emerald-600" />
              <span className="hidden md:inline">
                {lang === 'hi' ? 'क्विक विजेट' : 'Quick Widget'}
              </span>
            </button>
          )}

          {/* True Language Toggle: हिन्दी / EN */}
          <button
            type="button"
            onClick={onToggleLang}
            title="Switch Hindi / English"
            aria-label="Toggle Language"
            className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            {lang === 'hi' ? 'हिन्दी / EN' : 'EN / हिन्दी'}
          </button>

          {appMode === 'SIMPLE' ? (
            /* Simple Mode: Replace duplicate Settings button with PDF / WhatsApp Share button */
            <button
              type="button"
              onClick={onOpenShareReport}
              title={lang === 'hi' ? 'पीडीएफ या व्हाट्सएप पर शेयर करें' : 'Export PDF or Share on WhatsApp'}
              aria-label="PDF or WhatsApp Share"
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>{lang === 'hi' ? 'PDF / शेयर' : 'PDF / Share'}</span>
            </button>
          ) : (
            /* Professional Mode: Settings Gear */
            <button
              type="button"
              onClick={onOpenSettings}
              title={getTranslation(lang, 'settings')}
              aria-label="Settings"
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-700" />
              <span className="hidden sm:inline">{getTranslation(lang, 'settings')}</span>
            </button>
          )}

          <PWAInstallButton />
        </div>
      </div>
    </header>
  );
};
