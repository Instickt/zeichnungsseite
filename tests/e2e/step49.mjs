// Browser-Prüfung Schritt 49: Zeichnungsübernahme 2D. Was gezeichnet ist, steht sofort auf dem
// Zeichnungsblatt, auch ohne Bestätigung. Noch nicht bestätigte Maße tragen „≈“, der Status bleibt
// „Angaben fehlen“. Bestätigte Maße stehen ohne „≈“.
import { launch, openApp, reporter, dragMm, clickMm } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const tool = (t) => page.click(`[data-tool=${t}]`);
const sheetText = () => page.evaluate(() => document.querySelector("#sheet-preview svg")?.textContent ?? "");
const openSheet = async () => { await page.click("#btn-sheet"); await page.waitForSelector("#sheet-preview svg"); await page.waitForTimeout(300); };

// Beispiel 1: Rechteck 80 × 40
await tool("rect");
await dragMm(page, [0, 0], [80, 40]);
await page.waitForTimeout(200);
await openSheet();
let t = await sheetText();
R.check("Rechteck: Umriss auf dem Blatt", (await page.locator("#sheet-preview svg polygon").count()) > 0);
R.check("Rechteck: Maße ≈80 und ≈40 übernommen", t.includes("≈80") && t.includes("≈40"));
R.check("Hinweis „≈ = gezeichneter Wert, noch nicht bestätigt“", t.includes("noch nicht bestätigt"));
R.check("Status bleibt „Angaben fehlen“", t.includes("ANGABEN FEHLEN"));
await page.locator("#sheet-preview").screenshot({ path: "test-results/step49-rechteck.png" });
await page.click("#btn-sheet-close");

// Beispiel 2: neue Zeichnung mit Kontur und Bohrung (die Seite sichert beim Verlassen – danach leeren)
await page.evaluate(() => { localStorage.clear(); window.addEventListener("pagehide", () => localStorage.clear()); });
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await tool("contour");
for (const [x, y] of [[0, 0], [100, 0], [100, 60], [40, 60], [0, 30]]) await clickMm(page, x, y);
await clickMm(page, 0, 0);
await tool("hole");
await dragMm(page, [30, 20], [35, 20]);
await page.waitForTimeout(200);
await openSheet();
t = await sheetText();
R.check("Kontur: Kantenmaße ≈100 und ≈60 übernommen", t.includes("≈100") && t.includes("≈60"), t.slice(0, 400));
R.check("Bohrung: ≈Ø10 und Lagemaße ≈30 / ≈20", t.includes("≈Ø10") && t.includes("≈30") && t.includes("≈20"));
await page.locator("#sheet-preview").screenshot({ path: "test-results/step49-kontur-bohrung.png" });
await page.click("#btn-sheet-close");

// Bestätigte Maße stehen ohne ≈
await page.evaluate(() => {
  const ed = window.__app.editor;
  for (const s of ed.project.shapes) {
    if (s.kind === "contour") s.edgeStatus = s.edgeStatus.map(() => "confirmed");
    if (s.kind === "hole") { s.diameterStatus = "confirmed"; s.positionStatus = "confirmed"; }
  }
});
await openSheet();
t = await sheetText();
R.check("Nach Bestätigung: Ø10 und 100 ohne ≈", t.includes("Ø10") && !t.includes("≈Ø10") && /(^|[^≈\d,])100([^\d,]|$)/.test(t) && !t.includes("≈100"));
await page.click("#btn-sheet-close");

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
