import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMathExpression, hasMathOperators } from './mathEval';

test('evaluateMathExpression calculates addition, subtraction, and multiplication expressions', () => {
  assert.equal(evaluateMathExpression('50+120+30'), 200);
  assert.equal(evaluateMathExpression('500-150'), 350);
  assert.equal(evaluateMathExpression('120×3'), 360);
  assert.equal(evaluateMathExpression('100 + 50 * 2'), 200);
  assert.equal(evaluateMathExpression('५०+१२०+३०'), 200);
  assert.equal(evaluateMathExpression('250+'), 250);
  assert.equal(hasMathOperators('50+120+30'), true);
  assert.equal(hasMathOperators('250'), false);
});
