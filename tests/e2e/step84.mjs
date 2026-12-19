// Browser-Prüfung Schritt 84: Ein neues 3D-Teil bleibt beim Wechsel der Bereiche (Reiter, andere Seite) erhalten.
import { launch, openApp, reporter } from "./helpers.mjs";
const R = reporter();
const browser = await launch();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
await page.click("#area-3d"); await page.waitForFunction(() => window.__app.ws3d?.isOpen); await page.waitForSelector("#w3-create"); await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-rect");
{ const a = await toSk(0, 0), b = await toSk(100, 60); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); }
await page.fill("#w3-bar-height", "20"); await page.press("#w3-bar-height", "Enter"); await idle();
const st = () => page.evaluate(() => ({ m: !!window.__app.editor.project.model3d, n: window.__app.editor.project.model3d?.features.length, prev: !!window.__app.ws3d.preview, ls: Object.keys(localStorage).map((k) => k + ":" + (localStorage.getItem(k) || "").includes("model3d")) }));
R.check("Teil erstellt", (await st()).m);
for (const sel of ["#area-2d", "#area-3d"]) { await page.click(sel); await page.waitForTimeout(800); R.check(`Nach Reiter ${sel}: Teil noch da`, (await st()).m); }
await page.goto(new URL("planung.html", page.url()).href); await page.waitForTimeout(1500);
await page.goto(new URL("zeichnen.html#3d", page.url()).href); await page.waitForTimeout(3000);
const r = await page.evaluate(() => ({ m: !!window.__app.editor.project.model3d, prev: !!window.__app.ws3d?.preview, n: window.__app.editor.project.model3d?.features[0]?.height }));
R.check("Nach Leitungsplanung und zurück: Teil ist wieder da (kein neuer Assistent)", r.m && !r.prev && r.n === "20", JSON.stringify(r));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
