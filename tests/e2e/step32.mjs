// Browser-Prüfung Schritt 32: Scheibe (flaches Rundteil) – Eingaben, Prüfung, Zeichnung, Export
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project)));
const panelText = () => page.textContent("#panel");
const fill = async (id, v) => { await page.fill(`#${id}`, v); await page.press(`#${id}`, "Enter"); await page.waitForTimeout(60); };

await page.click("#btn-part-disc");
let p = await proj();
R.check("Knopf „Scheibe“ wechselt die Teileart", p.part === "disc" && (await page.getAttribute("#btn-part-disc", "aria-pressed")) === "true");
R.check("Platten-Werkzeuge ausgeblendet", !(await page.isVisible('[data-tool="hole"]')));
R.check("Ohne Werte: Außendurchmesser und Dicke als fehlend gemeldet", (await panelText()).includes("Scheibe: Außendurchmesser fehlt") && (await panelText()).includes("Dicke der Scheibe fehlt"));
R.check("Nichts erfunden: keine Maße gesetzt", p.disc.outerDiameter === null && p.meta.thickness === null);
R.check("Zeichenfläche zeigt Platzhalter „Außendurchmesser fehlt“", (await page.textContent("#canvas-host")).includes("Außendurchmesser fehlt"));

await fill("dc-D", "120");
await fill("dc-t", "12");
await fill("dc-et", "1");
await page.selectOption("#dc-eb-type", "radius");
await fill("dc-eb", "2");
await fill("dc-Dtol", "h11");
await page.check("#dc-b-on");
await fill("dc-bd", "40");
await fill("dc-btol", "H7");
await fill("dc-bet", "1");
await page.check("#dc-kw-on");
await fill("dc-kw", "12");
await fill("dc-kh", "43,3");
await page.click("#dc-h-add");
await fill("dc-h0-pcd", "90");
await fill("dc-h0-n", "6");
await fill("dc-h0-d", "9");
await fill("dc-h0-a", "0");
await page.selectOption("#dc-h0-sink", "flat");
await fill("dc-h0-sd", "15");
await fill("dc-h0-sdepth", "9");
await page.click("#dc-s-add");
await page.selectOption("#dc-s0-side", "bottom");
await fill("dc-s0-t", "3");
await fill("dc-s0-i", "100");
await fill("dc-s0-o", "120");
p = await proj();
R.check("Werte werden übernommen", p.disc.outerDiameter === 120 && p.meta.thickness === 12 && p.disc.bore.diameter === 40 && p.disc.bore.keyway.hubDim === 43.3 && p.disc.holeCircles[0].count === 6 && p.disc.steps[0].side === "bottom", JSON.stringify(p.disc).slice(0, 200));
R.check("Kante unten als Radius", p.disc.edgeBottom.type === "radius" && p.disc.edgeBottom.size === 2);
R.check("Lochkreis Flachsenkung gespeichert", p.disc.holeCircles[0].sink?.type === "flat" && p.disc.holeCircles[0].sink.depth === 9);
const missingLeft = (await page.textContent("#issues-h")).match(/\((\d+)\)/);
const issueText = await page.textContent(".issue-list");
R.check("Keine fehlenden Scheiben-Angaben mehr (nur Benennung/Werkstoff)", missingLeft?.[1] === "2" && issueText.includes("Benennung") && issueText.includes("Werkstoff") && !issueText.includes("Lochkreis"), issueText);

// Prüfungen
await fill("dc-h0-pcd", "115");
R.check("Bohrungen über dem Rand werden gemeldet", (await panelText()).includes("Lochkreis: Bohrungen ragen über den Außenrand"));
await fill("dc-h0-pcd", "50");
R.check("Bohrungen in der Mittelbohrung werden gemeldet", (await panelText()).includes("Lochkreis: Bohrungen schneiden die Mittelbohrung"));
await fill("dc-h0-pcd", "90");
await fill("dc-h0-n", "40");
R.check("Überschneidende Bohrungen werden gemeldet", (await panelText()).includes("Lochkreis: Bohrungen überschneiden sich"));
await fill("dc-h0-n", "6");
await fill("dc-h0-n", "2,5");
R.check("Ungültige Anzahl wird abgelehnt", (await page.textContent("#dc-err")).includes("ganze Zahl") && (await proj()).disc.holeCircles[0].count === 6);

// Modellbrowser
const tree = await page.textContent("#model-browser");
R.check("Modellbrowser zeigt Grundform, Mittelbohrung, Lochkreis, Absatz", tree.includes("Außenform") && tree.includes("Mittelbohrung") && tree.includes("Lochkreis 1") && tree.includes("Absatz 1 (unten)"));

// Zeichenfläche
const canvasText = await page.textContent("#canvas-host");
R.check("Zeichenfläche zeigt Draufsicht und Schnitt A–A", canvasText.includes("Draufsicht") && canvasText.includes("Schnitt A–A") && canvasText.includes("Ø 120"));
R.check("Sechs Lochkreisbohrungen + Senkungen gezeichnet", (await page.locator("#canvas-host circle.shape").count()) >= 12);

// Benennung + Werkstoff, dann Zeichnung
await fill("meta-title", "Flanschscheibe");
await fill("meta-material", "S235JR");
await page.click("#btn-sheet");
await page.waitForSelector("#sheet-preview svg");
const sv = await page.textContent("#sheet-preview");
R.check("Blatt: Draufsicht und Schnitt A–A", sv.includes("Draufsicht") && sv.includes("Schnitt A–A"));
R.check("Blatt: Außen-Ø mit Toleranz, Bohrung mit Passung", sv.includes("Ø120 h11") && sv.includes("Ø40 H7"));
R.check("Blatt: Lochkreis-Hinweis", sv.includes("6 × Ø9 durchgehend") && sv.includes("auf Lochkreis Ø90") && sv.includes("Flachsenkung Ø15 tief 9"));
R.check("Blatt: Passfedernut", sv.includes("d + t2 = 43,3") && sv.includes("Breite 12"));
R.check("Blatt: Fase und Radius", sv.includes("Fase 1 × 45°") && sv.includes("R2"));
R.check("Blatt: Dicke und Absatz bemaßt", /(^|\D)12(\D|$)/.test(sv) && sv.includes("Ø100"));
R.check("Blatt: Hinweis „in die Schnittebene gedreht“", sv.includes("in die Schnittebene gedreht"));
R.check("Blatt: Schraffur im Schnitt", (await page.locator("#sheet-preview svg line").count()) > 60);
await page.waitForFunction(() => !document.getElementById("btn-export-pdf")?.disabled);
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
const file = "test-results/exports/scheibe.pdf";
await dl.saveAs(file);
R.check("PDF exportiert, Wasserzeichen geprüft", (await page.textContent("#export-msg")).includes("Wasserzeichen in der Datei geprüft"));
const txt = execFileSync("pdftotext", [file, "-"], { encoding: "utf8" });
R.check("PDF enthält Schnitt A–A und Lochkreis", txt.includes("Schnitt A") && txt.includes("Lochkreis"));
await page.screenshot({ path: "test-results/scheibe-blatt.png" });
await page.click("#btn-sheet-close");

// Speichern/Öffnen-Rundlauf
const saved = await page.evaluate(() => { const { editor } = window.__app; return JSON.stringify(editor.project); });
writeFileSync("test-results/exports/scheibe.zeichnung.json", saved);
await page.setInputFiles("#file-open", "test-results/exports/scheibe.zeichnung.json");
await page.waitForTimeout(300);
p = await proj();
R.check("Datei öffnen: Scheibe vollständig wieder da", p.part === "disc" && p.disc.holeCircles[0].pcd === 90 && p.disc.bore.keyway.width === 12 && p.disc.steps[0].outer === 120);
// Rückgängig
await page.keyboard.press("Escape");
const before = (await proj()).disc.outerDiameter;
await fill("dc-D", "130");
await page.click("#btn-undo");
R.check("Rückgängig stellt Außendurchmesser wieder her", (await proj()).disc.outerDiameter === before);
await page.screenshot({ path: "test-results/scheibe-flaeche.png" });
await page.click("#btn-part-plate");
R.check("Zurück auf Platte: Plattenwerkzeuge wieder da", await page.isVisible('[data-tool="hole"]'));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
