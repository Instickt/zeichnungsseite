// Browser-Prüfung Schritt 14: Rohrleitungen, Luftkanäle, Formteile als Bauteile
import { launch, reporter, URL, singlePipes, skipStartChoice } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
skipStartChoice(browser);
singlePipes(browser);
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
// frisches Projekt
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");

const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const els = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId).elements; };
const host = await page.locator("#pl-canvas-host").boundingBox();
// Punkte relativ zur Zeichenfläche (0..1)
const at = (fx, fy) => ({ x: host.x + host.width * fx, y: host.y + host.height * fy });
const click = async (fx, fy) => { const p = at(fx, fy); await page.mouse.click(p.x, p.y); };
await page.uncheck("#pl-snap");

// Rohrleitung (Kondensat) mit drei Punkten
await page.click('[data-ptool="pipe"]'); await page.click("#kt-close");
await page.selectOption("#tpl-pipe-kind", "kondensat");
await click(0.15, 0.3); await click(0.45, 0.3); await click(0.45, 0.6);
await page.click("#pl-poly-done");
let e = await els();
R.check("Rohrleitung mit 3 Punkten gezeichnet", e.length === 1 && e[0].type === "pipe" && e[0].points.length === 3 && e[0].kind === "kondensat", JSON.stringify(e[0]?.points));
R.check("Neue Leitung ist ausgewählt, Maß offen", (await page.textContent("#pl-panel")).includes("offen") && e[0].diameter === null);
R.check("Hinweis: Leitung ohne Maß", (await page.textContent("#pl-panel")).includes("ohne Maß"));

// Eigenschaften
await page.fill("#el-diameter", "22"); await page.press("#el-diameter", "Enter");
await page.fill("#el-material", "PVC"); await page.press("#el-material", "Tab");
await page.fill("#el-h-start", "2,8"); await page.press("#el-h-start", "Enter");
await page.fill("#el-h-end", "0"); await page.press("#el-h-end", "Enter");
e = await els();
R.check("Durchmesser, Werkstoff, Höhen eingetragen (0 erlaubt)", e[0].diameter === 22 && e[0].material === "PVC" && e[0].heights.start === 2800 && e[0].heights.end === 0, JSON.stringify(e[0]));
R.check("Höhe nicht geschätzt: Steigstrecke bleibt offen", e[0].heights.vertical === null);
R.check("Beschriftung aus Typ und Maß", (await page.textContent("#pl-canvas-host")).includes("22"));
await page.click("#pl-undo");
e = await els();
R.check("Rückgängig nimmt letzte Eigenschaft zurück", e[0].heights.end === null);
await page.click("#pl-redo");

// Luftkanal Zuluft
await page.evaluate(() => window.__plan.setTool("duct"));
await page.selectOption("#tpl-medium", "zuluft");
await click(0.15, 0.8); await click(0.75, 0.8); await click(0.75, 0.8); // erneutes Antippen beendet
e = await els();
const duct = e.find((x) => x.type === "duct");
R.check("Luftkanal gezeichnet (Zuluft, Maße offen)", !!duct && duct.medium === "zuluft" && duct.width === null && duct.points.length === 2, JSON.stringify(duct));
await page.fill("#el-width", "400"); await page.press("#el-width", "Enter");
await page.fill("#el-height", "300"); await page.press("#el-height", "Enter");
await page.selectOption("#el-basis", "outer");
await page.selectOption("#el-flow", "forward");
e = await els();
const d2 = e.find((x) => x.type === "duct");
R.check("Kanalmaße außen, Strömungsrichtung", d2.width === 400 && d2.height === 300 && d2.basis === "outer" && d2.flow === "forward", JSON.stringify(d2));
R.check("Kanal-Beschriftung zeigt Maß und Bezug", (await page.textContent("#pl-canvas-host")).includes("400×300") || (await page.textContent("#pl-canvas-host")).includes("400 × 300"));

// Formteil auf dem Kanal
await page.evaluate(() => window.__plan.setTool("fitting"));
await page.selectOption("#tpl-fitting", "abzweig");
await page.selectOption("#tpl-medium", "abluft");
await click(0.5, 0.8);
e = await els();
const f = e.find((x) => x.type === "fitting");
R.check("Formteil gesetzt, auf Kanalachse, Luftart vom Kanal übernommen", !!f && f.kind === "abzweig" && f.medium === "zuluft" && f.rotation === 0 && Math.abs(f.at.y - d2.points[0].y) < 1e-6, JSON.stringify(f));
await page.fill("#el-dimension", "400×300 / 200×200"); await page.press("#el-dimension", "Tab");
await page.click("#el-rotate-90");
e = await els();
const f2 = e.find((x) => x.type === "fitting");
R.check("Formteil: Maß und Drehung", f2.dimension === "400×300 / 200×200" && f2.rotation === 90, JSON.stringify(f2));

// Auswahl und Verschieben
await page.click('[data-ptool="select"]');
const p0 = (await els()).find((x) => x.type === "pipe").points[0];
const a = at(0.30, 0.3), b = at(0.30, 0.4);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
const p1 = (await els()).find((x) => x.type === "pipe").points[0];
R.check("Rohrleitung auswählen und verschieben", Math.abs(p1.y - p0.y) > 1 && Math.abs(p1.x - p0.x) < 1e-6, JSON.stringify([p0, p1]));
await page.click("#pl-undo");

await page.screenshot({ path: "test-results/plan/leitungen.png" });

// Speichern und wieder öffnen
await page.fill("#pl-meta-name", "Test Leitungen"); await page.press("#pl-meta-name", "Tab");
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#pl-save")]);
await dl.saveAs("test-results/plan/leitungen.planung.json");
const saved = readFileSync("test-results/plan/leitungen.planung.json", "utf8");
await page.click("#pl-new");
if (await page.isVisible("#pl-confirm-new")) await page.click("#pl-confirm-new button[value='ok'], #pl-confirm-new .primary");
await page.waitForFunction(() => window.__plan.editor.project.pages[0].elements.length === 0);
await page.setInputFiles("#pl-file-open", { name: "leitungen.planung.json", mimeType: "application/json", buffer: Buffer.from(saved) });
await page.waitForFunction(() => window.__plan.editor.project.meta.name === "Test Leitungen");
e = await els();
const rp = e.find((x) => x.type === "pipe"), rd = e.find((x) => x.type === "duct"), rf = e.find((x) => x.type === "fitting");
R.check("Nach Öffnen: alle Bauteile mit Eigenschaften da", rp?.diameter === 22 && rp?.heights.start === 2800 && rp?.heights.end === 0 && rd?.basis === "outer" && rf?.rotation === 90, JSON.stringify(e.map((x) => x.type)));

// Mobil: Leitung per Antippen
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
m.on("pageerror", (er) => errors.push(er.message));
await m.goto(new globalThis.URL("planung.html", URL).href);
await m.waitForFunction(() => window.__plan?.editor);
const n0 = await m.evaluate(() => window.__plan.editor.page.elements.length);
await m.click('[data-ptool="pipe"]'); await m.click("#kt-close");
const hb = await m.locator("#pl-canvas-host").boundingBox();
await m.touchscreen.tap(hb.x + hb.width * 0.2, hb.y + hb.height * 0.3);
await m.touchscreen.tap(hb.x + hb.width * 0.7, hb.y + hb.height * 0.3);
await m.click("#pl-poly-done");
const n1 = await m.evaluate(() => window.__plan.editor.page.elements.length);
R.check("Mobil: Rohrleitung per Antippen", n1 === n0 + 1, `${n0} -> ${n1}`);
await m.screenshot({ path: "test-results/plan/leitungen-mobil.png" });

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
