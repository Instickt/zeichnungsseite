// Browser-Prüfung Schritt 94: Fenster „Wie hoch?“ nach dem Zeichnen mit Schrägansicht und goldener Vorschau,
// „Kanten übernehmen“ + „Bereich wählen“ (Strg = mehrere) – nur der gewählte Bereich wird extrudiert.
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
const vol = () => page.evaluate(() => window.__app.ws3d.last.props.volume);
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
R.check("Kein Höhenfeld mehr oben in der Leiste", !(await page.isVisible("#w3-bar-height")));
R.check("Vor dem Zeichnen: noch kein Fenster", !(await page.isVisible("#w3-hpop")));
await page.click("#w3-sk-rect");
{ const a = await toSk(0, 0), b = await toSk(120, 80); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); }

// 1) Neues Teil: Fenster kommt von selbst
await page.waitForSelector("#w3-hpop:not([hidden])");
R.check("Nach dem Zeichnen: Fenster „Neues Teil – wie hoch?“, Feld hat den Cursor", (await page.textContent("#w3-hpop")).includes("Neues Teil – wie hoch?") && await page.evaluate(() => document.activeElement?.id === "w3-hp-height"));
const c0 = await cam();
await page.keyboard.type("20");
await page.waitForTimeout(80);
const d1 = dir(await cam());
R.check("Beim Tippen: Ansicht schräg", d1[2] < 0.95 && d1[2] > 0.3 && Math.abs(d1[1]) > 0.2, d1.map((x) => x.toFixed(2)).join(" "));
R.check("Goldene Vorschau „20 mm“", (await page.textContent("#w3-ex-label")) === "20 mm" && (await page.locator("#w3-exsvg .w3-ex-side").count()) === 4);
await shot("01-neues-teil-fenster");
await page.click("#w3-hp-down");
R.check("„nach unten“: Vorschau geht nach unten", await page.evaluate(() => { const g = window.__app.ws3d.extrudeGeo(); return g.a === -20 && g.b === 0; }));
await page.click("#w3-hp-up");
await page.keyboard.press("Escape");
await page.waitForTimeout(60);
R.check("Esc: Fenster zu, Ansicht wie vorher, noch kein Teil", !(await page.isVisible("#w3-hpop")) && same(await cam(), c0) && !(await page.evaluate(() => !!window.__app.editor.project.model3d)));
await page.click("#w3-sk-done"); await idle();
R.check("„Fertig“: Fenster kommt wieder", await page.isVisible("#w3-hpop"));
await page.fill("#w3-hp-height", "20");
await page.press("#w3-hp-height", "Enter");
await idle();
const v0 = await vol();
R.check("Enter: Teil 120 × 80 × 20 erstellt, Fenster zu", Math.abs(v0 - 192000) < 0.01 && !(await page.isVisible("#w3-hpop")) && await page.evaluate(() => !!window.__app.editor.project.model3d), String(v0));

// 2) Skizze oben: Kreis, Kanten übernehmen, Bereich wählen
await page.evaluate(() => { window.__app.ws3d.pickedFace = null; });
await page.click("[data-add3d=sketch]"); await idle();
await page.selectOption("#w3-face", "top"); await idle();
await page.click("#w3-sk-add-circle"); await idle();
for (const [k, v] of [["x", "60"], ["y", "40"], ["d", "30"]]) { await page.fill(`#w3-sk0-${k}`, v); await page.press(`#w3-sk0-${k}`, "Enter"); await idle(); }
R.check("Knopf heißt „Kanten übernehmen“", (await page.textContent("#w3-sk-refs")) === "Kanten übernehmen");
await page.click("#w3-sk-refs"); await idle();
const refs = await page.evaluate(() => window.__app.ws3d.model.features.at(-1).shapes.filter((s) => s.ref).map((s) => s.pts.length));
R.check("Rand der Fläche übernommen (1 Umriss mit 4 Ecken)", JSON.stringify(refs) === "[4]", JSON.stringify(refs));
R.check("Werkzeug „Bereich wählen“ ist aktiv", (await page.getAttribute("#w3-sk-region", "aria-pressed")) === "true");
const clickSk = async (u, v, ctrl = false) => { const p = await toSk(u, v); if (ctrl) await page.keyboard.down("Control"); await page.mouse.click(p.x, p.y); if (ctrl) await page.keyboard.up("Control"); await idle(); };
const regions = () => page.evaluate(() => window.__app.ws3d.model.features.at(-1).regions ?? []);
await clickSk(10, 10);
R.check("Fläche ums Loch angeklickt: 1 Bereich orange", (await regions()).length === 1 && (await page.locator(".w3-skregion").count()) === 1);
await clickSk(60, 40, true);
R.check("Mit Strg in den Kreis: 2 Bereiche", (await regions()).length === 2 && (await page.locator(".w3-skregion").count()) === 2);
await clickSk(60, 40, true);
R.check("Mit Strg nochmal: Kreis wieder weg", (await regions()).length === 1);
await shot("02-bereich-gewaehlt");
await page.click("#w3-sk-done"); await idle();
R.check("„Fertig“: Fenster „Skizze … – wie hoch?“", await page.isVisible("#w3-hpop") && (await page.textContent("#w3-hpop")).includes("wie hoch?"));
const s0 = await cam();
await page.click("#w3-hp-cut");
await page.fill("#w3-hp-height", "5");
await page.dispatchEvent("#w3-hp-height", "input");
await page.waitForTimeout(80);
const holes = await page.evaluate(() => (document.querySelector("#w3-exsvg .w3-ex-top")?.getAttribute("d") ?? "").split("M").length - 1);
R.check("Vorschau: Fläche mit Loch, nach innen, „5 mm“", holes === 2 && (await page.textContent("#w3-ex-label")) === "5 mm" && await page.evaluate(() => window.__app.ws3d.extrudeGeo().a === -5), String(holes));
await shot("03-ausschneiden-mit-loch");
await page.press("#w3-hp-height", "Enter");
await idle();
R.check("Enter: Ansicht wieder wie vorher", same(await cam(), s0));
const v1 = await vol();
R.check("Nur die Fläche ums Loch ausgeschnitten (Kreis bleibt stehen, Volumen exakt)", Math.abs((v0 - v1) - 5 * (9600 - Math.PI * 225)) < 0.05, `${(v0 - v1).toFixed(3)} vs ${(5 * (9600 - Math.PI * 225)).toFixed(3)}`);
await shot("04-ergebnis");
// rechts in der Leiste bleibt die Höhe änderbar (mit Vorschau)
await page.evaluate(() => { const ws = window.__app.ws3d; ws.selected = ws.model.features.at(-1).id; ws.render(); }); await idle();
await page.click("#w3-height"); await page.keyboard.press("End"); await page.keyboard.press("Backspace"); await page.keyboard.type("8");
await page.waitForTimeout(80);
R.check("Rechts: Tiefe ändern zeigt Vorschau „8 mm“", (await page.textContent("#w3-ex-label")) === "8 mm");
await page.keyboard.press("Escape");
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
