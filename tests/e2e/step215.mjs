// Schritt 215: Zurück in die Kamera an einem gemessenen Raum: Erst zwei Ecken zeigen, dann liegen Wände, Fenster und Türen am echten Platz. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => (SHOT ? p.screenshot({ path: `${SHOT}/215-${n}.png` }) : null), phase = () => p.evaluate(() => window.__aufmass.phase);
await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300);
await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
await p.click('[data-trade="klima"]'); await p.click("#au-go:not([disabled])"); await p.waitForSelector("#wf-l0");
for (const [k, v] of [["wf-l0", "5,55"], ["wf-l1", "5,06"], ["wf-h", "2,50"]]) await p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("change")); }, [k, v]);
await p.click("#wf-go"); await p.click("#wf-plan-go"); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(500);
r.check("nach dem Aufmaß: „Weiter messen“", /Weiter messen/.test(await p.textContent("#pl-survey-more")));
await p.click("#pl-survey-more"); await p.waitForTimeout(500); await shot("start"); await p.click((await p.$("#au-onward")) ? "#au-onward" : "#au-go"); await p.waitForTimeout(500);
const lines = () => p.evaluate(() => [...document.querySelectorAll(".au-root *")].filter((e) => !e.children.length && /Wand \d · /.test(e.textContent) && e.offsetParent && getComputedStyle(e).visibility !== "hidden").length);
await shot("ohne-ecken"); r.check("vor dem Zeigen der Ecken liegt nichts falsch im Bild", (await lines()) === 0, await p.evaluate(() => [...document.querySelectorAll(".au-root *")].filter((e) => !e.children.length && /Wand \d · /.test(e.textContent) && e.offsetParent).map((e) => e.outerHTML + e.parentElement.className).join()));
// Der Mensch steht irgendwo und das Handy kennt seine Richtung nicht: 40 Grad gegen den Plan gedreht
if (await p.isVisible("#au-pick-ok")) {
  const q = await p.evaluate(([x, y]) => { const m = document.querySelector("#au-pick-map svg").getScreenCTM(), d = new DOMPoint(x, -y).matrixTransform(m); return { x: d.x, y: d.y }; }, [2700, 2500]);
  await p.touchscreen.tap(q.x, q.y); await p.waitForTimeout(200); await shot("karte"); await p.click("#au-pick-ok");
} await p.waitForTimeout(300); r.check("zwei Ecken werden verlangt", (await phase()) === "stand" && (await p.evaluate(() => window.__aufmass.stand.length)) === 2, await phase()); await shot("ecken");
const T = [2300, 2160], A = (40 * Math.PI) / 180, EYE = 1450, world = ([x, y, z]) => { const a = x - T[0], b = y - T[1]; return [a * Math.cos(A) - b * Math.sin(A), a * Math.sin(A) + b * Math.cos(A), z]; };
const look = async (q) => { await p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }, [[0, 0, EYE], q]); await p.waitForTimeout(100); };
for (let i = 0; i < 3 && (await phase()) === "stand"; i++) { const c = await p.evaluate(() => { const q = window.__aufmass.stand[0]; return [q.x, q.y, q.z]; }); await look(world(c)); await p.click("#au-main"); await p.waitForTimeout(250); }
const f = await p.evaluate(() => window.__aufmass.frame); r.check("Standort stimmt auf 5 cm", Math.hypot(f.t.x - T[0], f.t.y - T[1]) < 50, JSON.stringify(f));
await p.evaluate(() => [...document.querySelectorAll(".au-sheet button")].find((b) => /Zurück|Schließen/.test(b.textContent))?.click());
// Jede Ecke des Raums liegt da, wo sie in Wirklichkeit ist. Etwas Luft: Das Fadenkreuz rastet hier an Kanten vom nachgestellten Haus ein
for (const c of [[0, 0, 0], [5550, 0, 0], [5550, 5060, 0], [0, 5060, 0]]) { await look(world(c)); const d = await p.evaluate(() => Math.min(...window.__aufmass.spots.filter(Boolean).map((q) => Math.hypot(q.x, q.y)))); r.check(`Ecke ${c.slice(0, 2).join("/")} liegt im Zielkreis`, d < 26, d.toFixed(1)); }
await look(world([5550, 5060, 1200])); await shot("sitzt");
// Unterbrochenes Aufmaß mit Raum: kommt in den Plan und fragt genauso nach zwei Ecken
const open = await p.evaluate(() => JSON.stringify({ ...window.__aufmass.survey, sheet: undefined, on: undefined }));
const q = await ctx.newPage(); q.setDefaultTimeout(9000); q.on("pageerror", (e) => errors.push(e.message)); await p.close(); await q.addInitScript((t) => { if (!sessionStorage.getItem("x")) { sessionStorage.setItem("x", "1"); localStorage.clear(); localStorage.setItem("aufmass.sim", "1"); localStorage.setItem("bkbcadx.aufmass.art", "grob"); localStorage.setItem("bkbcadx.aufmass.v1", t); } }, open);
await q.goto(new URL("planung.html", BASE).href); await q.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await q.waitForTimeout(300);
await q.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await q.click('[data-trade="klima"]'); const n = () => q.evaluate(() => window.__plan.editor.project.pages.filter((g) => g.survey).length), was = await n(); await q.click("#au-resume"); await q.waitForSelector(".au-start h2 >> text=Vor Ort im Grundriss");
r.check("Unterbrochenes Aufmaß: liegt im Plan, erst zwei Ecken zeigen", /zwei Ecken/.test(await q.textContent(".au-start")) && (await n()) === was + 1);
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
