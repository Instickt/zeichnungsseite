// Schritt 217: „Wand für Wand“ drinnen mit nur einer oder zwei Wänden, dann gleich mit der Kamera weiter: Ecken ziehen, Leitung an der Wand. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const run = async (name, view, part, dims, C, T, touch = true) => {
  const say = (t) => `${name}: ${t}`, ctx = await browser.newContext({ viewport: view, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(`${name} ${e.message}`));
  const shot = (n) => (SHOT ? p.screenshot({ path: `${SHOT}/217-${name}-${n}.png` }) : null), phase = () => p.evaluate(() => window.__aufmass.phase);
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300);
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
  await p.click('[data-trade="klima"]'); await p.click("#au-go:not([disabled])"); await p.waitForSelector("#wf-l0"); await p.click(`#wf-part-${part}`);
  if (dims["wf-d"]) await p.evaluate(() => document.querySelector("#wf-square").click());
  await p.click("#wf-go"); r.check(say("ohne Maße geht es nicht weiter"), await p.isVisible("#wf-note"));
  for (const [k, v] of Object.entries(dims)) await p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("change")); }, [k, v]);
  await p.waitForTimeout(150); await shot("masse");
  r.check(say("Knöpfe groß genug, nichts läuft über"), await p.evaluate(() => { const b = document.querySelector(".au-start"); return b.scrollWidth <= b.clientWidth + 1 && [...b.querySelectorAll("button")].filter((x) => x.offsetParent).every((x) => x.getBoundingClientRect().height >= 44); }));
  await p.click("#wf-go"); await p.waitForSelector("#wf-cam-go"); r.check(say("so viele Wände wie gewählt"), (await p.locator("[data-wall]").count()) === part); await shot("waende");
  // Fenster ohne Foto: Wand antippen, Maße eintippen
  const set = (id, v) => p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("change")); }, [id, v]);
  await p.click('[data-wall="1"]'); await p.waitForSelector("#wf-add-window"); await p.click("#wf-add-window"); for (const [k, v] of [["wf-w", "1,00"], ["wf-hh", "1,20"], ["wf-x", "0,30"], ["wf-z", "0,90"]]) await set(k, v);
  await p.waitForTimeout(150); await shot("fenster"); const fit = await p.evaluate(() => { const b = document.querySelector(".wf-photo"), i = document.querySelector(".wf-inner").getBoundingClientRect(), o = b.getBoundingClientRect(); return i.width > 100 && i.height > 60 && i.right <= o.right + 1 && i.bottom <= o.bottom + 1 && (document.querySelector("#wf-item-ok").scrollIntoView(), document.querySelector("#wf-item-ok").getBoundingClientRect().bottom <= innerHeight + 1); }); r.check(say("Wand von vorn passt ins Bild, Knöpfe erreichbar"), fit);
  await p.click("#wf-item-ok"); await p.click("#wf-wall-ok"); await p.waitForSelector("#wf-cam-go"); r.check(say("Fenster steht in der Übersicht"), /Fenster/.test(await p.textContent('[data-wall="1"]')));
  await p.click("#wf-cam-go"); await p.waitForSelector(".au-start h2 >> text=Vor Ort im Grundriss"); const walls = await p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall").length); r.check(say("Wände stehen im Plan"), walls === part, String(walls));
  { const w = await p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "opening").map((e) => [e.kind, e.width, e.height, e.sill, Math.round(e.at.x)])); r.check(say("Fenster 1,00 × 1,20 m, 30 cm von links, 90 cm hoch"), w.length === 1 && w[0].slice(0, 4).join() === "window,1000,1200,900" && Math.abs(w[0][4] - 800) < 6, JSON.stringify(w)); }
  await p.click("#au-go"); await p.waitForTimeout(400); r.check(say("fragt nach dem Standort"), await p.isVisible("#au-pick-map"));
  const q = await p.evaluate(([x, y]) => { const m = document.querySelector("#au-pick-map svg").getScreenCTM(), d = new DOMPoint(x, -y).matrixTransform(m); return { x: d.x, y: d.y }; }, [T[0] + 250, T[1] - 200]); if (touch) await p.touchscreen.tap(q.x, q.y); else await p.mouse.click(q.x, q.y); await p.waitForTimeout(150); await shot("karte"); await p.click("#au-pick-ok"); await p.waitForTimeout(300);
  const A = (35 * Math.PI) / 180, EYE = 1500, world = ([x, y, z]) => { const a = x - T[0], b = y - T[1]; return [a * Math.cos(A) - b * Math.sin(A), a * Math.sin(A) + b * Math.cos(A), z]; };
  const look = async (q) => { await p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }, [[0, 0, EYE], q]); await p.waitForTimeout(80); };
  const near = await p.evaluate(() => { const c = window.__aufmass.stand[0]; return [c.x, c.y]; }), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), first = [...C].sort((a, b) => gap(a, near) - gap(b, near))[0], second = [...C].sort((a, b) => gap(b, first) - gap(a, first))[0];
  await look(world([first[0], first[1], 700])); await p.click("#au-pins"); await p.waitForTimeout(150); r.check(say("Ecken ziehen: Punkte sind da"), (await phase()) === "align");
  const cdp = await ctx.newCDPSession(p), mouse = !touch, drag = async (a, b) => { const M = Array.from({ length: 12 }, (_, i) => [a[0] + (b[0] - a[0]) * (i + 1) / 12, a[1] + (b[1] - a[1]) * (i + 1) / 12]); if (mouse) { await p.mouse.move(...a); await p.mouse.down(); for (const m of M) await p.mouse.move(...m); await p.mouse.up(); } else { const t = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] }); await t("touchStart", a); for (const m of M) await t("touchMove", m); await t("touchEnd"); } await p.waitForTimeout(120); };
  const free = (d) => p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && (e.classList.contains("au-ui") || !!e.closest(".au-cross")); }, [d.x, d.y]);
  const pull = async (c) => { const w = world(c); for (const [o, z] of [[0, 0], [0, 500], [10, 0], [-10, 0], [18, 0], [-18, 0], [10, 600], [-10, 600]]) {
    const k = o * Math.PI / 180, dn = c[2] > 1000 ? -z : z; await look([w[0] * Math.cos(k) - w[1] * Math.sin(k), w[0] * Math.sin(k) + w[1] * Math.cos(k), w[2] + dn]);
    for (const d of (await p.evaluate(() => window.__aufmass.dots)).filter((q) => Math.hypot(q.p.x - c[0], q.p.y - c[1], q.p.z - c[2]) < 12)) { if (d.x < 5 || d.y < 5 || d.x > view.width - 5 || d.y > view.height - 5 || !(await free(d))) continue;
      const to = await p.evaluate(([w]) => { const s = window.__sim.camera(), v = s.position.clone().set(w[0] / 1000, w[2] / 1000 + s.position.y - 1.5, -w[1] / 1000).project(s); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [w]); await drag([d.x, d.y], to); return true; } } return false; };
  const off = async () => { const f = await p.evaluate(() => window.__aufmass.frame); return Math.round(Math.hypot(f.t.x - T[0], f.t.y - T[1])); };
  r.check(say("erste Ecke gezogen"), await pull(first)); await shot("eine"); if (await p.isVisible("#au-up")) await p.click("#au-up"); r.check(say("zweite Ecke oben gezogen"), await pull([second[0], second[1], 2500])); await shot("zwei"); r.check(say("bittet um einen dritten Punkt"), /noch einen Punkt/.test(await p.textContent("#au-hint")), `${await off()} mm`); r.check(say("dritter Punkt oben gezogen"), await pull([first[0], first[1], 2500])); await shot("drei");
  r.check(say("Standort auf 5 cm"), (await off()) < 50, `${await off()} mm`);
  await p.click("#au-main"); await p.waitForSelector("#au-first-line"); await p.click("#au-first-line"); const L = C[1][0];
  await look(world([L * 0.5, 0, 1000])); await p.click("#au-main"); await look(world([L * 0.5, 0, 2100])); await p.click("#au-main"); await p.waitForTimeout(150); await shot("leitung");
  const legs = await p.evaluate(() => window.__aufmass.survey.runs[0]?.legs.map((l) => Math.round(Math.hypot(l.to.x - window.__aufmass.survey.runs[0].start.x, l.to.z - window.__aufmass.survey.runs[0].start.z)))); r.check(say("Leitung an der Wand 1,10 m hoch"), !!legs && Math.abs(legs[0] - 1100) < 40, JSON.stringify(legs));
  await p.click("#au-hole"); await p.waitForTimeout(200); r.check(say("durch die Wand nach draußen"), /Loch 1/.test(await p.textContent("#au-sheet"))); await shot("loch"); await ctx.close();
};
const H = { width: 412, height: 860 };
/** einzeln: NUR=eine … NUR=pc */
for (const v of [
  ["eine", H, 1, { "wf-l0": "4", "wf-h": "2,50" }, [[0, 0, 0], [4000, 0, 0]], [2300, -2600]],
  ["zwei", H, 2, { "wf-l0": "4", "wf-l1": "3", "wf-h": "2,50" }, [[0, 0, 0], [4000, 0, 0], [4000, -3000, 0]], [1900, -2200]],
  ["schief", { width: 860, height: 412 }, 2, { "wf-l0": "4", "wf-l1": "3", "wf-h": "2,50", "wf-d": "5,3" }, [[0, 0, 0], [4000, 0, 0], [4386, -2975, 0]], [2000, -2300]],
  ["pc", { width: 1280, height: 800 }, 1, { "wf-l0": "5", "wf-h": "2,50" }, [[0, 0, 0], [5000, 0, 0]], [2300, -2900], false],
]) if (!process.env.NUR || process.env.NUR === v[0]) await run(...v).catch((e) => r.check(`${v[0]}: läuft durch`, false, e.message.split("\n")[0] + e.stack.match(/step217.mjs:\d+:\d+/)));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
