import test from 'node:test';
import assert from 'node:assert/strict';
import { formatIndianCurrency } from './formatters';

test('formatIndianCurrency correctly formats Indian Lakhs and Thousands', () => {
  // ₹ 500
  assert.equal(formatIndianCurrency(500), '₹ 500');

  // ₹ 1,000
  assert.equal(formatIndianCurrency(1000), '₹ 1,000');

  // ₹ 10,000
  assert.equal(formatIndianCurrency(10000), '₹ 10,000');

  // ₹ 1,00,000 (1 Lakh)
  assert.equal(formatIndianCurrency(100000), '₹ 1,00,000');

  // ₹ 1,25,000
  assert.equal(formatIndianCurrency(125000), '₹ 1,25,000');

  // ₹ 12,50,000 (12.5 Lakhs)
  assert.equal(formatIndianCurrency(1250000), '₹ 12,50,000');

  // ₹ 1,00,00,000 (1 Crore)
  assert.equal(formatIndianCurrency(10000000), '₹ 1,00,00,000');
});

test('formatIndianCurrency handles decimals and negative amounts', () => {
  assert.equal(formatIndianCurrency(-4500), '-₹ 4,500');
  assert.equal(formatIndianCurrency(2500.5, { showDecimals: true }), '₹ 2,500.50');
  assert.equal(formatIndianCurrency(0), '₹ 0');
});
