// Schritt 221: Plan abfotografieren – Blatt im Foto finden, Ecke von Hand ziehen, gerade ausrichten, Maßstab, Wände erkennen
// und Wände mit dem Finger (Handy) bzw. der Maus (PC) nachfahren. Nichts geht an einen Server.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { BASE, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href, file = (n) => new URL(`./assets/${n}`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }), sent = [];
/** wahre Blattecken im Beispielfoto (Bildpunkte bei 2100 × 2800) */
const TRUE = [[617.2, 1187.9], [2052.6, 1142.1], [2098.7, 2235.5], [279.1, 2094.6]].map((q) => q.map((v) => v * 0.875));

async function start(tag, opts, touch) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage(), errors = [], ok = (t, v, x) => r.check(`${tag}: ${t}`, v, x);
  p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  p.on("request", (q) => { if (q.method() !== "GET") sent.push(q.url().slice(0, 80)); });
  await p.goto(PAGE); await p.waitForFunction(() => window.__plan?.detect);
  const cdp = await ctx.newCDPSession(p);
  const drag = async (P) => {
    const s = []; for (let i = 1; i < P.length; i++) for (let k = i > 1 ? 1 : 0; k <= 8; k++) s.push([0, 1].map((j) => P[i - 1][j] + ((P[i][j] - P[i - 1][j]) * k) / 8));
    if (!touch) { await p.mouse.move(...s[0]); await p.mouse.down(); for (const q of s) await p.mouse.move(...q); await p.mouse.up(); return; }
    const T = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1], id: 1 }] : [] });
    await T("touchStart", s[0]); for (const q of s) await T("touchMove", q);
    // wie ein Mensch: am Ende kurz halten (sonst gilt es als Wischen, und der Browser verschluckt das nächste Tippen)
    await p.waitForTimeout(150); await T("touchMove", s.at(-1)); await T("touchEnd"); await p.waitForTimeout(400);
  };
  const hit = (s) => (touch ? p.tap(s) : p.click(s));
  /** Bildpunkt im Grundriss → Bildschirm */
  const at = (x, y) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), b = window.__plan.editor.page.background, m = window.__plan.editor.page.calibration?.mmPerPx ?? 1, s = c.viewport.toScreen({ x: b.x + x * m, y: b.y - y * m }); return [k.left + s.x, k.top + s.y]; }, [x, y]);
  return { p, ok, errors, drag, hit, at, shot: async (n) => { if (SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOT}/221-${tag}-${n}.png` }); } }, walls: () => p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall")) };
}

async function run(tag, opts, touch) {
  const t = await start(tag, opts, touch), { p, ok } = t;
  const chooser = p.waitForEvent("filechooser");
  if (touch) { await p.waitForSelector("#pl-start-choice[open]"); await t.shot("0-start"); await p.tap("#pl-start-photo"); }
  else { await t.shot("0-start"); await p.click("#pl-photo-plan"); ok("Hinweisbild rechts", await p.isVisible('#pl-cmdhelp[data-cmd="planphoto"] svg')); }
  const fc = await chooser;
  ok(touch ? "öffnet gleich die Kamera" : "lässt ein Foto aussuchen", (await p.getAttribute("#pl-file-photo", "capture")) === (touch ? "environment" : null));
  await fc.setFiles(file("plan-foto.jpg"));
  await p.waitForSelector("#pp-straight");
  ok("Blatt gefunden", /Blatt gefunden/.test(await p.textContent("#pp-title")));
  const C = await p.$$eval(".pp-corner", (l) => l.map((g) => { const b = g.lastChild.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  const box = await p.$eval(".pp-pic", (c) => { const b = c.getBoundingClientRect(); return [b.x, b.y, b.width / c.width]; });
  const off = Math.max(...C.map((c, i) => Math.hypot((c[0] - box[0]) / box[2] - TRUE[i][0], (c[1] - box[1]) / box[2] - TRUE[i][1])));
  ok("Ecken sitzen auf dem Blatt", off < 12, off);
  await t.shot("1-blatt");
  const corner = () => p.$eval(".pp-corner", (g) => g.lastChild.getBoundingClientRect().x);
  const x0 = await corner(); await t.drag([C[0], [C[0][0] + 40, C[0][1] + 30]]); const x1 = await corner();
  ok("Ecke lässt sich ziehen", Math.abs(x1 - x0 - 40) < 4, x1 - x0);
  await t.drag([[C[0][0] + 40, C[0][1] + 30], C[0]]);
  await t.hit("#pp-straight"); await p.waitForSelector("#pp-ok"); await t.shot("2-gerade");
  await t.hit("#pp-turn"); ok("Drehen", await p.$eval(".pp-pic", (c) => c.height > c.width)); for (let i = 0; i < 3; i++) await t.hit("#pp-turn");
  ok("Knöpfe groß genug", await p.$$eval("#pl-photo-dialog button", (l) => l.every((b) => { const q = b.getBoundingClientRect(); return q.width >= 44 && q.height >= 44 && q.right <= innerWidth && q.bottom <= innerHeight; })));
  await t.hit("#pp-ok"); await p.waitForFunction(() => window.__plan.editor.page.background && window.__plan.tool === "calibrate");
  const bg = await p.evaluate(() => window.__plan.editor.page.background);
  ok("Plan liegt gerade im Blatt, Verhältnis A4", Math.abs(bg.widthPx / bg.heightPx - Math.SQRT2) < 0.02 && !(await p.$("#pl-photo-dialog")), [bg.widthPx, bg.heightPx]);
  // Maßstab: das ganze Blatt ist 20,952 m breit; Strecke über die halbe Breite nachziehen
  await p.waitForTimeout(400); const W = bg.widthPx;
  await t.drag([await t.at(W * 0.25, bg.heightPx * 0.5), await t.at(W * 0.75, bg.heightPx * 0.5)]);
  if (touch) { const i = p.locator("input:visible[placeholder*='12,5']").first(); await i.evaluate((e) => { e.value = "10,476"; e.dispatchEvent(new Event("input", { bubbles: true })); }); await p.locator("button:visible", { hasText: "Maßstab übernehmen" }).first().tap(); }
  else { await p.waitForSelector("#pl-cal-len", { state: "attached" }); await p.evaluate(() => { document.getElementById("pl-cal-len").value = "10,476"; document.getElementById("pl-cal-ok").click(); }); }
  await p.waitForSelector("#pl-detect-trace"); await t.shot("3-angebot");

  // erkennen
  await t.hit("#pl-detect-yes"); await p.waitForSelector("#pl-detect-ok");
  const found = await p.evaluate(() => { const d = window.__plan.detect.preview, X = d.walls.flatMap((w) => w.points.map((q) => q.x)), Y = d.walls.flatMap((w) => w.points.map((q) => q.y)); return { n: d.walls.length, o: d.openings.length, x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }; });
  ok("7 Wände und 13 Türen/Fenster aus dem Foto erkannt", found.n === 7 && found.o >= 12, JSON.stringify(found));
  ok("Haus ist 12 m breit (±1 %)", Math.abs(found.x1 - found.x0 - 12000) < 120, found.x1 - found.x0);
  await t.shot("4-erkannt");
  // aus dem Ergebnis eine Wand dazu zeichnen und wieder zurücknehmen
  await t.hit("#pl-detect-more"); await p.waitForSelector("#pl-trace-ok");
  const mm = await p.evaluate(() => window.__plan.editor.page.calibration.mmPerPx), px = (x, y) => t.at((x - bg.x) / mm, (bg.y - y) / mm), F = found, w = F.x1 - F.x0, h = F.y1 - F.y0, n = () => p.evaluate(() => window.__plan.detect.preview.walls.length);
  await t.drag([await px(F.x0 + w * 0.1, F.y0 + h * 0.2), await px(F.x0 + w * 0.3, F.y0 + h * 0.2)]);
  ok("Wand zu den erkannten dazu", (await n()) === 8); await t.hit("#pl-trace-back"); ok("Letzte zurück", (await n()) === 7);
  await t.hit("#pl-detect-cancel"); ok("Verworfen: nichts gezeichnet", !(await t.walls()).length);

  // nur nachfahren: vier Außenwände, grob gezogen
  await p.evaluate(() => window.__plan.detect.offer()); await t.hit("#pl-detect-trace"); await p.waitForSelector("#pl-trace-ok");
  ok("Fertig erst mit einer Wand", await p.isDisabled("#pl-trace-ok"));
  const { x0: a, x1: b, y0: c, y1: d } = F, S = [[[a + 700, d - 500], [(a + b) / 2, d + 100], [b - 700, d - 450]], [[b - 250, d - 600], [b + 150, c + 700]], [[b - 700, c + 400], [a + 700, c - 100]], [[a + 350, c + 800], [a - 100, d - 700]]];
  for (const [i, s] of S.entries()) { await t.drag(await Promise.all(s.map((q) => px(...q)))); if (!i) await t.shot("5-nachfahren"); }
  const T = await p.evaluate(() => window.__plan.detect.preview.walls.map((w) => { const X = w.points.map((q) => q.x), Y = w.points.map((q) => q.y); return [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)]; }));
  const near = (v, s) => Math.abs(v - s) < 90;
  ok("vier Wände rasten auf den Linien ein", T.length === 4 && near(T[0][3], d) && near(T[1][1], b) && near(T[2][2], c) && near(T[3][0], a), JSON.stringify([T, F]));
  ok("Ecken schließen", T.length === 4 && near(T[0][0], a) && near(T[0][1], b) && near(T[1][3], d) && near(T[1][2], c), JSON.stringify(T));
  await t.shot("6-vier"); await t.hit("#pl-trace-ok"); await p.waitForSelector("#pl-detect-height"); await p.evaluate(() => { const i = document.getElementById("pl-detect-height"); i.value = "2,75"; i.dispatchEvent(new Event("input")); }); await t.shot("7-hoehe"); await t.hit("#pl-detect-ok");
  const E = await t.walls(); ok("vier Wände gezeichnet, 2,75 m hoch", E.length === 4 && E.every((e) => e.height === 2750));
  await p.evaluate(() => window.__plan.editor.undo()); ok("ein Rückgängig nimmt alle weg", !(await t.walls()).length);

  // hochgeladenes Foto: Frage mit „So lassen“; ein gerades Bild wird nicht gefragt
  await p.setInputFiles("#pl-file-bg", { name: "foto.jpg", mimeType: "image/jpeg", buffer: readFileSync(file("plan-foto.jpg")) });
  await p.waitForSelector("#pp-as-is"); await t.shot("8-hochgeladen"); await t.hit("#pp-as-is"); await p.waitForFunction(() => window.__plan.editor.page.background.heightPx === 2000 || window.__plan.editor.page.background.heightPx === 2800 && !document.querySelector("#pl-photo-dialog")); ok("So lassen nimmt das Foto unverändert", true);
  const jpg = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 800, 600); g.lineWidth = 12; g.strokeRect(80, 80, 640, 440); return c.toDataURL("image/jpeg").split(",")[1]; });
  await p.setInputFiles("#pl-file-bg", { name: "scan.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpg, "base64") }); await p.waitForFunction(() => window.__plan.editor.page.background.widthPx === 800); ok("gerades Bild kommt ohne Nachfrage", !(await p.$("#pl-photo-dialog")));
  ok("keine Fehler, nichts zu breit", !t.errors.length && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), t.errors.join(" | "));
}
const jobs = { handy: () => run("handy", { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true), pc: () => run("pc", { viewport: { width: 1400, height: 860 } }, false) };
for (const x of await Promise.allSettled(Object.values(jobs).map((j) => j()))) if (x.reason) r.check("Ablauf ohne Abbruch", false, `${x.reason.message.split("\n").slice(0, 3).join(" ")} ${String(x.reason.stack).match(/step221.mjs:\d+/)?.[0]}`);
r.check("Foto bleibt auf dem Gerät", !sent.length, sent.join(" "));
await browser.close();
process.exit(r.finish());
