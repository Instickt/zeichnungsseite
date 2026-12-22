// Schritt 134: Maß nehmen mit Kamera, wenn das Handy wenig erkennt: kein Raum, glatte Wand, Wechsel zum einfachen Messen (Build mit VITE_AUFMASS_SIM=1).
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
skipStartChoice(browser);
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
await ctx.addInitScript(() => localStorage.setItem("aufmass.sim", "1"));
const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message));
const shot = async (name) => { if (SHOT) await p.screenshot({ path: `${SHOT}/134-${name}.png` }); };
const look = (from, at) => p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [from, at]);
const sim = (o) => p.evaluate((x) => Object.assign(window.__sim, x), o);
const survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey)));
const near = (a, b, tol = 5) => Math.abs(a - b) <= tol;
await p.goto(new URL("planung.html?mobil", BASE).href); await p.waitForSelector("#pl-camera", { state: "attached" }); await p.waitForTimeout(500);
await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
await p.waitForSelector("#au-go:not([disabled])"); await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "start");

// Handy erkennt den Raum gar nicht
await sim({ lost: true }); await p.waitForFunction(() => document.querySelector("#au-main").textContent === "Suche Raum …");
r.check("ohne Raum: Knopf und Hinweis sagen, was zu tun ist", /Boden/.test(await p.textContent("#au-hint")) && !(await p.isVisible("#au-help")), await p.textContent("#au-hint"));
await p.click("#au-cross"); r.check("Tippen erklärt, dass noch gesucht wird", /noch gesucht/.test(await p.textContent(".au-note")));
r.check("kein dunkler Kreis hinter dem Mittelpunkt", (await p.evaluate(() => getComputedStyle(document.querySelector("#au-cross")).backgroundColor)) === "rgba(0, 0, 0, 0)");
await p.waitForSelector("#au-help:visible"); await shot("raum-gesucht");
r.check("nach einigen Sekunden: Licht-Tipp und Ausweg", /Licht/.test(await p.textContent("#au-hint")) && (await p.textContent("#au-help")) === "Ohne Raumerkennung messen");

// Raum da, noch keine Fläche: zuerst der Boden
await sim({ lost: false, sees: "nichts" }); await p.waitForFunction(() => /^Suche Boden/.test(document.querySelector("#au-main").textContent));
r.check("ohne Fläche: zuerst auf den Boden zeigen", /zuerst kurz auf den Boden/.test(await p.textContent("#au-hint")) && !(await p.isVisible("#au-help")));

// Boden erkannt, Wand glatt: Start an der Wand über die Bodenkante
await sim({ sees: "boden" }); await look([2500, -2100, 1450], [2300, -900, 0]);
r.check("Boden erkannt: Kreis grün, Start möglich", (await p.isEnabled("#au-main")) && (await p.textContent("#au-main")) === "Start");
await look([2500, -2100, 1450], [2000, 0, 1200]); await p.waitForSelector("#au-help:visible"); await shot("glatte-wand");
r.check("glatte Wand: Weg über den Boden angeboten", /Über den Boden/.test(await p.textContent("#au-help")));
await p.click("#au-help"); await look([2500, -2100, 1450], [1500, 0, 0]);
r.check("Kante, 1. Stelle", (await p.textContent("#au-main")) === "Kante, 1. Stelle"); await shot("kante");
r.check("Rückweg wird angeboten", /Doch direkt/.test(await p.textContent("#au-help")));
await p.click("#au-main"); await look([2500, -2100, 1450], [2900, 0, 0]); await p.click("#au-main");
await look([2500, -2100, 1450], [2000, 0, 1200]); r.check("dann der Punkt an der Wand", (await p.textContent("#au-main")) === "Start"); await p.click("#au-main");
let s = await survey(); const a = s.runs[0].start;
r.check("Startpunkt sitzt richtig auf der glatten Wand", near(a.x, 2000) && near(a.y, 0) && near(a.z, 1200) && s.runs[0].surf?.kind !== "boden", JSON.stringify(s.runs[0]));
await look([1500, -2300, 1450], [3000, 0, 1200]);
r.check("auf der glatten Wand messen, auch von anderer Stelle: 1,00 m", (await p.textContent("#au-live")) === "1,00 m", await p.textContent("#au-live"));
await p.click("#au-main"); await p.click("#au-along-ok");

// Mitten im Messen Raum verloren: auf einfaches Messen wechseln und fortsetzen
await sim({ lost: true }); await p.waitForSelector("#au-help:visible"); await p.click("#au-help");
await p.waitForSelector("#au-resume:not([disabled])"); await shot("einfach");
r.check("Wechsel: Handyhöhe wird gefragt, Stand bleibt", (await p.isVisible("#au-eye")) && (await survey()).runs[0].legs.length === 1 && /ungefähr/.test(await p.textContent("#au-mode")));
await p.click("#au-swap"); await p.waitForSelector("#au-go:not([disabled])");
r.check("zurück zur Raumerkennung geht", !(await p.isVisible("#au-eye")) && /herumgehen/.test(await p.textContent("#au-mode")));
await p.click("#au-swap"); await p.waitForSelector("#au-eye:visible"); await p.evaluate(() => (document.querySelector("#au-eye").value = "150"));
await p.waitForSelector("#au-resume:not([disabled])"); await p.click("#au-resume"); await p.waitForSelector("[data-spot]");
s = await survey(); r.check("fortgesetzt und als ungefähr markiert", s.rough === true && s.runs[0].legs.length === 1);
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
