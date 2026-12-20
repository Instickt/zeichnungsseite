// Browser-Prüfung Schritt 92: EÜR (unauffälliger Knopf bei der Rechnung). Rechnung übernehmen, PDF-Beleg im Browser
// lesen (nichts hochgeladen), prüfen/bestätigen, Ergebnis, PDF erst ohne offene Punkte.
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { jsPDF } from "jspdf";
const OUT = process.env.SHOTS ?? "test-results/plan";
mkdirSync(OUT, { recursive: true });
// Test-Beleg (Eingangsrechnung) mit echtem Text
const pdf = new jsPDF();
["Kaelte Handel GmbH", "Rechnungsnummer: LI-4711", "Rechnungsdatum 14.03.2026", "Nettobetrag 1.200,00 EUR", "zzgl. 19 % MwSt 228,00 EUR", "Gesamtbetrag 1.428,00 EUR"].forEach((t, i) => pdf.text(t, 20, 30 + i * 10));
writeFileSync(`${OUT}/beleg-test.pdf`, Buffer.from(pdf.output("arraybuffer")));

const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const requests = [];
page.on("request", (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(new globalThis.URL(URL).origin)) requests.push(r.url()); });
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => {
  localStorage.removeItem("bkbcadx-euer-v1"); localStorage.removeItem("bkbcadx-sales-docs-v1");
  localStorage.setItem("bkbcadx-company-v1", JSON.stringify({ name: "Muster Klima", owner: "Max Muster", street: "Weg 1", zip: "12345", city: "Musterstadt", taxNo: "12/345/67890", accent: "#0b5cad" }));
});
await page.click("#pl-sales-open");
R.check("EÜR-Knopf ohne Rechnung unsichtbar", !(await page.isVisible("#sl-euer")));
await page.click("#sl-new-rechnung");
R.check("Bei einer Rechnung: kleiner EÜR-Knopf sichtbar", await page.isVisible("#sl-euer"));
await page.click("#sl-tab-positionen");
await page.click("#sl-add-pos");
await page.fill("#sl-pos-qty-0", "2"); await page.press("#sl-pos-qty-0", "Tab");
await page.fill("#sl-pos-title-0", "Montage Split-Gerät");
await page.fill("#sl-pos-price-0", "500"); await page.press("#sl-pos-price-0", "Tab");
await page.screenshot({ path: `${OUT}/euer-knopf.png` });
await page.click("#sl-euer");
await page.waitForSelector("#pl-euer[open]");
R.check("EÜR-Dialog offen, Angebot/Rechnung geschlossen", !(await page.isVisible("#pl-sales")));
R.check("PDF gesperrt (Angaben fehlen)", await page.isDisabled("#eu-pdf"));
await page.click("#eu-from-invoices");
R.check("Eigene Rechnung übernommen (1000 € netto)", (await page.inputValue("#eu-net-0")) === "1.000,00");
await page.click("#eu-paid-doc-0");
await page.setInputFiles("#eu-pdf-out", `${OUT}/beleg-test.pdf`);
await page.waitForSelector("#eu-row-1.eu-check", { timeout: 15000 });
R.check("Beleg gelesen: Nr. LI-4711, 1.200,00 netto, gelb markiert", (await page.inputValue("#eu-nr-1")) === "LI-4711" && (await page.inputValue("#eu-net-1")) === "1.200,00");
R.check("Prüfliste: „bitte prüfen“", (await page.textContent("#eu-checks")).includes("bitte prüfen"));
await page.fill("#eu-activity", "Klima- und Kältetechnik");
await page.screenshot({ path: `${OUT}/euer-beleg-pruefen.png` });
await page.click("#eu-ok-1");
await page.click("#eu-paid-doc-1");
await page.selectOption("#eu-cat-1", "waren");
const txt = await page.textContent("#eu-sum");
// Einnahmen 1000 + 190 USt = 1190; Ausgaben 1200 + 228 Vorsteuer = 1428; Verlust 238
R.check("Ergebnis: Einnahmen 1.190, Ausgaben 1.428, Verlust 238", txt.includes("1.190,00") && txt.includes("1.428,00") && txt.includes("Verlust") && txt.includes("238,00"), txt);
R.check("Angaben vollständig, PDF frei", (await page.textContent("#eu-checks")).includes("Angaben vollständig") && await page.isEnabled("#eu-pdf"));
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/euer-uebersicht.png` });
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#eu-pdf")]);
const p = `${OUT}/${dl.suggestedFilename()}`; await dl.saveAs(p);
R.check("PDF gespeichert (EUER_2026.pdf)", dl.suggestedFilename() === "EUER_2026.pdf" && readFileSync(p).subarray(0, 4).toString() === "%PDF");
R.check("Beleg nicht gespeichert, nur Zahlen", !(await page.evaluate(() => localStorage.getItem("bkbcadx-euer-v1"))).includes("JVBER"));
R.check("Nichts an fremde Server geschickt", requests.length === 0, requests.join(" "));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
