// Times each model on the sample photos, in a real (headed) Chrome with a persistent profile so weights are cached.
import { chromium } from "/Users/avishasrivastava/moss-and-moon/node_modules/playwright/index.mjs";
const U = process.env.U ?? "http://localhost:5300";
const PROFILE = process.env.PROFILE ?? "/private/tmp/claude-501/-Users-avishasrivastava/57ac2799-558f-4590-90b9-fcc149050e02/scratchpad/pw-feelable";
const ctx = await chromium.launchPersistentContext(PROFILE, { channel: "chrome", headless: false, viewport: { width: 1280, height: 800 } });
const p = ctx.pages()[0] ?? (await ctx.newPage());
p.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 200)));
await p.goto(U);
const files = (process.env.FILES ?? "dog-in-car,man-with-bike,coffee,cat-on-sofa,courbet-painting").split(",");
const out = [];
for (const f of files) {
  await p.click(`[data-src="/samples/${f}.jpg"]`);
  await p.waitForTimeout(300);
  await p.waitForFunction(() => window.feelable.S.ready || /wrong/.test(document.querySelector("#status").textContent), null, { timeout: 900_000, polling: 500 });
  const r = await p.evaluate(() => { const S = window.feelable.S; document.querySelector("#describe").click(); speechSynthesis.cancel(); return { name: S.name, depth: +(S.timings.depth / 1000).toFixed(2), objects: +(S.timings.objects / 1000).toFixed(2), items: S.items.map((d) => `${d.label} ${d.score.toFixed(2)}`).join(", "), label: S.label, desc: document.querySelector("#scene").textContent, timing: document.querySelector("#timing").textContent }; });
  console.log(JSON.stringify(r));
  out.push(r);
}
await ctx.close();
