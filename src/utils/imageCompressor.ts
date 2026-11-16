/**
 * Client-side Receipt Image Compressor & Storage
 * Fast HTML5 Canvas resize to max 720px at 0.65 JPEG quality (~35 KB base64)
 * Ensures sub-second Gemini Vision uploads and crisp Devanagari handwriting legibility.
 */

import { ReceiptFileRecord } from '../types';

const RECEIPT_STORAGE_PREFIX = 'hisab_kitab_receipt_';
const RECEIPT_INDEX_KEY = 'hisab_kitab_receipt_index';

export interface CompressionResult {
  receiptPath: string;
  base64Data: string;
  mimeType: string;
  record: ReceiptFileRecord;
}

const receiptMemoryStore = new Map<string, string>();

export class ImageCompressor {
  /**
   * Compresses an image File or Blob using HTML5 Canvas to 0.78 JPEG quality
   * Resizes dimensions to max 960px (~55-65 KB base64) so handwritten digits stay crisp & sharp
   */
  static async compressImageFile(
    file: File | Blob,
    maxDimension = 960,
    quality = 0.78
  ): Promise<CompressionResult> {
    const originalSizeBytes = file.size;
    const fileName = file instanceof File ? file.name : `receipt_${Date.now()}.jpg`;

    // Load into Image element with timeout protection so it never hangs
    const dataUrl = await this.readAsDataURL(file);
    const img = await this.loadImage(dataUrl);

    // Calculate dimensions (max 960px)
    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    // Render on canvas
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context not available');
    }

    // Fill background with white for clean receipt contrast
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Export compressed JPEG at 0.78 quality (~55-65 KB base64)
    const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
    const head = 'data:image/jpeg;base64,';
    const base64Data = compressedDataUrl.includes(',')
      ? compressedDataUrl.split(',')[1]
      : compressedDataUrl.replace(head, '');
    const compressedSizeBytes = Math.round((base64Data.length * 3) / 4);

    const id = `rcpt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const receiptPath = `receipts/${id}.jpg`;

    const record: ReceiptFileRecord = {
      id,
      fileName,
      compressedSizeBytes,
      originalSizeBytes,
      compressionRatio:
        originalSizeBytes > 0 ? (1 - compressedSizeBytes / originalSizeBytes) * 100 : 0,
      mimeType: 'image/jpeg',
      dataUrl: compressedDataUrl,
      uploadedAt: Date.now(),
    };

    // Store in Receipt Store (isolated from main DB)
    this.saveReceiptRecord(record);

    return {
      receiptPath,
      base64Data,
      mimeType: 'image/jpeg',
      record,
    };
  }

  /**
   * Produces a fast 960px 0.78 quality JPEG data URL (~55-65 KB) for Vision / OCR scanning
   */
  static async prepareHighResScanImage(
    file: File | Blob,
    maxDimension = 960,
    quality = 0.78
  ): Promise<{ dataUrl: string; base64Data: string; mimeType: string }> {
    const res = await this.compressImageFile(file, maxDimension, quality);
    return {
      dataUrl: res.record.dataUrl,
      base64Data: res.base64Data,
      mimeType: res.mimeType,
    };
  }

  static saveReceiptRecord(record: ReceiptFileRecord): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(`${RECEIPT_STORAGE_PREFIX}${record.id}`, JSON.stringify(record));
        const indexRaw = localStorage.getItem(RECEIPT_INDEX_KEY);
        const index: string[] = indexRaw ? JSON.parse(indexRaw) : [];
        if (!index.includes(record.id)) {
          index.push(record.id);
          localStorage.setItem(RECEIPT_INDEX_KEY, JSON.stringify(index));
        }
        return;
      }
    } catch (e) {
      console.warn('Receipt store warning:', e);
    }
    // Memory store fallback
    receiptMemoryStore.set(`${RECEIPT_STORAGE_PREFIX}${record.id}`, JSON.stringify(record));
    const indexRaw = receiptMemoryStore.get(RECEIPT_INDEX_KEY);
    const index: string[] = indexRaw ? JSON.parse(indexRaw) : [];
    if (!index.includes(record.id)) {
      index.push(record.id);
      receiptMemoryStore.set(RECEIPT_INDEX_KEY, JSON.stringify(index));
    }
  }

  static getReceiptRecord(receiptPathOrId: string): ReceiptFileRecord | null {
    try {
      const id = receiptPathOrId.replace(/^receipts\//, '').replace(/\.jpg$/, '');
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = localStorage.getItem(`${RECEIPT_STORAGE_PREFIX}${id}`);
        if (raw) return JSON.parse(raw);
      } else {
        const raw = receiptMemoryStore.get(`${RECEIPT_STORAGE_PREFIX}${id}`);
        if (raw) return JSON.parse(raw);
      }
    } catch {
      // Return null on error
    }
    return null;
  }

  static getAllReceipts(): ReceiptFileRecord[] {
    const list: ReceiptFileRecord[] = [];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const indexRaw = localStorage.getItem(RECEIPT_INDEX_KEY);
        const ids: string[] = indexRaw ? JSON.parse(indexRaw) : [];
        for (const id of ids) {
          const raw = localStorage.getItem(`${RECEIPT_STORAGE_PREFIX}${id}`);
          if (raw) list.push(JSON.parse(raw));
        }
        return list;
      }
    } catch {
      // return whatever gathered
    }
    const indexRaw = receiptMemoryStore.get(RECEIPT_INDEX_KEY);
    const ids: string[] = indexRaw ? JSON.parse(indexRaw) : [];
    for (const id of ids) {
      const raw = receiptMemoryStore.get(`${RECEIPT_STORAGE_PREFIX}${id}`);
      if (raw) list.push(JSON.parse(raw));
    }
    return list;
  }

  private static readAsDataURL(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Image file read timed out'));
      }, 5000);
      const reader = new FileReader();
      reader.onload = () => {
        clearTimeout(timer);
        resolve(reader.result as string);
      };
      reader.onerror = (err) => {
        clearTimeout(timer);
        reject(err);
      };
      reader.readAsDataURL(blob);
    });
  }

  private static loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Image decoding timed out'));
      }, 5000);
      const img = new Image();
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = (err) => {
        clearTimeout(timer);
        reject(err);
      };
      img.src = src;
    });
  }
}
