// Schritt 138: Vier Bereiche im Leitungsplan (PC-Leiste, Handy-Knopf). Nur Klima offen, die anderen ausgegraut. Mit ALLE=1 (Build mit VITE_ALLE_BEREICHE=1) auch das Umschalten.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, ALLE = !!process.env.ALLE, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
async function open(name, w, h, mobile) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: SHOT ? 2 : 1 });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.editor); await p.waitForTimeout(400);
  await p.evaluate(() => {
    const { editor } = window.__plan, H = { start: null, end: null, vertical: null, reference: "" };
    const wall = (id, x, y, a, b) => ({ id, type: "wall", shape: "rect", points: [{ x, y }, { x: x + a, y }, { x: x + a, y: y + b }, { x, y: y + b }], height: null });
    const pipe = (id, kind, color, points) => ({ id, type: "pipe", points, kind, label: "", color, diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: H });
    const dev = (id, kind, label, color, x, y) => ({ id, type: "device", at: { x, y }, rotation: 0, kind, label, model: "", width: null, depth: null, mountHeight: null, mountReference: "", color, note: "" });
    const pts = (...a) => a.map(([x, y]) => ({ x, y }));
    editor.commit("Beispiel", (q) => q.pages[0].elements.push(wall("w1", 0, 0, 20000, 300), wall("w2", 0, 11700, 20000, 300), wall("w3", 0, 300, 300, 11400), wall("w4", 19700, 300, 300, 11400), wall("w5", 12000, 300, 200, 11400),
      pipe("p1", "kaelte-saug", "#1565c0", pts([21500, 3000], [18000, 3000], [18000, 9500], [14000, 9500])), pipe("p2", "heizung-vl", "#c62828", pts([1000, 1200], [11000, 1200], [11000, 6000])),
      { id: "k1", type: "duct", points: pts([1500, 6000], [6000, 6000], [6000, 9500], [11000, 9500]), medium: "zuluft", label: "", color: "#1e88e5", shape: "rect", width: 600, height: 300, diameter: null, basis: "inner", material: "", insulation: "", flow: "none", heights: H },
      dev("d1", "aussengeraet", "AG 1", "#37474f", 21500, 3000), dev("d2", "kassette", "KS 1", "#1565c0", 14000, 9500), dev("d3", "lueftungsgeraet", "LG 1", "#2e7d32", 1500, 6000)));
  });
  await p.evaluate(() => (document.getElementById("pl-fit") ?? document.querySelector('[id*="fit"]'))?.click()); await p.waitForTimeout(300); return p;
}
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOT}/138-${ALLE ? "alle-" : ""}${n}.png` }); } };
/** Drehrad über einem offenen Fenster: muss oben liegen und bedienbar sein */
async function wheel(p, name) {
  await p.evaluate(() => { const d = document.createElement("dialog"); d.id = "t-dlg"; d.innerHTML = '<select id="t-sel"><option>A</option><option>B</option></select>'; document.body.append(d); d.showModal(); });
  await p.tap("#t-sel"); await p.waitForSelector(".m-pk-ok"); await p.waitForTimeout(400);
  r.check(`${name}: Drehrad liegt über dem offenen Fenster`, await p.evaluate(() => { const b = document.querySelector(".m-pk-ok"), q = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); }));
  await p.tap(".m-pk-ok"); await p.waitForTimeout(400); r.check(`${name}: Fenster bleibt danach offen`, await p.evaluate(() => { const d = document.querySelector("#t-dlg"), o = d.open; d.remove(); return o; }));
}
const tools = (p) => p.evaluate(() => [...document.querySelectorAll(".bkb-bar [data-ptool]")].filter((b) => b.offsetParent).map((b) => b.dataset.ptool).join());
for (const [name, w, h] of [["pc", 1440, 860], ["pc-schmal", 1100, 720]]) {
  const p = await open(name, w, h, false);
  const a = await p.evaluate(() => [...document.querySelectorAll("#pl-areas .pl-area")].map((b) => { const q = b.getBoundingClientRect(); return { id: b.dataset.area, off: b.disabled, on: b.getAttribute("aria-pressed") === "true", ok: q.left >= 0 && q.right <= innerWidth && q.top >= 0 }; }));
  r.check(`${name}: vier Bereiche oben, Klima gewählt`, a.map((x) => x.id).join() === "klima,heizung,elektro,lueftung" && a.filter((x) => x.on).map((x) => x.id).join() === "klima" && a.every((x) => x.ok), JSON.stringify(a));
  const v = await p.evaluate(() => { const A = document.querySelector("#pl-areas").getBoundingClientRect(), B = document.querySelector(".view-bar-tabs").getBoundingClientRect(); return [A.right <= B.left + 1, B.right <= innerWidth + 1, (() => { const b = document.querySelector("#pl-areas"), w = document.documentElement.scrollWidth; b.style.display = "none"; const o = document.documentElement.scrollWidth; b.style.display = ""; return w <= o; })()]; });
  r.check(`${name}: nichts überlappt oder läuft hinaus`, v.every(Boolean), v.join()); await shot(p, name);
  if (!ALLE) {
    r.check(`${name}: die anderen drei sind gesperrt`, a.slice(1).every((x) => x.off)); r.check(`${name}: alle Klima-Werkzeuge da, Lüftung nicht`, (await tools(p)) === "select,pipe,cable,device,note,building,measure,calibrate", await tools(p));
    r.check(`${name}: nichts ist blass`, (await p.locator('#pl-canvas-host .pl-other').count()) === 0);
    await p.locator('.pl-area[data-area="lueftung"]').click({ force: true }); r.check(`${name}: gesperrter Bereich lässt sich nicht wählen`, (await p.evaluate(() => document.body.dataset.area)) === "klima");
  } else for (const [id, want] of [["klima", "select,pipe,cable,device,note,building,measure,calibrate"], ["heizung", "select,pipe,device,note,building,measure,calibrate"], ["elektro", "select,pipe,cable,device,note,building,measure,calibrate"], ["lueftung", "select,duct,fitting,device,note,building,measure,calibrate"]]) {
    await p.click(`.pl-area[data-area="${id}"]`); r.check(`${name}: ${id} zeigt nur seine Werkzeuge`, (await tools(p)) === want, await tools(p));
    r.check(`${name}: ${id}: andere Bereiche treten zurück`, (await p.locator('#pl-canvas-host .pl-other').count()) > 0); await shot(p, `${name}-${id}`);
  }
  await p.context().close();
}
for (const [name, w, h] of [["handy", 412, 860], ["handy-klein", 320, 568]]) {
  const p = await open(name, w, h, true); await p.waitForSelector("#pl-area-chip"); await shot(p, name);
  const c = await p.evaluate(() => { const q = document.querySelector("#pl-area-chip").getBoundingClientRect(), m = document.querySelector(".m-chips").getBoundingClientRect(); return [q.left >= 0, q.right <= m.left + 1, m.right <= innerWidth + 1, /Klima/.test(document.querySelector("#pl-area-chip").textContent)]; });
  r.check(`${name}: Bereich steht vor den Gruppen`, c.every(Boolean), c.join());
  await p.tap("#pl-area-chip"); r.check(`${name}: vier Kacheln`, (await p.locator(".pl-area-tile:visible").count()) === 4 && (ALLE || (await p.locator(".pl-area-tile:disabled em").count()) === 3)); await shot(p, `${name}-kacheln`);
  await p.tap('.pl-area-tile[data-area="klima"]'); r.check(`${name}: antippen schließt`, !(await p.isVisible("#pl-area-dlg"))); await wheel(p, name); await p.context().close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
