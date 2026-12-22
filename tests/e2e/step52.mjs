// Browser-Prüfung Schritt 52: Leitungsplan – neu gesetzte Teile haben eine Platzhaltergröße in mm,
// wachsen beim Zoomen maßstäblich mit, und rechts steht „Bitte Größe anpassen“, bis die Größe
// eingetragen ist. Die Platzhaltergröße wird nicht als Maß gespeichert.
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
await page.uncheck("#pl-snap");
const host = await page.locator("#pl-canvas-host").boundingBox();
const click = async (fx, fy) => page.mouse.click(host.x + host.width * fx, host.y + host.height * fy);
const els = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements)));
const devW = () => page.evaluate(() => document.querySelector(".pl-device rect:not(.pl-sel-halo-fill)").getBoundingClientRect().width);
const zoom = (f) => page.evaluate((f) => { const p = window.__plan; p.canvas.viewport.scale *= f; p.canvas.render(); }, f);

// Gerät
await page.click('[data-ptool="device"]');
await page.selectOption("#tpl-device-kind", "wandgeraet");
await click(0.4, 0.4);
let e = (await els()).find((x) => x.type === "device");
R.check("Gerät gesetzt, Maße bleiben offen (nichts erfunden)", e && e.width === null && e.depth === null);
R.check("Rechts: „Bitte die Größe des Geräts anpassen“", (await page.textContent("#el-size-hint") ?? "").includes("Bitte die Größe des Geräts anpassen"));
const w1 = await devW();
await zoom(2);
const w2 = await devW();
R.check("Zoom ×2: Gerät wächst im Verhältnis mit", Math.abs(w2 / w1 - 2) < 0.05, `${w1.toFixed(1)} → ${w2.toFixed(1)}`);
const scale = await page.evaluate(() => window.__plan.canvas.viewport.scale);
R.check("Platzhalter Wandgerät 900 mm maßstäblich", Math.abs(w2 - 900 * scale) < 2, `${w2.toFixed(1)} vs ${(900 * scale).toFixed(1)}`);
R.check("Platzhalter gestrichelt", await page.evaluate(() => document.querySelector(".pl-device rect:not(.pl-sel-halo-fill)").getAttribute("stroke-dasharray") === "5 3"));
await page.screenshot({ path: "test-results/plan/groesse-anpassen.png" });
await zoom(0.5);
await page.fill("#el-dev-w", "800"); await page.press("#el-dev-w", "Enter");
await page.fill("#el-dev-d", "200"); await page.press("#el-dev-d", "Enter");
R.check("Nach dem Eintragen: Hinweis verschwindet", (await page.locator("#el-size-hint").count()) === 0);
{ const dw = await devW(), s2 = await page.evaluate(() => window.__plan.canvas.viewport.scale); const d = (await els()).find((x) => x.type === "device"); R.check("Gerät jetzt mit echten 800 mm", d.width === 800 && Math.abs(dw - Math.max(800 * s2, 8)) < 2, `${dw} vs ${800 * s2} ${d.width}`); }

// Kanal
await page.evaluate(() => window.__plan.setTool("duct"));
await click(0.2, 0.7); await click(0.6, 0.7); await page.click("#pl-poly-done");
e = (await els()).find((x) => x.type === "duct");
await page.evaluate((id) => window.__plan.editor.select(id), e.id);
R.check("Kanal: Breite offen, Hinweis rechts", e.width === null && (await page.textContent("#el-size-hint")).includes("Kanals"));
const ductPx = await page.evaluate(() => Number(document.querySelector(".pl-duct").getAttribute("stroke-width")));
const sc = await page.evaluate(() => window.__plan.canvas.viewport.scale);
R.check("Kanal: Platzhalter 300 mm maßstäblich", Math.abs(ductPx - Math.max(300 * sc, 3)) < 0.5, `${ductPx} vs ${300 * sc}`);

// Formteil
await page.evaluate(() => window.__plan.setTool("fitting"));
await click(0.7, 0.3);
e = (await els()).find((x) => x.type === "fitting");
R.check("Formteil: Hinweis „Maße des Formteils anpassen“", (await page.textContent("#el-size-hint")).includes("Formteils"));
const fw1 = await page.evaluate(() => document.querySelector(".pl-fitting").getBoundingClientRect().width);
await zoom(2);
const fw2 = await page.evaluate(() => document.querySelector(".pl-fitting").getBoundingClientRect().width);
R.check("Formteil wächst beim Zoomen mit", fw2 / fw1 > 1.7, `${fw1.toFixed(1)} → ${fw2.toFixed(1)}`);

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
