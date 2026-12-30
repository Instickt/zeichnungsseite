// Browser-Prüfung Schritt 229: Rundgang 30.12.2026 – Hinweise am Handy, Fingerhöhe in Fenstern, Zeichnungsblatt lesbar, Griff verdeckt keinen Knopf
import { launch, reporter, BASE } from "./helpers.mjs";
const b = await launch(), r = reporter(), errors = [];
const open = async (url, w, h, touch) => { const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(new URL(url, BASE).href); await p.waitForTimeout(1000); return p; };
const small = (p, id) => p.evaluate((id) => [...document.querySelectorAll(`#${id} :is(button, select, input[type=text])`)].map((e) => [e.id || e.textContent, e.getBoundingClientRect().height]).filter(([, h]) => h && h < 43.5).map((x) => x.join(" ")).join(), id);

const plan = await open("planung.html", 390, 844, true), hint = await plan.textContent("#pl-hint");
r.check("Handy, Leitungsplan: Hinweis ohne Tastatur und Maus", /zwei Fingern/.test(hint) && !/Strg|Maus/.test(hint), hint);
await plan.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await (await plan.$("input[type=file][accept*=json]")).setInputFiles("tests/e2e/assets/kundenansicht.planung.json"); await plan.waitForTimeout(1200);
for (const [btn, id] of [["pl-3d-open", "pl-3d"], ["pl-bom-open", "pl-bom"], ["pl-sales-open", "pl-sales"]]) {
  await plan.evaluate((x) => document.getElementById(x).click(), btn); await plan.waitForSelector(`#${id}[open]`); await plan.waitForTimeout(400);
  const s = await small(plan, id); r.check(`Handy: alles in #${id} mindestens 44 px hoch`, !s, s);
  await plan.evaluate((x) => document.getElementById(x).close(), id);
}
const cad = await open("zeichnen.html", 390, 844, true), h2 = await cad.textContent("#hint");
r.check("Handy, 2D: Hinweis ohne Tastatur und Maus", /zwei Fingern/.test(h2) && !/Strg|Maus/.test(h2), h2);
await cad.evaluate(() => document.getElementById("btn-sheet").click()); await cad.waitForTimeout(700);
const q = await cad.evaluate(() => { const s = document.querySelector("#sheet-preview svg").getBoundingClientRect(); return [s.width, s.height]; });
r.check("Handy: Zeichnungsblatt über die ganze Breite", q[0] > 340 && Math.abs(q[0] / q[1] - 297 / 210) < 0.03, q.map(Math.round).join("×"));
const s = await small(cad, "sheet-dialog"); r.check("Handy: Knöpfe am Zeichnungsblatt mindestens 44 px hoch", !s, s);

for (const [url, btn, id] of [["zeichnen.html", "btn-sheet", "sheet-dialog"], ["planung.html", "pl-asm-open", "pl-asm"]]) for (const w of [1100, 1280, 1400]) {
  const p = await open(url, w, 900, false);
  await p.evaluate((x) => document.getElementById(x).click(), btn); await p.waitForTimeout(900);
  const hit = await p.evaluate((x) => { const d = document.getElementById(x), g = d.querySelector(".pop-griff").getBoundingClientRect(); return [...d.querySelectorAll(".sheet-head :is(button, select)")].filter((e) => { const z = e.getBoundingClientRect(); return z.left < g.right - 1 && z.right > g.left + 1 && z.top < g.bottom && z.bottom > g.top; }).map((e) => e.id).join(); }, id);
  r.check(`PC ${w}: Verschiebegriff verdeckt keinen Knopf in #${id}`, !hit, hit); await p.context().close();
}
const desk = await open("planung.html", 1366, 800, false);
r.check("PC: Hinweis nennt weiter Strg und Maus", /Strg/.test(await desk.textContent("#pl-hint")));
r.check("Keine JavaScript-Fehler", !errors.length, errors.join(" | "));
await b.close(); process.exit(r.finish());
