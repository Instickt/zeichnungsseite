// Browser-Prüfung Schritt 41: Leitungsplanung – „Setzen“ fährt beim Zeichnen an der Maus mit,
// angetippte Leitung: „Löschen“ und „Erweitern“ direkt am Element
import { launch, reporter, URL, singlePipes } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
singlePipes(browser);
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
const host = await page.locator("#pl-canvas-host").boundingBox();
const P = (fx, fy) => ({ x: host.x + host.width * fx, y: host.y + host.height * fy });
const els = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements)));
const vis = (sel) => page.isVisible(sel);

for (const tool of ["pipe", "duct", "cable"]) {
  await page.evaluate((t) => window.__plan.setTool(t), tool);
  const a = P(0.3, 0.4), b = P(0.5, 0.4);
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.click(b.x, b.y);
  const c = P(0.5, 0.6);
  await page.mouse.move(c.x, c.y, { steps: 5 });
  const fb = await page.locator("#pl-float-set").boundingBox();
  R.check(`${tool}: „Setzen“ fährt an der Maus mit`, !!fb && Math.abs(fb.x - c.x) < 60 && Math.abs(fb.y - c.y) < 60, JSON.stringify({ fb, c }));
  if (tool === "pipe") await page.screenshot({ path: "test-results/plan/setzen.png" });
  // auf den Knopf zufahren: er bleibt stehen
  await page.mouse.move(fb.x + 5, fb.y + 5, { steps: 6 });
  const fb2 = await page.locator("#pl-float-set").boundingBox();
  R.check(`${tool}: beim Zufahren bleibt der Knopf stehen`, Math.abs(fb2.x - fb.x) < 1 && Math.abs(fb2.y - fb.y) < 1);
  const n0 = (await els()).length;
  await page.click("#pl-float-set");
  const e = (await els()).at(-1);
  R.check(`${tool}: „Setzen“ = Fertig (Leitung mit 2 Punkten angelegt)`, (await els()).length === n0 + 1 && e.points.length === 2, e?.type);
}
// Kabelkanal fragt danach, was darin liegt – hier „Leerer Kanal“
if (await vis("#pl-mm-none")) await page.click("#pl-mm-none");
R.check("Nach dem Setzen: Auswahl aktiv, „Löschen“ und „Erweitern“ am Element", await vis("#pl-fe-del") && await vis("#pl-fe-ext"));
await page.screenshot({ path: "test-results/plan/loeschen-erweitern.png" });
// Erweitern am Ende
const last = (await els()).at(-1);
await page.click("#pl-fe-ext");
R.check("Erweitern: zurück im Zeichenmodus mit den vorhandenen Punkten", await page.evaluate(() => document.querySelector("[data-ptool=cable]")?.getAttribute("aria-pressed")) === "true" && await vis("#pl-float-set"));
const d = P(0.7, 0.4);
await page.mouse.move(d.x, d.y, { steps: 4 });
await page.mouse.click(d.x, d.y);
await page.mouse.move(d.x, d.y + 80, { steps: 3 });
await page.click("#pl-float-set");
let all = await els();
let ext = all.find((x) => x.id === last.id);
R.check("Erweitern + Setzen: dieselbe Leitung hat jetzt 3 Punkte, keine neue", all.length === 3 && ext.points.length === 3, JSON.stringify(ext.points.length));
await page.keyboard.press("Control+z");
R.check("Rückgängig: wieder 2 Punkte", (await els()).find((x) => x.id === last.id).points.length === 2);
// Erweitern abbrechen (Esc) ändert nichts
await page.evaluate((id) => { window.__plan.setTool("select"); window.__plan.editor.select(id); }, last.id);
await page.click("#pl-fe-ext");
await page.keyboard.press("Escape");
R.check("Esc beim Erweitern: Leitung unverändert", (await els()).find((x) => x.id === last.id).points.length === 2 && (await els()).length === 3);
// Löschen
await page.evaluate((id) => { window.__plan.setTool("select"); window.__plan.editor.select(id); }, last.id);
await page.click("#pl-fe-del");
R.check("„Löschen“ am Element entfernt die Leitung", (await els()).length === 2 && !(await vis("#pl-float-edit")));
await page.keyboard.press("Control+z");
R.check("Rückgängig nach Löschen", (await els()).length === 3);
// Klick ins Leere: Knöpfe weg
const em = P(0.9, 0.9);
await page.mouse.click(em.x, em.y);
R.check("Klick ins Leere: keine Knöpfe", !(await vis("#pl-float-edit")) && !(await vis("#pl-float-set")));
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
