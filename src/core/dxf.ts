import {
  Ellipse,
  FabricObject,
  Group,
  Line,
  Polygon,
  Polyline,
  Textbox,
} from 'fabric';

interface Pair {
  code: number;
  value: string;
}

interface Vec {
  x: number;
  y: number;
}

const deg = (d: number) => (d * Math.PI) / 180;

function pairs(text: string): Pair[] {
  const lines = text.split(/\r\n|\r|\n/);
  const out: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number.parseInt(lines[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    out.push({ code, value: (lines[i + 1] ?? '').trim() });
  }
  return out;
}

function num(p: Pair[]): Record<number, string[]> {
  const map: Record<number, string[]> = {};
  for (const pair of p) {
    (map[pair.code] ??= []).push(pair.value);
  }
  return map;
}

function toVec(map: Record<number, string[]>, xCode = 10, yCode = 20): Vec {
  return {
    x: Number.parseFloat(map[xCode]?.[0] ?? '0') || 0,
    y: Number.parseFloat(map[yCode]?.[0] ?? '0') || 0,
  };
}

/** Millimetres per drawing unit for `$INSUNITS`; anything else is taken as mm. */
const UNIT_SCALE: Record<number, number> = { 1: 25.4, 2: 304.8, 5: 10, 6: 1000 };

/**
 * Shapes are created without a stroke: Fabric adds it to an object's position,
 * which would push circles and polylines apart.
 */
const SHAPE_STYLE = { fill: 'transparent', strokeWidth: 0, objectCaching: false };

interface BulgePoint extends Vec {
  /** Tangent of a quarter of the arc angle to the next vertex; 0 = straight. */
  bulge: number;
}

const float = (value: string | undefined): number => Number.parseFloat(value ?? '0') || 0;

/**
 * Vertices of an LWPOLYLINE. Its codes repeat per vertex and 42 (bulge) is only
 * written for curved segments, so it has to be read in order.
 */
function lwVertices(body: Pair[]): BulgePoint[] {
  const out: BulgePoint[] = [];
  for (const { code, value } of body) {
    if (code === 10) out.push({ x: float(value), y: 0, bulge: 0 });
    const last = out[out.length - 1];
    if (!last) continue;
    if (code === 20) last.y = float(value);
    else if (code === 42) last.bulge = float(value);
  }
  return out;
}

/** Replace the curved segments of a polyline with short straight ones. */
function expandBulges(points: BulgePoint[], closed: boolean): Vec[] {
  const out: Vec[] = [];
  points.forEach((a, i) => {
    out.push({ x: a.x, y: a.y });
    const b = points[i + 1] ?? (closed ? points[0] : undefined);
    if (!b || Math.abs(a.bulge) < 1e-9) return;
    const chord = Math.hypot(b.x - a.x, b.y - a.y);
    if (chord < 1e-9) return;
    const sweep = 4 * Math.atan(a.bulge);
    // Centre: from the middle of the chord, along its left normal.
    const offset = (1 - a.bulge * a.bulge) / (4 * a.bulge);
    const cx = (a.x + b.x) / 2 - (b.y - a.y) * offset;
    const cy = (a.y + b.y) / 2 + (b.x - a.x) * offset;
    const steps = arcSteps(Math.hypot(a.x - cx, a.y - cy), Math.abs(sweep));
    for (let s = 1; s < steps; s += 1) {
      const angle = (sweep * s) / steps;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      out.push({
        x: cx + (a.x - cx) * cos - (a.y - cy) * sin,
        y: cy + (a.x - cx) * sin + (a.y - cy) * cos,
      });
    }
  });
  return out;
}

/** Segments that keep an arc within 0.02 mm of the true curve. */
function arcSteps(radius: number, sweep: number): number {
  const step = radius > 0.04 ? 2 * Math.acos(1 - 0.02 / radius) : deg(30);
  return Math.max(8, Math.ceil(sweep / Math.min(deg(6), step)));
}

/**
 * Minimal DXF reader: LINE, LWPOLYLINE, POLYLINE/VERTEX, CIRCLE, ARC and TEXT.
 * Enough for the vector artwork commonly exported by CAD tools.
 */
export function parseDxf(text: string): FabricObject[] {
  if (!/SECTION/i.test(text)) throw new Error('Not a DXF file');

  const all = pairs(text);

  let unitScale = 1;
  for (let i = 0; i < all.length - 1; i += 1) {
    if (all[i].code === 9 && all[i].value === '$INSUNITS') {
      const value = Number.parseInt(all[i + 1].value, 10);
      unitScale = UNIT_SCALE[value] ?? 1;
      break;
    }
  }

  const objects: FabricObject[] = [];
  let i = 0;
  while (i < all.length && !(all[i].code === 2 && all[i].value === 'ENTITIES')) i += 1;
  i += 1;

  let activePolyline: { points: BulgePoint[]; closed: boolean } | null = null;

  const addPolyline = (points: BulgePoint[], closed: boolean) => {
    if (points.length < 2) return;
    const scaled = points.map((p) => ({ ...p, x: p.x * unitScale, y: p.y * unitScale }));
    const flat = expandBulges(scaled, closed).map((p) => ({ x: p.x, y: -p.y }));
    objects.push(makePolyline(flat, closed));
  };

  const flushPolyline = () => {
    if (!activePolyline) return;
    addPolyline(activePolyline.points, activePolyline.closed);
    activePolyline = null;
  };

  while (i < all.length) {
    const pair = all[i];
    if (pair.code === 0 && pair.value === 'ENDSEC') break;
    if (pair.code !== 0) {
      i += 1;
      continue;
    }

    const type = pair.value;
    let j = i + 1;
    const body: Pair[] = [];
    while (j < all.length && all[j].code !== 0) {
      body.push(all[j]);
      j += 1;
    }
    const map = num(body);

    switch (type) {
      case 'LINE': {
        const a = toVec(map);
        const b = toVec(map, 11, 21);
        objects.push(
          new Line(
            [a.x * unitScale, -a.y * unitScale, b.x * unitScale, -b.y * unitScale],
            SHAPE_STYLE,
          ),
        );
        break;
      }
      case 'CIRCLE': {
        const c = toVec(map);
        const r = (Number.parseFloat(map[40]?.[0] ?? '0') || 0) * unitScale;
        objects.push(
          new Ellipse({
            left: c.x * unitScale - r,
            top: -c.y * unitScale - r,
            rx: r,
            ry: r,
            ...SHAPE_STYLE,
          }),
        );
        break;
      }
      case 'ARC': {
        const c = toVec(map);
        const r = (Number.parseFloat(map[40]?.[0] ?? '0') || 0) * unitScale;
        const centre = { x: c.x * unitScale, y: c.y * unitScale };
        const start = Number.parseFloat(map[50]?.[0] ?? '0') || 0;
        const end = Number.parseFloat(map[51]?.[0] ?? '0') || 0;
        objects.push(makeArc(centre, r, start, end));
        break;
      }
      case 'LWPOLYLINE': {
        const flags = Number.parseInt(map[70]?.[0] ?? '0');
        addPolyline(lwVertices(body), (flags & 1) !== 0);
        break;
      }
      case 'POLYLINE': {
        const flags = Number.parseInt(map[70]?.[0] ?? '0');
        activePolyline = { points: [], closed: (flags & 1) !== 0 };
        break;
      }
      case 'VERTEX': {
        if (activePolyline) {
          const v = toVec(map);
          activePolyline.points.push({ ...v, bulge: float(map[42]?.[0]) });
        }
        break;
      }
      case 'SEQEND': {
        flushPolyline();
        break;
      }
      case 'TEXT':
      case 'MTEXT': {
        const at = toVec(map);
        const height = (Number.parseFloat(map[40]?.[0] ?? '2.5') || 2.5) * unitScale;
        const content = (map[1]?.[0] ?? '').replace(/\\P/g, '\n');
        objects.push(
          new Textbox(content, {
            left: at.x * unitScale,
            top: -at.y * unitScale,
            fontSize: height,
            width: height * Math.max(4, content.length) * 0.62,
            fontFamily: 'Inter, sans-serif',
            fill: '#000000',
            objectCaching: false,
          }),
        );
        break;
      }
      default:
        break;
    }
    i = j;
  }
  flushPolyline();

  if (objects.length === 0) throw new Error('No supported DXF entities found');

  // Normalise the imported geometry to the positive quadrant.
  let minX = Infinity;
  let minY = Infinity;
  for (const obj of objects) {
    const b = obj.getBoundingRect();
    minX = Math.min(minX, b.left);
    minY = Math.min(minY, b.top);
  }
  if (Number.isFinite(minX) && Number.isFinite(minY)) {
    for (const obj of objects) {
      obj.set({ left: (obj.left ?? 0) - minX, top: (obj.top ?? 0) - minY });
      obj.setCoords();
    }
  }

  if (objects.length === 1) return objects;
  return [new Group(objects)];
}

function makePolyline(points: Vec[], closed: boolean): FabricObject {
  if (closed && points.length >= 3) return new Polygon(points, SHAPE_STYLE);
  return new Polyline(points, SHAPE_STYLE);
}

/** Counter-clockwise arc (DXF, Y up) in millimetres, flipped to Y down. */
function makeArc(center: Vec, radius: number, startDeg: number, endDeg: number): FabricObject {
  let end = endDeg;
  while (end <= startDeg) end += 360;
  const steps = arcSteps(radius, deg(end - startDeg));
  const pts: Vec[] = [];
  for (let s = 0; s <= steps; s += 1) {
    const a = deg(startDeg + ((end - startDeg) * s) / steps);
    pts.push({ x: center.x + Math.cos(a) * radius, y: -(center.y + Math.sin(a) * radius) });
  }
  return new Polyline(pts, SHAPE_STYLE);
}
