// Schritt 143: Ecken und Durchbrüche mit der Kamera. Marcels Weg: Wand hoch, links, Innenecke, gleich dort durch die Wand, im Nebenraum rechts, Innenecke rechts. Dazu geradeaus durch eine Querwand und um eine Außenecke. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
skipStartChoice(browser);
const only = process.env.ONLY;
for (const [tag, width, height] of [["handy", 412, 860], ["klein", 320, 568], ["quer", 780, 360]].filter((x) => !only || x[0] === only)) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.addInitScript(() => (localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.weg") || localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")), localStorage.setItem("bkbcadx.aufmass.tilt", "0")));
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  let n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/143-${tag}-${String(++n).padStart(2, "0")}-${name}.png` }); } };
  await p.goto(new URL("planung.html?mobil", BASE).href); await p.waitForFunction(() => window.__plan?.editor); await p.waitForTimeout(400);
  let E; const look = (at) => p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [E, at]);
  const survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey))), main = () => p.click("#au-main");
  const at = (q, x, y, z = 2200) => Math.hypot(q.x - x, q.y - y, q.z - z) < 8;
  const fits = (sel) => p.evaluate((q) => [...document.querySelectorAll(q)].every((b) => { b.scrollIntoView({ block: "nearest" }); const o = b.getBoundingClientRect(); return o.height >= 44 && o.left >= 0 && o.right <= innerWidth && b.contains(document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2)); }), sel);
  const start = async () => { await p.evaluate(() => document.querySelector("#pl-camera").click()); await p.click('[data-trade="klima"]'); await p.click('[data-from="wand"]'); await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "start"); };
  // Beginn in Raum 2 an der Rückwand (y 3800); man steht mitten im Raum. Aufmaß-Welt = Haus minus Standort.
  E = [6000, 2000, 1500]; const O = E; await start();
  const W = (x, y) => [x - O[0], y - O[1]];
  await look([6000, 3800, 0]); await main(); await look([6000, 3800, 600]); await main(); await look([6000, 3800, 2200]); await p.click("#au-jump"); await p.click('[data-jump="links"]'); await look([4120, 3800, 2200]);
  r.check(`${tag}: Karte im Bild, verdeckt nichts`, (await p.isVisible("#au-map")) && await p.evaluate(() => { const a = document.querySelector("#au-map").getBoundingClientRect(); return ["#au-main", "#au-hint", "#au-guide", "#au-peek", "#au-live", ".au-side"].every((q) => { const e = document.querySelector(q); if (!e || e.hidden) return true; const b = e.getBoundingClientRect(); return !b.width || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1; }) && a.bottom < innerHeight; })); await shot("karte");
  await p.click("#au-jump"); await p.waitForTimeout(100);
  r.check(`${tag}: an der Wand zwei Ecken mit Bild statt links und rechts`, (await p.locator("[data-corner] svg").count()) === 2 && await fits("[data-corner]"), (await p.locator("[data-corner]").allTextContents()).join("|")); await shot("ecken");
  await p.click('[data-corner="innen"]');
  // genau hier, ohne ein Stück zu ziehen, durch die neue Wand
  await p.click("#au-hole"); let s = await survey(), h0 = s.holes[0];
  r.check(`${tag}: Loch gleich nach der Ecke liegt in der neuen Wand`, h0 && Math.abs(h0.surf.n.x - 1) < 0.01 && at(h0.p, ...W(4120, 3800), h0.p.z), JSON.stringify(h0?.surf.n));
  await p.click("#au-extra"); await p.fill("#au-thick", "12"); await p.click("#au-next-room");
  // Raum 1: gerade vor derselben Wand
  E = [2000, 2500, 1500]; await look([4000, 2500, 0]); await main(); await look([4000, 3800, h0.p.z]); await main();
  await look([4000, 300, h0.p.z]); await shot("nebenraum"); await p.click("#au-jump"); await p.click('[data-corner="innen"]'); await look([1500, 300, h0.p.z]); await shot("nach-rechtsknick"); await main();
  s = await survey(); const end = s.runs.at(-1).legs;
  r.check(`${tag}: rechts weiter und Rechtsknick genau wie im Haus`, at(end.at(-2).to, ...W(4000, 300), h0.p.z) && at(end.at(-1).to, ...W(1500, 300), h0.p.z), JSON.stringify(end.map((l) => l.to)));
  // geradeaus durch die Wand am Ende: links weiter liegt die Außenwand von Raum 1 (x 0)
  await p.click("#au-hole"); await p.waitForTimeout(100); r.check(`${tag}: fragt mit Bildern, durch welche Wand`, (await p.locator("[data-way] svg").count()) === 2 && await fits("[data-way]"), (await p.locator("[data-way]").allTextContents()).join("|")); await shot("welche-wand");
  await p.click('[data-way="gerade"]'); s = await survey(); r.check(`${tag}: geradeaus durch die Querwand`, Math.abs(s.holes[1].surf.n.x - 1) < 0.01, JSON.stringify(s.holes[1].surf.n));
  await p.click("#au-extra"); await p.fill("#au-thick", "12"); await p.click("#au-next-room"); E = [-1500, 1500, 1500]; await look([1380, 1500, 0]); await main(); await look([1380, 300, h0.p.z]); await main();
  r.check(`${tag}: fragt, wie es hinter dem Loch weitergeht`, (await p.locator("[data-behind] svg").count()) === 2 && await fits("[data-behind]")); await shot("dahinter");
  await p.click('[data-behind="gerade"]'); await look([-500, 300, h0.p.z]); await main(); s = await survey();
  r.check(`${tag}: geradeaus an der Seitenwand weiter`, at(s.runs.at(-1).legs.at(-1).to, ...W(-500, 300), h0.p.z), JSON.stringify(s.runs.at(-1).legs.at(-1)));
  // Außenecke: man geht herum und zeigt sie noch einmal
  await look([-1000, 300, h0.p.z]); await p.click("#au-jump"); await p.click('[data-corner="aussen"]'); r.check(`${tag}: Außenecke sagt, dass man herumgehen muss`, (await p.isVisible("#au-corner-go")) && await fits("#au-corner-go")); await shot("aussenecke");
  await p.click("#au-corner-go"); E = [-3500, -800, 1500]; await look([-1000, -800, 0]); await main(); await look([-1000, 300, h0.p.z]); await main(); await look([-1000, -1200, h0.p.z]); await main(); s = await survey();
  r.check(`${tag}: hinter der Außenecke stimmt die Richtung`, at(s.runs.at(-1).legs.at(-1).to, ...W(-1000, -1200), h0.p.z), JSON.stringify(s.runs.at(-1).legs.at(-1)));
  await p.click("#au-done"); if (await p.isVisible("#au-along-ok")) await p.click("#au-along-ok"); await p.click("#au-end-3d"); await p.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy); r.check(`${tag}: 3D mit Wänden, auch an der Querwand`, (await p.evaluate(() => window.__plan.view3d.info().walls)) >= 5, String(await p.evaluate(() => window.__plan.view3d.info().walls))); await shot("3d");
  await p.click("#pl-3d-close").catch(() => {}); await shot("2d");
  await ctx.close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
