import {
  enumeratePeriodDates,
  getPeriodKeyForDate,
  getPeriodRange,
  shiftMonthKey,
} from '../periods';

describe('Period date math with configurable monthStartDay (Phase 3 §3)', () => {
  it('computes standard calendar month range when monthStartDay is 1', () => {
    const range = getPeriodRange('2026-12', 1);
    expect(range.startDate).toBe('2026-12-01');
    expect(range.endDate).toBe('2026-12-31');
    expect(range.startIso).toBe('2026-12-01');
    expect(range.endIsoExclusive).toBe('2027-01-01');
    expect(range.rangeLabel).toBeNull();
    expect(enumeratePeriodDates(range)).toHaveLength(31);
  });

  it('computes payday cycle ranges when monthStartDay > 1 and clamps short months', () => {
    const payday25 = getPeriodRange('2026-11', 25);
    expect(payday25.startDate).toBe('2026-11-25');
    expect(payday25.endDate).toBe('2026-12-24');
    expect(payday25.endIsoExclusive).toBe('2026-12-25');
    expect(payday25.rangeLabel).toBe('Nov 25 – Dec 24');

    expect(getPeriodKeyForDate('2026-12-07', 25)).toBe('2026-11');
    expect(getPeriodKeyForDate('2026-12-25', 25)).toBe('2026-12');

    // Clamp 31st safely on February (non-leap 2026)
    const feb31 = getPeriodRange('2026-02', 31);
    expect(feb31.startDate).toBe('2026-02-28');
    expect(feb31.endDate).toBe('2026-03-30');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
  });
});
