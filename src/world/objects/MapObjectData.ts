import type { MapDefinition, MapObjectPlacement } from '../MapData';
import type { EntityPlacements } from '../maps/EntityPlacements';
import { LEGACY_MIRRORED_TYPES } from './MapObjectCatalog';
import { isBuiltInObject } from './ObjectRegistry';

/**
 * Map object data on disk: the list of placed objects of one map as a versioned JSON document (what the map object
 * editor saves and loads, and what a map file may hold instead of placements written in code).
 *
 *   version 1   { type, col, row } only - every placement made before orientation existed
 *   version 2   + mirror, variant, offsetX, offsetY, scale (all optional)
 *
 * Reading never needs a migration step: a field that is absent means its default (unmirrored, the asset's own art, no
 * offset, scale 1), so version 1 data - and a bare array of placements - load as they are. Writing leaves defaults out,
 * so an untouched legacy object is written back exactly as it was read.
 */
export const MAP_OBJECTS_FORMAT = 'xenoblight-map-objects';
export const MAP_OBJECTS_VERSION = 2;

export interface MapObjectsDocument {
  format: typeof MAP_OBJECTS_FORMAT;
  version: number;
  mapId: string;
  objects: MapObjectPlacement[];
  /** Where the map's NPCs stand, by NPC id (tile + mirror only; optional - maps/EntityPlacements). */
  npcs?: EntityPlacements;
  /** Where the map's portals stand, by portal id. */
  portals?: EntityPlacements;
}

/** A placement with every optional field filled in (what "absent" means). */
export interface NormalizedPlacement {
  type: string;
  col: number;
  row: number;
  mirror: boolean;
  variant: string | undefined;
  offsetX: number;
  offsetY: number;
  scale: number;
}

export function normalizePlacement(p: MapObjectPlacement): NormalizedPlacement {
  return { type: p.type, col: p.col, row: p.row, mirror: p.mirror === true, variant: p.variant || undefined, offsetX: p.offsetX ?? 0, offsetY: p.offsetY ?? 0, scale: p.scale ?? 1 };
}

/** The placement as it is written: `type`, `col`, `row`, then only the fields that differ from their default. */
export function compactPlacement(p: MapObjectPlacement): MapObjectPlacement {
  const n = normalizePlacement(p);
  const out: MapObjectPlacement = { type: n.type, col: n.col, row: n.row };
  if (n.mirror) out.mirror = true;
  if (n.variant) out.variant = n.variant;
  if (n.offsetX) out.offsetX = n.offsetX;
  if (n.offsetY) out.offsetY = n.offsetY;
  if (n.scale !== 1) out.scale = n.scale;
  return out;
}

/**
 * A legacy id that is another object mirrored (`city_wall_y`) as the base id with `mirror` toggled - the same object in
 * the same place, written the new way. Other placements are returned as they are.
 */
export function canonicalPlacement(p: MapObjectPlacement): MapObjectPlacement {
  const base = isBuiltInObject(p.type) ? LEGACY_MIRRORED_TYPES[p.type] : undefined;
  return base ? compactPlacement({ ...p, type: base, mirror: !p.mirror }) : p;
}

export function serializeMapObjects(mapId: string, objects: readonly MapObjectPlacement[]): MapObjectsDocument {
  return { format: MAP_OBJECTS_FORMAT, version: MAP_OBJECTS_VERSION, mapId, objects: objects.map(compactPlacement) };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parsePlacement(raw: unknown, index: number): MapObjectPlacement {
  const fail = (what: string): never => {
    throw new Error(`Map objects: entry ${index} ${what}.`);
  };
  if (!isRecord(raw)) return fail('is not an object');
  const { type, col, row, mirror, variant, offsetX, offsetY, scale } = raw;
  if (typeof type !== 'string' || !type) return fail('has no type');
  if (!Number.isInteger(col) || !Number.isInteger(row)) return fail(`(${type}) needs a whole col and row`);
  const number = (v: unknown, name: string, fallback: number): number => {
    if (v === undefined || v === null) return fallback;
    if (typeof v !== 'number' || !Number.isFinite(v)) return fail(`(${type}) has an invalid ${name}`);
    return v;
  };
  if (mirror !== undefined && mirror !== null && typeof mirror !== 'boolean') return fail(`(${type}) has an invalid mirror`);
  if (variant !== undefined && variant !== null && typeof variant !== 'string') return fail(`(${type}) has an invalid variant`);
  const s = number(scale, 'scale', 1);
  if (s <= 0) return fail(`(${type}) has an invalid scale`);
  return compactPlacement({
    type,
    col: col as number,
    row: row as number,
    mirror: mirror === true,
    variant: (variant as string | null | undefined) ?? undefined,
    offsetX: number(offsetX, 'offsetX', 0),
    offsetY: number(offsetY, 'offsetY', 0),
    scale: s,
  });
}

/**
 * Reads a map objects document (data only: unknown fields are ignored, anything malformed is refused with the entry
 * named). Accepts version 1 and 2 documents and a bare array of placements; a newer version is refused.
 */
export function parseMapObjects(raw: unknown): { mapId: string | null; version: number; objects: MapObjectPlacement[] } {
  if (Array.isArray(raw)) return { mapId: null, version: 1, objects: raw.map(parsePlacement) };
  if (!isRecord(raw)) throw new Error('Map objects: not a map objects document.');
  if (raw.format !== undefined && raw.format !== MAP_OBJECTS_FORMAT) throw new Error(`Map objects: unknown format "${String(raw.format)}".`);
  const version = raw.version === undefined ? 1 : raw.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new Error('Map objects: invalid version.');
  if (version > MAP_OBJECTS_VERSION) throw new Error(`Map objects: version ${version} is newer than this build reads (${MAP_OBJECTS_VERSION}).`);
  if (!Array.isArray(raw.objects)) throw new Error('Map objects: "objects" must be a list.');
  return { mapId: typeof raw.mapId === 'string' ? raw.mapId : null, version, objects: raw.objects.map(parsePlacement) };
}

/** A map definition with its object list replaced by a document's (the rest of the map untouched). */
export function withMapObjects(definition: MapDefinition, objects: readonly MapObjectPlacement[]): MapDefinition {
  return { ...definition, objects: [...objects] };
}
