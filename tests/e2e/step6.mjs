// Browser-Prüfung Schritt 6: Export PDF/SVG mit Wasserzeichen (Text und Bild), Sperre ohne Wasserzeichen
import { launch, openApp, reporter, URL } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();

async function exportFile(page, fmt, out) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click(`#btn-export-${fmt}`)]);
  await dl.saveAs(out);
  return { name: dl.suggestedFilename(), msg: await page.textContent("#export-msg") };
}

// --- 1. Standard-Wasserzeichen (Text) aus public/wasserzeichen/config.json ---
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await buildPlate(page);
await page.waitForFunction(() => window.__app.getWatermark() !== null);
R.check("Betreiber-Logo ist beim Zeichnen auf der Zeichenfläche sichtbar", await page.isVisible("#canvas-logo img, #canvas-logo span"));
await page.click("#btn-sheet");
R.check("Vorschau zeigt das Wasserzeichen", (await page.locator("#sheet-preview #betreiber-wasserzeichen").count()) === 1);
const pdf1 = await exportFile(page, "pdf", "test-results/exports/text.pdf");
R.check("PDF-Download mit sprechendem Dateinamen", /^Halteplatte_\d{4}-\d{2}-\d{2}\.pdf$/.test(pdf1.name), pdf1.name);
R.check("App meldet geprüftes Wasserzeichen", pdf1.msg.includes("Wasserzeichen in der Datei geprüft"), pdf1.msg);
const txt = execFileSync("pdftotext", ["-layout", "test-results/exports/text.pdf", "-"]).toString();
R.check("Unabhängige Prüfung (pypdf): Wasserzeichen des Betreibers im PDF", execFileSync("python3", ["-I", "-c", "import sys,pypdf;print(len(pypdf.PdfReader(sys.argv[1]).pages[0].images))", "test-results/exports/text.pdf"]).toString().trim() === "1");
R.check("Unabhängige Prüfung (pdftotext): Maße und Schriftfeld im PDF", txt.includes("120") && txt.includes("Ø8,5") && txt.includes("Halteplatte") && txt.includes("S235JR"));
execFileSync("pdftoppm", ["-png", "-r", "60", "-singlefile", "test-results/exports/text.pdf", "test-results/exports/text"]);
const svg1 = await exportFile(page, "svg", "test-results/exports/text.svg");
const svgText = readFileSync("test-results/exports/text.svg", "utf8");
R.check("SVG-Export enthält das Wasserzeichen", svgText.includes(`id="betreiber-wasserzeichen"`), svg1.name);

// --- 2. Bild-Wasserzeichen: Server liefert eine andere Konfiguration + Logo ---
const logo = readFileSync("tests/e2e/assets/test-logo.png");
const p2 = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const err2 = [];
p2.on("pageerror", (e) => err2.push(e.message));
await p2.route("**/wasserzeichen/config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 1, type: "image", image: "logo.png", position: "center", widthMm: 120, opacity: 0.3 }) }));
await p2.route("**/wasserzeichen/logo.png", (r) => r.fulfill({ contentType: "image/png", body: logo }));
await p2.goto(URL);
await p2.waitForSelector("svg.drawing-svg");
await buildPlate(p2);
await p2.click("#btn-sheet");
await p2.waitForFunction(() => window.__app.getWatermark() !== null);
await p2.screenshot({ path: "test-results/step6-preview-logo.png" });
await exportFile(p2, "pdf", "test-results/exports/logo.pdf");
const imgList = execFileSync("python3", ["-I", "-c", `
import sys, pypdf
r = pypdf.PdfReader(sys.argv[1])
pg = r.pages[0]
imgs = pg.images
gs = pg["/Resources"].get("/ExtGState", {})
print(len(r.pages), len(imgs), [round(float(v.get_object().get("/ca", -1)), 3) for v in gs.values()])
`, "test-results/exports/logo.pdf"]).toString().trim();
R.check("Unabhängige Prüfung (pypdf): Logo als Bild auf der Seite, Deckkraft 0,3", /^1 1 .*0\.3/.test(imgList), imgList);
execFileSync("pdftoppm", ["-png", "-r", "60", "-singlefile", "test-results/exports/logo.pdf", "test-results/exports/logo"]);
const svg2 = await exportFile(p2, "svg", "test-results/exports/logo.svg");
R.check("SVG-Export enthält das Logo", readFileSync("test-results/exports/logo.svg", "utf8").includes('data-watermark="image"'), svg2.name);

// --- 3. Fehlendes Wasserzeichen: Export gesperrt ---
const p3 = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await p3.route("**/wasserzeichen/config.json", (r) => r.fulfill({ status: 404, body: "" }));
await p3.goto(URL);
await p3.waitForSelector("svg.drawing-svg");
await p3.click("#btn-sheet");
await p3.waitForFunction(() => !document.querySelector("#export-msg").textContent.includes("geladen …"));
const disabled = await p3.isDisabled("#btn-export-pdf") && await p3.isDisabled("#btn-export-svg");
const msg3 = await p3.textContent("#export-msg");
R.check("Ohne Wasserzeichen-Datei sind PDF- und SVG-Export gesperrt", disabled, msg3);
R.check("Verständliche Meldung bei fehlendem Wasserzeichen", msg3.includes("Export gesperrt") && msg3.includes("config.json"), msg3);
// Auch der direkte Funktionsaufruf liefert keinen Export
if (!process.env.APP_URL) {
  // nur im Entwicklungsmodus möglich (Quellmodule direkt ladbar)
  const direct = await p3.evaluate(async () => { const m = await import("/src/exporter.ts"); try { m.exportDrawing(window.__app.editor.project, null, "pdf", "x"); return "exportiert"; } catch (e) { return e.message; } });
  R.check("Direkter Export-Aufruf ohne Wasserzeichen wird abgelehnt", direct.startsWith("Export nicht möglich"), direct);
}

// --- 4. Kaputtes Bild: verständliche Meldung ---
const p4 = await browser.newPage();
await p4.route("**/wasserzeichen/config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 1, type: "image", image: "logo.png", position: "center", widthMm: 120, opacity: 0.3 }) }));
await p4.route("**/wasserzeichen/logo.png", (r) => r.fulfill({ contentType: "image/png", body: "kein bild" }));
await p4.goto(URL);
await p4.click("#btn-sheet");
await p4.waitForFunction(() => !document.querySelector("#export-msg").textContent.includes("geladen …"));
const msg4 = await p4.textContent("#export-msg");
R.check("Ungültiges Logo: Export gesperrt mit Hinweis", msg4.includes("kein PNG- oder JPEG-Bild"), msg4);

R.check("Keine JavaScript-Fehler", errors.length + err2.length === 0, [...errors, ...err2].join(" | "));
await browser.close();
process.exit(R.finish());
