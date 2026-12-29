// Schritt 226: Dachschräge an der Wand, Leitung läuft genau darunter entlang, Hinweis „passt“ oder „stößt an“, 3D, später ändern.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
async function run(tag, opts, touch) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage(), errors = [], ok = (t, v, x) => r.check(`${tag}: ${t}`, v, typeof x === "string" || x === undefined ? x : JSON.stringify(x));
  p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.goto(PAGE); await p.waitForFunction(() => window.__plan?.roof);
  const cdp = await ctx.newCDPSession(p), hit = (s) => (touch ? p.tap(s) : p.click(s)), shot = async (n) => { if (SHOT) { await p.waitForTimeout(250); await p.evaluate(() => { document.querySelector("#toast").hidden = true; }); await p.screenshot({ path: `${SHOT}/226-${tag}-${n}.png` }); } };
  const T = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1], id: 1 }] : [] });
  const at = (x, y) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), s = c.viewport.toScreen({ x, y }); return [k.left + s.x, k.top + s.y]; }, [x, y]);
  const trace = async (P) => { const s = [P[0]]; for (let i = 1; i < P.length; i++) for (let k = 1; k <= 8; k++) s.push([0, 1].map((j) => P[i - 1][j] + ((P[i][j] - P[i - 1][j]) * k) / 8)); if (touch) { await T("touchStart", s[0]); for (const q of s) await T("touchMove", q); await T("touchEnd"); await p.waitForTimeout(400); } else { await p.mouse.move(...s[0]); await p.mouse.down(); for (const q of s) await p.mouse.move(...q); await p.mouse.up(); } };
  const drag = async (W) => { const P = []; for (const q of W) P.push(await at(...q)); await trace(P); }, tapAt = async (x, y) => { const q = await at(x, y); await (touch ? p.touchscreen.tap(...q) : p.mouse.click(...q)); await p.waitForTimeout(150); };
  const els = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements))), wall = async (id) => (await els()).find((e) => e.id === id), S = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.smart.state))), text = (s) => p.textContent(s);
  await p.evaluate(() => { window.__plan.editor.commit("Testhaus", (pr) => {
    const g = pr.pages[0], w = (id, a, b, c, d) => g.elements.push({ id, type: "wall", shape: "rect", points: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }], height: 2500 });
    g.elements = []; w("o", 0, 5760, 9000, 6000); w("u", 0, 0, 9000, 240); w("l", 0, 240, 240, 5760); w("r", 8760, 240, 9000, 5760);
  }); window.__plan.fitAll(); });
  // ---- Dachschräge eintragen ----
  await hit("#pl-building"); await hit("#pl-bld-roof"); await p.waitForSelector("#pl-roof-pop"); ok("eigenes Hinweisbild", (await p.getAttribute("#pl-cmdhelp", "data-cmd")) === "roof");
  await tapAt(4500, 3000); ok("neben der Wand passiert nichts", !(await p.locator("#pl-roof-knee").count())); await tapAt(4500, 120); await p.waitForSelector("#pl-roof-knee");
  await shot("0-wand"); ok("Vorschau steht sofort im Plan", (await p.locator(".pl-roof").count()) === 1); await p.fill("#pl-roof-knee", "3"); await hit("#pl-roof-ok"); ok("sagt, was nicht passt", /Raumhöhe/.test(await text("#pl-roof-err")));
  await p.fill("#pl-roof-knee", "1,00"); await p.fill("#pl-roof-angle", "35"); await p.fill("#pl-roof-top", "2,50"); await hit("#pl-roof-both"); ok("Satteldach: zwei Schrägen", (await p.locator(".pl-roof").count()) === 2); await shot("1-satteldach"); await hit("#pl-roof-both"); ok("Haken weg: wieder eine", (await p.locator(".pl-roof").count()) === 1);
  await shot("2-masse"); await hit("#pl-roof-ok"); let u = await wall("u"); ok("an der Wand gespeichert", u.roof?.knee === 1000 && u.roof.angle === 35 && u.roof.top === 2500 && !(await wall("o")).roof, u.roof);
  await p.evaluate(() => window.__plan.editor.undo()); ok("ein Schritt zurück", !(await wall("u")).roof); await p.evaluate(() => window.__plan.editor.redo()); ok("und wieder vor", !!(await wall("u")).roof);
  // ---- Leitung freihand darunter ----
  await hit("#pl-roof-draw"); await hit('#kt-box [data-line="paar"]'); await hit('#kt-box [data-size=\'1/4" + 3/8"\']'); await hit("#kt-free"); await p.waitForSelector("#pl-smart-pop");
  await drag([[2000, 420], [2050, 2500], [2000, 4800]]); await shot("3a"); let s = await S(); ok("Weg von der niedrigen Wand in den Raum", s.step === "way" && Math.abs(s.cur.points[0].x - s.cur.points.at(-1).x) < 200, s.cur?.points);
  await hit("#pl-free-height"); await p.fill("#pl-free-h0", "0,80"); await p.fill("#pl-free-h1", "2,20"); await hit("#pl-free-heights-ok"); await p.waitForSelector("#pl-smart-under"); ok("bietet den Weg unter dem Dach an", /35°/.test(await text("#pl-smart-under"))); await shot("3-angebot");
  await drag([await p.evaluate(() => { const g = document.querySelector(".pl-smart-jump"), q = window.__plan.canvas.viewport.toWorld({ x: +g.getAttribute("cx"), y: +g.getAttribute("cy") }); return [q.x, q.y]; }), [2000, 700]]); ok("senkrecht unter der Schräge: stößt an", await p.isVisible("#pl-smart-fit"));
  await hit("#pl-smart-under"); await p.waitForSelector("#pl-smart-side"); ok("passt darunter", /^Passt/.test(await text("#pl-smart-fit")) && (await p.inputValue("#pl-smart-angle")) === "35", await text("#pl-smart-fit")); ok("Dach in der Seitenansicht", ((await p.getAttribute(".pl-side-roof", "d")) ?? "").length > 20); await shot("4-passt");
  await hit("#pl-smart-a60"); ok("steiler als das Dach: stößt an", /^Stößt/.test(await text("#pl-smart-fit"))); await shot("5-stoesst"); await hit("#pl-smart-aroof"); ok("„Dach 35°“ macht es wieder passend", /^Passt/.test(await text("#pl-smart-fit")));
  await hit("#pl-smart-slope-ok"); await hit("#pl-smart-draw"); await p.waitForSelector("#pl-free-more"); const pipe = async () => (await els()).filter((e) => e.type === "pipe" && e.kind === "kaelte-saug" && e.slope)[0]; let q = await pipe(); const run2 = (e) => Math.hypot(e.points[1].x - e.points[0].x, e.points[1].y - e.points[0].y);
  ok("schräges Stück mit genau der Dachneigung", Math.abs(run2(q) - 1400 / Math.tan((35 * Math.PI) / 180)) < 2 && q.heights.start === 800 && q.heights.end === 2200, [run2(q), q.heights]);
  await hit("#pl-smart-3d"); await p.waitForTimeout(1500); ok("3D mit Dach", await p.evaluate(() => !!window.__plan.view3d.info())); await shot("6-3d"); await p.evaluate(() => document.querySelector("#pl-3d-close").click());
  // ---- Winkel und Dach später ändern ----
  await p.evaluate((id) => { window.__plan.setTool("select"); window.__plan.editor.select(id); }, q.id); await p.waitForSelector("#pl-tilt"); await hit("#pl-tilt"); ok("auch beim Ändern: passt", /^Passt/.test(await text("#pl-tilt-fit"))); await hit("#pl-tilt-90"); ok("senkrecht stößt an", /^Stößt/.test(await text("#pl-tilt-fit"))); await hit("#pl-tilt-roof"); await shot("7-winkel"); ok("wieder wie das Dach", /^Passt/.test(await text("#pl-tilt-fit"))); await hit("#pl-tilt-no");
  await p.evaluate(() => window.__plan.editor.select(null)); await tapAt(6500, 120); await shot("8-wand"); await p.waitForSelector("#pl-bld-pop-roof"); await hit("#pl-bld-pop-roof"); await p.waitForSelector("#pl-roof-knee"); await p.fill("#pl-roof-angle", "20"); await hit("#pl-roof-cancel"); ok("Abbrechen lässt das Dach", (await wall("u")).roof.angle === 35);
  await tapAt(6500, 120); await hit("#pl-bld-pop-roof"); await hit("#pl-roof-off"); ok("Schräge entfernt", !(await wall("u")).roof && (await p.locator(".pl-roof").count()) === 0);
  ok("keine Fehler", !errors.length, errors.join(" | ")); await ctx.close();
}
const jobs = [["pc", { viewport: { width: 1440, height: 900 } }, false], ["handy", { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true]];
for (const x of await Promise.allSettled(jobs.map((j) => run(...j)))) if (x.reason) r.check("Ablauf ohne Abbruch", false, `${x.reason.message.split("\n").slice(0, 4).join(" ")} ${String(x.reason.stack).match(/step226\.mjs:\d+/)?.[0]}`);
await browser.close();
process.exit(r.finish());
