// Angekündigter Bereich „Aluprofile“: auf jeder Seite sichtbar mit „Coming Soon“, aber nicht anklickbar (PC und Handy);
// die Titelleiste bleibt einzeilig und läuft auch auf kleineren Bildschirmen nicht über.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const PAGES = ["index", "zeichnen", "planung", "baugruppe", "struktur", "kuehllast", "besprechung"];
const errors = [];
await Promise.all(PAGES.map(async (f) => {
  const p = await browser.newPage({ viewport: { width: 1920, height: 800 } });
  p.on("pageerror", (e) => errors.push(`${f}: ${e.message}`));
  await p.goto(new URL(`${f}.html`, BASE).href); await p.waitForTimeout(600);
  const tab = p.locator("#area-profil"), url = p.url();
  r.check(`${f}: Reiter mit „Coming Soon“`, /Aluprofile\s*Coming Soon/.test(await tab.innerText()));
  await tab.click({ force: true });
  r.check(`${f}: Klick öffnet nichts`, p.url() === url && (await tab.getAttribute("href")) === null);
  for (const width of [1920, 1600, 1400, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    r.check(`${f}: Titelleiste passt bei ${width} px`, await p.evaluate(() => { const n = document.querySelector(".bkb-titlebar"); return n.scrollWidth <= n.clientWidth; }));
  }
  await p.close();
}));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const m = await ctx.newPage();
m.on("pageerror", (e) => errors.push(`Handy: ${e.message}`));
await m.goto(new URL("index.html", BASE).href); await m.waitForTimeout(600);
await m.click('.m-icon-btn[aria-label^="Menü: "]');
r.check("Handy: im Menü gesperrt mit „Coming Soon“", (await m.locator(".m-area-soon").isDisabled()) && (await m.locator(".m-area-soon").innerText()).includes("Coming Soon"));
r.check("keine Fehler auf den Seiten", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
