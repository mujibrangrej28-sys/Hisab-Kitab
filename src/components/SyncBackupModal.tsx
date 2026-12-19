import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Cloud,
  Download,
  Upload,
  ShieldCheck,
  FileSpreadsheet,
  Archive,
  FolderArchive,
  Settings,
  RotateCcw,
  AlertTriangle,
  KeyRound,
  Lock,
  MessageSquare,
  CheckCircle2,
  Sparkles,
  Eye,
  Clock,
  Terminal,
  Languages,
  Code2,
  HardDrive,
  FileText,
} from 'lucide-react';
import JSZip from 'jszip';
import { SyncStatus, Transaction, AppMode, Language } from '../types';
import { LocalStorageDB } from '../db/storage';
import { BackupArchiveManager } from '../utils/backupArchive';
import { exportBackupFile } from '../utils/nativeFileExport';
import { DriveBridgeBackupCard } from './DriveBridgeBackupCard';
import type { CloudRestoreAvailable } from '../utils/driveBridgeBackup';
import {
  checkOfflineSpeechSupport,
  downloadOfflineVoiceModel,
  openAndroidVoiceSettings,
  type OfflineSupportInfo,
} from '../utils/voiceInput';
import {
  getPreferredGeminiModel,
  setPreferredGeminiModel,
  testDirectAiConnection,
  checkServerGeminiStatus,
  GEMINI_MODEL_OPTIONS,
} from '../utils/geminiClient';
import {
  AiProviderId,
  PROVIDER_PRESETS,
  handleVersionTap,
  getRemainingUnlockMs,
  formatCountdownMmSs,
  detectProviderVisionSupport,
  getHisabAiConfig,
  saveHisabAiConfig,
  resetHisabAiToDefault,
  getHonestAiStatusDisplay,
  getStoredUnlockExpiresAt,
  setStoredUnlockExpiresAt,
  normalizeAiModel,
  isNativeAndroidApp,
  isAcceptableApiKey,
  sanitizeApiKey,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_APK_GEMINI_MODEL,
  type HonestAiStatusDisplay,
} from '../utils/apiOverride';
import { parseCsvRows } from '../utils/coreFixes';
import {
  VISIBLE_FEATURE_ITEMS,
  type VisibleFeatures,
  type VisibleFeatureKey,
} from '../utils/visibleFeatures';

type SettingsTabId = 'GENERAL' | 'BACKUP' | 'DEVELOPER';

function normalizeInitialTab(tab?: string): SettingsTabId {
  if (tab === 'BACKUP' || tab === 'SYNC') return 'BACKUP';
  if (tab === 'DEVELOPER') return 'DEVELOPER';
  return 'GENERAL';
}

interface SyncBackupModalProps {
  isOpen: boolean;
  initialTab?: SettingsTabId | 'SYNC' | 'SETTINGS';
  onClose: () => void;
  syncStatus: SyncStatus;
  onTriggerSync: () => void;
  onDataRestored: () => void;
  onResetAllToZero: () => void;
  activeWorkspaceId: string;
  smsParserEnabled: boolean;
  onToggleSmsParser: (enabled: boolean) => void;
  onLockNow: () => void;
  appMode: AppMode;
  onChangeAppMode: (mode: AppMode) => void;
  onOpenManageSpaces?: () => void;
  onOpenWalletTransfer?: () => void;
  visibleFeatures?: VisibleFeatures;
  onToggleVisibleFeature?: (key: VisibleFeatureKey) => void;
  onOpenShareReport?: () => void;
  lang?: Language;
  onToggleLang?: () => void;
  cloudRestoreAvailable?: CloudRestoreAvailable | null;
  onSetCloudRestoreAvailable?: (info: CloudRestoreAvailable | null) => void;
  syncBlockedEmpty?: boolean;
  onSetSyncBlockedEmpty?: (blocked: boolean) => void;
  onCancelQueuedAutoSync?: () => void;
  onAcquireSyncLock?: () => boolean;
  onReleaseSyncLock?: () => void;
  onSyncStateChanged?: () => void;
  milkTrackerEnabled?: boolean;
  onToggleMilkTracker?: (enabled: boolean) => void;
  onOpenStatement?: () => void;
  onSyncNow?: (forceEmpty?: boolean) => Promise<void>;
}

export const SyncBackupModal: React.FC<SyncBackupModalProps> = ({
  isOpen,
  initialTab = 'GENERAL',
  onClose,
  syncStatus,
  onTriggerSync,
  onDataRestored,
  onResetAllToZero,
  activeWorkspaceId,
  smsParserEnabled,
  onToggleSmsParser,
  onLockNow,
  appMode,
  onChangeAppMode,
  onOpenManageSpaces,
  onOpenWalletTransfer,
  visibleFeatures,
  onToggleVisibleFeature,
  onOpenShareReport,
  lang = 'hi',
  onToggleLang,
  cloudRestoreAvailable = null,
  onSetCloudRestoreAvailable,
  syncBlockedEmpty = false,
  onSetSyncBlockedEmpty,
  onCancelQueuedAutoSync,
  onAcquireSyncLock,
  onReleaseSyncLock,
  onSyncStateChanged,
  milkTrackerEnabled = true,
  onToggleMilkTracker,
  onOpenStatement,
  onSyncNow,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => normalizeInitialTab(initialTab));
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);

  // Reset confirmation (no window.confirm)
  const [confirmResetStep, setConfirmResetStep] = useState(false);

  // Settings: PIN & Startup Lock
  const [appLockOnStart, setAppLockOnStart] = useState(() => LocalStorageDB.getAppLockEnabled());
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isTestingAi, setIsTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [selectedAiModel, setSelectedAiModel] = useState<string>(() => getPreferredGeminiModel());
  const [honestAiStatus, setHonestAiStatus] = useState<HonestAiStatusDisplay>(() =>
    getHonestAiStatusDisplay()
  );

  const [isExportingSource, setIsExportingSource] = useState(false);
  const [sourceExportMsg, setSourceExportMsg] = useState<string | null>(null);
  const [offlineVoicePackMsg, setOfflineVoicePackMsg] = useState<string | null>(null);
  const [offlineSupport, setOfflineSupport] = useState<OfflineSupportInfo | null>(null);
  const [showSkillPreview, setShowSkillPreview] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const refresh = () => {
      void checkOfflineSpeechSupport().then((info) => {
        if (active) setOfflineSupport(info);
      });
    };
    refresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const onOnline = () => {
      setOfflineVoicePackMsg(null);
      refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [isOpen]);
  const [skillPreviewText, setSkillPreviewText] = useState<string>('');

  // Hidden 7-Tap Provider & Endpoint Switcher Unlock + 10-minute auto-lock
  const [versionTapCount, setVersionTapCount] = useState(0);
  const [versionTapHint, setVersionTapHint] = useState<string | null>(null);
  const [overrideExpiresAt, setOverrideExpiresAt] = useState<number | null>(() => {
    const stored = getStoredUnlockExpiresAt();
    return stored && getRemainingUnlockMs(stored) > 0 ? stored : null;
  });
  const [overrideRemainingMs, setOverrideRemainingMs] = useState<number>(() => {
    const stored = getStoredUnlockExpiresAt();
    return getRemainingUnlockMs(stored);
  });

  const initialAiConfig = getHisabAiConfig();
  const [overrideProvider, setOverrideProvider] = useState<AiProviderId>(
    initialAiConfig.provider
  );
  const [overrideBaseUrl, setOverrideBaseUrl] = useState<string>(
    initialAiConfig.baseUrl
  );
  const [overrideModel, setOverrideModel] = useState<string>(
    initialAiConfig.model
  );
  const [overrideApiKey, setOverrideApiKey] = useState<string>(
    initialAiConfig.apiKey || ''
  );
  const [showOverrideApiKey, setShowOverrideApiKey] = useState<boolean>(false);
  const [isActivatingOverride, setIsActivatingOverride] = useState(false);
  const [overrideStatus, setOverrideStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);


  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const lockAndResetOverridePanel = () => {
    setOverrideExpiresAt(null);
    setOverrideRemainingMs(0);
    setStoredUnlockExpiresAt(null);
    setVersionTapCount(0);
    setVersionTapHint(null);
  };

  useEffect(() => {
    if (isOpen) {
      setActiveTab(normalizeInitialTab(initialTab));
      setConfirmResetStep(false);
      setPinMsg(null);
      setAiTestResult(null);
      setSourceExportMsg(null);
      const latestCfg = getHisabAiConfig();
      setSelectedAiModel(latestCfg.model || DEFAULT_GEMINI_MODEL);
      setOverrideProvider(latestCfg.provider);
      setOverrideBaseUrl(latestCfg.baseUrl);
      setOverrideModel(latestCfg.model);
      setOverrideApiKey(latestCfg.apiKey || '');
      setShowOverrideApiKey(false);
      setHonestAiStatus(getHonestAiStatusDisplay());
      setAppLockOnStart(LocalStorageDB.getAppLockEnabled());

      const storedExpiry = getStoredUnlockExpiresAt();
      const rem = getRemainingUnlockMs(storedExpiry);
      if (storedExpiry && rem > 0) {
        setOverrideExpiresAt(storedExpiry);
        setOverrideRemainingMs(rem);
      } else {
        setStoredUnlockExpiresAt(null);
        setOverrideExpiresAt(null);
        setOverrideRemainingMs(0);
        setVersionTapCount(0);
        setVersionTapHint(null);
      }

      void checkServerGeminiStatus().then(() => {
        setHonestAiStatus(getHonestAiStatusDisplay());
      });
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!overrideExpiresAt) {
      setOverrideRemainingMs(0);
      return;
    }

    const syncRemaining = () => {
      const rem = getRemainingUnlockMs(overrideExpiresAt, Date.now());
      if (rem <= 0) {
        lockAndResetOverridePanel();
      } else {
        setOverrideRemainingMs(rem);
      }
    };

    syncRemaining();
    const intervalId = setInterval(syncRemaining, 1000);
    const handleResumeCheck = () => {
      syncRemaining();
    };

    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('focus', handleResumeCheck);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleResumeCheck);
      window.removeEventListener('focus', handleResumeCheck);
    };
  }, [overrideExpiresAt]);

  if (!isOpen) return null;

  const handleDownloadSourceZip = async () => {
    setIsExportingSource(true);
    setSourceExportMsg(null);
    try {
      const res = await fetch('/api/developer/source-bundle');
      const data = await res.json();
      if (!res.ok || !data?.ok || !data.files) {
        throw new Error(data?.error || 'Could not fetch source bundle');
      }
      const zip = new JSZip();
      const fileEntries = Object.entries(data.files as Record<string, string>);
      for (const [relPath, content] of fileEntries) {
        zip.file(relPath, content);
      }
      if (data.binaryFiles && typeof data.binaryFiles === 'object') {
        for (const [relPath, b64] of Object.entries(
          data.binaryFiles as Record<string, string>
        )) {
          zip.file(relPath, b64, { base64: true });
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      await exportBackupFile(
        blob,
        'hisab-kitab-enterprise-source-and-skill.zip',
        'Hisab Kitab Source Code'
      );
      if (data.skillMd) {
        setSkillPreviewText(data.skillMd);
      }
      setSourceExportMsg(
        `✅ Exported hisab-kitab-enterprise-source-and-skill.zip (${fileEntries.length} source files + SKILL.md)`
      );
    } catch (err: unknown) {
      setSourceExportMsg(
        err instanceof Error ? `❌ ${err.message}` : '❌ Failed to export source code zip'
      );
    } finally {
      setIsExportingSource(false);
    }
  };

  const handleDownloadSkillMdOnly = async () => {
    setIsExportingSource(true);
    setSourceExportMsg(null);
    try {
      const res = await fetch('/api/developer/source-bundle');
      const data = await res.json();
      const mdContent = data?.skillMd || '';
      if (!mdContent) {
        throw new Error('SKILL.md not found on server');
      }
      setSkillPreviewText(mdContent);
      const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
      await exportBackupFile(blob, 'SKILL.md', 'Hisab Kitab SKILL.md');
      setSourceExportMsg('✅ Exported Developer SKILL.md & Troubleshooting Guide!');
    } catch (err: unknown) {
      setSourceExportMsg(
        err instanceof Error ? `❌ ${err.message}` : '❌ Failed to download SKILL.md'
      );
    } finally {
      setIsExportingSource(false);
    }
  };

  const handleToggleSkillPreview = async () => {
    if (!showSkillPreview && !skillPreviewText) {
      try {
        const res = await fetch('/api/developer/source-bundle');
        const data = await res.json();
        if (data?.skillMd) {
          setSkillPreviewText(data.skillMd);
        }
      } catch {
        // ignore
      }
    }
    setShowSkillPreview((v) => !v);
  };

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      const { blob, fileName, manifest } = await BackupArchiveManager.createFullBackupZip();
      const exported = await exportBackupFile(blob, fileName, 'Hisab Kitab .zip Backup');
      setImportStatus(
        exported.mode === 'native-share'
          ? `Ready to save/share ${fileName} (${(blob.size / 1024).toFixed(1)} KB, ${manifest.receiptsCount} receipts)`
          : `Created ${fileName} (${(blob.size / 1024).toFixed(1)} KB, ${manifest.receiptsCount} receipt photos archived)`
      );
    } catch (err) {
      console.error(err);
      setImportStatus('Failed to generate Zip archive');
    } finally {
      setIsZipping(false);
    }
  };

  const handleZipFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsZipping(true);
    try {
      const res = await BackupArchiveManager.restoreFromZip(file);
      setImportStatus(res.message);
      if (res.success) {
        onDataRestored();
      }
    } catch {
      setImportStatus('Error restoring from Zip archive.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleDownloadBak = async () => {
    try {
      const jsonStr = LocalStorageDB.generateBackupSnapshot();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const fileName = `hisab_kitab_backup_${Date.now()}.bak`;
      const exported = await exportBackupFile(blob, fileName, 'Hisab Kitab .bak Snapshot');
      setImportStatus(
        exported.mode === 'native-share'
          ? `Ready to save/share ${fileName}`
          : `Downloaded ${fileName}`
      );
    } catch {
      setImportStatus('Failed to export .bak snapshot');
    }
  };

  const handleBakFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const success = LocalStorageDB.restoreFromBackupSnapshot(content);
        if (success) {
          setImportStatus('Backup snapshot restored successfully!');
          onDataRestored();
        } else {
          setImportStatus('Invalid backup file structure.');
        }
      } catch {
        setImportStatus('Failed to read or parse backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadCsv = async () => {
    try {
      const csvStr = LocalStorageDB.exportTransactionsToCsv(activeWorkspaceId);
      const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
      const fileName = `hisab_kitab_export_${new Date().toISOString().split('T')[0]}.csv`;
      const exported = await exportBackupFile(blob, fileName, 'Hisab Kitab CSV Export');
      setImportStatus(
        exported.mode === 'native-share'
          ? `Ready to save/share ${fileName}`
          : `Exported ${fileName}`
      );
    } catch {
      setImportStatus('Failed to export CSV');
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const rows = parseCsvRows(text);
        if (rows.length === 0) {
          setImportStatus('CSV is empty or lacks headers.');
          return;
        }

        let importedCount = 0;
        const categories = LocalStorageDB.getCategories(activeWorkspaceId);
        const wallets = LocalStorageDB.getWallets(activeWorkspaceId);
        const members = LocalStorageDB.getMembers(activeWorkspaceId);

        const findWalletId = (name: string | undefined, fallbackId: string) => {
          const clean = (name || '').trim().toLowerCase();
          if (!clean) return fallbackId;
          const match = wallets.find(
            (w) => w.name.toLowerCase() === clean || w.name.toLowerCase().includes(clean)
          );
          return match?.id || fallbackId;
        };

        const findCategoryId = (name: string | undefined, txType: string) => {
          const clean = (name || '').trim().toLowerCase();
          if (clean) {
            const match = categories.find(
              (c) =>
                c.name.toLowerCase() === clean ||
                (c.hindiName && c.hindiName.toLowerCase() === clean) ||
                c.name.toLowerCase().includes(clean)
            );
            if (match) return match.id;
          }
          const wantedCatType =
            txType === 'INCOME'
              ? 'INCOME'
              : txType === 'UDHAAR_GIVEN' || txType === 'UDHAAR_TAKEN'
              ? 'UDHAAR'
              : 'EXPENSE';
          return (
            categories.find((c) => c.type === wantedCatType)?.id ||
            categories[0]?.id ||
            'c-groceries'
          );
        };

        const findMemberId = (name: string | undefined) => {
          const clean = (name || '').trim().toLowerCase();
          if (!clean) return undefined;
          return members.find((m) => m.name.toLowerCase() === clean)?.id;
        };

        const validTypes = ['INCOME', 'EXPENSE', 'TRANSFER', 'UDHAAR_GIVEN', 'UDHAAR_TAKEN'];

        rows.forEach((row, idx) => {
          const dateStr = row['date'] || '';
          const rawType = (row['type'] || 'EXPENSE').trim().toUpperCase();
          const txType = validTypes.includes(rawType) ? (rawType as Transaction['type']) : 'EXPENSE';
          const amt = parseFloat(String(row['amount'] || '').replace(/[₹,\s]/g, ''));
          if (isNaN(amt) || amt <= 0) return;

          const itemStr = (row['item'] || '').trim();
          const shopStr = (row['shop'] || '').trim();
          const vendorStr = (row['vendor'] || '').trim();
          const noteStr = (row['note'] || '').trim();
          const rateNum = parseFloat(String(row['rate'] || '').replace(/[₹,\s]/g, ''));

          let parsedQty: number | undefined;
          let parsedUnit: Transaction['unit'];
          const qtyUnitStr = (row['qty_unit'] || '').trim();
          if (qtyUnitStr) {
            const m = qtyUnitStr.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?$/);
            if (m) {
              const qVal = parseFloat(m[1]);
              if (!isNaN(qVal) && qVal > 0) parsedQty = qVal;
              const uRaw = (m[2] || '').toLowerCase();
              if (uRaw === 'kg' || uRaw === 'gm' || uRaw === 'ltr' || uRaw === 'ml' || uRaw === 'pcs' || uRaw === 'bag') {
                parsedUnit = uRaw;
              }
            }
          }

          const defaultWalletId = wallets[0]?.id || 'w-cash';
          const walletId = findWalletId(row['wallet'], defaultWalletId);

          let destinationWalletId: string | undefined;
          if (txType === 'TRANSFER') {
            const xferMatch = vendorStr.match(/(?:->|→)\s*(.+)$/);
            if (xferMatch && xferMatch[1]) {
              destinationWalletId = findWalletId(
                xferMatch[1].trim(),
                wallets.find((w) => w.id !== walletId)?.id || defaultWalletId
              );
            } else {
              destinationWalletId = wallets.find((w) => w.id !== walletId)?.id;
            }
          }

          const newTx: Transaction = {
            id: `tx-csv-${Date.now()}-${idx}`,
            workspaceId: activeWorkspaceId,
            amount: amt,
            type: txType,
            timestamp: new Date(dateStr).getTime() || Date.now(),
            walletId,
            destinationWalletId,
            categoryId: findCategoryId(row['category'], txType),
            paidByMemberId: findMemberId(row['paid by']),
            boughtForMemberId: findMemberId(row['bought for']),
            itemName: itemStr || undefined,
            quantity: parsedQty,
            unit: parsedUnit,
            rate: !isNaN(rateNum) && rateNum > 0 ? rateNum : undefined,
            shopName: shopStr || undefined,
            vendor: vendorStr || itemStr || shopStr || 'Imported Entry',
            note: noteStr || 'Imported from CSV',
            isVoiceLogged: false,
            isSmsParsed: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          LocalStorageDB.addTransactionWithBalance(newTx);
          importedCount++;
        });

        setImportStatus(
          importedCount > 0
            ? `Successfully migrated and imported ${importedCount} transactions from CSV!`
            : 'No valid transaction rows found in CSV.'
        );
        onDataRestored();
      } catch {
        setImportStatus('Error importing CSV file.');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmResetAll = () => {
    onResetAllToZero();
    setConfirmResetStep(false);
    setImportStatus('All wallets and transactions cleanly reset to ₹0.');
  };

  const handleToggleAppLockOnStart = () => {
    const next = !appLockOnStart;
    setAppLockOnStart(next);
    LocalStorageDB.setAppLockEnabled(next);
  };

  const handleChangePin = (e: React.FormEvent) => {
    e.preventDefault();
    const activePin = LocalStorageDB.getAppPin();
    if (currentPin !== activePin) {
      setPinMsg({ type: 'error', text: 'Current PIN does not match.' });
      return;
    }
    if (!/^\d{4}$/.test(newPin)) {
      setPinMsg({ type: 'error', text: 'New PIN must be 4 digits.' });
      return;
    }
    if (newPin !== confirmPin) {
      setPinMsg({ type: 'error', text: 'PIN confirmation does not match.' });
      return;
    }
    LocalStorageDB.setAppPin(newPin);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinMsg({ type: 'success', text: '4-Digit PIN updated successfully.' });
  };

  const isHi = lang === 'hi';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50/90">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              {activeTab === 'BACKUP' ? (
                <Cloud className="w-4 h-4" />
              ) : activeTab === 'DEVELOPER' ? (
                <Code2 className="w-4 h-4" />
              ) : (
                <Settings className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {activeTab === 'BACKUP'
                  ? isHi
                    ? 'बैकअप व डेटा सुरक्षा'
                    : 'Backup & Restore'
                  : activeTab === 'DEVELOPER'
                  ? isHi
                    ? 'एडवांस व डेवलपर टूल्स'
                    : 'Developer & Advanced'
                  : isHi
                  ? 'सामान्य सेटिंग्स व सुरक्षा'
                  : 'General Settings & Security'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {activeTab === 'BACKUP'
                  ? isHi
                    ? 'स्थानीय .zip / .bak बैकअप और CSV एक्सपोर्ट'
                    : 'Local .zip / .bak archives & CSV portability'
                  : activeTab === 'DEVELOPER'
                  ? isHi
                    ? 'AI जांच, सोर्स कोड, रीसेट और API सेटअप'
                    : 'AI model test, source zip, ledger reset & API override'
                  : isHi
                  ? 'मोड, भाषा, फीचर्स और PIN लॉक बदलें'
                  : 'App mode, language, features & PIN lock'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Tab Bar: General | Backup | Developer */}
        <div
          role="tablist"
          aria-label="Settings Sections"
          className="shrink-0 grid grid-cols-3 border-b border-slate-100 bg-slate-50/70 px-3 pt-2 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'GENERAL'}
            data-testid="settings-tab-general"
            onClick={() => setActiveTab('GENERAL')}
            className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'GENERAL'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isHi ? 'सामान्य (General)' : 'General'}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'BACKUP'}
            data-testid="settings-tab-backup"
            onClick={() => setActiveTab('BACKUP')}
            className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'BACKUP'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isHi ? 'बैकअप (Backup)' : 'Backup'}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'DEVELOPER'}
            data-testid="settings-tab-developer"
            onClick={() => setActiveTab('DEVELOPER')}
            className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'DEVELOPER'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isHi ? 'एडवांस (Dev)' : 'Developer'}</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 pb-5 pt-3.5 space-y-4">
          {importStatus && activeTab !== 'BACKUP' && (
            <div
              data-testid="backup-import-status"
              className="p-3 bg-emerald-600 text-white text-xs font-semibold rounded-lg text-center"
            >
              {importStatus}
            </div>
          )}

          {/* ===============================================================
              TAB 1: GENERAL (सामान्य)
              =============================================================== */}
          {activeTab === 'GENERAL' && (
            <div className="space-y-4" data-testid="settings-panel-general">
              {/* 1. Simple Mode vs Professional Mode Selector Cards */}
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {isHi ? 'ऐप मोड चुनें (App Experience Mode)' : 'App Mode (Simple vs Professional)'}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {isHi
                      ? 'दोनों मोड एक ही हिसाब और डेटा को शेयर करते हैं'
                      : 'Both modes read and write the exact same entries'}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                  <button
                    type="button"
                    data-testid="mode-select-simple"
                    onClick={() => onChangeAppMode('simple')}
                    className={`p-3 rounded-xl text-left border-2 transition-all cursor-pointer space-y-1 ${
                      appMode === 'simple'
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-black">
                      {isHi ? 'सरल मोड (Simple Mode)' : 'Simple Mode (सरल मोड)'}
                    </div>
                    <p
                      className={`text-[11px] leading-snug ${
                        appMode === 'simple' ? 'text-emerald-50' : 'text-slate-500'
                      }`}
                    >
                      {isHi
                        ? 'केवल कुल खर्च, 3-बॉक्स + सामान लिखें, बिल स्कैन और हिस्ट्री'
                        : 'Ultra-easy shop view: Total Spent, 3-field Add Item, Scan Bill & History'}
                    </p>
                  </button>

                  <button
                    type="button"
                    data-testid="mode-select-pro"
                    onClick={() => onChangeAppMode('pro')}
                    className={`p-3 rounded-xl text-left border-2 transition-all cursor-pointer space-y-1 ${
                      appMode === 'pro'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-black">
                      {isHi ? 'प्रोफेशनल मोड (Pro Mode)' : 'Professional Mode (प्रो मोड)'}
                    </div>
                    <p
                      className={`text-[11px] leading-snug ${
                        appMode === 'pro' ? 'text-slate-200' : 'text-slate-500'
                      }`}
                    >
                      {isHi
                        ? 'पूरा लेजर, आया-गया, उधार खाता, बजट, स्पेस और वॉलेट'
                        : 'Full ledger, Received & Balance, Udhaar, Budgets, Spaces & Wallets'}
                    </p>
                  </button>
                </div>
              </div>

              {/* 2. App Language Toggle (EN / हिंदी) */}
              {onToggleLang && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Languages className="w-4 h-4 text-emerald-700 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {isHi ? 'ऐप की भाषा (Language)' : 'App Language (ऐप भाषा)'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isHi ? 'English या हिंदी चुनें' : 'Switch between English & Hindi'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shrink-0">
                    <button
                      type="button"
                      data-testid="settings-lang-en"
                      onClick={() => {
                        if (lang !== 'en') onToggleLang();
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        lang === 'en'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      data-testid="settings-lang-hi"
                      onClick={() => {
                        if (lang !== 'hi') onToggleLang();
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        lang === 'hi'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      हिंदी
                    </button>
                  </div>
                </div>
              )}

              {/* 2b. Daily Milk Tracker Show/Hide Toggle (Works in both Simple & Pro Mode) */}
              {onToggleMilkTracker && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <span>🥛</span>
                      <span>
                        {isHi ? 'दूध का हिसाब (Milk Tracker)' : 'Milk Tracker (दूध का हिसाब)'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isHi
                        ? 'बंद करने पर होम से छिप जाएगा (डेटा सुरक्षित रहेगा)'
                        : 'Hide from Home anytime without deleting milk records'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={milkTrackerEnabled}
                    data-testid="settings-milk-tracker-toggle"
                    onClick={() => onToggleMilkTracker(!milkTrackerEnabled)}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      milkTrackerEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {milkTrackerEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              )}

              {/* 2b2. Account Statement Viewer & Hindi-Safe PDF */}
              {onOpenStatement && (
                <div
                  data-testid="settings-general-statement-card"
                  className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">
                        {isHi
                          ? 'खाता स्टेटमेंट (स्टेटमेंट देखें / PDF)'
                          : 'Account Statement (स्टेटमेंट देखें / PDF)'}
                      </div>
                      <div className="text-[11px] text-slate-600 leading-snug">
                        {isHi
                          ? 'महीने, साल या तारीख के हिसाब से स्टेटमेंट देखें और PDF डाउनलोड करें'
                          : 'View & download Monthly, Yearly or Custom PDF statements'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-general-open-statement-btn"
                    onClick={() => {
                      onClose();
                      onOpenStatement();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isHi ? 'खोलें' : 'Open'}
                  </button>
                </div>
              )}

              {/* 2c. Offline Hindi Voice Pack Status & Setup */}
              <div
                data-testid="settings-offline-voice-pack-row"
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-bold text-slate-900">
                      {isHi
                        ? '🎙️ ऑफलाइन हिंदी माइक पैक'
                        : '🎙️ Offline Hindi Voice Pack'}
                    </div>
                    {offlineSupport?.hiInstalled ? (
                      <div
                        data-testid="offline-pack-status-badge"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold"
                      >
                        {isHi ? '✅ Hindi (hi-IN) इंस्टॉल है' : '✅ Hindi (hi-IN) Installed'}
                      </div>
                    ) : offlineSupport?.enInstalled ? (
                      <div
                        data-testid="offline-pack-status-badge"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold"
                      >
                        {isHi
                          ? 'English ऑफलाइन तैयार · Hindi बाकी है'
                          : 'English Offline Ready · Hindi Not Installed'}
                      </div>
                    ) : (
                      <div
                        data-testid="offline-pack-status-badge"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 border border-slate-300 text-[10px] font-bold"
                      >
                        {isHi
                          ? 'ऑन-डिवाइस Hindi पैक उपलब्ध नहीं'
                          : 'Phone On-Device Hindi Unavailable'}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500">
                      {offlineSupport?.hiInstalled
                        ? isHi
                          ? 'बिना इंटरनेट बोलकर हिसाब लिखने के लिए तैयार।'
                          : 'Ready for offline voice entry without internet.'
                        : isHi
                        ? 'बिना इंटरनेट बोलकर हिसाब लिखने के लिए पैक जांचें या डाउनलोड करें।'
                        : 'Download once while online for true offline voice entry.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {offlineSupport?.hiInstalled ? (
                      <button
                        type="button"
                        data-testid="settings-offline-voice-settings-btn"
                        onClick={() => void openAndroidVoiceSettings()}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                      >
                        {isHi ? 'वॉइस सेटिंग' : 'Voice Settings'}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid="settings-offline-voice-download-btn"
                          onClick={() => {
                            void (async () => {
                              if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                                setOfflineVoicePackMsg(
                                  isHi
                                    ? 'पैक डाउनलोड करने के लिए पहले 1 मिनट के लिए इंटरनेट या Wi-Fi चालू करें, फिर यह बटन दबाएं।'
                                    : 'Turn on internet or Wi-Fi briefly, then tap Download again.'
                                );
                                return;
                              }
                              const res = await downloadOfflineVoiceModel('hi-IN');
                              if (res.ok) {
                                setOfflineVoicePackMsg(
                                  isHi
                                    ? 'हिंदी ऑफलाइन पैक डाउनलोड शुरू हो गया — पूरा होने पर नेट बंद करके आज़माएं।'
                                    : 'Hindi offline pack download started — try offline once complete.'
                                );
                                setTimeout(() => {
                                  void checkOfflineSpeechSupport().then((info) =>
                                    setOfflineSupport(info)
                                  );
                                }, 5000);
                              } else {
                                setOfflineVoicePackMsg(
                                  res.message ||
                                    (isHi
                                      ? 'डाउनलोड शुरू नहीं हो सका — सेटिंग से जोड़ें।'
                                      : 'Could not start download — open voice settings.')
                                );
                              }
                            })();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                        >
                          {offlineSupport?.enInstalled
                            ? isHi
                              ? 'हिंदी पैक डाउनलोड'
                              : 'Download Hindi Pack'
                            : isHi
                            ? 'डाउनलोड / सेटिंग'
                            : 'Download / Check Settings'}
                        </button>
                        <button
                          type="button"
                          data-testid="settings-offline-voice-settings-btn"
                          onClick={() => void openAndroidVoiceSettings()}
                          aria-label={isHi ? 'वॉइस सेटिंग खोलें' : 'Open Voice Settings'}
                          title={isHi ? 'सेटिंग खोलें' : 'Open Voice Settings'}
                          className="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          ⚙️
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {offlineVoicePackMsg && (
                  <p
                    data-testid="settings-offline-voice-msg"
                    className="text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded-lg px-2.5 py-1.5 leading-snug"
                  >
                    {offlineVoicePackMsg}
                  </p>
                )}
              </div>

              {/* 3. Feature Visibility Toggles (Cleanly for Pro Mode) */}
              {visibleFeatures && onToggleVisibleFeature && (
                <div
                  data-testid="settings-feature-toggles"
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {isHi
                          ? 'प्रो होम स्क्रीन फीचर (Feature Visibility)'
                          : 'Pro Mode Feature Visibility'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {appMode === 'simple'
                          ? isHi
                            ? 'सरल मोड में अतिरिक्त फीचर स्वतः छिपे रहते हैं'
                            : 'Extra modules stay hidden in Simple Mode (switch to Pro to customize)'
                          : isHi
                          ? 'जरूरत के हिसाब से विकल्प चालू या बंद करें'
                          : 'Keep Home clean or enable extra ledger tools'}
                      </div>
                    </div>
                    {appMode === 'pro' && onOpenShareReport && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenShareReport();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800 whitespace-nowrap cursor-pointer"
                      >
                        📊 {isHi ? 'रिपोर्ट' : 'Summary'}
                      </button>
                    )}
                  </div>

                  {appMode === 'pro' && (
                    <div className="space-y-1.5 pt-1">
                      {VISIBLE_FEATURE_ITEMS.map((item) => {
                        const isEnabled = visibleFeatures[item.key];
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => onToggleVisibleFeature(item.key)}
                            data-testid={`settings-feature-toggle-${item.key}`}
                            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                <span>{item.emoji}</span>
                                <span className="truncate">
                                  {isHi ? item.labelHi : item.labelEn}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                isEnabled
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {isEnabled ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 4. App Lock (PIN / Biometric) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">App Security Lock</div>
                      <div className="text-[11px] text-slate-500">
                        Lock immediately with Fingerprint / Face / 4-digit PIN
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Lock App Now
                  </button>
                </div>

                <div className="h-px bg-slate-200" />

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-emerald-600" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Biometric / PIN Lock on Startup
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Require fingerprint or 4-digit PIN when opening the app
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleAppLockOnStart}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      appLockOnStart
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {appLockOnStart ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="h-px bg-slate-200" />

                <form onSubmit={handleChangePin} className="space-y-2.5">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Change 4-Digit Security PIN</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Current PIN"
                      className="px-2 py-2 text-[11px] text-center rounded-lg border border-slate-300 bg-white text-slate-900"
                      required
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="New PIN"
                      className="px-2 py-2 text-[11px] text-center rounded-lg border border-slate-300 bg-white text-slate-900"
                      required
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Confirm PIN"
                      className="px-2 py-2 text-[11px] text-center rounded-lg border border-slate-300 bg-white text-slate-900"
                      required
                    />
                  </div>
                  {pinMsg && (
                    <p
                      className={`text-[11px] font-medium px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
                        pinMsg.type === 'success'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {pinMsg.type === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      <span>{pinMsg.text}</span>
                    </p>
                  )}
                  <button
                    type="submit"
                    className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Update 4-Digit PIN
                  </button>
                </form>
              </div>

              {/* 5. Bank SMS Auto-Parser & Pro Space/Wallet Management */}
              {appMode === 'pro' && (
                <>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-blue-600" />
                      <div>
                        <div className="text-xs font-bold text-slate-800">Bank SMS Auto-Parser</div>
                        <div className="text-[11px] text-slate-500">
                          Parse Indian Bank &amp; UPI alerts locally
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSmsParser(!smsParserEnabled)}
                      className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        smsParserEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {smsParserEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {(onOpenManageSpaces || onOpenWalletTransfer) && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="text-xs font-bold text-slate-800">
                        Custom Khata (Spaces) &amp; Wallet Management
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {onOpenManageSpaces && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenManageSpaces();
                            }}
                            className="py-2 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-800 cursor-pointer"
                          >
                            📒 Manage Spaces
                          </button>
                        )}
                        {onOpenWalletTransfer && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenWalletTransfer();
                            }}
                            className="py-2 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-800 cursor-pointer"
                          >
                            👛 Manage Wallets
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ===============================================================
              TAB 2: BACKUP (बैकअप)
              =============================================================== */}
          {activeTab === 'BACKUP' && (
            <div className="space-y-4" data-testid="settings-panel-backup">
              {/* Login-Free Personal Google Drive Bridge Auto-Backup & Restore Card */}
              <DriveBridgeBackupCard
                lang={lang}
                isSyncingExternal={syncStatus.isSyncing}
                cloudRestoreAvailable={cloudRestoreAvailable}
                onSetCloudRestoreAvailable={(info) => onSetCloudRestoreAvailable?.(info)}
                syncBlockedEmpty={syncBlockedEmpty}
                onSetSyncBlockedEmpty={onSetSyncBlockedEmpty}
                onCancelQueuedAutoSync={onCancelQueuedAutoSync}
                onAcquireSyncLock={onAcquireSyncLock}
                onReleaseSyncLock={onReleaseSyncLock}
                onDataRestored={onDataRestored}
                onSyncStateChanged={() => onSyncStateChanged?.()}
                onSyncNow={onSyncNow}
              />

              {/* Account Statement Card inside Backup Tab */}
              {onOpenStatement && (
                <div
                  data-testid="settings-backup-statement-card"
                  className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">
                        {isHi
                          ? 'खाता स्टेटमेंट (स्टेटमेंट देखें / PDF)'
                          : 'Account Statement (स्टेटमेंट देखें / PDF)'}
                      </div>
                      <div className="text-[11px] text-slate-600 leading-snug">
                        {isHi
                          ? 'महीने, साल या तारीख के हिसाब से स्टेटमेंट देखें और PDF डाउनलोड करें'
                          : 'View & download Monthly, Yearly or Custom PDF statements'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-backup-open-statement-btn"
                    onClick={() => {
                      onClose();
                      onOpenStatement();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isHi ? 'खोलें' : 'Open'}
                  </button>
                </div>
              )}

              {importStatus && (
                <div
                  data-testid="backup-import-status"
                  className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900"
                >
                  {importStatus}
                </div>
              )}

              {/* Backup & Portability Options (.zip, .bak, CSV) */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  onClick={handleDownloadZip}
                  disabled={isZipping}
                  className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/50 hover:bg-emerald-100/60 text-left transition-colors flex flex-col gap-1 col-span-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-emerald-800">
                      <Archive className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs font-bold">Download Full .zip Backup</span>
                    </div>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                      DB + Receipts
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Creates portable .zip with database.json + receipt images
                  </span>
                </button>

                <label className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/30 hover:bg-emerald-100/40 text-left transition-colors flex flex-col gap-1 col-span-2 cursor-pointer">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-emerald-800">
                      <FolderArchive className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs font-bold">Restore from .zip Archive</span>
                    </div>
                    <span className="text-[10px] text-slate-400">Select Zip</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Upload backup .zip to restore transactions and receipts
                  </span>
                  <input
                    ref={zipInputRef}
                    type="file"
                    accept=".zip"
                    onChange={handleZipFileUpload}
                    className="hidden"
                  />
                </label>

                <button
                  onClick={handleDownloadBak}
                  className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  <span className="text-xs font-bold text-slate-800">Download .bak</span>
                  <span className="text-[11px] text-slate-400">Local DB snapshot</span>
                </button>

                <label className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1 cursor-pointer">
                  <Upload className="w-4 h-4 text-slate-600" />
                  <span className="text-xs font-bold text-slate-800">Restore .bak</span>
                  <span className="text-[11px] text-slate-400">Upload and restore snapshot</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".bak,.json"
                    onChange={handleBakFileUpload}
                    className="hidden"
                  />
                </label>

                <button
                  onClick={handleDownloadCsv}
                  className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-800">Export CSV</span>
                  <span className="text-[11px] text-slate-400">Open in Excel or Sheets</span>
                </button>

                <label className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1 cursor-pointer">
                  <Upload className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-800">Import CSV</span>
                  <span className="text-[11px] text-slate-400">Migrate old records</span>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ===============================================================
              TAB 3: DEVELOPER (एडवांस)
              =============================================================== */}
          {activeTab === 'DEVELOPER' && (
            <div className="space-y-4" data-testid="settings-panel-developer">
              {/* 1. AI Model & Connection Test Card */}
              <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-700 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Gemini AI Vision &amp; Smart Assistant
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Hybrid AI router (AI Studio Server on Web + Standalone Android APK fallback)
                      </div>
                    </div>
                  </div>
                  {honestAiStatus.connected ? (
                    <span
                      data-testid="ai-honest-status-badge"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-black shrink-0"
                    >
                      <span>{honestAiStatus.badgeText}</span>
                    </span>
                  ) : (
                    <span
                      data-testid="ai-honest-status-badge"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold max-w-full break-words"
                    >
                      <span>{honestAiStatus.badgeText}</span>
                    </span>
                  )}
                </div>

                {aiTestResult && (
                  <div
                    className={`p-2.5 rounded-lg text-xs font-bold border break-words ${
                      aiTestResult.ok
                        ? 'bg-emerald-100/80 text-emerald-900 border-emerald-300'
                        : 'bg-rose-100/80 text-rose-900 border-rose-300'
                    }`}
                  >
                    {aiTestResult.message}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      AI Model (मॉडल चुनें)
                    </label>
                    <input
                      type="text"
                      list="gemini-model-options"
                      value={selectedAiModel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedAiModel(val);
                        setOverrideModel(val);
                        setPreferredGeminiModel(val);
                        setHonestAiStatus(getHonestAiStatusDisplay());
                      }}
                      placeholder="gemini-4-hydrogen"
                      aria-label="AI Model"
                      className="w-full px-2.5 py-2 text-xs font-mono font-bold rounded-lg border border-teal-300 bg-white text-slate-900"
                    />
                    <datalist id="gemini-model-options">
                      {GEMINI_MODEL_OPTIONS.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>

                  <div className="flex flex-col justify-end">
                    <button
                      type="button"
                      disabled={isTestingAi}
                      onClick={async () => {
                        setIsTestingAi(true);
                        setAiTestResult(null);
                        const current = getHisabAiConfig();
                        const nextModel = normalizeAiModel(
                          current.provider,
                          selectedAiModel || current.model
                        );
                        const res = await testDirectAiConnection(
                          { ...current, model: nextModel },
                          LocalStorageDB.getLanguage()
                        );
                        setSelectedAiModel(res.modelUsed || nextModel);
                        setOverrideModel(res.modelUsed || nextModel);
                        setHonestAiStatus(getHonestAiStatusDisplay());
                        setAiTestResult(res);
                        setIsTestingAi(false);
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {isTestingAi ? 'Testing...' : 'Test AI Connection (जांचें)'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Google Enterprise Source Code & Developer SKILL.md Download Card (Strictly Developer Tab) */}
              <div
                data-testid="developer-source-zip-card"
                className="p-4 rounded-xl bg-indigo-50/80 border border-indigo-200 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <FolderArchive className="w-4 h-4 text-indigo-700 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Google Enterprise Source Code &amp; Developer SKILL.md
                      </div>
                      <div className="text-[11px] text-slate-600">
                        पूरा सोर्स कोड (.zip) और डेवलपर गाइड (क्या-क्या एरर आए और क्या करें)
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-300 text-[10px] font-black">
                    Enterprise Ready
                  </span>
                </div>

                {sourceExportMsg && (
                  <div className="p-2.5 rounded-lg bg-white border border-indigo-200 text-indigo-950 text-xs font-bold">
                    {sourceExportMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isExportingSource}
                    onClick={handleDownloadSourceZip}
                    className="py-2.5 px-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isExportingSource
                        ? 'Bundling Source...'
                        : '📦 Download Full Source (.zip)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isExportingSource}
                    onClick={handleDownloadSkillMdOnly}
                    className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                    <span>📄 Download SKILL.md Guide</span>
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleToggleSkillPreview}
                    className="text-[11px] font-bold text-indigo-800 hover:underline cursor-pointer"
                  >
                    {showSkillPreview
                      ? '▲ Hide Developer SKILL.md & Error Guide'
                      : '▼ View Developer SKILL.md & Error Guide (यहाँ पढ़ें)'}
                  </button>
                </div>

                {showSkillPreview && skillPreviewText && (
                  <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap border border-slate-800">
                    {skillPreviewText}
                  </pre>
                )}
              </div>

              {/* 3. Reset ₹0 Ledger (Strictly Developer Tab) */}
              <div
                data-testid="developer-reset-ledger-card"
                className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>Reset ₹0 Ledger &amp; Cached Balances</span>
                </div>
                <p className="text-xs text-rose-800/80">
                  Wipes all local transactions, recurring reminders, and sets every wallet and balance cleanly back to <strong>₹0</strong>.
                </p>

                {!confirmResetStep ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetStep(true)}
                    className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset All Data to ₹0</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleConfirmResetAll}
                      className="flex-1 py-2 px-3 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                    >
                      Confirm Wipe to ₹0
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetStep(false)}
                      className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {/* 4. Hidden 7-Tap Provider & Endpoint Switcher Panel (10-Min Auto-Lock) */}
              {overrideExpiresAt !== null && overrideRemainingMs > 0 && (() => {
                const visionInfo = detectProviderVisionSupport(
                  overrideProvider,
                  overrideModel
                );
                const preset = PROVIDER_PRESETS[overrideProvider];
                return (
                  <div
                    data-testid="hidden-api-override-panel"
                    className="p-4 rounded-xl bg-slate-900 text-slate-100 border-2 border-teal-500/70 shadow-lg space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-700/80 pb-2.5">
                      <div className="flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-teal-400 shrink-0" />
                        <div>
                          <div className="text-xs font-black text-white">
                            Hybrid API Switcher Panel
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {honestAiStatus.connected
                              ? honestAiStatus.badgeText
                              : 'Switch provider, Base URL & Model'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span
                          data-testid="override-countdown-timer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-mono font-black text-teal-300"
                        >
                          <Clock className="w-3 h-3" />
                          <span>{formatCountdownMmSs(overrideRemainingMs)}</span>
                        </span>
                        <button
                          type="button"
                          onClick={lockAndResetOverridePanel}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          Lock Now
                        </button>
                      </div>
                    </div>

                    {/* Provider Tabs */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['gemini', 'openrouter', 'custom'] as AiProviderId[]).map(
                        (prov) => (
                          <button
                            key={prov}
                            type="button"
                            onClick={() => {
                              setOverrideProvider(prov);
                              setOverrideBaseUrl(PROVIDER_PRESETS[prov].baseUrl);
                              setOverrideModel(
                                prov === 'gemini' && isNativeAndroidApp()
                                  ? DEFAULT_APK_GEMINI_MODEL
                                  : PROVIDER_PRESETS[prov].defaultModel
                              );
                              setOverrideStatus(null);
                            }}
                            className={`py-2 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer text-center ${
                              overrideProvider === prov
                                ? 'bg-teal-500 text-slate-950 border-teal-400'
                                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                            }`}
                          >
                            {PROVIDER_PRESETS[prov].label}
                          </button>
                        )
                      )}
                    </div>

                    {/* Vision vs Text/Chat Capability Badge */}
                    <div
                      className={`px-3 py-2 rounded-lg border text-[11px] flex items-start gap-2 ${
                        visionInfo.supportsVision
                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                          : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-black">
                          Capability: {visionInfo.badgeText}
                        </div>
                        <div className="text-[10px] opacity-90">
                          {visionInfo.description}
                        </div>
                      </div>
                    </div>

                    {/* Base URL, Model & Masked API Key (Always visible across all 3 provider tabs) */}
                    <div className="space-y-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">
                          Base URL
                        </label>
                        <input
                          type="text"
                          value={overrideBaseUrl}
                          onChange={(e) => setOverrideBaseUrl(e.target.value)}
                          placeholder={
                            overrideProvider === 'custom'
                              ? 'https://your-endpoint.example.com/v1'
                              : preset.baseUrl
                          }
                          aria-label="Override Base URL"
                          className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-700 bg-slate-800 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">
                          Model
                        </label>
                        <input
                          type="text"
                          value={overrideModel}
                          onChange={(e) => setOverrideModel(e.target.value)}
                          placeholder={
                            overrideProvider === 'custom'
                              ? 'model-id'
                              : overrideProvider === 'gemini' && isNativeAndroidApp()
                              ? DEFAULT_APK_GEMINI_MODEL
                              : preset.defaultModel
                          }
                          aria-label="Override Model ID"
                          className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-700 bg-slate-800 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">
                          API Key
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type={showOverrideApiKey ? 'text' : 'password'}
                            value={overrideApiKey}
                            onChange={(e) => setOverrideApiKey(e.target.value)}
                            placeholder={
                              overrideProvider === 'gemini'
                                ? 'AIza... or AQ.... (saved locally for direct API)'
                                : overrideProvider === 'openrouter'
                                ? 'sk-or-v1-...'
                                : 'API Key'
                            }
                            aria-label="Override API Key"
                            data-testid="override-api-key-input"
                            className="w-full pl-2.5 pr-10 py-2 text-xs font-mono rounded-lg border border-slate-700 bg-slate-800 text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowOverrideApiKey((prev) => !prev)}
                            aria-label={showOverrideApiKey ? 'Hide API Key' : 'Show API Key'}
                            data-testid="toggle-override-api-key-visibility"
                            className="absolute right-2 px-1 py-0.5 text-sm leading-none text-slate-300 hover:text-white cursor-pointer"
                            title={showOverrideApiKey ? 'Hide API Key' : 'Show API Key'}
                          >
                            {showOverrideApiKey ? '🙈' : '👁️'}
                          </button>
                        </div>
                      </div>

                      <p className="text-[10px] text-slate-400">
                        {preset.helperNote}
                      </p>
                    </div>

                    {overrideStatus && (
                      <div
                        data-testid="override-status-banner"
                        className={`p-2.5 rounded-lg text-xs font-bold border break-words ${
                          overrideStatus.ok
                            ? 'bg-emerald-950/70 border-emerald-500 text-emerald-200'
                            : 'bg-rose-950/70 border-rose-500 text-rose-200'
                        }`}
                      >
                        {overrideStatus.message}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isActivatingOverride}
                        onClick={async () => {
                          setOverrideStatus(null);
                          setAiTestResult(null);
                          setImportStatus(null);

                          const cleanKey = sanitizeApiKey(overrideApiKey);
                          if (cleanKey.length > 0 && !isAcceptableApiKey(cleanKey)) {
                            setOverrideStatus({
                              ok: false,
                              message:
                                'API Key must be longer than 10 characters (supports AQ., AIza, sk-or-).',
                            });
                            return;
                          }

                          setIsActivatingOverride(true);

                          const saved = saveHisabAiConfig({
                            provider: overrideProvider,
                            baseUrl: overrideBaseUrl,
                            model: overrideModel,
                            apiKey: cleanKey,
                          });
                          setOverrideModel(saved.model);
                          setOverrideBaseUrl(saved.baseUrl);
                          setOverrideApiKey(saved.apiKey || '');
                          setSelectedAiModel(saved.model || DEFAULT_GEMINI_MODEL);

                          const testRes = await testDirectAiConnection(
                            saved,
                            LocalStorageDB.getLanguage()
                          );

                          setHonestAiStatus(getHonestAiStatusDisplay());
                          setOverrideStatus({
                            ok: testRes.ok,
                            message: testRes.message,
                          });
                          setIsActivatingOverride(false);
                        }}
                        className="flex-1 py-2.5 px-3 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 text-xs font-black transition-colors cursor-pointer"
                      >
                        {isActivatingOverride
                          ? 'Testing API...'
                          : 'Save & Test API'}
                      </button>

                      <button
                        type="button"
                        data-testid="reset-api-default-btn"
                        onClick={() => {
                          const def = resetHisabAiToDefault();
                          setOverrideProvider(def.provider);
                          setOverrideBaseUrl(def.baseUrl);
                          setOverrideModel(def.model);
                          setOverrideApiKey(def.apiKey || '');
                          setSelectedAiModel(def.model);
                          setHonestAiStatus(getHonestAiStatusDisplay());
                          setOverrideStatus({
                            ok: true,
                            message: `Restored built-in default (${def.model}).`,
                          });
                        }}
                        className="px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Reset to Default
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* 5. App Version Label (7-Tap Secret Unlock Trigger - Strictly Developer Tab) */}
              <div className="pt-2 text-center space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    if (overrideExpiresAt && getRemainingUnlockMs(overrideExpiresAt) > 0) {
                      return;
                    }
                    const outcome = handleVersionTap(versionTapCount, Date.now());
                    setVersionTapCount(outcome.nextTapCount);
                    setVersionTapHint(outcome.hint);
                    if (outcome.unlocked && outcome.expiresAt) {
                      setOverrideExpiresAt(outcome.expiresAt);
                      setOverrideRemainingMs(
                        getRemainingUnlockMs(outcome.expiresAt, Date.now())
                      );
                      setStoredUnlockExpiresAt(outcome.expiresAt);
                      setOverrideStatus(null);
                    }
                  }}
                  aria-label="App Android Version"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer select-none"
                >
                  <span>App Version 1.0.0 (Android)</span>
                </button>
                {versionTapHint && (
                  <p className="text-[11px] font-medium text-teal-700">
                    {versionTapHint}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
