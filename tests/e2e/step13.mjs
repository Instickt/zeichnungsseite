// Browser-Prüfung Schritt 13: Leitungsplanung – Bereiche, Hallenplan, Maßstab, Messen, Speichern
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
const requests = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("request", (r) => requests.push(r.url()));
const base = new globalThis.URL(URL);

// Zeichnung -> Leitungsplanung über die Bereichsleiste
await page.goto(URL);
await page.click("#area-plan");
await page.waitForSelector("#pl-panel section");
R.check("Bereich Leitungsplanung erreichbar und markiert", (await page.getAttribute("#area-plan", "aria-current")) === "page");

const scr = (x, y) => page.evaluate(([x, y]) => {
  const { canvas } = window.__plan;
  const r = canvas.svg.getBoundingClientRect();
  const s = canvas.viewport.toScreen({ x, y });
  return { x: r.left + s.x, y: r.top + s.y };
}, [x, y]);
async function drag(from, to) {
  const a = await scr(...from), b = await scr(...to);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
}
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));

// Hallenplan laden
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
let p = await proj();
const pg = () => p.pages.find((x) => x.id === p.activePageId);
R.check("Plan geladen, gesperrt, Maßstab noch offen", pg().background.widthPx === 2000 && pg().background.locked === true && pg().calibration === null);
R.check("Fehlender Maßstab wird deutlich angezeigt", (await page.textContent("#pl-status-scale")).includes("Maßstab fehlt") && (await page.textContent("#pl-panel")).includes("Kein Maßstab festgelegt"));

// Messen ohne Maßstab
await page.uncheck("#pl-snap");
await page.click('[data-ptool="measure"]');
await drag([100, -100], [1900, -100]);
R.check("Ohne Maßstab: Länge als unbekannt gekennzeichnet", (await page.textContent("#pl-canvas-host")).includes("Länge unbekannt"));

// Maßstab über bekanntes Maß
await page.click('[data-ptool="calibrate"]');
await drag([100, -950], [1100, -950]);
await page.fill("#pl-cal-len", "20");
await page.click("#pl-cal-ok");
p = await proj();
R.check("Maßstab festgelegt (20 mm je Bildpunkt)", Math.abs(pg().calibration.mmPerPx - 20) < 0.2, JSON.stringify(pg().calibration));
const label = await page.textContent("#pl-canvas-host");
R.check("Messstrecke zeigt jetzt 36 m", label.includes("36 m"), label);
await page.selectOption("#pl-unit", "cm");
R.check("Einheit umstellbar (cm)", (await page.textContent("#pl-canvas-host")).includes("3.600 cm"));
await page.selectOption("#pl-unit", "m");

// Rückgängig/Wiederholen
await page.click("#pl-undo"); // Einheit
await page.click("#pl-undo"); // Einheit
await page.click("#pl-undo"); // Maßstab
p = await proj();
R.check("Rückgängig nimmt den Maßstab zurück", pg().calibration === null);
await page.click("#pl-redo");
p = await proj();
R.check("Wiederholen setzt ihn wieder", pg().calibration !== null);

// Projektdaten
await page.fill("#pl-meta-name", "Lüftung Halle 3"); await page.press("#pl-meta-name", "Tab");
await page.fill("#pl-meta-object", "Musterstraße 1"); await page.press("#pl-meta-object", "Tab");
await page.fill("#pl-meta-revision", "B"); await page.press("#pl-meta-revision", "Tab");
p = await proj();
R.check("Projektdaten gespeichert", p.meta.name === "Lüftung Halle 3" && p.meta.object === "Musterstraße 1" && p.meta.revision === "B");

// Speichern als Datei
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#pl-save")]);
await dl.saveAs("test-results/plan/projekt.planung.json");
const saved = JSON.parse(readFileSync("test-results/plan/projekt.planung.json", "utf8"));
R.check("Datei enthält Projekt und Originalplan", /Lueftung_Halle_3_Stand-B_\d{4}-\d{2}-\d{2}\.planung\.json/.test(dl.suggestedFilename()) && Object.values(saved.assets)[0].startsWith("data:image/png"), dl.suggestedFilename());

// Neu laden: lokale Sicherung
await page.waitForTimeout(800);
await page.reload();
await page.waitForFunction(() => window.__plan.editor.project.meta.name === "Lüftung Halle 3", null, { timeout: 5000 }).catch(() => {});
p = await proj();
R.check("Nach Neuladen wiederhergestellt (lokal)", p.meta.name === "Lüftung Halle 3" && pg().background !== null && pg().elements.length === 1, JSON.stringify({ n: p.meta.name, bg: !!pg().background, e: pg().elements.length }));

// Foto in der Leitungsplanung (kein eigener Bereich mehr)
R.check("Kein eigener Bereich „Fotoplanung“ mehr", (await page.locator("#area-photo").count()) === 0 && !(await page.textContent(".areas")).includes("Fotoplanung"));
await page.click("#pl-add-page");
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.check("#pl-bg-photo");
await page.waitForFunction(() => window.__plan.editor.page.kind === "photo");
R.check("Foto-Werkzeuge im Hintergrund-Abschnitt", (await page.textContent("#pl-panel")).includes("Bild drehen, ausrichten und entzerren"));
await page.click('[data-ptool="calibrate"]');
await drag([100, -950], [1100, -950]);
await page.fill("#pl-cal-len", "5 m"); await page.click("#pl-cal-ok");
R.check("Foto mit Maßstab: Warnung zur Perspektive", (await page.textContent("#pl-panel")).includes("Foto nicht entzerrt"));

// PDF-Plan mit Planmaßstab
await page.click("#pl-add-page");
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.pdf");
await page.waitForFunction(() => window.__plan.editor.page.background !== null, null, { timeout: 20000 });
p = await proj();
R.check("PDF als Plan geladen", pg().background.source === "pdf" && pg().background.widthPx >= 3000, JSON.stringify(pg().background));
await page.fill("#pl-pdf-scale", "100"); await page.click("#pl-pdf-scale-ok");
p = await proj();
// 300 mm auf dem Papier bei 1:100 = 30 m
const k = pg().calibration.mmPerPx;
const pdfPxFor300mm = (300 / 25.4) * 72 / pg().background.pdfPtPerPx;
R.check("Planmaßstab 1:100 ergibt 30 m für 300 mm Papier", Math.abs(pdfPxFor300mm * k - 30000) < 1, String(pdfPxFor300mm * k));

// Datenschutz: keine fremden Server
const foreign = requests.filter((u) => new globalThis.URL(u).host !== base.host && !u.startsWith("data:") && !u.startsWith("blob:"));
R.check("Keine Anfragen an fremde Server", foreign.length === 0, foreign.join(", "));
await page.screenshot({ path: "test-results/plan/desktop.png" });

// Mobil: große Bedienelemente
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
m.on("pageerror", (e) => errors.push(e.message));
await m.goto(new globalThis.URL("planung.html", URL).href);
await m.waitForSelector("#pl-panel section", { state: "attached" });
const small = await m.evaluate(() => [...document.querySelectorAll(".toolbar button, .areas .area, .bkb-qa button, .bkb-tab")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
R.check("Mobil: Knöpfe mindestens 44 px hoch", small === 0, String(small));
await m.screenshot({ path: "test-results/plan/mobil.png" });

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
