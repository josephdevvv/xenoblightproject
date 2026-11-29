# Ashen environment set (PixelLab)

Generated on 2026-11-29 for the "redesign the Ashen Crossroads objects and build a reusable Ashen object set" request
(PixelLab asked for in chat, quality first). The set is the object library of every map of the Ashen category:
`src/world/objects/AshenSet.ts` lists its families and the helpers a map places them with. Everything is built from
the files here by `node build.mjs`, which writes each asset to `public/assets/environment/ashen/` and registers its
definition in `src/world/objects/environmentAssets.json` through `tools/import-environment-asset.mjs`.

## How the set was made

- Tool: `create_image_pro` for every image. **41 calls, 470 generations** (`jobs.tsv`: name, job id, canvas, cost).
- One palette for the whole set (42 colours: cold ash greys, weathered stone, charred / dead wood, rust, dry moss,
  ash and bone, a little ember) and one style anchor: the first ruin (`raw/house_stone_a.png`) was the `style_image`
  of every later call (outline, detail, shading). The very first calls used a Dawnkeep ruin for that, so the two
  sets share one way of drawing.
- Light: dim, overcast, no direction. That is the Ashen mood and it is why every object of the set may be placed
  mirrored: nothing ends up lit from the wrong side.
- Houses were generated on a perspective guide (`guides/`: floor outline, tall back walls, low front walls, the
  breach) made with `make-guide2.mjs`; props as candidate sets (4, 16 or 25 per call), the picks are in
  `assets.config.mjs`.
- Scale: nothing is resized. A sprite is used at the size it was generated for the game's 64 x 32 tile grid; the
  base of every building was measured on its picture (`grid.mjs`).

## Walk-in ruins

`houses.mjs` turns a house picture into an asset a character can enter (see its header):

- **collision**: one box per wall segment - the two back walls whole, the front walls without their breaches - plus
  the fallen beams in the back corner. Lot tiles stay walkable; the offset of the base on its lot is chosen so every
  breach is centred on a tile (the pathfinder walks tile centres).
- **layers**: the picture split at the back corner into the two back walls (each sorted by its own wall base: whoever
  is inside stands in front of both, whoever is behind one is hidden and the wall fades), and one layer per front
  wall segment. A front segment is a *copy* of its pixels stored below the picture in the same PNG and drawn `at` the
  place it repeats, sorted by that segment's base: it covers the legs of whoever stands inside behind it and is
  covered by whoever stands outside in front of it.

The ruined chapel (`ashen_chapel`, lot 5 x 9) is built the same way. One piece of its long front wall, beside the altar,
is as tall as a back wall: it stays part of the picture and the floor behind it is closed off, so nobody stands behind
it. Empty rows above a picture are cut off the sheet, which keeps every sheet inside the 512 px asset limit.

`node houses.mjs --review` writes `review/house_<id>.png`: the front pieces tinted, the collision boxes and the lot
grid over the picture.

## Rejected / not used

| Image | Why |
| --- | --- |
| `raw/house_stone_a.png`, `house_small_a`, `house_timber_a`, `hall_stone_a` | first enterable houses: their doorways were framed doors about a third of a tile wide - too narrow to walk through. Regenerated with open breaches (`*_b`). `house_stone_a` stayed the style anchor |
| `raw/collapsed_house_a.png` | came out in warm sand and orange: regenerated in the set's greys (`collapsed_house_b`) |
| `raw/monument.png`, `raw/shrine_*.png` | drawn as scenes with a floor / wall behind them: regenerated as isolated objects (`monument_b`, `shrine_b_*`) |
| `raw/gate_tower_0.png`, `_2` | sand-coloured round towers; the square grey piers (`gate_pier_*`) are used at gates |
| `raw/chapel_a.png` | the smaller of the two chapel attempts (base 3.6 x 6.6 tiles); `chapel_b` (4.9 x 8) is the landmark |
| unpicked candidates (`raw/<name>_<n>.png`) | spares; `assets.config.mjs` lists the ones in the game |

## Files

| Path | What |
| --- | --- |
| `jobs.tsv` | every generation call (job id = the PixelLab image id) |
| `raw/` | the images exactly as downloaded |
| `final/` | each asset as imported (a walk-in ruin: the sheet with its front pieces) + its definition (`<id>.json`) |
| `guides/` | perspective guides sent with the house calls |
| `assets.config.mjs` | image -> asset id, lot, measured base, front wall segments, collision |
| `houses.mjs`, `build.mjs` | the walk-in ruin builder; copies and imports everything (`node build.mjs [id ...]`) |
| `grid.mjs`, `overlay.mjs`, `estimate2.mjs`, `zoom.mjs`, `crop.mjs`, `montage.mjs`, `sheet.mjs`, `fetch.mjs`, `flip.mjs`, `png.mjs`, `make-guide*.mjs` | measuring and review helpers |
