// Schritt 170: Erklärvideos auf der Startseite, in der Hilfe der Leitungsplanung und beim Start am Handy
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errors = [];
for (const mobile of [false, true]) {
  const n = mobile ? "Handy" : "PC";
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
  const plays = () => p.waitForFunction(() => { const v = document.querySelector(".clip-win video"); return v && v.currentTime > 0.2; }, null, { timeout: 8000 }).then(() => true, () => false);
  await p.goto(new URL("index.html", BASE).href);
  r.check(`${n}: acht Videos auf der Startseite`, (await p.locator("#lernen .clip").count()) === 8);
  await p.click('#lernen [data-clip="laenge"]');
  r.check(`${n}: Video läuft im Fenster`, await plays());
  const box = await p.locator(".clip-win").boundingBox(), size = p.viewportSize();
  r.check(`${n}: Fenster passt ins Bild`, box.y >= 0 && box.x >= 0 && box.y + box.height <= size.height + 1 && box.x + box.width <= size.width + 1);
  await p.click(".clip-x");
  r.check(`${n}: Schließen räumt das Video weg`, await p.waitForSelector(".clip-win", { state: "detached", timeout: 2000 }).then(() => true, () => false));
  await p.goto("about:blank"); await p.goto(new URL("index.html#video=zoll", BASE).href);
  r.check(`${n}: Verweis #video=zoll öffnet das Video (Start mit Ton erst nach einem Tipp)`, await p.waitForSelector('.clip-win video[src^="blob:"]', { timeout: 8000 }).then(() => true, () => false));
  await p.goto(new URL("planung.html", BASE).href);
  if (mobile) {
    await p.click('#pl-start-choice [data-clip="handy"]');
    r.check("Handy: Video beim Start der Leitungsplanung", await plays());
    await p.click(".clip-x");
    r.check("Handy: Auswahl beim Start bleibt offen", await p.locator("#pl-start-choice").isVisible());
  } else {
    r.check("PC: Videos über „Schritt für Schritt“", (await p.locator(".clip-help .clip").count()) === 2);
    await p.click('[data-ptool="pipe"]');
    r.check("PC: passende Videos bei Klimaleitung", (await p.locator("#pl-cmdhelp .clip").count()) === 2 && (await p.locator(".clip-help").count()) === 0);
  }
  for (const [file, id, host] of [["zeichnen.html#3d", "bauteil", "#w3-guide"], ["baugruppe.html", "schrauben", "#asm-guide"], ["struktur.html", "mindmap", "#sm-guide"], ["kuehllast.html", "kuehllast", "#kl-form"]]) {
    await p.goto("about:blank"); await p.goto(new URL(file, BASE).href);
    const b = p.locator(`${host} [data-clip="${id}"]`); await b.waitFor({ state: "attached", timeout: 15000 });
    await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
    if (mobile && id !== "kuehllast") await p.click(".m-info-btn");
    await b.click({ timeout: 8000 });
    r.check(`${n}: Video in ${file} läuft`, await plays());
  }
  await ctx.close();
}
r.check("Keine Skriptfehler", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
