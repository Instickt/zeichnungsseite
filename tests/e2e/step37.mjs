// Browser-Prüfung Schritt 37: 2D und 3D laufen getrennt; die Zeichnung hat gemeinsame Einstellungen
// und zeigt wahlweise Ansichten aus 2D oder aus dem 3D-Modell.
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
const PI = Math.PI;
const v1 = 200 * 100 * 15 - 4 * PI * 25 * 15 - 4 * (25 - PI * 25 / 4) * 15;

await page.setInputFiles("#file-open", FIX + "grundplatte.zeichnung.json");
await page.click("#tab-3d");
await page.waitForSelector("#w3-create");
await idle();
await page.click("#w3-create");
await idle();
R.check("3D-Modell merkt sich die übernommene 2D-Grundform", await page.evaluate(() => !!window.__app.editor.project.model3d.source));
await page.click("[data-add3d=sketch]");
await idle();
await page.click("#w3-sk-add-circle");
await idle();
await setField("#w3-sk0-x", "100");
await setField("#w3-sk0-y", "50");
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
let P = await props();
R.check("Bolzen im 3D: Höhe 45", close(P.bbox[1][2], 45, 1e-4));

// 2D bleibt unberührt: keine 3D-Kanten in der 2D-Ansicht
await page.click("#tab-start");
await page.waitForTimeout(300);
R.check("2D-Ansicht zeigt nur die 2D-Konstruktion (keine 3D-Kanten)", await page.evaluate(() => !document.querySelector("[data-testid=m3d-overlay]")));

// 2D ändern: 3D bleibt, bis man neu übernimmt
await page.fill("#meta-thickness", "20");
await page.press("#meta-thickness", "Enter");
await page.click("#tab-3d");
P = await props();
R.check("Dicke in 2D auf 20: 3D-Modell bleibt unverändert (Höhe 45)", close(P.bbox[1][2], 45, 1e-4) && close(P.volume, v1 + PI * 100 * 30, 0.02));
await page.click(".w3-node >> nth=0");
await idle();
R.check("Hinweis: 2D wurde seit der Übernahme geändert", await page.isVisible("#w3-outdated") && await page.isEnabled("#w3-resync"));
await page.click("#w3-resync");
P = await props();
R.check("„Aus 2D neu übernehmen“: Dicke 20, Bolzen sitzt oben (Höhe 50)", close(P.bbox[1][2], 50, 1e-4) && close(P.volume, v1 / 15 * 20 + PI * 100 * 30, 0.02));
R.check("danach kein Hinweis mehr, Knopf aus", !(await page.isVisible("#w3-outdated")) && !(await page.isEnabled("#w3-resync")));
await page.keyboard.press("Control+z");
P = await props();
R.check("Rückgängig: wieder die alte Grundform (Höhe 45)", close(P.bbox[1][2], 45, 1e-4));
await page.keyboard.press("Control+y");
P = await props();

// Zeichnung aus dem 3D-Bereich: gleiche Einstellungen, Ansichten aus 3D
await page.click("#btn-3d-sheet");
await page.waitForFunction(() => (document.querySelector("#sheet-preview svg")?.textContent ?? "").includes("verdeckte Kanten gestrichelt"), null, { timeout: 60000 });
let t = await sheetText();
R.check("Zeichnung (aus 3D): Vorder-, Drauf-, Seitenansicht", t.includes("Vorderansicht") && t.includes("Draufsicht") && t.includes("Seitenansicht von links"));
R.check("Zeichnung: Höhe mit Bolzen (50) bemaßt", /(^|[^\d,])50([^\d,]|$)/.test(t) && t.includes("200"));
R.check("Zeichnung: Schritt mit Maßen gelistet (Kreis Ø20, Höhe 30)", t.includes("Kreis Ø20 bei 100 / 50") && t.includes("Höhe 30"));
R.check("Zeichnung: Auswahl „Ansichten“ steht auf 3D", (await page.inputValue("#sel-views")) === "3d");
const hidden = await page.evaluate(() => document.querySelectorAll("#sheet-preview svg polyline[stroke-dasharray]").length);
R.check("Zeichnung: verdeckte Kanten gestrichelt vorhanden", hidden > 0, String(hidden));
await page.selectOption("#sel-format", "A3");
await page.waitForTimeout(200);
await page.locator("#sheet-preview").screenshot({ path: "test-results/step37-zeichnung.png" });
const btn = page.locator("#export-buttons button", { hasText: "PDF" });
const [dl] = await Promise.all([page.waitForEvent("download"), btn.first().click()]);
await dl.saveAs("test-results/exports/zeichnung3d.pdf");
R.check("PDF-Export der 3D-Zeichnung (Wasserzeichen wird beim Export geprüft)", readFileSync("test-results/exports/zeichnung3d.pdf").subarray(0, 5).toString() === "%PDF-");
// auf 2D umschalten: gleiche Einstellungen (A3), Ansichten aus 2D
await page.selectOption("#sel-views", "2d");
await page.waitForTimeout(300);
t = await sheetText();
R.check("Ansichten aus 2D: ohne 3D-Ansichten, ohne Warnung", !t.includes("Ansichten aus dem 3D-Modell") && !t.includes("NICHT dargestellt"));
R.check("Blattformat gilt für beide (A3 bleibt)", (await page.inputValue("#sel-format")) === "A3");
await page.click("#btn-sheet-close");
// 2D-Knopf öffnet dasselbe Blatt mit denselben Einstellungen
await page.click("#tab-start");
await page.click("#btn-sheet");
R.check("Zeichnung aus 2D: dieselben Einstellungen (A3, Ansichten 2D)", (await page.inputValue("#sel-format")) === "A3" && (await page.inputValue("#sel-views")) === "2d");
await page.click("#btn-sheet-close");

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
