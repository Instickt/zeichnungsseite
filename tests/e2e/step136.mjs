// Schritt 136: Raum aufnehmen (Ecken unten, eine Ecke oben) und live zusehen: Handy misst, PC und zweites Handy sehen den Raum in 3D mitwachsen. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 1.5 : 1 };
async function open(opts, url, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.weg") || localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); localStorage.setItem("bkbcadx.live.name", n); }, name);
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan?.live); await p.waitForTimeout(300); return p;
}
const closeAll = (p) => p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
let n = 0; const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/136-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const until = (p, f, a) => p.waitForFunction(f, a).then(() => true, () => false);
const info = (p) => p.evaluate(() => window.__plan.view3d.info());

const h = await open(M, "planung.html", "Marcel"); await closeAll(h);
await h.evaluate(() => document.querySelector("#pl-live").click()); await h.click("#live-create"); await h.waitForSelector("#live-link-edit");
const links = await h.evaluate(() => [document.querySelector("#live-link-edit")?.value, document.querySelector("#live-link-view")?.value]); await closeAll(h);
const to = (l) => l.replace(/^.*planung\.html/, "planung.html");
const pc = await open(PC, to(links[0]), "Büro"); await pc.click("#live-join-go"); await pc.waitForFunction(() => window.__plan.live.session); await pc.waitForTimeout(500);
const h2 = await open(M, to(links[1] ?? links[0]), "Kunde"); await h2.click("#live-join-go"); await h2.waitForFunction(() => window.__plan.live.session); await h2.waitForTimeout(500);
r.check("noch misst niemand: kein Hinweis", !(await pc.isVisible("#pl-watch")));

await h.evaluate(() => document.querySelector("#pl-camera").click()); await h.click('[data-trade="klima"]'); await h.waitForSelector("#au-go:not([disabled])"); await h.click('[data-way="grob"]'); await shot(h, "start");
r.check("Raum aufnehmen: Knopf sagt, wo man steht", (await h.textContent("#au-go")) === "Ich stehe im Raum");
await h.click("#au-go"); await h.waitForFunction(() => window.__aufmass.phase === "room");
const E = [1900, 1900, 1500], look = (at, from = E) => h.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [from, at]);
const text = () => h.textContent("#au-main"), shapes = () => h.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey.shapes ?? [])));
await look([30, 3750, 0]); r.check("erste Ecke unten", (await text()) === "Ecke 1 setzen" && (await h.getAttribute("#au-guide svg", "data-guide")) === "eckenah" && /Punkt ganz unten in der Raumecke/.test(await h.textContent("#au-hint"))); await h.click("#au-main");
await look([3950, 3790, 0]); await h.waitForTimeout(600); r.check("Länge läuft mit", /3,9\d m/.test(await h.textContent("#au-live")), await h.textContent("#au-live"));
r.check("PC meldet: wird gerade gemessen", await until(pc, () => !document.querySelector("#pl-watch").hidden)); await shot(pc, "pc-hinweis");
await h.click("#au-main"); await shot(h, "ecke2"); await pc.click("#pl-watch-3d"); await pc.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy);
r.check("PC in 3D: erste Wand steht", await until(pc, () => window.__plan.view3d.info().walls === 1), JSON.stringify((await info(pc)).walls)); await shot(pc, "pc-3d-1");
await look([3980, 1500, 0]); r.check("auch die Wand, die gerade gezogen wird, wächst schon mit", await until(pc, () => window.__plan.view3d.info().walls === 2)); await shot(pc, "pc-3d-2");
await look([3970, 330, 0]); await h.click("#au-main"); r.check("nach drei Ecken: „Raum schließen“", await h.isVisible("#au-room-close"));
await look([40, 310, 0]); await h.click("#au-main"); await shot(h, "ecke4"); r.check("PC: drei Wände", await until(pc, () => window.__plan.view3d.info().walls === 3)); await shot(pc, "pc-3d-3");
await h.click("#au-undo"); r.check("Rückgängig nimmt die letzte Ecke zurück", (await shapes())[0].pts.length === 3); await h.click("#au-redo"); r.check("Wiederholen setzt sie wieder", (await shapes())[0].pts.length === 4);
await look([60, 3700, 0]); r.check("Zielen auf die erste Ecke schließt den Raum auch", (await text()) === "Raum schließen"); await h.click("#au-main");
await look([3960, 3790, 2500]); r.check("dann eine Ecke oben", (await text()) === "Ecke oben setzen" && (await h.getAttribute("#au-guide svg", "data-guide")) === "oben"); await h.waitForTimeout(600); r.check("Höhe 2,50 m", /2,(49|50|51) m/.test(await h.textContent("#au-live")), await h.textContent("#au-live")); await shot(h, "ecke-oben"); await h.click("#au-main"); await h.click("#au-room-close"); await h.click("#au-true-skip"); await h.waitForSelector("#au-room-done");
const s1 = (await shapes())[0], D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), P = s1.pts;
r.check("schiefe Ecken rechtwinklig gemacht", Math.abs((P[1].x - P[0].x) * (P[2].x - P[1].x) + (P[1].y - P[0].y) * (P[2].y - P[1].y)) < 1 && Math.abs(D(P[0], P[1]) - D(P[2], P[3])) < 0.01 && !s1.open, JSON.stringify(P)); await shot(h, "raum-fertig");
await h.evaluate(() => { const i = document.querySelector("#au-wall-0"); i.value = "4,00"; i.dispatchEvent(new Event("change", { bubbles: true })); }); const s2 = (await shapes())[0]; r.check("Wandlänge eintippen: gegenüber rückt mit", Math.abs(D(s2.pts[0], s2.pts[1]) - 4000) < 0.01 && Math.abs(D(s2.pts[2], s2.pts[3]) - 4000) < 0.01);
r.check("PC: ganzer Raum mit gemessener Höhe", await until(pc, () => { const g = window.__plan.editor.page, w = g.elements.filter((e) => e.type === "wall"); return window.__plan.view3d.info().walls === 4 && w.every((x) => Math.abs(x.height - 2500) < 30); }), JSON.stringify(await pc.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall").map((w) => w.height)))); await shot(pc, "pc-3d-raum");
// Leitung im Raum: die Wände sind schon bekannt
await h.click("#au-room-next"); await h.click("#au-room-line"); await look([0, 2600, 400]); r.check("Leitung anfangen ohne Bodenkante", (await text()) === "Start"); await h.click("#au-main"); await look([0, 2600, 2200]); await h.click("#au-main"); await look([0, 900, 2200]); await h.waitForTimeout(1500);
r.check("PC: Leitung wächst schon beim Ziehen", await until(pc, () => window.__plan.editor.page.elements.some((e) => e.type === "pipe"))); await shot(h, "leitung"); await h.click("#au-device"); await h.click('[data-device="wandgeraet"]');
r.check("PC: Gerät ist da, keine doppelte Wand", await until(pc, () => window.__plan.editor.page.elements.some((e) => e.type === "device") && window.__plan.view3d.info().walls === 4), JSON.stringify((await info(pc)).walls)); await shot(pc, "pc-3d-leitung");
await h2.waitForFunction(() => !document.querySelector("#pl-watch").hidden); await shot(h2, "zweites-handy"); await h2.click("#pl-watch-3d"); r.check("zweites Handy (nur ansehen) sieht dasselbe in 3D", await until(h2, () => window.__plan.view3d.info().walls === 4)); await shot(h2, "zweites-handy-3d");
await h.click(".au-sheet >> text=Fertig"); await h.click("#au-along-ok"); await shot(h, "ende"); await h.click("#au-end-plan"); await h.waitForFunction(() => !document.querySelector("#aufmass")); await shot(h, "plan-2d");
const pages = (p) => p.evaluate(() => window.__plan.editor.project.pages.filter((g) => g.survey).map((g) => g.elements.map((e) => e.id).sort().join()));
await h.waitForTimeout(800); const [a, b] = [await pages(h), await pages(pc)]; r.check("am Ende überall ein Blatt mit gleichem Inhalt", a.length === 1 && a[0] === b[0], `${a.length} ${b.length}`);
await h.evaluate(() => window.__plan.editor.undo()); await h.waitForTimeout(200); r.check("ein Rückgängig nimmt das ganze Aufmaß heraus", (await pages(h)).length === 0); await h.evaluate(() => window.__plan.editor.redo()); r.check("und Wiederholen bringt es zurück", (await pages(h)).length === 1);
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
