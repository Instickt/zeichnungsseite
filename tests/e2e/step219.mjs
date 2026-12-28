// Schritt 219: „Nächsten Raum anhängen“: Haus in der Draufsicht aus Lasermaßen zusammensetzen, eine gemeinsame Wand mit Tür im Plan. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const run = async (name, view, touch) => {
  const say = (t) => `${name}: ${t}`, ctx = await browser.newContext({ viewport: view, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOT && touch ? 2 : 1 });
  await ctx.addInitScript(() => localStorage.setItem("aufmass.sim", "1"));
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${name} ${e.message}`));
  const shot = (n) => (SHOT ? p.screenshot({ path: `${SHOT}/219-${name}-${n}.png` }) : null), tap = (q) => (touch ? p.tap(q) : p.click(q));
  const set = async (o) => { for (const [k, v] of Object.entries(o)) await p.evaluate(([k, v]) => { const e = document.getElementById(k); e.value = v; e.dispatchEvent(new Event("change")); }, [k, v]); };
  const big = () => p.evaluate(() => { const b = document.querySelector(".au-start"); return b.scrollWidth <= b.clientWidth + 1 && [...b.querySelectorAll("button, .wf-plus .hit")].filter((x) => x.getClientRects().length).every((x) => x.getBoundingClientRect().height >= 43.5); });
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300);
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
  await tap('[data-trade="klima"]'); await tap("#au-go:not([disabled])"); await p.waitForSelector("#wf-l0"); await tap("#wf-part-4");
  await set({ "wf-l0": "5,55", "wf-l1": "5,06", "wf-h": "2,50" }); await tap("#wf-go"); await p.waitForSelector("#wf-add-room"); await shot("raum1");
  await tap("#wf-add-room"); await p.waitForSelector("[data-plus]"); r.check(say("vier freie Wände, Plus groß genug"), (await p.locator("[data-plus]").count()) === 4 && await big()); await shot("wo");
  await tap('[data-plus="1-2"] .hit'); await p.waitForSelector("#wf-r-go"); await tap("#wf-r-go"); r.check(say("ohne Tiefe geht es nicht weiter"), /Tiefe/.test(await p.textContent("#wf-r-note")));
  await set({ "wf-r-name": "Bad", "wf-r-a": "3,00", "wf-r-b": "2,40", "wf-r-shift": "9,00" }); await tap("#wf-r-go"); r.check(say("zu großer Versatz wird erklärt"), /Versatz/.test(await p.textContent("#wf-r-note"))); await shot("zu-weit");
  await set({ "wf-r-shift": "1,00" }); r.check(say("Eingabe: Knöpfe groß genug, nichts läuft über"), await big()); await p.evaluate(() => document.querySelector(".au-start").scrollTo(0, 0)); await shot("anhaengen"); await tap("#wf-r-go");
  await p.waitForSelector("#wf-r-edit"); r.check(say("neuer Raum ist offen, beide in der Draufsicht"), /Bad/.test(await p.textContent(".au-start h2")) && (await p.locator("[data-room]").count()) === 2); await shot("haus");
  // Ein dritter Raum, der in den zweiten hineinragt, geht nicht
  await tap("#wf-add-room"); r.check(say("belegte Wände haben kein Plus"), (await p.locator("[data-plus]").count()) === 6); await tap('[data-plus="1-1"] .hit'); await p.waitForSelector("#wf-r-go"); await set({ "wf-r-a": "9,00", "wf-r-b": "2,00" }); await shot("dritter");
  await set({ "wf-r-a": "4,00" }); await tap("#wf-r-go"); await p.waitForSelector("#wf-r-edit"); r.check(say("drei Räume"), (await p.locator("[data-room]").count()) === 3); await shot("drei");
  await tap("#wf-r-edit"); await p.waitForSelector("#wf-r-del"); await tap("#wf-r-del"); await p.waitForSelector("#wf-add-room"); r.check(say("Raum wieder entfernt"), (await p.locator("[data-room]").count()) === 2);
  await tap('[data-room="2"] text'); await p.waitForTimeout(150); r.check(say("Raum in der Draufsicht antippen öffnet ihn"), await p.isVisible("#wf-r-edit"));
  // Tür in die gemeinsame Wand, vom Bad aus gesehen
  await p.locator('[data-wall="4"]').first().scrollIntoViewIfNeeded(); await tap('[data-wall="4"]'); await p.waitForSelector("#wf-add-door"); await tap("#wf-add-door"); await set({ "wf-w": "0,90", "wf-hh": "2,00", "wf-x": "0,50" }); await tap("#wf-item-ok"); await tap("#wf-wall-ok"); await p.waitForSelector("#wf-plan-go"); await shot("tuer");
  await tap("#wf-back"); r.check(say("zurück führt zum ersten Raum"), /Raum 1/.test(await p.textContent(".au-start h2")));
  await tap("#wf-back"); await p.waitForSelector("#wf-l0"); await set({ "wf-l0": "" }); await tap("#wf-back"); await p.waitForSelector("#wf-add-room"); r.check(say("Maß gelöscht und zurück: das alte Maß gilt weiter"), /5,55/.test(await p.textContent(".au-start")));
  await tap("#wf-plan-go"); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(700); await shot("plan");
  const got = await p.evaluate(() => { const E = window.__plan.editor.page.elements, w = E.filter((e) => e.type === "wall"), d = E.filter((e) => e.type === "opening"); return { walls: w.map((e) => [...["points","thickness","width"].map((k) => e[k]).filter(Boolean)]), doors: d.map((e) => [e.kind, e.width, e.at]) }; });
  r.check(say("sieben Wände statt acht, eine Tür"), got.walls.length === 7 && got.doors.length === 1 && got.doors[0][0] === "door", JSON.stringify(got)); 
  // Gleich weiter mit der Kamera, im zweiten Raum stehen
  await p.evaluate(() => (document.querySelector("#pl-survey-more") ?? document.querySelector("#pl-camera")).click()); await p.waitForSelector("#au-onward, #au-go"); await p.click((await p.$("#au-onward")) ? "#au-onward" : "#au-go"); await p.waitForSelector("#au-pick-map svg");
  const q = await p.evaluate(() => { const m = document.querySelector("#au-pick-map svg").getScreenCTM(), d = new DOMPoint(6900, -2600).matrixTransform(m); return { x: d.x, y: d.y }; }); if (touch) await p.touchscreen.tap(q.x, q.y); else await p.mouse.click(q.x, q.y);
  await p.evaluate(() => window.__sim.look({ x: 0, y: 0, z: 1450 }, { x: 0, y: 3000, z: 900 })); await p.waitForTimeout(200); await shot("karte"); await p.click("#au-pick-ok"); await p.waitForTimeout(300); await p.click("#au-pins"); await p.waitForTimeout(300); await shot("ecken");
  const c = await p.evaluate(() => window.__aufmass.dots.map((d) => [Math.round(d.p.x), Math.round(d.p.y)])); r.check(say("im zweiten Raum: nur dessen Ecken zum Ziehen"), c.length > 0 && c.every(([x]) => x > 5600), JSON.stringify(c)); await ctx.close();
};
/** einzeln: NUR=handy, quer oder pc */
for (const v of [["handy", { width: 412, height: 860 }, true], ["quer", { width: 860, height: 412 }, true], ["pc", { width: 1366, height: 820 }, false]]) if (!process.env.NUR || process.env.NUR === v[0]) await run(...v);
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
