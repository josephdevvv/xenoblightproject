# Map objects and environment assets

How objects are placed on a map, how one asset faces both ways, and how a new environment image (a building, a tree,
a prop - 32 x 32 up to 512 x 512 px) gets into the game without an engine change.

## Three independent sizes

| What | Unit | Where |
| --- | --- | --- |
| Source image | pixels, 32 x 32 .. 512 x 512, any aspect ratio | `texture.width / height` |
| Display size | world px (default = the source size, 1:1; never shrunk to fit a slot) | `display` |
| Footprint | whole tiles of the 64 x 32 grid | `footprint` |

The collision is a fourth thing again: the whole footprint, nothing, a tile mask and / or fractional boxes. The
ground anchor - one source pixel - is the sprite's origin, so scaling and mirroring both happen about the point the
object stands on. Rendering is nearest-neighbour at whole pixels (`pixelArt: true`); nothing is ever smoothed.

## Orientation: a mirror is a transpose

The projection is `worldX = (x - y) * 32`, `worldY = (x + y) * 16`. Flipping a sprite horizontally negates `worldX`
and keeps `worldY` - in tile space that is swapping the axes: `(x, y) -> (y, x)`. So a mirrored placement is drawn with
Flip X **and** its footprint, collision mask, solid boxes, ground anchor and depth box are transposed
(`ObjectGeometry.mirrorSpec`): a 3 x 2 wall along +x becomes a 2 x 3 wall along +y, from one catalog entry and one
texture.

## Placement schema (map data)

`MapObjectPlacement` (`src/world/MapData.ts`); everything after `row` is optional and defaults to the legacy behaviour.

```jsonc
{
  "type": "guild_hall",   // a built-in prop id (TextureKeys.objects) or an environment asset id
  "col": 12, "row": 40,   // minimum corner tile of the footprint AS PLACED
  "mirror": true,         // Flip X + transposed footprint / collision / anchor / depth box   (default false)
  "variant": "sw",        // dedicated directional variant of an environment asset            (default: its own art)
  "offsetX": 0,           // visual offset of this instance, world px - never moves collision (default 0)
  "offsetY": -4,
  "scale": 1              // display scale of this instance about its ground anchor           (default 1)
}
```

On disk a map's objects are a versioned document (`MapObjectData`):

```jsonc
{ "format": "xenoblight-map-objects", "version": 2, "mapId": "dawnkeep", "objects": [ /* placements */ ] }
```

Version 1 (`type`, `col`, `row` only) and bare arrays load as they are: an absent field means its default. Defaults are
never written, so a legacy object is written back exactly as it was read. `canonicalPlacement` rewrites the legacy ids
`city_wall_y` / `city_wall_broken_y` as `city_wall` / `city_wall_broken` with `mirror: true` - the same object.

## Asset schema (`src/world/objects/environmentAssets.json`)

`EnvironmentAssetDef` (`src/world/objects/EnvironmentAssets.ts`). Only `id`, `category`, `texture`, `anchor` and
`footprint` are required.

```jsonc
{
  "id": "guild_hall",                         // lower_snake_case, not a built-in id
  "category": "building",                     // building | landmark | wall | tree | rock | prop | decoration
  "texture": { "path": "assets/environment/forge/guild_hall.png", "width": 512, "height": 512 },
  "display": { "width": 512, "height": 512 }, // world px                         (default: the source size)
  "anchor": { "x": 240, "y": 400 },           // ground anchor, SOURCE pixels
  "offset": { "x": 0, "y": 2 },               // visual offset, world px           (default 0, 0)
  "mirror": "flip",                           // flip | variant | none             (default flip)
  "footprint": { "w": 6, "h": 5 },            // tiles, original orientation
  "collision": {                              // "footprint" (default) | "none" | { mask, boxes }
    "mask": ["######", "######", "######", "####..", "####.."],   // h rows of w chars: '#' solid, '.' open lot
    "boxes": [{ "x": 4.25, "y": 3.5, "w": 0.5, "h": 0.5 }]        // fractional solids, tile offsets
  },
  "groundAnchor": { "x": 3, "y": 2.5 },       // where `anchor` stands, tile offsets (default: footprint centre)
  "depth": {
    "box": { "x": 0, "y": 0, "w": 6, "h": 3 },// the box it sorts and fades by  (default: its solid tiles)
    "bias": 0,                                // added to its depth, world px
    "fade": true                              // fades when it hides the player (default: taller than 96 px)
  },
  "layers": [                                 // optional: slices with their own place in the depth order
    { "id": "body" },
    { "id": "awning", "plane": "overhead", "crop": { "x": 300, "y": 250, "w": 120, "h": 60 } }
  ],
  "variants": {                               // optional dedicated directional art
    "sw": { "texture": { "path": "...", "width": 512, "height": 512 }, "anchor": { "x": 272, "y": 400 },
            "transposed": true, "mirroredBy": "default" }
  }
}
```

- **Mirror compatibility.** `flip`: a mirrored placement draws the same texture with Flip X. `variant`: it draws the
  variant named by `mirroredBy` unflipped (asymmetric art - lettering, a lit side); the two must show opposite
  directions (`transposed`). `none`: a mirrored placement is refused when the map loads.
- **Layers.** `sorted` (default) sorts against characters by its `box` (default: the asset's depth box); `ground` is
  always under every character; `overhead` always over. A layer is a real texture frame of the same image, so Flip X
  and the anchor behave as for the whole image. Crops are rectangles.
- **Depth.** Characters, monsters and NPCs sort by their ground position: a separating-axis test between the
  character's ground box and the object's depth box decides behind / in front; the character's depth is clamped
  between the two groups (`StructureGeometry.depthRelation` / `clampDepth`). Small one-tile objects sort by their
  ground line.

## Importing an image

```powershell
node tools/import-environment-asset.mjs path\to\guild_hall.png --category building --footprint 6x5
```

Copies the PNG byte for byte to `public/<texture path>` and adds (or replaces) its definition in the catalog. Options:
`--id`, `--category`, `--footprint WxH`, `--anchor x,y`, `--display WxH`, `--mirror`, `--collision
footprint|none|mask:ROW/ROW`, `--variant id=file.png`, `--dir`, `--sidecar file.json`, `--dry-run`. Defaults are
measured from the pixels (a square footprint as wide as the art, the anchor on the footprint's centre).

**Sidecar** - the hand-over format for generated art (PixelLab / Environment Forge exports): a JSON file next to the
PNG (`guild_hall.json`) holding any part of the definition above. What it states wins over the measured defaults;
explicit options win over the sidecar; the source dimensions always come from the PNG itself.

```powershell
node tools/import-environment-asset.mjs --check
```

validates every catalog entry against the files on disk. The catalog is loaded when the game starts
(`registerEnvironmentAsset` refuses an invalid entry with every reason listed); a map's manifest requests the textures
of the environment assets it places (`ObjectRegistry.environmentArtAssets`), one per file.

## The Ashen set: a reusable object library, with walk-in ruins

`src/world/objects/AshenSet.ts` is the catalogue of the Ashen environment set - the objects every map of the Ashen
category (ruined, burnt, abandoned medieval outskirts) is built from. The assets are ordinary catalog entries (ids
`ashen_*`, files under `assets/environment/ashen/`, built by `art-source/environment/ashen/build.mjs`); the module
adds what a map author needs:

- `ASHEN_FAMILIES` - every family and its members: walk-in houses, sealed ruins, landmarks, low / mid / tall wall
  pieces, arches, gate piers, dead and burnt trees, rocks, rubble, beams, rubble mounds, supplies, furniture, carts,
  fences, signposts, graves, braziers, pillars, statues, fallen columns, wells, ashland decor (flat clutter that
  never blocks).
- `ashen.<family>(col, row)` - one member on a tile. The variant, and for symmetric props whether it is mirrored, is
  picked from the tile itself: a map reads `ashen.tree(3, 93)`, shows variety, and always shows the same thing in
  the same place. Long props take an axis (`ashen.cart(c, r, 'x')`).
- `ashen.wall(axis, col, row, heights)` - a ruined wall line on a tile EDGE, one height per tile (`low` / `mid` /
  `tall`, `null` = a gap): every stretch is covered exactly by the wall pieces whose height fits best. A wall piece's
  lot is the row of tiles beside its edge; the tiles stay walkable and only the thin line collides.
- `ashen.house(kind, col, row, mirror?)` / `ashen.ruin(kind, col, row)` - a walk-in house or a sealed ruin.
  `ASHEN_HOUSES` gives each house's lot and the tiles outside its doorways; `isAshenEnterable` / `isAshenBuilding`
  answer for any object type (tests, spawn rules).

| House | Lot | Way in |
| --- | --- | --- |
| `ashen_house_stone` | 4 x 4 | a breach in the front-right wall (doorway tile (4, 2) of the lot) |
| `ashen_house_timber` | 4 x 4 | a breach in each front wall ((2, 4) and (4, 2)) |
| `ashen_house_hall` | 4 x 4 | a breach in each front wall ((2, 4) and (4, 2)) |
| `ashen_house_small` | 3 x 3 | a wide breach in the front-left wall ((1, 3)) |
| `ashen_chapel` (landmark) | 5 x 9 | the collapsed portal in its short front wall ((2, 9)) and a breach in the long front-right wall ((5, 4)) |
| `ashen_ruin_collapsed`, `ashen_ruin_hall` | 4 x 4 | none: sealed |

A walk-in house is one asset: its collision is one box per wall segment (the breaches are simply not there), its
lot tiles are walkable, and its `layers` give the depth order - the picture split at the back corner into the two
back walls, each sorted by its own wall base, and one layer per front wall segment sorted by that segment's base. A
front segment is a copy of its pixels kept below the picture in the same PNG; the layer's `at` says where the copy
belongs:

```jsonc
"layers": [
  { "id": "back_left",  "crop": { "x": 0, "y": 0, "w": 144, "h": 272 }, "box": { ... }, "fade": true },
  { "id": "back_right", "crop": { "x": 144, "y": 0, "w": 144, "h": 272 }, "box": { ... }, "fade": true },
  // a slice stored elsewhere in the image, drawn where it belongs in the picture
  { "id": "front_sw_2", "crop": { "x": 0, "y": 272, "w": 130, "h": 92 }, "at": { "x": 18, "y": 158 }, "box": { ... }, "fade": false }
]
```

So whoever stands inside is in front of the back walls and behind the front walls, whoever stands outside in front
of a low wall is in front of it, and whoever stands behind a back wall is hidden while it fades. A mirrored house is
the same asset flipped, with its boxes transposed.

## Map object editor (developer tool)

A standalone, password-protected page of the dev server: **http://localhost:5173/map-editor/** (`npm run dev`). It is
not part of the game: the game has no editor code, shortcut or URL flag, and the production build (one input,
`index.html`) contains none of it.

- **Password**: the `MAP_EDITOR_PASSWORD` environment variable, read by the server only - put it in `.env.local`
  (ignored by Git; `.env.example` shows the name). No password set = the editor is closed.
- **Server-side gate** (`tools/map-editor/auth.mjs`, wired in `vite.config.ts`, dev server only): `POST
  /map-editor/api/login` checks the password in constant time and sets an HttpOnly, SameSite=Strict session cookie;
  five wrong tries lock that client out for 30 s. Without a session the page answers with the login screen and the
  editor's modules (`src/world/editor/**`) and API answer 401. **Logout** (top bar) ends the session; so does a
  restart of the dev server.
- **Page**: `map-editor/index.html` + `src/world/editor/standalone.ts` boot the game exactly as the game page does,
  open a map directly (`?map=<id>`, or the selector in the top bar) and attach the editor to the running game scene
  from outside.
- **No gameplay interface on this page.** `src/world/editor/editorRuntime.ts` (imported before the game's entry)
  calls `disableGameplayUi()` (`src/core/GameplayUi.ts`): the game scene then never starts the UI scene - no status
  panel, hotbar, minimap, menu buttons, Status / Inventory / Equipment / Skills / Passive Tree windows, quest
  tracker, tutorials or dialogue - builds no name plate, begins no quest and registers no Esc handler. Nothing is
  created and hidden. Every key pressed on the page stops in a capture-phase listener before the game's keyboard
  handling; the editor's own keys are Delete and Escape. The game itself never switches its interface off.

- **Place / Select / Walk** - Place: left click places, right click removes a map-level object. Select: edits an
  object that is already on the map (below). Walk: clicks go to the game, so the placed objects can be walked
  around. **Undo** takes back one step: a placement, a removal, a move or a property change.
- **Select mode** - click an object to select it (the front-most sprite pixel under the pointer; a building the game
  has faded is seen through; else the footprint the pointer's tile is on). It is tinted and its footprint, blocked
  tiles, depth box and ground point are outlined. **Drag** it to move it - it follows the pointer on the tile grid
  and lands only where it fits (otherwise it goes back). **Orientation** (Original / Mirrored, variant) and
  **Instance** (offset, scale) then edit the selected object; a mirror keeps it on its ground point. **Delete**
  button or the Delete key removes it; **Escape** (or Deselect) deselects - during a drag it also puts the object
  back. Every edit takes the object off the map and places its changed placement through the map's own add /
  remove (`world/editor/ObjectEditing.ts`), so collision, footprint, ground anchor and depth sorting are rebuilt by
  the code that places any object; an edit that does not fit changes nothing.
- **Asset** - a list of placeholders (dev only, painted at runtime), catalog assets and built-in props; click an
  entry to take it as the brush. While the pointer is on an entry its picture shows in a 200 x 200 square beside the
  panel: the whole sprite (for a sheet, only its picture), fitted and centred, nearest neighbour, on a dark neutral
  ground that shows its transparent areas; it goes away when the pointer leaves the list. **Load PNG** drafts a new
  asset from a local image (the import tool's defaults).
- **NPCs and portals** - in Select mode an NPC or a portal of the map is selected like an object (a portal that is
  still locked in the game is shown dimmed here). Drag it to move it tile by tile - it steps only onto tiles it may
  stand on - and use Original / Mirrored to flip it (Flip X). Its figure, name, marker, the point a talk walks to and
  the portal's step-on trigger follow at once. Undo takes each move / flip back; the map document, Load and Save to
  project carry the placements (`npcs` / `portals`: tile + mirror by id). The editor never creates, duplicates or
  deletes an NPC or a portal, and never touches its id, dialogue, quests, animation or destination.
- **Orientation** - Original / Mirrored, directional variant.
- **Instance** - visual offset X / Y, display scale.
- **Definition** (environment assets) - category, mirror mode, display scale, ground anchor (px and tiles), visual
  offset, footprint, collision mask (click the tiles), depth box, bias, fade.
- **Live preview** - the real sprites at their real depth, registered with the depth sorting: the player walks in
  front of and behind the preview exactly as with a placed object. Green = fits, red = the reason is shown.
- **Overlays** - footprints, collision (blocked tiles + fractional boxes: what movement and the pathfinder test), depth
  boxes, ground anchors.
- **Map data** - **Save to project** (below), copy / download the map's objects as a map objects document, load one
  back, copy the selected asset's definition for the catalog.

Nothing is saved by itself and no browser storage is touched.

### Save to project: how an edited map gets into the game

**Save to project** writes the map's objects (every map-level object, as a map objects document) into
`src/world/maps/data/savedMapObjects.json` - one file for all maps, one object per line. The game reads that file
(`world/maps/SavedMapObjects.ts`, bundled like any source file): a map that is in it is played with its saved objects,
a map that is not keeps the layout its definition builds in code (`maps/Dawnkeep.ts`, `maps/AshenCrossroads.ts`).
Ground, paths, structures, spawn, portals and NPCs always come from the definition.

1. Edit the map in the editor, then **Save to project**. The editor page is not reloaded (undo history stays).
2. Reload the game page: the game now plays the saved map. `npm run build` ships it.
3. Commit `savedMapObjects.json` like any other change.

- **Remove saved** (asked twice) takes the map out of the file: the game plays its built-in layout again.
- The write is the dev server's (`tools/map-editor/savedMaps.mjs`, routes `POST /map-editor/api/save-map` and
  `/discard-map`), for a logged-in editor session only; the document is rebuilt field by field on the server and the
  file is replaced whole. The game has no way to write it.
- Refused before anything is written: a map that uses the editor's placeholders (`fixture_*`), and a map the game
  could not load (an overlap, a blocked spawn ...). Saved objects that have become unplayable later (an asset
  removed from the catalog) are not loaded either: the map falls back to its built-in layout, the reason is logged,
  and `npm test` fails on such a file.
- Once a map is saved, its object list in code is no longer what the game plays: change the map in the editor, or
  Remove saved first.

## Code map

| File | Role |
| --- | --- |
| `world/objects/ObjectGeometry.ts` | mirror = transpose; solid tiles / boxes, anchor, depth box of a spec |
| `world/objects/MapObjectCatalog.ts` | built-in props (`MAP_OBJECTS`), the spec shape |
| `world/objects/EnvironmentAssets.ts` | asset definitions, validation, registry |
| `world/objects/ObjectRegistry.ts` | type + variant + mirror -> the instance's oriented gameplay data |
| `world/objects/ObjectVisual.ts` | art + placement -> flip, origin, scale, offset, layers |
| `world/objects/MapObjectData.ts` | the map objects document (save / load, defaults, legacy ids) |
| `world/objects/EnvironmentImport.ts` | the import tool's pure half |
| `world/MapLayout.ts` | collision, placement rules, add / remove / preview on a loaded map |
| `world/objects/AshenSet.ts` | the Ashen set: families, walk-in houses, placement helpers, wall lines |
| `world/maps/SavedMapObjects.ts` | map objects saved into the project (`maps/data/savedMapObjects.json`): read by the game |
| `world/editor/ObjectEditing.ts` | Select mode's pure steps: move, re-orient, adjust, replace, undo (editor only) |
| `core/GameplayUi.ts` | the switch a tool page uses to boot the game without its gameplay interface |
| `world/IsometricMap.ts` | sprites per instance and per layer, runtime add / remove, live preview |
| `world/editor/*` | the editor, its pure model, the placeholder assets |
