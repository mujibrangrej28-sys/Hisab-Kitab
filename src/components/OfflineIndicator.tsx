import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../utils/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 z-40 flex items-center gap-2 rounded-lg bg-amber-500/95 px-3 py-1.5 text-xs font-medium text-slate-950 shadow-xl backdrop-blur-sm border border-amber-300 animate-bounce"
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode · Cached local SQLite DB in use</span>
    </div>
  );
};
