import Phaser from 'phaser';
import { AUDIO_GESTURE_EVENTS, MobileAudioKeeper, type KeeperManager } from './MobileAudioRules';

/**
 * Mobile audio keep-alive (touch mode only - desktop audio is left exactly as Phaser runs it).
 *
 * Why mobile was silent: Phaser unlocks Web Audio ONCE, on the first touch / click / key, and if that first resume is
 * refused (Safari refuses a resume that starts on `touchstart`, which is not a user gesture there) it removes its
 * listeners for good - the sound manager stays `locked`, so the music never starts (BgmDirector waits for the unlock)
 * and every effect is dropped (Sfx). Mobile browsers also suspend or interrupt the context when the app goes to the
 * background, the screen locks or a call comes in, and a resume is only allowed again from a user gesture. And on an
 * iPhone, Web Audio follows the ring / silent switch unless the page's audio session is "playback".
 *
 * So, on touch devices:
 * - every gesture (touchend, pointerup, click, keydown, ...) resumes a context that is not running - not only the
 *   first one; once it runs, Phaser's lock is released (the music then starts through BgmDirector as usual);
 * - coming back to the page (visible, pageshow, focus) tries at once (Android allows it after the first gesture);
 *   when that is refused, the next touch does it;
 * - going to the background (hidden, pagehide) suspends the context, so nothing plays behind another app or a locked
 *   screen;
 * - iOS: the audio session is "playback" where the browser supports it (navigator.audioSession), so the music and
 *   effects play with the silent switch on, like a game app.
 * Nothing is replayed or queued: the one music voice keeps its place and fades (they run on the audio clock, which
 * stands still while suspended), and effects asked for while silent were dropped, so no sound can play twice.
 * Volume settings are untouched (they live on Phaser's master stage and the music / effect channels).
 */

let keeper: MobileAudioKeeper | null = null;

/** Starts the keeper (once, from main.ts, touch mode only). Without Web Audio it does nothing. */
export function installMobileAudio(game: Phaser.Game, win: Window = window, doc: Document = document): MobileAudioKeeper | null {
  if (keeper || !(game.sound instanceof Phaser.Sound.WebAudioSoundManager)) return keeper;
  const manager = game.sound as unknown as KeeperManager;
  const k = new MobileAudioKeeper(manager, () => doc.visibilityState === 'hidden');
  keeper = k;
  // iOS: play with the ring / silent switch on (Safari 16.4+; other browsers have no audio session)
  const session = (win.navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) {
    try {
      session.type = 'playback';
    } catch {
      // not supported here: the browser's default stays
    }
  }
  const gesture = (): void => k.gesture();
  const shown = (): void => k.shown();
  const hidden = (): void => k.hidden();
  const visibility = (): void => (doc.visibilityState === 'hidden' ? k.hidden() : k.shown());
  // capture phase: before anything on the page can stop the event
  for (const type of AUDIO_GESTURE_EVENTS) win.addEventListener(type, gesture, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', visibility);
  win.addEventListener('pagehide', hidden);
  win.addEventListener('pageshow', shown);
  win.addEventListener('focus', shown);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    for (const type of AUDIO_GESTURE_EVENTS) win.removeEventListener(type, gesture, { capture: true });
    doc.removeEventListener('visibilitychange', visibility);
    win.removeEventListener('pagehide', hidden);
    win.removeEventListener('pageshow', shown);
    win.removeEventListener('focus', shown);
    if (keeper === k) keeper = null;
  });
  return k;
}

/** The keeper of this page (checks); null on desktop. */
export function mobileAudioKeeper(): MobileAudioKeeper | null {
  return keeper;
}
