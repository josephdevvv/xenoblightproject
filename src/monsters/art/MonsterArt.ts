import { ATTACK_IMPACT_FRAME } from '../../combat/AttackTiming';
import darkAvian from './dark_avian.generated.json';
import giantLandJellyfish from './giant_land_jellyfish.generated.json';
import mutantBoar from './mutant_boar.generated.json';
import mutantCrocodile from './mutant_crocodile.generated.json';
import mutantDeer from './mutant_deer.generated.json';
import mutantWolf from './mutant_wolf.generated.json';
import mutatedSoldier from './mutated_soldier.generated.json';
import undeadFarmer from './undead_farmer.generated.json';
import voidMite from './void_mite.generated.json';

/**
 * Monster sprite sets. The first four come from the delivered packs (art-source/monsters/<id>/), imported by
 * tools/import-monster-packs.mjs into one sheet per action (rows SE, SW, NE, NW) plus generated metadata:
 * frame sizes and counts, ground anchors per direction (measured from the art) and the attack VFX offset; their
 * timing and combat frames (contact, red hit flash) are design data written here.
 *
 * The Monster Forge monsters (Mutant Deer, Mutant Crocodile, Undead Farmer, Mutated Soldier, Giant Land Jellyfish) are
 * imported by tools/import-monster-forge.mjs: the approved atlases unchanged, and their approved metadata - frame
 * timing, impactFrame, reactionFrame, ground anchor, the hit VFX pivot - in the generated json, read by forgeArt().
 *
 * Visual only: nothing here is stats, AI or combat.
 */

/** The four isometric facings every monster sheet provides (row order of the imported sheets). */
export type MonsterFacing = 'SE' | 'SW' | 'NE' | 'NW';
export const MONSTER_FACINGS: readonly MonsterFacing[] = ['SE', 'SW', 'NE', 'NW'];

export type MonsterAction = 'idle' | 'walk' | 'attack' | 'hit' | 'death';
export const MONSTER_ACTIONS: readonly MonsterAction[] = ['idle', 'walk', 'attack', 'hit', 'death'];

export interface MonsterSheetMeta {
  file: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  /** Ground contact point (feet / root) inside a frame, per facing. */
  anchors: Record<MonsterFacing, { x: number; y: number }>;
  /** Monster Forge sets: the approved frame duration, loop and key frames of this action. */
  frameDurationMs?: number;
  loop?: boolean;
  impactFrame?: number;
  reactionFrame?: number;
}

export interface MonsterArtMeta {
  id: string;
  name: string;
  rows: MonsterFacing[];
  actions: Record<MonsterAction, MonsterSheetMeta>;
  vfx: {
    file: string;
    frameWidth: number;
    frameHeight: number;
    frames: number;
    /** Measured by the import (kept in the generated metadata; not used at runtime any more). */
    origins: Record<MonsterFacing, { x: number; y: number }>;
    /** Old attacker-relative offsets (import data only). Runtime: the VFX is drawn ON the target's body. */
    offsets: Record<MonsterFacing, { x: number; y: number }>;
    /** Monster Forge sets: the approved pivot per facing - the VFX frame point placed on the target's hit point. */
    pivots?: Record<MonsterFacing, { x: number; y: number }>;
    frameDurationMs?: number;
  };
}

export interface MonsterActionTiming {
  frameRate: number;
  /** -1 = loop, 0 = play once (and hold the last frame). */
  repeat: number;
}

export interface MonsterArt {
  meta: MonsterArtMeta;
  /** Folder under /public. */
  basePath: string;
  timing: Record<MonsterAction, MonsterActionTiming>;
  /** 1-based attack frame on which the hit lands (global rule: frame 4; the Mutant Boar's Stomp: 6). Damage and VFX happen here. */
  impactFrame: number;
  vfxFrameRate: number;
  /** 1-based hit-reaction frames tinted red to show damage. */
  hitTintFrames: readonly number[];
}

/** The Mutant Boar's Stomp hits on its 6th frame (1-based; the pack's stomp_contact frame). */
export const MUTANT_BOAR_IMPACT_FRAME = 6;

/** Multiplicative red: outlines stay dark, transparency is untouched. */
export const HIT_TINT = 0xff5050;

/**
 * A Monster Forge set: every timing and key frame from its approved metadata (frame duration -> frame rate, loop,
 * impactFrame), the static as a 1-frame loop, the death held on its last frame, the red flash from the first frame
 * to the approved reactionFrame (the global [1, 2] rule).
 */
function forgeArt(meta: MonsterArtMeta, basePath: string): MonsterArt {
  const a = meta.actions;
  const rate = (ms: number | undefined): number => 1000 / (ms ?? 100);
  const once = (m: MonsterSheetMeta): MonsterActionTiming => ({ frameRate: rate(m.frameDurationMs), repeat: m.loop ? -1 : 0 });
  if (!a.attack.impactFrame || !a.hit.reactionFrame || !meta.vfx.frameDurationMs) throw new Error(`${meta.id}: Monster Forge metadata incomplete`);
  return {
    meta,
    basePath,
    timing: { idle: { frameRate: 1, repeat: -1 }, walk: { frameRate: rate(a.walk.frameDurationMs), repeat: -1 }, attack: once(a.attack), hit: once(a.hit), death: once(a.death) },
    impactFrame: a.attack.impactFrame,
    vfxFrameRate: rate(meta.vfx.frameDurationMs),
    hitTintFrames: Array.from({ length: a.hit.reactionFrame }, (_, i) => i + 1),
  };
}

export const MONSTER_ART = {
  void_mite: {
    meta: voidMite as MonsterArtMeta,
    basePath: 'assets/monsters/void_mite/',
    timing: {
      idle: { frameRate: 1, repeat: -1 },
      walk: { frameRate: 8, repeat: -1 },
      attack: { frameRate: 10, repeat: 0 },
      hit: { frameRate: 12, repeat: 0 },
      death: { frameRate: 8, repeat: 0 },
    },
    impactFrame: ATTACK_IMPACT_FRAME,
    vfxFrameRate: 12,
    hitTintFrames: [1, 2],
  },
  mutant_wolf: {
    meta: mutantWolf as MonsterArtMeta,
    basePath: 'assets/monsters/mutant_wolf/',
    timing: {
      idle: { frameRate: 1, repeat: -1 },
      walk: { frameRate: 10, repeat: -1 },
      attack: { frameRate: 12, repeat: 0 },
      hit: { frameRate: 12, repeat: 0 },
      death: { frameRate: 8, repeat: 0 },
    },
    impactFrame: ATTACK_IMPACT_FRAME,
    vfxFrameRate: 14,
    hitTintFrames: [1, 2],
  },
  // Flying: 4 flight frames (wing beats), the 6-frame attack with the pack's mouth effect (it starts on
  // frame 4, the global hit frame), the 3-frame impact burst drawn on the target.
  dark_avian: {
    meta: darkAvian as MonsterArtMeta,
    basePath: 'assets/monsters/dark_avian/',
    timing: {
      idle: { frameRate: 1, repeat: -1 },
      walk: { frameRate: 8, repeat: -1 },
      attack: { frameRate: 10, repeat: 0 },
      hit: { frameRate: 12, repeat: 0 },
      death: { frameRate: 8, repeat: 0 },
    },
    impactFrame: ATTACK_IMPACT_FRAME,
    vfxFrameRate: 12,
    hitTintFrames: [1, 2],
  },
  // The Mutant Wolf's playback rules (rates, loops, red hit frames) on the boar's own clips: walk 6, the 8-frame
  // Stomp, hit 4, death 6 (holds its last pose). Its stomp lands on frame 6 (the pack's stomp_contact frame) - the
  // one exception to the global frame-4 rule; the 4-frame ground-spike burst plays on the target then.
  mutant_boar: {
    meta: mutantBoar as MonsterArtMeta,
    basePath: 'assets/monsters/mutant_boar/',
    timing: {
      idle: { frameRate: 1, repeat: -1 },
      walk: { frameRate: 10, repeat: -1 },
      attack: { frameRate: 12, repeat: 0 },
      hit: { frameRate: 12, repeat: 0 },
      death: { frameRate: 8, repeat: 0 },
    },
    impactFrame: MUTANT_BOAR_IMPACT_FRAME,
    vfxFrameRate: 14,
    hitTintFrames: [1, 2],
  },
  // Monster Forge (approved 4-direction sets; every timing from their metadata - see forgeArt)
  mutant_deer: forgeArt(mutantDeer as MonsterArtMeta, 'assets/monsters/mutant_deer/'),
  mutant_crocodile: forgeArt(mutantCrocodile as MonsterArtMeta, 'assets/monsters/mutant_crocodile/'),
  undead_farmer: forgeArt(undeadFarmer as MonsterArtMeta, 'assets/monsters/undead_farmer/'),
  mutated_soldier: forgeArt(mutatedSoldier as MonsterArtMeta, 'assets/monsters/mutated_soldier/'),
  // floating: the approved frames already hover 8 px over the ground anchor (no lift, the death lands by itself)
  giant_land_jellyfish: forgeArt(giantLandJellyfish as MonsterArtMeta, 'assets/monsters/giant_land_jellyfish/'),
} as const satisfies Record<string, MonsterArt>;

export type MonsterArtId = keyof typeof MONSTER_ART;

export const monsterSheetKey = (art: MonsterArtId, action: MonsterAction): string => `monster.${art}.${action}`;
export const monsterVfxKey = (art: MonsterArtId): string => `monster.${art}.vfx`;
export const monsterAnimKey = (art: MonsterArtId, action: MonsterAction, facing: MonsterFacing): string => `monster.${art}.${action}.${facing}`;
export const monsterVfxAnimKey = (art: MonsterArtId, facing: MonsterFacing): string => `monster.${art}.vfx.${facing}`;

/**
 * Where a monster's hit VFX sits on its target (fractions of the VFX frame put on the target's hit anchor): the
 * approved Monster Forge pivot of that facing, else the frame's centre (the older packs).
 */
export function monsterVfxOrigin(art: MonsterArtId, facing: MonsterFacing): { x: number; y: number } {
  const v: MonsterArtMeta['vfx'] = MONSTER_ART[art].meta.vfx;
  const p = v.pivots?.[facing];
  // (a pivot is a zero-based pixel: its centre is half a pixel in)
  return p ? { x: (p.x + 0.5) / v.frameWidth, y: (p.y + 0.5) / v.frameHeight } : { x: 0.5, y: 0.5 };
}

/** Facing for a movement direction in tile space (screen x = dx - dy, screen y = dx + dy). */
export function facingForDirection(dx: number, dy: number, current: MonsterFacing): MonsterFacing {
  const sx = dx - dy;
  const sy = dx + dy;
  if (Math.abs(sx) < 1e-6 && Math.abs(sy) < 1e-6) return current;
  // On an exact screen axis keep the current side where it is still valid.
  const east = Math.abs(sx) < 1e-6 ? current === 'SE' || current === 'NE' : sx > 0;
  const south = Math.abs(sy) < 1e-6 ? current === 'SE' || current === 'SW' : sy > 0;
  return south ? (east ? 'SE' : 'SW') : east ? 'NE' : 'NW';
}
