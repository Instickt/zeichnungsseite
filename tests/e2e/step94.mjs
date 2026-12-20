// Browser-Prüfung Schritt 94: Extrudieren – beim Eintippen der Höhe dreht die Ansicht kurz schräg und zeigt goldene
// Umrisse des Körpers mit der eingetippten Höhe; Bestätigen oder etwas anderes anklicken → Ansicht wie vorher.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/w3-94";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = async () => { await page.evaluate(() => window.__app.ws3d.idle()); await page.waitForTimeout(60); await page.evaluate(() => window.__app.ws3d.idle()); };
const cam = () => page.evaluate(() => { const c = window.__app.ws3d.viewer.getCam(); return { pos: c.pos, target: c.target, zoom: c.zoom, half: c.half }; });
const same = (a, b) => a.pos.every((x, i) => Math.abs(x - b.pos[i]) < 1e-6) && a.target.every((x, i) => Math.abs(x - b.target[i]) < 1e-6) && Math.abs(a.zoom - b.zoom) < 1e-9 && Math.abs(a.half - b.half) < 1e-9;
const dir = (c) => { const d = c.pos.map((x, i) => x - c.target[i]); const l = Math.hypot(...d); return d.map((x) => x / l); };
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-rect");
{ const a = await toSk(0, 0), b = await toSk(120, 80); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); }

// 1) Neues Teil: Höhe in der Leiste eintippen
const c0 = await cam();
await page.click("#w3-bar-height");
R.check("Nur Hineinklicken dreht noch nichts", same(await cam(), c0));
await page.keyboard.type("20");
await page.waitForTimeout(80);
const c1 = await cam(), d1 = dir(c1);
R.check("Beim Tippen: Ansicht schräg (nicht mehr genau von oben)", d1[2] < 0.95 && d1[2] > 0.3 && Math.abs(d1[1]) > 0.2, d1.map((x) => x.toFixed(2)).join(" "));
R.check("Goldene Vorschau mit „20 mm“", await page.isVisible("#w3-exsvg") && (await page.textContent("#w3-ex-label")) === "20 mm" && (await page.locator("#w3-exsvg .w3-ex-side").count()) === 4);
await shot("01-neues-teil-hoehe");
await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.type("45");
await page.waitForTimeout(60);
R.check("Höhe ändern: Vorschau passt sich an (45 mm)", (await page.textContent("#w3-ex-label")) === "45 mm");
const top = await page.evaluate(() => { const ps = [...document.querySelectorAll("#w3-exsvg .w3-ex-top")]; return ps.length; });
R.check("Deckfläche oben gezeichnet", top === 1);
// etwas anderes anklicken → zurück
await page.mouse.click(700, 1000 / 2 + 300);
await page.waitForTimeout(80);
R.check("Etwas anderes angeklickt: Ansicht wieder genau wie vorher", same(await cam(), c0));
R.check("Vorschau weg", !(await page.isVisible("#w3-exsvg")));
// Enter bestätigt → Teil wird erstellt, Vorschau weg
await idle();
await page.fill("#w3-bar-height", "");
await idle();
await page.click("#w3-bar-height");
await page.keyboard.type("20");
await page.waitForTimeout(60);
R.check("Erneut getippt: wieder schräg", !same(await cam(), c0));
await page.keyboard.press("Enter");
await idle();
R.check("Enter: Teil erstellt, Vorschau weg", await page.evaluate(() => !!window.__app.editor.project.model3d) && !(await page.isVisible("#w3-exsvg")) && !(await page.evaluate(() => window.__app.ws3d.exPeek)));
const vol = await page.evaluate(() => window.__app.ws3d.last.props.volume);
R.check("Teil 120 × 80 × 20", Math.abs(vol - 120 * 80 * 20) < 0.01, String(vol));

// 2) Skizze auf der Oberseite: Kreis aufsetzen, Höhe eintippen
await page.evaluate(() => { window.__app.ws3d.pickedFace = null; });
await page.click("[data-add3d=sketch]"); await idle();
await page.selectOption("#w3-face", "top"); await idle();
await page.click("#w3-sk-add-circle"); await idle();
for (const [k, v] of [["x", "60"], ["y", "40"], ["d", "30"]]) { await page.fill(`#w3-sk0-${k}`, v); await page.press(`#w3-sk0-${k}`, "Enter"); await idle(); }
const s0 = await cam();
await page.click("#w3-height");
await page.keyboard.type("15");
await page.waitForTimeout(80);
const s1 = await cam(), e1 = dir(s1);
R.check("Skizze: beim Tippen schräg auf die Fläche", e1[2] < 0.95 && e1[2] > 0.3, e1.map((x) => x.toFixed(2)).join(" "));
R.check("Skizze: Zylinder-Vorschau „15 mm“ mit Deckfläche", (await page.textContent("#w3-ex-label")) === "15 mm" && (await page.locator("#w3-exsvg .w3-ex-side").count()) === 48);
R.check("Vorschau ändert das Teil noch nicht", Math.abs((await page.evaluate(() => window.__app.ws3d.last.props.volume)) - vol) < 1e-6);
await shot("02-skizze-hoehe");
await page.keyboard.press("Enter");
await idle();
R.check("Enter: Ansicht wieder wie vorher", same(await cam(), s0));
const v2 = await page.evaluate(() => window.__app.ws3d.last.props.volume);
R.check("Zylinder Ø30 × 15 aufgesetzt (Volumen exakt)", Math.abs(v2 - (vol + Math.PI * 225 * 15)) < 0.05, `${v2.toFixed(3)}`);
await shot("03-bestaetigt");
// Ausschneiden: Vorschau geht nach innen
await page.selectOption("#w3-operation", "cut"); await idle();
await page.click("#w3-height"); await page.keyboard.press("End"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.type("8");
await page.waitForTimeout(80);
const inward = await page.evaluate(() => { const g = window.__app.ws3d.extrudeGeo(); return g && g.a < 0 && g.b === 0; });
R.check("Ausschneiden: Vorschau geht ins Teil hinein (8 mm)", inward && (await page.textContent("#w3-ex-label")) === "8 mm");
await shot("04-ausschneiden");
await page.keyboard.press("Escape");
R.check("Esc: Ansicht zurück", same(await cam(), s0));
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
