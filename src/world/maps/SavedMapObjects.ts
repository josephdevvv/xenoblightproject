import type { MapDefinition, MapObjectPlacement } from '../MapData';
import { MapLayout } from '../MapLayout';
import { parseMapObjects, withMapObjects } from '../objects/MapObjectData';
import saved from './data/savedMapObjects.json';

/**
 * Map objects saved into the project (`maps/data/savedMapObjects.json`): for each map that was saved, the complete
 * list of its map-level objects, as a map objects document (MapObjectData). A map that is in the file is played with
 * those objects; a map that is not keeps the layout its definition builds in code. Everything else of a map (ground,
 * paths, structures, spawn, portals, NPCs) always comes from its definition.
 *
 * The file is data, written by a developer tool and committed like any other source file; the game only reads it.
 * Saved objects that cannot be played (an unknown asset, an overlap, a blocked spawn ...) are never loaded: the map
 * falls back to its built-in layout and the reason is logged.
 */

export const SAVED_MAP_OBJECTS_FORMAT = 'xenoblight-saved-map-objects';
export const SAVED_MAP_OBJECTS_VERSION = 1;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads the saved-maps file: map id -> its objects. Throws on anything malformed, naming the map. */
export function parseSavedMapObjects(raw: unknown): Map<string, MapObjectPlacement[]> {
  if (!isRecord(raw) || raw.format !== SAVED_MAP_OBJECTS_FORMAT) throw new Error('Saved map objects: not a saved-maps file.');
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) throw new Error('Saved map objects: invalid version.');
  if (raw.version > SAVED_MAP_OBJECTS_VERSION) throw new Error(`Saved map objects: version ${raw.version} is newer than this build reads (${SAVED_MAP_OBJECTS_VERSION}).`);
  if (!isRecord(raw.maps)) throw new Error('Saved map objects: "maps" must be an object.');
  const out = new Map<string, MapObjectPlacement[]>();
  for (const [id, document] of Object.entries(raw.maps)) {
    let parsed: ReturnType<typeof parseMapObjects>;
    try {
      parsed = parseMapObjects(document);
    } catch (e) {
      throw new Error(`Saved map objects: map "${id}": ${(e as Error).message}`);
    }
    if (parsed.mapId !== id) throw new Error(`Saved map objects: map "${id}" holds a document written for "${String(parsed.mapId)}".`);
    out.set(id, parsed.objects);
  }
  return out;
}

const store = new Map<string, readonly MapObjectPlacement[]>();
try {
  for (const [id, objects] of parseSavedMapObjects(saved)) store.set(id, objects);
} catch (e) {
  // a broken file must not stop the game: every map then plays its built-in layout (the tests refuse such a file)
  console.error(`[maps] ${(e as Error).message} - saved map objects are ignored.`);
}

/**
 * The whole saved-maps file again, as it is now (the dev server sends it after a save from the map editor -
 * SavedMapsLive): every map built from now on uses it. False = it could not be read; nothing changed.
 */
export function replaceSavedMapObjects(raw: unknown): boolean {
  let maps: Map<string, MapObjectPlacement[]>;
  try {
    maps = parseSavedMapObjects(raw);
  } catch (e) {
    console.error(`[maps] ${(e as Error).message} - the saved map objects in use are kept.`);
    return false;
  }
  store.clear();
  for (const [id, objects] of maps) store.set(id, objects);
  resolved.clear();
  return true;
}

/** The objects saved for a map, or null when it was never saved (its built-in layout applies). */
export function savedMapObjects(mapId: string): readonly MapObjectPlacement[] | null {
  return store.get(mapId) ?? null;
}

/**
 * Tells this running page what the file now holds for a map (null: nothing) - for the tool that has just written the
 * file, so the page does not have to be reloaded to agree with it. The game never calls this.
 */
export function setSavedMapObjects(mapId: string, objects: readonly MapObjectPlacement[] | null): void {
  if (objects) store.set(mapId, objects);
  else store.delete(mapId);
  resolved.delete(mapId);
}

/** Why a map cannot be played with these objects (the reason the map model gives), or null when it can. */
export function savedObjectsProblem(definition: MapDefinition, objects: readonly MapObjectPlacement[]): string | null {
  try {
    new MapLayout(withMapObjects(definition, objects)); // validates every object, the collision and the spawn
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const resolved = new Map<string, { source: MapDefinition; objects: readonly MapObjectPlacement[]; result: MapDefinition }>();

/** A map as the game plays it: with its saved objects when there are any (and they are playable), else as defined. */
export function withSavedObjects(definition: MapDefinition): MapDefinition {
  const objects = store.get(definition.id);
  if (!objects) return definition;
  const cached = resolved.get(definition.id);
  if (cached && cached.source === definition && cached.objects === objects) return cached.result;
  const problem = savedObjectsProblem(definition, objects);
  if (problem) console.error(`[maps] the saved objects of "${definition.id}" cannot be played (${problem}) - its built-in layout is used.`);
  const result = problem ? definition : withMapObjects(definition, objects);
  resolved.set(definition.id, { source: definition, objects, result });
  return result;
}
