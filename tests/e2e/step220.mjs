// Schritt 220: Der Raum steht schon im Plan: Fenster und Tür mit der Kamera in die Wand zeigen, sie stehen danach im Plan. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const T = [2300, 2160], A = (40 * Math.PI) / 180, EYE = 1450, world = ([x, y, z]) => { const a = x - T[0], b = y - T[1]; return [a * Math.cos(A) - b * Math.sin(A), a * Math.sin(A) + b * Math.cos(A), z]; };
const run = async (name, view, touch, drawn = false) => {
  const say = (t) => `${name}: ${t}`, ctx = await browser.newContext({ viewport: view, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOT && touch ? 2 : 1 });
  await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${name} ${e.message}`));
  const shot = (n) => (SHOT ? p.screenshot({ path: `${SHOT}/220-${name}-${n}.png` }) : null);
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300);
  await p.evaluate((on) => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const q = (x, y) => ({ x, y }), W = [[-120, 5060, 5670, 5180], [5550, -120, 5670, 5180], [-120, -120, 5670, 0], [-120, -120, 0, 5180]];
    if (on) window.__plan.editor.commit("Test", (P) => { P.pages.find((g) => g.id === P.activePageId).elements.push(...W.map(([a, b, c, d], i) => ({ id: `w${i}`, type: "wall", shape: "rect", points: [q(a, b), q(c, b), q(c, d), q(a, d)], height: 2500 }))); }); document.querySelector("#pl-camera").click();
  }, drawn);
  if (!drawn) { await p.click('[data-trade="klima"]'); await p.click("#au-go:not([disabled])"); await p.waitForSelector("#wf-l0"); await p.click("#wf-part-4"); }
  const set = async (o) => { for (const [k, v] of Object.entries(o)) await p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("change")); }, [k, v]); };
  if (!drawn) { await set({ "wf-l0": "5,55", "wf-l1": "5,06", "wf-h": "2,50" }); await p.click("#wf-go"); await p.click("#wf-cam-go"); } await p.waitForSelector(".au-start h2 >> text=Vor Ort im Grundriss"); await p.click("#au-go"); await p.waitForSelector("#au-pick-map svg");
  const q = await p.evaluate(([x, y]) => { const m = document.querySelector("#au-pick-map svg").getScreenCTM(), d = new DOMPoint(x, -y).matrixTransform(m); return { x: d.x, y: d.y }; }, [2400, 2300]); if (touch) await p.touchscreen.tap(q.x, q.y); else await p.mouse.click(q.x, q.y); await p.click("#au-pick-ok");
  const look = async (w) => { await p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame); }, [[0, 0, EYE], world(w)]); await p.waitForTimeout(touch ? 100 : 400); }, main = () => p.click("#au-main"), text = () => p.textContent("#au-hint");
  // Standort über Ecken anzielen, die von hier aus zu sehen sind
  for (let i = 0; i < 3 && (await p.evaluate(() => window.__aufmass.phase)) === "stand"; i++) { const c = await p.evaluate(() => window.__aufmass.stand[0]); await look([c.x, c.y, 0]); await main(); await p.waitForTimeout(150); }
  await p.waitForTimeout(300); if ((await p.evaluate(() => window.__aufmass.phase)) === "align") await main(); await p.waitForSelector("#au-first-gap"); await shot("anfang"); await p.click("#au-first-gap"); await look([5550, 2000, 900]); r.check(say("fragt nach der ersten Ecke"), /untere Ecke/.test(await text())); await main();
  await look([5550, 3200, 2100]); await shot("ziehen"); r.check(say("fragt nach der Ecke gegenüber"), /gegenüber/.test(await text())); await main(); await p.waitForSelector("#au-gap-w");
  const val = (id) => p.evaluate((i) => Number(document.getElementById(i).value.replace(",", ".")), id), near = (a, b) => Math.abs(a - b) <= 0.05, mm10 = (a, b) => Math.abs(a - b) < 0.016; const m = [await val("au-gap-w"), await val("au-gap-h"), await val("au-gap-z")];
  r.check(say("Fenster 1,20 × 1,20 m, 90 cm hoch gemessen"), mm10(m[0], 1.2) && mm10(m[1], 1.2) && mm10(m[2], 0.9), m.join()); await shot("masse");
  r.check(say("Knöpfe groß genug"), await p.evaluate(() => [...document.querySelectorAll("#au-sheet button")].filter((x) => x.getClientRects().length).every((x) => x.getBoundingClientRect().height >= 43.5)));
  await set({ "au-gap-w": "9,00" }); await p.click("#au-gap-ok"); r.check(say("breiter als die Wand geht nicht"), /So breit/.test(await p.textContent("#au-gap-note"))); await set({ "au-gap-w": "1,20", "au-gap-h": "2,00" }); await p.click("#au-gap-ok"); r.check(say("höher als die Wand geht nicht"), /2,50 m hoch/.test(await p.textContent("#au-gap-note")));
  await set({ "au-gap-h": "1,20", "au-gap-z": "0,90" }); await p.click("#au-gap-ok"); await p.waitForSelector("#au-gap-undo"); await shot("steht");
  const gaps = () => p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "opening").map((e) => [e.kind, e.width, e.height, e.sill, e.at.x, e.at.y])); let g = await gaps();
  r.check(say("Fenster steht im Plan"), g.length === 1 && g[0].slice(0, 4).join() === "window,1200,1200,900" && near(g[0][4] / 1000, 5.55) && near(g[0][5] / 1000, 2.6), JSON.stringify(g));
  await p.click("#au-first-gap"); await look([5550, 2400, 1000]); await main(); await look([5550, 3000, 2000]); await main(); await p.click("#au-gap-ok"); r.check(say("nicht über ein vorhandenes Fenster"), /schon ein Fenster/.test(await p.textContent("#au-gap-note")));
  await p.click("#au-gap-again"); await look([1500, 5060, 0]); await main(); await look([2400, 5060, 2000]); await main(); await p.waitForSelector("#au-gap-ok"); r.check(say("bis zum Boden ist es eine Tür"), (await p.getAttribute("#au-gap-door", "aria-pressed")) === "true"); await p.click("#au-gap-ok"); await p.waitForSelector("#au-gap-undo"); g = await gaps(); r.check(say("Tür steht im Plan"), g.length === 2 && g[1][0] === "door" && near(g[1][1] / 1000, 0.9) && near(g[1][4] / 1000, 1.95), JSON.stringify(g));
  await p.click("#au-gap-undo"); r.check(say("letztes wieder entfernt"), (await gaps()).length === 1);
  // Selbst gezeichneter Grundriss, nur ein Fenster und keine Leitung: „Zum Plan“ behält es
  if (drawn) { await p.evaluate(() => [...document.querySelectorAll("#au-sheet button")].find((b) => b.textContent === "Zum Plan").click()); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(400); r.check(say("nur das Fenster: bleibt nach „Zum Plan“"), (await gaps()).length === 1); await p.evaluate(() => window.__plan.editor.undo()); r.check(say("„Rückgängig“ nimmt es wieder heraus"), (await gaps()).length === 0); await ctx.close(); return; }
  // Leitung danach wie gehabt, und das Fenster bleibt nach dem Beenden
  await p.click("#au-first-line"); await look([5550, 1000, 1000]); await main(); await look([5550, 1000, 2200]); await main(); await p.waitForTimeout(150); await shot("leitung"); await p.click("#au-done"); await p.waitForTimeout(400);
  if (await p.isVisible("#au-along-ok")) await p.click("#au-along-ok"); await p.click("#au-end-plan"); await p.waitForTimeout(900); await shot("plan");
  g = await gaps(); r.check(say("die Wand steht noch genau auf 5,55 m und trägt das Fenster"), await p.evaluate(() => { const E = window.__plan.editor.page.elements, o = E.find((e) => e.type === "opening"), w = E.find((e) => e.id === o?.wallId); return E.filter((e) => e.type === "wall").length === 4 && !!w && w.points.some((q) => q.x === 5550); }));
  r.check(say("Fenster und Leitung sind nach dem Messen im Plan"), g.length === 1 && await p.evaluate(() => window.__plan.editor.page.elements.some((e) => e.type === "pipe" || e.type === "duct")), JSON.stringify(g)); await ctx.close();
};
/** einzeln: NUR=handy, quer, gezeichnet oder pc */
for (const v of [["handy", { width: 412, height: 860 }, true], ["quer", { width: 860, height: 412 }, true], ["gezeichnet", { width: 412, height: 860 }, true, true], ["pc", { width: 1000, height: 640 }, false]]) if (!process.env.NUR || process.env.NUR === v[0]) await run(...v).catch((e) => r.check(`${v[0]}: läuft durch`, false, e.message.split("\n")[0] + e.stack.match(/step220.mjs:\d+:\d+/)));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
