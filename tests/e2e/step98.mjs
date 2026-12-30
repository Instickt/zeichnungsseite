// Browser-Prüfung Schritt 98: Ansicht verschieben mit Strg + linke Maustaste ziehen (Laptop ohne mittlere Maustaste)
// in Leitungsplanung und 2D-Zeichnung; Strg + Klick (ohne Ziehen) wählt weiter mehrere aus.
import { launch, reporter, URL, openApp } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
process.on("uncaughtException", (e) => { console.log("Error " + e.message.split("\n")[0]); R.finish(); process.exit(1); });

// ---------- Leitungsplanung ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(new globalThis.URL("planung.html", URL).href);
  await page.waitForSelector("#pl-panel section");
  await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
  await page.reload();
  await page.waitForSelector("#pl-panel section");
  const center = () => page.evaluate(() => ({ ...window.__plan.canvas.viewport.center }));
  const box = await page.locator("#pl-canvas-host svg.drawing-svg").boundingBox();
  const mx = box.x + box.width / 2, my = box.y + box.height / 2;
  const c0 = await center();
  await page.keyboard.down("Control");
  await page.mouse.move(mx, my); await page.mouse.down(); await page.mouse.move(mx + 120, my + 60, { steps: 6 }); await page.mouse.up();
  await page.keyboard.up("Control");
  const c1 = await center();
  const scale = await page.evaluate(() => window.__plan.canvas.viewport.scale);
  R.check("Leitungsplanung: Strg + Ziehen verschiebt die Ansicht", Math.hypot(c1.x - c0.x, c1.y - c0.y) * scale > 100, JSON.stringify({ c0, c1 }));
  R.check("Leitungsplanung: dabei nichts gezeichnet oder ausgewählt", (await page.evaluate(() => window.__plan.editor.page.elements.length)) === 0);
  R.check("Hinweis nennt Strg + Ziehen", (await page.textContent("#pl-hint")).includes("Strg + Ziehen"));
  R.check("Leitungsplanung: keine Fehler", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

// ---------- 2D-Zeichnung ----------
{
  const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector("svg.drawing-svg");
  const center = () => page.evaluate(() => ({ ...window.__app.canvas.viewport.center }));
  const box = await page.locator("svg.drawing-svg").boundingBox();
  const mx = box.x + box.width / 2, my = box.y + box.height / 2;
  const c0 = await center();
  await page.keyboard.down("Control");
  await page.mouse.move(mx, my); await page.mouse.down(); await page.mouse.move(mx - 150, my + 40, { steps: 6 }); await page.mouse.up();
  await page.keyboard.up("Control");
  const c1 = await center();
  const scale = await page.evaluate(() => window.__app.canvas.viewport.scale);
  R.check("2D-Zeichnung: Strg + Ziehen verschiebt die Ansicht", Math.hypot(c1.x - c0.x, c1.y - c0.y) * scale > 100, JSON.stringify({ c0, c1 }));
  // Strg + Klick ohne Ziehen (mehrere auswählen) prüfen step34/38/40/73/94 weiterhin
  R.check("2D-Zeichnung: keine Fehler", errors.length === 0, errors.join(" | "));
}
await browser.close();
process.exit(R.finish());
