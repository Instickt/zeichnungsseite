// Browser-Prüfung Schritt 95: Vorschau am 3D-Teil bei jeder Änderung (Grundeinstellung) – Radius/Fase an der
// Kante und Werte rechts (Radius, Bohrung …): beim Tippen golden, das Teil ändert sich erst beim Bestätigen.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const FIX = new globalThis.URL("./fixtures3d/", import.meta.url).pathname;
const OUT = process.env.OUT ?? "/tmp/w3-95";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page: p, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
await p.evaluate(() => localStorage.clear());
await p.reload();
await p.waitForSelector("svg.drawing-svg");
const idle = () => p.evaluate(() => window.__app.ws3d.idle());
const trial = () => p.waitForFunction(() => !window.__app.ws3d.trialBusy, null, { timeout: 30000 });
const ghost = () => p.evaluate(() => window.__app.ws3d.viewer.ghostOn);
const vol = () => p.evaluate(() => window.__app.ws3d.last.props.volume);
const nFeat = () => p.evaluate(() => window.__app.editor.project.model3d.features.length);
const shot = (n) => p.screenshot({ path: `${OUT}/${n}.png` });
await p.setInputFiles("#file-open", FIX + "gehaeuse-3d.zeichnung.json");
await p.click("#area-3d");
await p.waitForFunction(() => window.__app.ws3d?.isOpen);
await idle();
await p.click("[data-view3d=iso]");
const scr = (pt) => p.evaluate((pt) => { const v = window.__app.ws3d.viewer; const q = v.toScreen(pt); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, pt);
const n0 = await nFeat(), v0 = await vol();
// 1) Kante antippen, Radius tippen → Vorschau, noch nichts angelegt
const s = await scr([0, 0, 30]);
await p.mouse.click(s.x, s.y); await idle();
await p.waitForSelector("#w3-edgepop:not([hidden])");
await p.keyboard.type("8");
await trial();
R.check("Radius getippt: goldene Vorschau am Teil", await ghost());
const tv = await p.evaluate(() => window.__app.ws3d.trialInfo?.volume);
R.check("Vorschau ist das Teil mit Radius (kleineres Volumen), das Teil selbst noch unverändert", tv < v0 && (await vol()) === v0 && (await nFeat()) === n0, `${tv} / ${v0}`);
await shot("01-radius-vorschau");
await p.click("#w3-pop-chamfer");
await trial();
const tc = await p.evaluate(() => window.__app.ws3d.trialInfo?.volume);
R.check("Umschalten auf Fase: Vorschau zeigt die Fase", await ghost() && tc < v0 && Math.abs(tc - tv) > 1e-3, `${tc}`);
await p.keyboard.press("Escape");
R.check("Esc: Vorschau weg, nichts angelegt", !(await ghost()) && (await nFeat()) === n0);
// 2) Erneut: Enter übernimmt
// Drehpunkt-Hotfix: das Antippen der Kante verschiebt die Ansicht – Bildschirmpunkt neu bestimmen
let s2 = await scr([0, 0, 30]);
for (let i = 0, alt = null; i < 20 && !(alt && Math.hypot(alt.x - s2.x, alt.y - s2.y) < 0.01); i++) { alt = s2; await p.waitForTimeout(250); s2 = await scr([0, 0, 30]); } // Ansicht gleitet noch
await p.mouse.click(s2.x, s2.y); await idle();
await p.waitForSelector("#w3-edgepop:not([hidden])");
await p.click("#w3-pop-fillet");
await p.keyboard.type("5");
await trial();
const t5 = await p.evaluate(() => window.__app.ws3d.trialInfo?.volume);
await p.keyboard.press("Enter");
await p.waitForFunction((n) => window.__app.editor.project.model3d.features.length === n + 1, n0);
await idle();
const v1 = await vol();
R.check("Enter: Radius angelegt, Vorschau weg, Ergebnis = Vorschau", !(await ghost()) && Math.abs(v1 - t5) < 0.01, `${v1} / ${t5}`);
// 3) Radius rechts ändern: Vorschau beim Tippen
await p.evaluate(() => { const ws = window.__app.ws3d; ws.selected = ws.model.features.at(-1).id; ws.render(); });
await idle();
await p.click("#w3-radius");
await p.keyboard.press("End"); await p.keyboard.press("Backspace"); await p.keyboard.type("10");
await trial();
const t10 = await p.evaluate(() => window.__app.ws3d.trialInfo?.volume);
R.check("Radius rechts 5 → 10 getippt: Vorschau, Teil noch mit R5", await ghost() && t10 < v1 && (await vol()) === v1, `${t10}`);
await shot("02-radius-rechts-vorschau");
await p.press("#w3-radius", "Enter");
await idle();
R.check("Enter: R10 übernommen (Volumen = Vorschau), Vorschau weg", !(await ghost()) && Math.abs((await vol()) - t10) < 0.01);
// 4) Ungültiger Wert: keine Vorschau, verständlich
await p.click("#w3-radius");
await p.keyboard.press("End"); await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace"); await p.keyboard.type("500");
await trial();
R.check("Zu großer Radius: keine (falsche) Vorschau, Hinweis vorhanden", !(await ghost()) && (await p.evaluate(() => window.__app.ws3d.trialInfo?.ok)) === false);
await p.keyboard.press("Escape");
await p.click("[data-view3d=iso]");
R.check("Verlassen: Vorschau weg, Teil unverändert", !(await ghost()) && Math.abs((await vol()) - t10) < 0.01);
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
