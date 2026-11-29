# Sound effect sources

`source/` holds the supplied sound effects exactly as delivered (`soundeffect001.zip`, 2026-11-29; 30 MP3 files,
48 kHz stereo, original Thai file names). They are never edited.

`node tools/import-sfx.mjs` (ffmpeg needed for measuring only) copies each file **byte for byte** to
`public/assets/audio/sfx/<id>.mp3` under an English id and writes the measurements the game uses to
`src/audio/sfxAssets.generated.json` (length, onset, loudest moment, audible end, peak level). Nothing is re-encoded.

| Id | Supplied file | Used for |
| --- | --- | --- |
| `monster_voidmite_attack` / `_hit` / `_death` | เสียงแมลงโจมตี / เสียงแมลงโดนโจมตี / เสียงแมลงตาย | Void Mite |
| `monster_avian_attack` / `_hit` / `_death` | เสียงนกโจมตี / เสียงนกโดนตี / เสียงนกตาย | Dark Avian |
| `monster_wolf_attack` / `_hit` / `_death` | เสียงMutantWolfโจมตี / เสียงMutantWolfโดนโจมตี / เสียงMutantWolfตาย | Mutant Wolf |
| `monster_boar_attack` / `_hit` / `_death` | เสียงหมูป่าโจมตี / เสียงหมูป่าโดนโจมตี / เสียงหมูป่าตาย | Mutant Boar |
| `attack_unarmed` | เสียงต่อย | Unarmed Punch |
| `attack_dagger` | เสียงโจมตีDrifter | Drifter weapon (dagger) basic attack |
| `attack_greatsword` | เสียงโจมตีดาบใหญ่ | Greatsword basic attack |
| `attack_sword_shield` | เสียงโจมตีดาบโล่ | Sword & Shield basic attack, Retaliation counter swing |
| `hit_male` / `hit_female` | เสียงผู้ชายโดนโจมตี / เสียงผู้หญิงโดนโจมตี | Player hit reaction by gender |
| `skill_power_thrust` | เสียงท่าสกิลโจมตีDrifter | Power Thrust |
| `heal` | เสียงเอฟเฟคฮิล | Shared heal sound (Self Heal, future healing skills) |
| `skill_cleaving_strike` | เสียงท่าสกิลCleaving Strike | Cleaving Strike |
| `skill_crescent_slash` | เสียงสกิลCrescent Slash | Crescent Slash |
| `skill_earthshatter` | เสียงสกิลEarthshatter | Earthshatter |
| `skill_shield_bash` | เสียงสกิลShieldBash | Shield Bash |
| `skill_sword_tempest` | เสียงสกิลSword Tempest | Sword Tempest |
| `skill_shield_shockwave_slam` | เสียงสกิลShield Shockwave | Shield Shockwave - the shield slam |
| `skill_shield_shockwave_lightning` | เสียงสกิลสายฟ้าShield Shockwave | Shield Shockwave - the red lightning VFX |
| `cast_stomp` | เสียงกระทืบพื้น | Greatsword shared cast (the stomp) |
| `shield_tap` | เสียงเคาะโล่ | Sword & Shield shared cast; Jack / Sonny shield taps |
| `party_buff` | เสียงสกิลบัพ | Reserved for future party buff skills (nothing plays it yet) |

Which event plays which sound, the levels and the limits: `src/audio/SfxRules.ts`.

## Generated sounds (Ashen Forest 1)

Fifteen monster sounds made with ElevenLabs for the Mutant Deer, Undead Farmer, Mutated Soldier, Giant Land
Jellyfish and Mutant Crocodile (attack, hit, death each) are in `generated/`: the WAV masters, every delivered layer, the prompts and the
mix of each. They are the one exception to "copied unchanged": the importer encodes them from their masters to OGG
Vorbis (+ an AAC `.m4a` fallback). See `generated/README.md`.
