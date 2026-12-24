// Schritt 172: Angebotsseite für Lieferanten – Einstieg auf der Startseite, Anleitung als PDF, Beispiel ausprobieren und zurück.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const r = reporter(), errors = [], url = (f) => new URL(f, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
await Promise.all([false, true].map(async (mobile) => {
  const n = mobile ? "Handy" : "PC", ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 820 } }), p = await ctx.newPage();
  const sent = []; p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`)); p.on("request", (q) => { if (/workers\.dev\/(k|konto)/.test(q.url())) sent.push(q.url()); });
  await p.goto(url("index.html"));
  r.check(`${n}: Weg für Lieferanten steht ohne Scrollen da`, await p.evaluate(() => { const e = document.querySelector("#hero-lief").getBoundingClientRect(); return e.height >= 44 && e.bottom < innerHeight; }));
  if (mobile) { await p.click(".m-top button"); await p.waitForFunction(() => document.documentElement.classList.contains("m-drawer-open")); r.check("Handy: Weg für Lieferanten steht im Menü", await p.isVisible(".m-drawer-lief")); await p.keyboard.press("Escape"); }
  else r.check("PC: Weg für Lieferanten steht in der Kopfzeile", await p.isVisible("#nav-lief"));
  await p.locator("#lief-angebot").scrollIntoViewIfNeeded(); await p.click("#lief-angebot"); await p.waitForSelector(".a-hero h1");
  r.check(`${n}: Startseite führt zum Angebot`, /lieferanten-angebot\.html/.test(p.url()), p.url());
  await p.click(".a-sprung"); await p.waitForFunction(() => { const o = document.querySelector("#verkaufen").getBoundingClientRect(); return o.top < innerHeight / 2 && o.bottom > 0; });
  r.check(`${n}: Hersteller können Produkte anbieten`, await p.evaluate(() => [...document.querySelectorAll("#verkaufen a.k")].map((x) => x.href.split(":")[0]).join() === "mailto,https" && document.documentElement.scrollWidth <= innerWidth));
  await p.evaluate(() => scrollTo(0, 0));
  const look = await p.evaluate(async () => {
    const imgs = [...document.images]; imgs.forEach((i) => (i.loading = "eager")); await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
    return { broken: imgs.filter((i) => !i.naturalWidth).map((i) => i.src), wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll("a, button")].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent) };
  });
  r.check(`${n}: alle Bilder da, nichts zu breit, Knöpfe groß genug`, !look.broken.length && look.wide <= 0 && !look.small.length, JSON.stringify(look));
  const pdf = await ctx.request.get(new URL(await p.locator('a[href$=".pdf"]').first().getAttribute("href"), p.url()).href);
  r.check(`${n}: Anleitung ist ein PDF`, (await pdf.body()).subarray(0, 5).toString() === "%PDF-");
  await p.click("[data-try]"); await p.waitForSelector("#px-hello[open]", { timeout: 30000 }); await p.click("#px-go");
  await p.waitForFunction(() => /[1-9]/.test(document.querySelector("#px-open-order")?.textContent + document.querySelector("#px-list header b")?.textContent));
  await p.evaluate(() => document.querySelector("#px-open-order").click()); await p.waitForSelector("#px-order[open]");
  const foot = await p.textContent("#px-order .px-foot span"), lines = await p.locator("#px-order .px-line").allTextContents();
  r.check(`${n}: Beispiel hat eine fertige Bestellung mit Klimagerät und Konsole`, /^Alles zugeordnet/.test(foot) && lines.some((t) => /Außengerät/.test(t)) && lines.some((t) => /Bodenkonsole/.test(t)), `${foot} ${lines.length}`);
  await p.click("#px-send"); await p.waitForSelector("#px-mail[open]");
  r.check(`${n}: im Beispiel wird nichts verschickt`, /Es wird nichts verschickt/.test(await p.textContent("#px-mail")) && !sent.length, sent.join(" "));
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector("dialog[open]"));
  await p.click("#px-back"); await p.waitForSelector(".a-hero h1");
  await p.goto(url("planung.html")); await p.waitForSelector("#pl-canvas-host");
  r.check(`${n}: danach läuft wieder das normale Programm`, !(await p.$("#px-list")) && !(await p.evaluate(() => document.documentElement.classList.contains("px"))));
  await ctx.close();
}));
r.check("keine Fehler", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
