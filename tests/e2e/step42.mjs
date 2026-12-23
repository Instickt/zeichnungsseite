// Browser-Prüfung Schritt 42: Leitungsplanung – Rasterstärke über dem Bild; Angebot und Rechnung mit Logo,
// Firmendaten, Positionen aus der Stückliste, Prüfung der Pflichtangaben, PDF (ohne Betreiber-Wasserzeichen)
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => { indexedDB.deleteDatabase("zeichnungsseite-planung"); localStorage.clear(); });
await page.reload();
await page.waitForSelector("#pl-panel section");

// Raster über dem Bild
R.check("Ohne Bild: kein Regler, volles Raster", !(await page.isVisible("#pl-grid-opacity")) && (await page.evaluate(() => window.__plan.canvas.gridLayer.style.opacity)) === "");
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(200);
R.check("Mit Bild: Raster standardmäßig leicht (25 %)", (await page.isVisible("#pl-grid-opacity")) && (await page.evaluate(() => window.__plan.canvas.gridLayer.style.opacity)) === "0.25");
await page.fill("#pl-grid-opacity", "60");
await page.dispatchEvent("#pl-grid-opacity", "input");
R.check("Regler ändert die Rasterstärke", (await page.evaluate(() => window.__plan.canvas.gridLayer.style.opacity)) === "0.6");
await page.fill("#pl-grid-opacity", "10");
await page.dispatchEvent("#pl-grid-opacity", "input");
await page.waitForTimeout(800); // Sicherung im Browser läuft kurz nach der letzten Änderung
await page.reload();
await page.waitForSelector("#pl-panel section");
await page.waitForFunction(() => window.__plan.editor.page.background !== null, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(300);
R.check("Rasterstärke bleibt nach Neuladen erhalten", (await page.inputValue("#pl-grid-opacity")) === "10");
await page.screenshot({ path: "test-results/plan/raster-leicht.png" });

// Stückliste befüllen
await page.evaluate(() => window.__plan.editor.commit("Bestand", (p) => {
  p.meta.name = "Halle Ost";
  p.pages[0].calibration = { mmPerPx: 1, method: "known-length", note: "bekanntes Maß" }; // ohne Maßstab bleibt die Rohrlänge offen
  p.pages[0].elements.push(
    { id: "g1", type: "device", at: { x: 2000, y: 1000 }, rotation: 0, kind: "wandgeraet", label: "WG 1", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#1565c0", note: "" },
    { id: "k1", type: "pipe", points: [{ x: 2000, y: 1000 }, { x: 6000, y: 1000 }], kind: "kondensat", label: "", color: "#00838f", diameter: 20, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: "g1", endDeviceId: null },
  );
}));

await page.click("#pl-sales-open");
await page.waitForSelector("#pl-sales[open]");
R.check("Erster Aufruf: Firmendaten zuerst", (await page.getAttribute("#sl-tab-firma", "aria-selected")) === "true");
// Logo erzeugen (PNG) und hochladen
const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 100; const g = c.getContext("2d"); g.fillStyle = "#0b5cad"; g.fillRect(0, 0, 300, 100); g.fillStyle = "#fff"; g.font = "bold 48px sans-serif"; g.fillText("MUSTER", 20, 68); return c.toDataURL("image/png").split(",")[1]; });
await page.setInputFiles("#sl-logo", { name: "logo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
await page.waitForSelector(".sl-logo-prev img");
R.check("Logo hochgeladen und angezeigt", await page.isVisible(".sl-logo-prev img"));
const fill = async (sel, v) => { await page.fill(sel, v); };
await fill("#sl-c-name", "Muster Kälte GmbH");
await fill("#sl-c-form", "GmbH");
await fill("#sl-c-owner", "Erika Muster");
await fill("#sl-c-street", "Kälteweg 1");
await fill("#sl-c-zip", "12345");
await fill("#sl-c-city", "Musterstadt");
await fill("#sl-c-taxno", "12/345/67890");
await fill("#sl-c-register", "Amtsgericht Musterstadt HRB 1");
await fill("#sl-c-iban", "DE00 1234 5678 9012 3456 78");
await fill("#sl-c-terms", "Zahlbar innerhalb von 14 Tagen ohne Abzug.");
await page.fill("#sl-accent", "#b3261e");
await page.dispatchEvent("#sl-accent", "input");
await page.selectOption("#sl-style", "balken");

// Angebot
await page.click("#sl-new-angebot");
R.check("Angebot angelegt mit Nummer AN-…-001", /^AN-\d{4}-001$/.test(await page.inputValue("#sl-number")));
await fill("#sl-cu-name", "Kunde AG");
await fill("#sl-subject", "Klimatisierung Halle Ost");
await page.click("#sl-tab-positionen");
await page.click("#sl-from-bom");
const nPos = await page.locator("#sl-pos tbody tr").count();
R.check("Positionen aus der Stückliste übernommen (Gerät + Leitung)", nPos === 2, String(nPos));
R.check("Preise offen → PDF gesperrt, Grund angezeigt", (await page.isDisabled("#sl-pdf")) && (await page.textContent("#sl-checks")).includes("Einzelpreis"));
// Reihenfolge wie in der Stückliste: Leitung (4 m), dann Gerät
await page.fill("#sl-pos-price-0", "18,5"); await page.press("#sl-pos-price-0", "Tab");
await page.fill("#sl-pos-price-1", "1.250,00"); await page.press("#sl-pos-price-1", "Tab");
await page.click("#sl-add-pos");
await page.fill("#sl-pos-title-2", "Montage"); 
await page.fill("#sl-pos-qty-2", "6"); await page.press("#sl-pos-qty-2", "Tab");
await page.fill("#sl-pos-unit-2", "h");
await page.fill("#sl-pos-price-2", "65"); await page.press("#sl-pos-price-2", "Tab");
await page.selectOption("#sl-pos-kind-2", "arbeit");
await page.click("#sl-add-text");
await page.fill("#sl-pos-title-3", "Optional");
await page.click("#sl-pos-del-3");
const gross = await page.textContent("#sl-gross");
// 1 × 1250 + 4 m × 18,50 + 6 × 65 = 1250 + 74 + 390 = 1714 netto; 19 % = 325,66; brutto 2039,66
R.check("Summe richtig: 2.039,66 € brutto", gross.trim() === "2.039,66 €", gross);
R.check("Angebot vollständig → PDF möglich", !(await page.isDisabled("#sl-pdf")), await page.textContent("#sl-checks"));
let [dl] = await Promise.all([page.waitForEvent("download"), page.click("#sl-pdf")]);
await dl.saveAs("test-results/plan/angebot.pdf");
R.check("Angebot als PDF gespeichert", readFileSync("test-results/plan/angebot.pdf").subarray(0, 5).toString() === "%PDF-" && dl.suggestedFilename().startsWith("Angebot_AN-"));

// Rechnung aus Angebot
await page.click("#sl-to-invoice");
const invNo = await page.inputValue("#sl-number");
R.check("Angebot → Rechnung: RE-…-001, Positionen übernommen", /^RE-\d{4}-001$/.test(await page.inputValue("#sl-number")) && (await page.textContent("#sl-tab-positionen")).includes("(3)"));
R.check("Rechnung: fehlende Pflichtangaben gemeldet (Anschrift, Leistungsdatum)", (await page.isDisabled("#sl-pdf")) && (await page.textContent("#sl-checks")).includes("Leistungsdatum") && (await page.textContent("#sl-checks")).includes("Anschrift des Kunden"));
await fill("#sl-service", "01.12. – 12.12.2026");
await fill("#sl-cu-street", "Allee 2");
await fill("#sl-cu-zip", "54321");
await fill("#sl-cu-city", "Kundenort");
await page.check("#sl-cu-private");
await page.check("#sl-property");
await page.check("#sl-labor");
R.check("Rechnung vollständig → PDF möglich", !(await page.isDisabled("#sl-pdf")), await page.textContent("#sl-checks"));
await page.waitForTimeout(600);
await page.screenshot({ path: "test-results/plan/rechnung-dialog.png" });
[dl] = await Promise.all([page.waitForEvent("download"), page.click("#sl-pdf")]);
await dl.saveAs("test-results/plan/rechnung.pdf");
const pdf = readFileSync("test-results/plan/rechnung.pdf").toString("latin1");
R.check("Rechnung-PDF: Nummer, Leistungszeitraum, Steuernr., Hinweise im Text", pdf.includes("RE-") && pdf.includes("Leistungszeitraum") && pdf.includes("12/345/67890") && pdf.includes("aufzubewahren") && pdf.includes("Arbeitskosten"));
R.check("Rechnung-PDF: eigenes Logo enthalten, kein Wasserzeichen", pdf.includes("/Subtype /Image") && !pdf.includes("betreiber-wasserzeichen") && (pdf.match(/\/Subtype \/Image/g) ?? []).length === 1);
try { execFileSync("pdftoppm", ["-png", "-r", "70", "-f", "1", "-l", "1", "test-results/plan/rechnung.pdf", "test-results/plan/rechnung-seite"]); } catch { /* optional */ }

// Doppelte Nummer wird gesperrt
await page.click("#sl-new-rechnung");
R.check("Neue Rechnung bekommt die nächste Nummer", (await page.inputValue("#sl-number")) === invNo.replace(/001$/, "002"));
R.check("„+ Rechnung“ übernimmt automatisch die Daten aus dem Angebot", (await page.inputValue("#sl-cu-name")) === "Kunde AG" && (await page.inputValue("#sl-subject")) === "Klimatisierung Halle Ost" && (await page.textContent("#sl-tab-positionen")).includes("(3)"));
await fill("#sl-number", invNo);
R.check("Doppelte Rechnungsnummer gesperrt", (await page.textContent("#sl-checks")).includes("schon vergeben"));
// Gespeichert auf dem Gerät
await page.click("#sl-close");
await page.reload();
await page.waitForSelector("#pl-panel section");
await page.click("#pl-sales-open");
await page.click("#sl-tab-firma");
R.check("Nach Neuladen: Firmendaten und 3 Dokumente noch da (nur lokal)", (await page.locator("#sl-doc option").count()) === 4 && (await page.inputValue("#sl-c-name")) === "Muster Kälte GmbH");
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
