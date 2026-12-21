// Schritt 103: Sprechen im Live-Raum (WebRTC) – mit echtem Raum-Server und Test-Mikrofon (Piepton).
// Vorher wie Schritt 102: wrangler dev auf :8787, App mit VITE_LIVE_URL=http://localhost:8787 gebaut.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const SHOT = process.env.SHOT_DIR ?? "";
const PAGE = new URL("struktur.html", BASE).href;
const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const errors = [], dialogs = [];
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 150)); } return false; };
async function person(opts, name, url) {
  const ctx = await browser.newContext({ ...opts, permissions: ["microphone"] });
  await ctx.addInitScript((n) => { localStorage.setItem("bkbcadx.live.name", n); }, name);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
  await page.addInitScript(() => { const O = window.RTCPeerConnection; window.__pcs = []; window.RTCPeerConnection = function (...a) { const pc = new O(...a); window.__pcs.push(pc); return pc; }; window.RTCPeerConnection.prototype = O.prototype; });
  await page.goto(url);
  await page.waitForFunction(() => window.__sm);
  return page;
}
const A = await person({ viewport: { width: 1280, height: 800 } }, "Marcel", PAGE);
await A.evaluate(() => document.querySelector("#sm-new-dialog")?.close());
await A.click("#sm-live"); await A.click("#live-create");
await A.waitForSelector("#live-link-edit");
const editLink = await A.inputValue("#live-link-edit");
await A.click("#live-dlg button[value=cancel]");
const B = await person({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }, "Kollege", editLink.replace("struktur.html#", "struktur.html?mobil#"));
await B.click("#live-join-go");
await until(async () => (await A.textContent("#live-count")) === "2 von 3");

await A.click("#live-voice-btn");
r.check("Hinweis vor dem Mikrofon (direkt von Gerät zu Gerät, STUN von Cloudflare)", await until(async () => dialogs.some((m) => /direkt zu den anderen Geräten/.test(m) && /STUN/.test(m) && /Cloudflare/.test(m))));
r.check("Mikrofon an: Knopf heißt „Auflegen“, „Stumm“ erscheint", await until(async () => (await A.textContent("#live-voice-btn")) === "Auflegen" && await A.isVisible("#live-mute")));
if (!(await B.isVisible("#live-voice-btn"))) await B.click("#live-m-people"); await B.click("#live-voice-btn");
const connected = (p) => p.evaluate(() => [...document.querySelectorAll("audio.live-audio")].some((a) => a.srcObject && a.srcObject.getAudioTracks().length > 0));
r.check("Besitzer empfängt Ton vom Handy", await until(() => connected(A)));
r.check("Handy empfängt Ton vom Besitzer", await until(() => connected(B)));
r.check("Verbindung steht (verbunden)", await until(() => A.evaluate(() => window.__pcs.some((p) => p.connectionState === "connected")), 15000));
// echter Ton? Empfangsstatistik der Verbindung (Bytes und Lautstärke des Test-Pieptons)
const level = (p) => p.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  let bytes = 0, energy = 0;
  for (const pc of window.__pcs) for (const s of (await pc.getStats()).values()) if (s.type === "inbound-rtp" && s.kind === "audio") { bytes += s.bytesReceived ?? 0; energy += s.totalAudioEnergy ?? 0; }
  return { bytes, energy };
});
const lv = await level(A);
r.check("Ton kommt wirklich an (Bytes und Lautstärke > 0)", lv.bytes > 1000 && lv.energy > 0, JSON.stringify(lv));
r.check("Gesichter zeigen, wer mitspricht", await until(async () => (await A.locator("#live-faces .live-face.talk").count()) === 2));
if (SHOT) { await A.screenshot({ path: `${SHOT}/live-12-sprechen-pc.png` }); await B.screenshot({ path: `${SHOT}/live-13-sprechen-handy.png` }); }
await A.click("#live-mute");
r.check("Stumm: Mikrofonspur aus", await A.evaluate(() => document.querySelector("#live-mute").textContent === "Laut"));
await A.click("#live-mute");
// Besitzer schaltet den Kollegen stumm (Teilnehmerliste links)
const bId = await B.evaluate(() => window.__sm.live.you);
await A.click(`#live-people-panel [data-person="${bId}"]`);
await A.click(`#live-pctl-${bId} [data-mute]`);
r.check("Besitzer schaltet Kollegen stumm", await until(async () => (await B.textContent("#live-mute")) === "Laut"));
r.check("Liste zeigt „stumm“", await until(async () => (await A.locator(`#live-people-panel [data-person="${bId}"] .live-chip-stumm`).count()) === 1));
await A.click(`#live-people-panel [data-person="${bId}"]`);
// Besitzer schaltet Sprechen für andere ab
await A.click("#live-room-btn"); await A.selectOption("#live-r-voice", "aus"); await A.click("#live-dlg button[value=cancel]");
r.check("Regel „Sprechen aus“: Handy legt auf", await until(async () => !(await B.isVisible("#live-voice-btn")) || (await B.textContent("#live-voice-btn")) === "Sprechen"));
r.check("Verbindung beim Besitzer zu", await until(async () => !(await connected(A))));
r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
