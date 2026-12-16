// Browser-Prüfung Schritt 77: Messen in der Baugruppe – Knopf, Fläche/Fläche, Bohrung (Ø), Achsabstand,
// Kreismittelpunkte, Maßlinie im Bild, Esc beendet.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/asm77";
mkdirSync(OUT, { recursive: true });
const b = await launch();
const R = reporter();
const page = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const idle = () => page.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
await page.goto(new URL("baugruppe.html", BASE).href);
await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("bkbcadx-baugruppe"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await page.reload();
await page.waitForSelector("#asm-empty:not([hidden])");
await page.click("#asm-empty-demo");
await page.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
await idle();
await page.evaluate(() => {
  const [, w, s] = window.__asm.doc.parts;
  window.__asm.setPose(w.id, { p: [0, 300, 0], q: [0, 0, 0, 1] });
  window.__asm.setPose(s.id, { p: [30, 10, 40], q: [0, 0, 0, 1] });
});
await idle();
await page.evaluate(() => window.__asm.viewer.fit([-0.6, -1, 0.7]));
const ov = await page.evaluate(() => [...document.querySelectorAll(".bkb-bar")].map((e) => e.scrollWidth - e.clientWidth));
R.check("Leiste: Knopf „Messen“ da, Leiste läuft nicht über", (await page.textContent("#asm-measure")).trim() === "Messen" && ov.every((x) => x <= 0), JSON.stringify(ov));
await page.click("#asm-measure");
R.check("Messen an: Knopf gedrückt, rechts „Messen“", await page.getAttribute("#asm-measure", "aria-pressed") === "true" && await page.isVisible("#asm-measure-props"));

const plate = "Grundplatte (Beispiel)", strap = "Lasche (Beispiel)";
const find = (part, kind, pred) => page.evaluate(([a, b, c]) => window.__asm.find(a, b, c), [part, kind, pred]);
const pick = (ref) => page.evaluate((r) => window.__asm.pick(r), ref);
const pairText = () => page.textContent("#asm-measure-pair");

// Grundplatte oben / Lasche unten: parallele Flächen, Abstand = Lasche z 40 minus Plattendicke
const top = await find(plate, "face", "t.kind==='plane' && t.n[2] > 0.99");
const bot = await find(strap, "face", "t.kind==='plane' && t.n[2] < -0.99");
await pick(top); await pick(bot);
const want = await page.evaluate(([a, b]) => { const A = window.__asm.world(a), B = window.__asm.world(b); return Math.abs(B.p[2] - A.p[2]); }, [top, bot]);
let pt = await pairText();
const shown = Number(pt.match(/Abstand der Flächen \(senkrecht\)([\d.,]+) mm/)?.[1].replace(".", "").replace(",", "."));
R.check("Fläche zu Fläche: senkrechter Abstand richtig", Math.abs(shown - want) < 0.01 && want > 1, JSON.stringify({ shown, want }));
R.check("Maßlinie mit Wert im Bild", await page.isVisible("#asm-measure-label") && /mm/.test(await page.textContent("#asm-measure-label")));
await page.evaluate(() => { document.getElementById("toast").hidden = true; });
await page.screenshot({ path: `${OUT}/01-messen-flaeche-flaeche.png` });

// Bohrung: Ø
const h0 = await find(plate, "face", "t.kind==='cyl' && Math.abs(t.p[0]-20)<1e-6 && Math.abs(t.p[1]-20)<1e-6");
await pick(h0);
const it = await page.textContent('[data-testid="asm-measure-item-0"]');
const r0 = await page.evaluate((r) => window.__asm.world(r).r, h0);
R.check("Drittes Element beginnt neu; Bohrung zeigt Ø", /Bohrung/.test(it) && it.includes(`Ø ${String(Math.round(2 * r0 * 100) / 100).replace(".", ",")} mm`), it);

// zweite Bohrung der Platte: Achsabstand
const h1 = await find(plate, "face", "t.kind==='cyl' && t.internal && !(Math.abs(t.p[0]-20)<1e-6 && Math.abs(t.p[1]-20)<1e-6)");
await pick(h1);
const wantAx = await page.evaluate(([a, b]) => { const A = window.__asm.world(a), B = window.__asm.world(b); return Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1]); }, [h0, h1]);
pt = await pairText();
const ax = Number(pt.match(/Achsabstand \(Mittellinien\)([\d.,]+) mm/)?.[1].replace(".", "").replace(",", "."));
R.check("Bohrung zu Bohrung: Achsabstand richtig", Math.abs(ax - wantAx) < 0.01, JSON.stringify({ ax, wantAx }));
await page.screenshot({ path: `${OUT}/02-messen-achsabstand.png` });

// Kreiskanten: Mittelpunkt zu Mittelpunkt (über zwei Teile)
const c0 = await find(plate, "edge", "t.kind==='circle' && t.full");
const c1 = await find(strap, "edge", "t.kind==='circle' && t.full");
await pick(c0); await pick(c1);
const wantC = await page.evaluate(([a, b]) => { const A = window.__asm.world(a), B = window.__asm.world(b); return Math.hypot(B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]); }, [c0, c1]);
pt = await pairText();
const cc = Number(pt.match(/Mittelpunkt zu Mittelpunkt([\d.,]+) mm/)?.[1].replace(".", "").replace(",", "."));
R.check("Kreis zu Kreis (zwei Teile): Mittelpunktabstand richtig", Math.abs(cc - wantC) < 0.01, JSON.stringify({ cc, wantC }));
R.check("Messen ändert nichts an der Baugruppe", await page.evaluate(() => window.__asm.doc.constraints.length === 0));

// echter Klick in der Ansicht zählt als Messelement (keine Abhängigkeit)
await page.click("#asm-measure-clear");
const cpos = await page.evaluate(() => { const p = window.__asm.doc.parts[0]; const g = window.__asm.geom(p.geom); return window.__asm.viewer.screenOf([(g.bbox[0][0] + g.bbox[1][0]) / 2 + 30, (g.bbox[0][1] + g.bbox[1][1]) / 2 - 20, g.bbox[1][2]]); });
await page.mouse.click(cpos.x, cpos.y);
R.check("Klick in die Ansicht wählt ein Messelement", (await page.evaluate(() => window.__asm.mPicks.length)) === 1);
await page.keyboard.press("Escape");
R.check("Esc beendet Messen, Maßlinie weg", !(await page.evaluate(() => window.__asm.measureOn)) && !(await page.isVisible("#asm-measure-label")) && await page.getAttribute("#asm-measure", "aria-pressed") === "false");
await b.close();
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
process.exit(R.finish());
