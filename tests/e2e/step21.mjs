// Browser-Prüfung Schritt 21: Montageplanung
import { launch, reporter, setBrand, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await setBrand(ctx);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => window.__plan.editor.commit("Bestand", (p) => {
  p.meta.name = "Halle West";
  p.pages[0].elements.push(
    { id: "g1", type: "device", at: { x: 0, y: 0 }, rotation: 0, kind: "kassette", label: "KS 1", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#1565c0", note: "" },
    { id: "r1", type: "pipe", points: [{ x: 0, y: 0 }, { x: 8000, y: 0 }], kind: "kaelte-fluessig", label: "", color: "#6a1b9a", diameter: null, dimension: "Cu 6×1", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: "g1", endDeviceId: null },
  );
}));
await page.waitForFunction(() => window.__plan);
await page.click("#pl-asm-open");
await page.waitForSelector("#pl-asm[open]");
await page.click("#pl-asm-suggest");
let a = await page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project.assembly)));
R.check("Vorschläge aus der Planung (nur vorhandene Bauteile)", a.steps.map((s) => s.title).join("|") === "Geräte setzen und befestigen|Kältemittelleitungen verlegen" && a.steps[0].scope === "KS 1");
R.check("Vorschläge ohne Termin und Personal, als offen gemeldet", a.steps.every((s) => !s.start && s.crew === null) && (await page.textContent("#pl-asm")).includes("Termin offen"));

await page.fill("#asm-0-start", "2026-12-15");
await page.fill("#asm-0-end", "2026-12-16");
await page.fill("#asm-0-crew", "2"); await page.press("#asm-0-crew", "Tab");
await page.fill("#asm-0-staff", "Team A"); await page.press("#asm-0-staff", "Tab");
await page.fill("#asm-0-note", "Hebebühne bestellen"); await page.press("#asm-0-note", "Tab");
await page.click("#pl-asm-add");
await page.fill("#asm-2-title", "Dichtheitsprüfung"); await page.press("#asm-2-title", "Tab");
a = await page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project.assembly)));
R.check("Termin, Personal, Notiz eingetragen; eigener Schritt ergänzt", a.steps[0].start === "2026-12-15" && a.steps[0].end === "2026-12-16" && a.steps[0].crew === 2 && a.steps[0].staff === "Team A" && a.steps[0].note === "Hebebühne bestellen" && a.steps[2].title === "Dichtheitsprüfung");
// Reihenfolge ändern
await page.locator("#pl-asm .pl-asm-step").nth(2).locator("button[aria-label='nach oben']").click();
a = await page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project.assembly)));
R.check("Reihenfolge änderbar", a.steps[1].title === "Dichtheitsprüfung");
await page.check("#asm-0-done");
a = await page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project.assembly)));
R.check("Schritt als erledigt markierbar", a.steps[0].done === true);
await page.fill("#pl-asm-notes", "Zufahrt über Tor 3"); await page.press("#pl-asm-notes", "Tab");
await page.screenshot({ path: "test-results/plan/montage.png" });

// CSV
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#pl-asm-csv")]);
await dl.saveAs("test-results/plan/montage.csv");
const csv = readFileSync("test-results/plan/montage.csv", "utf8");
R.check("CSV Montageplan", /_Montageplan\.csv$/.test(dl.suggestedFilename()) && csv.includes('"Geräte setzen und befestigen";"KS 1";"15.12.2026";"16.12.2026";"2";"Team A"') && csv.includes("Zufahrt über Tor 3"));

// PDF mit Stückliste
const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#pl-asm-pdf")]);
await dl2.saveAs("test-results/plan/montage.pdf");
const txt = execFileSync("pdftotext", ["-layout", "test-results/plan/montage.pdf", "-"]).toString();
const info = execFileSync("python3", ["-I", "-c", `
import sys, re, pypdf
r = pypdf.PdfReader(sys.argv[1])
print(len(r.pages), [len(re.findall(r"/I\\d+\\s+Do", pg.get_contents().get_data().decode("latin-1"))) for pg in r.pages])
`, "test-results/plan/montage.pdf"]).toString().trim();
R.check("PDF: Montageplan und Stückliste, jede Seite mit Firmenlogo", txt.includes("Montageplan – Halle West") && txt.includes("Stückliste – Halle West") && txt.includes("Hebebühne bestellen") && /^2 \[1, 1\]$/.test(info), info);
R.check("PDF: offene Angaben als „offen“", txt.includes("offen"));
execFileSync("pdftoppm", ["-png", "-r", "60", "-f", "1", "-l", "1", "-singlefile", "test-results/plan/montage.pdf", "test-results/plan/montage-pdf"]);

// Export-Dialog: Montageplan anhängen
await page.click("#pl-asm-close");
await page.click("#pl-export-open");
await page.waitForSelector("#pl-export[open] #pl-exp-asm");
await page.check("#pl-exp-asm");
const [dl3] = await Promise.all([page.waitForEvent("download"), page.click("#pl-exp-pdf")]);
await dl3.saveAs("test-results/plan/plan-montage.pdf");
const t3 = execFileSync("pdftotext", ["test-results/plan/plan-montage.pdf", "-"]).toString();
R.check("Planexport mit angehängtem Montageplan", t3.includes("Montageplan – Halle West"));

// Neuladen
await page.click("#pl-exp-close");
await page.waitForTimeout(800);
await page.reload();
await page.waitForFunction(() => window.__plan.editor.project.assembly.steps.length === 3);
R.check("Montageplanung bleibt nach Neuladen erhalten", await page.evaluate(() => window.__plan.editor.project.assembly.notes === "Zufahrt über Tor 3"));

// Mobil
const m = await ctx.newPage();
await m.setViewportSize({ width: 390, height: 844 });
await m.goto(new globalThis.URL("planung.html", URL).href);
await m.waitForFunction(() => window.__plan?.editor);
await m.click("#pl-asm-open");
await m.waitForSelector("#pl-asm[open]");
const overflow = await m.evaluate(() => { const d = document.querySelector("#pl-asm .pl-bom-body"); return d.scrollWidth - d.clientWidth; });
R.check("Mobil: Montageplanung ohne seitliches Scrollen", overflow <= 1, String(overflow));
await m.screenshot({ path: "test-results/plan/montage-mobil.png" });

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
