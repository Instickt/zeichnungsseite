// Schritt 225: Haus aufzeichnen ohne Grundriss – grob ziehen, Breite und Wandstärke, Türen und Fenster in die Wand ziehen.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
async function run(tag, opts, touch) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage(), errors = [], ok = (t, v, x) => r.check(`${tag}: ${t}`, v, typeof x === "string" || x === undefined ? x : JSON.stringify(x));
  p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(PAGE); await p.waitForFunction(() => window.__plan?.sketch);
  const cdp = await ctx.newCDPSession(p), hit = (s) => (touch ? p.tap(s) : p.click(s)), shot = async (n) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/225-${tag}-${n}.png` }); } };
  const T = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1], id: 1 }] : [] });
  const trace = async (P, mid) => {
    const s = [P[0]]; for (let i = 1; i < P.length; i++) for (let k = 1; k <= 10; k++) s.push([0, 1].map((j) => P[i - 1][j] + ((P[i][j] - P[i - 1][j]) * k) / 10 + (k < 10 ? Math.sin(k * 2 + i) * 2.5 : 0)));
    if (touch) { await T("touchStart", s[0]); for (const q of s) await T("touchMove", q); } else { await p.mouse.move(...s[0]); await p.mouse.down(); for (const q of s) await p.mouse.move(...q); }
    if (mid) await mid();
    if (touch) { await T("touchEnd"); await p.waitForTimeout(350); } else await p.mouse.up();
  };
  const at = (x, y) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), s = c.viewport.toScreen({ x, y }); return [k.left + s.x, k.top + s.y]; }, [x, y]);
  const els = (t) => p.evaluate((t) => JSON.parse(JSON.stringify(window.__plan.editor.page.elements.filter((e) => e.type === t))), t), S = () => p.evaluate(() => window.__plan.sketch.state), text = () => p.textContent("#pl-sketch-pop");
  const box = await p.evaluate(() => { const k = window.__plan.canvas.svg.getBoundingClientRect(); return [k.left, k.top, k.width, k.height]; }), at2 = (fx, fy) => [box[0] + box[2] * fx, box[1] + box[3] * fy];
  // Start: am Handy über die Startauswahl, am PC über Gebäudeelemente
  if (touch) { await p.waitForSelector("#pl-start-sketch"); await shot("0-start"); await hit("#pl-start-sketch"); } else { await hit("#pl-building"); await hit("#pl-bld-sketch"); }
  await p.waitForSelector("#pl-sketch-pop"); ok("eigenes Hinweisbild", (await p.getAttribute("#pl-cmdhelp", "data-cmd")) === "sketch"); if (touch) ok("Plan steht fest", await p.isVisible("#pl-sketch-lock"));
  const L = 0.14, R = 0.86, O = 0.2, U = touch ? 0.62 : 0.7;
  await trace([at2(L, O), at2(R, O), at2(R, U)]); ok("sagt, dass außen noch offen ist", /noch ganz herum/.test(await text())); await shot("1-offen");
  await trace([at2(R, U), at2(L, U), at2(L, O + 0.01)]); ok("Umriss ist zu", /Außen ist zu/.test(await text()), (await S()).axes);
  await trace([at2(0.6, O + 0.02), at2(0.6, U - 0.01)]); ok("fünf gerade Achsen", (await S()).axes.length === 5); await trace([at2(L, 0.4), at2(0.5, 0.4)]); await hit("#pl-sketch-undo"); ok("Strich zurück", (await S()).axes.length === 5); await shot("2-striche");
  await hit("#pl-sketch-next"); ok("Breite ist leer, nicht geraten", (await p.inputValue("#pl-sketch-width")) === ""); await hit("#pl-sketch-ok"); ok("fragt nach der Breite", /Breite vom Haus/.test(await p.textContent("#pl-sketch-err")));
  await p.fill("#pl-sketch-width", "9"); ok("Tiefe kommt aus der Skizze", parseFloat((await p.inputValue("#pl-sketch-depth")).replace(",", ".")) > 3, await p.inputValue("#pl-sketch-depth")); await p.fill("#pl-sketch-depth", "6"); await p.fill("#pl-sketch-outer", "30"); await p.fill("#pl-sketch-inner", "11,5"); await shot("3-masse");
  ok("noch nichts gezeichnet", !(await els("wall")).length); await hit("#pl-sketch-ok"); await p.waitForSelector("#pl-sketch-door");
  const W = await els("wall"), X = W.flatMap((w) => w.points.map((q) => q.x)), Y = W.flatMap((w) => w.points.map((q) => q.y)), x0 = Math.min(...X), y0 = Math.min(...Y);
  ok("Außenmaß 9 × 6 m, fünf Wände, 2,50 m hoch", W.length === 5 && Math.max(...X) - x0 === 9000 && Math.max(...Y) - y0 === 6000 && W.every((w) => w.height === 2500), W.map((w) => w.points));
  const thin = (w) => Math.min(w.points[1].x - w.points[0].x, w.points[2].y - w.points[1].y); ok("Wandstärken 30 und 11,5 cm", W.filter((w) => thin(w) === 300).length === 4 && W.some((w) => Math.abs(thin(w) - 115) <= 1), W.map(thin));
  // Tür aus dem Fenster in die Innenwand ziehen
  const inner = W.find((w) => thin(w) < 200), mid = await at((inner.points[0].x + inner.points[1].x) / 2, y0 + 3500), from = async (s) => { const b = await p.locator(s).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }, lift = touch ? 34 : 0;
  await trace([await from("#pl-sketch-door"), [mid[0], mid[1] + lift]], () => shot("4-tuer")); let D = await els("opening"); ok("Tür sitzt in der Innenwand", D.length === 1 && D[0].kind === "door" && D[0].wallId === inner.id && D[0].width === 900, D);
  await (touch ? p.touchscreen.tap(...mid) : p.mouse.click(...mid)); await p.waitForTimeout(100); ok("Tür antippen dreht sie", (await els("opening"))[0].flip === 1);
  // Fenster: antippen, dann auf die Wand tippen
  await hit("#pl-sketch-window"); ok("sagt, was zu tun ist", /Tipp auf die Wand/.test(await text())); const o = await at(x0 + 2500, y0 + 5850); await (touch ? p.touchscreen.tap(...o) : p.mouse.click(...o)); await p.waitForTimeout(100); D = await els("opening"); ok("Fenster sitzt in der Außenwand", D.length === 2 && D[1].kind === "window"); await shot("5-fertig");
  await trace([await from("#pl-sketch-door"), await at(x0 + 2500, y0 + 3000)]); ok("neben der Wand wird nichts gesetzt", (await els("opening")).length === 2);
  await p.waitForTimeout(touch ? 1200 : 0); await hit("#pl-sketch-done"); ok("3D geht auch nach „Fertig“", (await p.getAttribute("#pl-3d-open", "aria-disabled")) === "false"); ok("zurück bei Auswahl", (await p.evaluate(() => window.__plan.tool)) === "select" && (await p.isHidden("#pl-sketch-pop"))); for (let i = 0; i < 4; i++) await p.evaluate(() => window.__plan.editor.undo()); ok("Wände sind ein Rückgängig-Schritt", !(await els("wall")).length);
  ok("keine Fehler", !errors.length, errors.join(" | ")); await ctx.close();
}
const jobs = [["pc", { viewport: { width: 1440, height: 900 } }, false], ["handy", { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true]];
for (const x of await Promise.allSettled(jobs.map((j) => run(...j)))) if (x.reason) r.check("Ablauf ohne Abbruch", false, `${x.reason.message.split("\n").slice(0, 4).join(" ")} ${String(x.reason.stack).match(/step225\.mjs:\d+/)?.[0]}`);
await browser.close();
process.exit(r.finish());
