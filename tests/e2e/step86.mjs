// Browser-Prüfung Schritt 86: „Was läuft mit?“ fragt bei jeder Leitungsart alle Begleiter (Kältemittel, Kondensat, Strom, Kabelkanal);
// ein gezeichneter Kabelkanal fragt, welche Leitungen darin liegen.
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/plan";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const pg = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId); };
const scr = (px, py) => page.evaluate(([x, y]) => {
  const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect();
  const s = c.viewport.toScreen({ x, y });
  return { x: r.left + s.x, y: r.top + s.y };
}, [px * 10, -py * 10]);
const clickPx = async (px, py) => { const p = await scr(px, py); await page.mouse.click(p.x, p.y); };
await page.uncheck("#pl-snap");
const los = async () => { if (await page.isVisible("#kt-go")) await page.click("#kt-go"); }; // Fenster „Was möchtest du zeichnen?“ schließen, es liegt über dem Plan

// Grundriss und Maßstab wie in Schritt 69
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(300);
const raw = (px, py) => page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [px, -py]);
await page.click('[data-ptool="calibrate"]');
{ const a = await raw(100, 1120), b = await raw(1100, 1120); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up(); }
await page.fill("#pl-cal-len", "10");
await page.click("#pl-cal-ok");
let p;
const draw = async (tool, kind, y) => {
  await page.click(`[data-ptool="${tool}"]`);
  if (kind) await page.selectOption("#tpl-pipe-kind", kind);
  await los();
  await clickPx(300, y); await clickPx(800, y);
  await page.click("#pl-poly-done");
  await page.waitForSelector("#pl-mm-apply");
};
const count = (els, k) => els.filter((e) => (e.kind ?? e.medium) === k).length;

// Kondensat: Kältemittel, Kabelkanal, Strom
await draw("pipe", "kondensat", 200);
R.check("Kondensat fragt nach Kältemittel, Kabelkanal und Strom", await page.isVisible("#pl-mm-refr") && await page.isVisible("#pl-mm-duct") && await page.isVisible("#pl-mm-elec") && await page.locator("#pl-mm-cond").count() === 0);
await shot("begleit-kondensat");
await page.check("#pl-mm-refr"); await page.check("#pl-mm-duct"); await page.check("#pl-mm-elec");
await page.click("#pl-mm-apply");
p = await pg();
R.check("Kondensat: Saug-, Flüssigkeitsleitung, Strom und Kabelkanal angelegt", count(p.elements, "kaelte-saug") === 1 && count(p.elements, "kaelte-fluessig") === 1 && count(p.elements, "elektro") === 1 && count(p.elements, "kabel") === 1, JSON.stringify(p.elements.map((e) => e.kind ?? e.medium)));

// Strom: Kältemittel, Kondensat, Kabelkanal
await draw("pipe", "elektro", 400);
R.check("Strom fragt nach Kältemittel, Kondensat und Kabelkanal", await page.isVisible("#pl-mm-refr") && await page.isVisible("#pl-mm-cond") && await page.isVisible("#pl-mm-duct") && await page.locator("#pl-mm-elec").count() === 0);
await page.click("#pl-mm-none");

// Kältemittel: zweite Leitung, Kabelkanal, Kondensat, Strom
await draw("pipe", "kaelte-fluessig", 600);
R.check("Kältemittel fragt nach Saugleitung, Kabelkanal, Kondensat und Strom", await page.isVisible("#pl-mm-second") && await page.isVisible("#pl-mm-duct") && await page.isVisible("#pl-mm-cond") && await page.isVisible("#pl-mm-elec"));
await page.click("#pl-mm-none");

// Kabelkanal: Was liegt darin?
const before = (await pg()).elements.length;
await draw("cable", null, 800);
R.check("Kabelkanal fragt, welche Leitungen darin liegen", (await page.textContent("#pl-mm")).includes("Was liegt im Kanal?") && await page.isVisible("#pl-mm-in-refr") && await page.isVisible("#pl-mm-in-cond") && await page.isVisible("#pl-mm-in-elec"));
await shot("begleit-kabelkanal");
await page.check("#pl-mm-in-refr"); await page.check("#pl-mm-in-elec");
await page.click("#pl-mm-apply");
p = await pg();
const added = p.elements.slice(0).length - before;
R.check("Kabelkanal: Kältemittel (2) und Strom (1) liegen im Kanal, alles ein Paket", added === 4 && new Set(p.elements.slice(-3).map((e) => e.bundle)).size === 1, String(added));
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
