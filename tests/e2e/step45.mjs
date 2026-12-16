// Browser-Prüfung Schritt 45: Maße in der 3D-Skizze – beim Aufziehen, am angeklickten Element (Größe +
// Abstände vom Nullpunkt), Verschieben mit der Maus, Doppelklick auf ein Maß ändert Lage bzw. Größe.
import { launch, openApp, reporter } from "./helpers.mjs";
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const scr = (sel, u, v) => page.evaluate(([sel, u, v]) => { const s = (sel === "#w3-sksvg" && document.querySelector("#w3-skg")) || document.querySelector(sel); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [sel, u, v]);
const shapes = () => page.evaluate(() => { const m = window.__app.ws3d.preview ?? window.__app.editor.project.model3d; const f = m.features.find((x) => x.id === window.__app.ws3d.selected) ?? m.features[0]; return JSON.parse(JSON.stringify(f.shapes)); });
const dimsText = (sel) => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .dimx-txt`)].map((t) => t.textContent), sel);
const editDim = async (sel, field, value) => {
  // Abstände stehen jetzt ab dem gewählten Bezug (Nullpunkt oder Kante, Maß-Leiste oben)
  field = { dx: "rx", dy: "ry" }[field] ?? field;
  await page.locator(`${sel} .dimx[data-field=${field}]`).dblclick();
  await page.waitForSelector("#dim-edit");
  await page.fill("#dim-edit", value);
  await page.press("#dim-edit", "Enter");
  await idle();
};
const num = (s) => Number(String(s).replace(",", "."));

// ---------- Skizze auf dem Bauteil ----------
await page.setInputFiles("#file-open", FIX + "grundplatte-3d.zeichnung.json");
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await idle();
await page.click("[data-add3d=sketch]");
await idle();
let a = await scr("#w3-skg", 20, 20), b = await scr("#w3-skg", 60, 40);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 });
let t = await dimsText("#w3-skdims");
R.check("Beim Aufziehen: Breite 40 und Höhe 20 direkt am Teil", t.includes("40") && t.includes("20"), t.join(" | "));
await page.screenshot({ path: "test-results/step45-aufziehen.png" });
await page.mouse.up();
await idle();
let s = await shapes();
R.check("Rechteck übernommen (Mitte 40/30, 40 × 20)", s.length === 1 && num(s[0].x) === 40 && num(s[0].y) === 30 && num(s[0].w) === 40 && num(s[0].h) === 20, JSON.stringify(s[0]));
t = await dimsText("#w3-skdims");
R.check("Nach dem Ablegen: Maße + Abstände vom Nullpunkt (x 20, y 20) am Teil", (await page.locator("#w3-skdims .dimx.is-edit").count()) === 4 && t.filter((x) => x === "20").length >= 3, t.join(" | "));

// Verschieben mit gedrückter Maustaste
a = await scr("#w3-skg", 40, 30); b = await scr("#w3-skg", 50, 35);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 });
t = await dimsText("#w3-skdims");
R.check("Beim Verschieben zählen die Abstände mit (x 30, y 25)", t.includes("30") && t.includes("25"), t.join(" | "));
await page.mouse.up();
await idle();
s = await shapes();
R.check("Verschoben: Mitte 50/35, Größe unverändert", num(s[0].x) === 50 && num(s[0].y) === 35 && num(s[0].w) === 40, JSON.stringify(s[0]));
R.check("Beim Verschieben dreht sich das Teil nicht", await page.evaluate(() => window.__app.ws3d.viewer.controls.enableRotate === false));
await page.screenshot({ path: "test-results/step45-verschoben.png" });

// Doppelklick auf Maße
await editDim("#w3-skdims", "dx", "7");
s = await shapes();
R.check("Abstand x 30 → 7: Rechteck rutscht (linke Kante bei 7)", num(s[0].x) - num(s[0].w) / 2 === 7, JSON.stringify(s[0]));
await editDim("#w3-skdims", "w", "50");
s = await shapes();
R.check("Breite 40 → 50: breiter, linke Kante bleibt bei 7", num(s[0].w) === 50 && num(s[0].x) - 25 === 7, JSON.stringify(s[0]));
await page.selectOption("#w3-dim-yref", "0"); await idle(); // Bezug unten (Nullpunkt) statt nächster Kante
await editDim("#w3-skdims", "dy", "12,5");
await editDim("#w3-skdims", "h", "15");
s = await shapes();
R.check("Abstand y 12,5 und Höhe 15: untere Kante bei 12,5", num(s[0].h) === 15 && Math.abs(num(s[0].y) - 7.5 - 12.5) < 1e-9, JSON.stringify(s[0]));
await page.locator("#w3-skdims .dimx[data-field=w]").dblclick();
await page.fill("#dim-edit", "0");
await page.press("#dim-edit", "Enter");
s = await shapes();
R.check("Unsinniger Wert (Breite 0): abgelehnt, nichts geändert", num(s[0].w) === 50);

// Kreis: Durchmesser und Mittelpunkt
await page.click("#w3-sk-circle");
a = await scr("#w3-skg", 120, 50); b = await scr("#w3-skg", 130, 50);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 });
t = await dimsText("#w3-skdims");
R.check("Kreis aufziehen: Ø20 am Teil", t.includes("Ø20"), t.join(" | "));
await page.mouse.up();
await idle();
t = await dimsText("#w3-skdims");
R.check("Kreis abgelegt: Ø20 und Abstände zum Mittelpunkt (zur nächsten Kante 80 / 50)", t.includes("Ø20") && t.includes("80") && t.includes("50"), t.join(" | "));
await editDim("#w3-skdims", "d", "16");
await page.selectOption("#w3-dim-xref", "0"); await idle(); // Bezug: linke Kante / Nullpunkt
await editDim("#w3-skdims", "dx", "100");
s = await shapes();
R.check("Kreis: Ø 16 und Mittelpunkt x 100 per Doppelklick", num(s[1].d) === 16 && num(s[1].x) === 100 && num(s[1].y) === 50, JSON.stringify(s[1]));
// Anklicken wechselt die Markierung
a = await scr("#w3-skg", 30, 20);
await page.mouse.click(a.x, a.y);
t = await dimsText("#w3-skdims");
R.check("Rechteck wieder angeklickt: seine Maße (50, 15) erscheinen", t.includes("50") && t.includes("15"), t.join(" | "));
a = await scr("#w3-skg", 180, 90);
await page.mouse.click(a.x, a.y);
R.check("Klick ins Leere: keine Maße mehr", (await page.locator("#w3-skdims .dimx").count()) === 0);

// Kontur: Länge jeder Linie beim Zeichnen
await page.click("#w3-sk-poly");
for (const [u, v] of [[150, 10], [180, 10]]) { const p = await scr("#w3-skg", u, v); await page.mouse.click(p.x, p.y); }
const c = await scr("#w3-skg", 180, 50);
await page.mouse.move(c.x, c.y, { steps: 4 });
t = await dimsText("#w3-skdims");
R.check("Kontur: Linienlängen 30 und 40 beim Zeichnen", t.includes("30") && t.includes("40"), t.join(" | "));
await page.click("#w3-poly-cancel");

// ---------- Grundskizze (rechts) ----------
await page.click("#w3-sk-done");
await page.click("#btn-3d-new");
await page.waitForSelector("#w3-create");
await idle();
a = await scr("#w3-sksvg", 10, 10); b = await scr("#w3-sksvg", 50, 40);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
await idle();
await page.waitForFunction(() => document.querySelectorAll("#w3-skdims .dimx").length > 0);
t = await dimsText("#w3-skdims");
R.check("Grundskizze: Maße 40 × 30 und Abstände 10 / 10 am Rechteck", t.includes("40") && t.includes("30") && t.filter((x) => x === "10").length === 2, t.join(" | "));
await editDim("#w3-skdims", "h", "33");
s = await shapes();
R.check("Grundskizze: Höhe per Doppelklick 30 → 33", num(s[0].h) === 33, JSON.stringify(s[0]));
await page.locator("#w3-props").screenshot({ path: "test-results/step45-grundskizze.png" });

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
