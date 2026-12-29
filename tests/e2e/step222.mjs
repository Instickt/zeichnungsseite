// Schritt 222: Smart Assistent – Single-Split und Multisplit: Frage, Geräte, Höhen, Weg (Vorschlag, Strich, Durchbruch), Höhensprung, zeichnen.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
const pages = {};
async function run(tag, opts, touch) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage(), errors = [], ok = (t, v, x) => r.check(`${tag}: ${t}`, v, typeof x === "string" || x === undefined ? x : JSON.stringify(x));
  p.setDefaultTimeout(9000); pages[tag] = p; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.goto(PAGE); await p.waitForFunction(() => window.__plan?.smart);
  const cdp = await ctx.newCDPSession(p), hit = (s) => (touch ? p.tap(s) : p.click(s)), shot = async (n) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/222-${tag}-${n}.png` }); } };
  const at = (x, y) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), s = c.viewport.toScreen({ x, y }); return [k.left + s.x, k.top + s.y]; }, [x, y]);
  const drag = async (W) => {
    const P = []; for (const q of W) P.push(await at(...q));
    const s = []; for (let i = 1; i < P.length; i++) for (let k = i > 1 ? 1 : 0; k <= 8; k++) s.push([0, 1].map((j) => P[i - 1][j] + ((P[i][j] - P[i - 1][j]) * k) / 8));
    if (!touch) { await p.mouse.move(...s[0]); await p.mouse.down(); for (const q of s) await p.mouse.move(...q); await p.mouse.up(); return; }
    const T = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1], id: 1 }] : [] });
    await T("touchStart", s[0]); for (const q of s) await T("touchMove", q); await p.waitForTimeout(150); await T("touchMove", s.at(-1)); await T("touchEnd"); await p.waitForTimeout(400);
  };
  const S = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.smart.state))), els = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements)));
  const start = async () => { await p.evaluate(() => document.querySelector('[data-ptool="pipe"]').click()); await hit('#kt-box [data-size=\'1/4" + 3/8"\']'); if (tag) await shot("1-fenster"); await hit("#kt-smart"); await p.waitForSelector("#pl-smart-single"); };
  /** Haus 9 × 6 m mit einer Innenwand und einem Fenster unten; Geräte nach Wunsch */
  const house = (units) => p.evaluate((units) => {
    const E = window.__plan.editor;
    E.commit("Testhaus", (pr) => {
      const g = pr.pages[0], w = (id, a, b, c, d) => g.elements.push({ id, type: "wall", shape: "rect", points: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }], height: 2600 });
      g.elements = []; w("o", 0, 5760, 9000, 6000); w("u", 0, 0, 9000, 240); w("l", 0, 240, 240, 5760); w("r", 8760, 240, 9000, 5760); w("i", 5200, 240, 5320, 5760);
      const dev = (id, kind, label, x, y, width, depth) => g.elements.push({ id, type: "device", at: { x, y }, rotation: 0, kind, label, model: "", width, depth, mountHeight: null, mountReference: "", color: "#455a64", note: "" });
      dev("ag", "aussengeraet", "Außengerät", -500, 3200, 330, 800);
      units.forEach(([x, y], i) => dev(`ig${i + 1}`, "wandgeraet", `Innengerät ${i + 1}`, x, y, 850, 220));
    });
  }, units);

  // ---- Geräte unterwegs setzen: danach geht es von selbst weiter ----
  await start(); await hit("#pl-smart-single"); await hit("#pl-smart-device"); await hit("#pl-dev-aussengeraet"); const c = await p.evaluate(() => { const k = window.__plan.canvas.svg.getBoundingClientRect(); return [k.left, k.top, k.width, k.height]; });
  const put = async (fx, fy) => { const q = [c[0] + c[2] * fx, c[1] + c[3] * fy]; await (touch ? p.touchscreen.tap(...q) : p.mouse.click(...q)); await p.waitForSelector("#pl-mm-done"); await hit("#pl-mm-done"); await p.waitForTimeout(1000); };
  await put(0.3, 0.3); ok("fragt nach dem Innengerät", /Es fehlt noch das Innengerät/.test(await p.textContent("#pl-smart-pop")) && (await p.isVisible("#pl-smart-pop")));
  await hit("#pl-smart-device"); await hit("#pl-dev-wandgeraet"); await put(0.7, 0.3); ok("beide Geräte da: weiter mit den Höhen", await p.isVisible(".pl-smart-heights")); await hit("#pl-smart-cancel"); await house([]); await p.evaluate(() => window.__plan.editor.commit("leer", (q) => { q.pages[0].elements = []; }));

  // ---- ohne Geräte: sagt, was fehlt ----
  await start(); await shot("2-frage"); ok("drei Arten zur Wahl", (await p.locator(".pl-smart-card").count()) === 3);
  ok("Hinweisbild rechts", (await p.getAttribute("#pl-cmdhelp", "data-cmd")) === "smart");
  await hit("#pl-smart-single"); ok("sagt, welche Geräte fehlen", /Außengerät und das Innengerät/.test(await p.textContent("#pl-smart-pop"))); await hit("#pl-smart-cancel");

  // ---- Single-Split ----
  await house([[7200, 5650]]);
  const [gx, gy] = await at(-500, 3200); await p.evaluate(() => window.__plan.setTool("select")); await p.mouse.dblclick(gx, gy); await p.waitForSelector("#pl-mm-smart"); await hit("#pl-mm-smart"); ok("Start auch am Gerät selbst", await p.isVisible("#pl-smart-single")); await hit("#pl-smart-cancel");
  await start(); await hit("#pl-smart-single"); await p.waitForSelector(".pl-smart-heights input");
  await hit("#pl-smart-heights-ok"); ok("fragt nach der Höhe, rät nicht", /eintragen oder überspringen/.test(await p.textContent("#pl-smart-err")));
  await p.fill('[data-unit="ag"]', "0,30"); await p.fill('[data-unit="ig1"]', "2,30"); await shot("3-hoehen"); await hit("#pl-smart-heights-ok"); await p.waitForSelector("#pl-smart-ok"); await shot("4-weg");
  let s = await S(); ok("Weg vorgeschlagen, noch nichts gezeichnet", s.step === "way" && s.cur.points.length >= 3 && !(await els()).some((e) => e.type === "pipe"));
  await drag([[7200, 5000], [7000, 700], [600, 600], [400, 3000], [-400, 3200]]); s = await S(); await shot("5-gezogen");
  ok("grober Strich: Leitung läuft unten an der Wand", Math.abs(Math.min(...s.cur.points.map((q) => q.y)) - 330) < 2, s.cur.points);
  const [tx, ty] = await at(120, 4600); await (touch ? p.touchscreen.tap(tx, ty) : p.mouse.click(tx, ty)); await p.waitForTimeout(100); s = await S();
  ok("Wand angetippt: Durchbruch sitzt dort", s.cur.points.some((q, i, A) => i && Math.abs(q.y - 4600) < 60 && Math.abs(A[i - 1].y - q.y) < 1 && Math.min(q.x, A[i - 1].x) < 0 && Math.max(q.x, A[i - 1].x) > 240), s.cur.points);
  await hit("#pl-smart-ok"); await p.waitForSelector("#pl-smart-jump-ok"); await shot("6-hochgehen"); s = await S();
  const J = await p.evaluate(() => { const g = document.querySelector(".pl-smart-jump"), k = window.__plan.canvas.svg.getBoundingClientRect(), q = window.__plan.canvas.viewport.toWorld({ x: +g.getAttribute("cx"), y: +g.getAttribute("cy") }); void k; return [q.x, q.y]; });
  ok("senkrechtes Stück liegt draußen", J[0] < 0, J); await drag([J, [J[0], J[1] - 700]]); ok("gelber Punkt lässt sich ziehen", Math.abs((await S()).cur.jump - s.cur.jump) > 300, [s.cur.jump, (await S()).cur.jump]);
  await hit("#pl-smart-jump-ok"); await p.waitForSelector("#pl-smart-draw"); await shot("7-mitlauf"); await hit("#pl-smart-draw"); await p.waitForSelector("#pl-smart-check"); await shot("8-fertig");
  let E = await els(); const main = E.filter((e) => e.type === "pipe" && e.kind === "kaelte-saug");
  ok("Leitung mit senkrechtem Stück, Kondensat und Strom", main.length === 3 && main.some((e) => e.slope && e.heights.start === 2300 && e.heights.end === 300) && ["kaelte-fluessig", "kondensat", "elektro"].every((k) => E.filter((e) => e.kind === k).length === 3), E.filter((e) => e.type === "pipe").map((e) => e.kind).join());
  ok("Größe übernommen, Höhen am Gerät", main[0].dimension.includes('3/8') && E.find((e) => e.id === "ig1").mountHeight === 2300, main[0].dimension);
  const bom = await p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).filter((x) => x.unit === "m").map((x) => [x.text, x.qty]));
  const shown = parseFloat((await p.textContent(".pl-smart-line b")).replace(",", ".")); ok("Länge in der Stückliste gleich wie im Fenster", bom.some(([t, q]) => /oppel|Klima|Saug/.test(t) && Math.abs(q - shown) < 0.06), [bom, shown]);
  ok("Kondensat und Strom gleich hoch wie die Leitung", ["Kondensat", "Strom"].every((k) => bom.some(([t, q]) => t.startsWith(k) && Math.abs(q - shown) < 0.06)), bom);
  await hit("#pl-smart-3d"); await p.waitForTimeout(1500); ok("3D geht auf", await p.evaluate(() => !!window.__plan.view3d.info())); await shot("9-3d"); await p.evaluate(() => document.querySelector("#pl-3d-close, .pl-3d-close, [aria-label='3D-Ansicht schließen']")?.click()); await p.waitForTimeout(300);
  await p.evaluate(() => window.__plan.editor.undo()); ok("ein Rückgängig nimmt alles weg", !(await els()).some((e) => e.type === "pipe"));

  // ---- Fenster in Leitungshöhe ----
  await p.evaluate(() => document.querySelector('[data-ptool="select"]').click()); await house([[7200, 5650]]);
  await p.evaluate(() => window.__plan.editor.commit("Fenster", (q) => { q.pages[0].elements.push({ id: "f", type: "opening", kind: "window", wallId: "i", at: { x: 5200, y: 5000 }, angle: 90, width: 1400, height: 1200, sill: 900, flip: 0 }); }));
  const through = async (h) => { await start(); await hit("#pl-smart-single"); await p.fill('[data-unit="ag"]', "0,30"); await p.fill('[data-unit="ig1"]', h); await hit("#pl-smart-heights-ok"); await p.waitForSelector("#pl-smart-ok"); const P = (await S()).cur.points, k = P.findIndex((q, i) => i && Math.min(q.x, P[i - 1].x) < 5200 && Math.max(q.x, P[i - 1].x) > 5320); await hit("#pl-smart-back"); await hit("#pl-smart-cancel"); return P[k].y; };
  const low = await through("1,50"), high = await through("2,30"); ok("Fenster in Leitungshöhe wird umgangen, darüber geht es gerade durch", low < 4300 && Math.abs(high - 5650) < 100, [low, high]);
  // ---- Multisplit ----
  await p.evaluate(() => document.querySelector('[data-ptool="select"]').click()); await house([[2500, 5650], [4300, 5650], [7200, 5650]]); await start(); ok("Multisplit ist vorausgewählt", await p.evaluate(() => document.querySelector("#pl-smart-multi").classList.contains("on")));
  await hit("#pl-smart-multi"); await p.fill('[data-unit="ag"]', "0,30"); const f = p.locator(".pl-smart-heights input"); await f.nth(1).fill("2,30"); await f.nth(1).blur(); ok("Höhe gilt für die übrigen Innengeräte mit", (await f.nth(3).inputValue()) === "2,30");
  await hit("#pl-smart-heights-ok"); await p.waitForSelector("#pl-smart-ok"); ok("fängt mit dem weitesten an", /Gerät 1 von 3: Innengerät 3/.test(await p.textContent("#pl-smart-pop"))); await hit("#pl-smart-ok"); await hit("#pl-smart-jump-ok");
  s = await S(); await shot("m1-zweites"); ok("zweites Gerät läuft neben der ersten Leitung mit", s.cur.joins && s.ways.length === 1);
  await hit("#pl-smart-alone"); s = await S(); ok("auf Wunsch ein eigener Weg", !s.cur.joins && Math.abs(s.cur.points.at(-1).x + 500) < 1); await hit("#pl-smart-alone"); ok("und wieder zurück", (await S()).cur.joins);
  await hit("#pl-smart-ok"); await hit("#pl-smart-ok"); await p.waitForSelector("#pl-smart-draw"); await hit("#pl-smart-duct"); await hit("#pl-smart-draw"); await p.waitForSelector("#pl-smart-check"); await shot("m2-fertig");
  E = await els(); ok("drei eigene Leitungen, zwei laufen mit", E.filter((e) => e.type === "pipe" && e.kind === "kaelte-saug" && e.along).length === 2 && E.find((e) => e.id === "ag").units === 3);
  ok("Längen je Gerät und zusammen", (await p.locator(".pl-smart-line").count()) === 5, await p.textContent("#pl-smart-pop")); await hit("#pl-smart-cancel");
  // ---- VRV ----
  await p.evaluate(() => document.querySelector('[data-ptool="select"]').click()); await house([[2500, 5650], [4300, 1500], [7200, 5650]]); await start(); await hit("#pl-smart-vrv");
  await p.fill('[data-unit="ag"]', "0,30"); await f.nth(1).fill("2,40"); await f.nth(1).blur(); await p.fill('[data-unit="ig1"]', "2,80"); await hit("#pl-smart-heights-ok"); await p.waitForSelector("#pl-smart-hp");
  await p.selectOption("#pl-smart-hp", "8"); for (const [i, v] of [[0, "100"], [1, "50"], [2, "63"]]) await p.selectOption(`#pl-smart-index-${i}`, v); await shot("v1-system");
  ok("Leistung der Innengeräte zum Außengerät", /107 %/.test(await p.textContent("#pl-smart-sum"))); await hit("#pl-smart-system-ok"); ok("erst der Hauptstrang", /Hauptstrang bis/.test(await p.textContent("#pl-smart-pop"))); await shot("v2-strang"); await hit("#pl-smart-ok"); await hit("#pl-smart-jump-ok");
  s = await S(); await shot("v3-abzweig"); ok("nächstes Gerät geht vom Hauptstrang ab", s.cur.joins && !(await p.isVisible("#pl-smart-alone"))); await hit("#pl-smart-ok"); await hit("#pl-smart-ok"); await hit("#pl-smart-draw"); await p.waitForSelector("#pl-smart-3d"); await shot("v4-fertig");
  E = await els(); const kits = E.filter((e) => e.type === "fitting"), gas = E.filter((e) => e.kind === "kaelte-saug"); ok("alle drei Innengeräte hängen am Außengerät", E.find((e) => e.id === "ag").units === 3); ok("zwei Abzweigsätze mit Namen", kits.length === 2 && kits.every((k) => /^KHRQ22M/.test(k.dimension)), kits.map((k) => k.dimension).join());
  ok("Rohre werden zum Außengerät hin dicker", new Set(gas.map((e) => e.dimension)).size >= 3 && gas.every((e) => e.dimension), gas.map((e) => e.dimension).join(" "));
  const net = await p.evaluate(() => window.__plan.netUi ? document.querySelectorAll(".pl-smart-line.bad").length : -1); ok("Grenzen geprüft, alles im Rahmen", net === 0 && (await p.locator(".pl-smart-line").count()) === 6, await p.textContent("#pl-smart-pop"));
  ok("Abzweigsatz in der Stückliste", (await p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).filter((x) => /^Abzweigsatz/.test(x.text)).reduce((a, x) => a + x.qty, 0))) === 2);
  await hit("#pl-smart-3d"); await p.waitForTimeout(1500); await shot("v5-3d"); ok("3D mit VRV geht auf", await p.evaluate(() => !!window.__plan.view3d.info()));
  ok("keine Fehler, nichts zu breit", !errors.length && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), errors.join(" | "));
}
const jobs = [() => run("pc", { viewport: { width: 1400, height: 860 } }, false), () => run("handy", { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true)];
for (const x of await Promise.allSettled(jobs.map((j) => j()))) if (x.reason) r.check("Ablauf ohne Abbruch", false, `${x.reason.message.split("\n").slice(0, 3).join(" ")} ${String(x.reason.stack).match(/step222.mjs:\d+:\d+/g)?.join(" ")}`);
if (SHOT) for (const [t, p] of Object.entries(pages)) await p.screenshot({ path: `${SHOT}/222-${t}-ende.png` });
await browser.close();
process.exit(r.finish());
