// Schritt 108: WhatsApp-Knopf bei allen Einladungslinks (Mindmap-Raum, Besprechung, kurzer Teilen-Link).
// Prüft: Knopf da, Text enthält den vollständigen Link, Links mit Schlüssel gehen nie über eine Webadresse,
// am Handy passt alles in die Breite. Mindmap-Raum braucht den Raum-Server (siehe step102), der Rest ist nachgestellt.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "";
const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
for (const [name, opts] of [["PC", { viewport: { width: 1280, height: 800 } }], ["Handy", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => { localStorage.setItem("bkbcadx.live.name", "Marcel"); window.open = (u) => { window.__opened = u; return null; }; });
  await ctx.route(/workers\.dev/, (route) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors })
    : route.fulfill({ status: 201, headers: cors, contentType: "application/json", body: JSON.stringify({ id: "Abcdefgh1234", title: "Besprechung", count: 0, max: 6 }) }));
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  const app = [];
  const cdp = await ctx.newCDPSession(p); await cdp.send("Page.enable");
  cdp.on("Page.frameRequestedNavigation", (e) => app.push(e.url)); cdp.on("Page.frameScheduledNavigation", (e) => app.push(e.url));
  const fits = (sel) => p.$$eval(sel, (l) => l.length > 0 && l.every((b) => { const q = b.getBoundingClientRect(); return q.width > 40 && q.left >= 0 && q.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; }));

  // Besprechung (Link ohne Schlüssel → wa.me)
  await p.goto(new URL("besprechung.html#r=Abcdefgh1234&l=0123456789abcdefXYZ", BASE).href);
  await p.waitForSelector("#mt-wa");
  await p.click("#mt-wa");
  const u = new URL(await p.evaluate(() => window.__opened));
  r.check(`${name}: Besprechung öffnet WhatsApp mit dem ganzen Link`, u.host === "wa.me" && u.searchParams.get("text").endsWith("besprechung.html#r=Abcdefgh1234"));
  r.check(`${name}: Besprechung-Knöpfe passen in die Breite`, await fits(".mt-linkbtns button:not([hidden])"));
  if (SHOT) await p.screenshot({ path: `${SHOT}/wa-besprechung-${name}.png` });

  // Mindmap-Raum (Link mit Schlüssel → nur an die App)
  await p.goto(new URL("struktur.html", BASE).href);
  await p.waitForFunction(() => window.__sm);
  await p.evaluate(() => { document.querySelector("#sm-new-dialog")?.close(); document.querySelector("#sm-live").click(); });
  await p.click("#live-create"); await p.waitForSelector("[data-wa=live-link-edit]");
  r.check(`${name}: Mindmap-Raum: WhatsApp-Knöpfe an beiden Links, passen in die Breite`, (await p.$$("[data-wa]")).length === 2 && await fits("[data-wa]"));
  const link = await p.inputValue("#live-link-edit");
  if (SHOT) await p.screenshot({ path: `${SHOT}/wa-raum-${name}.png` });
  app.length = 0;
  await p.click("[data-wa=live-link-edit]"); await p.waitForTimeout(400);
  r.check(`${name}: Mindmap-Raum geht nur an die WhatsApp-App`, app.length > 0 && app.every((x) => x.startsWith("whatsapp://send?text=") && decodeURIComponent(x).endsWith(link)));
  r.check(`${name}: Seite und Raum bleiben offen`, await p.evaluate(() => !!window.__sm.live?.online));
  r.check(`${name}: keine Fehler`, errors.length === 0, errors.join(" | "));
  await ctx.close();
}
await browser.close();
process.exit(r.finish());
