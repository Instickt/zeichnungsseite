// Browser-Prüfung Schritt 37: 3D-Schritte erscheinen in der 2D-Ansicht und auf der Zeichnung (Ansichten aus dem 3D-Modell)
import { launch, openApp, reporter } from "./helpers.mjs";
import { readFileSync, mkdirSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const overlay = () => page.evaluate(() => { const g = document.querySelector("[data-testid=m3d-overlay] .m3d-visible"); return g ? g.getAttribute("d").length : 0; });
const sheetText = () => page.evaluate(() => document.querySelector("#sheet-preview svg")?.textContent ?? "");

await page.setInputFiles("#file-open", FIX + "grundplatte.zeichnung.json");
R.check("Ohne 3D-Schritte: keine 3D-Kanten in der 2D-Ansicht", (await overlay()) === 0);
await page.click("#tab-3d");
await page.waitForSelector("#w3-create");
await idle();
await page.click("#w3-create");
await idle();
await page.click("[data-add3d=sketch]");
await idle();
await page.click("#w3-sk-add-circle");
await idle();
await setField("#w3-sk0-x", "100");
await setField("#w3-sk0-y", "50");
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
await page.click("#tab-start");
await page.waitForFunction(() => document.querySelector("[data-testid=m3d-overlay]"), null, { timeout: 30000 });
R.check("2D-Ansicht: Bolzen aus dem 3D-Modell wird angezeigt", (await overlay()) > 100);
// Der Bolzen liegt in der Draufsicht an der richtigen Stelle: Kreis um (100|50) mit r = 10
const ok = await page.evaluate(() => {
  const { canvas } = window.__app;
  const d = document.querySelector("[data-testid=m3d-overlay] .m3d-visible").getAttribute("d");
  const pts = [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => canvas.viewport.toWorld({ x: +m[1], y: +m[2] }));
  return pts.some((q) => Math.abs(Math.hypot(q.x - 100, q.y - 50) - 10) < 0.6);
});
R.check("2D-Ansicht: Bolzenkreis liegt bei x 100 / y 50 mit Ø20", ok);
await page.screenshot({ path: "test-results/step37-2d.png" });

// Zeichnung
await page.click("#btn-sheet");
await page.waitForFunction(() => (document.querySelector("#sheet-preview svg")?.textContent ?? "").includes("Ansichten aus dem 3D-Modell"));
let t = await sheetText();
R.check("Zeichnung: Ansichten aus dem 3D-Modell", t.includes("Vorderansicht") && t.includes("Draufsicht") && t.includes("Seitenansicht von links"));
R.check("Zeichnung: Höhe mit Bolzen (45) bemaßt", t.includes("45") && t.includes("200") && t.includes("100"));
R.check("Zeichnung: Schritt mit Maßen gelistet (Kreis Ø20, Höhe 30)", t.includes("Kreis Ø20 bei 100 / 50") && t.includes("Höhe 30"));
R.check("Zeichnung: Auswahl „Ansichten“ sichtbar", await page.isVisible("#sel-views"));
const hidden = await page.evaluate(() => document.querySelectorAll("#sheet-preview svg polyline[stroke-dasharray]").length);
R.check("Zeichnung: verdeckte Kanten gestrichelt vorhanden", hidden > 0, String(hidden));
await page.locator("#sheet-preview").screenshot({ path: "test-results/step37-zeichnung.png" });
// PDF-Export inkl. Wasserzeichen-Prüfung
const btn = page.locator("#export-buttons button", { hasText: "PDF" });
const [dl] = await Promise.all([page.waitForEvent("download"), btn.first().click()]);
await dl.saveAs("test-results/exports/zeichnung3d.pdf");
R.check("PDF-Export der 3D-Zeichnung (Wasserzeichen wird beim Export geprüft)", readFileSync("test-results/exports/zeichnung3d.pdf").subarray(0, 5).toString() === "%PDF-");
// 2D-Ansichten wählen -> Warnhinweis
await page.selectOption("#sel-views", "2d");
await page.waitForTimeout(200);
t = await sheetText();
R.check("Ansichten aus 2D: deutlicher Hinweis, dass 3D-Schritte fehlen", t.includes("NICHT dargestellt"));
await page.selectOption("#sel-views", "3d");
await page.click("#btn-sheet-close");

// Maß ändern: Zeichnung folgt
await page.fill("#meta-thickness", "20");
await page.press("#meta-thickness", "Enter");
await page.click("#btn-sheet");
await page.waitForFunction(() => (document.querySelector("#sheet-preview svg")?.textContent ?? "").includes("50"), null, { timeout: 30000 });
await page.waitForFunction(() => !(document.querySelector("#sheet-preview svg")?.textContent ?? "").includes("werden berechnet"), null, { timeout: 30000 });
t = await sheetText();
R.check("Dicke 15 → 20: Zeichnung zeigt neue Gesamthöhe 50", /(^|[^\d,])50([^\d,]|$)/.test(t));
await page.click("#btn-sheet-close");

// Neu laden: 2D-Ansicht zeigt die 3D-Kanten ohne den 3D-Bereich zu öffnen
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await page.waitForFunction(() => document.querySelector("[data-testid=m3d-overlay]"), null, { timeout: 60000 });
R.check("Nach Neuladen: 3D-Kanten in der 2D-Ansicht (im Hintergrund berechnet)", (await overlay()) > 100 && !(await page.isVisible("#ws3d")));

// Welle: Zapfen an der Stirnseite in der 2D-Ansicht
await page.setInputFiles("#file-open", FIX + "welle.zeichnung.json");
await page.click("#tab-3d");
await page.waitForSelector("#w3-create");
await idle();
await page.click("#w3-create");
await page.click("[data-add3d=sketch]");
await idle();
await page.selectOption("#w3-face", "right");
await idle();
await page.click("#w3-sk-add-circle");
await idle();
await setField("#w3-sk0-x", "0");
await setField("#w3-sk0-y", "0");
await setField("#w3-sk0-d", "10");
await setField("#w3-height", "20");
await page.click("#tab-start");
await page.waitForFunction(() => document.querySelector("[data-testid=m3d-overlay]"), null, { timeout: 30000 });
const shaftOk = await page.evaluate(() => {
  const { canvas } = window.__app;
  const d = document.querySelector("[data-testid=m3d-overlay] .m3d-visible").getAttribute("d");
  const pts = [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => canvas.viewport.toWorld({ x: +m[1], y: +m[2] }));
  return pts.some((q) => Math.abs(q.x - 170) < 0.6 && Math.abs(Math.abs(q.y) - 5) < 0.6);
});
R.check("Welle: Zapfen Ø10 × 20 erscheint in der 2D-Ansicht (Ende bei x 170)", shaftOk);
await page.screenshot({ path: "test-results/step37-welle-2d.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
