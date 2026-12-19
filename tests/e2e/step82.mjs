// Browser-Prüfung Schritt 82: Jeder Knopf oben im 3D-Menüband zeigt rechts ein bewegtes Hinweisbild mit Erklärung.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/w3-82";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = async () => { await page.evaluate(() => window.__app.ws3d.idle()); await page.waitForTimeout(60); await page.evaluate(() => window.__app.ws3d.idle()); };
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-rect");
{ const a = await toSk(0, 0), b = await toSk(100, 60); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); }
await page.fill("#w3-bar-height", "20"); await page.press("#w3-bar-height", "Enter"); await idle();
const card = async (cmd) => page.evaluate((cmd) => { const c = document.querySelector("#w3-cmdhelp"); return !!c && c.dataset.cmd === cmd && c.querySelectorAll("svg animate, svg animateTransform").length > 0 && c.textContent.length > 60; }, cmd);
const missing = [];
for (const cmd of ["sketch", "hole", "pocket", "pattern", "fillet", "chamfer", "plane", "thread", "shell"]) {
  const sel = `[data-add3d=${cmd}]`;
  if (await page.isEnabled(sel)) { await page.click(sel); await idle(); }
  else await page.evaluate((c) => window.__app.ws3d.showCommandHelp(c), cmd);
  if (!(await card(cmd))) missing.push(cmd);
  await page.keyboard.press("Escape"); await idle();
}
for (const k of ["measure", "selall", "color", "body", "sheet"]) {
  await page.click(`#btn-3d-${k}`); await idle();
  if (!(await card(k))) missing.push(k);
  await page.keyboard.press("Escape"); await page.evaluate(() => { document.querySelector("#w3-colorpop")?.setAttribute("hidden", ""); for (const d of document.querySelectorAll("dialog[open]")) d.close(); }); await idle();
  if (k === "measure") { await page.click("#btn-3d-measure"); await idle(); }
}
R.check("Alle Knöpfe oben zeigen rechts ein bewegtes Hinweisbild mit Erklärung", missing.length === 0, missing.join(", "));
await page.evaluate(() => window.__app.ws3d.showCommandHelp("groove"));
R.check("Einstich (nur Welle) hat ebenso ein Hinweisbild", await card("groove"));
await page.click("[data-add3d=pattern]"); await idle();
await page.screenshot({ path: `${OUT}/hinweis-muster.png` });
await page.click("#w3-cmdhelp-close");
R.check("Hinweis lässt sich mit × ausblenden", !(await page.isVisible("#w3-cmdhelp")));
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
