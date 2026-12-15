// Browser-Prüfung Schritt 6: Kein Wasserzeichen mehr; eigenes Firmenlogo nur in der erzeugten Zeichnung (PDF/SVG), Webseite bleibt unverändert
import { launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();

async function exportFile(page, fmt, out) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click(`#btn-export-${fmt}`)]);
  await dl.saveAs(out);
  return { name: dl.suggestedFilename(), msg: await page.textContent("#export-msg") };
}
const pdfImages = (f) => execFileSync("python3", ["-I", "-c", "import sys,pypdf;r=pypdf.PdfReader(sys.argv[1]);pg=r.pages[0];print(len(pg.images), len(pg['/Resources'].get('/ExtGState', {})))", f]).toString().trim();

// --- 1. Ohne eigenes Logo: nirgends ein Logo, Export geht ---
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, acceptDownloads: true, deviceScaleFactor: 2 });
await buildPlate(page);
R.check("Kein Logo mehr unten in der Ecke der Zeichenfläche", (await page.locator("#canvas-logo").count()) === 0);
await page.click("#btn-sheet");
R.check("Vorschau ohne Wasserzeichen und ohne Logo", (await page.locator("#sheet-preview #betreiber-wasserzeichen, #sheet-preview #firmenlogo").count()) === 0);
const pdf1 = await exportFile(page, "pdf", "test-results/exports/ohne-logo.pdf");
R.check("PDF-Download mit sprechendem Dateinamen", /^Halteplatte_\d{4}-\d{2}-\d{2}\.pdf$/.test(pdf1.name), pdf1.name);
R.check("Export ohne Logo möglich, Meldung ohne Wasserzeichen", pdf1.msg.includes("erstellt.") && !pdf1.msg.includes("Wasserzeichen"), pdf1.msg);
R.check("Unabhängige Prüfung (pypdf): kein Bild, keine Transparenz im PDF", pdfImages("test-results/exports/ohne-logo.pdf") === "0 0", pdfImages("test-results/exports/ohne-logo.pdf"));
const txt = execFileSync("pdftotext", ["-layout", "test-results/exports/ohne-logo.pdf", "-"]).toString();
R.check("Unabhängige Prüfung (pdftotext): Maße und Schriftfeld im PDF, kein Programmname", txt.includes("120") && txt.includes("Ø8,5") && txt.includes("Halteplatte") && txt.includes("S235JR") && !txt.includes("Zeichnungsseite") && !txt.includes("bkbCAD"));
await page.click("#btn-sheet-close");

// --- 2. „Dein Logo“ im Zeichnungsfenster: hochladen, Name ---
R.check("Kein Logo-Knopf in der Kopfleiste der Webseite", (await page.locator(".bkb-titlebar #btn-brand").count()) === 0);
await page.click("#btn-sheet");
await page.click("#btn-sheet-logo");
await page.waitForSelector("#brand-dlg[open]");
await page.setInputFiles("#brand-logo", "tests/e2e/assets/test-logo.png");
await page.waitForSelector("#brand-prev img");
R.check("Logo hochgeladen und als Vorschau gezeigt", await page.isVisible("#brand-prev img"));
await page.fill("#brand-name", "Muster Kälte GmbH");
await page.press("#brand-name", "Tab");
await page.screenshot({ path: "test-results/step6-mein-logo.png" });
R.check("Webseite bleibt unverändert: oben steht weiter „bkbCAD X“, kein Kundenlogo", (await page.textContent(".bkb-titlebar .brand-name")).trim() === "bkbCAD X" && (await page.locator(".bkb-titlebar img").count()) === 0);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("bkbcadx-company-v1")));
R.check("Nur im Browser gespeichert (localStorage)", stored.name === "Muster Kälte GmbH" && stored.logo.startsWith("data:image/png;base64,"));
await page.click("#brand-close");
await page.waitForSelector("#sheet-preview #firmenlogo image");
R.check("Vorschau: Logo im Schriftfeld", (await page.locator("#sheet-preview #firmenlogo image").count()) === 1);
await page.locator("#sheet-preview").screenshot({ path: "test-results/step6-vorschau-logo.png" });
await exportFile(page, "pdf", "test-results/exports/mit-logo.pdf");
R.check("Unabhängige Prüfung (pypdf): genau ein Bild (das Logo), keine Transparenz", pdfImages("test-results/exports/mit-logo.pdf") === "1 0", pdfImages("test-results/exports/mit-logo.pdf"));
execFileSync("pdftoppm", ["-png", "-r", "150", "-singlefile", "test-results/exports/mit-logo.pdf", "test-results/exports/mit-logo"]);
const red = execFileSync("python3", ["-I", "-c", `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size
box = im.crop((int(w*0.6), int(h*0.8), w, h))
print(sum(1 for p in box.getdata() if p[2] > 130 and p[0] < 80 and p[1] < 130))
`, "test-results/exports/mit-logo.png"]).toString().trim();
R.check("PDF-Bild: Logo sichtbar im Schriftfeld rechts unten", Number(red) > 30, red);
await exportFile(page, "svg", "test-results/exports/mit-logo.svg");
const svg = readFileSync("test-results/exports/mit-logo.svg", "utf8");
R.check("SVG enthält das Logo im Schriftfeld, kein Wasserzeichen", svg.includes('<g id="firmenlogo">') && svg.includes("data:image/png;base64,") && !svg.includes("wasserzeichen"));

// --- 3. Andere Seiten übernehmen das Logo (gleicher Browser) ---
await page.goto(new globalThis.URL("kuehllast.html", page.url()).href);
const p2 = page;
await p2.waitForSelector("#kl-brand");
R.check("Kühllast: Logo-Kasten im Formular zeigt das Logo, Leiste unverändert", (await p2.textContent(".bkb-titlebar .brand-name")).trim() === "bkbCAD X" && await p2.isVisible("#kl-brand img"));

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
