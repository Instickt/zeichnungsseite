// Browser-Prüfung Schritt 96 (Hotfix Drehpunkt): Gedreht wird um die Mitte des Teils; Fläche oder Kante gewählt →
// um deren Mitte; Auswahl aufheben → wieder die Teilmitte. Baugruppe: gewähltes Bauteil = Drehpunkt.
import { launch, openApp, reporter, BASE } from "./helpers.mjs";
const FIX = new globalThis.URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page: p, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await p.evaluate(() => localStorage.clear());
await p.reload();
await p.waitForSelector("svg.drawing-svg");
const idle = () => p.evaluate(() => window.__app.ws3d.idle());
await p.setInputFiles("#file-open", FIX + "gehaeuse-3d.zeichnung.json");
await p.click("#area-3d");
await p.waitForFunction(() => window.__app.ws3d?.isOpen);
await idle();
await p.click("[data-view3d=iso]");
await idle();
const target = () => p.evaluate(() => window.__app.ws3d.viewer.controls.target.toArray().map((x) => Math.round(x * 1000) / 1000));
const near = (a, b, tol = 0.05) => a.every((x, i) => Math.abs(x - b[i]) < tol);
const scr = (pt) => p.evaluate((pt) => { const v = window.__app.ws3d.viewer; const q = v.toScreen(pt); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, pt);
// Gehäuse 150 × 100 × 60
R.check("Ohne Auswahl: Drehpunkt = Mitte des Teils", near(await target(), [75, 50, 30]), JSON.stringify(await target()));
// Kante vorne links (senkrecht, x=0 y=0) antippen
let s = await scr([0, 0, 30]);
await p.mouse.click(s.x, s.y); await idle();
R.check("Kante gewählt: Drehpunkt = Mitte der Kante (0/0/30)", near(await target(), [0, 0, 30]), JSON.stringify(await target()));
R.check("Kante liegt danach in der Bildmitte", await p.evaluate(() => { const v = window.__app.ws3d.viewer, q = v.toScreen([0, 0, 30]), r = v.renderer.domElement.getBoundingClientRect(); return Math.abs(q.x - r.width / 2) < 2 && Math.abs(q.y - r.height / 2) < 2; }));
await p.keyboard.press("Escape"); await idle();
R.check("Auswahl aufgehoben (Esc): wieder Mitte des Teils", near(await target(), [75, 50, 30]), JSON.stringify(await target()));
// Oberseite antippen
s = await scr([40, 30, 60]);
await p.mouse.click(s.x, s.y); await idle();
R.check("Fläche oben gewählt: Drehpunkt = Mitte der Fläche (75/50/60)", near(await target(), [75, 50, 60]), JSON.stringify(await target()));
// Drehen mit der mittleren Maustaste: Drehpunkt bleibt
const c = await p.evaluate(() => { const r = window.__app.ws3d.viewer.renderer.domElement.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await p.mouse.move(c.x + 200, c.y + 150); await p.mouse.down({ button: "middle" }); await p.mouse.move(c.x + 280, c.y + 120, { steps: 6 }); await p.mouse.up({ button: "middle" });
R.check("Beim Drehen bleibt die Flächenmitte der Drehpunkt", near(await target(), [75, 50, 60]), JSON.stringify(await target()));
await p.keyboard.press("Escape"); await idle();
R.check("Weggeklickt: wieder Mitte des Teils", near(await target(), [75, 50, 30]), JSON.stringify(await target()));
R.check("Keine Fehler (3D)", errors.length === 0, errors.join(" | "));

// Baugruppe

const a = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const e2 = [];
a.on("pageerror", (e) => e2.push(e.message));
await a.goto(new globalThis.URL("baugruppe.html", BASE).href);
await a.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("bkbcadx-baugruppe"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await a.reload();
await a.click("#asm-empty-demo");
await a.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
const aidle = () => a.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
await aidle();
const at = () => a.evaluate(() => window.__asm.viewer.controls.target.toArray());
const center = () => a.evaluate(() => { const b = window.__asm.viewer.bounds(); const c = b.getCenter(b.min.clone()); return [c.x, c.y, c.z]; });
await a.evaluate(() => window.__asm.clear()); await aidle();
R.check("Baugruppe ohne Auswahl: Drehpunkt = Mitte der Baugruppe", near(await at(), await center(), 0.5), JSON.stringify([await at(), await center()]));
const pid = await a.evaluate(() => window.__asm.doc.parts[2].id);
await a.evaluate((id) => window.__asm.selectPart(id), pid); await aidle();
const pc = await a.evaluate((id) => window.__asm.viewer.centerOf(id), pid);
R.check("Bauteil angeklickt: Drehpunkt = Mitte des Bauteils", near(await at(), pc, 0.5), JSON.stringify([await at(), pc]));
await a.evaluate(() => window.__asm.clear()); await aidle();
R.check("Weggeklickt: wieder Mitte der Baugruppe", near(await at(), await center(), 0.5));
R.check("Keine Fehler (Baugruppe)", e2.length === 0, e2.join(" | "));
await browser.close();
process.exit(R.finish());
