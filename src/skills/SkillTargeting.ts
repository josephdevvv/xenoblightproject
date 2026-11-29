import type { Point } from '../core/types';

/**
 * How a skill is aimed - data on its definition (`targeting`, `castRange`), pure rules here, unit-tested.
 *
 *   enemy      one monster (Power Thrust)
 *   direction  a line / cone from the caster: the caster turns towards the aim first
 *   ground     a tile on the ground (a future Earthshatter: cast range 3 tiles)
 *   self       the caster (Heal, buffs)
 *   self_area  an area around the caster
 *
 * Each mode is one TARGETING TYPE (targetingType) - what the player has to do to cast it, per way of playing
 * (castFlow):
 *
 *   type                      Mouse + Keyboard              Keyboard Only / a tap on mobile
 *   single_target             pick a monster with a click   the locked monster
 *   instant_directional_aoe   at once, in the facing        at once, facing the locked monster (or the facing)
 *   ground_targeted           aim on the ground, click      the locked monster's tile   (mobile: hold + drag)
 *   instant_self_aoe          at once                       at once
 *   self_buff                 at once                       at once
 *
 * Only a ground-targeted skill is ever AIMED; nothing else enters an aiming mode or asks for a confirmation. A new
 * class's skill only states its `targeting`.
 *
 * Without a pointer the aim comes from the LOCKED monster - see resolveLockedCast: an enemy skill takes that monster,
 * a directional one faces it (or keeps the caster's facing when nothing is locked), a ground one takes its tile.
 * Self skills never need a target.
 *
 * The lock's acquisition radius (TARGET_LOCK_RANGE) only decides which monster is selected; it never reaches here.
 * A skill is cast only inside its OWN `castRange`; a cast that cannot go off is refused before anything is paid
 * (no SP, no cooldown).
 */
export type SkillTargetingMode = 'enemy' | 'direction' | 'ground' | 'self' | 'self_area';

export interface SkillAim {
  targeting: SkillTargetingMode;
  /**
   * Furthest the aim may be from the caster (tiles). None: the skill has no range of its own - an `enemy` skill
   * without one is delivered by the normal attack (the character walks into weapon reach first).
   */
  castRange?: number;
}

export const SKILL_TARGETING_TYPES = ['single_target', 'instant_directional_aoe', 'ground_targeted', 'instant_self_aoe', 'self_buff'] as const;
export type SkillTargetingType = (typeof SKILL_TARGETING_TYPES)[number];

const TYPE_OF_MODE: Readonly<Record<SkillTargetingMode, SkillTargetingType>> = {
  enemy: 'single_target',
  direction: 'instant_directional_aoe',
  ground: 'ground_targeted',
  self_area: 'instant_self_aoe',
  self: 'self_buff',
};

export function targetingType(targeting: SkillTargetingMode): SkillTargetingType {
  return TYPE_OF_MODE[targeting];
}

/** How the aim is given: `pointer` = Mouse + Keyboard; `lock` = the automatic target lock (Keyboard Only, mobile taps). */
export type CastInput = 'pointer' | 'lock';

/**
 *   instant         goes off on the press - no target, no aiming, no confirmation
 *   pick_monster    the next click on a monster casts it
 *   aim_ground      the ground is aimed with the cursor (the footprint follows it); a click casts, right click / Esc cancel
 *   locked_monster  on the locked monster
 *   locked_tile     on the locked monster's tile
 */
export type CastFlow = 'instant' | 'pick_monster' | 'aim_ground' | 'locked_monster' | 'locked_tile';

export function castFlow(type: SkillTargetingType, input: CastInput): CastFlow {
  if (type === 'single_target') return input === 'pointer' ? 'pick_monster' : 'locked_monster';
  if (type === 'ground_targeted') return input === 'pointer' ? 'aim_ground' : 'locked_tile';
  return 'instant';
}

/** Mobile: holding the skill's button aims it (drag, release to cast). Every other type is a plain tap. */
export function holdsToAim(type: SkillTargetingType): boolean {
  return type === 'ground_targeted';
}

/** A preview of affected tiles makes sense (never for one monster or a buff). */
export function showsFootprint(type: SkillTargetingType): boolean {
  return type === 'instant_directional_aoe' || type === 'ground_targeted' || type === 'instant_self_aoe';
}

/** The skill is aimed at something other than the caster (a pointer / the locked monster chooses it). */
export function needsAim(targeting: SkillTargetingMode): boolean {
  return targeting !== 'self' && targeting !== 'self_area';
}

export interface LockedMonster<T> {
  ref: T;
  /** Continuous tile space. */
  position: Point;
  alive: boolean;
}

export type LockedCast<T> =
  | { ok: true; aim: 'self' }
  | { ok: true; aim: 'enemy'; target: T }
  /** Turn towards `towards` (tile space), then cast; nothing locked: null - the caster keeps its facing. */
  | { ok: true; aim: 'direction'; target: T | null; towards: Point | null }
  /** Cast on `tile` (col / row of the locked monster's tile). */
  | { ok: true; aim: 'ground'; target: T; tile: Point }
  | { ok: false; problem: 'noTarget' | 'outOfRange' };

/** The tile (col, row) a tile-space point lies on. */
export function tileOf(p: Point): Point {
  return { x: Math.floor(p.x), y: Math.floor(p.y) };
}

/**
 * Where a skill goes when there is no pointer to aim with: from the locked monster. Refused (nothing may be paid)
 * without a living locked monster, or when it is beyond the skill's own cast range - except a directional skill,
 * which always goes off: towards the locked monster however far it is, or in the caster's facing without one.
 */
export function resolveLockedCast<T>(skill: SkillAim, locked: LockedMonster<T> | null, me: Point): LockedCast<T> {
  if (!needsAim(skill.targeting)) return { ok: true, aim: 'self' };
  const alive = locked && locked.alive ? locked : null;
  if (skill.targeting === 'direction') return { ok: true, aim: 'direction', target: alive ? alive.ref : null, towards: alive ? { ...alive.position } : null };
  if (!locked || !locked.alive) return { ok: false, problem: 'noTarget' };
  const distance = Math.hypot(locked.position.x - me.x, locked.position.y - me.y);
  if (skill.castRange !== undefined && distance > skill.castRange) return { ok: false, problem: 'outOfRange' };
  if (skill.targeting === 'ground') return { ok: true, aim: 'ground', target: locked.ref, tile: tileOf(locked.position) };
  return { ok: true, aim: 'enemy', target: locked.ref };
}
