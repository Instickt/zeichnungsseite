// Schritt 198: Kamera-Aufmaß ohne Grundriss, Möbel vor den Wänden: Raum oben an der Decke zeichnen, sehen, welche Wand gemeint ist, weiter zu Außengerät und Leitung. Großes und kleines Handy.
// Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let p, n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/198-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const phase = () => p.evaluate(() => window.__aufmass.phase), survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), near = (a, b, t) => Math.abs(a - b) <= t;
let me = [2100, 1900], eye = 1560, arm = 300;
const look = async (x, y, z) => { await p.evaluate(async ([x, y, z, bx, by, e, arm]) => { const l = Math.hypot(x - bx, y - by), k = arm / l; window.__sim.look({ x: bx + (x - bx) * k, y: by + (y - by) * k, z: e }, { x, y, z }); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [x, y, z, ...me, eye, arm]); await p.waitForTimeout(260); };
const tap = async (q) => { await p.locator(q).scrollIntoViewIfNeeded(); await p.tap(q); await p.waitForTimeout(150); };
const wrongPhone = () => p.evaluate((arm) => { window.__sim.reach = arm; window.__sim.guess = 1400; window.__sim.bias(1); }, arm);
async function open(viewport, url) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); });
  p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
}
/* Ohne Grundriss: Raum oben zeichnen */
for (const [view, tag] of [[{ width: 412, height: 860 }, ""], [{ width: 360, height: 640 }, "klein-"]].filter(([, t]) => !process.env.NUR || (process.env.NUR === "klein") === !!t)) {
  me = [2100, 1900]; await open(view, "planung.html"); await p.evaluate(() => document.querySelector("#pl-camera").click()); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go"); await wrongPhone(); await tap("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "room");
  await look(0, 300, 0); await shot(`${tag}ecke-unten`); await look(2000, 3800, 1600); await shot(`${tag}auswahl`); { const b = await p.locator("#au-up").boundingBox(); r.check(`${tag}Auswahl „Oben an der Decke“ ist da, mindestens 44 px`, !!b && b.height >= 44 && b.y + b.height <= view.height, JSON.stringify(b)); }
  await tap("#au-up"); for (const [x, y] of [[0, 300], [4000, 300], [4000, 3800], [0, 3800]]) { await look(x, y, 2500); if (x && y > 400) await shot(`${tag}ecke-oben`); await tap("#au-main"); }
  r.check(`${tag}Auswahl ist nach der ersten Ecke weg`, !(await p.isVisible("#au-updown"))); await tap("#au-room-close"); await look(3000, 300, 0); await shot(`${tag}runter`); await tap("#au-main"); r.check(`${tag}danach umdrehen`, (await phase()) === "sweep", await phase());
  for (let a = 0; a < 400 && (await phase()) === "sweep"; a += 14) { const t = (a * Math.PI) / 180; await look(me[0] + Math.cos(t) * 2000, me[1] + Math.sin(t) * 2000, 1500); }
  await p.waitForSelector("#au-true-len"); const i = Number((await p.textContent("#au-sheet h3")).match(/Wand (\d)/)[1]) - 1, W = [[2000, 300], [4000, 2000], [2000, 3800], [0, 2000]], real = [4000, 3500, 4000, 3500];
  await look(...W[(i + 1) % 4], 1300); r.check(`${tag}sagt, zu welcher Wand man sich drehen soll`, new RegExp(`Wand ${((i + 1) % 4) + 1}\\. Dreh dich zu Wand ${i + 1}`).test(await p.textContent("#au-see")), await p.textContent("#au-see")); await shot(`${tag}andere-wand`);
  await look(...W[i], 1300); r.check(`${tag}und bestätigt die richtige`, /Das ist sie/.test(await p.textContent("#au-see")), await p.textContent("#au-see")); await shot(`${tag}richtige-wand`);
  await p.fill("#au-true-len", String(real[i] / 1000).replace(".", ",")); await tap("#au-true-ok"); await p.waitForSelector("#au-room-next", { timeout: 30000 });
  const x = (await survey()).shapes[0], L = x.pts.map((q, k) => { const o = x.pts[(k + 1) % 4]; return Math.hypot(o.x - q.x, o.y - q.y); }); r.check(`${tag}oben gezeichnet: Wände auf 2 %, Raumhöhe auf 5 %`, L.every((l, k) => near(l, real[k], real[k] * 0.02)) && near(x.height, 2500, 125), `${L.map(Math.round)} h ${Math.round(x.height)}`);
  await shot(`${tag}pruefen`); await p.locator("#au-wall-2").focus(); await p.waitForTimeout(200); r.check(`${tag}Feld angetippt: Wand ist im Bild markiert`, (await p.getAttribute("#au-sheet .m-num.hot", "data-w")) === "2"); await shot(`${tag}feld`);
  { const b = await p.locator("#au-room-next").boundingBox(), v = await p.evaluate(() => { const b = document.querySelector("#au-room-next").getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!e?.closest("#au-room-next"); }); r.check(`${tag}„Weiter“ ist ohne Wischen zu sehen`, !!b && v && b.y + b.height <= view.height, JSON.stringify(b)); }
  await tap("#au-room-next"); await shot(`${tag}womit`); await tap("#au-next-device"); await p.waitForTimeout(200); if (await p.isVisible("#au-spot-same")) { await shot(`${tag}wo`); await tap("#au-spot-same"); }
  await look(4000, 1500, 1400); await shot(`${tag}aussengeraet`); await tap("#au-main"); { const s = await survey(); r.check(`${tag}Außengerät sitzt an der Wand, Leitung geht los`, s.devices.length === 1 && (await phase()) === "draw", `${s.devices.length} ${await phase()}`); } await look(4000, 2300, 2200); await shot(`${tag}leitung`); await tap("#au-main"); r.check(`${tag}erste Strecke`, (await survey()).runs[0].legs.length === 1); await p.context().close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
