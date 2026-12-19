import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Receipt,
  CheckCircle2,
  Scan,
  Trash2,
  Store,
  Calendar,
  Banknote,
  Smartphone,
  AlertCircle,
  ZoomIn,
} from 'lucide-react';
import {
  Wallet,
  Category,
  Transaction,
  ItemizedLineItem,
  ItemUnit,
  Language,
} from '../types';
import { formatIndianCurrency } from '../utils/formatters';
import { ImageCompressor, CompressionResult } from '../utils/imageCompressor';
import {
  UNIT_OPTIONS,
  formatUnitShort,
  parseMultilingualReceiptText,
  findPreviousItemRate,
  calculateRateFromPrice,
  calculatePriceFromRate,
  getRateColumnLabel,
} from '../utils/localHisabAI';
import {
  scanBillWithGeminiRace,
  getPreferredGeminiModel,
  checkServerGeminiStatus,
} from '../utils/geminiClient';
import {
  getHonestAiStatusDisplay,
  type HonestAiStatusDisplay,
} from '../utils/apiOverride';
import {
  isNativeOfflineOcrAvailable,
  runOfflineBillOcr,
  parseOcrBillText,
  savePendingBillScan,
  removePendingBillScan,
  type PendingBillScan,
} from '../utils/offlineBillOcr';

interface OcrReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallets: Wallet[];
  categories: Category[];
  transactions?: Transaction[];
  activeWorkspaceId: string;
  lang?: Language;
  onSaveTransaction: (tx: Transaction) => void;
  pendingScanToProcess?: PendingBillScan | null;
  onPendingScansChange?: (count: number) => void;
}

const createBlankItemRow = (index = 1): ItemizedLineItem => ({
  id: `ocr-row-${Date.now()}-${index}`,
  itemName: '',
  quantity: 1,
  unit: 'kg',
  rate: 0,
  amount: 0,
});

export const OcrReceiptModal: React.FC<OcrReceiptModalProps> = ({
  isOpen,
  onClose,
  wallets,
  categories,
  transactions = [],
  activeWorkspaceId,
  lang = 'en',
  onSaveTransaction,
  pendingScanToProcess = null,
  onPendingScansChange,
}) => {
  const isHi = lang === 'hi';

  // Two strictly separate file inputs:
  // 1) cameraInputRef HAS capture="environment" (opens rear camera directly)
  // 2) galleryInputRef has NO capture attribute (always opens Android Gallery / Photo Picker)
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const firstPriceInputRef = useRef<HTMLInputElement>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [scanStepText, setScanStepText] = useState<string>('');
  const [scanSubText, setScanSubText] = useState<string>('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [customFileCompression, setCustomFileCompression] =
    useState<CompressionResult | null>(null);
  const [isPhotoZoomOpen, setIsPhotoZoomOpen] = useState(false);

  // Editable Review Screen State — starts 100% blank with 1 manual row
  const [shopName, setShopName] = useState<string>('');
  const [billDate, setBillDate] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI'>('CASH');
  const [categoryName, setCategoryName] = useState<string>('Groceries & Vegetables');
  const [items, setItems] = useState<ItemizedLineItem[]>(() => [createBlankItemRow(1)]);

  // Optional Raw Receipt Text Paste / Multilingual OCR Input
  const [showRawOcrBox, setShowRawOcrBox] = useState(false);
  const [rawOcrText, setRawOcrText] = useState('');

  const [honestStatus, setHonestStatus] = useState<HonestAiStatusDisplay>(() =>
    getHonestAiStatusDisplay()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [scanSource, setScanSource] = useState<'none' | 'gemini' | 'mlkit'>('none');
  const [showPendingFallbackBtn, setShowPendingFallbackBtn] = useState(false);
  const [pendingSavedNotice, setPendingSavedNotice] = useState<string | null>(null);
  const [activePendingScanId, setActivePendingScanId] = useState<string | null>(null);
  const preferredModel = honestStatus.model || getPreferredGeminiModel();

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Reset to clean blank state whenever the modal opens or closes
  useEffect(() => {
    if (isOpen) {
      if (scanAbortRef.current) {
        scanAbortRef.current.abort();
        scanAbortRef.current = null;
      }
      setHonestStatus(getHonestAiStatusDisplay());
      void checkServerGeminiStatus().then(() => {
        setHonestStatus(getHonestAiStatusDisplay());
      });
      setIsScanning(false);
      setScanStepText('');
      setScanSubText('');
      setScanError(null);
      setCustomFileCompression(null);
      setIsPhotoZoomOpen(false);
      setShopName('');
      setBillDate(new Date().toISOString().split('T')[0]);
      setPaymentMode('CASH');
      setCategoryName('Groceries & Vegetables');
      setItems([createBlankItemRow(1)]);
      setShowRawOcrBox(false);
      setRawOcrText('');
      setScanSource('none');
      setShowPendingFallbackBtn(false);
      setPendingSavedNotice(null);
      setActivePendingScanId(null);

      // If opened from the "Scan Pending Bill" pill while online, load & scan immediately
      if (pendingScanToProcess) {
        const synthetic: CompressionResult = {
          base64Data: pendingScanToProcess.base64Data,
          mimeType: pendingScanToProcess.mimeType || 'image/jpeg',
          receiptPath: pendingScanToProcess.receiptPath,
          record: {
            id: pendingScanToProcess.id,
            fileName: `${pendingScanToProcess.id}.jpg`,
            dataUrl: pendingScanToProcess.dataUrl,
            mimeType: pendingScanToProcess.mimeType || 'image/jpeg',
            originalSizeBytes: Math.round((pendingScanToProcess.base64Data.length * 3) / 4),
            compressedSizeBytes: Math.round((pendingScanToProcess.base64Data.length * 3) / 4),
            compressionRatio: 1,
            uploadedAt: Date.now(),
          },
        };
        setCustomFileCompression(synthetic);
        setActivePendingScanId(pendingScanToProcess.id);
        setTimeout(() => {
          void executeHybridBillScan(synthetic, pendingScanToProcess.id);
        }, 80);
      }
    }
    return () => {
      if (scanAbortRef.current) {
        scanAbortRef.current.abort();
        scanAbortRef.current = null;
      }
    };
  }, [isOpen, pendingScanToProcess]);

  if (!isOpen) return null;

  const cashWallet = wallets.find((w) => w.type === 'CASH') || wallets[0];
  const onlineWallet = wallets.find((w) => w.type !== 'CASH') || cashWallet;

  const totalBillAmount = items.reduce((sum, it) => {
    const amt = Number(it.amount);
    if (Number.isFinite(amt) && amt > 0) return sum + amt;
    const r = Number(it.rate);
    const q = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
    if (Number.isFinite(r) && r > 0) {
      return sum + calculatePriceFromRate(r, q, it.unit);
    }
    return sum;
  }, 0);

  // Save to Hisab Kitab is clickable as soon as at least 1 item has a name OR price > 0 OR rate > 0
  const canSaveBill = items.some(
    (it) =>
      it.itemName.trim().length > 0 ||
      Number(it.amount) > 0 ||
      Number(it.rate) > 0
  );

  const handleCancelScan = () => {
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
    setIsScanning(false);
    setScanStepText('');
    setScanSubText('');
    setScanError(
      isHi
        ? 'स्कैन रोक दिया गया। आप नीचे सामान की तालिका में सीधे हाथ से एंट्री कर सकते हैं या "🔄 Retry Scan" दबाएं।'
        : 'Scan cancelled. You can enter items directly below or tap "🔄 Retry Scan".'
    );
  };

  const runNativeMlKitFallback = async (
    compressed: CompressionResult,
    reasonNote?: string
  ): Promise<boolean> => {
    if (!isNativeOfflineOcrAvailable()) {
      setShowPendingFallbackBtn(true);
      setScanError(
        reasonNote ||
          (isHi
            ? 'आप ऑफलाइन हैं — नीचे कुल रकम हाथ से भरें या "नेट आने पर AI स्कैन" के लिए बिल सेव करें।'
            : 'You are offline — enter the bill total manually below or tap "Save for Online AI Scan".')
      );
      return false;
    }

    setScanStepText(
      isHi
        ? 'ऑफलाइन ML Kit से बिल पढ़ा जा रहा है...'
        : 'Scanning bill offline with on-device ML Kit...'
    );
    setScanSubText(
      isHi
        ? 'हिंदी (Devanagari) और अंग्रेजी टेक्स्ट डिवाइस पर निकाला जा रहा है...'
        : 'Reading Hindi (Devanagari) & English text on device...'
    );

    try {
      const ocrRes = await runOfflineBillOcr(compressed.base64Data);
      const parsed = parseOcrBillText(ocrRes?.text || '');
      if (parsed.vendor) {
        setShopName(parsed.vendor);
      }

      if (parsed.items.length > 0 && parsed.totalAmount > 0 && parsed.confidence === 'high') {
        const mappedItems: ItemizedLineItem[] = parsed.items.map((it, idx) => ({
          id: `mlkit-row-${Date.now()}-${idx}`,
          itemName: it.name,
          quantity: it.quantity,
          unit: it.unit,
          rate: it.rate,
          amount: it.amount,
        }));
        setItems(mappedItems);
        setScanSource('mlkit');
        setShowPendingFallbackBtn(false);
        setScanError(null);
        return true;
      }

      if (parsed.totalAmount > 0) {
        setItems([
          {
            id: `mlkit-total-${Date.now()}`,
            itemName: parsed.vendor || (isHi ? 'बिल सामान' : 'Bill Total'),
            quantity: 1,
            unit: 'pcs',
            rate: parsed.totalAmount,
            amount: parsed.totalAmount,
          },
        ]);
        setScanSource('mlkit');
        setShowPendingFallbackBtn(parsed.confidence !== 'high');
        setScanError(
          parsed.confidence === 'high'
            ? null
            : isHi
            ? 'बिल का टेक्स्ट कम साफ था। कृपया रकम जांचें या नेट आने पर AI स्कैन के लिए सेव करें।'
            : 'Bill text was partially readable. Please verify total or save for Online AI Scan.'
        );
        return true;
      }

      // Low confidence / handwritten bill — offer manual entry OR Save for Online AI Scan
      setScanSource('none');
      setShowPendingFallbackBtn(true);
      setScanError(
        isHi
          ? 'हाथ से लिखा बिल या धुंधली फोटो ऑफलाइन नहीं पढ़ी जा सकी। नीचे रकम भरें या "नेट आने पर AI स्कैन" के लिए सेव करें।'
          : 'Handwritten or unclear bill could not be read offline. Enter total below or tap "Save for Online AI Scan".'
      );
      return false;
    } catch (err) {
      setScanSource('none');
      setShowPendingFallbackBtn(true);
      setScanError(
        isHi
          ? `ऑफलाइन ML Kit स्कैन उपलब्ध नहीं हुआ (${err instanceof Error ? err.message : 'Error'})। नीचे रकम भरें या नेट आने पर AI स्कैन के लिए सेव करें।`
          : `Offline ML Kit scan failed (${err instanceof Error ? err.message : 'Error'}). Enter total below or save for Online AI Scan.`
      );
      return false;
    }
  };

  /**
   * Hybrid Bill Scanner:
   * - Online: keeps existing Gemini Vision primary unchanged; falls back to native ML Kit on failure.
   * - Offline: runs native ML Kit directly; if low-confidence / web-offline, offers Save for Online AI Scan.
   */
  const executeHybridBillScan = async (
    compressed: CompressionResult,
    pendingScanIdToClear?: string | null
  ) => {
    setPendingSavedNotice(null);
    setShowPendingFallbackBtn(false);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsScanning(true);
      setScanError(null);
      try {
        await runNativeMlKitFallback(compressed);
      } finally {
        setIsScanning(false);
        setScanStepText('');
        setScanSubText('');
      }
      return;
    }

    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
    }
    const abortController = new AbortController();
    scanAbortRef.current = abortController;

    const kbSize = Math.max(
      1,
      Math.round(compressed.record.compressedSizeBytes / 1024)
    );

    setIsScanning(true);
    setScanError(null);
    setScanStepText(
      `Step 2: ${honestStatus.providerLabel} से पढ़ा जा रहा है (${preferredModel})...`
    );
    setScanSubText(
      isHi
        ? `फोटो तैयार (${kbSize} KB) • हिंदी/अंग्रेजी लिखावट और रकम निकाली जा रही है...`
        : `Photo ready (${kbSize} KB) • Extracting items & prices with ${honestStatus.providerLabel}...`
    );

    let hardTimeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      const timeoutRace = new Promise<{
        data: null;
        error: string;
      }>((resolve) => {
        hardTimeoutId = setTimeout(() => {
          abortController.abort();
          resolve({
            data: null,
            error: isHi
              ? 'HTTP 408 Timeout (25s): मोबाइल नेटवर्क धीमा होने के कारण समय अधिक लगा। कृपया "🔄 Retry Scan" दबाएं या नीचे हाथ से भरें।'
              : 'HTTP 408 Timeout (25s): Network connection was too slow. Please tap "🔄 Retry Scan" or fill items below.',
          });
        }, 25000);
      });

      const outcome = await Promise.race([
        scanBillWithGeminiRace(
          compressed.base64Data,
          compressed.mimeType,
          lang,
          abortController.signal
        ),
        timeoutRace,
      ]);

      if (abortController.signal.aborted && !outcome?.error) {
        return;
      }

      if (outcome.data && outcome.data.items.length > 0) {
        setShopName(outcome.data.shopName || '');
        setBillDate(outcome.data.dateStr);
        setPaymentMode(outcome.data.paymentMode);
        setCategoryName(outcome.data.categoryName);
        setItems(outcome.data.items);
        setScanSource('gemini');
        setScanError(null);
        setShowPendingFallbackBtn(false);
        const clearId = pendingScanIdToClear ?? activePendingScanId;
        if (clearId) {
          const remaining = removePendingBillScan(clearId);
          setActivePendingScanId(null);
          onPendingScansChange?.(remaining.length);
        }
      } else {
        // Automatic fallback to native ML Kit OCR if Gemini fails due to timeout/network/API error
        if (isNativeOfflineOcrAvailable()) {
          const mlOk = await runNativeMlKitFallback(compressed, outcome.error || undefined);
          if (mlOk) return;
        }
        setShopName('');
        setItems((prev) => (prev.length > 0 ? prev : [createBlankItemRow(1)]));
        setShowPendingFallbackBtn(true);
        setScanError(
          outcome.error ||
            (isHi
              ? 'बिल फोटो से डेटा नहीं पढ़ा जा सका। कृपया "🔄 Retry Scan" दबाएं या नीचे सामान हाथ से भरें।'
              : 'Could not extract items from bill photo. Tap "🔄 Retry Scan" or fill the item row manually below.')
        );
      }
    } catch (err: unknown) {
      if (isNativeOfflineOcrAvailable()) {
        const mlOk = await runNativeMlKitFallback(compressed);
        if (mlOk) return;
      }
      setShopName('');
      setItems((prev) => (prev.length > 0 ? prev : [createBlankItemRow(1)]));
      setShowPendingFallbackBtn(true);
      setScanError(
        err instanceof Error
          ? err.message
          : isHi
          ? 'बिल फोटो प्रोसेस करने में त्रुटि हुई।'
          : 'Error processing receipt photo.'
      );
    } finally {
      if (hardTimeoutId) clearTimeout(hardTimeoutId);
      setHonestStatus(getHonestAiStatusDisplay());
      setIsScanning(false);
      setScanStepText('');
      setScanSubText('');
    }
  };

  const handleSaveForOnlineAiScan = () => {
    if (!customFileCompression) return;
    const saved = savePendingBillScan({
      dataUrl: customFileCompression.record.dataUrl,
      base64Data: customFileCompression.base64Data,
      mimeType: customFileCompression.mimeType || 'image/jpeg',
      receiptPath: customFileCompression.receiptPath,
      note: shopName.trim() || undefined,
    });
    if (saved.ok) {
      onPendingScansChange?.(saved.count);
      setPendingSavedNotice(
        isHi
          ? '✅ बिल सुरक्षित हो गया — इंटरनेट आते ही होम स्क्रीन पर "Scan Pending Bill" बटन दिखेगा।'
          : '✅ Bill saved — tap "Scan Pending Bill" on Home when back online.'
      );
      setShowPendingFallbackBtn(false);
      setScanError(null);
    } else {
      setScanError(
        isHi
          ? `बिल सेव नहीं हो सका: ${saved.error || 'Storage full'}`
          : `Could not save pending bill: ${saved.error || 'Storage full'}`
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value immediately so selecting the exact same gallery photo twice always triggers onChange
    e.target.value = '';
    if (!file) return;

    setIsScanning(true);
    setScanError(null);
    setScanSource('none');
    setShowPendingFallbackBtn(false);
    setPendingSavedNotice(null);
    setScanStepText('Step 1: फोटो तैयार हो रही है (960px HD)...');
    setScanSubText(
      isHi
        ? 'बिल की लिखावट साफ पढ़ने के लिए फोटो 960px (0.78 क्वालिटी) में तैयार की जा रही है...'
        : 'Preparing sharp 960px (0.78 quality) bill image for accurate handwriting recognition...'
    );

    try {
      // Step 1: Crisp 960px 0.78 JPEG compression so handwritten digits (90 vs 10, 400 vs 500) stay sharp
      const compressed = await ImageCompressor.compressImageFile(file, 960, 0.78);
      setCustomFileCompression(compressed);

      // Step 2: Run Hybrid Scan (Online Gemini Vision / Offline Native ML Kit OCR)
      await executeHybridBillScan(compressed);
    } catch (err: unknown) {
      setIsScanning(false);
      setScanStepText('');
      setScanSubText('');
      setScanError(
        err instanceof Error
          ? err.message
          : isHi
          ? 'फोटो तैयार करने में त्रुटि हुई।'
          : 'Failed to compress image.'
      );
    }
  };

  const handleRetryScan = () => {
    if (!customFileCompression || isScanning) return;
    void executeHybridBillScan(customFileCompression);
  };

  const handleParseRawOcrText = () => {
    if (!rawOcrText.trim()) return;
    const parsed = parseMultilingualReceiptText(rawOcrText);
    setShopName(parsed.shopName || '');
    if (parsed.dateStr) setBillDate(parsed.dateStr);
    setPaymentMode(parsed.paymentMode);
    setCategoryName(parsed.categoryName);
    if (parsed.items.length > 0) {
      setItems(parsed.items);
      setScanError(null);
    } else {
      setItems([createBlankItemRow(1)]);
    }
    setShowRawOcrBox(false);
  };

  /**
   * Updates an item row with proper Gram (gm) / Milliliter (ml) vs Kilogram (kg) / Liter (ltr) math:
   * - When Price (₹) ("amount") is edited by user:
   *   Keep Price (₹) exact and calculate Rate (₹/kg or ₹/unit) = +(price / effectiveQty).toFixed(2)
   * - When Rate (₹), Qty, or Unit is edited by user:
   *   Calculate Price (₹) = Math.round(rate * effectiveQty)
   */
  const handleUpdateItemRow = (
    id: string,
    field: keyof ItemizedLineItem,
    rawVal: string | number
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updated = { ...row };
        if (field === 'itemName') {
          updated.itemName = String(rawVal);
        } else if (field === 'unit') {
          const nextUnit = rawVal as ItemUnit;
          updated.unit = nextUnit;
          if (updated.rate > 0 && updated.quantity > 0) {
            updated.amount = calculatePriceFromRate(
              updated.rate,
              updated.quantity,
              nextUnit
            );
          } else if (updated.amount > 0 && updated.quantity > 0) {
            updated.rate = calculateRateFromPrice(
              updated.amount,
              updated.quantity,
              nextUnit
            );
          }
        } else if (field === 'quantity') {
          const q = parseFloat(String(rawVal)) || 0;
          updated.quantity = q;
          if (updated.rate > 0 && q > 0) {
            updated.amount = calculatePriceFromRate(updated.rate, q, updated.unit);
          } else if (updated.amount > 0 && q > 0) {
            updated.rate = calculateRateFromPrice(updated.amount, q, updated.unit);
          }
        } else if (field === 'rate') {
          const r = parseFloat(String(rawVal)) || 0;
          updated.rate = r;
          if (updated.quantity > 0 && r > 0) {
            updated.amount = calculatePriceFromRate(r, updated.quantity, updated.unit);
          } else if (r === 0) {
            updated.amount = 0;
          }
        } else if (field === 'amount') {
          const a = parseFloat(String(rawVal)) || 0;
          updated.amount = a;
          if (updated.quantity > 0 && a > 0) {
            updated.rate = calculateRateFromPrice(a, updated.quantity, updated.unit);
          } else if (a === 0) {
            updated.rate = 0;
          }
        }
        return updated;
      })
    );
  };

  const handleApplyPreviousRateHint = (
    rowId: string,
    hintRate: number,
    hintUnit: ItemUnit
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const q = row.quantity > 0 ? row.quantity : 1;
        const nextAmount = calculatePriceFromRate(hintRate, q, hintUnit);
        return {
          ...row,
          unit: hintUnit,
          rate: hintRate,
          amount: nextAmount,
        };
      })
    );
  };

  const handleAddItemRow = () => {
    setItems((prev) => [...prev, createBlankItemRow(prev.length + 1)]);
  };

  const handleRemoveItemRow = (id: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleSaveScannedBill = () => {
    const normalizedItems: ItemizedLineItem[] = items
      .map((it, idx) => {
        const q = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
        const rawAmt = Number(it.amount) || 0;
        const rawRate = Number(it.rate) || 0;
        const computedAmt =
          rawAmt > 0
            ? rawAmt
            : rawRate > 0
            ? calculatePriceFromRate(rawRate, q, it.unit)
            : 0;
        const computedRate =
          rawRate > 0
            ? rawRate
            : computedAmt > 0
            ? calculateRateFromPrice(computedAmt, q, it.unit)
            : 0;

        return {
          ...it,
          itemName:
            it.itemName.trim() || (isHi ? `सामान ${idx + 1}` : `Item ${idx + 1}`),
          quantity: q,
          rate: computedRate,
          amount: computedAmt,
        };
      })
      .filter((it) => it.itemName.trim().length > 0 || it.amount > 0);

    const finalTotal = normalizedItems.reduce((s, i) => s + Number(i.amount), 0);

    if (finalTotal <= 0) {
      setScanError(
        isHi
          ? 'कृपया सेव करने से पहले कम से कम एक सामान की कीमत (Price ₹) लिखें।'
          : 'Please enter a Price (₹) > 0 for at least one item before saving.'
      );
      firstPriceInputRef.current?.focus();
      return;
    }

    const firstItem = normalizedItems[0];
    const matchedCategory =
      categories.find((c) =>
        c.name.toLowerCase().includes(categoryName.toLowerCase())
      ) || categories[0];

    const selectedWalletId =
      paymentMode === 'UPI'
        ? onlineWallet?.id || 'w-upi'
        : cashWallet?.id || 'w-cash';

    const receiptPath = customFileCompression
      ? customFileCompression.receiptPath
      : undefined;

    const summaryText = normalizedItems
      .map(
        (it) =>
          `${it.itemName} ${it.quantity}${formatUnitShort(it.unit, lang)} (₹${it.amount})`
      )
      .join(', ');

    const parsedDateMs = billDate
      ? new Date(`${billDate}T12:00:00`).getTime()
      : Date.now();

    const cleanShop = shopName.trim();

    const newTx: Transaction = {
      id: `tx-ocr-${Date.now()}`,
      workspaceId: activeWorkspaceId,
      amount: finalTotal,
      type: 'EXPENSE',
      timestamp: !isNaN(parsedDateMs) ? parsedDateMs : Date.now(),
      walletId: selectedWalletId,
      categoryId: matchedCategory.id,
      vendor:
        normalizedItems.length === 1
          ? firstItem.itemName
          : `${firstItem?.itemName || cleanShop || (isHi ? 'बिल' : 'Bill')} +${
              normalizedItems.length - 1
            }`,
      shopName: cleanShop || undefined,
      itemName: firstItem?.itemName,
      quantity: firstItem?.quantity,
      unit: firstItem?.unit,
      rate: firstItem?.rate,
      items: normalizedItems,
      note: cleanShop ? `${cleanShop}: ${summaryText}` : summaryText,
      receiptImagePath: receiptPath,
      isVoiceLogged: false,
      isSmsParsed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onSaveTransaction(newTx);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isHi ? 'AI बिल स्कैनर और जांच स्क्रीन' : 'AI Bill Scanner & Review'}
    >
      {/* Two strictly separate hidden file inputs: Camera (with capture="environment") vs Gallery (WITHOUT capture) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileUpload}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileUpload}
        className="hidden"
      />

      <div className="bg-white rounded-3xl w-full max-w-xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden">
        {/* Sticky Header (shrink-0 prevents top clipping) */}
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                  {isHi ? 'स्मार्ट AI बिल स्कैनर' : 'Smart AI Bill Scanner'}
                </h3>
                <span
                  data-testid="ocr-ai-status-badge"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black max-w-full truncate ${
                    scanSource === 'mlkit'
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : !isOnline
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : honestStatus.connected
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-rose-100 text-rose-800 border-rose-300'
                  }`}
                >
                  <span className="truncate">
                    {scanSource === 'mlkit'
                      ? 'Offline ML Kit Scan'
                      : !isOnline
                      ? 'Offline Mode'
                      : honestStatus.badgeText}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {isHi
                  ? 'कैमरे से फोटो लें या गैलरी से बिल चुनें'
                  : 'Take photo with Camera or choose Bill from Gallery'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body (pt-3.5 overflow-y-auto flex-1 min-h-0 pb-6 so all extracted items #1, #2, #3, #4 scroll smoothly) */}
        <div className="flex-1 min-h-0 overflow-y-auto pt-3 px-3.5 sm:px-5 pb-6 space-y-2.5">
          {/* =================================================================
              DEDICATED BILL PHOTO BOX:
              - Before a photo is picked: Two big buttons (📷 Take Photo & 🖼️ Choose Gallery)
              - Once a photo is attached: Collapses into ONE single compact horizontal bar:
                [Thumbnail (Tap to Zoom)] + ✅ Photo Ready + [🔄 Retry Scan] + [📷 Change] + [🖼️ Gallery]
             ================================================================= */}
          {!customFileCompression ? (
            <div className="bg-teal-50/70 border-2 border-teal-200 rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-teal-950">
                  {isHi
                    ? '📸 बिल फोटो बॉक्स (कैमरा या गैलरी चुनें):'
                    : '📸 Bill Photo Box (Camera or Gallery):'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowRawOcrBox((v) => !v)}
                  className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  {isHi ? '📝 टेक्स्ट पेस्ट करें' : '📝 Paste Text'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-98 text-white text-xs font-black shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <span>{isHi ? '📷 कैमरे से फोटो लें' : '📷 Take Photo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-98 text-white text-xs font-black shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <span>{isHi ? '🖼️ गैलरी से चुनें' : '🖼️ Choose Gallery'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="px-2.5 py-1.5 rounded-2xl bg-emerald-50/90 border-2 border-emerald-300 shadow-2xs flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsPhotoZoomOpen(true)}
                className="relative shrink-0 cursor-pointer group"
                title={isHi ? 'बड़ा देखने के लिए टैप करें' : 'Tap to Zoom'}
              >
                <img
                  src={customFileCompression.record.dataUrl}
                  alt="Bill photo preview"
                  className="w-8 h-8 rounded-lg object-cover border border-emerald-400 bg-white"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-slate-900 text-white flex items-center justify-center shadow-xs">
                  <ZoomIn className="w-2 h-2" />
                </span>
              </button>

              <div className="flex items-center gap-1.5 flex-1 justify-end">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={handleRetryScan}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-black shadow-2xs whitespace-nowrap cursor-pointer"
                >
                  🔄 स्कैन (Retry)
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-teal-50 text-teal-900 border border-teal-300 text-[11px] font-black whitespace-nowrap cursor-pointer"
                >
                  📷 कैमरा
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-[11px] font-black whitespace-nowrap cursor-pointer"
                >
                  🖼️ गैलरी
                </button>
              </div>
            </div>
          )}

          {showRawOcrBox && (
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                {isHi
                  ? 'हिंदी या अंग्रेजी बिल की लाइनें लिखें/पेस्ट करें:'
                  : 'Paste Hindi, Hinglish, or English receipt lines:'}
              </label>
              <textarea
                rows={3}
                value={rawOcrText}
                onChange={(e) => setRawOcrText(e.target.value)}
                placeholder={
                  isHi
                    ? 'बिल की लाइनें यहाँ पेस्ट करें (जैसे: आटा 5 kg - 220)'
                    : 'Paste receipt lines here (e.g. Atta 5 kg - 220)'
                }
                className="w-full p-2.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-900 font-mono"
              />
              <button
                type="button"
                onClick={handleParseRawOcrText}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                {isHi ? 'बिल से सामान निकालें' : 'Extract Items from Text'}
              </button>
            </div>
          )}

          {/* Live Step-by-Step Progress Banner with 1-Tap "✕ रोकें (Cancel Scan)" Button */}
          {isScanning && (
            <div className="p-2.5 flex items-center justify-between gap-2 bg-teal-50 rounded-2xl border-2 border-dashed border-teal-500">
              <div className="flex items-center gap-2 min-w-0">
                <Scan className="w-4 h-4 text-teal-600 animate-spin shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-black text-teal-950 block truncate">
                    {scanStepText ||
                      `Step 2: Gemini AI से पढ़ा जा रहा है (${preferredModel})...`}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600 block truncate">
                    {scanSubText ||
                      (isHi
                        ? 'हिंदी/अंग्रेजी लिखावट और रकम निकाली जा रही है...'
                        : 'Extracting items & prices with Gemini AI...')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCancelScan}
                className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black shrink-0 shadow-2xs cursor-pointer"
              >
                {isHi ? '✕ रोकें' : '✕ Cancel'}
              </button>
            </div>
          )}

          {/* Exact Server Error / Diagnostic Banner */}
          {scanError && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-950 text-xs font-semibold space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="break-words font-mono text-[11px] leading-relaxed">
                    {scanError}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setScanError(null)}
                  className="text-rose-500 hover:text-rose-700 shrink-0 p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {showPendingFallbackBtn && customFileCompression && (
                <button
                  type="button"
                  data-testid="save-pending-ai-scan-btn"
                  onClick={handleSaveForOnlineAiScan}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black transition-colors cursor-pointer"
                >
                  {isHi
                    ? 'नेट आने पर AI स्कैन के लिए सेव करें'
                    : 'Save for Online AI Scan (नेट आने पर AI स्कैन)'}
                </button>
              )}
            </div>
          )}

          {pendingSavedNotice && (
            <div
              data-testid="pending-scan-saved-banner"
              className="p-2.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold"
            >
              {pendingSavedNotice}
            </div>
          )}

          {/* =================================================================
              ALWAYS-VISIBLE EDITABLE REVIEW SCREEN (Shop, Date & Itemized Rows)
             ================================================================= */}
          <div className="p-3 rounded-2xl border-2 border-slate-900 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <span className="text-xs font-black uppercase tracking-wider text-teal-800">
                {isHi
                  ? '✏️ बिल जांचें और सुधारें'
                  : '✏️ Editable Bill Review Screen'}
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                {items.length} {isHi ? 'सामान' : 'items'}
              </span>
            </div>

            {/* Shop Name & Bill Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="w-full">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1 mb-0.5">
                  <Store className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>
                    {isHi ? 'दुकान का नाम (Shop / Vendor Name)' : 'Shop / Vendor Name'}
                  </span>
                </label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="दुकान का नाम लिखें (वैकल्पिक)"
                  className="w-full px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div className="w-full">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1 mb-0.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>{isHi ? 'बिल की तारीख (Bill Date)' : 'Bill Date'}</span>
                </label>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  aria-label="Bill Date"
                  className="w-full px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-900"
                />
              </div>
            </div>

            {/* Editable Itemized Rows */}
            <div className="space-y-2.5 pb-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800">
                  {isHi
                    ? 'सामान की सूची (नाम, मात्रा, इकाई, भाव और कुल रकम):'
                    : 'Extracted Items (Item, Qty, Unit, Rate & Price):'}
                </span>
              </div>

              {items.map((row, idx) => {
                const prevHint = findPreviousItemRate(row.itemName, transactions);
                const rateColumnLabel = getRateColumnLabel(row.unit, lang);
                return (
                  <div
                    key={row.id}
                    className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-slate-500 shrink-0">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={row.itemName}
                        onChange={(e) =>
                          handleUpdateItemRow(row.id, 'itemName', e.target.value)
                        }
                        placeholder={
                          isHi
                            ? 'सामान का नाम लिखें'
                            : 'Item name'
                        }
                        aria-label={`Item ${idx + 1} name`}
                        className="flex-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 text-slate-900"
                      />
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItemRow(row.id)}
                          aria-label={`Remove item ${idx + 1}`}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {prevHint && (
                      <div className="pl-5">
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyPreviousRateHint(
                              row.id,
                              prevHint.rate,
                              prevHint.unit
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black cursor-pointer"
                        >
                          <span>
                            💡 पिछला भाव: ₹{prevHint.rate}/
                            {prevHint.unit === 'gm' || prevHint.unit === 'kg'
                              ? 'kg'
                              : formatUnitShort(prevHint.unit, lang)}{' '}
                            ({prevHint.dateLabel})
                          </span>
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5 whitespace-nowrap">
                          {isHi ? 'मात्रा (Qty)' : 'Qty'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={row.quantity || ''}
                          onChange={(e) =>
                            handleUpdateItemRow(row.id, 'quantity', e.target.value)
                          }
                          aria-label={`Item ${idx + 1} quantity`}
                          className="w-full px-2 py-1.5 text-xs font-bold font-mono rounded-lg border border-slate-300 text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5 whitespace-nowrap">
                          {isHi ? 'इकाई (Unit)' : 'Unit'}
                        </label>
                        <select
                          value={row.unit}
                          onChange={(e) =>
                            handleUpdateItemRow(row.id, 'unit', e.target.value)
                          }
                          aria-label={`Item ${idx + 1} unit`}
                          className="w-full px-1.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                        >
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u.value} value={u.value}>
                              {isHi ? u.labelHi : u.shortEn}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5 whitespace-nowrap truncate">
                          {rateColumnLabel}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={row.rate || ''}
                          onChange={(e) =>
                            handleUpdateItemRow(row.id, 'rate', e.target.value)
                          }
                          aria-label={`Item ${idx + 1} rate`}
                          className="w-full px-2 py-1.5 text-xs font-bold font-mono rounded-lg border border-slate-300 text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-emerald-700 mb-0.5 whitespace-nowrap">
                          Price (₹)
                        </label>
                        <input
                          ref={idx === 0 ? firstPriceInputRef : undefined}
                          type="number"
                          step="any"
                          value={row.amount || ''}
                          onChange={(e) =>
                            handleUpdateItemRow(row.id, 'amount', e.target.value)
                          }
                          aria-label={`Item ${idx + 1} price`}
                          className="w-full px-2 py-1.5 text-xs font-black font-mono rounded-lg border border-emerald-400 bg-emerald-50/40 text-emerald-900"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleAddItemRow}
                className="w-full py-2 px-3 rounded-xl border border-dashed border-teal-500 bg-teal-50/50 hover:bg-teal-100/60 text-teal-900 text-xs font-black flex items-center justify-center transition-colors cursor-pointer"
              >
                <span>+ Add More Items (और सामान जोड़ें)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Footer: Payment Mode, Total Bill Amount & Cancel / Save Actions */}
        <div className="shrink-0 px-4 py-3 border-t border-slate-200 bg-white space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentMode('CASH')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 border cursor-pointer ${
                  paymentMode === 'CASH'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>{isHi ? 'नकद' : 'Cash'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('UPI')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 border cursor-pointer ${
                  paymentMode === 'UPI'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{isHi ? 'ऑनलाइन (UPI)' : 'UPI / Bank'}</span>
              </button>
            </div>

            <div className="text-right">
              <span className="text-[10px] font-bold text-slate-500 block">
                {isHi ? 'कुल बिल रकम:' : 'Total Bill Amount:'}
              </span>
              <span className="text-lg sm:text-xl font-black font-mono text-emerald-700 tabular-nums">
                {formatIndianCurrency(totalBillAmount)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 cursor-pointer"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSaveScannedBill}
              disabled={!canSaveBill}
              className="px-5 py-2.5 text-xs sm:text-sm font-black text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-40 transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isHi ? 'हिसाब किताब में सेव करें' : 'Save to Hisab Kitab'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Full-Screen Zoom Modal when tapping receipt thumbnail */}
      {isPhotoZoomOpen && customFileCompression && (
        <div
          className="fixed inset-0 z-60 bg-black/85 flex flex-col items-center justify-center p-4"
          onClick={() => setIsPhotoZoomOpen(false)}
        >
          <div
            className="max-w-lg w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 text-white">
              <span className="text-xs font-bold">
                {isHi ? 'बिल फोटो प्रीव्यू' : 'Receipt Photo Preview'}
              </span>
              <button
                type="button"
                onClick={() => setIsPhotoZoomOpen(false)}
                className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={customFileCompression.record.dataUrl}
                alt="Zoomed receipt preview"
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
