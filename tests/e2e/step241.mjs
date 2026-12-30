// Schritt 241: Gebäude gemeinsam bearbeiten (zwei Browser). Vorher wie Schritt 102: wrangler dev auf :8787, App mit VITE_LIVE_URL.
import { BASE, launch, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), errors = [];
const browser = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const open = async (name, url, mobile = false) => {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true } : { viewport: { width: 1300, height: 800 } }); await ctx.addInitScript((n) => localStorage.setItem("bkbcadx.live.name", n), name);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept()); await p.goto(url, { timeout: 40000 }); await p.waitForFunction(() => window.__gb?.ready, null, { timeout: 40000 }); await p.evaluate(() => window.__gb.ready); return p;
};
const S = (p, f, a) => p.evaluate(`(${f})(window.__gb.S, window.__gb, ${JSON.stringify(a ?? null)})`), url = new URL("gebaeude.html", BASE).href;
// ein Bauteil mit eigener Form: Pyramide
const tri = Buffer.from(new Float32Array([-100, -100, 0, 100, -100, 0, 0, 0, 200, 100, -100, 0, 100, 100, 0, 0, 0, 200, 100, 100, 0, -100, 100, 0, 0, 0, 200, -100, 100, 0, -100, -100, 0, 0, 0, 200]).buffer).toString("base64");
try {
  const A = await open("Anna", url); await A.click('[data-start="wohnung"]'); await A.waitForTimeout(400);
  await S(A, "(S,g,t)=>S.edit(h=>{h.meta.name='Probehaus';h.parts.push({id:'pyr',name:'Pyramide',w:200,d:200,h:200,tri:t});h.items.push({id:'mein',storey:h.ground,def:'part:pyr',x:2000,y:2000,rot:0,z:0,w:200,d:200,h:200})})", tri);
  await A.click("#gb-live"); await A.click("#live-create"); await A.waitForSelector("#live-link-edit"); await until(() => A.evaluate(() => window.__gb.live?.online));
  const link = await A.evaluate(() => { const e = document.querySelector("#live-link-edit"); return e.value ?? e.textContent; }); await A.click("#live-dlg button[value=cancel]");
  const B = await open("Ben", link.replace(/^[^#]*/, url)); await B.click("#live-join-go"); await until(() => B.evaluate(() => window.__gb.live?.online)); 
  const same = "(S)=>JSON.stringify([S.h.walls.length,S.h.items.length,S.h.openings.length,S.h.meta.name,S.h.storeys.map(s=>s.name)])", a = await S(A, same);
  r.check("Ben bekommt das ganze Gebäude", await until(async () => (await S(B, same)) === a), a);
  r.check("eigenes Bauteil kommt mit seiner echten Form an", await until(async () => (await S(B, "(S)=>S.h.parts[0]?.tri")) === tri));
  r.check("Arbeitsfläche ist grünlich", await A.evaluate(() => document.body.classList.contains("live-on") && getComputedStyle(document.querySelector("#gb-host")).backgroundImage.includes("29, 43, 36")));
  // beide gleichzeitig: Anna verschiebt, Ben färbt dasselbe Teil um
  const id = await S(A, "(S)=>S.h.items.find(i=>i.c||i.def.includes('sofa')).id"); await Promise.all([S(A, "(S,g,i)=>{S.edit(h=>{h.items.find(x=>x.id===i).x+=150})}", id), S(B, "(S,g,i)=>{S.edit(h=>{h.items.find(x=>x.id===i).c=['#123456']})}", id)]);
  const x = await S(A, "(S,g,i)=>S.h.items.find(x=>x.id===i).x", id), both = "(S,g,i)=>{const t=S.h.items.find(x=>x.id===i);return [t.x,t.c?.[0]].join()}";
  r.check("gleichzeitig schieben und färben: beides bleibt", await until(async () => (await S(A, both, id)) === `${x},#123456` && (await S(B, both, id)) === `${x},#123456`), await S(A, both, id));
  // Rückgängig nimmt nur das Eigene zurück
  await S(B, "(S)=>S.edit(h=>{h.labels.push({id:'txt',storey:h.ground,at:{x:1,y:1},text:'Ben war hier'})})"); await until(async () => S(A, "(S)=>S.h.labels.length>0")); await S(A, "(S)=>S.undo()");
  r.check("Rückgängig bei Anna lässt Bens Text stehen", await until(async () => (await S(A, "(S,g,i)=>[S.h.labels.length,S.h.items.find(x=>x.id===i).x,S.h.items.find(x=>x.id===i).c?.[0]].join()", id)) === `1,${x - 150},#123456` && (await S(B, both, id)) === `${x - 150},#123456`), await S(A, both, id));
  if (SHOT) { await A.waitForTimeout(500); await A.screenshot({ path: `${SHOT}/241-anna.png` }); }
  // Handy dazu
  const C = await open("Clara", `${url}?mobil${link.replace(/^[^#]*/, "")}`, true); await C.click("#live-join-go"); await until(() => C.evaluate(() => window.__gb.live?.online)); r.check("Handy sieht dasselbe", await until(async () => (await S(C, same)) === (await S(A, same)))); if (SHOT) { await C.waitForTimeout(500); await C.screenshot({ path: `${SHOT}/241-handy.png` }); }
  await A.click("#live-leave"); r.check("Verlassen: eigenes Gebäude ist wieder da", await until(async () => !(await A.evaluate(() => !!window.__gb.live)) && (await S(A, "(S)=>S.h.labels.length")) === 0) && await S(A, "(S)=>S.canUndo"));
  r.check("keine Fehler", !errors.length, errors.slice(0, 3).join(" | "));
} catch (e) { if (SHOT) for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${SHOT}/241-fehler${i}.png` }).catch(() => {}); r.check("Ablauf", false, e.message.slice(0, 400)); }
const code = r.finish(); await browser.close(); process.exit(code);
