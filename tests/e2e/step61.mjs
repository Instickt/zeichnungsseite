// Browser-Prüfung Schritt 61: Auf dem Handy erscheint die Desktop-Ansicht (feste Breite 1400 px).
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const page = await ctx.newPage();
for (const p of ["index.html", "zeichnen.html", "planung.html", "kuehllast.html"]) {
  await page.goto(new URL(p, BASE).href);
  await page.waitForLoadState("load");
  const w = await page.evaluate(() => window.innerWidth);
  R.check(`${p}: Handy zeigt Desktop-Breite (1400 px)`, w === 1400, String(w));
  if (p === "zeichnen.html") await page.screenshot({ path: "test-results/step61-handy-desktop.png" });
}
await browser.close();
process.exit(R.finish());
