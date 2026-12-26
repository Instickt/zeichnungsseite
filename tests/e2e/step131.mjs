// Schritt 131: Aufmaß mit der Kamera am nachgestellten Haus (Build mit VITE_AUFMASS_SIM=1): Außengerät, Wandsprung, zwei Durchbrüche, zwei Räume, Plan, 3D, Stückliste.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice, plainCamera } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", plainCamera()] });
skipStartChoice(browser);
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
await ctx.addInitScript(() => (localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.weg") || localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")), localStorage.setItem("bkbcadx.aufmass.tilt", "0")));
const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(e.message));
await p.goto(new URL("planung.html?mobil", BASE).href);
await p.waitForSelector("#pl-camera", { state: "attached" }); await p.waitForTimeout(500);
let n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(200); await p.screenshot({ path: `${SHOT}/131-${String(++n).padStart(2, "0")}-${name}.png` }); } };
/** Kamera hinstellen und ausrichten, danach zwei Bilder abwarten */
const look = (from, at) => p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [from, at]);
const survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey)));
const phase = () => p.evaluate(() => window.__aufmass.phase);
const text = (s) => p.textContent(s);
const near = (a, b, tol = 3) => Math.abs(a - b) <= tol;
const last = async () => { const s = await survey(), x = s.runs.at(-1); return x.legs.at(-1)?.to ?? x.start; };
const at = (q, x, y, z, tol = 4) => near(q.x, x, tol) && near(q.y, y, tol) && near(q.z, z, tol);
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await p.evaluate(() => document.querySelector("#pl-camera").scrollIntoView({ inline: "center" })); await shot("knopf");
await p.click("#pl-camera"); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go"); await p.waitForTimeout(300); await shot("start");
r.check("Startseite: zwei Wege mit bewegtem Bild", (await p.locator(".au-card svg animate").count()) > 4 && /Außengerät/.test(await text("#au-go")));
const go = async (name, id = "#au-main") => { await shot(name); await p.click(id); }, live = async () => { await p.waitForTimeout(600); return text("#au-live"); }, pic = () => p.getAttribute("#au-guide svg", "data-guide");
// 2,6 m vor der Hauswand am Außengerät stehen
const G = [1360, -2600, 1500];
await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "draw");
await look(G, [1360, -1200, 0]); r.check("Start am Außengerät ohne Zielen, Figur zeigt den Weg zur Wand", (await pic()) === "geraet" && (await text("#au-main")) === "Wand" && (await live()) === "≈ 1,40 m", await text("#au-live"));
await look(G, [1360, 0, 0]); r.check("Handy bis zur Wand: 2,60 m", (await live()) === "≈ 2,60 m", await text("#au-live")); await go("bis-zur-wand");
r.check("nach „Wand“ geht es gerade hoch, kein Fenster dazwischen", (await pic()) === "hoch" && !(await p.isVisible("#au-sheet")) && (await text("#au-main")) === "Punkt setzen");
await look(G, [1500, 0, 1200]); r.check("vom selben Platz hochziehen, bleibt senkrecht", (await live()) === "≈ 1,20 m", await text("#au-live"));
await look(G, [1360, 0, 2150]); r.check("bis 2,15 m Höhe ohne näher heranzugehen", (await live()) === "≈ 2,15 m", await text("#au-live")); await shot("hoch");
await p.click("#au-main"); r.check("Punkt an der Wand", at(await last(), 0, 2600, 2150), JSON.stringify(await last()));
await p.click("#au-undo"); r.check("Rückgängig nimmt den Punkt zurück", at(await last(), 0, 2600, 0) && (await pic()) === "hoch");
await p.click("#au-redo"); r.check("Wiederholen setzt ihn wieder", at(await last(), 0, 2600, 2150)); await p.click("#au-undo");
// Die Länge steht ruhig, während die Linie weiterläuft
await live(); const calm = await p.evaluate(async () => { const el = document.querySelector("#au-live"); let n = 0; const o = new MutationObserver(() => n++); o.observe(el, { childList: true, characterData: true, subtree: true }); const v = (x, y, z) => ({ x, y, z }), t = performance.now(); let i = 0; while (performance.now() - t < 1500) { window.__sim.look(v(1360, -2600, 1500), v(1360, 0, 300 + (i++ % 60) * 25)); await new Promise(requestAnimationFrame); } o.disconnect(); return n; });
r.check("Länge ändert sich höchstens zweimal pro Sekunde", calm >= 1 && calm <= 4, String(calm));
await look(G, [1360, 0, 2150]); await p.click("#au-jump"); await shot("abbiegen"); await p.click('[data-jump="rechts"]');
await look(G, [2600, 0, 2150]); r.check("rechts an der Wand entlang", (await pic()) === "rechts" && (await live()) === "≈ 1,24 m", await text("#au-live")); await go("rechts", "#au-hole"); await p.click('[data-way="wand"]');
let s = await survey(); r.check("Durchbruch 1 am Ende der Leitung", s.holes[0]?.n === 1 && at(s.holes[0].p, 1240, 2600, 2150), JSON.stringify(s.holes[0]?.p)); await shot("durchbruch");
// Raum 1: gerade vor die Wand, Kante, dann die Stelle
const A = [2200, 2400, 1500], O = [1360, -2600];
await p.click("#au-extra"); await p.click('[data-thick="24"]'); r.check("Wanddicke antippen füllt das Feld", (await p.inputValue("#au-thick")) === "24"); await p.fill("#au-thick", "30");
await p.click("#au-next-room"); await p.click("#au-undo"); r.check("Zurück führt wieder zum Loch-Fenster, Eingaben bleiben", (await p.isVisible("#au-next-room")) && (await p.inputValue("#au-thick")) === "30"); await p.click("#au-next-room"); await look(A, [2200, 300, 0]); r.check("nächster Raum: erst die Kante", (await pic()) === "fuss" && (await text("#au-main")) === "Wand"); await go("raum1-kante");
await p.click("#au-undo"); r.check("falsche Kante lässt sich zurücknehmen", (await pic()) === "fuss"); await p.click("#au-main");
await look(A, [2600, 300, 2150]); r.check("dann das Loch", (await pic()) === "loch" && (await text("#au-main")) === "Hier ist das Loch" && /Schritt 2 von 2/.test(await text("#au-hint"))); await go("raum1-stelle");
r.check("innen geht es genau hinter dem Durchbruch weiter", at(await last(), 1240, 2900, 2150), JSON.stringify(await last())); r.check("Raum steht oben", (await text(".au-place")) === "Raum 1");
await look(A, [1200, 300, 2150]); r.check("innen gerade weiter: 1,40 m", (await live()) === "≈ 1,40 m", await text("#au-live")); await shot("raum1-leitung"); await p.click("#au-device"); await shot("geraet"); await p.click('[data-device="wandgeraet"]');
s = await survey(); r.check("Wandgerät am Leitungsende", s.devices[1]?.kind === "wandgeraet" && at(s.devices[1].p, 1200 - O[0], 2900, 2150), JSON.stringify(s.devices[1]?.p));
await p.click("#au-continue"); r.check("Leitung fortführen beginnt am Gerät", (await phase()) === "draw");
await look(A, [0, 300, 2150]); await p.click("#au-jump"); const corner = await p.locator(".au-pad-b b").allTextContents(); r.check("Innenecke benannt", corner.includes("Innenecke") && corner.includes("Außenecke"), corner.join("|"));
await p.click('[data-jump="rechts"]'); await look(A, [0, 1800, 2150]); r.check("um die Ecke auf die nächste Wand: 1,50 m", (await live()) === "≈ 1,50 m", await text("#au-live")); await go("ecke");
// Standort wechseln und dort weiter
await look(A, [0, 2400, 2150]); await p.click("#au-move"); await shot("standort"); await p.click("#au-moved"); const B = [2000, 2600, 1500];
await look(B, [0, 2600, 0]); await p.click("#au-main"); await look(B, [0, 2400, 2150]); await p.click("#au-main"); await look(B, [0, 3500, 2150]);
r.check("nach dem Standortwechsel: 1,10 m weiter", (await live()) === "≈ 1,10 m", await text("#au-live")); await p.click("#au-main");
// Maß eintippen: berichtigt und rückt den Rest mit
await p.click("#au-measure"); await p.waitForSelector(".au-list input"); await shot("mass-eintippen"); const before = await survey(), id = `#au-l-${before.runs[0].id}-1`;
await p.evaluate(([q]) => { const i = document.querySelector(q); i.value = "2,30"; i.dispatchEvent(new Event("change", { bubbles: true })); }, [id]);
s = await survey(); r.check("eingetipptes Maß: Durchbruch 1 rückt mit", near(s.holes[0].p.z - before.holes[0].p.z, 150, 5), `${before.holes[0].p.z} → ${s.holes[0].p.z}`);
await p.click("#au-len-close"); await p.click("#au-done"); r.check("was mitläuft, wird am Schluss gefragt", await p.isVisible("#au-along-ok")); await shot("was-laeuft-mit"); await p.click("#au-along-ok"); await shot("fertig");
const sum = await text("#au-sum-len"), want = 2.3 + 0.3 + (2.6 + 1.24 + 1.4 + 1.2 + 1.5 + 0.6 + 1.1) * 2.3 / 2.15; r.check("Zusammenfassung mit richtiger Länge", near(parseFloat(sum.replace("≈ ", "").replace(",", ".")) * 1000, want * 1000, 15), `${sum} (soll ${want.toFixed(2)})`);
await p.click("#au-end-plan"); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(500); await shot("plan-2d");
const plan = await p.evaluate(() => { const e = window.__plan.editor, g = e.page; return { name: g.name, levels: g.levels?.length, pipes: g.elements.filter((x) => x.type === "pipe").map((x) => x.medium ?? x.kind), dev: g.elements.filter((x) => x.type === "device").map((x) => x.label), man: e.project.bom.manual.map((m) => `${m.qty} ${m.text}`), bom: window.__plan.computeBom(e.project).slice(0, 30) }; });
r.check("Plan hat Geräte, Ebenen und Durchbruch", plan.name === "Aufmaß 1" && plan.dev.length === 2 && plan.levels >= 2 && plan.man.some((x) => /^1 Wanddurchbruch/.test(x)), JSON.stringify(plan).slice(0, 500));
await p.evaluate(() => document.querySelector("#pl-3d-open").click()); await p.waitForTimeout(2500); await shot("plan-3d");
const W = await p.evaluate(() => window.__plan.editor.page.elements.filter((x) => x.type === "wall").map((w) => ({ h: w.height, t: Math.round(Math.hypot(w.points[0].x - w.points[3].x, w.points[0].y - w.points[3].y)), holes: w.auto?.holes.length })));
r.check("Wände: Außenwand mit Durchbruch in echter Dicke, dazu die Wand um die Ecke", W.length === 2 && W[0].t === 300 && W[0].holes === 1 && W[1].holes === 0, JSON.stringify(W));
const v3 = await p.evaluate(() => window.__plan.view3d?.info?.() ?? null); if (v3) r.check("3D zeigt die Wände und den Wanddurchgang", v3.walls === 2 && v3.markers.filter((m) => m.kind === "wand").length === 1, JSON.stringify(v3.markers));
if (SHOT && v3) for (const [i, d] of [[0, [-0.6, -1, 0.5]], [1, [0.7, 1, 0.6]]]) { await p.evaluate(([x, y, z]) => window.__plan.view3d.look(x, y, z), d); await p.waitForTimeout(500); await shot(`plan-3d-seite${i}`); }
await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await p.evaluate(() => document.querySelector("#pl-bom-open").click()); await p.waitForTimeout(500); await shot("stueckliste");
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await p.evaluate(() => document.querySelector("#pl-sales-open").click()); await p.waitForTimeout(700); await shot("angebot");
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
r.check("Stückliste zählt den gemessenen Weg", near(plan.bom.find((b) => /saug|doppel/.test(b.key)).qty * 1000, want * 1000, 30), sum);
await p.evaluate(() => window.__plan.editor.undo()); r.check("Rückgängig nimmt das ganze Aufmaß heraus", await p.evaluate(() => window.__plan.editor.page.name !== "Aufmaß 1"));
// Start direkt an der Wand
await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
await p.click('[data-trade="klima"]'); await p.click('[data-from="wand"]'); await shot("start-wand"); await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "start");
await look(G, [1360, 0, 0]); await p.click("#au-main"); await look(G, [1000, 0, 1000]); await go("wand-anfang"); s = await survey();
r.check("Start an der Wand: Punkt sitzt, kein Gerät", near(s.runs[0].start.z, 1000) && s.runs[0].surf.kind === "wand" && !s.devices.length, JSON.stringify(s.runs[0]));
await look(G, [1000, 0, 2400]); r.check("von dort gerade hoch: 1,40 m", (await live()) === "≈ 1,40 m", await text("#au-live")); await p.click("#au-main");
await p.click("#au-guide"); await shot("figur-gross"); r.check("Figur lässt sich vergrößern", (await p.locator("#au-guide").boundingBox()).width > 180);
await p.evaluate(() => window.__sim.lost = true); await p.waitForFunction(() => /Sensor/.test(document.querySelector("#au-main").textContent)); await p.evaluate(() => window.__sim.lost = false);
await p.click("#au-close"); await p.click(".au-sheet .primary"); await p.evaluate(() => document.querySelector("#pl-camera").click()); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-resume"); await p.click("#au-resume");
r.check("angefangenes Aufmaß lässt sich fortsetzen", await p.isVisible("[data-spot]"));
// echte Kamera und Neigungssensor: Höhe des Handys wird verlangt
await ctx.grantPermissions(["camera", "accelerometer", "gyroscope", "magnetometer"]); const q = await ctx.newPage(); q.setDefaultTimeout(8000); q.on("pageerror", (e) => errors.push(e.message));
await q.addInitScript(() => { localStorage.removeItem("aufmass.sim"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); localStorage.removeItem("bkbcadx.aufmass.v1"); });
await q.goto(new URL("planung.html?mobil", BASE).href); await q.waitForTimeout(500);
await q.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await q.click('[data-trade="klima"]'); await q.click("#au-go");
r.check("Höhe des Handys wird verlangt", (await q.isVisible("#au-eye")) && /Bitte eintragen/.test(await q.textContent("#au-mode")));
await q.keyboard.press("Escape").catch(() => {}); await q.evaluate(() => { document.querySelector(".m-pk-cancel")?.click(); document.querySelector("#au-eye").value = "150"; });
await q.click("#au-go"); await q.waitForFunction(() => window.__aufmass.phase === "draw");
const tilt = async (alpha, beta) => { await q.evaluate(([alpha, beta]) => window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha, beta, gamma: 0 })), [alpha, beta]); await q.waitForTimeout(1300); };
await tilt(0, 45); r.check("45° nach unten aus 1,50 m Höhe = 1,50 m ab dem Handy, 1,80 m ab dem Körper", (await q.textContent("#au-live")) === "≈ 1,80 m", await q.textContent("#au-live"));
await q.click("#au-main"); await tilt(0, 135); r.check("45° nach oben = 3,00 m hoch", (await q.textContent("#au-live")) === "≈ 3,00 m", await q.textContent("#au-live"));
if (SHOT) await q.screenshot({ path: `${SHOT}/131-40-sensor.png` });
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
