import test from 'node:test';
import assert from 'node:assert/strict';
import { ImageCompressor } from './imageCompressor';
import { ReceiptFileRecord } from '../types';

test('ImageCompressor saveReceiptRecord and getReceiptRecord isolation', () => {
  const dummyRecord: ReceiptFileRecord = {
    id: 'test_rcpt_001',
    fileName: 'reliance_bill.jpg',
    compressedSizeBytes: 145000,
    originalSizeBytes: 2400000,
    compressionRatio: 93.95,
    mimeType: 'image/jpeg',
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg...',
    uploadedAt: Date.now(),
  };

  ImageCompressor.saveReceiptRecord(dummyRecord);
  const retrieved = ImageCompressor.getReceiptRecord('receipts/test_rcpt_001.jpg');
  
  assert.ok(retrieved !== null, 'Retrieved record should not be null');
  assert.equal(retrieved?.id, 'test_rcpt_001');
  assert.equal(retrieved?.fileName, 'reliance_bill.jpg');
  assert.equal(retrieved?.compressedSizeBytes, 145000);
  assert.ok(retrieved?.compressionRatio > 90);
});
