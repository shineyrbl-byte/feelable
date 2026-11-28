// High-res screenshots for the gallery, from the production build with real model output.
import { chromium } from "/Users/avishasrivastava/moss-and-moon/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";
const U = "http://localhost:5300", D = "video/raw-shots";
mkdirSync(D, { recursive: true });
const PROFILE = "/private/tmp/claude-501/-Users-avishasrivastava/57ac2799-558f-4590-90b9-fcc149050e02/scratchpad/pw-feelable";
const ctx = await chromium.launchPersistentContext(PROFILE, { channel: "chrome", headless: false, viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark" });
const p = ctx.pages()[0];
await p.goto(U);
const load = async (file, name) => {
  await p.click(`[data-src="/samples/${file}.jpg"]`);
  await p.waitForFunction((n) => window.feelable.S.name === n && window.feelable.S.ready && window.feelable.S.timings.objects, name, { timeout: 120000 });
  await p.waitForTimeout(500);
};
const view = async (v) => { await p.click(`[data-view=${v}]`); await p.waitForTimeout(250); };
await load("dog-in-car", "Dog in a car");
await view("objects"); await p.locator("#stage").screenshot({ path: `${D}/dog-objects.png` });
await view("map"); await p.locator("#stage").screenshot({ path: `${D}/dog-map.png` });
await view("photo"); await p.locator("#stage").screenshot({ path: `${D}/dog-photo.png` });
{ const b = await p.locator("#stage").boundingBox(); await p.mouse.move(b.x + b.width * 0.35, b.y + b.height * 0.42); await p.waitForTimeout(300); }
await p.evaluate(() => { speechSynthesis.speak = () => {}; document.querySelector("#describe").click(); });
await p.locator("#explore").screenshot({ path: `${D}/explore.png` });
await p.evaluate(() => document.querySelector("#make").scrollIntoView()); await p.waitForTimeout(800);
await p.locator("#preview").screenshot({ path: `${D}/plate.png` });
await p.locator("#make").screenshot({ path: `${D}/make.png` });
await p.evaluate(() => scrollTo(0, 0));
await load("man-with-bike", "Man with bike");
await view("map"); await p.locator("#stage").screenshot({ path: `${D}/bike-map.png` });
await view("photo"); await p.locator("#stage").screenshot({ path: `${D}/bike-photo.png` });
await load("cat-on-sofa", "Cat on sofa");
await view("map"); await p.locator("#stage").screenshot({ path: `${D}/cat-map.png` });
await view("photo"); await p.locator("#stage").screenshot({ path: `${D}/cat-photo.png` });
await load("courbet-painting", "Painting (failure case)");
await view("objects"); await p.locator("#stage").screenshot({ path: `${D}/paint-objects.png` });
await view("map"); await p.locator("#stage").screenshot({ path: `${D}/paint-map.png` });
// phone
const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 });
await ph.goto(U); await ph.click('[data-src="/samples/dog-in-car.jpg"]');
await ph.waitForFunction(() => window.feelable.S.ready && window.feelable.S.timings.objects, null, { timeout: 120000 });
await ph.evaluate(() => document.querySelector("#explore").scrollIntoView()); await ph.waitForTimeout(500);
{ const b = await ph.locator("#stage").boundingBox(); await ph.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.4); }
await ph.screenshot({ path: `${D}/phone.png` });
await ctx.close(); console.log("ok");
