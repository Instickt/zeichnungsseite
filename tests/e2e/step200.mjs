// Schritt 200: Kamera-Aufmaß, einmal ganz herum gedreht. Der Drehsensor läuft weg (3 % je Drehung), trotzdem bleibt alles an seinem Platz; dazu Punkte mit dem Finger verschieben und Kontrollmaß.
// Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const near = (a, b, t) => Math.abs(a - b) <= t, me = [2100, 1900], eye = 1560, arm = 300, DRIFT = 0.03, real = [4000, 3500, 4000, 3500];
const walls = (x) => x.pts.map((q, i) => { const o = x.pts[(i + 1) % x.pts.length]; return Math.hypot(o.x - q.x, o.y - q.y); }), mm = (a) => a.map(Math.round).join(" ");
async function run(name, viewport, touch, full) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOT ? 2 : 1 }); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); let n = 0, way = 0, yaw = null;
  const shot = async (t) => { if (SHOT) { await p.waitForTimeout(150); await p.screenshot({ path: `${SHOT}/200-${name.replace(/ /g, "-")}-${String(++n).padStart(2, "0")}-${t}.png` }); } };
  const survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), phase = () => p.evaluate(() => window.__aufmass.phase), tap = async (q) => { await p.locator(q).scrollIntoViewIfNeeded(); if (touch) await p.tap(q); else await p.click(q); await p.waitForTimeout(120); };
  /** nach und nach dorthin drehen, wie von Hand; der Sensor meldet dabei jedes Mal etwas zu viel */
  const look = async (x, y, z, wait = 450) => {
    const to = Math.atan2(y - me[1], x - me[0]) * 180 / Math.PI, far = Math.hypot(x - me[0], y - me[1]), turn = yaw === null ? 0 : ((to - yaw) % 360 + 540) % 360 - 180, from = yaw ?? to, N = full ? Math.max(1, Math.ceil(Math.abs(turn) / 16)) : 1;
    for (let i = 1; i <= N; i++) { const a = (from + turn * i / N) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); way += turn / N; await p.evaluate(([a, b, d]) => { window.__sim.drift(d); window.__sim.look(a, b); }, [{ x: me[0] + c * arm, y: me[1] + s * arm, z: eye }, { x: me[0] + c * far, y: me[1] + s * far, z }, full ? way * DRIFT : 0]); await p.waitForTimeout(i === N ? (full ? wait : 150) : 360); }
    yaw = to;
  };
  /** So weit liegt die Seite gerade daneben (Grad) */
  const off = () => p.evaluate((d) => d + window.__sim.turned, way * DRIFT);
  try {
    await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(300); await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
    await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go"); await p.evaluate((a) => { window.__sim.reach = a; window.__sim.guess = 1400; }, arm); await tap("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "room");
    const C = [[0, 300], [4000, 300], [4000, 3800], [0, 3800]]; for (const c of C) { await look(...c, 0); await tap("#au-main"); }
    // Ecke 4 mit Absicht verschieben und mit dem Finger zurückholen
    const P = (await survey()).shapes[0].pts[3], b = await p.locator("#au-cross").boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2], cdp = await ctx.newCDPSession(p);
    const drag = async (dx, dy, shotAt) => { const q = (i) => [at[0] + dx * i / 6, at[1] + dy * i / 6]; if (touch) { const t = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] }); await t("touchStart", q(0)); for (let i = 1; i <= 6; i++) { await t("touchMove", q(i)); await p.waitForTimeout(25); } if (shotAt) await shot(shotAt); await t("touchEnd"); } else { await p.mouse.move(...q(0)); await p.mouse.down(); for (let i = 1; i <= 6; i++) await p.mouse.move(...q(i)); if (shotAt) await shot(shotAt); await p.mouse.up(); } await p.waitForTimeout(450); };
    await drag(60, 30, "ecke-schieben"); let s = await survey(), Q = s.shapes[0].pts[3]; r.check(`${name}: Ecke lässt sich verschieben, ohne dass eine neue entsteht`, s.shapes[0].pts.length === 4 && Math.hypot(Q.x - P.x, Q.y - P.y) > 100, `${mm([P.x, P.y, Q.x, Q.y])}`);
    await tap("#au-undo"); s = await survey(); Q = s.shapes[0].pts[3]; r.check(`${name}: Rückgängig bringt sie zurück`, s.shapes[0].pts.length === 4 && Math.hypot(Q.x - P.x, Q.y - P.y) < 1);
    // weiter zur ersten Ecke: Hier zeigt sich der Fehler der ganzen Runde
    if (full) { await look(0, 300, 0, 300); const raw = await off(); await p.waitForTimeout(2200); const now = await off(); await shot("runde-zu"); r.check(`${name}: nach einer Umdrehung wieder ausgerichtet`, Math.abs(way * DRIFT) > 10 && Math.abs(now) < 1.5, `Sensor ${(way * DRIFT).toFixed(1)}°, vorher ${raw.toFixed(1)}°, jetzt ${now.toFixed(1)}°`); }
    if (await p.isVisible("#au-room-close")) await tap("#au-room-close"); await look(0, 300, 2500); await tap("#au-main"); if ((await phase()) === "sweep") await tap("#au-room-close");
    await p.waitForSelector("#au-true-len"); const i = Number((await p.textContent("#au-sheet h3")).match(/Wand (\d)/)[1]) - 1; await p.fill("#au-true-len", String(real[i] / 1000).replace(".", ",")); await tap("#au-true-ok"); await p.waitForSelector("#au-room-done", { timeout: 20000 });
    s = await survey(); let L = walls(s.shapes[0]); r.check(`${name}: alle Wände stimmen auf 2,5 %`, L.every((l, k) => near(l, real[k], real[k] * 0.025)), mm(L));
    const k = Number((await p.textContent("#au-proof")).match(/Wand (\d)/)[1]) - 1; await p.locator("#au-proof").scrollIntoViewIfNeeded(); await shot("kontrollmass"); await p.fill("#au-proof-len", String(real[k] / 1000).replace(".", ",")); await tap("#au-proof-ok"); await p.locator("#au-proof").scrollIntoViewIfNeeded(); await shot("kontrolle-ergebnis");
    const t = await p.textContent("#au-proof"); L = walls((await survey()).shapes[0]); r.check(`${name}: Kontrollmaß sagt, wie genau es ist`, /stimmt/.test(t) && !/noch nicht/.test(t) && /cm Unterschied/.test(t) && near(L[k], real[k], 2), t);
    // Leitung an der Wand, Endpunkt mit dem Finger tiefer schieben
    await tap("#au-room-next"); await tap("#au-room-line"); await tap("#au-spot-same"); await look(4000, 1800, 900); await tap("#au-main"); await look(4000, 1800, 1700); await tap("#au-main"); await p.waitForTimeout(500); s = await survey(); const l0 = s.runs[0].legs.length, z0 = s.runs[0].legs[0].to.z;
    await drag(0, 60, "punkt-schieben"); s = await survey(); const to = s.runs[0].legs[0].to; r.check(`${name}: Punkt der Leitung rutscht an der Wand mit`, s.runs[0].legs.length === l0 && z0 - to.z > 80 && near(to.x, s.runs[0].start.x, 2) && near(to.y, s.runs[0].start.y, 2), `${Math.round(z0)} → ${Math.round(to.z)}`);
  } catch (e) { r.check(`${name}: Ablauf ohne Abbruch`, false, String(e.message).split("\n")[0]); await shot("fehler"); }
  await ctx.close();
}
const ALL = [["Handy", { width: 412, height: 860 }, true, true], ["kleines Handy", { width: 360, height: 640 }, true], ["quer", { width: 860, height: 412 }, true], ["PC", { width: 1280, height: 800 }, false]].filter((_, i) => !process.env.NUR || process.env.NUR === String(i + 1));
for (const a of ALL) await run(...a); r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
