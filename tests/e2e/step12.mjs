// Browser-Prüfung Schritt 12: offene Nut vom Rand
import { dragMm, launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await buildPlate(page);
const notch = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shapes.filter((s) => s.kind === "notch"))));

// durchgehende Nut von unten
await page.click('[data-tool="notch"]');
await page.check("#st-new-through");
await dragMm(page, [50, -5], [70, 20]);
let n = await notch();
R.check("Offene Nut erkannt: Rand unten", n.length === 1 && n[0].side === "bottom" && n[0].depthType === "through", JSON.stringify(n));
await page.fill("#notch-w", "16"); await page.press("#notch-w", "Enter");
await page.fill("#notch-l", "20"); await page.press("#notch-l", "Enter");
await page.fill("#notch-o", "52"); await page.press("#notch-o", "Enter");
n = await notch();
R.check("Maße übernommen", n[0].width === 16 && n[0].length === 20 && n[0].offset === 52 && n[0].positionStatus === "confirmed", JSON.stringify(n[0]));

// Nut mit Tiefe von rechts
await page.evaluate(() => window.__app.editor.select(null));
await page.click('[data-tool="notch"]');
await page.check("#st-new-blind");
await dragMm(page, [105, 35], [125, 45]);
n = await notch();
R.check("Zweite Nut: Rand rechts, mit Tiefe", n.length === 2 && n[1].side === "right" && n[1].depthType === "blind", JSON.stringify(n[1]));
R.check("Fehlende Nuttiefe wird gemeldet", (await page.textContent("#panel")).includes("Offene Nut 2: Nuttiefe fehlt"));
await page.fill("#notch-w", "10"); await page.press("#notch-w", "Enter");
await page.fill("#notch-l", "15"); await page.press("#notch-l", "Enter");
await page.fill("#notch-o", "35"); await page.press("#notch-o", "Enter");
await page.fill("#notch-depth", "2"); await page.press("#notch-depth", "Enter");

await page.click("#btn-sheet");
const txt = await page.textContent("#sheet-preview");
R.check("Blatt beschriftet beide Nuten", txt.includes("offene Nut Breite 16 × Länge 20") && txt.includes("offene Nut Breite 10 × Länge 15") && txt.includes("tief 2"));
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/offene-nut.pdf");
R.check("PDF-Export mit geprüftem Wasserzeichen", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
execFileSync("pdftoppm", ["-png", "-r", "110", "-singlefile", "test-results/exports/offene-nut.pdf", "test-results/exports/offene-nut"]);
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
