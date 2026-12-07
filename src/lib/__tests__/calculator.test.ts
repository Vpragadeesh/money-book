import {
  applyCalculatorKey,
  evaluateExpression,
  evaluateToCents,
  hasPendingOperator,
} from '../calculator';

describe('CalculatorEngine (Phase 3 §2)', () => {
  it('evaluates inline expressions with operator precedence without eval()', () => {
    expect(evaluateExpression('450 / 3 + 50')).toBe(200);
    expect(evaluateExpression('450 ÷ 3 + 50')).toBe(200);
    expect(evaluateExpression('10 + 2 × 5 - 3')).toBe(17);
    expect(evaluateExpression('12.50 × 2 + 4.25')).toBeCloseTo(29.25, 6);
    expect(evaluateExpression('-10 + 25')).toBe(15);
  });

  it('converts evaluated expressions to exact integer cents', () => {
    expect(evaluateToCents('450 / 3 + 50')).toBe(20_000);
    expect(evaluateToCents('19.99 + 0.01')).toBe(2_000);
    expect(evaluateToCents('100 ÷ 3')).toBe(3_333);
    expect(evaluateToCents('0')).toBe(0);
  });

  it('rejects division by zero and malformed syntax', () => {
    expect(() => evaluateExpression('100 ÷ 0')).toThrow(/zero/i);
    expect(() => evaluateExpression('')).toThrow();
    expect(() => evaluateExpression('12 +')).toThrow();
    expect(() => evaluateExpression('12abc')).toThrow();
  });

  it('handles keypad key sequence cleanly via applyCalculatorKey', () => {
    let expr = '0';
    for (const key of ['4', '5', '0', '÷', '3', '+', '5', '0']) {
      expr = applyCalculatorKey(expr, key);
    }
    expect(expr).toBe('450÷3+50');
    expect(hasPendingOperator(expr)).toBe(true);

    expr = applyCalculatorKey(expr, '=');
    expect(expr).toBe('200');
    expect(hasPendingOperator(expr)).toBe(false);

    expr = applyCalculatorKey(expr, '⌫');
    expect(expr).toBe('20');

    expr = applyCalculatorKey(expr, '.');
    expr = applyCalculatorKey(expr, '.'); // duplicate dot ignored
    expr = applyCalculatorKey(expr, '5');
    expect(expr).toBe('20.5');

    expect(applyCalculatorKey(expr, 'C')).toBe('0');
  });
});
