// Browser-Prüfung Schritt 31: Spiegeln, Duplizieren, Muster, Versetzen, Ausrichten, Gruppieren, Konturprüfung
import { clickMm, dragMm, launch, openApp, project, reporter, screenOf } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 3.5; c.viewport.center = { x: 60, y: 30 }; c.render(); });
await page.click("#chk-snap").catch(() => {});
await page.click('[data-tool="rect"]');
await dragMm(page, [0, 0], [100, 60]);
await page.click('[data-tool="hole"]');
await dragMm(page, [20, 20], [24, 20]);
const holes = async () => (await project(page)).shapes.filter((s) => s.kind === "hole");
const h0 = (await holes())[0];
R.check("Bohrung ausgewählt, Bereich „Bearbeiten“ sichtbar", await page.isVisible("#edit-tools"));

// Duplizieren
await page.click("#edit-dup summary");
await page.fill("#ed-dx", "30");
await page.fill("#ed-dy", "0");
await page.click("#ed-duplicate");
let hs = await holes();
R.check("Duplizieren mit Versatz 30 mm", hs.length === 2 && Math.abs(hs[1].center.x - h0.center.x - 30) < 1e-6 && hs[1].diameter === h0.diameter, JSON.stringify(hs.map((h) => h.center)));

// Spiegeln (Kopie an der Teilmitte)
await page.click("#edit-mirror summary");
await page.selectOption("#ed-mirror-ref", "part");
await page.click("#ed-mirror");
hs = await holes();
R.check("Gespiegelte Kopie an der Teilmitte", hs.length === 3 && hs.some((h) => Math.abs(h.center.x - (100 - hs[1].center.x)) < 1e-6), JSON.stringify(hs.map((h) => h.center.x)));

// Kreismuster
await page.evaluate((id) => window.__app.editor.select(id), h0.id);
await page.click("#edit-circ summary");
await page.fill("#ed-pc-n", "6");
await page.click("#ed-pc-center");
await page.click("#ed-pattern-circ");
hs = await holes();
R.check("Kreismuster: 5 Kopien um die Teilmitte", hs.length === 8, String(hs.length));
const ring = hs.slice(3).map((h) => Math.hypot(h.center.x - 50, h.center.y - 30));
R.check("Alle Kopien im gleichen Abstand zur Mitte", ring.every((d) => Math.abs(d - Math.hypot(h0.center.x - 50, h0.center.y - 30)) < 1e-6));
await page.click("#btn-undo");
R.check("Rückgängig entfernt das ganze Muster", (await holes()).length === 3);

// Muster entlang Kontur
await page.evaluate((id) => window.__app.editor.select(id), h0.id);
await page.click("#edit-path summary");
await page.fill("#ed-pk-n", "8");
await page.fill("#ed-pk-in", "8");
await page.click("#ed-pattern-path");
hs = await holes();
const inside = hs.every((h) => h.center.x >= 0 && h.center.x <= 100 && h.center.y >= 0 && h.center.y <= 60);
R.check("Muster entlang Kontur: 8 Exemplare, alle innerhalb", hs.length === 3 + 7 && inside, String(hs.length));
await page.click("#btn-undo");

// Mehrfachauswahl, Ausrichten, Gruppieren
hs = await holes();
const p1 = await screenOf(page, hs[0].center.x + hs[0].diameter / 2, hs[0].center.y);
const p2 = await screenOf(page, hs[2].center.x + hs[2].diameter / 2, hs[2].center.y);
await page.evaluate((id) => window.__app.editor.select(id), hs[2].id);
await page.keyboard.down("Control");
await page.mouse.click(p1.x, p1.y);
await page.keyboard.up("Control");
R.check("Strg+Klick: zwei Elemente ausgewählt", (await page.evaluate(() => window.__app.editor.selectedIds().length)) === 2 && (await page.textContent("#multi-summary h2")).includes("2 Elemente"));
// Primär = zuletzt angeklickt (h0); h2 wird ausgerichtet
await page.click("#edit-align summary");
await page.selectOption("#ed-align-ref", "primary");
await page.click("#ed-align-bottom");
hs = await holes();
R.check("Ausrichten unten am zuletzt angeklickten", Math.abs(hs[2].center.y - hs[0].center.y) < 1e-6);
await page.click("#ed-group");
R.check("Gruppe angelegt", (await project(page)).groups.length === 1);
await page.mouse.click(5, 300); // freie Fläche? -> Auswahl aufheben über Escape
await page.keyboard.press("Escape");
await page.evaluate(() => window.__app.editor.select(null));
await page.mouse.click(p1.x, p1.y);
R.check("Klick auf ein Gruppenmitglied wählt die ganze Gruppe", (await page.evaluate(() => window.__app.editor.selectedIds().length)) === 2);
await page.click("#ed-ungroup");
R.check("Gruppe aufgelöst", (await project(page)).groups.length === 0);

// Kontur versetzen
const rect = (await project(page)).shapes.find((s) => s.kind === "contour");
await page.evaluate((id) => window.__app.editor.select(id), rect.id);
await page.click("#edit-offset summary");
await page.fill("#ed-off-d", "5");
await page.selectOption("#ed-off-dir", "in");
await page.click("#ed-offset");
const cs = (await project(page)).shapes.filter((s) => s.kind === "contour");
const inner = cs.find((c) => c.id !== rect.id);
R.check("Kontur 5 mm nach innen versetzt", cs.length === 2 && Math.min(...inner.points.map((q) => q.x)) === 5 && Math.max(...inner.points.map((q) => q.x)) === 95);

// Konturprüfung
await page.evaluate(() => { const ed = window.__app.editor; ed.commit("Test", (p) => { const c = p.shapes.filter((s) => s.kind === "contour")[1]; c.points = [{ x: 5, y: 5 }, { x: 40, y: 40 }, { x: 40, y: 5 }, { x: 5, y: 40 }]; }); });
const issues = await page.textContent(".issues");
R.check("Konturprüfung meldet Selbstüberschneidung", issues.includes("überschneidet sich selbst"));
await page.evaluate(() => { const ed = window.__app.editor; ed.commit("Test", (p) => { const c = p.shapes.filter((s) => s.kind === "contour")[1]; c.points = [{ x: 80, y: 10 }, { x: 130, y: 10 }, { x: 130, y: 20 }, { x: 80, y: 20 }]; }); });
R.check("Konturprüfung meldet sich schneidende Konturen", (await page.textContent(".issues")).includes("überschneiden sich"));
await page.evaluate((id) => window.__app.editor.select(id), h0.id);
// Bohrung: Kegelsenkung und Kantenabstand
await page.check("#ht-sel-countersink");
R.check("Kegelsenkung wählbar, Werte offen", (await page.evaluate((id) => JSON.stringify(window.__app.editor.findItem(id).countersink), h0.id)) === '{"diameter":null,"angle":null}');
await page.fill("#cs-d", "16"); await page.press("#cs-d", "Enter");
await page.click("#cs-angle-90");
R.check("Senkung Ø16 × 90° gespeichert", (await page.evaluate((id) => JSON.stringify(window.__app.editor.findItem(id).countersink), h0.id)) === '{"diameter":16,"angle":90}');
await page.check("#ht-sel-counterbore");
R.check("Flachsenkung schließt Kegelsenkung aus", await page.evaluate((id) => { const h = window.__app.editor.findItem(id); return !!h.counterbore && h.countersink === null; }, h0.id));
await page.click("#hole-edges summary");
await page.fill("#hole-right", "15");
await page.fill("#hole-top", "12");
await page.click("#hole-edges-set");
const hc = await page.evaluate((id) => window.__app.editor.findItem(id), h0.id);
R.check("Lage über Abstand von rechts/oben gesetzt (100−15, 60−12)", hc.center.x === 85 && hc.center.y === 48 && hc.positionStatus === "confirmed", JSON.stringify(hc.center));
await page.screenshot({ path: "test-results/cad-bearbeiten.png" });
R.check("Keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
