# Vanguard (Class 1) - implementation notes

Source of truth: `Xenoblight_Vanguard_Combined_V3.pdf` (Design Draft V3), `Xenoblight_Vanguard_Combined_V3_64_Node_Icons_32px.zip`,
and the approved Vanguard assets in Xenoblight Sprite Forge. The PDF calls itself a design draft ("not an order to put into
code yet", balance not locked): every number from it lives in data files and is easy to change.

**Class change (added 2026-11-28):** a Lv.10 Drifter becomes a Vanguard at the **Vanguard Instructor** in Dawnkeep's fountain
plaza (`src/classes/ClassChange.ts`, `src/dialogue/ClassChangeTalks.ts`; a short talk, no quest). The change keeps the
character (level, EXP, status points, inventory, skills, quests) and switches class id, outfit and passive tree.

**Not in the game:** no class-change quest / menu, no skill
scroll, no Skill EXP - so a converted Vanguard has the class, its art, Base Status, level cap 50 and passive tree, its two starter weapons (Wooden Sword and Shield, Iron Greatsword - given with the change),
but none of the 8 skills yet. `src/dev/VanguardFixture.ts` makes code-only test characters, which nothing in
the game imports. Normal play (a Drifter, Lv.1-10) is unchanged.

## Where things are

| What | File |
| --- | --- |
| Class data (base status, level range, weapons) | `src/classes/ClassDefinitions.ts` |
| Level caps | `src/progression/ClassLevelCaps.ts` (drifter 10, vanguard 50) |
| Passive tree, 64 nodes | `src/passives/VanguardTree.ts` (+ icons `src/passives/vanguardNodeIcons.json`) |
| Skill / combat modifiers (keys) | `src/skills/SkillMods.ts`, per character: `src/skills/CharacterMods.ts` |
| Skill data (Lv.1-5 tables) | `src/skills/VanguardSkillData.ts`, maths: `src/skills/SkillMath.ts` |
| Areas, leap | `src/combat/SkillFootprint.ts` |
| Buffs | `src/combat/Buffs.ts`, `src/combat/BuffService.ts` |
| Retaliation | `src/combat/Retaliation.ts` |
| Combat wiring | `src/combat/CombatSystem.ts` (castWeaponSkill, castBuff, tryCounter), `src/scenes/GameScene.ts` |
| Art: clips / VFX / auras | `src/characters/combat/VanguardCombatArt.ts`, `VanguardVfxArt.ts`, `VanguardCombatAnimator.ts`, `src/combat/vfx/VanguardVfxLayer.ts`, `BuffAuraLayer.ts` |
| Exported assets (generated) | `src/assets/vanguardAssets.generated.json`, `public/assets/characters/<gender>/vanguard/`, `public/assets/vfx/player/vanguard/` |
| Export tool | `tools/export-vanguard.mjs <forgeRoot> <gameRoot>` (reads the forge, writes only into the game) |
| Test fixture | `src/dev/VanguardFixture.ts`; tests `tests/vanguard.test.ts` |

## Imported Sprite Forge assets

4,106 approved manifest records (latest revision of each, SHA-256 checked) -> 57 looks x 16 sheets = 912 PNG + 18 VFX PNG.

- Looks: male Bald + Mohawk (forge "spike"), Side Swept, Middle Part, Slicked Back, Long Middle Part x 5 colours (26);
  female Bald + Straight Bangs, Twin Buns, Bob, Ponytail, Fluffy Curls, Long Side Part x 5 colours (31).
- Per look: static 8 directions (256x128), walk 6x8 at 125 ms, and 14 combat sheets (rows SE SW NE NW):
  Greatsword stance, combat idle (6 x 150 ms loop), basic attack (8 x 100 ms, impact frame 5), Cleaving Strike (8 x 100, F5),
  Crescent Slash (8 x 100, F5), Earthshatter (8 x 110, F6), hit reaction (6 x 100, reaction F2); Sword & Shield stance, combat
  idle, basic attack (F5), Shield Bash (F5), Sword Tempest (F5), Shield Shockwave (10 x 100, F6), hit reaction.
  Only revision above 1: male Bald Greatsword stance SE / SW r2.
- VFX: Cleaving Strike r1, Crescent Slash trail + hit r1, Earthshatter **r2** (stone spikes; behind + front), Shield Bash r1,
  Sword Tempest r1 (3x1 and 3x2 sheets), Shield Shockwave r1 (3x3 and 5x5 sheets; behind + front), War Cry aura r1,
  Iron Will aura r1 (3 pieces each, offsets for all 16 stances).
- Male and female timing is identical (the export refuses anything else). Female VFX offsets come from the female animation
  metadata where the forge recorded them (Cleaving Strike, Earthshatter, Shield Bash); the others use the shared offsets.

### Missing assets (reported, nothing was made up)

1. **Active-skill icons** - none supplied. Each skill shows the supplied passive icon of its own branch for now.
2. **Counter VFX** - none approved. A counter shows the shared grey impact on the attacker and the word COUNTER.
3. **Unarmed Vanguard combat clips** - none. A Vanguard with an empty weapon slot fights with the standing frames (timing still works).
4. **Buff cast animation** - none (by design: "do not generate buff animations"). War Cry / Iron Will go off without a clip.
5. **Crescent Slash 3x2 / Earthshatter 5x5 sheets** - not approved as their own sheets (Sword Tempest 3x2 and Shield Shockwave
   5x5 are). Grand Crescent draws the approved trail on both tile rows (no scaling); Cataclysm scales the approved Earthshatter
   effect x 5/3 about its slam-point anchor, nearest-neighbour, as the forge metadata prescribes - a 5/3 scale is not
   pixel-perfect; a dedicated 5x5 sheet would be.
6. **Vanguard weapon items / icons** - none (out of scope; art comes later).

## Status System audit (as found in the source)

- **Primary stat points per level:** yes - 3 per level from Lv.2 (`STATUS_RULES.pointsPerLevel`), for every class. A Lv.10
  character has 27, a Lv.50 one 147.
- **Automatic per-level growth:** only HIT and FLEE, +2 per level each. Max HP, SP, ATK, DEF, MDEF, ASPD, crit do not grow by
  level. Nothing was added.
- **Main stats are all active** (`status/DerivedStats.ts`): STR Melee ATK +0.5; DEX Ranged ATK +0.5, HIT +1, ASPD; INT MATK
  +0.5, Max SP +1; VIT Max HP +6, DEF / MDEF +0.25; AGI FLEE +0.5, ASPD; LUK Crit +0.1 %, Material Find +0.05 %.
  (Ranged ATK, MATK, MDEF and Material Find are computed and shown but nothing in combat uses them yet - monsters deal
  physical damage only.)
- **How values combine:** derived = formula(class base, level, total main stats) + flat bonuses (passives, equipment) ->
  Max HP x (1 + maxHp %) -> stat x (1 + sum of percent bonuses: weapon Mastery, Fortified Shield, War Cry, Iron Will) ->
  ASPD: percent of the gap to 81, then flat points, clamped 0..74. Damage = ATK - DEF (min 1); crit x critDamage %; hit
  chance = 75 + HIT - FLEE (5..95 %).
- **What changed for classes:** the formulas' constants (6 ATK, 100 HP, 20 SP, DEF 1, MDEF 0.5, HIT 104, FLEE 103, ASPD 11)
  moved into `ClassDefinitions` as the Drifter's base; the Vanguard has its own. The formulas themselves are untouched and
  shared. Base ASPD follows the weapon in hand (12 Greatsword, 15 Sword & Shield).
- **Interpretation to confirm:** the PDF's HIT 106 / FLEE 103 are taken as the class constant at Lv.1 (like the Drifter's
  104 / 103), so a Lv.10 Vanguard has HIT 124 / FLEE 121 (Drifter Lv.10: 122 / 121).

## Proposed Lv.10-50 progression (for review - nothing beyond the existing rules is implemented)

The game already gives 3 stat points per level, so no new growth system is needed:

- Keep **3 stat points per level** for the Vanguard (120 more from Lv.10 to 50) and **no automatic stat growth**. Level then
  gives choice (points), not free power; the class identity comes from the base status, the tree and the skills.
- 1 passive point per level (implemented): 10 at Lv.10, 50 at Lv.50.
- If per-level growth is wanted later, add it as data on the class (`ClassDefinition`), e.g. Max HP +6 and Melee ATK +0.5
  per level (the value of 1 VIT / 1 STR) - not as new formulas.

## Balance: Vanguard vs a real Lv.10 Drifter (measured in the game)

| Lv.10 | Max HP | SP | Melee ATK | DEF | MDEF | HIT | FLEE | ASPD (interval) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Drifter, no points, starting armour | 100 | 20 | 6 | 2 | 0.5 | 122 | 121 | 11 (1400 ms) |
| Drifter, STR 28, 10 passive points, Rusty Dagger | 110 | 20 | 32.5 | 8 | 6.5 | 132 | 121 | 11 (1400 ms) |
| Drifter, STR 15 / VIT 14, same passives, dagger | 192 | 20 | 26 | 11.25 | 9.75 | 132 | 121 | 11 (1400 ms) |
| Vanguard, class base, Greatsword, nothing else | 480 | 75 | 30 | 15 | 6 | 124 | 121 | 12 (1380 ms) |
| Vanguard, STR 28, Greatsword, 0 passive points | 480 | 75 | 43.5 | 15 | 6 | 124 | 121 | 12 (1380 ms) |
| Vanguard, STR 15 / VIT 14, Sword & Shield | 558 | 75 | 37 | 18.25 | 9.25 | 124 | 121 | 15 (1320 ms) |

Against the hardest monster today (Mutant Boar: 100 HP, ATK 42, DEF 2):

| | Hits to kill it | Boar hits to kill the player |
| --- | --- | --- |
| Drifter STR, basic / Power Thrust | 4 / 2 | 4 |
| Vanguard STR, basic / Cleaving Strike Lv.1 | 3 / 2 | 18 |
| Vanguard STR 15 / VIT 14 (Sword & Shield), basic | 3 | 25 |

**Finding:** offence rises moderately (+34 % ATK before any weapon - the Vanguard has no weapon item yet, the Drifter's
dagger gives +4), but **survivability rises about 4.5x** (480 vs 110 HP, DEF 15 vs 8, SP 75 vs 20). That is far more than
the "slightly stronger after the class change" the design asks for; a Void Mite deals 1 damage to a Vanguard. The values are
implemented as written and marked provisional. A base nearer Max HP ~200-240, DEF ~8-10, SP ~35-40 would give a modest
step; that is a design decision, not made here.

## Unresolved design decisions (nothing was invented for these)

1. **Per-node prerequisites** - DECIDED 2026-11-29: no node has a character-level requirement (capstones included). The root
   comes first; every other node needs its preceding connected node (the one its line comes from) at rank 3, or at its max
   rank when that node has fewer than 3 ranks (root 1/1, Earthshatter Mastery 3/3). Branch nodes are taken in order; the
   weapon branches and Retaliation need their Mastery at 3; Martial Mastery and the buffs start from the root. Points
   (1 per level, 50 at Lv.50) are the only other limit. Loading a save refunds every rank whose prerequisite is not met
   (points spent under the earlier level rules included), and everything after it; the points can be spent again.
2. **SP rounding** - costs are exact (18 SP at -25 % = 13.5); the HUD shows whole SP.
3. **How percent bonuses combine** - Mastery, Fortified Shield, War Cry and Iron Will add up, then multiply once.
4. **Skill learning and Skill EXP** - DECIDED 2026-11-29:
   - Each skill is learned at Lv.1 from its tome (1 Gold, test price).
   - Levels 2-5 come from Skill EXP: 16,000 / 49,000 / 95,000 / 175,000, 335,000 in all (`src/skills/SkillExpTables.ts`,
     per class).
   - Only the chosen training skill earns it, at 100 % of each defeated monster's EXP:
     - an attack skill earns it when it damaged that monster;
     - War Cry / Iron Will earn it when their buff is running at the kill.
   - It is still paid at Lv.50. Training one skill from Lv.10 reaches Lv.5 at about character Lv.40.
5. **Base status vs Drifter** - see the balance finding above.
6. **Counter balance** - a counter uses the normal hit / crit roll and deals 100 % ATK + branch bonuses; chance 0 % without ranks.
7. **Executioner / Juggernaut** - plain +10 % damage as in V3 (data; a combo mechanic may replace them later).
8. **Damage reduction cap (25 %) / DEF cap (85 %)** - proposals in the PDF, not implemented (Iron Fortress tops out at 5 %).
9. **Buffs on death, in save files** - buffs survive death and map changes, are not saved (a loaded character has none).
10. **Vanguard without a weapon** - base ASPD 12 is assumed; no unarmed clips exist.
11. **Auto Combat** - casts buffs first when they are not running, then the hotbar's attack skills in the player's order;
    Shield Shockwave only with the target inside its area.
12. **Single-target and front skills on a far monster** - the character walks into reach first (like Power Thrust); with the
    locked target (Keyboard Only, mobile) a front skill is refused beyond its own reach (1.5 tiles, 2.5 enlarged).

## Shared cast animations (2026-11-29)

War Cry and Iron Will are cast with the shared cast clip of the weapon in hand: `greatsword_cast` (the approved War Cry stomp) or `sword_shield_cast` (the sword-to-shield tap) - 8 x 100 ms, effect and aura on cast frame 5, under the animation lock. Approved and exported for the male Vanguard (all 26 looks) and the female Vanguard (all 31 looks; female export 2026-11-29). Details: PROJECT_STATUS.md, "Vanguard shared cast animations - integration report" and "Female Vanguard cast animations - export".
