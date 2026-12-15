// Browser-Prüfung Schritt 50: Leitungsplan – nach dem Hochladen eines Plans kommt zuerst der Maßstab.
// Das Bild wird groß eingepasst, „Maßstab festlegen“ ist sofort aktiv, links steht eine Erklärung mit
// Animation. Leitungen, Kanäle, Formteile und Geräte gehen erst nach dem Maßstab.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(BASE + "planung.html");
await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase?.("zeichnungsseite"); });
await page.reload();
await page.waitForFunction(() => window.__plan);
R.check("Ohne Plan: keine Maßstab-Erklärung", await page.locator("#pl-scale-guide").isHidden());

const zoomBefore = await page.evaluate(() => window.__plan.canvas.viewport.scale);
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(400);
R.check("Erklärung links sichtbar", await page.isVisible("#pl-scale-guide") && (await page.textContent("#pl-scale-guide")).includes("Zuerst den Maßstab festlegen"));
R.check("Erklärung mit Animation", (await page.locator("#pl-scale-guide svg animate").count()) > 0);
R.check("Werkzeug „Maßstab“ sofort aktiv", (await page.getAttribute('[data-ptool="calibrate"]', "aria-pressed")) === "true");
const fill = await page.evaluate(() => {
  const host = document.querySelector("#pl-canvas-host").getBoundingClientRect();
  const img = document.querySelector("#pl-canvas-host svg image")?.getBoundingClientRect();
  return img ? Math.max(img.width / host.width, img.height / host.height) : 0;
});
R.check("Plan füllt die Zeichenfläche fast ganz aus (95–100 %)", fill >= 0.95 && fill <= 1.001, fill.toFixed(3));
await page.screenshot({ path: "test-results/plan/massstab-zuerst.png" });

// Zeichnen gesperrt
await page.click('[data-ptool="pipe"]');
R.check("Rohr ohne Maßstab: gesperrt, bleibt bei „Maßstab“", (await page.getAttribute('[data-ptool="calibrate"]', "aria-pressed")) === "true" && (await page.getAttribute('[data-ptool="pipe"]', "aria-pressed")) === "false");
await page.keyboard.press("g");
R.check("Gerät per Taste ohne Maßstab: gesperrt", (await page.getAttribute('[data-ptool="device"]', "aria-pressed")) === "false");

// Maßstab festlegen
const scr = (x, y) => page.evaluate(([x, y]) => { const c = window.__plan.canvas; const s = c.viewport.toScreen({ x, y }); const r = c.svg.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
await page.uncheck("#pl-snap");
await page.click('[data-ptool="calibrate"]');
const a = await scr(100, -950), b = await scr(1100, -950);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
await page.fill("#pl-cal-len", "20");
await page.click("#pl-cal-ok");
await page.waitForTimeout(200);
R.check("Nach dem Maßstab: Erklärung verschwindet", await page.locator("#pl-scale-guide").isHidden());
await page.click('[data-ptool="pipe"]');
R.check("Nach dem Maßstab: Rohr-Werkzeug frei", (await page.getAttribute('[data-ptool="pipe"]', "aria-pressed")) === "true");
await page.screenshot({ path: "test-results/plan/massstab-fertig.png" });
void zoomBefore;

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
