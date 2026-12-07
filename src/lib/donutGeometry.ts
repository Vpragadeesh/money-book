export interface DonutSliceInput {
  id: string;
  value: number;
  color: string;
  label: string;
}

export interface DonutSliceArc extends DonutSliceInput {
  startDeg: number;
  sweepDeg: number;
  midDeg: number;
  shareTenths: number;
}

/**
 * Convert positive slice values into contiguous clockwise arcs starting at 12 o'clock (0°)
 * whose angles sum to 360° and whose tenths-of-percent shares sum to 1000 (100.0%).
 */
export function buildDonutArcs(slices: DonutSliceInput[]): DonutSliceArc[] {
  const positive = slices.filter((s) => s.value > 0);
  const total = positive.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0 || positive.length === 0) return [];

  // Allocate tenths of a percent via largest-remainder
  const exactTenths = positive.map((s) => (s.value * 1000) / total);
  const flooredTenths = exactTenths.map((v) => Math.floor(v));
  let remainderTenths = 1000 - flooredTenths.reduce((sum, v) => sum + v, 0);
  const order = exactTenths
    .map((v, idx) => ({ idx, frac: v - flooredTenths[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
  for (let i = 0; i < order.length && remainderTenths > 0; i += 1) {
    flooredTenths[order[i].idx] += 1;
    remainderTenths -= 1;
  }

  let cursorDeg = 0;
  return positive.map((slice, idx) => {
    const isLast = idx === positive.length - 1;
    const sweepDeg = isLast ? 360 - cursorDeg : (slice.value / total) * 360;
    const startDeg = cursorDeg;
    const midDeg = startDeg + sweepDeg / 2;
    cursorDeg += sweepDeg;
    return {
      ...slice,
      startDeg,
      sweepDeg,
      midDeg,
      shareTenths: flooredTenths[idx],
    };
  });
}

/**
 * Given a tap at `(x, y)` relative to the chart box centered at `(center, center)`,
 * return the index of the hit slice or `-1` if the tap landed in the center hole or outside.
 */
export function hitTestDonutArc(
  x: number,
  y: number,
  center: number,
  innerRadius: number,
  outerRadius: number,
  arcs: DonutSliceArc[],
): number {
  const dx = x - center;
  const dy = y - center;
  const radius = Math.hypot(dx, dy);
  if (radius < innerRadius || radius > outerRadius) {
    return -1;
  }

  // Convert Cartesian (dx, dy) to clockwise degrees from 12 o'clock (0..360)
  const rawDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const angleDeg = (rawDeg + 360) % 360;

  return arcs.findIndex(
    (arc) => angleDeg >= arc.startDeg && angleDeg <= arc.startDeg + arc.sweepDeg,
  );
}
