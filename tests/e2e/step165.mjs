// Schritt 165: Beim Laden springt nichts (Handy und PC), andere Bereiche werden vorgeladen, große Fenster im Leitungsplan laden erst bei Bedarf,
// Mindmap: Markieren zeichnet nur die betroffenen Themen neu und sieht genauso aus wie ein ganz neu gezeichneter Plan.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
skipStartChoice(browser);
const SIZES = { Handy: { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }, PC: { viewport: { width: 1366, height: 820 } }, "PC groß": { viewport: { width: 1920, height: 1000 } } };
const watch = (p, n) => p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
for (const [n, size] of Object.entries(SIZES)) for (const page of ["index", "zeichnen", "baugruppe", "planung", "struktur", "kuehllast", "besprechung"]) {
  const ctx = await browser.newContext(size), p = await ctx.newPage(); watch(p, `${n} ${page}`);
  // Programm kommt spät an, wie bei langsamem Netz: Die Seite steht dann schon da
  await p.route(/\.js(\?|$)/, async (q) => { await new Promise((ok) => setTimeout(ok, 250)); await q.continue().catch(() => {}); });
  await p.addInitScript(() => { window.__cls = 0; window.__who = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__cls += e.value; window.__who.push(...e.sources.map((s) => s.node?.id || s.node?.className?.toString?.() || s.node?.nodeName)); } }).observe({ type: "layout-shift", buffered: true }); });
  await p.goto(new URL(`${page}.html`, BASE).href); await p.waitForTimeout(1500);
  const { c, w } = await p.evaluate(() => ({ c: window.__cls, w: window.__who.slice(0, 6).join(", ") }));
  r.check(`${n}: ${page} springt beim Laden nicht`, c < 0.05, `${c.toFixed(3)} ${w}`);
  if (n === "Handy") r.check(`${n}: ${page} fertig aufgebaut`, await p.evaluate(() => document.body.classList.contains("m-ready") && !!document.querySelector(".m-top")));
  await ctx.close();
}
{
  const ctx = await browser.newContext(SIZES.Handy), p = await ctx.newPage(); watch(p, "Startseite");
  await p.goto(new URL("index.html", BASE).href);
  const apps = await p.$$eval(".m-apps .m-app", (l) => l.map((a) => [a.getAttribute("href"), !!a.querySelector("svg"), a.getBoundingClientRect().height >= 44, !!document.querySelector(`.pillar[href="${a.getAttribute("href")}"]`)]));
  r.check("Handy: Startseite zeigt alle sieben Bereiche als Symbole", apps.length === 7 && apps.every(([, svg, big, card]) => svg && big && card), JSON.stringify(apps));
  await p.waitForFunction(() => performance.getEntriesByType("resource").some((e) => /\/planung-[^/]*\.js/.test(e.name)), null, { timeout: 20000 }).then(() => r.check("Startseite lädt andere Bereiche im Hintergrund vor", true), () => r.check("Startseite lädt andere Bereiche im Hintergrund vor", false));
  await ctx.close();
  const d = await browser.newContext(SIZES.PC), q = await d.newPage(); watch(q, "PC Startseite"); await q.goto(new URL("index.html", BASE).href);
  r.check("PC: Symbole nur am Handy", !(await q.isVisible(".m-apps"))); await d.close();
}
{
  const ctx = await browser.newContext(SIZES.PC), p = await ctx.newPage(), urls = []; p.on("request", (q) => urls.push(q.url())); watch(p, "Leitungsplan");
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.editor);
  r.check("Leitungsplan: große Fenster laden nicht beim Öffnen", !urls.some((u) => /salesView|exportView|assemblyView/.test(u)));
  for (const [btn, dlg] of [["pl-bom-open", "pl-bom"], ["pl-export-open", "pl-export"], ["pl-asm-open", "pl-asm"], ["pl-sales-open", "pl-sales"], ["kp-open-btn", "kp-dlg"], ["ks-open-btn", "ks-dlg"]]) {
    await p.evaluate((b) => { const x = document.getElementById(b); x.click(); x.click(); }, btn);
    const ok = await p.waitForSelector(`#${dlg}[open]`, { timeout: 10000 }).then(() => true, () => false);
    r.check(`Leitungsplan: ${dlg} öffnet`, ok); await p.evaluate((d) => document.getElementById(d)?.close(), dlg);
  }
  await ctx.close();
}
{
  const ctx = await browser.newContext(SIZES.PC), p = await ctx.newPage(); watch(p, "Mindmap");
  await p.goto(new URL("struktur.html", BASE).href); await p.waitForFunction(() => window.__sm);
  for (const view of ["mindmap", "struktur", "roadmap", "fishbone"]) {
    const same = await p.evaluate((view) => {
      const sm = window.__sm; sm.setView(view);
      const ids = [...document.querySelectorAll(".sm-node")].map((g) => g.dataset.id), look = () => [document.querySelector(".sm-nodes").innerHTML, [...document.querySelectorAll(".sm-ol-row")].map((x) => x.getAttribute("aria-selected")).join()].join("|").replace(/ style="(transition|transform)[^"]*"| sm-born/g, "").replace(/ style=""/g, "");
      for (const id of [ids[1], ids[ids.length - 1], null, ids[2]]) { sm.select(id); const fast = look(); const json = JSON.stringify(sm.doc); sm.load(json); sm.select(id); if (fast !== look()) return `${id}`; }
      return "";
    }, view);
    r.check(`Mindmap (${view}): Markieren sieht aus wie neu gezeichnet`, same === "", same);
  }
  await ctx.close();
}
r.check("keine Fehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
