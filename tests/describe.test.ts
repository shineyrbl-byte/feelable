import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grid, makeTactile, DEFAULTS } from '../src/tactile.ts';
import { objectAt, shortLabel, describeScene, whereWords, levelWords, boxLevel } from '../src/describe.ts';
import type { Detection } from '../src/ai.ts';

const det = (label: string, xmin: number, ymin: number, xmax: number, ymax: number): Detection => ({ label, score: 0.9, box: { xmin, ymin, xmax, ymax } });

// a dog close up on the left (0.9), a person further back on the right (0.5), far wall (0.1)
function scene() {
  const g = grid(100, 100, 0.1);
  for (let y = 40; y < 100; y++) for (let x = 0; x < 40; x++) g.data[y * 100 + x] = 0.9;
  for (let y = 10; y < 90; y++) for (let x = 60; x < 90; x++) g.data[y * 100 + x] = 0.5;
  return makeTactile(g, { ...DEFAULTS, smooth: 0 });
}
const items = [det('dog', 0, 0.4, 0.4, 1), det('person', 0.6, 0.1, 0.9, 0.9)];

test('the smallest box under the finger wins', () => {
  const big = det('dining table', 0, 0, 1, 1), cup = det('cup', 0.4, 0.4, 0.6, 0.6);
  assert.equal(objectAt([big, cup], 0.5, 0.5)?.label, 'cup');
  assert.equal(objectAt([big, cup], 0.1, 0.1)?.label, 'dining table');
  assert.equal(objectAt([cup], 0.9, 0.9), null);
});

test('labels and positions in words', () => {
  assert.equal(shortLabel(items), 'person and dog'); // similar size, both living: the bigger box first
  // people and animals outrank a bigger object; prominence beats count
  assert.equal(shortLabel([det('couch', 0, 0, 1, 0.8), det('cat', 0.3, 0.3, 0.6, 0.6)]), 'cat and couch');
  assert.equal(shortLabel([det('backpack', 0.4, 0.2, 0.5, 0.4), det('person', 0.3, 0.1, 0.6, 0.9), det('bicycle', 0.2, 0.4, 0.8, 0.95)]), 'person and bicycle');
  assert.equal(shortLabel([det('person', 0, 0, 1, 1), det('person', 0, 0, 1, 1), det('person', 0, 0, 1, 1)]), '3 people');
  assert.equal(shortLabel([]), 'photo');
  assert.equal(whereWords(0.1, 0.9), 'bottom left');
  assert.equal(whereWords(0.5, 0.5), 'centre');
  assert.equal(levelWords(0, 4), 'background');
  assert.equal(levelWords(4, 4), 'nearest');
});

test('scene description orders objects by depth, nearest first', () => {
  const t = scene();
  assert.ok(boxLevel(t, items[0]!) > boxLevel(t, items[1]!));
  const text = describeScene(t, items);
  assert.match(text, /I found a person and a dog\./);
  assert.match(text, /Nearest is the dog, bottom left\./);
  assert.match(text, /Behind it, the person, (close|middle distance|further back), right\./);
});

test('busy scenes are summarised, not listed', () => {
  const many = [...Array(10)].map((_, i) => det('chair', i / 10, 0.7, i / 10 + 0.08, 0.95))
    .concat([det('cup', 0.4, 0.5, 0.5, 0.6), det('dining table', 0, 0.5, 1, 1), det('person', 0.1, 0.1, 0.15, 0.3), det('spoon', 0.5, 0.55, 0.52, 0.6), det('car', 0.8, 0.1, 0.9, 0.2)]);
  const text = describeScene(scene(), many);
  assert.match(text, /and 2 other kinds of thing\./);
  assert.equal(text.match(/the chair/g)?.length ?? 0, 1, 'each kind mentioned once');
  assert.ok(text.split(';').length <= 6);
});

test('no detections still gives a useful description', () => {
  assert.match(describeScene(scene(), []), /couldn’t name any objects/);
});
