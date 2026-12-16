// Browser-Prüfung Schritt 56: 3D-Skizze – zwei Linien wählen → Radius/Fase; der extrudierte Körper hat die Kante gleich mit.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
let a = await toScreen(10, 10), b = await toScreen(60, 40);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
await idle();
for (const [k, val] of [["x", "50"], ["y", "30"], ["w", "100"], ["h", "60"], ["r", "0"]]) await setField(`#w3-sk0-${k}`, val);
await page.fill("#w3-height", "10"); await page.press("#w3-height", "Tab"); await idle(); // nur eintragen, Enter würde das Teil erstellen
const V0 = (await props()).volume;
R.check("Quader 100 × 60 × 10", Math.abs(V0 - 60000) < 1e-3, String(V0));
await page.click("#w3-sk-edges");
R.check("Radius/Fase erst gesperrt", await page.isDisabled("#w3-edge-radius"));
// linke Linie (u=0) und untere Linie (v=0)
for (const [u, v] of [[0, 30], [50, 0]]) { const p = await toScreen(u, v); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); }
R.check("Zwei Linien gewählt: Radius/Fase leuchten auf", !(await page.isDisabled("#w3-edge-radius")) && (await page.getAttribute("#w3-edge-radius", "class")).includes("rb-hot") && (await page.locator(".w3-skedge-picked").count()) === 2);
await page.screenshot({ path: "test-results/step56-3d-zwei-linien.png" });
await page.click("#w3-edge-radius");
await page.fill("#w3-edge-size", "10");
await page.press("#w3-edge-size", "Enter");
let P = await props();
const exp = 60000 - (100 - Math.PI * 25) * 10;
R.check("Radius 10 an der Ecke: Volumen exakt", Math.abs(P.volume - exp) < 0.05, `${P.volume.toFixed(3)} vs ${exp.toFixed(3)}`);
// Fase 5 an der Ecke rechts oben
for (const [u, v] of [[100, 30], [50, 60]]) { const p = await toScreen(u, v); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); }
await page.click("#w3-edge-chamfer");
await page.fill("#w3-edge-size", "5");
await page.click("#w3-edge-apply");
P = await props();
const exp2 = exp - 12.5 * 10;
R.check("Fase 5 an der Ecke: Volumen exakt", Math.abs(P.volume - exp2) < 0.05, `${P.volume.toFixed(3)} vs ${exp2.toFixed(3)}`);
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
const m = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.model3d)));
const sh = m.features[0].shapes[0];
R.check("Gespeichert: Kontur mit Radius und Fase", sh.kind === "poly" && sh.corners.filter(Boolean).length === 2, JSON.stringify(sh.corners));
await page.screenshot({ path: "test-results/step56-3d-radius-fase.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
