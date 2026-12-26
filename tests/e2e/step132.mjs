// Schritt 132: Kamera-Aufmaß auf iPhone, iPad und Android-Tablet: Neigung und Drehung des Handys, mit üblichen Messfehlern und Standortwechsel.
import { chromium, devices } from "playwright-core";
import { BASE, reporter, skipStartChoice, plainCamera } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", plainCamera(), "--use-fake-ui-for-media-stream"] });
skipStartChoice(browser);
const KIND = {
  iPhone: { ...devices["iPhone 14"], defaultBrowserType: undefined }, iPad: { ...devices["iPad (gen 7)"], defaultBrowserType: undefined }, "iPad quer": { ...devices["iPad (gen 7) landscape"], defaultBrowserType: undefined }, "Android-Tablet": { ...devices["Galaxy Tab S4"], defaultBrowserType: undefined },
};
/** err: Handyhöhe (mm), fester Neigungsfehler und Zielfehler (Grad) */
async function run(name, err) {
  const errors = [], ctx = await browser.newContext({ ...KIND[name], ...(SHOT ? {} : { deviceScaleFactor: 1 }) });
  await ctx.addInitScript(() => { localStorage.setItem("bkbcadx.aufmass.weg", "hoehe"); DeviceOrientationEvent.requestPermission = () => Promise.resolve("granted"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForTimeout(700);
  const tag = `${name}${err.pitch ? " mit Messfehlern" : ""}`;
  r.check(`${tag}: Knopf „Maß nehmen mit Kamera“ ist da`, await p.evaluate(() => getComputedStyle(document.querySelector("#pl-camera")).display !== "none"));
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
  await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go"); await p.evaluate(() => { document.querySelector("#au-eye").value = "150"; localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
  await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "draw");
  const quer = await p.evaluate(() => screen.orientation.angle === 90);
  let me = [0, 0], seed = 5; const eye = 1500 + err.eye, rnd = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
  /** auf einen wahren Punkt im Haus zielen; das Handy ist 30 cm vor dem Körper */
  const aim = async (x, y, z) => {
    const dx = x - me[0], dy = y - me[1], pitch = Math.atan2(z - eye, Math.hypot(dx, dy) - 300) * 180 / Math.PI + err.pitch + rnd() * err.aim, yaw = Math.atan2(-dx, dy) * 180 / Math.PI + rnd() * err.aim;
    // quer gehalten (Oberkante links): Gerät-x zeigt nach oben, Gerät-y nach links; daraus alpha/beta/gamma nach W3C
    const s = Math.sin(pitch * Math.PI / 180), c = Math.cos(pitch * Math.PI / 180), ev = quer ? [yaw + 90, 0, Math.atan2(-c, -s) * 180 / Math.PI] : [yaw, 90 + pitch, 0];
    await p.evaluate(async ([a, b, g]) => { dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: (a + 720) % 360, beta: b, gamma: g })); await new Promise((f) => setTimeout(f, 700)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); }, ev);
  };
  const tap = () => p.click("#au-main"), shot = async (n) => { if (SHOT && err.pitch) await p.screenshot({ path: `${SHOT}/132-${name.replace(" ", "-")}-${n}.png` }); };
  // Am Außengerät 2 m vor der Wand stehen, bis an die Wand, 1,8 m hoch, 5 m nach rechts, durch die Wand, 3 m nach rechts
  me = [0, -2000]; await aim(0, 0, 0); await shot("bis-zur-wand"); await tap(); await p.waitForTimeout(150);
  r.check(`${tag}: nach „Wand“ geht es gleich hoch`, (await p.getAttribute("#au-guide svg", "data-guide")) === "hoch", await p.textContent("#au-hint"));
  await aim(0, 0, 1800); await p.click("#au-jump"); await p.click('[data-jump="rechts"]');
  await aim(2500, 0, 1800); await shot("ziehen"); await p.click("#au-move"); me = [4200, -2500]; await p.click("#au-moved");
  await aim(4200, 0, 0); await tap(); await aim(2500, 0, 1800); await shot("neuer-standort"); await tap();
  await aim(5000, 0, 1800); await p.click("#au-hole"); await p.click('[data-way="wand"]'); await p.click("#au-extra"); await p.fill("#au-thick", "30"); await p.click("#au-next-room"); me = [6000, 3000];
  await aim(6000, 300, 0); await tap(); await aim(5000, 300, 1800); await tap();
  // von innen gesehen liegt dieselbe Richtung links
  await aim(8000, 300, 1800); await shot("innen");
  await aim(5450, 300, 1500); const tagAt = await p.evaluate(() => { const e = [...document.querySelectorAll(".au-hole")].find((x) => !x.hidden)?.getBoundingClientRect(); return e ? { x: (e.x + e.width / 2) / innerWidth, y: (e.y + e.height / 2) / innerHeight } : null; });
  r.check(`${tag}: Markierung steht aufrecht im Bild (Durchbruch rechts oberhalb)`, !!tagAt && (tagAt.x > 0.55 && tagAt.y < 0.5), JSON.stringify(tagAt));
  await aim(8000, 300, 1800); await p.click("#au-device"); await p.click('[data-device="wandgeraet"]'); await p.click(".au-sheet button:has-text('Fertig')"); await p.click("#au-along-ok");
  const legs = await p.evaluate(() => window.__aufmass.survey.runs.flatMap((x) => x.legs.map((l, i) => { const a = i ? x.legs[i - 1].to : x.start; return Math.round(Math.hypot(a.x - l.to.x, a.y - l.to.y, a.z - l.to.z)); })));
  const total = legs.reduce((a, b) => a + b, 0), want = 2000 + 1800 + 5000 + 300 + 3000, tol = err.pitch ? 1000 : 30;
  r.check(`${tag}: Gesamtlänge ${(want / 1000).toFixed(2)} m auf ${tol / 10} cm genau`, Math.abs(total - want) <= tol, `${(total / 1000).toFixed(2)} m, Strecken ${legs.join(" ")}`);
  await p.click("#au-end-plan"); await p.waitForFunction(() => !document.querySelector("#aufmass"));
  r.check(`${tag}: Plan mit zwei Geräten`, await p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "device").length === 2));
  r.check(`${tag}: keine Fehler`, !errors.length, errors.join(" | ")); await ctx.close();
}
const jobs = [["iPhone", { eye: 0, pitch: 0, aim: 0 }], ["iPhone", { eye: 40, pitch: 0.8, aim: 0.4 }], ["iPad", { eye: -40, pitch: -0.8, aim: 0.4 }], ["iPad quer", { eye: 40, pitch: -0.8, aim: 0.4 }], ["Android-Tablet", { eye: 30, pitch: 0.8, aim: 0.5 }]];
// höchstens zwei gleichzeitig: jede Seite rechnet ihr 3D-Bild ohne Grafikkarte
const res = []; for (let i = 0; i < jobs.length; i += 2) res.push(...await Promise.allSettled(jobs.slice(i, i + 2).map((j) => run(...j))));
res.forEach((x, i) => { if (x.status === "rejected") r.check(`${jobs[i][0]}: Ablauf bis zum Ende`, false, String(x.reason.stack).slice(0, 900)); });
await browser.close();
process.exit(r.finish());
