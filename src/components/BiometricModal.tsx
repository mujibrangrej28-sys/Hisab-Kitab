import React, { useState, useEffect } from 'react';
import { Fingerprint, KeyRound, Lock, CheckCircle2 } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { NativeBiometric } from 'capacitor-native-biometric';
import { LocalStorageDB } from '../db/storage';

interface BiometricModalProps {
  isOpen: boolean;
  onUnlock: () => void;
}

export const BiometricModal: React.FC<BiometricModalProps> = ({ isOpen, onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifyingBio, setIsVerifyingBio] = useState(false);

  // Change 4-Digit PIN flow
  const [showChangePin, setShowChangePin] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinChangeMsg, setPinChangeMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Lock screen guard: block Escape key, hardware Android Back button, and browser back while locked
  useEffect(() => {
    if (!isOpen) return;

    setPin('');
    setError(null);
    setPinChangeMsg(null);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);

    // Prevent web back-button navigation while locked
    window.history.pushState(null, '', window.location.href);
    const handlePopState = () => {
      window.history.pushState(null, '', window.location.href);
    };
    window.addEventListener('popstate', handlePopState);

    // Block Android hardware back button via @capacitor/app
    let backListenerHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('backButton', () => {
        // Intentionally do nothing so back button cannot dismiss the lock screen
      })
        .then((handle) => {
          backListenerHandle = handle;
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('popstate', handlePopState);
      backListenerHandle?.remove().catch(() => {});
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const storedPin = LocalStorageDB.getAppPin();

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin === storedPin) {
      setPin('');
      setError(null);
      onUnlock();
    } else {
      setError(`Incorrect PIN. Enter your 4-digit PIN${storedPin === '1234' ? ' (default: 1234)' : ''}.`);
      setTimeout(() => setError(null), 3000);
    }
  };

  const handleNativeBiometric = async () => {
    setError(null);
    setIsVerifyingBio(true);

    try {
      if (Capacitor.isNativePlatform()) {
        const availability = await NativeBiometric.isAvailable({ useFallback: true });
        if (!availability.isAvailable) {
          setError('Biometric hardware is not available or enrolled on this device. Please use your 4-digit PIN.');
          setIsVerifyingBio(false);
          return;
        }

        await NativeBiometric.verifyIdentity({
          reason: 'Unlock Hisab Kitab Family Ledger',
          title: 'Hisab Kitab Security',
          subtitle: 'Verify fingerprint or face to unlock',
          description: 'Your family financial data is protected locally.',
          useFallback: true,
          maxAttempts: 3,
        });

        setIsVerifyingBio(false);
        onUnlock();
        return;
      }

      // Desktop / Web Browser fallback when not running inside Capacitor Android APK
      setIsVerifyingBio(false);
      onUnlock();
    } catch (err: any) {
      setIsVerifyingBio(false);
      const msg = err?.message || 'Biometric authentication cancelled or failed.';
      setError(`${msg} You can unlock using your 4-digit PIN.`);
    }
  };

  const handleChangePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const activePin = LocalStorageDB.getAppPin();

    if (currentPinInput !== activePin) {
      setPinChangeMsg({ type: 'error', text: 'Current PIN is incorrect.' });
      return;
    }
    if (!/^\d{4}$/.test(newPinInput)) {
      setPinChangeMsg({ type: 'error', text: 'New PIN must be exactly 4 digits.' });
      return;
    }
    if (newPinInput !== confirmPinInput) {
      setPinChangeMsg({ type: 'error', text: 'New PIN and confirmation do not match.' });
      return;
    }

    LocalStorageDB.setAppPin(newPinInput);
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setPinChangeMsg({ type: 'success', text: '4-Digit PIN updated! Use your new PIN to unlock.' });
    setTimeout(() => {
      setShowChangePin(false);
      setPinChangeMsg(null);
    }, 1500);
  };

  return (
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/95 backdrop-blur-lg p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Hisab Kitab Security Lock Screen"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="bg-white rounded-3xl w-full max-w-sm p-6 text-center shadow-2xl border border-slate-200 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-sm">
          <Lock className="w-8 h-8" />
        </div>

        <div>
          <h3 className="text-lg font-bold text-slate-900">Hisab Kitab Locked</h3>
          <p className="text-xs text-slate-500 mt-1">
            Protected by On-Device Biometric &amp; Privacy Guard
          </p>
        </div>

        {/* 1-Tap Native Biometric button */}
        <button
          type="button"
          onClick={handleNativeBiometric}
          disabled={isVerifyingBio}
          className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-95"
        >
          <Fingerprint className="w-5 h-5" />
          <span>
            {isVerifyingBio ? 'Waiting for Biometric...' : 'Use Fingerprint / Face Unlock'}
          </span>
        </button>

        <div className="flex items-center gap-2 my-1">
          <div className="h-px bg-slate-200 flex-1" />
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">or enter pin</span>
          <div className="h-px bg-slate-200 flex-1" />
        </div>

        {/* PIN fallback */}
        {!showChangePin ? (
          <form onSubmit={handlePinSubmit} className="space-y-3">
            <div>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Enter 4-digit PIN"
                className="w-full text-center tracking-widest placeholder:tracking-normal placeholder:text-sm text-lg font-mono py-2.5 px-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
              />
              {storedPin === '1234' && (
                <p className="text-[11px] text-slate-400 mt-1">Default PIN: 1234</p>
              )}
            </div>

            {error && (
              <p className="text-xs text-rose-600 font-medium bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-colors"
            >
              Unlock with PIN
            </button>

            <button
              type="button"
              onClick={() => {
                setShowChangePin(true);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 pt-1"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Change 4-Digit PIN</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleChangePinSubmit} className="space-y-2.5 text-left bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                <span>Change 4-Digit PIN</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowChangePin(false);
                  setPinChangeMsg(null);
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
              >
                Back
              </button>
            </div>

            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={currentPinInput}
              onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Current 4-digit PIN"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
              required
            />
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="New 4-digit PIN"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
              required
            />
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={confirmPinInput}
              onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Confirm new 4-digit PIN"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
              required
            />

            {pinChangeMsg && (
              <p
                className={`text-[11px] font-medium px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
                  pinChangeMsg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {pinChangeMsg.type === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{pinChangeMsg.text}</span>
              </p>
            )}

            <button
              type="submit"
              className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors"
            >
              Save New PIN
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
