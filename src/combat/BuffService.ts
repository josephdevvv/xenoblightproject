import type { CharacterData } from '../data/CharacterData';
import { applyBuff, hasBuff, tickBuffs, type ActiveBuff, type BuffId } from './Buffs';

type Listener = (character: CharacterData, change: { started?: BuffId; ended?: readonly BuffId[] }) => void;

const active = new WeakMap<CharacterData, ActiveBuff[]>();
const listeners = new Set<Listener>();
const NONE: readonly ActiveBuff[] = Object.freeze([]);

/**
 * The buffs running on a character (rules: Buffs.ts). Kept with the character for the session - not in save files
 * (a loaded character starts without buffs) - and independent of the weapon in hand and of the map. The combat clock
 * moves them (CombatSystem.update); listeners hear when one starts or ends (the aura, the stats).
 */
export const BuffService = {
  active(character: CharacterData): readonly ActiveBuff[] {
    return active.get(character) ?? NONE;
  },

  has(character: CharacterData, id: BuffId): boolean {
    return hasBuff(this.active(character), id);
  },

  /** Starts or restarts a buff (the same kind never stacks). */
  apply(character: CharacterData, id: BuffId, effectPercent: number, durationMs: number): void {
    active.set(character, applyBuff(this.active(character), id, effectPercent, durationMs));
    for (const l of listeners) l(character, { started: id });
  },

  /** Game time passes. Returns the buffs that ended now. */
  update(character: CharacterData, deltaMs: number): readonly BuffId[] {
    const current = active.get(character);
    if (!current || current.length === 0) return [];
    const { buffs, expired } = tickBuffs(current, deltaMs);
    active.set(character, buffs);
    if (expired.length) for (const l of listeners) l(character, { ended: expired });
    return expired;
  },

  /** Ends every buff now. */
  clear(character: CharacterData): void {
    const current = active.get(character);
    if (!current || current.length === 0) return;
    active.set(character, []);
    for (const l of listeners) l(character, { ended: current.map((b) => b.id) });
  },

  onChange(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
