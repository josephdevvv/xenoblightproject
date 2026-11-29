import saved from './data/savedMapObjects.json';

/**
 * Where the NPCs and portals of a map stand when that was changed in the map editor: saved with the map's objects in
 * `maps/data/savedMapObjects.json` (`maps.<id>.npcs` / `.portals`, by NPC id / portal id). Only the tile and whether
 * the figure is drawn mirrored (Flip X) are placement; everything else about an NPC or a portal - its id, dialogue,
 * quests, animation, a portal's destination - stays in its definition and is never stored here.
 *
 * Pure data: the game reads it (NpcDefinition.npcsOnMap, Portals.portalOnMap); nothing in the game writes it. An
 * entry for an id the game does not know, or on another map than the definition's, is simply never asked for.
 */
export interface EntityPlacement {
  col: number;
  row: number;
  /** Drawn mirrored (Flip X). */
  mirror?: boolean;
}

export type EntityPlacements = Record<string, EntityPlacement>;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ID = /^[a-z][a-z0-9_]*$/;

/** Reads a table of placements by id (strict: whole tiles, a real boolean; `undefined` = no table). */
export function parseEntityPlacements(raw: unknown, what: string): EntityPlacements {
  if (raw === undefined || raw === null) return {};
  if (!isRecord(raw)) throw new Error(`${what} must be an object of placements by id.`);
  const out: EntityPlacements = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!ID.test(id)) throw new Error(`${what}: "${id}" is not an id.`);
    if (!isRecord(value) || !Number.isInteger(value.col) || !Number.isInteger(value.row) || (value.col as number) < 0 || (value.row as number) < 0) throw new Error(`${what}: ${id} needs a whole col and row.`);
    if (value.mirror !== undefined && value.mirror !== null && typeof value.mirror !== 'boolean') throw new Error(`${what}: ${id} has an invalid mirror.`);
    out[id] = value.mirror === true ? { col: value.col as number, row: value.row as number, mirror: true } : { col: value.col as number, row: value.row as number };
  }
  return out;
}

/** The placement as it is written: the tile, and `mirror` only when set. */
export function compactEntityPlacement(p: EntityPlacement): EntityPlacement {
  return p.mirror === true ? { col: p.col, row: p.row, mirror: true } : { col: p.col, row: p.row };
}

export const sameEntityPlacement = (a: EntityPlacement, b: EntityPlacement): boolean => a.col === b.col && a.row === b.row && (a.mirror === true) === (b.mirror === true);

interface SavedEntities {
  npcs: EntityPlacements;
  portals: EntityPlacements;
}

/** The NPC and portal placements of every saved map of a saved-maps file (map id -> its tables). */
export function parseSavedEntities(raw: unknown): Map<string, SavedEntities> {
  const out = new Map<string, SavedEntities>();
  const maps = isRecord(raw) && isRecord(raw.maps) ? raw.maps : {};
  for (const [mapId, document] of Object.entries(maps)) {
    if (!isRecord(document)) continue;
    out.set(mapId, { npcs: parseEntityPlacements(document.npcs, `Saved map "${mapId}": npcs`), portals: parseEntityPlacements(document.portals, `Saved map "${mapId}": portals`) });
  }
  return out;
}

const store = new Map<string, SavedEntities>();
try {
  for (const [mapId, entities] of parseSavedEntities(saved)) store.set(mapId, entities);
} catch (e) {
  // a broken table must not stop the game: everyone then stands where their definition says (the tests refuse such a file)
  console.error(`[maps] ${(e as Error).message} - saved NPC / portal placements are ignored.`);
}

/** The whole saved-maps file again, as it is now (SavedMapsLive). False = it could not be read; nothing changed. */
export function replaceSavedEntities(raw: unknown): boolean {
  let maps: Map<string, SavedEntities>;
  try {
    maps = parseSavedEntities(raw);
  } catch (err) {
    console.error(`[maps] ${(err as Error).message} - the NPC / portal placements in use are kept.`);
    return false;
  }
  store.clear();
  for (const [mapId, entities] of maps) store.set(mapId, entities);
  return true;
}

/** Where an NPC was put on its map in the editor, or null: it stands where its definition says. */
export function savedNpcPlacement(mapId: string, id: string): EntityPlacement | null {
  return store.get(mapId)?.npcs[id] ?? null;
}

export function savedPortalPlacement(mapId: string, id: string): EntityPlacement | null {
  return store.get(mapId)?.portals[id] ?? null;
}

/**
 * Tells this running page what the file now holds for a map (null: nothing) - for the tool that has just written the
 * file. The game never calls this.
 */
export function setSavedEntities(mapId: string, entities: { npcs?: EntityPlacements; portals?: EntityPlacements } | null): void {
  if (entities) store.set(mapId, { npcs: { ...entities.npcs }, portals: { ...entities.portals } });
  else store.delete(mapId);
}

/** A definition standing where it was placed: its tile and mirror replaced, everything else its own. */
export function placed<T extends { tile: { col: number; row: number }; mirror?: boolean }>(definition: T, placement: EntityPlacement | null): T {
  if (!placement) return definition;
  return { ...definition, tile: { col: placement.col, row: placement.row }, mirror: placement.mirror === true };
}
