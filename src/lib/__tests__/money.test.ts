import { formatCents, parseCents } from '../money';

describe('formatCents', () => {
  it('formats zero, whole units and fractions', () => {
    expect(formatCents(0)).toBe('0.00');
    expect(formatCents(5)).toBe('0.05');
    expect(formatCents(500)).toBe('5.00');
    expect(formatCents(123456)).toBe('1,234.56');
    expect(formatCents(-123456)).toBe('-1,234.56');
  });

  it('rejects non-integers instead of rounding money silently', () => {
    expect(() => formatCents(12.5)).toThrow(/safe integer/);
    expect(() => formatCents(Number.MAX_SAFE_INTEGER + 2)).toThrow(/safe integer/);
  });
});

describe('parseCents', () => {
  it('parses decimal strings into integer cents without floats', () => {
    expect(parseCents('12')).toBe(1200);
    expect(parseCents('12.3')).toBe(1230);
    expect(parseCents('12.34')).toBe(1234);
    expect(parseCents('-5.00')).toBe(-500);
    expect(parseCents('1,234.56')).toBe(123456);
    expect(parseCents(' 0.05 ')).toBe(5);
  });

  it('round-trips with formatCents', () => {
    for (const cents of [0, 1, 99, 100, 101, 123456789, -42]) {
      expect(parseCents(formatCents(cents))).toBe(cents);
    }
  });

  it('rejects >2 fraction digits and non-numeric input', () => {
    expect(() => parseCents('1.234')).toThrow(/Invalid amount/);
    expect(() => parseCents('abc')).toThrow(/Invalid amount/);
    expect(() => parseCents('')).toThrow(/Invalid amount/);
    expect(() => parseCents('12.34.56')).toThrow(/Invalid amount/);
  });
});
