/**
 * Startseite, freie Streifen: links die Besprechung (starten, steuern, einlassen, beenden), rechts die Mindmap als Roadmap.
 * Braucht: Vite (APP_URL) und den Besprechungs-Server lokal (BESPRECHUNG_API). Bilder mit SHOTS=<Ordner>.
 */
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.BESPRECHUNG_API ?? "http://127.0.0.1:8787", SHOTS = process.env.SHOTS ?? "";
const r = reporter(), errors = [];
const home = new URL(`index.html?server=${encodeURIComponent(API)}`, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const context = async (o) => { const c = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"], ...o }); c.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message))); return c; };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const seen = (p, sel, ms = 8000) => p.waitForSelector(sel, { timeout: ms }).then(() => true, () => false);
const pressed = (p, id, v) => seen(p, `${id}[aria-pressed="${v}"]`);
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const t = (id, text, x = {}, children = []) => ({ id, text, children, ...x });
const mindmap = (dated) => { const d = (x) => (dated ? x : {}); return { app: "bkbcadx-struktur", version: 1, title: "Klimaanlage Büro", view: "mindmap", root: t("r", "Klimaanlage Büro", {}, [
  t("b1", "Planung", {}, [t("a1", "Angebot an Kunden", d({ end: day(-4) })), t("a2", "Leitungsweg festlegen", d({ start: day(-2), end: day(6) }))]),
  t("b2", "Material", {}, [t("a3", "Geräte bestellen", d({ start: day(12) }))]),
  t("b3", "Montage", {}, [t("a4", "Geräte montieren", d({ start: day(19), end: day(21) })), t("a5", "Abnahme vor Ort", d({ end: day(41) }))]),
]) }; };

/* ---------- PC: Besprechung von links steuern ---------- */
{
  const ctx = await context({ viewport: { width: 1904, height: 960 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const p = await ctx.newPage(); await p.goto(home);
  const [l, m, right] = await p.evaluate(() => ["home-meet", "hero-title", "home-road-side"].map((id) => { const e = document.getElementById(id), b = (id === "hero-title" ? e.closest(".hero") : e).getBoundingClientRect(); return { x: b.x, r: b.right, y: b.y }; }));
  r.check("Besprechung links und Mindmap rechts neben dem Inhalt, oben bündig", l.x >= 0 && l.r <= m.x && right.x >= m.r && right.r <= 1904 && l.y === m.y && right.y === m.y, JSON.stringify([l, m, right]));
  r.check("Ohne Mindmap: nur „Mindmap“ zum Anlegen", (await p.getAttribute("#home-road-side", "data-art")) === "leer" && (await p.innerText("#home-road-side")).replace(/\s+/g, " ").trim() === "Mindmap Mindmap anlegen");
  await p.click("#hm-start");
  r.check("Ohne Namen: Hinweis statt Start", (await p.textContent(".hm-note")).includes("Namen") && ctx.pages().length === 1);
  await p.fill("#hm-link", "quatsch"); await p.click("#hm-join");
  r.check("Falscher Link: Hinweis", (await p.textContent(".hm-note")).includes("kein Einladungslink"));
  await p.fill("#hm-name", "Marcel"); await p.fill("#hm-title", "Montage Büro");
  const [meet] = await Promise.all([ctx.waitForEvent("page"), p.click("#hm-start")]);
  r.check("Start: Besprechung läuft in eigenem Tab, man ist gleich drin", await seen(meet, "#mt-bar") && (await meet.title()).includes("Montage Büro"));
  r.check("Startseite bleibt offen und zeigt die laufende Besprechung", await seen(p, "#hm-mic") && (await p.innerText("#home-meet")).includes("Montage Büro") && !(await p.isVisible("#meet-live")));
  r.check("Mikro an", await pressed(p, "#hm-mic", true));
  await p.click("#hm-mic");
  r.check("Mikro von der Startseite aus", await pressed(p, "#hm-mic", false) && await meet.evaluate(() => window.__meet().mic.enabled === false));
  await p.click("#hm-mic");
  r.check("Mikro wieder an", await pressed(p, "#hm-mic", true) && await meet.evaluate(() => window.__meet().mic.enabled));
  await p.click("#hm-cam");
  r.check("Kamera von der Startseite an", await pressed(p, "#hm-cam", true) && await meet.evaluate(() => !!window.__meet().cam));
  await p.click("#hm-cam"); await pressed(p, "#hm-cam", false);
  await p.click("#hm-copy"); await seen(p, ".hm-note:not([hidden])");
  const link = await p.evaluate(() => navigator.clipboard.readText());
  r.check("Einladungslink kopiert, ohne Leitungs-Code", /besprechung\.html#r=[A-Za-z0-9]+$/.test(link), link);

  const other = await context({ viewport: { width: 1000, height: 700 } }), g = await other.newPage();
  await g.goto(link.replace("besprechung.html", `besprechung.html?server=${encodeURIComponent(API)}`));
  await g.fill("#mt-lobby-name", "Kim"); await g.click("#mt-join");
  r.check("Wartender Gast erscheint links", await seen(p, ".hm-wait") && (await p.textContent(".hm-wait")).includes("Kim"));
  await shot(p, "warteraum");
  await p.click(".hm-wait .hm-green");
  r.check("Einlassen von der Startseite", await seen(g, "#mt-bar") && await seen(p, "#hm-mute") && (await p.locator(".hm-people li").count()) === 2);
  await g.click("#mt-hand");
  r.check("Melden wird links angezeigt", await p.waitForFunction(() => document.querySelector(".hm-people").textContent.includes("meldet sich"), null, { timeout: 5000 }).then(() => true, () => false));

  await p.evaluate((d) => localStorage.setItem("bkbcadx.struktur.v1", JSON.stringify(d)), mindmap(true));
  await p.reload();
  r.check("Nach dem Neuladen wieder da", await seen(p, "#hm-mic"));
  r.check("Roadmap mit 5 Terminen, Heute, überfällig und läuft", (await p.locator(".hr-item").count()) === 5 && (await p.locator(".hr-now").count()) === 1 && (await p.locator(".hr-item.late").count()) === 1 && (await p.locator(".hr-item.runs").count()) === 1);
  r.check("Waagerechte Roadmap nicht doppelt", !(await p.isVisible("#home-roadmap")));
  await p.waitForTimeout(500); await shot(p, "pc-live");
  await p.click("#hm-leave");
  r.check("Leitung mit Gästen: erst fragen", await p.isVisible("#hm-leave-all") && await p.isVisible("#hm-leave-me"));
  await p.click("#hm-leave-all");
  r.check("Für alle beendet, Kasten wieder zum Starten", await seen(p, "#hm-start") && await seen(g, ".mt-end"));
  r.check("Tab der Besprechung ist zu", await (async () => { for (let i = 0; i < 30 && !meet.isClosed(); i++) await p.waitForTimeout(100); return meet.isClosed(); })());
  await shot(p, "pc-roadmap");

  // Mindmap in einem anderen Tab geändert: ohne Termine nur die Mindmap
  const q = await ctx.newPage(); await q.goto(new URL("ansicht.html", BASE).href).catch(() => {});
  await q.evaluate((d) => localStorage.setItem("bkbcadx.struktur.v1", JSON.stringify(d)), mindmap(false)); await q.close();
  r.check("Ohne Termine: Mindmap mit ihren Ästen", await seen(p, '#home-road-side[data-art="mindmap"]') && (await p.locator(".hr-map li").count()) === 3);
  if (SHOTS) await p.locator("#home-road-side").screenshot({ path: `${SHOTS}/mindmap.png` });
  await p.evaluate((d) => localStorage.setItem("bkbcadx.struktur.v1", JSON.stringify(d)), mindmap(true)); await p.reload();
  await p.click("#hr-open"); await p.waitForFunction(() => window.__sm);
  r.check("„Roadmap öffnen“ zeigt gleich die Roadmap", await p.evaluate(() => window.__sm.doc.view === "roadmap"));
  await other.close(); await ctx.close();
}

/* ---------- schmalere Fenster und Handy ---------- */
for (const [label, o] of [["1536", { viewport: { width: 1536, height: 730 } }], ["1360", { viewport: { width: 1360, height: 700 } }], ["1100", { viewport: { width: 1100, height: 700 } }], ["Tablet", { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true }], ["Handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const ctx = await context(o), p = await ctx.newPage(); await p.goto(home); await p.waitForSelector("#home-meet .hm-go");
  const side = o.viewport.width >= 1360;
  r.check(`${label}: nichts ragt über den Rand`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  r.check(`${label}: Besprechung ${side ? "links" : "im Inhalt, zugeklappt"}`, await p.evaluate((s) => !!document.querySelector(".home-main #home-meet") !== s && !!document.querySelector("#hm-start") === s, side));
  if (!side) {
    await p.click("#hm-open"); await p.fill("#hm-name", "Marcel");
    r.check(`${label}: Knöpfe groß genug`, await p.evaluate(() => [...document.querySelectorAll("#home-meet button, #home-meet input")].every((e) => e.getBoundingClientRect().height >= (document.documentElement.classList.contains("m") ? 44 : 38))));
    await p.locator("#home-meet").scrollIntoViewIfNeeded(); await shot(p, `${label}-offen`);
  } else await shot(p, label);
  if (label === "Handy") {
    const [meet] = await Promise.all([ctx.waitForEvent("page"), p.tap("#hm-start")]);
    r.check("Handy: Start führt in den Raum", await seen(meet, "#mt-bar"));
    r.check("Handy: Startseite steuert mit", await seen(p, "#hm-mic") && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.bringToFront(); await p.locator("#home-meet").scrollIntoViewIfNeeded(); await shot(p, "Handy-live");
    await p.tap("#hm-leave");
    r.check("Handy: Verlassen", await seen(p, "#hm-open, #hm-start") && !(await p.isVisible("#hm-mic")));
  }
  await ctx.close();
}
r.check("Keine Fehler auf den Seiten", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
