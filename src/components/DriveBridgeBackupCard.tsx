import React, { useState, useEffect } from 'react';
import {
  Cloud,
  RefreshCw,
  Download,
  AlertTriangle,
  CheckCircle2,
  WifiOff,
  Settings2,
} from 'lucide-react';
import { Language } from '../types';
import {
  type CloudRestoreAvailable,
  getDriveBridgeConfig,
  saveDriveBridgeConfig,
  isValidBridgeUrl,
  getAutoBackupEnabled,
  setAutoBackupEnabled,
  getLastCloudBackupAt,
  getLastSyncError,
  isDriveDirty,
  getLocalEntryCount,
  checkDriveStatus,
  uploadToDrive,
  restoreFromDrive,
} from '../utils/driveBridgeBackup';

interface DriveBridgeBackupCardProps {
  lang: Language;
  isSyncingExternal?: boolean;
  cloudRestoreAvailable: CloudRestoreAvailable | null;
  onSetCloudRestoreAvailable: (info: CloudRestoreAvailable | null) => void;
  onDataRestored: () => void;
  onSyncStateChanged: () => void;
}

function formatBackupTimestamp(isoOrNull: string | null | undefined, lang: Language): string {
  if (!isoOrNull) return lang === 'hi' ? 'अभी तक नहीं' : 'Not yet';
  const d = new Date(isoOrNull);
  if (isNaN(d.getTime())) return isoOrNull;
  return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DriveBridgeBackupCard: React.FC<DriveBridgeBackupCardProps> = ({
  lang,
  isSyncingExternal = false,
  cloudRestoreAvailable,
  onSetCloudRestoreAvailable,
  onDataRestored,
  onSyncStateChanged,
}) => {
  const isHi = lang === 'hi';

  const [config, setConfig] = useState(() => getDriveBridgeConfig());
  const [urlInput, setUrlInput] = useState<string>(() => getDriveBridgeConfig().url);
  const [pinInput, setPinInput] = useState<string>(() => getDriveBridgeConfig().pin);
  const [showPin, setShowPin] = useState(false);
  const [isEditingConnection, setIsEditingConnection] = useState<boolean>(
    () => !getDriveBridgeConfig().isConfigured
  );

  const [autoBackup, setAutoBackup] = useState<boolean>(() => getAutoBackupEnabled());
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastCloudBackupAt());
  const [lastError, setLastError] = useState<string | null>(() => getLastSyncError());
  const [dirty, setDirty] = useState<boolean>(() => isDriveDirty());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [isTesting, setIsTesting] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [confirmOverwriteLocal, setConfirmOverwriteLocal] = useState(false);
  const [confirmOverwriteCloud, setConfirmOverwriteCloud] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const refreshLocalMeta = () => {
    const latestCfg = getDriveBridgeConfig();
    setConfig(latestCfg);
    setAutoBackup(getAutoBackupEnabled());
    setLastBackupAt(getLastCloudBackupAt());
    setLastError(getLastSyncError());
    setDirty(isDriveDirty());
  };

  useEffect(() => {
    refreshLocalMeta();
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleDirty = () => setDirty(true);
    const handleSyncUpdated = () => refreshLocalMeta();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('hisab:local-data-dirty', handleDirty);
    window.addEventListener('hisab:drive-sync-updated', handleSyncUpdated);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('hisab:local-data-dirty', handleDirty);
      window.removeEventListener('hisab:drive-sync-updated', handleSyncUpdated);
    };
  }, []);

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNotice(null);

    const cleanUrl = urlInput.trim();
    const cleanPin = pinInput.trim();

    if (!isValidBridgeUrl(cleanUrl)) {
      setStatusNotice({
        type: 'error',
        text: isHi
          ? 'कृपया सही HTTPS Google Apps Script URL डालें (https://script.google.com/macros/s/.../exec)'
          : 'Please enter a valid HTTPS Google Apps Script URL (https://script.google.com/macros/s/.../exec)',
      });
      return;
    }

    if (!cleanPin) {
      setStatusNotice({
        type: 'error',
        text: isHi ? 'कृपया अपना Secret PIN डालें।' : 'Please enter your Secret PIN.',
      });
      return;
    }

    setIsTesting(true);
    const res = await checkDriveStatus(cleanUrl, cleanPin);
    setIsTesting(false);

    if (!res.ok) {
      setStatusNotice({
        type: 'error',
        text: res.error || (isHi ? 'कनेक्शन विफल रहा।' : 'Connection failed.'),
      });
      return;
    }

    const updated = saveDriveBridgeConfig(cleanUrl, cleanPin);
    setConfig(updated);
    setUrlInput(updated.url);
    setPinInput(updated.pin);
    setIsEditingConnection(false);
    setAutoBackup(getAutoBackupEnabled());
    onSyncStateChanged();

    const localCount = getLocalEntryCount();
    const cloudCount = res.entryCount || 0;
    if (res.exists && cloudCount > 0 && localCount < cloudCount) {
      onSetCloudRestoreAvailable({ entryCount: cloudCount, updatedAt: res.updatedAt });
      setStatusNotice({
        type: 'info',
        text: isHi
          ? `कनेक्शन सफल! Google Drive में ${cloudCount} एंट्री मिलीं — ऑटो-अपलोड सुरक्षित रूप से रोका गया है।`
          : `Connected! Found ${cloudCount} entries on Google Drive — auto-upload is paused until you choose Restore or Skip.`,
      });
    } else if (res.exists) {
      setStatusNotice({
        type: 'success',
        text: isHi
          ? `कनेक्शन सफल! Drive बैकअप उपलब्ध है (${cloudCount} एंट्री)।`
          : `Connected! Cloud backup found (${cloudCount} entries).`,
      });
    } else {
      setStatusNotice({
        type: 'success',
        text: isHi
          ? 'कनेक्शन सफल! अभी Drive में कोई बैकअप नहीं है — "Back Up Now" दबाएं।'
          : 'Connected! No backup file exists on Drive yet — tap "Back Up Now".',
      });
    }
  };

  const handleToggleAutoBackup = () => {
    const next = !autoBackup;
    setAutoBackup(next);
    setAutoBackupEnabled(next);
    onSyncStateChanged();
  };

  const performManualBackup = async (forceOverwriteCloud = false) => {
    if (!config.isConfigured) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatusNotice({
        type: 'info',
        text: isHi
          ? 'इंटरनेट बंद है — डेटा सुरक्षित है और नेट आने पर अपने आप अपलोड होगा।'
          : 'You are offline — changes stay safe locally and will upload when internet returns.',
      });
      return;
    }

    if (cloudRestoreAvailable && !forceOverwriteCloud) {
      setConfirmOverwriteCloud(true);
      return;
    }

    setConfirmOverwriteCloud(false);
    setIsBackingUp(true);
    setStatusNotice(null);
    const localCount = getLocalEntryCount();
    const res = await uploadToDrive(config.url, config.pin, localCount === 0 && forceOverwriteCloud);
    setIsBackingUp(false);
    refreshLocalMeta();

    if (res.ok) {
      if (forceOverwriteCloud) {
        onSetCloudRestoreAvailable(null);
      }
      onSyncStateChanged();
      setStatusNotice({
        type: 'success',
        text: isHi
          ? `Google Drive में बैकअप सुरक्षित हो गया (${res.entryCount ?? localCount} एंट्री)।`
          : `Backup saved safely to Google Drive (${res.entryCount ?? localCount} entries).`,
      });
    } else {
      onSyncStateChanged();
      setStatusNotice({
        type: 'error',
        text: res.error || (isHi ? 'बैकअप अपलोड विफल रहा।' : 'Backup upload failed.'),
      });
    }
  };

  const executeRestore = async () => {
    if (!config.isConfigured) return;
    setConfirmOverwriteLocal(false);
    setIsRestoring(true);
    setStatusNotice(null);

    const res = await restoreFromDrive(config.url, config.pin);
    setIsRestoring(false);
    refreshLocalMeta();

    if (res.ok) {
      onSetCloudRestoreAvailable(null);
      onDataRestored();
      onSyncStateChanged();
      setStatusNotice({
        type: 'success',
        text: isHi
          ? `Google Drive से ${res.entryCount ?? 0} एंट्री सफलतापूर्वक रिस्टोर हो गईं!`
          : `Restored ${res.entryCount ?? 0} entries from Google Drive!`,
      });
    } else {
      setStatusNotice({
        type: 'error',
        text: res.error || (isHi ? 'रिस्टोर विफल रहा।' : 'Restore failed.'),
      });
    }
  };

  const handleRestoreClick = () => {
    if (getLocalEntryCount() > 0) {
      setConfirmOverwriteLocal(true);
    } else {
      void executeRestore();
    }
  };

  const busy = isBackingUp || isRestoring || isSyncingExternal;

  // Determine exact status pill
  let statusPillLabel = 'Local Storage Only';
  let statusPillClass = 'text-slate-700 bg-slate-200';
  if (cloudRestoreAvailable) {
    statusPillLabel = 'Sync Paused — Cloud Backup Found';
    statusPillClass = 'text-rose-800 bg-rose-100 border border-rose-300';
  } else if (!config.isConfigured) {
    statusPillLabel = 'Local Storage Only';
    statusPillClass = 'text-slate-700 bg-slate-200';
  } else if (!isOnline && dirty) {
    statusPillLabel = 'Pending Sync — Waiting for Internet';
    statusPillClass = 'text-amber-800 bg-amber-100 border border-amber-300';
  } else {
    statusPillLabel = 'Drive Auto-Backup Active';
    statusPillClass = 'text-emerald-800 bg-emerald-100 border border-emerald-200';
  }

  return (
    <div
      data-testid="drive-bridge-backup-card"
      className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
    >
      {/* Header Row + Status Pill */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <Cloud className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{isHi ? 'Google Drive ऑटो-बैकअप' : 'Google Drive Auto-Backup'}</span>
        </div>

        <span
          data-testid="backup-sync-status-badge"
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap ${statusPillClass}`}
        >
          {statusPillLabel}
        </span>
      </div>

      {/* 1-Tap Restore Conflict Banner (Fresh Install Overwrite Protection) */}
      {cloudRestoreAvailable && (
        <div
          data-testid="drive-restore-conflict-banner"
          className="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-300 space-y-2.5"
        >
          <p className="text-xs font-bold text-amber-950 leading-relaxed">
            Google Drive में {cloudRestoreAvailable.entryCount} एंट्री का बैकअप मिला (
            {formatBackupTimestamp(cloudRestoreAvailable.updatedAt, lang)}) — क्या रिस्टोर करना है?
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              data-testid="drive-conflict-restore-btn"
              onClick={() => void executeRestore()}
              disabled={isRestoring}
              className="flex-1 min-w-[120px] py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black cursor-pointer"
            >
              {isRestoring ? 'Restoring...' : 'Restore Now'}
            </button>
            <button
              type="button"
              data-testid="drive-conflict-skip-btn"
              onClick={() => {
                onSetCloudRestoreAvailable(null);
                setConfirmOverwriteCloud(false);
                setStatusNotice({
                  type: 'info',
                  text: isHi
                    ? 'लोकल डेटा रखा गया। अब आगे के बदलाव Google Drive में ऑटो-बैकअप होंगे।'
                    : 'Kept local data. Auto-backup is now resumed for future edits.',
                });
              }}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Skip (Keep Local)
            </button>
          </div>
        </div>
      )}

      {/* Setup Summary Row (When Configured & Collapsed) */}
      {config.isConfigured && !isEditingConnection && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200">
          <div className="min-w-0">
            <span
              data-testid="drive-connection-source-badge"
              className={`inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-md ${
                config.usingBuildSecrets
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-slate-100 text-slate-800 border border-slate-200'
              }`}
            >
              {config.usingBuildSecrets ? 'Connected via Build Config' : 'Custom Connection'}
            </span>
          </div>
          <button
            type="button"
            data-testid="drive-edit-connection-btn"
            onClick={() => {
              setUrlInput(config.url);
              setPinInput(config.pin);
              setIsEditingConnection(true);
              setStatusNotice(null);
            }}
            className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Settings2 className="w-3 h-3" />
            <span>Edit Connection</span>
          </button>
        </div>
      )}

      {/* Setup Inputs Form (When Unconfigured or Editing) */}
      {isEditingConnection && (
        <form
          onSubmit={handleSaveAndTest}
          data-testid="drive-bridge-setup-form"
          className="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5"
        >
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {isHi
              ? 'लॉगिन की जरूरत नहीं — अपना Personal Google Drive Apps Script URL और Secret PIN डालकर सुरक्षित ऑटो-बैकअप चालू करें।'
              : 'No login needed — paste your Personal Google Drive Apps Script URL and Secret PIN for automatic backup & 1-tap restore.'}
          </p>

          <div>
            <label
              htmlFor="drive-bridge-url-input"
              className="block text-[11px] font-bold text-slate-700 mb-1"
            >
              Google Drive Script URL
            </label>
            <input
              id="drive-bridge-url-input"
              type="url"
              data-testid="drive-bridge-url-input"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              autoComplete="off"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="drive-bridge-pin-input"
              className="block text-[11px] font-bold text-slate-700 mb-1"
            >
              Secret PIN
            </label>
            <div className="relative flex items-center">
              <input
                id="drive-bridge-pin-input"
                type={showPin ? 'text' : 'password'}
                data-testid="drive-bridge-pin-input"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter your secret PIN"
                autoComplete="off"
                className="w-full pl-3 pr-10 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
              <button
                type="button"
                data-testid="drive-bridge-pin-toggle"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'Hide Secret PIN' : 'Show Secret PIN'}
                className="absolute right-2 px-1 py-0.5 text-sm leading-none text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showPin ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="submit"
              data-testid="drive-save-test-btn"
              disabled={isTesting}
              className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isTesting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{isTesting ? 'Testing Connection...' : 'Save & Test Connection'}</span>
            </button>
            {config.isConfigured && (
              <button
                type="button"
                onClick={() => setIsEditingConnection(false)}
                className="px-3 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {/* Connected Controls */}
      {config.isConfigured && (
        <div className="space-y-2.5">
          {/* Last Cloud Backup & Offline/Error Indicator */}
          <div className="space-y-1 px-0.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              {!isOnline && dirty ? (
                <span
                  data-testid="drive-pending-status"
                  className="inline-flex items-center gap-1.5 font-semibold text-amber-800"
                >
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Pending Sync — Waiting for Internet</span>
                </span>
              ) : (
                <span className="text-slate-600">
                  Last Cloud Backup:{' '}
                  <strong
                    data-testid="drive-last-backup-time"
                    className="text-slate-900 font-semibold"
                  >
                    {formatBackupTimestamp(lastBackupAt, lang)}
                  </strong>
                </span>
              )}
              {dirty && isOnline && !cloudRestoreAvailable && (
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                  {isHi ? 'अपलोड बाकी' : 'Unsynced'}
                </span>
              )}
            </div>

            {lastError && (
              <p
                data-testid="drive-last-error"
                className="text-[11px] font-semibold text-rose-700 break-words"
              >
                {lastError}
              </p>
            )}
          </div>

          {/* Auto-Backup Toggle */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200">
            <span className="text-xs font-bold text-slate-800">
              Auto-Backup When Online (नेट आने पर ऑटो बैकअप)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoBackup}
              data-testid="drive-autobackup-toggle"
              onClick={handleToggleAutoBackup}
              className={`px-3 py-1 rounded-full text-[11px] font-black transition-colors cursor-pointer shrink-0 ${
                autoBackup ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {autoBackup ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Back Up Now & Restore from Drive */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="drive-backup-now-btn"
              onClick={() => void performManualBackup(false)}
              disabled={busy}
              className="py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isBackingUp || isSyncingExternal ? 'animate-spin' : ''}`} />
              <span className="truncate">
                {isBackingUp || isSyncingExternal ? 'Backing Up...' : 'Back Up Now'}
              </span>
            </button>

            <button
              type="button"
              data-testid="drive-restore-btn"
              onClick={handleRestoreClick}
              disabled={busy}
              className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 border border-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
              <span className="truncate">
                {isRestoring ? 'Restoring...' : 'Restore from Drive'}
              </span>
            </button>
          </div>

          {/* Confirmation Dialog Before Overwriting Non-Empty Local Data */}
          {confirmOverwriteLocal && (
            <div
              data-testid="drive-confirm-restore-local"
              className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2"
            >
              <p className="text-xs font-bold text-amber-950 leading-relaxed">
                {isHi
                  ? 'Google Drive से रिस्टोर करने पर अभी का लोकल डेटा बदल जाएगा। क्या जारी रखें?'
                  : 'Restoring from Google Drive will replace your current local data. Continue?'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="drive-confirm-restore-yes"
                  onClick={() => void executeRestore()}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer"
                >
                  Yes, Restore
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOverwriteLocal(false)}
                  className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Confirmation Dialog Before Overwriting Cloud Backup While Paused */}
          {confirmOverwriteCloud && (
            <div
              data-testid="drive-confirm-overwrite-cloud"
              className="p-3 rounded-xl bg-rose-50 border border-rose-300 space-y-2"
            >
              <p className="text-xs font-bold text-rose-950 leading-relaxed">
                {isHi
                  ? `Google Drive में पहले से ${cloudRestoreAvailable?.entryCount ?? 0} एंट्री हैं। क्या आप वाकई लोकल डेटा से उसे Overwrite करना चाहते हैं?`
                  : `Google Drive already has ${cloudRestoreAvailable?.entryCount ?? 0} entries. Are you sure you want to overwrite it with local data?`}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="drive-confirm-overwrite-cloud-yes"
                  onClick={() => void performManualBackup(true)}
                  className="flex-1 py-2 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer"
                >
                  Overwrite Cloud
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOverwriteCloud(false)}
                  className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Status Notice */}
      {statusNotice && (
        <div
          data-testid="drive-status-notice"
          className={`p-2.5 rounded-lg text-xs font-semibold border flex items-start gap-2 ${
            statusNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusNotice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          {statusNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : statusNotice.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <Cloud className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed break-words">{statusNotice.text}</span>
        </div>
      )}
    </div>
  );
};
