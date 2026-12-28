// Schritt 183: Grundrisswände im Kamerabild ein- und ausblenden, Höhe rastet auf den Ebenen ein, durch die Decke ins nächste Stockwerk. Build mit VITE_AUFMASS_SIM=1.
// Beide Stockwerke haben denselben Grundriss, damit das nachgestellte Haus für beide passt.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
async function open(opts, url) {
  const ctx = await browser.newContext(opts); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan?.live); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); return p;
}
let n = 0; const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/183-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const near = (a, b, tol = 25) => Math.abs(a - b) <= tol, OG = 2800;
const plan = ([x, y, z = 0]) => ({ x: 12000 - y, y: 1000 + x, z }), haus = (p, floor = 0) => [p.y - 1000, 12000 - p.x, (p.z ?? 0) - floor];
const h = await open({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, "planung.html?mobil");
const boxes = [["a", -300, 0, 7800, 300], ["b", -120, 300, 0, 3800], ["c", 4000, 300, 4120, 3800], ["d", 7500, 300, 7620, 3800], ["e", -120, 3800, 7620, 3920]].map(([id, x0, y0, x1, y1]) => ({ id, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => { const q = plan(p); return { x: q.x, y: q.y }; }) }));
const draw = (p) => p.evaluate(([boxes, OG, win]) => window.__plan.editor.commit("Grundriss", (p) => {
  const g = p.pages.find((x) => x.id === p.activePageId), lv = (id, name, height, color) => ({ id, name, height, color, background: null, mmPerPx: null });
  g.levels = [lv("ebene-0", "Erdgeschoss", 0, "#8d6e63"), lv("decke", "Unter der Decke", 2300, "#1e88e5"), lv("og", "Obergeschoss", OG, "#43a047")]; g.activeLevel = "ebene-0";
  for (const b of boxes) for (const [k, level] of [["eg", "ebene-0"], ["og", "og"]]) g.elements.push({ ...b, id: `${k}-${b.id}`, type: "wall", shape: "rect", height: 2500, level });
  g.elements.push({ id: "f", type: "opening", kind: "window", wallId: "eg-a", at: win, angle: 90, width: 1300, height: 1150, sill: 1000, flip: 0, level: "ebene-0" });
}), [boxes, OG, (({ x, y }) => ({ x, y }))(plan([5250, 0]))]);
await draw(h); await h.waitForTimeout(300);
/* Kamera-Knopf auf einem Blatt mit Wänden */
await h.evaluate(() => document.querySelector("#pl-camera").click()); await h.waitForSelector("#au-go"); await shot(h, "start");
r.check("Kamera-Knopf startet gleich im Grundriss, ohne Grundriss geht weiter", /Vor Ort im Grundriss: Erdgeschoss/.test(await h.textContent(".au-root h2")) && await h.isVisible("#au-without"));
await h.tap("#au-without"); await h.waitForSelector(".au-trades, [data-trade]"); r.check("„Ohne Grundriss messen“ führt zum bisherigen Ablauf", !(await h.locator("#au-without").count()));
await h.evaluate(() => document.querySelector(".au-root [aria-label='Schließen']").click()); await h.waitForFunction(() => !document.querySelector("#aufmass, .au-root")); await h.evaluate(() => document.querySelector("#pl-camera").click()); await h.waitForSelector("#au-go"); await h.tap("#au-go"); await h.waitForSelector("#au-pick-map");
const phase = () => h.evaluate(() => window.__aufmass.phase), survey = () => h.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), text = (q) => h.textContent(q);
let me = [2000, 2000, 1500], floor = 0;
const look = async (p) => { await h.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [me, p]); await h.waitForTimeout(80); };
const corners = async () => { for (let i = 0; i < 4 && (await phase()) === "stand"; i++) { const c = await h.evaluate(() => window.__aufmass.stand); await look(haus(c[0], floor)); await h.tap("#au-main"); await h.waitForTimeout(200); } if ((await phase()) === "align") { await h.tap("#au-main"); await h.waitForTimeout(200); } };
const pick = async (x, y) => { const w = plan([x, y]), q = await h.evaluate(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(document.querySelector("#au-pick-map svg").getScreenCTM()); return { x: p.x, y: p.y }; }, [w.x, w.y]); await h.touchscreen.tap(q.x, q.y); await h.waitForTimeout(150); };
await shot(h, "karte"); r.check("Karte zeigt beide Stockwerke zur Auswahl", (await h.locator(".au-storeys button").allTextContents()).join() === "Erdgeschoss,Obergeschoss");
await pick(2100, 2100); await h.tap("#au-pick-ok"); await h.waitForTimeout(300); await corners();
/* Wände im Bild */
await h.tap("#au-first-line"); await look([1000, 300, 400]); await h.tap("#au-main"); await look([3600, 1200, 1300]); await h.waitForTimeout(4300); await shot(h, "waende-an");
const px = () => h.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); const c = document.querySelector(".au-stage canvas"), t = document.createElement("canvas"); t.width = t.height = 40; const g = t.getContext("2d"); g.drawImage(c, c.width * 0.6, c.height * 0.55, 80, 80, 0, 0, 40, 40); const d = g.getImageData(0, 0, 40, 40).data; let b = 0; for (let i = 0; i < d.length; i += 4) b += d[i + 2] - d[i]; return b / 1600; });
const an = await px(); r.check("Knopf „Wände“ ist an", (await h.getAttribute("#au-walls", "aria-pressed")) === "true"); await h.tap("#au-walls"); const aus = await px(); await shot(h, "waende-aus");
r.check("Antippen blendet die Flächen aus und wieder ein", an - aus > 15 && (await h.getAttribute("#au-walls", "aria-pressed")) === "false", `${an.toFixed(0)} → ${aus.toFixed(0)}`); await h.tap("#au-walls");
/* Ebene */
await look([4000, 1600, 2250]); await shot(h, "ebene"); r.check("Höhe rastet auf der Ebene ein und nennt sie", /Unter der Decke/.test(await text(".au-cross-tag"))); await h.tap("#au-main");
let s = await survey(); r.check("Leitung liegt auf Ebene und Wand", s.runs[0].legs.every((l, i) => !i || near(l.to.z, 2300, 1)) && near(haus(s.runs[0].legs.at(-1).to)[0], 3985, 3), JSON.stringify(s.runs[0].legs.map((l) => haus(l.to).map(Math.round))));
/* durch die Decke */
await look([3000, 1600, 2500]); await h.tap("#au-main"); s = await survey(); r.check("Leitung geht an der Wand hoch und an der Decke weiter", s.runs[0].legs.at(-1).surf.kind === "decke" && near(s.runs[0].legs.at(-1).to.z, 2500, 2), JSON.stringify(s.runs[0].legs.at(-1)));
await h.tap("#au-hole"); await h.waitForTimeout(400); if (await h.locator('[data-way="decke"]').count()) await h.tap('[data-way="decke"]'); await h.waitForSelector("#au-next-room"); await shot(h, "loch-decke");
r.check("Deckendicke und Stockwerk darüber kommen aus dem Plan", (await h.inputValue("#au-thick")) === "30" && /Darüber liegt „Obergeschoss“/.test(await text("#au-behind")), `${await h.inputValue("#au-thick")} ${await text("#au-behind")}`);
await h.tap("#au-next-room"); await h.waitForSelector("#au-pick-map"); r.check("Karte steht auf dem Obergeschoss", (await text('.au-storeys [aria-pressed="true"]')) === "Obergeschoss"); await shot(h, "karte-og");
floor = OG; await pick(1900, 1500); me = [1900, 1500, 1500]; await h.tap("#au-pick-ok"); await h.waitForTimeout(300); await corners(); r.check("oben weiter am Loch", (await phase()) === "draw", await phase());
await look([3000, 300, 900]); await h.waitForTimeout(4300); await shot(h, "og-leitung"); await h.tap("#au-main"); s = await survey(); { const e = s.runs[1].legs.at(-1).to, q = haus(e, OG); r.check("oben an der Wand hoch, Höhe über dem Fußboden stimmt", near(q[1], 315, 4) && near(q[2], 900, 5) && s.rooms.at(-1).floor === OG && s.rooms.length === 2, JSON.stringify([q, s.rooms])); }
await h.setViewportSize({ width: 360, height: 640 }); await look([1500, 300, 1200]); await shot(h, "klein");
{ const v = await h.evaluate(() => { const B = [...document.querySelectorAll(".au-ui button")].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== "hidden").map((e) => ({ id: e.id, q: e.getBoundingClientRect() })).filter((x) => x.q.width); const bad = []; B.forEach((a, i) => { if (a.q.right > innerWidth + 1 || a.q.bottom > innerHeight + 1 || a.q.top < 0) bad.push(a.id); B.slice(i + 1).forEach((b) => { if (Math.min(a.q.right, b.q.right) - Math.max(a.q.left, b.q.left) > 1 && Math.min(a.q.bottom, b.q.bottom) - Math.max(a.q.top, b.q.top) > 1) bad.push(`${a.id}/${b.id}`); }); }); const w = document.querySelector("#au-walls").getBoundingClientRect(), t = document.querySelector("#au-hint").getBoundingClientRect(); if (w.bottom > t.top) bad.push(`Text ${t.top} ${w.bottom}`); return bad; }); r.check("kleines Handy: alle Knöpfe im Bild, nichts überdeckt sich", !v.length, v.join()); }
await h.setViewportSize({ width: 412, height: 860 });
await h.tap("#au-done"); await h.waitForTimeout(300); if (await h.isVisible("#au-along-ok")) await h.tap("#au-along-ok"); await h.tap("#au-end-3d"); await h.waitForTimeout(3000); await shot(h, "3d");
const end = await h.evaluate(() => { const g = window.__plan.editor.page; return { stand: g.stand, levels: g.levels.map((l) => [l.name, l.height]), walls: g.elements.filter((e) => e.type === "wall").length, man: window.__plan.editor.project.bom.manual.map((m) => m.text) }; });
r.check("im Plan: Standort oben, Leitung unten auf der vorhandenen Ebene, Wände unverändert", end.stand.z === OG && end.levels.filter(([, z]) => z === 2300).length === 1 && end.walls === 10 && end.man.some((t) => /Decken/.test(t)), JSON.stringify(end));
/* PC: Standort je Stockwerk */
const pc = await open({ viewport: { width: 1280, height: 800 } }, "planung.html?desktop"); await draw(pc); await pc.evaluate(() => window.__plan.editor.commit("Ebene", (p) => { p.pages.find((x) => x.id === p.activePageId).activeLevel = "og"; })); await pc.evaluate(() => window.__plan.fitAll()); await pc.click("#pl-stand");
{ const w = plan([2000, 2000]), q = await pc.evaluate(([x, y]) => { const s = window.__plan.canvas.viewport.toScreen({ x, y }), b = window.__plan.canvas.svg.getBoundingClientRect(); return { x: b.left + s.x, y: b.top + s.y }; }, [w.x, w.y]); await pc.mouse.click(q.x, q.y); }
await shot(pc, "pc-og"); r.check("PC: Standort gehört zum gezeigten Stockwerk", /Obergeschoss/.test(await pc.textContent("#pl-stand-pop h4")) && (await pc.evaluate(() => window.__plan.editor.page.stand.z)) === OG);
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
