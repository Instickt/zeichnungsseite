/**
 * Besprechung läuft weiter, wenn man in einen anderen Bereich wechselt:
 * Bereich öffnet sich in einem neuen Tab, dort zeigt „Besprechung läuft“ den Weg zurück. Handy: Logo oben rechts.
 * Braucht: Vite (APP_URL) und den Besprechungs-Server lokal (BESPRECHUNG_API).
 */
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.BESPRECHUNG_API ?? "http://127.0.0.1:8787";
const SHOTS = process.env.SHOTS ?? "";
const r = reporter();
const url = (hash = "", q = "") => new URL(`besprechung.html?server=${encodeURIComponent(API)}${q}${hash}`, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const errors = [];

async function run(label, ctxOpts) {
  const ctx = await browser.newContext({ permissions: ["camera", "microphone"], ...ctxOpts });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
  await p.goto(url());
  await p.waitForSelector("#mt-create");
  await p.fill("#mt-title", "Montage-Runde");
  await p.fill("#mt-name", "Marcel");
  await p.click("#mt-create");
  await p.waitForSelector("#mt-join");
  await p.click("#mt-join");
  await p.waitForSelector(".mt-tile");
  r.check(`${label}: Tab-Titel zeigt „●“`, (await p.title()).startsWith("●"));

  // in einen anderen Bereich wechseln
  const opened = ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null);
  if (label === "Handy") {
    await p.click(".m-top-meet .m-icon-btn");
    await p.waitForTimeout(300);
    await p.locator(".m-drawer .m-area", { hasText: "Leitungsplanung" }).first().click();
  } else await p.click("#area-plan");
  const other = await opened;
  r.check(`${label}: Leitungsplanung öffnet sich in einem neuen Tab`, !!other);
  await p.waitForTimeout(500);
  r.check(`${label}: Besprechung läuft im alten Tab weiter`, await p.evaluate(() => !!window.__meet() && !window.__meet().ended) && p.url().includes("besprechung.html"));
  if (other) {
    other.on("pageerror", (e) => errors.push(`${label} Planung: ${e.message}`));
    await other.waitForLoadState("domcontentloaded");
    await other.waitForSelector("#meet-live:not([hidden])", { timeout: 5000 }).catch(() => {});
    r.check(`${label}: Planung zeigt „Besprechung läuft“`, (await other.locator("#meet-live").isVisible()) && (await other.textContent("#meet-live")).includes("Montage-Runde"));
    if (label !== "Handy") r.check(`${label}: Reiter „Besprechung“ mit grünem Punkt`, await other.evaluate(() => document.getElementById("area-meet").classList.contains("live")));
    const box = await other.locator("#meet-live").boundingBox();
    r.check(`${label}: Anzeige ganz auf dem Bildschirm, mind. 40 px hoch`, box && box.x >= 0 && box.x + box.width <= (other.viewportSize().width) && box.height >= 40);
    if (SHOTS) await other.screenshot({ path: `${SHOTS}/tabs-${label}-planung.png` });
    const before = ctx.pages().length;
    await other.click("#meet-live");
    await other.waitForTimeout(400);
    r.check(`${label}: Tipp auf die Anzeige öffnet keinen leeren Tab`, ctx.pages().length === before && p.url().includes("besprechung.html"));
    // Besprechung verlassen → Anzeige verschwindet
    await p.bringToFront();
    await p.click("#mt-leave");
    await other.waitForSelector("#meet-live", { state: "hidden", timeout: 4000 }).catch(() => {});
    r.check(`${label}: nach dem Verlassen verschwindet die Anzeige`, !(await other.locator("#meet-live").isVisible()));
  }
  await ctx.close();
}

await run("PC", { viewport: { width: 1280, height: 800 } });
await run("Handy", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// Handy: Logo rechts oben neben „Besprechung“
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(url());
  await p.waitForSelector(".m-meet-brand");
  const b = await p.locator(".m-meet-brand").boundingBox();
  const t = await p.locator(".m-top-meet .m-title").boundingBox();
  r.check("Handy: Logo „bkbCAD X“ oben rechts neben „Besprechung“", !!b && b.x > t.x + 40 && b.x + b.width <= 390 && Math.abs((b.y + b.height / 2) - (t.y + t.height / 2)) < 12 && b.height >= 44);
  r.check("Handy: Kopfleiste ragt nicht über den Rand", await p.evaluate(() => document.querySelector(".m-top-meet").scrollWidth <= innerWidth));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/tabs-handy-logo.png`, clip: { x: 0, y: 0, width: 390, height: 120 } });
  await ctx.close();
}

r.check("Keine Fehler auf den Seiten", errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
process.exit(r.finish());
