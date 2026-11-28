import Phaser from 'phaser';
import { DEPTH, TILE_HALF_WIDTH, TILE_HEIGHT, TILE_SIDE_HEIGHT, TILE_WIDTH } from '../config/constants';
import { TextureKeys } from '../assets/TextureKeys';
import { getDecorArt } from '../assets/mockup/MockupRuinFactory';
import type { Point, TileCoord } from '../core/types';
import { IsoProjection } from './IsoProjection';
import type { MapDefinition, MapObjectPlacement } from './MapData';
import { MapLayout, type GroundType, type ObjectInstance } from './MapLayout';
import { placedObstacle, type ObstacleDefinition } from './ObstacleCatalog';
import type { LocalBox } from './objects/MapObjectCatalog';
import type { ObjectVisual, VisualLayer } from './objects/ObjectVisual';
import { StructureLayer, type TileBox } from './structures/StructureLayer';

/** Extra empty space around the diamond so the camera can show the map edges. */
const WORLD_MARGIN = 160;

export interface PlacedObstacle extends TileCoord {
  definition: ObstacleDefinition;
  /** Ground point the sprite stands on (its ground anchor: the footprint centre by default). */
  world: Point;
  /** The box it depth-sorts and fades by (a building on a walkable lot: its walls' base). */
  box: TileBox;
  /** The placed object in the map model (orientation, footprint, collision). */
  instance: ObjectInstance;
  /** How this instance is drawn: flip, origin, scale, offset, layers. */
  visual: ObjectVisual;
  /** Its sprites, one per layer (empty until the map is built). */
  images: Phaser.GameObjects.Image[];
}

/**
 * Isometric tile map: renders ground tiles, props and structures into a scene and answers collision /
 * coordinate queries. The data model (ground, blocked tiles, props, wall boxes) is MapLayout - pure,
 * so navigation can be validated in tests with the same rules.
 */
export class IsometricMap {
  readonly cols: number;
  readonly rows: number;
  readonly projection: IsoProjection;
  readonly layout: MapLayout;
  readonly obstacles: PlacedObstacle[] = [];
  readonly structures: StructureLayer;

  private readonly staticImages: Phaser.GameObjects.Image[] = [];
  /** Set by the build: where objects added later (addObject) put their sprites. */
  private scene: Phaser.Scene | null = null;
  private groundLayer: Phaser.GameObjects.Layer | null = null;

  constructor(readonly definition: MapDefinition) {
    this.layout = new MapLayout(definition);
    this.cols = definition.cols;
    this.rows = definition.rows;
    // Tile (0, rows-1)'s left corner lands at x = WORLD_MARGIN.
    this.projection = new IsoProjection(WORLD_MARGIN + this.rows * TILE_HALF_WIDTH, WORLD_MARGIN);
    this.structures = new StructureLayer(this.projection, definition.structures, this.layout.pieces);
    for (const o of this.layout.objects) this.obstacles.push(this.toObstacle(o));
  }

  /** Grows when collision changes after loading (see MapLayout.revision). */
  get revision(): number {
    return this.layout.revision;
  }

  // -------------------------------------------------------------------------------------------
  // Objects added to / removed from a built map (the map object editor; later doors, destructibles)
  // -------------------------------------------------------------------------------------------

  /** Places an object on the built map: collision, pathfinding data, depth sorting and its sprites, at once. Throws when it does not fit. */
  addObject(placement: MapObjectPlacement): PlacedObstacle {
    if (!this.scene) throw new Error('IsometricMap.addObject: the map is not built yet.');
    const obstacle = this.toObstacle(this.layout.addObject(placement));
    this.obstacles.push(obstacle);
    this.createImages(this.scene, obstacle);
    return obstacle;
  }

  /** Takes an object off the built map again (sprites, depth sorting, collision). */
  removeObject(obstacle: PlacedObstacle): void {
    const index = this.obstacles.indexOf(obstacle);
    if (index < 0) return;
    this.obstacles.splice(index, 1);
    this.layout.removeObject(obstacle.instance);
    for (const image of obstacle.images) {
      this.structures.unregister(image);
      const i = this.staticImages.indexOf(image);
      if (i >= 0) this.staticImages.splice(i, 1);
      image.destroy();
    }
    obstacle.images.length = 0;
  }

  /**
   * A live preview of a placement on the built map: its real sprites at their real depth, registered with the depth
   * sorting - characters walk in front of and behind it exactly as they would once it is placed - but with no
   * collision. `problem`: why it could not be placed there (null = it could).
   */
  previewObject(placement: MapObjectPlacement): { obstacle: PlacedObstacle; problem: string | null } | { error: string } {
    if (!this.scene) return { error: 'the map is not built yet' };
    const described = this.layout.previewObject(placement);
    if ('error' in described) return described;
    const obstacle = this.toObstacle(described.instance);
    this.createImages(this.scene, obstacle, true);
    return { obstacle, problem: described.problem };
  }

  removePreview(obstacle: PlacedObstacle): void {
    for (const image of obstacle.images) {
      this.structures.unregister(image);
      image.destroy();
    }
    obstacle.images.length = 0;
  }

  private toObstacle(o: ObjectInstance): PlacedObstacle {
    const { definition, visual } = placedObstacle(o.placement, o.resolved);
    return { col: o.col, row: o.row, definition, world: this.projection.tileToWorld(o.centre.x, o.centre.y), box: o.depthBox, instance: o, visual, images: [] };
  }

  /**
   * One sprite per layer of the object, on its ground point (+ its visual offset), at whole pixels. A single-layer
   * object is the one sprite it always was; layers let a large object stand both behind and in front of a character.
   */
  private createImages(scene: Phaser.Scene, o: PlacedObstacle, preview = false): void {
    const v = o.visual;
    const spec = o.definition.spec;
    const x = Math.round(o.world.x + v.offsetX);
    const y = Math.round(o.world.y + v.offsetY);
    const bias = spec.depth?.bias ?? 0;
    // Large / tall props sort (and fade) against characters like walls do; small ones sort by their ground point.
    const sortsByBox = spec.w > 1 || spec.h > 1 || spec.tall;
    for (const layer of v.layers) {
      const frame = layer.crop ? cropFrame(scene.textures, v.key, layer.crop) : undefined;
      const onGround = layer.plane === 'ground' && this.groundLayer !== null;
      const image = onGround ? scene.make.image({ x, y, key: v.key, frame }, false) : scene.add.image(x, y, v.key, frame);
      image.setOrigin(layer.originX, layer.originY);
      if (v.flipX) image.setFlipX(true);
      if (v.scaleX !== 1 || v.scaleY !== 1) image.setScale(v.scaleX, v.scaleY);
      o.images.push(image);
      if (onGround) {
        this.groundLayer!.add(image);
        if (!preview) this.staticImages.push(image);
      } else if (layer.plane === 'overhead') {
        image.setDepth(DEPTH.Overhead + o.world.y + bias);
        if (!preview) this.staticImages.push(image);
      } else if (sortsByBox || layer.box) {
        // (a preview never fades: it is see-through already)
        this.structures.register(image, layer.box ? layerBox(o, layer.box) : o.box, preview ? false : (layer.fade ?? spec.tall), bias);
      } else {
        image.setDepth(o.world.y + bias);
        if (!preview) this.staticImages.push(image);
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------------------------

  isInside(col: number, row: number): boolean {
    return this.layout.isInside(col, row);
  }

  isTileBlocked(col: number, row: number): boolean {
    return this.layout.isTileBlocked(col, row);
  }

  /** Continuous tile-space point query. Outside the map counts as blocked. */
  isWalkable(x: number, y: number): boolean {
    return this.layout.isWalkable(x, y);
  }

  /** Movement collision for a footprint box (see MapLayout.isAreaFree). */
  isAreaFree(box: TileBox): boolean {
    return this.layout.isAreaFree(box);
  }

  /** Depth for a character, corrected against walls and large props (see StructureLayer). */
  resolveDepth(box: TileBox, naturalDepth: number, screenRect: Phaser.Geom.Rectangle): number {
    return this.structures.resolveDepth(box, naturalDepth, screenRect);
  }

  updateOcclusion(box: TileBox, screenRect: Phaser.Geom.Rectangle, deltaMs: number): void {
    this.structures.updateOcclusion(box, screenRect, deltaMs);
  }

  tileToWorld(x: number, y: number): Point {
    return this.projection.tileToWorld(x, y);
  }

  worldToTile(x: number, y: number): Point {
    return this.projection.worldToTile(x, y);
  }

  /** Spawn point in continuous tile space (centre of the spawn tile). */
  getSpawnPoint(): Point {
    return { x: this.definition.spawn.col + 0.5, y: this.definition.spawn.row + 0.5 };
  }

  getWorldBounds(): Phaser.Geom.Rectangle {
    const width = (this.cols + this.rows) * TILE_HALF_WIDTH + WORLD_MARGIN * 2;
    const height = ((this.cols + this.rows) * TILE_HEIGHT) / 2 + TILE_SIDE_HEIGHT + WORLD_MARGIN * 2;
    return new Phaser.Geom.Rectangle(0, 0, width, height);
  }

  /** World positions that should emit smoke (vents, smoking props, chimneys). Call after build(). */
  getSmokeSources(): Point[] {
    const points: Point[] = [];
    for (const v of this.definition.vents) points.push(this.projection.tileCenter(v.col, v.row));
    for (const o of this.obstacles) {
      if (o.definition.smokeOffsetY !== undefined) {
        points.push({ x: o.world.x, y: o.world.y + o.definition.smokeOffsetY });
      }
    }
    points.push(...this.structures.getSmokeSources());
    return points;
  }

  // -------------------------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------------------------

  /** Renders the whole map in one go (kept for compatibility; prefer buildSteps via MapLoadingManager). */
  build(scene: Phaser.Scene): void {
    const steps = this.buildSteps(scene);
    while (!steps.next().done) {
      // drain synchronously
    }
  }

  /**
   * Incremental build: ground tiles (back-to-front), ground details, props (depth-sorted by screen Y),
   * structures. Yields progress (0..1) after each tile diagonal / group so a time-sliced runner can
   * spread object creation over several frames. The visual result is identical to a one-shot build.
   */
  *buildSteps(scene: Phaser.Scene): Generator<number> {
    const layer = scene.add.layer();
    layer.setDepth(DEPTH.Ground);
    this.scene = scene;
    this.groundLayer = layer;
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scene = null;
      this.groundLayer = null;
    });
    const diagonals = this.cols + this.rows - 1;
    const totalSteps = diagonals + 3;
    const ground = this.layout.ground;

    // Draw diagonals in increasing (col + row) so nearer tiles cover the sides of farther ones.
    for (let sum = 0; sum < diagonals; sum++) {
      for (let col = 0; col < this.cols; col++) {
        const row = sum - col;
        if (row < 0 || row >= this.rows) continue;
        const top = this.projection.tileToWorld(col, row);
        const key = this.pickTileTexture(ground[row][col], this.layout.tileNoise(col, row));
        const image = scene.make.image({ x: top.x - TILE_WIDTH / 2, y: top.y, key }, false);
        image.setOrigin(0, 0);
        layer.add(image);
        this.staticImages.push(image);
      }
      yield (sum + 1) / totalSteps;
    }

    // Flat ground details: on the ground layer, under every prop and character.
    for (const d of this.layout.decor) {
      const art = getDecorArt(scene.textures, d.type);
      const pos = this.projection.tileToWorld(d.col + 0.5 + (d.dx ?? 0), d.row + 0.5 + (d.dy ?? 0));
      const image = scene.make.image({ x: Math.round(pos.x), y: Math.round(pos.y), key: art.key }, false);
      image.setOrigin(art.originX, art.originY);
      if (this.layout.tileNoise(d.col, d.row, 5) < 0.5 && art.flippable) image.setFlipX(true);
      layer.add(image);
      this.staticImages.push(image);
    }
    yield (diagonals + 1) / totalSteps;

    for (const o of this.obstacles) this.createImages(scene, o);
    yield (diagonals + 2) / totalSteps;

    this.structures.build(scene, layer);
    yield 1;
  }

  /**
   * Static, never-moving images created by the build (ground tiles, details and small props). Safe to
   * hide when off-screen; walls and large props are excluded because they fade dynamically.
   */
  getStaticImages(): readonly Phaser.GameObjects.Image[] {
    return this.staticImages;
  }

  private pickTileTexture(type: GroundType, r: number): string {
    const pick = (keys: readonly string[]): string => keys[Math.min(keys.length - 1, Math.floor(r * keys.length))];
    switch (type) {
      case 'vent':
        return TextureKeys.ventTile;
      case 'floor':
        return TextureKeys.floorTiles[r < 0.7 ? 0 : 1];
      case 'stone_floor':
        return TextureKeys.stoneFloorTiles[r < 0.88 ? 0 : 1];
      case 'rubble_floor':
        return pick(TextureKeys.rubbleFloorTiles);
      case 'path':
        return pick(TextureKeys.pathTiles);
      case 'cobble_broken':
        // mostly broken stones, some intact cobbles
        return r < 0.3 ? TextureKeys.pathTiles[Math.floor(r * 10) % 3] : pick(TextureKeys.brokenCobbleTiles);
      case 'plaza':
        return r < 0.8 ? TextureKeys.plazaTiles[0] : r < 0.9 ? TextureKeys.plazaTiles[1] : TextureKeys.plazaTiles[2];
      case 'ground': {
        // Mostly plain ground with occasional detail variants.
        const g = TextureKeys.groundTiles;
        if (r < 0.55) return g[0];
        if (r < 0.75) return g[1];
        if (r < 0.88) return g[2];
        return g[3];
      }
    }
  }
}


/** A layer's own depth box (tile offsets from the object's minimum corner) in map tile space. */
function layerBox(o: PlacedObstacle, b: LocalBox): TileBox {
  return { minX: o.col + b.x, minY: o.row + b.y, maxX: o.col + b.x + b.w, maxY: o.row + b.y + b.h };
}

/**
 * The texture frame showing one slice of an image (a layer's crop, source px), added on first use. A real frame - not a
 * crop on the sprite - so Flip X, the origin and the bounds behave exactly as for a whole image.
 */
function cropFrame(textures: Phaser.Textures.TextureManager, key: string, crop: NonNullable<VisualLayer['crop']>): string {
  const name = `crop:${crop.x},${crop.y},${crop.w},${crop.h}`;
  const texture = textures.get(key);
  if (!texture.has(name)) texture.add(name, 0, crop.x, crop.y, crop.w, crop.h);
  return name;
}
