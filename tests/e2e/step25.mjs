// Browser-Prüfung Schritt 25: Gewinde an der Welle, Absatz an der Platte
import { dragMm, launch, openApp, reporter } from "./helpers.mjs";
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

// ---------- Absatz an der Platte ----------
await buildPlate(page);
await page.click('[data-tool="step"]');
await dragMm(page, [60, 0], [60, 15.2]);
let st = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shapes.find((s) => s.kind === "step") ?? null)));
R.check("Absatz am unteren Rand gezeichnet, Breite nur geschätzt", st && st.side === "bottom" && st.widthStatus === "estimated" && st.depth === null, JSON.stringify(st));
R.check("Fehlende Absatztiefe wird gemeldet", (await page.textContent("#panel")).includes("Absatz 1: Tiefe fehlt"));
await page.fill("#step-w", "15"); await page.press("#step-w", "Enter");
await page.fill("#step-depth", "2"); await page.press("#step-depth", "Enter");
st = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shapes.find((s) => s.kind === "step"))));
R.check("Breite 15 und Tiefe 2 übernommen", st.width === 15 && st.widthStatus === "confirmed" && st.depth === 2, JSON.stringify(st));
R.check("Restdicke angezeigt", (await page.textContent("#panel")).includes("Restdicke am Absatz: 3"));
await page.fill("#step-depth", "6"); await page.press("#step-depth", "Enter");
R.check("Tiefe ≥ Dicke: Warnung", (await page.textContent("#panel")).includes("Tiefe ist nicht kleiner als die Plattendicke"));
await page.fill("#step-depth", "2"); await page.press("#step-depth", "Enter");
await page.click("#btn-sheet");
let txt = await page.textContent("#sheet-preview");
R.check("Blatt: „Absatz tief 2 (Restdicke 3)“", txt.includes("Absatz tief 2 (Restdicke 3)"), txt.slice(0, 200));
R.check("Blatt: Lage der Absatzkante bemaßt (15)", txt.includes("15"));
// Seitenansicht: Umriss mit Stufe (L-förmig), also mehr als 4 Punkte
const steps = await page.evaluate(() => {
  const polys = [...document.querySelectorAll("#sheet-preview polygon")].map((p) => p.getAttribute("points").trim().split(/\s+/).length);
  return polys;
});
R.check("Seitenansicht zeigt die Stufe im Umriss", steps.some((n) => n === 6), JSON.stringify(steps));
await page.locator("#sheet-preview").screenshot({ path: "test-results/exports/platte-absatz.png" });
const [dl1] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl1.saveAs("test-results/exports/platte-absatz.pdf");
R.check("PDF mit Absatz: Wasserzeichen geprüft", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
await page.click("#btn-sheet-close");

// ---------- Gewinde an der Welle ----------
await page.click("#btn-part-shaft");
const fill = async (id, v) => { await page.fill(id, v); await page.press(id, "Enter"); };
await fill("#sh-0-d", "20"); await fill("#sh-0-l", "30"); await fill("#sh-0-cl", "1");
await page.click("#sh-add");
await fill("#sh-1-d", "30"); await fill("#sh-1-l", "50");
await page.check("#sh-0-thr");
R.check("Gewinde angelegt: Bezeichnung und Kerndurchmesser fehlen", (await page.textContent("#panel")).includes("Absatz 1: Gewindebezeichnung fehlt") && (await page.textContent("#panel")).includes("Absatz 1: Kerndurchmesser des Gewindes fehlt"));
await fill("#sh-0-tdes", "M24");
R.check("Gewinde passt nicht zum Durchmesser: Warnung", (await page.textContent("#panel")).includes("Gewinde M24 passt nicht zum Durchmesser 20"));
await fill("#sh-0-tdes", "M20");
await fill("#sh-0-tmin", "17,294");
await fill("#sh-0-tlen", "22");
const th = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shaft.segments[0].thread)));
R.check("Gewindewerte gespeichert", th.designation === "M20" && th.minor === 17.294 && th.length === 22 && th.side === "left", JSON.stringify(th));
R.check("Keine fehlenden Gewindeangaben mehr", !(await page.textContent("#panel")).includes("Gewindebezeichnung fehlt") && !(await page.textContent("#panel")).includes("Kerndurchmesser des Gewindes fehlt"));
await page.click("#btn-fit");
await page.screenshot({ path: "test-results/exports/welle-gewinde-zeichnen.png" });
await page.click("#btn-sheet");
txt = await page.textContent("#sheet-preview");
R.check("Blatt: M20 statt Ø20, Gewindelänge 22", txt.includes("M20") && !txt.includes("Ø20") && txt.includes("22"), txt.slice(0, 200));
await page.locator("#sheet-preview").screenshot({ path: "test-results/exports/welle-gewinde.png" });
const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl2.saveAs("test-results/exports/welle-gewinde.pdf");
R.check("PDF mit Gewinde: Wasserzeichen geprüft", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
const pdfText = execFileSync("pdftotext", ["test-results/exports/welle-gewinde.pdf", "-"]).toString();
R.check("PDF enthält M20", pdfText.includes("M20"));
await page.click("#btn-sheet-close");
// Gewinde rechts
await page.selectOption("#sh-0-tside", "right");
R.check("Gewinde vom rechten Ende", (await page.evaluate(() => window.__app.editor.project.shaft.segments[0].thread.side)) === "right");
// Speichern/Laden
const [sv] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save")]);
await sv.saveAs("test-results/exports/gewinde.zeichnung.json");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await page.setInputFiles("#file-open", "test-results/exports/gewinde.zeichnung.json");
await page.waitForFunction(() => window.__app.editor.project.part === "shaft");
const p2 = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project)));
R.check("Datei öffnen: Gewinde und Absatz erhalten", p2.shaft.segments[0].thread?.designation === "M20" && p2.shapes.some((s) => s.kind === "step" && s.depth === 2));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
