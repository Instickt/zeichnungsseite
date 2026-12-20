// Browser-Prüfung Schritt 40: Leitungsplanung – Rahmen aufziehen, Mehrfachauswahl verschieben/löschen;
// 3D: Kante antippen → Eingabe für Radius/Fase direkt an der Kante
import { launch, openApp, reporter, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const FIX = new globalThis.URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => window.__plan.editor.commit("Bestand", (p) => {
  p.pages[0].elements.push(
    { id: "g1", type: "device", at: { x: 2000, y: 1000 }, rotation: 0, kind: "wandgeraet", label: "WG 1", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#1565c0", note: "" },
    { id: "k1", type: "pipe", points: [{ x: 2000, y: 1000 }, { x: 6000, y: 1000 }], kind: "kondensat", label: "", color: "#00838f", diameter: 20, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: "g1", endDeviceId: null },
    { id: "g2", type: "device", at: { x: 9000, y: 6000 }, rotation: 0, kind: "wandgeraet", label: "WG 2", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#1565c0", note: "" },
  );
}));
await page.evaluate(() => { window.__plan.setTool("select"); window.__plan.fitAll(); window.__plan.canvas.zoomBy(0.5); });
await page.waitForTimeout(200);
const scr = (x, y) => page.evaluate(([x, y]) => { const c = window.__plan.canvas; const s = c.viewport.toScreen({ x, y }); const r = c.svg.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const sel = () => page.evaluate(() => window.__plan.editor.selectedIds().sort());
const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); };

// Rahmen nach rechts: nur ganz umschlossene (Gerät 1 + Leitung), nicht Gerät 2
let a = await scr(1200, 300), b = await scr(6800, 1700);
const A = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, B = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
await drag(A, B);
R.check("Rahmen wird beim Ziehen angezeigt", await page.isVisible("[data-testid=pl-select-box]"));
await page.screenshot({ path: "test-results/plan/rahmen.png" });
await page.mouse.up();
R.check("Rahmen nach rechts: Gerät 1 und Leitung gewählt, Gerät 2 nicht", JSON.stringify(await sel()) === JSON.stringify(["g1", "k1"]), JSON.stringify(await sel()));
R.check("Seitenleiste: „2 Elemente ausgewählt“", (await page.textContent("#pl-panel")).includes("2 Elemente ausgewählt"));
// gemeinsam verschieben
const g1 = await scr(2000, 1000), g1b = await scr(3000, 1000);
await drag(g1, g1b); await page.mouse.up();
const pos = await page.evaluate(() => { const els = window.__plan.editor.page.elements; const f = (id) => els.find((e) => e.id === id); return { g1: f("g1").at.x, k0: f("k1").points[0].x, k1: f("k1").points[1].x, g2: f("g2").at.x }; });
R.check("Ziehen verschiebt beide gemeinsam, Gerät 2 bleibt", Math.abs(pos.g1 - 3000) < 300 && Math.abs(pos.k0 - pos.g1) < 1 && Math.abs(pos.k1 - (6000 + pos.g1 - 2000)) < 1 && pos.g2 === 9000, JSON.stringify(pos));
// Rahmen nach links (berührt): auch Gerät 2, wenn berührt
a = await scr(9400, 6400); b = await scr(5500, 800);
await drag(a, b); await page.mouse.up();
R.check("Rahmen nach links: berührte Elemente (Leitung + Gerät 2)", JSON.stringify(await sel()) === JSON.stringify(["g2", "k1"]), JSON.stringify(await sel()));
// Strg + Klick fügt hinzu
const g1n = await scr(pos.g1, 1000);
await page.keyboard.down("Control"); await page.mouse.click(g1n.x, g1n.y); await page.keyboard.up("Control");
R.check("Strg + Klick fügt Gerät 1 hinzu", (await sel()).length === 3, JSON.stringify(await sel()));
await page.keyboard.press("Delete");
R.check("Entf löscht alle gewählten", (await page.evaluate(() => window.__plan.editor.page.elements.length)) === 0);
await page.keyboard.press("Control+z");
R.check("Rückgängig stellt alle wieder her", (await page.evaluate(() => window.__plan.editor.page.elements.length)) === 3);
// Klick ins Leere hebt Auswahl auf
const empty = await scr(7000, 4000);
await page.mouse.click(empty.x, empty.y);
R.check("Klick ins Leere hebt die Auswahl auf", (await sel()).length === 0);

// 3D: Eingabe direkt an der Kante
const { page: p3, errors: e3 } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await p3.evaluate(() => localStorage.clear());
await p3.reload();
await p3.waitForSelector("svg.drawing-svg");
const idle = () => p3.evaluate(() => window.__app.ws3d.idle());
await p3.setInputFiles("#file-open", FIX + "gehaeuse-3d.zeichnung.json");
await p3.click("#area-3d");
await p3.waitForFunction(() => window.__app.ws3d?.isOpen);
await idle();
await p3.click("[data-view3d=iso]");
const s3 = await p3.evaluate(() => { const v = window.__app.ws3d.viewer; const q = v.toScreen([0, 0, 30]); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
await p3.mouse.click(s3.x, s3.y);
await idle();
R.check("Kante angetippt: Eingabe erscheint direkt an der Kante", await p3.isVisible("#w3-edgepop"));
// die gewählte Kante rückt als Drehpunkt in die Bildmitte – Lage danach neu bestimmen
const s3n = await p3.evaluate(() => { const v = window.__app.ws3d.viewer; const q = v.toScreen([0, 0, 30]); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
Object.assign(s3, s3n);
const box = await p3.locator("#w3-edgepop").boundingBox();
R.check("Eingabe liegt nahe der Kante", Math.abs(box.x - s3.x) < 260 && Math.abs(box.y - s3.y) < 200, JSON.stringify({ box, s3 }));
R.check("Eingabefeld hat gleich den Fokus", (await p3.evaluate(() => document.activeElement?.id)) === "w3-pop-val");
const before = await p3.evaluate(() => window.__app.ws3d.last.props.volume);
await p3.keyboard.type("5");
await p3.screenshot({ path: "test-results/step40-kante-direkt.png" });
await p3.keyboard.press("Enter");
await p3.waitForFunction(() => window.__app.editor.project.model3d.features.length === 2);
await idle();
const st = await p3.evaluate(() => window.__app.ws3d.last.status);
const after = await p3.evaluate(() => window.__app.ws3d.last.props.volume);
R.check("Enter: Radius R5 an der Kante, Volumen kleiner", st.every((x) => x.ok) && after < before, `${before} → ${after}`);
R.check("Eingabe danach geschlossen", !(await p3.isVisible("#w3-edgepop")));
// Fase per Umschalter
const s4 = await p3.evaluate(() => { const v = window.__app.ws3d.viewer; const q = v.toScreen([150, 0, 30]); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
await p3.mouse.click(s4.x, s4.y);
await idle();
await p3.click("#w3-pop-chamfer");
await p3.fill("#w3-pop-val", "3");
await p3.click("#w3-pop-ok");
await p3.waitForFunction(() => window.__app.editor.project.model3d.features.length === 3);
R.check("Fase 3 über den Umschalter angelegt", await p3.evaluate(() => { const f = window.__app.editor.project.model3d.features[2]; return f.type === "chamfer" && f.size === "3" && f.edges === "picked"; }));
await p3.click("[data-view3d=iso]");
const s5 = await p3.evaluate(() => { const v = window.__app.ws3d.viewer; const q = v.toScreen([75, 0, 60]); const r = v.renderer.domElement.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
await p3.mouse.click(s5.x, s5.y);
await p3.keyboard.press("Escape");
R.check("Esc schließt die Eingabe ohne Änderung", !(await p3.isVisible("#w3-edgepop")) && (await p3.evaluate(() => window.__app.editor.project.model3d.features.length)) === 3);

// Bereiche oben: 2D-Zeichnung / 3D-CAD
await p3.click("#area-2d");
R.check("„2D-Zeichnung“ oben: 2D-Bereich aktiv", !(await p3.isVisible("#ws3d")) && (await p3.getAttribute("#area-2d", "aria-current")) === "page");
await p3.click("#area-3d");
await p3.waitForSelector("#ws3d:not([hidden])");
R.check("„3D-CAD“ oben: 3D-Bereich aktiv", (await p3.isVisible("#ws3d")) && (await p3.getAttribute("#area-3d", "aria-current")) === "page");
const pl = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await pl.goto(new globalThis.URL("planung.html", URL).href);
await pl.click("#area-3d");
await pl.waitForSelector("#ws3d:not([hidden])", { timeout: 60000 });
R.check("Aus der Leitungsplanung direkt ins 3D-CAD", await pl.isVisible("#ws3d") && (await pl.getAttribute("#area-3d", "aria-current")) === "page");
await pl.close();
await p3.screenshot({ path: "test-results/step40-bereiche.png" });
R.check("Keine JS-Fehler", errors.length === 0 && e3.length === 0, [...errors, ...e3].join(" | "));
await browser.close();
process.exit(R.finish());
