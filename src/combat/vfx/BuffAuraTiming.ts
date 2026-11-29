/**
 * How long a persistent buff aura is shown - GLOBAL for every buff aura (War Cry, Iron Will and any later one), pure and
 * unit-tested. After a buff is successfully cast or recast its aura shows at its normal opacity for `showMs`, then fades
 * to nothing over `fadeMs` and is removed. The buff itself runs its whole duration regardless (Buffs / BuffService);
 * buff icons and their timers are separate and stay. Offensive skill effects and the healing effect do not use this.
 */
export interface AuraTiming {
  /** Full opacity after the cast (ms). */
  showMs: number;
  /** Fade from full opacity to 0 (ms). */
  fadeMs: number;
}

export const BUFF_AURA_TIMING: Readonly<AuraTiming> = { showMs: 2000, fadeMs: 500 };

/** Opacity factor (0..1) of an aura `elapsedMs` after its cast: 1 while shown, then a straight fade, then 0. */
export function auraOpacity(elapsedMs: number, timing: AuraTiming = BUFF_AURA_TIMING): number {
  if (!(elapsedMs > timing.showMs)) return 1;
  if (timing.fadeMs <= 0) return 0;
  return Math.max(0, 1 - (elapsedMs - timing.showMs) / timing.fadeMs);
}

/** The aura has faded out completely: it is removed (the buff keeps running). */
export function auraFinished(elapsedMs: number, timing: AuraTiming = BUFF_AURA_TIMING): boolean {
  return elapsedMs >= timing.showMs + timing.fadeMs;
}
