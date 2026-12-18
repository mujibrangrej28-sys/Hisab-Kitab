import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateShopCalculatorExpression,
  computePaavRateTotal,
  PAAV_QUICK_CHIPS,
} from './shopCalculator';

test('evaluateShopCalculatorExpression handles arithmetic, %, and floating-point drift without eval()', () => {
  assert.equal(evaluateShopCalculatorExpression('0.1 + 0.2'), 0.3);
  assert.equal(evaluateShopCalculatorExpression('250 + 375 - 120'), 505);
  assert.equal(evaluateShopCalculatorExpression('120 × 3 ÷ 2'), 180);
  assert.equal(evaluateShopCalculatorExpression('100 + 50 × 2'), 200);
  assert.equal(evaluateShopCalculatorExpression('200 + 10%'), 220);
  assert.equal(evaluateShopCalculatorExpression('200 - 15%'), 170);
  assert.equal(evaluateShopCalculatorExpression('200 × 10%'), 20);
  assert.equal(evaluateShopCalculatorExpression('50%'), 0.5);
  assert.equal(evaluateShopCalculatorExpression('50 / 0'), null);
});

test('computePaavRateTotal uses exact fractional grams (312.5g, 437.5g, 812.5g, 937.5g) cleanly', () => {
  const sawaPav = PAAV_QUICK_CHIPS.find((c) => c.id === 'sawa-paav');
  const pauneDo = PAAV_QUICK_CHIPS.find((c) => c.id === 'paune-do-paav');
  const sawaTeen = PAAV_QUICK_CHIPS.find((c) => c.id === 'sawa-3-paav');
  const pauneChar = PAAV_QUICK_CHIPS.find((c) => c.id === 'paune-4-paav');

  assert.equal(sawaPav?.exactGrams, 312.5);
  assert.equal(computePaavRateTotal(sawaPav!.exactGrams, 80), 25);

  assert.equal(pauneDo?.exactGrams, 437.5);
  assert.equal(computePaavRateTotal(pauneDo!.exactGrams, 80), 35);

  assert.equal(sawaTeen?.exactGrams, 812.5);
  assert.equal(computePaavRateTotal(sawaTeen!.exactGrams, 80), 65);

  assert.equal(pauneChar?.exactGrams, 937.5);
  assert.equal(computePaavRateTotal(pauneChar!.exactGrams, 80), 75);
});
