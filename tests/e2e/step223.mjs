// Schritt 223: Freihand – grob ziehen, weiterziehen, Höhen, gelber Punkt, senkrecht oder schräg mit grünem Pfeil, Schloss, 3D mit zwei Fingern, Winkel später ändern.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
async function run(tag, opts, touch) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage(), errors = [], ok = (t, v, x) => r.check(`${tag}: ${t}`, v, typeof x === "string" || x === undefined ? x : JSON.stringify(x));
  p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.goto(PAGE); await p.waitForFunction(() => window.__plan?.smart);
  const cdp = await ctx.newCDPSession(p), hit = (s) => (touch ? p.tap(s) : p.click(s)), shot = async (n) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/223-${tag}-${n}.png` }); } };
  const T = (type, ...q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q.map((k, i) => ({ x: k[0], y: k[1], id: i + 1 })) });
  const at = (x, y) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), s = c.viewport.toScreen({ x, y }); return [k.left + s.x, k.top + s.y]; }, [x, y]);
  /** Bildschirmpunkte nachfahren; `mid` läuft, bevor losgelassen wird */
  const trace = async (P, mid) => {
    const s = [P[0]]; for (let i = 1; i < P.length; i++) for (let k = 1; k <= 8; k++) s.push([0, 1].map((j) => P[i - 1][j] + ((P[i][j] - P[i - 1][j]) * k) / 8));
    if (touch) { await T("touchStart", s[0]); for (const q of s) await T("touchMove", q); } else { await p.mouse.move(...s[0]); await p.mouse.down(); for (const q of s) await p.mouse.move(...q); }
    if (mid) { await p.waitForTimeout(200); if (touch) await T("touchMove", s.at(-1)); else await p.mouse.move(s.at(-1)[0] + 1, s.at(-1)[1]); await mid(); }
    if (touch) { await T("touchMove", s.at(-1)); await T("touchEnd"); await p.waitForTimeout(400); } else await p.mouse.up();
  };
  const drag = async (W, mid) => { const P = []; for (const q of W) P.push(await at(...q)); await trace(P, mid); };
  const S = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.smart.state))), els = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements)));
  const text = (s) => p.textContent(s), saug = async () => (await els()).filter((e) => e.type === "pipe" && e.kind === "kaelte-saug");
  const start = async (line = "paar") => { await p.evaluate(() => document.querySelector('[data-ptool="pipe"]').click()); await hit(`#kt-box [data-line="${line}"]`); if (line === "paar") await hit('#kt-box [data-size=\'1/4" + 3/8"\']'); };
  await p.evaluate(() => {
    window.__plan.editor.commit("Testhaus", (pr) => {
      const g = pr.pages[0], w = (id, a, b, c, d) => g.elements.push({ id, type: "wall", shape: "rect", points: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }], height: 2600 });
      g.elements = []; w("o", 0, 5760, 9000, 6000); w("u", 0, 0, 9000, 240); w("l", 0, 240, 240, 5760); w("r", 8760, 240, 9000, 5760);
      const dev = (id, kind, label, x, y, width, depth) => g.elements.push({ id, type: "device", at: { x, y }, rotation: 0, kind, label, model: "", width, depth, mountHeight: null, mountReference: "", color: "#455a64", note: "" });
      dev("ag", "aussengeraet", "Außengerät", -600, 3000, 330, 800); dev("ig", "wandgeraet", "Innengerät", 7200, 5650, 850, 220);
    }); window.__plan.fitAll();
  });
  await start(); ok("drei Wege zur Wahl", (await p.locator(".kt-hows button").count()) === 3); await shot("1-wahl");
  await hit("#kt-free"); await p.waitForSelector("#pl-smart-pop"); ok("eigenes Hinweisbild", (await p.getAttribute("#pl-cmdhelp", "data-cmd")) === "freihand");
  // ---- Schloss und Drehen ----
  const view = () => p.evaluate(() => { const v = window.__plan.canvas.viewport; return [v.center.x, v.center.y, v.scale]; }), m = await at(3500, 3000);
  if (touch) {
    ok("Schloss ist zu und groß genug für den Finger", (await p.getAttribute("#pl-free-lock", "aria-pressed")) === "true" && (await p.locator("#pl-free-lock").boundingBox()).width >= 44);
    const v0 = await view(); await T("touchStart", m, [m[0] + 60, m[1]]); await T("touchMove", m, [m[0] + 100, m[1] + 4]); await T("touchEnd"); await p.waitForTimeout(500); ok("Plan steht fest", JSON.stringify(v0) === JSON.stringify(await view()));
    await hit("#pl-free-lock"); await trace([m, [m[0] + 50, m[1]]]); const v1 = await view(); ok("Schloss offen: ein Finger schiebt", v1[0] !== v0[0] && (await S()).step === "free"); await shot("2-schloss-offen"); await trace([m, [m[0] - 50, m[1]]]); await hit("#pl-free-lock");
    await T("touchStart", m, [m[0] + 80, m[1]]); for (const a of [0.1, 0.25, 0.4, 0.5]) await T("touchMove", m, [m[0] + 80 * Math.cos(a), m[1] + 80 * Math.sin(a)]); await T("touchEnd"); await p.waitForTimeout(1500);
    ok("zwei Finger drehen: 3D geht auf", await p.evaluate(() => !!window.__plan.view3d.info())); await p.evaluate(() => document.querySelector("#pl-3d-close").click()); await p.waitForTimeout(300); ok("zurück im Freihand", (await S()).step === "free");
  } else ok("am PC kein Schloss", await p.isHidden("#pl-free-lock"));
  // ---- Strich vom Außengerät zum Innengerät ----
  await drag([[-600, 3000], [300, 3100], [700, 4700], [1600, 5300], [4500, 5200], [7100, 5600]], async () => { ok("kleine Ansicht mit Länge", /m · \d+ B/.test(await text("#pl-free-mini")) && (await p.isVisible("#pl-free-mini"))); await shot("3-ziehen"); });
  let s = await S(); await shot("4-weg"); ok("sauberer Weg vom Innengerät zum Außengerät", s.step === "way" && s.cur.unit === "ig" && s.cur.points.length <= 5 && s.cur.points.every((q, i, A) => !i || Math.abs(q.x - A[i - 1].x) < 1 || Math.abs(q.y - A[i - 1].y) < 1), s.cur.points);
  ok("läuft an der oberen Wand", Math.abs(Math.max(...s.cur.points.map((q) => q.y)) - 5670) < 25, s.cur.points); ok("kleine Ansicht wieder weg", await p.isHidden("#pl-free-mini"));
  // Höhen eingetragen, dann verworfen: Die Geräte bleiben, wie sie waren
  await hit("#pl-free-height"); await p.fill("#pl-free-h0", "2,00"); await p.fill("#pl-free-h1", "0,50"); await hit("#pl-free-heights-ok"); await hit("#pl-smart-back"); await hit("#pl-free-again"); await drag([[2000, 1000], [5000, 1000]]); await hit("#pl-smart-ok"); await hit("#pl-smart-draw"); await p.waitForSelector("#pl-free-more");
  ok("verworfene Höhen landen nicht am Gerät", (await els()).filter((e) => e.type === "device").every((e) => e.mountHeight === null)); await hit("#pl-smart-3d"); await p.waitForSelector("#pl-3d-close"); ok("3D auch bei gerader Leitung", true); await p.evaluate(() => document.querySelector("#pl-3d-close").click());
  await p.evaluate(() => window.__plan.editor.undo()); await p.waitForTimeout(200);
  // Fenster auf 1,50 bis 2,20 m in der linken Wand: erst mit der Höhe steht es im Weg
  await p.evaluate(() => window.__plan.editor.commit("Fenster", (q) => { q.pages[0].elements.push({ id: "f", type: "opening", kind: "window", wallId: "l", at: { x: 240, y: 5000 }, angle: 90, width: 900, height: 700, sill: 1500, flip: 0 }); }));
  const cross = async (z) => { await start(); await hit("#kt-free"); await drag([[2500, 5000], [-900, 5000]]); await hit("#pl-free-height"); await p.fill("#pl-free-h0", z); await p.fill("#pl-free-h1", "2,40"); await hit("#pl-free-heights-ok"); await p.waitForSelector("#pl-smart-slope"); const P = (await S()).cur.points; await hit("#pl-smart-back"); await hit("#pl-smart-cancel"); return P; };
  const mid = await cross("1,80"), low = await cross("1,00"); ok("Fenster in Leitungshöhe wird umgangen", mid.length > 2 && low.length === 2, [mid, low]);
  await p.evaluate(() => window.__plan.editor.undo()); await start(); await hit("#kt-free"); await drag([[-600, 3000], [300, 3100], [700, 4700], [1600, 5300], [4500, 5200], [7100, 5600]]);
  await hit("#pl-free-height"); await hit("#pl-free-heights-ok"); ok("fragt nach beiden Höhen", /beide Höhen/.test(await text("#pl-smart-err")));
  await p.fill("#pl-free-h0", "2,30"); await p.fill("#pl-free-h1", "0,30"); await hit("#pl-free-heights-ok"); await p.waitForSelector("#pl-smart-slope"); await drag([await p.evaluate(() => { const g = document.querySelector(".pl-smart-jump"), q = window.__plan.canvas.viewport.toWorld({ x: +g.getAttribute("cx"), y: +g.getAttribute("cy") }); return [q.x, q.y]; }), [5000, 5600]]); await shot("5-punkt");
  await hit("#pl-smart-slope"); await p.waitForSelector("#pl-smart-side"); const turn = async (sel, a, up) => { const b = await p.locator(sel).boundingBox(), k = b.width / 260, O = [b.x + 66 * k, b.y + (up ? 110 : 22) * k], q = (g) => [O[0] + Math.cos((g * Math.PI) / 180) * 84 * k, O[1] + (up ? -1 : 1) * Math.sin((g * Math.PI) / 180) * 84 * k]; await trace([q(45), q(a - 6), q(a)]); };
  await turn("#pl-smart-side", 61, false); s = await S(); ok("Pfeil drehen rastet bei 60° ein", (await p.inputValue("#pl-smart-angle")) === "60" && Math.abs(s.cur.run - 2000 / Math.tan(Math.PI / 3)) < 2, s.cur.run); await shot("6-winkel");
  await hit("#pl-smart-a45"); await hit("#pl-smart-slope-ok"); ok("nichts angehakt, was man nicht will", !(await p.isChecked("#pl-smart-cond"))); await hit("#pl-smart-cond"); await hit("#pl-smart-draw"); await p.waitForSelector("#pl-free-more"); await shot("7-fertig");
  let g = await saug(); ok("schräges Stück mit 45°", g.length === 3 && g[1].slope && Math.abs(Math.hypot(g[1].points[1].x - g[1].points[0].x, g[1].points[1].y - g[1].points[0].y) - 2000) < 2 && g[1].heights.start === 2300 && g[1].heights.end === 300, g.map((e) => [e.points, e.heights]));
  ok("Geräte angeschlossen, Kondensat und Flüssigkeit dabei", g[0].deviceId === "ig" && g[2].endDeviceId === "ag" && (await els()).filter((e) => e.kind === "kondensat").length === 3 && (await els()).filter((e) => e.kind === "kaelte-fluessig").length === 3);
  await hit("#pl-smart-3d"); await p.waitForTimeout(1500); await shot("8-3d"); await p.evaluate(() => document.querySelector("#pl-3d-close").click());
  // ---- Winkel später ändern ----
  await p.evaluate((id) => { window.__plan.setTool("select"); window.__plan.editor.select(id); }, g[1].id); await p.waitForSelector("#pl-tilt"); await shot("9-knopf"); await hit("#pl-tilt"); await hit("#pl-tilt-30"); await shot("10-aendern"); { const q = await at((g[1].points[0].x + g[1].points[1].x) / 2, g[1].points[0].y); await trace([q, [q[0] + 3, q[1] + 3]]); } await hit("#pl-tilt-no");
  ok("Abbrechen lässt den Winkel", Math.abs((await saug())[1].points[1].x - g[1].points[1].x) < 1); await hit("#pl-tilt"); await hit("#pl-tilt-60"); await hit("#pl-tilt-ok"); g = await saug();
  ok("Winkel geändert, Rest rückt nach", Math.abs(Math.abs(g[1].points[1].x - g[1].points[0].x) - 1154.7) < 2 && Math.abs(g[2].points[0].x - g[1].points[1].x) < 1, g.map((e) => e.points));
  await p.evaluate(() => window.__plan.editor.undo()); ok("ein Schritt zurück", Math.abs(Math.abs((await saug())[1].points[1].x - g[1].points[0].x) - 2000) < 2);
  // ---- einzelne Leitung ohne Gerät, in zwei Zügen ----
  await start("kondensat"); ok("Freihand auch für Kondensat", (await p.locator(".kt-hows button").count()) === 2); await hit("#kt-free"); await p.waitForSelector("#pl-smart-pop"); await p.evaluate(() => window.__plan.editor.select(null));
  await drag([[1500, 1000], [2500, 1200], [4000, 1000]]); const l1 = (await S()).cur.points; await drag([l1.at(-1).x !== undefined ? [l1.at(-1).x, l1.at(-1).y] : [4000, 1000], [4100, 2000], [4000, 3000]]);
  s = await S(); ok("am Ende wieder angesetzt: geht weiter", Math.abs(s.cur.points[0].x - l1[0].x) < 1 && Math.abs(s.cur.points.at(-1).y - 3000) < 200 && s.cur.points.length >= 3, s.cur.points); await hit("#pl-smart-ok"); await p.waitForSelector("#pl-free-more");
  const E = await els(), last = E.at(-1); ok("nur diese eine Leitung", last.kind === "kondensat" && !last.bundle && last.heights.start === null); await hit("#pl-smart-cancel"); ok("zurück bei Auswahl", (await p.evaluate(() => window.__plan.tool)) === "select" && (await p.isHidden("#pl-free-lock")));
  // ---- von Ebene 1 schräg auf Ebene 2 ----
  await p.evaluate(() => { const E = window.__plan.editor, L = E.page.elements.at(-1); E.commit("Ebenen", (q) => { const g = q.pages[0]; g.levels = [{ id: "e1", name: "Ebene 1", height: 1000 }, { id: "e2", name: "Ebene 2", height: 2400 }]; g.activeLevel = "e2"; for (const e of g.elements) e.level = "e1"; void L; }); });
  const from = (await els()).at(-1).points.at(-1); await start("kondensat"); await hit("#kt-free"); await p.waitForSelector("#pl-smart-pop"); await drag([[from.x, from.y], [from.x + 1500, from.y + 100], [from.x + 3500, from.y]]);   ok("kennt die Höhe der unteren Ebene", /Ab Ebene 1 geht es 1,4 m hoch/.test(await text("#pl-smart-pop")), await text("#pl-smart-pop")); await shot("11-ebenen"); await hit("#pl-smart-ok"); await hit("#pl-smart-slope"); await hit("#pl-smart-a45"); await hit("#pl-smart-slope-ok"); await p.waitForSelector("#pl-free-more");
  const U = (await els()).filter((e) => e.level === "e2"); ok("schräg von Ebene 1 auf Ebene 2, hängt an der unteren Leitung", U.length === 2 && U[0].join && U[0].heights.start === 1000 && U[0].heights.end === 2400, U.map((e) => [e.points, e.heights, e.join])); ok("Länge ohne zusätzliches senkrechtes Stück", Math.abs(parseFloat((await text("#pl-smart-sum")).replace(",", ".")) - (Math.hypot(1.4, 1.4) + Math.abs(U[1].points.at(-1).x - U[1].points[0].x) / 1000)) < 0.03, await text("#pl-smart-sum")); await hit("#pl-smart-cancel");
  ok("keine Fehler", !errors.length, errors.join(" | ")); await ctx.close();
}
for (const j of [() => run("pc", { viewport: { width: 1440, height: 900 } }, false), () => run("handy", { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true)]) await j().catch((e) => r.check("Ablauf ohne Abbruch", false, `${e.message.split("\n").slice(0, 3).join(" ")} ${String(e.stack).match(/step223\.mjs:\d+/)?.[0]}`));
await browser.close();
process.exit(r.finish());
