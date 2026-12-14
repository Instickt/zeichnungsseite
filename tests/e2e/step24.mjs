// Browser-Prüfung Schritt 24: kompakte Leisten, Langloch, Welle mit Absätzen und Fasen
import { dragMm, launch, openApp, reporter, URL } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");

// Platz
const lay = await page.evaluate(() => ({ top: document.querySelector(".canvas-host").getBoundingClientRect().top, tb: document.querySelector(".toolbar").getBoundingClientRect().height, sw: document.querySelector(".toolbar").scrollWidth, cw: document.querySelector(".toolbar").clientWidth }));
R.check("Zeichenfläche beginnt unter dem Menüband (unter 180 px)", lay.top < 180, JSON.stringify(lay));
R.check("Menüband einzeilig ohne Überlauf bei 1400 px", lay.tb < 80 && lay.sw <= lay.cw + 1, JSON.stringify(lay));
const w0 = await page.evaluate(() => document.querySelector(".canvas-host").getBoundingClientRect().width);
await page.click("#btn-panel");
const w1 = await page.evaluate(() => document.querySelector(".canvas-host").getBoundingClientRect().width);
R.check("Seitenleiste ausblenden: Zeichenfläche breiter", w1 > w0 + 250 && !(await page.isVisible("#panel")), `${w0} → ${w1}`);
await page.click("#btn-panel");
R.check("Seitenleiste wieder sichtbar", await page.isVisible("#panel"));

// Langloch
await buildPlate(page);
await page.click('[data-tool="langloch"]');
R.check("Langloch: keine Art-Auswahl nötig", (await page.locator("#st-new-through").count()) === 0);
await dragMm(page, [45, 30], [75, 30.4]);
const ll = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shapes.find((s) => s.kind === "slot") ?? null)));
R.check("Langloch gezeichnet, durchgehend", ll && ll.depthType === "through" && ll.start.y === ll.end.y, JSON.stringify(ll));
R.check("Seitenleiste nennt es „Langloch“", (await page.textContent("#panel")).includes("Langloch (durchgehend)") && (await page.textContent("#panel")).includes("Langloch 1: Breite nur geschätzt"));
await page.fill("#slot-w", "8"); await page.press("#slot-w", "Enter");
await page.fill("#slot-l", "30"); await page.press("#slot-l", "Enter");
await page.click("#btn-sheet");
R.check("Blatt beschriftet „Langloch Breite 8 × Länge 30“", (await page.textContent("#sheet-preview")).includes("Langloch Breite 8 × Länge 30"));
await page.click("#btn-sheet-close");

// Welle
await page.click("#btn-part-shaft");
R.check("Welle: Plattenwerkzeuge ausgeblendet", !(await page.isVisible('[data-tool="contour"]')) && !(await page.isVisible('[data-tool="langloch"]')) && !(await page.isVisible("#meta-thickness")));
R.check("Welle: erster Absatz angelegt, Werte fehlen", (await page.textContent("#panel")).includes("Absatz 1: Durchmesser fehlt") && (await page.textContent("#panel")).includes("Absatz 1: Länge fehlt"));
const fill = async (id, v) => { await page.fill(id, v); await page.press(id, "Enter"); };
await fill("#sh-0-d", "30"); await fill("#sh-0-l", "40"); await fill("#sh-0-cl", "1");
await page.click("#sh-add");
await fill("#sh-1-d", "40"); await fill("#sh-1-l", "60");
await page.click("#sh-add");
await fill("#sh-2-d", "25"); await fill("#sh-2-l", "35"); await fill("#sh-2-cr", "1,5");
let sh = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shaft)));
R.check("Drei Absätze mit Werten und Fasen", sh.segments.length === 3 && sh.segments[1].diameter === 40 && sh.segments[2].chamferRight === 1.5 && sh.segments[0].chamferLeft === 1, JSON.stringify(sh));
R.check("Keine fehlenden Wellenmaße mehr", !(await page.textContent("#panel")).includes("Durchmesser fehlt") && !(await page.textContent("#panel")).includes("Länge fehlt"));
// zu große Fase
await fill("#sh-1-cl", "2");
await fill("#sh-0-cr", "3");
R.check("Fase an Kante zum größeren Absatz wird gemeldet", (await page.textContent("#panel")).includes("Absatz 1: Fase rechts liegt an einem größeren Nachbarabsatz"));
await page.fill("#sh-0-cr", ""); await page.press("#sh-0-cr", "Enter");
await page.fill("#sh-1-cl", ""); await page.press("#sh-1-cl", "Enter");
// Absatz einfügen und wieder entfernen (Rückgängig)
await page.click("#sh-1-ins");
R.check("Absatz davor eingefügt", (await page.evaluate(() => window.__app.editor.project.shaft.segments.length)) === 4);
await page.keyboard.press("Control+z");
R.check("Rückgängig entfernt ihn wieder", (await page.evaluate(() => window.__app.editor.project.shaft.segments.length)) === 3);
await page.fill("#meta-title", "Antriebswelle"); await page.press("#meta-title", "Tab");
await page.fill("#meta-material", "C45"); await page.press("#meta-material", "Tab");
await page.click("#btn-fit");
await page.screenshot({ path: "test-results/exports/welle-zeichnen.png" });

await page.click("#btn-sheet");
const txt = await page.textContent("#sheet-preview");
R.check("Blatt: Durchmesser Ø30, Ø40, Ø25", txt.includes("Ø30") && txt.includes("Ø40") && txt.includes("Ø25"), txt.slice(0, 300));
R.check("Blatt: Längen 40, 60, 35 und Gesamtlänge (135)", txt.includes("(135)") && txt.includes("60") && txt.includes("35"));
R.check("Blatt: Fasen beschriftet", txt.includes("Fase 1 × 45°") && txt.includes("Fase 1,5 × 45°"));
R.check("Blatt: Ansichten und Gesamtlänge im Schriftfeld", txt.includes("Vorderansicht") && txt.includes("Seitenansicht von links") && txt.includes("Gesamtlänge") && txt.includes("135 mm"));
R.check("Blatt: Dicke wird bei Welle nicht verlangt", !txt.includes("Dicke"));
await page.locator("#sheet-preview").screenshot({ path: "test-results/exports/welle-blatt.png" });
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/welle.pdf");
R.check("PDF-Export der Welle mit geprüftem Wasserzeichen", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
const pdfText = execFileSync("pdftotext", ["test-results/exports/welle.pdf", "-"]).toString();
R.check("PDF enthält Ø40 und (135)", pdfText.includes("Ø40") && pdfText.includes("(135)"));
await page.click("#btn-sheet-close");

// Speichern/Laden
const [sv] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save")]);
await sv.saveAs("test-results/exports/welle.zeichnung.json");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await page.setInputFiles("#file-open", "test-results/exports/welle.zeichnung.json");
await page.waitForFunction(() => window.__app.editor.project.part === "shaft");
sh = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shaft)));
R.check("Datei öffnen: Welle mit 3 Absätzen", sh.segments.length === 3 && sh.segments[2].diameter === 25);
// zurück zur Platte: Platte und Langloch sind noch da
await page.click("#btn-part-plate");
R.check("Zurück zur Platte: Langloch und Kontur erhalten", (await page.evaluate(() => window.__app.editor.project.shapes.filter((s) => s.kind === "slot" || s.kind === "contour").length)) === 2 && (await page.isVisible('[data-tool="langloch"]')));

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
