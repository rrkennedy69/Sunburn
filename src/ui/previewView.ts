import type { Pt } from '@/gcode/types';

/**
 * Camera of the preview: which point of the bed (mm) sits in the middle of the
 * viewport, and how far it is zoomed in (1 = whole bed visible).
 *
 * The SVG letterboxes its viewBox (`xMidYMid meet`), so the bed rarely fills
 * both directions. All conversions go through one uniform px-per-mm scale.
 */
export interface PreviewView {
  zoom: number;
  cx: number;
  cy: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.1;
/** Effectively unlimited: the SVG re-tessellates instead of magnifying pixels. */
export const MAX_ZOOM = 400;

export function fitView(bed: Size): PreviewView {
  return { zoom: 1, cx: bed.width / 2, cy: bed.height / 2 };
}

/** Screen pixels per millimetre. */
export function viewScale(view: PreviewView, bed: Size, viewport: Size): number {
  return Math.min(viewport.width / bed.width, viewport.height / bed.height) * view.zoom;
}

export function viewBoxOf(view: PreviewView, bed: Size): string {
  const width = bed.width / view.zoom;
  const height = bed.height / view.zoom;
  return `${view.cx - width / 2} ${view.cy - height / 2} ${width} ${height}`;
}

/** Bed point under a viewport position (px from its top-left corner). */
export function screenToBed(view: PreviewView, screen: Pt, bed: Size, viewport: Size): Pt {
  const scale = viewScale(view, bed, viewport);
  return {
    x: view.cx + (screen.x - viewport.width / 2) / scale,
    y: view.cy + (screen.y - viewport.height / 2) / scale,
  };
}

/** Zoom by `factor`, keeping the bed point under `screen` where it is. */
export function zoomAt(
  view: PreviewView,
  factor: number,
  screen: Pt,
  bed: Size,
  viewport: Size,
): PreviewView {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
  if (Math.abs(zoom - view.zoom) < 1e-9) return view;
  const anchor = screenToBed(view, screen, bed, viewport);
  const scale = viewScale({ ...view, zoom }, bed, viewport);
  return {
    zoom,
    cx: anchor.x - (screen.x - viewport.width / 2) / scale,
    cy: anchor.y - (screen.y - viewport.height / 2) / scale,
  };
}

/** Move the picture by a drag of `dx`, `dy` screen pixels. */
export function panBy(
  view: PreviewView,
  dx: number,
  dy: number,
  bed: Size,
  viewport: Size,
): PreviewView {
  const scale = viewScale(view, bed, viewport);
  return { ...view, cx: view.cx - dx / scale, cy: view.cy - dy / scale };
}
