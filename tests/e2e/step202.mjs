// Schritt 202: dunkler CAD-Plan mit schrägen Wänden und Erker, Handyfoto vom Papierplan – erkennen und übernehmen. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const file = (n) => new URL(`./assets/${n}`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ") + " " + (String(e.stack).match(/step202.mjs:\d+/)?.[0] ?? "")); process.exit(r.finish()); });
const errors = [];
async function run(name, plan, width, opts) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), act = (s) => (opts.hasTouch ? page.tap(s) : page.click(s));
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(PAGE); await page.waitForFunction(() => window.__plan?.detect);
  await page.setInputFiles("#pl-file-bg", file(plan));
  await page.waitForFunction(() => window.__plan.editor.page.background);
  await page.evaluate((w) => window.__plan.editor.commit("Maßstab", (p) => { const g = p.pages.find((q) => q.id === p.activePageId); g.calibration = { mmPerPx: w / g.background.widthPx, method: "known-length", note: "" }; }), width);
  await act("#pl-detect-yes");
  await page.waitForSelector("#pl-detect-sum");
  const sum = await page.textContent("#pl-detect-sum"), n = sum.match(/\d+/g).map(Number);
  r.check(`${name}: alle Wände, Türen und Fenster`, n[0] >= 13 && n[0] <= 14 && n[1] >= 3 && n[1] <= 6 && n[2] >= 4, sum);
  const shot = async (k) => { if (SHOT) { await page.waitForTimeout(1300); await page.screenshot({ path: `${SHOT}/${k}.png` }); } };
  await shot(`er-${plan}-${opts.hasTouch ? "handy" : "pc"}-1`);
  await page.fill("#pl-detect-height", "2,5"); await page.press("#pl-detect-height", "Enter");
  const walls = await page.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall").map((w) => w.points));
  const slanted = walls.filter(([a, b]) => { const d = ((Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI) % 90; return Math.min(d, 90 - d) > 10; });
  r.check(`${name}: 4 schräge Wände stehen im Plan`, walls.length === n[0] && slanted.length === 4, `${walls.length} Wände, ${slanted.length} schräg`);
  await shot(`er-${plan}-${opts.hasTouch ? "handy" : "pc"}-2`);
  await ctx.close();
}
const PC = { viewport: { width: 1400, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 }, MOB = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 3 : 1 };
await run("Dunkler CAD-Plan am PC", "erker-dunkel.png", 15500, PC);
await run("Dunkler CAD-Plan am Handy", "erker-dunkel.png", 15500, MOB);
await run("Handyfoto vom Papierplan am Handy", "erker-foto.png", 15500 * 1.12, MOB);
r.check("keine Fehler in der Konsole", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
