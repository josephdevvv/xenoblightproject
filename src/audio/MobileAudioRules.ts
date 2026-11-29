/**
 * Mobile audio keep-alive rules - pure, unit-tested (see MobileAudio.ts for why and how it is installed).
 */

/** The parts of an AudioContext the keeper uses. */
export interface KeeperContext {
  readonly state: string;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

/** The parts of Phaser's Web Audio sound manager the keeper uses. */
export interface KeeperManager {
  readonly context: KeeperContext;
  /** Phaser: sound is not allowed yet. */
  readonly locked: boolean;
  /** Phaser: set to true to have the lock released on its next update (its own unlock does the same). */
  unlocked: boolean;
}

export class MobileAudioKeeper {
  /** Resumes asked for / refused, suspends done (for checks). */
  resumes = 0;
  refused = 0;
  suspends = 0;

  constructor(
    private readonly manager: KeeperManager,
    private readonly isHidden: () => boolean,
  ) {}

  /** A user gesture: the moment a mobile browser allows sound to start. */
  gesture(): void {
    this.wake();
  }

  /** The page is shown again (back from another app, the screen unlocked). */
  shown(): void {
    this.wake();
  }

  /** The page went to the background: silence until it is back. */
  hidden(): void {
    const context = this.manager.context;
    if (context.state !== 'running') return;
    this.suspends++;
    context.suspend().catch(() => undefined);
  }

  /** Resumes the context unless it runs (or the page is hidden); releases Phaser's lock once it runs. */
  wake(): void {
    if (this.isHidden()) return;
    const context = this.manager.context;
    if (context.state === 'running') {
      this.release();
      return;
    }
    if (context.state === 'closed') return;
    this.resumes++;
    context.resume().then(
      () => {
        if (this.manager.context.state === 'running') this.release();
      },
      () => {
        this.refused++; // not a gesture the browser accepts: the next one tries again
      },
    );
  }

  private release(): void {
    if (this.manager.locked) this.manager.unlocked = true;
  }
}

/** Gestures that may allow sound (the browser decides which count); listened to all the time, before the game. */
export const AUDIO_GESTURE_EVENTS = ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown'] as const;
