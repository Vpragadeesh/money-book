import {
  BORDER_WIDTH,
  BORDER_WIDTH_COMPACT,
  COLORS,
  MIN_TOUCH_TARGET,
  PRESS_OFFSET,
  RADIUS,
  SHADOW_OFFSET,
} from '../tokens';

describe('Phase 1 design tokens (§2)', () => {
  it('matches the spec palette exactly (light)', () => {
    expect(COLORS.light).toMatchObject({
      bgCanvas: '#F4F1EA',
      bgSurface: '#FFFFFF',
      inkPrimary: '#121212',
      accentIncome: '#C6F135',
      accentExpense: '#FF5E5B',
      accentTransfer: '#38DBFF',
      accentCta: '#FFD100',
      accentSecondary: '#D4A5FF',
    });
  });

  it('matches the spec palette exactly (OLED dark)', () => {
    expect(COLORS.dark).toMatchObject({
      bgCanvas: '#000000',
      bgSurface: '#141414',
      inkPrimary: '#F4F1EA',
      accentIncome: '#00E599',
      accentExpense: '#FF4D4D',
      accentTransfer: '#3B82F6',
      accentCta: '#FFE600',
      accentSecondary: '#C084FC',
    });
  });

  it('matches spec geometry: 3dp borders, 4dp shadow, 3dp press, ≤8dp radius, 48dp targets', () => {
    expect(BORDER_WIDTH).toBe(3);
    expect(BORDER_WIDTH_COMPACT).toBe(2);
    expect(SHADOW_OFFSET).toBe(4);
    expect(PRESS_OFFSET).toBe(3);
    expect(MIN_TOUCH_TARGET).toBe(48);
    expect(Math.max(...Object.values(RADIUS))).toBeLessThanOrEqual(8);
  });
});
