// Browser-Prüfung Schritt 27: nach dem Anlegen automatisch zurück auf „Auswählen“
import { dragMm, launch, openApp, reporter, URL, singlePipes } from "./helpers.mjs";
const browser = await launch();
singlePipes(browser);
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const pressed = (sel) => page.getAttribute(sel, "aria-pressed");
await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 3.5; c.viewport.center = { x: 60, y: 30 }; c.render(); });
await page.click('[data-tool="rect"]');
await dragMm(page, [0, 0], [100, 60]);
R.check("Zeichnung: nach Rechteck wieder „Auswahl“, Rechteck ausgewählt", (await pressed('[data-tool="select"]')) === "true" && (await page.evaluate(() => !!window.__app.editor.selection)));
await dragMm(page, [40, 70], [60, 80]); // freie Fläche: verschiebt nur die Ansicht
R.check("Weiterer Zug legt kein neues Element an", (await page.evaluate(() => window.__app.editor.project.shapes.length)) === 1);
await page.click('[data-tool="hole"]');
await dragMm(page, [30, 30], [35, 30]);
R.check("Nach Bohrung wieder „Auswahl“", (await pressed('[data-tool="select"]')) === "true" && (await page.evaluate(() => window.__app.editor.project.shapes.length)) === 2);
await page.click('[data-tool="contour"]');
for (const [x, y] of [[110, 0], [140, 0], [140, 30]]) { const s = await page.evaluate(([x, y]) => { const { canvas } = window.__app; const r = canvas.svg.getBoundingClientRect(); const q = canvas.viewport.toScreen({ x, y }); return { x: r.left + q.x, y: r.top + q.y }; }, [x, y]); await page.mouse.click(s.x, s.y); }
await page.click("#btn-contour-close");
R.check("Nach „Kontur schließen“ wieder „Auswahl“", (await pressed('[data-tool="select"]')) === "true" && (await page.evaluate(() => window.__app.editor.project.shapes.filter((s) => s.kind === "contour").length)) === 2);

// Leitungsplanung
const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(new globalThis.URL("planung.html", URL).href);
await p.waitForSelector("#pl-panel section");
await p.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await p.reload();
await p.waitForFunction(() => window.__plan?.editor);
const box = await p.evaluate(() => { const r = window.__plan.canvas.svg.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const at = (fx, fy) => p.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
await p.click('[data-ptool="pipe"]'); await p.click("#kt-close");
await at(0.2, 0.5); await at(0.5, 0.5);
await p.click("#pl-poly-done");
await p.waitForTimeout(50);
R.check("Planung: nach „Fertig“ wieder „Auswahl“", (await p.getAttribute('[data-ptool="select"]', "aria-pressed")) === "true" && (await p.evaluate(() => window.__plan.editor.page.elements.length)) === 1);
await at(0.7, 0.3);
R.check("Weiterer Klick legt kein neues Rohr an", (await p.evaluate(() => window.__plan.editor.page.elements.length)) === 1);
await p.click('[data-ptool="device"]');
await at(0.7, 0.7);
await p.waitForTimeout(50);
R.check("Nach Gerät wieder „Auswahl“, Gerät ausgewählt", (await p.getAttribute('[data-ptool="select"]', "aria-pressed")) === "true" && (await p.evaluate(() => window.__plan.editor.selection !== null)));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
