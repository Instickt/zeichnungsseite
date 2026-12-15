// Browser-Prüfung Schritt 7: Speichern, Öffnen, Wiederherstellen, Fehlermeldungen, Datenschutz
import { launch, reporter, URL } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// alle Netzwerkanfragen mitschreiben (Datenschutz-Prüfung)
const foreign = [];
page.on("request", (r) => { if (new globalThis.URL(r.url()).host !== new globalThis.URL(URL).host && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) foreign.push(r.url()); });
const posts = [];
page.on("request", (r) => { if (r.method() !== "GET") posts.push(`${r.method()} ${r.url()}`); });

await page.goto(URL);
await page.waitForSelector("svg.drawing-svg");
R.check("Start ohne Anmeldung, ohne Cookie-/Login-Dialog", (await page.locator("input[type=password]").count()) === 0);
await buildPlate(page);
// Vorschlag + Skizze ergänzen, damit alle Ebenen gespeichert werden
await page.click('[data-tool="sketch"]');
const box = await page.locator("svg.drawing-svg").boundingBox();
await page.mouse.move(box.x + 100, box.y + 100); await page.mouse.down(); await page.mouse.move(box.x + 160, box.y + 140, { steps: 5 }); await page.mouse.up();
await page.click('[data-tool="select"]');
const before = await page.evaluate(() => JSON.stringify(window.__app.editor.project));
R.check("Status zeigt ungespeicherte Änderungen", (await page.textContent("#status-saved")).includes("Ungespeicherte"));

const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save")]);
await dl.saveAs("test-results/exports/projekt.zeichnung.json");
R.check("Speichern lädt Projektdatei herunter", dl.suggestedFilename() === "Halteplatte.zeichnung.json", dl.suggestedFilename());
R.check("Status danach „Gespeichert“", (await page.textContent("#status-saved")) === "Gespeichert");

// Neues Projekt
await page.click("#btn-new");
await page.click("#btn-new-yes");
R.check("„Neu“ leert die Zeichnung", await page.evaluate(() => window.__app.editor.project.shapes.length === 0));

// Datei wieder öffnen
await page.setInputFiles("#file-open", "test-results/exports/projekt.zeichnung.json");
await page.waitForFunction(() => window.__app.editor.project.shapes.length > 0);
const after = await page.evaluate(() => JSON.stringify(window.__app.editor.project));
// inhaltlicher Vergleich (Reihenfolge der Felder egal)
const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
R.check("Geöffnetes Projekt ist inhaltlich identisch mit dem gespeicherten", JSON.stringify(canon(JSON.parse(after))) === JSON.stringify(canon(JSON.parse(before))));
await page.click("#btn-sheet");
const sheet = await page.textContent("#sheet-preview");
R.check("Nach dem Öffnen: Zeichnung mit allen Maßen", sheet.includes("120") && sheet.includes("Ø8,5") && sheet.includes("Halteplatte"));
await page.click("#btn-sheet-close");
// Weiterbearbeiten nach dem Öffnen
await page.evaluate(() => { const e = window.__app.editor; e.select(e.project.shapes.find((s) => s.kind === "hole").id); });
await page.fill("#hole-d", "10"); await page.press("#hole-d", "Enter");
R.check("Weiterbearbeiten nach dem Öffnen funktioniert", await page.evaluate(() => window.__app.editor.project.shapes.find((s) => s.kind === "hole").diameter === 10));

// Fehlerhafte Datei öffnen
writeFileSync("test-results/exports/kaputt.json", "{ das ist kein projekt");
await page.setInputFiles("#file-open", "test-results/exports/kaputt.json");
await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("Öffnen fehlgeschlagen"));
R.check("Kaputte Datei: verständliche Fehlermeldung", (await page.textContent("#toast")).includes("kein lesbares JSON"), await page.textContent("#toast"));
R.check("Kaputte Datei ändert die Zeichnung nicht", await page.evaluate(() => window.__app.editor.project.shapes.length > 0));

// Automatische Sicherung: Seite neu laden
await page.waitForTimeout(600);
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const restored = await page.evaluate(() => window.__app.editor.project);
R.check("Nach Neuladen ist der letzte Stand wiederhergestellt", restored.shapes.find((s) => s.kind === "hole")?.diameter === 10);
R.check("Hinweis auf Wiederherstellung", (await page.textContent("#toast")).includes("wiederhergestellt"));

// Datenschutz: keine Anfragen an fremde Server, keine Uploads
R.check("Keine Anfragen an fremde Server", foreign.length === 0, foreign.join(", "));
R.check("Keine Daten an den Server gesendet (nur GET)", posts.length === 0, posts.join(", "));
const cookies = await ctx.cookies();
R.check("Keine Cookies gesetzt", cookies.length === 0, JSON.stringify(cookies));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
