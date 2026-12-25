// Browser-Prüfung Schritt 17: Stückliste
import { launch, reporter, URL, skipStartChoice } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
skipStartChoice(browser);
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");

// Bestand per Programm anlegen (Zeichnen ist in Schritt 14/15 geprüft): 6 m Rohr Cu 12×1, Kanal mit Knick, Gerät
await page.evaluate(() => {
  const ed = window.__plan.editor;
  ed.commit("Testbestand", (p) => {
    const pg = p.pages[0];
    pg.elements.push(
      { id: "r1", type: "pipe", points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 2000 }], kind: "kaelte-saug", label: "", color: "#1565c0", diameter: null, dimension: "Cu 12×1", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: null, endDeviceId: null },
      { id: "r2", type: "pipe", points: [{ x: 0, y: 500 }, { x: 800, y: 500 }], kind: "kondensat", label: "", color: "#00838f", diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: null, endDeviceId: null },
      { id: "k1", type: "duct", points: [{ x: 0, y: 3000 }, { x: 5000, y: 3000 }, { x: 5000, y: 6000 }], medium: "zuluft", label: "", color: "#1e88e5", shape: "rect", width: 400, height: 300, diameter: null, basis: "inner", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" } },
      { id: "g1", type: "device", at: { x: 0, y: 0 }, rotation: 0, kind: "wandgeraet", label: "WG 1", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#1565c0", note: "" },
    );
  });
});
await page.click("#pl-bom-open");
await page.waitForSelector("#pl-bom[open] .pl-bom-table");
const txt = () => page.textContent("#pl-bom");
let t = await txt();
R.check("Stückliste öffnet mit Gruppen", ["Rohrleitungen", "Luftkanäle", "Formteile", "Geräte"].every((g) => t.includes(g)));
const fullText = (r) => r.textContent + " " + [...r.querySelectorAll("input")].map((i) => i.value).join(" ");
const rowText = (needle) => page.evaluate((n) => { const ft = (r) => r.textContent + " " + [...r.querySelectorAll("input")].map((i) => i.value).join(" "); return [...document.querySelectorAll("#pl-bom tbody tr")].map(ft).find((t) => t.includes(n)) ?? ""; }, needle);
const rowQty = (needle) => page.evaluate((n) => [...document.querySelectorAll("#pl-bom tbody tr")].find((r) => r.textContent.includes(n))?.querySelector(".pl-bom-qty")?.value ?? null, needle);
R.check("Kältemittel: 6 m berechnet", (await rowQty("Kältemittel Saugleitung")) === "6" && (await rowText("Kältemittel Saugleitung")).includes("berechnet"));
R.check("Kondensat: Maß offen, als offen markiert", (await rowText("Kondensatleitung")).includes("Maß offen") && (await rowText("Kondensatleitung")).includes("offen"));
R.check("Kanal 8 m, Bogen aus Richtungswechsel", (await rowQty("Luftkanal rechteckig")) === "8" && (await rowText("Bogen (aus Richtungswechsel)")).includes("90°"));
R.check("Gerät mit offenem Hersteller/Typ", (await rowText("WG 1")).includes("Hersteller/Typ offen"));
R.check("Hinweis: ohne Preise, ohne Zuschläge", t.includes("ohne Preise") && t.includes("keine Zuschläge"));
R.check("Keine Preisspalte", !(await page.evaluate(() => [...document.querySelectorAll("#pl-bom thead th")].some((th) => /preis|€/i.test(th.textContent)))));

// Menge von Hand ändern
const qid = await page.evaluate(() => [...document.querySelectorAll("#pl-bom tbody tr")].find((r) => r.textContent.includes("Kondensatleitung")).querySelector(".pl-bom-qty").id);
await page.fill(`#${qid}`, "1,5"); await page.press(`#${qid}`, "Tab");
R.check("Menge von Hand geändert (mit berechnetem Wert daneben)", (await rowQty("Kondensatleitung")) === "1,5" && (await rowText("Kondensatleitung")).includes("von Hand geändert") && (await rowText("Kondensatleitung")).includes("berechnet: 0,8"));
await page.click("#pl-bom .pl-bom-reset");
R.check("Zurück auf automatische Menge", (await rowQty("Kondensatleitung")) === "0,8");

// Position ergänzen
await page.fill("#bom-new-text", "Rohrschelle");
await page.fill("#bom-new-spec", "für Cu 12");
await page.fill("#bom-new-qty", "12");
await page.click("#bom-new-add");
R.check("Manuelle Position ergänzt", (await rowText("Rohrschelle")).includes("von Hand"));
await page.fill("#bom-new-text", "Kondensatpumpe");
await page.fill("#bom-new-qty", "");
await page.click("#bom-new-add");
R.check("Manuelle Position ohne Menge = offen", (await rowText("Kondensatpumpe")).includes("offen"));

// Position weglassen
await page.evaluate(() => { const cb = [...document.querySelectorAll("#pl-bom tbody tr")].find((r) => r.textContent.includes("WG 1")).querySelector('input[type="checkbox"]'); cb.click(); });
R.check("Position weglassen (durchgestrichen)", await page.evaluate(() => [...document.querySelectorAll("#pl-bom tbody tr")].find((r) => r.textContent.includes("WG 1")).classList.contains("excluded")));
await page.screenshot({ path: "test-results/plan/stueckliste.png" });

// CSV
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#pl-bom-csv")]);
await dl.saveAs("test-results/plan/stueckliste.csv");
const csv = readFileSync("test-results/plan/stueckliste.csv", "utf8");
R.check("CSV: Dateiname, BOM, Semikolon, deutsche Zahlen", /_Stueckliste\.csv$/.test(dl.suggestedFilename()) && csv.charCodeAt(0) === 0xfeff && csv.includes('"Rohrschelle";"für Cu 12";"12";"Stk"') && csv.includes('"0,8"'), dl.suggestedFilename());
R.check("CSV ohne weggelassene Position", !csv.includes("WG 1"));

// Speichern im Projekt (Neuladen)
await page.click("#pl-bom-close");
await page.waitForTimeout(800);
await page.reload();
await page.waitForFunction(() => window.__plan.editor.project.bom.manual.length === 2);
R.check("Ergänzungen und Ausschlüsse bleiben im Projekt", await page.evaluate(() => Object.values(window.__plan.editor.project.bom.overrides).some((o) => o.excluded)));

// Mobil
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await m.goto(new globalThis.URL("planung.html", URL).href);
await m.waitForSelector("#pl-panel section", { state: "attached" });
await m.click("#pl-bom-open");
await m.waitForSelector("#pl-bom[open]");
const box = await m.locator("#pl-bom").boundingBox();
R.check("Mobil: Stückliste bildschirmfüllend", box.width >= 380);
await m.screenshot({ path: "test-results/plan/stueckliste-mobil.png" });

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
