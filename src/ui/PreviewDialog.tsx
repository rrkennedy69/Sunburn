import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration, type JobPlan, type PlanSegment, type Pt } from '@/gcode/types';
import { Icon } from './icons';
import { Modal } from './common';
import { buildRasterGrid } from '@/gcode/rasterTexture';
import { rasterRuns } from '@/gcode/rasterPreview';
import { gridToTexture, polylinePath, rasterPowerCss } from './previewPaths';
import { fitView, panBy, viewBoxOf, viewScale, zoomAt } from './previewView';

interface Props {
  plan: JobPlan;
  bed: { width: number; height: number };
  onClose: () => void;
  onSend: (plan: JobPlan) => void;
  canSend: boolean;
  connectedName: string;
}

/** Logical size of the preview viewport (CSS px). The SVG scales inside it. */
const W = 780;
const H = 500;
const ZOOM_STEP = 1.25;
/** Stock colour of the bed, the same as in the workspace. */
const BED_COLOR = '#f7f4ec';
const DEFAULT_LAYER_COLOR = '#55595f';

/**
 * Segments per block. Finished blocks keep their path strings, so advancing the
 * playhead only rebuilds the block it is in.
 */
const BLOCK_SIZE = 400;
/** How many times the engraved picture is refreshed over a whole playback. */
const RASTER_STEPS = 60;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** SVG `d` of what a cut segment burns; empty for image rows (see the texture). */
function burntPath(seg: PlanSegment): string {
  if (!seg.powers) return polylinePath(seg.points);
  if (!seg.hatch) return '';
  return rasterRuns(seg)
    .map((run) => polylinePath(run.points))
    .join('');
}

interface Block {
  /** Toolpath per layer id. */
  layers: [string, string][];
  travel: string;
}

/** Collect the toolpaths and travel moves of `segments[from, to)`. */
function buildBlock(segments: PlanSegment[], from: number, to: number): Block {
  const layers = new Map<string, string[]>();
  const travel: string[] = [];
  let position = from > 0 ? segments[from - 1].points.at(-1) ?? null : null;
  for (let i = from; i < to; i += 1) {
    const seg = segments[i];
    if (seg.points.length === 0) continue;
    if (seg.kind === 'rapid') {
      const target = seg.points[0];
      if (position && Math.hypot(target.x - position.x, target.y - position.y) > 0.5) {
        travel.push(polylinePath([position, target]));
      }
      position = target;
      continue;
    }
    position = seg.points[seg.points.length - 1];
    const d = burntPath(seg);
    if (!d) continue;
    const id = seg.layerId ?? '';
    const bucket = layers.get(id);
    if (bucket) bucket.push(d);
    else layers.set(id, [d]);
  }
  return {
    layers: [...layers].map(([id, paths]) => [id, paths.join('')]),
    travel: travel.join(''),
  };
}

/** Hairline toolpath; memoised so finished blocks are not touched again. */
const Hairline = memo(function Hairline({
  d,
  color,
  dash,
}: {
  d: string;
  color: string;
  dash?: string;
}) {
  // With a non-scaling stroke, width and dashes are screen pixels.
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={1}
      strokeDasharray={dash}
      vectorEffect="non-scaling-stroke"
    />
  );
});

/**
 * Build the raster image texture for a plan up to `upTo` segments and encode it
 * as a PNG data URL, ready for an SVG `<image>`.
 */
function textureFor(
  plan: JobPlan,
  upTo: number,
): { url: string; bbox: { minX: number; minY: number; maxX: number; maxY: number } } | null {
  const grid = buildRasterGrid(plan, upTo);
  if (!grid) return null;
  const tex = gridToTexture(grid);
  // jsdom has no real 2D canvas; skip the texture there rather than throw.
  if (typeof ImageData === 'undefined' || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = tex.width;
    canvas.height = tex.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const data = new ImageData(tex.pixels as unknown as Uint8ClampedArray<ArrayBuffer>, tex.width, tex.height);
    ctx.putImageData(data, 0, 0);
    return { url: canvas.toDataURL('image/png'), bbox: tex.bbox };
  } catch {
    return null;
  }
}

/**
 * The Preview is pure SVG over a viewBox of the bed in millimetres.
 *
 * Zoom and pan move the viewBox instead of scaling a bitmap, so the picture
 * never pixelates: text, hairlines and 1 µm detail stay crisp at any zoom.
 * Raster engraving is drawn from the same scanline segments the machine runs,
 * not from a stretched image.
 */
export function PreviewDialog({ plan, bed, onClose, onSend, canSend, connectedName }: Props) {
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(10);
  const [showTravel, setShowTravel] = useState(true);
  const [view, setView] = useState(() => fitView(bed));
  const [dragging, setDragging] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const startRef = useRef(0);
  const svgRef = useRef<SVGSVGElement>(null);

  const colorByLayer = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of plan.layerStats) map.set(s.layerId, s.color);
    return map;
  }, [plan.layerStats]);

  /**
   * Per-segment weight, mirroring the time estimate. Raster rows count only
   * their lit runs so the playhead does not crawl over blank image areas.
   */
  const { weights, cumulative, totalWeight } = useMemo(() => {
    const timeWeights =
      plan.segSeconds && plan.segSeconds.length === plan.segments.length
        ? plan.segSeconds
        : null;
    const w = plan.segments.map((seg, i) => {
      if (seg.kind !== 'cut') return timeWeights?.[i] ?? 0;
      if (seg.powers) return timeWeights?.[i] ?? 1;
      let len = 0;
      for (let k = 1; k < seg.points.length; k += 1) {
        len += Math.hypot(seg.points[k].x - seg.points[k - 1].x, seg.points[k].y - seg.points[k - 1].y);
      }
      return timeWeights?.[i] ?? len / Math.max(1, seg.feed ?? 600);
    });
    const acc = new Float64Array(plan.segments.length + 1);
    for (let i = 0; i < plan.segments.length; i += 1) acc[i + 1] = acc[i] + (w[i] ?? 0);
    return { weights: w, cumulative: acc, totalWeight: acc[acc.length - 1] || 1 };
  }, [plan]);

  /** Index of the first segment whose end is beyond `target`. */
  const segmentAt = useCallback(
    (target: number): number => {
      let lo = 0;
      let hi = plan.segments.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulative[mid + 1] <= target + 1e-9) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    },
    [cumulative, plan.segments.length],
  );

  const active = segmentAt(progress * totalWeight);

  /** Whole job in blocks: drawn faintly as pending, brightly once cut. */
  const blocks = useMemo(() => {
    const out: Block[] = [];
    for (let i = 0; i < plan.segments.length; i += BLOCK_SIZE) {
      out.push(buildBlock(plan.segments, i, Math.min(plan.segments.length, i + BLOCK_SIZE)));
    }
    return out;
  }, [plan.segments]);

  const doneBlocks = Math.floor(active / BLOCK_SIZE);
  const currentBlock = useMemo(
    () => buildBlock(plan.segments, doneBlocks * BLOCK_SIZE, active),
    [plan.segments, doneBlocks, active],
  );
  const layerColor = (id: string) => colorByLayer.get(id) ?? DEFAULT_LAYER_COLOR;
  const cutSoFar = [...blocks.slice(0, doneBlocks), currentBlock];

  /**
   * Engraved picture so far. Encoding it is the costly part of playback, so it
   * is refreshed a fixed number of times instead of once per scan line.
   */
  const rasterStep = Math.max(1, Math.ceil(plan.segments.length / RASTER_STEPS));
  const rasterUpTo =
    active >= plan.segments.length ? active : Math.floor(active / rasterStep) * rasterStep;
  const rasterTexture = useMemo(() => textureFor(plan, rasterUpTo), [plan, rasterUpTo]);

  /** The full image, shown dimly before the playhead reaches it. */
  const pendingRasterTexture = useMemo(() => textureFor(plan, plan.segments.length), [plan]);

  /** The segment currently under the head, cut up to the playhead fraction. */
  const activeGeometry = useMemo(() => {
    const seg: PlanSegment | undefined = plan.segments[active];
    if (!seg || seg.points.length === 0) return null;
    if (seg.kind === 'rapid') {
      const w = weights[active] ?? 0;
      const frac = w > 0 ? clamp((progress * totalWeight - cumulative[active]) / w, 0, 1) : 0;
      const to = seg.points[0];
      let from: Pt = to;
      for (let i = active - 1; i >= 0; i -= 1) {
        const p = plan.segments[i]?.points;
        if (p && p.length > 0) {
          from = p[p.length - 1];
          break;
        }
      }
      const head = {
        x: from.x + (to.x - from.x) * frac,
        y: from.y + (to.y - from.y) * frac,
      };
      return {
        d: `M${from.x} ${from.y}L${head.x} ${head.y}`,
        head,
        color: '#e07b00',
        dashed: true,
      };
    }

    const w = weights[active] ?? 0;
    const frac = w > 0 ? clamp((progress * totalWeight - cumulative[active]) / w, 0, 1) : 1;
    let total = 0;
    for (let k = 1; k < seg.points.length; k += 1) {
      total += Math.hypot(seg.points[k].x - seg.points[k - 1].x, seg.points[k].y - seg.points[k - 1].y);
    }
    const remaining = total * frac;
    const pts: Pt[] = [seg.points[0]];
    let walked = 0;
    let head: Pt = seg.points[0];
    for (let k = 1; k < seg.points.length; k += 1) {
      const prevPt = seg.points[k - 1];
      const stepLen = Math.hypot(seg.points[k].x - prevPt.x, seg.points[k].y - prevPt.y);
      if (walked + stepLen <= remaining) {
        pts.push(seg.points[k]);
        head = seg.points[k];
        walked += stepLen;
      } else {
        const t = stepLen > 0 ? (remaining - walked) / stepLen : 0;
        head = {
          x: prevPt.x + (seg.points[k].x - prevPt.x) * t,
          y: prevPt.y + (seg.points[k].y - prevPt.y) * t,
        };
        pts.push(head);
        break;
      }
    }
    return {
      // Overscan and blank pixels are passed with the beam off.
      d: seg.powers
        ? rasterRuns({ points: pts, powers: seg.powers })
            .map((run) => polylinePath(run.points))
            .join('')
        : polylinePath(pts),
      head,
      // Raster engraving is toned by power; vector cuts keep the layer colour.
      color:
        seg.powers && !seg.hatch
          ? rasterPowerCss(seg.power ?? 100)
          : colorByLayer.get(seg.layerId ?? '') ?? DEFAULT_LAYER_COLOR,
      dashed: false,
    };
  }, [plan.segments, active, weights, cumulative, progress, totalWeight, colorByLayer]);

  /** Head position when there is no active segment (start/end of the job). */
  const headPosition = useMemo((): Pt | null => {
    if (activeGeometry) return activeGeometry.head;
    for (let i = Math.min(active, plan.segments.length - 1); i >= 0; i -= 1) {
      const p = plan.segments[i]?.points;
      if (p && p.length > 0) return p[p.length - 1];
    }
    return null;
  }, [activeGeometry, active, plan.segments]);

  // --- view helpers -------------------------------------------------------

  const moveView = useCallback((next: typeof view) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const zoomBy = (factor: number) =>
    moveView(
      zoomAt(viewRef.current, factor, { x: W / 2, y: H / 2 }, bed, { width: W, height: H }),
    );

  const resetView = () => moveView(fitView(bed));

  // Wheel zoom anchored at the cursor (native listener so preventDefault works).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      moveView(zoomAt(viewRef.current, factor, cursor, bed, rect));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [bed, moveView]);

  // Drag to pan, coalesced to one state update per animation frame.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let activeDrag = false;
    let lastX = 0;
    let lastY = 0;
    let accX = 0;
    let accY = 0;
    let frame = 0;

    const flush = () => {
      frame = 0;
      if (accX === 0 && accY === 0) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        moveView(panBy(viewRef.current, accX, accY, bed, rect));
      }
      accX = 0;
      accY = 0;
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(flush);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 1) return;
      activeDrag = true;
      lastX = e.clientX;
      lastY = e.clientY;
      setDragging(true);
      svg.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!activeDrag) return;
      accX += e.clientX - lastX;
      accY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      schedule();
    };
    const onPointerUp = () => {
      if (activeDrag) flush();
      activeDrag = false;
      setDragging(false);
    };
    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };

    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerUp);
    svg.addEventListener('auxclick', onAuxClick);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('pointermove', onPointerMove);
      svg.removeEventListener('pointerup', onPointerUp);
      svg.removeEventListener('pointercancel', onPointerUp);
      svg.removeEventListener('auxclick', onAuxClick);
    };
  }, [bed, moveView]);

  // --- playback -----------------------------------------------------------

  useEffect(() => {
    if (!playing) return;
    startRef.current = performance.now() - (progress * plan.timeSeconds * 1000) / speed;
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = ((now - startRef.current) / 1000) * speed;
      const p = plan.timeSeconds > 0 ? elapsed / plan.timeSeconds : 1;
      if (p >= 1) {
        setProgress(1);
        setPlaying(false);
        return;
      }
      setProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, plan]);

  const restart = () => {
    setProgress(0);
    setPlaying(true);
  };

  /** One screen pixel in millimetres, for marks that keep their screen size. */
  const px = 1 / viewScale(view, bed, { width: W, height: H });

  const gridStep = 10;

  return (
    <Modal
      title="Preview"
      onClose={onClose}
      width={1060}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button
            className="btn primary"
            disabled={!canSend || plan.segments.length === 0}
            title={canSend ? `Send to ${connectedName}` : 'Connect a device first'}
            onClick={() => onSend(plan)}
          >
            <Icon name="play" size={12} /> Send to laser
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 12 }}>
        <div>
          <svg
            ref={svgRef}
            viewBox={viewBoxOf(view, bed)}
            preserveAspectRatio="xMidYMid meet"
            width={W}
            height={H}
            role="img"
            aria-label="Toolpath preview"
            style={{
              borderRadius: 3,
              border: '1px solid #1a1b1e',
              display: 'block',
              maxWidth: '100%',
              background: '#26282c',
              cursor: dragging ? 'grabbing' : 'grab',
              touchAction: 'none',
            }}
          >
            <title>Scroll to zoom, drag to move</title>
            {/* Bed */}
            <rect
              x={0}
              y={0}
              width={bed.width}
              height={bed.height}
              fill={BED_COLOR}
              stroke="#55595f"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            {/* Grid */}
            <g stroke="rgba(0,0,0,0.07)" strokeWidth={px}>
              {Array.from({ length: Math.floor(bed.width / gridStep) + 1 }, (_, i) => (
                <line
                  key={`vx${i}`}
                  x1={i * gridStep}
                  y1={0}
                  x2={i * gridStep}
                  y2={bed.height}
                />
              ))}
              {Array.from({ length: Math.floor(bed.height / gridStep) + 1 }, (_, i) => (
                <line
                  key={`hy${i}`}
                  x1={0}
                  y1={i * gridStep}
                  x2={bed.width}
                  y2={i * gridStep}
                />
              ))}
            </g>

            {/* Rasterised image: dim as pending, then the burn itself is revealed
                as the playhead runs. */}
            {pendingRasterTexture && active < plan.segments.length && (
              <image
                href={pendingRasterTexture.url}
                x={pendingRasterTexture.bbox.minX}
                y={pendingRasterTexture.bbox.minY}
                width={pendingRasterTexture.bbox.maxX - pendingRasterTexture.bbox.minX}
                height={pendingRasterTexture.bbox.maxY - pendingRasterTexture.bbox.minY}
                opacity={0.32}
                preserveAspectRatio="none"
              />
            )}
            {rasterTexture && (
              <image
                href={rasterTexture.url}
                x={rasterTexture.bbox.minX}
                y={rasterTexture.bbox.minY}
                width={rasterTexture.bbox.maxX - rasterTexture.bbox.minX}
                height={rasterTexture.bbox.maxY - rasterTexture.bbox.minY}
                preserveAspectRatio="none"
              />
            )}

            {/* The whole job, faint, under what has been cut so far */}
            <g opacity={0.32}>
              {blocks.flatMap((block, b) =>
                block.layers.map(([id, d]) => (
                  <Hairline key={`p${b}-${id}`} d={d} color={layerColor(id)} />
                )),
              )}
            </g>
            {showTravel &&
              cutSoFar.map((block, b) =>
                block.travel ? (
                  <Hairline key={`t${b}`} d={block.travel} color="rgba(190,120,40,0.55)" dash="4 4" />
                ) : null,
              )}
            {cutSoFar.flatMap((block, b) =>
              block.layers.map(([id, d]) => (
                <Hairline key={`d${b}-${id}`} d={d} color={layerColor(id)} />
              )),
            )}

            {/* Active segment */}
            {activeGeometry && (!activeGeometry.dashed || showTravel) && (
              <Hairline
                d={activeGeometry.d}
                color={activeGeometry.color}
                dash={activeGeometry.dashed ? '4 3' : undefined}
              />
            )}

            {/* Laser head */}
            {headPosition && (
              <g stroke="#e07b00" fill="none" strokeWidth={1.5 * px}>
                <circle
                  cx={headPosition.x}
                  cy={headPosition.y}
                  r={6 * px}
                  fill="rgba(224,123,0,0.25)"
                />
                <line
                  x1={headPosition.x - 10 * px}
                  y1={headPosition.y}
                  x2={headPosition.x + 10 * px}
                  y2={headPosition.y}
                />
                <line
                  x1={headPosition.x}
                  y1={headPosition.y - 10 * px}
                  x2={headPosition.x}
                  y2={headPosition.y + 10 * px}
                />
              </g>
            )}
          </svg>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <button className="btn" onClick={() => setPlaying((v) => !v)} style={{ width: 84 }}>
              <Icon name={playing ? 'pause' : 'play'} size={12} /> {playing ? 'Pause' : 'Play'}
            </button>
            <button className="btn" onClick={restart} title="Restart">
              <Icon name="repeat" size={13} />
            </button>
            <input
              type="range"
              min={0}
              max={1000}
              value={Math.round(progress * 1000)}
              onChange={(e) => {
                setPlaying(false);
                setProgress(Number(e.target.value) / 1000);
              }}
              style={{ flex: 1, accentColor: 'var(--accent)' }}
            />
            <span style={{ width: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
              {(progress * 100).toFixed(0)}%
            </span>
            <select
              className="input"
              style={{ width: 74, height: 24 }}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              <option value={1}>1×</option>
              <option value={5}>5×</option>
              <option value={10}>10×</option>
              <option value={30}>30×</option>
              <option value={60}>60×</option>
            </select>
            <label className="checkbox" title="Show travel moves">
              <input
                type="checkbox"
                checked={showTravel}
                onChange={(e) => setShowTravel(e.target.checked)}
              />
              Travel
            </label>
            <span style={{ width: 1, height: 18, background: '#3a3d42' }} />
            <button className="btn" title="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
              <Icon name="zoom-out" size={12} />
            </button>
            <button className="btn" title="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
              <Icon name="zoom-in" size={12} />
            </button>
            <button className="btn" title="Fit bed" onClick={resetView}>
              <Icon name="zoom-page" size={12} />
            </button>
            <span style={{ minWidth: 44, textAlign: 'right', opacity: 0.7 }}>
              {Math.round(view.zoom * 100)}%
            </span>
          </div>
        </div>

        <div style={{ width: 210, flex: '0 0 210px' }}>
          <h4 style={{ margin: '0 0 8px' }}>Job summary</h4>
          <div className="summary-row">
            <span>Est. time</span>
            <strong>{formatDuration(plan.timeSeconds)}</strong>
          </div>
          <div className="summary-row">
            <span>Cut length</span>
            <strong>{(plan.cutDistance / 1000).toFixed(2)} m</strong>
          </div>
          <div className="summary-row">
            <span>Travel</span>
            <strong>{(plan.rapidDistance / 1000).toFixed(2)} m</strong>
          </div>
          <div className="summary-row">
            <span>GCode lines</span>
            <strong>{plan.lineCount.toLocaleString()}</strong>
          </div>
          <div className="summary-row">
            <span>Paths</span>
            <strong>{plan.layerStats.reduce((n, s) => n + s.segments, 0)}</strong>
          </div>

          <h4 style={{ margin: '12px 0 6px' }}>Layers</h4>
          {plan.layerStats.length === 0 && <p className="hint">No output layers.</p>}
          {plan.layerStats.map((s) => (
            <div key={s.layerId} className="summary-row">
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span className="layer-swatch" style={{ background: s.color, width: 10, height: 10 }} />
                {s.name}
              </span>
              <span className="hint">{formatDuration(s.seconds)}</span>
            </div>
          ))}

          {plan.warnings.length > 0 && (
            <>
              <h4 style={{ margin: '12px 0 6px', color: 'var(--yellow)' }}>Warnings</h4>
              <ul className="hint" style={{ paddingLeft: 14, margin: 0 }}>
                {plan.warnings.slice(0, 6).map((w, i) => (
                  <li key={i} style={{ marginBottom: 3 }}>
                    {w}
                  </li>
                ))}
              </ul>
            </>
          )}

          {!canSend && (
            <p className="hint" style={{ marginTop: 10 }}>
              Connect a device in the Laser panel to send this job directly.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
