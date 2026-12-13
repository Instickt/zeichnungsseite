// Browser-Prüfung Schritt 9: Vorderansicht, Seitenansicht und 3D-Ansicht auf dem Blatt
import { launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });

// 1. Ohne Dicke: keine Seitenansichten, stattdessen Hinweis
await buildPlate(page);
await page.fill("#meta-thickness", ""); await page.press("#meta-thickness", "Tab");
await page.click("#btn-sheet");
let txt = await page.textContent("#sheet-preview");
R.check("Ohne Dicke: Hinweis statt erfundener Seitenansichten", txt.includes("sobald die Dicke eingetragen ist") && !txt.includes("Vorderansicht"));
await page.keyboard.press("Escape");

// 2. Mit Dicke: alle Ansichten
await page.fill("#meta-thickness", "5"); await page.press("#meta-thickness", "Tab");
await page.click("#btn-sheet");
txt = await page.textContent("#sheet-preview");
R.check("Vorschau zeigt Draufsicht, Vorderansicht und Seitenansicht", ["Draufsicht", "Vorderansicht", "Seitenansicht von links"].every((s) => txt.includes(s)));
R.check("Vorschau zeigt 3D-Ansicht mit Hinweis", txt.includes("3D-Ansicht (nur zur Veranschaulichung"));
R.check("Verdeckte Kanten der Bohrungen als Strichlinie", (await page.locator('#sheet-preview line[stroke-dasharray="3 1"]').count()) >= 8);
R.check("Schriftfeld nennt Projektionsmethode 1", txt.includes("Projektionsmethode 1"));
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/ansichten.pdf");
const pdfTxt = execFileSync("pdftotext", ["-layout", "test-results/exports/ansichten.pdf", "-"]).toString();
R.check("PDF enthält die Ansichtsnamen", pdfTxt.includes("Vorderansicht") && pdfTxt.includes("Seitenansicht von links") && pdfTxt.includes("3D-Ansicht"));
R.check("PDF-Export meldet geprüftes Wasserzeichen", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
await page.keyboard.press("Escape");

// 3. Winkelteil mit allen Bohrungsarten (für die Sichtprüfung)
await page.evaluate(() => {
  const id = (s) => s + Math.random().toString(36).slice(2, 7);
  const hole = (x, y, d, extra) => ({ id: id("b"), kind: "hole", origin: "user", center: { x, y }, diameter: d, diameterStatus: "confirmed", positionStatus: "confirmed", depthType: "through", depth: null, counterbore: null, thread: null, ...extra });
  const pts = [{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 140, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 80 }, { x: 0, y: 80 }];
  const p = {
    format: "zeichnungsseite-projekt", version: 1,
    meta: { title: "Winkelplatte", thickness: 12, material: "S235JR", author: "Test", generalTolerance: "" },
    sketch: [],
    shapes: [
      { id: id("k"), kind: "contour", origin: "user", points: pts, closed: true, edgeStatus: pts.map(() => "confirmed") },
      hole(20, 20, 9),
      hole(20, 60, 6.6, { counterbore: { diameter: 11, depth: 6.8 } }),
      hole(100, 20, 6.8, { depthType: "blind", depth: 8, thread: { designation: "M8", depth: 6 } }),
      hole(125, 25, 5, { depthType: "blind", depth: 7 }),
    ],
    sheet: { format: "A4", scale: null }, review: null,
  };
  window.__app.editor.load(p);
});
await page.click("#btn-sheet");
const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl2.saveAs("test-results/exports/winkelplatte.pdf");
execFileSync("pdftoppm", ["-png", "-r", "110", "-singlefile", "test-results/exports/winkelplatte.pdf", "test-results/exports/winkelplatte"]);
R.check("Winkelteil: Export erfolgreich", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join("; "));
await browser.close();
process.exit(R.finish());
