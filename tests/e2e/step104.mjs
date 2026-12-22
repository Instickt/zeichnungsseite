// Schritt 104: „Meine Räume“ – Räume wiederfinden, Lösch-Frist (30 Tage), rot ab 3 Tagen vorher, gelöschte Räume.
// Vorher wie Schritt 102 (wrangler dev auf :8787, App mit VITE_LIVE_URL gebaut).
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const SHOT = process.env.SHOT_DIR ?? "";
const PAGE = new URL("struktur.html", BASE).href;
const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errors = [];
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.addInitScript(() => localStorage.setItem("bkbcadx.live.name", "Marcel"));
const A = await ctx.newPage();
A.on("pageerror", (e) => errors.push(e.message)); A.on("dialog", (d) => d.accept());
await A.goto(PAGE); await A.waitForFunction(() => window.__sm);
await A.evaluate(() => document.querySelector("#sm-new-dialog")?.close());
const doc = (t, kids) => JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: t, view: "mindmap", root: { id: "r" + t.length, text: t, children: kids.map((k, i) => ({ id: `k${i}`, text: k, children: [] })) } });
const rooms = {};
for (const [t, kids] of [["Umbau Kühlraum", ["Planung", "Montage"]], ["Angebot Bäckerei", ["Aufmaß", "Angebot"]], ["Wartungsplan", ["Quartal 1"]]]) {
  await A.evaluate((j) => window.__sm.load(j), doc(t, kids));
  await A.click("#sm-live"); await A.click("#live-create"); await A.waitForSelector("#live-link-edit");
  rooms[t] = await A.evaluate(() => window.__sm.live.saved.link.room);
  await A.click("#live-dlg button[value=cancel]");
  await until(() => A.evaluate(() => window.__sm.live?.online));
  await A.click("#live-leave");
}
r.check("PC: „Meine Räume“ links ist am Anfang zu", await until(async () => A.isVisible("#live-side-toggle")) && !(await A.locator("#sm-outline .live-room").count()) && (await A.textContent("#live-side-toggle")).includes("3"));
if (process.env.SHOT_DIR) await A.screenshot({ path: `${process.env.SHOT_DIR}/104-zu.png` });
await A.click("#live-side-toggle");
if (process.env.SHOT_DIR) await A.screenshot({ path: `${process.env.SHOT_DIR}/104-auf.png` });
r.check("PC: „Meine Räume“ links mit 3 Räumen", await until(async () => (await A.locator("#sm-outline .live-room").count()) === 3));
r.check("Grüner Knopf „Räume“ oben mit Zahl 3", await until(async () => (await A.textContent("#live-rooms-btn .live-rooms-n")) === "3") && await A.isVisible("#live-rooms-btn") && await A.evaluate(() => getComputedStyle(document.querySelector("#live-rooms-btn")).backgroundImage.includes("36, 96, 60")));
r.check("Liste grünlich hinterlegt", await A.evaluate(() => getComputedStyle(document.querySelector("#live-people-panel")).backgroundImage.includes("46, 158, 87")));
r.check("normale Frist: „in 30 Tagen“", /in 30 Tagen gelöscht/.test(await A.textContent(`[data-room="${rooms["Umbau Kühlraum"]}"]`)));
// Server meldet: Bäckerei in 2 Tagen, Wartungsplan schon gelöscht (zum Vorführen nachgestellt)
await A.route(`**/r/${rooms["Angebot Bäckerei"]}/info**`, (rt) => rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ expires: Date.now() + 2 * 864e5 - 60000 }) }));
await A.route(`**/r/${rooms["Wartungsplan"]}/info**`, (rt) => rt.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
await A.reload(); await A.waitForFunction(() => window.__sm); await A.click("#live-side-toggle");
const warn = `[data-room="${rooms["Angebot Bäckerei"]}"]`;
r.check("3 Tage vorher: Raum rot hervorgehoben", await until(() => A.locator(`${warn}.warn`).count().then((n) => n === 1)));
r.check("Text „Wird in 2 Tagen gelöscht!“ mit Kopie-Knopf", /Wird in 2 Tagen gelöscht!/.test(await A.textContent(warn)) && await A.isVisible(`${warn} [data-room-copy]`));
r.check("gelöschter Raum: Hinweis, Kopie bleibt", /gelöscht – deine letzte Kopie/.test(await A.textContent(`[data-room="${rooms["Wartungsplan"]}"]`)));
await A.evaluate(() => window.__sm.fit());
if (SHOT) await A.screenshot({ path: `${SHOT}/live-18-meine-raeume-pc.png` });
const dl = A.waitForEvent("download");
await A.click(`${warn} [data-room-copy]`);
const file = await dl;
const fs = await import("node:fs");
r.check("„Herunterladen“ speichert die Mindmap des Raums", /Angebot Bäckerei/.test(fs.readFileSync(await file.path(), "utf8")));
await A.click("#live-rooms-btn");
r.check("Knopf „Räume“ öffnet die Liste (rot markiert, Punkt am Knopf)", await A.isVisible("#live-rooms-dlg") && (await A.locator("#live-rooms-dlg .live-room.warn").count()) === 1 && await A.evaluate(() => document.querySelector("#live-rooms-btn").classList.contains("warn")));
if (SHOT) await A.screenshot({ path: `${SHOT}/live-20-raeume-knopf.png` });
await A.click("#live-rooms-dlg button[value=cancel]");
// gelöschten Raum in die eigene Mindmap übernehmen (gelbe Vorschau)
await A.evaluate((j) => window.__sm.load(j), doc("Wartungsplan", ["Eigene Notiz"]));
await A.click(`[data-room="${rooms["Wartungsplan"]}"] [data-room-take]`);
r.check("„In meine übernehmen“: gelbe Vorschau mit Übernehmen/Abbrechen", await A.isVisible("#live-take-bar") && /1 neuer Ast \(gelb\)/.test(await A.textContent("#live-take-bar")));
r.check("Vorschau-Thema gelb umrandet", await A.evaluate(() => { const n = document.querySelector(".sm-fresh-ring"); return !!n && getComputedStyle(n).stroke.includes("255, 209, 102"); }));
if (SHOT) await A.screenshot({ path: `${SHOT}/live-21-in-meine-uebernehmen.png` });
await A.click("#live-take-no");
r.check("Abbrechen: alles wie vorher", (await A.evaluate(() => window.__sm.doc.root.children.map((c) => c.text).join(","))) === "Eigene Notiz");
await A.click(`[data-room="${rooms["Wartungsplan"]}"] [data-room-take]`);
await A.click("#live-take-ok");
r.check("Übernehmen: Ast aus dem Raum ist jetzt in der eigenen Mindmap", (await A.evaluate(() => window.__sm.doc.root.children.map((c) => c.text).join(","))) === "Eigene Notiz,Quartal 1");
// Betreten setzt die Frist zurück
await A.unroute(`**/r/${rooms["Angebot Bäckerei"]}/info**`);
await A.click(`${warn} [data-room-go]`);
r.check("Betreten: Mindmap des Raums ist da", await until(() => A.evaluate(() => window.__sm.doc.root.text === "Angebot Bäckerei" && window.__sm.live?.online)));
await A.click("#live-leave");
r.check("nach dem Betreten: wieder 30 Tage, nicht mehr rot", await until(async () => (await A.locator(`${warn}.warn`).count()) === 0 && /in 30 Tagen/.test(await A.textContent(warn))), await A.textContent(warn));
// Besitzer: „⋯“ am Raum → Einstellungen (Personenzahl) und Raum löschen, ohne hineinzugehen
const kr = `[data-room="${rooms["Umbau Kühlraum"]}"]`;
const editLink = await A.evaluate((id) => JSON.parse(localStorage.getItem(`bkbcadx.live.v1.${id}`)).links.edit, rooms["Umbau Kühlraum"]);
const Mctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await Mctx.addInitScript(() => localStorage.setItem("bkbcadx.live.name", "Kollege"));
const M = await Mctx.newPage(); M.on("pageerror", (e) => errors.push(e.message)); M.on("dialog", (d) => d.accept());
await M.goto(editLink); await M.waitForSelector("#live-join[open]"); await M.click("#live-join-go");
await until(() => M.evaluate(() => window.__sm.live?.online));
await M.click("#live-leave");
r.check("nur der Besitzer hat „⋯“", (await A.locator(`${kr} [data-room-more]`).count()) === 1 && (await M.locator(`[data-room-more]`).count()) === 0);
await A.click(`${kr} [data-room-more]`);
if (SHOT) await A.screenshot({ path: `${SHOT}/live-22-raum-menue.png` });
await A.click(`[data-room-settings]`);
await A.waitForSelector("#live-rooms-dlg #live-r-max");
r.check("Raumeinstellungen: Personen gleichzeitig, Grundeinstellung 3", (await A.inputValue("#live-r-max")) === "3" && (await A.locator("#live-r-max option").count()) === 14);
await A.selectOption("#live-r-max", "5");
await A.click("#live-admin-save");
r.check("gespeichert (ohne den Raum zu betreten)", await until(async () => /gespeichert/.test((await A.textContent("#toast")) ?? "")));
await A.click(`${kr} [data-room-more]`); await A.click(`[data-room-settings]`); await A.waitForSelector("#live-rooms-dlg #live-r-max");
r.check("beim nächsten Öffnen: 5 Personen", (await A.inputValue("#live-r-max")) === "5");
await A.click("#live-rooms-dlg button[value=cancel]");
await A.click(`${kr} [data-room-more]`); await A.click(`[data-room-delete]`);
r.check("Besitzer löscht den Raum: in seiner Liste „Gelöscht von Marcel“", await until(async () => /Gelöscht von Marcel \(Besitzer\) am \d/.test(await A.textContent(kr))));
await M.reload(); await M.waitForFunction(() => window.__sm); await M.click("#live-side-toggle");
r.check("die anderen sehen links: „Gelöscht von Marcel (Besitzer) am …“", await until(async () => /Gelöscht von Marcel \(Besitzer\) am \d+\.\d+\.\d{4}/.test((await M.textContent("#sm-outline")) ?? "")));
if (SHOT) await M.screenshot({ path: `${SHOT}/live-23-geloescht-hinweis.png` });
await Mctx.close();
// Handy: in der Übersicht (Baum-Knopf oben)
const state = await ctx.storageState();
const P = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, storageState: state });
const B = await P.newPage(); B.on("pageerror", (e) => errors.push(e.message));
await B.route(`**/r/${rooms["Angebot Bäckerei"]}/info**`, (rt) => rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ expires: Date.now() + 2 * 864e5 - 60000 }) }));
await B.route(`**/r/${rooms["Wartungsplan"]}/info**`, (rt) => rt.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
await B.goto(PAGE.replace("struktur.html", "struktur.html?mobil")); await B.waitForFunction(() => window.__sm);
r.check("Handy: Personen-Symbol oben (Räume) mit rotem Punkt", await until(() => B.evaluate(() => { const b = document.querySelector("#live-m-people"); return !!b && !b.hidden && b.classList.contains("warn"); })));
await B.click(".m-tree-btn"); await B.click("#live-side-toggle");
r.check("Handy: Räume in der Übersicht, einer rot", await until(async () => (await B.locator(".live-room").count()) === 3 && (await B.locator(".live-room.warn").count()) === 1));
if (SHOT) { await B.waitForTimeout(400); await B.screenshot({ path: `${SHOT}/live-19-meine-raeume-handy.png` }); }
r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
