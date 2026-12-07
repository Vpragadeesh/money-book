import { COLORS, MIN_TOUCH_TARGET } from '../tokens';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const linearize = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = hexToRgb(hex).map(linearize);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Phase 7 WCAG Contrast & Touch-Target Audit', () => {
  it('enforces >= 48dp touch targets', () => {
    expect(MIN_TOUCH_TARGET).toBeGreaterThanOrEqual(48);
  });

  it('meets WCAG AA (>= 4.5:1) contrast across all light and dark theme pairs', () => {
    for (const mode of ['light', 'dark'] as const) {
      const palette = COLORS[mode];
      expect(contrastRatio(palette.inkPrimary, palette.bgCanvas)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(palette.inkPrimary, palette.bgSurface)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(palette.inkOnAccent, palette.accentIncome)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.inkOnAccent, palette.accentExpense)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.inkOnAccent, palette.accentTransfer)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(palette.inkOnAccent, palette.accentCta)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.inkOnAccent, palette.accentSecondary)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});
