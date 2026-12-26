// Schritt 206: Exposé-Plan mit eingefärbten Böden und Möbeln, Türen mit Zarge – erkennen und übernehmen. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const file = (n) => new URL(`./assets/${n}`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
const errors = [];
async function run(name, plan, mm, want, opts) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), act = (s) => (opts.hasTouch ? page.tap(s) : page.click(s));
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(PAGE); await page.waitForFunction(() => window.__plan?.detect);
  await page.setInputFiles("#pl-file-bg", file(plan));
  await page.waitForFunction(() => window.__plan.editor.page.background);
  await page.evaluate((w) => window.__plan.editor.commit("Maßstab", (p) => { const g = p.pages.find((q) => q.id === p.activePageId); g.calibration = { mmPerPx: w / g.background.widthPx, method: "known-length", note: "" }; }), mm);
  await act("#pl-detect-yes");
  await page.waitForSelector("#pl-detect-sum");
  const sum = await page.textContent("#pl-detect-sum"), n = sum.match(/\d+/g).map(Number);
  r.check(`${name}: alle Wände, Türen und Fenster`, want.every((v, i) => n[i] === v), sum);
  const shot = async (k) => { if (SHOT) { await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOT}/${k}.png` }); } };
  const id = `ex-${plan}-${opts.hasTouch ? "handy" : "pc"}`;
  await shot(`${id}-1`);
  await page.fill("#pl-detect-height", "2,5"); await page.press("#pl-detect-height", "Enter");
  const walls = await page.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall").length);
  r.check(`${name}: Wände stehen im Plan`, walls === want[0], `${walls} Wände`);
  await shot(`${id}-2`);
  await ctx.close();
}
const PC = { viewport: { width: 1400, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 }, MOB = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 3 : 1 };
await run("Exposé-Plan am PC", "expose-boden.png", 12500, [7, 4, 6], PC);
await run("Exposé-Plan am Handy", "expose-boden.png", 12500, [7, 4, 6], MOB);
await run("Türen mit Zarge am Handy", "tueren-zarge.png", 10000, [6, 4], MOB);
r.check("keine Fehler in der Konsole", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
