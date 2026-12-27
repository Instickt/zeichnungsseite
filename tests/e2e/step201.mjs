// Schritt 201: Kamera-Aufmaß erkennt Raumecken selbst (unten und oben), rastet darauf ein und fragt nach dem rechten Winkel. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
async function run(name, viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOT && touch ? 2 : 1 }); await ctx.addInitScript(() => { localStorage.setItem("aufmass.sim", "1"); localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "grob"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); let n = 0; const me = [1900, 1800], eye = 1500;
  const shot = async (t) => { if (SHOT) await p.screenshot({ path: `${SHOT}/201-${name.replace(/ /g, "-")}-${++n}-${t}.png` }); }, shape = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey.shapes[0]))), tap = async (q) => { if (touch) await p.tap(q); else await p.click(q); await p.waitForTimeout(150); };
  /** `by` Grad neben die Stelle zielen */
  const look = async (x, y, z, by = 0) => { const a = Math.atan2(y - me[1], x - me[0]) + by * Math.PI / 180, l = Math.hypot(x - me[0], y - me[1]); await p.evaluate(([a, b]) => window.__sim.look(a, b), [{ x: me[0], y: me[1], z: eye }, { x: me[0] + Math.cos(a) * l, y: me[1] + Math.sin(a) * l, z }]); await p.waitForTimeout(1100); };
  try {
    await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan); await p.waitForTimeout(300); await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
    await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go"); await tap("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "room");
    const box = await p.locator("#au-guide").boundingBox(); await look(0, 300, 0, 2.5); await shot("ecke-erkannt");
    r.check(`${name}: Ecke am Boden wird erkannt, obwohl man daneben zielt`, (await p.textContent("#au-cross-tag")) === "Ecke erkannt ✓" && await p.isVisible("#au-corner"));
    if (touch) r.check(`${name}: Hilfsbild ist klein`, box.width <= 192 && box.width * box.height < viewport.width * viewport.height * 0.1, `${Math.round(box.width)} × ${Math.round(box.height)}`);
    await tap("#au-main"); await p.waitForTimeout(300); await shot("frage"); let x = await shape(); const q = x.pts[0], at = await p.evaluate(() => window.__aufmass.frame.t); void at;
    r.check(`${name}: sie sitzt genau auf der Raumecke`, Math.hypot(q.x - (0 - me[0]), q.y - (300 - me[1])) < 60, `${Math.round(q.x + me[0])} ${Math.round(q.y + me[1])}`);
    const size = await p.locator("#au-right-yes").boundingBox(); r.check(`${name}: fragt nach dem rechten Winkel`, /90-Grad/.test(await p.textContent("#au-ask")) && size.height >= 44 && size.y + size.height <= viewport.height);
    await tap("#au-right-yes"); r.check(`${name}: Antwort ist gemerkt, Frage ist weg`, (await shape()).right[0] === true && !(await p.isVisible("#au-ask")));
    await look(4000, 300, 0, -2); await tap("#au-main"); await tap("#au-right-no"); x = await shape(); r.check(`${name}: zweite Ecke, „schräg“ gemerkt`, x.pts.length === 2 && x.right[1] === false && Math.hypot(x.pts[1].x + me[0] - 4000, x.pts[1].y + me[1] - 300) < 60, JSON.stringify(x.pts[1]));
    await tap("#au-undo"); r.check(`${name}: Rückgängig nimmt die Ecke zurück`, (await shape()).pts.length === 1 && !(await p.isVisible("#au-ask")));
    await look(2000, 300, 0); r.check(`${name}: gerade Wand ist keine Ecke`, !(await p.isVisible("#au-corner")));
    // neu anfangen, diesmal oben
    await tap("#au-undo"); await tap("#au-up"); await look(4000, 300, 2500, 2); await shot("ecke-oben"); r.check(`${name}: Ecke an der Decke wird erkannt`, (await p.textContent("#au-cross-tag")) === "Ecke erkannt ✓");
  } catch (e) { r.check(`${name}: Ablauf ohne Abbruch`, false, String(e.message).split("\n")[0]); await shot("fehler"); }
  await ctx.close();
}
const ALL = [["Handy", { width: 412, height: 860 }, true], ["kleines Handy", { width: 360, height: 640 }, true], ["quer", { width: 860, height: 412 }, true], ["PC", { width: 1280, height: 800 }, false]].filter((_, i) => !process.env.NUR || process.env.NUR === String(i + 1));
for (const a of ALL) await run(...a); r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
