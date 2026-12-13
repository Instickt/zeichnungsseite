// Browser-Prüfung: Bohrungsarten (Durchgang, Sackloch, Flachsenkung, Gewinde)
import { launch, openApp, reporter, dragMm } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 950 }, acceptDownloads: true });
await buildPlate(page); // Platte 120 x 50,8 mit 2 Durchgangsbohrungen Ø8,5, Dicke 5

await page.click('[data-tool="hole"]');
const panelText = await page.textContent("#panel");
R.check("Werkzeug „Bohrung“ zeigt rechts zuerst die Bohrungsart", panelText.includes("Bohrungsart wählen") && ["Durchgangsbohrung", "Sacklochbohrung", "Flachsenkung", "Gewinde"].every((t) => panelText.includes(t)));
R.check("Standard ist Durchgangsbohrung", await page.isChecked("#ht-new-through"));

// Sackloch mit Gewinde
await page.check("#ht-new-blind");
await page.check("#ht-new-thread");
await dragMm(page, [60, 25], [63, 25]);
let h = await page.evaluate(() => window.__app.editor.project.shapes.at(-1));
R.check("Neue Bohrung übernimmt die gewählte Art", h.depthType === "blind" && h.thread && !h.counterbore, JSON.stringify({ d: h.depthType, t: h.thread, c: h.counterbore }));
R.check("Seitenleiste fragt Bohrtiefe, Gewindebezeichnung und Gewindetiefe ab", await page.isVisible("#hole-depth") && await page.isVisible("#th-des") && await page.isVisible("#th-depth"));
const issues = await page.textContent(".issues");
R.check("Fehlende Angaben nennen Tiefe und Gewinde", issues.includes("Bohrtiefe des Sacklochs fehlt") && issues.includes("Gewindebezeichnung fehlt") && issues.includes("Gewindetiefe fehlt"));
await page.fill("#th-des", "M8"); await page.press("#th-des", "Enter");
await page.fill("#hole-d", "6,8"); await page.press("#hole-d", "Enter");
await page.fill("#hole-depth", "4"); await page.press("#hole-depth", "Enter");
await page.fill("#th-depth", "3"); await page.press("#th-depth", "Enter");
await page.fill("#hole-x", "60"); await page.fill("#hole-y", "25,4"); await page.click('button:has-text("Lage setzen")');
h = await page.evaluate(() => window.__app.editor.project.shapes.at(-1));
R.check("Gewinde-Sackloch vollständig bemaßt", h.thread.designation === "M8" && h.thread.depth === 3 && h.depth === 4 && h.diameter === 6.8, JSON.stringify(h));

// Art einer bestehenden Bohrung ändern: erste Bohrung bekommt Flachsenkung
await page.click('[data-tool="select"]');
await page.evaluate(() => { const e = window.__app.editor; e.select(e.project.shapes.find((s) => s.kind === "hole").id); });
await page.check("#ht-sel-counterbore");
R.check("Art einer bestehenden Bohrung lässt sich ändern", await page.evaluate(() => !!window.__app.editor.project.shapes.find((s) => s.kind === "hole").counterbore));
await page.fill("#cb-d", "15"); await page.press("#cb-d", "Enter");
await page.fill("#cb-depth", "3"); await page.press("#cb-depth", "Enter");
await page.keyboard.press("Escape");
await page.screenshot({ path: "test-results/holes-editor.png" });
const remaining = await page.textContent(".issues");
R.check("Keine fehlenden Angaben mehr", remaining.includes("Alle für das MVP nötigen Angaben sind bestätigt"), remaining.slice(0, 300));

await page.click("#btn-sheet");
await page.waitForFunction(() => window.__app.getWatermark() !== null);
const sheet = await page.textContent("#sheet-preview");
R.check("Zeichnung zeigt Gewinde und Sackloch", sheet.includes("M8 Gewindetiefe 3") && sheet.includes("Kernloch Ø6,8 tief 4"));
R.check("Zeichnung zeigt Flachsenkung", sheet.includes("Flachsenkung Ø15 tief 3"));
await page.screenshot({ path: "test-results/holes-sheet.png" });
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/bohrungen.pdf");
const txt = execFileSync("pdftotext", ["test-results/exports/bohrungen.pdf", "-"]).toString();
R.check("PDF enthält Bohrungsangaben (pdftotext)", txt.includes("M8 Gewindetiefe 3") && txt.includes("Flachsenkung Ø15 tief 3"));
execFileSync("pdftoppm", ["-png", "-r", "90", "-singlefile", "test-results/exports/bohrungen.pdf", "test-results/exports/bohrungen"]);
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
