import { afterEach, describe, expect, it, vi } from 'vitest';
import { FabricImage, Path, Polyline, Rect, type FabricObject } from 'fabric';
import { DEFAULT_CUT_SETTINGS, createLayer, type CutSettings } from '@/types/document';
import { simulateGcode, type SimMove } from '@/test/gcodeSim';
import { DEFAULT_DEVICE, DEFAULT_OPTIMIZATION, type DeviceConfig, type OptimizationSettings } from './types';
import { applyPowerRamp, rasterRows, type RasterOptions } from './geometry';
import { buildJob } from './job';

/** Top-left origin keeps G-code coordinates equal to document coordinates. */
const DEVICE: DeviceConfig = { ...DEFAULT_DEVICE, origin: 'top-left', maxS: 1000 };

async function run(
  objects: FabricObject[],
  settings: Partial<CutSettings>,
  device: Partial<DeviceConfig> = {},
  optimization: Partial<OptimizationSettings> = {},
) {
  const layer = {
    ...createLayer(0),
    id: 'L1',
    settings: { ...DEFAULT_CUT_SETTINGS, passes: 1, overscan: 0, ...settings },
  };
  objects.forEach((o) => o.set('layerId', layer.id));
  const plan = await buildJob({
    objects,
    layers: [layer],
    bed: { width: 400, height: 400 },
    device: { ...DEVICE, ...device },
    optimization: { ...DEFAULT_OPTIMIZATION, ...optimization },
  });
  return { plan, sim: simulateGcode(plan.gcode) };
}

function square(left: number, top: number, size: number): Rect {
  return new Rect({ left, top, width: size, height: size, strokeWidth: 0 });
}

const length = (m: SimMove) => Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y);
const isDiagonal = (m: SimMove) =>
  Math.abs(m.to.x - m.from.x) > 1e-6 && Math.abs(m.to.y - m.from.y) > 1e-6;
const centre = (m: SimMove) => ({ x: (m.from.x + m.to.x) / 2, y: (m.from.y + m.to.y) / 2 });

describe('line cuts', () => {
  it('never burns across the part on later passes', async () => {
    // Approached from the origin the start is rotated away from the original
    // first vertex, which later passes still travelled to.
    const { sim } = await run(
      [square(0, 0, 5), square(100, 100, 20)],
      { mode: 'line', passes: 3 },
    );
    expect(sim.lit.length).toBeGreaterThanOrEqual(24);
    expect(sim.lit.filter(isDiagonal)).toEqual([]);
  });

  it('returns to the cutting feed after stepping Z between passes', async () => {
    const { sim } = await run(
      [square(10, 10, 20)],
      { mode: 'line', passes: 2, speed: 20, zStepPerPass: -1 },
      { zAxisEnabled: true, zFeedRate: 100 },
    );
    expect(new Set(sim.lit.map((m) => m.feed))).toEqual(new Set([1200]));
  });

  it('leaves open paths alone when overcut is set', async () => {
    const open = new Polyline(
      [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }],
      { left: 10, top: 10, fill: 'transparent', strokeWidth: 0 },
    );
    const { sim } = await run([open], { mode: 'line', overcut: 2 });
    expect(sim.lit.filter(isDiagonal)).toEqual([]);
    expect(sim.lit.reduce((sum, m) => sum + length(m), 0)).toBeCloseTo(100, 3);
  });

  it('follows the contour with the overcut', async () => {
    const { sim } = await run([square(10, 10, 20)], { mode: 'line', overcut: 3 });
    for (const m of sim.lit) {
      for (const p of [m.from, m.to]) {
        expect(p.x).toBeGreaterThanOrEqual(10 - 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(10 - 1e-6);
        expect(p.x).toBeLessThanOrEqual(30 + 1e-6);
        expect(p.y).toBeLessThanOrEqual(30 + 1e-6);
      }
    }
    expect(sim.lit.reduce((sum, m) => sum + length(m), 0)).toBeCloseTo(83, 3);
  });

  it('puts positive leads outside whatever the path winding', async () => {
    for (const d of ['M10 10 L30 10 L30 30 L10 30 Z', 'M10 10 L10 30 L30 30 L30 10 Z']) {
      const { sim } = await run(
        [new Path(d, { fill: 'transparent', strokeWidth: 0 })],
        { mode: 'line', leadIn: true, leadInLength: 4, leadAngle: 90, leadStyle: 'line' },
      );
      const lead = sim.lit[0];
      const outside =
        lead.from.x < 10 - 1 || lead.from.y < 10 - 1 || lead.from.x > 31 || lead.from.y > 31;
      expect(outside, d).toBe(true);
    }
  });

  it('keeps the Cut Through beam on at the chosen power while dwelling', async () => {
    const { sim } = await run(
      [square(10, 10, 20)],
      { mode: 'line', power: 50, startPause: 200, endPause: 300, cutThrough: true, pausePower: 30 },
      { laserMode: 'M4' },
    );
    expect(sim.dwells).toEqual([
      { seconds: 0.2, s: 300 },
      { seconds: 0.3, s: 300 },
    ]);
    expect(new Set(sim.lit.map((m) => m.s))).toEqual(new Set([500]));
  });
});

describe('fills', () => {
  it('keeps the laser off during overscan', async () => {
    const { sim } = await run([square(50, 50, 20)], {
      mode: 'fill', interval: 1, overscan: 5, power: 40,
    });
    expect(sim.lit.length).toBeGreaterThan(15);
    for (const m of sim.lit) {
      expect(Math.min(m.from.x, m.to.x)).toBeGreaterThanOrEqual(50 - 1e-3);
      expect(Math.max(m.from.x, m.to.x)).toBeLessThanOrEqual(70 + 1e-3);
    }
    // The head still travels past the edge at the engraving feed.
    expect(Math.max(...sim.moves.map((m) => m.to.x))).toBeCloseTo(75, 3);
  });

  it('ramps only near the ends of a fill line', async () => {
    const { sim } = await run([square(50, 50, 40)], {
      mode: 'fill', interval: 2, power: 80, minPower: 10, rampLength: 5,
    });
    const full = sim.lit.filter((m) => m.s === 800);
    expect(full.length).toBeGreaterThan(10);
    expect(Math.max(...full.map(length))).toBeCloseTo(30, 1);
    expect(sim.lit.some((m) => m.s < 300)).toBe(true);
  });

  it('follows the travel direction with the scan offset', async () => {
    const { sim } = await run([square(50, 50, 20)], {
      mode: 'fill', interval: 1, scanOffset: 0.5, bidirectional: true,
    });
    const starts = sim.lit.map((m) => Math.sign(m.to.x - m.from.x) * (m.from.x - 60));
    // Relative to the middle, every line starts half a millimetre late.
    starts.forEach((v) => expect(v).toBeCloseTo(-9.5, 3));
  });

  it('fills the whole scan line when it touches the tip of a notch', async () => {
    const notched = new Path('M50 50 L60 60 L70 50 L70 70 L50 70 Z', { strokeWidth: 0 });
    const { sim } = await run([notched], { mode: 'fill', interval: 0.9 });
    const middle = sim.lit.filter((m) => Math.abs(m.from.y - 60) < 1e-6);
    expect(middle.reduce((sum, m) => sum + length(m), 0)).toBeCloseTo(20, 2);
  });

  it('keeps offset fill out of holes', async () => {
    const ring = new Path(
      'M50 50 L90 50 L90 90 L50 90 Z M62 62 L62 78 L78 78 L78 62 Z',
      { strokeWidth: 0, fillRule: 'evenodd' },
    );
    const { sim } = await run([ring], { mode: 'offsetFill', offsetDistance: 2 });
    const inside = sim.lit.map(centre).filter((c) => c.x > 63 && c.x < 77 && c.y > 63 && c.y < 77);
    expect(inside).toEqual([]);
    expect(sim.lit.length).toBeGreaterThan(8);
  });
});

describe('cut order', () => {
  /** Index of the first lit move of each square, by its size. */
  function order(sim: ReturnType<typeof simulateGcode>, boxes: [number, number, number][]) {
    return boxes.map(([left, top, size]) =>
      sim.lit.findIndex(
        (m) =>
          Math.abs(length(m) - size) < 1e-6 &&
          m.from.x >= left - 1e-6 && m.from.x <= left + size + 1e-6 &&
          m.from.y >= top - 1e-6 && m.from.y <= top + size + 1e-6,
      ),
    );
  }

  it('cuts holes before the outline that frees the part', async () => {
    const boxes: [number, number, number][] = [[10, 10, 100], [80, 80, 9], [60, 20, 8]];
    const { sim } = await run(boxes.map((b) => square(...b)), { mode: 'line' });
    const [outer, a, b] = order(sim, boxes);
    expect(outer).toBeGreaterThan(a);
    expect(outer).toBeGreaterThan(b);
  });

  it('honours the direction order while travel optimisation is on', async () => {
    const boxes: [number, number, number][] = [[10, 200, 11], [200, 10, 12], [10, 100, 13]];
    const { sim } = await run(boxes.map((b) => square(...b)), { mode: 'line' }, {}, {
      cutInDirectionOrder: 'bottomTop',
    });
    const [bottom, top, middle] = order(sim, boxes);
    expect(bottom).toBeLessThan(middle);
    expect(middle).toBeLessThan(top);
  });
});

describe('raster rows', () => {
  const OPTIONS: RasterOptions = {
    interval: 1, power: 100, minPower: 0, dither: 'threshold', bidirectional: true, negative: false,
    dotWidthCorrection: 0, passThrough: false, rampLength: 0, rampOuter: false, cellsPerInch: 5,
    halftoneAngle: 0,
  };

  afterEach(() => vi.restoreAllMocks());

  /** Fake 2D context: every canvas reads back `dark(x, y)` as black pixels. */
  function stubCanvas(dark: (x: number, y: number) => boolean) {
    let top = 0;
    const transform = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      setTransform: transform,
      transform,
      drawImage: (_el: unknown, _sx: number, sy = 0) => { top = sy; },
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const v = dark(x, y + top) ? 0 : 255;
            data.set([v, v, v, 255], (y * w + x) * 4);
          }
        }
        return { data };
      },
    } as never);
    return transform;
  }

  function image(size = 20, extra: object = {}): FabricImage {
    const el = document.createElement('img');
    Object.defineProperty(el, 'naturalWidth', { value: size });
    Object.defineProperty(el, 'naturalHeight', { value: size });
    return new FabricImage(el, { left: 0, top: 0, width: size, height: size, ...extra });
  }

  /** Lit X extent of a row. */
  function litSpan(row: { points: { x: number }[]; powers: number[] }): [number, number] {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 1; i < row.points.length; i += 1) {
      if (row.powers[i - 1] <= 0) continue;
      min = Math.min(min, row.points[i - 1].x, row.points[i].x);
      max = Math.max(max, row.points[i - 1].x, row.points[i].x);
    }
    return [min, max];
  }

  it('burns the same columns in both scan directions', () => {
    stubCanvas((x) => x >= 5 && x < 10);
    const rows = rasterRows(image(), OPTIONS);
    expect(rows[0].points[0].x).toBeLessThan(rows[0].points[1].x);
    expect(rows[1].points[0].x).toBeGreaterThan(rows[1].points[1].x);
    expect(litSpan(rows[0])).toEqual([5, 10]);
    expect(litSpan(rows[1])).toEqual([5, 10]);
  });

  it('prints solid black in halftone mode', () => {
    stubCanvas(() => true);
    const rows = rasterRows(image(), { ...OPTIONS, dither: 'halftone' });
    const powers = rows.flatMap((r) => r.powers.slice(0, -1));
    expect(powers.filter((p) => p === 0)).toHaveLength(0);
  });

  it('keeps blank areas dark when a ramp is set', () => {
    stubCanvas((x) => x >= 8 && x < 12);
    const rows = rasterRows(image(), { ...OPTIONS, minPower: 20, rampLength: 3 });
    rows.forEach((row) => expect(litSpan(row)).toEqual([8, 12]));
  });

  it('draws a rotated image through its transform', () => {
    const transform = stubCanvas(() => true);
    rasterRows(image(20, { angle: 30 }), OPTIONS);
    expect(transform).toHaveBeenCalled();
    const [a, b] = transform.mock.calls[0] as number[];
    expect(Math.atan2(b, a) * (180 / Math.PI)).toBeCloseTo(30, 3);
  });

  it('warns when a big image is engraved coarser than asked', async () => {
    stubCanvas(() => true);
    const { plan } = await run([image(20, { scaleX: 10, scaleY: 10 })], {
      mode: 'image', interval: 0.1, dither: 'threshold',
    });
    expect(plan.warnings.join(' ')).toMatch(/0\.28 mm/);
  });

  it('ramps symmetrically', () => {
    const points = Array.from({ length: 11 }, (_, i) => ({ x: i, y: 0 }));
    const powers = points.map(() => 100);
    applyPowerRamp(points, powers, 100, 0, 4);
    const moves = powers.slice(0, 10);
    expect(moves).toEqual([...moves].reverse());
    expect(moves[5]).toBe(100);
  });
});
