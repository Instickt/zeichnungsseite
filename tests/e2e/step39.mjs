// Browser-Prüfung Schritt 39: ältere Projekte, deren 3D-Teil aus mehreren 2D-Konturen entstand, öffnen
// weiterhin richtig (innen = Durchbruch, daneben = eigener Körper mit Hinweis). Seit der Trennung wirkt
// eine spätere Änderung in 2D nicht mehr aufs 3D-Teil.
import { launch, openApp, reporter } from "./helpers.mjs";
import { readFileSync } from "node:fs";
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const close = (a, b, t) => Math.abs(a - b) <= t;
const PI = Math.PI;
const v1 = 200 * 100 * 15 - 4 * PI * 25 * 15 - 4 * (25 - PI * 25 / 4) * 15;

const d = JSON.parse(readFileSync(FIX + "grundplatte.zeichnung.json", "utf8"));
const rect = (id, x0, y0, x1, y1) => ({ id, kind: "contour", origin: "user", points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], closed: true, edgeStatus: ["estimated", "estimated", "estimated", "estimated"] });
d.shapes.push(rect("k-inner", 80, 40, 120, 60));
d.model3d = { features: [{ id: "f-base", type: "base", name: "Grundkörper", mode: "extrude", direction: "up", angle: "360" }], parameters: [], material: { name: "", density: null } };
await page.setInputFiles("#file-open", { name: "zwei-konturen.zeichnung.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(d)) });
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
let P = await props();
R.check("Innere 2D-Kontur 40 × 20 ist im 3D ein Durchbruch (Volumen exakt)", close(P.volume, v1 - 40 * 20 * 15, 0.02), P.volume.toFixed(3));
await page.click("[data-view3d=iso]");
await page.screenshot({ path: "test-results/step39-durchbruch.png" });

// zweite Kontur neben der Platte
d.shapes.push(rect("k-side", 250, 0, 280, 30));
await page.click("#area-2d");
await page.setInputFiles("#file-open", { name: "drei-konturen.zeichnung.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(d)) });
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
P = await props();
R.check("Kontur neben der Platte: eigener Körper im 3D-Modell", close(P.volume, v1 - 40 * 20 * 15 + 30 * 30 * 15, 0.02) && close(P.bbox[1][0], 280, 1e-4), P.volume.toFixed(3));
await page.click(".w3-node >> nth=0");
await idle();
const warn = await page.evaluate(() => document.querySelector("#ws3d")?.textContent ?? "");
R.check("Hinweis „eigener Körper“ wird angezeigt", warn.includes("eigener Körper"));
await page.screenshot({ path: "test-results/step39-zwei-koerper.png" });

// Dicke in 2D ändern: 3D-Teil bleibt unabhängig
await page.click("#area-2d");
await page.fill("#meta-thickness", "20");
await page.press("#meta-thickness", "Enter");
await page.click("#area-3d");
P = await props();
R.check("Dicke 20 in 2D: 3D-Teil bleibt unverändert (getrennte Bereiche)", close(P.volume, v1 - 40 * 20 * 15 + 30 * 30 * 15, 0.02), P.volume.toFixed(3));

R.check("keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exitCode = R.finish();
