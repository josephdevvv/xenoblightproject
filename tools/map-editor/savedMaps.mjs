// Writes map objects saved from the Map Object Editor into the project: one file, src/world/maps/data/
// savedMapObjects.json, which the game reads (src/world/maps/SavedMapObjects.ts). Used only by the dev server's editor
// API (auth.mjs), behind the editor's session - the game has no way to write it.
//
// What arrives is data from a browser, so it is rebuilt field by field here: only the known fields of a placement are
// kept, with the types and ranges the game's reader (MapObjectData.parseMapObjects) accepts.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const SAVED_MAPS_FORMAT = 'xenoblight-saved-map-objects';
export const SAVED_MAPS_VERSION = 1;
export const MAP_OBJECTS_FORMAT = 'xenoblight-map-objects';
export const MAP_OBJECTS_VERSION = 2;
/** Largest request body the save route reads. */
export const SAVE_BODY_LIMIT = 4 * 1024 * 1024;

const MAX_OBJECTS = 20000;
const ID = /^[a-z][a-z0-9_]{0,63}$/;
const NAME = /^[A-Za-z0-9_@.-]{1,64}$/;
/** The editor's placeholder assets exist on the editor page only: the game cannot load them. */
const PLACEHOLDER = /^fixture_/;

const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (message) => {
  throw new Error(message);
};

/** A map id as a key of the file (never a prototype name, a path or anything but a plain id). */
export function cleanMapId(raw) {
  if (typeof raw !== 'string' || !ID.test(raw)) fail('invalid map id');
  return raw;
}

function cleanPlacement(raw, index) {
  const at = `object ${index}`;
  if (!isRecord(raw)) fail(`${at} is not an object`);
  if (typeof raw.type !== 'string' || !NAME.test(raw.type)) fail(`${at} has an invalid type`);
  if (PLACEHOLDER.test(raw.type)) fail(`${at} (${raw.type}) is an editor placeholder: the game cannot load it`);
  const whole = (v) => Number.isInteger(v) && v >= 0 && v < 100000;
  if (!whole(raw.col) || !whole(raw.row)) fail(`${at} (${raw.type}) needs a whole col and row`);
  const out = { type: raw.type, col: raw.col, row: raw.row };
  if (raw.mirror !== undefined && raw.mirror !== null && typeof raw.mirror !== 'boolean') fail(`${at} (${raw.type}) has an invalid mirror`);
  if (raw.mirror === true) out.mirror = true;
  if (raw.variant !== undefined && raw.variant !== null) {
    if (typeof raw.variant !== 'string' || !NAME.test(raw.variant)) fail(`${at} (${raw.type}) has an invalid variant`);
    out.variant = raw.variant;
  }
  for (const key of ['offsetX', 'offsetY']) {
    if (raw[key] === undefined || raw[key] === null) continue;
    if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key]) || Math.abs(raw[key]) > 100000) fail(`${at} (${raw.type}) has an invalid ${key}`);
    if (raw[key] !== 0) out[key] = raw[key];
  }
  if (raw.scale !== undefined && raw.scale !== null) {
    if (typeof raw.scale !== 'number' || !Number.isFinite(raw.scale) || raw.scale <= 0 || raw.scale > 100) fail(`${at} (${raw.type}) has an invalid scale`);
    if (raw.scale !== 1) out.scale = raw.scale;
  }
  return out;
}

/** NPC / portal placements by id (tile + mirror only), rebuilt field by field; undefined when there are none. */
function cleanEntities(raw, what) {
  if (raw === undefined || raw === null) return undefined;
  if (!isRecord(raw)) fail(`"${what}" must be an object of placements by id`);
  const out = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!ID.test(id)) fail(`${what}: invalid id`);
    if (!isRecord(value) || !Number.isInteger(value.col) || !Number.isInteger(value.row) || value.col < 0 || value.row < 0 || value.col >= 100000 || value.row >= 100000) fail(`${what}: ${id} needs a whole col and row`);
    if (value.mirror !== undefined && value.mirror !== null && typeof value.mirror !== 'boolean') fail(`${what}: ${id} has an invalid mirror`);
    out[id] = value.mirror === true ? { col: value.col, row: value.row, mirror: true } : { col: value.col, row: value.row };
  }
  return Object.keys(out).length ? out : undefined;
}

/** A map objects document from the editor, rebuilt from its known fields. Throws with the reason. */
export function cleanMapDocument(raw) {
  if (!isRecord(raw) || raw.format !== MAP_OBJECTS_FORMAT) fail('not a map objects document');
  if (raw.version !== MAP_OBJECTS_VERSION) fail(`unsupported document version (this server writes version ${MAP_OBJECTS_VERSION})`);
  const mapId = cleanMapId(raw.mapId);
  if (!Array.isArray(raw.objects)) fail('"objects" must be a list');
  if (raw.objects.length > MAX_OBJECTS) fail('too many objects');
  const doc = { format: MAP_OBJECTS_FORMAT, version: MAP_OBJECTS_VERSION, mapId, objects: raw.objects.map(cleanPlacement) };
  // where the map's NPCs and portals stand - only when the document says
  const npcs = cleanEntities(raw.npcs, 'npcs');
  const portals = cleanEntities(raw.portals, 'portals');
  if (npcs) doc.npcs = npcs;
  if (portals) doc.portals = portals;
  return doc;
}

/** The file's text: maps sorted by id, one object per line (so a change to one object is one line in a diff). */
export function formatSavedMaps(maps) {
  const ids = Object.keys(maps).sort();
  const lines = ['{', ` "format": ${JSON.stringify(SAVED_MAPS_FORMAT)},`, ` "version": ${SAVED_MAPS_VERSION},`];
  if (ids.length === 0) lines.push(' "maps": {}');
  else {
    lines.push(' "maps": {');
    ids.forEach((id, i) => {
      const doc = maps[id];
      const parts = [`   "format": ${JSON.stringify(MAP_OBJECTS_FORMAT)}`, `   "version": ${MAP_OBJECTS_VERSION}`, `   "mapId": ${JSON.stringify(id)}`];
      parts.push(doc.objects.length === 0 ? '   "objects": []' : ['   "objects": [', ...doc.objects.map((o, n) => `    ${JSON.stringify(o)}${n < doc.objects.length - 1 ? ',' : ''}`), '   ]'].join('\n'));
      // NPC / portal placements, one table per line - written only when the map has some
      if (doc.npcs) parts.push(`   "npcs": ${JSON.stringify(doc.npcs)}`);
      if (doc.portals) parts.push(`   "portals": ${JSON.stringify(doc.portals)}`);
      lines.push(`  ${JSON.stringify(id)}: {`, parts.join(',\n'), `  }${i < ids.length - 1 ? ',' : ''}`);
    });
    lines.push(' }');
  }
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

/**
 * The saved-maps file. `save` replaces one map's objects, `discard` removes a map from the file (the game then plays
 * its built-in layout again); the other maps in the file are kept as they are. `onWrite(maps)` is told after every write
 * (verified on disk), with every map the file now holds.
 */
export function createSavedMapStore({ file, onWrite = () => {} }) {
  /** The maps in the file now. A file this server cannot read is never overwritten: that would lose saved maps. */
  const read = () => {
    const maps = Object.create(null);
    if (!existsSync(file)) return maps;
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    if (!isRecord(raw) || raw.format !== SAVED_MAPS_FORMAT || raw.version !== SAVED_MAPS_VERSION || !isRecord(raw.maps)) fail('the saved-maps file is not in the format this server writes');
    for (const [id, doc] of Object.entries(raw.maps)) maps[cleanMapId(id)] = cleanMapDocument({ ...doc, mapId: id });
    return maps;
  };
  const write = (maps) => {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    const text = formatSavedMaps(maps);
    writeFileSync(temp, text, 'utf8');
    renameSync(temp, file); // the file is replaced whole: never left half written
    // read back: a save is only reported done once the file on disk holds exactly what was written
    if (readFileSync(file, 'utf8') !== text) fail(`${file} does not hold what was written (another program may have changed or locked it)`);
    onWrite(maps);
  };
  const attempt = (work) => {
    try {
      return work();
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  };
  return {
    file,
    /** { ok: true, mapId, objects } or { ok: false, error }. */
    save: (raw) =>
      attempt(() => {
        const doc = cleanMapDocument(raw);
        const maps = read();
        maps[doc.mapId] = doc;
        write(maps);
        return { ok: true, mapId: doc.mapId, objects: doc.objects.length };
      }),
    /** { ok: true, mapId, removed } or { ok: false, error }. */
    discard: (rawId) =>
      attempt(() => {
        const mapId = cleanMapId(rawId);
        const maps = read();
        const removed = mapId in maps;
        if (removed) {
          delete maps[mapId];
          write(maps);
        }
        return { ok: true, mapId, removed };
      }),
    /** Map id -> number of saved objects. */
    list: () => attempt(() => ({ ok: true, maps: Object.fromEntries(Object.entries(read()).map(([id, doc]) => [id, doc.objects.length])) })),
  };
}
