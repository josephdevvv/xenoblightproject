import Phaser from 'phaser';
import { PALETTE } from '../config/palette';
import { getLanguage, LANGUAGES, setLanguage, t, type Language, type TranslationKey } from '../i18n';
import { localize } from '../i18n/phaser';
import { Button } from './Button';
import { createPanel, setPanelTitle } from './Panel';
import { typo } from './UITheme';
import { UI_SCALE } from './layout/UiScale';
import { uiView } from './layout/UiLayers';
import { CONTROL_SCHEMES, type ControlScheme } from '../settings/ControlScheme';
import { AUDIO_VOLUME } from '../settings/AudioLevels';
import { getAudioLevels, setAudioLevels } from '../settings/AudioSetting';

const WIDTH = 320;
const HEIGHT = 140;
/** Extra height for the sound rows (always there): Master Volume, Music Volume, SFX Volume, Sound on / muted. */
const AUDIO_HEIGHT = 112;
/** Distance between the sound rows. */
const AUDIO_ROW = 28;
/** Extra height for the Save Game row and its message. */
const SAVE_HEIGHT = 62;
/** Extra height for the UI Scale row (in game only). */
const SCALE_HEIGHT = 50;
/** Extra height for the Controls row (in game, desktop only). */
const CONTROLS_HEIGHT = 62;

export interface SettingsWindowOptions {
  depth: number;
  /** Called after the window opens / closes (e.g. to hide DOM inputs that sit above the canvas). */
  onOpen?: () => void;
  onClose?: () => void;
  /** Label of the button that closes the window (default: Close). */
  closeKey?: TranslationKey;
  /** In game: adds the Save Game button. Returns whether the download was started. */
  onSaveGame?: () => boolean;
  /**
   * In game only: the UI Scale row (from 100 %, step 5, no upper limit). `set` applies and saves it at once; `limit` is
   * the largest scale the windows can use on this screen (the row says so when the choice is above it).
   */
  uiScale?: { value: () => number; set: (percent: number) => void; limit: () => number };
  /**
   * In game, desktop only (never passed on mobile): the Controls row - Mouse + Keyboard / Keyboard Only. `set` applies
   * and saves the scheme at once (no restart).
   */
  controls?: { value: () => ControlScheme; set: (scheme: ControlScheme) => void };
}

/**
 * Settings: language, sound (Master Volume, Music Volume, mute), and Save Game while playing (`onSaveGame`). Modal, screen-space, mouse-driven. Choosing a language applies
 * it immediately everywhere (no restart) and saves it for the next visit.
 */
export class SettingsWindow {
  private readonly blocker: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly languageButtons = new Map<Language, Button>();
  private readonly controlButtons = new Map<ControlScheme, Button>();
  private saveMessage: Phaser.GameObjects.Text | null = null;
  private saved: boolean | null = null;
  private open = false;
  /** Shows the sound levels in use (set once the sound rows exist). */
  private refreshAudio: () => void = () => undefined;

  constructor(
    scene: Phaser.Scene,
    private readonly options: SettingsWindowOptions,
  ) {
    const { width: sw, height: sh } = uiView(scene, 'windows');
    const scaleRow = options.uiScale ? SCALE_HEIGHT : 0;
    const controlsRow = options.controls ? CONTROLS_HEIGHT : 0;
    const height = HEIGHT + AUDIO_HEIGHT + scaleRow + controlsRow + (options.onSaveGame ? SAVE_HEIGHT : 0);
    const x = Math.round((sw - WIDTH) / 2);
    const y = Math.round((sh - height) / 2);
    this.blocker = scene.add.rectangle(0, 0, sw, sh, 0x000000, 0.55).setOrigin(0, 0).setScrollFactor(0).setDepth(options.depth).setInteractive();
    this.panel = createPanel(scene, x, y, WIDTH, height, ' ').setScrollFactor(0).setDepth(options.depth + 1);
    // Clicks on empty panel areas must not reach anything below.
    this.panel.addAt(scene.add.zone(0, 0, WIDTH, height).setOrigin(0, 0).setInteractive(), 0);

    const languageLabel = scene.add.text(20, 42, '', typo('label', PALETTE.silver));
    this.panel.add(languageLabel);
    LANGUAGES.forEach((language, i) => {
      const button = new Button(scene, 20 + 68 + i * 144, 80, {
        width: 136,
        height: 28,
        label: '',
        onClick: () => setLanguage(language),
      });
      this.panel.add(button);
      this.languageButtons.set(language, button);
    });
    // Sound (every screen): Master, Music and SFX Volume as - 70 % +, and sound on / muted - applied at once, saved
    const audioLabels: [Phaser.GameObjects.Text, TranslationKey][] = [];
    const audioRow = (index: number, key: TranslationKey): number => {
      const cy = 120 + index * AUDIO_ROW;
      const label = scene.add.text(20, cy, '', typo('label', PALETTE.silver)).setOrigin(0, 0.5);
      this.panel.add(label);
      audioLabels.push([label, key]);
      return cy;
    };
    const volumeRow = (index: number, key: TranslationKey, channel: 'master' | 'music' | 'sfx'): (() => void) => {
      const cy = audioRow(index, key);
      const value = scene.add.text(196, cy, '', typo('label', PALETTE.white)).setOrigin(0.5);
      const step = (by: number): void => {
        const next = getAudioLevels()[channel] + by;
        setAudioLevels({ [channel]: next });
        refresh();
      };
      const minus = new Button(scene, 140, cy, { width: 36, height: 24, label: '-', onClick: () => step(-AUDIO_VOLUME.step) });
      const plus = new Button(scene, 252, cy, { width: 36, height: 24, label: '+', onClick: () => step(AUDIO_VOLUME.step) });
      this.panel.add([value, minus, plus]);
      const refresh = (): void => {
        const v = getAudioLevels()[channel];
        value.setText(`${v}%`);
        minus.setEnabled(v > AUDIO_VOLUME.min);
        plus.setEnabled(v < AUDIO_VOLUME.max);
      };
      return refresh;
    };
    const refreshMaster = volumeRow(0, 'settings.masterVolume', 'master');
    const refreshMusic = volumeRow(1, 'settings.musicVolume', 'music');
    const refreshSfx = volumeRow(2, 'settings.sfxVolume', 'sfx');
    const soundY = audioRow(3, 'settings.soundLabel');
    const sound = new Button(scene, 196, soundY, {
      width: 148,
      height: 24,
      label: '',
      role: 'small',
      onClick: () => {
        setAudioLevels({ muted: !getAudioLevels().muted });
        this.refreshAudio();
      },
    });
    this.panel.add(sound);
    this.refreshAudio = () => {
      refreshMaster();
      refreshMusic();
      refreshSfx();
      const { muted } = getAudioLevels();
      sound.setLabel(t(muted ? 'settings.soundMuted' : 'settings.soundOn')).setSelected(!muted);
    };
    // UI Scale (in game): - 100 % +, a step of 5 per click, applied at once
    let scaleLabel: Phaser.GameObjects.Text | null = null;
    let refreshScale = (): void => undefined;
    const { uiScale } = options;
    if (uiScale) {
      const top = 116 + AUDIO_HEIGHT;
      scaleLabel = scene.add.text(20, top, '', typo('label', PALETTE.silver));
      const value = scene.add.text(196, top + 12, '', typo('label', PALETTE.white)).setOrigin(0.5);
      const note = scene.add.text(WIDTH / 2, top + 30, '', typo('small', PALETTE.slate)).setOrigin(0.5, 0);
      const minus = new Button(scene, 140, top + 12, { width: 36, height: 24, label: '-', onClick: () => uiScale.set(uiScale.value() - UI_SCALE.step) });
      const plus = new Button(scene, 252, top + 12, { width: 36, height: 24, label: '+', onClick: () => uiScale.set(uiScale.value() + UI_SCALE.step) });
      this.panel.add([scaleLabel, value, note, minus, plus]);
      refreshScale = () => {
        const v = uiScale.value();
        const limit = uiScale.limit();
        value.setText(`${v}%`);
        note.setText(v > limit ? t('settings.uiScaleLimit', { percent: limit }) : '');
        minus.setEnabled?.(v > UI_SCALE.min);
      };
    }
    // Controls (in game, desktop): the two schemes side by side, the one in use lit - applied at once
    let controlsLabel: Phaser.GameObjects.Text | null = null;
    const { controls } = options;
    if (controls) {
      const top = 108 + AUDIO_HEIGHT + scaleRow;
      controlsLabel = scene.add.text(20, top, '', typo('label', PALETTE.silver));
      this.panel.add(controlsLabel);
      CONTROL_SCHEMES.forEach((scheme, i) => {
        const button = new Button(scene, 20 + 68 + i * 144, top + 36, {
          width: 136,
          height: 28,
          label: '',
          role: 'small',
          onClick: () => {
            controls.set(scheme);
            this.refreshControls();
          },
        });
        this.panel.add(button);
        this.controlButtons.set(scheme, button);
      });
    }
    let save: Button | null = null;
    const { onSaveGame } = options;
    if (onSaveGame) {
      const saveTop = AUDIO_HEIGHT + scaleRow + controlsRow;
      save = new Button(scene, WIDTH / 2, 124 + saveTop, { width: WIDTH - 40, height: 28, label: '', variant: 'primary', onClick: () => this.showSaved(onSaveGame()) });
      this.saveMessage = scene.add.text(WIDTH / 2, 144 + saveTop, '', typo('small', PALETTE.silver)).setOrigin(0.5, 0);
      this.panel.add([save, this.saveMessage]);
    }
    const close = new Button(scene, WIDTH - 20 - 48, height - 18, { width: 96, height: 22, label: '', role: 'small', onClick: () => this.close() });
    this.panel.add(close);

    localize(scene, () => {
      setPanelTitle(this.panel, t('settings.title'));
      languageLabel.setText(t('settings.languageLabel'));
      for (const [language, button] of this.languageButtons) {
        button.setLabel(t(`language.${language}`)).setSelected(language === getLanguage());
      }
      close.setLabel(t(options.closeKey ?? 'common.close'));
      for (const [label, key] of audioLabels) label.setText(t(key));
      this.refreshAudio();
      scaleLabel?.setText(t('settings.uiScaleLabel'));
      refreshScale();
      controlsLabel?.setText(t('settings.controlsLabel'));
      for (const [scheme, button] of this.controlButtons) button.setLabel(t(`controls.${scheme}.name`));
      this.refreshControls();
      save?.setLabel(t('settings.saveGame'));
      this.showSaved(this.saved);
    });

    this.setVisible(false);
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(): void {
    if (this.open) return;
    for (const [language, button] of this.languageButtons) button.setSelected(language === getLanguage());
    this.refreshControls();
    this.refreshAudio();
    this.showSaved(null);
    this.setVisible(true);
    this.options.onOpen?.();
  }

  close(): void {
    if (!this.open) return;
    this.setVisible(false);
    this.options.onClose?.();
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  /** The control scheme in use is the lit button. */
  private refreshControls(): void {
    const current = this.options.controls?.value();
    for (const [scheme, button] of this.controlButtons) button.setSelected(scheme === current);
  }

  /** Result of Save Game (null = none yet). */
  private showSaved(started: boolean | null): void {
    this.saved = started;
    this.saveMessage?.setText(started === null ? '' : t(started ? 'settings.saveStarted' : 'settings.saveFailed')).setColor(started ? PALETTE.silver : PALETTE.error);
  }

  private setVisible(visible: boolean): void {
    this.open = visible;
    this.blocker.setVisible(visible);
    this.panel.setVisible(visible);
    if (visible) this.blocker.setInteractive();
    else this.blocker.disableInteractive();
    setInputEnabled(this.panel, visible);
  }
}

/** Enables / disables input on every interactive object inside a container (recursively). */
function setInputEnabled(container: Phaser.GameObjects.Container, enabled: boolean): void {
  container.each((child: Phaser.GameObjects.GameObject) => {
    if (child.input) child.input.enabled = enabled;
    if (child instanceof Phaser.GameObjects.Container) setInputEnabled(child, enabled);
  });
}
