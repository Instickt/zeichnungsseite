// Browser-Prüfung Schritt 89: Bohrung im Winkel – Fenster links nach dem Setzen, Bezug Kante oder Fläche, Winkel.

import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/w3-89";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = async () => { await page.evaluate(() => window.__app.ws3d.idle()); await page.waitForTimeout(60); await page.evaluate(() => window.__app.ws3d.idle()); };
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const feat = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
const dimsTxt = (sel) => page.$$eval(`${sel} .dimx-txt`, (x) => x.map((e) => e.textContent));
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); };
await page.click("#w3-sk-rect");
await drag(await toSk(0, 0), await toSk(100, 60));
await page.fill("#w3-bar-height", "20"); await page.press("#w3-bar-height", "Enter"); await idle();
const host = await page.evaluate(() => { const r = window.__app.ws3d.viewHost.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
const scr = async (p) => { const s = await page.evaluate((p) => window.__app.ws3d.viewer.toScreen(p), p); return { x: host.x + s.x, y: host.y + s.y }; };
const bb = await page.evaluate(() => window.__app.ws3d.last.props.bbox);
const z1 = bb[1][2], x0 = bb[0][0], y0 = bb[0][1];
let s = await scr([x0 + 50, y0 + 30, z1]);
await page.mouse.click(s.x, s.y); await idle();
await page.click("#w3-fp-hole"); await idle();
await setField("#w3-dim-d", "10");
const vStraight = await page.evaluate(() => window.__app.ws3d.last.props.volume);
R.check("Nach dem Setzen: Fenster „Bohrung im Winkel“ im linken Drittel", await page.isVisible("#w3-tilt") && await page.evaluate(() => { const w = document.querySelector("#w3-tilt").getBoundingClientRect(), v = window.__app.ws3d.viewHost.getBoundingClientRect(); return w.left - v.left < v.width / 3; }));
R.check("Fenster lässt sich größer ziehen (Größe änderbar)", await page.$eval("#w3-tilt", (e) => getComputedStyle(e).resize) === "both");
// verschieben am Kopf
const hb = await page.locator("#w3-tilt .w3-pw-head").boundingBox();
const t0 = await page.locator("#w3-tilt").boundingBox();
await page.mouse.move(hb.x + 40, hb.y + 10); await page.mouse.down(); await page.mouse.move(hb.x + 120, hb.y + 60, { steps: 5 }); await page.mouse.up();
const t1 = await page.locator("#w3-tilt").boundingBox();
R.check("Fenster lässt sich verschieben", Math.abs(t1.x - t0.x - 80) < 3 && Math.abs(t1.y - t0.y - 50) < 3, JSON.stringify([t0, t1]));
await page.check("#w3-tilt-on");
R.check("Haken „Bohrung in Winkel“: Bezug Kante/Fläche und Winkel erscheinen", await page.isVisible("#w3-tilt-edge") && await page.isVisible("#w3-tilt-face") && await page.isVisible("#w3-tilt-angle"));
await page.click("#w3-tilt-edge");
R.check("„Kante“: Aufforderung, eine Kante anzutippen", (await page.textContent("#w3-tilt-ref")).includes("Kante am Teil antippen"));
// vordere obere Kante (läuft in x) antippen
s = await scr([x0 + 75, y0, z1]);
await page.mouse.click(s.x, s.y); await idle(); await page.waitForTimeout(300);
R.check("Kante als Bezug übernommen", (await page.textContent("#w3-tilt-ref")).includes("Kante"), await page.textContent("#w3-tilt-ref"));
await page.fill("#w3-tilt-angle", "60");
await page.click("#w3-tilt-ok"); await idle();
const f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("Gespeichert: Winkel 60° zur Kante (Richtung der Kante in x)", f.tilt && f.tilt.angle === "60" && f.tilt.ref === "edge" && Math.abs(Math.abs(f.tilt.dir[0]) - 1) < 1e-6, JSON.stringify(f.tilt));
const st = await page.evaluate((id) => window.__app.ws3d.statusOf(id), f.id);
const vTilt = await page.evaluate(() => window.__app.ws3d.last.props.volume);
// Achse der Bohrung exakt aus dem CAD-Kern: 60° zur Kante (x), also 30° gegen die Senkrechte
const axis = await page.evaluate(async (id) => {
  const ws = window.__app.ws3d;
  for (const fid of ws.last.featureFaces[id] ?? []) {
    const r = await ws.client.request({ type: "measure", entities: [{ kind: "face", id: fid }] });
    const it = r.items[0];
    if (it && it.role === "axis" && it.dir) return it.dir;
  }
  return null;
}, f.id);
const ang = axis ? (Math.acos(Math.abs(axis[0]) / Math.hypot(...axis)) * 180) / Math.PI : NaN;
R.check("Schräge Bohrung: Achse steht 60° zur Kante (Messung im CAD-Kern)", (st?.ok ?? true) && Math.abs(ang - 60) < 0.01 && vTilt < vStraight, JSON.stringify({ axis, ang, vStraight, vTilt }));
await page.evaluate(() => window.__app.ws3d.viewer.setView("front"));
await page.waitForTimeout(200);
await shot("01-schraege-bohrung");
if (process.env.OUT) {
  await page.click("[data-display=transparent]"); await page.evaluate(() => window.__app.ws3d.viewer.setView("iso")); await page.waitForTimeout(300);
  await shot("02-schraege-bohrung-iso");
  await page.click("[data-display=shaded]");
}
R.check("Maß-Leiste bezieht sich weiter auf eine Kante des Teils, nicht auf die schräge Öffnung", !(await page.$eval("#w3-dim-xref", (e) => e.selectedOptions[0].textContent)).includes("x = 4"), await page.$eval("#w3-dim-xref", (e) => e.selectedOptions[0].textContent));
// unmöglicher Bezug: Fläche parallel (Oberseite)
await page.click("#w3-tilt-face");
s = await scr([x0 + 90, y0 + 50, z1]);
await page.evaluate(() => window.__app.ws3d.viewer.setView("iso"));
await page.waitForTimeout(200);
s = await scr([x0 + 90, y0 + 50, z1]);
await page.mouse.click(s.x, s.y); await idle();
await page.fill("#w3-tilt-angle", "30");
await page.click("#w3-tilt-ok"); await idle();
R.check("Parallele Fläche als Bezug: verständliche Meldung, nichts geändert", (await page.textContent("#w3-tilt-msg").catch(() => "")).includes("parallel") && (await page.evaluate(() => window.__app.ws3d.model.features.at(-1).tilt.ref)) === "edge", await page.textContent("#w3-tilt-msg").catch(() => "-"));
await page.uncheck("#w3-tilt-on"); await idle();
R.check("Haken weg: Bohrung wieder senkrecht", (await page.evaluate(() => window.__app.ws3d.model.features.at(-1).tilt)) === null && Math.abs((await page.evaluate(() => window.__app.ws3d.last.props.volume)) - vStraight) < 1);
await page.click("#w3-tilt-close");
R.check("× schließt das Fenster", !(await page.isVisible("#w3-tilt")));
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
