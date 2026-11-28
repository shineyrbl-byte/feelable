import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grid, normalize, makeTactile, resize, DEFAULTS, type Grid } from '../src/tactile.ts';
import { toBraille, toUnicode, dotPositions } from '../src/braille.ts';
import { plateHeightmap, heightmapMesh, toSTL, PLATE_DEFAULTS } from '../src/model3d.ts';

// a synthetic "photo": far wall (0.1), a table (0.5) and a near box (0.9)
function scene(): Grid {
  const g = grid(60, 40, 0.1);
  for (let y = 25; y < 40; y++) for (let x = 0; x < 60; x++) g.data[y * 60 + x] = 0.5;
  for (let y = 10; y < 30; y++) for (let x = 20; x < 40; x++) g.data[y * 60 + x] = 0.9;
  return g;
}

test('normalize ignores outliers', () => {
  const g = grid(100, 1, 0.5);
  for (let i = 0; i < 50; i++) g.data[i] = i / 100;
  g.data[99] = 1000; // a single bad pixel
  const n = normalize(g);
  assert.ok(n.data[49]! > 0.9, 'the real range still spans 0..1');
  assert.equal(n.data[99], 1);
});

test('the tactile map has distinct levels, a flat background and ridges around the box', () => {
  const t = makeTactile(scene(), { ...DEFAULTS, levels: 3, smooth: 0, background: 0.15 });
  const at = (x: number, y: number) => t.levelOf[y * 60 + x];
  assert.equal(at(5, 5), 0, 'far wall is flattened to the floor');
  assert.ok(at(30, 20)! > at(5, 35)!, 'box is higher than the table');
  assert.ok(at(5, 35)! > 0, 'table is raised');
  const heights = new Set(Array.from(t.height.data).map((v) => v.toFixed(3)));
  assert.ok(heights.size <= 4, `only a few distinct heights (got ${heights.size})`);
  assert.equal(t.edges[20 * 60 + 20], 1, 'outline of the box is a ridge');
  assert.equal(t.edges[20 * 60 + 30], 0, 'middle of the box is smooth');
});

test('invert raises the far parts instead', () => {
  const t = makeTactile(scene(), { ...DEFAULTS, invert: true, smooth: 0, background: 0 });
  assert.ok(t.height.data[5 * 60 + 5]! > t.height.data[20 * 60 + 30]!);
});

test('resize keeps corners and interpolates', () => {
  const g: Grid = { w: 2, h: 1, data: Float32Array.from([0, 1]) };
  const r = resize(g, 5, 1);
  assert.deepEqual(Array.from(r.data), [0, 0.25, 0.5, 0.75, 1]);
});

test('braille: letters, capitals, numbers and spaces', () => {
  assert.equal(toUnicode(toBraille('cat')), '⠉⠁⠞');
  assert.equal(toUnicode(toBraille('Dog')), '⠠⠙⠕⠛');
  assert.equal(toUnicode(toBraille('room 12')), '⠗⠕⠕⠍⠀⠼⠁⠃');
  assert.equal(toBraille('a~b').length, 2, 'unsupported characters are skipped');
  const dots = dotPositions(toBraille('l')); // dots 1,2,3: one column
  assert.deepEqual(dots.map((d) => d.x), [0, 0, 0]);
  assert.deepEqual(dots.map((d) => d.y), [0, 2.5, 5]);
});

test('the plate mesh is watertight (every edge shared by exactly two triangles)', () => {
  const t = makeTactile(scene());
  const { map, mm } = plateHeightmap(t.height, t.edges, { ...PLATE_DEFAULTS, widthMm: 20, resolutionMm: 1, label: toBraille('hi') });
  const tris = heightmapMesh(map, mm);
  const key = (i: number) => `${tris[i]!.toFixed(3)},${tris[i + 1]!.toFixed(3)},${tris[i + 2]!.toFixed(3)}`;
  const edges = new Map<string, number>();
  for (let t0 = 0; t0 < tris.length; t0 += 9) {
    const v = [key(t0), key(t0 + 3), key(t0 + 6)];
    for (let k = 0; k < 3; k++) {
      const e = [v[k], v[(k + 1) % 3]].sort().join('|');
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }
  const bad = [...edges.values()].filter((n) => n !== 2).length;
  assert.equal(bad, 0);
});

test('label dots rise above the base, and the STL has the right size', () => {
  const t = makeTactile(scene());
  const o = { ...PLATE_DEFAULTS, widthMm: 60, label: toBraille('box') };
  const { map, mm } = plateHeightmap(t.height, t.edges, o);
  const strip = Array.from(map.data.slice(map.w * (map.h - Math.round(14 / mm))));
  const top = Math.max(...strip);
  assert.ok(Math.abs(top - (o.baseMm + o.dotMm)) < 0.05, `dot height ≈ ${o.baseMm + o.dotMm} mm (got ${top})`);
  const tris = heightmapMesh(map, mm);
  const stl = toSTL(tris);
  assert.equal(stl.byteLength, 84 + (tris.length / 9) * 50);
  assert.equal(new DataView(stl).getUint32(80, true), tris.length / 9);
});

test('outlines survive the default smoothing (regression: real photos produced zero ridges)', () => {
  const t = makeTactile(scene(), DEFAULTS); // smooth: 2
  let n = 0;
  for (const v of t.edges) n += v;
  assert.ok(n > 40, `expected a ridge around the box, got ${n} cells`);
  assert.equal(t.edges[5 * 60 + 5], 0, 'flat far wall has no ridge');
});
