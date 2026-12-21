/**
 * Besprechung am Handy mit echten Fingertipps (CDP-Touch, keine nachgemachten Klicks):
 * Spielregeln vor dem Start, Person antippen, Rechte umschalten, Einstellungen im laufenden Raum.
 * Braucht: Vite (APP_URL) und den Besprechungs-Server lokal (BESPRECHUNG_API).
 */
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.BESPRECHUNG_API ?? "http://127.0.0.1:8787";
const SHOTS = process.env.SHOTS ?? "";
const r = reporter();
const url = (hash = "") => new URL(`besprechung.html?server=${encodeURIComponent(API)}${hash}`, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const errors = [];
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function phone() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ["camera", "microphone"] });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  /** echter Fingertipp mitten auf das Element */
  p.tapEl = async (sel) => {
    const loc = typeof sel === "string" ? p.locator(sel).first() : sel;
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    if (!b) throw new Error(`nicht sichtbar: ${sel}`);
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await p.waitForTimeout(60);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(250);
  };
  p.tapAt = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await p.waitForTimeout(60);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(250);
  };
  return p;
}
async function desktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["camera", "microphone"] });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}

// 1) Spielregeln vor dem Start – am Handy
const lead = await phone();
await lead.goto(url());
await lead.waitForSelector("#mt-create");
r.check("Handy: Touch-Ansicht aktiv", await lead.evaluate(() => document.documentElement.classList.contains("m")));
const rule = (t) => lead.locator(".mt-sw", { hasText: t });
const checked = (t) => rule(t).locator("input").isChecked();
const before = await checked("Neue sind zuerst stumm");
await lead.tapEl(rule("Neue sind zuerst stumm"));
r.check("Spielregel „Neue sind zuerst stumm“ lässt sich antippen", (await checked("Neue sind zuerst stumm")) !== before);
const wr = await checked("Neue kommen erst in den Warteraum");
await lead.tapEl(rule("Neue kommen erst in den Warteraum"));
r.check("Spielregel „Warteraum“ lässt sich antippen", (await checked("Neue kommen erst in den Warteraum")) !== wr);
await lead.tapEl(rule("Neue kommen erst in den Warteraum")); // wieder an
await lead.tapEl(rule("Neue sind zuerst stumm")); // wieder an
r.check("Schalter mindestens 44 px hoch", (await rule("Neue sind zuerst stumm").boundingBox()).height >= 44);
await lead.fill("#mt-title", "Handy-Runde");
await lead.fill("#mt-name", "Marcel");
await shot(lead, "h1-regeln");
await lead.tapEl("#mt-create");
await lead.waitForSelector("#mt-join");
const room = await lead.evaluate(() => /r=([A-Za-z0-9]+)/.exec(location.hash)?.[1]);
await lead.tapEl("#mt-join");
await lead.waitForSelector(".mt-tile");

// 2) Gast am PC
const guest = await desktop();
await guest.goto(url(`#r=${room}`));
await guest.waitForSelector("#mt-join");
await guest.fill("#mt-lobby-name", "Anna K.");
await guest.click("#mt-join");
await guest.waitForSelector("#mt-wait");
await lead.waitForSelector("#mt-leute-b .mt-dot-n");
await lead.tapEl("#mt-leute-b");
await lead.waitForSelector(".mt-pi.wait .mt-green");
await lead.tapEl(".mt-pi.wait .mt-green");
await guest.waitForSelector(".mt-tile[data-id]");
r.check("Handy: Gast per Fingertipp hereingelassen", true);
const annaId = await lead.evaluate(() => window.__meet().peers.find((p) => p.name === "Anna K.").id);
const anna = () => lead.evaluate((id) => window.__meet().peers.find((p) => p.id === id), annaId);
// in der Teilnehmerliste antippen
await lead.waitForSelector(`.mt-pi[data-id="${annaId}"]`);
await lead.tapEl(`.mt-pi[data-id="${annaId}"]`);
const fromList = await lead.waitForSelector(".mt-pop", { timeout: 3000 }).then(() => true).catch(() => false);
await shot(lead, "h2a-liste");
r.check("Handy: Person in der Teilnehmerliste antippen öffnet die Rechte", fromList);
if (fromList) await lead.tapAt(195, 40); // neben das Fenster tippen
await lead.waitForTimeout(300);
r.check("Handy: Fenster schließt beim Tippen daneben", (await lead.locator(".mt-pop").count()) === 0);
// Leiste schließen
await lead.tapEl(".mt-side-x");
await lead.waitForTimeout(400);
await shot(lead, "h2b-raum");
const wide = await lead.evaluate(() => { const W = innerWidth; return [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + 1 && !e.closest(".mt-bar-c"); }).slice(0, 8).map((e) => `${e.tagName}.${[...e.classList].join(".")} ${Math.round(e.getBoundingClientRect().right)}`); });
if (wide.length) console.log(await lead.evaluate(() => { const out = []; for (let e = document.querySelector(".mt-room-grid"); e; e = e.parentElement) { const cs = getComputedStyle(e); out.push(`${e.tagName}#${e.id}.${[...e.classList].join(".")} w=${Math.round(e.getBoundingClientRect().width)} disp=${cs.display} gtc=${cs.gridTemplateColumns}`); } const g = document.querySelector(".mt-room-grid"); out.push("kids: " + [...g.children].map((c) => `${c.className} ${Math.round(c.getBoundingClientRect().width)}`).join(" | ")); return out.join("\n"); }));
r.check(`Handy: nichts ragt rechts über den Rand ${wide.join(", ")}`, wide.length === 0);

// 3) Person antippen → Rechte
await lead.waitForFunction(() => document.querySelectorAll(".mt-tile").length === 2);
await lead.tapEl(`.mt-tile[data-id="${annaId}"]`);
const popOpen = await lead.waitForSelector(".mt-pop", { timeout: 3000 }).then(() => true).catch(() => false);
r.check("Handy: Antippen der Kachel öffnet die Rechte", popOpen);
await shot(lead, "h2-rechte");
if (popOpen) {
  const sprechen0 = (await anna()).r.sprechen;
  await lead.tapEl(lead.locator(".mt-pop .mt-sw", { hasText: "Darf sprechen" }));
  await lead.waitForFunction(([id, v]) => window.__meet().peers.find((p) => p.id === id).r.sprechen !== v, [annaId, sprechen0], { timeout: 3000 }).catch(() => {});
  r.check("Handy: „Darf sprechen“ umschalten wirkt", (await anna()).r.sprechen !== sprechen0);
  const chat0 = (await anna()).r.chatten;
  const sw = lead.locator(".mt-pop .mt-sw", { hasText: "Darf chatten" });
  if (await sw.count()) await lead.tapEl(sw);
  await guest.waitForFunction((v) => document.getElementById("mt-chat-in").disabled === v, chat0, { timeout: 3000 }).catch(() => {});
  r.check("Handy: „Darf chatten“ umschalten wirkt beim Gast", (await anna()).r.chatten !== chat0);
  const stumm0 = (await anna()).stumm;
  const sw2 = lead.locator(".mt-pop .mt-sw", { hasText: "Ist gerade stumm" });
  if (await sw2.count()) await lead.tapEl(sw2);
  await lead.waitForFunction(([id, v]) => window.__meet().peers.find((p) => p.id === id).stumm !== v, [annaId, stumm0], { timeout: 3000 }).catch(() => {});
  r.check("Handy: „Ist gerade stumm“ umschalten wirkt", (await anna()).stumm !== stumm0);
  const btns = await lead.$$eval(".mt-pop button, .mt-pop .mt-sw", (els) => els.filter((e) => e.getBoundingClientRect().height > 0).map((e) => Math.round(e.getBoundingClientRect().height)));
  r.check(`Handy: Ziele im Rechte-Fenster mindestens 44 px – ${btns.filter((x) => x < 44).length}`, btns.every((x) => x >= 44));
  const act = lead.locator(".mt-pop .mt-act", { hasText: "Zum Sitzungsadmin" });
  if (await act.count()) await lead.tapEl(act);
  await guest.waitForFunction(() => window.__meet().role === "admin", null, { timeout: 3000 }).catch(() => {});
  r.check("Handy: „Zum Sitzungsadmin“ per Fingertipp", (await guest.evaluate(() => window.__meet().role)) === "admin");
}

// 4) Leitung auf einem zweiten Gerät (Leitungs-Link)
const leitLink = await lead.evaluate(() => { const r = /r=([A-Za-z0-9]+)/.exec(location.hash)?.[1]; const m = JSON.parse(localStorage.getItem("bkb-besprechung-meine") || "[]"); return { r, l: m.find((x) => x.room === r)?.leit }; });
if (leitLink.l) {
  const second = await phone();
  await second.goto(url(`#r=${leitLink.r}&l=${leitLink.l}`));
  await second.waitForSelector("#mt-join");
  r.check("Leitungs-Link: zweites Gerät ist Sitzungsleitung", await second.locator(".mt-badge-lead").isVisible());
  await second.close();
} else r.check("Leitungs-Link: Leitung ist auf dem Gerät gemerkt", false);

// 5) Einstellungen im laufenden Raum
await lead.keyboard.press("Escape");
await lead.waitForTimeout(200);
const setB = lead.locator("#mt-rules-b");
const hasSet = (await setB.count()) > 0 && await setB.isVisible();
r.check("Handy: Knopf für die Spielregeln im Raum sichtbar", hasSet);
if (hasSet) {
  await lead.tapEl(setB);
  await lead.waitForSelector(".mt-rules-pop .mt-sw", { timeout: 3000 }).catch(() => {});
  await shot(lead, "h3-regeln-raum");
  const chatRule = lead.locator(".mt-rules-pop .mt-sw", { hasText: "chatten" });
  if (await chatRule.count()) {
    const v0 = await lead.evaluate(() => window.__meet().rules.chat);
    await lead.tapEl(chatRule);
    const save = lead.locator("#mt-rules-ok");
    if (await save.count()) await lead.tapEl(save);
    await guest.waitForFunction((v) => window.__meet().rules.chat !== v, v0, { timeout: 3000 }).catch(() => {});
    r.check("Handy: Spielregeln im laufenden Raum ändern wirkt", (await guest.evaluate(() => window.__meet().rules.chat)) !== v0);
  } else r.check("Handy: Spielregeln im laufenden Raum ändern wirkt", false);
}
// 5b) Kamera drehen (Front-/Rückkamera)
await lead.keyboard.press("Escape");
await lead.locator("#mt-cam").scrollIntoViewIfNeeded();
await lead.tapEl("#mt-cam");
await lead.waitForSelector("#mt-flip", { timeout: 5000 }).catch(() => {});
await shot(lead, "h5-drehen");
r.check("Handy: mit Kamera an gibt es „Drehen“", (await lead.locator("#mt-flip").count()) === 1);
if (await lead.locator("#mt-flip").count()) {
  await lead.tapEl("#mt-flip");
  await lead.waitForTimeout(1200);
  const st = await lead.evaluate(() => ({ rear: document.querySelector(".mt-tile.me")?.classList.contains("rear"), cam: !!window.__meet().cam && window.__meet().cam.readyState === "live" }));
  r.check("Handy: „Drehen“ wechselt zur Rückkamera (Kamera bleibt an, Bild nicht gespiegelt)", st.rear && st.cam);
  await lead.tapEl("#mt-flip");
  await lead.waitForTimeout(1200);
  r.check("Handy: noch einmal „Drehen“ → wieder Frontkamera", await lead.evaluate(() => !document.querySelector(".mt-tile.me")?.classList.contains("rear") && window.__meet().cam?.readyState === "live"));
}

// 5c) Android: Bildschirm teilen geht im Browser nicht → „Bild zeigen“ (Bildschirmfoto/Foto)
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ["camera", "microphone"] });
  await ctx.addInitScript(() => { delete MediaDevices.prototype.getDisplayMedia; });
  const andro = await ctx.newPage();
  andro.on("pageerror", (e) => errors.push(e.message));
  await andro.goto(url());
  await andro.waitForSelector("#mt-create");
  await andro.fill("#mt-title", "Android-Runde");
  await andro.fill("#mt-name", "Marcel");
  await andro.click("#mt-create");
  await andro.waitForSelector("#mt-join");
  await andro.click("#mt-join");
  await andro.waitForSelector("#mt-screen");
  r.check("Android: statt „Bildschirm“ gibt es „Bild zeigen“", (await andro.textContent("#mt-screen")).includes("Bild zeigen"));
  const chooser = andro.waitForEvent("filechooser", { timeout: 4000 }).catch(() => null);
  await andro.click("#mt-screen");
  const fc = await chooser;
  r.check("Android: „Bild zeigen“ öffnet die Bildauswahl", !!fc);
  if (fc) {
    await fc.setFiles(new URL("../../public/news/teilen-vorschau.webp", import.meta.url).pathname);
    await andro.waitForFunction(() => window.__meet()?.scr?.readyState === "live", null, { timeout: 4000 }).catch(() => {});
    await andro.waitForTimeout(800);
    await shot(andro, "h6-bild-zeigen");
    r.check("Android: das Bild wird wie ein geteilter Bildschirm gezeigt", await andro.evaluate(() => window.__meet().scr?.readyState === "live" && document.querySelector(".mt-tile.me")?.classList.contains("screen")));
    await andro.click("#mt-screen");
    await andro.waitForTimeout(500);
    r.check("Android: „Bild aus“ beendet das Zeigen", await andro.evaluate(() => !window.__meet().scr));
  }
  await ctx.close();
}

// 6) Leitung verlässt: Auswahl „Für alle beenden“ oder „Nur ich gehe“
await lead.keyboard.press("Escape");
await lead.locator("#mt-leave").scrollIntoViewIfNeeded();
await lead.tapEl("#mt-leave");
const leavePop = await lead.waitForSelector("#mt-leave-me", { timeout: 3000 }).then(() => true).catch(() => false);
await shot(lead, "h4-verlassen");
r.check("Handy: Leitung verlässt → Auswahl „Für alle beenden“ / „Nur ich gehe“", leavePop && (await lead.locator("#mt-leave-all").count()) === 1);
if (leavePop) await lead.tapEl("#mt-leave-me");
await lead.waitForTimeout(1500);
r.check("Nur die Leitung geht: Gast bleibt im Raum", (await guest.locator(".mt-tile").count()) >= 1 && (await guest.evaluate(() => !!window.__meet())));
r.check("Keine Fehler auf den Seiten", errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
process.exit(r.finish());
