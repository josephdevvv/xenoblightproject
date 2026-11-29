import type { Point } from '../../core/types';

/** What the pathfinder needs from a map: the same footprint collision movement uses. */
export interface NavigationGrid {
  cols: number;
  rows: number;
  isInside(col: number, row: number): boolean;
  isAreaFree(box: { minX: number; minY: number; maxX: number; maxY: number }): boolean;
  /**
   * Changes whenever the grid's collision changes (an object added / removed, a monster on another tile): cached
   * answers are dropped.
   */
  revision?: number | string;
}

/**
 * One search: `nearest` = when the goal cannot be reached, end at the reachable tile nearest to it (a manual click). Such
 * a search may look at the whole map (a long way round a walled town) instead of the usual budget.
 */
export interface FindPathOptions {
  nearest?: boolean;
}

export interface PathOptions {
  /** Half-size of the walker's square footprint (tiles). */
  radius: number;
  /** Search budget (expanded tiles). */
  maxNodes?: number;
  /** How far (tiles) to look for a standable tile when the goal itself is blocked. */
  goalSearchRadius?: number;
}

const SQRT2 = Math.SQRT2;
/** The search's start: the walker's real position (not a tile). */
const START = -1;
const NEIGHBOURS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

/** Distance between the samples of a line check; each pair is tested as one swept box (see clearLine). */
const LINE_STEP = 0.1;

/**
 * Grid A* in tile space with the walker's real footprint collision (blocked tiles, thin walls, posts, the objects'
 * own ground collision), then string-pulled into straight segments. Pure: no Phaser, so it is unit-tested against the
 * real map.
 *
 * Every straight line it accepts is swept: the walker's footprint along the whole line, not only at sample points -
 * a lamp post or a thin piece narrower than the sample step can never sit on an accepted line (the walker would stop
 * flush against it). The search starts from where the walker really stands, not from its tile's centre.
 */
export class Pathfinder {
  private readonly standCache = new Map<number, boolean>();
  private cachedRevision: number | string | undefined;

  constructor(
    private readonly grid: NavigationGrid,
    private readonly options: PathOptions,
  ) {}

  /** Can the walker stand on this tile's centre? */
  standable(col: number, row: number): boolean {
    if (!this.grid.isInside(col, row)) return false;
    // the map changed under us (an object placed or removed): nothing remembered about it holds any more
    if (this.grid.revision !== this.cachedRevision) {
      this.standCache.clear();
      this.cachedRevision = this.grid.revision;
    }
    const key = row * this.grid.cols + col;
    let v = this.standCache.get(key);
    if (v === undefined) {
      v = this.free(col + 0.5, row + 0.5);
      this.standCache.set(key, v);
    }
    return v;
  }

  /**
   * Straight walk between two points without touching anything. The line is cut into steps of at most LINE_STEP and
   * each step is tested as one box covering the footprint at both of its ends - that box holds everything the
   * footprint sweeps over on the way, so nothing between two samples is missed (walking along a wall it is exactly the
   * swept area; on a diagonal it is a hair larger: never too small).
   */
  clearLine(a: Point, b: Point): boolean {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(d / LINE_STEP));
    const r = this.options.radius;
    let px = a.x;
    let py = a.y;
    if (!this.free(px, py)) return false;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      if (!this.grid.isAreaFree({ minX: Math.min(px, x) - r, minY: Math.min(py, y) - r, maxX: Math.max(px, x) + r, maxY: Math.max(py, y) + r })) return false;
      px = x;
      py = y;
    }
    return true;
  }

  /** Nearest standable tile to a point (spiral search), or null. */
  nearestStandable(p: Point, maxRadius = this.options.goalSearchRadius ?? 3): { col: number; row: number } | null {
    const c0 = Math.floor(p.x);
    const r0 = Math.floor(p.y);
    let best: { col: number; row: number } | null = null;
    let bestD = Infinity;
    for (let r = 0; r <= maxRadius; r++) {
      for (let dr = -r; dr <= r; dr++) {
        for (let dc = -r; dc <= r; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== r) continue;
          const c = c0 + dc;
          const w = r0 + dr;
          if (!this.standable(c, w)) continue;
          const d = Math.hypot(c + 0.5 - p.x, w + 0.5 - p.y);
          if (d < bestD) {
            bestD = d;
            best = { col: c, row: w };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * Waypoints (continuous tile space, excluding the start) from `start` to `goal`, or null when there is no way there.
   * When the goal itself is blocked the path ends at the nearest standable tile next to it. With `nearest` (a manual
   * click on a place the walker cannot reach - inside a closed building, across a wall) it ends at the reachable
   * tile nearest to the goal instead of failing; null then only when the walker cannot get any closer.
   */
  findPath(start: Point, goal: Point, opts: FindPathOptions = {}): Point[] | null {
    const goalTile = { col: Math.floor(goal.x), row: Math.floor(goal.y) };
    // the tile the search heads for: the goal's own when its centre can be stood on, else the nearest standable one
    let target = this.standable(goalTile.col, goalTile.row) ? goalTile : this.nearestStandable(goal);
    if (!target) {
      if (!opts.nearest) return null;
      target = goalTile; // nothing standable near it: still head that way, ending as close as possible
    }
    const targetCentre = { x: target.col + 0.5, y: target.row + 0.5 };
    // the walk ends on the goal point itself when it is free and reachable from its tile's centre
    const exactGoal = this.free(goal.x, goal.y) && this.clearLine(targetCentre, goal) ? goal : targetCentre;
    if (this.free(exactGoal.x, exactGoal.y) && this.clearLine(start, exactGoal)) return [exactGoal];

    const cols = this.grid.cols;
    const goalKey = target.row * cols + target.col;
    const g = new Map<number, number>();
    const parent = new Map<number, number>();
    const open = new MinHeap();
    const h = (c: number, r: number): number => {
      const dx = Math.abs(c - target.col);
      const dy = Math.abs(r - target.row);
      return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
    };
    // the search starts where the walker really stands: its own tile and the 8 around it, each reached by a straight
    // swept line from that point (its tile's centre may well be blocked - a post in the tile, a wall it stands against)
    const sc = Math.floor(start.x);
    const sr = Math.floor(start.y);
    for (const [dc, dr] of [[0, 0], ...NEIGHBOURS] as const) {
      const c = sc + dc;
      const r = sr + dr;
      if (!this.standable(c, r)) continue;
      const centre = { x: c + 0.5, y: r + 0.5 };
      if (!this.clearLine(start, centre)) continue;
      const k = r * cols + c;
      const cost = Math.hypot(centre.x - start.x, centre.y - start.y);
      if (cost >= (g.get(k) ?? Infinity)) continue;
      g.set(k, cost);
      parent.set(k, START);
      open.push(k, cost + h(c, r));
    }
    const closed = new Set<number>();
    // a manual click may need the whole map (a long way round); the combat loop's frequent searches keep the budget
    const budget = opts.nearest ? Math.max(this.options.maxNodes ?? 6000, this.grid.cols * this.grid.rows) : (this.options.maxNodes ?? 6000);
    let found = false;
    // the explored tile nearest to the goal (a `nearest` search ends there when the goal cannot be reached)
    let closestKey = START;
    let closestD = Math.hypot(goal.x - start.x, goal.y - start.y);
    while (open.size && closed.size < budget) {
      const key = open.pop();
      if (closed.has(key)) continue;
      if (key === goalKey) {
        found = true;
        break;
      }
      closed.add(key);
      const kd = Math.hypot((key % cols) + 0.5 - goal.x, Math.floor(key / cols) + 0.5 - goal.y);
      if (kd < closestD - 1e-9) {
        closestD = kd;
        closestKey = key;
      }
      const c = key % cols;
      const r = Math.floor(key / cols);
      for (const [dc, dr, cost] of NEIGHBOURS) {
        const nc = c + dc;
        const nr = r + dr;
        const nk = nr * cols + nc;
        if (closed.has(nk) || !this.standable(nc, nr)) continue;
        // no corner cutting, and nothing thin (walls on tile edges) between the two centres
        if (dc && dr && (!this.standable(c + dc, r) || !this.standable(c, r + dr))) continue;
        if (!this.clearLine({ x: c + 0.5, y: r + 0.5 }, { x: nc + 0.5, y: nr + 0.5 })) continue;
        const ng = (g.get(key) ?? 0) + cost;
        if (ng >= (g.get(nk) ?? Infinity)) continue;
        g.set(nk, ng);
        parent.set(nk, key);
        open.push(nk, ng + h(nc, nr));
      }
    }
    if (!found && !(opts.nearest && closestKey !== START)) return null;
    const endKey = found ? goalKey : closestKey;

    const cells: Point[] = [];
    for (let k = endKey; k !== START; k = parent.get(k)!) cells.push({ x: (k % cols) + 0.5, y: Math.floor(k / cols) + 0.5 });
    cells.reverse();
    if (found && cells.length) cells[cells.length - 1] = exactGoal;
    return this.smooth(start, cells);
  }

  /** String pulling: keep only the waypoints needed to walk straight lines without touching anything. */
  private smooth(start: Point, cells: Point[]): Point[] {
    const out: Point[] = [];
    let from = start;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.clearLine(from, cells[j])) j--;
      out.push(cells[j]);
      from = cells[j];
      i = j + 1;
    }
    return out;
  }

  private free(x: number, y: number): boolean {
    const r = this.options.radius;
    return this.grid.isAreaFree({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r });
  }
}

/** Binary min-heap of keys by priority. */
class MinHeap {
  private readonly keys: number[] = [];
  private readonly prio: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, priority: number): void {
    this.keys.push(key);
    this.prio.push(priority);
    let i = this.keys.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.prio[p] <= this.prio[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.keys[0];
    const lastK = this.keys.pop()!;
    const lastP = this.prio.pop()!;
    if (this.keys.length) {
      this.keys[0] = lastK;
      this.prio[0] = lastP;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.keys.length && this.prio[l] < this.prio[m]) m = l;
        if (r < this.keys.length && this.prio[r] < this.prio[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
    [this.prio[a], this.prio[b]] = [this.prio[b], this.prio[a]];
  }
}
