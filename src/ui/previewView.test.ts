import { describe, expect, it } from 'vitest';
import { fitView, panBy, screenToBed, viewBoxOf, viewScale, zoomAt } from './previewView';

const bed = { width: 400, height: 300 };
const viewport = { width: 780, height: 500 };

describe('ui/previewView', () => {
  it('shows the whole bed at zoom 1', () => {
    expect(viewBoxOf(fitView(bed), bed)).toBe('0 0 400 300');
    expect(viewScale(fitView(bed), bed, viewport)).toBeCloseTo(500 / 300, 9);
  });

  it('takes the letterboxing into account', () => {
    // 400 mm take 666.7 px of 780, so the bed starts 56.7 px from the left.
    const corner = screenToBed(fitView(bed), { x: (780 - 400 * (500 / 300)) / 2, y: 0 }, bed, viewport);
    expect(corner.x).toBeCloseTo(0, 9);
    expect(corner.y).toBeCloseTo(0, 9);
  });

  it('keeps the point under the cursor while zooming (regression)', () => {
    let view = fitView(bed);
    const cursor = { x: 610, y: 90 };
    const before = screenToBed(view, cursor, bed, viewport);
    for (const factor of [1.1, 1.1, 3, 0.7]) {
      view = zoomAt(view, factor, cursor, bed, viewport);
      const after = screenToBed(view, cursor, bed, viewport);
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
    }
  });

  it('drags the picture along with the pointer at any zoom (regression)', () => {
    const view = zoomAt(fitView(bed), 8, { x: 200, y: 200 }, bed, viewport);
    const grabbed = screenToBed(view, { x: 300, y: 200 }, bed, viewport);
    const moved = panBy(view, 45, -30, bed, viewport);
    const after = screenToBed(moved, { x: 345, y: 170 }, bed, viewport);
    expect(after.x).toBeCloseTo(grabbed.x, 9);
    expect(after.y).toBeCloseTo(grabbed.y, 9);
  });

  it('stays within the zoom limits', () => {
    const cursor = { x: 1, y: 1 };
    expect(zoomAt(fitView(bed), 1e9, cursor, bed, viewport).zoom).toBe(400);
    expect(zoomAt(fitView(bed), 1e-9, cursor, bed, viewport).zoom).toBe(0.1);
  });
});
