// Browser-Prüfung Schritt 15: Geräte, Kondensat-Anschluss, Legende
import { launch, reporter, URL, skipStartChoice } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
skipStartChoice(browser);
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");

const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const els = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId).elements; };
const host = await page.locator("#pl-canvas-host").boundingBox();
const at = (fx, fy) => ({ x: host.x + host.width * fx, y: host.y + host.height * fy });
const click = async (fx, fy) => { const p = at(fx, fy); await page.mouse.click(p.x, p.y); };
await page.uncheck("#pl-snap");
const panel = () => page.textContent("#pl-panel");

// Wandgerät setzen
await page.click('[data-ptool="device"]');
await page.selectOption("#tpl-device-kind", "wandgeraet");
await click(0.3, 0.3);
let e = await els();
const wg = e.find((x) => x.type === "device");
R.check("Wandgerät gesetzt mit Bezeichnung WG 1, Maße offen", wg?.kind === "wandgeraet" && wg.label === "WG 1" && wg.width === null && wg.mountHeight === null, JSON.stringify(wg));
R.check("Symbol ohne Maße gestrichelt", await page.evaluate(() => document.querySelector(".pl-device rect:not(.pl-sel-halo-fill)")?.getAttribute("stroke-dasharray") === "5 3"));
R.check("Hinweis: keine Kondensatleitung", (await panel()).includes("WG 1: noch keine Kondensatleitung"));
R.check("Nach dem Setzen wieder „Auswahl“", (await page.getAttribute('[data-ptool="select"]', "aria-pressed")) === "true");
await page.click('[data-ptool="device"]'); await page.click("#pl-devlist-close"); // Werkzeug für das zweite Gerät erneut wählen
await click(0.3, 0.55);
e = await els();
R.check("Zweites Wandgerät heißt WG 2", e.filter((x) => x.type === "device").map((d) => d.label).join(",") === "WG 1,WG 2");
await page.click("#pl-undo");

// Kondensat anschließen
await page.click('[data-ptool="select"]');
await click(0.3, 0.3);
await page.click("#el-connect-condensate");
await click(0.3, 0.6); await click(0.1, 0.6);
await page.click("#pl-poly-done");
e = await els();
let kon = e.find((x) => x.type === "pipe");
R.check("Kondensatleitung beginnt am Gerät und ist verbunden", kon?.kind === "kondensat" && kon.deviceId === wg.id && kon.points[0].x === wg.at.x && kon.points[0].y === wg.at.y && kon.points.length === 3, JSON.stringify(kon));
R.check("Hinweis zum Kondensat verschwindet", !(await panel()).includes("noch keine Kondensatleitung"));
R.check("Leitung zeigt Anschluss an WG 1", (await panel()).includes("Angeschlossen an WG 1"));

// Außengerät und Kältemittelleitung, die auf dem Gerät beginnt
await page.click('[data-ptool="device"]');
await page.selectOption("#tpl-device-kind", "aussengeraet");
await click(0.75, 0.3);
e = await els();
const ag = e.find((x) => x.type === "device" && x.kind === "aussengeraet");
R.check("Außengerät AG 1 gesetzt", ag?.label === "AG 1");
await page.click('[data-ptool="pipe"]'); await page.click("#kt-close");
await page.selectOption("#tpl-pipe-kind", "kaelte-saug");
const agS = at(0.75, 0.3);
await page.mouse.click(agS.x + 8, agS.y + 5); // nicht genau in der Mitte
await click(0.3, 0.3 - 0.0); // zum Wandgerät
await page.click("#pl-poly-done");
e = await els();
const km = e.find((x) => x.type === "pipe" && x.kind === "kaelte-saug");
R.check("Leitung, die auf dem Gerät beginnt, ist angeschlossen (Mitte)", km?.deviceId === ag.id && km.points[0].x === ag.at.x && km.points[0].y === ag.at.y, JSON.stringify(km?.points));
R.check("Leitung, die auf einem Gerät endet, ist dort angeschlossen", km?.endDeviceId === wg.id && km.points[1].x === wg.at.x && km.points[1].y === wg.at.y, JSON.stringify(km));

// Gerät verschieben: Leitungsanfang wandert mit
await page.click('[data-ptool="select"]');
await page.keyboard.press("Escape");
const a = at(0.3, 0.3), b = at(0.3, 0.2);
await page.mouse.move(a.x + 3, a.y + 3); await page.mouse.down(); await page.mouse.move(b.x + 3, b.y + 3, { steps: 6 }); await page.mouse.up();
e = await els();
const wg2 = e.find((x) => x.id === wg.id);
kon = e.find((x) => x.type === "pipe" && x.kind === "kondensat");
R.check("Gerät verschoben, Kondensatanfang folgt", Math.abs(wg2.at.y - wg.at.y) > 1 && kon.points[0].x === wg2.at.x && kon.points[0].y === wg2.at.y, JSON.stringify([wg.at, wg2.at, kon.points[0]]));
const km2 = e.find((x) => x.type === "pipe" && x.kind === "kaelte-saug");
R.check("… und das Ende der Kältemittelleitung auch", km2.points[1].x === wg2.at.x && km2.points[1].y === wg2.at.y && km2.points[0].x === ag.at.x);
await page.click("#pl-undo");
e = await els();
R.check("Rückgängig: Gerät und Leitung zurück", e.find((x) => x.id === wg.id).at.y === wg.at.y && e.find((x) => x.type === "pipe" && x.kind === "kondensat").points[0].y === wg.at.y);

// Maße eintragen -> maßstäblich und durchgezogen
await page.keyboard.press("Escape"); // Auswahl aufheben (sonst greift man den Endpunkt der gewählten Leitung)
await click(0.3, 0.3);
await page.fill("#el-dev-w", "900"); await page.press("#el-dev-w", "Enter");
await page.fill("#el-dev-d", "250"); await page.press("#el-dev-d", "Enter");
await page.fill("#el-dev-mount", "2,5"); await page.press("#el-dev-mount", "Enter");
await page.fill("#el-model", "Beispiel X"); await page.press("#el-model", "Tab");
e = await els();
const wg3 = e.find((x) => x.id === wg.id);
R.check("Gerätemaße, Montagehöhe und Typ eingetragen", wg3.width === 900 && wg3.depth === 250 && wg3.mountHeight === 2500 && wg3.model === "Beispiel X", JSON.stringify(wg3));
const solid = await page.evaluate((id) => {
  const g = document.querySelector(`.pl-device[data-id="${id}"]`);
  const r = [...g.querySelectorAll("rect")].find((x) => !x.classList.contains("pl-sel-halo-fill"));
  const s = window.__plan.canvas.viewport.scale;
  return { dash: r.getAttribute("stroke-dasharray"), w: +r.getAttribute("width"), expect: 900 * s };
}, wg.id);
R.check("Mit Maßen: Symbol maßstäblich und durchgezogen", solid.dash === "none" && Math.abs(solid.w - Math.max(solid.expect, 8)) < 0.5, JSON.stringify(solid));

// Legende
const legend = await page.textContent("#pl-legend");
R.check("Legende auf der Zeichenfläche mit Geräten und Leitungen", legend.includes("Wandgerät") && legend.includes("Außengerät") && legend.includes("Kondensatleitung") && legend.includes("Kältemittel Saugleitung"), legend);
await page.uncheck("#pl-legend-show");
R.check("Legende ausblendbar", await page.isHidden("#pl-legend"));
await page.check("#pl-legend-show");

await page.screenshot({ path: "test-results/plan/geraete.png" });

// Gerät löschen: Leitung bleibt, Verbindung entfällt
await page.keyboard.press("Escape");
await click(0.3, 0.3);
await page.click("#el-delete");
e = await els();
kon = e.find((x) => x.type === "pipe" && x.kind === "kondensat");
R.check("Gerät gelöscht: Leitung bleibt, ohne Verbindung", !e.some((x) => x.id === wg.id) && kon && kon.deviceId === null);
await page.click("#pl-undo");
e = await els();
R.check("Rückgängig: Verbindung wieder da", e.find((x) => x.type === "pipe" && x.kind === "kondensat").deviceId === wg.id);

// Speichern und öffnen
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#pl-save")]);
await dl.saveAs("test-results/plan/geraete.planung.json");
const saved = readFileSync("test-results/plan/geraete.planung.json", "utf8");
await page.click("#pl-new");
await page.click("#pl-confirm-new button[value='ok']");
await page.waitForFunction(() => window.__plan.editor.project.pages[0].elements.length === 0);
await page.setInputFiles("#pl-file-open", { name: "g.planung.json", mimeType: "application/json", buffer: Buffer.from(saved) });
await page.waitForFunction(() => window.__plan.editor.page.elements.length > 0);
e = await els();
const rw = e.find((x) => x.id === wg.id);
R.check("Nach Öffnen: Gerät mit Angaben und Verbindung", rw?.model === "Beispiel X" && rw.mountHeight === 2500 && e.find((x) => x.type === "pipe" && x.kind === "kondensat")?.deviceId === wg.id);

// Mobil
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
m.on("pageerror", (er) => errors.push(er.message));
await m.goto(new globalThis.URL("planung.html", URL).href);
await m.waitForSelector("#pl-panel section", { state: "attached" });
await m.evaluate(() => { const ed = window.__plan.editor; ed.commit("leer", (p) => { p.pages[0].elements = []; }); });
await m.click('[data-ptool="device"]'); await m.click("#pl-devlist-close");
const hb = await m.locator("#pl-canvas-host").boundingBox();
// unterhalb der Geräteliste antippen (die liegt auf dem Handy oben über der Fläche)
await m.touchscreen.tap(hb.x + hb.width * 0.5, hb.y + hb.height * 0.75);
R.check("Mobil: Gerät per Antippen", await m.evaluate(() => window.__plan.editor.page.elements.some((x) => x.type === "device")));
await m.screenshot({ path: "test-results/plan/geraete-mobil.png" });

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
