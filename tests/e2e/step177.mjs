// Schritt 177: Bild aus der Betriebs-App in die Leitungsplanung übernehmen (?appbild=…). Der angefangene Plan bleibt. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), ID = "11111111-2222-4333-8444-555555555555", PAGE = (q) => new URL("planung.html" + q, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
const errors = [], look = (p) => p.evaluate(() => { const { project: j, page } = window.__plan.editor; return { n: j.pages.length, first: j.pages[0].elements.length, kind: page.kind, name: page.name, bg: page.background?.widthPx ?? 0, meta: j.meta.name }; });
for (const [name, opts] of [["pc", { viewport: { width: 1400, height: 860 } }], ["handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(PAGE("")); await page.waitForFunction(() => window.__plan?.detect);
  const jpg = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#e7ddcd"; g.fillRect(0, 0, 800, 600); g.fillStyle = "#fff"; g.fillRect(200, 120, 400, 130); return c.toDataURL("image/jpeg").split(",")[1]; }), "base64");
  let ok = true, asked = 0;
  await page.route("**/api/app?bild=*", (x) => { asked++; return ok ? x.fulfill({ status: 200, contentType: "image/jpeg", headers: { "x-titel": encodeURIComponent("Familie Müller") }, body: jpg }) : x.fulfill({ status: 404, contentType: "application/json", body: "{}" }); });
  await page.goto(PAGE("?appbild=" + ID)); await page.waitForFunction(() => window.__plan?.editor.page.background, null, { timeout: 15000 });
  const a = await look(page);
  r.check(`${name}: Bild liegt auf einem eigenen Fotoblatt`, a.kind === "photo" && a.name === "Familie Müller" && a.bg === 800 && a.n === 2, JSON.stringify(a));
  r.check(`${name}: Projekt heißt wie der Kunde`, a.meta === "Familie Müller", a.meta);
  r.check(`${name}: Adresse ist aufgeräumt`, !page.url().includes("appbild"), page.url());
  if (SHOT) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOT}/appbild-${name}.png` }); }
  ok = false; const before = await look(page); await page.waitForTimeout(1500);
  await page.goto(PAGE("?appbild=" + ID)); await page.waitForFunction(() => /nicht geladen/.test(document.getElementById("toast")?.textContent ?? ""), null, { timeout: 15000 });
  const b = await look(page);
  r.check(`${name}: ohne Anmeldung kein leeres Blatt, Hinweis statt Absturz`, b.n === before.n, JSON.stringify(b));
  const n = asked; await page.goto(PAGE("?appbild=../konto")); await page.waitForFunction(() => window.__plan?.detect); await page.waitForTimeout(600);
  r.check(`${name}: falsche Kennung fragt nichts ab`, asked === n);
  await ctx.close();
}
r.check("keine Fehler im Programm", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
