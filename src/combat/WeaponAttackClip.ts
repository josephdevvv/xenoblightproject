import type { InventoryState } from '../inventory/InventoryState';
import { itemDefinition } from '../items/ItemCatalog';
import type { WeaponType } from '../items/ItemDefinition';
import { isVanguardAttackClip, type VanguardAttackClip, type VanguardCastClip } from '../characters/combat/VanguardCombatArt';
import type { ClassId } from '../classes/ClassDefinitions';

/**
 * Which attack animation a swing plays, from the weapon slot (pure, unit-tested): empty -> the class's unarmed attack
 * (the Drifter's Unarmed Punch, the Vanguard's unarmed basic attack), a weapon -> its own attack clip. Read at every swing (manual attacks and Auto Combat share CombatSystem.playerAttack), so
 * equipping / unequipping counts from the next swing on. Kept apart from PlayerAttacks: the item catalog imports the
 * skills, which import PlayerAttacks.
 */
export type PlayerAttackClip = 'unarmed_punch' | 'dagger_thrust' | VanguardAttackClip;

/** Every clip an action can name: an attack clip, or a shared cast clip (a weapon's cast animation). */
export type PlayerActionClip = PlayerAttackClip | VanguardCastClip;

/** Each weapon type's attack animation (a new weapon type needs its entry - the type check enforces it). */
export const WEAPON_ATTACK_CLIPS: Readonly<Record<WeaponType, PlayerAttackClip>> = { dagger: 'dagger_thrust', greatsword: 'greatsword_basic_attack', sword_shield: 'sword_shield_basic_attack' };

/** A player clip is one of the attack animations (a swing is playing). */
export function isAttackClip(clip: string | null): boolean {
  return clip === 'unarmed_punch' || (Object.values(WEAPON_ATTACK_CLIPS) as string[]).includes(clip ?? '') || isVanguardAttackClip(clip);
}

/** A class's own unarmed basic attack (absent: the Drifter's Unarmed Punch). */
export const UNARMED_ATTACK_CLIPS: Readonly<Partial<Record<ClassId, PlayerAttackClip>>> = { vanguard: 'unarmed_basic_attack' };

/** Weapon slot empty -> the class's unarmed attack (Unarmed Punch by default); a weapon -> its own attack animation. */
export function attackClipFor(weaponType: WeaponType | null, classId?: string): PlayerAttackClip {
  if (weaponType !== null) return WEAPON_ATTACK_CLIPS[weaponType];
  return UNARMED_ATTACK_CLIPS[classId as ClassId] ?? 'unarmed_punch';
}

/** The weapon type in the weapon slot now, or null when it is empty (or holds an unknown item). */
export function equippedWeaponType(inventory: InventoryState | undefined): WeaponType | null {
  const worn = inventory?.equipment.weapon;
  return (worn && itemDefinition(worn.itemId)?.weaponType) || null;
}
