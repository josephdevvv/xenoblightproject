import Phaser from 'phaser';
import { PALETTE, toColorInt } from '../../config/palette';
import type { CharacterData } from '../../data/CharacterData';
import { t } from '../../i18n';
import { labels } from '../../i18n/labels';
import { localize } from '../../i18n/phaser';
import { passiveSkillModifiers } from '../../passives/PassiveProgress';
import { DRIFTER_SKILLS, SKILL_DEFINITIONS, skillAtkPercent, skillHealPercent, type SkillId } from '../../skills/SkillDefinitions';
import { buffDurationMs, buffEffectPercent, skillArea, skillCastRange, skillCooldownMs, skillSpCost, weaponSkillDamagePercent } from '../../skills/SkillMath';
import { characterMods } from '../../skills/CharacterMods';
import { formatStatValue } from '../../status/DerivedStats';
import { SkillService } from '../../skills/SkillService';
import { skillExpTable } from '../../skills/SkillExpTables';
import { formatGold } from '../hud/GoldIcon';
import { skillIcon } from '../hotbar/hotbarIcons';
import { drawOutline, drawPanelFrame, drawSlotFrame, INV_COLORS } from '../inventory/inventoryTheme';
import type { Rect } from '../passiveTree/PassiveTreeLayout';
import { FrameButton } from '../passiveTree/PassiveTreeWindow';
import { fitText } from '../text/fitText';
import { typo } from '../UITheme';
import { skillWindowLayout, type SkillWindowLayout, fitScale } from './SkillWindowLayout';
import { uiView } from '../layout/UiLayers';

/** The training skill's highlight (row outline, state text, EXP bar). */
const TRAINING_TEXT = PALETTE.accentLight;
const TRAINING_LINE = toColorInt(PALETTE.accentLight);

interface RowView {
  id: SkillId;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  state: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone;
}

/**
 * The Skill window (Inventory / Passive Tree style): the class's skills, locked until their scroll / tome was used.
 * A click on a row selects it and shows its details below the list; ASSIGN HOTKEY is offered for a learned skill
 * only (GameUIScene opens the assignment window). A class with Skill EXP (the Vanguard) also shows each skill's level,
 * its Skill EXP toward the next level (MAX LEVEL at Lv.5) and TRAIN THIS SKILL: the training skill is highlighted. CLOSE / Esc / K close. Modal: a dim layer takes every click
 * outside, so nothing reaches the world behind it.
 */
export class SkillWindow {
  private readonly root: Phaser.GameObjects.Container;
  private readonly blocker: Phaser.GameObjects.Rectangle;
  private readonly layout: SkillWindowLayout;
  private readonly title: Phaser.GameObjects.Text;
  private readonly captions: Phaser.GameObjects.Text[];
  private readonly hint: Phaser.GameObjects.Text;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly rows: RowView[];
  private readonly detailIcon: Phaser.GameObjects.Image;
  private readonly detailName: Phaser.GameObjects.Text;
  private readonly detailState: Phaser.GameObjects.Text;
  private readonly description: Phaser.GameObjects.Text;
  private readonly effect: Phaser.GameObjects.Text;
  private readonly cooldown: Phaser.GameObjects.Text;
  private readonly placeholder: Phaser.GameObjects.Text;
  /** Skill EXP line and bar, and SET AS TRAINING (classes with Skill EXP only). */
  private readonly expText: Phaser.GameObjects.Text | null = null;
  private readonly expBar: Phaser.GameObjects.Graphics | null = null;
  private readonly trainButton: FrameButton | null = null;
  private readonly assignButton: FrameButton;
  private readonly closeButton: FrameButton;
  private open = false;
  private selectedId: SkillId | null = null;

  /** ASSIGN HOTKEY on a learned skill. */
  onAssign: ((id: SkillId) => void) | null = null;
  /** TRAIN THIS SKILL chose a new training skill. */
  onTrainingSet: ((id: SkillId) => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    depth: number,
    private readonly character: CharacterData,
    skills: readonly SkillId[] = DRIFTER_SKILLS,
  ) {
    const { width: sw, height: sh } = uiView(scene, 'windows');
    const L = skillWindowLayout(sw, sh, skills.length, skills.some((id) => skillExpTable(id) !== null));
    this.layout = L;
    const [wx, wy, ww, wh] = L.window;
    this.blocker = scene.add.rectangle(0, 0, sw, sh, 0x000000, 0.55).setOrigin(0, 0).setDepth(depth).setInteractive();
    this.root = scene.add.container(wx, wy).setDepth(depth + 1);
    // a window taller than the view (a long skill list on a small mobile view) is scaled down as a whole to fit
    const fit = fitScale(wh, sh);
    if (fit < 1) this.root.setScale(fit).setPosition(Math.round((sw - ww * fit) / 2), 0);
    this.root.add(scene.add.zone(0, 0, ww, wh).setOrigin(0, 0).setInteractive());

    const g = scene.add.graphics();
    drawPanelFrame(g, [0, 0, ww, wh]);
    drawPanelFrame(g, L.title);
    const [tx, ty, tw, th] = L.title;
    g.fillStyle(INV_COLORS.red, 1);
    for (const x of [tx + 12, tx + tw - 16]) g.fillRect(x, ty + Math.floor(th / 2) - 2, 4, 4);
    const panels: Rect[] = [L.panels.list, L.panels.detail];
    for (const p of panels) {
      drawPanelFrame(g, p);
      g.fillStyle(INV_COLORS.dim, 1).fillRect(p[0] + L.caption.x, p[1] + L.caption.rule, p[2] - L.caption.x * 2, 1);
    }
    for (const r of L.rows) drawSlotFrame(g, offset(L.row.icon, r));
    drawSlotFrame(g, L.detail.icon);
    drawPanelFrame(g, L.footer);
    drawOutline(g, L.close, 0, INV_COLORS.red);
    this.marks = scene.add.graphics();
    this.root.add([g, this.marks]);

    this.title = scene.add.text(tx + Math.floor(tw / 2), ty + Math.floor(th / 2), '', typo('section', INV_COLORS.lineText)).setOrigin(0.5);
    this.captions = panels.map((p) => scene.add.text(p[0] + L.caption.x, p[1] + L.caption.y, '', typo('small', PALETTE.silver)));
    this.hint = scene.add.text(L.hint.x, L.hint.y, '', typo('small', PALETTE.slate)).setOrigin(0, 0.5);
    this.root.add([this.title, ...this.captions, this.hint]);

    this.rows = skills.map((id, i) => {
      const r = L.rows[i];
      const [ix, iy, iw, ih] = offset(L.row.icon, r);
      const pic = skillIcon(id);
      const icon = scene.add.image(ix + Math.floor(iw / 2), iy + Math.floor(ih / 2), pic.texture, pic.frame);
      const name = scene.add.text(r[0] + L.row.textX, r[1] + L.row.nameY, '', typo('label', INV_COLORS.lineText));
      const state = scene.add.text(r[0] + L.row.textX, r[1] + L.row.stateY, '', typo('small', PALETTE.silver));
      const zone = scene.add.zone(r[0], r[1], r[2], r[3]).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      zone.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (p.button === 0) this.select(id);
      });
      this.root.add([icon, name, state, zone]);
      return { id, icon, name, state, zone };
    });

    const D = L.detail;
    this.detailIcon = scene.add.image(D.icon[0] + Math.floor(D.icon[2] / 2), D.icon[1] + Math.floor(D.icon[3] / 2), '__DEFAULT');
    this.detailName = scene.add.text(D.textX, D.nameY, '', typo('section', INV_COLORS.lineText));
    this.detailState = scene.add.text(D.textX, D.stateY, '', typo('small', PALETTE.silver));
    this.description = scene.add.text(D.icon[0], D.descriptionY, '', typo('body', PALETTE.pale, { wordWrap: { width: D.textWidth, useAdvancedWrap: true } }));
    this.effect = scene.add.text(D.icon[0], D.effectY, '', typo('body', INV_COLORS.lineText));
    this.cooldown = scene.add.text(D.icon[0], D.cooldownY, '', typo('body', PALETTE.silver));
    const [dx, dy, dw, dh] = L.panels.detail;
    this.placeholder = scene.add.text(dx + Math.floor(dw / 2), dy + Math.floor(dh / 2), '', typo('small', PALETTE.slate)).setOrigin(0.5);
    this.root.add([this.detailIcon, this.detailName, this.detailState, this.description, this.effect, this.cooldown, this.placeholder]);
    if (D.training) {
      this.expText = scene.add.text(D.icon[0], D.training.expY, '', typo('small', PALETTE.silver));
      this.expBar = scene.add.graphics();
      this.root.add([this.expText, this.expBar]);
      this.trainButton = new FrameButton(scene, this.root, D.training.button, INV_COLORS.lineText, () => {
        const id = this.selectedId;
        if (id && this.canTrain() && SkillService.setTraining(this.character, id)) this.onTrainingSet?.(id);
      });
    }
    this.assignButton = new FrameButton(scene, this.root, D.button, INV_COLORS.lineText, () => {
      const id = this.selectedId;
      if (id && SkillService.isLearned(this.character, id)) this.onAssign?.(id);
    });
    this.closeButton = new FrameButton(scene, this.root, L.close, INV_COLORS.redText, () => this.close());

    // a scroll used anywhere (Inventory, an edited save) unlocks the row at once
    const off = SkillService.onLearned((c) => {
      if (c === this.character && this.open) this.refresh();
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    // Skill EXP, a level up or another training skill: the open window follows at once
    const offProgress = SkillService.onProgress((c) => {
      if (c === this.character && this.open) this.refresh();
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, offProgress);
    localize(scene, () => this.refresh());
    this.setVisible(false);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** The skill whose details are shown (null = none). */
  get selected(): SkillId | null {
    return this.selectedId;
  }

  /** A skill's row (tutorial spotlight target), while open. */
  rowZone(id: SkillId): Phaser.GameObjects.Zone | null {
    return this.open ? (this.rows.find((r) => r.id === id)?.zone ?? null) : null;
  }

  /** ASSIGN HOTKEY while it is offered (tutorial spotlight target). */
  get assignZone(): Phaser.GameObjects.Zone | null {
    return this.open && this.canAssign() ? this.assignButton.zone : null;
  }

  show(): void {
    this.setVisible(true);
    this.refresh();
  }

  close(): void {
    if (!this.open) return;
    this.selectedId = null;
    this.assignButton.resetHover();
    this.trainButton?.resetHover();
    this.closeButton.resetHover();
    this.setVisible(false);
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  select(id: SkillId): void {
    this.selectedId = id;
    this.refresh();
  }

  refresh(): void {
    const L = this.layout;
    this.title.setText(t('skillWindow.title'));
    this.captions[0].setText(t(this.character.classId === 'vanguard' ? 'skillWindow.listTitleVanguard' : 'skillWindow.listTitle'));
    this.captions[1].setText(t('skillWindow.detailTitle'));
    this.hint.setText(t('skillWindow.keys'));
    this.closeButton.label.setText(t('skillWindow.close'));
    this.assignButton.label.setText(t('skillWindow.assign'));
    const nameWidth = L.rows[0] ? L.rows[0][2] - L.row.textX - 6 : 0;
    const training = SkillService.training(this.character);
    this.marks.clear();
    this.rows.forEach((row, i) => {
      const learned = SkillService.isLearned(this.character, row.id);
      row.icon.setAlpha(learned ? 1 : 0.35);
      fitText(row.name, labels.skillName(row.id), nameWidth);
      fitText(row.state, this.rowState(row.id, learned, training), nameWidth);
      row.state.setColor(!learned ? INV_COLORS.redText : row.id === training ? TRAINING_TEXT : PALETTE.silver);
      // the training skill: its own outline (just outside the row), the selection's red one inside it
      if (row.id === training) drawOutline(this.marks, L.rows[i], 2, TRAINING_LINE);
      if (row.id === this.selectedId) drawOutline(this.marks, L.rows[i], 0, INV_COLORS.red);
    });
    if (this.selectedId) drawOutline(this.marks, L.detail.button, 0, this.canAssign() ? INV_COLORS.line : INV_COLORS.dim);
    if (this.selectedId && L.detail.training) drawOutline(this.marks, L.detail.training.button, 0, this.canTrain() ? TRAINING_LINE : INV_COLORS.dim);
    this.showDetail();
  }

  // ---------------------------------------------------------------------------------------------

  private canAssign(): boolean {
    return this.selectedId !== null && SkillService.isLearned(this.character, this.selectedId);
  }

  /** TRAIN THIS SKILL: a learned skill with Skill EXP that is not the training skill yet. */
  private canTrain(): boolean {
    const id = this.selectedId;
    return id !== null && skillExpTable(id) !== null && SkillService.isLearned(this.character, id) && SkillService.training(this.character) !== id;
  }

  /** A row's second line: Locked / Learned, or (Skill EXP) the level, MAX LEVEL and Training. */
  private rowState(id: SkillId, learned: boolean, training: SkillId | null): string {
    if (!learned) return t('skillWindow.locked');
    if (!skillExpTable(id)) return t('skillWindow.learned');
    const p = SkillService.progress(this.character, id);
    const parts = [t('skillWindow.level', { level: p.level })];
    if (p.maxed) parts.push(t('skillWindow.maxLevel'));
    if (id === training) parts.push(t('skillWindow.training'));
    return parts.join('  ·  ');
  }

  /** The detail panel's Skill EXP line and bar (a learned skill with Skill EXP; empty otherwise). */
  private showExp(id: SkillId | null): void {
    if (!this.expText || !this.expBar) return;
    const bar = this.layout.detail.training!.bar;
    this.expBar.clear();
    const shown = this.open && id !== null && skillExpTable(id) !== null && SkillService.isLearned(this.character, id);
    this.expText.setVisible(shown);
    this.trainButton?.setVisible(this.open && id !== null && skillExpTable(id) !== null);
    this.trainButton?.setEnabled(this.canTrain());
    if (this.trainButton) this.trainButton.label.setText(t(id !== null && SkillService.training(this.character) === id ? 'skillWindow.isTraining' : 'skillWindow.setTraining'));
    if (!shown || !id) return;
    const p = SkillService.progress(this.character, id);
    const training = SkillService.training(this.character) === id;
    const share = p.toNext ? p.exp / p.toNext : 1;
    const text = p.toNext === null ? t('skillWindow.skillExpMax', { level: p.level }) : t('skillWindow.skillExp', { exp: formatGold(p.exp), need: formatGold(p.toNext), percent: Math.floor(share * 100) });
    fitText(this.expText, text, this.layout.detail.textWidth);
    this.expText.setColor(training ? TRAINING_TEXT : PALETTE.silver);
    const [bx, by, bw, bh] = bar;
    this.expBar.fillStyle(INV_COLORS.dim, 1).fillRect(bx, by, bw, bh);
    const fill = Math.round(bw * Math.min(1, Math.max(0, share)));
    if (fill > 0) this.expBar.fillStyle(p.maxed ? INV_COLORS.line : TRAINING_LINE, 1).fillRect(bx, by, fill, bh);
  }

  private showDetail(): void {
    const id = this.selectedId;
    const D = this.layout.detail;
    const parts = [this.detailIcon, this.detailName, this.detailState, this.description, this.effect, this.cooldown];
    for (const p of parts) p.setVisible(this.open && id !== null);
    this.placeholder.setVisible(this.open && id === null).setText(t('skillWindow.select'));
    this.assignButton.setVisible(this.open && id !== null);
    this.assignButton.setEnabled(this.canAssign());
    this.showExp(id);
    if (!id) return;
    const def = SKILL_DEFINITIONS[id];
    const learned = SkillService.isLearned(this.character, id);
    const pic = skillIcon(id);
    if (this.scene.textures.exists(pic.texture)) this.detailIcon.setTexture(pic.texture, pic.frame).setAlpha(learned ? 1 : 0.35);
    fitText(this.detailName, labels.skillName(id), D.textWidth - (D.textX - D.icon[0]));
    this.detailState.setText(t(learned ? 'skillWindow.learned' : 'skillWindow.locked')).setColor(learned ? PALETTE.silver : INV_COLORS.redText);
    const lockedHint = def.scrollItemId ? t('skillWindow.lockedHint', { scroll: labels.itemName(def.scrollItemId) }) : t('skillWindow.notLearned');
    const description = learned ? labels.skillDescription(id) : `${labels.skillDescription(id)} ${lockedHint}`;
    this.description.setText(description);
    if (def.kind === 'weapon' || def.kind === 'buff') {
      // a levelled class skill: its numbers at the character's skill level, with the passive bonuses that apply now
      const all = characterMods(this.character);
      const level = SkillService.level(this.character, id);
      const levelText = t('skillWindow.level', { level });
      if (def.kind === 'weapon') {
        const area = skillArea(def, all);
        const range = skillCastRange(def, all) ?? 0;
        const areaText = def.shape === 'single' ? t('skillWindow.areaSingle') : def.shape === 'front' ? t('skillWindow.areaFront', { ...area }) : def.shape === 'around' ? t('skillWindow.areaAround', { ...area }) : t('skillWindow.areaLeap', { ...area, range: formatStatValue(range) });
        this.effect.setText(`${levelText}  ·  ${t('skillWindow.effectWeapon', { percent: formatStatValue(weaponSkillDamagePercent(def, level, all)), area: areaText })}`);
      } else {
        const params = { percent: formatStatValue(buffEffectPercent(def, level, all)), seconds: formatStatValue(buffDurationMs(def, all) / 1000) };
        this.effect.setText(`${levelText}  ·  ${t(def.buffId === 'war_cry' ? 'skillWindow.effectBuffAtk' : 'skillWindow.effectBuffDef', params)}`);
      }
      const weapon = def.kind === 'weapon' ? `  ·  ${t('skillWindow.needsWeapon', { weapon: t(`itemInfo.weaponTypes.${def.weapon}`) })}` : '';
      this.cooldown.setText(`${t('skillWindow.cooldown', { seconds: formatStatValue(skillCooldownMs(def, level, all) / 1000) })}  ·  ${t('skillWindow.spCost', { cost: formatStatValue(skillSpCost(def, all)) })}${weapon}`);
      return;
    }
    // with the Passive Tree: Recovery raises the heal (the real % of Max HP), Power Strike the attack skill's damage
    const mods = passiveSkillModifiers(this.character.passives);
    const attackLine = t('skillWindow.effectAttack', { percent: skillAtkPercent(def) ?? 0 });
    const bonus = mods.singleTargetSkillDamagePercent > 0 ? `  ·  ${t('skillWindow.damageBonus', { value: formatStatValue(mods.singleTargetSkillDamagePercent), node: labels.passiveNode('power_strike') })}` : '';
    this.effect.setText(def.kind === 'attack' ? attackLine + bonus : t('skillWindow.effectHeal', { percent: formatStatValue(skillHealPercent(def, mods)) }));
    const cooldown = def.cooldownMs > 0 ? t('skillWindow.cooldown', { seconds: Math.round(def.cooldownMs / 1000) }) : t('skillWindow.noCooldown');
    this.cooldown.setText(`${cooldown}  ·  ${t('skillWindow.spCost', { cost: def.spCost })}`);
  }

  private setVisible(visible: boolean): void {
    this.open = visible;
    this.root.setVisible(visible);
    this.blocker.setVisible(visible);
    if (visible) this.blocker.setInteractive();
    else this.blocker.disableInteractive();
    this.root.each((child: Phaser.GameObjects.GameObject) => {
      if (child.input) child.input.enabled = visible;
    });
    if (visible) this.showDetail();
  }
}

/** A rect given relative to `base`'s top-left corner, in base's coordinate space. */
function offset([x, y, w, h]: Rect, base: Rect): Rect {
  return [base[0] + x, base[1] + y, w, h];
}
