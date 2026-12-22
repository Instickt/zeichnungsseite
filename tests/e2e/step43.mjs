// Browser-Prüfung Schritt 43: Messen im 3D-CAD (Knopf „Messen“ und Taste M) – Kante zu Kante,
// Radius einer Bohrungskante, Fläche zu Fläche (Winkel), Fläche einzeln. Werte exakt am Volumenkörper.
import { launch, openApp, reporter } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const at = (x, y, z) => page.evaluate(([x, y, z]) => { const v = window.__app.ws3d.viewer; const q = v.toScreen([x, y, z]); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, [x, y, z]);
const tap = async (x, y, z) => { const s = await at(x, y, z); await page.mouse.click(s.x, s.y); await idle(); };
const measureOn = () => page.evaluate(() => window.__app.ws3d.measure.on);
const waitResult = (n) => page.waitForFunction((n) => document.querySelectorAll(".w3-measure-item dl").length === n, n, { timeout: 30000 });
const text = (sel) => page.textContent(sel).catch(() => "");

// Quader 100 × 60 × 20 im 3D-CAD, Bohrung Ø10 bei 30 / 30
await page.click("#area-3d");
await page.waitForSelector("#w3-create");
await idle();
await page.click("#w3-sk-add-rect");
await idle();
for (const [k, val] of [["x", "50"], ["y", "30"], ["w", "100"], ["h", "60"]]) await setField(`#w3-sk0-${k}`, val);
await setField("#w3-height", "20");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
await page.click("[data-add3d=hole]");
await idle();
await setField("#w3-x", "30");
await setField("#w3-y", "30");
await setField("#w3-diameter", "10");
await page.evaluate(() => document.activeElement?.blur());
await page.click("[data-view3d=iso]");
await idle();

// Taste M schaltet Messen ein
await page.keyboard.press("m");
R.check("Taste M: Messen an, Knopf gedrückt", await measureOn() && (await page.getAttribute("#btn-3d-measure", "aria-pressed")) === "true");
R.check("Messen: Hinweis „Noch nichts gewählt“", await page.isVisible("#w3-measure-empty"));

// Kante zu Kante: senkrechte Kanten vorn links und vorn rechts
await tap(0, 0, 10);
await tap(100, 0, 10);
await waitResult(2);
let t1 = await text("[data-testid=measure-item-0]");
R.check("Kante 1: gerade Kante, Länge 20 mm, Richtung z", /Gerade Kante/.test(t1) && /Länge20 mm/.test(t1) && /[+−]z/.test(t1), t1);
await page.waitForSelector("#w3-measure-pair");
let pair = await text("#w3-measure-pair");
R.check("Kante zu Kante: kürzester Abstand 100 mm, Winkel 0°, Abstand der Parallelen 100 mm", /Kürzester Abstand100 mm/.test(pair) && /Winkel0°/.test(pair) && /Abstand der Parallelen100 mm/.test(pair), pair);
await page.screenshot({ path: "test-results/step43-kante-kante.png" });

// Drittes Element beginnt eine neue Messung: Oberseite, dann Vorderseite -> 90°
await tap(70, 45, 20);
await waitResult(1);
t1 = await text("[data-testid=measure-item-0]");
R.check("Drittes Antippen: neue Messung, Oberseite = ebene Fläche 6.000 mm² minus Bohrung", /Ebene Fläche/.test(t1) && t1.includes(`${(6000 - Math.PI * 25).toLocaleString("de-DE", { maximumFractionDigits: 2 })} mm²`) && /\+z/.test(t1), t1);
await tap(60, 0, 10);
await waitResult(2);
pair = await text("#w3-measure-pair");
R.check("Fläche zu Fläche: Oberseite ⟂ Vorderseite, Winkel zwischen den Flächen 90°", /Winkel zwischen den Flächen90°/.test(pair), pair);

// Bohrungskante: Radius und Durchmesser  (nicht bei 35/30: dort trifft der Rand auf die Nahtkante des Zylinders)
await page.click("#w3-measure-clear");
R.check("„Neu messen“ leert die Auswahl", await page.isVisible("#w3-measure-empty"));
await tap(30, 35, 20);
await waitResult(1);
t1 = await text("[data-testid=measure-item-0]");
R.check("Bohrungskante: Radius R 5 mm, Ø 10 mm, Mittelpunkt 30 / 30 / 20", /R 5 mm/.test(t1) && /Ø 10 mm/.test(t1) && t1.includes("30 / 30 / 20"), t1);
// Fläche zu Kante: Oberseite + Kreiskante -> Abstand 0
await tap(80, 50, 20);
await waitResult(2);
pair = await text("#w3-measure-pair");
R.check("Kante zu Fläche: Abstand 0 mm (Kante liegt in der Oberseite), Achse steht senkrecht (90°)", /Kürzester Abstand0 mm/.test(pair) && /Winkel Achse zu Fläche90°/.test(pair), pair);
await page.screenshot({ path: "test-results/step43-radius.png" });

// Gleiches Element nochmals antippen nimmt es heraus
await tap(80, 50, 20);
await waitResult(1);
R.check("Gleiches Element nochmals: wird wieder abgewählt", (await page.locator(".w3-measure-item").count()) === 1);
// M beendet Messen; danach öffnet ein Kantenklick wieder Radius/Fase
await page.keyboard.press("m");
R.check("Taste M nochmals: Messen aus", !(await measureOn()) && (await page.getAttribute("#btn-3d-measure", "aria-pressed")) === "false");
await tap(0, 0, 10);
R.check("Nach dem Messen: Kante antippen zeigt wieder Radius/Fase", await page.isVisible("#w3-edgepop"));
await page.keyboard.press("Escape");
// Knopf im Menüband
await page.click("#btn-3d-measure");
R.check("Knopf „Messen“ im Menüband schaltet ein", await measureOn());
await page.keyboard.press("Escape");
R.check("Esc beendet Messen", !(await measureOn()));
R.check("Messen ändert das Modell nicht", await page.evaluate(() => window.__app.editor.project.model3d.features.length) === 2);

// Konstruktionsbaum: gewählter Schritt wird am Teil leicht hervorgehoben
const mark = () => page.evaluate(() => { const v = window.__app.ws3d.viewer; const o = v.model.getObjectByName("feature-mark"); return { key: v.featureKey, faces: v.featureKey ? v.featureKey.split(",").length : 0, visible: !!o, tris: o ? o.geometry.getIndex().count / 3 : 0 }; });
await page.click("[data-view3d=iso]");
await page.click(".w3-node >> nth=1");
await idle();
let mk = await mark();
const holeFaces = await page.evaluate((ids) => ids, mk.key);
R.check("Baum: „Bohrung“ gewählt – nur die Bohrungsfläche am Teil hervorgehoben", mk.visible && mk.faces >= 1 && mk.faces <= 2, JSON.stringify(mk));
await page.locator("#w3-view").screenshot({ path: "test-results/step44-baum-bohrung.png" });
await page.click(".w3-node >> nth=0");
await idle();
mk = await mark();
R.check("Baum: „Grundkörper“ gewählt – seine Flächen hervorgehoben (andere als bei der Bohrung)", mk.visible && mk.faces >= 6 && mk.key !== holeFaces, JSON.stringify({ faces: mk.faces }));
await page.locator("#w3-view").screenshot({ path: "test-results/step44-baum-grundkoerper.png" });
await page.click("#btn-3d-measure");
mk = await mark();
R.check("Beim Messen keine Baum-Hervorhebung (Messauswahl hat Vorrang)", !mk.visible);
await page.keyboard.press("Escape");
// Neuer Schritt: Hervorhebung folgt der Auswahl nach dem Neuberechnen
await page.click("[data-add3d=chamfer]"); await page.click("#w3-edge-all"); // oben: Erklärung, dann „für alle Kanten“
await idle();
await page.selectOption("#w3-edges", "top");
await idle();
await page.fill("#w3-size", "2"); await page.press("#w3-size", "Enter"); await idle();
mk = await mark();
R.check("Neue Fase gewählt: Fasenflächen hervorgehoben", mk.visible && mk.faces >= 4, JSON.stringify({ faces: mk.faces }));
await page.locator("#w3-view").screenshot({ path: "test-results/step44-baum-fase.png" });

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
