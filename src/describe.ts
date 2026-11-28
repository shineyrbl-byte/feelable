// Combines what the two models found into words: what's under a finger, and a whole-scene description.
// Pure functions, so they're testable without the models.
import type { Tactile } from './tactile.ts';
import type { Detection } from './ai.ts';

export function whereWords(x: number, y: number): string {
  const v = y < 0.34 ? 'top' : y > 0.66 ? 'bottom' : '';
  const h = x < 0.34 ? 'left' : x > 0.66 ? 'right' : '';
  return v && h ? `${v} ${h}` : v || h || 'centre';
}

export function levelWords(level: number, levels: number): string {
  if (level === 0) return 'background';
  const f = level / levels;
  return f > 0.75 ? 'nearest' : f > 0.5 ? 'near' : f > 0.25 ? 'middle' : 'far';
}

/** The smallest detected box containing the point: that's the object you're most likely touching. */
export function objectAt(items: Detection[], x: number, y: number): Detection | null {
  let best: Detection | null = null, area = Infinity;
  for (const d of items) {
    const b = d.box;
    if (x < b.xmin || x > b.xmax || y < b.ymin || y > b.ymax) continue;
    const a = (b.xmax - b.xmin) * (b.ymax - b.ymin);
    if (a < area) { area = a; best = d; }
  }
  return best;
}

/** Typical level inside a box (median of non-background cells), so we can say which object is in front. */
export function boxLevel(t: Tactile, d: Detection): number {
  const { w, h } = t.height;
  const vals: number[] = [];
  const x0 = Math.floor(d.box.xmin * (w - 1)), x1 = Math.ceil(d.box.xmax * (w - 1));
  const y0 = Math.floor(d.box.ymin * (h - 1)), y1 = Math.ceil(d.box.ymax * (h - 1));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) vals.push(t.levelOf[y * w + x] ?? 0);
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] ?? 0;
}

const plural = (label: string, n: number) => (n === 1 ? `a ${label}` : `${n} ${label === 'person' ? 'people' : label.endsWith('s') ? label : label + 's'}`);

/** One-sentence label for the Braille strip: "dog and person", "3 people", or a fallback. */
export function shortLabel(items: Detection[], fallback = 'photo'): string {
  const counts = new Map<string, number>();
  for (const d of items) counts.set(d.label, (counts.get(d.label) ?? 0) + 1);
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l, n]) => (n === 1 ? l : plural(l, n)));
  return parts.length ? parts.join(' and ') : fallback;
}

/** A spoken/alt-text description of the layout, nearest first. */
export function describeScene(t: Tactile, items: Detection[]): string {
  const total = t.levelOf.length;
  let bg = 0;
  for (let i = 0; i < total; i++) if (t.levelOf[i] === 0) bg++;
  const parts: string[] = [];
  if (items.length) {
    const ranked = items
      .map((d) => ({ d, lvl: boxLevel(t, d), cx: (d.box.xmin + d.box.xmax) / 2, cy: (d.box.ymin + d.box.ymax) / 2 }))
      .sort((a, b) => b.lvl - a.lvl);
    const counts = new Map<string, number>();
    for (const d of items) counts.set(d.label, (counts.get(d.label) ?? 0) + 1);
    parts.push(`I found ${[...counts.entries()].map(([l, n]) => plural(l, n)).join(', ')}.`);
    const first = ranked[0]!;
    parts.push(`Nearest is the ${first.d.label}, ${whereWords(first.cx, first.cy)}.`);
    const others = ranked.slice(1, 4).map((r) => `the ${r.d.label} ${levelWords(r.lvl, t.levels)}, ${whereWords(r.cx, r.cy)}`);
    if (others.length) parts.push(`Then ${others.join('; ')}.`);
  } else {
    parts.push('I couldn’t name any objects, but the shapes are still raised by distance.');
  }
  parts.push(bg / total > 0.5 ? 'Most of the background is flat.' : bg / total > 0.1 ? 'Some of the far background is flat.' : 'Almost everything is raised.');
  return parts.join(' ');
}
