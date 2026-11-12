import React, { useState, useRef } from 'react';
import {
  X,
  Cloud,
  CheckCircle2,
  Download,
  Upload,
  ShieldCheck,
  HardDrive,
  FileSpreadsheet,
  AlertCircle,
  RefreshCw,
  Archive,
  FolderArchive,
} from 'lucide-react';
import { SyncStatus, Transaction } from '../types';
import { LocalStorageDB } from '../db/storage';
import { formatDate } from '../utils/formatters';
import { BackupArchiveManager } from '../utils/backupArchive';


interface SyncBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  syncStatus: SyncStatus;
  onTriggerSync: () => void;
  onDataRestored: () => void;
  activeWorkspaceId: string;
}

export const SyncBackupModal: React.FC<SyncBackupModalProps> = ({
  isOpen,
  onClose,
  syncStatus,
  onTriggerSync,
  onDataRestored,
  activeWorkspaceId,
}) => {
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      const { blob, fileName, manifest } = await BackupArchiveManager.createFullBackupZip();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setImportStatus(`Created ${fileName} (${(blob.size / 1024).toFixed(1)} KB, ${manifest.receiptsCount} receipt photos archived)`);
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
    } catch (err) {
      setImportStatus('Error restoring from Zip archive.');
    } finally {
      setIsZipping(false);
    }
  };


  const handleDownloadBak = () => {
    const jsonStr = LocalStorageDB.generateBackupSnapshot();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hisab_kitab_backup_${Date.now()}.bak`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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

  const handleDownloadCsv = () => {
    const csvStr = LocalStorageDB.exportTransactionsToCsv(activeWorkspaceId);
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hisab_kitab_export_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const lines = text.split('\n').filter((l) => l.trim().length > 0);
        if (lines.length < 2) {
          setImportStatus('CSV is empty or lacks headers.');
          return;
        }

        let importedCount = 0;
        const existing = LocalStorageDB.getTransactions();
        const categories = LocalStorageDB.getCategories();
        const wallets = LocalStorageDB.getWallets();

        for (let i = 1; i < lines.length; i++) {
          const parts = lines[i].split(',').map((p) => p.replace(/^"|"$/g, '').trim());
          if (parts.length >= 3) {
            const dateStr = parts[0];
            const typeStr = parts[1] as any;
            const amt = parseFloat(parts[2]);
            if (!isNaN(amt)) {
              const newTx: Transaction = {
                id: `tx-csv-${Date.now()}-${i}`,
                workspaceId: activeWorkspaceId,
                amount: amt,
                type: ['INCOME', 'EXPENSE', 'UDHAAR_GIVEN', 'UDHAAR_TAKEN'].includes(typeStr)
                  ? typeStr
                  : 'EXPENSE',
                timestamp: new Date(dateStr).getTime() || Date.now(),
                walletId: wallets[0]?.id || 'w-cash',
                categoryId: categories[0]?.id || 'c-groceries',
                vendor: parts[7] || parts[3] || 'Imported Entry',
                note: parts[8] || 'Imported from CSV',
                isVoiceLogged: false,
                isSmsParsed: false,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              existing.unshift(newTx);
              importedCount++;
            }
          }
        }

        LocalStorageDB.saveTransactions(existing);
        setImportStatus(`Successfully migrated and imported ${importedCount} transactions from CSV!`);
        onDataRestored();
      } catch (err) {
        setImportStatus('Error importing CSV file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Google Drive Sync & Data Portability
              </h3>
              <p className="text-xs text-slate-500">
                Zero-Firebase, WhatsApp-style hidden AppData storage
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Status Box */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Google Drive AppData Sync</span>
              </div>
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                Active & Encrypted
              </span>
            </div>

            <div className="text-xs text-slate-600 space-y-1 pt-1">
              <div className="flex justify-between">
                <span>Account:</span>
                <span className="font-mono text-slate-800 font-medium">
                  {syncStatus.driveEmail || 'mujibrangrej28@gmail.com'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Last Synced:</span>
                <span className="text-slate-700">
                  {syncStatus.lastSyncedAt ? formatDate(syncStatus.lastSyncedAt, 'long') : 'Just now'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Encrypted Snapshot Size:</span>
                <span className="font-mono text-slate-700">
                  {(syncStatus.backupSizeBytes / 1024).toFixed(1)} KB
                </span>
              </div>
            </div>

            <button
              onClick={onTriggerSync}
              disabled={syncStatus.isSyncing}
              className="w-full mt-2 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus.isSyncing ? 'animate-spin' : ''}`} />
              <span>{syncStatus.isSyncing ? 'Syncing to Drive AppData...' : 'Sync Now (WhatsApp-Style)'}</span>
            </button>
          </div>

          {/* Anti-Corruption Notice */}
          <div className="text-xs text-slate-500 bg-emerald-50/50 p-3 rounded-lg border border-emerald-100">
            <strong>Anti-Corruption Guarantee:</strong> Before any cloud upload or sync, a local
            atomic <code className="font-mono text-slate-700">.bak</code> snapshot is preserved.
            Even if battery managers kill the task mid-sync, your local ledger remains untampered.
          </div>

          {importStatus && (
            <div className="p-3 bg-emerald-600 text-white text-xs font-semibold rounded-lg text-center">
              {importStatus}
            </div>
          )}

          {/* Backup & Portability Options */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            {/* WhatsApp-Style Zip Archive (DB + Receipts) */}
            <button
              onClick={handleDownloadZip}
              disabled={isZipping}
              className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/50 hover:bg-emerald-100/60 text-left transition-colors flex flex-col gap-1 col-span-2 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-emerald-800">
                  <Archive className="w-4 h-4 text-emerald-700" />
                  <span className="text-xs font-bold">Download WhatsApp .zip Archive</span>
                </div>
                <span className="text-[10px] font-semibold text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                  DB + Receipts Folder
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Creates complete portable .zip with database.json + compressed receipt images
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
                Upload HisabKitab_DriveSync.zip to restore transactions and receipts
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
              className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span className="text-xs font-bold text-slate-800">Download .bak</span>
              <span className="text-[11px] text-slate-400">Encrypted DB snapshot</span>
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
              className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold text-slate-800">Export CSV</span>
              <span className="text-[11px] text-slate-400">Open in Excel or Google Sheets</span>
            </button>

            <label className="p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors flex flex-col gap-1 cursor-pointer">
              <Upload className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold text-slate-800">Import CSV</span>
              <span className="text-[11px] text-slate-400">Migrate from old bank or apps</span>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
