import Phaser from 'phaser';
import { createGameConfig } from './config/GameConfig';
import { findMissingTranslations, initLanguage, setKeyboardWording, setTouchWording } from './i18n';
import { usesKeyboardMovement } from './settings/ControlScheme';
import { getControlScheme, onControlSchemeChange } from './settings/ControlSchemeSetting';
import { loadUiFonts } from './ui/text/Typography';
import { GameCursor } from './ui/cursor/GameCursor';
import { initDeviceMode } from './platform/DeviceMode';
import { OrientationGate } from './platform/OrientationGate';
import { attachTouchGame, gameContainerSize, prepareTouchPage, updateSafeArea } from './platform/TouchPage';
import { desktopGameSize, mobileGameSize } from './platform/MobileViewport';
import { attachDesktopViewport } from './platform/DesktopViewport';
import { bgmSnapshot, installBgm } from './audio/Bgm';
import { installSfx, sfxSnapshot } from './audio/Sfx';
import { installMobileAudio, mobileAudioKeeper } from './audio/MobileAudio';

async function start(): Promise<void> {
  // Saved language (Thai by default) and the UI font must be ready before the first text is drawn.
  initLanguage();
  // Desktop or touch (mobile, landscape only) - decided once; desktop never runs the touch code paths.
  const touch = initDeviceMode();
  setTouchWording(touch);
  // Desktop: the hints follow the control scheme (W A S D / Space in Keyboard Only), also when it changes in game.
  setKeyboardWording(usesKeyboardMovement(touch, getControlScheme()));
  onControlSchemeChange((scheme) => setKeyboardWording(usesKeyboardMovement(touch, scheme)));
  if (touch) prepareTouchPage();
  // Dev-only switch to check the fallback fonts: ?nofont
  const skipFont = import.meta.env.DEV && new URLSearchParams(location.search).has('nofont');
  if (!skipFont) await loadUiFonts();

  // Mobile: the game is created only in landscape (a notice asks to turn the device first).
  const gate = touch ? new OrientationGate() : null;
  if (gate) await gate.waitForLandscape();

  // The game takes the window's / screen's shape (mobile: the whole screen, edge to edge) at the usual world scale -
  // no black bars; on mobile the in-game UI keeps to the safe areas (SafeArea).
  const size = touch ? mobileGameSize(...gameContainerSize()) : desktopGameSize(...gameContainerSize());
  if (touch) updateSafeArea(size);
  const game = new Phaser.Game(createGameConfig({ touch, size }));
  if (gate) attachTouchGame(game, gate);
  else attachDesktopViewport(game);
  // The game's own mouse cursor everywhere (menus, HUD, windows, world).
  GameCursor.install(game);
  // Background music: each screen asks for its track (playSceneBgm); it follows the sound settings while it plays.
  installBgm(game);
  // Sound effects: the same audio stage (Master Volume, Mute), their own channel (SFX Volume).
  installSfx(game);
  // Mobile: sound starts on any touch (not only the first) and comes back after another app / a locked screen.
  if (touch) installMobileAudio(game);

  // Development hook for debugging / automated browser checks. Stripped from production builds.
  if (import.meta.env.DEV) {
    (window as unknown as { __XENOBLIGHT__: Phaser.Game }).__XENOBLIGHT__ = game;
    (window as unknown as { __XENOBLIGHT_BGM__: typeof bgmSnapshot }).__XENOBLIGHT_BGM__ = bgmSnapshot;
    (window as unknown as { __XENOBLIGHT_SFX__: typeof sfxSnapshot }).__XENOBLIGHT_SFX__ = sfxSnapshot;
    (window as unknown as { __XENOBLIGHT_AUDIO_KEEPER__: typeof mobileAudioKeeper }).__XENOBLIGHT_AUDIO_KEEPER__ = mobileAudioKeeper;
    const missing = findMissingTranslations();
    if (missing.th.length || missing.en.length) console.warn('[i18n] missing translations', missing);
  }
}

void start();
