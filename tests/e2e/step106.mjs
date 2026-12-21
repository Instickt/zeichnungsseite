// Schritt 106: Hotfix – jedes Pop-up lässt sich mit Maus und Finger ein Stück verschieben.
// Getestet am Dialog „Womit möchtest du starten?" (Mindmap): Kopfzeile ziehen → Fenster wandert,
// Knöpfe/Felder ziehen NICHT, Finger (touch) geht genauso, und beim Wiederöffnen steht es zentriert.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const SHOT = process.env.SHOT_DIR ?? "";
const PAGE = new URL("struktur.html", BASE).href;
const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(PAGE); await page.waitForFunction(() => window.__sm);
await page.waitForSelector("#sm-new-dialog[open]");

const box = async (sel) => page.$eval(sel, (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
const transform = (sel) => page.$eval(sel, (el) => el.style.transform || "");

// ---------- Maus: an der Kopfzeile ziehen ----------
const before = await box("#sm-new-dialog");
const head = await page.$eval("#sm-new-dialog h2", (el) => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
await page.mouse.move(head.x, head.y);
await page.mouse.down();
await page.mouse.move(head.x + 180, head.y + 110, { steps: 8 });
await page.mouse.up();
const after = await box("#sm-new-dialog");
r.check("Pop-up folgt der Maus (nach rechts)", Math.abs((after.x - before.x) - 180) < 12, `dx=${(after.x - before.x).toFixed(0)}`);
r.check("Pop-up folgt der Maus (nach unten)", Math.abs((after.y - before.y) - 110) < 12, `dy=${(after.y - before.y).toFixed(0)}`);
r.check("Versatz wird als transform gesetzt", /translate/.test(await transform("#sm-new-dialog")));
if (SHOT) await page.screenshot({ path: `${SHOT}/popups-verschieben.png` });

// ---------- Knopf ziehen verschiebt NICHT (Bedienen bleibt heil) ----------
await page.evaluate(() => { const d = document.getElementById("sm-new-dialog"); d.style.transform = ""; });
const b2 = await box("#sm-new-dialog");
const btn = await page.$eval("#sm-new-cancel", (el) => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
await page.mouse.move(btn.x, btn.y); await page.mouse.down(); await page.mouse.move(btn.x + 120, btn.y + 80, { steps: 6 }); await page.mouse.up();
const b3 = await box("#sm-new-dialog");
r.check("Ziehen an einem Knopf verschiebt das Fenster NICHT", Math.abs(b3.x - b2.x) < 6 && Math.abs(b3.y - b2.y) < 6);

// ---------- Finger (Touch) verschiebt genauso ----------
await page.evaluate(() => { const d = document.getElementById("sm-new-dialog"); d.style.transform = ""; });
const t0 = await box("#sm-new-dialog");
const moved = await page.evaluate(() => {
  const d = document.getElementById("sm-new-dialog");
  const h = d.querySelector("h2").getBoundingClientRect();
  const x = h.x + h.width / 2, y = h.y + h.height / 2;
  const ev = (type, cx, cy) => d.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", clientX: cx, clientY: cy, bubbles: true, cancelable: true, button: 0 }));
  ev("pointerdown", x, y); ev("pointermove", x + 90, y + 60); ev("pointerup", x + 90, y + 60);
  return d.style.transform;
});
const t1 = await box("#sm-new-dialog");
r.check("Finger verschiebt das Fenster", /translate/.test(moved) && Math.abs((t1.x - t0.x) - 90) < 14, `dx=${(t1.x - t0.x).toFixed(0)}`);

// ---------- Beim Wiederöffnen steht das Fenster wieder mittig ----------
await page.evaluate(() => { const d = document.getElementById("sm-new-dialog"); d.close(); d.showModal(); });
await page.waitForTimeout(80);
r.check("Wieder geöffnet: Versatz ist zurückgesetzt (mittig)", (await transform("#sm-new-dialog")) === "");

r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
