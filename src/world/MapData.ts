import type { TileCoord } from '../core/types';
import type { DecorTextureId, ObjectTextureId } from '../assets/TextureKeys';
import type { StructureType } from './structures/StructureBlueprints';
import type { WallRun } from './structures/StructureGeometry';

export type { WallRun } from './structures/StructureGeometry';

/** Paved surfaces. Everything not covered by a surface, vent or building is plain ground. */
export type SurfaceType = 'path' | 'cobble_broken' | 'plaza';

export interface MapRect {
  col: number;
  row: number;
  w: number;
  h: number;
  /** Default 'path' (intact cobbles). Later rects override earlier ones. */
  surface?: SurfaceType;
}

/** A built-in prop id, or the id of a data-driven environment asset (world/objects/EnvironmentAssets). */
export type MapObjectType = ObjectTextureId | (string & {});

/**
 * One placed object. (col, row) is the minimum (top) corner tile of its footprint AS PLACED - a mirrored 3 x 2 object
 * covers 2 x 3 tiles from there. Every field after `type` is optional and defaults to the legacy behaviour, so map data
 * written before orientation existed loads unchanged.
 */
export interface MapObjectPlacement extends TileCoord {
  type: MapObjectType;
  /** Placed mirrored (Flip X): the same asset and texture facing the other way, with its footprint, collision, ground anchor and depth box transposed. Default false. */
  mirror?: boolean;
  /** Dedicated directional variant of an environment asset (default: the asset's own art). */
  variant?: string;
  /** Visual offset of this instance from its ground point, world px (default 0). Never moves its collision. */
  offsetX?: number;
  offsetY?: number;
  /** Display scale of this instance, about its ground anchor (default 1; nearest-neighbour). Never changes its collision. */
  scale?: number;
}

/** A multi-tile structure; (col, row) is the footprint's top (minimum) corner tile. */
export interface StructurePlacement extends TileCoord {
  type: StructureType;
}

/** Flat walkable ground detail (moss, cracks, debris). Position is the tile centre plus an offset. */
export interface DecorPlacement extends TileCoord {
  type: DecorTextureId;
  /** Offset from the tile centre in tiles (default 0). */
  dx?: number;
  dy?: number;
}

/** Seeded random ground details over an area (skips paved tiles, buildings and props). */
export interface DecorScatter {
  area: MapRect;
  /** Fraction of eligible tiles that get a detail (0..1). */
  density: number;
  types: DecorTextureId[];
}

/** Named area of the map (documentation, review overlays, validation). */
export interface MapZone {
  id: string;
  name: string;
  area: MapRect;
  /** A tile inside the zone that must be reachable from the spawn. */
  probe: TileCoord;
}

/**
 * Data-only map description. Later milestones can load the same shape from JSON / a map editor export.
 */
export interface MapDefinition {
  id: string;
  name: string;
  cols: number;
  rows: number;
  /** Seed for picking ground tile variants and scattering details. */
  seed: number;
  paths: MapRect[];
  /** Smoking ground fissures (walkable). */
  vents: TileCoord[];
  objects: MapObjectPlacement[];
  structures: StructurePlacement[];
  walls?: WallRun[];
  decor?: DecorPlacement[];
  scatter?: DecorScatter[];
  zones?: MapZone[];
  /** Tiles nothing can walk on (movement and pathfinding), with nothing drawn - e.g. beside a portal. */
  blocked?: TileCoord[];
  spawn: TileCoord;
}
