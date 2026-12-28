// Schritt 216: Ecken aus dem Plan mit dem Finger in die echten Ecken ziehen: Der Standort richtet sich aus, die Maße vom Raum bleiben. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => (SHOT ? p.screenshot({ path: `${SHOT}/216-${n}.png` }) : null), phase = () => p.evaluate(() => window.__aufmass.phase);
await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300);
await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
await p.click('[data-trade="klima"]'); await p.click("#au-go:not([disabled])"); await p.waitForSelector("#wf-l0");
for (const [k, v] of [["wf-l0", "5,55"], ["wf-l1", "5,06"], ["wf-h", "2,50"]]) await p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("change")); }, [k, v]);
await p.click("#wf-go"); await p.click("#wf-plan-go"); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(500);
r.check("nach dem Aufmaß: „Weiter messen“", /Weiter messen/.test(await p.textContent("#pl-survey-more")));
await p.click("#pl-survey-more"); await p.waitForTimeout(500); await shot("start"); await p.click((await p.$("#au-onward")) ? "#au-onward" : "#au-go"); await p.waitForTimeout(500);
const lines = () => p.evaluate(() => [...document.querySelectorAll(".au-root *")].filter((e) => !e.children.length && /Wand \d · /.test(e.textContent) && e.offsetParent && getComputedStyle(e).visibility !== "hidden").length);
await shot("ohne-ecken"); r.check("vor dem Zeigen der Ecken liegt nichts falsch im Bild", (await lines()) === 0, await p.evaluate(() => [...document.querySelectorAll(".au-root *")].filter((e) => !e.children.length && /Wand \d · /.test(e.textContent) && e.offsetParent).map((e) => e.outerHTML + e.parentElement.className).join()));
// Der Mensch steht irgendwo und das Handy kennt seine Richtung nicht: 40 Grad gegen den Plan gedreht
if (await p.isVisible("#au-pick-ok")) {
  const q = await p.evaluate(([x, y]) => { const m = document.querySelector("#au-pick-map svg").getScreenCTM(), d = new DOMPoint(x, -y).matrixTransform(m); return { x: d.x, y: d.y }; }, [2700, 2500]);
  await p.touchscreen.tap(q.x, q.y); await p.waitForTimeout(200); await shot("karte"); await p.click("#au-pick-ok");
} await p.waitForTimeout(300); 
const T = [2300, 2160], A = (40 * Math.PI) / 180, EYE = 1450, world = ([x, y, z]) => { const a = x - T[0], b = y - T[1]; return [a * Math.cos(A) - b * Math.sin(A), a * Math.sin(A) + b * Math.cos(A), z]; };
const look = async (q) => { await p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }, [[0, 0, EYE], q]); await p.waitForTimeout(100); };
const cdp = await ctx.newCDPSession(p), dots = () => p.evaluate(() => window.__aufmass.dots), frame = () => p.evaluate(() => window.__aufmass.frame), text = () => p.textContent("#au-hint");
const drag = async (a, b) => { const t = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] }); await t("touchStart", a); for (let i = 1; i <= 12; i++) await t("touchMove", [a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12]); await t("touchEnd"); await p.waitForTimeout(150); };
/** Handy auf die echte Ecke richten, ihren gelben Punkt suchen und in die Mitte ziehen; liegt er außerhalb, erst dorthin schauen, wo er zu sehen ist */
const mid = await p.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
const pull = async (c, name) => {
  const w = world(c); for (const off of [0, 12, -12, 22, -22]) {
    const k = off * Math.PI / 180, v = [w[0] * Math.cos(k) - w[1] * Math.sin(k), w[0] * Math.sin(k) + w[1] * Math.cos(k), w[2]]; await look(v);
    const d = (await dots()).find((q) => Math.hypot(q.p.x - c[0], q.p.y - c[1], q.p.z - c[2]) < 5 && q.x > 20 && q.x < mid.x * 2 - 100 && q.y > 90 && q.y < mid.y * 2 - 190); if (!d) continue;
    const to = await p.evaluate(([w]) => { const s = window.__sim.camera(), v = s.position.clone().set(w[0] / 1000, w[2] / 1000 + s.position.y - 1.45, -w[1] / 1000).project(s); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [w]);
    if (name) await shot(name); await drag([d.x + 6, d.y + 6], [to[0] + 6, to[1] + 6]); return true;
  } return false;
};
const off = async () => { const f = await frame(); return `${Math.round(Math.hypot(f.t.x - T[0], f.t.y - T[1]))} mm ${(f.yaw).toFixed(1)}°`; }, room = () => p.evaluate(() => JSON.stringify(window.__plan.editor.project.pages.at(-1).walls ?? window.__plan.editor.project.pages.at(-1).items)), size0 = await room();
await look(world([0, 0, 0])); await p.click("#au-pins"); await p.waitForTimeout(200); await shot("los");
r.check("„Ecken ziehen“: Punkte sind da, „Passt so“ wartet auf die erste Ecke", (await phase()) === "align" && (await dots()).length > 0 && await p.isDisabled("#au-main"), await text());
const order = [[0, 0, 0], [5550, 0, 0], [5550, 5060, 0], [0, 5060, 0]];
r.check("erste Ecke gezogen", await pull(order[0], "vorher")); await shot("eine"); r.check("eine Ecke: Richtung stimmt schon", /zweite Ecke/.test(await text()), await off());
r.check("zweite Ecke gezogen", await pull(order[1]) || await pull(order[3])); await shot("zwei"); console.log(await off(), await text());
r.check("zwei Ecken: Standort auf 3 cm", parseInt(await off()) < 30, await off());
for (const c of order) { await look(world(c)); const d = (await dots()).filter((q) => Math.hypot(q.p.x - c[0], q.p.y - c[1]) < 5).map((q) => Math.hypot(q.x - mid.x, q.y - mid.y)); r.check(`Ecke ${c.slice(0, 2).join("/")} liegt richtig`, d.length > 0 && d[0] < 8, String(d)); }
r.check("Maße vom Raum unverändert", (await room()) === size0);
// Rückgängig nimmt den letzten Zug zurück, danach oben an der Decke weiter
const ok = await off(); await p.click("#au-undo"); await p.waitForTimeout(150); r.check("Rückgängig: letzter Zug zurück", (await off()) !== ok, await off());
await p.click("#au-up"); r.check("oben: dritte Ecke an der Decke gezogen", await pull([5550, 5060, 2500], "oben") || await pull([5550, 0, 2500])); r.check("oben gezogen: Standort auf 5 cm", parseInt(await off()) < 50, await off());
await p.click("#au-main"); await p.waitForTimeout(300); r.check("„Passt so“: weiter mit der Leitung", await p.isVisible("#au-first-line"), await phase()); await shot("weiter");
await p.click("#au-first-line"); await p.waitForTimeout(200); await look(world([5550, 0, 300])); await shot("leitung");
// Beim Arbeiten verrutscht: ein kleiner gelber Punkt lässt sich sofort greifen
const f0 = await frame(); { const d = (await dots()).find((q) => q.x > 40 && q.x < 330 && q.y > 100 && q.y < 640); r.check("beim Messen: kleine Punkte zum Greifen", !!d); if (d) { await drag([d.x, d.y], [d.x + 40, d.y]); r.check("gezogen: Ausrichten ist an, danach geht es weiter", (await phase()) === "align" && Math.abs((await frame()).yaw - f0.yaw) > 1, `${await phase()} ${await off()}`); await p.click("#au-undo"); await p.waitForTimeout(100); r.check("zurückgenommen", Math.abs((await frame()).yaw - f0.yaw) < 0.01); await shot("ausrichten"); await p.evaluate(() => {}); } }
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
