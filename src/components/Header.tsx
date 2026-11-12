import React from 'react';
import {
  Wallet,
  CloudCheck,
  ShieldCheck,
  Plus,
  Sparkles,
  MessageSquare,
  Receipt,
  RotateCcw,
  Printer,
  Smartphone,
} from 'lucide-react';
import { Language, SyncStatus } from '../types';
import { getTranslation } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  lang: Language;
  onToggleLang: () => void;
  syncStatus: SyncStatus;
  onOpenSync: () => void;
  onOpenQuickAdd: () => void;
  onOpenSmsParser: () => void;
  onOpenOcr: () => void;
  onOpenReport: () => void;
  onOpenWidget: () => void;
  isLocked: boolean;
  onToggleLock: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onTabChange,
  lang,
  onToggleLang,
  syncStatus,
  onOpenSync,
  onOpenQuickAdd,
  onOpenSmsParser,
  onOpenOcr,
  onOpenReport,
  onOpenWidget,
  isLocked,
  onToggleLock,
}) => {
  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-xs">
      {/* Primary Top Bar adhering to Top Bar Contract */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">
            HK
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              {lang === 'hi' ? 'हिसाब किताब' : 'Hisab Kitab'}
            </span>
            <span className="text-[11px] text-slate-500 hidden sm:inline whitespace-nowrap">
              100% Offline-First Family Ledger
            </span>
          </div>
        </div>

        {/* Zone 2: Navigation Links (single-line, clean text links) */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            onClick={() => onTabChange('dashboard')}
            className={`whitespace-nowrap transition-colors py-1 ${
              currentTab === 'dashboard'
                ? 'text-emerald-700 font-semibold border-b-2 border-emerald-600'
                : 'hover:text-slate-900'
            }`}
          >
            {getTranslation(lang, 'dashboard')}
          </button>
          <button
            onClick={() => onTabChange('transactions')}
            className={`whitespace-nowrap transition-colors py-1 ${
              currentTab === 'transactions'
                ? 'text-emerald-700 font-semibold border-b-2 border-emerald-600'
                : 'hover:text-slate-900'
            }`}
          >
            {getTranslation(lang, 'transactions')}
          </button>
          <button
            onClick={() => onTabChange('family')}
            className={`whitespace-nowrap transition-colors py-1 ${
              currentTab === 'family'
                ? 'text-emerald-700 font-semibold border-b-2 border-emerald-600'
                : 'hover:text-slate-900'
            }`}
          >
            {getTranslation(lang, 'familyKhata')}
          </button>
          <button
            onClick={() => onTabChange('udhaar')}
            className={`whitespace-nowrap transition-colors py-1 ${
              currentTab === 'udhaar'
                ? 'text-emerald-700 font-semibold border-b-2 border-emerald-600'
                : 'hover:text-slate-900'
            }`}
          >
            {getTranslation(lang, 'udhaarKhata')}
          </button>
          <button
            onClick={() => onTabChange('recurring')}
            className={`whitespace-nowrap transition-colors py-1 ${
              currentTab === 'recurring'
                ? 'text-emerald-700 font-semibold border-b-2 border-emerald-600'
                : 'hover:text-slate-900'
            }`}
          >
            {getTranslation(lang, 'recurring')}
          </button>
          <button
            onClick={() => onTabChange('calendar')}
            className={`whitespace-nowrap transition-colors py-1 ${
              currentTab === 'calendar'
                ? 'text-emerald-700 font-semibold border-b-2 border-emerald-600'
                : 'hover:text-slate-900'
            }`}
          >
            {getTranslation(lang, 'calendar')}
          </button>
        </nav>

        {/* Zone 3: Quick Utilities & 1 Primary Action */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Statement & PDF Report */}
          <button
            onClick={onOpenReport}
            title="Generate Family Financial Statement (PDF / Print)"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span className="hidden sm:inline">PDF Statement</span>
          </button>

          {/* Home Screen Widget Simulator */}
          <button
            onClick={onOpenWidget}
            title="Home Screen Quick-Add Widget"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Smartphone className="w-4 h-4 text-emerald-600" />
            <span className="hidden md:inline">Quick Widget</span>
          </button>

          {/* Language Switch */}
          <button
            onClick={onToggleLang}
            title="Toggle English / हिंदी"
            className="px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>

          {/* Google Drive Sync status icon */}
          <button
            onClick={onOpenSync}
            title="Google Drive Sync & .bak Backup"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <CloudCheck className="w-4 h-4 text-emerald-600" />
            <span className="hidden md:inline">Drive Sync</span>
          </button>

          {/* Biometric Lock toggle */}
          <button
            onClick={onToggleLock}
            title={isLocked ? 'Lock Active' : 'App Unlocked'}
            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
          >
            <ShieldCheck className={`w-4 h-4 ${isLocked ? 'text-emerald-600' : 'text-slate-400'}`} />
          </button>

          {/* PWA Install Button (Chromium / Desktop / iOS) */}
          <PWAInstallButton />

          {/* Primary CTA: Quick Log Hisab (Voice / NLP) */}
          <button
            onClick={onOpenQuickAdd}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-xs whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>{getTranslation(lang, 'quickAdd')}</span>
          </button>
        </div>
      </div>

      {/* Mobile Secondary Action Strip for Thumb Reach */}
      <div className="lg:hidden flex items-center justify-between px-4 py-2 bg-slate-50 border-t border-slate-100 text-xs overflow-x-auto gap-2">
        <button
          onClick={() => onTabChange('dashboard')}
          className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
            currentTab === 'dashboard' ? 'bg-emerald-100 text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {getTranslation(lang, 'dashboard')}
        </button>
        <button
          onClick={() => onTabChange('transactions')}
          className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
            currentTab === 'transactions' ? 'bg-emerald-100 text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {getTranslation(lang, 'transactions')}
        </button>
        <button
          onClick={() => onTabChange('family')}
          className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
            currentTab === 'family' ? 'bg-emerald-100 text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {getTranslation(lang, 'familyKhata')}
        </button>
        <button
          onClick={() => onTabChange('udhaar')}
          className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
            currentTab === 'udhaar' ? 'bg-emerald-100 text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {getTranslation(lang, 'udhaarKhata')}
        </button>
        <button
          onClick={() => onTabChange('recurring')}
          className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
            currentTab === 'recurring' ? 'bg-emerald-100 text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {getTranslation(lang, 'recurring')}
        </button>
        <button
          onClick={() => onTabChange('calendar')}
          className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
            currentTab === 'calendar' ? 'bg-emerald-100 text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {getTranslation(lang, 'calendar')}
        </button>
      </div>
    </header>
  );
};
