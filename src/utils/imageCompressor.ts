/**
 * Client-side Receipt Image Compressor & Storage
 * Ensures zero uncompressed base64 bloat inside the primary database.
 * Emulates flutter_image_compress on-device behavior.
 */

import { ReceiptFileRecord } from '../types';

const RECEIPT_STORAGE_PREFIX = 'hisab_kitab_receipt_';
const RECEIPT_INDEX_KEY = 'hisab_kitab_receipt_index';

export interface CompressionResult {
  receiptPath: string;
  record: ReceiptFileRecord;
}

const receiptMemoryStore = new Map<string, string>();

export class ImageCompressor {

  /**
   * Compresses an image File or Blob using HTML5 Canvas to 70% JPEG quality
   * Resizes large dimensions to max 1280px for optimal mobile storage
   */
  static async compressImageFile(
    file: File | Blob,
    maxDimension = 1280,
    quality = 0.72
  ): Promise<CompressionResult> {
    const originalSizeBytes = file.size;
    const fileName = file instanceof File ? file.name : `receipt_${Date.now()}.jpg`;

    // Load into Image element
    const dataUrl = await this.readAsDataURL(file);
    const img = await this.loadImage(dataUrl);

    // Calculate dimensions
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
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context not available');
    }

    // Fill background with white for clean receipt contrast
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    // Export compressed JPEG
    const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
    const head = 'data:image/jpeg;base64,';
    const compressedSizeBytes = Math.round(((compressedDataUrl.length - head.length) * 3) / 4);

    const id = `rcpt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const receiptPath = `receipts/${id}.jpg`;

    const record: ReceiptFileRecord = {
      id,
      fileName,
      compressedSizeBytes,
      originalSizeBytes,
      compressionRatio: originalSizeBytes > 0 ? (1 - compressedSizeBytes / originalSizeBytes) * 100 : 0,
      mimeType: 'image/jpeg',
      dataUrl: compressedDataUrl,
      uploadedAt: Date.now(),
    };

    // Store in Receipt Store (isolated from main DB)
    this.saveReceiptRecord(record);

    return {
      receiptPath,
      record,
    };
  }

  /**
   * Produces a 1600px contrast-enhanced JPEG data URL specifically for Vision / OCR scanning
   * while keeping the stored transaction thumbnail lightweight.
   */
  static async prepareHighResScanImage(
    file: File | Blob,
    maxDimension = 1600,
    quality = 0.86
  ): Promise<{ dataUrl: string; base64Data: string; mimeType: string }> {
    const rawDataUrl = await this.readAsDataURL(file);
    const img = await this.loadImage(rawDataUrl);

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

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const prefix = 'data:image/jpeg;base64,';
      return {
        dataUrl: rawDataUrl,
        base64Data: rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl.replace(prefix, ''),
        mimeType: 'image/jpeg',
      };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    if ('filter' in ctx) {
      ctx.filter = 'contrast(1.22) brightness(1.03)';
    }
    ctx.drawImage(img, 0, 0, width, height);

    const enhancedDataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64Data = enhancedDataUrl.split(',')[1] || '';

    return {
      dataUrl: enhancedDataUrl,
      base64Data,
      mimeType: 'image/jpeg',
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
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  private static loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }
}
