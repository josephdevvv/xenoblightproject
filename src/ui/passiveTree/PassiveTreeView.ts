/**
 * The Passive Tree's zoom / pan view (pure, unit-tested). Only the tree canvas - nodes, lines, the selection ring -
 * is moved and scaled; the window around it never is.
 *
 * A tree point `c` (layout pixels) is drawn at `view + c * zoom` (window pixels, whole numbers). The viewport is the
 * tree panel. Rules:
 *   - zoom goes in fixed steps (TREE_ZOOM.steps) so pixel art is only ever scaled by those known factors: whole
 *     and half multiples above 1x, and one overview step at exactly half size, where 1-px lines are drawn 2 px
 *     thick (lineWidthAt) so they are still one whole pixel on screen and the rank numbers are left out
 *   - zooming keeps the point under the anchor (the mouse cursor, or the viewport's middle for the buttons) in place
 *   - panning stops when the tree's edge (plus a margin) reaches the viewport's edge; a tree smaller than the
 *     viewport at the current zoom is centred - so every node can always be brought into view and never lost
 *   - a press that moves less than `dragThreshold` is a click; more is a pan (and then selects nothing)
 */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TreeView {
  zoom: number;
  x: number;
  y: number;
}

export const TREE_ZOOM = {
  /** Smallest: the whole 64-node tree fits the panel. Largest: a few nodes fill it. */
  steps: [0.5, 1, 1.5, 2, 3] as readonly number[],
  initial: 1,
  /** Free space kept between the tree's edge and the viewport's edge at the pan limit (window px). */
  margin: 30,
  /** A press that moves further than this (window px) is a pan, not a click. */
  dragThreshold: 6,
} as const;

export const MIN_ZOOM = TREE_ZOOM.steps[0]!;
export const MAX_ZOOM = TREE_ZOOM.steps[TREE_ZOOM.steps.length - 1]!;

/** Thickness (tree px) of the tree's 1-px lines and frames at a zoom, so they are never thinner than a screen pixel. */
export function lineWidthAt(zoom: number): number {
  return Math.max(1, Math.round(1 / zoom));
}

/** Rank numbers are shown from 1x up (at the overview step they would be too small to read). */
export function showsRanksAt(zoom: number): boolean {
  return zoom >= 1;
}

/** The zoom step nearest to `zoom`. */
export function snapZoom(zoom: number): number {
  return TREE_ZOOM.steps.reduce((best, s) => (Math.abs(s - zoom) < Math.abs(best - zoom) ? s : best), TREE_ZOOM.steps[0]!);
}

/** One step in (+1) or out (-1); stays at the limit. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const i = TREE_ZOOM.steps.indexOf(snapZoom(zoom));
  return TREE_ZOOM.steps[Math.min(TREE_ZOOM.steps.length - 1, Math.max(0, i + direction))]!;
}

function clampAxis(offset: number, from: number, size: number, zoom: number, viewFrom: number, viewSize: number, margin: number): number {
  const span = size * zoom;
  // smaller than the viewport: centred
  if (span + 2 * margin <= viewSize) return Math.round(viewFrom + (viewSize - span) / 2 - from * zoom);
  const max = viewFrom + margin - from * zoom; // the tree's start at the viewport's start
  const min = viewFrom + viewSize - margin - (from + size) * zoom; // its end at the viewport's end
  return Math.round(Math.min(max, Math.max(min, offset)));
}

/** The view kept inside its limits (whole pixels). */
export function clampView(view: TreeView, bounds: Box, viewport: Box, margin: number = TREE_ZOOM.margin): TreeView {
  const zoom = snapZoom(view.zoom);
  return {
    zoom,
    x: clampAxis(view.x, bounds.x, bounds.width, zoom, viewport.x, viewport.width, margin),
    y: clampAxis(view.y, bounds.y, bounds.height, zoom, viewport.y, viewport.height, margin),
  };
}

/** A view with tree point `point` in the middle of the viewport (as far as the limits allow). */
export function centreOn(point: { x: number; y: number }, zoom: number, bounds: Box, viewport: Box): TreeView {
  const z = snapZoom(zoom);
  return clampView({ zoom: z, x: viewport.x + viewport.width / 2 - point.x * z, y: viewport.y + viewport.height / 2 - point.y * z }, bounds, viewport);
}

/** The tree point drawn at a window point. */
export function treePointAt(view: TreeView, at: { x: number; y: number }): { x: number; y: number } {
  return { x: (at.x - view.x) / view.zoom, y: (at.y - view.y) / view.zoom };
}

/** The window point a tree point is drawn at. */
export function windowPointOf(view: TreeView, point: { x: number; y: number }): { x: number; y: number } {
  return { x: view.x + point.x * view.zoom, y: view.y + point.y * view.zoom };
}

/** Zooms to `zoom` keeping the tree point under `anchor` (window px) where it is, then applies the limits. */
export function zoomAt(view: TreeView, zoom: number, anchor: { x: number; y: number }, bounds: Box, viewport: Box): TreeView {
  const z = snapZoom(zoom);
  const p = treePointAt(view, anchor);
  return clampView({ zoom: z, x: anchor.x - p.x * z, y: anchor.y - p.y * z }, bounds, viewport);
}

/** Pans by a drag (window px) from the view the drag started with. */
export function panBy(start: TreeView, dx: number, dy: number, bounds: Box, viewport: Box): TreeView {
  return clampView({ zoom: start.zoom, x: start.x + dx, y: start.y + dy }, bounds, viewport);
}

export function isDrag(dx: number, dy: number, threshold: number = TREE_ZOOM.dragThreshold): boolean {
  return Math.hypot(dx, dy) > threshold;
}

/** A tree box (a node's frame) as drawn in the window. */
export function drawnBox(view: TreeView, box: Box): Box {
  return { x: view.x + box.x * view.zoom, y: view.y + box.y * view.zoom, width: box.width * view.zoom, height: box.height * view.zoom };
}

/** Is the whole box inside the viewport (only then may it be clicked: nothing outside the tree panel takes input)? */
export function fullyInside(box: Box, viewport: Box): boolean {
  return box.x >= viewport.x && box.y >= viewport.y && box.x + box.width <= viewport.x + viewport.width && box.y + box.height <= viewport.y + viewport.height;
}

/** The view moved just enough that a tree box (with `pad` window px around it) is inside the viewport. */
export function reveal(view: TreeView, box: Box, bounds: Box, viewport: Box, pad = 12): TreeView {
  const d = drawnBox(view, box);
  let { x, y } = view;
  if (d.x - pad < viewport.x) x += viewport.x - (d.x - pad);
  else if (d.x + d.width + pad > viewport.x + viewport.width) x -= d.x + d.width + pad - (viewport.x + viewport.width);
  if (d.y - pad < viewport.y) y += viewport.y - (d.y - pad);
  else if (d.y + d.height + pad > viewport.y + viewport.height) y -= d.y + d.height + pad - (viewport.y + viewport.height);
  return clampView({ zoom: view.zoom, x, y }, bounds, viewport);
}

/** The box around a set of node frames (centre + size). */
export function boundsOf(nodes: readonly { x: number; y: number; size: number }[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const n of nodes) {
    const half = (n.size - 1) / 2;
    x0 = Math.min(x0, n.x - half);
    y0 = Math.min(y0, n.y - half);
    x1 = Math.max(x1, n.x + half + 1);
    y1 = Math.max(y1, n.y + half + 1);
  }
  return nodes.length ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 0, height: 0 };
}
