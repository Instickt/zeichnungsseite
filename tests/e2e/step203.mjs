// Schritt 203: echte Kamera-Steuerung mit nachgestelltem Handy (Video 60 ms später, Drehsensor 1,5 % zu viel, anderer Blickwinkel, leichtes Wanken).
// Die gesetzten Ecken müssen beim Zurückdrehen wieder auf den echten Raumecken liegen. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "handy"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); });
const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); let n = 0;
const shot = async (t) => { if (SHOT) await p.screenshot({ path: `${SHOT}/203-${++n}-${t}.png` }); };
const turn = async (c, ms) => { await p.evaluate(([to, ms]) => window.__phone.turn(to, ms), [{ x: c[0], y: c[1], z: c[2] ?? 0 }, ms]); await p.waitForTimeout(900); };
/** So weit liegt der gesetzte Punkt auf dem Bildschirm neben der echten Ecke (Grad), Mittel aus mehreren Bildern */
const off = async (i) => p.evaluate(async ([i, c]) => { let sum = 0; for (let k = 0; k < 6; k++) { await new Promise((ok) => setTimeout(ok, 90)); const q = window.__aufmass.spots[i], w = window.__phone.seen({ x: c[0], y: c[1], z: 0 }); sum += q ? Math.hypot(q.x / 430 - w.x, q.y / 430 - w.y) : 9; } return (Math.atan(sum / 6 * Math.tan(34 * Math.PI / 180)) * 180) / Math.PI; }, [i, C[i]]), deg = (x) => x;
await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(300);
await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go");
await p.evaluate(() => { window.__phone.sway = 30; return window.__phone.turn({ x: 0, y: 300, z: 0 }, 0); }); r.check("vor dem Start steht, wo man steht und wie man sich dreht", /Mitte vom Raum/.test(await p.textContent("#au-how")) && /langsam/.test(await p.textContent("#au-how"))); await p.locator("#au-how").scrollIntoViewIfNeeded(); await shot("anleitung"); await p.tap("#au-go");
await p.waitForFunction(() => window.__aufmass.phase === "room"); await p.waitForTimeout(1500);
const C = [[0, 300], [4000, 300], [4000, 3800], [0, 3800]];
for (const [i, c] of C.entries()) { if (i) await turn(c, 3000); await p.tap("#au-main"); await p.waitForTimeout(150); if (await p.isVisible("#au-right-yes")) await p.tap("#au-right-yes"); }
r.check("vier Ecken gesetzt", (await p.evaluate(() => window.__aufmass.survey.shapes[0].pts.length)) === 4);
const back = []; for (const i of [2, 1, 0]) { await turn(C[i], 2500); back.push(deg(await off(i))); if (i !== 1) await shot(`zurueck-${i + 1}`); }
r.check("beim Zurückdrehen liegen die Punkte wieder auf den Ecken", back.every((d) => d < 1.2), back.map((d) => d.toFixed(2)).join(" ") + " Grad");
await turn(C[3], 3000); await turn(C[2], 2500); await turn(C[1], 2500); await turn(C[0], 2500); await p.waitForTimeout(800); const round = [deg(await off(0))]; await turn(C[1], 2500); round.push(deg(await off(1))); await shot("ganze-runde");
/* Tempo */
const pace = async (c, ms) => { const go = p.evaluate(([to, ms]) => window.__phone.turn(to, ms), [{ x: c[0], y: c[1], z: 0 }, ms]); await p.waitForTimeout(ms * 0.55); const t = await p.getAttribute("#au-pace", "data-pace"), v = await p.isVisible("#au-pace"); await shot(`tempo-${t}`); await go; return v && t; };
r.check("langsam drehen: Tempo passt", (await pace(C[2], 6000)) === "good"); r.check("schnell drehen: zu schnell", (await pace(C[3], 1100)) === "fast"); await p.waitForTimeout(2200); r.check("wer still hält, sieht kein Tempo", !(await p.isVisible("#au-pace")));
r.check("auch nach einer ganzen Runde", round.every((d) => d < 1.2), round.map((d) => d.toFixed(2)).join(" ") + " Grad");
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
