// Browser-Prüfung Schritt 3: Maßeingabe, Einheiten, fehlende Angaben
import { launch, openApp, reporter, clickMm, dragMm, project } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1300, height: 850 } });
await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 3.5; c.viewport.center = { x: 70, y: 40 }; c.render(); });
const issuesText = () => page.textContent(".issues");

R.check("Leeres Projekt meldet fehlende Außenkontur", (await issuesText()).includes("Außenkontur"));

await page.click('[data-tool="rect"]');
await dragMm(page, [0, 0], [100, 60]);
let p = await project(page);
const id = p.shapes[0].id;
R.check("Kantenmaße sind zunächst nur geschätzt", (await issuesText()).includes("Kante 1: Länge nur geschätzt (≈ 100 mm)"));
R.check("Zeichenfläche zeigt geschätzte Maße mit ≈", (await page.textContent(".layer-content")).includes("≈ 100 mm"));

// Kante 1 auf 120 mm setzen
await page.fill("#edge-0", "120");
await page.press("#edge-0", "Enter");
p = await project(page);
let c = p.shapes.find((s) => s.id === id);
R.check("Eingegebenes Maß ändert die Geometrie (120 mm)", c.points[1].x === 120 && c.points[2].x === 120, JSON.stringify(c.points));
R.check("Kante 1 ist bestätigt", c.edgeStatus[0] === "confirmed");
R.check("Bestätigtes Maß erscheint ohne ≈ auf der Zeichenfläche", (await page.textContent(".layer-content")).includes("120 mm"));

// Ungültige Eingabe
await page.fill("#edge-1", "sechzig");
await page.press("#edge-1", "Enter");
const err = await page.textContent("#edge-1-err");
R.check("Ungültige Eingabe zeigt verständliche Fehlermeldung", err.includes("keine gültige Länge"), err);
p = await project(page);
R.check("Ungültige Eingabe ändert nichts", p.shapes[0].edgeStatus[1] === "estimated");

// Einheit Zoll: Kante 2 = 2 in -> 50,8 mm
await page.selectOption("#sel-unit", "in");
await page.fill("#edge-1", "2");
await page.press("#edge-1", "Enter");
p = await project(page);
c = p.shapes[0];
R.check("Zoll-Eingabe: 2 in = 50,8 mm", Math.abs(c.points[2].y - 50.8) < 1e-9, JSON.stringify(c.points[2]));
R.check("Anzeige in Zoll", (await page.textContent(".layer-content")).includes("2 in"));
await page.selectOption("#sel-unit", "mm");
R.check("Zurück in mm: 50,8 mm angezeigt", (await page.textContent(".layer-content")).includes("50,8 mm"));

// Geschätzte Werte explizit übernehmen
for (const i of [2, 3]) {
  await page.click(`.edge-item:has(#edge-${i}) button:has-text("übernehmen")`);
}
p = await project(page);
R.check("„≈ übernehmen“ bestätigt die übrigen Kanten", p.shapes[0].edgeStatus.every((s) => s === "confirmed"), p.shapes[0].edgeStatus.join(","));

// Rückgängig der Maßänderung
await page.keyboard.press("Escape");
await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
p = await project(page);
R.check("Rückgängig nimmt Maßänderungen zurück", Math.abs(p.shapes[0].points[2].y - 60) < 1e-9, JSON.stringify(p.shapes[0].points[2]));
await page.keyboard.press("Control+y"); await page.keyboard.press("Control+y"); await page.keyboard.press("Control+y");

// Bohrung
await page.click('[data-tool="hole"]');
await dragMm(page, [30, 25], [35, 25]);
await page.fill("#hole-d", "8,5");
await page.press("#hole-d", "Enter");
await page.fill("#hole-x", "20");
await page.fill("#hole-y", "25,4");
await page.click('button:has-text("Lage setzen")');
p = await project(page);
const hole = p.shapes.find((s) => s.kind === "hole");
R.check("Bohrung: Durchmesser 8,5 mm bestätigt", hole.diameter === 8.5 && hole.diameterStatus === "confirmed");
R.check("Bohrung: Lage 20 / 25,4 mm ab linker unterer Ecke", hole.center.x === 20 && hole.center.y === 25.4 && hole.positionStatus === "confirmed", JSON.stringify(hole.center));

// Teiledaten
await page.keyboard.press("Escape");
await page.fill("#meta-title", "Halteplatte");
await page.fill("#meta-material", "S235JR");
await page.fill("#meta-thickness", "5");
await page.press("#meta-thickness", "Tab");
await page.waitForTimeout(100);
p = await project(page);
R.check("Teiledaten werden übernommen", p.meta.title === "Halteplatte" && p.meta.material === "S235JR" && p.meta.thickness === 5, JSON.stringify(p.meta));
const finalIssues = await issuesText();
R.check("Keine fehlenden Angaben mehr", finalIssues.includes("Alle für das MVP nötigen Angaben sind bestätigt"), finalIssues.slice(0, 200));

// Ziehen eines Eckpunkts hebt Bestätigung auf
await page.click('[data-tool="select"]');
await clickMm(page, 60, 0);
await dragMm(page, [120, 50.8], [125, 50.8]);
p = await project(page);
R.check("Eckpunkt ziehen macht betroffene Maße wieder „geschätzt“", p.shapes[0].edgeStatus[1] === "estimated" && p.shapes[0].edgeStatus[0] === "confirmed", p.shapes[0].edgeStatus.join(","));
await page.keyboard.press("Control+z");
await clickMm(page, 60, 0);
await page.screenshot({ path: "test-results/step3-desktop.png" });

const m = await openApp(browser, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
await m.page.screenshot({ path: "test-results/step3-mobile.png" });
const tb = await m.page.evaluate(() => { const t = document.querySelector(".toolbar"); return getComputedStyle(t).overflowX; });
R.check("Mobil: Werkzeugleiste ist wischbar", tb === "auto", tb);
const overflow = await m.page.evaluate(() => [...document.querySelectorAll(".workspace button, .workspace label, #hint, .statusbar span")].some((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 0.5; }));
R.check("Mobil: nichts rechts abgeschnitten", !overflow);
R.check("Keine JavaScript-Fehler", errors.length + m.errors.length === 0, [...errors, ...m.errors].join(" | "));
await browser.close();
process.exit(R.finish());
