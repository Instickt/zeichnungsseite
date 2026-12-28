// Schritt 197: Kamera-Aufmaß mit ungenauem Handy. Grundriss: Ecken zeigen, auch über Möbeln, vertauscht und mit falschem Maßstab.
// Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let p, n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/197-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const phase = () => p.evaluate(() => window.__aufmass.phase), survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), near = (a, b, t) => Math.abs(a - b) <= t;
let me = [2100, 1900], eye = 1560, arm = 300;
const look = async (x, y, z) => { await p.evaluate(async ([x, y, z, bx, by, e, arm]) => { const l = Math.hypot(x - bx, y - by), k = arm / l; window.__sim.look({ x: bx + (x - bx) * k, y: by + (y - by) * k, z: e }, { x, y, z }); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [x, y, z, ...me, eye, arm]); await p.waitForTimeout(260); };
const tap = async (q) => { await p.locator(q).scrollIntoViewIfNeeded(); await p.tap(q); await p.waitForTimeout(150); };
const wrongPhone = () => p.evaluate((arm) => { window.__sim.reach = arm; window.__sim.guess = 1400; window.__sim.bias(1); }, arm);
/** Plan ist gegenüber dem Haus gedreht und um `K` falsch vergrößert */
let K = 1; const plan = ([x, y]) => ({ x: 12000 - y * K, y: 1000 + x * K }), haus = (q) => [(q.y - 1000) / K, (12000 - q.x) / K];
async function open(viewport, url) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); });
  p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
}
async function withPlan(k = 1, at = [2700, 1500]) {
  K = k; await open({ width: 412, height: 860 }, "planung.html?mobil");
  const boxes = [["a", -300, 0, 7800, 300], ["b", -120, 300, 0, 3800], ["c", 4000, 300, 4120, 3800], ["d", 7500, 300, 7620, 3800], ["e", -120, 3800, 7620, 3920]].map(([id, x0, y0, x1, y1]) => ({ id, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(plan) }));
  await p.evaluate((boxes) => window.__plan.editor.commit("Grundriss", (p) => { const g = p.pages.find((x) => x.id === p.activePageId); for (const b of boxes) g.elements.push({ ...b, type: "wall", shape: "rect", height: 2500, level: g.levels?.[0]?.id ?? "ebene-0" }); }), boxes);
  await p.evaluate(() => document.querySelector("#pl-camera").click()); await p.waitForSelector("#au-go"); await wrongPhone(); await tap("#au-go"); await p.waitForSelector("#au-pick-map");
  const w = plan(at), q = await p.evaluate(([x, y]) => { const q = new DOMPoint(x, -y).matrixTransform(document.querySelector("#au-pick-map svg").getScreenCTM()); return { x: q.x, y: q.y }; }, [w.x, w.y]); await p.touchscreen.tap(q.x, q.y); await p.waitForTimeout(150); await tap("#au-pick-ok");
}
/** zeigt nacheinander die gelben Ecken; `z` = Höhe, auf die gezielt wird */
async function corners(z, name = "", swap = false) {
  let want = await p.evaluate(() => window.__aufmass.stand); if (swap) want = [want[1], want[0]];
  for (let i = 0; i < 5 && (await phase()) === "stand"; i++) { const c = want.shift() ?? (await p.evaluate(() => window.__aufmass.stand))[0], [x, y] = haus(c); await look(x, y, Array.isArray(z) ? z[i % z.length] : z); if (name) await shot(`${name}-${i + 1}`); await tap("#au-main"); if (await p.isVisible("#au-sheet")) break; }
  if ((await phase()) === "align" && !(await p.isVisible("#au-sheet"))) await tap("#au-main");
}
const off = async () => { const f = await p.evaluate(() => window.__aufmass.frame.t), h = haus(f); return Math.hypot(h[0] - me[0], h[1] - me[1]); };

/** Teile einzeln: NUR=1 … NUR=5 */
const part = async (k, fn) => { if (!process.env.NUR || process.env.NUR === String(k)) await fn(); };
await part(1, async () => {
  await withPlan(); r.check("nach dem Standort kommen die Ecken", (await phase()) === "stand"); await corners(0, "boden");
  r.check("Ecken am Boden sitzen, Standort stimmt auf 12 cm (angetippt 72 cm daneben)", (await phase()) === "idle" && await off() < 120, `${await phase()} ${Math.round(await off())} mm`); await shot("sitzt");
  await tap("#au-first-line"); await look(4000, 1500, 1000); await tap("#au-main"); { const q = (await survey()).runs[0].start, h = haus(q); r.check("Punkt an der Wand liegt richtig", near(h[1], 1500, 100) && near(q.z, 1000, 70), JSON.stringify([h, q.z])); } await p.context().close();
});
await part(2, async () => {
  await withPlan(); await corners([1300, 1700, 1500], "moebel"); r.check("über Möbeln gezielt: eine dritte Ecke dazu, dann sitzt es", (await phase()) === "idle" && await off() < 120, `${await phase()} ${Math.round(await off())} mm`); await p.context().close();
});
await part(3, async () => {
  await withPlan(); await corners(0, "", true); r.check("Ecken in anderer Reihenfolge gezeigt: sitzt trotzdem", (await phase()) === "idle" && await off() < 150, `${await phase()} ${Math.round(await off())} mm`); await p.context().close();
});
await part(4, async () => {
  await withPlan(1.6, [2300, 1800]); await corners(0); await shot("massstab"); r.check("falscher Maßstab im Plan wird erkannt und erklärt", /Maßstab/.test(await p.textContent("#au-sheet h3")) && /1,[4-8]-mal so groß/.test(await p.textContent("#au-sheet")), await p.textContent("#au-sheet")); await tap("#au-scale-go"); if ((await phase()) === "align") await tap("#au-main"); r.check("trotzdem weiter geht", await p.isVisible("#au-first-line")); await p.context().close();
});
await part(5, async () => {
  await withPlan(); for (let k = 0; k < 2; k++) for (const [x, y] of [[1900, 300], [2000, 300]]) { await look(x, y, 0); await tap("#au-main"); } await shot("passt-nicht");
  r.check("zweimal falsch: Fenster mit Auswegen", await p.isVisible("#au-miss-spot") && await p.isVisible("#au-miss-swap") && await p.isVisible("#au-miss-again")); await tap("#au-miss-again"); await corners(0); r.check("danach klappt es", (await phase()) === "idle", await phase()); await p.context().close();
});
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
