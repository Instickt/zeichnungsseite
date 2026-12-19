// Browser-Prüfung Schritt 78: Bohrung und Tasche wie eine Skizze auf der Fläche setzen – Ansicht dreht auf die Fläche,
// Lage an der angetippten Stelle, Verschieben durch Antippen und Ziehen, Maße zu den Kanten am Teil ändern,
// Senkungen, Gewinde mit Kernloch, Muster aus der Bohrung.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/w3-78";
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
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-rect");
const a = await toSk(0, 0), b = await toSk(100, 60);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
await idle();
await setField("#w3-height", "20");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
const vol = () => page.evaluate(() => window.__app.ws3d.last.props.volume);
const v0 = await vol();
const host = await page.evaluate(() => { const r = window.__app.ws3d.viewHost.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const scr = async (p) => { const s = await page.evaluate((p) => window.__app.ws3d.viewer.toScreen(p), p); return { x: host.x + s.x, y: host.y + s.y }; };
const bb = await page.evaluate(() => window.__app.ws3d.last.props.bbox);
const z1 = bb[1][2], x0 = bb[0][0], y0 = bb[0][1];
// Oberseite bei (30, 20) antippen → „Bohrung“
let s = await scr([x0 + 30, y0 + 20, z1]);
await page.mouse.click(s.x, s.y); await idle();
R.check("Fläche antippen: „Bohrung“ und „Tasche“ an der Maus", await page.isVisible("#w3-fp-hole") && await page.isVisible("#w3-fp-pocket"));
await page.click("#w3-fp-hole"); await idle();
let f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("Bohrung sitzt auf der angetippten Fläche an der angetippten Stelle", f.type === "hole" && f.at?.face === "top" && Math.abs(Number(f.x) - 30) <= 1 && Math.abs(Number(f.y) - 20) <= 1, JSON.stringify(f));
const camDir = await page.evaluate(() => { const v = window.__app.ws3d.viewer; const d = v.controls.target.clone().sub(v.camera.position).normalize(); return d.toArray(); });
R.check("Ansicht dreht senkrecht auf die Fläche", camDir[2] < -0.999, JSON.stringify(camDir));
R.check("Auf dem Teil: Bohrung, Kanten und Setz-Leiste sichtbar", await page.isVisible("#w3-plshape") && await page.isVisible("#w3-plbar") && Number(await page.getAttribute("#w3-plrefs", "data-count")) >= 4);
R.check("Schritt für Schritt: Hinweisbild „Bohrung oder Tasche auf der Fläche setzen“ mit Animation", (await page.textContent("#w3-guide .pl-guide-step.now")).includes("Bohrung oder Tasche") && await page.locator("#w3-guide .pl-guide-step.now svg animate").count() > 0);
await page.evaluate(() => document.querySelector("#w3-guide .pl-guide-step.now svg")?.scrollIntoView());
await page.locator("#w3-guide .pl-guide-step.now").screenshot({ path: `${OUT}/00-hinweisbild.png` });
await setField("#w3-diameter", "8");
let v1 = await vol();
R.check("Durchmesser 8, durch: Volumen passt", Math.abs((v0 - v1) - Math.PI * 16 * 20) < 0.5, String(v0 - v1));
const dims = await page.$$eval("#w3-pldims .dimx-txt", (x) => x.map((e) => e.textContent));
R.check("Maße zu den Kanten stehen am Teil (30 und 20)", dims.includes("30") && dims.includes("20"), JSON.stringify(dims));
await shot("01-bohrung-auf-flaeche");
// woanders auf der Fläche antippen → Bohrung springt dorthin
s = await scr([x0 + 70, y0 + 40, z1]);
await page.mouse.click(s.x, s.y); await idle();
f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("Antippen auf der Fläche setzt die Bohrung um", Math.abs(Number(f.x) - 70) <= 1 && Math.abs(Number(f.y) - 40) <= 1 && await page.isVisible("#w3-plshape"), JSON.stringify([f.x, f.y]));
// Ziehen um 10 mm nach links
const c = await page.evaluate(() => { const r = document.querySelector("#w3-plshape").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
const p10 = await scr([x0 + 60, y0 + 40, z1]);
await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(p10.x, p10.y, { steps: 8 }); await page.mouse.up(); await idle();
f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("Ziehen verschiebt die Bohrung (1-mm-Raster)", Number(f.x) === Number(f.x).toFixed(0) * 1 && Math.abs(Number(f.x) - 60) <= 1 && Math.abs(Number(f.y) - 40) <= 1, JSON.stringify([f.x, f.y]));
// Maß zur Kante antippen und ändern: waagrechtes Maß auf 25
const dimTxt = await page.$$("#w3-pldims .dimx-txt");
let edited = false;
for (const d of dimTxt) {
  const t = await d.textContent();
  if (Number(t?.replace(",", ".")) === 100 - Number(f.x) || Number(t?.replace(",", ".")) === Number(f.x)) {
    await d.dblclick(); await page.waitForTimeout(100);
    const inp = await page.$("#dim-edit");
    if (inp) { await inp.fill("25"); await inp.press("Enter"); await idle(); edited = true; }
    break;
  }
}
f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("Maß am Teil ändern: Abstand zur nächsten Kante = 25", edited && (Math.abs(Number(f.x) - 75) < 1e-6 || Math.abs(Number(f.x) - 25) < 1e-6), JSON.stringify({ edited, x: f.x }));
// Kegelsenkung 90°
await page.selectOption("#w3-sink", "cs"); await idle();
await setField("#w3-csd", "14"); await setField("#w3-csa", "90");
let v2 = await vol();
const cone = (Math.PI * 3 / 3) * (49 + 28 + 16) - Math.PI * 16 * 3;
R.check("Kegelsenkung Ø14 × 90°: Volumen passt", Math.abs((v1 - v2) - cone) < 0.5, String(v1 - v2));
await page.selectOption("#w3-sink", "chamfer"); await idle();
await setField("#w3-hchamfer", "1");
const v3 = await vol();
R.check("Fase 1 mm an der Bohrungskante", Math.abs((v1 - v3) - ((Math.PI / 3) * (25 + 20 + 16) - Math.PI * 16)) < 0.5, String(v1 - v3));
// Gewinde: Kernloch nach ISO
await setField("#w3-thread", "M10");
R.check("Gewinde M10: Kernloch Ø 8,5 eingetragen, Gewindetiefe-Feld da", (await page.inputValue("#w3-diameter")) === "8.5" && await page.isVisible("#w3-threadDepth"));
// Sackloch mit Spitzenwinkel
await page.selectOption("#w3-depthType", "blind"); await idle();
await setField("#w3-depth", "12");
R.check("Sackloch: Tiefe und Spitzenwinkel einstellbar", await page.isVisible("#w3-tipAngle") && await page.evaluate(() => window.__app.ws3d.last.status.every((x) => x.ok)));
await shot("02-bohrung-optionen");
// Muster aus dieser Bohrung
await page.click("#w3-hole-pattern"); await idle();
const hid = await page.evaluate(() => window.__app.ws3d.model.features.at(-1).id);
await page.click("#w3-pw-rect");
await page.fill("#w3-pw-nx", "2"); await page.fill("#w3-pw-dx", "20");
await page.click("#w3-pw-ok"); await idle();
f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("„Diese Bohrung vervielfachen“ legt über den Assistenten ein Muster dieser Bohrung an", f.type === "pattern" && f.source === hid, JSON.stringify(f));
await page.keyboard.press("Escape");
// Tasche auf der Vorderseite
await page.evaluate(() => window.__app.ws3d.viewer.setView("iso"));
await idle();
s = await scr([x0 + 20, y0, 5]);
await page.mouse.click(s.x, s.y); await idle();
await page.click("#w3-fp-pocket"); await idle();
f = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
R.check("Tasche auf der Vorderseite an der angetippten Stelle", f.type === "pocket" && f.at?.face === "front" && Math.abs(Number(f.x) - 20) <= 1 && Math.abs(Number(f.y) - 5) <= 1, JSON.stringify(f));
await setField("#w3-width", "20"); await setField("#w3-length", "8"); await setField("#w3-depth", "6");
R.check("Tasche berechnet", await page.evaluate(() => window.__app.ws3d.last.status.at(-1).ok));
await shot("03-tasche-vorderseite");
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
