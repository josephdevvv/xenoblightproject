// Dumps the IMPLEMENTED game values (pure game modules only, read-only) to JSON - the snapshot the book is compared against.
import fs from 'node:fs';
import { CLASS_DEFINITIONS } from '../../../src/classes/ClassDefinitions';
import { CLASS_CHANGES } from '../../../src/classes/ClassChange';
import { HAIRSTYLES, HAIR_COLORS, OUTFITS, GENDERS } from '../../../src/data/AppearanceCatalog';
import { STARTER_HAIRSTYLE_IDS, STARTER_HAIR_COLOR_IDS } from '../../../src/data/StarterCharacters';
import { STATUS_RULES } from '../../../src/status/StatTypes';
import { ASPD_RULES, aspdIntervalMs } from '../../../src/status/Aspd';
import { expToNextLevel, totalExpBetween } from '../../../src/progression/ExpCurve';
import { CLASS_LEVEL_CAPS, ADVANCED_CLASS_LEVEL_CAP } from '../../../src/progression/ClassLevelCaps';
import { MONSTER_EXP_REWARDS } from '../../../src/progression/MonsterExpRewards';
import { MONSTER_GOLD_REWARDS } from '../../../src/progression/MonsterGoldRewards';
import { COMBAT_RULES } from '../../../src/combat/CombatRules';
import { PLAYER_ATTACKS } from '../../../src/combat/PlayerAttacks';
import { RETALIATION } from '../../../src/combat/Retaliation';
import { TARGET_LOCK_RANGE } from '../../../src/combat/TouchTargeting';
import { SKILL_DEFINITIONS } from '../../../src/skills/SkillDefinitions';
import { skillTargetingTypes } from './extract-targeting';
import { PASSIVE_TREES, CLASS_CHANGE_PASSIVE_POINTS } from '../../../src/passives/PassiveTree';
import { ITEM_CATALOG } from '../../../src/items/ItemCatalog';
import { STARTING_EQUIPMENT } from '../../../src/items/StartingEquipment';
import { EQUIPMENT_SLOTS, INVENTORY_SLOT_COUNT } from '../../../src/inventory/InventorySlots';
import { MONSTER_DEFINITIONS, MONSTER_RESPAWN_DELAY_MS } from '../../../src/monsters/MonsterDefinition';
import { MONSTER_SPAWNS } from '../../../src/monsters/MonsterSpawns';
import { NPC_DEFINITIONS } from '../../../src/npcs/NpcDefinition';
import { PORTALS } from '../../../src/world/Portals';
import { ASHEN_CROSSROADS } from '../../../src/world/maps/AshenCrossroads';
import { DAWNKEEP } from '../../../src/world/maps/Dawnkeep';
import { MAP_REGISTRY } from '../../../src/world/loading/MapRegistry';
import { withSavedObjects } from '../../../src/world/maps/SavedMapObjects';
import { AUTO_RADIUS, AUTO_RECOVERY_PERCENT, RECOVERY_DEFAULTS } from '../../../src/autoplay/AutoPlaySettings';
import { BGM_FILES, CATEGORY_BGM, MAP_BGM, BGM_FADE_MS } from '../../../src/audio/BgmRules';
import { SFX_ASSETS, SFX_DISTANCE, MONSTER_SFX, BASIC_ATTACK_SFX, WEAPON_SKILL_SFX, CAST_SFX, NPC_FRAME_SFX } from '../../../src/audio/SfxRules';
import { DEFAULT_AUDIO_LEVELS } from '../../../src/settings/AudioLevels';
import { CAMERA_ZOOM } from '../../../src/render/CameraZoom';
import { MINIMAP_ZOOM } from '../../../src/ui/hud/MinimapZoom';
import { getDictionary } from '../../../src/i18n';
import { VANGUARD_CASTS, VANGUARD_CLIPS } from '../../../src/characters/combat/VanguardCombatArt';
import { VANGUARD_ASSETS } from '../../../src/assets/VanguardCharacters';
import { CHARACTER_SPRITE_MANIFEST } from '../../../src/assets/CharacterSpriteManifest';
import { PASSIVE_ICON_SHEET, PASSIVE_VANGUARD_ICON_SHEET } from '../../../src/ui/passiveTree/PassiveTreeLayout';
import { MONSTER_ART } from '../../../src/monsters/art/MonsterArt';
import environmentAssets from '../../../src/world/objects/environmentAssets.json';

const exp: { level: number; toNext: number; total: number }[] = [];
for (let l = 1; l < 50; l++) exp.push({ level: l, toNext: expToNextLevel(l), total: totalExpBetween(1, l + 1) });

const maps = [ASHEN_CROSSROADS, DAWNKEEP].map((m) => {
  const played = withSavedObjects(m);
  const counts: Record<string, number> = {};
  for (const o of played.objects) counts[o.type] = (counts[o.type] ?? 0) + 1;
  return { id: m.id, name: m.name, cols: m.cols, rows: m.rows, spawn: m.spawn, zones: (m as { zones?: unknown }).zones ?? [], objects: played.objects.length, structures: played.structures.length, objectTypes: counts, category: MAP_REGISTRY[m.id]?.category ?? null };
});

const spawnCounts: Record<string, Record<string, number>> = {};
for (const [map, pts] of Object.entries(MONSTER_SPAWNS)) {
  spawnCounts[map] = {};
  for (const p of pts) spawnCounts[map][p.monster] = (spawnCounts[map][p.monster] ?? 0) + 1;
}
const spawnRows: Record<string, { minRow: number; maxRow: number; minCol: number; maxCol: number }> = {};
for (const p of MONSTER_SPAWNS.ashen_crossroads ?? []) {
  const r = (spawnRows[p.monster] ??= { minRow: 999, maxRow: -1, minCol: 999, maxCol: -1 });
  r.minRow = Math.min(r.minRow, p.row); r.maxRow = Math.max(r.maxRow, p.row); r.minCol = Math.min(r.minCol, p.col); r.maxCol = Math.max(r.maxCol, p.col);
}

const out = {
  classes: CLASS_DEFINITIONS, classChanges: CLASS_CHANGES,
  appearance: { genders: GENDERS, hairstyles: HAIRSTYLES, hairColors: HAIR_COLORS, outfits: OUTFITS, starterHairstyles: STARTER_HAIRSTYLE_IDS, starterHairColors: STARTER_HAIR_COLOR_IDS },
  vanguardLooks: VANGUARD_ASSETS.variants.map((v: { gender: string; hairstyleId: string; hairColorId: string }) => `${v.gender}/${v.hairstyleId}/${v.hairColorId}`),
  status: STATUS_RULES, aspd: ASPD_RULES, aspdAt11: aspdIntervalMs(11),
  exp, caps: CLASS_LEVEL_CAPS, advancedCap: ADVANCED_CLASS_LEVEL_CAP, classChangePassivePoints: CLASS_CHANGE_PASSIVE_POINTS,
  combat: COMBAT_RULES, playerAttacks: PLAYER_ATTACKS, retaliation: RETALIATION, targetLockRange: TARGET_LOCK_RANGE,
  skills: SKILL_DEFINITIONS, skillTargeting: skillTargetingTypes(),
  passives: PASSIVE_TREES,
  items: [...ITEM_CATALOG.values()], startingEquipment: STARTING_EQUIPMENT, equipmentSlots: EQUIPMENT_SLOTS, inventorySlots: INVENTORY_SLOT_COUNT,
  monsters: MONSTER_DEFINITIONS, respawnMs: MONSTER_RESPAWN_DELAY_MS, monsterExp: MONSTER_EXP_REWARDS, monsterGold: MONSTER_GOLD_REWARDS, spawnCounts, spawnRows,
  npcs: Object.values(NPC_DEFINITIONS).map((n) => ({ id: n.id, name: n.name, mapId: n.mapId, tile: n.tile, facing: n.facing, url: n.art.url, meta: n.art.meta, idle: n.idle })),
  portals: PORTALS, maps,
  autoPlay: { radius: AUTO_RADIUS, recovery: AUTO_RECOVERY_PERCENT, defaults: RECOVERY_DEFAULTS },
  audio: { bgmFiles: BGM_FILES, mapBgm: MAP_BGM, categoryBgm: CATEGORY_BGM, fadeMs: BGM_FADE_MS, levels: DEFAULT_AUDIO_LEVELS, sfx: SFX_ASSETS, sfxDistance: SFX_DISTANCE, monsterSfx: MONSTER_SFX, basicSfx: BASIC_ATTACK_SFX, skillSfx: WEAPON_SKILL_SFX, castSfx: CAST_SFX, npcSfx: NPC_FRAME_SFX },
  camera: CAMERA_ZOOM, minimapZoom: MINIMAP_ZOOM,
  vanguardClips: VANGUARD_CLIPS, vanguardCasts: VANGUARD_CASTS, vanguardVfx: VANGUARD_ASSETS.vfx,
  art: { sprites: CHARACTER_SPRITE_MANIFEST, drifterIcons: PASSIVE_ICON_SHEET, vanguardIcons: PASSIVE_VANGUARD_ICON_SHEET, monsters: MONSTER_ART, environment: environmentAssets },
  i18n: { th: getDictionary('th'), en: getDictionary('en') },
};
fs.writeFileSync(process.argv[2] ?? 'gamedata.json', JSON.stringify(out, null, 1));
console.log('ok', Object.keys(out).length);
