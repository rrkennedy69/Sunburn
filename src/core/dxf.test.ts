import { describe, expect, it } from 'vitest';
import type { FabricObject } from 'fabric';
import { objectContours } from '@/gcode/geometry';
import { parseDxf } from './dxf';

/** Build a DXF from entity definitions: [type, [code, value]...]. */
function dxf(entities: [string, ...[number, string | number][]][], units = 4): string {
  const lines: (string | number)[] = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, units, 0, 'ENDSEC'];
  lines.push(0, 'SECTION', 2, 'ENTITIES');
  for (const [type, ...codes] of entities) {
    lines.push(0, type);
    codes.forEach(([code, value]) => lines.push(code, value));
  }
  lines.push(0, 'ENDSEC', 0, 'EOF');
  return lines.join('\r\n');
}

function contours(objects: FabricObject[]) {
  return objects.flatMap((o) => objectContours(o));
}

function box(points: { x: number; y: number }[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

describe('core/dxf', () => {
  it('scales arcs of inch drawings once', () => {
    const objects = parseDxf(dxf([['ARC', [10, 5], [20, 5], [40, 1], [50, 0], [51, 180]]], 1));
    const b = box(contours(objects).flatMap((c) => c.points));
    expect(b.width).toBeCloseTo(50.8, 1);
    expect(b.height).toBeCloseTo(25.4, 1);
  });

  it('draws arcs that cross 0° smoothly', () => {
    const objects = parseDxf(dxf([['ARC', [10, 0], [20, 0], [40, 100], [50, 350], [51, 340]]]));
    const [arc] = contours(objects);
    const longest = Math.max(
      ...arc.points.slice(1).map((p, i) => Math.hypot(p.x - arc.points[i].x, p.y - arc.points[i].y)),
    );
    expect(longest).toBeLessThan(12);
  });

  it('keeps the arcs of polylines (bulges)', () => {
    // A 40 x 20 slot: two straight sides and two half circles of radius 10.
    const objects = parseDxf(
      dxf([[
        'LWPOLYLINE', [90, 4], [70, 1],
        [10, 0], [20, 0],
        [10, 40], [20, 0], [42, 1],
        [10, 40], [20, 20],
        [10, 0], [20, 20], [42, 1],
      ]]),
    );
    const b = box(contours(objects).flatMap((c) => c.points));
    expect(b.width).toBeCloseTo(60, 1);
    expect(b.height).toBeCloseTo(20, 1);
  });

  it('keeps bulges of old-style POLYLINE entities', () => {
    const objects = parseDxf(
      dxf([
        ['POLYLINE', [66, 1], [70, 0]],
        ['VERTEX', [10, 0], [20, 0], [42, -1]],
        ['VERTEX', [10, 20], [20, 0]],
        ['SEQEND'],
      ]),
    );
    const b = box(contours(objects).flatMap((c) => c.points));
    expect(b.width).toBeCloseTo(20, 1);
    expect(b.height).toBeCloseTo(10, 1);
  });

  it('reads drawings in feet', () => {
    const objects = parseDxf(dxf([['LINE', [10, 0], [20, 0], [11, 1], [21, 1]]], 2));
    expect(box(contours(objects).flatMap((c) => c.points)).width).toBeCloseTo(304.8, 1);
  });

  it('keeps circles concentric with the shapes around them', () => {
    const objects = parseDxf(
      dxf([
        ['LWPOLYLINE', [70, 1], [10, 0], [20, 0], [10, 40], [20, 0], [10, 40], [20, 40], [10, 0], [20, 40]],
        ['CIRCLE', [10, 20], [20, 20], [40, 5]],
        ['LINE', [10, 20], [20, 0], [11, 20], [21, 40]],
      ]),
    );
    const [square, circle, line] = contours(objects).map((c) => box(c.points));
    expect(circle.left + circle.width / 2 - square.left).toBeCloseTo(20, 1);
    expect(circle.top + circle.height / 2 - square.top).toBeCloseTo(20, 1);
    expect(line.left - square.left).toBeCloseTo(20, 1);
  });
});
