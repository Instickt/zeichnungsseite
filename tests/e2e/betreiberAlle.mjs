// Eine Betreiber-Übersicht für alle Bereiche: Besprechungen + Mindmap- und Leitungsplan-Räume (bkb-live).
// Vorher: bkb-besprechung (8787, .dev.vars mit BETREIBER_CODE) und bkb-live (8788, .dev.vars mit Test-Betreiber-Schlüssel
// aus /tmp/lt/op.json) per wrangler dev, App: VITE_LIVE_URL=http://127.0.0.1:8788 npx vite --host localhost.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
import fs from "node:fs";

const API = process.env.MEET_API ?? "http://127.0.0.1:8787";
const CODE = process.env.BETREIBER_CODE ?? "testcode123";
const SHOT = process.env.SHOTS ?? "";
const d = JSON.parse(fs.readFileSync("/tmp/lt/op.json", "utf8"));
const r = reporter();
const TITLE = `Projekt Halle ${Date.now() % 100000}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errors = [];
const opUrl = new URL(`besprechung.html?server=${encodeURIComponent(API)}#betreiber=${CODE}`, BASE).href;
async function ctx(creds, opts = { viewport: { width: 1400, height: 820 } }) {
  const c = await browser.newContext(opts);
  await c.addInitScript((cr) => { localStorage.setItem("bkbcadx.live.name", "Tester"); if (cr) localStorage.setItem("bkbcadx.live.operator", cr); }, creds ? JSON.stringify(creds) : "");
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (dlg) => dlg.accept());
  return p;
}

// Nutzer legt einen Mindmap-Raum an
const U = await ctx(null);
await U.goto(new URL("struktur.html", BASE).href); await U.waitForFunction(() => window.__sm);
await U.evaluate(() => document.querySelector("#sm-new-dialog")?.close());
await U.evaluate((t) => window.__sm.load(JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: t, view: "mindmap", root: { id: "r", text: t, children: [] } })), TITLE);
await U.click("#sm-live"); await U.click("#live-create"); await U.waitForSelector("#live-link-edit");
await U.click("#live-dlg button[value=cancel]");

// Betreiber mit Mindmap-Zugang auf dem Gerät
const OP = await ctx({ token: d.token, priv: d.priv, pub: d.pub });
await OP.goto(opUrl);
await OP.waitForSelector("[data-live-room]", { timeout: 10000 }).catch(() => {});
const listText = (await OP.textContent(".mt-op-list")) ?? "";
r.check("Übersicht zeigt Bereich Besprechung, Mindmap und Leitungsplan", /Besprechung/.test(listText) && /Mindmap/.test(listText) && /Leitungsplan/.test(listText), listText.slice(0, 160));
r.check("Mindmap-Raum steht mit entschlüsseltem Titel drin", new RegExp(TITLE).test(listText));
const nLive = await OP.locator("[data-live-room]").count();
r.check("Zusammenfassung zählt alle Räume", new RegExp(`^${nLive} R`).test(await OP.textContent("#mt-op-sum")), await OP.textContent("#mt-op-sum"));
await OP.locator("[data-live-room]", { hasText: TITLE }).click();
r.check("Details: Bereich Mindmap und Beitreten-Knopf", /Mindmap/.test(await OP.textContent(".mt-op-det")) && await OP.isVisible("#mt-op-livejoin"));
if (SHOT) await OP.screenshot({ path: `${SHOT}/betreiber-alle.png` });
await OP.click("#mt-op-livejoin");
await OP.waitForURL(/struktur\.html/);
r.check("Beitreten führt in die Mindmap, als Betreiber sichtbar", await OP.waitForFunction(() => document.body.classList.contains("live-operator"), null, { timeout: 10000 }).then(() => true).catch(() => false));
r.check("Nutzer sieht den Betreiber im Raum", await U.waitForFunction(() => window.__sm.live?.peers.some((p) => p.role === "op"), null, { timeout: 8000 }).then(() => true).catch(() => false));

// im Raum sperren, dann in der gemeinsamen Sperrliste sehen und entsperren
const uid = await U.evaluate(() => window.__sm.live.you);
await OP.click(`#live-people-panel [data-person="${uid}"]`, { timeout: 8000 });
await OP.click(`#live-pctl-${uid} [data-kick]`);
r.check("Betreiber sperrt im Mindmap-Raum", await U.waitForSelector("#live-bar", { state: "hidden", timeout: 8000 }).then(() => true).catch(() => false));
r.check("Betreiber zurück zur Übersicht über „Übersicht“", await OP.isVisible("#live-op-overview"));
await OP.goto(opUrl);
await OP.waitForSelector("#mt-op-tab-sperren"); await OP.click("#mt-op-tab-sperren");
await OP.waitForSelector("[data-live-ban]", { timeout: 8000 }).catch(() => {});
const banRow = (await OP.textContent("#mt-bans")) ?? "";
r.check("gemeinsame Sperrliste zeigt die Mindmap-Sperre mit Name und Raum", /Tester/.test(banRow) && new RegExp(TITLE).test(banRow), banRow.slice(0, 200));
if (SHOT) await OP.screenshot({ path: `${SHOT}/betreiber-alle-sperren.png` });
await OP.locator("[data-live-ban] button").first().click({ timeout: 5000 }).catch(() => {});
r.check("Entsperren aus der Übersicht", await OP.waitForFunction(() => !document.querySelector("[data-live-ban]"), null, { timeout: 8000 }).then(() => true).catch(() => false));
// Raum aus der Übersicht beenden (zweimal klicken)
await OP.click("#mt-op-tab-raeume");
await OP.locator("[data-live-room]", { hasText: TITLE }).click();
await OP.click("#mt-op-liveend"); await OP.click("#mt-op-liveend");
r.check("Raum aus der Übersicht beendet", await OP.waitForFunction((t) => !document.querySelector(".mt-op-list")?.textContent?.includes(t), TITLE, { timeout: 10000 }).then(() => true).catch(() => false));

// Gerät ohne Mindmap-Zugang: Hinweis statt Liste
const P2 = await ctx(null);
await P2.goto(opUrl);
await P2.waitForSelector("#mt-op-livehint", { timeout: 8000 }).catch(() => {});
r.check("ohne Betreiber-Link auf dem Gerät: Hinweis zum Verbinden", await P2.isVisible("#mt-op-livehint"));

// Handy
const M = await ctx({ token: d.token, priv: d.priv, pub: d.pub }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await M.goto(opUrl);
await M.waitForSelector("[data-live-room]", { timeout: 10000 }).catch(() => {});
r.check("Handy: alle Bereiche in der Übersicht", /Besprechung.*Mindmap.*Leitungsplan/s.test((await M.textContent(".mt-op-list")) ?? ""));
r.check("Handy: nichts ragt seitlich heraus", await M.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
const hgt = await M.evaluate(() => document.querySelector("[data-live-room]")?.getBoundingClientRect().height ?? 0);
r.check("Handy: Raum-Eintrag mind. 44 px hoch", hgt >= 44, String(hgt));
if (SHOT) await M.screenshot({ path: `${SHOT}/betreiber-alle-handy.png` });
r.check("keine Seitenfehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
