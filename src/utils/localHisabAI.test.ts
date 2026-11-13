import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLocalHisabText,
  parseMultilingualReceiptText,
} from './localHisabAI';

test('parseLocalHisabText: "Sharma dukan se 20 kilo shakkar 880 rupaye me cash laye"', () => {
  const res = parseLocalHisabText(
    'Sharma dukan se 20 kilo shakkar 880 rupaye me cash laye'
  );
  assert.equal(res.shopName, 'Sharma dukan');
  assert.equal(res.itemName, 'shakkar');
  assert.equal(res.quantity, 20);
  assert.equal(res.unit, 'kg');
  assert.equal(res.amount, 880);
  assert.equal(res.rate, 44);
  assert.equal(res.paymentMode, 'CASH');
  assert.equal(res.walletSuggestion, 'Cash');
  assert.equal(res.type, 'EXPENSE');
  assert.equal(res.items?.length, 1);
  assert.equal(res.items?.[0].itemName, 'shakkar');
  assert.equal(res.items?.[0].quantity, 20);
  assert.equal(res.items?.[0].unit, 'kg');
  assert.equal(res.items?.[0].rate, 44);
  assert.equal(res.items?.[0].amount, 880);
});

test('parseLocalHisabText: Hindi Devanagari "शर्मा दुकान से 20 किलो शक्कर 880 में"', () => {
  const res = parseLocalHisabText('शर्मा दुकान से 20 किलो शक्कर 880 में');
  assert.equal(res.shopName, 'शर्मा दुकान');
  assert.equal(res.itemName, 'शक्कर');
  assert.equal(res.quantity, 20);
  assert.equal(res.unit, 'kg');
  assert.equal(res.amount, 880);
  assert.equal(res.rate, 44);
  assert.equal(res.type, 'EXPENSE');
});

test('parseLocalHisabText: Rate-based calculation "Gupta kirana se 5 kg aata 45 ke bhav se gpay"', () => {
  const res = parseLocalHisabText('Gupta kirana se 5 kg aata 45 ke bhav se gpay');
  assert.equal(res.shopName, 'Gupta kirana');
  assert.equal(res.itemName, 'aata');
  assert.equal(res.quantity, 5);
  assert.equal(res.unit, 'kg');
  assert.equal(res.rate, 45);
  assert.equal(res.amount, 225);
  assert.equal(res.paymentMode, 'UPI');
});

test('parseMultilingualReceiptText: parses Hindi and English itemized receipt lines', () => {
  const sampleText = `शर्मा किराना स्टोर
Date: 2026-11-13
शक्कर 20 किलो = ₹880
चाय पत्ती 2 पैकेट = ₹240
Atta 5 kg @ 48 = ₹240
Total: ₹1360`;

  const parsed = parseMultilingualReceiptText(sampleText);
  assert.equal(parsed.shopName, 'शर्मा किराना स्टोर');
  assert.equal(parsed.dateStr, '2026-11-13');
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.items[0].itemName, 'शक्कर');
  assert.equal(parsed.items[0].quantity, 20);
  assert.equal(parsed.items[0].unit, 'kg');
  assert.equal(parsed.items[0].rate, 44);
  assert.equal(parsed.items[0].amount, 880);
  assert.equal(parsed.totalAmount, 1360);
});
