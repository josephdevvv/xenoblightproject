/**
 * Elite respawn book - pure, unit-tested. An Elite's death is written down with the moment it may come back
 * (death + its respawnMs, wall clock), keyed by its spawn point. The clock keeps running while the player is on another
 * map, so leaving and re-entering never brings an Elite back early, and a point never holds two of it: the map's spawner
 * creates a still-waiting Elite as "gone" for exactly the time that is left. (Normal monsters simply start alive again
 * when a map is entered.) Kept for this game session only.
 */
export class EliteRespawnBook {
  private readonly readyAt = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** An Elite at this point died now: it may come back `respawnMs` from now. */
  died(key: string, respawnMs: number): void {
    this.readyAt.set(key, this.now() + Math.max(0, respawnMs));
  }

  /** How long until the Elite of this point may come back (0: it may now, or it never died). */
  remainingMs(key: string): number {
    const at = this.readyAt.get(key);
    if (at === undefined) return 0;
    return Math.max(0, at - this.now());
  }

  /** It came back: the point is free of its record. */
  respawned(key: string): void {
    this.readyAt.delete(key);
  }

  /** Forget every record (tests). */
  clear(): void {
    this.readyAt.clear();
  }
}

/** The game's book (one per page load). */
export const ELITE_RESPAWNS = new EliteRespawnBook();

/** The key of an Elite spawn point: map, tile and monster. */
export function eliteSpawnKey(mapId: string, monsterId: string, col: number, row: number): string {
  return `${mapId}:${monsterId}@${col},${row}`;
}
