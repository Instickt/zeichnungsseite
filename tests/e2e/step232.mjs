// Browser-Prüfung Schritt 232: Heizung zeichnen mit Finger (Handy), Stift (Tablet) und Maus (PC)
import { launch, reporter, BASE } from "./helpers.mjs";
const b = await launch(), r = reporter(), errors = [], SHOT = process.env.SHOT_DIR;
const HOUSE = () => {
  const P = (x, y) => ({ x, y }), wall = (id, x0, y0, x1, y1) => ({ id, type: "wall", shape: "rect", points: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], height: 2500 });
  const open = (id, kind, wallId, x, y, angle, width) => ({ id, type: "opening", kind, wallId, at: P(x, y), angle, width, height: kind === "door" ? 2010 : 1300, sill: kind === "door" ? 0 : 900, flip: 0 });
  window.__plan.editor.commit("Haus", (p) => { p.pages[0].elements = [wall("u", 0, 0, 9000, 240), wall("o", 0, 7760, 9000, 8000), wall("l", 0, 240, 240, 7760), wall("r", 8760, 240, 9000, 7760), wall("m", 240, 5000, 8760, 5115), wall("t", 4000, 5115, 4115, 7760),
    open("d1", "door", "m", 2000, 5057, 0, 885), open("d2", "door", "m", 6000, 5057, 0, 885), open("f1", "window", "u", 4500, 120, 0, 2000), open("f2", "window", "r", 8880, 2500, 90, 1400)]; });
  window.__plan.fitAll();
};
async function start(w, h, touch, opts = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOT ? 2 : 1, ...opts }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => localStorage.setItem("bkbcadx.plan.bereich", "heizung"));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(900);
  await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  await p.evaluate(HOUSE); await p.waitForTimeout(200);
  await p.evaluate(() => document.getElementById("pl-heat-sketch").click()); await p.waitForTimeout(250);
  const cdp = await c.newCDPSession(p);
  const at = (q) => p.evaluate(([x, y]) => { const { canvas } = window.__plan, k = canvas.svg.getBoundingClientRect(), s = canvas.viewport.toScreen({ x, y }); return { x: k.left + s.x, y: k.top + s.y }; }, q);
  const finger = (type, P) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: P.map((q, id) => ({ ...q, id })) });
  const pen = (type, q, buttons = 1) => cdp.send("Input.dispatchMouseEvent", { type, ...q, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1, pointerType: "pen" });
  /** Strich durch diese Punkte (mm), mit Zwischenpunkten */
  const draw = async (Q, how = touch ? "finger" : "maus") => {
    const S = []; for (const q of Q) S.push(await at(q));
    const M = S.flatMap((q, i) => (i ? Array.from({ length: 6 }, (_, k) => ({ x: S[i - 1].x + ((q.x - S[i - 1].x) * (k + 1)) / 6, y: S[i - 1].y + ((q.y - S[i - 1].y) * (k + 1)) / 6 })) : [q]));
    if (how === "finger") { await finger("touchStart", [M[0]]); for (const q of M.slice(1)) await finger("touchMove", [q]); await finger("touchEnd", []); }
    else if (how === "stift") { await pen("mousePressed", M[0]); for (const q of M.slice(1)) await pen("mouseMoved", q); await pen("mouseReleased", M[M.length - 1], 0); }
    else { await p.mouse.move(M[0].x, M[0].y); await p.mouse.down(); for (const q of M.slice(1)) await p.mouse.move(q.x, q.y); await p.mouse.up(); }
    await p.waitForTimeout(250);
  };
  const ring = (x, y, rx, ry) => Array.from({ length: 14 }, (_, i) => [x + Math.cos((i / 13) * 6.5) * rx, y + Math.sin((i / 13) * 6.5) * ry]);
  const press = async (id) => { if (touch) await p.tap(`#${id}`); else await p.click(`#${id}`); await p.waitForTimeout(200); };
  const count = () => p.evaluate(() => { const E = window.__plan.editor.page.elements, n = (f) => E.filter(f).length; return { rad: n((e) => e.kind === "heizkoerper"), ver: n((e) => e.kind === "heizkreisverteiler"), vl: n((e) => e.kind === "heizung-vl"), rl: n((e) => e.kind === "heizung-rl"), fbh: n((e) => e.kind === "fussboden") }; });
  const say = () => p.evaluate(() => document.querySelector("#pl-heatsketch-pop")?.innerText ?? "");
  const shot = (n) => (SHOT ? p.screenshot({ path: `${SHOT}/${n}.png` }) : null);
  return { p, c, draw, ring, press, count, say, shot, finger, pen, at };
}
const MAIN = [[420, 6400], [700, 5500], [3300, 5400], [3300, 4700], [8300, 4600], [8400, 1500]];
async function through(t, name) {
  const { p, draw, ring, press, count, say, shot } = t;
  r.check(`${name}: Fenster zeigt die vier Bewegungen und fängt mit dem Verteiler an`, /Strich[\s\S]*Tippen[\s\S]*Kringel[\s\S]*Kritzeln[\s\S]*Verteiler/.test(await say()), await say()); await shot(`${name}-0`);
  await draw([[300, 6500], [320, 6520]]); r.check(`${name}: Tippen an die Wand schlägt den Verteiler vor`, /^Verteiler/.test(await say()), await say());
  r.check(`${name}: vor „Passt“ ist nichts im Plan`, (await count()).ver === 0); await press("pl-heat-ok"); r.check(`${name}: Verteiler sitzt`, (await count()).ver === 1);
  await draw(MAIN); r.check(`${name}: Strich wird zur Hauptleitung`, /^Hauptleitung[\s\S]*Bögen[\s\S]*Wanddurchbruch/.test(await say()), await say()); await shot(`${name}-1`);
  const free = await p.evaluate(() => { const { canvas, heatSketch } = window.__plan, k = document.getElementById("pl-heatsketch-pop").getBoundingClientRect(), o = canvas.svg.getBoundingClientRect(), g = [...canvas.svg.querySelectorAll(".layer-overlay polyline")].flatMap((e) => [...e.points]); return heatSketch.active && g.length > 1 && g.every((q) => q.x + o.left < k.left + 1 || q.y + o.top < k.top + 1 || q.x + o.left > k.right - 1); });
  r.check(`${name}: Vorschau liegt nicht unter dem Fenster`, free); await press("pl-heat-ok"); let n = await count(); r.check(`${name}: Vor- und Rücklauf im Plan`, n.vl === 1 && n.rl === 1, JSON.stringify(n));
  await draw([[4300, 320], [4310, 330]]); r.check(`${name}: Heizkörper rückt unter das Fenster`, /^Heizkörper[\s\S]*Unter dem Fenster[\s\S]*zur Hauptleitung/.test(await say()), await say()); await shot(`${name}-2`);
  const low = await p.evaluate(() => [...document.querySelectorAll("#pl-heatsketch-pop button")].map((e) => e.getBoundingClientRect()).filter((q) => q.height < 43.5 || q.width < 43.5).length);
  if (/Handy|Tablet/.test(name)) r.check(`${name}: Knöpfe mindestens 44 px`, low === 0, String(low));
  await press("pl-heat-ok"); n = await count(); r.check(`${name}: Heizkörper samt Anschluss`, n.rad === 1 && n.vl === 2 && n.rl === 2, JSON.stringify(n));
  await draw(ring(6300, 6400, 1300, 750)); r.check(`${name}: Kringel wird Fußbodenheizung`, /^Fußbodenheizung[\s\S]*Heizkreis[\s\S]*Verteiler/.test(await say()), await say()); await shot(`${name}-3`);
  await press("pl-heat-ok"); n = await count(); r.check(`${name}: Heizkreise im Plan`, n.fbh >= 2, JSON.stringify(n)); await shot(`${name}-4`);
  await draw([[4000, 250], [4250, 700], [4400, 250], [4650, 700], [4800, 250], [5000, 700]]); r.check(`${name}: Kritzeln fragt vor dem Löschen`, /^Löschen\?[\s\S]*1 Heizkörper/.test(await say()) && (await count()).rad === 1, await say()); await shot(`${name}-5`);
  await press("pl-heat-ok"); n = await count(); r.check(`${name}: nur Heizkörper und sein Anschluss sind weg`, n.rad === 0 && n.vl === 1 && n.fbh >= 2, JSON.stringify(n));
  await press("pl-heat-undo"); n = await count(); r.check(`${name}: Zurück holt beides wieder`, n.rad === 1 && n.vl === 2, JSON.stringify(n));
}
// jede Ansicht für sich, gleichzeitig
const handy = async () => {
  const phone = await start(390, 844, true); await through(phone, "Handy");
  // zwei Finger verschieben und vergrößern, ohne zu zeichnen
  const s0 = await phone.p.evaluate(() => window.__plan.canvas.viewport.scale), m = await phone.at([4500, 5000]);
  await phone.finger("touchStart", [{ x: m.x - 30, y: m.y }, { x: m.x + 30, y: m.y }]); await phone.finger("touchMove", [{ x: m.x - 80, y: m.y }, { x: m.x + 80, y: m.y }]); await phone.finger("touchEnd", []); await phone.p.waitForTimeout(300);
  r.check("Handy: zwei Finger vergrößern", (await phone.p.evaluate(() => window.__plan.canvas.viewport.scale)) > s0 * 1.5 && (await phone.p.evaluate(() => window.__plan.heatSketch.state.idle)));
  await phone.press("pl-heat-done"); r.check("Handy: Fertig schließt", await phone.p.evaluate(() => !window.__plan.heatSketch.active && window.__plan.tool === "select"));
};
const rechner = async () => { const pc = await start(1366, 860, false); await through(pc, "PC");

  { const n = await pc.p.evaluate(() => { const e = window.__plan.editor; let i = 0; while (e.undoLabel() !== "Haus" && i++ < 20) e.undo(); return e.undoLabel(); }); await pc.p.waitForTimeout(150);
    r.check("PC: nach Strg + Z bis zum Haus bietet „Zurück“ nichts Fremdes an", n === "Haus" && !(await pc.p.$("#pl-heat-undo"))); }
  await pc.draw([[300, 6500], [320, 6520]]); await pc.p.evaluate(() => window.__plan.editor.undo()); await pc.p.waitForTimeout(250);
  r.check("PC: Haus zurückgenommen, während ein Vorschlag offen ist: Vorschlag ist weg", /Zuerst die Wände/.test(await pc.say()), await pc.say());
  await pc.p.keyboard.press("Escape"); r.check("PC: Esc beendet", await pc.p.evaluate(() => !window.__plan.heatSketch.active)); };
const tablet = async () => {
  const tab = await start(1180, 820, true);
  const { p, draw, press, say, finger, at, count, shot } = tab, c0 = () => p.evaluate(() => ({ ...window.__plan.canvas.viewport.center }));
  await draw([[300, 6500], [320, 6520]], "stift"); r.check("Tablet: Der Stift zeichnet", /^Verteiler/.test(await say()), await say()); r.check("Tablet: Hinweis zum Stift", /Stift erkannt/.test(await p.textContent("body"))); await press("pl-heat-ok");
  const a = await c0(), q = await at([4500, 3000]);
  await finger("touchStart", [q]); for (let i = 1; i < 8; i++) await finger("touchMove", [{ x: q.x + i * 12, y: q.y + i * 6 }]); await finger("touchEnd", []); await p.waitForTimeout(300);
  const z = await c0(); r.check("Tablet: danach verschiebt der Finger den Plan", Math.hypot(a.x - z.x, a.y - z.y) > 300 && /Hauptleitung/.test(await say()) && (await count()).vl === 0, JSON.stringify([a, z]));
  // Hand liegt auf, während der Stift zeichnet
  const S = []; for (const m of MAIN) S.push(await at(m)); await tab.pen("mousePressed", S[0]); for (const s of S.slice(1, 3)) await tab.pen("mouseMoved", s);
  await finger("touchStart", [{ x: S[2].x + 60, y: S[2].y + 90 }]); for (const s of S.slice(3)) await tab.pen("mouseMoved", s); await finger("touchMove", [{ x: S[2].x + 90, y: S[2].y + 90 }]); await tab.pen("mouseReleased", S[S.length - 1], 0); await finger("touchEnd", []); await p.waitForTimeout(300);
  r.check("Tablet: aufgelegte Hand stört den Stift nicht", /^Hauptleitung/.test(await say()), await say()); await shot("Tablet-1");
};
await Promise.all([handy, rechner, tablet].map((f) => f().catch((e) => r.check(`Ablauf ${f.name}`, false, e.message.split("\n")[0]))));
r.check("Keine JavaScript-Fehler", !errors.length, errors.join(" | "));
await b.close(); process.exit(r.finish());
