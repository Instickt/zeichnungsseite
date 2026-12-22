/** Gemeinsames für die Baugruppen-Prüfungen: Seite öffnen, Beispiel laden und zusammenbauen. */
import { BASE } from "./helpers.mjs";

export const idle = async (page) => { await page.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 }); await page.waitForTimeout(120); };
export async function openAsm(b, { mobile = false, scale = 1, view = { width: 1440, height: 860 } } = {}) {
  const ctx = await b.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: scale, acceptDownloads: true } : { viewport: view, deviceScaleFactor: scale, acceptDownloads: true });
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await page.goto(new URL("baugruppe.html", BASE).href);
  await page.waitForSelector("#asm-empty:not([hidden])");
  await page.evaluate(() => window.__asm.loadDemo());
  await page.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
  await idle(page);
  return { page, errs };
}
/** Beispiel zusammenbauen: Winkel auf die Platte, Lasche außen an den Winkel – alles voll bestimmt */
export async function assemble(page, only = 9) {
  const F = (part, pred) => page.evaluate(([a, c]) => window.__asm.find(a, "face", c), [part, pred]);
  const P = "Grundplatte (Beispiel)", W = "Winkel (Beispiel)", L = "Lasche (Beispiel)";
  const pH = (x, y) => F(P, `t.kind==='cyl' && Math.abs(t.p[0]-${x})<1e-6 && Math.abs(t.p[1]-${y})<1e-6`);
  const wH = (y) => F(W, `t.kind==='cyl' && Math.abs(t.axis[2])>0.99 && Math.abs(t.p[1]-${y})<1e-6`);
  const wX = (y) => F(W, `t.kind==='cyl' && Math.abs(t.axis[0])>0.99 && Math.abs(t.p[1]-${y})<1e-6`);
  const lH = (x) => F(L, `t.kind==='cyl' && Math.abs(t.p[0]-${x})<1e-6`);
  const lB = await F(L, "t.kind==='plane' && t.n[2]<-0.99");
  const list = [
    [await F(P, "t.kind==='plane' && t.n[2]>0.99"), await F(W, "t.kind==='plane' && t.n[2]<-0.99"), "anlage"], [await pH(20, 20), await wH(20), "konzentrisch"], [await pH(20, 80), await wH(80), "konzentrisch"],
    [await F(W, "t.kind==='plane' && t.n[0]<-0.99"), lB, "anlage"], [await wX(30), await lH(20), "konzentrisch"], [await wX(70), await lH(60), "konzentrisch"],
  ].slice(0, only);
  for (const [a, c, t] of list) await page.evaluate(([a, c, t]) => { window.__asm.clear(); window.__asm.pick(a); window.__asm.pick(c); window.__asm.addConstraint(t); }, [a, c, t]);
  await page.evaluate(() => { window.__asm.clear(); window.__asm.viewer.fit([-1, -1.2, 0.9]); document.getElementById("toast").hidden = true; });
  await idle(page);
}
export const partId = (page, name) => page.evaluate((n) => window.__asm.doc.parts.find((p) => p.name === n)?.id, name);
