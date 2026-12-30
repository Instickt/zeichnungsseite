// Schritt 240: Gebäudeplanung am PC und am Handy: zeichnen, einrichten, Kollision, Mengen, in den Leitungsplan und zurück.
import { BASE, launch, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), errors = [];
const browser = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const S = (p, f, a) => p.evaluate(`(${f})(window.__gb.S, window.__gb, ${JSON.stringify(a ?? null)})`);
await Promise.all([["PC", { viewport: { width: 1366, height: 768 } }], ["Handy", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]].map(async ([name, opts]) => {
  const ctx = await browser.newContext(opts), p = await ctx.newPage(), press = (id) => p.evaluate((i) => document.getElementById(i).click(), id); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  try {
    await p.goto(new URL("gebaeude.html", BASE).href); await p.waitForFunction(() => window.__gb?.ready, null, { timeout: 40000 }); await p.evaluate(() => window.__gb.ready);
    // Raum aufziehen, wie mit Maus oder Finger
    await p.locator('[data-start="empty"]').click(); await p.waitForTimeout(500); await press("gb-room");
    const at = (x, y) => p.evaluate(([x, y]) => { const g = window.__gb, q = g.plan.vp.toScreen({ x, y }), b = g.plan.canvas.getBoundingClientRect(); return [b.left + q.x, b.top + q.y]; }, [x, y]);
    const a = await at(0, 0), b = await at(4000, 3000); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 6 }); await p.mouse.up();
    r.check(`${name}: Raum aufziehen gibt vier Wände und einen Raum`, await until(() => S(p, "(S)=>S.h.walls.length===4")), await S(p, "(S)=>S.h.walls.length"));
    await press("gb-undo"); r.check(`${name}: Rückgängig nimmt den Raum zurück`, await S(p, "(S)=>S.h.walls.length===0"));
    // nur ein unterlegter Grundriss: wird gesichert, und Rückgängig nach „Neu“ bringt das Bild mit
    await S(p, "(S)=>{S.assets.bild='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';S.edit(h=>h.underlays.push({id:'u1',storey:S.active,asset:'bild',x:0,y:0,k:10,w:100,h:100,op:.5}))}");
    const kept = () => p.evaluate(() => new Promise((res) => { const q = indexedDB.open("bkb-gebaeude"); q.onsuccess = () => { const g = q.result.transaction("kv").objectStore("kv").get("current"); g.onsuccess = () => { q.result.close(); res(!!g.result && !!JSON.parse(g.result).assets?.bild); }; }; }));
    r.check(`${name}: Grundriss-Bild ohne Wände wird gesichert`, await until(kept)); await press("gb-new"); await p.locator('[data-start="empty"]').click(); await until(async () => !(await kept())); await press("gb-undo");
    r.check(`${name}: Rückgängig nach „Neu“ behält das Bild`, await until(kept));
    if (await p.evaluate(() => window.__gb.S.view !== "2d")) { const sun = () => p.evaluate(() => window.__gb.v3.sun.position.toArray().map(Math.round).join()), s0 = await sun(); await S(p, "(S)=>S.edit(h=>{h.north=(h.north+90)%360})"); const s1 = await sun(); await S(p, "(S)=>S.edit(h=>{h.lat-=20})"); r.check(`${name}: Norden und Breite drehen die Sonne sofort`, s0 !== s1 && s1 !== (await sun())); }
    // fertiges Haus, zwei Teile ineinander
    await press("gb-new"); await p.locator('[data-start="haus"]').click(); await until(() => S(p, "(S)=>S.h.items.length>20"));
    r.check(`${name}: Beispielhaus ist ohne Kollision`, await until(() => S(p, "(S,g)=>!g.found.some(c=>c.level==='fehler')")));
    await S(p, "(S)=>S.edit(h=>{const s=h.items.find(i=>i.def.includes('sofa'));h.items.push({...s,id:'doppelt',x:s.x+200})})");
    r.check(`${name}: Kollisionswarnung erscheint`, await until(() => p.isVisible("#gb-warn"))); await press("gb-undo"); r.check(`${name}: Warnung geht wieder weg`, await until(async () => !(await p.isVisible("#gb-warn"))));
    await press("gb-quant"); const t = await p.locator("#gb-quant-win").innerText(); r.check(`${name}: Mengen nennen Steine und Dachziegel`, /stein/i.test(t) && /ziegel/i.test(t));
    r.check(`${name}: Mengen passen in die Breite`, await p.locator("#gb-quant-win .gb-scroll").evaluateAll((L) => L.every((e) => e.scrollWidth <= e.clientWidth + 1))); if (SHOT) await p.screenshot({ path: `${SHOT}/240-mengen-${name}.png` });
    // Leitungsplan und zurück
    await press("gb-toplan"); await p.locator("#gb-link-win .primary").first().click(); await p.waitForURL(/planung\.html/); await p.waitForSelector("#pl-house-bar:not([hidden])", { timeout: 40000 });
    r.check(`${name}: Geschosse stehen im Leitungsplan bereit`, (await p.locator("#pl-house-bar button").count()) >= 2); if (SHOT) await p.screenshot({ path: `${SHOT}/240-plan-${name}.png` });
    await p.locator("#pl-house-bar a").first().click(); await p.waitForURL(/gebaeude\.html/); r.check(`${name}: zurück im selben Haus`, await until(() => S(p, "(S)=>S.h.items.length>20 && S.h.walls.length>4"), 40000));
    r.check(`${name}: keine Seitenbreite zu viel`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  } catch (e) { r.check(`${name}: Ablauf`, false, e.message.split("\n")[0]); if (SHOT) await p.screenshot({ path: `${SHOT}/240-fehler-${name}.png` }); }
  await ctx.close();
}));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
