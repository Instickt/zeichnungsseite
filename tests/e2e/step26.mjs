// Browser-Prüfung Schritt 26: Welle mit Innenbohrung, Senkung, Innengewinde und Radius
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const fill = async (id, v) => { await page.fill(id, v); await page.press(id, "Enter"); };
const panel = () => page.textContent("#panel");
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project)));

await page.click("#btn-part-shaft");
await fill("#meta-title", "Hohlwelle"); await fill("#meta-material", "C45");
await fill("#sh-0-d", "40"); await fill("#sh-0-l", "60");
await page.click("#sh-add");
await fill("#sh-1-d", "30"); await fill("#sh-1-l", "40");
// Radius statt Fase
await page.selectOption("#sh-1-cr-type", "radius");
await fill("#sh-1-cr", "3");
let p = await proj();
R.check("Radius rechts an Absatz 2", p.shaft.segments[1].edgeRight === "radius" && p.shaft.segments[1].chamferRight === 3, JSON.stringify(p.shaft.segments[1]));
await fill("#sh-1-cr", "20");
R.check("Zu großer Radius: Warnung", (await panel()).includes("Absatz 2: Radius rechts (20 mm) ist zu groß"));
await fill("#sh-1-cr", "3");

// Innenbohrung links mit Flachsenkung
await page.check("#bo-left-on");
R.check("Bohrung angelegt: Durchmesser und Tiefe fehlen", (await panel()).includes("Innenbohrung links: Durchmesser fehlt") && (await panel()).includes("Innenbohrung links: Bohrtiefe fehlt"));
await fill("#bo-left-d", "12"); await fill("#bo-left-depth", "35");
await page.selectOption("#bo-left-sink", "flat");
R.check("Flachsenkung: Werte fehlen", (await panel()).includes("Durchmesser der Flachsenkung fehlt") && (await panel()).includes("Tiefe der Flachsenkung fehlt"));
await fill("#bo-left-sd", "20"); await fill("#bo-left-sdepth", "5");
// Innenbohrung rechts mit Kegelsenkung 30° und Gewinde
await page.check("#bo-right-on");
await page.check("#bo-right-thr");
await fill("#bo-right-d", "8,5"); await fill("#bo-right-depth", "25");
await fill("#bo-right-tdes", "M10"); await fill("#bo-right-tdepth", "20");
await page.selectOption("#bo-right-sink", "cone");
await fill("#bo-right-sd", "12");
R.check("Kegelsenkung: Winkel fehlt", (await panel()).includes("Winkel der Kegelsenkung fehlt"));
await page.click("#bo-right-a30");
p = await proj();
const br = p.shaft.bores.find((b) => b.side === "right"), bl = p.shaft.bores.find((b) => b.side === "left");
R.check("Bohrungen gespeichert", bl.diameter === 12 && bl.depth === 35 && bl.sink.type === "flat" && bl.sink.diameter === 20 && br.thread.designation === "M10" && br.sink.type === "cone" && br.sink.angle === 30, JSON.stringify(p.shaft.bores));
await fill("#bo-right-sangle", "45");
R.check("Eigener Winkel 45", (await proj()).shaft.bores.find((b) => b.side === "right").sink.angle === 45);
await fill("#bo-right-d", "11");
R.check("Kernloch ≥ Nenndurchmesser: Warnung", (await panel()).includes("Kernloch muss kleiner sein als der Gewinde-Nenndurchmesser"));
await fill("#bo-right-d", "8,5");
R.check("Keine fehlenden Angaben bei den Bohrungen", !/Innenbohrung (links|rechts): .*fehlt/.test(await panel()));
await page.click("#btn-fit");
await page.screenshot({ path: "test-results/exports/welle-bohrung-zeichnen.png" });

await page.click("#btn-sheet");
const txt = await page.textContent("#sheet-preview");
R.check("Blatt: Bohrung links beschriftet", txt.includes("Ø12 tief 35") && txt.includes("Flachsenkung Ø20 tief 5"), txt.slice(0, 300));
R.check("Blatt: Gewindebohrung rechts beschriftet", txt.includes("M10 Gewindetiefe 20") && txt.includes("Kernloch Ø8,5 tief 25") && txt.includes("Senkung Ø12 × 45°"));
R.check("Blatt: Radius beschriftet", txt.includes("R3"));
const hidden = await page.evaluate(() => [...document.querySelectorAll("#sheet-preview line")].filter((l) => (l.getAttribute("stroke-dasharray") || "").length > 0).length);
R.check("Blatt: Bohrungen als verdeckte Kanten", hidden >= 10, String(hidden));
await page.locator("#sheet-preview").screenshot({ path: "test-results/exports/welle-bohrung.png" });
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/welle-bohrung.pdf");
R.check("PDF: Wasserzeichen geprüft", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
const pdfText = execFileSync("pdftotext", ["test-results/exports/welle-bohrung.pdf", "-"]).toString();
R.check("PDF enthält Gewinde und Senkung", pdfText.includes("M10") && pdfText.includes("Flachsenkung"));
await page.click("#btn-sheet-close");

// Durchgehend
await page.check("#bo-left-through");
p = await proj();
R.check("Durchgehend: Tiefe entfällt", p.shaft.bores.find((b) => b.side === "left").through === true && p.shaft.bores.find((b) => b.side === "left").depth === null);
await page.keyboard.press("Escape");
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Control+z");
R.check("Rückgängig stellt Tiefe wieder her", (await proj()).shaft.bores.find((b) => b.side === "left").depth === 35);

// Speichern/Laden
const [sv] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save")]);
await sv.saveAs("test-results/exports/hohlwelle.zeichnung.json");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await page.setInputFiles("#file-open", "test-results/exports/hohlwelle.zeichnung.json");
await page.waitForFunction(() => window.__app.editor.project.part === "shaft");
p = await proj();
R.check("Datei öffnen: Bohrungen und Radius erhalten", p.shaft.bores.length === 2 && p.shaft.segments[1].edgeRight === "radius" && p.shaft.bores.find((b) => b.side === "right").sink.angle === 45);
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
