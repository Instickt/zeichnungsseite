// Schritt 105: Betreiber-Aufsicht. Code 240712 öffnet das Betreiber-Fenster; der Betreiber sieht alle
// Räume und tritt SICHTBAR als „Betreiber" bei (kein heimliches Mithören), liest mit und kann eingreifen.
// Vorher: wrangler dev -c wrangler.local.toml --port 8787 (Test-Betreiber-Code/-Schlüssel) und App mit VITE_LIVE_URL gebaut.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
import fs from "node:fs";

const SHOT = process.env.SHOT_DIR ?? "";
const PAGE = new URL("struktur.html", BASE).href;
const r = reporter();
const d = JSON.parse(fs.readFileSync("/tmp/lt/op.json", "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const errors = [];
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const texts = (p) => p.evaluate(() => { const o = []; const w = (t) => { o.push(t.text); t.children.forEach(w); }; w(window.__sm.doc.root); return o; });
async function mk(name, creds) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["microphone"] });
  await ctx.addInitScript(([n, c]) => { localStorage.setItem("bkbcadx.live.name", n); localStorage.setItem("bkbcadx.live.voiceOk", "1"); if (c) localStorage.setItem("bkbcadx.live.operator", c); }, [name, creds ? JSON.stringify(creds) : ""]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (dlg) => dlg.accept());
  await page.goto(PAGE); await page.waitForFunction(() => window.__sm);
  await page.evaluate(() => document.querySelector("#sm-new-dialog")?.close());
  return page;
}

// ---------- Erstes Mal: Code 240712 erzeugt Betreiber-Link + Cloudflare-Werte ----------
const setup = await mk("Betreiber", null);
await setup.fill("#cmd-search", "240712");
await setup.waitForSelector("#live-op-link", { timeout: 6000 });
r.check("Code 240712 öffnet die Einrichtung mit Betreiber-Link", /#owner=/.test(await setup.inputValue("#live-op-link")));
r.check("zwei Cloudflare-Werte werden gezeigt", (await setup.inputValue("#live-op-hash")).length === 64 && (await setup.inputValue("#live-op-pub")).length > 300);
if (SHOT) await setup.screenshot({ path: `${SHOT}/live-24-betreiber-einrichten.png` });
await setup.context().close();

// ---------- Teilnehmer legt einen Raum an (Betreiber-Blob wird automatisch mitgespeichert) ----------
const U = await mk("Nutzer", null);
await U.evaluate(() => window.__sm.load(JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: "Interner Raum", view: "mindmap", root: { id: "r", text: "Interner Raum", children: [{ id: "a", text: "Thema A", children: [] }] } })));
await U.click("#sm-live"); await U.click("#live-create"); await U.waitForSelector("#live-link-edit");
const roomLink = await U.evaluate(() => location.href);
await U.click("#live-dlg button[value=cancel]");
await until(() => U.evaluate(() => window.__sm.live?.online));
// etwas Inhalt + Chat
await U.evaluate(() => { window.__sm.addChildTo(window.__sm.findText("Thema A")); });
await U.waitForSelector("#sm-edit"); await U.fill("#sm-edit", "Vertraulich"); await U.keyboard.press("Enter");
await U.click("#live-chat-btn"); await U.fill("#live-chat-in", "Nur für uns intern."); await U.click("#live-chat-send"); await U.click(".live-chat-x");

// ---------- Betreiber: Code 240712 → Raumliste (mit vorab eingerichteten Zugangsdaten) ----------
const OP = await mk("Marcel-Betreiber", { token: d.token, priv: d.priv, pub: d.pub });
await OP.fill("#cmd-search", "240712");
await OP.waitForSelector("#cmd-results li", { timeout: 6000 });
r.check("eingerichtet: Code führt zur gemeinsamen Betreiber-Übersicht (kein eigenes Fenster mehr)", /Betreiber-Zugang/.test(await OP.textContent("#cmd-results")) && !(await OP.evaluate(() => document.querySelector("#live-op-dlg")?.open)));
// Beitreten wie aus der Übersicht (besprechung.html#betreiber): Seite des Bereichs mit #opraum=<id>
const roomId = /#live=([A-Za-z0-9]+)\./.exec(roomLink)[1];
await OP.evaluate((id) => { location.hash = `opraum=${id}`; location.reload(); }, roomId);
await OP.waitForFunction(() => window.__sm);
r.check("Betreiber sieht den geschützten Rauminhalt", await until(async () => (await texts(OP)).includes("Vertraulich")));
r.check("Leiste zeigt „Betreiber“ (sichtbar, kein heimliches Mithören)", await until(async () => (await OP.textContent("#live-role")).trim() === "Betreiber"));
r.check("Teilnehmer SIEHT den Betreiber (jetzt 2 im Raum)", await until(async () => (await U.textContent("#live-count")) === "2 von 3"));
r.check("Betreiber steht als „Betreiber“ in der Teilnehmerliste des Nutzers", await until(() => U.evaluate(() => window.__sm.live.peers.some((p) => p.role === "op"))));
if (SHOT) await U.screenshot({ path: `${SHOT}/live-26-nutzer-sieht-betreiber.png` });
// mitlesen
await OP.click("#live-chat-btn");
r.check("Betreiber liest den internen Chat mit", await until(async () => /Nur für uns intern/.test(await OP.textContent("#live-chat-list"))));
await OP.fill("#live-chat-in", "Hallo vom Betreiber"); await OP.click("#live-chat-send");
r.check("Betreiber schreibt im Chat, beim Nutzer steht „Betreiber“", await until(async () => /Betreiber.*Hallo vom Betreiber/s.test(await U.textContent("#live-chat-list"))));
r.check("eigene Mindmap des Betreibers landet nicht im Raum", !(await texts(U)).includes("Hauptthema"));
await OP.click(".live-chat-x");

// live mitsehen
await U.evaluate(() => { window.__sm.addChildTo(window.__sm.findText("Interner Raum")); });
await U.waitForSelector("#sm-edit"); await U.fill("#sm-edit", "Neu dazu"); await U.keyboard.press("Enter");
r.check("Betreiber sieht Änderungen live", await until(async () => (await texts(OP)).includes("Neu dazu")));
if (SHOT) { await OP.evaluate(() => window.__sm.fit()); await OP.screenshot({ path: `${SHOT}/live-27-betreiber-im-raum.png` }); }

// Betreiber arbeitet mit: anlegen, umbenennen, löschen kommt beim Nutzer an
await OP.evaluate(() => { window.__sm.addChildTo(window.__sm.findText("Interner Raum")); });
await OP.waitForSelector("#sm-edit"); await OP.fill("#sm-edit", "Vom Betreiber"); await OP.keyboard.press("Enter");
r.check("Betreiber legt einen Punkt an: Nutzer sieht ihn", await until(async () => (await texts(U)).includes("Vom Betreiber")));
await OP.locator(".sm-node", { hasText: "Neu dazu" }).first().click(); await OP.click("#sm-delete");
r.check("Betreiber löscht einen Punkt: beim Nutzer weg", await until(async () => !(await texts(U)).includes("Neu dazu")));
r.check("beide zeigen dasselbe", JSON.stringify(await texts(U)) === JSON.stringify(await texts(OP)));

// ---------- Offen sprechen (kein heimliches Mithören) ----------
await OP.click("#live-voice-btn"); // Betreiber spricht offen, war von Anfang an sichtbar
r.check("Betreiber kann offen sprechen (Mikrofon an)", await until(() => OP.evaluate(() => !!window.__sm.live && document.querySelector("#live-voice-btn")?.classList.contains("on"))));
r.check("Betreiber bleibt dabei sichtbar als „Betreiber“", await until(() => U.evaluate(() => window.__sm.live.peers.some((p) => p.role === "op"))));

// ---------- Eingreifen: rauswerfen / beenden ----------
const uid = await U.evaluate(() => window.__sm.live.you);
await OP.click(`#live-people-panel [data-person="${uid}"]`);
await OP.click(`#live-pctl-${uid} [data-kick]`);
r.check("Betreiber wirft einen Teilnehmer raus", await until(() => U.isHidden("#live-bar")));
r.check("Betreiber bekommt eine Rückmeldung", await until(async () => /ist draußen/.test((await OP.textContent("#toast")) ?? "")));
r.check("Sperrliste beim Betreiber zeigt die Person mit Namen", await until(async () => /Nutzer.*vom Betreiber/.test((await OP.textContent("#live-bans").catch(() => "")) ?? "")) && (await OP.$$("#live-bans [data-unban]")).length === 1);
if (SHOT) await OP.screenshot({ path: `${SHOT}/live-28-sperrliste.png` });
for (const nr of [1, 2]) {
  await U.goto(roomLink); await U.reload();
  await U.waitForSelector("#live-join[open]", { timeout: 4000 }).then(() => U.click("#live-join-go")).catch(() => {});
  r.check(`Gesperrte Person kommt nicht wieder herein (Versuch ${nr}, auch als Besitzer)`, await until(async () => /aus diesem Raum genommen/.test((await U.textContent("#toast")) ?? "")) && !(await U.evaluate(() => window.__sm.live?.online)));
}
r.check("Knopf „Übersicht“ führt den Betreiber zurück", await OP.isVisible("#live-op-overview"));
await OP.click("#live-bans [data-unban]");
r.check("Entsperren: Liste ist leer", await until(() => OP.isVisible("#live-bans-none")));
await U.goto(roomLink); await U.reload();
await U.waitForSelector("#live-join[open]", { timeout: 4000 }).then(() => U.click("#live-join-go")).catch(() => {});
r.check("Entsperrte Person kommt wieder herein", await until(() => U.evaluate(() => !!window.__sm.live?.online)));
await OP.click("#live-op-close");
r.check("Betreiber beendet den Raum; Betreiber-Leiste verschwindet", await until(() => OP.isHidden("#live-bar")));
r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
