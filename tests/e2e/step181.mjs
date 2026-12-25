// Schritt 181: Hallenplan (60 × 30 m) – Tore, Fensterbänder und Bürotrakt erkennen, Regale und Maschinen weglassen;
// nur einen Bereich erkennen und zeigen, ganzen Plan zurückholen. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const file = (n) => new URL(`./assets/${n}`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ") + " " + (String(e.stack).match(/step181.mjs:\d+/)?.[0] ?? "")); process.exit(r.finish()); });
const errors = [];
async function open(opts) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(PAGE); await page.waitForFunction(() => window.__plan?.detect);
  await page.setInputFiles("#pl-file-bg", file("halle-stahl.png"));
  await page.waitForFunction(() => window.__plan.editor.page.background);
  // Maßstab: 68,5 m Bildbreite
  await page.evaluate(() => window.__plan.editor.commit("Maßstab", (p) => { const g = p.pages.find((q) => q.id === p.activePageId); g.calibration = { mmPerPx: 68500 / g.background.widthPx, method: "known-length", note: "" }; }));
  await page.waitForSelector("#pl-detect-part");
  return page;
}
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(1300); await p.screenshot({ path: `${SHOT}/${n}.png` }); } };
const sum = (p) => p.textContent("#pl-detect-sum");
const bg = (p) => p.evaluate(() => { const b = window.__plan.editor.page.background; return { id: b.assetId, w: b.widthPx, h: b.heightPx, x: b.x, y: b.y, orig: b.originalAssetId ?? null, mm: window.__plan.editor.page.calibration.mmPerPx }; });
const frame = (p) => p.evaluate(() => window.__plan.detect.area);
/** Bildschirmpunkt einer Stelle im Plan (mm) */
const at = (p, x, y) => p.evaluate(([x, y]) => { const s = window.__plan.canvas.viewport.toScreen({ x, y }), c = document.querySelector("svg.drawing-svg").getBoundingClientRect(); return [c.left + s.x, c.top + s.y]; }, [x, y]);
const near = (a, b, t) => Math.abs(a - b) <= t;

// ---------- PC ----------
const D = await open({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 });
await shot(D, "ha-1-frage");
await D.click("#pl-detect-yes");
await D.waitForSelector("#pl-detect-sum");
const all = await sum(D), n = all.match(/\d+/g).map(Number);
r.check("Ganze Halle: 10 bis 12 Wände statt Regale und Maschinen, Tore und Fensterbänder", n[0] >= 10 && n[0] <= 12 && n[1] >= 10 && n[1] <= 11 && n[2] === 6, all);
await shot(D, "ha-2-halle");
await D.click("#pl-detect-cancel");
await D.evaluate(() => window.__plan.detect.begin());
await D.click("#pl-detect-part");
r.check("Rahmen liegt über dem Plan, Größe steht im Fenster", /34,2|34,3/.test(await D.textContent("#pl-area-size")) && (await D.locator(".pl-area-grip").count()) === 4, await D.textContent("#pl-area-size"));
// Rahmen auf den Bürotrakt ziehen (Bild beginnt 4 m links und über der Halle): 0 … 15 m, 0 … 9 m
let a = await frame(D);
const drag = async (p, from, to) => { const A = await at(p, ...from), B = await at(p, ...to); await p.mouse.move(...A); await p.mouse.down(); await p.mouse.move((A[0] + B[0]) / 2, (A[1] + B[1]) / 2); await p.mouse.move(...B); await p.mouse.up(); };
await drag(D, [a.x0, a.y1], [3000, -3000]);
await drag(D, [a.x1, a.y0], [19500, -13500]);
a = await frame(D);
r.check("Ecken ziehen ändert den Rahmen", near(a.x0, 3000, 150) && near(a.y1, -3000, 150) && near(a.x1, 19500, 150) && near(a.y0, -13500, 150), JSON.stringify(a));
await drag(D, [11000, -8000], [12000, -8000]);
const b = await frame(D);
r.check("In der Mitte ziehen verschiebt ihn", near(b.x0 - a.x0, 1000, 150) && near(b.x1 - b.x0, a.x1 - a.x0, 5), JSON.stringify(b));
await drag(D, [12000, -8000], [11000, -8000]);
await shot(D, "ha-3-bereich");
const before = await bg(D);
await D.click("#pl-area-ok");
await D.waitForSelector("#pl-detect-sum");
const part = await sum(D), m = part.match(/\d+/g).map(Number);
r.check("Nur der Bürotrakt: Wände, Türen und 4 Fenster", m[0] >= 8 && m[0] <= 11 && m[1] >= 5 && m[2] === 4, part);
const inside = await D.evaluate((f) => window.__plan.detect.preview.walls.every((w) => w.points.every((q) => q.x > f.x0 - 50 && q.x < f.x1 + 50 && q.y > f.y0 - 50 && q.y < f.y1 + 50)), await D.evaluate(() => ({ x0: 3000, x1: 19700, y0: -13700, y1: -2900 })));
r.check("Wände liegen an der richtigen Stelle im Plan", inside);
await shot(D, "ha-4-bereich-erkannt");
await D.fill("#pl-detect-height", "3"); await D.press("#pl-detect-height", "Enter");
const cut = await bg(D);
r.check("Danach ist nur noch der Bereich zu sehen, Maßstab gleich", cut.id !== before.id && cut.orig === before.id && near(cut.w * cut.mm, 16500, 400) && near(cut.x, 3000, 200) && cut.mm === before.mm, JSON.stringify(cut));
await shot(D, "ha-5-fertig");
const saved = await D.evaluate(() => { const w = window.__plan.editor.page.elements.find((e) => e.type === "wall"); return JSON.stringify(w.points); });
await D.evaluate(() => window.__plan.detect.begin());
await D.click("#pl-detect-whole");
const back = await bg(D);
r.check("„Ganzen Plan wieder zeigen“: Bild, Lage und Zeichnung wie vorher", back.id === before.id && near(back.x, before.x ?? 0, 1) && near(back.y, before.y ?? 0, 1) && back.w === before.w && back.orig === null && saved === await D.evaluate(() => JSON.stringify(window.__plan.editor.page.elements.find((e) => e.type === "wall").points)), JSON.stringify(back));
await D.click("#pl-undo"); await D.click("#pl-undo");
r.check("Rückgängig: Wände weg und ganzer Plan da", (await bg(D)).id === before.id && !(await D.evaluate(() => window.__plan.editor.page.elements.length)));

// ---------- Handy ----------
const M = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 3 : 1 });
await M.tap("#pl-detect-part");
await M.waitForSelector(".pl-area-grip");
const f0 = await frame(M), cdp = await M.context().newCDPSession(M);
const swipe = async (from, to) => { const A = await at(M, ...from), B = await at(M, ...to), P = (q) => [{ x: q[0], y: q[1] }]; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: P(A) }); for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: P([A[0] + ((B[0] - A[0]) * i) / 6, A[1] + ((B[1] - A[1]) * i) / 6]) }); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
await swipe([f0.x0, f0.y1], [3000, -3000]);
await swipe([f0.x1, f0.y0], [19500, -13500]);
const f1 = await frame(M);
r.check("Handy: Rahmen mit dem Finger an den Ecken ziehen", near(f1.x0, 3000, 400) && near(f1.y0, -13500, 400), JSON.stringify(f1));
r.check("Handy: Knöpfe sind mindestens 44 px hoch", await M.evaluate(() => [...document.querySelectorAll("#pl-detect-pop button")].every((b) => b.offsetHeight >= 44)));
await shot(M, "ha-6-handy-bereich");
await M.waitForTimeout(400); // wie ein echter Finger: ein Tipp unmittelbar nach dem Wischen zählt für den Browser als Doppeltipp
await M.tap("#pl-area-ok");
await M.waitForSelector("#pl-detect-sum");
r.check("Handy: Bürotrakt erkannt", Number((await sum(M)).match(/\d+/)[0]) >= 8, await sum(M));
await shot(M, "ha-7-handy-erkannt");
await M.evaluate(() => { document.getElementById("pl-detect-height").value = "3"; }); await M.tap("#pl-detect-ok");
r.check("Handy: übernommen und zugeschnitten", !!(await bg(M)).orig);
await shot(M, "ha-8-handy-fertig");
r.check("keine Fehler in der Konsole", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
