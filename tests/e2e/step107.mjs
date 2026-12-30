// Schritt 107: Alle Pop-ups stehen fest und lassen sich nur am Griff verschieben (Maus: auch Kopfzeile) – Handy mit ECHTEN Finger-Gesten
// (über die Browser-Schnittstelle, nicht als nachgemachte Ereignisse: sonst fällt nicht auf, wenn der Browser die Geste zum Scrollen übernimmt).
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const r = reporter();
const SHOT = process.env.SHOT_DIR ?? "";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const PAGES = ["index.html", "zeichnen.html", "planung.html", "gebaeude.html", "baugruppe.html", "struktur.html", "kuehllast.html", "besprechung.html", "ansicht.html"];
const errors = [];

async function open(mobile, file) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${file}: ${e.message}`));
  await p.goto(new URL(file, BASE).href); await p.waitForTimeout(700);
  p.mobil = mobile;
  const cdp = await ctx.newCDPSession(p);
  p.drag = async (x, y, dx, dy) => {
    if (!mobile) { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 10 }); await p.mouse.up(); return; }
    const t = (type, a, b) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: a, y: b }] });
    await t("touchStart", x, y);
    for (let i = 1; i <= 10; i++) { await t("touchMove", x + (dx * i) / 10, y + (dy * i) / 10); await p.waitForTimeout(12); }
    await t("touchEnd");
  };
  return { p, ctx };
}
/** Punkt auf Überschrift/Kopfzeile, sonst auf einer freien Stelle des Fensters */
const grip = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel), b = el.getBoundingClientRect();
  const bad = "input, textarea, select, button, a, label, canvas, svg";
  const at = (x, y) => { const t = document.elementFromPoint(x, y); return t && el.contains(t) && !t.closest(bad) ? t : null; };
  let free = null;
  for (let y = Math.max(1, b.top + 4); y < Math.min(innerHeight - 1, b.bottom - 3); y += 5) for (let x = Math.max(1, b.left + 4); x < Math.min(innerWidth - 1, b.right - 3); x += 9) {
    const t = at(x, y); if (!t) continue;
    if (t.closest("h1,h2,h3,h4,header,.sheet-head,.w3-pw-head,.w3-pop-head")) return { x, y };
    free ??= { x, y };
  }
  return free;
}, sel);
const pos = (p, sel) => p.$eval(sel, (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y }; });
async function moves(p, sel) {
  // 1. Wischen im Fenster: am Handy darf sich nichts bewegen
  const g = await grip(p, sel), a = await pos(p, sel);
  if (g && p.mobil) { await p.drag(g.x, g.y, 36, g.y > 420 ? -70 : 70); const c = await pos(p, sel); if (Math.abs(c.x - a.x) > 1 || Math.abs(c.y - a.y) > 1) return "Wischen im Fenster verschiebt es"; }
  // 2. Am Griff folgt es dem Finger bzw. der Maus
  const k = await p.evaluate((sel) => { const e = document.querySelector(sel), q = e.querySelector(":scope > .pop-griff"); if (!q) return null; if (getComputedStyle(q).display === "none") return "voll"; const b = q.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + (q.classList.contains("innen") ? 8 : 20); return q.contains(document.elementFromPoint(x, y)) ? { x, y } : "verdeckt"; }, sel);
  if (k === "voll") return "";
  if (!k || k === "verdeckt") return "Griff " + (k ?? "fehlt");
  const dy = k.y > 420 ? -70 : 70;
  await p.drag(k.x, k.y, 36, dy); const b = await pos(p, sel);
  return Math.abs(b.x - a.x - 36) < 4 && Math.abs(b.y - a.y - dy) < 4 ? "" : `dx=${Math.round(b.x - a.x)} dy=${Math.round(b.y - a.y)} statt 36/${dy}`;
}

for (const mobile of [false, true]) for (const file of PAGES) {
  const { p, ctx } = await open(mobile, file);
  const ids = await p.evaluate(() => [...document.querySelectorAll("dialog")].map((d, i) => { d.dataset.t = String(i); return d.id || d.className || String(i); }));
  const bad = []; let n = 0;
  for (let i = 0; i < ids.length; i++) {
    const sel = `dialog[data-t="${i}"]`;
    const ok = await p.evaluate((s) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const d = document.querySelector(s); if (!d || !d.childElementCount) return false; d.showModal(); return d.getBoundingClientRect().height > 40; }, sel);
    if (!ok) continue;
    await p.waitForTimeout(60); n++;
    const why = await moves(p, sel); if (why) bad.push(`${ids[i]}: ${why}`);
  }
  r.check(`${mobile ? "Handy" : "PC"} ${file}: alle ${n} Dialoge verschiebbar`, bad.length === 0, bad.join(" | "));
  await ctx.close();
}

// ---------- Fenster an der Arbeitsstelle, über echte Bedienung geöffnet ----------
for (const mobile of [false, true]) {
  const w = mobile ? "Handy" : "PC";
  const { p, ctx } = await open(mobile, "zeichnen.html");
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); });
  await p.evaluate(() => document.querySelector('[data-tool="rect"]')?.click());
  const s = await p.$eval(".drawing-svg", (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  await p.drag(s.x + s.w * .45, s.y + s.h * .3, s.w * .25, s.h * .2);
  const shown = await p.waitForSelector("#h2d-pop", { state: "visible", timeout: 4000 }).then(() => true, () => false);
  r.check(`${w}: Fenster „Wie hoch?“ offen`, shown);
  if (shown) { await p.waitForTimeout(200); const why = await moves(p, "#h2d-pop"); r.check(`${w}: Fenster „Wie hoch?“ verschiebbar`, !why, why); if (SHOT) await p.screenshot({ path: `${SHOT}/popup-${mobile ? "handy" : "pc"}.png` }); }
  await ctx.close();
}
for (const mobile of [false, true]) {
  const { p, ctx } = await open(mobile, "planung.html");
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.getElementById("pl-devices").click(); });
  await p.waitForTimeout(300);
  const why = await moves(p, "#pl-devlist"); r.check(`${mobile ? "Handy" : "PC"}: Geräte-Fenster (Leitungsplan) verschiebbar`, !why, why);
  await ctx.close();
}
{
  // Handy: lange Fenster scrollen weiterhin, wenn man im Inhalt wischt
  const { p, ctx } = await open(true, "struktur.html");
  const res = await p.evaluate(() => { const d = document.createElement("dialog"); d.id = "lang"; d.style.cssText = "max-height:300px;overflow:auto"; d.innerHTML = "<h2>Lang</h2>" + "<p>Zeile</p>".repeat(60); document.querySelectorAll("dialog[open]").forEach((x) => x.close()); document.body.append(d); d.showModal(); const b = d.querySelectorAll("p")[4].getBoundingClientRect(); return { x: b.x + 30, y: b.y + 5 }; });
  const a = await pos(p, "#lang"); await p.drag(res.x, res.y, 0, -90); await p.waitForTimeout(200);
  const b = await pos(p, "#lang");
  r.check("Handy: Wischen im Inhalt scrollt, das Fenster bleibt stehen", (await p.$eval("#lang", (e) => e.scrollTop)) > 30 && a.y === b.y);
  await ctx.close();
}
r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
