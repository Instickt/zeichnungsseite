// Browser-Prüfung Schritt 38: Kanten auf dem 3D-Teil antippen, Radius/Fase direkt anlegen; Name „bkbCAD X“ oben links
import { launch, openApp, reporter, URL as APP } from "./helpers.mjs";
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const status = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.status ?? []); };
const close = (a, b, t) => Math.abs(a - b) <= t;
const screen = (x, y, z) => page.evaluate(([x, y, z]) => {
  const v = window.__app.ws3d.viewer, c = v.camera;
  const p = new c.position.constructor(x, y, z).project(c);
  const r = v.renderer.domElement.getBoundingClientRect();
  return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
}, [x, y, z]);
const PI = Math.PI;

// Name oben links auf allen Seiten
for (const pg of ["", "planung.html", "kuehllast.html"]) {
  const p2 = await browser.newPage();
  await p2.goto(new URL(pg || "index.html", APP).href);
  const t = (await p2.textContent(".bkb-brand")).trim();
  R.check(`Name oben links „bkbCAD X“ (${pg || "index.html"})`, t === "bkbCAD X", t);
  await p2.close();
}

// Gehäuse-Grundkörper im 3D-CAD skizzieren: Rechteck 150 × 100, Höhe 60
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
await page.click("#area-3d");
await page.waitForSelector("#w3-create");
await idle();
await page.click("#w3-sk-add-rect");
await idle();
for (const [k, val] of [["x", "75"], ["y", "50"], ["w", "150"], ["h", "100"]]) await setField(`#w3-sk0-${k}`, val);
await setField("#w3-height", "60");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
void FIX;
await page.click("[data-view3d=iso]");
const V0 = 150 * 100 * 60;
// senkrechte Kante vorn links antippen
// Überfahren: Kante wird dicker hervorgehoben, Fläche leicht getönt
const hover = () => page.evaluate(() => window.__app.ws3d.viewer.hoverKey);
let s = await screen(0, 0, 30);
await page.mouse.move(s.x, s.y + 40); await page.mouse.move(s.x, s.y, { steps: 3 });
await page.waitForTimeout(100);
R.check("Maus über Kante: Kante hervorgehoben", (await hover()).startsWith("e"), await hover());
await page.screenshot({ path: "test-results/step38-hover-kante.png" });
const fc = await screen(75, 0, 30);
await page.mouse.move(fc.x + 30, fc.y, { steps: 3 });
await page.waitForTimeout(100);
R.check("Maus über Fläche: Fläche hervorgehoben", (await hover()).startsWith("f"), await hover());
await page.mouse.move(5, 5);
await page.waitForTimeout(100);
R.check("Maus weg vom Teil: keine Hervorhebung", (await hover()) === "");
await page.mouse.click(s.x, s.y);
await idle();
R.check("Kante antippen: „1 Kante gewählt“ mit Radius/Fase", (await page.textContent("#w3-props")).includes("1 Kante gewählt") && await page.isVisible("#w3-edge-r"));
// zweite Kante mit Strg dazu
s = await screen(150, 0, 30);
await page.keyboard.down("Control"); await page.mouse.click(s.x, s.y); await page.keyboard.up("Control");
R.check("Strg + Antippen: zweite Kante dazu", (await page.textContent("#w3-props")).includes("2 Kanten gewählt"));
await page.screenshot({ path: "test-results/step38-kanten.png" });
await page.fill("#w3-edge-r", "8");
await page.click("#w3-edge-r-go");
await page.waitForFunction(() => window.__app.editor.project.model3d.features.length === 2);
let P = await props();
let st = await status();
R.check("Radius R8 an 2 angetippten Kanten: Volumen exakt", st.every((x) => x.ok) && close(V0 - P.volume, 2 * (1 - PI / 4) * 64 * 60, 0.05), `${(V0 - P.volume).toFixed(3)}`);
R.check("Baum: „Verrundung 1 – angetippte Kanten“", (await page.textContent("#w3-tree")).includes("angetippte Kanten"));
// hintere Kante (verdeckt) darf nicht gewählt werden: Punkt hinten links unten
s = await screen(0, 100, 0);
await page.mouse.click(s.x, s.y);
await idle();
R.check("Verdeckte Kante wird nicht gewählt", !(await page.textContent("#w3-props")).includes("Kante gewählt"));
// Fase an der oberen hinteren Kante (sichtbar)
s = await screen(75, 100, 60);
await page.mouse.click(s.x, s.y);
await idle();
R.check("Obere Kante gewählt", (await page.textContent("#w3-props")).includes("1 Kante gewählt"));
await page.fill("#w3-edge-c", "2");
await page.press("#w3-edge-c", "Enter");
await page.waitForFunction(() => window.__app.editor.project.model3d.features.length === 3);
const P2 = await props();
st = await status();
R.check("Fase 2 mm an der oberen Kante berechnet", st.every((x) => x.ok) && P2.volume < P.volume, st.at(-1).message);
// Grundhöhe im 3D ändern: angetippte Kanten werden wiedergefunden
await page.click(".w3-node >> nth=0");
await idle();
await setField("#w3-height", "80");
P = await props();
st = await status();
R.check("Höhe 60 → 80: angetippte Kanten werden wiedergefunden", st.every((x) => x.ok) && close(P.bbox[1][2], 80, 1e-4), JSON.stringify(st.map((x) => x.message)));
// Rückgängig
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+z");
await idle();
R.check("Rückgängig entfernt die Fase", (await page.evaluate(() => window.__app.editor.project.model3d.features.length)) === 2);
await page.click("[data-display=shaded-edges]");
await page.screenshot({ path: "test-results/step38-radius.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
