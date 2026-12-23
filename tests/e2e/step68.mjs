// Browser-Prüfung Schritt 68: Impressum, Datenschutz, Widerrufsbelehrung auf allen Seiten; keine Cookies.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
const base = page.url().replace(/[^/]*$/, "");
for (const p of ["index.html", "zeichnen.html", "planung.html", "kuehllast.html"]) {
  await page.goto(base + p);
  await page.waitForTimeout(800);
  await page.locator("a[data-legal=impressum]").scrollIntoViewIfNeeded();
  const info = await page.evaluate(() => {
    const ls = ["impressum", "datenschutz", "widerruf"].map((k) => document.querySelector(`a[data-legal=${k}]`));
    const vis = ls.every((a) => { if (!a) return false; const r = a.getBoundingClientRect(); return r.width > 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && getComputedStyle(a).visibility !== "hidden"; });
    return { vis, hrefs: ls.map((a) => a?.href), targets: ls.map((a) => a?.target), cookie: document.cookie };
  });
  R.check(`${p}: Impressum, Datenschutz, Widerrufsbelehrung sichtbar`, info.vis, JSON.stringify(info));
  R.check(`${p}: jeder Verweis führt auf seine eigene Seite bei shop-bkb.de (neuer Tab)`, info.hrefs.join() === ["impressum", "datenschutz", "widerruf"].map((k) => "https://www.shop-bkb.de/" + k).join() && info.targets.every((t) => t === "_blank"));
  R.check(`${p}: keine Cookies gesetzt`, info.cookie === "" && (await page.context().cookies()).length === 0);
  const r = await page.locator("a[data-legal=impressum]").boundingBox();
  await page.screenshot({ path: `test-results/step68-fuss-${p.replace(".html", "")}.png`, clip: { x: 0, y: Math.max(0, r.y - 30), width: 1400, height: 70 } });
}
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
