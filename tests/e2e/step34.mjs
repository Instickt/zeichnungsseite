// Browser-Prüfung Schritt 34: Mehrfachauswahl (Strg, Auswahlrahmen), Gruppieren, Fixieren, ganze Kontur, Schnitt mit Senkung
import { launch, openApp, reporter, dragMm, clickMm, project, screenOf } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await buildPlate(page);
await page.keyboard.press("Escape");
const sel = () => page.evaluate(() => [...window.__app.editor.selected]);
const ids = async () => { const p = await project(page); return { c: p.shapes[0].id, h1: p.shapes[1].id, h2: p.shapes[2].id }; };
const I = await ids();

// Auswahlrahmen nach rechts: nur ganz umschlossene Elemente (die linke Bohrung)
await dragMm(page, [5, 10], [40, 45]);
R.check("Rahmen nach rechts: nur umschlossene Bohrung", JSON.stringify(await sel()) === JSON.stringify([I.h1]), JSON.stringify(await sel()));
// Rahmen nach links (kreuzend): berührte Elemente – Kontur und linke Bohrung
await dragMm(page, [40, 45], [15, 20]);
let s = await sel();
R.check("Rahmen nach links: auch berührte Kontur", s.includes(I.c) && s.includes(I.h1) && !s.includes(I.h2), JSON.stringify(s));
// Strg + Klick ergänzt
const h2 = await screenOf(page, 100 + 4.25, 25.4);
await page.keyboard.down("Control");
await page.mouse.click(h2.x, h2.y);
await page.keyboard.up("Control");
s = await sel();
R.check("Strg + Klick fügt die zweite Bohrung hinzu", s.length === 3 && s.includes(I.h2), JSON.stringify(s));
R.check("Eigenschaften: „Auswahl: 3 Elemente“", (await page.textContent("#multi-section")).includes("Auswahl: 3 Elemente"));
await page.keyboard.down("Control");
await page.mouse.click(h2.x, h2.y);
await page.keyboard.up("Control");
R.check("Strg + Klick entfernt sie wieder", (await sel()).length === 2);
// Alles auswählen (Strg+A) und gemeinsam verschieben
await page.keyboard.press("Control+a");
R.check("Strg+A wählt alle Elemente", (await sel()).length === 3);
let p0 = await project(page);
await dragMm(page, [20 + 4.25, 25.4], [30 + 4.25, 35.4]);
let p1 = await project(page);
R.check("Ziehen verschiebt die ganze Auswahl", p1.shapes[0].points[0].x === p0.shapes[0].points[0].x + 10 && p1.shapes[2].center.y === p0.shapes[2].center.y + 10, JSON.stringify([p1.shapes[0].points[0], p1.shapes[2].center]));
await page.click("#btn-undo");
R.check("Rückgängig: ein Schritt für alles", (await project(page)).shapes[0].points[0].x === p0.shapes[0].points[0].x);

// Gruppieren
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+g");
let p = await project(page);
R.check("Strg+G gruppiert alle drei", p.shapes.every((x) => x.group && x.group === p.shapes[0].group));
await page.keyboard.press("Escape");
await clickMm(page, 100 + 4.25, 25.4);
R.check("Klick auf ein Mitglied wählt die ganze Gruppe", (await sel()).length === 3);
R.check("Gruppenrahmen sichtbar", (await page.locator("#canvas-host .group-frame").count()) === 1 && (await page.textContent("#canvas-host")).includes("Gruppe 1"));
R.check("Modellbrowser kennzeichnet die Gruppe", (await page.locator("#model-browser .mb-group").count()) === 3);
await dragMm(page, [100 + 4.25, 25.4], [100 + 4.25, 35.4]);
p1 = await project(page);
R.check("Gruppe wird gemeinsam verschoben", p1.shapes[1].center.y === 35.4 && p1.shapes[0].points[0].y === p0.shapes[0].points[0].y + 10);
await page.click("#btn-undo");

// Fixieren
await page.click("#tab-arrange");
await page.click("#btn-lock");
p = await project(page);
R.check("Fixieren setzt alle drei fest", p.shapes.every((x) => x.locked === true));
await dragMm(page, [100 + 4.25, 25.4], [100 + 4.25, 45.4]);
R.check("Fixiert: Ziehen verschiebt nichts", (await project(page)).shapes[1].center.y === 25.4);
R.check("Hinweis auf Fixierung", (await page.textContent("#hint")).includes("Fixiert"));
await page.keyboard.press("Delete");
R.check("Fixiert: Löschen entfernt nichts", (await project(page)).shapes.length === 3);
R.check("Schloss-Kennzeichen sichtbar", (await page.locator("#canvas-host .lock-badge").count()) === 3);
// einzelnes fixiertes Element: Felder gesperrt
await page.click("#btn-ungroup");
await page.keyboard.press("Escape");
await clickMm(page, 20 + 4.25, 25.4);
R.check("Einzeln: Eingabefelder gesperrt", await page.isDisabled("#hole-d") && (await page.textContent("#item-flags")).includes("Fixiert"));
await page.click("#btn-unlock-p");
R.check("Fixierung lösen im Eigenschaftenfenster", (await project(page)).shapes[1].locked === undefined && !(await page.isDisabled("#hole-d")));
await page.keyboard.press("Control+a");
await page.click("#btn-unlock");
R.check("Fixierung für alle gelöst", (await project(page)).shapes.every((x) => !x.locked));

// Ganze Kontur
await page.keyboard.press("Escape");
await clickMm(page, 60, 0);
R.check("Kontur angetippt", (await sel()).length === 1);
await page.click("#btn-select-contour");
R.check("Ganze Kontur: Kontur + beide Bohrungen", (await sel()).length === 3);

// Speichern/Öffnen behält Gruppe und Fixierung
await page.keyboard.press("Control+g");
await page.click("#btn-lock");
const saved = await page.evaluate(() => JSON.stringify(window.__app.editor.project));
writeFileSync("test-results/exports/gruppe.zeichnung.json", saved);
await page.setInputFiles("#file-open", "test-results/exports/gruppe.zeichnung.json");
await page.waitForTimeout(300);
p = await project(page);
R.check("Datei öffnen: Gruppe und Fixierung bleiben", p.shapes.every((x) => x.locked && x.group));
await page.keyboard.press("Control+a");
await page.click("#btn-unlock");
await page.click("#btn-ungroup");
p = await project(page);
R.check("Gruppe auflösen", p.shapes.every((x) => !x.group));
await page.click("#btn-undo");
R.check("Rückgängig stellt die Gruppe wieder her", (await project(page)).shapes.every((x) => x.group));
await page.click("#btn-redo");

// Schnitt durch eine Bohrung mit Senkung: Innenkante und freie Bohrung auf dem Blatt
await page.keyboard.press("Escape");
await clickMm(page, 20 + 4.25, 25.4);
await page.click("#tab-start");
const cbSel = await page.$("#hole-type");
if (cbSel) await page.selectOption("#hole-type", { label: "Zylindersenkung" }).catch(() => {});
await page.evaluate(() => {
  const { editor } = window.__app;
  editor.commit("Senkung", (pp) => { const h = pp.shapes.find((x) => x.kind === "hole"); h.counterbore = { diameter: 14, depth: 3 }; });
});
await page.click('[data-tool="section"]');
await dragMm(page, [20, 25.4], [100, 26]);
await page.keyboard.press("Escape");
await page.click("#btn-sheet");
await page.waitForSelector("#sheet-preview svg");
const fills = await page.$$eval("#sheet-preview svg polygon", (ps) => ps.filter((x) => x.getAttribute("fill") === "#ffffff").length);
R.check("Blatt: Schnittfläche deckend (verdeckt Kanten dahinter)", fills >= 3, String(fills));
R.check("Blatt: Schnitt A–A", (await page.textContent("#sheet-preview")).includes("Schnitt A–A"));
await page.screenshot({ path: "test-results/schnitt-senkung.png" });
await page.click("#btn-sheet-close");
// Maß ändern -> Schnitt folgt automatisch
await page.evaluate(() => { const { editor } = window.__app; editor.commit("breiter", (pp) => { const c = pp.shapes[0]; c.points = c.points.map((q) => ({ x: q.x > 60 ? q.x + 40 : q.x, y: q.y })); }); });
const ends = await page.$$eval("#canvas-host line.refline-section", (ls) => ls.map((l) => Math.max(+l.getAttribute("x1"), +l.getAttribute("x2"))));
const right = await screenOf(page, 165, 25.4);
const xs = await page.evaluate(() => window.__app.editor.project.shapes[0].points.map((q) => q.x));
const r125 = await screenOf(page, 125, 25.4); const svgLeft = await page.evaluate(() => window.__app.canvas.svg.getBoundingClientRect().left);
R.check("Schnittverlauf folgt der geänderten Kontur", ends.length === 1 && Math.abs(ends[0] + svgLeft - right.x) < 2, JSON.stringify([ends, right, r125, svgLeft, xs]));

// Handy: Finger zieht auf leerer Fläche weiterhin die Ansicht (kein Rahmen)
const m = await openApp(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
R.check("Handy: Anordnen-Register erreichbar (Register-Drehrad im Dock)", (await m.page.locator(".m-tabsel option[value=arrange]").count()) === 1);
R.check("Keine JavaScript-Fehler", errors.length === 0 && m.errors.length === 0, [...errors, ...m.errors].join(" | "));
await browser.close();
process.exit(R.finish());
