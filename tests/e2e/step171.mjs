// Schritt 171: Übungsheft auf der Startseite, am PC und am Handy
import { chromium } from "playwright-core";
import { statSync } from "node:fs";
import { BASE, reporter } from "./helpers.mjs";

const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const mobile of [false, true]) {
  const n = mobile ? "Handy" : "PC";
  const ctx = await browser.newContext({ acceptDownloads: true, ...(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }) });
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(new URL("index.html", BASE).href);
  const box = await p.locator("#heft-laden").boundingBox();
  r.check(`${n}: Knopf groß genug für den Finger`, box.height >= 44, String(box.height));
  r.check(`${n}: Stand und Umfang stehen darunter`, /\d+ Aufgaben, \d+ Seiten, .*Stand \d\d\.\d\d\.\d{4}/.test(await p.textContent("#heft-info")));
  await p.locator("#heft-bild").scrollIntoViewIfNeeded();
  r.check(`${n}: Titelbild lädt`, await p.waitForFunction(() => document.querySelector("#heft-bild img").naturalWidth > 0, null, { timeout: 5000 }).then(() => true, () => false));
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("#heft-laden")]);
  r.check(`${n}: PDF wird geladen`, d.suggestedFilename() === "bkbCADX-Uebungsheft.pdf" && statSync(await d.path()).size > 1e6);
  r.check(`${n}: nichts ragt seitlich heraus`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  r.check(`${n}: keine Skriptfehler`, !errors.length, errors.join(" | "));
  if (process.env.BILD) await p.locator("#lernen").screenshot({ path: `${process.env.BILD}-${n}.png` });
  await ctx.close();
}
await browser.close();
process.exit(r.finish());
