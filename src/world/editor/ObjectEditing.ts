import type { MapObjectPlacement } from '../MapData';
import { compactPlacement } from '../objects/MapObjectData';
import { anchorOf } from '../objects/ObjectGeometry';
import { resolveObject } from '../objects/ObjectRegistry';

/**
 * Editing objects that are already on the map (the editor's Select mode), kept pure so it is unit-tested against the
 * real map model: move, re-orient, change scale / offset, delete - and undo each of them.
 *
 * Every edit is "take the object off, put its changed placement on" through the map's own add / remove, so collision,
 * footprint, ground anchor and depth sorting are rebuilt by the same code that places an object. An edit that does not
 * fit (the new footprint overlaps something, lies outside the map ...) puts the object back exactly as it was.
 */

/** The map as the editor edits it: `T` is whatever the map hands back for a placed object. */
export interface EditableObjects<T> {
  /** Places an object; throws when it does not fit. */
  add(placement: MapObjectPlacement): T;
  remove(object: T): void;
  /** The map-level object placed with this type at this minimum corner, if it is (still) there. */
  find(placement: MapObjectPlacement): T | undefined;
}

/** One step of the editor's history, as data: undoing it needs only the map. */
export type EditorChange =
  | { kind: 'add'; placement: MapObjectPlacement }
  | { kind: 'remove'; placement: MapObjectPlacement }
  | { kind: 'change'; before: MapObjectPlacement; after: MapObjectPlacement };

/** Objects never share a lot, so type + minimum corner names one object. */
export const samePlacement = (a: MapObjectPlacement, b: MapObjectPlacement): boolean => a.type === b.type && a.col === b.col && a.row === b.row;

/** Swaps an object for its changed placement, or leaves the map exactly as it was and says why not. */
export function replaceObject<T>(map: EditableObjects<T>, before: MapObjectPlacement, after: MapObjectPlacement): { object: T } | { error: string } {
  const current = map.find(before);
  if (!current) return { error: `${before.type} at (${before.col}, ${before.row}) is no longer on the map` };
  map.remove(current);
  try {
    return { object: map.add(after) };
  } catch (e) {
    map.add(before); // its own lot was just freed: this always fits
    return { error: (e as Error).message };
  }
}

/** Undoes one step. Returns the reason when it cannot be undone (the map is then unchanged). */
export function undoChange<T>(map: EditableObjects<T>, change: EditorChange): string | null {
  if (change.kind === 'add') {
    const object = map.find(change.placement);
    if (!object) return `${change.placement.type} at (${change.placement.col}, ${change.placement.row}) is no longer on the map`;
    map.remove(object);
    return null;
  }
  if (change.kind === 'remove') {
    try {
      map.add(change.placement);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  const result = replaceObject(map, change.after, change.before);
  return 'error' in result ? result.error : null;
}

/** The same object with its minimum corner on another tile. */
export function movedPlacement(p: MapObjectPlacement, col: number, row: number): MapObjectPlacement {
  return compactPlacement({ ...p, col, row });
}

/**
 * Dragging: where the object's minimum corner goes when the pointer is at `pointer` (tile space), given where on the
 * object it was grabbed (`grab` = pointer - corner at the start of the drag). Snapped to whole tiles - the grid the
 * brush places on.
 */
export function draggedPlacement(p: MapObjectPlacement, grab: { x: number; y: number }, pointer: { x: number; y: number }): MapObjectPlacement {
  return movedPlacement(p, Math.round(pointer.x - grab.x), Math.round(pointer.y - grab.y));
}

/**
 * The object mirrored / un-mirrored or given another variant, standing on the same ground point: a mirror transposes
 * the footprint, so the minimum corner moves to keep the ground anchor where it was (as near as whole tiles allow).
 * The corner's shift is rounded the same way in both directions (a half tile rounds towards zero), so mirroring an
 * object and mirroring it back leaves it exactly where it was - it never creeps across the map.
 */
export function reorientedPlacement(p: MapObjectPlacement, change: { mirror?: boolean; variant?: string | undefined }): MapObjectPlacement | { error: string } {
  const before = resolveObject(p);
  if ('error' in before) return before;
  const next: MapObjectPlacement = { ...p, ...change };
  const after = resolveObject(next);
  if ('error' in after) return after;
  const from = anchorOf(before.spec);
  const to = anchorOf(after.spec);
  const shift = (d: number): number => Math.sign(d) * Math.ceil(Math.abs(d) - 0.5) || 0;
  return compactPlacement({ ...next, col: p.col + shift(from.x - to.x), row: p.row + shift(from.y - to.y) });
}

/** The object with another visual offset / display scale (its collision never changes with these). */
export function adjustedPlacement(p: MapObjectPlacement, visual: { offsetX: number; offsetY: number; scale: number }): MapObjectPlacement {
  const finite = (n: number, fallback: number): number => (Number.isFinite(n) ? n : fallback);
  return compactPlacement({ ...p, offsetX: finite(visual.offsetX, 0), offsetY: finite(visual.offsetY, 0), scale: Math.max(0.05, finite(visual.scale, 1)) });
}
