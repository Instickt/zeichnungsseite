// Browser-Prüfung Schritt 10: Fasen und Radien an Konturecken
import { launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await buildPlate(page);
const contourId = await page.evaluate(() => window.__app.editor.project.shapes.find((s) => s.kind === "contour").id);
await page.evaluate((id) => window.__app.editor.select(id), contourId);
R.check("Eckenauswahl im rechten Bereich", (await page.locator("#corner-type-0").count()) === 1 && (await page.locator("#corner-type-3").count()) === 1);
R.check("Ecken auf der Zeichenfläche nummeriert", (await page.locator(".corner-label", { hasText: "E1" }).count()) === 1);

// Ecke 2 (unten rechts) Radius, Ecke 1 (unten links) Fase
await page.selectOption("#corner-type-1", "radius");
R.check("Ohne Maß: Radius als fehlend gemeldet", (await page.textContent("#panel")).includes("Ecke 2: Radius – Maß fehlt"));
await page.fill("#corner-1", "10"); await page.press("#corner-1", "Enter");
await page.selectOption("#corner-type-0", "chamfer");
await page.fill("#corner-0", "5"); await page.press("#corner-0", "Enter");
const corners = await page.evaluate(() => window.__app.editor.project.shapes.find((s) => s.kind === "contour").corners);
R.check("Eingaben im Projekt gespeichert", JSON.stringify(corners) === JSON.stringify([{ type: "chamfer", size: 5 }, { type: "radius", size: 10 }, null, null]), JSON.stringify(corners));
R.check("Beschriftung auf der Zeichenfläche", (await page.locator(".corner-label", { hasText: "R 10" }).count()) === 1 && (await page.locator(".corner-label", { hasText: "Fase 5" }).count()) === 1);

// zu großer Radius wird gemeldet
await page.fill("#corner-1", "60"); await page.press("#corner-1", "Enter");
R.check("Zu großer Radius wird gemeldet", (await page.textContent("#panel")).includes("zu groß für die angrenzenden Kanten"));
await page.click("#btn-undo");
R.check("Rückgängig stellt R10 wieder her", (await page.inputValue("#corner-1")) === "10");

await page.click("#btn-sheet");
const txt = await page.textContent("#sheet-preview");
R.check("Blatt beschriftet Radius und Fase", txt.includes("R10") && txt.includes("5×45°"));
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/ecken.pdf");
R.check("PDF-Export mit geprüftem Wasserzeichen", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
const pdfTxt = execFileSync("pdftotext", ["-layout", "test-results/exports/ecken.pdf", "-"]).toString();
R.check("PDF enthält R10 und 5×45°", pdfTxt.includes("R10") && pdfTxt.includes("5×45°"));
execFileSync("pdftoppm", ["-png", "-r", "110", "-singlefile", "test-results/exports/ecken.pdf", "test-results/exports/ecken"]);

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
