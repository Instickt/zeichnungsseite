// Browser-Prüfung Schritt 19: Planstände
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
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
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const pipe = (id, y) => ({ id, type: "pipe", points: [{ x: 0, y }, { x: 5000, y }], kind: "kaelte-saug", label: "", color: "#1565c0", diameter: null, dimension: "Cu 12×1", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: null, endDeviceId: null });
await page.evaluate((e) => window.__plan.editor.commit("Bestand", (p) => { p.meta.name = "Halle Nord"; p.pages[0].elements.push(e); }), pipe("r1", 0));
await page.fill("#pl-meta-revision", "A"); await page.press("#pl-meta-revision", "Tab");
R.check("Aktueller Stand wird angezeigt", (await page.textContent("#pl-rev-current")).includes("Stand A"));
R.check("Nächster Stand wird vorgeschlagen (B)", (await page.inputValue("#pl-rev-next")) === "B");
await page.fill("#pl-rev-note", "Erste Planung Kältemittel");
await page.click("#pl-rev-freeze");
let p = await proj();
R.check("Stand A abgeschlossen, jetzt Stand B", p.revisions.length === 1 && p.revisions[0].revision === "A" && p.revisions[0].note === "Erste Planung Kältemittel" && p.meta.revision === "B");

// Weiterarbeiten an B: Rohr ändern und neues Rohr
await page.evaluate((e) => window.__plan.editor.commit("Änderung", (pp) => { const pg = pp.pages[0]; pg.elements[0].dimension = "Cu 15×1"; pg.elements.push(e); }), pipe("r2", 2000));
p = await proj();
R.check("Abgeschlossener Stand bleibt unverändert", p.revisions[0].pages[0].elements.length === 1 && p.revisions[0].pages[0].elements[0].dimension === "Cu 12×1");
R.check("Vergleich zeigt Änderungen seit Stand A", (await page.textContent("#pl-panel")).includes("1 neu, 1 geändert, 0 entfernt"));

// doppelte Bezeichnung verhindert
await page.fill("#pl-rev-next", "A");
await page.click("#pl-rev-freeze");
R.check("Schon vergebene Bezeichnung wird abgelehnt", (await page.textContent("#pl-panel")).includes("schon vergeben") && (await proj()).revisions.length === 1);

// Stand A als eigene Datei
const [dl] = await Promise.all([page.waitForEvent("download"), page.click(".pl-rev-save")]);
await dl.saveAs("test-results/plan/stand-a.planung.json");
const fa = JSON.parse(readFileSync("test-results/plan/stand-a.planung.json", "utf8"));
R.check("Stand A als Datei: richtiger Name und Inhalt", /_Stand-A_/.test(dl.suggestedFilename()) && fa.project.meta.revision === "A" && fa.project.pages[0].elements.length === 1, dl.suggestedFilename());

// PDF mit Änderungstabelle
await page.click("#pl-export-open");
await page.waitForSelector("#pl-export[open] #pl-exp-canvas");
const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#pl-exp-pdf")]);
await dl2.saveAs("test-results/plan/plan-staende.pdf");
await page.click("#pl-exp-close");
const text = execFileSync("pdftotext", ["test-results/plan/plan-staende.pdf", "-"]).toString();
R.check("Dateiname des PDF nennt Stand B", /_Stand-B_/.test(dl2.suggestedFilename()), dl2.suggestedFilename());
execFileSync("pdftoppm", ["-png", "-r", "90", "-singlefile", "test-results/plan/plan-staende.pdf", "test-results/plan/plan-staende"]);
void text;

// Inhalt von A übernehmen (rückgängig machbar)
await page.click(".pl-rev-restore");
p = await proj();
R.check("Inhalt von Stand A als Arbeitsstand übernommen, Stand bleibt B", p.pages[0].elements.length === 1 && p.pages[0].elements[0].dimension === "Cu 12×1" && p.meta.revision === "B");
await page.click("#pl-undo");
p = await proj();
R.check("Rückgängig stellt Stand B wieder her", p.pages[0].elements.length === 2);

// Neuladen
await page.waitForTimeout(800);
await page.reload();
await page.waitForFunction(() => window.__plan.editor.project.revisions.length === 1);
R.check("Planstände bleiben nach Neuladen erhalten", (await page.textContent("#pl-panel")).includes("Erste Planung Kältemittel"));

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
