// Browser-Prüfung Schritt 65: Gewinde-Knopf im Menü und Befehle direkt an der angetippten Fläche.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-circle");
const a = await toScreen(50, 50), b = await toScreen(60, 50);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
await idle();
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
const btn = '[data-add3d="thread"]';
R.check("Gewinde-Knopf im Menü vorhanden", await page.isVisible(btn));
R.check("Knopf leuchtet noch nicht (keine runde Fläche angetippt)", !(await page.evaluate((s) => document.querySelector(s).classList.contains("rb-hot"), btn)));
// Flächen mit Lage am Bildschirm bestimmen
const faces = await page.evaluate(async () => {
  const ws = window.__app.ws3d, m = ws.last.mesh, out = [];
  for (const g of m.faceGroups) {
    const i = m.triangles[g.start] * 3;
    out.push({ id: g.faceId, nz: m.normals[i + 2] });
  }
  return out;
});
// Mantel: echter Mausklick auf die Mitte der Mantelfläche (vorne, auf halber Höhe)
const host = await page.evaluate(() => { const r = window.__app.ws3d.viewHost.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const scr = async (p) => { const s = await page.evaluate((p) => window.__app.ws3d.viewer.toScreen(p), p); return { x: host.x + s.x, y: host.y + s.y }; };
let pm = null;
for (const p of [[50, 40.2, 15], [59.8, 50, 15], [42.9, 42.9, 15], [57.1, 42.9, 15]]) {
  const s = await scr(p);
  await page.mouse.click(s.x, s.y); await idle();
  await page.waitForTimeout(150); await idle();
  if (await page.isVisible("#w3-fp-thread")) { pm = p; break; }
}
R.check("Klick auf den Mantel: Popup an der Maus mit „Gewinde“", !!pm, String(pm));
R.check("Gewinde-Knopf im Menü leuchtet", await page.evaluate((s) => document.querySelector(s).classList.contains("rb-hot"), btn));
if (pm) {
  const pop = await page.evaluate(() => { const r = document.querySelector("#w3-facepop").getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const s = await scr(pm);
  R.check("Popup steht neben dem Klickpunkt (am Rand nach innen geschoben)", Math.abs(pop.x - s.x - 16) < 60 && Math.abs(pop.y - s.y - 16) < 60, JSON.stringify({ pop, s }));
  await page.screenshot({ path: "test-results/step65-popup-gewinde.png" });
}
// Menüknopf erzeugt das Gewinde
await page.click(btn);
await idle();
const st = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.last.status.at(-1))));
R.check("Gewinde über den Menüknopf: M20, berechnet", (await page.inputValue("#w3-size")) === "M20" && st.ok, st.message ?? "");
R.check("Popup ist nach dem Befehl weg", !(await page.isVisible("#w3-facepop")));
// Deckfläche: echter Klick → „Skizze erstellen“
const top = faces.find((f) => f.nz > 0.99);
await page.keyboard.press("Escape"); await idle();
const s = await scr([50, 50, 30]);
await page.mouse.click(s.x, s.y); await idle(); await page.waitForTimeout(150); await idle();
R.check("Klick auf Deckfläche: „Skizze erstellen“ und „Bohrung“ an der Maus, kein Gewinde", await page.isVisible("#w3-fp-sketch") && await page.isVisible("#w3-fp-hole") && !(await page.isVisible("#w3-fp-thread")), String(top?.id));
await page.screenshot({ path: "test-results/step65-popup-skizze.png" });
await page.click("#w3-fp-sketch"); await idle();
const last = await page.evaluate(() => { const f = window.__app.ws3d.model.features.at(-1); return { type: f.type, face: f.face }; });
R.check("„Skizze erstellen“ legt eine Skizze auf der Deckfläche an", last.type === "sketch" && last.face === "top", JSON.stringify(last));
await page.keyboard.press("Escape");
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
