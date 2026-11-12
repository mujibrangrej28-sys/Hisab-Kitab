import React, { useState } from 'react';
import {
  X,
  ArrowRightLeft,
  Plus,
  Landmark,
  CreditCard,
  Banknote,
  Smartphone,
  CheckCircle2,
} from 'lucide-react';
import { Wallet, Transaction } from '../types';
import { formatIndianCurrency } from '../utils/formatters';

interface WalletTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  activeWorkspaceId: string;
  onSaveTransfer: (sourceWalletId: string, destWalletId: string, amount: number, note?: string) => void;
  onAddWallet: (wallet: Wallet) => void;
}

export const WalletTransferModal: React.FC<WalletTransferModalProps> = ({
  isOpen,
  onClose,
  wallets,
  activeWorkspaceId,
  onSaveTransfer,
  onAddWallet,
}) => {
  const [activeTab, setActiveTab] = useState<'TRANSFER' | 'NEW_WALLET'>('TRANSFER');

  // Transfer states
  const [sourceWalletId, setSourceWalletId] = useState(wallets[0]?.id || '');
  const [destWalletId, setDestWalletId] = useState(wallets[1]?.id || wallets[0]?.id || '');
  const [transferAmount, setTransferAmount] = useState<number | ''>('');
  const [transferNote, setTransferNote] = useState('');

  // New Wallet states
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletType, setNewWalletType] = useState<Wallet['type']>('BANK_ACCOUNT');
  const [newWalletInitialBalance, setNewWalletInitialBalance] = useState<number | ''>(0);
  const [accountLast4, setAccountLast4] = useState('');

  if (!isOpen) return null;

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = typeof transferAmount === 'number' ? transferAmount : parseFloat(transferAmount);
    if (!amt || amt <= 0 || sourceWalletId === destWalletId) return;

    onSaveTransfer(sourceWalletId, destWalletId, amt, transferNote);
    onClose();
  };

  const handleCreateWallet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWalletName.trim()) return;

    const newWallet: Wallet = {
      id: `w-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      name: newWalletName.trim(),
      type: newWalletType,
      initialBalance: typeof newWalletInitialBalance === 'number' ? newWalletInitialBalance : 0,
      accountNumberLast4: accountLast4.trim() || undefined,
      colorHex: '#2563EB',
      iconName: 'Landmark',
      isExcludedFromTotal: false,
      isArchived: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onAddWallet(newWallet);
    setNewWalletName('');
    setAccountLast4('');
    setNewWalletInitialBalance(0);
    setActiveTab('TRANSFER');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Wallet Management</h3>
              <p className="text-xs text-slate-500">
                Transfer liquidity or configure multiple accounts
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

        {/* Tab switcher */}
        <div className="flex border-b border-slate-100 bg-slate-50/50 px-6 pt-2">
          <button
            onClick={() => setActiveTab('TRANSFER')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'TRANSFER'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Inter-Wallet Transfer
          </button>
          <button
            onClick={() => setActiveTab('NEW_WALLET')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'NEW_WALLET'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Add New Wallet
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          {activeTab === 'TRANSFER' ? (
            <form onSubmit={handleTransferSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  From Wallet (Deduct Source)
                </label>
                <select
                  value={sourceWalletId}
                  onChange={(e) => setSourceWalletId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatIndianCurrency(w.initialBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  To Wallet (Credit Destination)
                </label>
                <select
                  value={destWalletId}
                  onChange={(e) => setDestWalletId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  {wallets
                    .filter((w) => w.id !== sourceWalletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatIndianCurrency(w.initialBalance)})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Transfer Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  value={transferAmount}
                  onChange={(e) =>
                    setTransferAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                  }
                  placeholder="₹ 0.00"
                  className="w-full px-3 py-2 text-base font-bold font-mono rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Note (e.g. ATM Cash Withdrawal)
                </label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="ATM withdrawal, GPay top-up, etc."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
                >
                  Complete Transfer
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleCreateWallet} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Wallet / Bank Name *
                </label>
                <input
                  type="text"
                  required
                  value={newWalletName}
                  onChange={(e) => setNewWalletName(e.target.value)}
                  placeholder="e.g. ICICI Bank, Axis Savings, Cash"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Wallet Type
                  </label>
                  <select
                    value={newWalletType}
                    onChange={(e) => setNewWalletType(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="BANK_ACCOUNT">Bank Account</option>
                    <option value="CASH">Cash / Rokda</option>
                    <option value="CREDIT_CARD">Credit Card</option>
                    <option value="UPI">UPI / Digital Wallet</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Last 4 Digits
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={accountLast4}
                    onChange={(e) => setAccountLast4(e.target.value)}
                    placeholder="e.g. 5678"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Balance (₹)
                </label>
                <input
                  type="number"
                  value={newWalletInitialBalance}
                  onChange={(e) =>
                    setNewWalletInitialBalance(
                      e.target.value === '' ? '' : parseFloat(e.target.value)
                    )
                  }
                  placeholder="₹ 0.00"
                  className="w-full px-3 py-2 text-xs font-bold font-mono rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
                >
                  Save New Wallet
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
