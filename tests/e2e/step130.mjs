// Schritt 130: Hinweis zum Betreiber ist klein, unten rechts, verschwindet von selbst und kommt nur beim Anlegen eines Raums.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const PC = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const N = "#live-notice";
async function open(opts, url) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => localStorage.setItem("bkbcadx.live.name", "Test"));
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url); return p;
}
/** taucht der Hinweis in dieser Zeit auf? */
const appears = (p, ms) => p.waitForSelector(N, { state: "visible", timeout: ms }).then(() => true, () => false);
async function run(page, btn, opts, name, mobile) {
  const p = await open(opts, new URL(`${page}.html${mobile ? "?mobil" : ""}`, BASE).href);
  await p.waitForSelector(btn, { state: "attached" }); await p.waitForTimeout(500);
  await p.evaluate((b) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector(b).click(); }, btn);
  await p.click("#live-create"); await p.waitForSelector("#live-link-edit");
  const link = await p.inputValue("#live-link-edit");
  r.check(`${name}: hinter dem offenen Fenster kommt noch kein Hinweis`, !(await appears(p, 900)));
  await p.evaluate(() => document.getElementById("live-dialog")?.close() ?? document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  const seen = await appears(p, 2500), at = Date.now();
  const q = await p.evaluate((n) => { const e = document.querySelector(n), b = e.getBoundingClientRect(); return { w: b.width, h: b.height, r: innerWidth - b.right, y: b.top / innerHeight, top: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === e }; }, N);
  r.check(`${name}: klein, unten rechts, nicht verdeckt`, seen && q.w < 330 && q.h < 26 && q.r < 12 && q.y > 0.6 && q.top, JSON.stringify(q));
  if (SHOT) await p.screenshot({ path: `${SHOT}/130-${page}-${mobile ? "handy" : "pc"}.png` });
  await p.waitForSelector(N, { state: "hidden" });
  r.check(`${name}: verschwindet nach ein paar Sekunden`, Date.now() - at < 7500);
  await p.reload(); await p.waitForSelector("#live-bar", { state: "attached" });
  r.check(`${name}: nach dem Neuladen kein Hinweis`, !(await appears(p, 2500)));
  return { p, link };
}
const all = await Promise.all([
  run("struktur", "#sm-live", PC, "Mindmap PC"), run("struktur", "#sm-live", M, "Mindmap Handy", true),
  run("planung", "#pl-live", PC, "Leitungsplan PC"), run("planung", "#pl-live", M, "Leitungsplan Handy", true),
  run("baugruppe", "#asm-live", PC, "Baugruppe PC"), run("baugruppe", "#asm-live", M, "Baugruppe Handy", true),
]);
const g = await open(M, all[0].link.replace(".html#", ".html?mobil#"));
await g.waitForSelector("#live-join-go");
r.check("Beitreten-Fenster nennt den Betreiber", /Betreiber.*sichtbar beitreten/.test(await g.textContent("#live-join")));
await g.click("#live-join-go");
r.check("beim Beitreten kein Hinweis", !(await appears(g, 2500)));
r.check("keine Fehler im Browser", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
