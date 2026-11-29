import type { WeaponType } from '../items/ItemDefinition';

/**
 * Class definitions (data, no Phaser): everything that differs between classes lives here, so adding a class never
 * means touching the stat formulas, the EXP rules or combat.
 *
 *   drifter   the starter class (Lv.1-10): the values the game has always used.
 *   vanguard  Class 1 (Lv.10-50), Greatsword / Sword & Shield. Base Status from the Vanguard design (Combined V3);
 *             PROVISIONAL balance - compare with a real Lv.10 Drifter before locking (see docs/vanguard.md).
 *
 * Base Status = the class's own constants in the GLOBAL derived-stat formulas (status/DerivedStats): a character with
 * every main stat at 1 has exactly these values (HIT / FLEE at Lv.1 - both still grow +2 per level for every class).
 * Main stats, equipment, passives and buffs are added on top by the same formulas for every class. Nothing here grows
 * per level by itself.
 *
 * NOT here: how a character becomes a Vanguard - that is classes/ClassChange (a Lv.10 Drifter, at the Vanguard
 * Instructor in Dawnkeep). dev/VanguardFixture makes code-only test characters.
 */
export type ClassId = 'drifter' | 'vanguard';

export interface ClassBaseStats {
  meleeAtk: number;
  rangedAtk: number;
  matk: number;
  maxHp: number;
  maxSp: number;
  def: number;
  mdef: number;
  /** HIT at Lv.1 with DEX 1 (+2 per level after that, as for every class). */
  hit: number;
  /** FLEE at Lv.1 with AGI 1 (+2 per level after that). */
  flee: number;
  critRate: number;
  critDamage: number;
  materialFindBonus: number;
}

export interface ClassDefinition {
  id: ClassId;
  /** 0 = starter, 1 = Class 1. */
  tier: 0 | 1;
  /** The level a character of this class starts at (a Class 1 character begins at Lv.10). */
  startingLevel: number;
  /** The class outfit (character sprites). */
  outfitId: string;
  /** Its passive tree. */
  passiveTreeId: 'drifter' | 'vanguard';
  base: Readonly<ClassBaseStats>;
  /** Base ASPD by what is held: `unarmed` with an empty weapon slot (or a weapon the class has no value for). */
  baseAspd: Readonly<{ unarmed: number } & Partial<Record<WeaponType, number>>>;
  /** Weapon types the class fights with (its own combat art and skills). */
  weaponTypes: readonly WeaponType[];
}

export const CLASS_DEFINITIONS: Readonly<Record<ClassId, ClassDefinition>> = {
  drifter: {
    id: 'drifter',
    tier: 0,
    startingLevel: 1,
    outfitId: 'drifter',
    passiveTreeId: 'drifter',
    base: { meleeAtk: 6, rangedAtk: 6, matk: 6, maxHp: 100, maxSp: 20, def: 1, mdef: 0.5, hit: 104, flee: 103, critRate: 5, critDamage: 150, materialFindBonus: 0 },
    baseAspd: { unarmed: 11, dagger: 11 },
    weaponTypes: ['dagger'],
  },
  vanguard: {
    id: 'vanguard',
    tier: 1,
    startingLevel: 10,
    outfitId: 'vanguard',
    passiveTreeId: 'vanguard',
    // Vanguard Combined V3, page 1 (Design Draft - provisional)
    base: { meleeAtk: 30, rangedAtk: 18, matk: 18, maxHp: 480, maxSp: 75, def: 15, mdef: 6, hit: 106, flee: 103, critRate: 5, critDamage: 150, materialFindBonus: 0 },
    // no unarmed value in the design: the slower of its two weapons until one is defined
    baseAspd: { unarmed: 12, greatsword: 12, sword_shield: 15 },
    weaponTypes: ['greatsword', 'sword_shield'],
  },
};

export const CLASS_IDS = Object.keys(CLASS_DEFINITIONS) as ClassId[];

export function isClassId(id: unknown): id is ClassId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(CLASS_DEFINITIONS, id);
}

/** A class's definition; an unknown id (older data) is treated as the starter class. */
export function classDefinition(classId: string): ClassDefinition {
  return isClassId(classId) ? CLASS_DEFINITIONS[classId] : CLASS_DEFINITIONS.drifter;
}

/** Base ASPD of a class with this weapon type in hand (null = empty weapon slot). */
export function classBaseAspd(classId: string, weapon: WeaponType | null): number {
  const c = classDefinition(classId);
  return (weapon !== null ? c.baseAspd[weapon] : undefined) ?? c.baseAspd.unarmed;
}

/** The class fights with this weapon type (its combat art, weapon passives and skills apply). */
export function classUsesWeapon(classId: string, weapon: WeaponType | null): boolean {
  return weapon !== null && classDefinition(classId).weaponTypes.includes(weapon);
}
