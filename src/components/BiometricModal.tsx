import React, { useState } from 'react';
import { Fingerprint, ShieldCheck, KeyRound, Lock, Unlock } from 'lucide-react';

interface BiometricModalProps {
  isOpen: boolean;
  onUnlock: () => void;
}

export const BiometricModal: React.FC<BiometricModalProps> = ({ isOpen, onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  if (!isOpen) return null;

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Default demo PIN is 1234
    if (pin === '1234' || pin === '0000') {
      onUnlock();
    } else {
      setError(true);
      setTimeout(() => setError(false), 2000);
    }
  };

  const handleSimulateBiometric = () => {
    // Instant biometrics simulation
    onUnlock();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
      <div className="bg-white rounded-3xl w-full max-w-sm p-6 text-center shadow-2xl border border-slate-200 space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-sm">
          <Lock className="w-8 h-8" />
        </div>

        <div>
          <h3 className="text-lg font-bold text-slate-900">Hisab Kitab Locked</h3>
          <p className="text-xs text-slate-500 mt-1">
            Protected by On-Device Biometric & Privacy Guard
          </p>
        </div>

        {/* 1-Tap Biometric button */}
        <button
          onClick={handleSimulateBiometric}
          className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-95"
        >
          <Fingerprint className="w-5 h-5" />
          <span>Use Fingerprint / Face Unlock</span>
        </button>

        <div className="flex items-center gap-2 my-2">
          <div className="h-px bg-slate-200 flex-1" />
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">or enter pin</span>
          <div className="h-px bg-slate-200 flex-1" />
        </div>

        {/* PIN fallback */}
        <form onSubmit={handlePinSubmit} className="space-y-3">
          <input
            type="password"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter 4-digit PIN (default 1234)"
            className="w-full text-center tracking-widest text-lg font-mono py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
          {error && (
            <p className="text-xs text-rose-600 font-medium">Incorrect PIN. Try 1234 or touch fingerprint.</p>
          )}
          <button
            type="submit"
            className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
          >
            Unlock with PIN
          </button>
        </form>
      </div>
    </div>
  );
};
