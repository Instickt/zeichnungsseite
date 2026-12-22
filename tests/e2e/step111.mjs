// Schritt 111: Maßstab – nach dem Nachziehen (oder Antippen von Anfang und Ende) fragt immer ein Fenster nach der Länge,
// auch wenn die Seitenleiste am PC ausgeblendet ist.
import { chromium, devices } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), PAGE = new URL("planung.html", BASE).href, PLAN = new URL("./assets/wohnhaus.png", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
const errors = [];
for (const [name, side, how] of [["PC, Leiste offen", true, "ziehen"], ["PC, Leiste zu", false, "ziehen"], ["PC, zwei Klicks", false, "tippen"], ["Handy", true, "tippen"]]) {
  const phone = name === "Handy";
  const ctx = await browser.newContext(phone ? devices["Pixel 7"] : { viewport: { width: 1500, height: 860 } }), p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(PAGE); await p.waitForFunction(() => window.__plan);
  if (!side) await p.evaluate(() => document.getElementById("pl-panel-toggle").click());
  await p.setInputFiles("#pl-file-bg", PLAN);
  await p.waitForFunction(() => window.__plan.tool === "calibrate" && window.__plan.editor.page.background);
  await p.waitForTimeout(500);
  const box = await p.locator("#pl-canvas-host").boundingBox(), y = box.y + box.height * 0.35, x1 = box.x + box.width * 0.25, x2 = box.x + box.width * 0.75;
  const line = async () => {
    if (phone) { await p.touchscreen.tap(x1, y); await p.waitForTimeout(400); await p.touchscreen.tap(x2, y); }
    else if (how === "tippen") { await p.mouse.click(x1, y); await p.waitForTimeout(400); await p.mouse.click(x2, y); }
    else { await p.mouse.move(x1, y); await p.mouse.down(); await p.mouse.move(x1 + 80, y); await p.mouse.move(x2, y); await p.mouse.up(); }
    await p.waitForTimeout(300);
  };
  const pop = p.locator("#pl-cal-pop");
  await line();
  r.check(`${name}: Fenster fragt nach der Länge`, await pop.isVisible());
  const b = await pop.boundingBox(), v = p.viewportSize();
  r.check(`${name}: Fenster ganz auf dem Bildschirm`, b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height);
  if (!phone) {
    r.check(`${name}: gleich lostippen möglich`, await p.evaluate(() => document.activeElement.id === "pl-cal-pop-len"));
    await p.keyboard.press("Escape");
    r.check(`${name}: Esc schließt das Fenster`, await pop.count() === 0);
    await line();
  }
  await p.click("#pl-cal-pop-ok");
  r.check(`${name}: leere Länge wird gemeldet`, !!(await pop.locator(".pl-cal-err").textContent()).trim());
  await p.fill("#pl-cal-pop-len", "8,5"); await p.click("#pl-cal-pop-ok"); await p.waitForTimeout(400);
  r.check(`${name}: Maßstab übernommen, Fenster zu`, await pop.count() === 0 && /8,5 m/.test(await p.evaluate(() => window.__plan.editor.page.calibration?.note ?? "")));
  await ctx.close();
}
r.check("keine Skriptfehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
