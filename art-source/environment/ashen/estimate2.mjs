// Robust base estimate: the two longest straight 2:1 runs of the lower silhouette (the wall's ground lines), found as
// the modes of low[x] - x/2 (left edge) and low[x] + x/2 (right edge). Props leaning on the walls only make small
// clusters and are ignored.
export function estimate2(m) {
  const { width: W, height: H, data } = m;
  const low = new Array(W).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] >= 128) low[x] = y;
  const mode = (f) => {
    const bins = new Map();
    for (let x = 0; x < W; x++) if (low[x] >= 0) { const k = Math.round(f(x) / 3); bins.set(k, (bins.get(k) ?? 0) + 1); }
    let best = null;
    for (const [k, n] of bins) { const score = n + (bins.get(k - 1) ?? 0) * 0.5 + (bins.get(k + 1) ?? 0) * 0.5; if (!best || score > best.score) best = { k, score }; }
    return best.k * 3;
  };
  const c = mode((x) => low[x] - x / 2); // left edge:  y = c + x / 2
  const d = mode((x) => low[x] + x / 2); // right edge: y = d - x / 2
  const xb = Math.round(d - c), yb = Math.round(c + (d - c) / 2) + 1;
  let xl = xb, xr = xb;
  for (let x = 0; x < W; x++) {
    if (low[x] < 0) continue;
    if (x < xb && Math.abs(low[x] - x / 2 - c) <= 5 && x < xl) xl = x;
    if (x > xb && Math.abs(low[x] + x / 2 - d) <= 5 && x > xr) xr = x;
  }
  return { xb, yb, w: +((xb - xl) / 32).toFixed(2), h: +((xr - xb) / 32).toFixed(2) };
}
