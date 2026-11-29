import golden from '../../public/assets/world/portal/golden/portal_animation.json';
import type { CharacterData } from '../data/CharacterData';
import type { Point } from '../core/types';
import { placed, savedPortalPlacement } from './maps/EntityPlacements';

/**
 * Portals - data + pure rules + the one place that changes their state, unit-tested. A portal is hidden until
 * something opens it, then stands on its map with an arrow above it; the first time the player goes through it the
 * arrow goes away (going through again still works). The state is kept in the save file ("portals", optional when
 * reading), so a reload after unlocking shows it again - and nothing can open it twice.
 *
 * Replaceable: when the first city map exists, only `destination` (and a map id there) changes.
 */
export const PORTAL_STATES = ['LOCKED', 'UNLOCKED', 'ENTERED'] as const;
export type PortalState = (typeof PORTAL_STATES)[number];

export interface PortalDefinition {
  id: string;
  /** The map it stands on. */
  mapId: string;
  /** The tile it stands on (its foot is the tile centre). Not blocking: the player walks up to it. */
  tile: { col: number; row: number };
  /** Which way the gate faces (its art): see portalFacingAcross. */
  facing: PortalFacing;
  /** Drawn mirrored (Flip X): set when it was placed that way in the map editor (maps/EntityPlacements). */
  mirror?: boolean;
  /** Its art for that facing: the looping animation (`frames` cells of `width` x `height` px in one sheet) and the summon clip. */
  art: PortalArt;
  /** Where it leads: a tile, on `mapId` (another map) or on its own map when absent. */
  destination: { mapId?: string; col: number; row: number };
  /** Always open (a plain way between maps): shown without an arrow, nothing to unlock, nothing saved. */
  alwaysOpen?: boolean;
}

/**
 * The Golden Warp Portal (supplied pack Xenoblight_Golden_Warp_Portal_SE_SW_64x128, copied unchanged into
 * public/assets/world/portal/golden/): a tall golden gate, cells 64 wide x 128 high, in two facings - SE and SW (SW
 * is the exact mirror of SE). Each has two clips, read from the pack's own animation metadata (cell size, frame
 * counts, per-frame durations, ground anchor - never assumed here):
 *   loop     12 frames x 90 ms, seamless - the open gate
 *   opening  14 frames (75 / 65 ... / 90 ms), played once when the gate appears, then the loop (`summon` here)
 *
 * Ground anchor: the pixel of the cell that stands on the ground point (SE 30, 118 / SW 33, 118).
 */
export type PortalFacing = 'SE' | 'SW';

export interface PortalClip {
  /** Texture key. */
  key: string;
  url: string;
  frames: number;
  /** ms per frame, in order. */
  frameDurationsMs: readonly number[];
  loop: boolean;
}

export interface PortalArt extends PortalClip {
  facing: PortalFacing;
  /** Cell size (px): every frame of both clips. */
  width: number;
  height: number;
  /** Frames per second of the loop (its frames all last the same). */
  frameRate: number;
  /** The cell pixel on the ground point. */
  anchor: { x: number; y: number };
  /** Played once when the gate appears (the pack's "opening"). */
  summon: PortalClip;
}

const GOLDEN_BASE = 'assets/world/portal/golden/';

function goldenPortalArt(facing: PortalFacing, direction: keyof typeof golden.directions): PortalArt {
  const tag = facing.toLowerCase();
  const meta = golden.directions[direction];
  const clip = (name: 'loop' | 'opening'): PortalClip => {
    const c = meta.actions[name];
    return { key: `world.portal.golden.${tag}.${name}`, url: `${GOLDEN_BASE}golden_portal_${tag}_${name}_${c.frame_count}f.png`, frames: c.frame_count, frameDurationsMs: c.durations_ms, loop: c.loop };
  };
  const loop = clip('loop');
  return { ...loop, facing, width: golden.frame_size[0]!, height: golden.frame_size[1]!, frameRate: 1000 / loop.frameDurationsMs[0]!, anchor: { x: meta.anchor_px[0]!, y: meta.anchor_px[1]! }, summon: clip('opening') };
}

/** Both facings, registered for every portal placement (present and future). */
export const PORTAL_ART: Readonly<Record<PortalFacing, PortalArt>> = {
  SE: goldenPortalArt('SE', 'south_east'),
  SW: goldenPortalArt('SW', 'south_west'),
};

/**
 * The facing for a gate that stands across a way running along one tile axis: its face is then seen from that way.
 *   a way along the ROWS (the column stays the same; +row = down-left on screen)  -> SE
 *   a way along the COLUMNS (the row stays the same; +col = down-right on screen) -> SW
 * Only the front was drawn, so a gate approached from the far side (from up-right / up-left) uses the same art.
 */
export function portalFacingAcross(way: 'rows' | 'columns'): PortalFacing {
  return way === 'rows' ? 'SE' : 'SW';
}

/** Every texture a portal needs (its loop and its summon clip). */
export function portalSheets(art: PortalArt): { key: string; url: string; width: number; height: number }[] {
  return [art, art.summon].map((c) => ({ key: c.key, url: c.url, width: art.width, height: art.height }));
}

export const PORTALS = {
  /** Dawnkeep's gate: opened by Sonny ("Roland sent me"); leads just inside Dawnkeep's main gate. */
  dawnkeep_gate: {
    id: 'dawnkeep_gate',
    mapId: 'ashen_crossroads',
    tile: { col: 14, row: 3 },
    // at the top of the north road (column 14, walked up along the rows): the gate stands across it
    facing: portalFacingAcross('rows'),
    art: PORTAL_ART[portalFacingAcross('rows')],
    destination: { mapId: 'dawnkeep', col: 47, row: 86 },
  },
  /** The way back: right outside Dawnkeep's gate, to the road just below the Ashen gate portal. */
  dawnkeep_exit: {
    id: 'dawnkeep_exit',
    mapId: 'dawnkeep',
    tile: { col: 47, row: 91 },
    // outside the main gate, on the gate road (column 47, along the rows)
    facing: portalFacingAcross('rows'),
    art: PORTAL_ART[portalFacingAcross('rows')],
    destination: { mapId: 'ashen_crossroads', col: 14, row: 5 },
    alwaysOpen: true,
  },
  /** Dawnkeep's east gate: right outside it, the way to the Ashen forest (arrives on the forest road by the city wall). */
  dawnkeep_east: {
    id: 'dawnkeep_east',
    mapId: 'dawnkeep',
    tile: { col: 91, row: 68 },
    // outside the east gate, on the way running along the columns (row 68): the gate stands across it
    facing: portalFacingAcross('columns'),
    art: PORTAL_ART[portalFacingAcross('columns')],
    destination: { mapId: 'ashen_forest1', col: 7, row: 50 },
    alwaysOpen: true,
  },
  /** The way back from the forest: in front of the city gate at the west end of the forest road, to just inside Dawnkeep's east gate. */
  ashen_forest1_exit: {
    id: 'ashen_forest1_exit',
    mapId: 'ashen_forest1',
    tile: { col: 3, row: 50 },
    facing: portalFacingAcross('columns'),
    art: PORTAL_ART[portalFacingAcross('columns')],
    destination: { mapId: 'dawnkeep', col: 87, row: 68 },
    alwaysOpen: true,
  },
} as const satisfies Record<string, PortalDefinition>;

const ALWAYS_OPEN = new Set<string>(Object.values(PORTALS as Record<string, PortalDefinition>).filter((p) => p.alwaysOpen).map((p) => p.id));

export type PortalId = keyof typeof PORTALS;

/**
 * The portal of a map, standing where it is placed: on the tile of its definition, or where the map editor put it
 * (tile and mirror only - maps/EntityPlacements; its id, art and destination are the definition's).
 */
export function portalOnMap(mapId: string): PortalDefinition | undefined {
  return portalsOnMap(mapId)[0];
}

/** Every portal of a map (a town may have several ways out), each standing where it is placed. */
export function portalsOnMap(mapId: string): PortalDefinition[] {
  return (Object.values(PORTALS) as PortalDefinition[]).filter((p) => p.mapId === mapId).map((p) => placed(p, savedPortalPlacement(mapId, p.id)));
}

/** Tile centre of a tile (where things stand). */
/**
 * No warp right after arriving through one (no loops): portals stay shut for WARP_GUARD.ms after an arrival, and
 * - if the player arrived inside a portal's reach - until they have stepped out of it once.
 */
export const WARP_GUARD = { ms: 1000, reach: 1.5 } as const;

export interface WarpGuard {
  /** Scene time from which warping is allowed again. */
  until: number;
  /** Still standing within a portal's reach since the arrival. */
  mustLeave: boolean;
}

/** The guard right after an arrival at `now`, `distance` tiles from this map's portal (Infinity = none). */
export function arrivalGuard(now: number, distance: number): WarpGuard {
  return { until: now + WARP_GUARD.ms, mustLeave: distance <= WARP_GUARD.reach };
}

/** Per frame: once out of the portal's reach, that part of the guard is over. */
export function updateWarpGuard(g: WarpGuard, distance: number): WarpGuard {
  return g.mustLeave && distance > WARP_GUARD.reach ? { ...g, mustLeave: false } : g;
}

export function warpAllowed(g: WarpGuard | null, now: number): boolean {
  return !g || (now >= g.until && !g.mustLeave);
}

/** Where a warp puts the player: its destination tile, 15 px to the right on screen (+x = +col and -row). */
export const ARRIVAL_OFFSET_PX = 15;
const ARRIVAL_OFFSET_TILES = ARRIVAL_OFFSET_PX / 64;

export function arrivalPoint(t: { col: number; row: number }): Point {
  return { x: t.col + 0.5 + ARRIVAL_OFFSET_TILES, y: t.row + 0.5 - ARRIVAL_OFFSET_TILES };
}

/**
 * Every portal stands on its own tile: the art's ground anchor (the centre of the gate's stone base - SE 30, 118 /
 * SW 33, 118, mirrored with the gate) on the centre of its 64 x 32 ground tile, for every facing and mirror - the
 * animated sprite, the arrow above it and the step-on trigger alike. No screen offset.
 */
/** Reach of the step-on trigger around the portal's tile centre (tiles): the tile itself, corners included. */
export const PORTAL_TRIGGER_RADIUS = 0.7;

/** Where a portal stands (tile space): the centre of its tile - its base is drawn there and the trigger is centred there. */
export function portalVisualCentre(tile: { col: number; row: number }): Point {
  return tileCentre(tile);
}

/** Standing on the portal: within the trigger's reach of its tile centre, where its base stands (the player's centre, tile space). */
export function onPortalTile(p: Point, tile: { col: number; row: number }): boolean {
  const c = portalVisualCentre(tile);
  return Math.hypot(p.x - c.x, p.y - c.y) <= PORTAL_TRIGGER_RADIUS;
}

/**
 * Walking onto a portal's tile warps at once - only when the player steps ON it (was off it the frame before), it
 * is open, Auto Play / Auto Combat is off and the arrival guard allows it. Standing on it after Auto Play stops does
 * not warp: one has to step off and on again.
 */
export function stepWarps(s: { wasOn: boolean; isOn: boolean; autoPlay: boolean; state: PortalState; allowed: boolean }): boolean {
  return s.isOn && !s.wasOn && !s.autoPlay && s.state !== 'LOCKED' && s.allowed;
}

export function tileCentre(t: { col: number; row: number }): Point {
  return { x: t.col + 0.5, y: t.row + 0.5 };
}

export function isPortalState(v: unknown): v is PortalState {
  return typeof v === 'string' && (PORTAL_STATES as readonly string[]).includes(v);
}

/** Stored data -> the states of the portals this build knows (LOCKED is not stored; bad entries dropped). */
export function sanitizePortals(raw: unknown): { state: Partial<Record<PortalId, PortalState>>; dropped: string[] } {
  if (raw === undefined || raw === null) return { state: {}, dropped: [] };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { state: {}, dropped: ['portals'] };
  const state: Partial<Record<PortalId, PortalState>> = {};
  const dropped: string[] = [];
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(id in PORTALS) || ALWAYS_OPEN.has(id) || !isPortalState(v)) {
      dropped.push(`portals: ${id}`);
      continue;
    }
    if (v !== 'LOCKED') state[id as PortalId] = v;
  }
  return { state, dropped };
}

/**
 * The Ashen gate portal opens only after Tutorial Quest 07 is completed (Sonny's talk): a loaded save that has it
 * open without that - an edited or older file - gets it closed again (no way around the quest through Save / Load).
 */
export function portalsAllowed(portals: Readonly<Partial<Record<string, string>>>, quest07Completed: boolean): Partial<Record<string, string>> {
  if (quest07Completed) return { ...portals };
  const { dawnkeep_gate: _closed, ...rest } = portals;
  return rest;
}

/** Shown on its map (and clickable) once opened. */
export function portalVisible(state: PortalState): boolean {
  return state !== 'LOCKED';
}

/** The arrow above it: opened but not gone through yet. */
export function portalArrowShown(state: PortalState): boolean {
  return state === 'UNLOCKED';
}

type Listener = (character: CharacterData) => void;
const listeners = new Set<Listener>();

export const PortalService = {
  state(character: CharacterData, id: PortalId): PortalState {
    if (ALWAYS_OPEN.has(id)) return 'ENTERED';
    const v = character.portals?.[id];
    return isPortalState(v) ? v : 'LOCKED';
  },

  /** Opens a locked portal (once). True when it was opened now - never a second time. */
  unlock(character: CharacterData, id: PortalId): boolean {
    if (this.state(character, id) !== 'LOCKED') return false;
    character.portals = { ...(character.portals ?? {}), [id]: 'UNLOCKED' };
    for (const l of listeners) l(character);
    return true;
  },

  /** Going through an open portal: the first time it becomes ENTERED (no arrow any more). False while locked. */
  enter(character: CharacterData, id: PortalId): boolean {
    const s = this.state(character, id);
    if (s === 'LOCKED') return false;
    if (s === 'UNLOCKED') {
      character.portals = { ...(character.portals ?? {}), [id]: 'ENTERED' };
      for (const l of listeners) l(character);
    }
    return true;
  },

  /** A portal was opened or gone through for the first time (the quest tracker follows). */
  onChange(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
