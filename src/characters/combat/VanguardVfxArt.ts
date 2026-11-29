import { VANGUARD_ASSETS } from '../../assets/VanguardCharacters';
import type { ActionDirection } from '../../core/Direction';
import type { Gender } from '../../data/AppearanceCatalog';
import { CHARACTER_CANVAS_ROOT } from '../CharacterSheetLayout';
import type { VanguardWeaponSet } from './VanguardCombatArt';

/**
 * The approved Vanguard VFX (pure, unit-tested), read from the Sprite Forge export (vanguardAssets.generated.json:
 * sheets copied unchanged, SHA-256 checked against the forge VFX manifest; sizes, timing, start frames, anchors and
 * per-direction / per-gender offsets exactly as approved).
 *
 * Forge attach rule (the same for every effect): the VFX frame's top-left = the top-left of the caster's 64 x 64
 * character frame + offset. In the game the caster's sprite is placed by its ground root (32, 57) and drawn at the
 * character's scale, so an effect is drawn at that scale too, by one of two placements:
 *   onCaster   origin = (root - offset) / frame size, on the caster's root: it follows the caster while it plays
 *   anchored   origin = anchor / frame size, at root + (offset + anchor - root) x scale: fixed on the ground where it
 *              started (Earthshatter's slam point at the landing tile, Shield Shockwave's centre) - and so it can be
 *              scaled about that point for an enlarged footprint
 * An effect starts when the caster's clip reaches `startsOnFrame`; a time-scaled clip scales the effect the same.
 */
type Off = { dx: number; dy: number };
type ByFacing<T> = Record<ActionDirection, T>;
type ByGender<T> = Record<Gender, T>;

interface RawSheetVfx {
  id: string; revision: number; sheet: string; frameWidth: number; frameHeight: number; frames: number; frameMs: number;
  startsOnFrame: number; characterFrameMs: number; offset: ByGender<ByFacing<Off>>; order?: 'over' | 'under'; orderByFacing?: ByFacing<'over' | 'under'>;
}
interface RawLayeredVfx {
  id: string; revision: number; frameWidth: number; frameHeight: number; frames: number; frameMs: number; anchor: { x: number; y: number };
  startsOnFrame: number; characterFrameMs: number; offset: ByGender<ByFacing<Off>>;
}

const RAW = VANGUARD_ASSETS.vfx as unknown as {
  cleaving_strike: RawSheetVfx;
  crescent_slash: RawSheetVfx;
  crescent_slash_hit: { id: string; revision: number; sheet: string; frameWidth: number; frameHeight: number; frames: number; frameMs: number; anchor: { x: number; y: number }; spawnOnFrame: number };
  earthshatter: RawLayeredVfx & { layers: { behind: string; front: string }; baseFootprintTiles: number };
  shield_bash: RawSheetVfx;
  sword_tempest: Omit<RawSheetVfx, 'sheet'> & { sheets: Record<'3x1' | '3x2', string> };
  shield_shockwave: RawLayeredVfx & { layersByFootprint: Record<'3x3' | '5x5', { behind: string; front: string }> };
  war_cry_aura: RawAura;
  iron_will_aura: RawAura;
};
interface RawAura {
  id: string; revision: number; frameWidth: number; frameHeight: number; frames: number; frameMs: number; loop: boolean;
  pieces: Record<'bodyBehind' | 'ground' | 'bodyFront', string>;
  perStance: Record<string, { body: { x: number; y: number }; ground: { x: number; y: number } }>;
}

export const FACINGS: readonly ActionDirection[] = ['SE', 'SW', 'NE', 'NW'];

/** One texture to load, with the animations made from it. */
export interface VanguardVfxSheet {
  key: string;
  url: string;
  frameWidth: number;
  frameHeight: number;
  animations: { key: string; start: number; end: number; frameMs: number; loop: boolean }[];
}

const key = (name: string): string => `vfx.vanguard.${name}`;

/** A sheet with one row per facing (SE SW NE NW): one one-shot animation per row. */
function facingSheet(name: string, url: string, v: { frameWidth: number; frameHeight: number; frames: number; frameMs: number }): VanguardVfxSheet {
  return { key: key(name), url, frameWidth: v.frameWidth, frameHeight: v.frameHeight, animations: FACINGS.map((f, row) => ({ key: `${key(name)}.${f}`, start: row * v.frames, end: row * v.frames + v.frames - 1, frameMs: v.frameMs, loop: false })) };
}

/** A single strip: one animation. */
function stripSheet(name: string, url: string, v: { frameWidth: number; frameHeight: number; frames: number; frameMs: number }, loop = false): VanguardVfxSheet {
  return { key: key(name), url, frameWidth: v.frameWidth, frameHeight: v.frameHeight, animations: [{ key: `${key(name)}.play`, start: 0, end: v.frames - 1, frameMs: v.frameMs, loop }] };
}

export type AuraId = 'war_cry' | 'iron_will';
export const AURA_PIECES = ['bodyBehind', 'ground', 'bodyFront'] as const;
export type AuraPiece = (typeof AURA_PIECES)[number];
const AURAS: Record<AuraId, RawAura> = { war_cry: RAW.war_cry_aura, iron_will: RAW.iron_will_aura };

/** Every Vanguard VFX texture (loaded with a Vanguard's combat art). */
export const VANGUARD_VFX_SHEETS: readonly VanguardVfxSheet[] = [
  facingSheet('cleaving_strike', RAW.cleaving_strike.sheet, RAW.cleaving_strike),
  facingSheet('crescent_slash', RAW.crescent_slash.sheet, RAW.crescent_slash),
  stripSheet('crescent_slash_hit', RAW.crescent_slash_hit.sheet, RAW.crescent_slash_hit),
  stripSheet('earthshatter.behind', RAW.earthshatter.layers.behind, RAW.earthshatter),
  stripSheet('earthshatter.front', RAW.earthshatter.layers.front, RAW.earthshatter),
  facingSheet('shield_bash', RAW.shield_bash.sheet, RAW.shield_bash),
  facingSheet('sword_tempest.3x1', RAW.sword_tempest.sheets['3x1'], RAW.sword_tempest),
  facingSheet('sword_tempest.3x2', RAW.sword_tempest.sheets['3x2'], RAW.sword_tempest),
  ...(['3x3', '5x5'] as const).flatMap((fp) => [
    stripSheet(`shield_shockwave.${fp}.behind`, RAW.shield_shockwave.layersByFootprint[fp].behind, RAW.shield_shockwave),
    stripSheet(`shield_shockwave.${fp}.front`, RAW.shield_shockwave.layersByFootprint[fp].front, RAW.shield_shockwave),
  ]),
  ...(Object.keys(AURAS) as AuraId[]).flatMap((id) => AURA_PIECES.map((p) => stripSheet(`${id}_aura.${p}`, AURAS[id].pieces[p], AURAS[id], true))),
];

export type VfxOrder = 'over' | 'under';

/** One sprite of a skill effect, ready to place. */
export interface VanguardVfxPart {
  texture: string;
  anim: string;
  /** Sprite origin (0..1). */
  originX: number;
  originY: number;
  /** Offset from the caster's ground root, in character-frame px (multiply by the character's scale). 0,0 for onCaster parts. */
  offsetX: number;
  offsetY: number;
  /** Drawn over or under the caster. */
  order: VfxOrder;
  /** Follows the caster (true) or stays where it started (false). */
  follow: boolean;
  /** Extra scale on top of the character's (an enlarged footprint without its own approved sheet). */
  scale: number;
  /** A further copy this many tiles along the facing (Crescent Slash 3x2: the same band again, one tile deeper). */
  tilesForward: number;
}

export interface VanguardSkillVfx {
  /** ms from the start of the clip (at authored speed) until the effect starts. */
  delayMs: number;
  frameMs: number;
  parts: VanguardVfxPart[];
}

const ROOT = CHARACTER_CANVAS_ROOT;

function onCaster(name: string, v: RawSheetVfx | (Omit<RawSheetVfx, 'sheet'>), gender: Gender, facing: ActionDirection, tilesForward = 0): VanguardVfxPart {
  const o = v.offset[gender][facing];
  return {
    texture: key(name), anim: `${key(name)}.${facing}`,
    originX: (ROOT.x - o.dx) / v.frameWidth, originY: (ROOT.y - o.dy) / v.frameHeight, offsetX: 0, offsetY: 0,
    order: v.orderByFacing?.[facing] ?? v.order ?? 'over', follow: true, scale: 1, tilesForward,
  };
}

function anchored(name: string, v: RawLayeredVfx, gender: Gender, facing: ActionDirection, order: VfxOrder, scale: number): VanguardVfxPart {
  const o = v.offset[gender][facing];
  return {
    texture: key(name), anim: `${key(name)}.play`,
    originX: v.anchor.x / v.frameWidth, originY: v.anchor.y / v.frameHeight,
    offsetX: o.dx + v.anchor.x - ROOT.x, offsetY: o.dy + v.anchor.y - ROOT.y,
    order, follow: false, scale, tilesForward: 0,
  };
}

const startDelay = (v: { startsOnFrame: number; characterFrameMs: number }): number => (v.startsOnFrame - 1) * v.characterFrameMs;

export interface SkillVfxContext {
  gender: Gender;
  facing: ActionDirection;
  /** The area the cast really hits (SkillMath.skillArea). */
  area: { across: number; deep: number };
}

/**
 * The effect of a Vanguard attack skill for this cast (null: the skill has none). The footprint decides the art:
 *   Sword Tempest 3x2 and Shield Shockwave 5x5 use their own approved sheets (same anchor, offsets and timing);
 *   Earthshatter 5x5 is the approved effect scaled about its slam-point anchor by 5/3 (as its metadata prescribes);
 *   Crescent Slash 3x2 draws the approved trail twice - on the first row and one tile deeper - no scaling.
 * The caster and the weapon are never scaled.
 */
export function vanguardSkillVfx(skillId: string, c: SkillVfxContext): VanguardSkillVfx | null {
  switch (skillId) {
    case 'cleaving_strike':
      return { delayMs: startDelay(RAW.cleaving_strike), frameMs: RAW.cleaving_strike.frameMs, parts: [onCaster('cleaving_strike', RAW.cleaving_strike, c.gender, c.facing)] };
    case 'crescent_slash': {
      const rows = Math.max(1, Math.round(c.area.deep));
      return { delayMs: startDelay(RAW.crescent_slash), frameMs: RAW.crescent_slash.frameMs, parts: Array.from({ length: rows }, (_, i) => onCaster('crescent_slash', RAW.crescent_slash, c.gender, c.facing, i)) };
    }
    case 'earthshatter': {
      const scale = c.area.across / RAW.earthshatter.baseFootprintTiles;
      return { delayMs: startDelay(RAW.earthshatter), frameMs: RAW.earthshatter.frameMs, parts: [anchored('earthshatter.behind', RAW.earthshatter, c.gender, c.facing, 'under', scale), anchored('earthshatter.front', RAW.earthshatter, c.gender, c.facing, 'over', scale)] };
    }
    case 'shield_bash':
      return { delayMs: startDelay(RAW.shield_bash), frameMs: RAW.shield_bash.frameMs, parts: [onCaster('shield_bash', RAW.shield_bash, c.gender, c.facing)] };
    case 'sword_tempest': {
      const sheet = c.area.deep >= 2 ? '3x2' : '3x1';
      return { delayMs: startDelay(RAW.sword_tempest), frameMs: RAW.sword_tempest.frameMs, parts: [onCaster(`sword_tempest.${sheet}`, RAW.sword_tempest, c.gender, c.facing)] };
    }
    case 'shield_shockwave': {
      const fp = c.area.across >= 5 ? '5x5' : '3x3';
      return { delayMs: startDelay(RAW.shield_shockwave), frameMs: RAW.shield_shockwave.frameMs, parts: [anchored(`shield_shockwave.${fp}.behind`, RAW.shield_shockwave, c.gender, c.facing, 'under', 1), anchored(`shield_shockwave.${fp}.front`, RAW.shield_shockwave, c.gender, c.facing, 'over', 1)] };
    }
    default:
      return null;
  }
}

/** The per-target spark of Crescent Slash (centred on each monster it hits, on the impact frame). */
export const CRESCENT_HIT_VFX = { texture: key('crescent_slash_hit'), anim: `${key('crescent_slash_hit')}.play` } as const;

export interface AuraPart {
  piece: AuraPiece;
  texture: string;
  anim: string;
  originX: number;
  originY: number;
  /** bodyBehind under everything, ground over it and under the character, bodyFront over the character. */
  layer: -2 | -1 | 1;
}

/**
 * A buff aura's three looping pieces for the stance the character shows now (16 approved stance offsets: gender x
 * weapon set x facing). Body pieces sit on the head centre, the ground piece on the feet root - both already in the
 * approved per-stance offsets (piece top-left in character-frame px).
 */
export function auraParts(id: AuraId, gender: Gender, weapon: VanguardWeaponSet, facing: ActionDirection): AuraPart[] {
  const a = AURAS[id];
  const stance = a.perStance[`${gender}_${weapon}_${facing}`];
  if (!stance) throw new Error(`aura ${id}: no approved offsets for ${gender} ${weapon} ${facing}`);
  const part = (piece: AuraPiece, o: { x: number; y: number }, layer: -2 | -1 | 1): AuraPart => ({
    piece, texture: key(`${id}_aura.${piece}`), anim: `${key(`${id}_aura.${piece}`)}.play`,
    originX: (ROOT.x - o.x) / a.frameWidth, originY: (ROOT.y - o.y) / a.frameHeight, layer,
  });
  return [part('bodyBehind', stance.body, -2), part('ground', stance.ground, -1), part('bodyFront', stance.body, 1)];
}

export const AURA_IDS = Object.keys(AURAS) as AuraId[];

/** Versions of the approved VFX in this build (for reports and tests). */
export const VANGUARD_VFX_VERSIONS: Readonly<Record<string, number>> = Object.fromEntries(Object.values(RAW).map((v) => [v.id, v.revision]));
