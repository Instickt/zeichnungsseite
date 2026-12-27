// Schritt 195: Kamera-Aufmaß mit einer nachgemessenen Wand. Wände grob zeigen, umdrehen (Türen und Fenster), genau eine Wand messen; Maßstab, Handyhöhe und Neigung stimmen danach.
// Danach Leitung und Durchbruch: Wand mit ihren Ecken auf der anderen Seite. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let p, n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(150); await p.screenshot({ path: `${SHOT}/195-${String(++n).padStart(2, "0")}-${name}.png` }); } };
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

await start(); await shot("auswahl");
r.check("gewählter Weg bleibt gemerkt und nennt sich ungenauer", (await p.getAttribute('[data-way="grob"]', "aria-checked")) === "true" && /ungenauer/.test(await p.textContent('[data-way="grob"]')));
r.check("die anderen Wege tragen einen Hinweis", /ungenauer/.test(await p.textContent('[data-way="wand"]')) && /ungenau/.test(await p.textContent('[data-way="hoehe"]')));
r.check("keine Handyhöhe und kein Zollstock nötig", !(await p.isVisible("#au-eye")) && !(await p.isVisible(".au-cal")));
await p.tap('[data-way="hoehe"]'); await p.waitForTimeout(100); await shot("auswahl-hoehe"); r.check("Handyhöhe nur bei diesem Weg", await p.isVisible("#au-eye")); await p.tap('[data-way="grob"]');
await wrongPhone(); await tap("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "room");
for (const [x, y] of [[0, 300], [4000, 300], [4000, 3800], [0, 3800]]) { await look(x, y, 0); if (x && y > 400) await shot("ecke"); await tap("#au-main"); }
await tap("#au-room-close"); await look(4000, 3800, 2500); await tap("#au-main");
r.check("danach einmal umdrehen", (await phase()) === "sweep"); await shot("umdrehen");
const rough = walls((await survey()).shapes[0]); r.check("ohne Maß ist der Raum deutlich falsch", !near(rough[0], 4000, 150), mm(rough));
for (let a = 0; a < 380 && (await phase()) === "sweep"; a += 11) { const t = (a * Math.PI) / 180; await look(me[0] + Math.cos(t) * 2000, me[1] + Math.sin(t) * 2000, 1500 + (a % 27 ? 200 : -200)); await p.waitForTimeout(110); if (a === 90) await shot("umdrehen-halb"); }
await p.waitForSelector("#au-true-len"); await shot("wand-messen"); const title = await p.textContent("#au-sheet h3"), i = Number(title.match(/Wand (\d)/)[1]) - 1, real = [4000, 3500, 4000, 3500];
r.check("nennt genau eine Wand", /Miss jetzt nur Wand \d/.test(title), title);
await tap("#au-true-other"); r.check("andere Wand, wenn man nicht herankommt", (await p.textContent("#au-sheet h3")) !== title); await tap("#au-true-other"); await tap("#au-true-other"); await tap("#au-true-other");
await p.fill("#au-true-len", "9,9"); await tap("#au-true-ok"); r.check("unmögliches Maß wird abgelehnt", await p.isVisible("#au-true-len")); await shot("maß-passt-nicht");
await p.fill("#au-true-len", String(real[i] / 1000).replace(".", ",")); await tap("#au-true-ok"); await p.waitForSelector("#au-room-done", { timeout: 30000 }); await shot("raum-fertig");
let s = await survey(), x = s.shapes[0], L = walls(x); r.check("alle Wände stimmen auf 1,5 %", L.every((l, k) => near(l, real[k], real[k] * 0.015)), mm(L)); r.check("Raumhöhe stimmt auf 3 %", near(x.height, 2500, 75), String(x.height));
const eyeNow = await p.evaluate(() => Number(localStorage.getItem("bkbcadx.aufmass.eye").replace(",", "."))); r.check("Handyhöhe folgt aus der Wand", near(eyeNow, 156, 6), String(eyeNow));
const O = x.openings ?? []; r.check("Tür und Fenster erkannt", O.filter((o) => o.kind === "door" && o.wall === 2 && near(o.x1 - o.x0, 960, 120) && near(o.z1, 2050, 100)).length === 1 && O.filter((o) => o.kind === "window" && o.wall === 3 && near(o.x1 - o.x0, 1260, 120)).length === 1, JSON.stringify(O.map((o) => [o.kind, o.wall, ...[o.x0, o.x1, o.z0, o.z1].map(Math.round)])));
await p.locator("#au-found").scrollIntoViewIfNeeded(); await shot("erkannt");
const before = O.length; if (before > 2) for (const _ of O.slice(2)) { const k = (await survey()).shapes[0].openings.findIndex((o) => !(o.kind === "door" && o.wall === 2) && !(o.kind === "window" && o.wall === 3)); if (k >= 0) await p.locator(".au-open-off").nth(k).click(); }
const count = (await survey()).shapes[0].openings.length; await tap("#au-open-add"); r.check("nach dem Messen fragt es nach dem Standort", await p.isVisible("#au-spot-go")); await shot("standort");
me = [1500, 1600]; await tap("#au-spot-go"); { const w = [[0, 300], [4000, 300], [4000, 3800], [0, 3800]], a = w[i], b = w[(i + 1) % 4], c = [(a[0] + b[0]) / 2 - me[0], (a[1] + b[1]) / 2 - me[1]], left = c[0] * (a[1] - me[1]) - c[1] * (a[0] - me[0]) > 0 ? a : b; await look(left[0], left[1], 0); } await shot("linke-ecke"); await tap("#au-main");
r.check("Standort sitzt wieder", await p.evaluate(([x, y]) => { const t = window.__aufmass.frame.t; const a = window.__aufmass.survey.shapes[0].pts[0]; return Math.hypot(t.x - a.x - x, t.y - a.y - (y - 300)) < 90; }, me), JSON.stringify(await p.evaluate(() => [window.__aufmass.frame, window.__aufmass.survey.shapes[0].pts[0]])));
r.check("Tür oder Fenster selbst zeigen", (await phase()) === "box"); await look(1500, 300, 900); await tap("#au-main"); await look(2700, 300, 2100); await shot("selbst-zeigen"); await tap("#au-main");
s = await survey(); { const o = s.shapes[0].openings.at(-1); r.check("steht als Fenster an der richtigen Stelle", s.shapes[0].openings.length === count + 1 && o.kind === "window" && o.wall === 0 && near(o.x1 - o.x0, 1200, 60) && near(o.z0, 900, 60), JSON.stringify(o)); }
await tap("#au-undo"); r.check("Rückgängig nimmt es wieder weg", (await survey()).shapes[0].openings.length === count);
await p.evaluate(() => document.querySelector("#au-more").click()); await p.waitForTimeout(200); await p.click("text=Leitung an der Wand anfangen"); await look(4000, 1500, 400); await tap("#au-main"); await look(4000, 1500, 2200); await tap("#au-main");
await tap("#au-hole"); if (await p.locator('[data-way="wand"]').count()) await tap('[data-way="wand"]'); await p.waitForSelector("#au-next-room"); r.check("Raum ist bekannt: Wand muss hier nicht extra gezeigt werden", !(await p.locator("#au-hole-wall").count()));
await p.fill("#au-thick", "12").catch(() => {}); await p.evaluate(() => document.querySelector("#au-extra").click()); await p.fill("#au-thick", "12"); await tap("#au-next-room"); me = [6200, 1600];
await look(4120, 1500, 0); await tap("#au-main"); await look(4120, 1500, 2200); await tap("#au-main"); r.check("andere Seite: Ecken der Wand zeigen", (await phase()) === "span"); await look(4120, 300, 1200); await shot("ecke-links"); await tap("#au-main"); await look(4120, 3800, 700); await tap("#au-main");
await p.waitForSelector("#au-span-ok"); await shot("wand-steht"); await tap("#au-span-ok"); s = await survey(); { const w = s.shapes.find((q) => q.wall); r.check("Wand steht von beiden Seiten", !!w && near(walls(w)[0], 3500, 150), w && mm(walls(w))); }
await look(4120, 2600, 2200); await tap("#au-main"); await p.evaluate(() => document.querySelector("#au-done").click()); await p.waitForTimeout(200); if (await p.isVisible("#au-along-ok")) await tap("#au-along-ok"); await tap("#au-end-plan"); await p.waitForTimeout(1500); await shot("plan");
const plan = await p.evaluate(() => { const e = window.__plan.editor.page.elements; return { door: e.filter((q) => q.type === "opening" && q.kind === "door").map((q) => [q.width, q.height, e.some((w) => w.id === q.wallId)]), win: e.filter((q) => q.type === "opening" && q.kind === "window").map((q) => [q.width, q.height, q.sill]), walls: e.filter((q) => q.type === "wall").length }; });
r.check("Tür und Fenster stehen im Plan", plan.door.length === 1 && plan.door[0][2] && plan.win.length === 1, JSON.stringify(plan)); await p.context().close();

r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
