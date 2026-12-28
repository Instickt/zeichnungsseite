// Schritt 173: Standort im Grundriss. Büro (PC) setzt den Punkt und holt das Handy in den Raum; dort Kamera ab Standort: Ecken anzielen, Leitung um die Ecke, durch die Wand in den nächsten Raum bis zum geplanten Gerät.
// Build mit VITE_AUFMASS_SIM=1 und VITE_LIVE_URL=http://localhost:8787, Raum-Server auf 8787. Der Plan liegt um 90° gedreht zum nachgestellten Haus.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 2 : 1 };
async function open(opts, url, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); localStorage.setItem("bkbcadx.live.name", n); }, name);
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan?.live); await p.waitForTimeout(300); return p;
}
let n = 0; const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/173-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const until = (p, f, a) => p.waitForFunction(f, a).then(() => true, () => false), near = (a, b, tol = 25) => Math.abs(a - b) <= tol;
// Haus (Maße der Nachstellung) ↔ Plan
const plan = ([x, y, z = 0]) => ({ x: 12000 - y, y: 1000 + x, z }), haus = (p) => [p.y - 1000, 12000 - p.x, p.z ?? 0];
const at = (q, x, y, z, tol) => { const w = plan([x, y, z]); return !!q && near(q.x, w.x, tol) && near(q.y, w.y, tol) && near(q.z, z, tol); };

/* Büro: Grundriss mit zwei Räumen und einem Innengerät im zweiten */
const pc = await open(PC, "planung.html?desktop", "Büro"); await pc.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
const walls = [["a", -300, 0, 7800, 300], ["b", -120, 300, 0, 3800], ["c", 4000, 300, 4120, 3800], ["d", 7500, 300, 7620, 3800], ["e", -120, 3800, 7620, 3920]].map(([id, x0, y0, x1, y1]) => ({ id: `w-${id}`, type: "wall", shape: "rect", height: 2500, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => { const q = plan(p); return { x: q.x, y: q.y }; }) }));
await pc.evaluate(async (walls) => { const e = window.__plan.editor; e.commit("Grundriss", (p) => { const g = p.pages.find((x) => x.id === p.activePageId); g.elements.push(...walls); }); }, walls);
{ const q = plan([5800, 3700]); await pc.evaluate(([x, y]) => { const e = window.__plan.editor; e.commit("Gerät", (p) => { const g = p.pages.find((k) => k.id === p.activePageId); g.elements.push({ id: "wg", type: "device", at: { x, y }, rotation: 0, kind: "wandgeraet", label: "Wandgerät Büro", model: "", width: null, depth: null, mountHeight: 1900, mountReference: "", color: "#2e7d32", note: "" }); }); }, [q.x, q.y]); }
await pc.evaluate(() => { document.querySelector('[data-pcmd="fit"], #pl-fit')?.click(); });
const spot = async (p, x, y) => { const w = plan([x, y]); return p.evaluate(([x, y]) => { const v = window.__plan.canvas.viewport, s = v.toScreen({ x, y }), b = window.__plan.canvas.svg.getBoundingClientRect(); return { x: b.left + s.x, y: b.top + s.y }; }, [w.x, w.y]); };
await pc.click("#pl-stand"); await shot(pc, "befehl"); r.check("Befehl zeigt ein bewegtes Hinweisbild", (await pc.locator("#pl-panel svg animate, #pl-panel svg animateTransform, #pl-panel svg animateMotion").count()) > 0);
// absichtlich gut 30 cm daneben
{ const q = await spot(pc, 2250, 1800); await pc.mouse.click(q.x, q.y); } await pc.waitForSelector("#pl-stand-pop:not([hidden])"); await shot(pc, "standort");
const stand = (p) => p.evaluate(() => window.__plan.editor.page.stand ?? null);
{ const s = await stand(pc); r.check("Standort sitzt im Plan", !!s && at({ ...s, z: 0 }, 2250, 1800, 0, 60), JSON.stringify(s)); }
r.check("am PC: Handy dazuholen statt Kamera", (await pc.isVisible("#pl-stand-share")) && !(await pc.locator("#pl-stand-go").count()));
await pc.evaluate(() => window.__plan.editor.undo()); r.check("Rückgängig nimmt den Standort weg", !(await stand(pc)) && !(await pc.isVisible("#pl-stand-pop"))); await pc.evaluate(() => window.__plan.editor.redo());
{ const q = await spot(pc, 2250, 1800); await pc.mouse.click(q.x, q.y); } r.check("Antippen öffnet das Fenster wieder", await pc.isVisible("#pl-stand-share"));
await pc.click("#pl-stand-share"); await pc.waitForTimeout(500); await shot(pc, "raum");
await pc.click("#live-create"); await pc.waitForSelector("#live-link-edit"); const link = await pc.inputValue("#live-link-edit"); await shot(pc, "link"); await pc.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
{ const q = await spot(pc, 2250, 1800); await pc.mouse.click(q.x, q.y); } r.check("im Raum: Hinweis auf das Handy, kein zweiter Raum", (await pc.isVisible("#pl-stand-pop")) && !(await pc.locator("#pl-stand-share").count())); await shot(pc, "im-raum"); await pc.click("#pl-stand-close");

/* Handy kommt dazu */
const u = new URL(link), h = await open(M, `planung.html${u.search}${u.hash}`, "Monteur"); await h.waitForSelector("#live-join[open]"); await h.click("#live-join-go");
r.check("Standort kommt beim Handy an", await until(h, () => !!window.__plan.editor.page.stand)); await h.waitForTimeout(600); await h.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await shot(h, "handy-plan");
r.check("Knopf „Kamera ab Standort“", /Kamera ab Standort/.test(await h.textContent("#pl-survey-more")) && (await h.isVisible("#pl-survey-more")));
{ const q = await spot(h, 2250, 1800); await h.touchscreen.tap(q.x, q.y); } await h.waitForTimeout(500); r.check("Punkt antippen: „Kameramodus starten“", await h.isVisible("#pl-stand-go")); await shot(h, "handy-punkt");
await h.tap("#pl-stand-go"); await h.waitForSelector("#au-go"); await shot(h, "start");
const phase = () => h.evaluate(() => window.__aufmass.phase), survey = () => h.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), text = (q) => h.textContent(q);
let me = [2000, 2000, 1500];
const look = async (p) => { await h.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [me, p]); await h.waitForTimeout(80); };
const corners = async (name) => { for (let i = 0; i < 4 && (await phase()) === "stand"; i++) { const c = await h.evaluate(() => window.__aufmass.stand); await look(haus(c[0])); if (!i) await shot(h, name); await h.tap("#au-main"); await h.waitForTimeout(200); } if ((await phase()) === "align") { await h.tap("#au-main"); await h.waitForTimeout(200); } };
await h.tap("#au-go"); await h.waitForFunction(() => window.__aufmass?.phase === "stand"); await corners("ecke");
r.check("zwei Ecken: Standort berichtigt sich von selbst", await h.evaluate(([x, y]) => { const t = window.__aufmass.frame.t; return Math.hypot(t.x - x, t.y - y) < 30; }, [plan(me).x, plan(me).y]), JSON.stringify(await h.evaluate(() => window.__aufmass.frame)));
await shot(h, "womit"); await h.tap("#au-first-line"); await look([1000, 300, 400]); await shot(h, "anfang"); await h.tap("#au-main");
let s = await survey(); r.check("Leitung beginnt an der Wand", at(s.runs[0].start, 1000, 300, 400), JSON.stringify([s.runs[0].start, haus(s.runs[0].start)]));
await look([4000, 1600, 2200]); await shot(h, "um-die-ecke"); r.check("Handy sagt, dass es um die Ecke geht", /um die Ecke/.test(await text("#au-hint")), await text("#au-hint")); await h.tap("#au-main");
s = await survey(); r.check("drei Stücke: hoch, zur Ecke, weiter", s.runs[0].legs.length === 3 && at(s.runs[0].legs[1].to, 4000, 300, 2200) && at(s.runs[0].legs[2].to, 4000, 1600, 2200), JSON.stringify(s.runs[0].legs.map((l) => haus(l.to).map(Math.round))));
r.check("Büro sieht die Leitung sofort im Grundriss", await until(pc, () => window.__plan.editor.page.elements.some((e) => e.type === "pipe"))); await shot(pc, "pc-live");
await h.tap("#au-hole"); await h.waitForTimeout(300); if (await h.locator('[data-way="wand"]').count()) await h.tap('[data-way="wand"]'); await h.waitForSelector("#au-next-room"); await shot(h, "loch");
r.check("Wanddicke und nächster Raum aus dem Plan", (await h.inputValue("#au-thick")) === "12" && /nächste Raum/.test(await text("#au-behind")), `${await h.inputValue("#au-thick")} ${await text("#au-behind")}`);
await h.tap("#au-next-room"); await h.waitForSelector("#au-pick-map"); await shot(h, "andere-seite"); me = [4900, 1700, 1500]; await look([4120, 1600, 1500]); await h.tap("#au-pick-ok"); await h.waitForTimeout(300); r.check("andere Seite: eine Ecke genügt", (await h.evaluate(() => window.__aufmass.stand?.length)) === 1, `${await phase()}`); await corners("ecke-raum2");
r.check("weiter hinter dem Loch", (await phase()) === "draw"); await look([5800, 3800, 1900]); await shot(h, "raum2"); await h.tap("#au-device"); await h.waitForTimeout(300); await shot(h, "geraet"); r.check("geplantes Gerät wird vorgeschlagen", await h.isVisible("#au-mark")); await h.tap("#au-mark"); await shot(h, "angeschlossen"); await h.tap("#au-mark-done"); await h.waitForTimeout(400); await h.tap("#au-along-ok"); await shot(h, "fertig");
s = await survey(); r.check("zweiter Raum: Leitung endet beim Gerät", s.runs.length === 2 && at(s.runs[1].legs[0].to, 4120, 1600, 2200) && near(s.runs[1].legs.at(-1).to.z, 1900) && s.runs[1].end?.kind === "plan", JSON.stringify(s.runs[1]).slice(0, 700));
await h.tap("#au-end-plan"); await h.waitForFunction(() => !document.querySelector("#aufmass")); await h.waitForTimeout(900); await shot(h, "handy-ergebnis"); await shot(pc, "pc-ergebnis");
const flat = (p) => p.evaluate(() => JSON.stringify(window.__plan.editor.page.elements.map((e) => [e.id, e.points]).sort()));
r.check("Handy und Büro haben denselben Stand", (await flat(h)) === (await flat(pc)));
const end = await pc.evaluate(() => { const g = window.__plan.editor.page; return { sheets: window.__plan.editor.project.pages.length, walls: g.elements.filter((e) => e.type === "wall").length, pipes: g.elements.filter((e) => e.type === "pipe").map((e) => [e.id, e.level, e.points.length]), levels: g.levels?.map((l) => l.height), man: window.__plan.editor.project.bom.manual.map((m) => m.text) }; });
r.check("gleiches Blatt, Wände unverändert, Durchbruch gezählt", end.sheets === 1 && end.walls === 5 && end.pipes.length > 2 && end.man.some((t) => /durchbruch/i.test(t)), JSON.stringify(end));
await pc.evaluate(() => document.querySelector("#pl-3d-open").click()); await pc.waitForTimeout(2500); { const v = await pc.evaluate(() => window.__plan.view3d.info()); r.check("3D: genau ein Wanddurchgang, auch mit Begleitleitung", v.markers.filter((m) => m.kind === "wand").length === 1, String(v.markers.length)); } await shot(pc, "pc-3d"); await pc.keyboard.press("Escape");
r.check("von hier geht es zurück in die Kamera, keine zweite Maß-Leiste", /Zurück zur Kamera/.test(await text("#pl-survey-more")) && !(await h.isVisible("#pl-survey-edit-btn")));
// zurück, Standort auf der Karte ändern (kleines Handy), wieder heraus
await h.tap("#pl-survey-more"); await h.waitForTimeout(400); r.check("zurück in der Kamera, Leitungen noch da", (await survey()).runs.length === 2); await h.setViewportSize({ width: 360, height: 640 }); await h.waitForTimeout(300); await h.locator(".au-sheet button", { hasText: "Standort wechseln" }).tap(); await h.waitForSelector("#au-pick-map"); await shot(h, "karte-klein");
{ const q = await h.evaluate(([x, y]) => { const m = document.querySelector("#au-pick-map svg").getScreenCTM(), p = new DOMPoint(x, -y).matrixTransform(m), b = document.querySelector("#au-pick-map svg").getBoundingClientRect(); return { x: p.x, y: p.y, in: p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom }; }, [plan([4060, 2500]).x, plan([4060, 2500]).y]); await h.touchscreen.tap(q.x, q.y); r.check("Karte: in der Wand kann man nicht stehen", /Wand/.test(await text("#au-pick-info")), JSON.stringify(q)); }
me = [4700, 2000, 1500]; await h.tap("#au-pick-ok"); await h.waitForTimeout(300); await h.tap("#au-swap"); await h.waitForTimeout(200); r.check("„Andere Ecken“ verlangt zwei", (await h.evaluate(() => window.__aufmass.stand.length)) === 2);
await look([4500, 1200, 0]); await h.tap("#au-main"); await look([4600, 1300, 0]); await h.tap("#au-main"); await h.waitForTimeout(200); await shot(h, "passt-nicht"); r.check("falsche Stellen werden abgelehnt", (await phase()) === "stand" && /passt nicht zum Plan/.test(await text(".au-ui, .au-root")));
{ const v = await h.evaluate(() => { const m = document.querySelector(".au-map").getBoundingClientRect(); return { b: m.bottom, mid: innerHeight / 2, out: [...document.querySelectorAll(".au-ui button")].filter((e) => e.offsetParent && e.getBoundingClientRect().width).some((e) => { const q = e.getBoundingClientRect(); return q.right > innerWidth + 1 || q.bottom > innerHeight + 1; }) }; }); r.check("kleines Handy: Karte verdeckt den Zielkreis nicht, alles im Bild", v.b < v.mid - 15 && !v.out, JSON.stringify(v)); }
await corners("ecke-klein"); r.check("danach sitzt der Standort wieder", await h.evaluate(([x, y]) => { const t = window.__aufmass.frame.t; return Math.hypot(t.x - x, t.y - y) < 30; }, [plan(me).x, plan(me).y]));
await h.setViewportSize({ width: 412, height: 860 }); await h.locator(".au-sheet button", { hasText: "Fertig" }).first().tap(); await h.waitForTimeout(400); if (await h.isVisible("#au-along-ok")) await h.tap("#au-along-ok"); await h.tap("#au-end-plan"); await h.waitForFunction(() => !document.querySelector("#aufmass") || document.querySelector("#aufmass").hidden || !document.querySelector("#aufmass").offsetParent); await h.waitForTimeout(600);
r.check("Standort im Plan ist nachgezogen, auch im Büro", await until(pc, ([x, y]) => { const q = window.__plan.editor.page.stand; return q && Math.hypot(q.x - x, q.y - y) < 40; }, [plan(me).x, plan(me).y]));
await h.evaluate(() => { window.__plan.editor.undo(); window.__plan.editor.undo(); }); await h.waitForTimeout(500); r.check("zweimal gemessen, zweimal Rückgängig: nimmt das Aufmaß heraus, Wände bleiben", await h.evaluate(() => { const g = window.__plan.editor.page; return !g.survey && !g.elements.some((e) => e.type === "pipe") && g.elements.filter((e) => e.type === "wall").length === 5; }));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
