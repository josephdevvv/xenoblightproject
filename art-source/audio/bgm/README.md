# Background music sources

Original, uncompressed masters. They are **not** shipped: the game loads only the encoded files in
`public/assets/audio/bgm/`, rebuilt from these by `node tools/encode-bgm.mjs`.

| Source (48 kHz, 16-bit stereo PCM) | Length | Track id | Plays |
| --- | --- | --- | --- |
| `MainMenuBGM.wav` (32.5 MB) | 177.48 s | `main_menu` | Main Menu and Character Creation (one track across both) |
| `DawnKeepBGM.wav` (33.7 MB) | 184.00 s | `dawnkeep` | The Dawnkeep map |

Both were supplied by the project owner on 2026-11-28 (the WAV metadata says "made with suno"). Do not edit them;
add a new file for a new master.

## Encoding

```
FFMPEG="C:\path\to\ffmpeg.exe" node tools/encode-bgm.mjs      (or ffmpeg on PATH; it needs libvorbis)
```

| Output | Codec | Setting | Result |
| --- | --- | --- | --- |
| `main_menu.ogg` | OGG Vorbis, 48 kHz stereo | libvorbis VBR `-q:a 6` | 3.74 MB, about 177 kbit/s |
| `dawnkeep.ogg` | OGG Vorbis, 48 kHz stereo | libvorbis VBR `-q:a 6` | 3.85 MB, about 176 kbit/s |
| `main_menu.m4a` | AAC-LC, 48 kHz stereo | 192 kbit/s | 4.11 MB - fallback only |
| `dawnkeep.m4a` | AAC-LC, 48 kHz stereo | 192 kbit/s | 4.26 MB - fallback only |

The `.m4a` copies are loaded only by browsers that cannot decode OGG Vorbis (iOS / macOS Safari before 18.4), or as
the second try when an OGG file fails to decode. Encoded with ffmpeg n7.1.1.

## Loop preparation (the only change to the music)

Measured on the masters: about 0.2 s of silence before the first note (with a tiny blip in the first 7 ms), and an
ending that fades to about -40 dB but stops on a non-zero sample (a step of up to 0.027 of full scale against the
first sample - a faint tick when looped as is).

The encoder therefore cuts the first 0.15 s (silence only - the music starts later), fades the first 5 ms in and the
last 20 ms out. Nothing else is touched: no normalisation, no resampling, no crossfade. The encoded tracks are 177.33 s
and 183.85 s, exact to the sample in OGG, and loop from the fading tail straight into the quiet intro.

## Ashen zone (added 2026-11-29)

| Source (48 kHz, 16-bit stereo PCM) | Length | Track id | Plays |
| --- | --- | --- | --- |
| `AshenZoneBGM.wav` (34.7 MB) | 189.68 s | `ashen_zone` | Every map of the `ashen` map category (Ashen Crossroads now) |

Supplied by the project owner on 2026-11-29 ("made with suno"). Encoded on its own with
`node tools/encode-bgm.mjs ashen_zone` (the same ffmpeg n7.1.1, the same settings; the other encoded files were not
rewritten): `ashen_zone.ogg` 3.74 MB (about 165 kbit/s), `ashen_zone.m4a` 4.40 MB (fallback only).

Loop preparation: this master starts on the music itself (no silent lead-in), so nothing is cut (`leadIn: 0`); the
first 5 ms fade in and the last 20 ms fade out as for the other tracks. The ending already fades to silence (RMS of
the last 0.1 s about -88 dB). The encoded track is 189.68 s, exact to the sample in OGG.
