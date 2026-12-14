// Browser-Prüfung Schritt 33: Mittellinie, Symmetrielinie und Schnitt (Platte) – Zeichenfläche, Blatt, Export
import { launch, openApp, reporter, dragMm, project } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await buildPlate(page);
const fill = async (id, v) => { await page.fill(`#${id}`, v); await page.press(`#${id}`, "Enter"); await page.waitForTimeout(60); };

R.check("Gruppe „Linien“ mit drei Werkzeugen", await page.isVisible('[data-tool="center"]') && await page.isVisible('[data-tool="symmetry"]') && await page.isVisible('[data-tool="section"]'));

// Mittellinie senkrecht durch die Kantenmitten
await page.click('[data-tool="center"]');
await dragMm(page, [60, 0], [60, 50.8]);
let p = await project(page);
R.check("Mittellinie angelegt, rastet an Kantenmitten ein", p.lines.length === 1 && p.lines[0].type === "center" && p.lines[0].a.x === 60 && p.lines[0].b.y === 50.8, JSON.stringify(p.lines));
R.check("Eigenschaften der Mittellinie im Panel", await page.isVisible("#rl-ax") && (await page.textContent("#refline-section")).includes("Mittellinie"));
await fill("rl-by", "55");
R.check("Ende y per Eingabe geändert", (await project(page)).lines[0].b.y === 55);

// Symmetrielinie waagrecht
await page.click('[data-tool="symmetry"]');
await dragMm(page, [0, 25.4], [120, 25.4]);
p = await project(page);
R.check("Symmetrielinie angelegt", p.lines.length === 2 && p.lines[1].type === "symmetry");
R.check("Symmetriezeichen auf der Zeichenfläche", (await page.locator("#canvas-host .refline-sym").count()) === 4);

// Schnitt waagrecht durch die Bohrungsmitten
await page.click('[data-tool="section"]');
await dragMm(page, [20, 25.4], [100, 26]);
p = await project(page);
const sec = p.lines.find((l) => l.type === "section");
R.check("Schnittverlauf waagrecht, über das Teil verlängert", sec && sec.a.y === 25.4 && sec.b.y === 25.4 && sec.a.x === -5 && sec.b.x === 125, JSON.stringify(sec));
R.check("Panel: „Schnittverlauf A–A“ mit Lage 25,4", (await page.textContent("#refline-section")).includes("Schnittverlauf A–A") && (await page.inputValue("#rl-pos")) === "25,4");
R.check("Zeichenfläche: Buchstaben A und Pfeile", (await page.locator("#canvas-host .refline-letter").count()) === 2 && (await page.locator("#canvas-host .refline-head").count()) === 2);
await page.click("#rl-flip");
R.check("Blickrichtung umkehren", (await project(page)).lines.find((l) => l.type === "section").flip === true);
await page.click("#rl-flip");
// Zweiter waagrechter Schnitt ersetzt den ersten
await page.click('[data-tool="section"]');
await dragMm(page, [10, 40], [110, 40]);
p = await project(page);
R.check("Je Richtung ein Schnitt: neuer ersetzt den alten", p.lines.filter((l) => l.type === "section").length === 1 && p.lines.find((l) => l.type === "section").a.y === 40);
await page.click("#btn-undo");
R.check("Rückgängig stellt den alten Schnittverlauf her", (await project(page)).lines.find((l) => l.type === "section").a.y === 25.4);
// Senkrechter Schnitt B–B
await page.click('[data-tool="section"]');
await dragMm(page, [100, 25.4], [100, 45]);
p = await project(page);
R.check("Senkrechter Schnitt B–B", p.lines.filter((l) => l.type === "section").length === 2 && (await page.textContent("#refline-section")).includes("B–B"));

// Modellbrowser
const tree = await page.textContent("#model-browser");
R.check("Modellbrowser: Ordner „Linien und Schnitte“", tree.includes("Linien und Schnitte") && tree.includes("Schnitt A–A") && tree.includes("Symmetrielinie") && tree.includes("Mittellinie"));

// Auswahl + Löschen über die Zeichenfläche
await page.click('[data-tool="select"]');
await page.keyboard.press("Escape");
const n0 = (await project(page)).lines.length;
await page.evaluate(() => { const { editor } = window.__app; editor.select(editor.project.lines[0].id); });
await page.click("#rl-delete");
R.check("Löschen entfernt die Linie", (await project(page)).lines.length === n0 - 1);
await page.click("#btn-undo");
R.check("Rückgängig bringt sie zurück", (await project(page)).lines.length === n0);

// Zeichnung
await page.keyboard.press("Escape");
await page.click("#btn-sheet");
await page.waitForSelector("#sheet-preview svg");
const sv = await page.textContent("#sheet-preview");
R.check("Blatt: „Schnitt A–A“ statt Vorderansicht", sv.includes("Schnitt A–A") && !sv.includes("Vorderansicht"));
R.check("Blatt: „Schnitt B–B“ statt Seitenansicht", sv.includes("Schnitt B–B") && !sv.includes("Seitenansicht von links"));
R.check("Blatt: Draufsicht bleibt", sv.includes("Draufsicht"));
const letters = await page.$$eval("#sheet-preview svg text", (ts) => ts.map((t) => t.textContent).filter((x) => x === "A" || x === "B").length);
R.check("Blatt: Kennbuchstaben an den Schnittverläufen", letters === 4, String(letters));
R.check("Blatt: Schraffur vorhanden", (await page.locator("#sheet-preview svg line").count()) > 80);
await page.screenshot({ path: "test-results/schnitt-blatt.png" });
await page.waitForFunction(() => !document.getElementById("btn-export-pdf")?.disabled);
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
const file = "test-results/exports/schnitt.pdf";
await dl.saveAs(file);
R.check("PDF exportiert, Wasserzeichen geprüft", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
const txt = execFileSync("pdftotext", [file, "-"], { encoding: "utf8" });
R.check("PDF enthält Schnitt A–A und B–B", txt.includes("Schnitt A") && txt.includes("Schnitt B"));
await page.click("#btn-sheet-close");

// Speichern/Öffnen
const saved = await page.evaluate(() => JSON.stringify(window.__app.editor.project));
writeFileSync("test-results/exports/schnitt.zeichnung.json", saved);
await page.evaluate(() => { const { editor } = window.__app; editor.select(null); });
await page.setInputFiles("#file-open", "test-results/exports/schnitt.zeichnung.json");
await page.waitForTimeout(300);
p = await project(page);
R.check("Datei öffnen: Linien wieder da", p.lines.length === n0 && p.lines.some((l) => l.type === "symmetry"));
await page.screenshot({ path: "test-results/schnitt-flaeche.png" });

// Scheibe: Linien-Werkzeuge ausgeblendet
await page.click("#btn-part-disc");
R.check("Scheibe: Linien-Werkzeuge ausgeblendet", !(await page.isVisible('[data-tool="section"]')));
await page.click("#btn-part-plate");

// Handy
const m = await openApp(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await m.page.setInputFiles("#file-open", "test-results/exports/schnitt.zeichnung.json");
await m.page.waitForTimeout(300);
R.check("Handy: Linien auf der Zeichenfläche", (await m.page.locator("#canvas-host .refline").count()) >= 3);
await m.page.screenshot({ path: "test-results/schnitt-handy.png" });
R.check("Keine JavaScript-Fehler", errors.length === 0 && m.errors.length === 0, [...errors, ...m.errors].join(" | "));
await browser.close();
process.exit(R.finish());
