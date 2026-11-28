// Turns a depth map into a heightmap designed for fingers, not eyes.
// Raw depth makes a poor tactile graphic: smooth gradients are hard to tell apart by touch and
// surface texture reads as noise. So we smooth, cut the depth into a few distinct levels,
// raise ridges along object boundaries, and optionally flatten the far background.

export type Grid = { w: number; h: number; data: Float32Array };

export type TactileOptions = {
  levels: number; // distinct raised levels (2–6). 0 = smooth, unquantised relief
  smooth: number; // blur radius in grid cells
  edges: boolean; // raise ridges where depth jumps (object outlines)
  edgeThreshold: number; // 0–1 normalised depth jump that counts as an edge
  background: number; // 0–1: everything farther than this fraction is flattened to the floor
  invert: boolean; // raise the far parts instead (for scenes where the subject is a hole, or for fun)
};

export const DEFAULTS: TactileOptions = { levels: 4, smooth: 2, edges: true, edgeThreshold: 0.12, background: 0.15, invert: false };

export const grid = (w: number, h: number, fill = 0): Grid => ({ w, h, data: new Float32Array(w * h).fill(fill) });

/** Resample with bilinear interpolation (used to bring the model's output to the print resolution). */
export function resize(src: Grid, w: number, h: number): Grid {
  const out = grid(w, h);
  for (let y = 0; y < h; y++) {
    const sy = h === 1 ? 0 : (y / (h - 1)) * (src.h - 1);
    const y0 = Math.floor(sy), y1 = Math.min(src.h - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = w === 1 ? 0 : (x / (w - 1)) * (src.w - 1);
      const x0 = Math.floor(sx), x1 = Math.min(src.w - 1, x0 + 1), fx = sx - x0;
      const a = src.data[y0 * src.w + x0]!, b = src.data[y0 * src.w + x1]!;
      const c = src.data[y1 * src.w + x0]!, d = src.data[y1 * src.w + x1]!;
      out.data[y * w + x] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
  }
  return out;
}

/** Map to 0..1 using the 2nd and 98th percentiles, so a few extreme pixels can't squash everything else. */
export function normalize(src: Grid, lowPct = 0.02, highPct = 0.98): Grid {
  const sorted = Float32Array.from(src.data).sort();
  const lo = sorted[Math.floor(lowPct * (sorted.length - 1))]!;
  const hi = sorted[Math.floor(highPct * (sorted.length - 1))]!;
  const span = hi - lo || 1;
  const out = grid(src.w, src.h);
  for (let i = 0; i < src.data.length; i++) out.data[i] = Math.min(1, Math.max(0, (src.data[i]! - lo) / span));
  return out;
}

/** Separable box blur, applied twice (close to a Gaussian, cheap enough for a phone). */
export function blur(src: Grid, r: number): Grid {
  if (r <= 0) return { ...src, data: Float32Array.from(src.data) };
  const pass = (g: Grid, horizontal: boolean): Grid => {
    const out = grid(g.w, g.h);
    const len = horizontal ? g.w : g.h, lines = horizontal ? g.h : g.w;
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => (horizontal ? l * g.w + i : i * g.w + l);
      let sum = 0, n = 0;
      for (let i = -r; i <= r; i++) if (i >= 0 && i < len) { sum += g.data[at(i)]!; n++; }
      for (let i = 0; i < len; i++) {
        out.data[at(i)] = sum / n;
        const add = i + r + 1, drop = i - r;
        if (add < len) { sum += g.data[at(add)]!; n++; }
        if (drop >= 0) { sum -= g.data[at(drop)]!; n--; }
      }
    }
    return out;
  };
  let g = src;
  for (let k = 0; k < 2; k++) g = pass(pass(g, true), false);
  return g;
}

/**
 * Where depth jumps by more than `threshold` across `span` cells: the outlines of objects at different depths.
 * Comparing cells a couple apart (not direct neighbours) catches real jumps even after light smoothing.
 */
export function edgeMask(src: Grid, threshold: number, span = 2): Uint8Array {
  const { w, h, data } = src;
  const m = new Uint8Array(w * h);
  const mark = (a: number, b: number) => {
    if (Math.abs(data[a]! - data[b]!) > threshold) m[data[a]! >= data[b]! ? a : b] = 1; // ridge on the nearer side
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x + span < w) mark(i, i + span);
      if (y + span < h) mark(i, i + span * w);
    }
  return m;
}

/** Grow a mask by one cell so ridges are wide enough to feel. */
export function dilate(m: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) out[yy * w + xx] = 1;
        }
    }
  return out;
}

export type Tactile = { height: Grid; levelOf: Uint8Array; edges: Uint8Array; levels: number };

/**
 * depth: relative depth where larger = nearer (what Depth Anything outputs).
 * Returns heights in 0..1 (multiply by the relief height in mm), each cell's level, and the edge mask.
 */
export function makeTactile(depth: Grid, o: TactileOptions = DEFAULTS): Tactile {
  let n = normalize(depth);
  if (o.invert) n = { ...n, data: n.data.map((v) => 1 - v) };
  const g = blur(n, o.smooth);
  const { w, h } = g;
  const levels = Math.max(0, Math.round(o.levels));
  const levelOf = new Uint8Array(w * h);
  const height = grid(w, h);
  for (let i = 0; i < g.data.length; i++) {
    const v = g.data[i]!;
    if (v <= o.background) { levelOf[i] = 0; height.data[i] = 0; continue; }
    const t = (v - o.background) / (1 - o.background || 1);
    if (levels > 0) {
      const lvl = Math.min(levels, Math.ceil(t * levels)); // 1..levels
      levelOf[i] = lvl;
      height.data[i] = lvl / levels;
    } else {
      levelOf[i] = Math.max(1, Math.ceil(t * 4));
      height.data[i] = t;
    }
  }
  // outlines come from a lightly smoothed copy: the heavy smoothing used for levels would blur the jumps away
  const edges = o.edges ? dilate(edgeMask(blur(n, Math.min(1, o.smooth)), o.edgeThreshold), w, h) : new Uint8Array(w * h);
  return { height, levelOf, edges, levels: levels || 4 };
}
