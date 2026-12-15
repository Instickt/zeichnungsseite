// Browser-Prüfung Schritt 46: Maße in der 2D-Zeichnung – beim Aufziehen (Rechteck, Bohrung, Kontur),
// am angeklickten Element (Größe + Abstände vom Nullpunkt), Verschieben, Doppelklick ändert Lage bzw. Größe.
import { launch, openApp, reporter, screenOf, project } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const overlayDims = () => page.evaluate(() => [...document.querySelectorAll(".layer-overlay .dimx-txt")].map((t) => t.textContent));
const selDims = () => page.evaluate(() => [...document.querySelectorAll(".layer-content .dims2d .dimx-txt")].map((t) => t.textContent));
const item = async (id) => (await project(page)).shapes.find((s) => s.id === id);
const editDim = async (field, value) => {
  await page.locator(`.layer-content .dimx[data-field=${field}]`).dblclick();
  await page.waitForSelector("#dim-edit");
  await page.fill("#dim-edit", value);
  await page.press("#dim-edit", "Enter");
  await page.waitForTimeout(100);
};
const bbox = (pts) => ({ x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) });

// Rechteck aufziehen
await page.click("[data-tool=rect]");
let a = await screenOf(page, 20, 10), b = await screenOf(page, 80, 50);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 });
let t = await overlayDims();
R.check("Beim Aufziehen: Breite 60 und Höhe 40 an der Zeichnung", t.includes("60 mm") && t.includes("40 mm"), t.join(" | "));
await page.screenshot({ path: "test-results/step46-aufziehen.png" });
await page.mouse.up();
await page.waitForTimeout(100);
const rid = await page.evaluate(() => window.__app.editor.selection);
t = await selDims();
R.check("Abgelegt und gewählt: Breite 60, Höhe 40, Abstände x 20 / y 10", t.includes("≈ 60 mm") && t.includes("≈ 40 mm") && t.includes("20 mm") && t.includes("10 mm") && (await page.locator(".layer-content .dimx.is-edit").count()) === 4, t.join(" | "));

// Verschieben an der Kante mit gedrückter Maustaste
await page.click("[data-tool=select]");
a = await screenOf(page, 50, 10); b = await screenOf(page, 60, 20);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 });
t = await selDims();
R.check("Beim Verschieben zählen die Abstände mit (x 30, y 20)", t.includes("30 mm") && t.includes("20 mm"), t.join(" | "));
await page.mouse.up();
let bb = bbox((await item(rid)).points);
R.check("Verschoben: Rechteck 30…90 × 20…60", bb.x0 === 30 && bb.x1 === 90 && bb.y0 === 20 && bb.y1 === 60, JSON.stringify(bb));
await page.screenshot({ path: "test-results/step46-verschoben.png" });

// Doppelklick auf Maße
await editDim("dx", "5");
bb = bbox((await item(rid)).points);
R.check("Abstand x 30 → 5: Rechteck rutscht (linke Kante bei 5)", bb.x0 === 5 && bb.x1 === 65, JSON.stringify(bb));
await editDim("w", "70");
let it = await item(rid);
bb = bbox(it.points);
R.check("Breite 60 → 70: linke Kante bleibt, rechte bei 75", bb.x0 === 5 && bb.x1 === 75, JSON.stringify(bb));
R.check("Eingegebene Breite gilt als bestätigtes Maß (waagrechte Kanten)", it.edgeStatus.filter((s) => s === "confirmed").length === 2, JSON.stringify(it.edgeStatus));
await editDim("h", "25");
bb = bbox((await item(rid)).points);
R.check("Höhe 40 → 25: untere Kante bleibt bei 20", bb.y0 === 20 && bb.y1 === 45, JSON.stringify(bb));
await page.keyboard.press("Control+z");
await page.waitForTimeout(100);
bb = bbox((await item(rid)).points);
R.check("Rückgängig macht die letzte Maßänderung rückgängig", bb.y1 === 60, JSON.stringify(bb));

// Bohrung: Durchmesser und Mittelpunkt
await page.click("[data-tool=hole]");
a = await screenOf(page, 120, 30); b = await screenOf(page, 130, 30);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 });
t = await overlayDims();
R.check("Bohrung aufziehen: Ø20 an der Zeichnung", t.includes("Ø 20 mm"), t.join(" | "));
await page.mouse.up();
await page.waitForTimeout(100);
const hid = await page.evaluate(() => window.__app.editor.selection);
t = await selDims();
R.check("Bohrung gewählt: Ø20 und Abstände zum Mittelpunkt (120 / 30)", t.includes("≈ Ø 20 mm") && t.includes("120 mm") && t.includes("30 mm"), t.join(" | "));
await editDim("d", "12");
await editDim("dy", "35");
it = await item(hid);
R.check("Bohrung: Ø 12 (bestätigt) und Mitte y 35 per Doppelklick", it.diameter === 12 && it.diameterStatus === "confirmed" && it.center.y === 35 && it.center.x === 120, JSON.stringify(it));

// Kontur: Linienlängen beim Zeichnen
await page.click("[data-tool=contour]");
for (const [x, y] of [[150, 0], [190, 0]]) { const p = await screenOf(page, x, y); await page.mouse.click(p.x, p.y); }
const c = await screenOf(page, 190, 30);
await page.mouse.move(c.x, c.y, { steps: 4 });
t = await overlayDims();
R.check("Kontur: Linienlängen 40 und 30 beim Zeichnen", t.includes("40 mm") && t.includes("30 mm"), t.join(" | "));
await page.keyboard.press("Escape");

// Fixiertes Element: Maß lässt sich nicht ändern
await page.click("[data-tool=select]");
await page.evaluate((id) => { const e = window.__app.editor; e.commit("fix", () => { e.findItem(id).locked = true; }); e.select(id); }, rid);
await page.waitForTimeout(100);
R.check("Fixiertes Rechteck: Maße sichtbar, aber nicht änderbar", (await page.locator(".layer-content .dims2d .dimx").count()) === 4 && (await page.locator(".layer-content .dimx.is-edit").count()) === 0);
R.check("2D-Maße berühren das 3D-CAD nicht", await page.evaluate(() => window.__app.editor.project.model3d == null));

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
