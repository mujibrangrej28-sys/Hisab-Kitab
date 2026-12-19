import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import { LocalStorageDB } from '../db/storage';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  const isHi = LocalStorageDB.getLanguage() === 'hi';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator-banner"
      className="fixed bottom-20 left-3 right-16 z-40 max-w-[calc(100vw-5.5rem)] w-fit flex items-center gap-2 rounded-lg bg-amber-500/95 px-3 py-1.5 text-[11px] font-semibold text-slate-950 shadow-lg backdrop-blur-sm border border-amber-300"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">
        {isHi
          ? 'ऑफलाइन मोड · डेटा फोन में सुरक्षित है'
          : 'Offline Mode · Local storage active'}
      </span>
    </div>
  );
};
