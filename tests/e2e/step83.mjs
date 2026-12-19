// Browser-Prüfung Schritt 83: An die Platte angebaute Konturen (zweites Rechteck) erscheinen in der Zeichnung
// als ein Teil (vereinter Umriss, Maße), auch nachdem die Zeichnung schon einmal erstellt wurde.
import { launch, openApp, reporter, dragMm } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await buildPlate(page);
await page.click("#btn-sheet");
let txt = await page.textContent("#sheet-preview");
R.check("Zeichnung zuerst: Platte 120 × 50,8", txt.includes("120"));
await page.keyboard.press("Escape");
await page.evaluate(() => { for (const d of document.querySelectorAll("dialog[open]")) d.close(); });
// zweites Rechteck rechts angebaut (x 120..160, y 0..30)
await page.click('[data-tool="rect"]');
await dragMm(page, [120, 0], [160, 30]);
const ids = await page.evaluate(() => window.__app.editor.project.shapes.filter((s) => s.kind === "contour").length);
R.check("Zweite Kontur gezeichnet", ids === 2, String(ids));
await page.click('[data-tool="select"]'); await page.keyboard.press("Escape");
await page.click("#btn-sheet");
txt = await page.textContent("#sheet-preview");
R.check("Zeichnung: Gesamtbreite 160 und Anbau-Maß 40 erscheinen", /160/.test(txt) && /40/.test(txt), txt.slice(0, 300));
const outline = await page.evaluate(() => { const svg = document.querySelector("#sheet-preview svg"); return svg ? svg.innerHTML.length : 0; });
R.check("Blatt gezeichnet", outline > 1000);
await page.screenshot({ path: "test-results/step83-anbau.png" });
R.check("Keine Meldung „wird nicht bemaßt“", !(await page.textContent("#panel")).includes("nicht bemaßt"));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
