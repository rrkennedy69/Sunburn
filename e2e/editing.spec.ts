import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { createTestProfile, dismissWelcome, launchEnv, removeTestProfile } from './helpers';

/**
 * Editing operations checked by geometry: every test puts shapes at known
 * places, runs one command and reads back where things ended up, in mm.
 */
const repoRoot = path.resolve(__dirname, '..');

let app: ElectronApplication;
let page: Page;
let profile: string;

/** left, top, width, height */
type Box = [number, number, number, number];

test.beforeAll(async () => {
  profile = createTestProfile();
  app = await electron.launch({ args: [repoRoot, '--no-sandbox'], env: launchEnv(profile) });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await dismissWelcome(page);
  await page.waitForFunction(() => '__openburn' in window);
});

test.afterAll(async () => {
  await app?.close();
  removeTestProfile(profile);
});

const svg = (body: string, attrs = 'width="200mm" height="200mm" viewBox="0 0 200 200"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
const rect = ([x, y, w, h]: Box) =>
  `<path d="M${x} ${y}h${w}v${h}h${-w}z" fill="none" stroke="black"/>`;

/* eslint-disable @typescript-eslint/no-explicit-any */
const run = <A>(fn: (c: any, arg: A) => unknown, arg?: A): Promise<any> =>
  page.evaluate(
    ([source, value]) =>
      // eslint-disable-next-line no-new-func
      new Function('c', 'arg', `return (${source})(c, arg)`)((window as any).__openburn, value),
    [fn.toString(), arg] as const,
  );

/** Start over with these boxes on the canvas, all selected. */
async function place(boxes: Box[]): Promise<void> {
  await run((c) => c.newDocument());
  await expect.poll(() => run((c) => c.canvas.getObjects().length)).toBe(0);
  await run(async (c, source) => {
    await c.importSvg(source);
    c.ungroup();
  }, svg(boxes.map(rect).join('')));
  await expect.poll(() => run((c) => c.canvas.getObjects().length)).toBe(boxes.length);
}

/** Geometry of every object, without the stroke, sorted by position. */
async function boxes(): Promise<Box[]> {
  const list: Box[] = await run((c) =>
    c.canvas.getObjects().map((o: any) => {
      o.setCoords();
      const r = o.getBoundingRect();
      // The editor reads left/top as the edge of the geometry (see bounds.ts).
      const s = o.strokeWidth ?? 0;
      return [r.left, r.top, r.width - s, r.height - s].map((n) => Math.round(n) + 0);
    }),
  );
  return list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

test('an SVG keeps its real size when the artwork is smaller than the page', async () => {
  await place([[10, 20, 30, 40]]);
  expect(await boxes()).toEqual([[10, 20, 30, 40]]);

  await place([
    [10, 10, 20, 20],
    [50, 50, 20, 20],
  ]);
  expect(await boxes()).toEqual([
    [10, 10, 20, 20],
    [50, 50, 20, 20],
  ]);
});

test('duplicating several objects pastes them next to the originals', async () => {
  await place([
    [100, 100, 20, 20],
    [150, 100, 20, 20],
  ]);
  await run((c) => c.duplicateSelection());
  await expect.poll(async () => (await boxes()).length).toBe(4);
  expect(await boxes()).toEqual([
    [100, 100, 20, 20],
    [110, 110, 20, 20],
    [150, 100, 20, 20],
    [160, 110, 20, 20],
  ]);
});

test('a grid array of several objects keeps the spacing', async () => {
  await place([
    [20, 20, 10, 10],
    [40, 20, 10, 10],
  ]);
  await run((c) => c.arrayGrid(2, 1, 0, 30));
  await expect.poll(async () => (await boxes()).length).toBe(4);
  expect(await boxes()).toEqual([
    [20, 20, 10, 10],
    [20, 50, 10, 10],
    [40, 20, 10, 10],
    [40, 50, 10, 10],
  ]);
});

test('a circular array places the copies on one circle through the original', async () => {
  await place([[130, 95, 10, 10]]);
  await run((c) => c.arrayCircular(4, 35, 0));
  await expect.poll(async () => (await boxes()).length).toBe(4);
  // Centre (100, 100), radius 35.
  expect(await boxes()).toEqual([
    [60, 95, 10, 10],
    [95, 60, 10, 10],
    [95, 130, 10, 10],
    [130, 95, 10, 10],
  ]);
});

test('boolean results stay where the shapes overlap', async () => {
  await place([
    [20, 20, 40, 40],
    [40, 40, 40, 40],
  ]);
  await run((c) => c.booleanOp('intersect'));
  expect(await boxes()).toEqual([[40, 40, 20, 20]]);
});

test('offsetting inward keeps an uneven distance out of the result', async () => {
  await run((c) => c.newDocument());
  await run(
    (c, source) => c.importSvg(source),
    svg('<path d="M20 20L120 20L20 80z" fill="none" stroke="black"/>'),
  );
  await run((c) => c.offsetShapes(-5));
  const result = (await boxes()).find((b) => b[2] < 95);
  // The two square sides move by exactly 5 mm.
  expect(result?.slice(0, 2)).toEqual([25, 25]);
});

test('flipping a rotated object mirrors its angle', async () => {
  await place([[50, 50, 60, 10]]);
  const angle = await run((c) => {
    c.rotate(30);
    c.flip('h');
    const m = c.canvas.getActiveObject().calcTransformMatrix();
    // Direction of the long side, folded into 0–180°.
    return ((Math.atan2(m[1], m[0]) * 180) / Math.PI + 360) % 180;
  });
  expect(angle).toBeCloseTo(150, 3);
});

test('scaling a selection with a rotated object lands on the typed box', async () => {
  await place([
    [20, 20, 40, 10],
    [100, 60, 20, 20],
  ]);
  const box = await run((c) => {
    const first = c.canvas.getObjects()[0];
    c.canvas.setActiveObject(first);
    c.rotate(90);
    c.selectAll();
    const before = c.selectionBounds(c.canvas.getActiveObjects());
    c.applyNumeric({ width: before.width * 2, height: before.height * 2 });
    const after = c.selectionBounds(c.canvas.getActiveObjects());
    return [after.left - before.left, after.top - before.top, after.width / before.width, after.height / before.height];
  });
  expect(box[0]).toBeCloseTo(0, 0);
  expect(box[1]).toBeCloseTo(0, 0);
  expect(box[2]).toBeCloseTo(2, 1);
  expect(box[3]).toBeCloseTo(2, 1);
});

test('a DXF with several entities is moved onto the bed as one drawing', async () => {
  await run((c) => c.newDocument());
  const line = (a: number[]) =>
    ['0', 'LINE', '10', a[0], '20', a[1], '11', a[2], '21', a[3]].join('\n');
  const dxf = ['0', 'SECTION', '2', 'ENTITIES', line([0, 0, 50, 40]), line([60, 0, 90, 40]), '0', 'ENDSEC', '0', 'EOF'].join('\n');
  await run((c, source) => c.importDxf(source), dxf);
  await run((c) => c.ungroup());
  const [a, b] = await boxes();
  expect(b[0] - a[0]).toBe(60);
  expect(b[1]).toBe(a[1]);
  expect(a[0]).toBeGreaterThanOrEqual(0);
  expect(a[1]).toBeGreaterThanOrEqual(0);
  expect(await run((c) => c.canvas.getActiveObjects().length)).toBe(2);
});

test('masking a rotated image keeps its position and rotation', async () => {
  await place([[80, 80, 40, 40]]);
  const result = await run(async (c) => {
    const source = document.createElement('canvas');
    source.width = 100;
    source.height = 60;
    const ctx = source.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 100, 60);
    const mask = c.canvas.getObjects()[0];
    await c.importImage(source.toDataURL('image/png'), { x: 50, y: 70 });
    const image = c.canvas.getActiveObject();
    c.rotate(90);
    const before = image.getBoundingRect();
    c.reselect([image, mask]);
    await c.applyMaskToImage();
    const masked = c.canvas.getActiveObject();
    const after = masked.getBoundingRect();
    return { angle: masked.angle, before, after };
  });
  expect(result.angle).toBeCloseTo(90, 3);
  expect(result.after.left).toBeCloseTo(result.before.left, 1);
  expect(result.after.width).toBeCloseTo(result.before.width, 1);
});

test('a measured distance is not left behind to be cut', async () => {
  await place([[10, 10, 20, 20]]);
  await run((c) => c.zoomToPage(false));
  await page.keyboard.press('Escape');
  const at = (x: number, y: number) =>
    run((c, p) => {
      const t = c.canvas.viewportTransform;
      const box = c.canvas.upperCanvasEl.getBoundingClientRect();
      return { x: box.left + p.x * t[0] + t[4], y: box.top + p.y * t[3] + t[5] };
    }, { x, y });
  const from = await at(100, 100);
  const to = await at(150, 100);
  await page.keyboard.press('m');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  expect(await boxes()).toEqual([[10, 10, 20, 20]]);
  await expect(page.getByText(/Length: \d/)).toBeVisible();
});

test('dragging a curve handle leaves no helper lines on the canvas', async () => {
  await run((c) => c.newDocument());
  await run(
    (c, source) => c.importSvg(source),
    svg('<path d="M20 100C20 40 120 40 120 100" fill="none" stroke="black"/>'),
  );
  await run((c) => c.zoomToFitSelection());
  await page.keyboard.press('n');
  await expect.poll(() => run((c) => c.nodeControls.length)).toBe(2);
  const from = await run((c) => {
    const s = c.nodeControls[0].shape;
    const t = c.canvas.viewportTransform;
    const box = c.canvas.upperCanvasEl.getBoundingClientRect();
    return { x: box.left + s.left * t[0] + t[4], y: box.top + s.top * t[3] + t[5] };
  });
  const before = await run((c) => JSON.stringify(c.nodeTarget.path));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 40, { steps: 6 });
  await page.mouse.up();
  const state = await run((c) => ({
    objects: c.canvas.getObjects().length,
    path: c.nodeTarget && JSON.stringify(c.nodeTarget.path),
    controls: c.nodeControls.length,
  }));
  expect(state.path).not.toBe(before);
  // One path, two anchors, two handles and their two guide lines.
  expect(state).toMatchObject({ objects: 7, controls: 2 });
  await page.keyboard.press('Escape');
  await expect.poll(() => run((c) => c.canvas.getObjects().length)).toBe(1);
});

test('select all ignores the node editing helpers', async () => {
  await run((c) => c.newDocument());
  await run(
    (c, source) => c.importSvg(source),
    svg('<path d="M20 100C20 40 120 40 120 100" fill="none" stroke="black"/>'),
  );
  await page.keyboard.press('n');
  await expect.poll(() => run((c) => c.nodeControls.length)).toBe(2);
  const lit = await run(async (c) => (await c.generateJob(false)).moves?.length ?? 0);
  await run((c) => c.selectAll());
  expect(await run((c) => c.canvas.getActiveObjects().length)).toBe(1);
  await page.keyboard.press('Escape');
  expect(await run(async (c) => (await c.generateJob(false)).moves?.length ?? 0)).toBe(lit);
});

test('a resized selection is cut at its new size while still selected', async () => {
  await place([
    [20, 20, 20, 20],
    [60, 20, 20, 20],
  ]);
  const bounds = await run(async (c) => {
    const active = c.canvas.getActiveObject();
    active.set({ scaleX: 2, scaleY: 2 });
    active.setCoords();
    const plan = await c.generateJob(false);
    return [plan.bounds.maxX - plan.bounds.minX, plan.bounds.maxY - plan.bounds.minY];
  });
  expect(bounds[0]).toBeCloseTo(120, 0);
  expect(bounds[1]).toBeCloseTo(40, 0);
});

test('redo after a fresh edit does not throw the edit away', async () => {
  await place([[20, 20, 20, 20]]);
  await page.waitForTimeout(250); // history groups changes for 160 ms
  await run((c) => c.applyNumeric({ x: 50 }));
  await page.waitForTimeout(250);
  await run((c) => c.undo());
  await expect.poll(boxes).toEqual([[20, 20, 20, 20]]);
  await run((c) => {
    c.selectAll();
    c.applyNumeric({ x: 90 });
    c.redo();
  });
  await page.waitForTimeout(250);
  expect(await boxes()).toEqual([[90, 20, 20, 20]]);
});

test('a node can be nudged without sticking to its own path', async () => {
  await place([[20, 20, 60, 60]]);
  await page.keyboard.press('n');
  await expect.poll(() => run((c) => c.nodeHandles.length)).toBeGreaterThan(3);
  const moved = await run((c) => {
    const { circle } = c.nodeHandles[0];
    const options = c.snapOptions.bind(c);
    c.snapOptions = (exclude: unknown) => ({
      ...options(exclude),
      enabled: true,
      objects: true,
      intersections: false,
      grid: false,
    });
    const from = { x: circle.left, y: circle.top };
    // About three pixels, well inside the snap radius.
    circle.set({ left: from.x + 3 / c.canvas.getZoom(), top: from.y });
    c.moveAnchorHandle(circle);
    delete c.snapOptions;
    return Math.hypot(circle.left - from.x, circle.top - from.y);
  });
  expect(moved).toBeGreaterThan(0.01);
  await page.keyboard.press('Escape');
});

test('changes made while a project is being saved still count as unsaved', async () => {
  await place([[20, 20, 20, 20]]);
  await page.waitForTimeout(250);
  const file = path.join(profile, 'busy.obrn');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = () =>
      new Promise((resolve) => {
        setTimeout(() => resolve({ canceled: false, filePath }), 300);
      });
  }, file);
  await run(async (c) => {
    const saving = c.saveDocument();
    c.selectAll();
    c.applyNumeric({ x: 70 });
    await saving;
  });
  await expect(page).toHaveTitle(/ \* —/);
  await run((c) => c.saveDocument());
  await expect(page).not.toHaveTitle(/ \* —/);
});
