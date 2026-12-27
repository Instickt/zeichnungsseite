// Schritt 196: Kamera-Aufmaß, zuerst eine Wand mit Maßen (außen, kleines Handy), dann Leitung daran und Durchbruch mit den Ecken der Wand auf beiden Seiten.
// Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let p, n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(150); await p.screenshot({ path: `${SHOT}/196-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const phase = () => p.evaluate(() => window.__aufmass.phase), survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), near = (a, b, t) => Math.abs(a - b) <= t;
/** Handy 30 cm vor dem Körper, der sich mitdreht */
let me = [2100, 1900], eye = 1560, arm = 300;
const look = async (x, y, z) => { await p.evaluate(async ([x, y, z, bx, by, e, arm]) => { const l = Math.hypot(x - bx, y - by), k = arm / l; window.__sim.look({ x: bx + (x - bx) * k, y: by + (y - by) * k, z: e }, { x, y, z }); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [x, y, z, ...me, eye, arm]); await p.waitForTimeout(110); };
const tap = async (q) => { await p.locator(q).scrollIntoViewIfNeeded(); await p.tap(q); await p.waitForTimeout(120); };
/** Die Seite glaubt an 1,40 m Handyhöhe; der Sensor meldet 1° zu hoch */
async function start(viewport = { width: 412, height: 860 }) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); });
  p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(300);
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go");
}
const wrongPhone = () => p.evaluate((arm) => { window.__sim.reach = arm; window.__sim.guess = 1400; window.__sim.bias(1); }, arm);
const walls = (x) => x.pts.map((q, i) => { const o = x.pts[(i + 1) % x.pts.length]; return Math.hypot(o.x - q.x, o.y - q.y); }), mm = (a) => a.map(Math.round).join(" ");

me = [2500, -3200]; await start({ width: 360, height: 640 }); await p.tap('[data-way="wand"]'); await shot("weg-wand"); await p.locator('[data-from="wand"]').scrollIntoViewIfNeeded(); await p.tap('[data-from="wand"]'); await p.evaluate(() => { const c = document.querySelector("#au-hung"); if (c.checked) c.click(); }); await wrongPhone(); await tap("#au-go");
await look(-1500, 0, 0); await shot("wand-links"); await tap("#au-main"); await look(9000, 0, 0); if (await p.isDisabled("#au-main")) console.log(await p.textContent("#au-hint")); await tap("#au-main"); await shot("wand-oben"); await look(-1500, 0, 2900); await tap("#au-main");
await p.waitForSelector("#au-true-len"); await shot("wand-mass"); await p.fill("#au-true-len", "10,5"); await p.fill("#au-true-h", "2,9"); await tap("#au-true-ok"); await p.waitForSelector("#au-spot-same"); await tap("#au-spot-same");
let s = await survey(); r.check("Wand hat genau ihr Maß", near(walls(s.shapes[0])[0], 10500, 2) && s.shapes[0].height === 2900, mm(walls(s.shapes[0])));
await look(2000, 0, 0); if (/Kante/.test(await p.textContent("#au-hint"))) await tap("#au-main"); await look(2000, 0, 500); await tap("#au-main"); await look(2000, 0, 2200); await tap("#au-main"); s = await survey(); r.check("Leitung daran stimmt auf 3 %", near(s.runs[0].legs[0].to.z - s.runs[0].start.z, 1700, 51), String(s.runs[0].legs[0].to.z - s.runs[0].start.z));
await p.context().close();
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
