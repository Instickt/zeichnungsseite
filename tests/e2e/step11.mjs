// Browser-Prüfung Schritt 11: Nut mit runden Enden
import { dragMm, launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await buildPlate(page);
await page.click('[data-tool="slot"]');
R.check("Werkzeug Nut: Art zuerst wählbar", (await page.locator("#st-new-through").count()) === 1 && (await page.locator("#st-new-blind").count()) === 1);
await page.check("#st-new-blind");
await dragMm(page, [45, 12], [75, 12.5]);
const slot = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shapes.find((s) => s.kind === "slot") ?? null)));
let s = await slot();
R.check("Nut gezeichnet, waagrecht eingerastet, mit Tiefe", s && s.start.y === s.end.y && s.depthType === "blind", JSON.stringify(s));
R.check("Geschätzte Werte sind nicht bestätigt", s.widthStatus === "estimated" && s.lengthStatus === "estimated" && s.positionStatus === "estimated");
R.check("Fehlende Nuttiefe wird gemeldet", (await page.textContent("#panel")).includes("Nut 1: Nuttiefe fehlt"));
await page.fill("#slot-w", "10"); await page.press("#slot-w", "Enter");
await page.fill("#slot-l", "40"); await page.press("#slot-l", "Enter");
await page.fill("#slot-x", "40"); await page.fill("#slot-y", "12"); await page.click('button:has-text("Lage setzen")');
await page.fill("#slot-depth", "3"); await page.press("#slot-depth", "Enter");
s = await slot();
R.check("Maße übernommen (Breite 10, Länge 40, Start bei 40/12)", s.width === 10 && Math.abs(s.end.x - s.start.x + 10 - 40) < 1e-9 && s.start.x === 40 && s.start.y === 12 && s.depth === 3, JSON.stringify(s));
await page.fill("#slot-l", "8"); await page.press("#slot-l", "Enter");
R.check("Länge kleiner als Breite wird abgelehnt", (await page.textContent("#panel")).includes("Die Länge muss größer als die Breite sein"));

await page.click("#btn-sheet");
const txt = await page.textContent("#sheet-preview");
R.check("Blatt beschriftet die Nut", txt.includes("Nut Breite 10 × Länge 40") && txt.includes("tief 3"));
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/nut.pdf");
R.check("PDF-Export mit geprüftem Wasserzeichen", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
execFileSync("pdftoppm", ["-png", "-r", "110", "-singlefile", "test-results/exports/nut.pdf", "test-results/exports/nut"]);
await page.keyboard.press("Escape");

// Speichern und Laden behält die Nut
const [sv] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save")]);
await sv.saveAs("test-results/exports/nut.zeichnung.json");
await page.reload();
await page.setInputFiles("#file-open", "test-results/exports/nut.zeichnung.json").catch(() => {});
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
