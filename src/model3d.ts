// Builds a printable plate: tactile relief on top, an optional Braille label strip, as a watertight binary STL.
import { type Grid, grid } from './tactile.ts';
import { type Cell, dotPositions, labelWidth, DOT_DIAMETER } from './braille.ts';

export type PlateOptions = {
  widthMm: number; // width of the image area
  reliefMm: number; // height of the tallest level above the base
  baseMm: number; // solid base under everything
  ridgeMm: number; // extra height for edge ridges
  resolutionMm: number; // size of one heightmap cell
  label: Cell[]; // Braille label along the bottom; [] = none
  dotMm: number; // Braille dot height
};

export const PLATE_DEFAULTS: PlateOptions = { widthMm: 120, reliefMm: 6, baseMm: 2, ridgeMm: 0.8, resolutionMm: 0.5, label: [], dotMm: 0.8 };
const LABEL_STRIP_MM = 14;
const MARGIN_MM = 4;

/** Combine relief + ridges + label into one heightmap in millimetres (above z = 0). */
export function plateHeightmap(height: Grid, edges: Uint8Array, o: PlateOptions): { map: Grid; cols: number; rows: number; mm: number } {
  const mm = o.resolutionMm;
  const cols = Math.round(o.widthMm / mm) + 1;
  const imgRows = Math.round((o.widthMm * height.h) / height.w / mm) + 1;
  const stripRows = o.label.length ? Math.round(LABEL_STRIP_MM / mm) : 0;
  const rows = imgRows + stripRows;
  const map = grid(cols, rows, o.baseMm);
  for (let y = 0; y < imgRows; y++)
    for (let x = 0; x < cols; x++) {
      // nearest sample of the tactile grid (it's already smoothed; nearest keeps level steps crisp)
      const sx = Math.min(height.w - 1, Math.round((x / (cols - 1)) * (height.w - 1)));
      const sy = Math.min(height.h - 1, Math.round((y / (imgRows - 1)) * (height.h - 1)));
      const i = sy * height.w + sx;
      map.data[y * cols + x] = o.baseMm + height.data[i]! * o.reliefMm + (edges[i] ? o.ridgeMm : 0);
    }
  if (o.label.length) {
    // fit the label into the strip, centred; shrink nothing (Braille only works at its real size), truncate instead
    const r = DOT_DIAMETER / 2;
    const maxW = (cols - 1) * mm - 2 * MARGIN_MM;
    let cells = o.label;
    while (cells.length && labelWidth(cells) > maxW) cells = cells.slice(0, -1);
    const x0 = ((cols - 1) * mm - labelWidth(cells)) / 2;
    const y0 = (imgRows - 1) * mm + (LABEL_STRIP_MM - 5) / 2;
    for (const d of dotPositions(cells)) {
      const cx = x0 + d.x, cy = y0 + d.y;
      for (let y = Math.floor((cy - r) / mm); y <= Math.ceil((cy + r) / mm); y++)
        for (let x = Math.floor((cx - r) / mm); x <= Math.ceil((cx + r) / mm); x++) {
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          const dist = Math.hypot(x * mm - cx, y * mm - cy);
          if (dist > r) continue;
          const cap = o.dotMm * Math.sqrt(1 - (dist / r) ** 2); // rounded dome
          map.data[y * cols + x] = Math.max(map.data[y * cols + x]!, o.baseMm + cap);
        }
    }
  }
  return { map, cols, rows, mm };
}

/** Watertight triangle mesh of a heightmap solid: top surface, four walls, flat bottom. */
export function heightmapMesh(map: Grid, mm: number): Float32Array {
  const { w, h, data } = map;
  const tris: number[] = [];
  const P = (x: number, y: number, z: number) => [x * mm, (h - 1 - y) * mm, z]; // flip y so the image isn't mirrored
  const top = (x: number, y: number) => P(x, y, data[y * w + x]!);
  const bot = (x: number, y: number) => P(x, y, 0);
  const tri = (a: number[], b: number[], c: number[]) => tris.push(...a, ...b, ...c);
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const a = top(x, y), b = top(x + 1, y), c = top(x + 1, y + 1), d = top(x, y + 1);
      tri(a, d, b); tri(b, d, c); // counter-clockwise seen from above (normals up)
      const A = bot(x, y), B = bot(x + 1, y), C = bot(x + 1, y + 1), D = bot(x, y + 1);
      tri(A, B, D); tri(B, C, D); // bottom faces down
    }
  const wall = (x0: number, y0: number, x1: number, y1: number) => {
    const t0 = top(x0, y0), t1 = top(x1, y1), b0 = bot(x0, y0), b1 = bot(x1, y1);
    tri(t0, b0, t1); tri(t1, b0, b1);
  };
  for (let x = 0; x < w - 1; x++) { wall(x + 1, 0, x, 0); wall(x, h - 1, x + 1, h - 1); }
  for (let y = 0; y < h - 1; y++) { wall(0, y, 0, y + 1); wall(w - 1, y + 1, w - 1, y); }
  return Float32Array.from(tris);
}

export function toSTL(tris: Float32Array, name = 'feelable'): ArrayBuffer {
  const n = tris.length / 9;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const header = `Feelable tactile relief: ${name}`.slice(0, 80);
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const v = tris.subarray(t * 9, t * 9 + 9);
    const ux = v[3]! - v[0]!, uy = v[4]! - v[1]!, uz = v[5]! - v[2]!;
    const wx = v[6]! - v[0]!, wy = v[7]! - v[1]!, wz = v[8]! - v[2]!;
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const f of [nx, ny, nz, ...v]) { dv.setFloat32(o, f, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return buf;
}
