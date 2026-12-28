// Schritt 140: Aus 2D und 3D zurück in die Kamera. Zwischenblick mitten im Messen (Kamera wartet, es geht genau dort weiter), nach „Fertig“, nach Neuladen und nach geänderten Maßen. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
skipStartChoice(browser);
let n = 0; const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(600); await p.screenshot({ path: `${SHOT}/140-${String(++n).padStart(2, "0")}-${name}.png` }); } };
for (const [tag, width, height] of [["handy", 412, 860], ["klein", 320, 568]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.addInitScript(() => (localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "hoehe")), localStorage.setItem("bkbcadx.aufmass.tilt", "0")));
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(new URL("planung.html?mobil", BASE).href); await p.waitForFunction(() => window.__plan?.editor); await p.waitForTimeout(500);
  const E = [1900, 1900, 1500], look = (at, from = E) => p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [from, at]);
  const phase = () => p.evaluate(() => window.__aufmass.phase), corners = () => p.evaluate(() => window.__aufmass.survey.shapes?.[0]?.pts.length ?? 0), inCam = () => p.evaluate(() => !!document.getElementById("aufmass"));
  const sheets = () => p.evaluate(() => window.__plan.editor.project.pages.filter((g) => g.survey).length);
  const fits = (sel) => p.evaluate((s) => { const b = document.querySelector(s), q = b.getBoundingClientRect(), t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return q.height >= 44 && q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && b.contains(t); }, sel);
  await p.evaluate(() => document.querySelector("#pl-camera").click()); await p.click('[data-trade="klima"]'); await p.click('[data-way="grob"]'); await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "room");
  r.check(`${tag}: ohne Messung kein Zwischenblick`, !(await p.isVisible("#au-peek")));
  await look([30, 3750, 0]); await p.click("#au-main"); await look([3950, 3790, 0]); await p.click("#au-main"); await look([3000, 2000, 0]);
  r.check(`${tag}: Knopf „2D / 3D“ im Kamerabild frei`, await fits("#au-peek")); await shot(p, `${tag}-kamera`); await p.click("#au-peek"); await shot(p, `${tag}-wahl`);
  await p.click("#au-peek-plan"); await p.waitForTimeout(500);
  r.check(`${tag}: 2D zeigt den Zwischenstand`, !(await inCam()) && (await sheets()) === 1);
  r.check(`${tag}: „Zurück zur Kamera“ groß und frei`, /Zurück zur Kamera/.test(await p.textContent("#pl-survey-more")) && (await fits("#pl-survey-more"))); await shot(p, `${tag}-2d`);
  await p.click("#pl-survey-more"); r.check(`${tag}: genau dort weiter, ohne neu anzusetzen`, (await inCam()) && (await phase()) === "room" && (await corners()) === 2);
  await look([3980, 340, 0]); await p.click("#au-main"); r.check(`${tag}: nächste Ecke sitzt`, (await corners()) === 3 && Math.abs(await p.evaluate(() => { const [, b, c] = window.__aufmass.survey.shapes[0].pts; return Math.hypot(b.x - c.x, b.y - c.y); }) - 3450) < 120);
  await p.click("#au-peek"); await p.click("#au-peek-3d"); await p.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy);
  r.check(`${tag}: 3D zeigt zwei Wände, Knopf zurück ist da`, (await p.evaluate(() => window.__plan.view3d.info().walls)) === 2 && (await fits("#pl-3d-camera")), await p.textContent("#pl-3d-camera")); await shot(p, `${tag}-3d`);
  await p.click("#pl-3d-camera"); r.check(`${tag}: aus 3D zurück in die Kamera`, (await inCam()) && (await corners()) === 3 && !(await p.evaluate(() => window.__plan.view3d.info().open)));
  await look([20, 340, 0]); await p.click("#au-main"); await p.click("#au-room-close"); await look([30, 3790, 2500]); await p.waitForTimeout(400); await p.click("#au-main"); await p.click("#au-room-close"); await p.click("#au-true-skip"); await p.waitForSelector("#au-room-done"); await p.click("#au-room-done"); await p.waitForTimeout(300);
  await p.click("#au-end-plan"); await p.waitForTimeout(500); r.check(`${tag}: nach „Fertig“ ein Blatt, Rückweg da`, (await sheets()) === 1 && /Zurück zur Kamera/.test(await p.textContent("#pl-survey-more")));
  await p.click("#pl-survey-more"); await p.waitForTimeout(200); r.check(`${tag}: auch danach geht es weiter`, (await inCam()) && (await p.isVisible("#au-sheet"))); await shot(p, `${tag}-weiter`);
  await p.evaluate(() => { document.querySelector("#au-close").click(); [...document.querySelectorAll(".au-sheet button")].find((b) => /Unterbrechen/.test(b.textContent)).click(); }); await p.waitForTimeout(300);
  // Seite im Hintergrund: Kamera geht aus, der Rückweg bleibt
  await p.click("#pl-survey-more"); await p.waitForSelector("#au-go"); r.check(`${tag}: Kamera war aus: erst zwei Ecken zeigen, dann am selben Aufmaß weiter`, /zwei Ecken/.test(await p.textContent(".au-start"))); await p.click(".au-start .au-x");
  await p.waitForTimeout(900); await p.reload(); await p.waitForFunction(() => window.__plan?.editor.page.survey); r.check(`${tag}: nach Neuladen „Weiter messen“`, /Weiter messen/.test(await p.textContent("#pl-survey-more")) && (await fits("#pl-survey-more")));
  await ctx.close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
