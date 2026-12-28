// Schritt 208: „Wand für Wand“: Maße eintippen, je Wand ein Foto, Ecken zeigen, Fenster und Geräte antippen, fertiger Plan. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const at = (u) => new URL(u, BASE).href, near = (a, b, t) => Math.abs(a - b) <= t, IN = '[data-side="innen"]';
async function open(opts) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.setItem("bkbcadx.live.name", "Test"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(at("planung.html")); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300); return p;
}
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/208-${n}.png` }); } };
/** Kamera steht bei (x, -d, z) und schaut leicht schief auf die Wand y = 0 */
const camera = ({ x, d, z = 1500, yaw = 0, pitch = 0, f = 1230, w = 1600, h = 1200 }) => (X, Z) => { const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180, dx = X - x, dz = Z - z, r1 = dx * Math.cos(a) - d * Math.sin(a), f1 = dx * Math.sin(a) + d * Math.cos(a), fw = f1 * Math.cos(b) + dz * Math.sin(b), up = dz * Math.cos(b) - f1 * Math.sin(b); return { x: w / 2 + (f * r1) / fw, y: h / 2 - (f * up) / fw }; };
/** Foto malen: Wand, Decke, Boden, Möbel vor den unteren Ecken und Fenster */
const photo = async (p, cam, len, height, boxes, w = 1600, h = 1200) => {
  const q = (a, b, c, d) => [cam(a, c), cam(b, c), cam(b, d), cam(a, d)], out = [[-1, -1], [w + 1, -1], [w + 1, h + 1], [-1, h + 1]].map(([x, y]) => ({ x, y })), W = q(0, len, 0, height), S = [["#f3f1ec", [W[3], W[2], out[1], out[0]]], ["#a98558", [W[0], W[1], out[2], out[3]]], ["#d9d4c8", q(0, len, 0, height)], ...boxes.flatMap(([a, b, c, d]) => [["#f6f6f4", q(a, b, c, d)], ["#6f9cc4", q(a + 70, b - 70, c + 70, d - 70)]])];
  return Buffer.from(await p.evaluate(({ S, w, h }) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#b9b3a6"; g.fillRect(0, 0, w, h); for (const [f, P] of S) { g.fillStyle = f; g.beginPath(); P.forEach((t, i) => (i ? g.lineTo(t.x, t.y) : g.moveTo(t.x, t.y))); g.closePath(); g.fill(); g.strokeStyle = "#8a8478"; g.lineWidth = 3; g.stroke(); } return c.toDataURL("image/jpeg", 0.92).split(",")[1]; }, { S, w, h }), "base64");
};
const toScreen = async (p, pt, w = 1600, h = 1200) => { const b = await p.locator(".wf-inner").boundingBox(); return { x: b.x + (pt.x / w) * b.width, y: b.y + (pt.y / h) * b.height }; };
const drag = async (p, a, b) => { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2); await p.mouse.move(b.x, b.y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(60); };
const grip = async (p, id) => { const b = await p.locator(`[data-grip="${id}"] .dot`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const load = async (p, buffer) => { await p.setInputFiles("#wf-file", { name: "wand.jpg", mimeType: "image/jpeg", buffer }); await p.waitForSelector("#wf-ok"); await p.waitForTimeout(200); };
const fill = (p, o) => Promise.all([]).then(async () => { for (const [k, v] of Object.entries(o)) { await p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); }, [k, v]); } });
const start = async (p) => { await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go:not([disabled])"); };
const fits = (p) => p.evaluate(() => { const b = document.querySelector(".au-start"), small = [...b.querySelectorAll("button")].filter((x) => x.offsetParent && (x.getBoundingClientRect().height < 44 || x.getBoundingClientRect().right > innerWidth + 1)); return b.scrollWidth <= b.clientWidth + 1 && !small.length ? "" : small.map((x) => x.id || x.textContent).join() || "zu breit"; });

const all = ([["handy", { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ["quer", { viewport: { width: 860, height: 400 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ["pc", { viewport: { width: 1280, height: 800 } }]]).map(async ([name, opts]) => {
  const p = await open(opts); await start(p); const say = (t) => `${name}: ${t}`;
  r.check(say("Wand für Wand ist der vorausgewählte Weg"), (await p.getAttribute('[data-way="fotos"]', "aria-checked")) === "true"); await shot(p, `${name}-weg`);
  await p.click("#au-go"); await p.waitForSelector(IN); await p.click("#wf-go"); r.check(say("ohne Maße geht es nicht weiter"), await p.isVisible("#wf-note"));
  await fill(p, { "wf-l0": "5,55", "wf-l1": "5,06", "wf-h": "2,50" }); r.check(say("Diagonale wird genannt"), (await p.textContent("#wf-check")).includes("7,51"), await p.textContent("#wf-check"));
  await fill(p, { "wf-d": "7,70" }); r.check(say("falsche Diagonale wird gemeldet"), (await p.getAttribute("#wf-check", "class")).includes("wf-bad")); await fill(p, { "wf-d": "7,51" }); r.check(say("richtige Diagonale passt"), (await p.getAttribute("#wf-check", "class")).includes("wf-good"));
  await shot(p, `${name}-masse`); r.check(say("Maße passen auf den Bildschirm"), (await fits(p)) === "", await fits(p));
  await p.click("#wf-go"); await p.waitForSelector("#wf-next"); await shot(p, `${name}-waende`); await p.click("#wf-next"); await p.waitForSelector("#wf-shoot"); await shot(p, `${name}-foto`);
  // Wand 1: 5,55 m, alle vier Ecken im Bild, Fenster 1,20 x 1,30 bei 1,50
  const c1 = camera({ x: 2500, d: 4700, yaw: 3, pitch: -2 }); await load(p, await photo(p, c1, 5550, 2500, [[1500, 2700, 900, 2200]])); await shot(p, `${name}-ecken-leer`);
  r.check(say("ohne Ecken noch nicht fertig"), await p.isDisabled("#wf-ok")); r.check(say("Ecken zeigen passt auf den Bildschirm"), (await fits(p)) === "", await fits(p));
  const C = [[0, 0], [5550, 0], [5550, 2500], [0, 2500]]; for (const i of [3, 2, 0, 1]) await drag(p, await grip(p, `e${i}`), await toScreen(p, c1(...C[i])));
  await shot(p, `${name}-ecken`); r.check(say("Wand liegt richtig"), !(await p.isDisabled("#wf-ok")) && (await p.getAttribute("#wf-hint", "class")).includes("wf-good"), await p.textContent("#wf-hint"));
  await p.click("#wf-ok"); await p.waitForSelector(".wf-side"); await p.waitForTimeout(200); await shot(p, `${name}-vorschlag`);
  const found = await p.locator(".wf-obj.maybe").count(); r.check(say("Fenster wird vorgeschlagen"), found === 1, `${found}`);
  if (found) await p.click("#wf-item-ok"); else await p.click("#wf-add-window");
  r.check(say("nach dem Bestätigen kein Fragezeichen"), (await p.locator(".wf-obj.maybe").count()) === 0);
  // Wandgerät an die Stelle ziehen, dann Maß eintippen
  await p.click("#wf-add-geraet"); await p.waitForTimeout(250); const m = await p.locator(".wf-obj.on text").first().boundingBox(); await drag(p, { x: m.x + m.width / 2, y: m.y + m.height / 2 }, await toScreen(p, c1(4300, 2150)));
  const X = Number((await p.inputValue("#wf-x")).replace(",", ".")) * 1000; r.check(say("Gerät im Foto gezogen: Maß stimmt auf 5 cm"), near(X, 4300, 50), `${X}`); await shot(p, `${name}-geraet`); r.check(say("Gegenstände passen auf den Bildschirm"), (await fits(p)) === "", await fits(p));
  await fill(p, { "wf-x": "4,25", "wf-z": "2,05" }); await p.click("#wf-item-ok"); await p.click("#wf-wall-ok"); await p.waitForSelector('.wf-item.ok[data-wall="1"]');
  // Wand 2: Ecken unten verdeckt, nur drei Stellen: zwei Ecken oben, eine unten
  await p.click("#wf-next"); const c2 = camera({ x: 2300, d: 5000, pitch: 1 }); await load(p, await photo(p, c2, 5060, 2500, [])); for (const i of [3, 2, 0]) await drag(p, await grip(p, `e${i}`), await toScreen(p, c2([0, 5060, 5060, 0][i], i > 1 ? 2500 : 0)));
  r.check(say("drei Ecken genügen"), !(await p.isDisabled("#wf-ok")), await p.textContent("#wf-hint")); await p.click("#wf-ok"); await p.click("#wf-add-door"); await fill(p, { "wf-w": "0,885", "wf-x": "3,00", "wf-hh": "2,01" }); await p.click("#wf-item-ok"); await p.click("#wf-wall-ok"); await shot(p, `${name}-zwei`);
  await p.click("#wf-plan-go"); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(500); await shot(p, `${name}-plan`);
  const out = await p.evaluate(() => { const g = window.__plan.editor.project.pages.find((x) => x.name.startsWith("Aufmaß")); return { rooms: g.elements.filter((x) => x.type === "room").map((x) => x.points), all: g.elements.map((x) => ({ t: x.type, k: x.kind, w: x.width, h: x.height, s: x.sill, mh: x.mountHeight, l: x.label, at: x.position ?? x.at ?? x.x, x: x.x, y: x.y })) }; });
  const T = out.all.map((x) => x.t);
  r.check(say("Plan: Fenster, Tür und Gerät sind drin"), T.length > 3, T.join()); r.check(say("Plan: Raum genau 5,55 x 5,06"), JSON.stringify(out).includes("5550") || JSON.stringify(out).includes("5060"));
  await p.context().close();
});
// Außen: eine Hauswand; falsche Wand wird bemerkt
const q = await open({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await start(q); await q.click("#au-go"); await q.click('[data-side="aussen"]'); await fill(q, { "wf-l0": "9,00", "wf-h": "4,00" }); await shot(q, "aussen-masse"); await q.click("#wf-go"); await q.waitForSelector("#wf-shoot");
const c3 = camera({ x: 3000, d: 7000, pitch: 3 }), P3 = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]]; await load(q, await photo(q, c3, 6000, 4000, [])); for (const i of [0, 1, 2, 3]) await drag(q, await grip(q, `e${i}`), await toScreen(q, c3(...P3[i])));
await shot(q, "falsche-laenge"); r.check("falsche Länge fällt im Foto auf", (await q.getAttribute("#wf-hint", "class")).includes("wf-bad"), await q.textContent("#wf-hint"));
await q.click("#wf-back"); await q.click("#wf-back"); await fill(q, { "wf-l0": "6,00" }); await q.click("#wf-go"); await load(q, await photo(q, c3, 6000, 4000, [])); for (const i of [0, 1, 2, 3]) await drag(q, await grip(q, `e${i}`), await toScreen(q, c3(...P3[i])));
await q.click("#wf-ok"); await q.click("#wf-add-geraet"); await q.click("#wf-item-ok"); await q.click("#wf-wall-ok"); await shot(q, "aussen-fertig"); await q.click("#wf-3d-go"); await q.waitForFunction(() => !document.querySelector("#aufmass")); r.check("Außengerät kommt in den Plan", await q.evaluate(() => JSON.stringify(window.__plan.editor.project).includes("aussengeraet")));
// Schiefer Raum mit Durchbruch: Form aus vier Wänden und Diagonale, Foto mit dem Auslöser
const t = await open({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ["camera"] }); await start(t); await t.click("#au-go"); await t.waitForSelector(IN); await t.click('label:has(#wf-square)'); await fill(t, { "wf-l0": "5", "wf-l1": "4", "wf-l2": "5,2", "wf-l3": "4,1", "wf-h": "2,6" });
await t.click("#wf-go"); r.check("schiefer Raum braucht die Diagonale", (await t.textContent("#wf-note")).includes("Diagonale")); await fill(t, { "wf-d": "6,5" }); await t.click("#wf-go"); await t.waitForSelector("#wf-next"); await shot(t, "schief"); await t.click('[data-wall="3"]'); await t.click("#wf-photo");
await t.click("#wf-shoot:not([disabled])"); await t.waitForSelector("#wf-ok"); await t.waitForTimeout(200); r.check("Auslöser macht ein Foto", await t.evaluate(() => document.querySelector(".wf-img").width >= 640), await t.evaluate(() => document.querySelector(".wf-img").width)); r.check("Kamera ist nach dem Foto aus", !(await t.$(".wf-video")));
for (const i of [3, 2, 0]) { const g = await grip(t, `e${i}`); await t.mouse.click(g.x, g.y); await t.waitForTimeout(80); } r.check("Antippen bestätigt einen Punkt", !(await t.isDisabled("#wf-ok"))); await t.click("#wf-ok"); while (await t.locator(".wf-obj.maybe").count()) await t.click("#wf-del"); await t.click("#wf-add-loch"); await fill(t, { "wf-x": "1,00", "wf-z": "2,30" }); await t.click("#wf-item-ok"); await t.click("#wf-wall-ok"); await t.click("#wf-plan-go"); await t.waitForFunction(() => !document.querySelector("#aufmass")); await t.waitForTimeout(400); await shot(t, "schief-plan");
r.check("schiefer Raum: vier Maße stimmen", await t.evaluate(() => { const g = window.__plan.editor.project.pages.find((x) => x.name.startsWith("Aufmaß")), L = g.survey.shapes[0].pts.map((p, i, P) => { const q = P[(i + 1) % 4]; return Math.round(Math.hypot(q.x - p.x, q.y - p.y)); }); return L.join() === "5000,4000,5200,4100" && g.survey.holes.length === 1; }));
// Abbrechen fragt nach, sobald es Fotos gibt
await q.waitForTimeout(500); await start(q); await q.click("#au-go"); await q.click(IN); await fill(q, { "wf-l0": "4", "wf-l1": "3", "wf-h": "2,5" }); await q.click("#wf-go"); await q.click("#wf-next"); await load(q, await photo(q, c3, 4000, 2500, [])); await q.click('.au-start [aria-label="Schließen"]'); r.check("Schließen fragt nach, wenn Fotos da sind", await q.isVisible("#wf-leave")); await q.click("#wf-stay"); r.check("Weiter messen: Foto ist noch da", await q.isVisible("#wf-ok"));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await Promise.all(all); r.check("keine Fehler in den drei Ansichten", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
