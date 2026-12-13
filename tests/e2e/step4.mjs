// Browser-Prüfung Schritt 4: Skizze -> Vorschläge -> übernehmen/verwerfen
import { launch, openApp, reporter, screenOf, clickMm, project } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1300, height: 850 } });
await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 3.5; c.viewport.center = { x: 60, y: 35 }; c.render(); });

async function strokeMm(points) {
  const s0 = await screenOf(page, ...points[0]);
  await page.mouse.move(s0.x, s0.y);
  await page.mouse.down();
  for (const p of points.slice(1)) { const s = await screenOf(page, ...p); await page.mouse.move(s.x, s.y, { steps: 6 }); }
  await page.mouse.up();
}
await page.click('[data-tool="sketch"]');
// leicht schiefes, handgezeichnetes Rechteck
await strokeMm([[0, 0], [50, 1.5], [101, 0.5], [100, 30], [99, 61], [50, 60], [1, 59], [0.5, 30], [0, 0.5]]);
// Kreis um (25,30), r = 8
const circle = Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * Math.PI * 2; return [25 + 8 * Math.cos(t), 30 + 8 * Math.sin(t)]; });
await strokeMm(circle);
// offener Strich
await strokeMm([[120, 0], [140, 20], [150, 50]]);
let p = await project(page);
const sketchBefore = JSON.stringify(p.sketch.map((s) => s.points));
R.check("3 Skizzenstriche gezeichnet", p.sketch.length === 3);

await page.click("#btn-recognize");
p = await project(page);
const sugg = p.shapes.filter((s) => s.origin === "suggestion");
const toastText = await page.textContent("#toast");
R.check("Erkennung erzeugt 2 Vorschläge (Kontur + Bohrung)", sugg.length === 2 && sugg.some((s) => s.kind === "contour") && sugg.some((s) => s.kind === "hole"), JSON.stringify(sugg.map((s) => s.kind)));
R.check("Offener Strich wird begründet nicht erkannt", toastText.includes("nicht geschlossen"), toastText);
const rect = sugg.find((s) => s.kind === "contour");
R.check("Rechteck-Vorschlag hat 4 rechtwinklige Ecken", rect.points.length === 4 && rect.points.every((a, i) => { const b = rect.points[(i + 1) % 4]; return a.x === b.x || a.y === b.y; }), JSON.stringify(rect.points));
R.check("Skizze bleibt unverändert", JSON.stringify(p.sketch.map((s) => s.points)) === sketchBefore);
R.check("Vorschläge zählen nicht als bestätigte Geometrie", (await page.textContent(".issues")).includes("Keine geschlossene Außenkontur"));
R.check("Liste meldet offene Vorschläge", (await page.textContent(".issues")).includes("2 erkannte Vorschläge"));
await page.screenshot({ path: "test-results/step4-suggestions.png" });

// Kontur-Vorschlag auswählen und übernehmen
await clickMm(page, rect.points[0].x + 30, rect.points[0].y);
let sel = await page.evaluate(() => window.__app.editor.selection);
R.check("Vorschlag lässt sich auswählen", sel === rect.id, sel);
R.check("Seitenleiste zeigt „Vorschlag aus der Skizze“", (await page.textContent("#panel")).includes("Vorschlag aus der Skizze"));
await page.click('#panel button:has-text("Übernehmen")');
p = await project(page);
const accepted = p.shapes.find((s) => s.id === rect.id);
R.check("Übernommener Vorschlag wird Kontur, Maße bleiben geschätzt", accepted.origin === "user" && accepted.edgeStatus.every((s) => s === "estimated"));

// Bohrung verwerfen
const hole = sugg.find((s) => s.kind === "hole");
await page.evaluate((id) => window.__app.editor.select(id), hole.id);
await page.click('#panel button:has-text("Verwerfen")');
p = await project(page);
R.check("Verworfener Vorschlag ist weg", !p.shapes.some((s) => s.id === hole.id));
await page.keyboard.press("Control+z");
p = await project(page);
R.check("Verwerfen lässt sich rückgängig machen", p.shapes.some((s) => s.id === hole.id && s.origin === "suggestion"));

// Skizze ausblenden
await page.uncheck("#chk-sketch");
const hidden = await page.evaluate(() => getComputedStyle(document.querySelector(".sketch-layer")).display);
R.check("Skizze lässt sich ausblenden", hidden === "none");
await page.check("#chk-sketch");

// Ohne Netzwerkzugriff: Erkennung arbeitet lokal
const requests = [];
page.on("request", (r) => requests.push(r.url()));
await page.click('[data-tool="sketch"]');
await strokeMm([[130, 60], [160, 60], [160, 80], [130, 80], [130, 60]]);
await page.click("#btn-recognize");
R.check("Erkennung sendet keine Netzwerkanfragen", requests.length === 0, requests.join(", "));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
