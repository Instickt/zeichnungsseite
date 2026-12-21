/**
 * Besprechung im Browser: Leitung startet, Gast wartet und wird eingelassen, Ton/Bild verbinden sich,
 * Chat, Rechte, Sitzungsadmin, Melden, Betreiber-Übersicht mit Sperren und Entsperren, Handy-Ansicht.
 * Braucht: Vite (APP_URL) und den Besprechungs-Server lokal (BESPRECHUNG_API, Code BETREIBER_CODE).
 */
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.BESPRECHUNG_API ?? "http://127.0.0.1:8787";
const CODE = process.env.BETREIBER_CODE ?? "testcode123";
const SHOTS = process.env.SHOTS ?? "";
const r = reporter();
const url = (q = "", hash = "") => new URL(`besprechung.html?server=${encodeURIComponent(API)}${q}${hash}`, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const errors = [];
async function page(vp = { width: 1440, height: 860 }, extra = {}) {
  const ctx = await browser.newContext({ viewport: vp, permissions: ["camera", "microphone"], ...extra });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };

// 1) Leitung legt an
const lead = await page();
await lead.goto(url());
await lead.waitForSelector("#mt-create");
r.check("Startseite der Besprechung", await lead.locator("text=Besprechung starten").first().isVisible());
r.check("Reiter „Besprechung“ ist aktiv und grün", await lead.evaluate(() => { const a = document.getElementById("area-meet"); return a?.getAttribute("aria-current") === "page" && getComputedStyle(a).backgroundColor.includes("34, 197, 94"); }));
await lead.fill("#mt-title", "Wochenrunde Montage");
await lead.selectOption("#mt-max", "6");
await lead.fill("#mt-name", "Marcel");
await shot(lead, "01-start");
await lead.click("#mt-create");
await lead.waitForSelector("#mt-join");
r.check("Leitung sieht den Einladungslink", await lead.locator("#mt-copy-link").isVisible());
const room = await lead.evaluate(() => /r=([A-Za-z0-9]+)/.exec(location.hash)?.[1]);
await lead.click("#mt-lobby-cam");
await lead.waitForTimeout(400);
await shot(lead, "02-lobby-leitung");
await lead.click("#mt-join");
await lead.waitForSelector(".mt-tile");
r.check("Leitung ist im Raum", (await lead.locator(".mt-tile").count()) === 1);

// 2) Gast über den Link
const guest = await page();
await guest.goto(url("", `#r=${room}`));
await guest.waitForSelector("#mt-join");
await guest.fill("#mt-lobby-name", "Anna K.");
await guest.click("#mt-lobby-cam");
await guest.waitForTimeout(300);
await guest.click("#mt-join");
await guest.waitForSelector("#mt-wait");
r.check("Gast landet im Warteraum", true);
await lead.waitForSelector("#mt-leute-b .mt-dot-n");
r.check("Leitung sieht: 1 wartet", (await lead.textContent("#mt-leute-b .mt-dot-n")) === "1");
await lead.click("#mt-leute-b");
await lead.click(".mt-pi.wait .mt-green");
await guest.waitForSelector(".mt-tile[data-id]");
await lead.waitForFunction(() => document.querySelectorAll(".mt-tile").length === 2);
r.check("Eingelassen: beide sehen zwei Kacheln", (await guest.locator(".mt-tile").count()) === 2);

// Ton/Bild: Verbindung steht, Bild vom Gast kommt bei der Leitung an
const gotVideo = await lead.waitForFunction(() => [...document.querySelectorAll(".mt-tile:not(.me)")].some((t) => t.classList.contains("has-video") && t.querySelector("video").videoWidth > 0), null, { timeout: 15000 }).then(() => true).catch(() => false);
r.check("Bild des Gastes kommt bei der Leitung an (WebRTC)", gotVideo);
r.check("Gast ist zuerst stumm", await lead.evaluate(() => window.__meet().peers.find((p) => p.name === "Anna K.").stumm));

// Chat
await lead.click("#mt-chat-b");
await lead.fill("#mt-chat-in", "Willkommen! Lukas, du hattest eine Frage?");
await lead.press("#mt-chat-in", "Enter");
await guest.click("#mt-chat-b");
await guest.waitForSelector(".mt-msg >> text=Willkommen");
r.check("Chat kommt beim Gast an", true);
await guest.fill("#mt-chat-in", "Ton bei mir ist super 👍");
await guest.press("#mt-chat-in", "Enter");
await lead.waitForSelector(".mt-msg >> text=Ton bei mir");

// Rechte-Fenster an der Kachel
const annaId = await lead.evaluate(() => window.__meet().peers.find((p) => p.name === "Anna K.").id);
await guest.click("#mt-hand");
await lead.waitForFunction((id) => window.__meet().peers.find((p) => p.id === id).hand, annaId);
await lead.click(`.mt-tile[data-id="${annaId}"]`);
await lead.waitForSelector(".mt-pop");
await shot(lead, "03-raum-rechte");
r.check("Rechte-Fenster mit Schaltern", (await lead.locator(".mt-pop .mt-sw").count()) === 5);
await lead.locator(".mt-pop .mt-sw", { hasText: "Darf chatten" }).click();
await guest.waitForFunction(() => document.getElementById("mt-chat-in").disabled);
r.check("Chatten gesperrt → Eingabe beim Gast aus", true);
await lead.keyboard.press("Escape");
await lead.click(`.mt-tile[data-id="${annaId}"]`);
await lead.locator(".mt-act", { hasText: "Wort erteilen" }).click();
await lead.waitForFunction((id) => !window.__meet().peers.find((p) => p.id === id).stumm, annaId);
r.check("Wort erteilen hebt Stummschaltung auf", true);
await lead.click(`.mt-tile[data-id="${annaId}"]`);
await lead.locator(".mt-act", { hasText: "Zum Sitzungsadmin" }).click();
await guest.waitForFunction(() => window.__meet().role === "admin");
r.check("Gast ist jetzt Sitzungsadmin", true);

// Melden (Gast meldet eine Nachricht der Leitung – nur zum Testen)
await guest.hover(".mt-msg:not(.me)");
await guest.click(".mt-msg:not(.me) .mt-rep");
await guest.waitForSelector(".mt-report");
await guest.check('input[value="belaestigung"]');
await guest.fill("#mt-rep-note", "Test");
await shot(guest, "04-melden");
await guest.click("#mt-rep-send");
await guest.waitForFunction(() => /Betreiber/.test(document.getElementById("meet-toast")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
{ const tt = await guest.textContent("#meet-toast"); r.check("Meldung abgeschickt", /Betreiber/.test(tt), tt); }

// 3) Betreiber
const op = await page();
await op.goto(url("", `#betreiber=${CODE}`));
await op.waitForSelector(`.mt-op-ri[data-room="${room}"]`);
r.check("Code steht nicht mehr in der Adresse", !op.url().includes(CODE));
await op.waitForSelector(".mt-turn", { timeout: 5000 }).catch(() => {});
r.check("Betreiber sieht, ob der Umweg (TURN) an ist – ohne Verbrauchsabfrage aus", /Umweg aus/.test((await op.textContent(".mt-turn").catch(() => "")) ?? ""));
r.check("Betreiber sieht den Raum mit Meldung", (await op.textContent(`.mt-op-ri[data-room="${room}"]`)).includes("Meldung"));
await op.click(`.mt-op-ri[data-room="${room}"]`);
await op.waitForSelector(".mt-chip");
await shot(op, "05-betreiber");
await op.locator(".mt-chip", { hasText: "Marcel" }).click();
await op.waitForSelector(".mt-ban");
await op.click('[data-dauer="1w"]');
await shot(op, "06-sperren");
await op.click("#mt-ban-go");
await lead.waitForSelector("text=Kein Zutritt");
r.check("Gesperrte Leitung fliegt raus", true);
await op.click("#mt-op-tab-sperren");
await op.waitForSelector("#mt-bans tr[data-ban]");
r.check("Sperrliste zeigt 1 Woche", (await op.textContent("#mt-bans")).includes("1 Woche"));
await shot(op, "07-sperrliste");
await op.click("#mt-bans tr[data-ban] .mt-green-o");
await op.waitForFunction(() => !document.querySelector("#mt-bans tr[data-ban]"));
r.check("Entsperren", true);

// sichtbar beitreten
await op.click("#mt-op-tab-raeume");
await op.waitForSelector("#mt-op-join");
await op.click("#mt-op-join");
await op.waitForSelector("#mt-join");
await op.click("#mt-join");
await guest.waitForSelector(".mt-sys >> text=Betreiber ist");
r.check("Alle sehen: Der Betreiber ist beigetreten", true);

// 4) Handy
const phone = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await phone.goto(url("&mobil", `#r=${room}`));
await phone.waitForSelector("#mt-join");
r.check("Handy: Kopfleiste mit Menü", await phone.locator(".m-top-meet").isVisible());
await phone.fill("#mt-lobby-name", "Lena W.");
await shot(phone, "08-handy-einladung");
await phone.click("#mt-join");
await phone.waitForSelector("#mt-wait");
await guest.click("#mt-leute-b");
await guest.waitForSelector(".mt-pi.wait");
await guest.click(".mt-pi.wait .mt-green");
await phone.waitForSelector(".mt-tile");
await phone.waitForTimeout(1500);
await shot(phone, "09-handy-raum");
const small = await phone.evaluate(() => [...document.querySelectorAll(".mt-bar .mt-ctl")].filter((b) => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length);
r.check("Handy: Knöpfe mindestens 44 px", small === 0, String(small));
await phone.click("#mt-chat-b");
await phone.waitForTimeout(400);
r.check("Handy: Chat als Leiste von unten", await phone.evaluate(() => document.getElementById("mt-side").getBoundingClientRect().top < 844 * 0.6));
await shot(phone, "10-handy-chat");
await phone.click(".mt-side-x");
await phone.waitForTimeout(300);
const guestOnPhone = await phone.evaluate(() => window.__meet().peers.find((p) => p.name === "Anna K.").id);
await phone.click(`.mt-tile[data-id="${guestOnPhone}"]`);
await phone.waitForSelector(".mt-pop.sheet, .mt-pop");
await shot(phone, "11-handy-person");

r.check("Keine Fehler auf den Seiten", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
