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

## Map object editor (developer tool)

Dev builds, or production with `?debug`: **F4** in the game, or `?mapeditor` to open it with the map. Loaded on demand;
a normal session never fetches it.

- **Place / Walk** - Place: left click places, right click removes a map-level object; Walk: clicks go to the game, so
  the placed objects can be walked around. **Undo.**
- **Asset** - placeholders (dev only, painted at runtime), catalog assets, built-in props; **Load PNG** drafts a new
  asset from a local image (the import tool's defaults).
- **Orientation** - Original / Mirrored, directional variant.
- **Instance** - visual offset X / Y, display scale.
- **Definition** (environment assets) - category, mirror mode, display scale, ground anchor (px and tiles), visual
  offset, footprint, collision mask (click the tiles), depth box, bias, fade.
- **Live preview** - the real sprites at their real depth, registered with the depth sorting: the player walks in
  front of and behind the preview exactly as with a placed object. Green = fits, red = the reason is shown.
- **Overlays** - footprints, collision (blocked tiles + fractional boxes: what movement and the pathfinder test), depth
  boxes, ground anchors.
- **Map data** - copy / download the map's objects as a map objects document, load one back, copy the selected
  asset's definition for the catalog.

Nothing is saved by itself and no browser storage is touched.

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
| `world/IsometricMap.ts` | sprites per instance and per layer, runtime add / remove, live preview |
| `world/editor/*` | the editor, its pure model, the placeholder assets |
