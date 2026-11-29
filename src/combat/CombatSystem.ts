import Phaser from 'phaser';
import type { Point, TileCoord } from '../core/types';
import { approachTiles, tileCentre, tileInReach } from './ApproachTiles';
import type { CharacterData } from '../data/CharacterData';
import { monsterCombatStats } from '../monsters/MonsterDefinition';
import type { MonsterCombatContext, MonsterEntity } from '../monsters/MonsterEntity';
import type { MonsterSpawner } from '../monsters/MonsterSpawner';
import type { PlayerController } from '../player/PlayerController';
import { CharacterStatusService } from '../status/CharacterStatusService';
import { QuestService } from '../quests/QuestService';
import { COMBAT_RULES, playerCombatStats, rollAttack, type CombatStats } from './CombatRules';
import { DamageNumbers } from './DamageNumbers';
import { getCharacterSpriteId } from '../characters/CharacterAssetIds';
import { PLAYER_IMPACT_VFX } from '../characters/combat/PlayerCombatArt';
import { monsterVfxAnimKey, monsterVfxKey, monsterVfxOrigin } from '../monsters/art/MonsterArt';
import { attackClipFor, equippedWeaponType } from './WeaponAttackClip';
import { AttackLock, attackLockMs, targetStep } from './AttackLock';
import type { ActionDirection } from '../core/Direction';
import { BuffService } from './BuffService';
import { counterDamagePercent, counterIcdMs, reduceIncomingDamage, rollCounter } from './Retaliation';
import { ATTACK_SKILL_SFX, BASIC_ATTACK_SFX, CAST_SFX, HIT_REACTION_SFX, sfxCue, WEAPON_SKILL_SFX, type SfxAlign, type SfxId } from '../audio/SfxRules';
import { skillFootprintTiles } from './AoePreview';
import { leapTo, targetsIn, tileAt } from './SkillFootprint';
import { CRESCENT_HIT_VFX, vanguardSkillVfx, type VanguardSkillVfx } from '../characters/combat/VanguardVfxArt';
import { VANGUARD_CLIPS, vanguardCastClipOf, vanguardCastFor, vanguardCastFrameMs, vanguardCastMs, vanguardClipMs, vanguardImpactMs } from '../characters/combat/VanguardCombatArt';
import { heldWeaponType } from '../status/CharacterStatusService';
import { passiveMods } from '../passives/PassiveProgress';
import { MOD_KEYS, mod, skillModKey, type ModMap } from '../skills/SkillMods';
import { buffDurationMs, buffEffectPercent, skillArea, skillCastRange, skillIgnoreDefPercent, weaponSkillDamagePercent } from '../skills/SkillMath';
import type { BuffSkillDefinition, WeaponSkillDefinition } from '../skills/VanguardSkillData';
import type { WeaponType } from '../items/ItemDefinition';
import { passiveSkillModifiers } from '../passives/PassiveProgress';
import { attackDamage, PLAYER_ATTACKS, playerImpactDelayMs, playerSwingMs, swingTimeScale, type PlayerAttackDefinition, type PlayerAttackId } from './PlayerAttacks';
import type { AttackVfxLayer, VfxTarget } from './vfx/AttackVfxLayer';
import type { SkillVfxLayer, SkillVfxRequest } from './vfx/SkillVfxLayer';
import { skillVfxDelayMs, skillVfxOf } from '../characters/combat/SkillVfxArt';
import { spriteHitAnchor } from './vfx/HitAnchor';
import { monsterExpReward } from '../progression/MonsterExpRewards';
import { monsterGoldReward } from '../progression/MonsterGoldRewards';
import { rollDrop } from '../monsters/MonsterDrops';
import { InventoryService } from '../inventory/InventoryService';
import { GoldService } from '../economy/GoldService';
import { formatGold } from '../ui/hud/GoldIcon';
import { KillRewardLedger } from '../progression/LevelProgression';
import type { SkillId } from '../skills/SkillDefinitions';
import { SkillService } from '../skills/SkillService';
import { SkillParticipation, skillExpFor, trainingEarns } from '../skills/SkillTraining';

/** How often the player re-plans the way to a moving target. */
const REPATH_MS = 350;
/** Extra reach allowed when a monster's swing lands (the player may have stepped a little). */
const CONTACT_SLACK = 0.35;
/** Fails in a row to reach a target before giving up on it. */
const MAX_PATH_FAILS = 3;
/** Free tiles in reach tried (nearest first) when planning the way to a target. */
const APPROACH_TRIES = 4;
/** The combat stance stays this long after the last attack / hit. */
const COMBAT_STANCE_MS = 4000;

/** A player swing waiting for its hit frame (frame 4). Resolved once, then dropped. */
interface PendingPlayerHit {
  /** The monster it is aimed at (an area skill without an aimed monster: null). */
  target: MonsterEntity | null;
  attack: PlayerAttackDefinition;
  /** Combat clock time of the hit frame. */
  at: number;
  /** A weapon skill's swing (its own area, level and damage table). */
  skill?: { def: WeaponSkillDefinition; level: number; facing: ActionDirection; landing: Point | null; /** The tiles it hits (AoePreview.skillFootprintTiles, fixed when the swing started). */ tiles: Point[] };
  /** A Retaliation counter (its own damage, never a basic attack). */
  counter?: boolean;
}

/** A weapon skill asked for, waiting for its moment (the swing in progress to end, the target to come into reach). */
interface QueuedCast {
  def: WeaponSkillDefinition;
  level: number;
  /** Pays for it when it really starts (SP, cooldown); false = it does not start. */
  activate: () => boolean;
  target: MonsterEntity | null;
  /** A leap's landing tile. */
  tile: Point | null;
  /** The character goes for `target` first and casts in reach (a single-target skill; a band cast by Auto Combat). */
  approach: boolean;
  /** An instant band: the monster it turns to when it starts (none: the combat target, else the facing it has). */
  face: MonsterEntity | null;
}

/** Why a weapon skill cannot be cast (nothing was paid). */
export type SkillCastProblem = 'busy' | 'wrongWeapon' | 'noTarget' | 'outOfRange' | 'blocked';

/** The Vanguard skill effects (a separate VFX layer; set by the scene). */
export interface SkillVfxPort {
  play(vfx: VanguardSkillVfx, facing: ActionDirection, speed?: number): number;
  clear(): void;
}

/**
 * Player-versus-monster combat: the player's target and auto-attack loop (approach with pathfinding,
 * attack in range at the attack interval until the target dies or the player cancels), damage resolution
 * for both sides (CombatRules), monster retaliation hooks, EXP, player HP / regeneration / defeat and
 * floating combat text. Visual feedback on monsters (hit reaction, red flash, death, VFX) is played by
 * MonsterEntity / MonsterAnimator; this class decides WHAT happens.
 */
export class CombatSystem {
  readonly numbers: DamageNumbers;
  private target: MonsterEntity | null = null;
  private readonly marker: Phaser.GameObjects.Ellipse;
  private playerHp: number;
  private attackCooldownMs = 0;
  private repathMs = 0;
  private pathFails = 0;
  /** The free tile in reach the player walks to (kept while it stays good, so the approach never wavers). */
  private approachTile: TileCoord | null = null;
  private lastHurtAt = -Infinity;
  private regenCarry = 0;
  private defeated = false;
  /** A conversation is open: no player commands, and the player cannot be fought (see setSuspended). */
  private suspended = false;
  /** A self-cast (Self-Heal) holds the player: no approach, no turn, no swing until it is over - monsters still attack. */
  private actionLocked = false;
  /**
   * The attack animation lock: from the start of a swing to the end of its last frame the character is held in it -
   * no chase, no turn, no step, no second swing (see AttackLock). Death clears it.
   */
  private readonly attackLock = new AttackLock();
  /**
   * A swing's last frame is over (by the clock, never after death): called before the attack loop goes on, so
   * what waited for the swing (a queued Self-Heal) comes before the next swing.
   */
  onSwingEnd: (() => void) | null = null;
  /** Can the player stand at this tile-space point (the map's collision)? A leap is checked with it. Set by the scene. */
  canStandAt: (p: Point) => boolean = () => true;
  /** The combat facing the character has now (its stance / last action). Set by the scene. */
  currentFacing: () => ActionDirection = () => 'SE';
  /**
   * A weapon skill's swing started: the tiles it will hit and the time until its impact frame (ms) - the wind-up
   * flash of the targeting preview. Never called for a single-target skill.
   */
  onSkillFootprint: ((tiles: readonly Point[], untilImpactMs: number) => void) | null = null;
  /** Plays one of the player's own sound effects (audio/Sfx), from `offsetMs` of its file. Set by the scene. */
  sfx: ((id: SfxId, offsetMs?: number) => void) | null = null;
  /** The Vanguard's skill effects (separate layer). Set by the scene. */
  vanguardVfx: SkillVfxPort | null = null;
  /** A buff cast waiting for the swing in progress to end (nothing is paid until its cast clip starts). */
  private queuedBuff: { def: BuffSkillDefinition; level: number; activate: () => boolean } | null = null;
  /** A weapon skill waiting to start (one at a time: a new one replaces it; nothing is paid until it starts). */
  private queuedCast: QueuedCast | null = null;
  /** Effects of a skill swing waiting for their frame, on the combat clock. */
  private pendingFx: { at: number; run: () => void }[] = [];
  /** Earthshatter's jump: the caster moves along a checked straight line and lands on the impact frame. */
  private leap: { from: Point; to: Point; startAt: number; endAt: number } | null = null;
  /** Retaliation's shared internal cooldown: the combat-clock time from which a counter may trigger again. */
  private counterReadyAt = -Infinity;
  private elapsed = 0;
  private readonly rng: () => number;
  readonly monsterContext: MonsterCombatContext;
  /** A monster's swing reached the player (hit or miss) - Auto Play's "retaliate". */
  onPlayerAttacked: ((monster: MonsterEntity) => void) | null = null;
  /** A kill dropped an item the bag had no room for (it is gone). */
  onLootLost: ((itemId: string) => void) | null = null;
  /** The target could not be reached (no free tile in reach has a way to it) and was given up - Auto Play picks another. */
  onUnreachable: ((monster: MonsterEntity) => void) | null = null;
  /** Called once when the player's HP reaches 0 (the death flow takes over; there is no auto-respawn). */
  onPlayerDefeated: (() => void) | null = null;
  /** Attack VFX layer (on-hit effects drawn on the target's body). Set by the scene. */
  vfx: AttackVfxLayer | null = null;
  /** Skill effects on the player (the Drifter's red stab), started on the combat clock like the hits. */
  skillVfx: SkillVfxLayer | null = null;
  private pendingHits: PendingPlayerHit[] = [];
  /** Skill effects waiting for their moment in the swing (the peak frame on the hit frame). */
  private pendingVfx: { at: number; request: SkillVfxRequest }[] = [];
  private queuedSkill: PlayerAttackId | null = null;
  /** Pays for the queued skill when its swing starts (SP, cooldown); false = the swing stays a basic attack. */
  private queuedActivate: (() => boolean) | null = null;
  private playerSp: number;
  private lastCombatAt = -Infinity;
  /** Kill rewards already paid (once per monster life). */
  readonly killRewards = new KillRewardLedger();
  /** Which skills damaged which monster in this encounter (the training skill's Skill EXP - skills/SkillTraining). */
  readonly skillParticipation = new SkillParticipation();
  private readonly spriteId: string;
  private readonly playerTarget: VfxTarget;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly character: CharacterData,
    private readonly player: PlayerController,
    private readonly monsters: MonsterSpawner,
    rng: () => number = Math.random,
  ) {
    this.rng = rng;
    this.spriteId = getCharacterSpriteId(character.appearance);
    this.playerTarget = { hitAnchor: () => spriteHitAnchor(player.view.sprite) };
    this.numbers = new DamageNumbers(scene);
    this.playerHp = this.playerStats().maxHp;
    this.playerSp = this.getPlayerMaxSp();
    this.marker = scene.add.ellipse(0, 0, 30, 12).setStrokeStyle(1, 0xffd27a, 0.9).setVisible(false);
    this.monsterContext = {
      player: null,
      onAttackContact: (m) => this.resolveMonsterHit(m),
    };
    // level up / stat allocation: keep HP sensible (full heal on level up, clamp on max changes)
    const unsubscribe = CharacterStatusService.onChange((c) => {
      if (c !== character) return;
      this.playerHp = Math.min(this.playerHp, this.playerStats().maxHp);
      this.playerSp = Math.min(this.playerSp, this.getPlayerMaxSp());
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
  }

  // -------------------------------------------------------------------------------------------
  // Player commands
  // -------------------------------------------------------------------------------------------

  /** Left click on a monster: target it, walk into range and attack until it dies. */
  attack(monster: MonsterEntity): void {
    if (this.isDefeated() || this.suspended || !monster.isAlive()) return;
    if (this.target !== monster) this.clearTarget();
    this.target = monster;
    monster.setTargeted(true);
    this.repathMs = 0;
    this.pathFails = 0;
  }

  /**
   * Left click on the ground: cancel the target and walk there. Returns false when unreachable. `nearest` (a manual
   * click): an unreachable place is walked as close as the way allows.
   */
  moveTo(point: Point, opts: { nearest?: boolean } = {}): boolean {
    if (this.isDefeated() || this.suspended) return false;
    this.clearTarget();
    return this.player.moveTo(point, opts);
  }

  /**
   * Cancels the target. A swing already started is NOT cut: it plays to its last frame and its hit still lands on
   * the monster it was aimed at (the attack animation lock) - only death, a respawn or a conversation drop it.
   */
  clearTarget(): void {
    this.target?.setTargeted(false);
    this.target = null;
    this.marker.setVisible(false);
    this.approachTile = null;
    // a skill waiting for a swing on that target is dropped (nothing was paid for it)
    this.queuedSkill = null;
    this.queuedActivate = null;
    this.queuedCast = null;
  }

  /** A swing is playing: the character is held in it until its last frame is over (see AttackLock). */
  isSwinging(): boolean {
    return this.attackLock.locked;
  }

  /** The swing's lock ran out: the character may move again and the target's distance is looked at afresh. */
  private endSwing(): void {
    this.player.hold(false);
    this.repathMs = 0; // a target that is still out of reach is followed at once, not after the re-plan interval
    if (!this.defeated) this.onSwingEnd?.();
  }

  /** Death and respawn: the swing in progress is gone at once - its hit, its effect, its lock and its hold. */
  private dropSwing(): void {
    this.pendingHits = [];
    this.pendingVfx = [];
    this.attackLock.clear();
    this.player.hold(false);
    this.pendingFx = [];
    this.queuedCast = null;
    this.queuedBuff = null;
    this.leap = null;
    this.vanguardVfx?.clear();
  }

  /**
   * A sound for an event `untilEventMs` away on the combat clock (an impact frame, a cast frame), lined up as the
   * sound map says (audio/SfxRules.sfxCue). It waits with the swing's other effects, so a swing that is dropped
   * before the sound's moment (death) takes its sound with it - nothing is scheduled on the audio side in advance.
   */
  private cueSfx(id: SfxId | null | undefined, align: SfxAlign, untilEventMs: number): void {
    if (!id) return;
    const cue = sfxCue(id, align, untilEventMs);
    if (cue.delayMs <= 0) this.sfx?.(id, cue.offsetMs);
    else this.pendingFx.push({ at: this.elapsed + cue.delayMs, run: () => this.sfx?.(id, cue.offsetMs) });
  }

  /** The weapon type in hand now (null: none). */
  private weapon(): WeaponType | null {
    return heldWeaponType(this.character);
  }

  /** The character's skill / combat modifiers now (class passives; weapon nodes only with their weapon). */
  private mods(): ModMap {
    return passiveMods(this.character.passives, { weapon: this.weapon() });
  }

  // -------------------------------------------------------------------------------------------
  // Weapon skills (the Vanguard's six attack skills) and buffs
  // -------------------------------------------------------------------------------------------

  /**
   * A weapon skill is asked for. Nothing is paid here: `activate` pays (SP, cooldown) at the moment its swing really
   * starts - after the swing in progress has ended and, for a skill aimed at a monster, once it is in reach.
   *   single          aimed at a monster: the character goes for it like a normal attack and casts in reach
   *   front           at once, no target needed: turned to `face` (the locked monster), else to the combat target,
   *                   else in the facing it has. With `approach` (Auto Combat) it goes for `target` first, like single
   *   leap            onto a tile (the monster's): refused now when out of cast range or the way is blocked
   *   around          at once (after the swing in progress)
   * Returns why it cannot be cast, or null when it is on its way.
   */
  castWeaponSkill(def: WeaponSkillDefinition, level: number, aim: { target?: MonsterEntity | null; tile?: Point | null; approach?: boolean; face?: MonsterEntity | null }, activate: () => boolean): SkillCastProblem | null {
    if (this.isDefeated() || this.suspended) return 'busy';
    if (def.weapon !== this.weapon()) return 'wrongWeapon';
    const target = aim.target && aim.target.isAlive() ? aim.target : null;
    if (def.shape === 'single' || (def.shape === 'front' && aim.approach)) {
      if (!target) return 'noTarget';
      this.attack(target);
      this.queuedCast = { def, level, activate, target, tile: null, approach: true, face: null };
      return null;
    }
    if (def.shape === 'front') {
      this.queuedCast = { def, level, activate, target: null, tile: null, approach: false, face: aim.face && aim.face.isAlive() ? aim.face : null };
      return null;
    }
    if (def.shape === 'leap') {
      const tile = aim.tile ? { x: Math.floor(aim.tile.x), y: Math.floor(aim.tile.y) } : target ? tileAt(target.position) : null;
      if (!tile) return 'noTarget';
      const jump = leapTo(this.player.getTilePosition(), tile, skillCastRange(def, this.mods()) ?? 0, this.canStandAt);
      if (!jump.ok) return jump.problem;
      if (target) this.attack(target);
      this.queuedCast = { def, level, activate, target, tile, approach: false, face: null };
      return null;
    }
    this.queuedCast = { def, level, activate, target: null, tile: null, approach: false, face: null };
    return null;
  }

  /** The weapon skill waiting to start (for checks / Auto Combat), or null. */
  getQueuedCast(): string | null {
    return this.queuedCast?.def.id ?? null;
  }

  /**
   * A buff (War Cry, Iron Will). `activate` pays; the buff then runs for its duration with its value at this skill
   * level and the passive bonuses. The same buff again replaces it. It is cast with the shared cast clip of the
   * weapon in hand - never cutting a swing - and takes effect on that clip's cast frame (see below).
   */
  castBuff(def: BuffSkillDefinition, level: number, activate: () => boolean): boolean {
    if (this.isDefeated() || this.suspended) return false;
    // With the weapon's shared cast clip (characters/combat/VanguardCombatArt.vanguardCastFor): the cast waits for
    // the swing in progress, then plays its clip under the animation lock and takes effect on the clip's approved
    // cast frame (processQueuedBuff). Without a clip for this weapon / gender it goes off at once, as it always did.
    if (vanguardCastFor(this.weapon(), this.character.appearance.gender)) {
      this.queuedBuff = { def, level, activate };
      return true;
    }
    if (!activate()) return false;
    this.applyBuff(def, level);
    this.castSoundWithoutClip();
    return true;
  }

  /**
   * A cast that goes off without its clip (no approved cast art for this character yet): the cast sound of the weapon
   * in hand plays at that moment, so the buff is not silent. With the clip, the sound is on its cast frame instead.
   */
  private castSoundWithoutClip(): void {
    const clip = vanguardCastClipOf(this.weapon());
    if (clip) this.sfx?.(CAST_SFX[clip]!);
  }

  /** The buff takes effect: its value at this skill level with the passive bonuses, for its duration (its aura follows the buff). */
  private applyBuff(def: BuffSkillDefinition, level: number): void {
    const mods = this.mods();
    BuffService.apply(this.character, def.buffId, buffEffectPercent(def, level, mods), buffDurationMs(def, mods));
    CharacterStatusService.refresh(this.character);
  }

  /** The buff cast waiting to start (for checks / Auto Combat), or null. */
  getQueuedBuff(): string | null {
    return this.queuedBuff?.def.id ?? null;
  }

  /**
   * Every frame: the queued buff cast starts as soon as no swing or cast is playing. It pays (SP, cooldown) at that
   * moment, plays the shared cast clip of the weapon in hand in the facing the character has, holds the character
   * in the animation lock for the whole clip, and applies the buff on the clip's approved cast frame - so the aura
   * (which follows the buff) appears on that frame too. All on the combat clock, like every swing.
   */
  private processQueuedBuff(): void {
    const q = this.queuedBuff;
    if (!q || this.attackLock.locked || this.actionLocked) return;
    this.queuedBuff = null;
    if (!q.activate()) return; // not enough SP / on cooldown by now: nothing happens
    const art = vanguardCastFor(this.weapon(), this.character.appearance.gender);
    // (the weapon was put away meanwhile, or the sheet is not loaded: no clip - the buff simply starts)
    if (!art || !this.player.actions.play('cast', this.currentFacing(), 1, art.id)) {
      this.applyBuff(q.def, q.level);
      this.castSoundWithoutClip();
      return;
    }
    const lockMs = vanguardCastMs(art);
    this.attackLock.lock(lockMs);
    this.player.hold(true);
    this.player.stopPath();
    this.attackCooldownMs = Math.max(this.attackCooldownMs, lockMs); // the next basic swing waits for this clip
    this.lastCombatAt = this.elapsed;
    this.pendingFx.push({ at: this.elapsed + vanguardCastFrameMs(art), run: () => this.applyBuff(q.def, q.level) });
    // the cast clip's sound (stomp / shield tap) on its cast frame - once per cast, whatever skill uses the clip
    this.cueSfx(CAST_SFX[art.id], 'peak', vanguardCastFrameMs(art));
  }

  /** Every frame: the queued weapon skill starts as soon as it may. */
  private processQueuedCast(): void {
    const q = this.queuedCast;
    if (!q || this.attackLock.locked || this.actionLocked) return; // a swing / a cast is playing: it waits
    const me = this.player.getTilePosition();
    const mods = this.mods();
    if (q.def.weapon !== this.weapon()) {
      this.queuedCast = null; // the weapon changed meanwhile: nothing was paid
      return;
    }
    let facing: ActionDirection;
    let landing: Point | null = null;
    if (q.approach) {
      const t = q.target;
      if (!t || !t.isAlive() || this.target !== t) {
        this.queuedCast = null;
        return;
      }
      const reach = q.def.shape === 'single' ? this.playerStats().attackRange : Math.max(this.playerStats().attackRange, skillCastRange(q.def, mods) ?? 0);
      if (Math.hypot(t.position.x - me.x, t.position.y - me.y) > reach) return; // still walking up to it
      facing = this.player.actionFacingTowards(t.position);
    } else if (q.def.shape === 'leap') {
      const jump = q.tile ? leapTo(me, q.tile, skillCastRange(q.def, mods) ?? 0, this.canStandAt) : null;
      if (!jump || !jump.ok) {
        this.queuedCast = null; // no longer reachable from here: nothing was paid
        return;
      }
      landing = jump.landing;
      facing = this.player.actionFacingTowards(landing);
    } else {
      // at once (a band in front, an area around): turned to the locked monster, else to the monster being fought,
      // else it keeps the facing it has
      const towards = q.face?.isAlive() ? q.face : this.target?.isAlive() ? this.target : null;
      facing = towards ? this.player.actionFacingTowards(towards.position) : this.currentFacing();
    }
    this.queuedCast = null;
    if (!q.activate()) return; // not enough SP / on cooldown by now
    this.startSkillSwing(q, facing, landing);
  }

  /**
   * A weapon skill's swing starts: its own clip at its approved speed, the animation lock for the whole clip, its hit
   * on the clip's approved impact frame, its effect on the frame the effect was approved for - all on the combat clock.
   */
  private startSkillSwing(q: QueuedCast, facing: ActionDirection, landing: Point | null): void {
    const { def } = q;
    const art = VANGUARD_CLIPS[def.clip];
    const lockMs = vanguardClipMs(def.clip);
    const impactMs = vanguardImpactMs(def.clip);
    this.attackLock.lock(lockMs);
    this.player.hold(true);
    this.player.stopPath();
    this.attackCooldownMs = Math.max(this.attackCooldownMs, lockMs); // the next basic swing waits for this clip
    this.lastCombatAt = this.elapsed;
    this.player.actions.play('attack', facing, 1, def.clip);
    // the tiles it hits, fixed now: the preview flashes them during the wind-up and the impact frame damages them
    const area = skillArea(def, this.mods());
    const tiles = skillFootprintTiles(def.shape, area, { caster: this.player.getTilePosition(), facing, landing });
    if (tiles.length) this.onSkillFootprint?.(tiles, impactMs);
    this.pendingHits.push({ target: q.target, attack: PLAYER_ATTACKS.basic, at: this.elapsed + impactMs, skill: { def, level: q.level, facing, landing, tiles } });
    if (landing) {
      // airborne from the lift (frame 3) to the slam: the landing is reached exactly on the impact frame
      this.leap = { from: this.player.getTilePosition(), to: landing, startAt: this.elapsed + Math.min(2 * art.frameMs, impactMs), endAt: this.elapsed + impactMs };
    }
    const vfx = vanguardSkillVfx(def.id, { gender: this.character.appearance.gender, facing, area });
    if (vfx) this.pendingFx.push({ at: this.elapsed + vfx.delayMs, run: () => void this.vanguardVfx?.play(vfx, facing, 1) });
    // its sounds: on the clip's approved impact frame; a skill with an effect-layer sound (Shield Shockwave's red
    // lightning) plays that one when the effect layer starts - two events, each on its own moment
    const sounds = WEAPON_SKILL_SFX[def.id];
    this.cueSfx(sounds?.impact, 'peak', impactMs);
    const vfxSound = sounds?.vfx;
    if (vfx && vfxSound) this.pendingFx.push({ at: this.elapsed + vfx.delayMs, run: () => this.sfx?.(vfxSound) });
  }

  /** The jump: the caster is carried along its checked line; on the impact frame it stands on the landing point. */
  private updateLeap(): void {
    const l = this.leap;
    if (!l) return;
    const t = l.endAt > l.startAt ? Math.min(1, Math.max(0, (this.elapsed - l.startAt) / (l.endAt - l.startAt))) : 1;
    this.player.place({ x: l.from.x + (l.to.x - l.from.x) * t, y: l.from.y + (l.to.y - l.from.y) * t });
    if (t >= 1) this.leap = null;
  }

  private runPendingFx(): void {
    if (!this.pendingFx.length) return;
    const due = this.pendingFx.filter((f) => f.at <= this.elapsed);
    if (!due.length) return;
    this.pendingFx = this.pendingFx.filter((f) => f.at > this.elapsed);
    for (const f of due) f.run();
  }

  /**
   * A weapon skill reached its impact frame: everything alive in its area is hit once (a single-target skill: its
   * monster, by the normal reach rule). Damage = Melee ATK x the skill's % (level table, passive bonuses, the crowd
   * bonus when enough are hit) against the target's DEF (less what the skill ignores), by the existing hit / crit roll.
   */
  private resolveSkillHit(h: PendingPlayerHit): void {
    const { def, level, tiles } = h.skill!;
    const mods = this.mods();
    const stats = this.playerStats();
    const me = this.player.getTilePosition();
    const alive = this.monsters.getMonsters().filter((m) => m.isAlive());
    let targets: MonsterEntity[];
    if (def.shape === 'single') {
      const t = h.target;
      if (!t || !t.isAlive()) return;
      const inReach = Math.hypot(t.position.x - me.x, t.position.y - me.y) <= stats.attackRange + CONTACT_SLACK;
      if (!inReach) {
        this.numbers.show(t.world.x, t.world.y - t.sprite.displayHeight * 0.75, 'MISS', 'miss');
        t.takeDamage(0);
        return;
      }
      targets = [t];
    } else targets = targetsIn(tiles, alive); // every monster standing on one of the swing's tiles
    this.lastCombatAt = this.elapsed;
    const percent = weaponSkillDamagePercent(def, level, mods, targets.length);
    const ignoreDef = skillIgnoreDefPercent(def, mods);
    const hits = 1 + Math.max(0, Math.floor(mod(mods, skillModKey(def.id, 'hitCount'))));
    for (const target of targets) {
      for (let i = 0; i < hits && target.isAlive(); i++) this.strike(target, { ...stats, atk: (stats.atk * percent) / 100 }, ignoreDef, def.id === 'crescent_slash' ? 'crescent' : 'skill', def.id);
    }
  }

  /**
   * One hit of a skill or a counter on a monster: the existing roll, numbers, on-hit VFX, kill credit. Returns the damage
   * dealt. `skill`: the skill that struck - a hit that took HP counts as its part in this monster's defeat (Skill EXP).
   */
  private strike(target: MonsterEntity, attacker: CombatStats, ignoreDefPercent: number, vfx: 'skill' | 'crescent' | 'counter', skill: SkillId | null = null): number {
    const defender = monsterCombatStats(target.definition);
    const w = target.world;
    const top = w.y - target.sprite.displayHeight * 0.75;
    const result = rollAttack(attacker, { ...defender, def: defender.def * (1 - ignoreDefPercent / 100) }, this.rng);
    if (!result.hit) {
      this.numbers.show(w.x, top, 'MISS', 'miss');
      target.takeDamage(0); // provokes it all the same
      return 0;
    }
    if (!target.takeDamage(result.damage)) return 0; // already dying: no duplicate damage
    if (skill && result.damage > 0) this.skillParticipation.record(target.id, target.life, skill);
    const anchor = { hitAnchor: () => spriteHitAnchor(target.sprite) };
    if (vfx === 'crescent') this.vfx?.spawn({ texture: CRESCENT_HIT_VFX.texture, anim: CRESCENT_HIT_VFX.anim, target: anchor });
    else this.vfx?.spawn({ texture: PLAYER_IMPACT_VFX.key, anim: PLAYER_IMPACT_VFX.animKey, target: anchor, scale: vfx === 'counter' ? PLAYER_IMPACT_VFX.scales.basicAttack : PLAYER_IMPACT_VFX.scales.enhancedAttackSkill });
    this.numbers.show(w.x, top, String(result.damage), result.crit ? 'crit' : 'damage');
    if (!target.isAlive()) this.onKill(target);
    return result.damage;
  }

  /**
   * Retaliation: a direct hit that took HP (and did not kill) may be answered - Sword & Shield, attacker within one
   * tile, shared internal cooldown, chance from the passive branch. With the animation lock free the counter is a
   * Sword & Shield basic-attack swing landing on its impact frame; while another swing or a cast is playing it never
   * cuts in - it lands at once without a clip. Either way its damage is its own (never a basic attack's).
   */
  private tryCounter(monster: MonsterEntity, damage: number): void {
    const mods = this.mods();
    const triggered = rollCounter(
      { weapon: this.weapon(), damage, direct: true, lethal: this.playerHp <= 0, fromCounter: false, player: this.player.getTilePosition(), attacker: monster.position, attackerAlive: monster.isAlive(), icdRemainingMs: this.counterReadyAt - this.elapsed },
      mods,
      this.rng,
    );
    if (!triggered) return;
    this.counterReadyAt = this.elapsed + counterIcdMs(mods);
    this.lastCombatAt = this.elapsed;
    if (this.attackLock.locked || this.actionLocked || this.leap) {
      this.resolveCounterHit(monster);
      return;
    }
    const clip = 'sword_shield_basic_attack' as const;
    const lockMs = vanguardClipMs(clip);
    this.attackLock.lock(lockMs);
    this.player.hold(true);
    this.attackCooldownMs = Math.max(this.attackCooldownMs, lockMs);
    this.player.actions.play('attack', this.player.actionFacingTowards(monster.position), 1, clip);
    this.pendingHits.push({ target: monster, attack: PLAYER_ATTACKS.basic, at: this.elapsed + vanguardImpactMs(clip), counter: true });
    this.cueSfx(BASIC_ATTACK_SFX[clip], 'peak', vanguardImpactMs(clip)); // the counter's own swing: the Sword & Shield attack sound
  }

  /** The counter lands on its attacker (only): Melee ATK x the counter %, by the existing roll. */
  private resolveCounterHit(target: MonsterEntity): void {
    if (!target.isAlive()) return;
    const stats = this.playerStats();
    const dealt = this.strike(target, { ...stats, atk: (stats.atk * counterDamagePercent(this.mods())) / 100 }, 0, 'counter');
    if (dealt > 0) this.numbers.show(target.world.x, target.world.y - target.sprite.displayHeight * 0.75 - 14, 'COUNTER', 'info');
  }

  /**
   * Drifter Lv.1 attack skill (and future skills): replaces the NEXT swing on the current target -
   * same dagger_thrust animation and hit frame, different damage multiplier and impact scale.
   * Returns false without a target. (No SP cost or cooldown is defined yet.)
   */
  useSkill(id: PlayerAttackId, activate: (() => boolean) | null = null): boolean {
    if (this.isDefeated() || this.suspended || !this.target || !this.target.isAlive()) return false;
    // one skill waits at a time: a new one replaces it (never two casts on one swing)
    this.queuedSkill = id;
    this.queuedActivate = activate;
    return true;
  }

  getQueuedSkill(): PlayerAttackId | null {
    return this.queuedSkill;
  }

  /**
   * Talking to an NPC: the target and any pending swing are dropped, and - as while defeated - monsters
   * see no player to fight (they walk home), since the player cannot act.
   */
  /** The cast lock (GameScene): the target is kept, the attack loop waits; death and respawn clear it. */
  setActionLocked(on: boolean): void {
    this.actionLocked = on;
  }

  setSuspended(on: boolean): void {
    this.suspended = on;
    if (!on) return;
    this.clearTarget();
    this.queuedSkill = null;
    // no fighting while talking: a swing still waiting for its hit frame does not land (its clip just ends)
    this.pendingHits = [];
    this.pendingVfx = [];
    this.pendingFx = [];
    this.queuedCast = null;
  }

  /** In combat: a target, or an attack / hit in the last few seconds (combat stance). */
  isInCombat(): boolean {
    return !this.defeated && (this.target !== null || this.elapsed - this.lastCombatAt < COMBAT_STANCE_MS);
  }

  /** Swings waiting for their hit frame (for checks). */
  get pendingHitCount(): number {
    return this.pendingHits.length;
  }

  getTarget(): MonsterEntity | null {
    return this.target;
  }

  // -------------------------------------------------------------------------------------------
  // State for the HUD / tests
  // -------------------------------------------------------------------------------------------

  playerStats(): CombatStats {
    return playerCombatStats(CharacterStatusService.derived(this.character));
  }

  /** Restores HP (items): never above max HP, nothing while defeated. Returns the HP actually restored. */
  healPlayer(amount: number): number {
    if (this.isDefeated() || !Number.isFinite(amount) || amount <= 0) return 0;
    const max = this.playerStats().maxHp;
    const healed = Math.min(Math.floor(amount), Math.max(0, max - this.playerHp));
    if (healed <= 0) return 0;
    this.playerHp += healed;
    const w = this.player.getWorldPosition();
    this.numbers.show(w.x, w.y - 64, `+${healed} HP`, 'exp');
    return healed;
  }

  /** Max SP now (derived stats, whole points). */
  getPlayerMaxSp(): number {
    return Math.max(0, Math.round(CharacterStatusService.derived(this.character).maxSp));
  }

  getPlayerSp(): number {
    return this.playerSp;
  }

  /** Pays SP for a skill. False (nothing paid) while defeated or with too little SP. */
  spendSp(amount: number): boolean {
    if (this.isDefeated() || !Number.isFinite(amount) || amount < 0 || this.playerSp < amount) return false;
    this.playerSp -= amount;
    return true;
  }

  /** Restores SP (items): never above max SP, nothing while defeated. Returns the SP actually restored. */
  restoreSp(amount: number): number {
    if (this.isDefeated() || !Number.isFinite(amount) || amount <= 0) return 0;
    const restored = Math.min(Math.floor(amount), Math.max(0, this.getPlayerMaxSp() - this.playerSp));
    if (restored <= 0) return 0;
    this.playerSp += restored;
    const w = this.player.getWorldPosition();
    this.numbers.show(w.x, w.y - 64, `+${restored} SP`, 'info');
    return restored;
  }

  /** Max HP now (derived stats). */
  getPlayerMaxHp(): number {
    return this.playerStats().maxHp;
  }

  getPlayerHp(): number {
    return this.playerHp;
  }

  isDefeated(): boolean {
    return this.defeated;
  }

  // -------------------------------------------------------------------------------------------
  // Frame update (before the player and monsters move)
  // -------------------------------------------------------------------------------------------

  update(deltaMs: number): void {
    this.elapsed += deltaMs;
    this.attackCooldownMs = Math.max(0, this.attackCooldownMs - deltaMs);
    // the attack animation lock runs on this clock and always ends (also while a conversation is open)
    if (this.attackLock.update(deltaMs)) this.endSwing();
    // buffs run on the same clock (also while dead or talking): one that ends takes its bonus with it at once
    if (BuffService.update(this.character, deltaMs).length) CharacterStatusService.refresh(this.character);
    this.monsterContext.player = this.isDefeated() || this.suspended ? null : this.player.getTilePosition();
    if (this.skillParticipation.size) this.pruneParticipation();

    if (this.defeated) return; // dead: no regeneration, no target, nothing hits the player
    this.regenerate(deltaMs);
    if (this.suspended) return;
    this.updateLeap();
    this.runPendingFx();
    this.startPendingVfx();
    this.resolvePendingHits();
    this.processQueuedBuff();
    this.processQueuedCast();
    this.updateTarget(deltaMs);
  }

  private startPendingVfx(): void {
    if (!this.pendingVfx.length) return;
    const due = this.pendingVfx.filter((v) => v.at <= this.elapsed);
    if (!due.length) return;
    this.pendingVfx = this.pendingVfx.filter((v) => v.at > this.elapsed);
    for (const v of due) this.skillVfx?.spawn(v.request);
  }

  /** Call after the monsters moved: keeps the target ring under the target's feet. */
  updateMarker(): void {
    if (!this.target) return;
    // on the ground point (a flying monster's body is drawn above it)
    const w = this.target.world;
    this.marker.setPosition(Math.round(w.x), Math.round(w.y)).setDepth(this.target.sprite.depth - 1).setVisible(true);
  }

  private updateTarget(deltaMs: number): void {
    const t = this.target;
    if (!t) return;
    if (!t.isAlive()) {
      this.clearTarget();
      return;
    }
    if (this.actionLocked) {
      this.player.stopPath(); // held in a cast: the attack loop goes on when it is over
      return;
    }
    const me = this.player.getTilePosition();
    const tp = t.position;
    const dist = Math.hypot(tp.x - me.x, tp.y - me.y);
    const stats = this.playerStats();
    const step = targetStep({ locked: this.attackLock.locked, distance: dist, range: stats.attackRange, cooldownMs: this.attackCooldownMs });
    // a swing is playing: no chase, no turn, no second swing - the distance is checked again when it is over
    if (step === 'hold') return;
    if (step !== 'chase') {
      this.player.stopPath();
      this.player.faceTowards(tp);
      this.pathFails = 0;
      if (step === 'attack') this.playerAttack(t, stats);
      return;
    }
    // approach: re-plan regularly (the target moves) or when the last path ran out
    this.repathMs -= deltaMs;
    if (this.repathMs <= 0 || !this.player.hasPath()) {
      this.repathMs = REPATH_MS;
      if (this.approach(t, stats.attackRange)) {
        this.pathFails = 0;
      } else if (++this.pathFails >= MAX_PATH_FAILS) {
        // cannot get there (blocked / unreachable): stop instead of pushing against a wall
        const w = t.world;
        this.numbers.show(w.x, w.y - 40, "Can't reach", 'miss');
        this.player.stopPath();
        this.clearTarget();
        this.onUnreachable?.(t);
      }
    }
  }

  /**
   * Walks to a free tile from which the target is within the real attack reach (the player can neither stand on a
   * monster's tile nor walk through one): the tile chosen before while it is still free and in reach, else the nearest
   * such tile that has a way to it. False = none of them can be reached now.
   */
  private approach(t: MonsterEntity, reach: number): boolean {
    const me = this.player.getTilePosition();
    const canStand = (col: number, row: number): boolean => this.player.canStandOn(col, row);
    const kept = this.approachTile && canStand(this.approachTile.col, this.approachTile.row) && tileInReach(this.approachTile, t.position, reach) ? this.approachTile : null;
    const tiles = approachTiles(me, t.position, reach, canStand).filter((c) => !kept || c.col !== kept.col || c.row !== kept.row);
    for (const tile of [...(kept ? [kept] : []), ...tiles].slice(0, APPROACH_TRIES)) {
      if (this.player.moveTo(tileCentre(tile))) {
        this.approachTile = tile;
        return true;
      }
    }
    this.approachTile = null;
    return false;
  }

  /**
   * Starts a swing: the attack animation (Unarmed Punch with an empty weapon slot, the weapon's own clip otherwise -
   * read at every swing, so equipping / unequipping counts at once; the standing frame for appearances without
   * combat art) and a pending hit at the animation's hit frame (frame 4), timed on the combat clock from the
   * animation's metadata - playback never decides damage. A queued skill replaces this swing.
   */
  private playerAttack(target: MonsterEntity, stats: CombatStats): void {
    this.attackCooldownMs = stats.attackIntervalMs;
    let id = this.queuedSkill;
    const activate = this.queuedActivate;
    this.queuedSkill = null;
    this.queuedActivate = null;
    if (id && activate && !activate()) id = null; // not enough SP / on cooldown by now: a basic swing
    const attack = PLAYER_ATTACKS[id ?? 'basic'];
    this.lastCombatAt = this.elapsed;
    // the clip follows the weapon slot right now; its own timing places the hit frame
    const clip = attackClipFor(equippedWeaponType(this.character.inventory), this.character.classId);
    // ASPD: a swing longer than the attack interval plays faster, its hit frame (and so the damage) with it
    const speed = swingTimeScale(playerSwingMs(this.spriteId, attack, clip), stats.attackIntervalMs);
    // held from the first frame to the end of the last, at the speed it plays (the same with or without combat art)
    this.attackLock.lock(attackLockMs(playerSwingMs(this.spriteId, attack, clip), speed));
    this.player.hold(true);
    const facing = this.player.actionFacingTowards(target.position);
    this.player.actions.play('attack', facing, speed, clip);
    const impactMs = playerImpactDelayMs(this.spriteId, attack, clip) / speed;
    this.pendingHits.push({ target, attack, at: this.elapsed + impactMs });
    // its sound: the attack skill's own (Power Thrust), else the clip's - the impact of the sound on the hit frame
    this.cueSfx(ATTACK_SKILL_SFX[attack.id] ?? BASIC_ATTACK_SFX[clip], 'peak', impactMs);
    // the attack skill's own effect on the player (basic attacks have none): its peak on the hit frame
    const art = skillVfxOf(attack.id);
    if (art) this.pendingVfx.push({ at: this.elapsed + skillVfxDelayMs(art, impactMs, speed), request: { art, facing, gender: this.character.appearance.gender, speed } });
  }

  private resolvePendingHits(): void {
    if (!this.pendingHits.length) return;
    const due = this.pendingHits.filter((h) => h.at <= this.elapsed);
    if (!due.length) return;
    this.pendingHits = this.pendingHits.filter((h) => h.at > this.elapsed);
    for (const h of due) {
      if (h.skill) this.resolveSkillHit(h);
      else if (h.counter) {
        if (h.target) this.resolveCounterHit(h.target);
      } else this.resolvePlayerHit(h);
    }
  }

  /**
   * The swing reached its hit frame: the existing rules decide (hit %, damage, crit). A target that died
   * meanwhile takes nothing; one that moved out of reach is missed. Only a hit shows the impact VFX - on the
   * target's body, scaled by the attack (1.0 basic, 1.5 Lv.1 skill).
   */
  private resolvePlayerHit(h: PendingPlayerHit): void {
    const target = h.target;
    if (!target || !target.isAlive()) return;
    const stats = this.playerStats();
    // basic attacks only: the class's basic-attack passives (Martial Mastery) - never skills, never counters
    const mods = h.attack.id === 'basic' ? this.mods() : null;
    const basicCrit = mod(mods ?? undefined, MOD_KEYS.basicCritRate);
    const basicDamage = mod(mods ?? undefined, MOD_KEYS.basicDamagePercent);
    const w = target.world;
    const top = w.y - target.sprite.displayHeight * 0.75;
    const me = this.player.getTilePosition();
    const inReach = Math.hypot(target.position.x - me.x, target.position.y - me.y) <= stats.attackRange + CONTACT_SLACK;
    const result = inReach ? rollAttack({ ...stats, atk: stats.atk * h.attack.atkMultiplier, critRate: stats.critRate + basicCrit }, monsterCombatStats(target.definition), this.rng) : null;
    this.lastCombatAt = this.elapsed;
    if (!result || !result.hit) {
      this.numbers.show(w.x, top, 'MISS', 'miss');
      target.takeDamage(0); // provokes it all the same
      return;
    }
    // an attack skill's damage with the Power Strike passive (basic attacks as rolled)
    const rolled = attackDamage(h.attack, result.damage, passiveSkillModifiers(this.character.passives));
    const damage = basicDamage ? Math.max(rolled, Math.floor(rolled * (1 + basicDamage / 100) + 1e-9)) : rolled;
    if (!target.takeDamage(damage)) return; // already dying: no duplicate damage
    this.vfx?.spawn({ texture: PLAYER_IMPACT_VFX.key, anim: PLAYER_IMPACT_VFX.animKey, target: { hitAnchor: () => spriteHitAnchor(target.sprite) }, scale: h.attack.vfxScale });
    this.numbers.show(w.x, top, String(damage), result.crit ? 'crit' : 'damage');
    if (!target.isAlive()) this.onKill(target);
  }

  /**
   * A monster this player defeated: EXP, Gold and its loot roll (MonsterDrops - one roll) from the reward tables, paid
   * once for this death (the same kill credit, manual play and Auto Play alike); quests count it once too.
   */
  private onKill(monster: MonsterEntity): void {
    // (a swing can land on a monster the player has turned away from meanwhile: the new target is kept)
    if (this.target === monster) this.clearTarget();
    if (monster.isAlive() || !this.killRewards.claim(monster.id, monster.life)) return;
    const exp = monsterExpReward(monster.definition.id);
    // (at the class level cap no EXP is gained and none is shown; Gold, drops and quest kills go on as always)
    const award = CharacterStatusService.awardExp(this.character, exp);
    const gold = GoldService.add(this.character, monsterGoldReward(monster.definition.id));
    // loot: straight into the bag (the usual "obtained" notice); a full bag cannot take it - it is said, never kept back
    const drop = rollDrop(monster.definition.id, this.rng);
    if (drop && InventoryService.add(this.character, drop.itemId, drop.quantity) !== null) this.onLootLost?.(drop.itemId);
    QuestService.recordKill(this.character, monster.definition.id);
    if (award.gained > 0) this.showExpGain(award.gained, award.levelsGained);
    this.showGoldGain(gold);
    this.awardSkillExp(monster, exp);
  }

  /**
   * The training skill's Skill EXP for this defeated monster (skills/SkillTraining): 100 % of its EXP reward when the
   * skill damaged it in this encounter (an attack skill) or the buff is running (War Cry / Iron Will). Paid with the
   * kill credit, so once per death - and also at the class level cap, where no Character EXP is gained.
   */
  private awardSkillExp(monster: MonsterEntity, monsterExp: number): void {
    const damagedBy = this.skillParticipation.take(monster.id, monster.life);
    const training = SkillService.training(this.character);
    if (training && trainingEarns(training, damagedBy, (buff) => BuffService.has(this.character, buff))) SkillService.gainSkillExp(this.character, training, skillExpFor(monsterExp));
  }

  /** Gold the player just gained (kills, quest rewards): "+N Gold" over the head, under "+EXP" (and "LEVEL n!"). */
  showGoldGain(gold: number): void {
    if (gold <= 0) return;
    const w = this.player.getWorldPosition();
    this.numbers.show(w.x, w.y - 52, `+${formatGold(gold)} Gold`, 'info');
  }

  /** EXP the player just gained (kills, quest rewards): +EXP over the head; a level-up shows LEVEL n! and heals fully. */
  showExpGain(exp: number, levels: number): void {
    const w = this.player.getWorldPosition();
    this.numbers.show(w.x, w.y - 64, `+${exp} EXP`, 'exp');
    if (levels > 0) {
      this.playerHp = this.playerStats().maxHp; // level up: full heal (HP and SP)
      this.playerSp = this.getPlayerMaxSp();
      this.numbers.show(w.x, w.y - 80, `LEVEL ${this.character.status.level}!`, 'crit');
    }
  }

  /**
   * A monster's swing reached its hit frame (frame 4, once per swing): the existing rules decide; a hit
   * shows that monster's own attack VFX on the player's body, then the hit reaction plays.
   */
  private resolveMonsterHit(monster: MonsterEntity): void {
    if (this.isDefeated() || this.suspended || !monster.isAlive()) return;
    const me = this.player.getTilePosition();
    const reach = monster.definition.combat.attackRange + CONTACT_SLACK;
    if (Math.hypot(monster.position.x - me.x, monster.position.y - me.y) > reach) return; // stepped out of reach
    this.onPlayerAttacked?.(monster);
    const result = rollAttack(monsterCombatStats(monster.definition), this.playerStats(), this.rng);
    const w = this.player.getWorldPosition();
    if (!result.hit) {
      this.numbers.show(w.x, w.y - 58, 'MISS', 'miss');
      return;
    }
    // direct damage after DEF, less the class's damage reduction (Iron Fortress)
    const taken = reduceIncomingDamage(result.damage, this.mods());
    this.playerHp = Math.max(0, this.playerHp - taken);
    this.lastHurtAt = this.elapsed;
    this.lastCombatAt = this.elapsed;
    const art = monster.animator.art;
    const facing = monster.animator.getFacing();
    this.vfx?.spawn({ texture: monsterVfxKey(art), anim: monsterVfxAnimKey(art, facing), target: this.playerTarget, origin: monsterVfxOrigin(art, facing) });
    this.numbers.show(w.x, w.y - 58, String(taken), 'playerDamage');
    this.flashPlayer();
    this.sfx?.(HIT_REACTION_SFX[this.character.appearance.gender]); // damage really taken: the character's own voice
    this.player.actions.play('hit', this.player.actionFacingTowards(monster.position));
    if (this.playerHp === 0) {
      this.defeat();
      return;
    }
    this.tryCounter(monster, taken);
  }

  private flashPlayer(): void {
    const sprite = this.player.view.sprite;
    sprite.setTint(0xff5050);
    this.scene.time.delayedCall(140, () => {
      if (sprite.active) sprite.clearTint();
    });
  }

  private regenerate(deltaMs: number): void {
    const max = this.playerStats().maxHp;
    if (this.playerHp >= max || this.elapsed - this.lastHurtAt < COMBAT_RULES.regenDelayMs) return;
    this.regenCarry += (max * COMBAT_RULES.regenPerSecond * deltaMs) / 1000;
    const whole = Math.floor(this.regenCarry);
    if (whole > 0) {
      this.regenCarry -= whole;
      this.playerHp = Math.min(max, this.playerHp + whole);
    }
  }

  /** Skill participation of encounters that are over: the monster is gone, came back (another life) or went home healed. */
  private pruneParticipation(): void {
    const monsters = this.monsters.getMonsters();
    this.skillParticipation.prune((id, life) => {
      const m = monsters.find((x) => x.id === id);
      return !!m && m.isAlive() && m.life === life && m.getHp() < m.definition.combat.maxHp;
    });
  }

  /** HP reached 0: stop every combat action at once and hand over to the death flow (once). */
  private defeat(): void {
    if (this.defeated) return;
    this.defeated = true;
    this.clearTarget();
    this.dropSwing(); // death overrides the attack animation lock
    this.skillVfx?.clear();
    this.actionLocked = false; // death overrides a cast lock
    this.queuedSkill = null;
    this.player.actions.reset?.();
    this.player.halt();
    this.attackCooldownMs = 0;
    this.player.view.sprite.clearTint();
    for (const m of this.monsters.getMonsters()) m.disengage();
    this.skillParticipation.clear(); // every encounter ends with the defeat
    this.onPlayerDefeated?.();
  }

  /**
   * Respawn (called by the death flow at the spawn point). Existing rule: full HP. Every temporary combat
   * state is cleared (target, cooldowns, regeneration timers, red flash).
   */
  respawnAt(point: Point): void {
    this.clearTarget();
    this.actionLocked = false;
    this.dropSwing();
    this.skillVfx?.clear();
    this.queuedSkill = null;
    this.lastCombatAt = -Infinity;
    this.player.actions.reset?.();
    this.defeated = false;
    this.player.teleport({ x: point.x, y: point.y });
    this.player.view.sprite.clearTint();
    this.playerHp = this.playerStats().maxHp;
    this.playerSp = this.getPlayerMaxSp();
    this.queuedActivate = null;
    this.attackCooldownMs = 0;
    this.repathMs = 0;
    this.pathFails = 0;
    this.regenCarry = 0;
    this.lastHurtAt = -Infinity;
  }
}
