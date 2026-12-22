// Browser-Prüfung Schritt 122 (Handy, 390 px): Baugruppen-Ausbau in der Touch-Ansicht.
import { launch, reporter } from "./helpers.mjs";
import { assemble, idle, openAsm, partId } from "./asmHelpers.mjs";
const OUT = process.env.OUT, R = reporter(), b = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]); // sonst fehlt das 3D-Bild auf Fotos unter offenen Leisten
const { page: p, errs } = await openAsm(b, { mobile: true });
const A = (fn, x) => p.evaluate(fn, x), shot = async (n) => { if (OUT) { await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/h-${n}.png` }); } };
await assemble(p, 5);
const W = await partId(p, "Winkel (Beispiel)"), L = await partId(p, "Lasche (Beispiel)");
/** alles Sichtbare liegt im Bild, Knöpfe sind mindestens 44 px hoch */
const fits = (sel) => A((s) => {
  const el = document.querySelector(s); if (!el) return `${s} fehlt`;
  const r = el.getBoundingClientRect(), bad = [];
  if (r.left < -1 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1) bad.push(`Fenster ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`);
  for (const x of el.querySelectorAll("button, select, input:not([type=checkbox]):not([type=range]):not([type=file])")) { const q = x.getBoundingClientRect(); if (q.width && q.height < 43.5) bad.push(`${x.id || x.textContent.trim()} ${Math.round(q.height)}px`); if (q.width && (q.right > innerWidth + 1 || q.left < -1)) bad.push(`${x.id || x.textContent.trim()} ragt hinaus`); }
  return bad.join(", ");
}, sel);
const ok = async (name, sel) => { const f = await fits(sel); R.check(name, f === "", f); };
const call = (id) => A((i) => document.getElementById(i).click(), id);

await A((i) => window.__asm.selectPart(i), L);
await A(() => document.querySelector('[data-drag="rotate"]').click()); await p.waitForSelector("#asm-rot-angle");
await ok("Drehen: Fenster passt, Ziele groß genug", "#asm-rot-pop");
await p.tap("#asm-rot-angle"); await p.waitForTimeout(400);
R.check("Winkel öffnet das Drehrad", (await p.locator(".m-wheel, .wheel, [class*=wheel]").count()) > 0);
await shot("drehrad"); await p.tap('button:text-is("Abbrechen"):visible'); await p.waitForTimeout(300);
const q0 = await A((i) => window.__asm.doc.parts.find((x) => x.id === i).pose.q, L);
if (await p.isVisible("#asm-rot-pop")) await A(() => document.querySelector('[data-turn="45"]').click());
await idle(p);
const q1 = await A((i) => window.__asm.doc.parts.find((x) => x.id === i).pose.q, L);
R.check("+45° dreht genau 45°", Math.abs((2 * Math.acos(Math.min(1, Math.abs(q0.reduce((s, v, i) => s + v * q1[i], 0)))) * 180) / Math.PI - 45) < 0.5);
await shot("drehen");
await A(() => document.querySelector("#asm-rot-pop .asm-pop-x").click());
for (const [id, pop, name] of [["asm-distances", "#asm-dist-pop", "Abstände"], ["asm-motion", "#asm-motion-pop", "Freigang"], ["asm-replace", "#asm-rep-pop", "Ersetzen"], ["asm-ex-open", "#asm-ex-pop", "Explosion"]]) {
  await A((i) => window.__asm.selectPart(i), L); await call(id); await p.waitForSelector(pop); await p.waitForTimeout(250);
  await ok(`${name}: Fenster passt, Ziele groß genug`, pop); await shot(name.toLowerCase().replace("ä", "ae"));
  await A((s) => document.querySelector(`${s} .asm-pop-x`).click(), pop);
}
await p.tap('[aria-label*="Baum"]'); await p.waitForTimeout(400);
await p.tap(`[data-node="${W}"] button:last-of-type`); await p.waitForSelector("#asm-menu"); await p.waitForTimeout(200);
await ok("Baum: Menü passt, Ziele groß genug", "#asm-menu"); await shot("baum-menue");
await p.tap('#asm-menu button:has-text("Isolieren")'); await p.waitForTimeout(200);
R.check("Isolieren per Finger", (await A(() => [...window.__asm.viewer.parts.values()].filter((x) => x.group.visible).length)) === 1);
await p.tap("#asm-show-all"); await p.waitForTimeout(500);
const over = () => A(() => { const el = document.querySelector("#asm-auto-dialog").open ? document.querySelector("#asm-auto-dialog") : document.querySelector("#asm-tree"), t = el.getBoundingClientRect().top; return window.__asm.doc.parts.every((x) => { const c = window.__asm.viewer.centerOf(x.id); return !c || window.__asm.viewer.screenOf(c).y < t; }); });
R.check("Teile bleiben über dem offenen Baum sichtbar", await over());
await p.tap('#asm-tree button:has-text("Mehrere")'); await p.tap(`[data-node="${W}"] .asm-pname`); await p.tap(`[data-node="${L}"] .asm-pname`); await ok("Mehrere wählen: Leiste passt", "#asm-markbar"); await shot("baum-mehrere");
await p.tap("#asm-mk-group"); await p.waitForTimeout(300);
R.check("Unterbaugruppe per Finger", (await A(() => window.__asm.doc.groups.length)) === 1);
await p.keyboard.press("Enter"); await shot("baum-gruppe");
await A(() => document.querySelector('[aria-label*="Baum"]').click()); await p.waitForTimeout(300);
await call("asm-auto"); await p.waitForFunction(() => /haben Platz|stößt/.test(document.querySelector("#asm-auto-body").textContent), null, { timeout: 60000 });
const auto = await A(() => { const r = document.querySelector("#asm-auto-dialog").getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; });
await p.waitForTimeout(300);
R.check("Schrauben: Fenster unten, Teil bleibt sichtbar", (await over()) && auto[0] >= 0 && auto[1] <= 390 && auto[2] > 844 * 0.3 && auto[3] <= 844, `${auto.map(Math.round).join()} ${await A(() => JSON.stringify([window.__asm.viewer.pad(), window.__asm.doc.parts.map((x) => Math.round(window.__asm.viewer.screenOf(window.__asm.viewer.centerOf(x.id)).y))]))}`); await shot("schrauben");
await p.tap("#asm-auto-ok"); await idle(p);
await call("asm-bom"); await p.waitForTimeout(300);
R.check("Stückliste läuft nicht seitlich aus dem Bild", await A(() => { const r = document.querySelector("#asm-bom-dialog").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; })); await shot("stueckliste");
await A(() => document.querySelector('.asm-bom tr[data-pos="1"] .asm-bom-act button').click()); await p.waitForTimeout(200); await shot("stueckliste-edit");
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
await b.close();
process.exit(R.finish());
