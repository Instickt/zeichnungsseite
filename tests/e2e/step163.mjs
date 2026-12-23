// Schritt 163: Fehlende Angaben sind golden hinterlegt, bis etwas eingetragen ist; ein Pfeil zeigt, wohin man scrollen muss. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const VIEWS = { Handy: { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }, PC: { viewport: { width: 1280, height: 800 } } };
for (const [tag, opts] of Object.entries(VIEWS)) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: SHOT ? 2 : 1, reducedMotion: "reduce" }); await ctx.addInitScript(() => { try { localStorage.setItem("bkbcadx.plan.bereich", "heizung"); } catch { /* Vorschau */ } });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => { if (!/localStorage/.test(e.message)) errors.push(`${tag}: ${e.message}`); });
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.view3d); await p.waitForTimeout(400);
  const close = () => p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())), tap = (q) => p.evaluate((s) => document.querySelector(s).click(), q); await close();
  const settle = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok)))));
  const open = async () => { await settle(); return p.evaluate(() => [...document.querySelectorAll("dialog[open] [data-fehlt]")].filter((e) => e.checkVisibility()).map((e) => e.id || e.className)); };
  const arrow = async () => { await settle(); return p.evaluate(() => document.querySelector("dialog[open] .fehlt-pfeil:not([hidden])")?.getAttribute("aria-label") ?? ""); };
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOT}/fehlt-${tag}-${n}.png` }); } };
  const has = (l, ...ids) => l.length === ids.length && ids.every((i) => l.includes(i));

  await tap("#pl-heating"); await p.click("#hz-go-floor"); let l = await open(); await shot("1-leer");
  r.check(`${tag}: Länge und Breite sind markiert, sonst nichts`, has(l, "hz-w", "hz-d"), l.join());
  await p.fill("#hz-w", "5"); l = await open(); r.check(`${tag}: eingetragen, Markierung weg`, has(l, "hz-d"), l.join());
  await p.fill("#hz-w", ""); l = await open(); r.check(`${tag}: wieder geleert, wieder markiert`, has(l, "hz-w", "hz-d"), l.join());
  await p.fill("#hz-w", "0,2"); await p.fill("#hz-d", "4"); l = await open(); r.check(`${tag}: unmögliches Maß bleibt markiert`, has(l, "hz-w"), l.join());
  await p.fill("#hz-w", "5"); await p.evaluate(() => { document.activeElement.blur(); document.querySelector(".hz-side").scrollTop = 0; });
  r.check(`${tag}: Pfeil zeigt nach unten zum Weg zum Verteiler`, /unten/.test(await arrow()) && has(await open(), "hz-feed")); await shot("2-pfeil");
  await p.click(".fehlt-pfeil:not([hidden])"); r.check(`${tag}: Pfeil führt hin und verschwindet`, (await arrow()) === "" && (await p.locator("#hz-feed").evaluate((e) => { const a = e.getBoundingClientRect(), b = e.closest(".hz-side").getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; }))); await shot("3-ziel");
  await p.fill("#hz-feed", "3"); r.check(`${tag}: alles da, nichts mehr markiert`, !(await open()).length && !(await arrow()));

  await p.click('[data-nav="haus"]'); await p.click("#hz-add"); l = await open(); await shot("4-raum");
  r.check(`${tag}: neuer Raum: alle offenen Angaben markiert`, ["hz-rw", "hz-rd", "hz-rh", "hz-glass", "hz-mini"].every((i) => l.includes(i)) && l.filter((x) => x === "hz-ask").length === 2, l.join());
  await p.click("#hz-nowin"); await p.click("#hz-none"); for (const t of ["Beheizter Raum", "Keller oder Erdreich"]) await p.locator(".hz-chip", { hasText: t }).first().click();
  for (const [q, v] of [["#hz-rw", "5"], ["#hz-rd", "4"], ["#hz-rh", "2,5"]]) await p.fill(q, v); await p.evaluate(() => document.activeElement.blur());
  l = await open(); r.check(`${tag}: Raum fertig, nur noch das Haus ist markiert`, has(l, tag === "PC" ? "hz-house" : "hz-rooms-back"), l.join()); if (tag === "Handy") r.check("Handy: Pfeil zeigt nach oben", /oben/.test(await arrow()));
  await close();

  await tap("#ks-open-btn"); r.check(`${tag}: Schall: fünf offene Angaben`, (await open()).length === 5); await p.fill("#ks-lw", "60"); r.check(`${tag}: beim Tippen verschwindet die Markierung sofort`, !(await open()).includes("ks-lw")); await shot("5-schall"); await close();
  await tap("#kp-open-btn"); await tap("#kp-blank"); l = await open(); r.check(`${tag}: Montageprotokoll: Kunde, Adresse und zwei Seriennummern`, l.includes("kp-cust") && l.includes("kp-addr") && l.filter((x) => /-serial$/.test(x)).length === 2 && l.length === 4, l.join());
  for (const [s, n] of [["kaelte", 3], ["druck", 4], ["vakuum", 4], ["lauf", 4], ["checks", 10], ["blatt", 4]]) { await tap(`[data-step="${s}"]`); l = await open(); r.check(`${tag}: Montageprotokoll, ${s}: ${n} markiert`, l.length === n, l.join()); if (s === "checks") await shot("6-geprueft"); } await close();
  await tap("#pl-sales-open"); await tap("#sl-new-rechnung"); await tap("#sl-tab-dokument"); l = await open(); r.check(`${tag}: Rechnung: Pflichtfelder und die Reiter mit Lücken`, has(l, "sl-tab-firma", "sl-tab-positionen", "sl-service", "sl-cu-name", "sl-cu-street", "sl-cu-zip", "sl-cu-city"), l.join()); await shot("7-rechnung");
  await tap("#sl-tab-positionen"); await tap("#sl-add-pos"); l = await open(); r.check(`${tag}: Position: Menge, Bezeichnung und Preis`, ["sl-pos-title-0", "sl-pos-qty-0", "sl-pos-price-0"].every((i) => l.includes(i)), l.join());
  await tap("#sl-euer"); await tap("#eu-add-in"); l = await open(); r.check(`${tag}: EÜR: offene Angaben markiert`, ["eu-company", "eu-activity", "eu-paid-0", "eu-net-0", "eu-nr-0"].every((i) => l.includes(i)), l.join()); await ctx.close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
