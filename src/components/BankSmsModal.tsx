import React, { useState } from 'react';
import {
  X,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { Wallet, Category, Transaction } from '../types';
import { parseBankSms } from '../utils/nlpParser';
import { formatIndianCurrency } from '../utils/formatters';

interface BankSmsModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  categories: Category[];
  activeWorkspaceId: string;
  smsParserEnabled: boolean;
  onToggleSmsParser: (enabled: boolean) => void;
  onSaveTransaction: (tx: Transaction) => void;
}

const SAMPLE_BANK_SMS = [
  {
    bank: 'SBI Bank UPI',
    sms: 'Dear SBI User, your A/C ending 4821 debited by Rs 450.00 on 12-Nov-26 via UPI transfer to RELIANCE RETAIL Ref 62391283. Bal: Rs 68,000.00',
  },
  {
    bank: 'HDFC Credit Card',
    sms: 'HDFC Bank: Rs 1,250.00 spent on Card xx9012 at STARBUCKS on 11-NOV-26. Avl bal Rs 34,200.00',
  },
  {
    bank: 'ICICI Bank Salary Credit',
    sms: 'Dear Customer, your ICICI Bank Acct XX1234 has been credited with INR 75,000.00 on 01-Nov-26 by NEFT-TECH CORP. Info: Salary Nov 2026',
  },
  {
    bank: 'PhonePe / Paytm Merchant',
    sms: 'Paid Rs 120.00 to Sharma Chai Point via PhonePe on 12-Nov-26 09:30 AM. UTR: 4892183921.',
  },
];

export const BankSmsModal: React.FC<BankSmsModalProps> = ({
  isOpen,
  onClose,
  wallets,
  categories,
  activeWorkspaceId,
  smsParserEnabled,
  onToggleSmsParser,
  onSaveTransaction,
}) => {
  const [smsInput, setSmsInput] = useState(SAMPLE_BANK_SMS[0].sms);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const parsed = parseBankSms(smsInput);

  const handleLogSmsTransaction = () => {
    if (!parsed.amount) return;

    // Find matching wallet
    const matchedWallet =
      wallets.find(
        (w) =>
          (parsed.bankName && w.name.toLowerCase().includes(parsed.bankName.toLowerCase())) ||
          (parsed.accountLast4 && w.accountNumberLast4 === parsed.accountLast4)
      ) || wallets[0];

    // Find matching category
    const matchedCategory =
      categories.find((c) =>
        parsed.category ? c.name.toLowerCase().includes(parsed.category.toLowerCase()) : false
      ) || categories[0];

    const newTx: Transaction = {
      id: `tx-sms-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: parsed.amount,
      type: parsed.type,
      timestamp: Date.now(),
      walletId: matchedWallet?.id || 'w-cash',
      categoryId: matchedCategory?.id || 'c-groceries',
      vendor: parsed.vendor || undefined,
      note: `Auto-parsed from SMS: ${parsed.bankName || 'Bank'}`,
      isVoiceLogged: false,
      isSmsParsed: true,
      rawSmsBody: smsInput,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onSaveTransaction(newTx);
    setSuccessNotice(`Successfully logged ${formatIndianCurrency(parsed.amount)} to your ledger!`);
    setTimeout(() => {
      setSuccessNotice(null);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Indian Bank & UPI SMS Parser
              </h3>
              <p className="text-xs text-slate-500">
                100% On-device Regex engine. No internet transmission.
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
        <div className="p-6 space-y-4">
          {/* Setting Toggle: Mandatory Requirement */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <span className="text-xs font-semibold text-slate-900 block">
                Bank SMS Auto-Parsing Engine
              </span>
              <span className="text-[11px] text-slate-500 block">
                Parse local transactional SMS without reading personal messages
              </span>
            </div>
            <button
              onClick={() => onToggleSmsParser(!smsParserEnabled)}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              {smsParserEnabled ? (
                <span className="flex items-center gap-1 text-emerald-600 font-bold">
                  <ToggleRight className="w-6 h-6 text-emerald-600" /> ON
                </span>
              ) : (
                <span className="flex items-center gap-1 text-slate-400 font-bold">
                  <ToggleLeft className="w-6 h-6 text-slate-400" /> OFF
                </span>
              )}
            </button>
          </div>

          {!smsParserEnabled ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              Bank SMS Parser is currently toggled <strong>OFF</strong> in settings. Toggle it ON
              above to test or enable automatic SMS recognition.
            </div>
          ) : (
            <>
              {/* Presets */}
              <div>
                <span className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Test with Sample Indian Bank SMS:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {SAMPLE_BANK_SMS.map((sample, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSmsInput(sample.sms)}
                      className={`text-left p-2 rounded-lg border text-xs transition-colors ${
                        smsInput === sample.sms
                          ? 'border-blue-500 bg-blue-50/50 text-blue-900 font-medium'
                          : 'border-slate-200 hover:border-slate-300 text-slate-600 bg-white'
                      }`}
                    >
                      {sample.bank}
                    </button>
                  ))}
                </div>
              </div>

              {/* SMS Text Area */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Or Paste Bank / UPI SMS Body:
                </label>
                <textarea
                  rows={3}
                  value={smsInput}
                  onChange={(e) => setSmsInput(e.target.value)}
                  placeholder="Paste SMS received from bank..."
                  className="w-full p-2.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-slate-800"
                />
              </div>

              {/* Extracted Entity Preview Card */}
              {parsed.isBankSms && parsed.amount ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Valid Bank SMS Detected
                    </span>
                    <span className="text-xs font-bold font-mono text-emerald-900 tabular-nums">
                      {formatIndianCurrency(parsed.amount)} ({parsed.type})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/60">
                    <div>
                      <span className="text-slate-500">Bank / Channel:</span>{' '}
                      <strong>{parsed.bankName || 'Detected Bank'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Account Ending:</span>{' '}
                      <strong>{parsed.accountLast4 || 'Card / UPI'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Vendor / Payee:</span>{' '}
                      <strong>{parsed.vendor || 'Merchant'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Category:</span>{' '}
                      <strong>{parsed.category || 'Expense'}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-slate-100 text-slate-500 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  <span>Could not detect transactional figures. Check SMS format.</span>
                </div>
              )}

              {successNotice && (
                <div className="p-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg text-center">
                  {successNotice}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!parsed.amount}
                  onClick={handleLogSmsTransaction}
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Log to Ledger</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
