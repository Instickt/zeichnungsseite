// Schritt 135: Kamera-Aufmaß genauer: Handy am Maßband abgleichen, Maße im 2D-Plan anpassen (Rest im Verhältnis), zurück in die Kamera und weiterzeichnen.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice, plainCamera } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", plainCamera(), "--use-fake-ui-for-media-stream"] });
skipStartChoice(browser);
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message));
let n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/135-${String(++n).padStart(2, "0")}-${name}.png` }); } };
await ctx.addInitScript(() => localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")); await p.goto(new URL("planung.html?mobil", BASE).href); await p.waitForTimeout(600);
const start = () => p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
/** Handy mit festem Neigungsfehler, 30 cm vor dem Körper: Es zeigt 2° tiefer, als der Sensor meldet */
const ERR = 2, eye = 1500; let me = [0, 0];
const aim = async (x, y, z) => { const dx = x - me[0], dy = y - me[1], pitch = Math.atan2(z - eye, Math.hypot(dx, dy) - 300) * 180 / Math.PI + ERR, yaw = Math.atan2(-dx, dy) * 180 / Math.PI;
  await p.evaluate(([a, b]) => dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: (a + 720) % 360, beta: b, gamma: 0 })), [yaw, 90 + pitch]); await p.waitForTimeout(1300); };
const live = async () => parseFloat((await p.textContent("#au-live")).replace("≈ ", "").replace(",", ".")), near = (a, b, t = 0.03) => Math.abs(a - b) <= t;
const survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.survey ?? null)));
const lens = (s) => s.runs.flatMap((x) => x.legs.map((l, i) => { const a = i ? x.legs[i - 1].to : x.start; return +(Math.hypot(a.x - l.to.x, a.y - l.to.y, a.z - l.to.z) / 1000).toFixed(2); }));
const bom = () => p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).filter((b) => b.unit === "m" && /saug|doppel/.test(b.key)).reduce((m, b) => m + b.qty, 0));
await start(); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go"); await p.evaluate(() => { document.querySelector("#au-eye").value = "150"; }); await shot("start");
r.check("vor dem ersten Messen steht der Abgleich an", !(await p.locator("#au-cal").count()) && /Zollstock/.test(await p.textContent(".au-cal")));
await p.click("#au-go"); await p.waitForSelector("#au-cal-go"); await shot("abgleich-zuerst"); await p.click("#au-cal-skip"); await p.waitForFunction(() => window.__aufmass.phase === "draw"); await aim(0, 5000, 0);
const wrong = await live(); r.check("ohne Abgleich: 2° Fehler machen aus 5 m deutlich mehr", wrong > 5.5, String(wrong));
await p.click("#au-close"); await p.evaluate(() => [...document.querySelectorAll(".au-sheet button")].find((b) => b.textContent === "Unterbrechen").click());
// Abgleich an 3 m Maßband
await start(); await p.evaluate(() => localStorage.removeItem("bkbcadx.aufmass.v1")); await p.click('[data-trade="klima"]'); await p.click("#au-go"); await p.waitForSelector("#au-cal-go"); r.check("ohne Abgleich wird beim nächsten Mal wieder gefragt", await p.isVisible("#au-cal-go"));
await p.click("#au-cal-go"); me = [0, -300]; await aim(0, 2000, 0); me = [0, 0]; await shot("abgleich");
r.check("Abgleich: ein Knopf, Figur mit Maßband", (await p.getAttribute("#au-guide svg", "data-guide")) === "band" && !(await p.isVisible("#au-done")) && /Ende/.test(await p.textContent("#au-main")));
await p.click("#au-main"); await p.fill("#au-cal-len", "0,5"); await p.click("#au-cal-ok"); r.check("unsinniges Maß wird abgelehnt", await p.isVisible("#au-cal-len"));
await p.click('[data-len="2"]'); r.check("Zollstock antippen füllt das Feld", (await p.inputValue("#au-cal-len")) === "2"); await shot("abgleich-mass"); await p.click("#au-cal-ok"); await p.waitForFunction(() => window.__aufmass.phase === "draw");
r.check("danach geht es ohne Umweg am Außengerät los", (await p.isVisible("#au-main")) && (await p.evaluate(() => window.__aufmass.survey.devices.length)) === 1);
// Messen mit Abgleich
await aim(0, 5000, 0); r.check("mit Abgleich: 5,00 m", near(await live(), 5), String(await live()));
await p.click("#au-main"); await aim(0, 5000, 2000); r.check("Höhe 2,00 m stimmt auch", near(await live(), 2), String(await live()));
await p.click("#au-jump"); await p.click('[data-jump="rechts"]'); await aim(3000, 5000, 2000); await p.click("#au-main"); await p.click("#au-done"); await p.click("#au-along-ok"); await p.click("#au-end-plan"); await p.waitForFunction(() => !document.querySelector("#aufmass"));
r.check("im Plan: Leiste „Maße anpassen“ und „Weiter messen“", (await p.isVisible("#pl-survey-edit-btn")) && (await p.isVisible("#pl-survey-more")) && near(await bom(), 10, 0.06), String(await bom())); await shot("plan");
// Maße anpassen: Rest im Verhältnis
await p.click("#pl-survey-edit-btn"); await p.waitForSelector("#pl-leg-1"); await shot("masse");
r.check("Strecken nummeriert, auch im Plan", (await p.locator(".pl-survey-list label").count()) === 3 && (await p.locator(".pl-leg-dot").count()) === 3 && /am Boden/.test(await p.textContent(".pl-survey-list")));
const type = async (id, v) => p.evaluate(([id, v]) => { const i = document.querySelector(id); i.value = v; i.dispatchEvent(new Event("change", { bubbles: true })); }, [id, v]);
await type("#pl-leg-1", "4,50"); let L = lens(await survey()); r.check("4,50 statt 5,00: alles andere rechnet mit", near(L[0], 4.5, 0.001) && near(L[1], 1.8) && near(L[2], 2.7), L.join(" "));
r.check("Stückliste rechnet mit", near(await bom(), 9, 0.06), String(await bom())); await shot("masse-neu");
await p.evaluate(() => window.__plan.editor.undo()); L = lens(await survey()); r.check("Rückgängig: alte Maße, Fenster zeigt sie", near(L[0], 5) && near(parseFloat((await p.inputValue("#pl-leg-1")).replace(",", ".")), 5)); await p.evaluate(() => window.__plan.editor.redo());
await p.click("#pl-survey-fit"); L = lens(await survey()); r.check("Haken weg: nur die eine Strecke geändert", near(L[0], 4.5, 0.001) && near(L[1], 2) && near(L[2], 3), L.join(" ")); await p.click("#pl-survey-fit");
await p.click("#pl-survey-close"); r.check("Fenster zu, Nummern weg", (await p.locator(".pl-leg-dot").count()) === 0);
// Nach dem Neuladen zurück in die Kamera, anderer Standort, weiterzeichnen
await p.waitForTimeout(700); await p.reload(); await p.waitForFunction(() => window.__plan?.editor.page.survey); await p.click("#pl-survey-more"); await p.waitForSelector("#au-onward"); await shot("weiter-start");
r.check("Weiter messen: nur ein Startknopf", !(await p.isVisible("#au-go")) && /Aufmaß 1/.test(await p.textContent("#au-onward")));
await p.click("#au-onward"); await p.waitForSelector("[data-spot]"); await shot("weiter-ab"); await p.click('[data-spot^="Letzter Punkt"]');
me = [2000, 2000]; await aim(2000, 5000, 0); await p.click("#au-main"); await aim(3000, 5000, 1800); await p.click("#au-main"); await aim(4000, 5000, 1800); r.check("weiter ab dem letzten Punkt: 1,00 m", near(await live(), 1), String(await live())); await shot("weiter");
await p.click("#au-device"); await p.click('[data-device="wandgeraet"]'); await p.click(".au-sheet >> text=Fertig"); await p.click("#au-end-plan"); await p.waitForFunction(() => !document.querySelector("#aufmass"));
const end = await p.evaluate(() => { const e = window.__plan.editor; return { pages: e.project.pages.filter((g) => g.survey).length, dev: e.page.elements.filter((x) => x.type === "device").map((x) => x.label) }; }), sum = lens(await survey()).reduce((a, b) => a + b, 0);
r.check("dasselbe Blatt ist ergänzt, Gerät ist da", end.pages === 1 && end.dev.join() === "AG 1,WG 1", JSON.stringify(end)); r.check("Stückliste und Aufmaß gleich lang", near(await bom(), sum, 0.03), `${await bom()} ${sum}`); await shot("plan-ergaenzt");
await p.evaluate(() => window.__plan.editor.undo()); r.check("Rückgängig nimmt nur das Weitermessen zurück", near(await bom(), 9, 0.06) && (await p.evaluate(() => window.__plan.editor.page.elements.filter((x) => x.type === "device").length)) === 1, String(await bom()));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
