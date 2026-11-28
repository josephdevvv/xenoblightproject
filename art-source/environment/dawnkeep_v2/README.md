# Dawnkeep v2 environment set (PixelLab)

Generated on 2026-11-28 for the "Dawnkeep environment and visual overhaul" request (PixelLab use approved in chat:
quality first, no cap on attempts). Everything Dawnkeep draws is built from the files here by `node build.mjs`, which
copies each chosen image **byte for byte** to `public/assets/environment/dawnkeep_v2/` and registers its definition in
`src/world/objects/environmentAssets.json` through `tools/import-environment-asset.mjs`.

## How the set was made

- Tool: `create_image_pro` (PixelLab Pro) for every image; canvases from 48 x 48 (gravestones) to 512 x 512 (the keep;
  the church is 448 x 512). **53 calls, 785 generations** (`jobs.tsv` lists every call: name, job id, canvas, cost).
- One palette for the whole set (54 colours: the game's ash greys + warm stone, timber, slate, terracotta, crimson,
  gold / fire, moss) so every pixel of every sprite comes from the same colours.
- One style anchor: the first timber house (`raw/test_house_guide.png`) was the `style_image` of every later call
  (outline, detail, shading).
- Perspective guides (`guides/`, made by `make-guide.mjs` / `make-guide2.mjs`): a plain 2:1 isometric block of the
  wanted footprint and height on the same canvas, passed as a labelled reference image. The generated building sits on
  the block's base, which fixes the camera angle, the tile-grid direction and roughly the size.
- Lighting is the same everywhere: from the upper left - left-facing walls lit, right-facing walls in shade.
- **Directional variants** (`*_b`, `wall_y_3`, `wall_broken_y`, `gate_castle_y_4`): buildings and walls are never
  flipped in the game, because a flip would put the light on the wrong side. The other direction was generated as its
  own image, with the first image as a reference ("the same design, door now on the left-facing wall"). Walls and the
  citadel gate needed a mirrored copy of the first image as the layout reference before the generator would turn them.
  Trees, rocks, fences and small props are plain mirrors.
- Props come as candidate sets (4, 16 or 25 per call); the picks are listed in `assets.config.mjs`.

## Rejected / not used

| Image | Why |
| --- | --- |
| `raw/gatehouse_x.png` | first town gate: its arch was only 1.5 tiles wide - regenerated as `gate_main_x` on a guide with a 3-tile gap |
| `raw/wall_y.png`, `raw/wall_y_2.png` | asked to run along y, came out along x again |
| `raw/gate_castle_y.png`, `_2`, `_3` | the citadel gate along y: three attempts came out along x; `_4` is used |
| unpicked candidates (`raw/<name>_<n>.png`) | kept as spares; see `assets.config.mjs` for the ones in the game |

## Files

| Path | What |
| --- | --- |
| `jobs.tsv` | every generation call (job id = the PixelLab image id) |
| `raw/` | the images exactly as downloaded |
| `final/` | the chosen images under their asset ids + the definition (`<id>.json`) each was imported with |
| `guides/` | perspective guides and mirrored layout references sent with the calls |
| `assets.config.mjs` | image -> asset id, lot, measured base (bottom corner pixel + size in tiles), collision |
| `build.mjs` | copies and imports everything (`node build.mjs`, or `node build.mjs <id> ...`) |
| `overlay.mjs`, `estimate2.mjs`, `montage.mjs`, `sheet.mjs`, `fetch.mjs`, `flip.mjs`, `png.mjs` | measuring and review helpers |

## Measuring a building

`node overlay.mjs out.png 4 <name> ...` draws each image with its estimated base diamond; `<name>:xb,yb,w,h` overrides
the estimate. `(xb, yb)` is the bottom corner pixel of the walls' base and `w x h` its size in tiles. From those four
numbers `build.mjs` derives the ground anchor (the base's centre), the collision box (exactly the base, centred on a
whole-tile lot) and the depth box. Nothing is scaled: every sprite is drawn 1:1.
