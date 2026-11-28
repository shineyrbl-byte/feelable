import './style.css';
import { loadDepth, loadDetector, estimateDepth, detectObjects, depthDevice, DEPTH_MODEL, DETECT_MODEL, type Detection } from './ai.ts';
import { makeTactile, resize, DEFAULTS, type Grid, type Tactile, type TactileOptions } from './tactile.ts';
import { toBraille, toUnicode } from './braille.ts';
import { plateHeightmap, heightmapMesh, toSTL, PLATE_DEFAULTS } from './model3d.ts';
import { objectAt, levelWords, shortLabel, describeScene, whereWords } from './describe.ts';
import { Feeler, speak } from './feel.ts';
import { Preview } from './preview3d.ts';

const GRID_W = 240; // tactile grid width (cells); height follows the photo's aspect

type State = {
  img: HTMLImageElement | null;
  name: string;
  depth: Grid | null;
  items: Detection[];
  tactile: Tactile | null;
  opts: TactileOptions;
  widthMm: number;
  reliefMm: number;
  label: string;
  labelTouched: boolean;
  view: 'photo' | 'map' | 'objects';
  busy: string;
  timings: { depth?: number; objects?: number };
  error: string;
  speakNames: boolean;
  ready: boolean;
};

const S: State = {
  img: null, name: 'photo', depth: null, items: [], tactile: null, opts: { ...DEFAULTS },
  widthMm: PLATE_DEFAULTS.widthMm, reliefMm: PLATE_DEFAULTS.reliefMm, label: '', labelTouched: false,
  view: 'photo', busy: '', timings: {}, error: '', speakNames: true, ready: false,
};
let run = 0; // each new photo gets a token; results from an older photo are ignored
const feeler = new Feeler();
let preview: Preview | null = null;

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

// ---------------- page ----------------
$('#app').innerHTML = `
<header class="hero">
  <div class="wrap">
    <p class="eyebrow">🖐️ Feelable</p>
    <h1>Turn any photo into something you can <em>touch</em>.</h1>
    <p class="lede">On-device AI works out how far away everything in a photo is, then shapes it into a tactile relief you can 3D-print, with a Braille label. No printer? Feel it right now: drag your finger across the photo and your phone hums and buzzes with the shape.</p>
    <p class="chips"><span>Runs entirely in your browser</span><span>Photos never uploaded</span><span>Free, no account</span></p>
  </div>
</header>
<main class="wrap">
  <section class="card" id="start" tabindex="-1" aria-labelledby="h-start">
    <h2 id="h-start"><span class="step">1</span> Choose a photo</h2>
    <div class="drop" id="drop">
      <label class="btn big" for="file">📷 Take or choose a photo</label>
      <input id="file" type="file" accept="image/*" class="visually-hidden">
      <p class="muted">or drop an image here. A person, a pet, a room, a building or a toy works best.</p>
    </div>
    <div class="samples" id="samples" aria-label="Sample photos"></div>
    <p id="status" class="status" role="status" aria-live="polite"></p>
    <button class="btn ghost" id="retry" hidden>↻ Try again</button>
  </section>

  <section class="card" id="explore" hidden aria-labelledby="h-explore">
    <h2 id="h-explore"><span class="step">2</span> Feel it now</h2>
    <p class="muted">Drag a finger (or the mouse) across the picture. Pitch rises as things get nearer, outlines click, and object names are spoken. With a keyboard, focus the picture and use the arrow keys.</p>
    <div class="explore">
      <div class="stage-wrap">
        <div class="views" role="radiogroup" aria-label="Show">
          <button role="radio" data-view="photo">Photo</button>
          <button role="radio" data-view="map">Touch map</button>
          <button role="radio" data-view="objects">Objects</button>
        </div>
        <canvas id="stage" tabindex="0" role="img" aria-describedby="under"></canvas>
      </div>
      <aside class="readout">
        <p class="muted small">Under your finger</p>
        <p id="under" class="under" aria-live="polite">Touch the picture</p>
        <div class="toggles">
          <label><input type="checkbox" id="t-sound" checked> Sound</label>
          <label><input type="checkbox" id="t-speak" checked> Speak object names</label>
          <label id="vib-wrap"><input type="checkbox" id="t-vib" checked> Vibration</label>
        </div>
        <button class="btn" id="describe">🔊 Describe the whole scene</button>
        <p id="scene" class="scene"></p>
        <p id="timing" class="muted small"></p>
      </aside>
    </div>
  </section>

  <section class="card" id="make" hidden aria-labelledby="h-make">
    <h2 id="h-make"><span class="step">3</span> Make it real</h2>
    <div class="make">
      <div class="preview" id="preview" aria-label="3D preview of the printable relief. Drag to rotate."></div>
      <form class="controls" id="controls">
        <label>Braille label
          <input name="label" maxlength="40" autocomplete="off">
          <span class="braille" id="braille" aria-hidden="true"></span>
        </label>
        <label>Height levels <output id="o-levels"></output>
          <input type="range" name="levels" min="0" max="6" step="1">
          <small>Fewer levels are easier to tell apart by touch. 0 = smooth relief.</small>
        </label>
        <label>Flatten the far background <output id="o-bg"></output>
          <input type="range" name="background" min="0" max="0.6" step="0.05">
        </label>
        <label>Smoothing <output id="o-smooth"></output>
          <input type="range" name="smooth" min="0" max="6" step="1">
        </label>
        <label class="check"><input type="checkbox" name="edges"> Raised outlines around objects</label>
        <label class="check"><input type="checkbox" name="invert"> Invert (far parts raised)</label>
        <div class="row">
          <label>Width <span class="inline"><input type="number" name="widthMm" min="40" max="250" step="5"> mm</span></label>
          <label>Relief <span class="inline"><input type="number" name="reliefMm" min="2" max="15" step="0.5"> mm</span></label>
        </div>
        <div class="row">
          <button type="button" class="btn" id="stl">⬇️ Download STL</button>
          <button type="button" class="btn ghost" id="png">⬇️ Swell-paper PNG</button>
        </div>
        <p class="muted small" id="plate-info"></p>
      </form>
    </div>
  </section>

  <section class="card about" aria-labelledby="h-about">
    <h2 id="h-about">How it works</h2>
    <ol>
      <li><b>Depth:</b> <a href="https://huggingface.co/${DEPTH_MODEL}" target="_blank" rel="noreferrer">Depth Anything V2 Small</a> estimates the relative distance of every pixel (WebGPU if available, otherwise CPU).</li>
      <li><b>Objects:</b> <a href="https://huggingface.co/${DETECT_MODEL}" target="_blank" rel="noreferrer">DETR ResNet-50</a> finds people, animals and everyday objects (80 categories), to name what’s under your finger, suggest the Braille label and describe the scene, nearest first.</li>
      <li><b>Made for fingers:</b> raw depth is smoothed, cut into a few distinct heights, gets raised ridges where the depth jumps (object outlines), and the far background is flattened, because fingers can’t read gentle gradients.</li>
      <li><b>Printable:</b> a watertight STL with a 2 mm base and Grade 1 Braille at standard sign spacing (2.5 mm dots, 6.2 mm cells).</li>
    </ol>
    <h3>Limits, honestly</h3>
    <ul>
      <li>Depth is <i>relative</i>, not measured: it knows what’s in front, not how many metres.</li>
      <li>Glass, mirrors, screens and photos-of-photos confuse it. A painting comes out flat or wrongly shaped.</li>
      <li>Object names only cover 80 everyday categories (no plants, food items like “dosa”, or landmarks), and small or partly hidden objects get missed.</li>
      <li>Braille is uncontracted (Grade 1) English. Dots need a printer that can do 0.8 mm detail.</li>
      <li>The first run downloads about 70 MB of model weights (cached afterwards).</li>
    </ul>
  </section>
</main>
<footer class="wrap foot">Built for AI OpenBuild 2026 · <a href="https://github.com/shineyrbl-byte/feelable" target="_blank" rel="noreferrer">Source on GitHub</a></footer>`;

// ---------------- photo in ----------------
const status = (t: string) => { $('#status').textContent = t; };
let lastPhoto: { src: string; name: string } | null = null;

async function useImage(src: string, name: string) {
  S.error = '';
  lastPhoto = { src, name };
  $('#retry').hidden = true;
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { status('That file couldn’t be opened as an image.'); return; }
  const token = ++run;
  const stale = () => token !== run;
  S.img = img;
  S.name = name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'photo';
  S.labelTouched = false;
  S.label = S.name; // until the objects are known, never show the previous photo's label
  S.items = [];
  S.ready = false;
  S.timings = {};
  $('#scene').textContent = '';
  $('#timing').textContent = '';
  $('#under').textContent = 'Touch the picture';
  $('#explore').hidden = true;
  $('#make').hidden = true;
  try {
    status('Loading the depth model (first time only, about 27 MB)…');
    await loadDepth((_, l, t) => t && status(`Downloading the depth model… ${Math.round(l)} of ${Math.round(t)} MB`));
    status('Working out how far away everything is…');
    // the model resizes internally; a 768px copy keeps memory low on phones
    const scaled = scaledCopy(img, 768);
    const d = await estimateDepth(scaled.url);
    if (stale()) return;
    S.depth = d;
    S.timings = { depth: d.ms };
    rebuild();
    show();
    status(`Depth ready in ${(d.ms / 1000).toFixed(1)} s. Now finding objects…`);
    await loadDetector((_, l, t) => t && status(`Depth ready. Downloading the object model… ${Math.round(l)} of ${Math.round(t)} MB`));
    const o = await detectObjects(scaled.url, scaled.w, scaled.h);
    if (stale()) return;
    S.items = o.items;
    S.timings.objects = o.ms;
    if (!S.labelTouched) S.label = shortLabel(S.items, S.name);
    syncControls();
    drawStage();
    updatePlate();
    status(o.items.length ? `Ready. Found ${shortLabel(o.items)}.` : 'Ready. No objects named, but the shapes are there to feel.');
    S.ready = true;
    $('#timing').textContent = `Depth ${(S.timings.depth! / 1000).toFixed(1)} s (${depthDevice === 'webgpu' ? 'GPU' : 'CPU'}) · objects ${(o.ms / 1000).toFixed(1)} s (CPU), on this device`;
  } catch (e) {
    if (stale()) return;
    console.error(e);
    const msg = e instanceof Error ? e.message : String(e);
    status(/fetch|network/i.test(msg)
      ? 'The model download was interrupted (the connection dropped). Anything already downloaded is kept.'
      : `Something went wrong running the model: ${msg}. Try again, or another browser.`);
    $('#retry').hidden = false;
  }
}

const scaleOf = (img: HTMLImageElement, max: number) => Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
function scaledCopy(img: HTMLImageElement, max: number): { url: string; w: number; h: number } {
  const s = scaleOf(img, max);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return { url: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height };
}

$('#retry').addEventListener('click', () => { if (lastPhoto) void useImage(lastPhoto.src, lastPhoto.name); });
$('#file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void useImage(URL.createObjectURL(f), f.name);
});
const drop = $('#drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault(); drop.classList.remove('over');
  const f = e.dataTransfer?.files?.[0];
  if (f?.type.startsWith('image/')) void useImage(URL.createObjectURL(f), f.name);
});

// sample photos (see public/samples/CREDITS.md)
fetch('/samples/samples.json').then((r) => (r.ok ? r.json() : [])).then((list: { file: string; alt: string; name: string }[]) => {
  $('#samples').innerHTML = list.length ? `<p class="muted small">Or try a sample:</p>${list.map((s) => `<button class="sample" data-src="/samples/${s.file}" data-name="${esc(s.name)}"><img src="/samples/${s.file}" alt="${esc(s.alt)}" loading="lazy"></button>`).join('')}` : '';
}).catch(() => {});
$('#samples').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-src]');
  if (b) void useImage(b.dataset.src!, b.dataset.name!);
});

// ---------------- tactile + stage ----------------
function rebuild() {
  if (!S.depth || !S.img) return;
  const h = Math.max(2, Math.round((GRID_W * S.img.naturalHeight) / S.img.naturalWidth));
  S.tactile = makeTactile(resize(S.depth, GRID_W, h), S.opts);
}

function show() {
  $('#explore').hidden = false;
  $('#make').hidden = false;
  if (!preview) preview = new Preview($('#preview'));
  if (!feeler.canVibrate) $('#vib-wrap').hidden = true;
  syncControls();
  drawStage();
  updatePlate();
}

const MAP_COLORS = ['#20160f', '#5b3a24', '#9a6338', '#d08f4f', '#f2c27b', '#fff0c9', '#ffffff'];
function drawStage() {
  const c = $<HTMLCanvasElement>('#stage');
  if (!S.img || !S.tactile) return;
  const maxW = Math.min(c.parentElement!.clientWidth, 900);
  const s = maxW / S.img.naturalWidth;
  c.width = Math.round(S.img.naturalWidth * s * devicePixelRatio);
  c.height = Math.round(S.img.naturalHeight * s * devicePixelRatio);
  c.style.width = `${Math.round(S.img.naturalWidth * s)}px`;
  c.style.aspectRatio = `${S.img.naturalWidth} / ${S.img.naturalHeight}`;
  const g = c.getContext('2d')!;
  if (S.view === 'map') {
    const t = S.tactile, { w, h } = t.height;
    const im = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const lvl = t.levelOf[i]!;
      const col = t.edges[i] ? '#ffffff' : MAP_COLORS[Math.round((lvl / t.levels) * 5)]!;
      im.data[i * 4] = parseInt(col.slice(1, 3), 16); im.data[i * 4 + 1] = parseInt(col.slice(3, 5), 16); im.data[i * 4 + 2] = parseInt(col.slice(5, 7), 16); im.data[i * 4 + 3] = 255;
    }
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
    tmp.getContext('2d')!.putImageData(im, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(tmp, 0, 0, c.width, c.height);
  } else {
    g.drawImage(S.img, 0, 0, c.width, c.height);
  }
  if (S.view === 'objects') {
    g.lineWidth = 3 * devicePixelRatio;
    g.font = `${15 * devicePixelRatio}px system-ui, sans-serif`;
    for (const d of S.items) {
      const x = d.box.xmin * c.width, y = d.box.ymin * c.height, w = (d.box.xmax - d.box.xmin) * c.width, h = (d.box.ymax - d.box.ymin) * c.height;
      g.strokeStyle = '#ffcf6e'; g.strokeRect(x, y, w, h);
      const label = `${d.label} ${Math.round(d.score * 100)}%`;
      const tw = g.measureText(label).width + 10 * devicePixelRatio;
      g.fillStyle = '#ffcf6e'; g.fillRect(x, y, tw, 22 * devicePixelRatio);
      g.fillStyle = '#20160f'; g.fillText(label, x + 5 * devicePixelRatio, y + 16 * devicePixelRatio);
    }
  }
  c.setAttribute('aria-label', `Photo: ${S.label || S.name}. ${S.items.length ? 'Contains ' + shortLabel(S.items) + '.' : ''} Use arrow keys to explore.`);
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === S.view)));
}

// ---------------- feeling ----------------
let cursor = { x: 0.5, y: 0.5 };
function feelAt(x: number, y: number, fromKeyboard = false) {
  const t = S.tactile;
  if (!t) return;
  const prev = cursor;
  cursor = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
  const { w, h } = t.height;
  const cell = (px: number, py: number) => Math.min(h - 1, Math.floor(py * h)) * w + Math.min(w - 1, Math.floor(px * w));
  const i = cell(cursor.x, cursor.y);
  const lvl = t.levelOf[i]!;
  let edge = !!t.edges[i];
  // keyboard steps jump several cells; report an outline if the step crossed one
  if (fromKeyboard && !edge) {
    const n = Math.ceil(Math.hypot((cursor.x - prev.x) * w, (cursor.y - prev.y) * h));
    for (let k = 1; k < n && !edge; k++) edge = !!t.edges[cell(prev.x + ((cursor.x - prev.x) * k) / n, prev.y + ((cursor.y - prev.y) * k) / n)];
  }
  feeler.touch(lvl, t.levels, edge);
  const obj = objectAt(S.items, cursor.x, cursor.y);
  const words = `${obj ? obj.label + ', ' : ''}${levelWords(lvl, t.levels)}${edge ? (fromKeyboard && !t.edges[i] ? ', crossed an outline' : ', outline') : ''}`;
  $('#under').textContent = words;
  if (obj && S.speakNames) speak(obj.label);
}
const stage = $<HTMLCanvasElement>('#stage');
const rel = (e: PointerEvent) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
stage.addEventListener('pointerdown', (e) => { feeler.start(); stage.setPointerCapture(e.pointerId); const p = rel(e); feelAt(p.x, p.y); });
stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) { const p = rel(e); feelAt(p.x, p.y); } });
stage.addEventListener('pointerup', () => feeler.stop());
stage.addEventListener('pointerleave', () => feeler.stop());
stage.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 0.1 : 0.03;
  const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (d[e.key]) { e.preventDefault(); feeler.start(); feelAt(cursor.x + d[e.key]![0], cursor.y + d[e.key]![1], true); }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); describe(); }
});
stage.addEventListener('blur', () => feeler.stop());

function describe() {
  if (!S.tactile) return;
  const text = describeScene(S.tactile, S.items);
  $('#scene').textContent = text;
  speak(text, true);
}
$('#describe').addEventListener('click', describe);
$('#t-sound').addEventListener('change', (e) => { feeler.sound = (e.target as HTMLInputElement).checked; if (!feeler.sound) feeler.stop(); });
$('#t-vib').addEventListener('change', (e) => { feeler.vibrate = (e.target as HTMLInputElement).checked; });
$('#t-speak').addEventListener('change', (e) => { S.speakNames = (e.target as HTMLInputElement).checked; });
document.querySelector('.views')!.addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest<HTMLElement>('[data-view]')?.dataset.view as State['view'] | undefined;
  if (v) { S.view = v; drawStage(); }
});
window.addEventListener('resize', () => drawStage());

// ---------------- plate ----------------
const form = $<HTMLFormElement>('#controls');
function syncControls() {
  const f = form.elements as unknown as Record<string, HTMLInputElement>;
  f.label!.value = S.label;
  f.levels!.value = String(S.opts.levels);
  f.background!.value = String(S.opts.background);
  f.smooth!.value = String(S.opts.smooth);
  f.edges!.checked = S.opts.edges;
  f.invert!.checked = S.opts.invert;
  f.widthMm!.value = String(S.widthMm);
  f.reliefMm!.value = String(S.reliefMm);
  outputs();
}
function outputs() {
  $('#o-levels').textContent = S.opts.levels ? String(S.opts.levels) : 'smooth';
  $('#o-bg').textContent = `${Math.round(S.opts.background * 100)}%`;
  $('#o-smooth').textContent = String(S.opts.smooth);
  $('#braille').textContent = toUnicode(toBraille(S.label));
}

let plateTimer = 0;
let lastPlate: { tris: Float32Array; mm: number; cols: number; rows: number } | null = null;
function updatePlate() {
  clearTimeout(plateTimer);
  plateTimer = window.setTimeout(() => {
    if (!S.tactile || !preview) return;
    const o = { ...PLATE_DEFAULTS, widthMm: S.widthMm, reliefMm: S.reliefMm, label: toBraille(S.label), resolutionMm: S.widthMm > 160 ? 0.75 : 0.5 };
    const { map, mm, cols, rows } = plateHeightmap(S.tactile.height, S.tactile.edges, o);
    const tris = heightmapMesh(map, mm);
    lastPlate = { tris, mm, cols, rows };
    preview.show(tris, (cols - 1) * mm, (rows - 1) * mm);
    $('#plate-info').textContent = `${Math.round((cols - 1) * mm)} × ${Math.round((rows - 1) * mm)} mm, ${(o.baseMm + o.reliefMm + o.ridgeMm).toFixed(1)} mm tall · ${(tris.length / 9 / 1000).toFixed(0)}k triangles`;
  }, 120);
}

form.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  const n = Number(el.value);
  switch (el.name) {
    case 'label': S.label = el.value; S.labelTouched = true; break;
    case 'levels': S.opts.levels = n; break;
    case 'background': S.opts.background = n; break;
    case 'smooth': S.opts.smooth = n; break;
    case 'edges': S.opts.edges = el.checked; break;
    case 'invert': S.opts.invert = el.checked; break;
    case 'widthMm': if (n >= 40 && n <= 250) S.widthMm = n; break;
    case 'reliefMm': if (n >= 2 && n <= 15) S.reliefMm = n; break;
  }
  outputs();
  if (['levels', 'background', 'smooth', 'edges', 'invert'].includes(el.name)) { rebuild(); drawStage(); }
  updatePlate();
});

const fileBase = () => (S.label || S.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'feelable';
function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#stl').addEventListener('click', () => {
  if (!lastPlate) return;
  download(new Blob([toSTL(lastPlate.tris, S.label || S.name)], { type: 'model/stl' }), `feelable-${fileBase()}.stl`);
});

// Swell (capsule) paper: black areas puff up when heated. Levels become distinct textures, outlines solid black.
$('#png').addEventListener('click', () => {
  const t = S.tactile;
  if (!t) return;
  const { w, h } = t.height;
  const px = 3508 / Math.max(w, h * 1.414); // fit an A4 page at 300 dpi
  const c = document.createElement('canvas');
  c.width = Math.round(w * px); c.height = Math.round(h * px + 220);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, lvl = t.levelOf[i]!;
      if (t.edges[i]) { g.fillStyle = '#000'; g.fillRect(x * px, y * px, px + 0.5, px + 0.5); continue; }
      if (!lvl) continue;
      // denser dot texture for nearer levels
      const f = lvl / t.levels, period = Math.max(2, Math.round(6 - f * 4));
      if ((x % period === 0 && y % period === 0) || (f > 0.9 && (x + y) % 2 === 0)) { g.fillStyle = '#000'; g.fillRect(x * px, y * px, px * (0.4 + f * 0.6), px * (0.4 + f * 0.6)); }
    }
  // braille label as print (for a sighted helper) – swell paper braille needs a braille embosser for proper dots
  g.fillStyle = '#000'; g.font = '120px sans-serif';
  g.fillText(toUnicode(toBraille(S.label)), 60, h * px + 150);
  c.toBlob((b) => b && download(b, `feelable-${fileBase()}-swell.png`), 'image/png');
});

// expose for automated testing
(window as unknown as { feelable: unknown }).feelable = { S, describe, feelAt, whereWords };
