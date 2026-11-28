// Records the Feelable demo from the production build (served locally with `vite preview` on :5300),
// in a headed Chrome with a persistent profile so the model weights are cached.
// It reads what the models actually return first, writes the voiceover around that, then records each scene paced to its line.
import { chromium } from "/Users/avishasrivastava/moss-and-moon/node_modules/playwright/index.mjs";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";

const U = process.env.U ?? "http://localhost:5300";
const PROFILE = "/private/tmp/claude-501/-Users-avishasrivastava/57ac2799-558f-4590-90b9-fcc149050e02/scratchpad/pw-feelable";
const GAP = 0.6;
const dur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());

const ctx = await chromium.launchPersistentContext(PROFILE, { channel: "chrome", headless: false, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, colorScheme: "dark" });
const p = ctx.pages()[0] ?? (await ctx.newPage());
await p.goto(U);
const run = async (file) => {
  await p.click(`[data-src="/samples/${file}.jpg"]`);
  await p.waitForTimeout(300);
  await p.waitForFunction(() => window.feelable.S.ready, null, { timeout: 600_000, polling: 300 });
  return p.evaluate(() => { const S = window.feelable.S; return { items: S.items.map((d) => d.label), label: S.label }; });
};

// ---- 1. probe (also warms the models) ----
const dog = await run("dog-in-car");
const bike = await run("man-with-bike");
const paint = await run("courbet-painting");
const listWords = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const uniq = (xs) => [...new Set(xs)];
const a = (x) => `a ${x}`;
const dogFound = listWords(uniq(dog.items).map(a));
const paintWrong = paint.items.filter((x) => !["person", "dog"].includes(x));

const lines = [
  "A caption can tell you there's a dog in a photo. It can't tell you where the dog is, which way it's facing, or what's in front of it. Feelable lets you feel the photo.",
  "Pick any photo. Two A I models run right here in your browser, and nothing is uploaded.",
  `The first, an object detector, finds what's in it. Here: ${dogFound}.`,
  "The second, Depth Anything, works out how far away every pixel is. Feelable reshapes that for fingers: a few distinct heights, raised outlines where the depth jumps, and a flat background.",
  "No printer? Feel it right now. Drag a finger across the picture. The pitch rises as things get nearer, outlines click, your phone buzzes, and it tells you what you're touching.",
  "Or ask it to describe the whole scene, nearest first.",
  "Then make it real: a watertight, 3 D printable relief, with a Braille label at standard size. There's also a swell paper print.",
  `It works on people, pets, rooms and everyday things. Here it finds ${listWords(uniq(bike.items).slice(0, 3).map(a))}.`,
  `And it's honest about failure. In an 1842 painting, it misses the black dog${paintWrong.length ? `, and finds ${a(paintWrong[0])}` : ""}. Paintings, glass and mirrors fool it, and the README documents each case.`,
  "Feelable. Free, private, no account. Try it at feelable dot vercel dot app.",
];
writeFileSync("video/lines.txt", lines.join("\n") + "\n");
lines.forEach((l, i) => execFileSync("say", ["-v", "Samantha", "-r", "175", "-o", `video/vo${String(i + 1).padStart(2, "0")}.aiff`, l]));
const scene = (i) => (dur(`video/vo${String(i).padStart(2, "0")}.aiff`) + GAP) * 1000;

// ---- 2. record ----
await p.goto(U);
await p.waitForSelector("#samples .sample");
await p.addStyleTag({ content: `.spot{outline:4px solid #ffc98a!important;outline-offset:4px;border-radius:18px} #finger{position:fixed;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:radial-gradient(circle,#ffffffcc 0 30%,#ffc98a88 31% 60%,transparent 61%);pointer-events:none;z-index:99;display:none}` });
await p.evaluate(() => {
  const f = document.createElement("div"); f.id = "finger"; document.body.appendChild(f);
  addEventListener("mousemove", (e) => { f.style.left = e.clientX + "px"; f.style.top = e.clientY + "px"; });
  window.__finger = (on) => { f.style.display = on ? "block" : "none"; };
});
const smooth = async (sel) => {
  await p.waitForTimeout(200);
  for (let k = 0; k < 3; k++) {
    // layout can shift mid-scroll (sections appear, canvases resize), so check where we landed and correct
    const off = await p.evaluate(([sel, k]) => { const el = document.querySelector(sel); if (!el) return 0; const d = el.getBoundingClientRect().top - 12; if (Math.abs(d) > 30) window.scrollTo({ top: d + scrollY, behavior: k === 0 ? "smooth" : "instant" }); return Math.abs(d); }, [sel, k]);
    if (off <= 30) break;
    await p.waitForTimeout(k === 0 ? 900 : 600);
  }
};
const spot = (sel) => p.evaluate((sel) => { document.querySelectorAll(".spot").forEach((e) => e.classList.remove("spot")); if (sel) document.querySelector(sel)?.classList.add("spot"); }, sel);
const view = (v) => p.click(`[data-view=${v}]`);

rmSync("video/raw", { recursive: true, force: true }); mkdirSync("video/raw", { recursive: true });
const cdp = await ctx.newCDPSession(p);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  const name = `video/raw/f${String(frames.length).padStart(5, "0")}.jpg`;
  writeFileSync(name, Buffer.from(f.data, "base64"));
  frames.push({ name, t: f.metadata.timestamp });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
await p.waitForTimeout(500);
const t0 = Date.now();
const marks = {};
const mark = (i) => (marks[i] = (Date.now() - t0) / 1000);
const hold = async (i, s) => { const left = scene(i) - (Date.now() - s); if (left > 0) await p.waitForTimeout(left); };
const stageBox = async () => p.locator("#stage").boundingBox();

let s = Date.now(); mark(2);
await p.waitForTimeout(1200); await spot("#samples"); await p.waitForTimeout(900);
await p.click('[data-src="/samples/dog-in-car.jpg"]'); await spot(null);
await p.waitForFunction(() => window.feelable.S.ready, null, { timeout: 120000, polling: 200 });
await smooth("#explore"); await hold(2, s);
s = Date.now(); mark(3); await view("objects"); await hold(3, s);
s = Date.now(); mark(4); await view("map"); await hold(4, s);
s = Date.now(); mark(5); await view("photo");
{ const b = await stageBox(); await p.evaluate(() => window.__finger(true));
  const path = [[0.9, 0.5], [0.75, 0.45], [0.6, 0.42], [0.45, 0.4], [0.3, 0.42], [0.2, 0.45], [0.1, 0.5], [0.25, 0.7], [0.5, 0.75], [0.7, 0.6], [0.85, 0.4]];
  await p.mouse.move(b.x + b.width * path[0][0], b.y + b.height * path[0][1]);
  for (const [x, y] of path) { await p.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 18 }); await p.waitForTimeout(240); }
}
await hold(5, s);
s = Date.now(); mark(6); await p.evaluate(() => window.__finger(false)); await p.evaluate(() => { const o = speechSynthesis.speak; speechSynthesis.speak = () => {}; window.__restoreSpeak = () => (speechSynthesis.speak = o); });
await p.click("#describe"); await spot(".readout"); await hold(6, s);
s = Date.now(); mark(7); await spot(null); await smooth("#make"); await p.waitForTimeout(1200);
{ const b = await p.locator("#preview").boundingBox(); const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx - 160, cy - 40, { steps: 60 }); await p.mouse.move(cx + 60, cy + 10, { steps: 60 }); await p.mouse.up(); }
await spot("#braille"); await hold(7, s);
// wait for THIS photo's depth (the previous photo's state lingers until the new image has decoded)
const depthReady = (name) => p.waitForFunction((name) => window.feelable.S.name === name && window.feelable.S.timings.depth && !document.querySelector("#explore").hidden, name, { timeout: 120000, polling: 100 });
const allReady = () => p.waitForFunction(() => window.feelable.S.ready && window.feelable.S.timings.objects, null, { timeout: 120000, polling: 200 });
s = Date.now(); mark(8); await spot(null); await smooth("#start");
await p.click('[data-src="/samples/man-with-bike.jpg"]');
await depthReady("Man with bike"); await smooth("#explore"); await view("map"); await allReady(); await p.waitForTimeout(400); await view("objects"); await hold(8, s);
s = Date.now(); mark(9); await smooth("#start");
await p.click('[data-src="/samples/courbet-painting.jpg"]');
await depthReady("Painting (failure case)"); await smooth("#explore"); await view("map"); await allReady(); await p.waitForTimeout(400); await view("objects"); await hold(9, s);
mark("end");
await cdp.send("Page.stopScreencast");
writeFileSync("video/raw/frames.json", JSON.stringify(frames));
marks.t0 = t0 / 1000;
writeFileSync("video/marks.json", JSON.stringify(marks, null, 1));
console.log(JSON.stringify({ lines, frames: frames.length, marks }, null, 1));
await ctx.close();
