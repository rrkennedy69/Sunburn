import { describe, expect, it } from 'vitest';
import { offsetPolygonPoints } from './offset';

/** Shortest distance from a point to a closed polygon's outline. */
function toOutline(p: { x: number; y: number }, polygon: { x: number; y: number }[]): number {
  return Math.min(
    ...polygon.map((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
      const c = Math.min(1, Math.max(0, t));
      return Math.hypot(p.x - a.x - dx * c, p.y - a.y - dy * c);
    }),
  );
}

describe('geometry/offset sharp corners', () => {
  // The corner at (100, 0) is about 17°, sharper than the mitre limit.
  const wedge = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 30 },
  ];

  it.each([
    ['clockwise', wedge],
    ['counter-clockwise', [...wedge].reverse()],
  ])('keeps every inner point the full distance away (%s)', (_name, points) => {
    const inner = offsetPolygonPoints(points, -3);
    for (const p of inner) expect(toOutline(p, points)).toBeCloseTo(3, 6);
  });

  it.each([
    ['clockwise', wedge],
    ['counter-clockwise', [...wedge].reverse()],
  ])('never comes closer than the distance outside (%s)', (_name, points) => {
    const outer = offsetPolygonPoints(points, 3);
    outer.forEach((a, i) => {
      const b = outer[(i + 1) % outer.length];
      for (let t = 0; t < 1; t += 0.05) {
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        expect(toOutline(p, points)).toBeGreaterThan(2.95);
      }
    });
  });
});
