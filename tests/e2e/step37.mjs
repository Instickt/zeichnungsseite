// Browser-Prüfung Schritt 37: 2D und 3D laufen getrennt. Ein 3D-Teil entsteht nur im 3D-CAD
// (Grundskizze + Höhe), die Zeichnung des 3D-Teils kommt immer aus dem 3D-Teil und wird automatisch
// ergänzt. Gemeinsam sind nur Blatt- und Schriftfeld-Einstellungen.
import { launch, openApp, reporter } from "./helpers.mjs";
import { readFileSync, mkdirSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const close = (a, b, t) => Math.abs(a - b) <= t;
const sheetText = () => page.evaluate(() => document.querySelector("#sheet-preview svg")?.textContent ?? "");
const model = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.model3d ?? null)));
const twoD = () => page.evaluate(() => { const p = JSON.parse(JSON.stringify(window.__app.editor.project)); delete p.model3d; delete p.meta; delete p.sheet; return JSON.stringify(p); });
const PI = Math.PI;

// 2D-Zeichnung offen (Grundplatte) – im 2D-Bereich gibt es keinen Weg ins 3D-Modell
await page.setInputFiles("#file-open", FIX + "grundplatte.zeichnung.json");
await page.waitForTimeout(200);
R.check("2D-Bereich: keine 3D-Befehle sichtbar", !(await page.isVisible("#tab-3d")) && (await page.locator("#btn-3d-open").count()) === 0);
R.check("2D-Bereich: keine 3D-Kanten in der Zeichenfläche", await page.evaluate(() => !document.querySelector("[data-testid=m3d-overlay]")));

// ---------- Neues 3D-Teil im 3D-CAD ----------
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
R.check("3D-CAD: „Neues 3D-Teil“ mit leerer Grundskizze, nichts aus der 2D-Zeichnung übernommen",
  (await page.textContent("#w3-props")).includes("Neues 3D-Teil") && (await model()) === null && (await page.locator("#w3-sk0-x").count()) === 0);
R.check("Grundebene mit Raster direkt in der 3D-Ansicht, Rechteck-Werkzeug aktiv", await page.isVisible("#w3-view #w3-sksvg") && (await page.locator("#w3-sksvg .w3-skgrid-part").count()) > 0 && (await page.getAttribute("#w3-sk-rect", "aria-pressed")) === "true");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
R.check("Erstellen ohne Skizze/Höhe: nichts erfunden, kein 3D-Teil angelegt", (await model()) === null && await page.isVisible("#w3-missing"));

// Rechteck auf der Grundebene ziehen, Maße danach genau eintragen
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const a = await toScreen(10, 10), b = await toScreen(60, 40);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
await idle();
R.check("Rechteck gezogen: Felder für Lage und Größe gefüllt", (await page.inputValue("#w3-sk0-w")) !== "" && (await page.inputValue("#w3-sk0-h")) !== "");
for (const [k, val] of [["x", "60"], ["y", "40"], ["w", "120"], ["h", "80"], ["r", "0"]]) await setField(`#w3-sk0-${k}`, val);
const st = await page.evaluate(() => window.__app.ws3d.last?.status ?? []);
R.check("Höhe fehlt: Hinweis statt erfundener Höhe", st[0]?.ok === false && /Höhe/.test(st[0].message) && await page.isVisible("#w3-missing"), st[0]?.message);
await page.fill("#w3-height", "20"); await page.press("#w3-height", "Tab"); await idle(); // nur eintragen (Enter würde das Teil erstellen)
let P = await props();
R.check("Vorschau: Quader 120 × 80 × 20 exakt", P && close(P.volume, 120 * 80 * 20, 1e-6) && close(P.bbox[1][2] - P.bbox[0][2], 20, 1e-6), P && P.volume.toFixed(3));
R.check("Noch nichts gespeichert, solange nicht bestätigt", (await model()) === null);
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
const m = await model();
R.check("3D-Teil erstellt: Grundkörper aus eigener Skizze (nicht aus 2D)", m?.source?.spec?.kind === "solid" && m.features[0].mode === "sketch" && m.features[0].shapes.length === 1);
R.check("Konstruktionsbaum mit Grundkörper", (await page.locator(".w3-node").count()) === 1);

// Bolzen per Skizze auf der Oberseite
await page.click("[data-add3d=sketch]");
await idle();
await page.click("#w3-sk-add-circle");
await idle();
await setField("#w3-sk0-x", "60");
await setField("#w3-sk0-y", "40");
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
P = await props();
R.check("Bolzen Ø20 × 30 aufgesetzt: Höhe 50, Volumen exakt", close(P.bbox[1][2], 50, 1e-4) && close(P.volume, 120 * 80 * 20 + PI * 100 * 30, 0.02), P.volume.toFixed(3));

// Grundskizze nachträglich im 3D ändern: Bolzen wandert mit
await page.click(".w3-node >> nth=0");
await idle();
R.check("Grundkörper im 3D-CAD bearbeitbar (Höhe + Skizze), kein „aus 2D übernehmen“", await page.isVisible("#w3-height") && await page.isVisible("#w3-sk0-w") && (await page.locator("#w3-resync").count()) === 0);
await setField("#w3-height", "25");
P = await props();
R.check("Grundhöhe 20 → 25: Bolzen sitzt weiter oben auf (Höhe 55)", close(P.bbox[1][2], 55, 1e-4) && close(P.volume, 120 * 80 * 25 + PI * 100 * 30, 0.02));

// 2D ändern beeinflusst das 3D-Teil nicht
await page.click("#area-2d");
await page.fill("#meta-thickness", "40");
await page.press("#meta-thickness", "Enter");
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
P = await props();
R.check("Dicke in der 2D-Zeichnung geändert: 3D-Teil bleibt unverändert", close(P.bbox[1][2], 55, 1e-4));

// ---------- Zeichnung aus dem 3D-Teil ----------
await page.click("#btn-3d-sheet");
await page.waitForFunction(() => (document.querySelector("#sheet-preview svg")?.textContent ?? "").includes("verdeckte Kanten gestrichelt"), null, { timeout: 60000 });
let t = await sheetText();
R.check("Zeichnung (3D-CAD): Vorder-, Drauf-, Seitenansicht aus dem 3D-Teil", t.includes("Vorderansicht") && t.includes("Draufsicht") && t.includes("Seitenansicht von links"));
R.check("Zeichnung: Außenmaße 120 und 55 bemaßt", /(^|[^\d,])120([^\d,]|$)/.test(t) && /(^|[^\d,])55([^\d,]|$)/.test(t));
R.check("Zeichnung: keine Liste der Konstruktionsschritte auf dem Blatt", !t.includes("Schritte des 3D-Modells") && !t.includes("Grundskizze Rechteck") && !t.includes("Grundform:"));
await page.locator("#sheet-preview").screenshot({ path: "test-results/step37-zeichnung-ohne-schritte.png" });
R.check("Zeichnung: keine Auswahl „Ansichten aus 2D“ mehr", (await page.locator("#sel-views").count()) === 0);
R.check("Zeichnung: Schriftfeld-Angaben direkt im 3D-CAD eintragbar", await page.isVisible("#sh3-title") && await page.isVisible("#sh3-material"));
await page.fill("#sh3-title", "Lagerbock");
await page.press("#sh3-title", "Tab");
await page.waitForTimeout(300);
t = await sheetText();
R.check("Benennung erscheint im Schriftfeld", t.includes("Lagerbock"));
const hidden = await page.evaluate(() => document.querySelectorAll("#sheet-preview svg polyline[stroke-dasharray]").length);
R.check("Zeichnung: verdeckte Kanten gestrichelt vorhanden", hidden > 0, String(hidden));
await page.selectOption("#sel-format", "A3");
await page.waitForTimeout(300);
await page.locator("#sheet-preview").screenshot({ path: "test-results/step37-zeichnung.png" });
const btn = page.locator("#export-buttons button", { hasText: "PDF" });
const [dl] = await Promise.all([page.waitForEvent("download"), btn.first().click()]);
await dl.saveAs("test-results/exports/zeichnung3d.pdf");
R.check("PDF-Export der 3D-Zeichnung", readFileSync("test-results/exports/zeichnung3d.pdf").subarray(0, 5).toString() === "%PDF-");
await page.click("#btn-sheet-close");

// Zeichnung wird automatisch ergänzt: Bohrung im 3D -> neu im Blatt
await page.click("#btn-3d-sheet");
await page.waitForSelector("#sheet-preview svg");
const pathCount = () => page.evaluate(() => document.querySelectorAll("#sheet-preview svg polyline, #sheet-preview svg path").length);
const before = await pathCount();
await page.click("#btn-sheet-close");
await page.click("[data-add3d=hole]");
await idle();
await setField("#w3-x", "20");
await setField("#w3-y", "20");
await setField("#w3-diameter", "10");
await page.click("#btn-3d-sheet");
await page.waitForFunction((n) => document.querySelectorAll("#sheet-preview svg polyline, #sheet-preview svg path").length > n, before, { timeout: 60000 }).catch(() => {});
const after = await pathCount();
R.check("Neue Bohrung im 3D-Teil: Zeichnung automatisch ergänzt (mehr Linien in den Ansichten)", after > before, `${before} → ${after}`);
await page.click("#btn-sheet-close");

// 2D-Zeichnung: eigenes Blatt (nur 2D), gleiche Blatteinstellungen und Schriftfeld
await page.click("#area-2d");
await page.click("#btn-sheet");
await page.waitForTimeout(300);
t = await sheetText();
R.check("Zeichnung aus 2D: keine 3D-Ansichten", !t.includes("verdeckte Kanten gestrichelt") && !t.includes("Abmessungen L × B × H"));
R.check("Blattformat und Schriftfeld gelten für beide (A3, Lagerbock)", (await page.inputValue("#sel-format")) === "A3" && t.includes("Lagerbock"));
await page.click("#btn-sheet-close");

// „Neues Teil“ im 3D-CAD: nur das 3D-Teil wird verworfen, die 2D-Zeichnung bleibt
const before2d = await twoD();
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.click("#btn-3d-new");
await page.waitForSelector("#w3-create");
await idle();
R.check("„Neues Teil“: 3D-Teil verworfen, Assistent leer", (await model()) === null && (await page.inputValue("#w3-height")) === "");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
R.check("Sofort „Erstellen“ ohne Angaben: kein Teil aus altem Stand", (await model()) === null);
R.check("2D-Zeichnung bleibt unberührt", (await twoD()) === before2d);
await page.keyboard.press("Control+z");
await idle();
R.check("Rückgängig: 3D-Teil wieder da", (await model())?.features?.length === 3);

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
