// Browser-Prüfung Schritt 2: Werkzeuge, Auswahl, Löschen, Rückgängig/Wiederholen, Einrasten
import { launch, openApp, reporter, clickMm, dragMm, project } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser);
// Fester Zoom: 4 px/mm, Ursprung sichtbar -> Raster 5 mm
await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 4; c.viewport.center = { x: 90, y: 60 }; c.render(); });

// Rechteck 0,0 -> 100,60 (leicht daneben geklickt, muss aufs 5-mm-Raster einrasten)
await page.click('[data-tool="rect"]');
await dragMm(page, [0.6, -0.4], [100.4, 59.7]);
let p = await project(page);
const rect = p.shapes[0];
R.check("Rechteck wird gezeichnet", p.shapes.length === 1 && rect.kind === "contour" && rect.points.length === 4);
R.check("Rechteck rastet aufs Raster ein", JSON.stringify(rect.points) === JSON.stringify([{x:0,y:0},{x:100,y:0},{x:100,y:60},{x:0,y:60}]), JSON.stringify(rect.points));

// Bohrung bei (20,30), Ziehen auf Radius ~5
await page.click('[data-tool="hole"]');
await dragMm(page, [20.3, 30.2], [25.2, 30]);
p = await project(page);
const hole = p.shapes[1];
R.check("Bohrung wird gezeichnet", hole?.kind === "hole" && hole.center.x === 20 && hole.center.y === 30, JSON.stringify(hole));
R.check("Bohrungsdurchmesser ist als geschätzt markiert", hole?.diameterStatus === "estimated", `Ø ${hole?.diameter}`);

// Kontur (Dreieck), Fang auf vorhandenen Eckpunkt (100,60)
await page.click('[data-tool="contour"]');
await clickMm(page, 120, 0); await clickMm(page, 160, 0); await clickMm(page, 101, 61);
await clickMm(page, 120.3, 0.2); // erster Punkt -> schließen
p = await project(page);
const tri = p.shapes[2];
R.check("Kontur wird durch Antippen des ersten Punkts geschlossen", tri?.kind === "contour" && tri.closed && tri.points.length === 3);
R.check("Fang auf vorhandenen Eckpunkt", tri && tri.points[2].x === 100 && tri.points[2].y === 60, JSON.stringify(tri?.points[2]));

// Skizze
await page.click('[data-tool="sketch"]');
await dragMm(page, [10, 100], [80, 120]);
p = await project(page);
R.check("Freihand-Skizze landet in der Skizzen-Ebene", p.sketch.length === 1 && p.sketch[0].points.length > 2);

// Auswahl + Verschieben der Bohrung
await page.click('[data-tool="select"]');
await dragMm(page, [25, 30], [35, 40]);
p = await project(page);
const moved = p.shapes.find((s) => s.kind === "hole");
R.check("Bohrung lässt sich verschieben", moved.center.x === 30 && moved.center.y === 40, JSON.stringify(moved.center));

// Eckpunkt ziehen
await clickMm(page, 50, 0); // Rechteck auswählen (untere Kante)
await dragMm(page, [100, 60], [110, 70]);
p = await project(page);
const r2 = p.shapes.find((s) => s.id === rect.id);
R.check("Eckpunkt einer Kontur lässt sich ziehen", r2.points[2].x === 110 && r2.points[2].y === 70, JSON.stringify(r2.points[2]));

// Rückgängig / Wiederholen
await page.keyboard.press("Control+z");
p = await project(page);
R.check("Strg+Z macht Eckpunkt-Ziehen rückgängig", p.shapes.find((s) => s.id === rect.id).points[2].x === 100);
await page.click("#btn-redo");
p = await project(page);
R.check("Wiederholen stellt es wieder her", p.shapes.find((s) => s.id === rect.id).points[2].x === 110);

// Löschen
await clickMm(page, 140, 0); // Dreieck untere Kante
const selected = await page.evaluate(() => window.__app.editor.selection);
await page.keyboard.press("Delete");
p = await project(page);
R.check("Entf löscht das ausgewählte Element", selected === tri?.id && !p.shapes.some((s) => s.id === tri?.id));
await page.click("#btn-undo");
p = await project(page);
R.check("Löschen ist rückgängig machbar", p.shapes.some((s) => s.id === tri?.id));

// Zoll-Raster
await page.selectOption("#sel-unit", "in");
const st = await page.textContent("#status-zoom");
R.check("Raster folgt der Einheit Zoll", /0,2 in|0,1 in|0,5 in/.test(st), st);
await page.screenshot({ path: "test-results/step2-desktop.png" });

// Mobil mit Touch: Rechteck per Tippen-Ziehen
const m = await openApp(browser, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
await m.page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 2; c.viewport.center = { x: 40, y: 25 }; c.render(); });
await m.page.click('[data-tool="contour"]');
const { screenOf } = await import("./helpers.mjs");
for (const [x, y] of [[0, 0], [80, 0], [80, 50], [0, 50]]) { const s = await screenOf(m.page, x, y); await m.page.touchscreen.tap(s.x, s.y); }
await m.page.click("#btn-contour-close");
const mp = await m.page.evaluate(() => window.__app.editor.project.shapes);
R.check("Mobil: Kontur per Antippen und „Kontur schließen“", mp.length === 1 && mp[0].closed && mp[0].points.length === 4, JSON.stringify(mp[0]?.points));
await m.page.screenshot({ path: "test-results/step2-mobile.png" });
const tb = await m.page.evaluate(() => { const t = document.querySelector(".toolbar"); return getComputedStyle(t).overflowX; });
R.check("Mobil: Werkzeugleiste ist wischbar", tb === "auto", tb);
const overflow = await m.page.evaluate(() => [...document.querySelectorAll(".workspace button, .workspace label, #hint, .statusbar span")].some((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5));
R.check("Mobil: alle Bedienelemente sichtbar (nichts rechts abgeschnitten)", !overflow);

R.check("Keine JavaScript-Fehler", errors.length + m.errors.length === 0, [...errors, ...m.errors].join(" | "));
await browser.close();
process.exit(R.finish());
