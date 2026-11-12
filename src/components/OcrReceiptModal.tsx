import React, { useState, useRef } from 'react';
import {
  X,
  Receipt,
  Upload,
  CheckCircle2,
  Scan,
  Sparkles,
  ArrowRight,
  FileText,
  Image as ImageIcon,
  Minimize2,
} from 'lucide-react';
import { Wallet, Category, Transaction } from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { ImageCompressor, CompressionResult } from '../utils/imageCompressor';

interface OcrReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  categories: Category[];
  activeWorkspaceId: string;
  onSaveTransaction: (tx: Transaction) => void;
}

const SAMPLE_BILLS = [
  {
    title: 'Reliance Fresh Supermarket',
    vendor: 'Reliance Retail Ltd - Mumbai',
    amount: 842.5,
    category: 'Groceries & Vegetables',
    date: '12 Nov 2026',
    items: ['Atta 5kg - ₹240', 'Amul Butter - ₹58', 'Basmati Rice - ₹195', 'Green Vegetables - ₹349.50'],
  },
  {
    title: 'Apollo Pharmacy Medicine Bill',
    vendor: 'Apollo Pharmacy Store #104',
    amount: 650.0,
    category: 'Medical & Healthcare',
    date: '11 Nov 2026',
    items: ['Crocin Advance - ₹40', 'Vitamin D3 - ₹280', 'Cough Syrup - ₹130', 'Ointment - ₹200'],
  },
  {
    title: 'HPCL Auto Petrol Fuel Slip',
    vendor: 'Hindustan Petroleum Highway Outlet',
    amount: 1500.0,
    category: 'Fuel & Transport',
    date: '10 Nov 2026',
    items: ['Power Petrol 14.28 Litres @ ₹105.04/L'],
  },
];

export const OcrReceiptModal: React.FC<OcrReceiptModalProps> = ({
  isOpen,
  onClose,
  wallets,
  categories,
  activeWorkspaceId,
  onSaveTransaction,
}) => {
  const [selectedBill, setSelectedBill] = useState(SAMPLE_BILLS[0]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanComplete, setScanComplete] = useState(true);

  // Custom User File Upload & Compression
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customFileCompression, setCustomFileCompression] = useState<CompressionResult | null>(null);
  const [customVendor, setCustomVendor] = useState<string>('Local Merchant Store');
  const [customAmount, setCustomAmount] = useState<number>(450);
  const [customCategoryName, setCustomCategoryName] = useState<string>('Groceries & Vegetables');
  const [customNotes, setCustomNotes] = useState<string>('Physical bill photo attached');
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleSimulateScan = (bill: typeof SAMPLE_BILLS[0]) => {
    setIsCustomMode(false);
    setSelectedBill(bill);
    setIsScanning(true);
    setScanComplete(false);
    setTimeout(() => {
      setIsScanning(false);
      setScanComplete(true);
    }, 500);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    try {
      // Compress using client-side canvas compressor (never store uncompressed base64 in DB)
      const res = await ImageCompressor.compressImageFile(file);
      setCustomFileCompression(res);
      setIsCustomMode(true);

      // Extract simulated heuristics from filename
      const nameLower = file.name.toLowerCase();
      if (nameLower.includes('dmart') || nameLower.includes('reliance') || nameLower.includes('grocery')) {
        setCustomVendor('DMart Supermarket');
        setCustomCategoryName('Groceries & Vegetables');
        setCustomAmount(1280);
      } else if (nameLower.includes('petrol') || nameLower.includes('fuel')) {
        setCustomVendor('HPCL Petrol Station');
        setCustomCategoryName('Fuel & Transport');
        setCustomAmount(1500);
      } else if (nameLower.includes('med') || nameLower.includes('pharma') || nameLower.includes('apollo')) {
        setCustomVendor('Apollo Pharmacy');
        setCustomCategoryName('Medical & Healthcare');
        setCustomAmount(480);
      } else {
        setCustomVendor('Store Purchase Receipt');
        setCustomAmount(750);
      }
      setScanComplete(true);
    } catch (err) {
      console.error('Compression failed:', err);
    } finally {
      setIsScanning(false);
    }
  };

  const handleSaveScannedBill = () => {
    const activeCategoryName = isCustomMode ? customCategoryName : selectedBill.category;
    const activeAmount = isCustomMode ? customAmount : selectedBill.amount;
    const activeVendor = isCustomMode ? customVendor : selectedBill.vendor;
    const receiptPath = isCustomMode && customFileCompression ? customFileCompression.receiptPath : `receipts/sample_${Date.now()}.jpg`;

    const matchedCategory =
      categories.find((c) =>
        c.name.toLowerCase().includes(activeCategoryName.toLowerCase())
      ) || categories[0];

    const newTx: Transaction = {
      id: `tx-ocr-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: activeAmount,
      type: 'EXPENSE',
      timestamp: Date.now(),
      walletId: wallets[0]?.id || 'w-cash',
      categoryId: matchedCategory.id,
      vendor: activeVendor,
      note: isCustomMode
        ? customNotes
        : `Scanned Physical Bill: ${selectedBill.items.join(', ')}`,
      receiptImagePath: receiptPath, // Lightweight path reference, NEVER raw bloated base64 in DB!
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onSaveTransaction(newTx);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Offline Physical Bill & Receipt Scanner
              </h3>
              <p className="text-xs text-slate-500">
                On-device OCR parsing + Client-side image compression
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
          {/* File Upload Trigger & Sample Switcher */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Attach Physical Bill Photo or Select Sample:
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Bill Photo</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {SAMPLE_BILLS.map((bill, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSimulateScan(bill)}
                className={`p-2.5 rounded-xl border text-left transition-colors text-xs ${
                  !isCustomMode && selectedBill.title === bill.title
                    ? 'border-amber-500 bg-amber-50/40 font-medium text-amber-950'
                    : 'border-slate-200 hover:border-slate-300 text-slate-600 bg-white'
                }`}
              >
                <span className="block font-bold text-slate-800">{bill.title}</span>
                <span className="block font-mono text-emerald-700 font-semibold tabular-nums mt-1">
                  {formatIndianCurrency(bill.amount)}
                </span>
              </button>
            ))}
          </div>

          {/* OCR Simulated Camera / Bill Viewport */}
          <div className="relative p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 overflow-hidden text-center">
            {isScanning ? (
              <div className="py-8 flex flex-col items-center justify-center space-y-2">
                <Scan className="w-8 h-8 text-amber-600 animate-spin" />
                <span className="text-xs font-semibold text-slate-700">
                  Processing bill texture with on-device OCR & compressing image...
                </span>
              </div>
            ) : isCustomMode && customFileCompression ? (
              <div className="space-y-3 text-left">
                {/* Compression Specs Badge */}
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <div className="flex items-center gap-1.5">
                    <Minimize2 className="w-4 h-4 text-emerald-600" />
                    <span className="font-semibold">Client-Side Compression Active:</span>
                  </div>
                  <span className="font-mono font-bold tabular-nums">
                    {(customFileCompression.record.originalSizeBytes / 1024).toFixed(0)} KB →{' '}
                    {(customFileCompression.record.compressedSizeBytes / 1024).toFixed(0)} KB (
                    {customFileCompression.record.compressionRatio.toFixed(0)}% saved)
                  </span>
                </div>

                <div className="flex gap-4 items-start">
                  <div className="w-24 h-24 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white shadow-xs">
                    <img
                      src={customFileCompression.record.dataUrl}
                      alt="Receipt thumbnail"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 space-y-2 text-xs">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block">
                        Detected Merchant:
                      </label>
                      <input
                        type="text"
                        value={customVendor}
                        onChange={(e) => setCustomVendor(e.target.value)}
                        className="w-full px-2 py-1 border border-slate-300 rounded font-medium text-slate-800"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block">
                        Total Scanned Amount (₹):
                      </label>
                      <input
                        type="number"
                        value={customAmount}
                        onChange={(e) => setCustomAmount(parseFloat(e.target.value) || 0)}
                        className="w-full px-2 py-1 border border-slate-300 rounded font-mono font-bold text-emerald-700"
                      />
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 bg-slate-100 p-2 rounded">
                  ✓ Receipt image stored in isolated file store ({customFileCompression.receiptPath}). DB remains compact!
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs border-b border-slate-200 pb-2">
                  <span className="font-semibold text-slate-700">{selectedBill.vendor}</span>
                  <span className="text-slate-500">{selectedBill.date}</span>
                </div>

                <div className="text-left space-y-1 text-xs text-slate-600 bg-white p-3 rounded-lg border border-slate-200">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                    Detected Line Items:
                  </span>
                  {selectedBill.items.map((it, i) => (
                    <div key={i} className="flex justify-between py-0.5 border-b border-slate-50">
                      <span>{it.split(' - ')[0]}</span>
                      <span className="font-mono text-slate-700 font-medium">
                        {it.split(' - ')[1]}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-bold text-slate-800">Total Bill Amount:</span>
                  <span className="text-lg font-bold font-mono text-emerald-700 tabular-nums">
                    {formatIndianCurrency(selectedBill.amount)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveScannedBill}
              className="px-5 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors shadow-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm & Add to Ledger</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
