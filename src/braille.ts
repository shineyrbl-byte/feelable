// Uncontracted (Grade 1) English Braille, laid out with standard sign dimensions.
// Dots are numbered 1-2-3 down the left column and 4-5-6 down the right.

const LETTERS: Record<string, number[]> = {
  a: [1], b: [1, 2], c: [1, 4], d: [1, 4, 5], e: [1, 5], f: [1, 2, 4], g: [1, 2, 4, 5], h: [1, 2, 5], i: [2, 4], j: [2, 4, 5],
  k: [1, 3], l: [1, 2, 3], m: [1, 3, 4], n: [1, 3, 4, 5], o: [1, 3, 5], p: [1, 2, 3, 4], q: [1, 2, 3, 4, 5], r: [1, 2, 3, 5], s: [2, 3, 4], t: [2, 3, 4, 5],
  u: [1, 3, 6], v: [1, 2, 3, 6], w: [2, 4, 5, 6], x: [1, 3, 4, 6], y: [1, 3, 4, 5, 6], z: [1, 3, 5, 6],
  ',': [2], ';': [2, 3], ':': [2, 5], '.': [2, 5, 6], '!': [2, 3, 5], '?': [2, 3, 6], "'": [3], '-': [3, 6],
};
const NUMBER_SIGN = [3, 4, 5, 6];
const CAPITAL_SIGN = [6];
const DIGIT_AS_LETTER = 'jabcdefghi'; // 0 → j, 1 → a, …

export type Cell = number[]; // dots that are raised, 1–6; [] = space

/** Text → Braille cells. Capitals get the capital sign, digit runs get one number sign. Unknown characters are dropped. */
export function toBraille(text: string): Cell[] {
  const cells: Cell[] = [];
  let inNumber = false;
  for (const ch of text) {
    if (/[0-9]/.test(ch)) {
      if (!inNumber) cells.push(NUMBER_SIGN);
      inNumber = true;
      cells.push(LETTERS[DIGIT_AS_LETTER[Number(ch)]!]!);
      continue;
    }
    inNumber = false;
    if (ch === ' ') { cells.push([]); continue; }
    const lower = ch.toLowerCase();
    if (!LETTERS[lower]) continue;
    if (ch !== lower) cells.push(CAPITAL_SIGN);
    cells.push(LETTERS[lower]!);
  }
  return cells;
}

/** Unicode Braille, for showing the label on screen. */
export function toUnicode(cells: Cell[]): string {
  const bit = [0, 1, 2, 4, 8, 16, 32];
  return cells.map((c) => String.fromCharCode(0x2800 + c.reduce((s, d) => s + bit[d]!, 0))).join('');
}

// ADA / BANA sign spacing (mm): dot to dot within a cell, cell to cell
export const DOT_PITCH = 2.5;
export const CELL_PITCH = 6.2;
export const DOT_DIAMETER = 1.6;

/** Dot centres in mm, relative to the top-left of the first cell. */
export function dotPositions(cells: Cell[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  cells.forEach((cell, i) => {
    for (const d of cell) {
      const col = d <= 3 ? 0 : 1, row = (d - 1) % 3;
      out.push({ x: i * CELL_PITCH + col * DOT_PITCH, y: row * DOT_PITCH });
    }
  });
  return out;
}

export const labelWidth = (cells: Cell[]) => (cells.length ? (cells.length - 1) * CELL_PITCH + DOT_PITCH : 0);
