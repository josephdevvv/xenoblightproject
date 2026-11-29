import { SCENES } from '../config/constants';
import { mapCategory, type MapCategory } from '../world/loading/MapRegistry';

/**
 * Background music rules - pure (no Phaser, no Web Audio; unit-tested): which track belongs to which screen / map,
 * the fade time, and the director that decides what the one music voice does. The player (Bgm.ts) only carries out
 * the director's commands.
 *
 *  - Main Menu and Character Creation share one track: it keeps playing across the change between them.
 *  - In the world the map decides: its own track when it has one (MAP_BGM), else the track of its map category
 *    (CATEGORY_BGM - every map of the Ashen category shares one); a map with neither is silent.
 *  - Maps that share a track share the voice: walking from one to the other asks for the track that already plays,
 *    so it goes on without a restart or a fade. Leaving for a map with another track (or none) fades as always.
 *  - One voice only: a new track starts after the old one has faded out (never two at once).
 */
export type BgmTrackId = 'main_menu' | 'dawnkeep' | 'ashen_zone';

/** Files of a track, without extension, relative to the page (the game is served from a sub-path). */
export const BGM_FILES: Readonly<Record<BgmTrackId, string>> = {
  main_menu: 'assets/audio/bgm/main_menu',
  dawnkeep: 'assets/audio/bgm/dawnkeep',
  ashen_zone: 'assets/audio/bgm/ashen_zone',
};

/** Fade in / fade out of a track, in milliseconds. */
export const BGM_FADE_MS = 1000;

/** Map id -> its own music (it comes before the map's category). */
export const MAP_BGM: Readonly<Record<string, BgmTrackId>> = {
  dawnkeep: 'dawnkeep',
};

/**
 * Map category -> the music every map of that category shares. A map joins by stating its category in the map
 * registry (world/loading/MapRegistry) - nothing is listed here per map.
 */
export const CATEGORY_BGM: Readonly<Record<MapCategory, BgmTrackId>> = {
  ashen: 'ashen_zone',
};

/** The music of a map: its own, else its category's, else none. */
export function bgmForMap(mapId: string | undefined, categoryOf: (mapId: string | undefined) => MapCategory | null = mapCategory): BgmTrackId | null {
  if (mapId === undefined) return null;
  if (Object.prototype.hasOwnProperty.call(MAP_BGM, mapId)) return MAP_BGM[mapId]!;
  const category = categoryOf(mapId);
  return category ? CATEGORY_BGM[category] : null;
}

/** The track of a screen: `scene` is its scene key, `mapId` the map of the game scene. null = silence. */
export function bgmForScene(scene: string, mapId?: string): BgmTrackId | null {
  if (scene === SCENES.MainMenu || scene === SCENES.CharacterCreation) return 'main_menu';
  if (scene === SCENES.Game) return bgmForMap(mapId);
  return null;
}

/**
 * File extensions to try for a track, best first. OGG Vorbis is the game's format; the AAC copy is only for browsers
 * that cannot decode it (iOS / macOS Safari before 18.4) and the second try if an OGG file fails to decode.
 */
export function bgmFormats(canPlayOgg: boolean): readonly string[] {
  return canPlayOgg ? ['ogg', 'm4a'] : ['m4a'];
}

/** What the director asks of the audio side. There is one voice: `start` is only called when none is playing. */
export interface BgmOutput {
  /** Fetch and decode a track; answer later with `director.loaded(track, ok)`. */
  load(track: BgmTrackId): void;
  /** Start the (loaded) track from its beginning, looping, at level 0. */
  start(track: BgmTrackId): void;
  /** Move the voice's level from `from` to `to` (0-1) over `ms`, on the audio clock. */
  fade(from: number, to: number, ms: number): void;
  /** Stop the voice and discard it. */
  stop(): void;
  /** The decoded data of a track is no longer needed. */
  release(track: BgmTrackId): void;
}

type LoadState = 'loading' | 'ready' | 'failed';

const LEVEL_EPSILON = 1e-9;

/**
 * Decides what plays. Scenes only say which track they want (`request`); the director loads it, waits for the browser
 * to allow sound (`setUnlocked`), fades the old track out, starts the new one and fades it in. Asking for the track
 * that already plays changes nothing - it is never restarted, and a track that is fading out when it is asked for
 * again simply fades back in.
 */
export class BgmDirector {
  private desired: BgmTrackId | null = null;
  private current: BgmTrackId | null = null;
  private level = 0;
  /** Where the voice's level is heading: 1 while it is the wanted track, 0 while it fades out. */
  private target: 0 | 1 = 0;
  private unlocked = false;
  private readonly loads = new Map<BgmTrackId, LoadState>();

  constructor(
    private readonly out: BgmOutput,
    private readonly fadeMs: number = BGM_FADE_MS,
  ) {}

  /** The track that should play (null = silence). */
  get wanted(): BgmTrackId | null {
    return this.desired;
  }

  /** The track of the voice (still set while it fades out), or null: no voice. */
  get playing(): BgmTrackId | null {
    return this.current;
  }

  /** Level of the voice, 0-1 (before the volume settings). */
  get fadeLevel(): number {
    return this.current === null ? 0 : this.level;
  }

  request(track: BgmTrackId | null): void {
    // a track that failed to load gets another try whenever a screen asks for it again
    if (track !== null && this.loads.get(track) === 'failed') this.loads.delete(track);
    this.desired = track;
    this.sync();
  }

  /** Browsers allow sound only after the first key / click / touch: nothing starts before. */
  setUnlocked(unlocked: boolean): void {
    if (this.unlocked === unlocked) return;
    this.unlocked = unlocked;
    this.sync();
  }

  /** Answer to `BgmOutput.load`. */
  loaded(track: BgmTrackId, ok: boolean): void {
    if (this.loads.get(track) !== 'loading') return;
    this.loads.set(track, ok ? 'ready' : 'failed');
    this.sync();
  }

  /** Advances the fade by `elapsedMs` of the audio clock. */
  update(elapsedMs: number): void {
    if (this.current === null || !(elapsedMs > 0)) return;
    const step = elapsedMs / this.fadeMs;
    const level = this.target === 1 ? this.level + step : this.level - step;
    // (the ends are exact: a rounding crumb must not keep a faded-out voice alive for another frame)
    this.level = level < LEVEL_EPSILON ? 0 : level > 1 - LEVEL_EPSILON ? 1 : level;
    if (this.target === 0 && this.level === 0) {
      this.out.stop();
      this.current = null;
      this.sync();
    }
  }

  private sync(): void {
    if (this.current !== null) {
      const want = this.current === this.desired ? 1 : 0;
      if (want !== this.target) {
        this.target = want;
        this.out.fade(this.level, want, Math.abs(want - this.level) * this.fadeMs);
      }
    }
    // decoded music is large: only the wanted track and the one still fading out are kept
    for (const [track, state] of this.loads) {
      if (state !== 'ready' || track === this.desired || track === this.current) continue;
      this.loads.delete(track);
      this.out.release(track);
    }
    const next = this.desired;
    if (next === null) return;
    const state = this.loads.get(next);
    if (state === undefined) {
      this.loads.set(next, 'loading');
      this.out.load(next);
      return;
    }
    if (this.current !== null || state !== 'ready' || !this.unlocked) return;
    this.current = next;
    this.level = 0;
    this.target = 1;
    this.out.start(next);
    this.out.fade(0, 1, this.fadeMs);
  }
}
