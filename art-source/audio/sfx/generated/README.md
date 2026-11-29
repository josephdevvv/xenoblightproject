# Generated monster sound effects (Ashen Forest 1)

Fifteen monster sounds made for the game with ElevenLabs (2026-11-29/30), each approved by the project owner with
its animation before it went in. The game loads the OGG files that `node tools/import-sfx.mjs` encodes from the
WAV masters here; which event plays which sound is in `src/audio/SfxRules.ts`.

| Monster | Attack | Get Hit | Death |
| --- | --- | --- | --- |
| Mutant Deer | 777 ms - aggressive grunt, crystalline antler strike | 457 ms - short distorted deer cry | 1160 ms - mutated groan, body hits the ground (frame 6) |
| Undead Farmer | 580 ms - zombie growl, claw swipe and scratch | 397 ms - raspy undead pain grunt | 927 ms - decaying groan, body and bone crack on the dirt (frame 6) |
| Mutated Soldier | 677 ms - heavy grunt, blunt club impact | 397 ms - distorted grunt with armor rattle | 1200 ms - monstrous groan, armor clatter, heavy armored crash (frames 6-7) |
| Giant Land Jellyfish | 382 ms - wet tentacle crack, electric discharge | 463 ms - distorted aquatic squeal | 1080 ms - organic deflation, electricity dying away |
| Mutant Crocodile | 570 ms - reptilian growl, jaw snap on the bite frame | 427 ms - sharp aggressive hiss | 1250 ms - deep reptilian growl fading into silence |

## Folders

- `masters/<id>.wav` - the original masters (16-bit PCM, 44.1 kHz stereo, never resampled). The game's
  `public/assets/audio/sfx/<id>.ogg` (OGG Vorbis q6, 11-27 KB) and the `.m4a` fallback (AAC 160 kbit/s, for
  browsers that cannot decode OGG Vorbis) are encoded from these.
- `<monster>/layers/*.mp3` - every variation ElevenLabs delivered, unchanged (MP3 128 kbit/s, 44.1 kHz - the
  format its Flows return; there was no WAV download).
- `<monster>/generation.json` - model, prompt, length and prompt influence of every layer, the Flow id and the
  generation ids.
- `<monster>/recipe.json` - how each master was built from the layers: the part of each layer used, where it sits,
  gain and fades.

## How they were made

- **Tool:** the ElevenLabs MCP server (`https://api.elevenlabs.io/v1/mcp-creative`, signed in through OAuth in
  Claude Code), one Flow per monster, model `eleven_text_to_sound_v3`, 4 variations per prompt, prompt influence
  0.55-0.6, "close-mic, dry, no reverb" in every prompt.
- **Layers, not one prompt:** single prompts such as "grunt, then a crystalline antler strike" came back without
  the second half, so each sound was built from separate layers (a vocal, an impact, a collapse...) and the best
  variation of each was picked from its measured envelope and spectrogram. Layers that came back near silent (the
  first club impacts, two tentacle whips) were regenerated or dropped.
- **Timing to the approved animations** (Monster Forge metadata): attack sounds put their hit on the attack's
  impact frame (frame 6: 500 ms, the jellyfish and the crocodile 625 ms) with the vocal / wind-up before it - the game plays them
  peak-aligned (`MONSTER_ATTACK_SFX_ALIGN`). Death sounds place the body hitting the ground where the death
  animation lands. Get Hit sounds start with the hit reaction.
- **Mastering:** a brick-wall limiter at -1.5 dBFS (only transients touched), a 3 ms fade-in and a 30-200 ms
  fade-out, no silence at either end, no music or ambience, no added reverb.
- **Loudness:** matched to the existing monster sounds **as heard in game** - the highest momentary loudness
  (EBU R128, 400 ms) after the game's playback gain (`sfxBaseGain`: every sound's catalog peak to 0.55, quiet
  files raised at most x2.5). Existing monster sounds: -21.0 to -12.1 LUFS, median -16.2. These: -17.4 to -14.1,
  median about -15.7 (deaths -15.3 to -16.1, hits -15.4 to -16.8, attacks -14.1 to -17.4; the crocodile's attack is
  kept a little quieter so its very short jaw snap is not limited flat). The two densest sounds
  (Mutated Soldier hit and death, Jellyfish and Crocodile hits) are mastered quietly (peak 0.12-0.16) so the game's x2.5 gain
  brings them to the same level - the same way the existing Avian and Boar deaths are stored.
- **Credits:** 796 ElevenLabs credits in all (Mutant Deer 220, Undead Farmer 124, Mutated Soldier 176, Giant Land
  Jellyfish 156, Mutant Crocodile 120).
