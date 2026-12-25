// Schritt 137: Vor dem Messen den Bereich wählen: Klima geht weiter, Heizung, Elektro und Lüftung sind ausgegraut („Coming Soon“). Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
skipStartChoice(browser);
for (const [tag, width, height] of [["hoch", 412, 860], ["klein", 320, 568], ["quer", 860, 412]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.addInitScript(() => (localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.weg") || localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")), localStorage.setItem("bkbcadx.aufmass.tilt", "0")));
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/137-${tag}-${n}.png` }); } };
  await p.goto(new URL("planung.html?mobil", BASE).href); await p.waitForSelector("#pl-camera", { state: "attached" }); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector("#pl-camera").click()); await p.waitForSelector(".au-trades");
  const tiles = await p.evaluate(() => [...document.querySelectorAll(".au-trade")].map((b) => { const q = b.getBoundingClientRect(); return { name: b.querySelector("b").textContent, off: b.disabled, soon: /Coming Soon/.test(b.textContent), icon: b.querySelectorAll("svg *").length > 0, ok: q.left >= 0 && q.right <= innerWidth && q.height >= 44 && b.scrollWidth <= b.clientWidth }; }));
  r.check(`${tag}: vier Bereiche`, tiles.map((t) => t.name).join() === "Klima,Heizung,Elektro,Lüftung");
  r.check(`${tag}: nur Klima wählbar, Rest „Coming Soon“`, tiles.every((t, i) => t.off === i > 0 && t.soon === i > 0));
  r.check(`${tag}: jeder mit Piktogramm und ganz im Bild`, tiles.every((t) => t.icon && t.ok), JSON.stringify(tiles)); await shot("bereiche");
  await p.locator('[data-trade="heizung"]').click({ force: true }); r.check(`${tag}: Tippen auf Heizung tut nichts`, await p.isVisible(".au-trades") && !(await p.isVisible("#au-go")));
  await p.click('[data-trade="klima"]'); r.check(`${tag}: Klima führt zum bisherigen Ablauf`, (await p.isVisible("#au-go")) && (await p.locator(".au-card").count()) === 3 && (await p.isVisible('#au-area [data-icon="klima"]'))); await shot("klima");
  await p.click("#au-area"); r.check(`${tag}: Bereich ändern führt zurück`, await p.isVisible(".au-trades"));
  await p.click('[data-trade="klima"]'); await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "draw");
  r.check(`${tag}: Klima-Zeichen beim Messen oben`, await p.isVisible('.au-where [data-icon="klima"]')); await shot("messen");
  await ctx.close();
}
r.check("keine Skriptfehler", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
