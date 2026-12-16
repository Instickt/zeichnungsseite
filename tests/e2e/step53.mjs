// Browser-Prüfung Schritt 53: Leitungsplan – Ansichtsleiste steht rechts in der Reiterzeile des Menübands
// (nicht auf der Zeichenfläche, keine graue Hinweisleiste mehr); Doppelklick mit dem Mausrad passt den ganzen Plan ein,
// auch mitten im Zeichnen (Werkzeug bleibt aktiv).
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
R.check("Ansichtsleiste nicht mehr auf der Zeichenfläche", (await page.locator("#pl-canvas-host .view-bar").count()) === 0 && (await page.locator(".bkb-tabs .view-bar").count()) === 1);
const bar = await page.locator(".view-bar").boundingBox();
const ribbon = await page.locator(".bkb-ribbon").boundingBox();
const canvas = await page.locator("#pl-canvas-host").boundingBox();
R.check("Ansichtsleiste liegt im Menüband (Reiterzeile)", bar.y >= ribbon.y && bar.y + bar.height <= ribbon.y + 32, `${bar.y} vs ${ribbon.y}`);
R.check("Keine graue Hinweisleiste: Zeichenfläche beginnt direkt unter dem Menüband", Math.abs(canvas.y - (ribbon.y + ribbon.height)) < 2, `${canvas.y} vs ${ribbon.y + ribbon.height}`);
for (const id of ["pl-zoom-in", "pl-zoom-out", "pl-fit", "pl-grid", "pl-snap", "pl-angle", "pl-unit"]) R.check(`#${id} sichtbar`, await page.isVisible(`#${id}`));
await page.screenshot({ path: "test-results/plan/ansichtsleiste-reiterzeile.png" });

// Rohr zeichnen begonnen, dann weg-zoomen und mit Mausrad-Doppelklick zurück
await page.click('[data-ptool="pipe"]');
const cx = canvas.x + canvas.width / 2, cy = canvas.y + canvas.height / 2;
await page.mouse.click(cx - 100, cy);
await page.waitForTimeout(150);
const fitScale = await page.evaluate(() => { window.__plan.fitAll(true); return window.__plan.canvas.viewport.scale; });
await page.evaluate(() => { const v = window.__plan.canvas.viewport; v.scale *= 6; v.center = { x: v.center.x + 5000, y: v.center.y }; window.__plan.canvas.render(); });
await page.mouse.move(cx, cy);
for (let i = 0; i < 2; i++) { await page.mouse.down({ button: "middle" }); await page.mouse.up({ button: "middle" }); await page.waitForTimeout(80); }
await page.waitForTimeout(100);
const after = await page.evaluate(() => window.__plan.canvas.viewport.scale);
R.check("Mausrad-Doppelklick: ganzer Plan eingepasst", Math.abs(after - fitScale) / fitScale < 0.02, `${after} vs ${fitScale}`);
R.check("Werkzeug „Rohr“ bleibt aktiv", (await page.getAttribute('[data-ptool="pipe"]', "aria-pressed")) === "true");
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
