import type { AssetRequest } from '../../systems/AssetLoadingManager';
import type { MapDefinition } from '../MapData';
import { ASHEN_CROSSROADS } from '../maps/AshenCrossroads';
import { ASHEN_FOREST1 } from '../maps/AshenForest1';
import { DAWNKEEP } from '../maps/Dawnkeep';
import { handmadeArtAssets } from '../objects/HandmadeArt';
import { environmentArtAssets } from '../objects/ObjectRegistry';
import { withSavedObjects } from '../maps/SavedMapObjects';
import '../maps/SavedMapsLive'; // dev server: a save from the map editor reaches this page at once

/**
 * Everything needed to load a map. `definition` may later become an async fetch of map JSON;
 * `assets` lists map-specific files (the rest of the current map's art is generated at boot).
 *
 * A map is played with the objects saved for it in the project when there are any (maps/SavedMapObjects), else with
 * the layout its definition builds; `assets` follows the objects actually played, so it is read when the map loads.
 */
/**
 * Map categories: a group of maps that belong to one region and share what a region shares - now its background
 * music (audio/BgmRules `CATEGORY_BGM`). A new map of a region only states its `category` here.
 */
export const MAP_CATEGORIES = ['ashen'] as const;
export type MapCategory = (typeof MAP_CATEGORIES)[number];

export interface MapManifest {
  id: string;
  name: string;
  /** The region the map belongs to (none: a map on its own). */
  category?: MapCategory;
  definition: () => MapDefinition | Promise<MapDefinition>;
  assets: AssetRequest[];
}

export const MAP_REGISTRY: Readonly<Record<string, MapManifest>> = {
  [ASHEN_CROSSROADS.id]: {
    id: ASHEN_CROSSROADS.id,
    name: ASHEN_CROSSROADS.name,
    category: 'ashen',
    definition: () => withSavedObjects(ASHEN_CROSSROADS),
    // hand-made Zone 5 city wall / gate sprites (+ the textures of any data-driven environment asset placed on the map)
    get assets() {
      return [...handmadeArtAssets(), ...environmentArtAssets(withSavedObjects(ASHEN_CROSSROADS).objects)];
    },
  },
  [DAWNKEEP.id]: {
    id: DAWNKEEP.id,
    name: DAWNKEEP.name,
    definition: () => withSavedObjects(DAWNKEEP),
    // every object of the town is a generated environment asset (dk2_*): the textures its placements draw
    get assets() {
      return environmentArtAssets(withSavedObjects(DAWNKEEP).objects);
    },
  },
  // the dead forest outside Dawnkeep's east gate: Ashen category (its music is the Ashen zone's)
  [ASHEN_FOREST1.id]: {
    id: ASHEN_FOREST1.id,
    name: ASHEN_FOREST1.name,
    category: 'ashen',
    definition: () => withSavedObjects(ASHEN_FOREST1),
    get assets() {
      return environmentArtAssets(withSavedObjects(ASHEN_FOREST1).objects);
    },
  },
};

export const DEFAULT_MAP_ID = ASHEN_CROSSROADS.id;

/** The category of a map (null: none, or not a registered map). */
export function mapCategory(mapId: string | undefined): MapCategory | null {
  if (mapId === undefined || !Object.prototype.hasOwnProperty.call(MAP_REGISTRY, mapId)) return null;
  return MAP_REGISTRY[mapId]!.category ?? null;
}

/** The map a start of the game scene enters: a portal's map, a loaded save's map, or the first map (unknown ids ignored). */
export function startMapId(data: { mapId?: string; savedLocation?: { mapId: string } | null }): string {
  if (data.mapId && MAP_REGISTRY[data.mapId]) return data.mapId;
  const saved = data.savedLocation?.mapId;
  return saved && MAP_REGISTRY[saved] ? saved : DEFAULT_MAP_ID;
}
