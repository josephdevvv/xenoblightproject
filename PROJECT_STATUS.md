# Project Status

**Current milestone:** 01 — Playable prototype (character creation + first isometric map),
plus the loading & performance architecture groundwork and the Character Status foundation
**Status:** Complete. Type check, production build and in-browser tests pass.
**Last updated:** 2026-11-28

## Completed systems

| System | Notes |
| --- | --- |
| Project setup | Phaser 3.90, TypeScript (strict), Vite 5. `Phaser.AUTO` (WebGL, Canvas fallback). 960x480, FIT scaling, centered, pixel art / nearest filtering / no antialiasing. |
| Boot | Loads only essential assets (logo) and generates the core environment textures. |
| Loading & performance architecture | Persistent `SystemScene` hosting `GameServices`: `AssetLoadingManager` (on-demand, deduplicated, failure-safe), `ResourceCacheManager` (ref-counted texture ownership, grace-period GC), `MapLoadingManager` (PRELOAD -> PREPARE -> time-sliced BUILD -> TRANSITION -> CLEANUP), `PerformanceManager` (frame stats, budgets, distance priorities), `VisibilityCuller` (off-screen static objects hidden, off-screen smoke paused), `LoadingScreen`, optional debug overlay (F3 in dev, `?debug` in production). See PERFORMANCE_GUIDELINES.md. |
| Lazy character loading | Character sheets load when a scene needs them (creation: standing only; game: standing + walk); views hold cache references; failed art falls back to a mockup. |
| Multiplayer preparation | Interfaces only (`src/multiplayer/contracts.ts`): character snapshots, appearance loader, remote renderer, interest manager, nearby query; `CharacterRegistry` tracks live views. No networking. |
| Character data | `CharacterAppearance` (gender, hairstyle, hair colour, outfit IDs), `CharacterData` (+ `classId`), name validation, in-memory `CharacterStore`. New characters come only from `createCharacterData` + `StarterCharacters` (gender + hairstyle chosen; hair colour blonde / `none` for bald, outfit and class `drifter` enforced). `CharacterStore` holds the running session only; characters are identified by id, any number may share a name. `CharacterProfileStore` is kept as the checked profile shape for save files; its earlier browser records are never read or written by the game. |
| Appearance catalog | Data model: 2 genders, hairstyles per gender (design doc + Sprite Forge `bald`), 5 hair colours, outfits (basic, adventurer, drifter). Only the starter subset is selectable (`StarterCharacters`). |
| Character asset IDs | One sprite ID + expected file path per combination (120 total). |
| Production character art | Approved Xenoblight Sprite Forge exports only (`src/assets/SpriteForgeCharacters.ts`, files in `public/assets/characters/`): male bald, male mohawk (forge spike) blonde, female bald, female straight bangs blonde - each as Drifter and base (no outfit); static 4x2 (256x128) + walk 6x8 (384x512, 125 ms). Loaded on demand; one fixed canvas root (32, 57) for every static and walk frame (`CHARACTER_CANVAS_ROOT`; mockups keep the measured feet anchor from `SpriteMetrics`); size from the body master (`CharacterBodyMetrics`: one scale x0.982 per master for every hairstyle / outfit, static and walk - bald no longer renders ~12 % larger than haired, legs and feet match pixel for pixel). The earlier imported sheets were removed (see the note in CHARACTER_SPRITE_INVENTORY.md). |
| Mockup character sheets | Procedural generator kept only for appearances with no art at all (not reachable from character creation). Approved art is never replaced by a mockup: a missing approved sheet is logged with its exact path and shown as the missing texture. |
| Character rendering | `CharacterView` = one sprite per character; appearance change swaps the whole sheet. |
| Character animator | `CharacterAnimator`: while moving plays the 8-direction walk cycle (6 frames, 8 FPS, looping; keeps stride phase when turning); when movement stops it switches immediately to the static standing frame of the last facing. No idle animation. Approved art: one origin for both sheets (canvas root 32, 57), so standing <-> walking never hops; mockups: each sheet has its own measured feet origin. Only appearances with a walk sheet animate. |
| Main menu, save & load | `MainMenuScene` (first screen; leaving the game with Esc returns here; layout `ui/menu/MainMenuLayout`, pure): logo, New Game (character creation), Load Game, Settings (language only, Back). **Save file** (`src/save/SaveFile`, pure): one versioned JSON document (`xenoblight-save`, version 1, migrations per version, checksum against damage) with the character's records - profile, status, passives, quests, inventory + equipment instances + grants - plus the SAVE POINT: map and position at the moment of saving (`savedLocation`, key `location` in the file; `save/SavedLocation`). It exists only in the file and is used only when loading it; death and respawn never read or change it. Reading: data only, size limit, checksum, newer versions refused, each record through the game's own repair rules; name, class and sprite must be ones this build supports. **MANUAL SAVE ONLY:** progress lives in memory while playing and in exported files; no gameplay code reads or writes browser storage (checked by a test; only the language setting is stored). Closing, reloading or leaving discards what was not exported; earlier browser records stay where they are and are never read. **Restore** (`SaveService`): `CharacterStatusService.restore` on a new character object; derived stats and bonuses are rebuilt. New Game always makes a fresh character (`startNew`), whatever the name. A running session is only replaced after a confirmation (`ChoiceDialog`: New Game, Load Game), and Esc asks before leaving the game. In game: Settings > Save Game downloads `xenoblight_save.json` (`save/fileIO`: normal download, native file picker). Character creation has a Back button. Not in the file (not persistent in the game): current HP, combat and other running state. A position one cannot stand at falls back to the map's start. |
| Character creation screen | Gender (Male / Female), hairstyle (Bald + Mohawk for male, Bald + Straight Bangs for female, two buttons), Drifter outfit preview (not selectable), name, live preview (rotate 8 directions, shows sprite ID). No hair-colour or outfit selector. Pre-filled with the last played character. |
| Name validation | Trimmed, 3-16 characters, letters (any script incl. Thai) / digits / single spaces. Inline error message. |
| Isometric map | **Ashen Crossroads, expanded into a ruined medieval city**: 30 x 120 diamond tiles (64x32), world 5120 x 2728 px (was 30 x 30 / 2240 x 1288). The original map is kept tile for tile as Zone 1 (rows 90-119, spawn 14,118); 90 new rows (3x its length) extend it towards the screen's upper-right (the -row axis): Zone 2 broken medieval street behind a destroyed city gate (rows 62-89), Zone 3 central ruin plaza with a toppled monument (42-61), Zone 4 collapsed housing district + pilgrim avenue (21-41), Zone 5 (0-20): the outer **city wall** across the far edge (rows 0-1: towers, curtain walls with breaches, a gatehouse with a CLOSED wooden gate at cols 12-17, rows 0-2) reached by a straight approach road with statues and braziers; the ruined chapel and its bell tower west of the road, the collapsed sacristy and the graveyard east of it. Data: `src/world/maps/AshenCrossroads.ts`; pure model `MapLayout` (ground, blocked tiles, props, wall boxes - shared by the game and the navigation tests). Ground: earth, cobbles, broken cobbles, plaza flagstones, stone / wood / rubble floors, vents; flat ground details (moss, weeds, pebbles, debris, roof-tile shards, cracks, chapel steps) placed by hand or seeded scatter. 26 prop types (`MapObjectCatalog`: blocking vs decorative, multi-tile footprints up to 3x3). |
| Collision + bounds | Blocked tiles from props (every footprint tile); thin wall boxes from structures and free-standing wall runs (open arches never block); map edges are walls; axis-separated sliding, flush contact. Wall boxes are bucketed (4x4-tile grid) so collision stays cheap on the larger map. |
| Walk-in structures | Built from thin edge walls + corner posts (+ smoking chimneys), floors, rubble decals and interior props. **Type A (enterable)**: `ruined_house` (original, 3x3), `stone_house` / `stone_house_b` (4x3, doorway towards the road), `stone_hall` (5x4, two rooms, fireplace, broken stair), `timber_house` (4x4), `courtyard` (5x5 walled yard), `chapel` (7x12: Gothic walls with lancet windows, open arched doorway + side door, columns, altar; collapsed corner blocked). **Type B (non-enterable)**: `collapsed_house` (3x3 stone), `collapsed_hall` (4x3 timber) - closed walls, interior completely filled with rubble props. Free-standing wall runs (city wall, plaza walls, cloister arcade, graveyard wall). Characters' depth is corrected per frame against nearby wall pieces and large props (monument, bell tower, carts); tall pieces that hide the player fade out. 18 buildings on the map. |
| Player movement | Desktop has two control schemes (see "Desktop control schemes" at the end). **Mouse + Keyboard:** left mouse click only - a click on the ground walks there along the found path (3.6 tiles/s, 8 facings, idle/walk state); clicks on monsters / NPCs target / talk as before; no keyboard movement. **Keyboard Only:** W A S D walk in screen directions through `PlayerController.steer()` (the mobile joystick's path; same speed, collision and locks). `PlayerController` itself reads no keys. |
| Camera | `StableCameraFollow`: smooth frame-rate independent follow (lerp 0.12 per 60 fps frame, view 24 px above the feet), clamped to world bounds; exact scroll kept, camera drawn at whole pixels, the player drawn at a camera-stable whole pixel - no 1 px back-and-forth while walking. Zoom 1. |
| Atmosphere | Dithered fog (low + high layers), drifting cloud shadows, smoke from vents and braziers, subtle purple glow on shrine/braziers, vignette. |
| Game logo & app icons | Transparent logo (`public/icons/XENOBLIGHT_512x512.png`) in the creation-screen header, smoothly pre-scaled at runtime. Browser favicon `XENOBLIGHT_App.ico` (16-256 px), `apple-touch-icon` (256 px PNG) and `manifest.webmanifest` (128/256/512 px). |
| Monster system | `src/monsters/`: `MonsterDefinition` (data: id, display name, art id, footprint, wander), `MonsterEntity` (animated sprite on its ground root + name label 3 px under the root), `MonsterAnimator` (idle / walk loops by facing from movement; one-shot attack whose hit frame (4) is reported to combat, hit reaction with a red multiply tint on frames 1-2, death played once and held - API ready for the future combat system), `art/MonsterArt` (sheets, measured anchors, timing), `MonsterSpawner` (validates bounds, blocked tiles, buildings, walls, distance from player spawn in world px, overlaps; reports and skips invalid points), `MonsterSpawns` (deterministic per-map spawn table). Monsters (delivered art, `art-source/monsters/`, imported by `tools/import-monster-packs.mjs`, 4 facings SE / SW / NE / NW, native 1:1 pixels): **Void Mite** (48x32 frames: idle 1, walk 6 @8 fps, stomp 6 @10 fps + stomp impact VFX, hit 4, death 6 in 64x48 cells) - 20 in Zone 1 (was 10), gameplay data unchanged; **Mutant Wolf** (60x42: idle 1, light-run walk 6 @10 fps, pounce bite 6 @12 fps + 32x32 bite VFX, hit 4, death 5) - 4 in the ruined city. Developer preview of every animation in all facings: `?monsters` (dev, or production with `?debug`). Idle **wandering** (`WanderBehavior`): walks to random reachable points within 3 tiles of its spawn at 0.9 tiles/s, pauses 0.9-2.8 s, uses the same tile collision as the player, never enters buildings or overlaps other monsters, gives up on destinations it stops approaching (0.6 s), skipped when in the "dormant" distance band. No AI decisions, chasing, combat, HP, or collision with the player. **Dark Avian** (`dark_avian`, อีแร้งทมิฬ, flying, Zone 3 only): pack `art-source/monsters/dark_avian` (one PNG per frame; `tools/import-monster-packs.mjs` layout `frames`, pixels unchanged): idle 1, flight 4 (= walk, 8 fps), attack 6 at 64x64 (the pack's "Attack + Mouth VFX": the same body as its plain attack plus the mouth effect from frame 4, the hit frame), hit 4, death 6 (falls towards the ground), impact VFX 3 x 32x32 drawn on the target; 88 single stray pixels in the delivered art are listed in the generated QA notes, not changed. **Flying** (`MonsterDefinition.flight`: 32 px, bob +-2 px over 1.6 s): the delivered 32x64 frames already leave the lower half empty, so the root is the body line (row 31) and the sprite is lifted 32 px in code - no doubled offset; movement, collision, depth, the target ring (`CombatSystem.updateMarker` now uses the ground point) and the name label stay on the ground, with a small shadow there; picking and the on-hit VFX follow the visible body. Stats from the Mutant Wolf: HP 45 x1.7 = 77, ATK 23 x1.7 = 39; Lv 5, DEF 3, HIT 200, FLEE 95, 2.2 s attacks, reach 1.2, chase 2.6, leash 10. EXP 54 (proposal: 32 x1.7). **Mutant Boar** (`mutant_boar`, ground, Zone 4 only): pack `art-source/monsters/mutant_boar` ("Mutant_Boar_Complete_4Dir_Pack" as delivered; importer layout `directionFirst`: <direction>/<action>/sprite_sheet.png, pixels and alpha unchanged, no regeneration): idle 1, walk 6, attack = the 8-frame Stomp, hit 4, death 6 (holds its last pose), all 64x64; every action anchored on the pack's own ground_y per facing (walk stands 3 px lower in its cell than idle - `groundFromMetadata`); the shared 4-frame ground-spike VFX copied into every facing row, drawn on the target like every monster's impact. The Mutant Wolf's rules: playback rates / loops / red hit frames, footprint 0.35, wandering, DEF 2, FLEE 85, 1.9 s attacks, reach 1.1, chase 2.4, leash 9. **Damage on Stomp frame 6** (1-based; `MUTANT_BOAR_IMPACT_FRAME` - the one exception to the global frame-4 rule). Lv 7, HP 100, ATK 42, HIT 150, EXP 60, 7 Gold, 5 s respawn. Auto Combat: listed and ticked for new characters; older saves get it ticked once (`AutoPlaySettings.knownMonsters`), an untick then sticks. |
| NPCs (placement only) | `src/npcs/`: `NpcDefinition` (data: stable id for future quests / dialogue, name, map, tile, facing, sheet, idle timing), `NpcEntity` (sprite on the tile centre with one fixed ground anchor for every frame, depth like characters, shared name label under the feet), `IdleCycle` (pure, update-driven - no timers). City guard **Mateus** `city_guard_01` at block (14, 105) on Ashen Crossroads, facing SW: sheet `MateusIdleAnimation.png` (delivered art, byte-for-byte copy; 256x256, 4x4 of 64x64, frames 1-13 used, 14-16 empty), imported by `tools/import-npc-sheets.mjs` (measures the ground anchor 36, 55 and refuses frames on a different feet row). Idle: frame 1 for 15 s, frames 2-13 once at 150 ms, back to frame 1, repeat (16.8 s cycle). Gate guards **Jack** `city_guard_jack` at block (13, 3) (`DoorGuard01IdleAnimation.png`, anchor 31, 57) and **Sonny** `city_guard_sonny` at block (16, 3) (`DoorGuard02IdleAnimation.png`, anchor 32, 57), either side of the closed city gate, facing SW: same 4x4 / 64x64 layout (frames 1-13), same idle routine and name label as Mateus, native 1:1 scale. NPCs do not block movement (characters never collide); their tiles are kept free of monster spawns. Talking to Mateus: see "Tutorial Quest 01"; the other NPCs have no interaction, quests, rewards or combat. **All NPCs are drawn x1.10** (`NPC_DISPLAY_SCALE`, nearest neighbour, about the ground anchor; sheets unchanged; markers / click areas follow; players and monsters unscaled). **Roland** (`roland_01`): his supplied 5 x 5 sheet (frame 1 standing, frames 2-25 played once, same timing as the guards; `tools/import-npc-sheets.mjs`). He stands INSIDE the abandoned stone house of Zone 2 at (8, 77) (walk-in building: footprint cols 8-11, rows 76-78, doorway on the street side at (12, 77)); the player walks in through the doorway to talk to him, and the dotted path ends inside beside him. |
| Hand-made Zone 5 art | City wall segments, towers, gatehouse and bell tower are sprites assembled by `tools/compose-city-wall.mjs` from a PixelLab isometric building kit (palette-locked, same 32 px logical tile); the wooden gate doors were painted by PixelLab into the gatehouse (style-matched inpainting); the gate's stone arch and the belfry openings / bell are drawn by the tool. Sources and the generation log: `art-source/pixellab/README.md`. Loaded as map assets (`HandmadeArt`), procedural mockups remain as fallbacks. The closed gate and the wall block their whole footprint; a test checks every sprite's edges line up with its footprint. |
| Combat (early game) | `src/combat/`: `CombatRules` (pure, all numbers in one place: player stats from the existing derived stats - melee ATK, DEF, HIT, FLEE, crit; damage = ATK - DEF (min 1), hit % = 75 + HIT - FLEE clamped 5-95, crits never miss (x critDamage %), attack interval 20 x (81 - ASPD) ms (see Character Status); EXP: see "EXP progression"), `CombatSystem` (target + auto-attack loop, damage for both sides, EXP / level up, player HP with out-of-combat regeneration, defeat hands over to the death flow below), `DamageNumbers`. **Mouse**: left click on ground = walk there (`world/navigation/Pathfinder`: A* on the tile grid with the real footprint collision, string-pulled; a blocked goal ends at the nearest reachable tile); left click on a monster = target, approach (re-planned as it moves) and attack at the attack interval until it dies; clicking elsewhere or WASD cancels; clicks on the HUD / windows never reach the world. **Monsters** retaliate when attacked (chase within a leash, attack on the clip's hit frame 4 - damage and VFX land together -, walk home and heal when the player is gone or out of the leash), die (death clip, fade), respawn at their spawn point **5 s after their death** (one shared rule `MONSTER_RESPAWN_DELAY_MS`; the timer runs during the death clip and fade; a monster waits while the player stands on its spawn point). Ashen Crossroads (`MONSTER_SPAWNS`, checked by `tests/monsterSpawns.test.ts`): **20 Void Mites in Zone 1** (rows 90-119), **20 Mutant Wolves in Zone 2** (rows 62-89, inside the city wall) and **20 Dark Avians in Zone 3** (rows 42-61; the paved plaza may be used, its streets and exits not) and **20 Mutant Boars in Zone 4** (rows 21-41, housing district + pilgrim avenue; the dense district lets a boar stand right beside sealed Type B rubble, while enterable houses keep their 1-tile ring) - 80 fixed slots, each respawning; every point walkable, off roads, clear of buildings and doorways, 1 tile in from the map edge, >= 4 tiles apart and >= 8 tiles (straight and walking) from the player spawn and every NPC. Balance (`MonsterDefinition.combat`): **Void Mite** Lv1, HP 24, ATK 15, HIT 120, DEF 1, 2.6 s attacks, 20 EXP - a level-1 Drifter needs exactly 4 normal hits; it bites for 14 at 92 %; **Mutant Wolf** Lv3, HP 45, ATK 23, HIT 200, DEF 2, 1.9 s attacks, faster chase, 32 EXP - 9 normal hits; bites for 22 at the 95 % cap. Attack VFX: see "Combat animations & attack VFX". Player combat clips: see "Combat animations & attack VFX". |
| Combat animations & attack VFX | **Player combat sheets** from the Sprite Forge export (`public/assets/characters/male/spike_blonde/drifter/combat/`, metadata JSON read as-is by `characters/combat/PlayerCombatArt`): combat_idle (6 @150 ms, loop), dagger_thrust (8 @100 ms, once), self_heal_cast (8 @100 ms, played by the Heal skill), hit_reaction (6 @100 ms); rows SE / SW / NE / NW; same canvas root (32, 57) and body scale as the static / walk art (test: every frame's feet on row 56). Only the Mohawk Blonde Drifter has combat art - other appearances keep the static visuals with the same combat timing. `PlayerCombatAnimator` (the `PlayerController.actions` hook): combat stance while in combat (target, or attack / hit in the last 4 s), thrust on every swing, hit reaction unless mid-attack, walking hands the sprite back (`CharacterAnimator.setHeld`). **Global hit frame 4** (`combat/AttackTiming`, 1-based; index 3) for every player and monster attack: monsters report frame 4 from their clip (was 5); a player swing schedules its hit on the combat clock at the start of frame 4 from the animation timing (300 ms) - playback never decides damage; the existing rules then decide (target dead meanwhile: nothing; out of reach: MISS). Attacks (`combat/PlayerAttacks`): Basic = dagger_thrust x1 ATK, impact 1.0; **Power Thrust** (`drifter_lv1`, learned from its scroll, used from the hotbar only; replaces the next swing on the target; no SP cost, no cooldown) = dagger_thrust x2 ATK (200 %), impact 1.5. **Target-based VFX** (`combat/vfx`): only a hit spawns VFX, ON the target's body - centre of the visible pixels of its CURRENT frame (`HitAnchor`, cached per frame; origin, scale, flip, sprite size), following the target while it plays. Player hits: shared grayscale `impact` (public/assets/vfx/player/combat, 4 frames 60/60/70/80 ms, centred); monster hits: that monster's own VFX (its facing row) on the player. Old attacker-relative offsets / nudges / depth offsets removed from runtime (kept as import data). **Attack VFX layer** `AttackVfxLayer` at `DEPTH.AttackVfx` (140000): above every world object and character, below fog, name plates and UI; one-shot, pooled sprites (no leaks). The thrust VFX is still pending (no placeholder). **Texture lifecycle**: GameScene owns the player's art (standing, walk, combat sheets, impact VFX; cache owner `player-art`) from before loading until shutdown, so the cleanup that runs during map entry never takes it; unowned art is still evicted after the grace period, together with its animations, and an animation whose frames are not the loaded texture's is rebuilt (`PlayerCombatAssets`, `tests/combatLifecycle.test.ts`). **Drifter skill VFX - red stab (2026-11-27):** the approved Sprite Forge VFX `vfx_drifter_red_stab` r1 (approved/vfx/drifter_red_stab: 4 x 64x64 per facing, rows SE SW NE NW, SW / NW exact mirrors, DB32 red, binary alpha) copied unchanged into `public/assets/vfx/player/skills/drifter_red_stab/` (sheet + metadata; sha256 checked against the forge manifest - the forge's game-export script only handles the grey single-row impact). `characters/combat/SkillVfxArt` (pure) reads it: only the Drifter attack skill (`drifter_lv1` Power Thrust) has it, basic attacks never; the forge attach rule (VFX frame top-left = character frame top-left + per-gender, per-facing offset) becomes the sprite origin on the character's ground root at the character sprite's scale; its peak F2 is timed on the swing's hit frame (the game's frame 4, 300 ms; F1 starts one VFX frame earlier) at the swing's ASPD speed. `combat/vfx/SkillVfxLayer`: one pooled sprite per effect at `DEPTH.AttackVfx` (above every character), following the player, played once, no input / body; CombatSystem schedules it with the swing on the combat clock (`pendingVfx`); an interrupted swing (walk / target cleared), death and respawn drop it; scene shutdown disposes it; the sheet and its 4 animations load and are held with the player's combat art (rebuilt if evicted). The grey impact on the target is unchanged. Checked in the game: NW / SE swings, VFX F2 on thrust frame 4, layering, basic attack without it, cancel, death, respawn and scene restart. **Healing VFX - heal_green (2026-11-27):** the approved Sprite Forge VFX `vfx_heal_green` r1 (approved/vfx/heal_green: 8 frames of 64 x 80, 100 ms each, one set for every direction / gender / hairstyle / outfit / class, two layers) copied unchanged into `public/assets/vfx/shared/heal_green/` (behind sheet, front sheet, metadata; sha256 checked against the forge manifest; the combined reference sheet is preview-only and not used). `combat/vfx/HealVfxArt` (pure) reads the metadata: feet anchor (32, 72) on the character's feet (31, 57 of the shared 64 x 64 canvas), scale 1, and the timing rule - with a cast clip the peak F4 shows on the clip's own cast frame (`events.castFrame` 5 of self_heal_cast: the aura starts 100 ms in), without one it starts at the heal event. `combat/vfx/HealVfxLayer` is the one handler for every HP healing skill: `play(target, delayMs)` / `playAll(targets)` on whoever was HEALED (not the caster) - two pooled sprites per effect, `behind` just under the character's depth and `front` just over it (never the character's sheet; depth-sorted with the world), following the character every frame, played once then pooled; a target that dies or disappears ends it; a second heal on one character restarts it; no input / body; disposed with the scene. **Trigger:** only `GameScene.castSelfSkill` (hotkey, touch slot and Auto Combat share it), after SP / cooldown and only when `healPlayer` really restored HP - potions and consumables (`useItem`), passive regeneration, level-up and the respawn never call it. Heal amount, cast clip, SP cost and cooldown unchanged. The two sheets load and are held with the shared player VFX. Checked in the game: PC (male Mohawk) and mobile 740x360 at 120 % (female Straight Bangs, real tap on the skill slot): aura F1 on cast frame 2, peak F4 on cast frame 5, layers around the character, follows a move, 40 > 70 HP / SP -15 / cooldown as before; nothing on a potion heal or at full HP; ends on death. |
| EXP progression | `src/progression/` (editable data + pure logic, unit-tested). `ExpCurve`: Level 1-9 table 80 / 110 / 140 / 180 / 220 / 260 / 310 / 1,000 / 1,500 = 3,800 EXP to Level 10 (the FIRST MAP target, not a cap - max level stays 99); Lv.10-49 (Class 1, cap Lv.50): `CLASS_1_EXP_CURVE` 1,978 + 634 x (level - 10) = 573,640 EXP from Lv.10 to 50; Lv.50+ keeps the previous curve 25 x L^1.5 until one is designed. `MonsterExpRewards`: Void Mite 20, Mutant Wolf 32 (initial values; separate from combat stats). `QuestExpBudget`: 900 EXP for Tutorial Quests; allocated 100 (`tutorial_02_rusty_dagger`) + 200 (`tutorial_03_void_mite_hunt`) + 150 (`tutorial_05_mutant_wolf_hunt`) + 150 (`tutorial_06_dark_avian_hunt`) = 600, 300 unassigned (the potion training and the scroll tutorial pay nothing) (never paid by itself); allocations are validated against the budget, monster EXP is separate. Paid by `QuestRewards` through `gainExp`, with the usual +EXP / LEVEL n! feedback (`CombatSystem.showExpGain`). `LevelProgression`: integer EXP, excess carries, several level-ups per reward, invalid values cleaned; `KillRewardLedger` pays each monster life once. Level-ups keep the existing rewards (3 stat points / level, passive points to Level 10, full heal). Saves unchanged (level + EXP); a save from the old curve that already holds a level's worth of EXP levels up on load. HUD shows Lv and EXP % (`levelProgress`). Reference plan (not verified by play tests): 20 mites + 25 wolves = 1,200 + quests 900 = 2,100 EXP, ~15-20 min to Level 10. |
| Tutorial Quest 01 - Find Mateus | `src/quests/`, `src/dialogue/`, `ui/dialogue/DialogueWindow`, `npcs/NpcInteraction`, `world/navigation/PathTrail` + `ui/world/PathTrailView`. Quest `tutorial_01_find_mateus`, states NOT_STARTED > FIND_MATEUS > TALKING_TO_MATEUS > DIALOGUE_COMPLETED > PASSIVE_TUTORIAL_STARTED (pure rules; each step only from the one before). Starts by itself for NEW characters on entering the map; characters from before the quest are left as they were. HUD tracker (name + objective) and a **dotted path on the ground** to Mateus: small light-grey 2:1 dots every 0.5 tile along a route from the game's pathfinder (walkable ground only, every dot checked), above the ground tiles and below every character, from just ahead of the player to a free spot 0.7 tile beside Mateus. Dots are placed from the END of the route, so they stay put while the player follows it; a new route is planned only when the player strays 0.6 tile, something comes between, or now and then while walking (at most 5 times a second, ~0.4 ms nearby, ~7 ms across the whole map); changed dots slide over free ground or cross-fade. It stays beside Mateus until Dialogue 3 is done. Left click on Mateus: normal click-to-move pathfinding until 1.5 tiles away, then the dialogue (WASD / another click cancels the approach). Dialogue: the author's three Thai lines exactly, with English translations (all NPC dialogue: `dialogues.<id>.l<n>` in `i18n/th.ts` / `en.ts`, `src/dialogue/Dialogues` lists the keys per step; the open line follows a language change), one at a time, broken between Thai words; a left click anywhere inside the window (text, empty space or the blinking arrow at the bottom right) = exactly one step (press and release inside); clicks outside do nothing, and neither does the click that opened it. While it is open: no movement, combat, skills, windows or Esc; monsters see no player (as while defeated) and walk home. After line 3: window closes, quest completed (event once, saved first), dotted path and objective gone, and the EXISTING Passive Tree tutorial starts (`PassiveTreeWindow.tutorialEnabled`; its steps are unchanged, the tree itself always opens). Kept in save files; a conversation that was cut off starts over. No EXP reward is decided: `QuestService.onCompleted` + `claimReward()` (once per character, saved) are ready for `CharacterStatusService.gainExp`; `TUTORIAL_QUEST_EXP_BUDGET.allocations` is untouched. |
| Tutorial Quest 02 - Rusty Dagger | `src/quests/TutorialQuest02` (pure) + `QuestService.advance02 / sync02`. Quest `tutorial_02_rusty_dagger`: NOT_STARTED > FIND_MATEUS > MATEUS_DIALOGUE > DAGGER_GRANTED > EQUIPMENT_TUTORIAL > COMPLETED (dagger worn) > TURN_IN_DIALOGUE > REWARDED > STATUS_TUTORIAL > TURNED_IN. Starts by itself when Tutorial Quest 01 is over and the Passive Tree's first node is unlocked (also for saves that were already there; characters from before Quest 01 are left alone). Same dotted path, click and dialogue as Quest 01; three lines (`mateus_rusty_dagger`, the exact Thai text + English). Clicking on from line 2 gives `weapon_rusty_dagger` x1 (`DialogueWindow` hook `beforeStep`), then line 3 shows; closing line 3 removes the path and starts the equipment tutorial. **Reward exactly once:** the grant id `quest:tutorial_02_rusty_dagger` is part of the same state as the item (session and save file), and a lost quest log never gives a second one. If the bag is full: nothing is given, a notice says so, the conversation ends and Mateus can be asked again. Conversation cut off before the dagger = starts over; after it = equipment tutorial. Equipment tutorial (spotlight): Inventory button > dagger in the bag > EQUIP button, derived every frame from what is open / selected / worn (`equipmentTutorialStep`), so reload, Esc, death and other windows are safe; completes only when the dagger is worn. **Turn-in:** dotted path back, click Mateus, 3 lines (`mateus_rusty_dagger_turn_in`); clicking on from line 1 pays 100 EXP once (`QuestRewards.quest02`: the grantExp step is taken first, then paid - repeated clicks, a second talk or a loaded save never pay again; a new character reaches Level 2 with 20 EXP); closing line 3 starts the **Status tutorial** (spotlight: Status button > the six main stats, any one > CONFIRM, `statusTutorialStep`; T works while it runs). It ends when a stat point was really spent after it began (`statPointsSpentAtStart` in the save), never on a click; a character with no point to spend skips it (no free points). Saves from before the turn-in (state COMPLETED) can turn in normally; a cut-off turn-in starts over before the EXP, continues after it; a lost quest log with the dagger given counts as TURNED_IN. |
| Tutorial Quest 03 - Void Mite Hunt | `src/quests/TutorialQuest03` (pure). Quest `tutorial_03_void_mite_hunt`: NOT_STARTED > OFFERED (Quest 02 turned in) > ACCEPT_DIALOGUE > HUNTING > READY_TO_TURN_IN (5/5) > TURN_IN_DIALOGUE > COMPLETED. Accept: dotted path, click Mateus, 4 lines (`mateus_void_mite_hunt`); line 1 shows the approved Void Mite idle frame x3 (nearest neighbour) centred above the dialogue window (`DialogueWindow` hook `picture`). Then the tracker counts `Defeat Void Mites (n/5)`: `QuestService.recordKill` from `CombatSystem.onKill` after the existing kill credit (`KillRewardLedger`: once per monster life), Void Mites only, only while HUNTING, capped at 5; monster EXP is paid as before. At 5/5: green check mark and the dotted path back; 2 lines (`mateus_void_mite_hunt_done`), its ending has 3 lines (line 2 sends the player to Roland); closing line 3 first gives Red Healing Potion x20 (grant id `quest:tutorial_03_void_mite_hunt`, item notice), then 200 EXP and completes the quest (`QuestRewards.quest03`). With a full bag nothing is given, no EXP is paid, the quest stays ready and a notice says so. A save whose hunt was turned in before it gave potions receives them once on entering the map. Kill count and state are in the save file; cut-off conversations start over. |
| Tutorial Quest 04 - Potion Training (Roland) | `src/quests/TutorialQuest04` (pure). Quest `tutorial_04_potion_training`: NOT_STARTED > OFFERED (Void Mite hunt turned in: yellow !, dotted path to Roland) > INTRO_DIALOGUE (2 lines) > POTION_TUTORIAL > HOTKEY_ASSIGNED > FINAL_DIALOGUE (dialogues 6-9, the Mutant Wolf idle frame x2 above the window on line 8) > COMPLETED (starts Quest 05). POTION_TUTORIAL steps come from what is open / selected (`potionTutorialStep`): spotlight on the Inventory button > the potion (Roland's line 3) > the item panel (line 4: USE is only explained - every use is refused while this quest is in POTION_TUTORIAL, nothing is consumed; clicking the line records `useExplained`) > ASSIGN HOTKEY (line 5): the click puts the potion on Q (no slot window), the Inventory closes, the Q slot is pointed at for 1.1 s (`ยาแดงอยู่ที่ปุ่ม Q แล้ว`), then the last part opens by itself (`QuestService.hotkeyAssigned`). Roland's line 5 says the potion goes on Q (updated on request; it named keys 1-8 before). Roland's guide lines are non-modal dialogue at the top of the screen (`DialogueWindow` hooks `modal: false`, `position: 'top'`); combat is held while one is open. No EXP, no items. |
| Tutorial Quest 05 - Mutant Wolf Hunt (Roland) | `src/quests/TutorialQuest05` (pure). Quest `tutorial_05_mutant_wolf_hunt`: NOT_STARTED > HUNTING > READY_TO_TURN_IN (5/5) > TURN_IN_DIALOGUE > COMPLETED. Kills: `QuestService.recordKill` after the existing kill credit, Mutant Wolves only, only while HUNTING, capped at 5 (`กำจัด Mutant Wolf (n/5)` / `Defeat Mutant Wolves (n/5)`); monster EXP unchanged. At 5/5 green check mark and the path back; 2 lines, closing line 2 pays 150 EXP once (`QuestRewards.quest05`); its completion offers Quest 06 at once (Roland: yellow !). |
| Tutorial Quest 06 - Dark Avian Hunt (Roland) | `src/quests/TutorialQuest06` (pure). Quest `tutorial_06_dark_avian_hunt`: NOT_STARTED > OFFERED (Mutant Wolf hunt turned in: yellow !, dotted path, `ไปพบ Roland`) > INTRO_DIALOGUE (`roland_avian_intro`, 10 lines; line 9 shows the Dark Avian: the top half of its first idle frame, added to the loaded sheet as frame `dialogue_preview`, x3) > SCROLL_TUTORIAL (clicking through line 10 gives Power Thrust Skill Scroll x1, grant id `quest:tutorial_06_dark_avian_hunt`; full bag: notice, nothing given, Roland can be asked again) > SKILL_ASSIGNED > FINAL_DIALOGUE (line 14, `roland_avian_go`) > HUNTING > READY_TO_TURN_IN (10/10) > COMPLETED. Scroll tutorial (GameUIScene; steps from what is really open / selected / learned, `scrollTutorialStep`): spotlight on the Inventory button > the scroll > USE (line 11) > the Skill button (line 12; the Inventory closes once the skill is learned) > Power Thrust > ASSIGN HOTKEY > the slot grid (line 13); Power Thrust put on a slot (`QuestService.skillAssigned`, only once learned) closes the Skill window and opens line 14, whose end starts the hunt (gray arrow, no path). Guide lines 11-13 are non-modal at the top (as in Quest 04); `GameUIScene.isDialogueOpen` now means a MODAL conversation, so the HUD buttons work while a guide line is shown. Kills: Dark Avians only, only while HUNTING, capped at 10 (`กำจัด Dark Avian (n/10)` / `Defeat Dark Avians (n/10)`); monster EXP unchanged. At 10/10: green check mark and the dotted path back; talking to Roland pays 150 EXP once with NO new dialogue (`QuestRewards.quest06`), then no marker, path or tracker. The Heal scroll is not given by any quest. Saves: a cut-off intro starts over (or resumes the tutorial when the scroll was already given), line 14 is asked again, kills clamped; a save in SCROLL_TUTORIAL without the skill gets the scroll once on entering the map. |
| Consumables & hotbar | Item category `consumable` (`equipmentSlot: null`, `use: { restoreHp }`; never worn). `consumable_red_healing_potion` (ยาแดงฟื้นฟู / Red Healing Potion): stackable, HP +50, icon = the supplied 16x16 PNG unchanged (`public/assets/items/consumables`). Use (`GameScene.useItem`): checked first by `ConsumableUse.useProblem` (alive, not blocked by a tutorial step, one in the bag, HP not full), then ONE is taken out (`InventoryService.consumeOne`) and HP restored, never above max HP (`CombatSystem.healPlayer`); no cooldown. Inventory item panel: consumables get USE + ASSIGN HOTKEY (equipment keeps EQUIP / UNEQUIP). **Hotbar** (`src/hotbar`, pure + `HotbarService`): exactly 8 slots of references `{ type: 'item', itemId }` / `{ type: 'skill', skillId }` (quantity read from the bag; an item sits on one slot - assigning again moves it), saved in the save file (`hotbar`, optional when reading; invalid entries dropped and reported). HUD: 8 slots drawn above the EXP bar in the pack's slot size and colours, centred, numbered 1-8, icon + quantity (`ui/hud/HotbarLayout`; the pack's 10-slot art layer is hidden). Keys: top-row Digit1-Digit8 only (`KeyboardEvent.code`; numpad ignored, held keys do not repeat), also a click on a slot; not while typing, in a conversation, a spotlight or a window. **Potion slots Q / E** (`hotbar/PotionSlots`, pure; `HotbarService.potions` / `assignPotion`): two slots between slot 8 and the Auto Play button (same size, key cap, icon, quantity; the whole row is centred). Q = HP potion, E = SP potion (**E since 2026-11-28, was W** - W walks in Keyboard Only). Q / E keys (KeyboardEvent.code, not while typing / in a window / spotlight / conversation) and clicks use them by the normal USE rules (nothing at full HP); an empty slot does nothing. The Inventory's ASSIGN HOTKEY puts an HP potion straight on Q (an SP potion on E), replacing, nothing used, no slot window; other consumables still choose 1-8. Saved as `potionSlots`; files from before move their potion from 1-8 onto Q (references only - stacks, counts and instance ids unchanged). Two potions never land together: after one is used another waits 300 ms (Q, USE or Auto Play). Assignment window: 2 rows x 4 (`ui/hotbar/HotbarAssignWindow`), for items and skills alike (`open(entry, name, hotbar)`; icons from `ui/hotbar/hotbarIcons`: items 16 px, skills the passive icon sheet frame). Items and skills share the 8 slots; a learned skill sits on one slot; a skill that is not learned cannot be assigned (`HotbarService.assign`) and is shown dimmed if a file holds one. No direct skill keys (key 1 is just hotbar slot 1). |
| Skill scrolls & skills | Item category `skill_scroll` (`teaches: SkillId`): `scroll_power_thrust` (คัมภีร์ทิ่มสุดแรง / Power Thrust Skill Scroll) and `scroll_heal` (คัมภีร์ฟื้นฟู / Healing Skill Scroll), stackable, each with its own 32x32 icon (`scroll_power_thrust_32x32.png` red seal and blade - offensive; `scroll_heal_32x32.png` green seal and cross - restorative); not given on character creation. Item panel: USE only. USE (`GameScene.useScroll`, rules in `ConsumableUse.scrollProblem`: alive, no modal conversation, one in the bag, skill not known): exactly one is consumed and the skill is learned for good (`skills/SkillService.learn`, notice `เรียนรู้สกิล ... แล้ว`); an already learned skill uses nothing (`เรียนสกิลนี้ไปแล้ว`). Registry `skills/SkillDefinitions`: **Power Thrust** `drifter_lv1` (single target, 200 % ATK through the existing `PLAYER_ATTACKS.drifter_lv1`: dagger_thrust, impact VFX, global hit frame; no cooldown). **Target-select mode** (`SkillDefinitions.needsTarget`): its hotbar key / slot shows the skill cursor (`ui/world/SkillTargetCursor`, `art-source/ui/cursor/skill_target_cursor.png` as delivered: frame 1 ready, frame 2 only while the left button is held; centre hotspot, x2 nearest neighbour); the left click on a monster IS the cast (that monster becomes the target, the skill replaces the next swing); a click beside every monster casts nothing and keeps the mode; Esc, a right click (no browser menu), a window, a conversation or death cancel it; the normal / attack cursors come back after the cast, cancel or leaving the mode and **Heal** `drifter_heal` (self, never target-select mode: cast at once on the player, 30 % of max HP, self_heal_cast, 30 s cooldown on the scene clock - not saved; refused at full HP; while cooling down: `ฟื้นฟู ยังใช้ไม่ได้ (n วินาที)`). Both locked until learned and used from the hotbar only. Learned skills are saved (`skills: { learned }`, optional when reading; unknown / repeated ids dropped). **Skill window** (`ui/skills/SkillWindow` + pure `SkillWindowLayout`, Inventory style, depth 13, modal): the Drifter's skills with learned / locked state (updates at once when a scroll is used), a click shows the details below (name, icon, description, effect, cooldown; a locked skill names its scroll) and ASSIGN HOTKEY for a learned skill (opens the assignment window above). Opened by the HUD's 4th menu slot (book glyph, tooltip `สกิล (K)`) or K; one modal window at a time; Esc / K / CLOSE close it. **Self-Heal animation lock (2026-11-27):** casting Heal holds the character in the cast clip until its last frame is over (`combat/CastLock`, pure: a clock of the clip's own length, 8 x 100 ms = 800 ms - the same for appearances without combat art). While held: no walking (the character halts; `player.update` is skipped), no basic attack (the attack loop keeps its target and waits - `CombatSystem.setActionLocked`), no other cast, no NPC talk - one gate, `GameScene.canPerform`, so clicks, the joystick, the sword / skill buttons and Auto Combat (`canAct`) are all held; potions, chat and windows stay free; monsters still attack. The heal itself resolves at the cast as before (amount, SP, cooldown, cast frame and clip length unchanged). The lock always runs out by the clock (no stuck animation or input), a held joystick walks on by itself afterwards, and death clears it at once (also respawn / a new scene). Checked in the game on PC and mobile. |
| Tutorial Quest 07 - Reach Level 10 (Roland) | `src/quests/TutorialQuest07` (pure). The Dark Avian turn-in is now a 6-line talk (`roland_avian_done`, TH exact + EN): clicking through line 1 pays 150 EXP + the Heal Skill Scroll (grant id, once; full bag: the talk stops, nothing paid, the turn-in waits); the last line accepts `tutorial_07_reach_level_10` with 80 HP + 50 SP potions (one grant each, never twice). A talk cut after the reward leaves Quest 07 OFFERED (yellow !): Roland repeats lines 2-6. ACTIVE: gray arrow, tracker `Lv n/10` (live on every status change). **Turn-in:** from Lv 10 Roland shows the green check mark, the tracker says Return to Roland and the dotted path leads to him; his 4-line talk (`roland_level10_done`, TH exact + EN): clicking through line 1 pays 1,000 Gold (the REWARDED step is taken once - never twice, also after loading; "+1,000 Gold" over the head), the last line completes the quest (TURN_IN_DIALOGUE > REWARDED > COMPLETED; cut before the reward = back to ACTIVE, after it = lines 2-4 again). Completed: the tracker says to head north and talk to Sonny at the gate and the dotted path leads to Sonny - see Dawnkeep gate. Then two spotlight tutorials, each recorded once in the save: SP potion onto E (Inventory button > SP potion > ASSIGN HOTKEY - straight to E > CLOSE) and Auto Combat (AUTO button > monsters, skills, combat, range, recovery - a non-modal Roland line each, click to go on, placed away from the panel > START, which starts Auto Play and closes the window). Steps come from what is open / assigned; a closed window or a reload never softlocks (the information lines restart). |
| Gold | `economy/GoldService` (0 for new characters, whole numbers 0..999,999,999, saved as `gold` - older files load with 0, bad values repaired) and `progression/MonsterGoldRewards` (Void Mite 1, Mutant Wolf 3, Dark Avian 5), paid in `CombatSystem.onKill` right after the EXP under the same once-per-life kill credit, with a "+N Gold" popup. Coin icon `public/assets/ui/gold/gold_coin_32x32.png` (pixel art after the supplied reference - rose emboss; generator `art-source/ui/gold/make_gold_coin.mjs`) its 16 x 16 reduction and a 12 x 12 version drawn on its own grid (`art-source/ui/gold/make_gold_coin_12.mjs`; `ui/hud/GoldIcon`). Display: `ui/hud/GoldDisplay` (+ pure `goldDisplayLayout`) - 12-px coin, 3-px gap, amount in the small role with its digits centred on the coin, whole pixels; shown in the status block's top-right corner (the coin fills the name row, the amount as far from the right border as the name from the left) and in the Inventory header's top-right corner (centred on the title row, right-aligned with the item panel's padding) - both fed from GoldService on every change; the status block's HP bar is green; the menu bar (see Menu bar). No shops or spending yet. |
| Menu bar | Top-right, 6 slots (`ui/hud/MenuBarArt`, pure): the pack PNG's slots sat off-centre, so the bar's inside is repainted in code with the art's own colours and 6 frames (19 x 15, 1-px border, top highlight line) drawn centred with 7-px gaps between them and to both ends. Left to right: Status, Passive Tree, Skills, Inventory, a placeholder with the pack's three-bar icon (art only - no click, no function yet), Settings (new pixel-art gear, opens Settings). `HudLayout.MENU_SLOT` maps each button to its slot. |
| First-entry hint | `tutorial/TutorialHints` (pure: `showClickToMoveHint` - shown while Tutorial Quest 01 is NOT_STARTED / FIND_MATEUS and the hint is not finished; `HintService.complete` records it once; saved as `hints`, optional when reading, unknown entries dropped and repaired). `GameScene.talkTo` finishes it the moment Mateus's first conversation begins. shown as the persistent top banner of `ui/tutorial/BannerStack` (+ pure `HintBannerLayout`; see Banners & feature locks): upper-centre banner (~22 % down, sized to the text) - translucent dark box, thin gold frame with brighter corners, pixel mouse icon with the left button lit gold, localized text (TH "กดคลิกซ้าย เพื่อเดินและคุยกับ NPC" / EN "Left-click to move and talk to NPCs."). Graphics + Text only, nothing interactive: world clicks pass through, no close button, no timeout; fades out (450 ms) when its rule ends; never shown again after Manual Save/Load. |
| Quest navigation | The quest tracker's button (the box baked into 02_quest_auto, formerly the AUTO tag that turned red with Auto Play) is **Navigate** (TH "พาไป"), its letters centred both ways by their painted pixels (`ui/text/TextInk`), always in the art's own colour (slate; brighter on hover, dim while disabled). Enabled only while the quest leads to an NPC (`GameScene.questNpc()`, the same NPC as the dotted path) and the player is alive and free to move. `navigation/QuestNavigation` (pure): first click walks there with the normal click-to-move pathfinding and stops inside the NPC's interaction range facing it (no conversation starts); a click while navigating stops at once (idle, path dropped) and the next click starts again; a manual click (ground / monster / NPC), the quest NPC changing, death or a conversation end it. It never switches Auto Combat on or off - while it runs Auto Combat (if on) waits as for a manual command. Tutorial: after Mateus's last quest (Void Mite hunt COMPLETED, Roland's potion training OFFERED) the spotlight points at Navigate until it is clicked once (saved as the hint `navigate_to_roland`). |
| Banners & feature locks | **Banners** (`ui/tutorial/BannerStack`, layout / timing / icons in pure `HintBannerLayout`): upper-centre, the reference style (translucent dark box, thin gold frame with brighter corners, a small pixel icon - mouse, padlock, quest page, check). Persistent tutorial hints stay on top; temporary notices stack below them (4-px gap, never overlapping), stay 3 s (scene clock), fade out in 0.4 s, and the ones below glide up once one is gone; the same notice again restarts its 3 s instead of stacking; at most 4 notices. Graphics + Text only: clicks pass through. **Quest notices**: "ได้รับภารกิจ: <name>" / "Quest accepted: <name>" when a quest is accepted (`quests/QuestNotices`: after the giver's talk, never twice, nothing for what a loaded save already had) and "สำเร็จภารกิจ: <name>" / "Quest completed: <name>" on `QuestService.onCompleted` (Reach Level 10 now announces its completion too). **Feature locks** (`features/FeatureIds` pure + `FeatureUnlocks`): Navigate unlocks with its tutorial (Mateus's last quest COMPLETED), Auto Combat with its tutorial (Reach Level 10 ACTIVE after the potion hotkey tutorial, or later); until then the AUTO button and Navigate are gray, and a click on them or X shows "ต้องผ่าน Tutorial ก่อนถึงจะกดใช้ได้" / "Complete the tutorial to unlock this feature.". Unlocks are saved (`unlocks`, optional when reading); older saves unlock from their quest progress. |
| Dawnkeep gate | **Gate guards** (`dialogue/GateTalks`, always talkable): Sonny - 2 lines, the question with two answers (`DialogueWindow` hook `choices`: answer boxes above the window, the window waits for an answer), then a 2-line branch; "ข้ามาตามคำแนะนำของ Roland" opens the portal when it ends (once), "เดินเล่นเฉยๆ" only talks. **Until Roland's Reach Level 10 quest (Quest 07) is actually completed** (turned in - Level 10 alone is not enough) Sonny says only "ไปไหนก็ไป เจ้าตัวเหม็น!" (`sonny_not_yet`, TH exact + EN): a click closes it, no question, no portal (`gateTalkMode`). Loading a save that has the gate portal open without Quest 07 completed closes it again (`portalsAllowed` in `CharacterStatusService.restore`). Jack - the same question at once, two 2-line branches, flavour only (no quest, no reward). TH exact + EN. **Portal** (`world/Portals` data + saved state LOCKED > UNLOCKED > ENTERED, `world/PortalEntity`): `dawnkeep_gate` on tile (14, 3) of ashen_crossroads (in front of the closed city gate, between Jack and Sonny), 64 x 64 art made with PixelLab, now a 12-frame seamless loop (PixelLab animation of the same object; `public/assets/world/portal/portal_loop_64x12.png`, 768 x 64, 10 fps; both portals use it; sources in `art-source/world/portal`), hidden until opened, the quest marker arrow floats above it until the first entry; **walking onto it warps at once** (every portal stands with its base on its tile centre - sprite, animation and arrow - and the step-on trigger is a 0.7-tile circle centred there; see "Portal sprites stand on their tile") (no click-to-use; a click on the portal just walks onto it) - never while Auto Play / Auto Combat runs, and standing on it when Auto Play stops does not warp until the player steps off and on again (`stepWarps`); the player lands on the destination tile 15 px to the right on screen (`arrivalPoint`, both directions). It leads into Dawnkeep (see Dawnkeep); a portal to another map restarts the game scene on that map at the destination. Saved as `portals` (optional when reading); never opened twice. After Reach Level 10 the dotted path / Navigate / tracker lead to Sonny, then to the portal ("เข้าไปในประตูมิติ"), then nothing. **NPC cursor** (`ui/world/NpcCursor`, the delivered 32 x 14 sheet `npc_talk_cursor.png`, two 16 x 14 frames, x2, hotspot = fingertip): frame 1 while hovering an NPC that can be talked to, frame 2 while pressing on it, the normal cursor elsewhere; it hands over with the monster cursor by the same rule as a click. |
| Resolution & UI scale | **Resolution** (`platform/MobileViewport` desktopGameSize / mobileGameSize, pure): the game takes the browser window's (mobile: the screen's) shape at the world scale FIT always gave (min(width / 960, height / 480)) - never smaller than 960 x 480, more world instead of black bars; ENVELOP scaling covers the window exactly (whole game pixels cannot match every shape: under half a game pixel per edge is cut, no bars), mouse mapping by Phaser's scale manager. The desktop window is followed while it is resized (`platform/DesktopViewport`, `setGameSize`); cameras follow, menus stay centred, the in-game UI rebuilds at once with the open windows, an open conversation (same line, same callback - `DialogueWindow.snapshot / restore`) and the tutorial guide state carried over (only the death screen and the leave dialog wait). **UI Scale** (in-game Settings only - not the main menu / character creation): "ขนาด UI / UI Scale" from 100 % in steps of 5, no upper limit; **default by the platform detected at startup: mobile 120 %, desktop 100 %** (`DEFAULT_UI_SCALE` / `defaultUiScale` in `ui/layout/UiScale`, pure) until the player picks a value; the choice is saved with the language (`settings/UiScaleSetting`, `PlayerSettings.uiScale`, null = never chosen; settings record version 2 - a version 1 record's 100 was written automatically, so it counts as never chosen, other values are kept), applied at once without a reload. The in-game UI scene has three cameras (`ui/layout/UiLayers`): the HUD camera (HUD, banners, notices, touch controls) zooms by exactly the chosen scale (no cap; pieces stay anchored to their edges, and up to the HUD's room - 640 x 320, touch 800 x 400 - they never touch), the window camera (all windows, dialogue, death screen) by the scale as long as a full-size window (744 x 428) fits, the screen camera (1x) draws the spotlight; each object is drawn and hit-tested by one of them (cameraFilter by depth / tag, set before every frame), text is re-rendered at its zoom (sharp), layouts read their layer's room (`uiView`), the pointer and spotlight rectangles go through the object's own camera. Windows stay inside the view at every scale; the Settings row says when they stop growing ("windows grow up to N % on this screen"). World, characters and the world camera are never scaled. Tests: `uiScale.test`. |
| Mobile (landscape, touch) | **Decided once at startup** (`platform/DeviceMode`, pure: coarse primary pointer, or touch points + a mobile browser; a touch-screen laptop stays desktop; `?mobile=1` / `?mobile=0` force it) - the desktop version runs no touch code path (HUD, hotbar, keys, mouse, cursor, pointers unchanged). **Landscape only** (`platform/OrientationGate`): in portrait a full-screen notice "กรุณาหมุนหน้าจอเป็นแนวนอนเพื่อเล่นเกม" / "Please rotate your device to landscape to play."; the game is created only in landscape, and turning the device mid-game pauses it (`game.pause()`) and resumes it on turning back - no reload, nothing lost. **Page** (`platform/TouchPage`, `html.touch` CSS in index.html): no scrolling / pinch / double-tap zoom / selection / callouts, the game area inset by the safe areas (notch, home bar); **Resolution** (`platform/MobileViewport`, pure): the game takes the screen's shape inside the safe areas - 480 high on phones wider than 2:1 (e.g. 932 x 430 -> 1040 x 480), never narrower than 960 on squarer screens (16:9 -> 960 x 540, 4:3 -> 960 x 720), up to 1280 wide - so FIT fills it with no bars, stretching or cropping; smoothed below 1x, pixel-sharp above. Viewport changes (browser bars, split screen, another landscape size after turning) resize it (`setGameSize`, landscape only); cameras follow, the HUD scene rebuilds for the new size at the next safe moment (no conversation / guide line, alive, no leave dialog; open windows close, the Auto tutorial step carries over), creation and the main menu stay centred (`ui/layout/CenteredDesign`), the loading screen and vignette cover the view. Desktop stays 960 x 480. 4 active pointers (desktop: 1). **HUD** (`DungeonHud` `touch` option): the hotbar row and Q / W slots hidden; AUTO under the map name, the notices below it; the top-right menu bar 1.5x by default (`TOUCH_MENU.scale`; 2x until 2026-11-27, then 25 % smaller - frame, slots, icons, spacing, pips and touch areas alike; tutorial spotlights measure the scaled buttons; desktop untouched) (`TOUCH_MENU`: its frame cut from the map layer art, slots, icons, pips and touch areas in one container scaled from the bar's top-right corner; the map block under it moves down 23 px so the gap stays); item notices left-aligned under the quest tracker (the right side holds the action wheel); everything else the desktop HUD. **Touch controls** (`ui/touch/TouchControls`, layout + joystick math pure in `TouchLayout`): sized like a reference mobile MMO HUD (share of the screen height: joystick ~26 %, attack ~16 %, skills ~13 % on a ~20 % arc, potions ~11 %; icons ~48 px, the centre left free): virtual joystick bottom-left (dead zone, knob clamped, screen direction -> isometric ground direction; steers `PlayerController` directly with the same speed / collision, a push replaces a walk / target / approach, Auto Play waits while it is held); bottom-right the sword (normal attack on the selected target) with four hotkey buttons on an arc and a 1-4 / 5-8 tab; **talk button**: with an NPC that has something to say within talking range (1.5 tiles, the click-to-talk range; `nearestInRange`), the sword turns into a speech bubble on a gold rim - a tap opens the conversation with the nearest one (never an attack: the target is dropped), and the sword comes back out of range (updated every frame); the HP (Q) and SP (W) potion buttons side by side, same size and style - the hotbar's own icons, quantities, dimmed empty / used-up slots and cooldown sweep; every control follows its own finger (joystick + buttons together). **Targeting** (`combat/TouchTargeting`, pure): the nearest living monster within 8 tiles (`TARGET_LOCK_RANGE`; 3 until 2026-11-28; also the desktop Keyboard Only target lock) is selected by itself (name highlighted), kept while valid, dropped when dead / out of range; a monster being fought stays selected; target skills (Power Thrust) go off on it (none in range: "No monster in range"). **Target HUD** (`ui/touch/TargetHud`, layout pure): top-centre name + green HP bar, no numbers, only while a monster is selected. **Tutorials**: `touch.<key>` overrides in th / en (`setTouchWording`): tap instead of click, no key letters, the HP / SP buttons instead of Q / W; the move hint shows a joystick icon; the potion spotlight points at the HP button, the Auto one at the moved AUTO button. Tests: `mobileTouch.test`. **Edge to edge / installed app (2026-11-27):** the black borders of the home-screen app came from the page itself - the game container was inset by every safe area (notch / cutout, home indicator), so the canvas stopped short of the screen, and the manifest's `standalone` kept the system bars. Now the container covers the whole dynamic viewport (`inset: 0`, `100dvh`), the manifest is `fullscreen` (+ `display_override`, `orientation: landscape`), iOS gets the web-app tags (`black-translucent` status bar), and the game size follows any landscape shape exactly (no 4:3 floor any more). The safe area is measured with every fit (`#safe-area-probe` + `TouchPage.updateSafeArea` -> `platform/SafeArea`, game pixels) and only the in-game UI keeps to it: the HUD and window cameras get the safe rectangle as their viewport (`installUiLayers(..., safe)`; `uiView`, UI-scale fit and every layout follow), the world, the spotlight shade and the death screen cover the whole screen; a change of insets alone (the phone turned the other way) rebuilds the UI like a resize. Character creation is centred in the safe area and drawn smaller when it would reach under a cutout (`keepCentered(..., { fitSafe: true })`); the main menu is centred in it. Taps beside the cutout reach the world only while no window / dialog is open. The joystick and scroll areas now read the pointer through their camera (`pointerIn`): the stick centre was off at any HUD zoom but 1 (mobile's default 120 %). Desktop: no insets, nothing changes. Checked in an emulated phone (simulated notch 44 / 21 CSS px, flipped sides) and at 16:9, 4:3 and 2.16:1; a real installed app on iOS / Android was not available here. |
| Skill name box | `ui/world/SkillNameBox` (layout / fade pure): when a skill really goes off (`GameScene.activateSkill`: SP paid - Power Thrust at its swing, Heal at once; hotkeys and Auto Play alike) its name in the current language appears in a small black box with a thin light frame, centred above the player's head (above the 54-px figure; the name / HP / SP stack under the feet is untouched), for 1.2 s, then fades out in 0.3 s. Graphics + Text in the world, whole pixels; reusable for other casters (it only needs a feet point). |
| Dawnkeep (first town) | `world/maps/Dawnkeep` (data, registered in `MapRegistry`; one of the six small cities, the Vanguard's town - one NPC: the Vanguard Instructor, the class-change NPC by the fountain; no quests or shops yet). **96 x 96 tiles.** A walled town after a disaster: outer ring of curtain walls and towers (rows / cols 5-6 and 89-90, every third piece broken, fitted by `fitWallRun`), the **main gate** on the lower-left wall (cols 46-48) between two intact gate towers. **Zones:** gate / arrival; **plaza** (cols 36-59, rows 37-59: well, broken market stalls, toppled monument, braziers); **castle** (top corner, cols / rows 10-32: an intact inner ring of walls and 12 intact towers, the keep facing its gate, four barracks houses, knight statues, crimson banners - nothing broken); **church** (right corner: the church with its bell tower in a flagstone courtyard with pillars, a walled graveyard); **residential** west / south / east / north: a **street grid** (streets 2-3 wide along cols 19-20, 33-35, 46-48, 60-61, 74-75, 87-88 and rows 33-34, 47-48, 60-61, 74-75, 87-88 / 20-22, 35-36 / 28-29, 41-43) around 22 **town blocks** (`TOWN_BLOCKS`): every door in the art faces +x or +y, so each block's houses stand on its +x edge (burned / intact houses) and +y edge (cottages / shells) with the door and front lot on the street, the back corner a yard (a ruined blueprint house or a fenced plot with debris), one free tile between neighbours; the gate square below the plaza stays open. 85 town buildings, 74 ruined = 82 % of all 90 incl. the citadel's 5. Roads: gate avenue -> plaza; plaza -> north road -> castle road; plaza -> church road; the street grid through the quarters. **Warp:** the Ashen gate portal lands at tile **(47, 86)** just inside the gate (looking up the avenue to the plaza); the way back (portal `dawnkeep_exit`, always open) stands right outside the gate on tile (47, 91) - its neighbours (46, 91) and (48, 91) are invisible blocked tiles (`MapDefinition.blocked`: no movement, no paths), so the gate opens onto the portal - and leads to Ashen (14, 5) just below the gate portal. **No warp loops:** after an arrival portals stay shut for 1 s and, if the player arrived within a portal's reach, until they stepped out of it once (`WARP_GUARD`); both arrivals are placed outside the other portal's reach; a save made in Dawnkeep loads there (`startMapId`); death respawns at the map's own start (the arrival). **Building scale (judged by the door):** the building sprites are drawn at a reduced render `scale` (`DawnkeepArt.scale` -> `HandmadeArt` -> `ObstacleDefinition` -> `setScale` in `IsometricMap`; nearest-neighbour, the files are unchanged) so a main door is ~1.15x the 54-px player (door x scale ~ 62 px): keep 0.69, intact house 0.70, roofless shell 0.75, roof-torn cottage 0.85; the burned house (door 1.11x) and the church (tower door 0.93x) stay at 1x - only ever scaled down. Anchors stay in image px (footprint centre); footprints fit the scaled art (burned house 6 x 6, cottage and shell 5 x 5, intact house and keep 4 x 4, church 4 x 6); occlusion fading uses the scaled bounds. **Ground collision:** a building whose art has a walkable lot baked in (`MapObjectSpec.ground`) blocks only its walls' base and the baked-in boulders - the burned house's stone slab and the cottage's front yard are walkable, the intact house's body is 3.9 x 3.9 - while the whole footprint stays reserved (no prop or building on it); it depth-sorts and fades by its walls' box. Entrances (`DawnkeepArt.entrance`): keep, intact house, burned house, church on the +x face; the cottage on the +y face. **Grounded houses** (2026-11-25): no house stands on a raised base - the cottage's raised yard block (dirt sides, path stones, yard grass; 21 image px high) was trimmed off its art (pixel-exact, same file and anchor) and the house lowered onto the map ground, walls 4.1 x 3.3 at the back of its 5 x 5 plot, the open ground in front of its door walkable (ground details scatter there); the roofless stone shell (raised base) was removed (files deleted) and its +y street places taken by ruined blueprint houses that open onto the street (timber house / stone hall / courtyard). **Market stall:** canopy raised 24 px so it reads above the player's head - a pixel-exact edit of the existing sprite (128 x 96 -> 128 x 120: the canopy, its side flap and the post tops moved up, the posts and the drape lengthened by repeating their own pixel rows, the air above the table left open; base, table and crates untouched, anchor 63 / 87 so it stands where it did); only its stone base collides (it was offset from the 2 x 1 footprint) and it depth-sorts by that base, no fading. **Art:** PixelLab (isometric, transparent, palette from the city wall set) in `public/assets/environment/dawnkeep` (sources in `art-source/environment/dawnkeep`): keep, castle tower, gate tower, church + bell tower, intact house, two ruined houses (burned / roof torn open), market stall, well, barricade, banner pole, knight statue (`world/objects/DawnkeepArt`); ruined blueprint houses, rubble, carts, fences, tombstones and the city wall / towers (mirrored for the other axis: `city_wall_y`) are reused. Collision: every building, wall and prop footprint is solid; props are only placed off roads; the town is enclosed except the gate; the minimap is baked from the map like Ashen's. |
| Auto Play (attack only) | `src/autoplay/`: `AutoPlaySettings` (pure, saved as `autoPlay`, optional when reading, repaired: monster types, skill order + switched-off skills, retaliate, counter-attack, range `map` / `radius` 4-18 tiles step 1, **recovery**: HP Potion, SP Recovery and Heal Skill, each on/off with its own threshold 5-95 % step 5 - files from before keep their old potion setting as the HP Potion rule), `AutoPlayRules` (pure: target = the attacker (retaliate, any type / range, 4 s) > the nearest monster already fighting the player (counter-attack) > the current target (no switching mid-fight, manual choices kept) > the NEAREST living selected type inside the hunting circle; attack rotation = ONLY the hotbar's learned ATTACK skills, never potions or Heal, in drag order; heal skill = the chosen learned self-heal skill, else the first learned), `AutoPlayController` (pure, port to the game, decides every 150 ms: recovery first, one action per tick - the Heal skill when HP <= its threshold (learned, off cooldown, not refused by the game), else ONLY the potion on Q when HP <= its threshold (at most once a second; Q empty or none left = skipped, the bag is never searched), else ONLY the potion on E when SP <= its threshold (prepared: the game has no SP pool, SP cost or SP item yet, so it never acts); a tick that recovered queues no attack skill; target via the normal `CombatSystem.attack` loop (approach, basic attacks, reach); the first ready attack skill is queued on it (same 200 % Power Thrust as manual); nothing to fight -> stands still, walks back to the circle's centre only when outside it; a manual click / WASD pauses it 1.5 s), `AutoPlayService` (settings + running flag - never saved, always starts off). GameScene: `castSelfSkill` / `castAttackSkill` / `skillReady` are shared by hotkeys, the target click and Auto Play; `CombatSystem.onPlayerAttacked` feeds retaliation; death turns Auto Play off; the radius is drawn as a red dotted circle (`ui/world/AutoPlayRangeView`) around where it was switched on. UI: AUTO button right of E - a round 35-px badge drawn pixel by pixel (`ui/hud/AutoButtonArt`, canvas textures): dark disc, gold ring, two gold circular arrows, "AUTO"; looks normal / hover (brighter) / on (bright gold, warm disc, the arrows turn - 8 crisp phases from the clock) / disabled (gray while dead or in a conversation); (the quest panel's former AUTO tag is now Navigate - see Quest navigation), a click opens `ui/autoplay/AutoPlayWindow` (pure `AutoPlayLayout`; monsters of the map with icons cropped from their idle frame, All / None; hotbar skills without key numbers, drag to sort, box to switch off; toggles; range mode + slider; recovery rows (toggle + slider each; the heal skill picker cycles learned self-heal skills; the Heal row is disabled while none is learned); bag n/100; START / STOP). **X** toggles Auto Play anywhere (window open or not, not while typing). START closes the window once Auto Play has started (also in the Roland tutorial, which is finished first). Switching it off (STOP or X) stops everything it started at once: target, pending swing and queued skill cleared (nothing lands, nothing is paid), path dropped, the character stands idle; it remembers no attacker, so nothing retargets until it is started again; manual clicks work immediately; settings are untouched. Removed by design: quest turn-in, party follow, don't-steal, retreat, sit, weight. Bag capacity 100 slots. |
| NPC quest markers | `src/quests/QuestMarkers` (pure): `npcQuestMarker` derives one marker per NPC from the quest state, nothing is stored. Yellow `!` available, gray arrow in progress, green check mark objectives completed, hidden otherwise; several quests of one NPC: check mark (still pending) before `!` before the arrow before a kept check mark. A new quest adds an entry to `QUEST_MARKER_SOURCES`. Mateus: `!` (Quest 01) > arrow (passive tutorial) > `!` (Quest 02) > arrow (equipment tutorial) > check mark (dagger worn, until turned in) > arrow (EXP received, Status tutorial) > `!` (Quest 03) > arrow (hunting) > check mark (5/5, until turned in) > nothing. Roland: `!` (potion training offered) > arrow (training, wolf hunt) > check mark (5/5) > `!` (Dark Avian hunt offered, until its intro ends) > arrow (scroll tutorial, line 14, hunt) > check mark (10/10) > nothing. `completedKept` (a resolved quest that keeps its check mark) is supported but unused. `ui/world/QuestMarker` + `QuestMarkerArt` (1:1 pixel art, drawn in code, whole-pixel floating): one image above `NpcDefinition.head`, under the name labels, not interactive. GameScene asks every drawn frame. |
| Item notices | `src/ui/notifications/`: `NotificationQueue` (pure: 3000 ms visible, 500 ms fade, at most 5 stacked, the rest wait with their full time) + `ItemNotifications` ("ได้รับ [icon] มีดสนิม x1" under the minimap's map name, icon at its own 16 px, no input, above dialogue, below the death screen). Fed by `InventoryService.onGained`, i.e. only for items that were really given and saved. |
| Tutorial spotlight | `src/ui/tutorial/`: `SpotlightOverlay` (reusable, any control) + `SpotlightGeometry` (pure, unit-tested). 70 % black over the whole screen except a cutout around the target, pale outline with a slow pulse, a label near it; fades in / out (180 ms) and glides between steps (220 ms). The target's rectangle is read every frame - Phaser objects through the UI camera (`rectOfObject`), DOM elements through the canvas scale (`rectOfElement`, ready; no DOM target exists yet) - so it follows moving, resizing, FIT scaling and browser zoom; nothing is hardcoded. Input: four rendered blockers AROUND the target take every click there (they stay registered for good - Phaser drops an object whose input is removed and set again in one frame), nothing lies on the target, and world clicks are ignored (`isPointerOverUi`); WASD, P, Esc and the tree's own keys keep working. No available target = no overlay and nothing blocked, so it cannot lock the game. Used by the Passive Tree tutorial (menu button > center node > UNLOCK, `tutorialStep`) and the equipment tutorial (`GameUIScene.spotlightTarget`), advancing only with the real state. Off during dialogue, dying / dead / respawning and while Status or Settings is open; returns by itself; gone for good when the tutorial is done. It replaces the old red pulsing guides. Depth 25: above the windows, below dialogue (30) and the death screen (40). **Alignment (2026-11-26):** every target is measured where it is drawn now: controls by their rendered bounds (`rectOfObject`: size, origin, scale, every parent container), window areas through the window container's world transform (`rectInContainer` + pure `transformRect`; Status stats / CONFIRM, Inventory detail, Assign Hotkey slots, Auto Play panels - no stored window coordinates). `throughCamera` now follows Phaser's exact camera matrix (origin, scroll, zoom) instead of `worldView`, which Phaser centres whatever the camera origin - the UI cameras zoom from their top-left, so before the fix every spotlight was off its control at any UI scale but 100 %. The rectangle is read every frame (UI scale, resize, rotation, layout changes). The label is on the screen layer (above open windows) at the HUD's UI scale, its text rendered at that resolution (`TEXT_RESOLUTION_KEY`). Checked: PC 150 %, mobile 740x360 at 120 / 150 / 200 % (2x menu bar, touch potion, window panels; a tap through the hole works, outside it is blocked). **Guide lines (2026-11-26):** whenever Roland's non-modal guide line is open with a step (potion training, skill scroll, Auto Combat information - any step), its box is lit and clickable together with the control (`SpotlightTarget.also`, `DialogueWindow.guideArea`, measured where drawn); the blockers cover the rest of the screen around every lit area (pure `outside(holes)`), so everything else stays blocked and the step goes on only by the line or the control. If the line would cover the control (it is drawn above the HUD - e.g. a phone at 200 %), it moves to the other screen edge when that one is free (`keepGuideOff`, `DialogueWindow.moveGuide`, kept across a UI rebuild). The label stays off the line when it can. Checked: PC 150 %, mobile 740x360 at 120 % and 200 % (line + control clickable, outside blocked). |
| Death, ghost & respawn | `src/player/death/` + `ui/death/DeathOverlay`. Life states ALIVE -> DYING -> DEAD -> RESPAWNING -> ALIVE (`PlayerLife`, pure: each transition only from its own state, so HP 0 starts death once and a respawn click is accepted once). HP 0: combat stops at once (target, path, cooldowns; monsters disengage), open windows close, no fall / corpse animation. ~1 s transition: the player's CURRENT drawn frame is copied and dissolves pixel by pixel (pale edge band) while a ghost built from the same frame appears (`GhostPixels`: desaturated pale grey-white, upper body solid, legs thinned by ordered dithering, feet gone; hard alpha, nearest-neighbour) - no extra art per hairstyle / outfit, approved assets untouched. DEAD: black overlay 70 % over the whole screen (HUD included, world faintly visible), the ghost above it hovering +-2 px on the death spot (camera holds still), "ตาย..." above it and one charcoal button "เกิดใหม่ที่จุดเซฟ" (hover / press states) below its name - no auto-respawn. While not alive `PlayerLife.canPerform()` allows chat only (no chat exists yet): no movement (WASD / click), attack, P / Status / Settings, Esc back to creation; the overlay swallows world clicks, and HUD buttons check the same gate (while the overlay is still transparent Phaser ranks it below them). Respawn: fade out, SPAWN POINT (`world/SpawnPoints`: a registry with exactly one entry, the place new characters start; `respawnPoint()` is the one place that decides which - towns later; never a save point), existing rule full HP, combat state cleared, camera snaps, sprite + camera fade in. Repeated cycles reuse one overlay; per-death textures are removed. **Respawn fix (2026-11-27):** the respawn button lost a tap or a click made without hovering first - Phaser sends pointerover AFTER pointerdown then, and the hover handler cleared the press, so the release did not count (every first tap on mobile; players stayed dead). Hover and press are now separate (`ui/death/ButtonPress`, pure, unit-tested: down > over > up is a click). The death screen moved from the zoomed window layer to the screen layer: it is laid out in screen pixels like the captured body, so at any UI scale but 100 % the ghost, title and button had been shifted and scaled (the button could leave the screen). Now the ghost lies exactly on the body, the title / button take the windows' UI scale (sharp, kept on the screen), and it is drawn above every window and the tutorial spotlight (which drops while not alive and comes back after the respawn). Respawn rules, spawn point and penalties unchanged (full HP and SP at the spawn point; combat, target, path, Auto Play and input reset as before; duplicate clicks ignored). Checked: PC 150 %, mobile 740x360 at 120 % and 200 %, repeated death / respawn cycles with single and double clicks. |
| Game cursor | `ui/cursor/GameCursor` (installed in `main.ts`): the delivered sheet `art-source/ui/cursor/game_cursor.png` (32x17, shipped unchanged) holds 2 frames, cut out with measured rectangles aligned on the dark outline (10x10 each: plain / with a 1-px light glow). Frame 1 = default, hover and after release; frame 2 = left button held. Native CSS cursors at x2 nearest neighbour (crisp, no lag), hotspot = the tip pixel (1, 1) - same point in both frames. Used everywhere: character creation, HUD, windows, death screen, world, and the area around the canvas; buttons created with `useHandCursor` show it instead of the browser hand. Over a monster the target (sword) cursor takes over (`setOverride`) and hands back. The name text field keeps the browser's text cursor. |
| HUD | Dungeon HUD layer pack (`art-source/ui/dungeon_hud`), converted by `tools/import-hud-pack.ps1` to half-resolution cropped layers (2-px lines -> crisp 1-px, no blur) and drawn by `DungeonHud` in `GameUIScene` in the pack's render order, each layer pinned to its screen edge. Game-rendered: name (truncated to fit), level, HP / SP values with code-driven fill bars (`#D74A51` / `#5699E2`, current = max until combat exists), EXP bar (`#AB71D5`, 0 % - no EXP system), tile coordinates (centred in their box), map name, minimap (player-centred close-up: the map is baked once at 2.5 px per half tile with extruded walls / tall props and the gate highlighted, and a frame-sized window around the player is shown, clamped at the map ends; live player / monster dots), Status icon in the menu bar (hover tooltip). The pack's chat box (`04_chat`) is not shown (removed by request; listed in `HIDDEN_LAYERS`). Placeholders with no system behind them: quest tracker, AUTO, hotbar, the other 4 menu slots and the menu button. **Nameplate bars** (`ui/world/NameplateBars`, shared): two bar rows 1 px under the feet, then the name (its letters 1 px under the lower row - the label box is pulled up by its 3 empty top rows); the player has a green HP bar (upper row) and a blue SP bar (lower row); every monster a green HP bar on the LOWER row, so it sits right above its name at the player's SP level (always while alive, hidden from death to respawn - the name keeps its place) - 26 px fill in a 1-px dark frame, whole pixels, anchored to the ground root (so a flying monster's body, drawn 32 px above it, never covers them), redrawn only when a fill changes, live from combat HP / SP. World-space name label UNDER the player's feet (`ui/world/WorldNameLabel`: the shared rule for the player, NPCs and monsters - centred on the drawn feet root, top 3 px below it, 10 px `small` role (~15 % smaller than the old 12 px plate), white with a black stroke; never follows the animated frame; text set once). Esc returns to character creation. **Unspent-points pips**: the same 2x2 red pip (`DungeonHud.unspentPip`) on the Status menu button while stat points > 0 and on the Passive Tree button while passive points > 0 (`ui/hud/UnspentPoints`, pure); refreshed on every status change (level-up, allocation, passive upgrade / reset) and when the game (or a loaded save) starts. |
| Character Status (foundation) | `src/status/`. `CharacterData.status` = level (1-99), BASE stats (STR/DEX/INT/VIT/AGI/LUK, start 1, max 99 from points), BONUS stats (future equipment/passives, 0 for now, not saved), TOTAL = base + bonus (may exceed 99), unspent stat points. 3 points per level from 2 to 99 (294 total), 1 point = +1 base. `DerivedStats.ts` holds every formula in one table, computed from TOTAL stats, decimals kept, shown with at most 2 decimals. **Status rebalance (2026-11-24)** - Lv 1 Drifter with all stats 1: Max HP 100, Max SP 20, Melee / Ranged ATK and MATK 6, DEF 1, MDEF 0.5, HIT 104, FLEE 103, ASPD 11, Crit 5 % / 150 %, Material Find 0 %; per point above 1 (`stat - 1`): STR Melee ATK +0.5; AGI FLEE +0.5 and ASPD; VIT Max HP +6, DEF / MDEF +0.25; INT MATK +0.5, Max SP +1; DEX Ranged ATK +0.5, HIT +1 and ASPD; LUK Crit +0.1 %, Material Find +0.05 %; HIT / FLEE keep +2 per level. **ASPD** (`status/Aspd.ts`, pure): statASPD = 0.96 x (sqrt(9.999 AGI + 0.19212 DEX) - sqrt(10.19112)), raw = class base (Drifter 11) + statASPD, final = clamp(raw + (81 - raw) x percent / 100 + flat, 0, 74), basic attack interval = 20 x (81 - ASPD) ms (11 = 1,400 ms, 74 = 140 ms); bonuses: `aspdPercent` (Swiftness +2 % per rank; equipment `additionalStats` too) and flat `aspd`, applied once in `applyDerivedBonus`. Combat (manual and Auto Combat share it) uses that interval; a swing longer than the interval plays faster (`swingTimeScale`) and its hit frame moves with it. Derived stats are recalculated on demand (allocation, equipment, passives, loading); HP / SP are clamped to a lower maximum. The old AGI x 0.2 % Attack Speed bonus is gone. `StatAllocationDraft` stages points and re-validates on confirm. `StatusRecord`: the status part of a save file (level, base, points, EXP); derived stats are recalculated, invalid fields are clamped individually; missing level points are granted retroactively, extra points are never removed. `CharacterStatusService` is the single entry point (start, restore, confirm, `setLevel` hook, dev grant, change events). UI: `GameUIScene` overlay, opened from the HUD menu's Status icon or with T (`GameUIScene.toggleStatus`; a fresh press only, not while typing (`ui/input/typing`), in dialogue, while dead, under Settings or while a tutorial spotlight is lit), with a modal `StatusWindow` in the style of the Passive Tree and Inventory windows (same window, title box, footer and close button as the Inventory; frames drawn by code, no art; `ui/status/StatusLayout` is pure, computed from the screen size, unit-tested): name / level, REMAINING stat points, the main stats in display order STR, AGI, VIT, INT, DEX, LUK (`STATUS_STAT_ORDER`; `MAIN_STATS` and saves keep their order) with + buttons, every derived stat once in sections (Vitals with current / max HP and SP, Defense, Other, Offense) with live preview `now > after`, RESET / CONFIRM / CLOSE (closing discards selected points), DEV +10 (Shift: +100) in dev builds only. Values come from `CharacterStatusService.derived`, so passives and equipment are included. The former Moonsteel kit art is no longer loaded (files kept). |
| Drifter Passive Tree | `src/passives/` (pure rules, unit-tested) + `ui/passiveTree/PassiveTreeWindow`. Exactly 10 nodes: mandatory center **Drifter's Resolve** (rank 1: Melee ATK +3, Max HP +5), left Combat Training (Melee ATK +3/rank) > Precision (HIT +5) > Power Strike (single-target skill damage +5 %), right Basic Guard (DEF +3, MDEF +3) > Vitality (Max HP +5 %) > Recovery (Heal +10 % HP restored), down Swiftness (ASPD +2 % per rank) > Evasion (FLEE +4) > Opportunity (Crit Rate +1 point); max rank 2 except the center; no upper branch. **Passive points** are separate from stat points: 1 per level 1-10 (10 total), granted once per level (`rewardedLevel`); 1 point per rank; a node needs rank 1 in the node before it (so the first point must go to the center); branches can be mixed; every upgrade re-validated (points, prerequisite, cap). Free reset of the optional nodes (center kept). Bonuses: `status/DerivedBonuses` combines every derived-stat source and applies it once on top of the formulas (Max HP = (formula + flat) x (1 + Vitality %), rounded down) - Status window, HUD and combat all read it. Power Strike / Recovery are stored skill modifiers only (`passiveSkillModifiers`, `modifiedHealPercent`: 30 % -> 36 % at Recovery 2): **not active in gameplay - no skills exist yet** (the window says so). Future Class 1 change prepared (`changeClassTree`: the old tree stops applying, the new tree gets 10 points once) - no class change / second tree exists. Kept in save files (ranks, earned points, rewarded level, tutorial); owed points are granted on load, corrupt data is repaired. Tutorial at the first point: 'open' the tree, then 'select' the center, then 'unlock' (closing resumes at 'open'), shown by the tutorial spotlight. UI: minimal layer pack chrome (`art-source/ui/passive_tree_minimal`, halved to 1-px lines by `tools/import-passive-tree.mjs`; its placeholder nodes / connectors are not used), 10 icons re-sampled from the icon sheet to their native pixel grid. HUD menu slot 2 + key P opens it; mouse select / UNLOCK-UPGRADE / RESET / CLOSE; arrows + Enter / Space; Esc closes; a modal blocker keeps clicks from the world. **Skill passives connected (2026-11-27):** the two skill nodes were only stored modifiers and said "Stored for future skills - not active yet"; the skills exist now, so they act on them and say so by name (TH / EN, the skill names of the current language - `skillsAffectedBy`): **Power Strike** - "Power Thrust damage +5%" per rank: the damage a landed Power Thrust dealt x (1 + %) (`PlayerAttacks.attackDamage`, whole points, never less than rolled; `singleTargetSkill` attacks only - basic attacks never); **Recovery** - "Heal restores 10% more HP" per rank: 30 % of Max HP -> 33 / 36 % (`skillHealPercent` / `skillHealAmount` with the character's modifiers). The `notActive` line is gone; node ids, ranks, values, requirements and layout are unchanged; the eight stat nodes build their text from their effect data as before. The Skill window shows the effective numbers (Heal's real %, Power Thrust "+N% damage (Power Strike)"). SP costs and cooldowns untouched; a character without these ranks plays exactly as before. |
| Inventory + Equipment | Data: `src/inventory/` - `InventoryState` (pure: 100 bag slots; **stacks**: consumables up to 99 per slot (`MAX_STACK`, `stackLimit`), equipment and skill scrolls one per slot as their own instances; adding fills existing stacks first, then new ones (120 = 99 + 21), all or nothing (`bagFull`, nothing lost); older saves split stacks above 99 and stacked scrolls into free slots; the Inventory shows each stack's quantity bottom right (consumables only), Q / W show the total - the Inventory shows 6 x 6 and scrolls by rows with the mouse wheel over the bag or its scroll bar, a selected / tutorial slot scrolls into view; older 36-slot saves load with every item in place - 5 equipment slots, one-time grants; add, grant once, equip, bonuses, repair of stored data), `InventoryService` (the only writer: one whole new state or nothing, then announced). Every piece of equipment is its own INSTANCE (`ItemInstance`: item id, unique instance id, reserved `options` carried along unchanged - nothing creates or reads options yet); instances are never merged, stackable items stay plain stacks. Equipping moves the instance from the bag to its slot; a worn one, also another copy of the same item, goes back to exactly that bag slot (one exchange; requirements first, on failure nothing changes). Records without instance ids are upgraded on load. Bonuses are one more `DerivedBonus` source next to the passives, formulas unchanged: a dagger's Physical ATK counts as Melee ATK, Magic ATK as MATK. UI: `src/ui/inventory/`: `InventoryWindow` = `EquipmentPanel` (silhouette, exactly 5 slots: weapon, hat, armor, shoes, charm) | `InventoryGridPanel` (6 x 6) | `ItemDetailPanel` (icon, name, type, description, stats / effects; "No item selected" when empty). It reads and equips through `InventorySource` (`characterInventorySource`). `SlotGroup` draws and handles any set of slots; `InventoryLayout` is pure and computed from the screen size; style of the Passive Tree window, no new art. One button in the item panel (all five slots, `slotAction`): EQUIP for a selected bag item (swaps when the slot is occupied; greyed out with the reason when the level is too low), UNEQUIP for a selected worn item, none otherwise; clicks within 0.4 s after it worked are ignored, so a double click never undoes itself; clicking a slot only selects. UNEQUIP: first free bag slot, refused with a notice when the bag is full or it cannot be saved, the selection follows the item; not available while the equipment tutorial runs. HUD menu slot 3 (bag) + key I; I / Esc / CLOSE closes; one modal window at a time; a modal blocker keeps clicks from the HUD and world; closed on death, not available in dialogue. Not done: drag & drop, discarding, showing stack sizes, weapon visuals on the character. |
| Items | `src/items/`: `ItemDefinition` (schema + validation, pure), `ItemCatalog` (every item; duplicate / invalid definitions throw), `ItemIcons` (icon textures `item.icon.<id>`, loaded on entering the map). Texts: `items.<id>` in i18n (`labels.itemName` / `itemDescription`). First item: `weapon_rusty_dagger` (มีดสนิม / Rusty Dagger) - equipment, weapon slot, dagger, level 1, Physical ATK +4, Magic ATK +0, no other stats or effects, not stackable; icon = the supplied 16x16 PNG unchanged (`public/assets/items/weapons`). `bonuses` are flat amounts to add while worn. Only Tutorial Quest 02 gives one; no drops or shops. Second item: `armor_worn_cloth` (ชุดผ้าเก่า / Worn Cloth Armor) - armor slot, level 1, DEF +1 (`additionalStats`, through the derived stats), nothing else, not stackable; icon drawn by `tools/draw-item-icons.mjs` (16x16, `public/assets/items/armor`). `StartingEquipment`: every NEW character wears one fresh instance of it (nothing in the bag); loaded saves and older characters get none. It does not change the character's look (the Drifter sprites already show their clothes). Window texts: `ItemInfoText`. |

| Localization (TH / EN) | `src/i18n`: Thai default for new players (browser language ignored), English selectable; typed keys (`Messages` from `th.ts`, `en.ts` must match), `{placeholder}` interpolation, missing key -> Thai text -> key (reported in dev), runtime switch with `onLanguageChange` / `localize()` (no restart), `<html lang>` kept in sync. Persisted in `localStorage` (`xenoblight.settings.v1`, `src/settings/SettingsStore.ts`); invalid values fall back to Thai. All player-facing text migrated: boot / loading, character creation (labels, options, hints, validation errors, directions), HUD, Status window (labels, descriptions, derived stats, messages, errors), Settings. Validation / allocation errors are message keys, translated at display time. Dev-only debug overlay stays English. |
| Settings window | `SettingsWindow`: language selector (ไทย / English, current one highlighted), reachable from the main menu, character creation (top-right button) and in game (HUD menu icon, there with Save Game); Esc closes it first. |
| UI font | Kanit (Cadson Demak, SIL OFL 1.1) for Thai and English: Fontsource 5.3.0 woff2 subsets (Thai + Latin, 400/500/600, ~100 KB, unicode-range) loaded before the game (`src/ui/text/Typography.ts`). Typography roles (display 28/600, heading 16/600, section 13/600, body 12/400, button 12/500, label 12/500, number 12/500, tooltip 11/400, small 10/400) via `typo()` in `UITheme`; line height measured with Thai stacked marks; no letter spacing; smooth text (sprites stay nearest-neighbour); name input uses the same font. Replaced ZF #2ndPixelus (2026-11-20; original kept in art-source only). Fallback: Noto Sans Thai / Leelawadee UI / Tahoma. |

## Verified in browser (dev server)

- 32 px item icons (2026-11-23): the Rusty Dagger, Old Cloth Armor (ชุดผ้าเก่า, id still `armor_worn_cloth`) and both
  skill scrolls use PixelLab-generated 32x32 transparent PNGs with hard alpha (`public/assets/items/...32x32.png`;
  the old 16x16 files are kept on disk, unreferenced). Every item icon is drawn at a whole-number scale from its own
  size (bag, equipment, item details: `iconScale`; hotbar / assignment: `hotbarIcons.wholeScale`; notices: 32 px box,
  so 32 px icons 1:1 and the 16 px potion x2). Item notices are 38 px tall (text notices 24), at most 4 shown.
  Checked in the browser: notices, bag, equipment slots and details panel; `npm test` 303/303

- Character creation screen loads, no console errors
- Gender / hairstyle / hair colour / outfit selection update the preview and sprite ID
- Name validation: empty, too short and invalid-character names are rejected with a message
- Create Character transitions to the map; selected appearance spawns on the spawn tile
- All 8 WASD directions: correct facing + walk animation; equal distance travelled per direction; idle on release
- Collision: player stops at the shrine and shows idle while pushing against it
- Boundaries: player stops at the south and west map edges
- Esc -> creation (previous selections and name restored) -> create again works (scene restart)
- Loading architecture: only the logo + standing sheet are fetched before creation; the walk sheet on entering
  the map; duplicate requests share one fetch; a missing file fails cleanly; 3 game/creation cycles keep
  texture count, display-list size and registered characters constant; culling hides nothing on screen and
  never affects collision; production build has no overlay unless `?debug`
- Ruined house: enter through the doorway, stop flush at back/front/side walls, exit through the SE gap;
  drawn in front of back walls when inside, behind them (walls fade) when standing behind the house
- Expanded city (2026-11-20): automated walk with real WASD input from the spawn through all five zones and back
  (16 legs, ~109 s of walking, never stuck): city gate, stone house, courtyard, plaza around the monument,
  district lane, stone hall, timber and ruined houses, the arcade, chapel nave and side door, graveyard, cloister;
  pushing into collapsed houses, house walls, the monument, the altar and all map edges stops the player; inside a
  house the player is between back and front walls, behind the bell tower / collapsed hall those fade; minimap
  shows the long map with the player dot; update + render ~2.6-3.2 ms per frame anywhere on the map (about 1,100
  of 3,969 static images drawn after culling). `npm test`: navigation flood fill with the player collision box -
  all 3,311 walkable tiles reachable, every zone reachable, enterable ruins enterable, collapsed ruins sealed
- Character Status: level-1 derived values match the spec (since the 2026-11-24 rebalance: ATK 6/6/6, HP 100, SP 20, DEF 1,
  MDEF 0.5, HIT 104, FLEE 103, ASPD 11, Crit 5% / 150%, Material Find 0%); + stages points, CANCEL / X / Esc discard,
  CONFIRM applies and saves; base capped at 99, no overspending (also re-checked at confirm); status survives a
  page reload (same name, any letter case); corrupted / out-of-range saves are repaired or backed up; UI clicks
  never move the player and Esc closes the window before leaving the map; DEV buttons absent in a production
  build without `?debug`

- Localization: new player starts in Thai (`lang="th"`); Settings -> English switches every visible text at once
  (creation screen, Settings, input placeholder) and saves it; reload restores English; switching back to Thai in
  game updates HUD and an open Status window (incl. pending `+N`, preview caption, summary); Settings opens from the
  HUD menu icon (tooltip), Esc closes it before leaving the map; Thai text checked at 2-4x magnification (marks
  stacked correctly, no clipping); fallback system font checked (`?nofont`); `npm test` 12/12
- Kanit typography: creation screen, Settings (Thai / English), HUD, name plate and Status window checked at 2x
  in both languages - Thai vowels / tone marks correct, button captions centred, no clipping or overlap after
  moving stat descriptions clear of the wider labels and the panel-title underline below descenders

- Jitter fix (character + name plate): all 4 Drifters (male bald / mohawk, female bald / straight bangs) and a
  Thai name, walking in 8 directions, measured frame by frame - screen position moves only forward while walking
  (0 back-and-forth steps within a walk; was up to 41 in 2 s), name plate offset from the feet constant in every
  frame, static and walk frames share one top-left and scale x0.982, all drawn positions whole pixels; moving
  monsters and the creation preview unaffected; `npm test` 45/45

- Zone 5 city wall (2026-11-20): walked from the spawn to the gate front and into the moved chapel, out its side
  door, to the graveyard and the district with real input (never stuck); pushing into the gate, the gatehouse
  tower, the breached and intact wall sections and sliding along the wall all stop the player at row 2.2 / 3.2;
  the minimap shows the gate, plaza and spawn surroundings close-up; `npm test` 56/56

- Monster sprites (2026-11-21): preview (`?monsters`) checked frame by frame - attack frame 5 starts the VFX (stomp at the feet, bite at the jaws in all 4 facings), hit frame 1 red with outlines / transparency intact, death holds its last frame and ignores further commands; in game 10 Void Mites + 4 Mutant Wolves spawn (none rejected), walk / idle with facing changes, labels on the root; `npm test` 66/66 (imported sheets byte-identical to the packs, feet on the root in every frame, corners transparent, timing / contact / tint frames in range, facing mapping)

- Combat (2026-11-21): real mouse clicks in the browser - ground click walks along the found path (walk clip,
  facing), clicks on the minimap and the status panel do not move the player, clicking a Void Mite targets it,
  the player walks into range and attacks: 24 > 18 > 12 > 6 > 0 HP in 4 hits of 6, the mite retaliated
  (2 bites of 5), died (death clip at the corrected scale), +5 EXP, target cleared, no console errors.
  Mutant Wolf balance is covered by unit tests only (not played in the browser in that session).
  `npm test` 75/75

- Skill scrolls / Dark Avian quest (2026-11-23): real mouse clicks through the whole scroll tutorial - Roland's
  intro with the Dark Avian picture on line 9, scroll received on line 10, spotlight Inventory > scroll > USE
  (learned, Inventory closes) > Skill button > Power Thrust > ASSIGN HOTKEY > slot 3 (Skill window closes, line 14),
  hunt 0/10 with the gray arrow; key 3 without a target says so; a real Dark Avian kill counted; at 10/10 the
  check mark, a click on Roland paid exactly 150 EXP with no dialogue, marker and path gone. Heal: USE on a second
  Power Thrust scroll refused (already learned, nothing used), Heal learned and assigned through K, +38 HP at
  125 max HP, full-HP and cooldown notices. Save -> load kept skills, hotbar skill entries, quest and scrolls.
  Power Thrust damage was not confirmed live (the test character, Lv 1, missed / died against Lv 5 Avians); the
  200 % rule is the unchanged `PLAYER_ATTACKS.drifter_lv1`. `npm test` 302/302

- Auto Play (2026-11-23): the AUTO button opened the settings; drag sort, radius slider and unchecking a monster were
  saved at once; X with the window open started it; it hunted the nearest selected Void Mite inside the circle with
  Power Thrust + basic attacks (+20 EXP), then stood still; Heal at low HP, then a potion; a provoked unselected
  monster was answered (counter-attack); a manual move was not overridden; death turned it off. `npm test` 314/314

- Q / W potion slots (2026-11-23): the potion training's ASSIGN HOTKEY put the potion on Q (no slot window, 20 kept),
  pointed at Q, then Roland's last part opened; Q at full HP used nothing, Q at 40 HP healed +50 (one used); W
  (empty) and A / S / D / W did nothing (no movement); a ground click walked 2.8 tiles; manual Q and Auto Play at
  the same instant used ONE potion; Auto Play with Q empty used none from the bag, with Q set one at <= 50 %, none
  at full HP; a click on a monster targeted it, on Roland opened his turn-in. `npm test` 324/324

## Planned early game (design notes - NOT implemented)

- The first map will hold 5 monster species; only Void Mite and Mutant Wolf exist so far.
- Progression on this map: player level 1 to 10.
- The city gate at the far end of Zone 5 becomes the entrance to the city; class advancement happens after
  entering the city.
- Not started on purpose: the other 3 monsters, the city transition, class advancement, quests and story.

## Pending systems (future milestones)

Not in scope for Milestone 01, intentionally not implemented:
multiplayer / networking, login / accounts, database persistence, combat, EXP / leveling gameplay, skills,
inventory, equipment, monster AI / chasing / combat / HP / loot / respawn, quests, audio, monetisation.
(Monsters exist as wandering visual entities only - see "Monster system".)

Prepared for (not implemented): combat-idle / attack / cast / pick-up / death animations using only
NE / SE / SW / NW (`ACTION_DIRECTIONS`), production character sheets via `CHARACTER_SPRITE_MANIFEST`.

Design-doc content waiting for later milestones: Drifter beginner class (max level 10), six level-50 classes
(Vanguard, Blightbreaker, Outrider, Voidweaver, Zealot, Stalker), passive skill tree, skill-book unlocks,
level 50+ mutation subclasses.

## Technical decisions

1. **Full pre-rendered sprites, no layering.** An appearance resolves to one sprite ID and one texture.
   The mockup generator paints hair/outfit into a single flat sheet at generation time only, as a stand-in
   for the real art; runtime never stacks layers. Only viewed combinations are generated.
2. **Sheet contract:** 64x64 frames, 4x2 grid of static directions: row 0 = S, SE, E, NE; row 1 = N, NW, W, SW.
   Feet on the canvas root line (32, 57) - approved Sprite Forge art; mockups are measured. The order was verified on the first production sheet (frame 7 = SW is only a slight turn).
   Mockup W / SW / NW frames are mirrors of E / SE / NE; production art has unique frames.
3. **Coordinates.** Logic runs in continuous tile (ground) space; `IsoProjection` converts to world pixels
   (`x = ox + (tx - ty) * 32`, `y = oy + (tx + ty) * 16`). The map is never treated as a square screen grid.
4. **Movement mapping.** W/A/S/D are screen directions (up/left/down/right). Diagonal key combos follow the
   tile axes, which suits grid paths and walls. Speed is normalised in ground space, so on-screen vertical
   motion is half as fast as horizontal (correct isometric foreshortening).
5. **Separation of concerns.** `KeyboardMovementInput` (keys) -> `PlayerMovement` (pure, Phaser-free movement +
   collision) -> `PlayerController` (orchestration) -> `AnimationController` (clip selection) / `CharacterView` (sprite).
6. **Collision.** Square footprint (radius 0.22 tiles) tested against blocked tiles at its four corners,
   x and y resolved separately for wall sliding; steps are capped at 1/30 s to prevent tunnelling.
7. **Depth sorting.** Ground tiles in a back-to-front layer; props and characters use their screen Y as depth.
8. **Art pipeline.** Mockups are painted at half resolution and upscaled x2 (nearest), giving one consistent
   pixel density. Everything is registered under stable keys so real assets replace mockups without code changes.
9. **Name input** uses a native HTML `<input>` through Phaser's DOM layer (supports Thai IME, clipboard).
10. **Map size** 30 x 120 tiles (5120 x 2728 px world). The original 30 x 30 map is rows 90-119; spawn tile
    (14, 118) at the south end of the south road. Projection: +col = down-right, +row = down-left on screen, so the
    screen's upper-right is the -row axis - the direction the map was extended. Original coordinates are shifted
    with `fromOriginal()` (also used by the monster spawn table).
11. **Walk-in structures** (`src/world/structures/`). A building is data (`StructureBlueprints.ts`): wall pieces on
    tile edges, corner posts, decals. Back walls are tall, front walls ruined low (classic iso cut-away). Each piece
    is its own sprite + collision box. Screen-Y sorting alone cannot order a character against thin walls, so
    `StructureLayer.resolveDepth` classifies each overlapping piece as behind/in front with a separating-axis test in
    tile space and clamps the character's depth between them. This works per character, so it scales to many actors.

- Dungeon HUD: layers, text and bars line up with the frames (checked with 3x / 4x pixel snapshots, no blur);
  the Status icon opens the window with a real click without moving the player; HP / SP update live after a
  confirmed VIT / INT allocation; coordinates and minimap follow the player; 10 monster dots tracked; leaving and
  re-entering the map rebuilds the HUD with the same object and texture counts (no leaks)

- Starter characters (Sprite Forge): all four Drifter looks (male bald / mohawk, female bald / straight bangs) load
  their approved static sheets (only those four requests, all 200) and show the right art in all 8 directions in the
  preview; in game the walk sheet plays 6 frames per direction at 125 ms on the matching row in all 8 directions and
  returns to the static frame of the last facing on release; new characters save as Drifter (profile in localStorage),
  a reload pre-fills creation, an existing name is restored unchanged; Esc -> creation -> re-enter works

## Known issues

- The dev-only Vite 5 / esbuild dev server has an npm audit advisory (moderate). Production dependencies report
  0 vulnerabilities. The fix needs Vite 7, which requires Node 20.19+ (current machine: 20.11).
- Phaser's Canvas fallback is configured (`Phaser.AUTO`) but was not separately exercised; testing ran on WebGL.
  In Canvas mode, additive glow blending may look slightly different.
- Mockup characters are deliberately crude; NE/NW (and SE/SW) differ only by mirroring.
- First production sheet: body pixels have alpha 252-253 (not 255) and ~1,300 very faint (alpha 1-30) dark
  edge/speck pixels, typical of a resampled export. Not visible on the dark map; clean in the source art if needed.
  Its SW frame (7) is turned only slightly and reads close to the S frame.
- Character size uses a non-integer nearest-neighbour scale (x0.982 for the Sprite Forge masters; the old
  per-figure 54 px rule only for sheets without a body master), so an occasional pixel row / column is dropped.
  A new body master (e.g. another body type) needs one entry in `BODY_MASTERS` (the scale test lists it).
- UI text is rendered by Phaser and is scaled with the canvas, so it looks soft/blocky at large window sizes.
- The HUD pack targets 1664x940; the game is 960x480, so the art is shown at half size (pinned per screen edge).
  1-px bevel details that fall between sampled pixels are kept only on dark panel areas.
- UI text is rendered into the 960x480 canvas and scaled with it, so it looks soft at large window sizes
  (the trade-off for readable, non-pixel text).
- The map name "Ashen Crossroads" is kept in English in the Thai UI until an official Thai name exists.
- The DOM name input uses the font through CSS (smooth browser rendering, not pixel-snapped).
- Progress is kept only in save files the player exports; there is no autosave and no warning when the browser tab is
  closed or reloaded.
- Passive tree: Power Strike and Recovery are stored skill modifiers only - Power Thrust and Heal exist now but do not
  read them yet.
  The icon sheet is an AI-painted
  pixel-art image on a slightly drifting ~12 px grid; the import re-samples each icon to that grid (crisp, 21-27 px)
  - a cell straddling two painted pixels can pick the neighbouring colour, so tiny details may differ from the sheet.
- Death: the only spawn point is the start of the game (`world/SpawnPoints`); respawning onto another map is not supported yet. No chat exists:
  the dead-state gate already allows only 'chat'. The ghost uses the frame of the facing at death, so a death while
  facing away shows the ghost from behind.
- Combat art: only the Mohawk Blonde Drifter has exported combat sheets; the Sprite Forge export still records
  dagger_thrust `impactFrame: 5` - the game applies the global frame-4 rule (re-export to update the record). The
  thrust (attack trail) VFX is pending. Skills have no SP cost; skill cooldowns are not saved (a reload clears them).
- EXP: the 15-20 minute Level 10 target is a design estimate (needs play tests with the Tutorial Quests). Current combat
  formulas are the early prototypes (damage = ATK - DEF, min 1; crit x critDamage %, never misses; hit % =
  75 + HIT - FLEE clamped 5-95); the DEF-ratio / 1000-based formulas are design notes only, not implemented.

## Next development steps

1. Commission / produce the first production character sheets and register them in the manifest.
2. Replace mockup tiles and props; consider authoring maps in Tiled and loading the JSON into `MapDefinition`.
3. Add a pixel bitmap font for crisp UI text.
4. Introduce the action-animation sheet contract (NE/SE/SW/NW) ahead of combat.
5. Define the server-authoritative data model before networking (character store -> API client).
6. When a second map exists: register it in `MapRegistry`, call `maps.prepare()` near entrances and
   `maps.enter()` on transition (see PERFORMANCE_GUIDELINES.md).
7. Hook future systems into the status foundation: leveling calls `CharacterStatusService.setLevel()`; combat reads
   `CharacterStatusService.derived()`; equipment / passives fill `status.bonus`; the server replaces `StatusSaveStore`
   and re-validates allocations with the same rules (`StatAllocationDraft.commit`).
8. Implement `RemoteCharacterRenderer` / `InterestManager` from `src/multiplayer/contracts.ts` once networking starts.

## Male Side Swept hairstyle (Sprite Forge export, 2026-11-25)

**Exported art** (approved, unchanged): `public/assets/characters/male/side_swept_<colour>/{base,drifter}/` for blonde, black, silver, brown and red.
- Per variant: static 8-direction sheet (256x128), walk sheet (6x8, 125 ms) with its metadata, and an info JSON.
- Drifter: `combat/` with `combat_idle`, `dagger_thrust`, `self_heal_cast`, `hit_reaction` and `unarmed_punch`, plus `male_side_swept_<colour>_drifter_combat.json`.
- Exported by the forge scripts `export_game_characters.mjs --only ... --append-registry` and `export_game_combat.mjs`.

**Registry / loading**
- `SpriteForgeCharacters.ts`: 10 variants appended (now 18); the existing entries are unchanged.
- `PlayerCombatArt.ts`: the 5 Side Swept combat sets are registered.
- `unarmed_punch` is a new optional action: its sheet and per-facing animations load when an export has it. **Used since 2026-11-26:** every swing (basic attack and Power Thrust, manual and Auto Combat - one path, `CombatSystem.playerAttack`) picks its clip from the weapon slot at that moment (`combat/WeaponAttackClip`: empty = `unarmed_punch`, dagger = `dagger_thrust`; equip / unequip counts from the next swing). The same clip times the hit (`playerImpactDelayMs` / `playerSwingMs` take it): frame 4, 300 ms - the punch has the thrust's 8 x 100 ms in all 15 sets. An export without the punch keeps its thrust; appearances without combat art (Bald) keep the standing frame.

**Character creation**
- Male hairstyles: Bald, Mohawk, Side Swept.
- New "Hair Colour" row (สีผม / Hair Colour): 5 buttons for Side Swept; for Mohawk and Bald the fixed colour is shown as text.
- Rules: `StarterCharacters.STARTER_HAIR_COLOR_IDS` / `starterHairColors()` / `hairColorFor(hairstyle, requested)`. An unavailable colour falls back to the hairstyle's default.

**Save / Load**
- Appearance ids are stored unchanged.
- Side Swept in every colour passes the save-file check (approved sprite), and an unsupported colour is still refused.

**Tests:** 454/454, plus typecheck and build. New or updated:
- starter rules and colours;
- profile round trip;
- save-file round trip;
- 18 registry variants;
- body/scale pairs vs bald;
- combat sets including `unarmed_punch`.

**Verified in the dev server**
- Creation preview in all 5 colours.
- A red Side Swept character entered the game: walk, `dagger_thrust`, `combat_idle` and `hit_reaction` played in real combat (a Void Mite was killed).
- Every exported sheet loaded at the expected size.
- All 10 walk sheets loop 6 frames in 8 directions.
- All 100 combat animations (5 colours × 5 actions × 4 facings) play their full frame count and complete.

## Mohawk (Spike) and Straight Bangs in every hair colour (Sprite Forge export, 2026-11-26)

**Exported art** (approved, unchanged)
- Male Mohawk (forge Spike) in black, silver, brown and red, plus female Straight Bangs in black, silver, brown and red, each in base and Drifter (16 new variants).
- Each variant: static 8-direction sheet, walk 6x8 at 125 ms plus walk metadata, and an info JSON.
- Drifter combat sets:
  - Mohawk in all 5 colours: `combat_idle`, `dagger_thrust`, `self_heal_cast`, `hit_reaction`, `unarmed_punch`.
    - Blonde gets a revision `male_spike_blonde_drifter_combat_r2.json`: the same 4 sheets (byte-identical) plus `unarmed_punch.png`. The r1 JSON stays on disk.
  - Straight Bangs in all 5 colours: the 5 actions plus the 1-frame `combat_stance`.
- Forge exporters:
  - `export_game_characters.mjs --only ... --append-registry`;
  - `export_game_combat.mjs`, which takes `GENDER=female` and `--revision rN`.

**Registry / loading**
- `SpriteForgeCharacters.ts`: 16 variants appended (34 in total); existing entries unchanged, Side Swept included.
- `PlayerCombatArt.ts`: 15 combat sets (Mohawk ×5, Straight Bangs ×5, Side Swept ×5).
- Optional actions are now `unarmed_punch` and `combat_stance`.

**Character creation:** Mohawk and Straight Bangs offer the 5-colour row (like Side Swept); Bald stays "-".

**Save / Load:** every hairstyle with hair in every colour round-trips through profiles and save files, and an unsupported colour is still refused.

**Tests:** 471/471, plus typecheck and build. New or updated:
- starter colours;
- profile and save-file round trips for all 3 hairstyles;
- 34 registry variants;
- body/scale pairs vs bald for the new colours;
- combat sets and events;
- the combat cache lifecycle counts the optional sheets.

**Verified in the dev server**
- Creation preview of Mohawk and Straight Bangs in all 5 colours.
- All 20 new static / walk sheets load at the expected size, and every walk row loops 6 frames in 8 directions.
- All 220 combat clips (Mohawk 5 × 5 actions × 4 facings, Straight Bangs 5 × 6 actions × 4 facings) play their full frame count and complete.
- A female Straight Bangs Red character entered the game: walk played, and all 32 of its animations were registered.

## Male Middle Part hairstyle (Sprite Forge export, 2026-11-27)

**Exported art** (approved, unchanged)
- Male Middle Part in blonde, black, silver, brown and red, each in base and Drifter (10 new variants): static 8-direction sheet, walk 6x8 at 125 ms plus walk metadata, and an info JSON (`public/assets/characters/male/middle_part_<colour>/`).
- Drifter combat sets for all 5 colours: `combat_idle`, `dagger_thrust`, `self_heal_cast`, `hit_reaction`, `unarmed_punch` (same frame counts and timing as the other male Drifter sets).

**Registry / loading**
- `SpriteForgeCharacters.ts`: 10 variants appended (44 in total); existing entries unchanged.
- `PlayerCombatArt.ts`: 20 combat sets (Middle Part ×5 added).

**Character creation**
- Male hairstyles: Bald, Mohawk, Side Swept, Middle Part, with the 5-colour row for Middle Part.
- The hairstyle row now sizes its buttons from the slot count: up to 3 slots keep the old 84 px buttons; 4 slots use 68 px buttons in the same panel span (x 178-468). Thai and English captions fit ("Middle Part" 62 px).

**Save / Load:** Middle Part in every colour round-trips through profiles and save files (approved-sprite check covers it).

**Tests:** 494/494, plus typecheck and build. Updated: starter hairstyles / colours / appearances, Drifter sheet paths, 44 registry variants, body/scale pairs vs bald, combat art for Side Swept + Middle Part, save-file and profile round trips, labels, unarmed punch on all 20 combat sets.

**Verified in the dev server**
- Creation screen: 4 male hairstyle buttons inside the panel (Thai and English), Middle Part preview in the chosen colour.
- All 10 static / walk sheets load at 256x128 / 384x512, and each has 8 walk animations of 6 frames.
- All 100 Middle Part combat clips (5 colours × 5 actions × 4 facings) are registered with the exported frame count, timing and looping.
- A Middle Part Silver character entered the game: walk played in all 8 directions; thrust, punch, heal and hit played to the end in SE/SW/NE/NW; combat idle looped; no console errors.
- Not committed.

## Male Slicked Back and Long Middle Part hairstyles (Sprite Forge export, 2026-11-27)

**Exported art** (approved, unchanged)
- Slicked Back and Long Middle Part in blonde, black, silver, brown and red, base + Drifter (20 new variants): static 8-direction sheet, walk 6x8 at 125 ms + walk metadata, info JSON (`public/assets/characters/male/{slicked_back,long_middle_part}_<colour>/`).
- Drifter combat sets for all 10: `combat_idle`, `dagger_thrust`, `self_heal_cast`, `hit_reaction`, `unarmed_punch`. Male Drifter stance stays combat_idle frame 1.

**Registry / loading**
- `SpriteForgeCharacters.ts`: 20 variants appended (64 in total). `PlayerCombatArt.ts`: 30 combat sets.

**Character creation**
- Male hairstyles: Bald, Mohawk, Side Swept, Middle Part, Slicked Back, Long Middle Part (all with the 5-colour row).
- With 5+ hairstyle slots the row becomes a 2 x 3 grid (94 px buttons, small captions, y 180 / 206) between the gender and hair-colour rows; 3 or 4 slots keep the earlier one-row layouts. Longest caption: "Long Middle Part" 75 px. Female still shows Bald + Straight Bangs.

**Save / Load:** every new look round-trips through profiles and save files.

**Tests:** 514/514, typecheck, build. Updated starter lists, sheet paths, 64 registry variants, scale pairs, combat art, save-file / profile round trips, labels, punch on all 30 combat sets.

**Verified in the dev server**
- Creation screen in Thai and English with the 2 x 3 grid; previews follow hairstyle and colour.
- All 20 new static / walk sheets load (256x128 / 384x512, 8 walk anims x 6 frames); all 10 new combat sets ready with 100 full clips.
- A Long Middle Part Red character: walk in 8 directions, thrust / punch / heal / hit to the end in SE/SW/NE/NW. A Slicked Back Black character entered the world on a fresh load with no errors and no failed requests.

## Female Bob, Ponytail, Twin Buns, Fluffy Curls and Long Side Part; arrow selector rows (2026-11-27)

**Exported art** (approved, unchanged - no regeneration)
- Every approved female hairstyle in the Sprite Forge is now in the game: Bald and Straight Bangs (already there) plus Bob, Ponytail, Twin Buns, Fluffy Curls and Long Side Part, each in blonde, black, silver, brown and red, base + Drifter (50 new variants): static 8-direction sheet (256x128), walk 6x8 at 125 ms + walk metadata, info JSON (`public/assets/characters/female/<hairstyle>_<colour>/{base,drifter}/`). Base statics are assembled 1:1 from the approved per-direction assets; Drifter statics are the approved sheets.
- Drifter combat sets for all 25: `combat_idle`, `dagger_thrust`, `self_heal_cast`, `hit_reaction`, `unarmed_punch`, `combat_stance` (150 sheets, rows SE / SW / NE / NW; every row cross-checked against the approved per-direction asset). Bob's Self-Heal is the re-approved revision 2 (`_r2` sheet and metadata).
- Export path: the forge scripts `export_game_characters.mjs` / `export_game_combat.mjs`, run from a scratch copy with the 50 female variants added and the combat script picking the latest `_rN` sheet. The Sprite Forge folder itself was not modified (its own scripts still need those two additions before the next re-export from there).

**Registry / loading**
- `SpriteForgeCharacters.ts`: 50 variants appended (114 in total). `PlayerCombatArt.ts`: 55 combat sets.
- `StarterCharacters`: female hairstyles Bald, Straight Bangs, Bob, Ponytail, Twin Buns, Fluffy Curls, Long Side Part (5 colours each; 57 starter looks in total). An unavailable hairstyle now falls back to the gender's first hairstyle with hair (Mohawk / Straight Bangs, as before). `TRIAL_OUTFIT_IDS` (`drifter`, `basic`), `trialAppearance()`, `allTrialAppearances()`.
- Male hairstyles and every existing look are unchanged.

**Character creation - arrow selector rows**
- Gender, Hairstyle, Hair Colour and Trial Outfit are each one row: a compact dark bar with a left arrow, the current value centred, a right arrow (`ui/SelectorRow`, layout and stepping in the pure `ui/selector/SelectorCycle`). All four bars are 260 x 28 on one column (x 200-460), 44 px apart, and the name field continues the same column and gap (y 146 / 190 / 234 / 278 / 322). The button grids are gone; the rest of the screen is unchanged.
- Arrows step one option left / right and wrap; hover lights the arrow, a press nudges it. With a single option (Bald's hair colour) the arrows are dimmed and inert and the value shows "-". Hair Colour shows a swatch of the colour in front of its name.
- Every arrow press updates the preview and the sprite id at once. Switching gender keeps the hairstyle slot (Bald stays Bald) and the colour; switching hairstyle keeps the colour picked last (also across Bald).
- Trial Outfit (was "Outfit Preview") changes only what the preview wears (Drifter / Basic); a new character always starts in the Drifter outfit. Standing sheets of the current gender (all hairstyles, colours, both outfits) are prefetched.

**Save / Load:** unchanged format. Every new look round-trips through profiles and save files (the approved-sprite check covers them); looks saved earlier are restored exactly as they were.

**Tests:** 541/541, typecheck, build. New `tests/creationSelectors.test.ts` (arrow stepping and wrap, row layout and spacing, the 5 new hairstyles x 5 colours x 2 outfits on disk, all 6 combat sheets per set with their sizes, trial outfit never saved, save / load round trips, scene wiring, Thai / English names). Updated: starter lists and fallback, sheet paths, 114 registry variants, punch on all 55 combat sets, save-file looks, labels.

**Verified in the dev server**
- Creation screen (Thai): the four rows with real clicks on the arrows (gender > female, hairstyle > Bob, colour wrap to red). Then every female look through the arrow handlers - 7 hairstyles x colours x both trial outfits = 62 previews, each showing its own approved 256x128 sheet and sprite id; all 52 male looks the same way. Bald: colour arrows inert.
- In game: a Twin Buns Black character created with Trial Outfit on Basic entered the world in the Drifter outfit. For all 30 female hair sets (6 hairstyles x 5 colours): standing + walk sheets load (256x128 / 384x512) and all 6 combat sheets with their 24 facing animations (720 in total) have the exported frame counts.
- Save > load: a save with Long Side Part Silver was parsed, restored and entered the game with that look and its combat set; thrust and heal frames drawn on the character. No console errors.

## Attack animation lock (2026-11-27)

**Problem:** a target that stepped out of reach during a swing was chased at once - the walk took the sprite back and cut the attack clip. A click, the joystick, a new target or switching Auto Play off cut it too.

**Rule now** (`combat/AttackLock`, pure, unit-tested; every class, weapon clip and attack - basic and attack skills):
- A swing that has started plays to the end of its last frame. From its first frame the character is held: no chase, no turn, no step, no other clip, no second swing.
- The lock is a clock on the combat clock, like the hit timing (never the playback): swing clip length / ASPD time scale (800 ms at authored speed; shorter when the attack interval is shorter - it never outlasts the interval, so attack speed is unchanged). It always runs out; appearances without combat art are held just as long.
- When it ends the target's distance is looked at afresh (`targetStep`): still out of reach = chase (re-planned on that frame, not after the 350 ms re-plan interval); back in reach = no chase, the next swing follows by the attack interval.
- Hit frame 4, damage, MISS when out of reach on the hit frame, impact / red stab VFX, attack interval, SP and skill cooldowns are untouched.

**What waits for the swing instead of cutting it** (nothing is thrown away):
- A walk (click, portal, Auto Combat's walk back) and the joystick: `PlayerController.hold()` keeps the path / direction and follows it when the hold ends; a joystick let go meanwhile does nothing.
- Another target: the swing still lands on the monster it was aimed at (`clearTarget` no longer drops the pending hit or resets the clip; a kill by that swing keeps the new target), then the new target is approached.
- An NPC: `NpcInteraction` takes a `free` check - the walk / conversation start after the last frame.
- Self-Heal: `castSelfSkill` returns `'queued'` (nothing paid yet); `CombatSystem.onSwingEnd` casts it before the next swing by the normal rules, then its own cast lock holds. For Auto Combat a queued heal counts as that tick's recovery.
- Auto Play switched off: target, queued skill and path are dropped; a swing already playing ends first.
- Power Thrust already replaced the NEXT swing - unchanged, and its swing is locked like any other.

**Death overrides:** `defeat()` and `respawnAt()` drop the swing at once (`dropSwing`: pending hit, effect, lock, hold); a queued heal is dropped; a conversation drops only the pending hit (the clip ends by itself). Being held never protects the player - monsters hit as before.

**Tests:** 548/548, typecheck, build. New `tests/attackLock.test.ts`: lock length for every appearance / attack / clip / attack speed (hit frame inside the lock, lock never longer than the interval), the clock (ends once, odd frame times, clear), `targetStep`, a frame-by-frame loop with a moving monster (leaves and stays away: held, then chase; leaves and returns: never chased, interval unchanged), one swing at a time at 5 attack speeds, death, an NPC request during a swing, wiring. Updated: Auto Play stop wiring, red stab cleanup, heal port.

**Verified in the dev server** (game stepped at 16 ms frames, Mohawk Blonde, unarmed punch; Void Mites):
- Basic attack, target moved 4 tiles away 200 ms in: all 8 frames shown over 800 ms, no step, no path, MISS on the hit frame; chase started on the frame the lock ended. Target back in reach before the end: never chased, swings 1408 ms apart (interval 1400).
- Power Thrust: 8 frames, hit at 304 ms (11 damage vs 5), red stab shown, target out of reach 350-500 ms: no chase.
- In a swing: ground click (hit landed at 304 ms, walk began at 800 ms, destination reached), another monster targeted (hit on the first, then walked to the second), joystick held (walk began at 800 ms) and let go early (no walk), Self-Heal (SP and HP unchanged during the swing, cast 800-1600 ms with all 8 cast frames, next swing at 1600 ms).
- Death 200 ms into a swing: lock, hold, pending hit and clip gone at once; respawn clean.
- Auto Combat, 60 s + 90 s against wandering / chasing monsters (in the second run a target was knocked 2.5 tiles away during every third swing): 76 swings, every one played all 8 frames for 800 ms, 0 frames with movement in a swing, hold and lock always in step; a target out of reach during a swing 14 times - chased 9 of 9 times it was still out of reach at the end, 0 of 5 when it was back. Level 1 > 3, never stuck; switching Auto Play off left the character idle with no target. No console errors.

## Map object system upgrade: per-instance mirroring, hi-res environment assets, import pipeline, editor (2026-11-28)

**Root cause of the old mirroring limit:** orientation belonged to the object TYPE, never to the placement. `MapObjectPlacement` was `{ type, col, row }` and nothing else, and `MapLayout.placeObject` read footprint, collision and depth box straight from `MAP_OBJECTS[type]` with no transform. A mirrored look therefore needed a second id (`city_wall_y`) written by hand in four closed, compile-time tables: `TextureKeys.objects` (the id union), `MAP_OBJECTS` (footprint swapped by hand: 3 x 2 -> 2 x 3), `OBJECT_ART` (fallback size) and `HANDMADE_OBJECT_ART` (`flipX` + a hand-mirrored `anchorX`). The engine had no rule for what a mirror does to a footprint, a mask, an anchor or a depth box - so a building with a walkable lot, an off-centre anchor or an asymmetric shape could not be mirrored at all.

**The rule now** (`world/objects/ObjectGeometry`, pure): the projection is `worldX = (x - y) * 32`, `worldY = (x + y) * 16`, so Flip X on screen is exactly swapping the tile axes. A mirrored placement is drawn with Flip X and its footprint, collision mask, solid boxes, ground anchor and depth box are transposed (`mirrorSpec`; mirroring twice is the original). One catalog entry and one texture serve both orientations.

**Schema** (full reference: `docs/environment-assets.md`):
- Placement (`MapObjectPlacement`, map data): `type, col, row` + optional `mirror`, `variant`, `offsetX`, `offsetY`, `scale`. Absent = legacy behaviour.
- On disk (`world/objects/MapObjectData`): `{ format: "xenoblight-map-objects", version: 2, mapId, objects }`; version 1 and bare arrays load as they are; defaults are never written; `canonicalPlacement` rewrites `city_wall_y` as `city_wall` + `mirror: true` (same object - checked).
- Asset (`world/objects/EnvironmentAssets`, catalog `environmentAssets.json` - empty at the time; it now holds Dawnkeep's generated set, see the next section): `id, category, texture { path, width, height }, display, anchor (source px), offset, mirror (flip | variant | none), footprint, collision ("footprint" | "none" | { mask, boxes }), groundAnchor (tiles), depth { box, bias, fade }, layers [{ id, plane: sorted | ground | overhead, crop, box, fade }], variants { id: { texture, anchor, display, offset, transposed, mirroredBy, layers } }`.
- Built-in props (`MAP_OBJECTS`) gained the same optional fields on `MapObjectSpec`: `mask`, `boxes`, `anchor`, `depth`.

**What changed in the engine:**
- `MapLayout`: placements resolve through `ObjectRegistry.resolveObject` (type + variant + mirror -> the instance's oriented spec); tile masks, fractional boxes, a configurable ground anchor and depth box; `placementProblem`, `previewObject`, `addObject` / `removeObject` on a loaded map (`revision` grows; `Pathfinder` drops its cache). `ObjectInstance.spec` is the PLACED spec.
- `IsometricMap`: one sprite per layer per instance (`ObjectVisual.resolveVisual`: flip, origin = the mirrored ground pixel, display scale = display / source, visual offsets, layers as real texture frames); `addObject`, `removeObject`, `previewObject`. `DEPTH.Overhead` for overhead layers.
- `StructureLayer`: `register(..., bias)`, `unregister`, `relationsAt`; the depth test moved to `StructureGeometry.depthRelation` / `clampDepth` (pure, tested). Depth rule unchanged: characters, monsters and NPCs sort by ground position against each object's depth box.
- Source size, display size and footprint are independent; 32 x 32 .. 512 x 512, any aspect ratio; nothing is shrunk into a slot; nearest neighbour at whole pixels (no smoothing anywhere).
- Legacy ids `city_wall_y` / `city_wall_broken_y` still work; their specs are now `mirrorSpec` of the base.

**Import pipeline:** `node tools/import-environment-asset.mjs <png> [--id --category --footprint WxH --anchor x,y --display WxH --mirror --collision --variant id=png --dir --sidecar --dry-run]` copies the PNG byte for byte and upserts its definition (defaults measured from the pixels; a sidecar JSON - the hand-over format for PixelLab / Environment Forge exports - wins over them); `--check` validates the catalog against the files. A map's manifest requests the textures of the environment assets it places (`environmentArtAssets`). No engine change per asset.

**Map object editor** (developer tool, `world/editor/*`; since moved to the password-protected `/map-editor/` page - see the last section): Place / Walk modes, Original / Mirrored, variant, live preview that depth-sorts against the player like a placed object, per-instance offset and scale, definition editing for environment assets (display scale, anchors, footprint, clickable collision mask, depth box, bias, fade, mirror mode), overlays (footprint, collision, depth box, anchor), undo, Load PNG (drafts an asset), copy / download / load the map objects document, copy the asset definition. Placeholder assets (32 x 32 crate, 96 x 160 tree with an overhead canopy layer, L-shaped 256 x 224 house, 512 x 512 keep, a signpost with a dedicated mirrored texture) are painted at runtime in the editor only - never files, never in the catalog. No browser storage, nothing saved by itself.

**Tests:** 566/566 (548 + 18 in `tests/mapObjects.test.ts`), typecheck, build. Covered: mirror maths; `city_wall` mirrored == legacy `city_wall_y` (spec, drawing, texture); both maps' object lists, blocked tiles and quarter-tile collision samples equal to hashes recorded BEFORE the change; asymmetric mask original vs mirrored (exact blocked set, point-for-point transposed collision); fractional boxes, anchor and depth box mirrored; directional variants and `mirror: none`; 32 x 32 .. 512 x 512 validation and decoupled display size; visuals (flip origin, offsets, scale, layers); pathfinding round buildings in both orientations and into mask notches; runtime add / remove restores the grid exactly; depth relation from every side; save / load round trips (both real maps), legacy v1 data, malformed data refused; the import tool end to end with a generated 512 x 512 PNG in a temp folder; editor model; wiring.

**Verified in the dev server:**
- Layout preserved: for both maps every object sprite's texture, position, origin, flip, scale and depth hashed before and after - identical on desktop and in `?mobile=1` (Ashen 244 sprites, Dawnkeep 605).
- Editor on desktop (1500 x 820): real clicks placed an original and a mirrored L-house (the player did not walk); blocked tiles `####/####/##..` vs `###/###/##./##.`; notches walkable; 512 x 512 keep drawn 512 x 512 on 36 tiles; scaled / offset crate; mirrored signpost drew its `sw` texture unflipped; the tree's canopy over the player.
- Depth: 111 standing positions round the original house, the mirrored house and the keep - wherever the building and the player overlapped on screen (108), the player's depth was on the right side of the building's (0 wrong).
- Movement: walked behind the mirrored house, into both notches, to a goal inside a wall (stopped at the nearest free tile) - never inside collision. Combat: attacked a Void Mite on the far side of the mirrored house (walked round, hit it). Auto Play (real START): 40 s among 7 placed buildings, 3 kills, 52 tiles walked, 0 samples inside collision.
- Editor edits: mask toggle, footprint clamp, display scale 0.5 (sprites 128 x 112, footprint unchanged), anchor shift moves the sprite only; Dawnkeep's 463 map-level objects saved, removed and loaded back 463 / 463; Load PNG 512 x 384 (nearest filter), 600 x 100 refused; right-click remove + undo; F4 and `?mapeditor`.
- Mobile (`?mobile=1`, 740 x 360): maps identical, no editor, walking and depth behind / in front of a Dawnkeep house correct, no console errors. Browser storage untouched.

**Known limitations:**
- Two orientations only (original / mirrored). A flip also mirrors lighting and lettering baked into the art - use a `variant` for those.
- Layers are rectangular slices of one image; each sorted layer has one depth box. A building whose open notch faces AWAY from the viewer needs a `depth.box` or layers, otherwise a character in the notch sorts by ground line against the box centre.
- Walk-in buildings made of wall pieces (`StructureBlueprints`) and wall runs are not mirrorable through this system - map objects only.
- Non-integer display scales draw uneven pixel rows (nearest neighbour; the existing Dawnkeep buildings already do).
- Environment assets have no smoke / glow extras yet; one texture per asset (no atlas).
- Editor: maps are still defined in code - an exported document has to be wired into a map by hand (`withMapObjects`); built-in props' definitions are code (only orientation, offset and scale are editable per placement); objects placed at runtime are not on the minimap, NPC depth is computed once, and it does not stop you placing an object on a monster or the player.

## Dawnkeep environment and visual overhaul: generated PixelLab art, both orientations (2026-11-28)

**Supersedes the "Dawnkeep (first town)" row above for everything visual.** The map's size, roads, zones, wall ring
positions, both gateways, the arrival tile and the exit portal are unchanged; every OBJECT of the town was replaced.
Not committed, not deployed.

**Art** (sources, generation log and scripts: `art-source/environment/dawnkeep_v2/`, README there): 86 environment
assets (`dk2_*`, 95 texture files, 1.8 MB) generated with PixelLab `create_image_pro` - 53 calls, 785 generations. One
54-colour palette and one style anchor for the whole set; a 2:1 isometric block guide per building fixes the camera
and the footprint; light from the upper left everywhere; hard-edged alpha (0 or 255); drawn 1:1 (no scaling).
- Landmarks: keep (512 x 512), gothic church with bell tower (448 x 512), town gatehouse with an open arch, citadel
  gatehouse (its own art along y), plaza fountain.
- Buildings, each with a dedicated other-direction image (door on the left-facing wall, same light - never a flip):
  timber house, stone cottage, inn, forge, townhouse, storehouse, barracks, burned ruin, ruined cottage; plus a
  one-way gabled house and a roofless stone ruin (the only building that is flipped).
- Fortifications: wall segment and breached segment, each along x and along y (generated, not flipped), wall tower,
  roofed citadel tower.
- Props (candidate sets): 4 dead trees, 4 firs, 4 oaks, 6 rocks, 4 fences, 2 wells, 4 market stalls, 3 lanterns,
  2 braziers, 2 banners, 3 knight statues, 8 crate / barrel piles, 4 carts, 4 barricades, 4 rubble heaps, 8 gravestones.

**Integration** (data only - no engine change): `environmentAssets.json` holds the 86 definitions, written by
`art-source/environment/dawnkeep_v2/build.mjs` through `tools/import-environment-asset.mjs`. A building's ground
anchor, collision box and depth box come from its measured base (bottom corner pixel + size in tiles); its lot is
whole tiles and stays walkable round the base. Walls, towers and the fountain block whole tiles. The gatehouses block
only their two piers: the passage under the arch is open (one lane on the road's centre).

**Map** (`world/maps/Dawnkeep.ts`, rewritten; 699 objects, no blueprint structures, no wall runs, no procedural
props): 77 buildings - 71 in 22 town blocks (20 in ruins) + 6 in the citadel. A building on a block's east edge stands
as drawn (door +x, on the street along rows); one on its south edge is placed `mirror: true` (door +y, its dedicated
art). 24 buildings and 57 wall pieces are mirrored this way, 175 props / trees are plain mirrors. Deterministic picks
(a hash of block and slot) keep neighbours different. Castle: keep 6 x 6 facing the gate, three barracks, forge,
storehouse. Plaza: fountain, 8 stalls, lanterns, statues, carts. Church quarter: church 4 x 8 (door in the tower's
south face), fenced graveyard. `DAWNKEEP_GATE` is now the lane under the arch (col 47); new exports
`DAWNKEEP_GATEHOUSE`, `DAWNKEEP_CASTLE_GATE(HOUSE)`, `DAWNKEEP_TOWN_BUILDINGS`, `DAWNKEEP_CASTLE_BUILDINGS`.
`MapRegistry`: Dawnkeep loads exactly the textures its placements draw (`environmentArtAssets`); the old
`dawnkeep/` sprites and the mockups are no longer loaded there (the files and their definitions are kept).

**Tests:** 565/565, typecheck, build. `tests/dawnkeep.test.ts`: the six tests about the old sprites were replaced
(town make-up and variety; collision = measured base, mirrored or not; gatehouses; block layout, door streets,
orientation art, neighbours apart; every texture on disk at its size, alpha 0 / 255, loaded once, shipped pixels =
generated pixels). `tests/mapObjects.test.ts`: Ashen's fingerprint unchanged; Dawnkeep's wall ring and gateways stand
on the same tiles.

**Verified in the dev server:** Dawnkeep loads (699 objects, 95 textures, nearest filter, whole pixels, scale 1, no
console errors) on desktop and in `?mobile=1`. Walked: arrival -> under the main gate arch -> the exit portal warped
to Ashen as before; plaza road -> citadel gate -> barracks door -> back out; east street -> church door; across the
plaza round the fountain; a goal inside the church ended beside it - 0 samples inside collision. Depth: behind the
keep the player is drawn under it and the keep fades; in front, over it; in the gate passage the player is behind
the gatehouse in its back half and in front in its front half. Ashen Crossroads: sprite hash identical to before,
Auto Play (real START) 25 s - 1 kill, 0 samples inside collision; no Dawnkeep texture is loaded there.
Screenshots (native 960 x 540): `review/dawnkeep-v2/01..17_*.png`.

**Known limitations:**
- The old Dawnkeep sprites (`public/assets/environment/dawnkeep/`, `DawnkeepArt`, `dk_*` in `MAP_OBJECTS`) are
  unused but still in the repo and the build (232 KB) - removing them is a separate clean-up.
- Collision boxes were measured by eye on overlays (a few px of tolerance); a building whose two directions differ
  slightly in size shares one box.
- The inn's mirrored image has small smoke puffs painted over its chimneys (static).
- The town is denser than before (1:1 sprites are larger than the old 0.7x ones): some eaves overlap a neighbour's
  roof on screen; depth order is by ground position, so it reads correctly, but it is tight in the citadel.
- No NPCs, shops or quests were added (unchanged scope); monsters do not spawn in Dawnkeep.

## Map Object Editor moved to a standalone, password-protected page (2026-11-28)

The editor is no longer part of the game. Not committed, not deployed.

- **Game runtime:** the F4 shortcut, the `?mapeditor` flag, the on-demand import and every editor line were removed
  from `GameScene` (it has no reference to the editor). Nothing under `src/` outside `src/world/editor/` imports it,
  so the production build - one input, `index.html` - contains no editor code or page (checked: no editor chunk, no
  editor strings and no password in `dist/`).
- **Page:** `http://localhost:5173/map-editor/` (dev server only). `map-editor/index.html` +
  `src/world/editor/standalone.ts` boot the game through its own entry, open a map directly (`?map=<id>` or the
  selector in the top bar: map, Reload, **Logout**) and attach the existing `MapObjectEditor` to the running game
  scene from outside (its world clicks go to the editor first; it is updated after each frame; it re-attaches after a
  map change or a warp). The editor itself is unchanged apart from its close button, which the page hides.
- **Authentication, server-side** (`tools/map-editor/auth.mjs`, a Vite `configureServer` middleware with
  `apply: 'serve'`): the password is the `MAP_EDITOR_PASSWORD` environment variable (`.env.local`, ignored by Git;
  `.env.example` has the name only; no `VITE_` prefix, so it never reaches client code). `POST
  /map-editor/api/login` compares digests in constant time, answers with a random 256-bit session token in an
  HttpOnly, SameSite=Strict cookie, and locks a client out for 30 s after five wrong tries. Without a valid session:
  the page route returns the login screen (401; `tools/map-editor/login.html` - logo, the game's palette, no editor
  code), every editor module (`src/world/editor/**`, also via `/@fs/`) and every `/map-editor/api/*` route returns
  401. `POST /map-editor/api/logout` forgets the session; sessions also end after 8 h or a dev-server restart. No
  password configured = closed (503).
- **Tests:** 571/571, typecheck, build. New `tests/mapEditorAuth.test.ts` (password check, lock-out, expiry, logout;
  guarded paths; the gate with and without a session; no secret in any served / built / committed file and
  `.env.local` untracked; the game holds no editor).
- **Verified in the dev server:** game page - plays as before, F4 and `?mapeditor` do nothing, editor modules 401,
  game modules 200. Editor page - login screen; a wrong password is refused ("Wrong password."), the right one opens
  the editor (cookie not readable by script); Dawnkeep loaded with the panel and overlays; a real click placed an
  object in Place mode (the player stayed), Walk mode walked; map document v2; switching to Ashen re-attached the
  editor; Logout returned to the login screen and the modules answered 401 again; the game page works without a
  session. Browser storage untouched.
- **Limits:** the editor exists only on the dev server (there is no hosted editor); sessions live in the dev server's
  memory; the game's source modules are served unauthenticated by the dev server as always - only the editor's are
  gated.

## Map Object Editor: Select mode; no gameplay interface on the editor page (2026-11-28)

Upgrade of the standalone editor (`/map-editor/`). Not committed, not deployed. Authentication unchanged.

- **Select mode** (`MapObjectEditor`, modes Place / Select / Walk): a click selects an object on the map (front-most
  sprite pixel under the pointer; a building faded by the game is seen through; else the footprint under the
  pointer) and highlights it (tint + outlined footprint, blocked tiles, depth box, ground point). Dragging moves it
  on the tile grid - the same whole-tile snapping as placing; it lands only where it fits, else it goes back.
  Orientation (Original / Mirrored, variant) and Instance (offset X / Y, scale) edit the selected object; a mirror
  keeps the ground point, and mirroring twice returns the object to its tiles. Delete button and Delete key remove
  it; Escape (or Deselect) deselects, and during a drag puts the object back.
- **How an edit is applied** (`world/editor/ObjectEditing.ts`, pure): the object is taken off the map and its changed
  placement is placed through the map's own add / remove, so collision, footprint, ground anchor and depth sorting
  are rebuilt by the code that places any object. An edit that does not fit restores the object exactly. The history
  is data (`add` / `remove` / `change` with placements), so **Undo** covers placement, deletion, movement and every
  property change, and a step that can no longer be undone changes nothing. Save / Load is the existing map objects
  document: it writes the placements as they are after the edits.
- **No gameplay interface in the editor** (`core/GameplayUi.ts`, `world/editor/editorRuntime.ts`): the editor page
  calls `disableGameplayUi()` before the game's entry is evaluated. `GameScene` then never launches `GameUIScene`
  (status panel, hotbar, minimap, menu buttons, Status / Inventory / Equipment / Skills / Passive Tree / Auto Play /
  Settings windows, quest tracker, tutorials, dialogue and all their shortcuts), creates no name plate (`GameHud`),
  begins no tutorial quest and registers no Esc handler - prevented at initialization, not hidden. A capture-phase
  key listener on the page stops every key before the game's keyboard handling (typing in the panel still works);
  Delete and Escape are the editor's. The game never calls `disableGameplayUi()` (asserted by a test), so the normal
  game is unchanged.
- **The Status-window bug** (switching maps opened Status with no way to close it): the gameplay interface no longer
  exists on the editor page, so nothing can be opened by a click or key there, on any map change.
- **Also fixed while testing:** a click on the map now takes the keyboard from the panel's fields (the canvas never
  takes focus by itself), so Delete works right after typing a scale / offset.
- **Tests:** 578/578, typecheck, build (no editor code in `dist/`). New `tests/mapEditorSelect.test.ts`, against the
  real map model: move (grid snapping, collision / footprint / anchor / depth box follow, old lot freed), moves that
  do not fit change nothing, mirror / variant on the same ground point, scale / offset change the drawing and never
  the collision, delete + undo, a whole session undone step by step, Save -> Load equals the edited map; and the
  wiring of the gameplay-interface switch.
- **Verified in the dev server** (real clicks and keys): editor page - only `GameScene` runs, `GameUIScene` is never
  started, no HUD; T / I / K / P / X / 1-3 / Esc / Tab / Enter open nothing; six map switches in a row (Dawnkeep <->
  Ashen) never start the UI; Select mode: select + highlight, drag-move of a blocking barricade (old tiles free, new
  tiles blocked, depth updated), a move onto another object refused, mirror (2 x 1 -> 1 x 2, collision transposed),
  scale and offset typed in the fields, Delete key and Delete button, Undo of each, Escape (also mid-drag), map
  document copied and loaded back with the edits; Walk mode walks. Game page - HUD, quest tracker, hotbar, minimap;
  I / K / P / T open their windows and Esc closes them; no editor. Editor modules still answer 401 without a
  session. Browser storage untouched.

## Map Object Editor: Save to project - edited maps load in the game (2026-11-28)

Not committed, not deployed. No map layout was changed: the saved-maps file is empty.

- **File:** `src/world/maps/data/savedMapObjects.json` - for each saved map, its complete list of map-level objects
  (a map objects document), one object per line. Committed like source; bundled into the game build.
- **Game** (`world/maps/SavedMapObjects.ts`, `MapRegistry`): a map that is in the file is played with its saved
  objects, any other map with the layout its definition builds; the textures requested follow the objects actually
  played. Saved objects that cannot be played are never loaded (built-in layout + a logged reason). The game only
  reads the file.
- **Editor:** **Save to project** and **Remove saved** (asked twice) in the Map data section, with a line saying
  whether the game loads saved objects for the open map. The page saves through `POST /map-editor/api/save-map` /
  `discard-map` and then tells the running page what the file holds, so Reload / a map change in the editor shows
  the saved map without a page reload. A map with editor placeholders, or one the game could not load, is refused
  before anything is written.
- **Dev server** (`tools/map-editor/savedMaps.mjs`, wired in `auth.mjs` and `vite.config.ts`, `apply: 'serve'`): the
  routes exist for a logged-in editor session only (401 otherwise); the document is rebuilt field by field, the file
  is replaced whole (temp file + rename), other maps in it are kept, and a file the server cannot read is never
  overwritten. The server's own write does not hot-reload the open pages; any other change to the file does.
- **Tests:** 586/586, typecheck, build. New `tests/savedMapObjects.test.ts`: the game plays saved / unsaved maps
  correctly and falls back on unplayable data; strict reading of the file; the file in the project holds only real,
  playable maps without placeholders; the server store (format, replace one map, discard, refusals); the routes with
  and without a session; an editing session on the real Dawnkeep saved through the store and loaded by the game;
  wiring.
- **Verified in the dev server:** Dawnkeep - a barricade moved and mirrored in Select mode, Save to project (real
  click): 699 objects written, the editor page not reloaded; Reload in the editor and a full page reload both open
  the saved map; the game page plays it (object at its new tiles, flipped, collision moved, HUD normal); Remove
  saved (two clicks) empties the file and the built-in layout is back; both routes answer 401 without a session.
- **Limits:** saving exists on the dev server only; an open game page reads the new file on its next reload; once a
  map is saved, edits to its object list in code (`Dawnkeep.ts`) are not played until "Remove saved"; the
  code-layout tests (`tests/dawnkeep.test.ts`) keep testing the built-in layout, the saved one is checked for being
  loadable.

## Desktop control schemes: Mouse + Keyboard / Keyboard Only; 8-tile target lock (2026-11-28)

Not committed, not deployed. Built on top of the uncommitted attack-lock and map-object work (untouched).

**Selection.** The first time the game is entered on desktop a modal window asks: **Mouse + Keyboard** or **Keyboard
Only** (`ui/ControlSchemeWindow`, layout in `ui/ControlSchemeLayout`; the player cannot be fought while it is open,
Esc / window hotkeys / the tutorial spotlight wait for the choice). The choice is saved in the local settings record
(`xenoblight.settings.v1`, field `controlScheme`, still version 2; missing = never chosen) and restored on later
visits. In-game Settings has a **Controls** row (desktop only) that changes it at once - no restart: the UI scene is
rebuilt like a UI-scale change, so labels, hints and their icons follow. Never shown, read or offered on mobile.
Rules: `settings/ControlScheme` (pure), state: `settings/ControlSchemeSetting`.

**Controls**

| | Mouse + Keyboard | Keyboard Only |
|---|---|---|
| Move | left click on the ground (path) | W up, A left, S down, D right (screen directions; two keys = diagonal) |
| Target | click a monster | automatic: nearest living monster within 8 tiles (name highlighted) |
| Basic attack | click a monster | Space on the locked monster |
| Talk to an NPC | click the NPC | Space with the NPC in talking reach (as the mobile action button) |
| Target skill (Power Thrust) | key 1-8, then click the monster (target-select mode) | key 1-8: goes off on the locked monster |
| Self skill (Heal) | key 1-8 | key 1-8 |
| HP Potion / SP Potion | Q / E | Q / E |
| Windows | T, I, K, P, X (Auto), Esc | the same |

The SP potion key moved from **W to E** in both schemes (`hotbar/PotionSlots`; labels, tutorials and the Auto Combat
window say E). In Keyboard Only the mouse still works where it always did (windows, dialogue buttons, world clicks).

**Keyboard Only movement** (`input/KeyboardControls`, pure): the held keys (KeyboardEvent.code, so any layout) become
one ground unit direction (`screenInputToGroundVector`) handed to `GameScene.steer()` every frame - the joystick's
own path, so speed (3.6 tiles/s, a diagonal is not faster), collision, the attack-swing hold
(`PlayerController.hold`) and the Self-Heal cast lock (`steerAfterCast`) are the walk's own. Opposite keys cancel.
Keys are read by `GameUIScene` only in Keyboard Only, never while typing (`isGameKey`), with Ctrl / Alt / Meta, or
with a window, a conversation, the leave dialog or a tutorial spotlight in front; they let go on blur / pause.

**Automatic target lock** (`combat/TouchTargeting`, shared by mobile and Keyboard Only): `TARGET_LOCK_RANGE` = **8
tiles** for both (was 3 on mobile). Nearest living monster acquired; kept while alive and inside the radius; another
taken when it dies, disappears or leaves; a monster being fought stays the lock. Selecting never attacks or casts.
The radius is only an acquisition radius: the weapon reach and skill cast ranges are their own.

**Skill targeting is data** (`skills/SkillTargeting`, pure; `targeting` / `castRange` on every skill definition):
`enemy` uses the locked monster, `direction` faces it first, `ground` takes its tile, `self` / `self_area` need
none. `resolveLockedCast` refuses a cast without a living locked monster or beyond the skill's own `castRange`
before anything is paid (no SP, no cooldown; notices "No monster in range" / "Target is out of skill range"). Only
Power Thrust (`enemy`, no cast range: delivered by the normal attack, which walks into weapon reach) and Heal
(`self`) exist; no directional / ground skill, no Earthshatter, no Class 1 skill was added - a future one states
its mode and range in its definition and is cast in the marked branch of `GameScene.useSkill`.

**Wording** (`i18n`): `keyboard.<key>` overrides `<key>` in Keyboard Only (like `touch.<key>` on mobile, which
wins) - the move hint becomes "Use W A S D to move. Press Space near an NPC to talk." with a key-caps icon; TH + EN.

**Tests:** 594/595 (see below), typecheck, build. New `tests/controlScheme.test.ts` (9 tests): scheme rules, the
settings record (round trip, restart, kept by language / UI scale), W A S D directions / diagonals / unit speed /
cancelling, key conflicts and typing, the 8-tile lock, data-driven skill targeting and refusals, wording in both
languages, the window layout, scene wiring. Updated: `mobileTouch` (8 tiles, lock wiring), `potionSlots` (E),
`featureLocks` (hint icon), `uiScale` (settings shape), two test titles.
The one failing test is `tests/dawnkeep.test.ts` "Dawnkeep: ... registered": `savedMapObjects.json` now holds a
Dawnkeep saved from the map editor (2026-11-28 18:08), so the registry no longer returns the code layout the test
compares with. Not part of this task and not touched.

**Verified in the dev server** (game stepped at 16.67 ms frames, Ashen Crossroads, Void Mites; browser storage left
as found):
- Desktop, empty storage: the selection window (TH and EN); choosing saves the scheme, a reload does not ask again.
- Keyboard Only: W / A / S / D and the four diagonals move in the right screen direction at exactly 3.6 tiles/s
  each, stop on release, W + S stands still; an obstacle stops the walk (footprint stays free); lock acquired
  inside 8 tiles with no attack (target HP unchanged after 1 s); Space walked into weapon reach (1.23 / 1.25 tiles)
  and swung; W held during a swing: 0 movement for the swing's 46 frames, then walking; the lock moved to another
  monster when the target died, without attacking it; Q drank the HP potion, E the SP potion, W none; key 1 (Power
  Thrust) queued on the locked monster 4.5 tiles away, SP paid and cooldown started only when the swing went off in
  reach; key 2 (Heal) with D held: 0 movement during the cast, walking on after it; nothing within 8 tiles: key 1
  and Space say "No monster in range", SP and cooldown untouched; Space next to the quest NPC opened the
  conversation, W A S D do nothing while talking, with Settings open, in a focused text field or with Ctrl held;
  a blur lets the keys go.
- Settings > Controls switched to Mouse + Keyboard without a restart: hint and icon back to the mouse, lock
  released, W A S D / Space do nothing, E drinks the SP potion (W does not), key 1 enters target-select mode, a
  ground click walks, a monster click attacks.
- Mobile (`?mobile=1`), with a saved desktop scheme and with empty storage: no selection window, no Controls row,
  touch wording, keys do nothing, joystick and sword as before; the lock now reaches 8 tiles (acquired at 7.9).

**Limits / notes:** conversations and windows are still advanced with the mouse in Keyboard Only (only movement,
targeting, combat and talking to an NPC are keyboard-driven); the mobile target HUD (name + HP) is not shown on
desktop - the highlighted name is the indicator; mobile drag-to-aim for ground skills is not implemented.

## Background music: Main Menu and Dawnkeep tracks; sound settings (2026-11-28)

**What existed before:** nothing - no audio code, no sound files, no volume / mute settings (`src/` had no audio,
sound or music module and the settings record held only language, UI scale and control scheme). This task therefore
added the minimum: a music (BGM) system on Phaser's own sound manager and three sound settings in the existing
settings record. No sound effects, no new music, nothing else.

**Tracks and rules** (`src/audio/BgmRules.ts`, pure):

| Track | Plays | File (runtime) |
| --- | --- | --- |
| `main_menu` | Main Menu and Character Creation - one track across both, it never restarts between them | `public/assets/audio/bgm/main_menu.ogg` |
| `dawnkeep` | The Dawnkeep map only (`MAP_BGM`); every other map (Ashen Crossroads) is silent | `public/assets/audio/bgm/dawnkeep.ogg` |

- Each screen says what it is: `playSceneBgm(SCENES.MainMenu)` / `(SCENES.CharacterCreation)` in their `create()`,
  `playSceneBgm(SCENES.Game, this.mapId)` in `GameScene.create()` (every start of the scene: a new game, a loaded
  save, a portal to another map, a restart). `bgmForScene` turns that into a track or silence. A new map's music is
  one line in `MAP_BGM`.
- `BgmDirector` (pure state machine) decides what the **one** music voice does: load the wanted track, wait until
  the browser allows sound, fade the old track out over `BGM_FADE_MS` = 1000 ms, stop it, start the new one and fade
  it in over 1000 ms. Asking for the track that already plays changes nothing; a track that is fading out when it is
  asked for again fades back in from where it is. A track that fails to load stays silent and is tried again the next
  time a screen asks. Death / respawn do not restart the scene, so the music is untouched.
- Never two voices: the director starts a voice only when none exists, and the player stops any voice before it
  creates one (voices are created in one place).

**Player** (`src/audio/Bgm.ts`, installed once by `installBgm(game)` in `main.ts`; the standalone map editor never
installs it and stays silent): uses Phaser's `WebAudioSoundManager` - its audio context, its unlock after the first
key / click / touch (`locked`), its pause while the game is in the background, and its master stage.
Chain: looping `AudioBufferSourceNode` (`loop = true`: the Web Audio loop is sample-exact) -> fade gain -> music
channel gain (Music Volume) -> Phaser's master stage (Master Volume / Mute; later sound effects will follow these
too). Fades are linear ramps scheduled on the audio clock, so a busy frame (a map being built) cannot make them
stutter; volume / mute changes settle within about 30 ms (no click). Without Web Audio there is no music and no
error. Tracks are fetched and decoded when a screen first asks (also before the unlock, so the music starts at the
first gesture) and dropped when no longer wanted - three minutes of decoded stereo is about 70 MB, so at most the
wanted track and the one fading out are in memory.

**Sound settings** (new - there were none): `src/settings/AudioLevels.ts` (pure) and `AudioSetting.ts` (live value,
change listeners), saved in the same record (`xenoblight.settings.v1`) as an optional `audio` field
`{ master, music, muted }` - absent until the player changes something, so older records and the other settings'
tests are unchanged. Master Volume and Music Volume: 0-100 % in steps of 10, defaults 100 % / 70 %; the gain is the
square of the percentage (perceptual). Mute silences the master stage. `SettingsWindow` shows three rows on every
screen (Main Menu, Character Creation, in game; desktop and mobile): Master Volume `- 100% +`, Music Volume
`- 70% +`, Sound On / Muted (TH + EN: `settings.masterVolume`, `musicVolume`, `soundLabel`, `soundOn`,
`soundMuted`). The window is 84 px taller (tallest: 398 of the 428 px a window may use).

**Files and encoding**

- Sources (never shipped, never edited): `art-source/audio/bgm/MainMenuBGM.wav` (32.5 MB, 177.48 s) and
  `DawnKeepBGM.wav` (33.7 MB, 184.00 s), both 48 kHz 16-bit stereo PCM, byte-identical copies of the files the
  project owner supplied. Details: `art-source/audio/bgm/README.md`.
- `node tools/encode-bgm.mjs` (ffmpeg with libvorbis; `FFMPEG=` points to the executable) rebuilds the runtime
  files. This machine has no ffmpeg on PATH; the copy bundled with Streamlabs OBS (ffmpeg n7.1.1) was used.
- Runtime: OGG Vorbis, 48 kHz stereo, libvorbis VBR `-q:a 6`: `main_menu.ogg` 3.74 MB (about 177 kbit/s, 177.33 s),
  `dawnkeep.ogg` 3.85 MB (about 176 kbit/s, 183.85 s). Decoded length is exact to the sample.
- Fallback: `main_menu.m4a` 4.11 MB and `dawnkeep.m4a` 4.26 MB (AAC-LC 192 kbit/s). Safari on iOS / macOS before
  18.4 cannot decode OGG Vorbis; there (`game.device.audio.ogg` false), or when an OGG fails to decode, the `.m4a` is
  loaded instead (`bgmFormats`). A browser that plays OGG never downloads it.
- Loop preparation, the only change to the music: the masters start with about 0.2 s of silence and end on a
  non-zero sample (a faint tick if looped as is), so the encoder cuts the first 0.15 s (silence only), fades the
  first 5 ms in and the last 20 ms out. No normalisation, no resampling, no crossfade.

**Tests:** 605/606, typecheck, build. New `tests/bgm.test.ts` (11 tests): scene / map rules; the director (nothing
before the unlock, Main Menu <-> Character Creation keeps the voice, 1 s fade out then fade in, fade back in without a
restart, failed loads, 4000 random requests / unlocks / loads / time steps never give a second voice and never keep
an unneeded track in memory); sound levels and the settings record (round trip, kept when another setting is saved,
absent when never changed); the shipped files (OGG Vorbis + M4A under `public/`, no WAV there, sources in
`art-source/`); scene / player / settings-window wiring. No existing test was changed.
The one failing test is still `tests/dawnkeep.test.ts` "Dawnkeep: ... registered" (`savedMapObjects.json` holds a
Dawnkeep saved from the map editor) - not part of this task and not touched.

**Verified in the dev server** (the signal was measured at the master output with an analyser, and every started /
stopped buffer source was counted independently of the game; browser storage left as found - empty):
- Main Menu: the track starts by itself with a 1 s fade-in. Main Menu <-> Character Creation three times: one voice,
  never restarted, playback position continuous (drift 0).
- Looping: the live voice was recorded across its real loop point (177.33 s): the level falls into the track's own
  ending (-28 -> -50 dB), continues into the intro (-51 -> -40 dB over 2 s) with no silent gap and no step (largest
  sample step near the loop 0.0009, against 0.013-0.063 elsewhere in the music); still the same voice. Both tracks,
  OGG and M4A, rendered offline through the loop point with the same mechanism: step at the wrap <= 0.00035, exact
  sample counts (8 511 840 / 8 824 800 frames).
- Entering the world (Ashen Crossroads): the output falls smoothly from -26 dB to silence in about 1.1 s while the
  map loads, then the voice stops and its data is dropped. Ashen -> Dawnkeep: the Dawnkeep track starts and fades in,
  keeps playing; death and respawn in Dawnkeep: same voice; Dawnkeep -> Ashen: fades out, silence; a restart on the
  same map: untouched; seven map changes 300 ms apart: never more than one voice, ends on the right track; back to
  the Main Menu from Dawnkeep: Dawnkeep fades out, stops, the menu track starts in the same instant.
- Settings while playing (real clicks): Music 70 -> 40 %: -27 -> -37 dB; Master 100 -> 80 %: -39 dB; Muted: silent,
  the voice keeps running; unmuted and restored: -28 dB. Saved at once as
  `{"version":2,"language":"th","audio":{...}}`.
- Autoplay: with the audio context suspended and Phaser locked (as a browser does before the first gesture) nothing
  started for 4 s (track already loaded, no error); the first click started the wanted track with its fade-in.
- Mobile (`?mobile=1`): the same unlock, menu <-> creation, world, Dawnkeep, Ashen and back to the menu - one voice
  throughout; a suspended context came back with the same voice on a `touchend`.
- Fallback: with every `.ogg` request failing, the game fetched `dawnkeep.m4a`, decoded it to the same length and
  played it.

**Not verified / limits:** nobody listened - levels, fades and loop points were measured, not heard. No real iOS or
Android device: the autoplay lock was simulated in a desktop browser, and whether Safari honours the AAC priming /
padding exactly at the loop point is unknown (both ends of the tracks are silent there, so at most a few
milliseconds of extra silence). The loop is technically seamless, but the music itself ends with a fade and begins
with a soft intro - it is not a bar-to-bar loop. Phaser pauses all audio while the window is in the background
(its default). The two WAV sources add 66 MB to the repository when committed.

## Class level cap: Drifter Lv.10 (2026-11-28)

**Rule** (`progression/ClassLevelCaps`, pure, unit-tested): one table decides how far a class levels - `drifter` 10, every other class 50 (`ADVANCED_CLASS_LEVEL_CAP`, the Class 1 cap; a class gets its own entry when it needs another). Never above the game maximum.
- Every EXP source goes through `CharacterStatusService.awardExp` (kills in `CombatSystem.onKill`, quest rewards in `QuestRewards`; `gainExp` is the same call). Below the cap it levels up as before; the EXP that would cross the cap is discarded; at the cap nothing is gained or stored (EXP stays 0, the status is not even touched) - so no level-up, stat point or passive point follows. A kill at the cap shows no "+EXP"; Gold, drops and quest kill counts are unchanged.
- EXP bar: full, with `MAX LEVEL` (`hud.expMax`).
- Announcement: `CharacterStatusService.onLevelCapReached` fires for the one award that reaches the cap (never when a save that is already there is loaded). `ui/notifications/CenterAnnouncement` shows it in the middle of the screen in the selected language (`notices.levelCap`, class name from `classes.*`) for 5 s with a smooth fade in / out (`AnnouncementTiming`: 400 ms in, 600 ms out). Same look as the banners; Graphics + Text only, so it takes no input - movement and combat go on.
- Save / load: unchanged format. A capped character loads as Lv.10 / 0 EXP and stays capped. A file holding more EXP than its level needs levels up only to the cap. A Drifter saved above Lv.10 before caps existed keeps its level and points, holds 0 EXP and gains nothing more (never lowered).
- Class change (`classes/ClassChange`, added later - see the Vanguard Instructor section): only the class id decides the cap, so a Lv.10 Drifter with 0 EXP who becomes a Class 1 character goes on from Lv.10 / 0 EXP towards Lv.50 with nothing to convert.

**Tests:** 613/613, typecheck, build. New `tests/levelCap.test.ts` (caps table, award rule incl. overflow and nonsense amounts, a Drifter through the service - announced once, nothing changes afterwards, Gold goes on -, save / load incl. older saves and a changed class id, bar and texts in Thai / English, announcement timing and layout, wiring: the only EXP callers).

**Verified in the dev server** (desktop, Thai): Lv.9 at 99.67 % killed a Void Mite: "+20 EXP", "LEVEL 10!", the bar reads MAX LEVEL, 27 stat points, passive reward level 10, the announcement on screen while move / attack stay allowed, gone after 5 s. Further manual kill and 40 s of Auto Combat (5 kills) at the cap: only "+1 Gold" shown, level / EXP / points unchanged, no second announcement. A quest-sized award (150) at the cap: 0 gained. Save > load: Lv.10 / 0 EXP, capped, no announcement. Not checked in the browser: the English text on screen and the mobile layout (both covered by unit tests only).

## Vanguard - Class 1 foundation, assets, passive tree, skills, buffs, Retaliation (2026-11-28)

Full notes, the status audit, the balance comparison, the missing assets and the open design decisions: `docs/vanguard.md`.

**Scope kept:** no class change (no NPC, dialogue, quest, menu), no Vanguard weapon item, no skill scroll, no Skill EXP, no
Lv.50+ progression, no Mutation / boss skills, no new art, Sprite Forge untouched, no PixelLab. A Vanguard exists only as a
code-made test character (`src/dev/VanguardFixture.ts` - nothing in the game imports it). Normal play is unchanged.

**Assets** (`tools/export-vanguard.mjs`, reads the forge only): 57 approved looks (26 male, 31 female: every approved hairstyle
x 5 colours + Bald), each with static 8 directions, walk 6x8 and 14 combat sheets (7 Greatsword, 7 Sword & Shield) - 912 PNG
assembled 1:1 from 4,106 approved manifest records (latest revision, SHA-256 checked); 9 approved VFX (18 sheets; Earthshatter
r2). Frame counts, frame times, impact / reaction frames, anchors, offsets, draw order and facing rows come from the forge
metadata (`src/assets/vanguardAssets.generated.json`); male and female share one timing.

**Class** (`classes/ClassDefinitions`): Vanguard = Class 1, Lv.10-50, Greatsword / Sword & Shield, Base Status of the design
(HP 480, SP 75, ATK 30, DEF 15, MDEF 6, HIT 106, FLEE 103, ASPD 12 / 15) as the class constants of the GLOBAL formulas - the
Drifter's old constants became its class base, the formulas are unchanged. No per-level growth was added (the game already
gives 3 stat points per level and +2 HIT / FLEE). Level cap 50; 1 passive point per level (10 at Lv.10, 50 at Lv.50, nothing
beyond). MAX LEVEL bar and the cap announcement are the existing ones. Save files accept any registered class.

**Passive tree** (`passives/VanguardTree`): all 64 nodes with the design's names, effects, rank limits and level
requirements, one shared pool, the 64 supplied icons (atlas in `public/assets/ui/passive_tree/vanguard/`). Prerequisites: only
what the design states (root; weapon sides from their Mastery; basic / buffs from the root; levels) - none invented. The
existing Passive Tree window draws it as a 19 x 7 grid (Greatsword left, Sword & Shield and Retaliation right, Martial Mastery
above the root, buffs below), with ranks, requirements, effect texts, points left and spent. Weapon nodes act only with their
weapon in hand; ranks stay through weapon switches. Effects are data: derived-stat bonuses (now also percent of a stat) and
modifier keys (`skills/SkillMods`: damage, crowd bonus, SP cost, cooldown, ignore DEF, hit count, cast range, area, buff
duration / strength, counter, damage reduction).

**Skills** (`skills/VanguardSkillData`, `SkillMath`): the 8 skills with the exact Lv.1-5 tables; weapon requirement; single /
front band / leap / around; skill levels 1-5 stored with the learned skills (nothing raises them yet). In combat a skill is its
own swing: its approved clip at authored speed, the animation lock for the whole clip, the hit on the clip's approved impact
frame, the VFX on its approved frame - all on the combat clock; SP and cooldown are paid only when the swing starts; invalid
casts (wrong weapon, out of range, blocked leap, no target) are refused first. Areas: 3x1 -> 3x2 (Grand Crescent / Grand
Tempest), 3x3 -> 5x5 (Cataclysm / Grand Shockwave), Earthshatter range 3 -> 4 (Titan's Leap) - range and area are separate.
Earthshatter leaps along a checked straight line (never through or into collision) and lands on the impact frame; its VFX is
anchored at the landing. VFX follow the footprint (own 3x2 / 5x5 sheets where approved, Earthshatter x 5/3 about its anchor,
Crescent Slash on both rows); the character and weapon are never scaled.

**Buffs** (`combat/Buffs`, `BuffService`): War Cry (+% Melee ATK) and Iron Will (+% DEF / MDEF), 15 SP / 120 s / 30 s, level
values and passive duration / strength bonuses; never stacked with themselves, both at once, kept through weapon switches,
ended by the clock. Auras (`BuffAuraLayer`): three looping pieces around the character at the approved per-stance offsets,
following it, removed when the buff ends.

**Retaliation** (`combat/Retaliation`): Sword & Shield only; a direct hit that took HP and did not kill; attacker within one
tile; shared internal cooldown (1.5 s, 1 s with the final node); chance from the branch; counters the attacker only, no SP, no
recursion; its own damage. With the animation lock free it is a Sword & Shield basic-attack swing landing on its impact frame;
during another swing or a cast it never cuts in. Iron Fortress reduces incoming direct damage after DEF.

**Controls / Auto Combat:** skills go through the existing paths (target cursor, locked target for Keyboard Only and mobile -
ground skills take the locked monster's tile inside the skill's own cast range, hotbar slots, Auto Combat). Auto Combat keeps
buffs up and uses weapon skills in the hotbar order.

**Tests:** 634/634, typecheck, build. New `tests/vanguard.test.ts` (21 tests: assets on disk for all 57 looks, clip timing,
VFX placement / timing / footprint art, class base and levels, 64 nodes and totals, allocation rules, repair of tampered data,
window layout, skill tables Lv.1-5 and the Lv.5 build table, areas, leap, buffs, auras for 16 stances, Retaliation, save /
load, fixture isolation, wiring). Updated: skill-id lists, level-cap table, a few wiring patterns.

**Verified in the dev server** (code-made test characters; game stepped at 16 ms frames where timing matters):
- Male Mohawk Silver Lv.50, Greatsword: basic attack 8 frames, hit at frame 5 (29); Cleaving Strike Lv.5 149 at frame 5, VFX
  from frame 4, 8 SP, 2 s cooldown; Crescent Slash hit the 3 monsters in the band, not the one behind; Earthshatter: airborne
  from frame 3, landed and hit on frame 6, 3x3 around the landing, VFX fixed at the slam point; refused out of range and
  through a blocked line with nothing paid; Cataclysm 5x5 with the VFX at x 1.667, Titan's Leap 4 tiles.
- Sword & Shield: basic attack, Shield Bash (113, VFX on frame 5), Sword Tempest 3x1 then 3x2 with its own sheet, Shield
  Shockwave 5x5 (10 frames, hit on frame 6, own 5x5 sheets); Greatsword skills refused.
- War Cry / Iron Will: ATK 30.3 > 37.8, DEF 15 > 19.5, 3 + 3 aura sprites layered behind / under / over the character,
  following a walk, kept through a weapon switch, not doubled on re-cast, gone on expiry.
- Retaliation: counter swing landing on frame 5, cooldown respected, no clip change during Shield Bash, none with the
  Greatsword, none on the lethal hit.
- Auto Combat 2 x 60 s (female Ponytail Red): 13 and 20 kills, every swing complete, no step during a swing.
- Passive Tree and Skill windows on desktop and at 740x360 mobile (touch skills on the locked target, buff aura).
- Not checked by eye: every hairstyle / colour in the game (covered by file and registry tests), audio, real phones.

**Balance warning:** measured against a real Lv.10 Drifter the Vanguard's offence is about +34 %, but survivability about
4.5x (480 vs 110 HP, DEF 15 vs 8) - far above "slightly stronger". Values are the design's and provisional; see `docs/vanguard.md`.

## Gold Warp Portal - SE / SW art replaces the portal sprites (2026-11-28)

- **Art** (supplied pack `Xenoblight_Gold_Warp_Portal_SE_SW_64px.zip`, copied unchanged - renamed only - into `public/assets/world/portal/gold/`; `import.json` holds each file's SHA-256): per facing a loop sheet (8 x 64x64, 512x64) and a summon sheet (12 x 64x64, 768x64) plus the pack's `portal_animation.json`. Binary alpha, transparent background; SW is the exact mirror of SE (checked pixel by pixel). No art was generated or edited.
- **Metadata is the source** (`world/Portals.ts` reads the two JSON files): 64 px cells, ground anchor SE (31, 58) / SW (32, 58), loop 8 x 100 ms, summon 12 frames (90 / 75 x5 / 105 / 70 x3 / 85 / 105 ms), "after the summon: the loop".
- **Both facings registered**: `PORTAL_ART.SE` / `PORTAL_ART.SW` (`PortalArt` with its `summon` clip), `portalSheets(art)` for loading, and `portalFacingAcross('rows' | 'columns')` - a gate stands across its way: a way along the rows (one column) = SW, along the columns = SE. Every `PortalDefinition` now has a `facing` and takes its art from it; a new portal only states its facing.
- **Placements**: both existing portals stand on a north-south road (the Ashen gate road, column 14; Dawnkeep's gate road, column 47) - both use SW. Tiles, destinations, the 28 px visual offset, the step-on trigger, collision (none) and the warp rules are untouched.
- **Drawing** (`world/PortalEntity.ts`): the art's own ground anchor on the drawn spot (origin = anchor / 64, whole pixels, scale 1, never flipped - each facing has its own sheet); depth from its ground spot as before; the quest arrow sits just above the cell. An open portal loops; a portal opened in front of the player (LOCKED > UNLOCKED on that map) plays the summon clip once, then the loop - never on a map load.
- **Frame timing fix found here**: Phaser shows a frame with a `duration` for exactly that long (`frame.duration || msPerFrame`), not for msPerFrame + duration - so each frame is given its exact time. (The older player VFX code - impact, red stab, heal - builds its frames as "base + extra" and is therefore shown faster than its metadata says; not changed in this task.)
- The old blue portal sheets (`portal_loop_64x12.png`, `dawnkeep_gate_portal_64.png`) are no longer referenced; the files were left in place.

**Tests:** 638/638, typecheck, build. New `tests/goldPortal.test.ts` (sheet sizes, frame counts and times against the pack metadata, anchors, binary alpha, byte-identical copies, SW = mirror of SE, facing rule, unchanged placements, wiring). Updated: the two tests that named the old 12-frame sheet.

**Verified in the dev server:** Ashen gate portal: hidden while locked; unlocked in front of the player it played the 12 summon frames at 90 / 75 ... / 105 ms and then looped 8 x 100 ms; sprite at (4380, 448) = its ground point, origin (32, 58), scale 1; the player is drawn behind it from the north side and in front of it from the south. Dawnkeep exit portal: SW loop on its ground point outside the gate, no arrow. Walking onto it warped to Ashen Crossroads at the usual arrival point. No console errors. Not checked: mobile view (the portal code has no platform branch).

## Vanguard Instructor - the class-change NPC in Dawnkeep (2026-11-28)

- **NPC** `vanguard_instructor` ("Vanguard Instructor" - a working name, none was given): Dawnkeep, tile (47, 51) - beside the fountain (footprint cols 46-48, rows 47-49), two tiles in front of its near-left side, as in the placement reference; facing SE (out over the plaza). Open ground on the generated map and on the saved (played) map; NPCs do not block.
- **Art**: the supplied 64 x 64 picture used as it is (`public/assets/npcs/vanguard_instructor/VanguardInstructor.png`, source copy in `art-source/npcs/vanguard_instructor/`; meta `src/npcs/art/vanguard_instructor.json`: one frame, feet anchor (30, 57), head row 8). No idle animation: `IdleCycle` now simply stands when an NPC has no play frames.
- **Class change rules** (`src/classes/ClassChange.ts`, pure): `CLASS_CHANGES` = Drifter -> Vanguard at Lv.10; `checkClassChange` ('ok' / 'class' / 'level' / 'look'), `changeClass`. The change keeps level, EXP, status points, inventory, equipment, skills, quests and gold, and switches: class id (Vanguard Base Status, ASPD, level cap 50 - EXP counts again), outfit (same gender / hair / colour; every creatable look has Vanguard art), passive tree (Vanguard tree active with its 10 one-time points, +1 per level; the Drifter tree stays saved; no first-point tutorial again). Nothing is given: no weapon, no skill.
- **Talk** (`src/dialogue/ClassChangeTalks.ts`, data): greeting "สวัสดี มีอะไรให้ข้าช่วย" with two answers - "ข้าอยากเป็น Vanguard" -> "ได้สิ เจ้าได้เป็น Vanguard แล้ว" -> end -> class changed; "วันนี้ท้องฟ้าสวยดี" -> "ข้าไม่เห็นว่ามันจะสวยตรงไหน" -> end. Thai as written, English added. The Vanguard answer is only offered to a player who may change now (a Lv.10 Drifter); anyone else (already a Vanguard, a lower level) gets the greeting with the sky answer only. A longer class-change story later swaps the dialogue ids / adds answers in this file.
- **Scene** (`GameScene.classChangeTalk` / `reenterMap`): the NPC is always talkable; when the accepting reply ends the class is changed and the map is entered again on the same spot, so the Vanguard art, combat set, HUD and windows are rebuilt from the character.
- **Known gap (unchanged scope)**: there is still no Vanguard weapon item and no skill scroll, so a converted Vanguard has no Greatsword / Sword & Shield and none of its 8 skills; the Drifter's dagger stays equipped.

**Tests:** 646/646, typecheck, build. New `tests/classChange.test.ts` (rule, every look, what is kept / switched, Save / Load, placement against the fountain, art, talk data and texts, wiring). Updated: `npc.test` (the one-frame sheet), `vanguard.test` (the "no class change" line), `gatePortal.test` (talkable NPCs).

**Verified in the dev server:** a Lv.10 Drifter in Dawnkeep: the NPC stands by the fountain's left corner as in the reference; click -> greeting with both answers; the sky answer -> its reply -> closed, still a Drifter; the Vanguard answer -> its reply -> the map reloads on the same tile as a Vanguard (outfit, HP 480 / SP 75, EXP bar instead of MAX LEVEL, Vanguard tree active); talking again shows only the sky answer. No console errors. Not checked: mobile view (no platform branch in this code).

## Golden Warp Portal 64 x 128 - replaces the 64 x 64 gold portal (2026-11-28)

Supersedes the "Gold Warp Portal - SE / SW art" section above: same portal system, new art.

- **Art** (supplied pack `Xenoblight_Golden_Warp_Portal_SE_SW_64x128.zip`, the four sprite sheets and `portal_animation.json` copied unchanged - sheets renamed only - into `public/assets/world/portal/golden/`; `import.json` holds each file's SHA-256): per facing a loop sheet (12 x 64x128, 768x128) and an opening sheet (14 x 64x128, 896x128). Binary alpha, transparent background, frames left to right; SW is the exact mirror of SE; the opening's last frame is the loop's first. No art was generated or edited. The pack's single frames, GIF / WebP previews were not imported (the sheets hold the same frames, checked).
- **Metadata is the source** (`world/Portals.ts` reads `portal_animation.json`): cell 64 x 128, ground anchor SE (30, 118) / SW (33, 118), loop 12 x 90 ms, opening 14 frames (75 / 65 x5 / 75 / 100 / 75 / 70 / 70 / 65 / 65 / 90 ms), "opens into loop".
- **Code**: `PortalArt` now has `width` / `height` instead of the square `size` (`portalSheets`, `PortalEntity` origin = anchor / cell, GameScene's spritesheet load); `PORTAL_ART.SE` / `.SW` are both registered as before, the opening clip is the existing `summon` clip. Nothing else in the portal system changed.
- **Placements unchanged**: both portals stand across a north-south road - SW (`portalFacingAcross('rows')`). Tiles, destinations, the 28 px visual offset, the step-on trigger, collision (none), depth by the ground spot and the warp rules are untouched.
- The 64 x 64 gold sheets (`public/assets/world/portal/gold/`) are no longer referenced; the files were left in place.

**Tests:** 646/646, typecheck, build. `tests/goldPortal.test.ts` rewritten for the new pack (sheet sizes, frame counts and times against the pack metadata, anchors on the gate's base, binary alpha, byte-identical copies, SW = mirror of SE, opening ends on the loop's first frame, placements, wiring); `gatePortal.test` / `dawnkeep.test` sheet sizes updated.

**Verified in the dev server:** Dawnkeep exit portal: 64 x 128 at scale 1, origin (33, 118), on its ground point outside the gate, loop frames 0-11 at 90 ms each, seamless; the player north of it sorts behind it; stepping on it warped to Ashen Crossroads. Ashen gate portal: hidden while locked; unlocked in front of the player it played the 14 opening frames at the metadata times, then the loop; the quest arrow sits above the gate. No console errors. Not checked: mobile view (no platform branch in the portal code); no SE placement exists yet, so the SE sheets were checked by tests only.

**Facing changed to SE (2026-11-28, on request):** both portals now use the SE sheets. The rule was turned round - `portalFacingAcross('rows')` = SE (a gate across a way that runs along the rows), `'columns'` = SW - so the two placements and any future one follow it. Positions, destinations, triggers and warp rules are unchanged. Tests updated (`goldPortal.test`, `dawnkeep.test`).

## Skill targeting and AoE preview - Mouse + Keyboard, Keyboard Only, mobile (2026-11-29)

One targeting system for every control scheme; only a ground-targeted skill is ever aimed.

- **Targeting types** (`skills/SkillTargeting.ts`, data-driven from a skill's `targeting`): `single_target` (Cleaving Strike, Shield Bash, Power Thrust), `instant_directional_aoe` (Crescent Slash, Sword Tempest), `ground_targeted` (Earthshatter), `instant_self_aoe` (Shield Shockwave), `self_buff` (War Cry, Iron Will, Heal). `castFlow(type, 'pointer' | 'lock')` says what a press does; a new class's skill only states its `targeting`.
- **Mouse + Keyboard**: single target - the skill cursor, a click on a monster casts (walks into weapon reach, as before). Directional AoE - at once on the hotkey: turned to the monster being fought, else in the facing the character has; no target, no click, no walking. Ground-targeted - aiming mode: the cast range outline around the character and the footprint under the cursor (a monster under it: its tile), live; left click on a valid tile casts, an invalid one (out of range / blocked) is shown grey and refused with the usual notice; right click or Esc cancels. Self AoE and buffs - at once.
- **Keyboard Only**: the existing 8-tile target lock is unchanged and stays separate from every range. Single target - the locked monster. Directional - at once, turned to the locked monster (any distance), or the current facing without one. Ground-targeted - the locked monster's tile, refused beyond the skill's own range (Earthshatter 3 tiles, 4 with Titan's Leap). Self AoE / buffs - at once. No mouse needed.
- **Mobile**: a ground-targeted skill's button is held to aim - the range outline and the footprint appear, dragging moves the destination (the drag radius, 58 px, reaches the edge of the cast range in the drag's screen direction; always a tile inside the range), letting go casts there. A cancel area (a round X, up-left of the wheel, clear of AUTO and the minimap) appears while aiming: it turns red under the finger, the footprint turns grey, and lifting there casts nothing. A plain tap (no drag) casts on the locked monster's tile, as on Keyboard Only. The joystick and the aiming finger are independent pointers. Every other skill is a single tap.
- **Preview look** (`combat/AoePreview.ts` `AOE_PREVIEW`, drawn by `combat/vfx/AoePreviewLayer.ts`): affected tiles as faint red blocks (fill 12 %, a 1 px red edge at 42 %, each tile edge once), exactly on the 64 x 32 tile grid, on the ground layer (above terrain, below characters / monsters / objects). The cast range is a thin pale unfilled outline - never red. No circles on tiles, no glow. Single-target skills and buffs show nothing.
- **Wind-up flash**: every area cast shows its tiles from the moment its swing starts until its impact frame (then a 140 ms fade) - no key press, no added delay; approved clips, impact frames and VFX timing are untouched.
- **One footprint calculation**: `skillFootprintTiles(shape, skillArea(def, mods), ...)` gives the tiles; the aim preview shows them, the cast flashes them, and the impact frame damages the monsters standing on them (`CombatSystem` keeps the tiles of the swing it started; `targetsIn`). VFX scale and Auto Combat's "in my area" use the same `skillArea`. Dynamic: Crescent Slash / Sword Tempest 3x1 -> 3x2, Earthshatter / Shield Shockwave 3x3 -> 5x5, Earthshatter range 3 -> 4 (range never changes the footprint).
  - **Behaviour change**: area damage is now by tile (a monster is hit when its tile is in the footprint, measured from the caster's tile) instead of a continuous band / square around the caster's exact position - this is what makes preview and damage identical.
- **Validation**: range, weapon, SP, cooldown, collision (a leap never crosses or lands in blocked terrain) and the animation lock are the cast's own checks; `skillUsable` refuses before aiming starts; a refused or cancelled cast pays nothing. Aiming and previews end on cast, cancel, death, an open window / conversation, a control scheme change and a map change.
- **Auto Combat**: unchanged commands, never enters aiming; its directional casts still go for the monster first (`approach`).

**Tests:** 656/656, typecheck, build. New `tests/skillTargeting.test.ts` (types, cast flows, locked casts and ranges, exact tiles per shape and upgrade, one-calculation wiring, preview style, ground-aim validity, drag aiming, cancel area, scene wiring). Updated: `controlScheme.test`, `mobileTouch.test`, `vanguard.test` (the lines that named the old code).

**Verified in the dev server** (Vanguard test character, Ashen Crossroads):
- Mouse + Keyboard: Crescent Slash at once with 3 tiles flashed in front; Earthshatter aiming (range outline, footprint following the cursor, grey on a blocked / out-of-range tile, click refused there), a valid click cast it (SP paid, leap, the monster on the footprint died); Esc and right click cancelled with no SP / cooldown; Cleaving Strike entered target pick with no preview; Shield Shockwave 3x3 and Sword Tempest 3x1 at once, 5x5 and 3x2 with the upgrade nodes; War Cry / Iron Will at once.
- Keyboard Only: switching scheme while aiming cleared the aim; Earthshatter refused at 3.45 tiles (no SP), cast on the locked monster's tile at 2.4; Crescent Slash turned to the locked monster 3 tiles away without moving; Cleaving Strike went for the locked monster and paid when its swing started.
- Mobile (`?mobile=1`, pointer events simulated on the touch controls): hold showed range + footprint while the joystick kept walking; drag moved the destination; release cast there; release over the cancel area cast nothing (no SP, no cooldown); a tap cast on the locked monster's tile; Crescent Slash, War Cry, Cleaving Strike were single taps.
- Not checked: real multi-touch on a phone; Auto Combat in the browser (covered by tests only); the Arena of Valor reference image was not attached to the request, so the mobile interaction follows the written description.

## Vanguard starter weapons - given with the class change (2026-11-29)

- **Items** (`items/ItemCatalog.ts`, names / descriptions in th + en): `vanguard_wood_sword_shield` "ดาบและโล่ไม้" / "Wooden Sword and Shield" - weapon, type `sword_shield`, Lv 10, ATK +5, DEF +5; `vanguard_iron_greatsword` "ดาบใหญ่เหล็ก" / "Iron Greatsword" - weapon, type `greatsword`, Lv 10, ATK +10. Not stackable. They are the first real Vanguard weapons: with one in hand the class's weapon skills, base ASPD and combat art of that weapon apply.
- **Icons** (`public/assets/items/weapons/`, 32 x 32, loaded by the generic item icon loader): `iron_greatsword_icon_32x32.png` - the uploaded greatsword picture (32 x 35, already transparent), its three empty bottom rows cropped, pixels unchanged; `wood_sword_shield_icon_32x32.png` - the uploaded sword-and-shield picture (on white): the 423 pure-white background pixels connected to the border made transparent, the art untouched. Binary alpha, no resampling. **Note:** the request listed "icon 1" for the Sword + Shield and "icon 2" for the Greatsword, but upload 1 shows a greatsword and upload 2 a sword with a shield - each picture was given to the item it shows.
- **Class-change reward** (`classes/ClassChange.ts`): the Drifter -> Vanguard rule has `rewards`; `changeClass` puts one of each straight into the bag with the change - no quest, shop or claim. Once per character: a grant id per item (`class_change:vanguard:<item>`, kept in the save), so a repeated flow, a reload or a lost item never pays again. All or nothing: while the bag has no room for both, `checkClassChange` is `'bagFull'` - the Vanguard answer is still offered, choosing it shows the "bag full" notice before the NPC agrees, and nothing is changed or given.
- **Fix found by the tests**: a weapon's Physical ATK only counted as Melee ATK for daggers (`MELEE_WEAPONS`), so a greatsword's ATK would have gone to Ranged ATK - greatsword and sword_shield are melee weapons now.
- The Drifter's worn weapon stays on after the change; the two new weapons are in the bag to be equipped by hand. Still no skill scrolls: a converted Vanguard has weapons but none of the 8 skills.

**Tests:** 661/661, typecheck, build. New `tests/vanguardStarterItems.test.ts` (definitions and names, icon size / transparency / hard edges / no white left, granted with the change exactly once incl. Save / Load and a forced second change, full bag refuses everything, stats when worn and swapped, level requirement). Updated: `classChange.test`, `vanguard.test`, and the three tests listing the whole catalog.

**Verified in the dev server:** a Lv.10 Drifter talked to the Vanguard Instructor and chose Vanguard: after the map reloaded both items were in bag slots 1-2 with their icons on a transparent background; the detail panel showed name, type, level and stats; equipping the Iron Greatsword gave Melee ATK +10 (30 -> 40), the Wooden Sword and Shield ATK +5 / DEF +5 with the greatsword back in the bag. No console errors. Not checked: mobile view; the full-bag case in the browser (tests only).

## Vanguard Armor - third class-change reward (2026-11-29)

- **Item** `vanguard_armor` "เกราะ Vanguard" / "Vanguard Armor" (`items/ItemCatalog.ts`): equipment, armor slot, Lv 10, DEF +8, not stackable; description in th + en.
- **Icon** `public/assets/items/armor/vanguard_armor_icon_32x32.png`: the uploaded picture (33 x 32, already transparent) with its one empty right-hand column cropped - 32 x 32, pixels unchanged, binary alpha.
- **Reward**: added to the Drifter -> Vanguard rule's `rewards` (`classes/ClassChange.ts`) after the two starter weapons - the same once-per-character grant (`class_change:vanguard:vanguard_armor`) and the same all-or-nothing rule: the change now needs three free bag slots, otherwise "bag full" and nothing changes. It goes to the bag; the old cloth armor stays worn until the player swaps it.

**Tests:** 663/663, typecheck, build. `tests/vanguardStarterItems.test.ts` extended (the armor's definition, names, icon size / transparency, granted with the weapons exactly once, DEF +8 when worn, swap with the cloth armor, level requirement); catalog lists and the reward list in four other tests updated.

**Verified in the dev server:** after the class change the armor was in bag slot 3 next to the two weapons, its icon on a transparent background; the detail panel showed "เกราะ Vanguard", armor, Lv 10, DEF +8; equipping it put the cloth armor back in the bag and DEF went 16 -> 23 (+8 instead of the cloth armor's +1). No console errors. Not checked: mobile view.

## Vanguard Passive Tree - roomy layout, zoom and pan (2026-11-29)

A visual layout and navigation upgrade of the existing Passive Tree window. Nodes, prerequisites, effects, level requirements, icons and the rules are untouched; the Drifter's 10-node tree is not moved.

- **Layout** (`ui/passiveTree/PassiveTreeLayout.ts` `TREE_GRID`): the same 19 x 7 grid cells, drawn 60 px apart sideways and 54 px between rows (was 34 / 34: 1 px between frames, now 27 / 21 px clear). Branch rows of one side are 108 px apart. The tree is about 1113 x 357 px at 1x in a 682 x 271 panel - it is no longer squeezed in; the root sits on the panel's middle. Every node shows `rank/max` beside its lower right corner (clear of the icon and of the connectors); connectors are the same 1-px lines and cross no node and no rank number (tested).
- **View** (`ui/passiveTree/PassiveTreeView.ts`, pure): zoom steps 0.5 / 1 / 1.5 / 2 / 3 (1x on open). Zooming keeps the point under the anchor in place; panning stops with a 30 px margin at the tree's edges and a tree smaller than the panel is centred, so every node stays reachable and the tree can never be lost. Offsets are whole pixels. At the half-size overview the 1-px lines and frames are drawn 2 px thick (one screen pixel) and the rank numbers are left out.
- **Window** (`PassiveTreeWindow.ts`): the tree (lines, nodes, selection ring) is its own container over the chrome, clipped to the tree panel - only it is moved and scaled. The frame, class name, points, hint line, detail strip, unlock / reset / close buttons and the zoom buttons are fixed. Rank numbers are re-rendered at the zoom (sharp text).
  - Desktop: wheel up = zoom in, down = out, towards the cursor (only over the tree panel); a press that moves more than 6 px pans - from empty space or from a node.
  - Mobile: two compact + / - buttons fixed in the panel's top-left corner (they work with a mouse too) zoom on the panel's middle; a finger drag pans.
  - A press that became a pan selects nothing (and hides the tooltip); a node takes input only while its whole frame is inside the panel, so nothing can be clicked through the header or the detail strip. The modal blocker keeps wheel and drag from the world.
  - First open: centred on the class root at 1x; afterwards the view stays as it was left. Arrow-key selection brings the selected node into view.
  - The help line (top-right of the panel): "wheel zoom / drag pan" on desktop, "+ / - zoom / drag pan" on mobile.

**Tests:** 672/672, typecheck, build. New `tests/passiveTreeView.test.ts` (spacing between every pair of nodes, branch rows, connectors never crossing a node or a rank, zoom steps and limits, zoom-at-cursor, pan limits and reachability of every node at every zoom, first-open centring, zoom buttons, window wiring, Drifter tree unchanged). Updated: the layout test in `vanguard.test`.

**Verified in the dev server** (Vanguard test character): desktop 960 x 720 - the tree opens centred on the root with clear spacing, clipped to the panel; wheel up zoomed 1x -> 1.5x at the cursor; dragging from a node and from empty space panned without selecting anything and without moving the character; clicking nodes at 1x and 1.5x selected the right node, Unlock spent the point, the - button stepped down to the 0.5x overview (whole tree visible, lines intact). Mobile landscape 960 x 480 (`?mobile=1`) - + button zoomed, a drag starting on the root panned and selected nothing, the buttons stayed in place, tapping nodes selected them, Unlock and Reset worked as before. No console errors. Not checked: a real phone's touch input (mouse-emulated here), other resolutions than these two.

## Game camera zoom (75 % - 125 %) and MiniMap zoom 150 % (2026-11-29)

- **Camera zoom** (`render/CameraZoom.ts`, pure): the level is a factor on the world camera's normal zoom - 100 % is the view the game always had, limits 75 % and 125 %. The camera eases to the chosen level (`approachZoom`, frame-rate independent, arrives exactly); the existing follow keeps the player in the middle and the view inside the map at every level (Phaser's own bound clamp accounts for the zoom). The level is kept for the session (a map change keeps it); it is not a saved setting.
- **World only**: `GameScene` zooms its own camera (`baseZoom x level`). The HUD, windows and touch controls are another scene with their own cameras and are untouched. The screen vignette, which is fixed to the world camera, is drawn 1 / zoom as large so it still covers exactly the view.
- **Desktop**: mouse wheel up = in, down = out, 5 % a notch (through exactly 100 %). Ignored while the pointer is over the HUD or a window, or while a window blocks the world - the Passive Tree and the Inventory keep the wheel for themselves.
- **Mobile**: two fingers on the WORLD pinch. Reversed from the usual pinch, as specified: fingers apart = zoom OUT, fingers together = zoom IN. Fingers on the joystick, a skill button (incl. hold-to-aim) or any HUD control are never part of a pinch. The second finger orders nothing, and the walk / attack / talk the first finger's tap ordered is taken back when the pinch starts. A third finger is ignored; the pinch ends when a finger lifts.
- World input was already read through the camera (`pointer.positionToCamera`), so clicks, targeting, skill aiming and the AoE preview are right at any zoom.
- **MiniMap** (`ui/hud/MinimapZoom.ts`): `MINIMAP_ZOOM` 2.5 -> 3.75 (150 %): a tile is 7.5 x 3.75 px, about 13 tiles across instead of 19. The frame keeps its size; the map is baked at the new scale (not stretched) and the player / monster markers use the same projection, so positions stay exact; still centred on the player and independent of the camera zoom. (The minimap has player and monster markers only - there were no NPC or portal markers to preserve.)

**Tests:** 681/681, typecheck, build. New `tests/cameraZoom.test.ts` (range, wheel steps, reversed pinch, the pinch gesture, smooth easing, session level, the player centred and the view inside the map at 75 / 100 / 125 %, scene wiring, minimap zoom). Updated: one line each in `mobileTouch.test` (vignette) and `uiScale.test` (the world camera's zoom is its own).

**Verified in the dev server:** desktop 960 x 720 - wheel down to 75 %, up to 125 %, stopping at both limits; the player stayed in the middle (camera midpoint = player, 24 px above the feet as before), HUD and hotbar unchanged; at 75 % a click on a monster targeted that monster; at 75 % and 125 % the Earthshatter aim footprint sat on the tile under the cursor (at 125 % exactly the expected tile); wheel over the open Inventory and over the open Passive Tree left the camera alone (the tree zoomed itself). Mobile landscape 960 x 480 (`?mobile=1`, fingers simulated on the real pointer objects) - one finger ordered a walk, the second started a pinch and the walk was dropped; apart 100 -> 125 px gave 80 %, together gave 125 %, far apart stopped at 75 %; a finger on the joystick or a skill button plus one on the world did not pinch; touch controls kept their size. MiniMap shows the closer view with the player marker in place. No console errors. Not checked: a real phone's touch screen; the minimap against every map (Ashen Crossroads only).

## Vanguard shared cast animations - integration report (2026-11-29)

**Exported from the Sprite Forge (read only; nothing written there, no asset regenerated):**

| Game clip | Forge animation | Weapon | Frames | Cast frame | Genders approved |
|---|---|---|---|---|---|
| `greatsword_cast` | `war_cry` (the War Cry stomp) | Greatsword | 8 x 100 ms, no loop | 5 | male |
| `sword_shield_cast` | `sword_shield_cast` (sword-to-shield tap) | Sword & Shield | 8 x 100 ms, no loop | 5 | male |

- 52 new sheets: `public/assets/characters/male/vanguard/<look>/combat/{greatsword_cast,sword_shield_cast}.png` for all 26 male looks (Bald + 5 hairstyles x 5 colours), each 512 x 256 (8 frames x rows SE SW NE NW), assembled 1:1 from the 208 registered records (latest revision, SHA-256 checked against the manifest). The 930 files already exported were re-checked byte / pixel identical; the 14 combat animations in the export are unchanged.
- `src/assets/vanguardAssets.generated.json`: new `casts` (frame count, frame time, loop, cast frame, rows, approved genders - all from the forge metadata) and `missingCasts`; `source.manifestRecords` 4106 -> 4314.
- `tools/export-vanguard.mjs` exports a cast set for every gender whose set is approved and reports the others.

**MISSING APPROVED ASSETS (reported by the export, nothing was invented):**
- **Female Vanguard `greatsword_cast` (forge `war_cry`)** - no approved animation metadata, 0 records in the manifest.
- **Female Vanguard `sword_shield_cast`** - no approved animation metadata, 0 records in the manifest.
- Effect: a female Vanguard casts War Cry / Iron Will with no clip - at once, as before. When the female sets are approved in the Sprite Forge, re-running `node tools/export-vanguard.mjs <forge> .` adds them; no code change is needed (the game reads `genders` from the export).

**Game integration:**
- Registry (`characters/combat/VanguardCombatArt.ts`): `VANGUARD_CASTS`, `vanguardCastFor(weapon, gender)` (Greatsword -> `greatsword_cast`, Sword & Shield -> `sword_shield_cast`; null with no Vanguard weapon in hand or no approved set), `vanguardCastMs`, `vanguardCastFrameMs`. The loader (`PlayerCombatAssets.vanguardSheets`) registers the cast sheets and their four per-facing animations with the 14 others; hairstyle and colour only choose the sheet.
- Animator (`VanguardCombatAnimator`): action `cast` plays the named shared clip when the look has its sheet; a hit reaction never cuts it; it returns to the weapon's combat idle. Same canvas root (32, 57) and body scale as every combat clip - F1 and F8 are the weapon's stance pixel for pixel, so nothing pops.
- Casting (`CombatSystem.castBuff` / `processQueuedBuff`): War Cry and Iron Will both use the clip of the weapon in hand. The cast waits for a swing in progress (the global animation lock), pays SP / starts the cooldown when its clip starts, holds the character in the lock for the whole clip (800 ms), and applies the buff on the cast frame (400 ms) on the combat clock. The aura follows the buff (`BuffService` change -> `BuffAuraLayer.sync`), so it appears on the cast frame as well. Death drops a cast in progress with the swing.
- Buff skills carry no clip of their own: any future cast skill that goes through `castBuff` (or `vanguardCastFor`) reuses the weapon's shared clip unless it is given a dedicated one. Manual play and Auto Combat use the same call. Attack and skill clips, skill numbers and balance are untouched.

**Tests:** 687/687, typecheck, build. New `tests/vanguardCast.test.ts` (timing and cast frame from the export, weapon / gender selection, every sheet on disk with binary alpha, exact mirrors and F1 = F8 = the stance, coverage and the reported missing sets, casting wiring, exporter). Updated two lines in `vanguard.test` (manifest count, death cleanup).

**Verified in the dev server** (frame-stepped on the game clock):
- Assets: both cast textures and their SE / SW / NE / NW animations registered for the tested looks (male spike red, male side-swept silver).
- Greatsword: War Cry and Iron Will each played `greatsword_cast` frames 1-8 at 100 ms; buff active from frame 5 (400 ms); aura pieces appeared on the same frame; lock released at 800 ms; SP 15 paid; the character did not move.
- Sword & Shield: the same with `sword_shield_cast`.
- Cast pressed during a basic attack: queued, nothing paid; the cast clip started and SP was paid when the swing ended.
- Auto Combat: cast War Cry, then Iron Will, each with the clip and the buff on frame 5, then went on fighting.
- Female Vanguard (bob black): no cast sheets loaded; War Cry applied at once with no lock - the fallback.
- Hair alignment: checked on screen for one look mid-cast; pixel-exact stance frames for all 26 looks by test. No game console errors. Not checked: mobile view (no platform branch in this code).

## Ashen zone BGM - shared by the Ashen map category (2026-11-29)

- **Track** `ashen_zone`: master kept at `art-source/audio/bgm/AshenZoneBGM.wav` (byte-identical to the supplied file, 48 kHz 16-bit stereo, 189.68 s; not shipped); runtime files `public/assets/audio/bgm/ashen_zone.ogg` (OGG Vorbis q6, 3.74 MB) and `ashen_zone.m4a` (AAC 192k, 4.40 MB - only for browsers without OGG Vorbis, e.g. older iOS Safari). Encoded with `node tools/encode-bgm.mjs ashen_zone` (new: track names on the command line encode only those tracks) and the ffmpeg n7.1.1 used for the other tracks; `main_menu` and `dawnkeep` files are untouched (SHA-256 checked before / after). No lead-in is cut for this master (it starts on the music); 5 ms / 20 ms edge fades as for the others.
- **Map category**: `MapManifest.category` in `world/loading/MapRegistry.ts` (`MAP_CATEGORIES` = `ashen`; Ashen Crossroads has it) and `CATEGORY_BGM` in `audio/BgmRules.ts` (`ashen` -> `ashen_zone`). `bgmForMap`: a map's own track (`MAP_BGM`, Dawnkeep) first, else its category's, else silence. A future Ashen map only states `category: 'ashen'` in the registry.
- **Behaviour** (the existing director, unchanged): maps that share a track ask for the track that already plays, so it goes on without a restart or a fade; entering / leaving the category uses the usual 1 s fade out, then fade in; one voice only; sample-exact Web Audio loop; Master Volume, Music Volume and Mute act on the same gain stages as before.

**Tests:** 689/689, typecheck, build. `tests/bgm.test.ts`: two new tests (category registration and a future Ashen map; one voice across Ashen maps, fades when the category is left / entered / re-entered mid-fade) and the lines that called Ashen Crossroads a silent map updated.

**Verified in the dev server** (audio context running): menu -> Ashen Crossroads faded the menu track out and `ashen_zone` in (1 voice, duration 189.68 s); entering an Ashen map again kept the same voice playing on (no start / stop, position continued); Ashen -> Dawnkeep and back faded out / in with one voice at every moment; Music Volume 30 %, Master 50 % and Mute changed the gains while the track kept playing, and restoring them worked; the decoded OGG is 189.68 s with first / last samples at about zero (no click at the loop). Not checked: listening by ear, a real iOS device (the .m4a fallback path), and playing through a full 3-minute loop point in real time.

## Sound effects - 30 supplied sounds integrated (2026-11-29)

**Count:** the request says 29; the pack (and the request's own list) holds **30** files - all 30 are imported.

**Assets.** Sources kept unchanged in `art-source/audio/sfx/source/` (original Thai names). `tools/import-sfx.mjs` copies each file byte for byte to `public/assets/audio/sfx/<id>.mp3` (English ids; MP3 plays on desktop and mobile browsers, so nothing is re-encoded and no quality is lost; 0.9 MB in all) and writes measurements to `src/audio/sfxAssets.generated.json` (length, onset, loudest moment, audible end, peak). Mapping table: `art-source/audio/sfx/README.md`.

**New setting: SFX Volume.** The project had Master Volume, Music Volume and Mute only - there was no SFX Volume to reuse, so it was added (`AudioLevels.sfx`, default 80 %, steps of 10, saved with the other settings; a fourth sound row in Settings, th / en). Older saved settings get the default.

**Player** (`src/audio/Sfx.ts`): voice -> SFX channel (SFX Volume) -> limiter -> the same master stage as the music (Master Volume, Mute). Independent of the music channel. All 30 sounds are decoded at start; nothing plays (or is queued) before the browser allows sound. Only the audible part of a file is played (lead-in and tail silence skipped).

**Rules** (`src/audio/SfxRules.ts`, pure, data-driven):
- Level: each sound's gain brings its peak to about 0.55 (supplied peaks range 0.13 - 1.0; boost at most x2.5), plus the limiter - no clipping.
- Distance (monsters, NPCs): full within 3 tiles, fading (squared) to silence at 13 tiles; the player's own sounds are never attenuated.
- Polyphony: per-sound voice limits (default 3; the player's voice, heal, stomp 1), a repeat guard per source (default 60 ms; hit voice 350 ms), 16 voices in total. A dropped play is never queued.
- Sync: `sfxCue(id, 'peak' | 'onset', msUntilEvent)` - impact sounds are started early by their own lead-in so their loudest moment lands on the animation's frame (trimmed when a fast swing leaves less time); cries and effects start on the event. Animation timing is never changed.

**Sound events (mapping and synchronisation):**

| Event | Sound | When |
| --- | --- | --- |
| Monster attack / hit / death (Void Mite, Dark Avian, Mutant Wolf, Mutant Boar) | `monster_<x>_attack` / `_hit` / `_death` | first frame of its attack animation / when damaged and alive (a miss is silent) / once in `die()` |
| Unarmed Punch, dagger, Greatsword, Sword & Shield basic attack | `attack_unarmed` / `attack_dagger` / `attack_greatsword` / `attack_sword_shield` | by the clip of the weapon in hand; the sound's peak on the clip's hit frame (scaled with ASPD like the hit) |
| Retaliation counter | `attack_sword_shield` | only when the counter's swing animation plays; peak on its impact frame |
| Player hit reaction | `hit_male` / `hit_female` | when damage is really taken (not on a miss) |
| Power Thrust | `skill_power_thrust` | replaces the basic sound of that swing; peak on the hit frame |
| Self Heal | `heal` (shared `HEAL_SFX`) | when the heal skill is cast - never potions or regeneration |
| Cleaving Strike, Crescent Slash, Earthshatter, Shield Bash, Sword Tempest | `skill_<name>` | peak on the clip's approved impact frame (400 ms; Earthshatter 550 ms) |
| Shield Shockwave | `skill_shield_shockwave_slam` + `skill_shield_shockwave_lightning` | slam: peak on the impact frame (500 ms); lightning: when the VFX layer starts (frame 6) - two separate events |
| War Cry / Iron Will (and any future skill using the shared cast clips) | `cast_stomp` (Greatsword) / `shield_tap` (Sword & Shield) | peak on the cast clip's cast frame (frame 5, 400 ms), once per cast; a character without an approved cast clip (female Vanguard for now) gets the sound at the moment the buff goes off |
| Jack / Sonny shield taps | `shield_tap` | Jack frames 4 and 9, Sonny frames 3 and 8 (the contact flash in their art): twice per idle sequence |
| Party buff | `party_buff` | registered, reserved - nothing plays it |

Combat sounds wait on the combat clock with the swing's other effects, so a swing dropped before its sound moment (death) takes the sound with it; a refused or unpaid cast never reaches a sound.

**Tests:** 699/699, typecheck, build. New `tests/sfx.test.ts` (10 tests: assets byte-identical to the sources, levels, every mapping against the supplied file names, sync maths against the approved impact / cast frames, NPC contact frames checked against the art and a simulated idle sequence, distance, polyphony, wiring). `tests/bgm.test.ts` updated for the SFX Volume setting.

**Verified in the dev server** (sound unlocked, play log read from the SFX player):
- Monsters: Void Mite, Mutant Wolf, Dark Avian, Mutant Boar each logged their attack, hit and death sound in a real fight; one death sound per death.
- Basic attacks: unarmed, dagger, Greatsword, Sword & Shield - the right sound per weapon, its peak within about one frame of the hit (e.g. dagger: started 139 ms into the swing from 414 ms of the file, peak at ~309 ms; hit at ~311 ms).
- Hit reaction: `hit_male` on a male character, `hit_female` on a female one.
- Drifter: Power Thrust played its own sound instead of the dagger's; Self Heal played `heal`.
- Vanguard: Cleaving Strike, Crescent Slash, Earthshatter, Shield Bash, Sword Tempest each on its impact frame; Shield Shockwave logged the slam (peak ~508 ms) and the lightning (~521 ms, VFX start) separately.
- Casts (male): War Cry and Iron Will with the Greatsword -> `cast_stomp` at ~410 ms; with Sword & Shield -> `shield_tap` (peak ~417 ms); once per cast. A cast on cooldown made no sound. Female (no cast clip): the weapon's cast sound with the buff.
- NPCs: over two idle sequences Jack and Sonny each tapped exactly twice per sequence, each tap as its contact frame appeared (8 taps, no others).
- Distance: the same monster sound at 1 / 6 / 10 / 14 tiles played at gain 0.89 / 0.42 / 0.08 / not at all.
- Levels: SFX Volume 30 % and 100 % changed only the SFX channel, Music Volume only the music; Mute silenced the master stage; all restored. Eight different sounds played together; duplicates of one were dropped; the BGM kept its single voice.
- Not checked: listening by ear (levels and timing are measured, not auditioned); Auto Combat and the Keyboard Only / mobile controls in the browser (they call the same combat functions - covered by tests only); a real phone.

## Female Vanguard cast animations - export (2026-11-29, user: "Export to Game Project")

- The female shared cast clips approved in the Sprite Forge (War Cry stomp -> `greatsword_cast`, sword-to-shield tap -> `sword_shield_cast`; 8 x 100 ms, cast frame 5, the same timing as the male clips) are exported for all 31 female Vanguard looks (bald + 6 hairstyles x 5 colours): 62 new sheets `public/assets/characters/female/vanguard/<look>/combat/{greatsword_cast,sword_shield_cast}.png`, rows SE SW NE NW, assembled 1:1 from the approved per-direction assets (SHA-256 checked). The 982 files already in the game were checked pixel-identical and left as they were.
- `src/assets/vanguardAssets.generated.json` re-generated: `casts.*.genders` = male + female, `missingCasts` empty, manifest records 4562; animations, variants and VFX unchanged.
- `tools/export-vanguard.mjs`: the cast metadata lookup also accepts the female file name (`female_bald_none_vanguard_war_cry_metadata.json`; the male one is `..._greatsword_war_cry_...`). No game code change: the cast wiring already plays a clip for every gender listed in `genders`, so a female Vanguard now casts War Cry / Iron Will with the clip of the weapon in hand.
- Tests updated to the export: `tests/vanguardCast.test.ts` (every creatable male and female look has both cast clips, nothing reported missing, manifest count per gender's looks), `tests/vanguard.test.ts` (manifest 4562). `npm test` 699/699, `tsc --noEmit` clean. Not committed, not pushed.

## Ashen environment set; Ashen Crossroads rebuilt with it (2026-11-29)

Awaiting review. Not committed, not deployed. Review screenshots: `review/ashen/`.

- **The set** (`src/world/objects/AshenSet.ts`, 132 assets `ashen_*` in `environmentAssets.json`, files in
  `public/assets/environment/ashen/`, source and build in `art-source/environment/ashen/`): generated with PixelLab
  (39 calls, 420 generations), one 42-colour palette, one style anchor, dim directionless light so every object can
  be mirrored. Nothing is scaled: every sprite is drawn at the size it was made for the 64 x 32 tile grid.
  Families: walk-in houses (4), sealed ruins (2), landmarks (monument, bell tower, 4 shrines), wall pieces (4 low,
  3 mid + a stub, 4 tall), arches (3), gate piers / tower stumps (6), dead trees (4), burnt trees (4), rocks (6),
  rubble (5), beams (4), rubble mounds (4), supplies (8), furniture (8), carts (4), fences (6), signposts (6),
  graves (8), braziers (4), pillars (4), statues (4), fallen columns (4), wells (4), ashland decor (12).
- **Walk-in ruins** - `ashen_house_stone`, `ashen_house_timber`, `ashen_house_hall` (4 x 4) and `ashen_house_small`
  (3 x 3): a floor to stand on, breaches in the front walls as doorways (never blocked), one collision box per wall
  segment, depth layers for the two back walls and for every front wall segment. `ashen_ruin_collapsed` and
  `ashen_ruin_hall` are sealed. One small engine addition for them: an asset layer may be a slice stored elsewhere
  in the image (`at`), so a house's front walls are drawn a second time in front of whoever stands inside.
- **Ashen Crossroads** (`src/world/maps/AshenCrossroads.ts`): every prop is a member of the set on the tile the old
  one stood on (same collision), the 19 house structures are 10 walk-in houses, 6 sealed ruins, one house fallen to
  heaps and two walled yards, and the 13 wall runs are wall pieces on the same tile edges with the same gaps. Added:
  signposts where roads meet, two dry wells, burnt trees, flat ground clutter. Ground, roads, zones, spawn, NPCs,
  monsters and portals are unchanged. Roland stands at (8, 77) inside the stone house on lot (7..10, 75..78); its
  breach is the doorway tile (11, 77). Houses were kept clear of every monster spawn's ring.
- **Not replaced yet:** the chapel (still the old structure blueprint with its procedural walls) and the far city
  wall and gate (hand-made sprites). The old procedural prop textures are still generated at boot although Ashen
  Crossroads no longer uses them (the chapel's interior props do).
- **Tests:** 707/707, typecheck, build. New `tests/ashenSet.test.ts` (the set is valid and unscaled; every walk-in
  house, as drawn and mirrored: floor, open doorway, no way in with the doorway shut, wall boxes solid; depth
  relations of back and front layers; the `at` layer maths; sealed ruins and props; wall lines cover each stretch
  and keep their gaps; a second map written only with the helpers; Ashen Crossroads is built from the set).
  Updated: `mapNavigation` (houses of the set can be entered / are sealed), `monsterSpawns` (rings around the set's
  houses), `rolandFlow` (his house), `mapObjects` (catalog ids, the map's pinned fingerprint).
- **Verified in the dev server** (editor page, real map): inside Roland's house the player and Roland stand in front
  of the back walls and behind the front walls; in the doorway the wall segment on the far side is behind and the one
  on the near side in front; behind a back wall the wall fades; all ten walk-in houses are reached from the spawn.

## Game Design Book v1.0 (2026-11-29)

Documentation only - no game code, values or assets changed. Not committed.

- `docs/game-design/`: `Xenoblight_Game_Design_Book_v1.0.md` (editable master, Thai with English game terms),
  `.docx` (built from the Markdown: real text and tables, replaceable images, TOC, header / footer with version, date and
  page numbers) and `.pdf` (A4, 51 pages, exported by Word). 15 chapters + about / version history; no tutorial content,
  no Quest chapter. Status labels Implemented / Proposed / Planned / ยังไม่ได้กำหนด on every rule.
- `assets/`: 261 game images at 1x (characters, monsters, NPCs, items, skill and passive icons, VFX previews,
  environment objects, logo) + map screenshots (`maps/`) and UI screenshots (`screens/`) taken from the dev game.
- `data/implemented-values.json` (extracted from the code) and the frozen `data/snapshots/implemented-values_v1.0.json`.
- `build/`: `extract-gamedata.mjs`, `collect-assets.mjs`, `build-docx.mjs` (docx, local `node_modules`, git-ignored),
  `export-pdf.ps1` (Word: TOC, save, PDF), `render-pages.ps1` (page PNGs), `capture-server.mjs` (map screenshots),
  `compare-values.mjs` (game now vs a version snapshot; reports only, never edits the book). Workflow: `docs/game-design/README.md`.
- Ashen Crossroads pages show the map after the Ashen environment set rebuild (screenshots retaken).

## Ashen Crossroads: the chapel rebuilt as the set's walk-in landmark (2026-11-29)

Asked for in the review of the Ashen set. Awaiting review; not committed, not deployed.

- **`ashen_chapel`** (PixelLab, 2 calls / 50 generations; the larger of two attempts): a roofless Gothic nave on a
  5 x 9 lot - tall back walls with lancet windows, an altar at the far end, low front walls. Ways in: the collapsed
  portal in the short front wall (about 1.2 tiles wide) and a breach in the long front-right wall. Built like the
  other walk-in ruins (`houses.mjs`): one collision box per wall segment, the two back walls and every front wall
  segment as depth layers. The tall piece of the front-right wall beside the altar stays in the picture and the floor
  behind it (the altar's corner) is closed off.
- **Map:** the old 7 x 12 chapel blueprint is gone - Ashen Crossroads has no structure blueprints left. The chapel
  stands on lot (4..8, 7..15); its portal (doorway tile (6, 16)) opens onto the courtyard as before, its side breach
  on (9, 11). The bell tower moved from (10, 13) to (10, 7), beside the altar end, so it no longer stands in front of
  the side breach. A few graves, a burnt tree and rubble on the ground freed behind the chapel. The zone's probe tile
  is (6, 10) (in the nave); the old stone-steps decal is gone.
- **Still the old art:** only the far city wall and gate (hand-made sprites). The structure blueprint code and its
  procedural wall art are no longer used by any map.
- **Tests:** every map / Ashen test passes (`ashenSet`, `mapNavigation`, `mapObjects`, `monsterSpawns`,
  `rolandFlow` ...); typecheck and build pass. At the time of writing five item tests fail in the shared working
  tree - a new item (`tome_cleaving_strike`) another session is adding - unrelated to this work.
- **Verified in the dev server:** in the nave the player stands in front of both back walls and behind the front
  walls; in the portal and in the side breach the wall segments beside the player sort correctly; behind either back
  wall the wall fades. Screenshots: `review/ashen/10`, `12`, `13`, `14`.

## Vanguard Master shop, Vanguard skill icons, 8 skill tomes (2026-11-29)

Not committed, not deployed.

- **NPC** `vanguard_master` ("Vanguard Master"): Dawnkeep, tile (39, 51) - west side of the fountain plaza between the
  market stalls (39, 49) and (39, 53), as in the placement reference; facing SE. The supplied 64 x 64 picture used as it
  is (`public/assets/npcs/vanguard_master/VanguardMaster.png`, source in `art-source/npcs/vanguard_master/`, meta
  `src/npcs/art/vanguard_master.json`: feet (32, 57), head row 8; no idle animation). Talking to it (click, Keyboard Only
  Space, the mobile action button - it is talkable like the other NPCs) opens its shop at once, no conversation.
- **Shop** (`src/shop/`): `ShopDefinitions` (data: a shop belongs to an NPC and lists items with Gold prices),
  `Purchase` (pure: for sale, enough Gold, room in the bag - all checked before anything changes), `ShopService` (pays
  through `GoldService.spend` - new, all or nothing - and adds through `InventoryService.add` - new - in one step; the
  HUD, the Inventory, the "obtained" notice and the save file see it like any other change). Window
  `ui/shop/ShopWindow` + pure `ShopWindowLayout` (Inventory / Skill window style, 440 px, scaled down to fit a small
  mobile view): title with the NPC's name and the Gold balance, Buy / Sell tabs, the goods in two columns (icon, name,
  price), details (icon, name, type, description, price, how many are in the bag) with BUY - greyed out with the reason
  ("Gold ไม่พอ" / "กระเป๋าเต็ม") when it cannot be bought; footer: hint, bag n/100, CLOSE. Esc closes it; one modal
  window at a time (opening Status / Inventory / Skills / Passive / Auto Play closes it); the hotbar is blocked while it
  is open; it comes back after a relayout. **Sell** is a disabled mock-up tab (its label centred, greyed out): it takes its clicks and
  does nothing. No selling rules, monster drops or tutorial item restrictions.
- **Vanguard skill icons**: the 8 supplied 64 px icons (`art-source/ui/skills/vanguard_active/supplied_64/`) as one
  32 x 32 sheet `public/assets/ui/skills/vanguard_active_skills_32.png` (frame = the skill's place in VANGUARD_SKILLS;
  each 2 x 2 block -> its most common colour, ties to the darker, aligned with the art; no smoothing, transparency
  kept). `PassiveIconRef.sheet` `vanguard_skills`, texture `skills.icons.vanguard`, loaded with the passive icon sheets;
  the Skill window, hotbar and Auto Play window show them.
- **Skill tomes**: 8 items `tome_<skill>` (new category `skill_tome`, field `tomeOf`; one per slot; no use yet - learning
  from a tome is implemented separately, the Inventory offers no button and says so). Icons
  `public/assets/items/tomes/tome_<skill>_32x32.png`: one shared book (crimson leather, dark spine with two metal bands,
  tooled frame, metal corners, page edges) with the skill's emblem (the supplied icon in 3 x 3 blocks, 21 x 21). Price
  1 Gold each at the Vanguard Master. TH / EN names and descriptions.
- `tools/make-vanguard-skill-icons.mjs` reproduces the skill sheet and the tomes byte for byte from the supplied icons.
- **Tests:** 717/717 (new `tests/shop.test.ts`: icons, tomes, NPC placement on open ground, purchase rules, buying with
  Gold / bag checks and save, `GoldService.spend`, layout, Sell mock-up and wiring; updated lists in items, quest02,
  starterArmor, classChange, gatePortal, npc tests), typecheck, build.
- **Verified in the dev server** (own tab): the NPC between the stalls as in the reference; click opens the shop; with
  0 Gold BUY is refused; with 3 Gold three tomes bought (HUD 3 -> 2 -> 1 -> 0, notices, bag 3/100), the fourth refused;
  a full bag refuses with Gold unchanged; Sell does nothing; Esc closes; tomes in the Inventory with their icon and
  text; the new skill icons in the Vanguard Skill window; mobile 740 x 360: the action button turns to talk next to the
  NPC and opens the shop, which fits the screen; tap select and CLOSE work. No console errors.

## Character collision with monsters and NPCs; Auto Play obstacle avoidance (2026-11-29)

Not committed, not deployed.

- **Occupancy** (`src/world/navigation/Occupancy.ts`, pure): `TileOccupancy` - the ground tiles (tile under the
  feet, never the sprite) of every NPC and every LIVING monster, set by GameScene every frame (`occupiedTiles`; before
  and again right after the combat update, so a monster killed this frame frees its tile before the player moves; a
  respawn takes it again); `revision` grows only when a tile really changed. `WalkerCollision` = the map's own
  footprint collision + those tiles; a tile the player already overlaps never traps it (it can always step off).
- **Player** (`PlayerController`): movement (click-to-move, Keyboard Only W A S D, the mobile joystick - all through
  `PlayerMovement` / `steer`) and the A* `Pathfinder` both use the walker collision, so a path is only planned through
  tiles the player may enter. Path following moved to the pure `PathFollower`: when the occupied tiles change and
  someone stands in the rest of the way, or the walk is pressed against someone for 400 ms, it plans again to the same
  goal around them - at most once per 250 ms and 8 times per walk, then the walk ends (no loops, no shaking). Nothing
  is ever bypassed or teleported. A held attack swing still freezes the character (no step, no re-plan). Speed unchanged.
- **Monsters** (`MonsterSpawner.playerTile`, `entersTile`): a monster never moves its ground position onto the
  player's tile (one already on it may walk off), so the two never share a tile; their attack reach still fits
  beside it. Monster AI, speed and spawns are otherwise unchanged.
- **Combat approach** (`combat/ApproachTiles.ts`, `CombatSystem.approach`): the player walks to a free tile whose centre
  is inside the real attack reach (1.25 - 0.15 margin), nearest first, keeping the chosen tile while it stays good;
  up to 4 tiles tried per re-plan. None reachable 3 times in a row: "Can't reach", the target is dropped and
  `onUnreachable` tells Auto Play. NPCs: the walk ends on a free tile beside them (inside talking range).
- **Auto Play** (`AutoPlayController`): an unreachable monster is skipped for 4 s (another, reachable one is chosen;
  then it is tried again); no way back into the hunting circle: tried again after 1 s, never every tick.
- **Tests:** 735/735 (new `tests/collision.test.ts`: occupancy, death / respawn, walker collision and own-tile escape,
  paths around monsters / to NPCs / blocked corridors, re-planning mid-walk, capped re-planning under a moving crowd,
  surrounded player, approach tiles (synthetic and on Ashen), monster-side rule, Auto Play unreachable + retry,
  wiring; updated code-text checks in attackLock, castLock order, mobileTouch), typecheck, build.
- **Verified in the dev server** (frames stepped by script): 5 manual Void Mite fights - first swing from an adjacent
  tile at 1.08-1.26 tiles, 0 frames sharing a tile; Auto Play for 60 s - 5 kills, monsters still hit, 0 shared-tile
  frames, no stuck periods, no give-ups; walking at Mateus stops at his tile edge, diagonal input slides past, a click
  on him ends beside him (1.0 tiles); a Void Mite moved into the path mid-walk is walked around and the goal reached.

## Map Object Editor: NPC and portal placement, asset preview (2026-11-29)

- **NPCs and portals in Select mode** (`MapObjectEditor`, `standalone.ts`): an existing NPC or portal is picked by its
  figure, dragged tile by tile (only onto tiles it may stand on, never onto another one's tile) and flipped with
  Original / Mirrored. The move is live: the page places the scene's own entities through `NpcEntity.place` /
  `PortalEntity.place`, so figure, depth, name, quest marker, the point a talk walks to (`npc.position`) and the
  portal's step-on trigger (`portal.definition.tile`) follow at once. One undo step per move / flip. Nothing is
  created, duplicated or deleted (Delete is refused); a locked portal is shown dimmed so it can be placed.
- **Saved with the map** (`world/maps/EntityPlacements.ts`): the map document carries `npcs` and `portals` - tile +
  mirror by id, nothing else. Save to project writes them into `savedMapObjects.json` (one table per line; the
  server rebuilds them field by field); Download / Load carry them too. The game reads them where it builds a map:
  `npcsOnMap` and the new `portalOnMap` return each definition standing where it was placed. Ids, names, art,
  animations, dialogue, quests and portal destinations are the definitions' and are never stored.
- **Mirror in the game:** `NpcDefinition.mirror` / `PortalDefinition.mirror` - the sprite is flipped about its ground
  anchor (feet / foot stay on the spot), an NPC's quest marker and click area follow the flipped figure.
- **Asset list with a preview:** the asset dropdown is a scrolling list; hovering an entry shows its picture in a
  200 x 200 square beside the panel (whole sprite, centred, aspect kept, whole-number enlargement for small sprites,
  nearest neighbour, dark neutral checker so transparency shows; for a walk-in ruin's sheet only its picture). It
  never covers the list or the controls and takes no pointer events; it hides when the pointer leaves the list.
- **Tests:** 734/734, typecheck, build. New `tests/entityPlacements.test.ts` (placement data and its strict reading;
  the game puts NPCs / portals where they were placed and changes nothing else; trigger and destination; document,
  server store and file round trip; preview fit from 32 px to 512 px and sheets; wiring).
- **Verified in the dev server:** editor - Roland selected, dragged to the next tile (a blocked tile refused), mirrored,
  both undone; the Ashen gate portal moved and mirrored, written to the map document, undone, loaded back; previews of
  32 px, 64 px, tree, house sheet, chapel, the 512 x 512 keep (not loaded on that map) and a built-in gate. Game - with
  Dawnkeep's instructor and exit portal moved + mirrored and saved to the project: the instructor stands and faces
  as placed, the game's own approach-and-talk walks to the new spot and opens the dialogue, the portal's old tile no
  longer warps and its new tile warps to Ashen (14, 5). The saved-maps file was then restored byte for byte.
- **Limits:** a portal's blocked side tiles and the other portal's arrival tile are map / portal data and do not move
  with it; a mirrored NPC keeps its `facing` label (only the picture is flipped).

## Class 1 EXP progression - linear Lv.10-49 (2026-11-29)

Not committed, not deployed.

- `src/progression/ExpCurve.ts`: Lv.1-9 table unchanged (3,800 EXP to Lv.10, the Drifter's cap). Lv.10-49 now follow
  `CLASS_1_EXP_CURVE` (`fromLevel` 10, `toLevel` 49, `base` 1,978, `perLevel` 634): RequiredEXP(level) = 1,978 +
  634 x (level - 10) - for the Vanguard and every later Class 1 class (cap Lv.50, `ClassLevelCaps`). Lv.50+ (no class
  reaches it) keeps the old 25 x L^1.5. Everything that asks for EXP (level-ups, the HUD EXP bar, caps, save repair)
  goes through `expToNextLevel`, so nothing else changed.
- Totals: Lv.10-20 48,310; 20-30 111,710; 30-40 175,110; 40-50 238,510; Lv.10-50 573,640; Lv.1-50 577,440.
- Saves: level, EXP progress, stat points and passive points load as they were - every new requirement is larger than
  the old one, so stored progress never overflows (the existing load repair would level it up if it did). At the cap
  any further EXP is thrown away (unchanged rule).
- Not changed: Skill EXP (none exists), monster EXP / Gold rewards, other balance values.
- Tests: 740/740 (new `tests/expCurve.test.ts`: full Lv.1-50 table and the reference values, cumulative totals,
  level-ups / carry-over / cap overflow, EXP bar, Drifter and Class 1 caps, save / load incl. an old-curve save;
  `tests/progression.test.ts` updated for the new Lv.10 value). Game Design Book v1.0 still shows the old curve (a
  released version; the next version picks it up via `compare-values.mjs`).

## Jack / Sonny shield-tap SFX - one strike per contact frame (2026-11-29)

Not committed, not deployed.

- The contact frames were already right (checked in the art: the white contact flash) - Jack sheet frames 3 and 8,
  Sonny 2 and 7, two per idle sequence. The double sound came from the file: `shield_tap.mp3` holds two strikes, a
  faint one at ~7 ms and the main one at ~50 ms (quiet 45-49 ms; decoded and measured), so every contact played as a
  double tap.
- `NPC_FRAME_SFX` entries now carry `fromMs` (`SHIELD_TAP_MAIN_STRIKE_MS` = 46): an NPC tap plays the file from its
  main strike - one strike, at the moment the animation arrives on the contact frame. No delay, no extra playback;
  `npcFrameSfx` returns the entry, `NpcEntity.onSound(sound, offsetMs)` -> `playSfx(..., { offsetMs })`.
- Unchanged: the NPC animations, the Vanguard Sword & Shield shared cast (`CAST_SFX`, the whole file as before).
- Tests 740/740 (`tests/sfx.test.ts` updated). Verified in the dev server (frames stepped by script, one full
  sequence): Sonny at 150 / 900 ms, Jack at 300 / 1,050 ms after the animation starts - two events each, every one
  played from 46 ms.

## Ashen Forest 1 and Dawnkeep's east gate (2026-11-29)

Not committed, not deployed. No new assets.

- New map `ashen_forest1` ("Ashen Forest 1", `src/world/maps/AshenForest1.ts`): 100 x 100, category `ashen`
  (music `ashen_zone`), no monsters, no NPCs. Layout after the reference sketch: a road across the middle (rows 49-51)
  from the city gate in the west to the east edge, five zones joined by paved lanes - Zone 1 farmstead (NW, walk-in
  stone house), Zone 2 burnt grove (SW), Zone 3 clearing (centre plaza with standalone ruins), Zone 4 cottage (NE,
  walk-in small house), Zone 5 fallen hall (SE, sealed ruin). Three ruined houses, no chapel. About 1,530 objects,
  more than 1,000 of them trees, placed by a seeded generator that keeps roads, lanes and lots clear. Only existing
  assets: the Ashen set plus Dawnkeep's `dk2_tower` / `dk2_wall` / `dk2_wall_broken` / `dk2_castle_gate` for the city
  wall on the west edge.
- The way on to Ashen Forest 2 is reserved, without a portal: `ASHEN_FOREST2_EXIT_AREA` (cols 92-99, rows 46-54) holds
  only two gate piers; the road reaches the east edge.
- Portals (`src/world/Portals.ts`): `dawnkeep_east` (Dawnkeep 91,68 -> forest 7,50) and `ashen_forest1_exit` (forest
  3,50 -> Dawnkeep 87,68). Both face SW (a way along the columns), are always open and use the rules of the exit to
  Ashen Crossroads: step-on trigger, arrival guard, the two tiles beside the portal blocked.
- A map may now hold several portals: `portalsOnMap(mapId)`; `GameScene.portals` (`portal` stays the first one), the
  step-on trigger, the click-to-walk and the arrival guard work per portal. The editor lists every portal of a map.
- Dawnkeep: the east wall section at col 89, rows 63-71 is now a tower and a city gate (`dk2_castle_gate` at 89,65,
  passage on row 68); the ruin, clutter and rock that stood on row 68-69 between the smithy and the wall are gone, so
  the path to the gate is clear. This change lives in the SAVED map (`src/world/maps/data/savedMapObjects.json`,
  which the game plays); the built-in layout in `Dawnkeep.ts` still has the closed wall and only gained the exported
  gate constants and the two blocked tiles.
- Registered in `MAP_REGISTRY` (so it is in the Map Editor's map list) and named in `i18n` (en / th).
- Tests: 746/746 (`tests/ashenForest1.test.ts` new; five tests that quoted the one-portal lines or listed the maps /
  portals updated). Typecheck and build pass.
- Verified in the dev server: walked through Dawnkeep's east gate onto the portal -> arrived in the forest at (7,50)
  with the Ashen zone music and 0 monsters; walked from the arrival along the road and a lane into the stone house;
  stepped on the forest portal -> arrived in Dawnkeep at (87,68) without warping back; the tiles beside both portals
  and the gate piers block; the editor opens the map. Screenshots: `review/ashen_forest1/`.

## Portal sprites stand on their tile (2026-11-29)

Not committed, not deployed.

- Every portal used to be drawn 28 px to the right of its tile centre (`PORTAL_VISUAL_OFFSET_PX`), so its base stood
  off its tile and its step-on trigger with it. Now the art's own ground anchor - the centre of the gate's stone base,
  SE (30, 118) / SW (33, 118), mirrored with the gate - stands on the centre of its 64 x 32 tile, for SE and SW,
  mirrored or not (`portalVisualCentre` = the tile centre; the constant is gone). The step-on trigger (0.7 tiles) is
  centred there: the activation tile is the tile the portal stands on.
- The Map Editor shows the game scene's own portal sprites and moves them with `PortalEntity.place`, which uses the
  same spot - so the game and the editor agree.
- Unchanged: sprite size (64 x 128, 1x), animation, facing, destinations, collision (portals do not block), arrival
  point (15 px right of the destination tile), warp rules.
- Tests 746/746 (`dawnkeep.test.ts` portal visuals rewritten: base on the tile centre, anchor centred on the art's base
  in both facings, trigger = the tile; `goldPortal.test.ts` updated). Verified in the dev server with an outline of the
  tile drawn on top: Dawnkeep exit (SE) and Dawnkeep east (SW) stand centred on their tiles; `place` onto other tiles,
  plain and mirrored, keeps the anchor on the tile centre. (The standalone editor page needs the developer password, so
  it was checked through the same scene and code path.)

## Jack / Sonny shield tap = one flam per contact (2026-11-29, supersedes "one strike per contact")

Not committed, not deployed.

- Investigated duplicates: one trigger path (`NpcEntity.update` -> `onSound` -> `playSfx`), one listener, one update
  per frame, one WebAudio source per call; contact frames confirmed in the art (Jack 3 / 8, Sonny 2 / 7). The file
  itself is a flam: a sharp grace click (0-42 ms) and the main strike from ~50 ms, both channels identical.
- As asked ("a drum flam note"): each contact plays the WHOLE file again (from its onset), one source per contact - the
  46 ms start point (`SHIELD_TAP_MAIN_STRIKE_MS`, `fromMs`) is removed. The Vanguard Sword & Shield cast is unchanged.
- Verified by hooking every WebAudio source start in the dev game, frames driven in real time for one full sequence:
  4 starts - Sonny +0 s (frame 2), Jack +0.15 s (frame 3), Sonny +0.74 s (frame 7), Jack +0.89 s (frame 8) - each the
  whole flam (from 7 ms, 514 ms long). Jack and Sonny are two guards whose taps are one frame (150 ms) apart.
- Tests 746/746 (`tests/sfx.test.ts`).

## Monster item drops and selling at the Vanguard Master (2026-11-29)

Not committed, not deployed.

- Loot items (category `loot`, stackable 99 per slot, `ItemDefinition.sellPrice`): Insect Leg / ขาแมลง (1 Gold),
  Mutant Pelt / หนังกลายพันธุ์ (3), Vulture Feather / ขนแร้ง (5), Boar Tusk / เขี้ยวหมูป่า (7). Icons are the supplied
  32 x 32 PNGs, copied unchanged (already transparent, no half-transparent pixels) to `public/assets/items/loot/`, with
  the sources in `art-source/items/loot/`.
- Drop tables: `src/monsters/MonsterDrops.ts` (data per existing monster id: voidmite, mutant_wolf, dark_avian =
  Corrupted Avian, mutant_boar; 60% each). `rollDrop` uses ONE random number per death. `CombatSystem.onKill` - the one
  kill credit for manual play and Auto Play, claimed once per monster life - puts the item straight into the bag
  (the usual "obtained" notice). A full bag says "Inventory full" and the item is lost; it is never kept back.
- Kill Gold is now Void Mite 1, Mutant Wolf 1, Corrupted Avian 2, Mutant Boar 2. EXP and combat stats are unchanged.
- Selling: `ShopDefinition.buysItems` (the Vanguard Master: true). Rules are in `checkSale` (pure). The slot must still
  hold the item and enough of it; the quantity must be a whole number of 1 or more; the item needs a price; the Gold
  must stay at or under its maximum. Items without a price default to 0 Gold and cannot be sold - this includes the
  tutorial rewards, potions, scrolls and tomes. `ShopService.sell` removes the items (`InventoryService.takeFromSlot`)
  and adds the Gold (`GoldService.add`) in one step.
- Shop window: the Buy and Sell tabs both work. Sell lists the bag's items 8 per page (with < 1/2 > paging), each with
  its icon, "xN" and unit price. Details show the price per item, "In this slot", the quantity row (-, amount, +, MAX,
  clamped to 1..stack), the total, and SELL. SELL opens a confirmation ("Sell X xN for G Gold"). Only its SELL sells,
  exactly that slot, item and amount, once (the pending sale is used up first, then the rules check again). CANCEL,
  Esc or CLOSE drop the sale. A zero-price item shows the reason, and SELL is greyed. Gold, the bag and the HUD follow
  at once, with a "Sold ..." notice. Buy is unchanged. The window is reusable for any later shop that `buysItems`.
- Testing rule (README "Testing rules"): non-audio tests run with BGM and SFX muted at runtime
  (`window.__XENOBLIGHT__.sound.mute = true`), never through the saved audio settings.
- Tests 759/759 (new `tests/monsterDrops.test.ts`; gold, EXP-curve, level-cap, catalog, stack-limit and shop tests
  updated). tsc and the build pass.
- Verified in the dev server with audio muted at runtime:
  - Auto Play killed 3 Void Mites: +1 Gold each and 3 Insect Legs in the bag.
  - 80 kills through the real kill credit gave exactly +120 Gold and 50 drops (62.5%). Calling the kill credit a
    second time on each dead monster paid nothing.
  - At the Vanguard Master (opened by clicking the NPC): selling 3 Boar Tusks moved Gold 123 -> 144 exactly once,
    even with a double click on the confirmation.
  - Selling a whole stack of 16 with MAX emptied the slot (+16) and selected the next item.
  - CANCEL and Esc sold nothing. The tutorial dagger shows 0 Gold and cannot be sold. Buy still works.
  - A save round trip kept the Gold and the stacks.
  - On mobile (740 x 360, touch), paging, MAX, the confirmation and the sale (+16 Gold) all worked.
  - No console errors.

## Mobile audio and the Interact button in conversations (2026-11-29)

Not committed, not deployed.

- **Mobile audio.** Phaser unlocks Web Audio once, on the first touch, click or key. If that first resume is refused,
  it removes its listeners for good, and the sound manager stays locked. Safari refuses a resume started on
  `touchstart`. While locked, BgmDirector never starts the music and Sfx drops every effect. Mobile browsers also
  suspend or interrupt the context in the background or behind a locked screen, and only a gesture may resume it.
  On iPhone, Web Audio follows the silent switch.
- New `src/audio/MobileAudio.ts`, with the pure rules in `MobileAudioRules.ts`. It is installed in touch mode only, so
  desktop runs exactly as before. What it does:
  - Every gesture (touchstart / touchend / pointer / mouse / click / keydown, capture phase) resumes a context that
    is not running. Once the context runs, it releases Phaser's lock.
  - `visibilitychange` (hidden) and `pagehide` suspend the context.
  - Visible, `pageshow` and focus resume it at once where allowed; otherwise the next touch does.
  - `navigator.audioSession.type = 'playback'` where supported (iOS Safari 16.4+): sound plays with the silent switch
    on. A side effect: other apps' music pauses while the game plays.
  - Nothing is replayed. The one music voice keeps its place, its fades run on the audio clock, and effects are not
    queued while silent. Volume settings are untouched.
- **Interact button.** The mobile action button now acts as a conversation's NEXT. The same step a tap on the window
  does (`DialogueWindow.goOn`).
  - While a question is shown, the button does nothing; the player must tap an answer.
  - Taps closer together than 250 ms advance one line only.
  - For 500 ms after a conversation closes (any way), the button does nothing, so the closing tap never reopens it.
  - Rules are in `src/ui/touch/InteractButton.ts`.
  - The conversation's dim layer is on the window camera, which Phaser hit-tests before the HUD camera. So a tap that
    lands only on that layer and on the button's circle is passed to the button (`TouchControls.isOnAction`).
  - Tutorial guide lines (not modal) and desktop Space are unchanged.
- Tests 765/765: new `tests/mobileAudioInteract.test.ts` covering refused-then-allowed resume, the lock release,
  background and return, iOS 'interrupted', the touch-only wiring, and the Interact rules and wiring. tsc and the
  build pass.
- Verified in the dev server, mobile emulation 740 x 360.
  - Audio, with sound ON:
    - Background, emulated with the page hidden and the frame loop stopped as on a phone: the context suspends and
      the audio clock stops.
    - On return: the same single music voice continues from the same position. Started 1, stopped 0, 1 voice.
    - The "Phaser gave up" lock state (context suspended, manager locked, SFX dropped): one real tap gives a running
      context, the lock released, the music continuing (still 1 voice), and an SFX playing.
    - Desktop reload: no keeper; music as before.
  - Interact, with audio muted at runtime:
    - Next to the Vanguard Instructor, the button opens the greeting. On its question, the button does nothing; the
      answer must be tapped.
    - On the reply, the button closes it. An immediate second tap does not reopen it; a tap after a pause opens the
      greeting normally.
    - In a 4-line conversation: a fast double tap advances 1 line; a tap on the window itself still advances; the
      last line closes with its callback run once.
    - No console errors.
- Not testable here: real Android Chrome, iOS Safari and installed-PWA devices. The pane's browser allows audio
  without a gesture, so the refused-unlock and background cases were emulated as described above.

## Map Editor "Save to project": verified on disk and pushed to open game pages (2026-11-29)

Not committed, not deployed.

- **Investigation.** Every step of the save was reproduced on a separate dev server (port 5174, a throwaway editor
  password in its environment, never written to a file) and all of it worked:
  - Placing, moving, mirroring, scaling, offsetting and deleting objects; moving and mirroring an NPC and a portal;
    saving a map that had never been saved (Ashen Forest 1).
  - Each change reached `src/world/maps/data/savedMapObjects.json`, survived an editor reload, and was played by a
    freshly loaded game page on both dev servers. A save is source data, so it also survives a dev-server restart.
  - The original failure could not be reproduced as such.
- **Gap found.**
  - The dev server deliberately does not reload open pages after the editor's own save, so the editor keeps its undo
    history.
  - That also meant an open game page kept the map data it had started with. Re-entering the map, a respawn, Load
    Game or New Game all built the OLD layout and NPC / portal spots until the browser page itself was reloaded.
  - So "changes are not applied to the actual game" whenever the game tab was already open.
- **Fix.**
  - `tools/map-editor/savedMaps.mjs`: after the atomic write, the file is read back and must hold exactly what was
    written. Otherwise the save fails with a reason, and the editor shows "Not saved: ..." in red. `onWrite`
    receives every map the file now holds.
  - `vite.config.ts`: after each verified save or removal, the dev server sends that data to every open page (custom
    HMR event `xenoblight:saved-maps`).
  - `src/world/maps/SavedMapsLive.ts` (loaded by MapRegistry; dev only, since there is no `import.meta.hot` in
    builds) replaces the saved objects (`replaceSavedMapObjects`) and the NPC / portal placements
    (`replaceSavedEntities`). An unreadable payload changes nothing.
  - Every map built from then on uses the new data, without reloading the page. A map already on screen keeps what
    it shows until it is built again.
  - Editor success text: now names the NPC / portal placements saved and says open game pages use them from their
    next map load. It still appears only after the server confirmed the verified write.
- Tests 767/767 (`tests/savedMapObjects.test.ts`: write + read-back + whole-file report incl. removal; live update of
  objects / NPCs / portals and refusal of a bad payload; wiring). tsc and the build pass.
- Verified in the dev server, audio muted:
  - A game tab left open (same page, no reload) received the save. When it re-entered Dawnkeep, the Vanguard Master
    stood on the newly saved tile, unmirrored.
  - Logging out and then saving showed a red "Not saved: the session has ended ...".
- Cleanup:
  - All test placements were restored: the map file is byte-identical to the committed one.
  - The test server was stopped, and the throwaway password and cookie files were deleted.

## Vanguard Skill Tomes teach their skills (2026-11-29)

- **Rule.** USE on a Vanguard skill tome in the Inventory teaches its skill at Skill Lv.1 and uses up exactly one tome.
  - It reuses the Drifter skill-scroll path: `CharacterInventorySource.scrollAt` offers USE for `skill_tome` too, and
    `GameScene.useItem` sends both categories to `useScroll`.
  - `items/ConsumableUse`: `skillTaughtBy(itemId)` gives a scroll's `teaches` or a tome's `tomeOf`.
    `scrollProblem` checks a tome's class against `classId`: a non-Vanguard gets `wrongClass`.
  - Every rule (alive, not blocked, one in the bag, class, not known yet) is checked before anything leaves the bag,
    so a refusal keeps the tome.
  - The weapon in hand does not matter for learning. Casting still checks it (`GameScene.skillUsable`, unchanged).
  - Drifter scrolls are unchanged: no class rule.
- **Notices.**
  - Success: the existing `notifications.skillLearned`.
  - Refusals: `notifications.alreadyLearned` and the new `notifications.wrongClass`
    ("Only a {class} can learn {skill}" / "เฉพาะ {class} เท่านั้นที่เรียนสกิล {skill} ได้").
  - Tome info line: `itemInfo.tomeLearn` replaces `tomeNotYet`.
- **Skill window.** Each Vanguard skill's `scrollItemId` is now its tome (`tome_<skill>`), so a locked skill's hint
  names the tome.
- **Refresh.** The Skill window, the hotbar, the touch controls and the Auto Play window already refresh on
  `SkillService.onLearned`. Learned skills are kept in the save file and across weapon swaps, as before.
- **Not changed.** Tome prices stay at 1 Gold. No Skill EXP and no levels 2-5. No balance changes.
- **Tests.** 775/775. New `tests/vanguardTomes.test.ts` covers:
  - all 8 tomes bought, learned at Lv.1 and used up;
  - the refusals keep the tome;
  - learning with any weapon, with the casting weapon rule still enforced;
  - hotbar, Auto Play rotation, weapon swaps and Save / Load;
  - the Inventory USE action, both languages, and the wiring.
  - `shop` and `vanguard` tests were updated for the new tome text and `scrollItemId`. tsc and the build pass.
- **Verified in the dev server, audio muted.** A code-made Lv.10 Vanguard with no skills, in memory only (nothing
  saved):
  - **Shop:** bought all 8 tomes from the Vanguard Master (Gold 20 -> 12) plus a second Cleaving Strike tome.
  - **Learning:** learned all 8 from the Inventory with no weapon, then the Greatsword, then the Sword & Shield. Each
    showed "เรียนรู้สกิล ... แล้ว".
  - **Refusals:** the duplicate tome was refused ("เรียนสกิลนี้ไปแล้ว") and kept. With the class set to Drifter, the
    tome was refused with the class notice and kept.
  - **Hotbar:** all 8 assigned from the Skill window to slots 1-8.
  - **Manual casting:** each skill cast once with its weapon. Each paid its SP and started its cooldown.
    - Cleaving Strike with the Sword & Shield was refused with the wrong-weapon notice.
    - Earthshatter out of range was refused without paying anything.
  - **Auto Play:** with the Greatsword it cast War Cry, Iron Will, Cleaving Strike, Crescent Slash and Earthshatter.
    With the Sword & Shield it cast Shield Bash, Sword Tempest and Shield Shockwave, and never another weapon's skill.
  - **Save / Load** (in memory) kept the class, all 8 skills at Lv.1 and the hotbar.
  - No console errors.

## Vanguard Passive Tree: rank 3 of the node before, no level requirements (2026-11-29)

- **Rule.**
  - No passive node needs a character level any more, capstones included. `levelRequired`, the `level` upgrade
    error and its texts (`passive.requiresLevel`, `requiresLevelOnly`, `errors.level`) are gone.
  - The root still comes first. Every other Vanguard node needs its preceding connected node, the one its line comes
    from (`requires` = `drawFrom`), at rank 3. When that node has fewer than 3 ranks, it needs all of them
    (`requiresRank`, set in `VanguardTree.ts`; `VANGUARD_PREREQUISITE_RANK = 3`).
    - Root (1/1) opens the two Masteries, Weapon Training, Lasting Fury and Lasting Defense.
    - A Mastery at 3 opens its weapon branches and Retaliation; each next node needs the one before it at 3.
    - Earthshatter Mastery 3/3 opens Titan's Leap and Cataclysm.
    - Weapon Grandmaster follows its line from Martial Proficiency (3).
  - `PassiveProgress.prerequisiteRank` / `prerequisiteMet` serve the rule and the window. The Drifter tree is
    unchanged (rank 1).
  - Points are unchanged: 10 at the class change, +1 per level, 50 at Lv.50.
- **Window.**
  - A node is drawn locked until its prerequisite rank is met.
  - Requirement line: "Requires {node} Rank {rank}" / "(met)", red while unmet.
  - The error reads "Requires {node} Rank {rank} first." (Thai: "ต้องมี {node} ระดับ {rank} ก่อน").
- **Saves (decided: refund on load).**
  - `sanitizePassiveProgress` refunds every ranked node whose prerequisite is below the rank it needs, then every node
    after it in the chain. It repeats until nothing changes, because grid chains are not ordered by `step`.
  - This includes points spent under the old level rules (e.g. Mastery 1/5 with branch nodes). The refunded points
    are free to spend again. Nodes that meet the rule keep their ranks.
  - Rank caps, unknown nodes, points from the level and overspending are repaired as before.
  - The Drifter tree uses the same check at rank 1, so nothing changes for it.
- **Not changed.** Effects, max ranks, connections, icons, layout and balance.
- **Tests.** 777/777 (`tests/vanguard.test.ts`):
  - data: no level requirements; each node's prerequisite and rank;
  - progression at Lv.10 / 15 / 23 / 50, including a capstone on a Lv.23 character;
  - the new reset test;
  - loading: old-rule ranks refunded with their dependents, rule-meeting ranks kept, an out-of-order chain followed
    to its end, overspend reset, Drifter orphan refunded;
  - the new Save / Load test.
  - tsc and the build pass.
  - `docs/vanguard.md` (unresolved decision 1) records the decided rule.
- **Verified in the dev server, audio muted.** A code-made Lv.15 Vanguard, in memory only:
  - Only the root was available at first. After it, its five neighbours lit up.
  - Greatsword Mastery at 2/5 kept Crescent Mastery locked ("ต้องมี Greatsword Mastery ระดับ 3", button disabled). At
    3/5 the three Greatsword branches opened ("(ผ่าน)").
  - Efficient Sweep (Lv.20 under the old rule) unlocked on the Lv.15 character.
  - Enter on locked Heavy Cleave showed "ต้องมี Focused Cleave ระดับ 3 ก่อน" and spent nothing.
  - Save / Load (in memory) brought back the same ranks and points.
  - Reset refunded 10 points, kept the root and locked the branches again.
  - No console errors.

## Vanguard Skill EXP and Skill Levels 1-5 (2026-11-29)

- **Data.** `src/skills/SkillExpTables.ts` holds one table per class.
  - Vanguard: 16,000 / 49,000 / 95,000 / 175,000 (335,000 in all), max Skill Lv.5.
  - The Drifter has no table, so its skills are unchanged.
  - The existing Lv.1-5 scaling rows (damage, cooldown, buff value) are used as they were. SP costs are unchanged.
- **State.** `SkillsState` gains `exp` (EXP toward each skill's next level) and `training` (the one training skill).
  - Saved in the save file. `sanitizeSkills` keeps only valid values: learned skills with a table, EXP below the
    next requirement, a trainable training skill.
  - Older files load as they were.
- **Rules.**
  - `SkillProgression.addSkillExp`: levels up automatically and carries extra EXP over (several levels at once if
    enough). At Lv.5 nothing more is kept.
  - `SkillService` adds: `training`, `setTraining`, `progress`, `gainSkillExp`, `onLevelUp`, `onProgress`.
  - Changing the training skill keeps every skill's level and EXP.
- **Earning (`SkillTraining`, wired in `CombatSystem`).**
  - `strike` records the weapon skill that took HP from a monster (`SkillParticipation`, per monster life). This
    covers every target of an area skill, one by one; misses and counters do not count.
  - `onKill` pays after the once-per-life kill claim, and after Character EXP / Gold / drops:
    - the training skill gets 100 % of the monster's EXP reward (`monsterExpReward`, so every present and future
      monster counts);
    - an attack skill gets it if it damaged that monster (any finishing blow, basic attacks included);
    - War Cry / Iron Will get it if their buff is running at the kill.
  - Paid at Lv.50 too: Character EXP is capped there, Skill EXP is not.
  - Never paid for casting alone or from quests.
  - A record is taken at the death, so a death never pays twice.
  - Records are pruned when the monster is gone, has respawned (another life) or went home healed. All records are
    cleared when the player is defeated; a map change starts a new CombatSystem with none.
- **Skill window (Vanguard).**
  - Rows: "Lv.N", "MAX LEVEL" at Lv.5, and "Training" for the training skill, which also gets a purple outline.
  - Detail panel: "Skill EXP x / y (p%)" with a progress bar, or "Skill Lv.5 · MAX LEVEL" with a full bar.
  - TRAIN THIS SKILL sits next to ASSIGN HOTKEY and reads "Training" (disabled) for the current one.
  - Notices: "{skill} reached Skill Lv.{level}!" and "Now training {skill}" (EN / TH).
  - The Drifter's window layout is unchanged.
- **Pace.** The character EXP from Lv.10 to Lv.40 is 335,130, so one skill trained from Lv.10 reaches Lv.5 at about
  character Lv.40 (tested).
- **Tests.** 790/790. New `tests/skillExp.test.ts` (13 tests):
  - table and pace; level-ups with carry-over and the Lv.5 stop; scaling rows apply at once;
  - training switch keeps progress; eligibility rules; participation (once per death, lives, pruning, defeat);
  - AoE and basic-attack finishes; all 8 skills Lv.1 -> 5 on kills; Lv.50; Save / Load and bad data;
  - window layout; both languages; wiring.
  - tsc and the build pass.
- **Verified in the dev server, audio muted.** A code-made Vanguard with all 8 skills at Lv.1, in memory only:
  - **Training choice:** TRAIN THIS SKILL in the Skill window set Crescent Slash; the row was highlighted and the
    notice shown.
  - **Kill without the skill:** a mite killed by a basic attack alone gave no Skill EXP.
  - **Single-target kill:** a Cleaving Strike kill gave 20 (the mite's EXP).
  - **Level-up:** at 15,990 EXP, the next kill reached Lv.2 with 10 carried, and "Cleaving Strike
    เลเวลสกิลเพิ่มเป็น Lv.2!" was shown. The window then showed 280 % / 2.75 s.
  - **Buff training:** War Cry training paid 20 for a basic-attack kill while War Cry was running.
  - **Auto Play:** paid Crescent Slash for its own kills (20 each).
  - **AoE:** one Shield Shockwave killed 3 grouped mites and paid 60.
  - **Lv.50:** a Shockwave kill of 2 mites paid 40 Skill EXP while Character EXP stayed unchanged.
  - **MAX LEVEL:** shown for a Lv.5 skill.
  - **Save / Load + map change:** levels, EXP and the training skill came back exactly.
  - No console errors.
  - A player death was not played through in the browser. The skill data lives on the character and a defeat only
    clears combat records (tested).

## Movement and pathfinding: no more getting stuck on map objects (2026-11-29)

- **Root causes.** Found offline by walking the game's own movement, pathfinder and follower on the real maps,
  thousands of random walks, with and without moving monsters.
  1. `Pathfinder.clearLine` tested the footprint only at points 0.1 tile apart. Objects' thin ground-collision
     pieces (posts and the like) between two samples were missed. A planned line ran through one, and the
     character stopped flush against it.
  2. The search started from the centre of the character's tile. When that centre was blocked (a post in the tile,
     standing against a wall), no path was found at all, so the replan after (1) failed and the walk ended.
     Clicks from such spots did nothing.
  3. The combat approach re-plans every 350 ms, and each new walk reset the 400 ms stuck timer. Stuck detection
     therefore never fired during a combat or Auto Play chase, and the same blocked route was retried forever.
- **Fixes.**
  - `clearLine` sweeps: every 0.1-tile step is tested as one box covering the footprint at both ends, so nothing
    between samples is missed.
  - The search starts from the real position: its own tile and the 8 around it, each reached by a swept line from
    that point.
  - Goal tiles whose centre is blocked use the nearest standable tile.
  - `PlayerMovement`: diagonal steps go straight when everything they sweep over is free (checked in 0.005-tile
    pieces), so the walk follows the planned line and never squeezes past a corner.
  - Axis steps check the swept box, so a fast step can no longer jump over a thin post (pre-existing gap).
  - Speed is unchanged: 3.6 tiles/s straight and diagonal (tested).
  - `PathFollower`:
    - **Stuck detection:** stuck means less than 0.25 tile of real ground progress in 400 ms, and it carries across
      re-plans to the same goal (within 1.5 tiles).
    - **When stuck:** the tile ahead is avoided for 3 s (`AvoidedTiles`, planning only) and the walk is re-planned
      around it, so the same blocked route is never taken again.
    - **Re-plan cap:** at most 8 re-plans in a row; the count resets only when the remaining route reaches a new
      low by 1+ tile. Oscillation and endless loops are impossible, yet long walks through traffic are not
      given up.
    - **Clearance re-checks:** run from the start of the current leg (the same line as planned), so crossing a
      tile no longer triggers needless re-plans.
    - **Short endings:** a walk that ended short of its goal looks once more and continues only if that gets
      closer.
  - **Manual click (`nearest`):** when the destination cannot be reached, the walk ends on the reachable tile
    nearest to it, and the search may cover the whole map (long ways round Dawnkeep's walls exceeded the 6000-node
    budget). Combat approach, Navigate and Auto Play stay strict, so an unreachable target still fails and Auto Play
    picks another (`onUnreachable`, unchanged).
  - **Portals:** routes never cross a portal tile unless the walk is to that portal (`PlayerController.keepOff`,
    set by GameScene). Before, an ordinary route could step onto a portal and warp the character to another map.
- **Never bypassed.** Nothing moves the character except collision-checked steps (no teleport, no pushing out).
  Monsters and NPCs still block by their tiles. The Combat Animation Lock still holds the walker.
- **Not handled.** A character placed inside an object's collision (only possible by a debug teleport, or a map
  edit placing an object over a saved position) cannot move. Freeing it would need bypassing collision, which is
  not allowed.
- **Offline results** (300 random walks per map, the real collision):
  - Static: every walk arrives, or ends at the nearest tile when the goal is truly unreachable. 0 stalls,
    0 oscillation.
  - 12 moving monsters on the route: 279 / 295 / 294 of 300 reached (Dawnkeep / Ashen Crossroads / Ashen Forest1);
    the original code reached 84 / 45 / 40 of 200. The rest are mostly monsters standing at the goal. 0 stalls.
  - Search time: median 1-3 ms, worst ~55 ms (original ~48 ms).
- **Tests.** 802/802. New `tests/pathing.test.ts` (12 tests): both root cases on the real Dawnkeep data, swept lines,
  real-position start, nearest-tile endings, no corner squeezing, speed, stuck recovery, combat re-plan
  stuck carry-over, moving monsters on all three maps, static walks on all three maps, portal keep-off with the
  full-map search, wiring. One collision.test wiring line updated. tsc and the build pass.
- **Verified in the dev server, audio muted.**
  - **Dawnkeep:** 6 walks (gate, plaza stalls, church, castle, west quarter, back) all arrived, 24 tiles in about
    6.4 s. The once-failing click outside the wall now stops inside it on the same map (no warp). A real click into
    the ruined wall section walked into the ruin.
  - **Ashen Crossroads:** 6 walks among 80 live monsters arrived. Auto Play kept killing (5 + 7 kills in 80 s) with
    no stuck chases in the later windows.
  - **Ashen Forest1:** 6 walks between farmstead, grove, clearing and cottage arrived.
  - No console errors.

## Character Creation update, class outfit previews, Vanguard unarmed combat, Male Bald coverage (2026-11-29)

- **Character Creation.**
  - Female Bald is no longer offered (`STARTER_HAIRSTYLE_IDS.female`); Male Bald stays.
  - Female Bald master art stays registered and on disk (Drifter, basic, Vanguard), and a saved female Bald character
    still loads unchanged (tested).
  - Gender switch: `StarterCharacters.hairstyleForGender` always lands on a hairstyle the new gender offers. Hair
    stays hair (the same place among hairstyles with hair), male Bald becomes Straight Bangs, and the colour is
    kept.
- **Class outfit previews (data-driven).**
  - `TRIAL_OUTFIT_IDS` = every class's outfit from `CLASS_DEFINITIONS` (`CLASS_OUTFIT_IDS`: Drifter, Vanguard), then
    Basic Wraps.
  - The preview follows gender, hairstyle and colour, e.g. `char_female_bob_red_vanguard`.
  - New characters still start as Drifters.
  - **Permanent rule** (README "Class rules", memory, `tests/characterCreation.test.ts`): every newly implemented class
    must include its outfit preview in Character Creation, with art for every starter look.
- **Vanguard unarmed combat.**
  - `tools/export-vanguard.mjs` exports the 4 approved unarmed clips for all 57 looks (26 male, 31 female, Bald
    included, all 5 colours, rows SE SW NE NW, SHA-256 checked): 228 new sheets.
  - Every existing sheet (1,044) was byte-identical to the latest approved revision, so nothing else changed.
  - Approved timing: stance 1 frame; idle 6 × 150 ms looping; basic attack 8 × 100 ms with impactFrame 5; hit
    reaction 6 × 100 ms with reactionFrame 2.
  - `VanguardCombatAnimator` uses the unarmed set whenever neither Greatsword nor Sword & Shield is in hand, and
    switches at once on equip / unequip.
  - `attackClipFor(weapon, classId)`: an empty-handed Vanguard swings `unarmed_basic_attack`, timed and locked on its
    own impact frame (hit at 400 ms, lock 800 ms). The Drifter keeps Unarmed Punch.
  - The unarmed swing plays the existing punch SFX (`attack_unarmed`).
- **Male Bald.**
  - Vanguard: complete. Static, walk, both weapon sets, the 6 skill clips, both shared cast clips, and the unarmed
    set: the same sheets as any hairstyle (tested).
  - Drifter: static + walk were already in.
- **Missing in the Sprite Forge** (reported, nothing made up):
  1. Male Bald Drifter dagger combat set (combat_idle, dagger_thrust, self_heal, hit_reaction).
     - Only SE / NE are registered for Bald + Drifter. The SW / NW mirrors and the combined 4-direction sheets /
       metadata were never approved, so `export_game_combat.mjs` cannot export the set.
     - The game therefore has no Male Bald Drifter combat set (no `unarmed_punch` either: the game's Drifter combat
       sets need the dagger set).
     - The approved Male Bald Drifter unarmed stance / idle / punch / hit sheets exist in the forge but cannot be used
       until then.
  2. Death animations: none are approved in the Sprite Forge for any character, Drifter or Vanguard. The game has no
     death clip (unchanged).
  3. Unarmed buff-aura offsets: the War Cry / Iron Will aura offsets are approved per weapon stance only. Unarmed, the
     aura uses the Greatsword offsets as before.
- **Tests.** 809/809. New `tests/characterCreation.test.ts` (7 tests). Updated: starterCharacters, creationSelectors,
  vanguard, vanguardCast, unarmedPunch and sfx. tsc and the build pass.
- **Verified in the dev server, audio muted.**
  - **Creation:** outfits cycle Drifter → Vanguard → Basic Wraps. Female hairstyles cycle without Bald. Male Bald →
    female Straight Bangs, Long Side Part (red) ↔ male Long Middle Part (red).
  - **Loading:** all 228 unarmed sheets load at the right sizes. The game's loader built all 4 unarmed animations in
    every facing for all 57 looks.
  - **Male Bald Vanguard, no weapon:**
    - unarmed attack → hit about 440 ms after the swing started → back to the unarmed combat idle;
    - hit reaction when struck;
    - equip / unequip switched between the Greatsword, Sword & Shield and unarmed idles and swings at once;
    - Auto Play: 8 unarmed swings, 8 kills, lock ≤ 0.86 s, punch SFX cued on every swing.
  - **Female Twin Buns Silver Vanguard, mobile touch mode (740 × 360):**
    - the touch attack button walked to the locked mite, then `unarmed_basic_attack` → kill → unarmed idle;
    - with the Greatsword equipped: `greatsword_basic_attack` and its idle; unequipped again: the unarmed swing;
    - unarmed hit reaction when struck;
    - no console errors; the settings key was removed afterwards.
  - Real-device mobile was not tested.

## Buff aura: shown 2 s after the cast, then faded out (2026-11-29)

- **Timing (global).** `src/combat/vfx/BuffAuraTiming.ts`: `BUFF_AURA_TIMING = { showMs: 2000, fadeMs: 500 }`, used
  by every persistent buff aura (War Cry, Iron Will, and any later one through `BuffAuraLayer`).
  - `auraOpacity` is 1 while shown, then fades in a straight line to 0.
  - `auraFinished` marks the removal.
- **`BuffAuraLayer`.**
  - `play(id)`: a successful cast or recast (`BuffService` "started") replays the aura from full opacity. One
    still showing is replaced, never doubled.
  - `update(delta)`: advances each aura's own game-time clock, sets the opacity, and destroys its sprites when the
    fade ends.
  - `sync(active)`: removes an aura at once when its buff ends or is cleared. It no longer starts auras, so buffs
    still running from the map before show none.
- **Unchanged.**
  - The buff itself keeps its whole duration and effect.
  - Assets, sizes, positions, colours, stance offsets, layers, cast clips and the cast frame.
  - Offensive skill VFX and the healing VFX (not using this timing; tested).
- **Buff icons.** The game has no buff icons or duration indicators yet, so there was nothing to keep visible.
  Nothing was added.
- **Tests.** 812/812. New `tests/buffAura.test.ts` (3 tests); updated aura wiring assertions in vanguard and
  vanguardCast. tsc and the build pass.
- **Verified in the dev server, audio muted.**
  - War Cry, then Iron Will 1 s later: both auras together, each fading on its own clock.
  - A clean run: full opacity for 2.0 s, removed at 2.5 s, 3 sprites.
  - A recast while showing restarted it at full opacity, still 3 sprites.
  - After the auras were gone, both buffs kept running (66 s / 111 s left, stats unchanged).
  - Auto Play recast both buffs; each aura was removed 2.5 s later.
  - No console errors.
  - Screenshots taken while an aura shows pause the page, and the aura runs on game time like the buffs, so its
    on-screen time then looks longer.

## Ashen Forest 1 monster sounds, made with ElevenLabs (2026-11-30)

Attack, Get Hit and Death sounds for all five Ashen Forest 1 monsters - **Mutant Deer, Undead Farmer, Mutated
Soldier, Giant Land Jellyfish, Mutant Crocodile** (15 sounds) - generated through the ElevenLabs MCP server (Remote
MCP, OAuth, user scope in Claude Code) and approved one monster at a time with their animations.

- **Files:** WAV masters + every delivered layer, prompts and mix recipes in `art-source/audio/sfx/generated/`
  (its README has the method, lengths, loudness and credits); the game loads `public/assets/audio/sfx/<id>.ogg`
  (OGG Vorbis q6, 11-27 KB each) and falls back to `<id>.m4a` (AAC) where OGG Vorbis cannot be decoded
  (`Sfx.ts` load, Safari before 18.4). `tools/import-sfx.mjs` encodes them from the masters (`GENERATED`, bitexact:
  re-importing gives the same bytes); the 30 supplied MP3 files and their catalog entries are unchanged.
- **Events:** hit - when the monster is damaged (its hit reaction); death - once, when it dies; attack - its hit lands
  on the attack's approved **impact frame** (frame 6: 500 ms, the jellyfish and the crocodile 625 ms) with the growl / wind-up before
  it (`MONSTER_ATTACK_SFX_ALIGN` 'peak', `monsterImpactDelayMs`, scheduled in `GameScene`). The first four
  monsters keep their sounds starting with the attack animation ('onset'), unchanged.
- **No duplicates:** one attack sound per swing; a swing whose monster died (or stopped swinging) before the sound is
  due plays nothing; one death sound per death; the existing per-source repeat guard and voice limits apply (the
  deaths: 2 voices, 150 ms).
- **Loudness:** matched to the existing monster sounds as heard in game (momentary max after the game's playback
  gain): existing -21.0 to -12.1 LUFS (median -16.2), new -17.4 to -14.1 (median about -15.7; the crocodile's attack
  is the quietest so its short jaw snap is not limited flat).
- **Tests:** `tests/sfx.test.ts` - the supplied-file test now covers the 30 supplied MP3s, a new test checks the
  generated set (masters, OGG Vorbis, m4a, layers and recipes kept, whole-file playback, lengths: attack / hit
  0.3-0.8 s, death 0.8-1.5 s), a new test checks the impact sync against the real Monster Forge timing, and the
  monster-sound and scene-wiring assertions were updated. Typecheck, build and `npm test` (842 / 842) pass.
- **Verified in the dev server** (Ashen Forest 1, game stepped at 60 fps, audio muted at runtime): all 45 sounds
  decode, none failed; for each of the five monsters the attack sound's hit came 1-6 ms from the animation's impact
  frame (500 / 500 / 500 / 633 / 633 ms), played whole (offset 0); a hit played the hit sound at once; a monster killed
  mid-swing played its death sound once and no attack sound; every m4a fallback decodes. Browser storage left empty.
- **Not verified:** listening in the game, real iOS / Android devices.

## Ashen Forest 1 monsters: five Monster Forge monsters, all nine rebalanced, Elite tier (2026-11-30)

The Mutant Deer, Mutant Crocodile, Undead Farmer, Mutated Soldier and Giant Land Jellyfish from Monster Forge are in
the game, spawned in Ashen Forest 1, and all nine monsters carry the specified stats. Existing ids are kept (the Dark
Avian stays `dark_avian`).

- **Art:** `tools/import-monster-forge.mjs` reads each approved stage folder (from the monster's manifest, or the
  Complete bundle's versions for the Deer, or the only version for the Crocodile) and writes
  `public/assets/monsters/<id>/` + `src/monsters/art/<id>.generated.json`. Atlases are byte copies; the one-row
  static is stacked into the usual 4-row layout with every pixel unchanged (checked). Checked on import: sheet size
  = frames x canvas x 4 facings, binary alpha, no empty facing, the static's feet on its ground anchor (the Jellyfish
  hovers 8 px above it). The metadata keeps frame duration, loop, `impactFrame` (6 for all five), `reactionFrame`,
  the ground anchor (origin = anchor + (0.5, 1)), the hit VFX pivot per facing and the source / imported sha256.
  `MonsterArt.forgeArt()` turns it into timing (frame rate = 1000 / ms), hit frame and red-flash frames (1..reactionFrame).
- **Hit VFX:** drawn on the target as before; for the Monster Forge sets the approved pivot of the facing lands on the
  target's hit anchor (`monsterVfxOrigin`, `AttackVfxRequest.origin`); the older four stay centred.
- **Stats (all nine, `MonsterDefinition` / `MonsterExpRewards` / `MonsterGoldRewards`):** Level, HP, ATK, DEF, HIT,
  FLEE, EXP, Gold, respawn and type exactly as the table (Mutant Wolf EXP 30, Dark Avian 50, Mutant Boar HP 120 /
  DEF 4 / FLEE 70 / EXP 70, ...). Proposed (not specified, change freely): footprint, wandering, attack interval,
  reach, chase speed and leash of the five new ones. Loot: the existing tables unchanged; the five new monsters drop
  nothing (no table was given).
- **Elite tier:** `tier: 'normal' | 'elite'` on every monster (data). The Giant Land Jellyfish is the first Elite:
  one spawn point (never two), respawn 600 s after its death (`ELITE_RESPAWN_DELAY_MS`). The time runs on the wall
  clock in `EliteRespawnBook` keyed by map + spawn point, so leaving and re-entering the map never brings it back
  early (it starts "gone" for the time left). The monster info shows "[Elite] Giant Land Jellyfish" (world nameplate
  and the touch target HUD). No other multipliers or abilities.
- **Social Aggro (Mutant Crocodile, 3 tiles):** any attack on a crocodile (hit, miss or the killing blow, via
  `takeDamage`) makes the living crocodiles within 3 tiles of it that are not fighting yet join against the player
  (`MonsterSpawner.alertPack` -> `joinFight`); joiners alert nobody (no chain). Collision, movement and disengage are
  the normal ones.
- **Aggressive (Undead Farmer, 3 tiles):** a wandering farmer chases the player within 3 tiles and gives up (walks
  home, back to roaming) once the player is farther than 3 tiles. If it cannot reach the player (stuck), it waits at
  least 4 s and does not chase again while the player stays within 1.5 tiles of that spot. Attacked, it follows the
  normal retaliation rules. Every other monster keeps its behaviour.
- **Spawns (`MonsterSpawns.ashen_forest1`, 81):** Zone 1 (upper left) 20 Mutant Deer, Zone 2 (lower left) 20 Mutant
  Crocodiles in packs of 3 (one of 2, 2-2.8 tiles apart so Social Aggro matters), Zone 3 (centre) the Jellyfish on
  the clearing's plaza north of the road, Zone 4 (upper right) 20 Mutated Soldiers, Zone 5 (lower right) 20 Undead
  Farmers. Every point is a free tile with room for the footprint, off roads / lanes and houses and vents, at least
  8 tiles (straight and walking) from the arrival and the portal, reachable, 6+ tiles from the next monster (outside
  the packs). The map layout is unchanged.
- **Auto Play:** the five are hunted by default (also for older saves, once); its window lists the map's five.
- **Sounds:** the Deer, Farmer, Soldier and Jellyfish sounds came from the Sound System session (entry above). The
  Mutant Crocodile has none yet.
- **Tests:** new `tests/forestMonsters.test.ts` (stats of all nine, tiers, behaviour data, loot, art / timing / VFX
  pivots per monster, spawns, crocodile packs, the Elite respawn book and the behaviour wiring); old assertions
  updated to the rebalance (`autoPlay`, `expCurve`, `interaction`, `ashenForest1`, `monsterArt`, `monsterDrops`,
  `monsterSpawns`, `progression`, `questFlow`). Typecheck, build and `npm test` (841 / 841) pass.
- **Verified in the dev server** (Lv.25 Vanguard, audio muted, game stepped at 60 fps): 81 spawned, none rejected;
  labels incl. "[Elite] Giant Land Jellyfish"; a provoked crocodile pulled its pack mates within 3 tiles and no one
  farther (A-B-C in a line 2.5 tiles apart: C stayed); a farmer ignored the player at 3.6 tiles, chased at 2.6,
  attacked, gave up at 5 tiles and went back to roaming; killing the Jellyfish paid 250 EXP and 10 Gold and played
  its hit VFX; re-entering the map kept it gone; its respawn time was 600 s after the death; Auto Play hunts all nine.
- **Open points:** the Crocodile's Attack Hit VFX metadata still says `status: "review"`, it has no manifest / Complete
  ZIP, and Monster Forge's CLAUDE.md lists Codex as its owner - imported as delivered, worth a final approval. The
  Deer's VFX folder is `attack_hit_vfx_review_v1` (the version its Complete ZIP ships). Not verified: Skill EXP from
  the new monsters in the browser (same code path as every monster, unit-tested), listening, mobile.

## Potion Merchant in Dawnkeep, Yellow Potion (2026-11-30)

A new shop NPC beside the Vanguard Master sells the three potions; the new Yellow Potion restores 200 HP.

- **NPC:** `potion_merchant` "Potion Merchant", Dawnkeep tile (39, 43) between the market stalls (39, 41) and (39, 45),
  as in the placement reference, facing SE. The supplied 64 x 64 picture is used unchanged
  (`art-source/npcs/potion_merchant/PotionMerchant.png` -> `public/assets/npcs/potion_merchant/`), feet on row 56
  (anchor 32, 57), head marker point (32, 7). Talking to it opens its shop at once (the existing `shopOfNpc` flow).
- **Item:** `consumable_yellow_healing_potion` - EN "Yellow Potion", TH "ยาเหลืองฟื้นฟู"; stackable consumable,
  `use.restoreHp` 200 (never above Max HP), sell price 1. Icon: the supplied 16 x 16
  (`art-source/items/yellow_healing_potion_16x16.png`) doubled to 32 x 32 by nearest neighbour. It uses the existing
  potion rules unchanged: Inventory USE, the Q potion slot (any HP potion goes there), the 300 ms double-use guard,
  99 per stack, and Auto Play's HP Potion rule (it drinks whatever is on Q, 1 s apart).
- **Shop (`SHOPS.potion_merchant`):** Red Healing Potion 1, Yellow Potion 2, SP Recovery Potion ("Blue", ยาฟ้าฟื้นฟู)
  1 Gold; it buys items at their own sell price (`buysItems`). Sell prices: all three potions 1 Gold (the Red and
  SP potions had none - 0, unsellable - and got 1 by the user's choice; any shop that buys items, the Vanguard Master's
  too, pays that).
- **Tests:** new `tests/potionMerchant.test.ts` (item, names, icon pixels, HP cap and use rules, Q slot + save/load,
  NPC tile on open ground between the stalls, art unchanged, shop list and prices, buy / sell / not enough Gold /
  not for sale, selling all three potions, save/load of Gold and bag); item and NPC lists updated in `items`,
  `quest02`, `starterArmor`, `classChange`, `npc`, `monsterDrops` (sell prices), `potionSlots`; the Red / SP potion
  definitions in `rolandFlow` / `spRecovery` now include their sell price. Typecheck, build and `npm test`
  (849 / 849) pass.
- **Verified in the dev server** (audio muted): the merchant stands between the two stalls; clicking it opened its
  shop (Red 1, Yellow 2, Blue 1, Thai names and descriptions); bought 3 Yellow (10 -> 4 Gold, one stack of 3), sold 1
  through the confirm dialog (4 -> 5 Gold, 2 left); USE restored 100 -> 300 HP and capped 450 -> 480 (Max HP); Q
  drank one from the Q slot; Auto Play at 12 % HP drank the last one. No console errors; browser storage left empty.
- **Not changed:** map objects, the other NPCs, the Red / SP potion effects, the Vanguard Master's listings.
