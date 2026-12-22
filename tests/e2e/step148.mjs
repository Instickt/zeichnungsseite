// Schritt 148: Heizung planen: Haus und Räume, Heizkörper, Wärmepumpe, Rohre, Speicher, Ergebnis; PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 };
async function open(opts, tag) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: "reduce" }); await ctx.addInitScript(() => localStorage.setItem("bkbcadx.plan.bereich", "heizung")); const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.view3d); await p.waitForTimeout(400); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); return p;
}
const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/heiz-${name}.png` }); } };
const nav = (p, v) => p.click(`[data-nav="${v}"]`), txt = (p, s) => p.textContent(s), num = async (p, s) => Number((await txt(p, s)).replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
const wide = (p) => p.evaluate(() => [document.querySelector("#heizung"), ...document.querySelectorAll("#heizung .hz-body, #heizung .hz-side, #heizung .hz-list")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className));
const small = (p) => p.evaluate(() => [...document.querySelectorAll("#heizung button, #heizung input, #heizung select, #heizung summary")].filter((e) => e.checkVisibility()).map((e) => ({ t: e.id || e.textContent, h: e.getBoundingClientRect().height })).filter((x) => x.h < 43.5));
const saved = (p) => p.evaluate(() => window.__plan.editor.project.heating ?? null);

/* PC */
const p = await open(PC, "PC");
r.check("Menüband: zwei Knöpfe, alle als Heizung markiert, die Leiste passt ganz ins Bild", (await p.locator('[data-only-area="heizung"] button.rb:visible').count()) === 2 && (await p.evaluate(() => { const e = document.querySelector(".bkb-bar"); return e.scrollWidth <= e.clientWidth + 1; })));
for (const [id, view] of [["heating", "start"], ["heat-floor", "floor"]]) {
  await p.evaluate((i) => document.querySelector(`#pl-${i}`).click(), id); await p.waitForSelector(`#heizung .hz-${view}`);
  r.check(`Knopf ${id}: richtiger Schritt und bewegtes Hinweisbild`, await p.evaluate(() => !!document.querySelector("#panel animate, .panel animate, .pl-help-anim animate"))); await p.click("#hz-close");
}
await p.evaluate(() => document.querySelector("#pl-heating").click()); const seen = []; for (const v of ["haus", "koerper", "floor", "pumpe", "rohre", "speicher", "parts", "blatt"]) { if (v === "haus") await p.click("#hz-go-haus"); else await nav(p, v); await p.waitForSelector(`#heizung .hz-${v}`); seen.push(await p.evaluate(() => document.querySelector("#panel svg animate, .panel svg animate, .pl-help-anim svg animate")?.closest("svg")?.getAttribute("aria-label") ?? document.querySelector("#panel, .panel")?.textContent.slice(0, 60))); }
r.check("jeder Schritt zeigt sein eigenes bewegtes Hinweisbild", new Set(seen).size === 8, seen.join(" | ")); await p.click("#hz-close");
r.check("nur ansehen ändert nichts am Projekt", (await saved(p)) === null);
await p.evaluate(() => document.querySelector("#pl-heating").click()); await shot(p, "pc-1-leer");
await p.click("#hz-go-haus"); await p.click("#hz-add");
const row = () => txt(p, ".hz-row[data-room]");
r.check("neuer Raum: nichts ist vorgegeben, alles Fehlende wird genannt", /Länge, Breite, Höhe, Außenwände, Fenster, was darüber ist, was darunter ist/.test(await row()) && (await txt(p, "#hz-load")) === "offen" && (await p.inputValue("#hz-rw")) === "" && (await p.inputValue("#hz-rh")) === "" && (await p.inputValue("#hz-glass")) === "", await row()); await shot(p, "pc-1b-offen");
await p.fill("#hz-rw", "5"); await p.fill("#hz-rd", "4"); await p.fill("#hz-rh", "2,5"); await p.fill("#hz-name", "Wohnzimmer"); await p.click('.hz-mini [data-wall="0"]', { force: true }); await p.click("#hz-nowin");
for (const t of ["Beheizter Raum", "Keller oder Erdreich"]) await p.locator(".hz-chip", { hasText: t }).first().click();
r.check("Raum vollständig, das Haus fehlt noch", !/fehlt/.test(await row()) && /offen/.test(await row()) && (await txt(p, "#hz-load")) === "offen");
await nav(p, "koerper"); r.check("Heizkörper: ohne Baujahr wird nicht gerechnet, der Hinweis führt hin", /Baujahr/.test(await txt(p, '[data-miss="haus"]')) && !(await p.$(".hz-rad"))); await p.click('[data-miss="haus"]');
await p.selectOption("#hz-age", "1978"); await p.fill("#hz-out", "-12"); await p.locator(".hz-row[data-room]").first().click();
const a = await num(p, "#hz-load"); r.check("jetzt steht die Heizlast da", a > 0.3 && a < 5, String(a)); await p.click('.hz-mini [data-wall="1"]', { force: true }); const b = await num(p, "#hz-load"); r.check("zweite Außenwand antippen: mehr Heizlast", b > a, `${a} → ${b}`);
await p.click("#hz-win"); r.check("Fenster dazu: mehr Heizlast", (await num(p, "#hz-load")) > b); await p.fill("#hz-rh", ""); r.check("Feld geleert: wieder offen", (await txt(p, "#hz-load")) === "offen"); await p.fill("#hz-rh", "2,5"); const full = await num(p, "#hz-load"); await p.click("#hz-house"); await p.selectOption("#hz-age", "2002"); r.check("neueres Haus: weniger Heizlast", (await num(p, "#hz-load")) < full);
await nav(p, "pumpe"); r.check("Wärmepumpe: Personen fehlen noch", /Personen/.test(await txt(p, '[data-miss="haus"]'))); await p.click('[data-miss="haus"]');
await nav(p, "koerper"); const rid = await p.getAttribute("[data-rad]", "data-rad"); await p.click(`#hz-have-${rid}`); r.check("vorhandener Heizkörper: erst wählen, dann rechnen", /Wähle Typ/.test(await txt(p, "[data-rad]")) && /noch kein Heizkörper/.test(await txt(p, "#hz-verdict")));
await p.selectOption(`#hz-t-${rid}`, "22"); await p.selectOption(`#hz-h-${rid}`, "600"); r.check("noch ohne Länge kein Ergebnis", !/reicht/.test(await txt(p, "[data-rad]"))); await p.selectOption(`#hz-l-${rid}`, "1000"); r.check("mit Länge steht das Ergebnis da", /reicht/.test(await txt(p, "[data-rad]"))); await nav(p, "haus");
await p.waitForTimeout(900); r.check("gesichert wird schon während der Eingabe", (await saved(p))?.rooms.length === 1);
await p.selectOption("#hz-city", "Köln"); r.check("Stadt setzt die Temperatur", (await p.inputValue("#hz-out")) === "-7"); await p.click("#hz-close");
r.check("beim Schließen gesichert", (await saved(p))?.rooms.length === 1 && (await saved(p)).outside === -7); await p.evaluate(() => window.__plan.editor.undo()); r.check("ein Rückgängig nimmt alles zurück", (await saved(p)) === null);
await p.evaluate(() => document.querySelector("#pl-heating").click()); await p.click("#hz-sample"); await p.locator(".hz-row").nth(5).click(); await shot(p, "pc-3-raum"); await p.click("#hz-house"); await shot(p, "pc-2-heizlast"); await p.click("#hz-back"); await shot(p, "pc-1-start"); await p.click("#hz-go-koerper");
r.check("zu kleiner Heizkörper wird genannt", /Schlafzimmer|Kinderzimmer|Bad|Arbeitszimmer|Flur/.test(await txt(p, "#hz-verdict"))); await shot(p, "pc-4-heizkoerper-vorher");
await p.click("#hz-fit-all"); r.check("„Überall passende wählen“: alle werden warm", /Alle Räume/.test(await txt(p, "#hz-verdict")) && !(await p.$(".hz-rad.bad"))); await shot(p, "pc-5-heizkoerper-nachher");
await nav(p, "floor"); r.check("Räume mit Fußbodenheizung stehen bereit", (await p.locator(".hz-chip.on").first().textContent()) === "Wohnzimmer"); await shot(p, "pc-6-fussboden");
await nav(p, "pumpe"); await p.fill("#hz-cold", "7,5"); await p.fill("#hz-mild", "8,5"); await p.fill("#hz-lw", "54"); await p.fill("#hz-dist", "9"); r.check("Heizstab und Schall stehen da", /Heizstab/.test(await txt(p, "#hz-biv")) && /dB/.test(await txt(p, "#hz-sound")), (await txt(p, "#hz-biv")) + (await txt(p, "#hz-sound"))); await p.evaluate(() => document.activeElement.blur()); await shot(p, "pc-7-waermepumpe");
await nav(p, "rohre"); const pipes = await p.locator(".hz-run-size b").allTextContents(); await p.click("#hz-m-verbund"); r.check("anderes Rohr: andere Größen", (await p.locator(".hz-run-size b").allTextContents()).join() !== pipes.join()); await p.click("#hz-m-kupfer"); await shot(p, "pc-8-rohre");
await nav(p, "speicher"); await p.waitForSelector('.hz-speicher[data-pics="ok"]', { timeout: 40_000 }); await p.click("#hz-pu-yes"); r.check("Puffer rechnet mit", (await num(p, "#hz-pu-l")) >= 100); await shot(p, "pc-9-speicher");
await nav(p, "blatt"); r.check("Ergebnis: alle acht Räume mit Wassermenge", (await p.locator("#hz-t-rooms tbody tr").count()) === 8 && /l\/h/.test(await txt(p, "#hz-t-rooms"))); await shot(p, "pc-10-ergebnis");
const printed = await p.evaluate(async () => { let html = ""; const o = Node.prototype.appendChild; void o; const add = document.body.append.bind(document.body); document.body.append = (...k) => { add(...k); for (const e of k) if (e.tagName === "IFRAME") e.contentWindow.print = () => { html = e.contentDocument.body.textContent; }; }; document.querySelector("#hz-print").click(); return html; });
r.check("Druck enthält Titel und Räume", /Heizung: Vorplanung/.test(printed) && /Wohnzimmer/.test(printed) && /Kupfer/.test(printed));
await nav(p, "floor"); await p.click("#hz-plan-go"); await p.waitForTimeout(300); r.check("verlegter Raum merkt sich seine Zeichnung", (await saved(p)).rooms[0].from?.length > 2);
await p.evaluate(() => document.querySelector("#pl-heating").click()); await p.click("#hz-go-blatt"); await p.click("#hz-put"); await p.waitForTimeout(400);
const bom = await p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).map((x) => `${x.text}|${x.spec}|${x.qty}`)); r.check("Stückliste: Wärmepumpe mit kW, Speicher, Heizkörper, Rohre mit offener Länge", bom.some((x) => /Wärmepumpe.*mindestens [\d,]+ kW/.test(x)) && bom.some((x) => /Warmwasserspeicher.*250 l/.test(x)) && bom.filter((x) => /^Heizkörper\|Typ/.test(x)).length >= 4 && bom.some((x) => /Heizungsrohr Kupfer.*null/.test(x)), bom.join(" ; ").slice(0, 600)); await shot(p, "pc-11-plan");
await p.evaluate(() => window.__plan.editor.undo()); r.check("ein Rückgängig nimmt die Übernahme zurück", !(await p.evaluate(() => window.__plan.editor.project.bom.manual.some((m) => m.id.startsWith("hzhk-"))))); r.check("Eingaben bleiben dabei erhalten", (await saved(p)).rooms.length === 8);

/* Gemeinsam: zwei Personen im selben Raum */
if (process.env.LIVE !== "0") {
  const person = async (o, name, url) => { const c = await browser.newContext(o); await c.addInitScript((n) => { localStorage.setItem("bkbcadx.live.name", n); localStorage.setItem("bkbcadx.plan.bereich", "heizung"); }, name); const q = await c.newPage(); q.setDefaultTimeout(9000); q.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); await q.goto(url); await q.waitForFunction(() => window.__plan?.view3d); await q.waitForTimeout(400); return q; };
  const hit = (q, s) => q.evaluate((x) => document.querySelector(x).click(), s);
  const A = await person(PC, "Anna", new URL("planung.html", BASE).href); await A.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  await hit(A, "#pl-heating"); await A.click("#hz-sample"); await A.click("#hz-close"); await hit(A, "#pl-live"); await A.click("#live-create"); await A.waitForSelector("#live-link-edit"); const link = await A.inputValue("#live-link-edit"); await hit(A, "#live-dlg button[value=cancel]");
  const B = await person(M, "Ben", link.replace(".html#", ".html?mobil#")); await B.click("#live-join-go"); await B.waitForFunction(() => window.__plan.editor.project.heating?.rooms.length === 8);
  for (const q of [A, B]) { await hit(q, "#pl-heating"); await q.click("#hz-go-haus"); } await A.locator(".hz-row[data-room]").nth(0).click(); await B.locator(".hz-row[data-room]").nth(1).tap();
  await A.fill("#hz-name", "Stube"); await B.click("#hz-win"); await B.fill("#hz-temp", "21");
  const both = (q) => q.waitForFunction(() => { const h = window.__plan.editor.project.heating.rooms; return h[0].name === "Stube" && h[1].temp === 21 && h[1].glass > 2; }).then(() => true, () => false);
  r.check("beide ändern gleichzeitig verschiedene Räume, nichts geht verloren", (await both(A)) && (await both(B)));
  r.check("die Liste zieht im offenen Fenster nach", await B.waitForFunction(() => /Stube/.test(document.querySelector(".hz-list").textContent)).then(() => true, () => false) && await A.waitForFunction(() => /21 °C/.test(document.querySelector(".hz-list").textContent)).then(() => true, () => false)); if (SHOT) { await shot(A, "live-pc"); await shot(B, "live-handy"); }
  await A.click("#hz-add"); await A.fill("#hz-name", "Keller"); r.check("neuer Raum kommt beim anderen an", await B.waitForFunction(() => /Keller/.test(document.querySelector(".hz-list").textContent)).then(() => true, () => false));
  await A.click("#hz-close"); await A.evaluate(() => window.__plan.editor.undo()); await A.waitForTimeout(600); const u = (await saved(A)).rooms; r.check("Rückgängig nimmt nur die eigenen Eingaben zurück", u.length === 8 && u[0].name === "Wohnzimmer" && u[1].temp === 21, JSON.stringify(u.map((x) => [x.name, x.temp])));
}

/* Handy */
const h = await open(M, "Handy"); await h.evaluate(() => document.querySelector("#pl-heating").click()); await h.waitForSelector("#hz-sample"); await h.click("#hz-sample"); await h.click("#hz-back"); await shot(h, "handy-1-start");
for (const v of ["haus", "koerper", "floor", "pumpe", "rohre", "speicher", "parts", "blatt"]) { if (await h.isVisible("#hz-go-haus")) await h.click(`#hz-go-${v}`); else await nav(h, v); await h.waitForSelector(`#heizung .hz-${v}`); await h.waitForTimeout(150); if (v === "speicher") await h.waitForSelector('.hz-speicher[data-pics="ok"]', { timeout: 40_000 }); await shot(h, `handy-${v}`); const w = await wide(h), s = await small(h); r.check(`Handy ${v}: nichts ragt hinaus, Ziele mindestens 44 px`, !w.length && !s.length, JSON.stringify([w, s.slice(0, 4)])); }
await nav(h, "haus"); await h.locator(".hz-row").nth(5).tap(); r.check("Handy: Raum öffnet sich über der Liste", (await h.isVisible("#hz-rooms-back")) && !(await h.isVisible("#hz-house"))); await shot(h, "handy-raum");
await h.locator("#hz-age, #hz-kind").first().scrollIntoViewIfNeeded(); await h.locator("#hz-temp").tap(); await h.waitForTimeout(500); await shot(h, "handy-drehrad");
r.check("Handy: Drehrad liegt über dem Fenster und lässt sich bedienen", await h.evaluate(() => { const b = document.querySelector(".m-pk-ok")?.getBoundingClientRect(); return !!b && !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest(".m-pk-ok"); }));
const was = await h.inputValue("#hz-temp"); await h.locator(".m-picker .m-wheel-item", { hasText: /^22$/ }).first().click(); await h.waitForTimeout(500); await h.locator(".m-pk-ok").tap(); await h.waitForTimeout(400);
r.check("Handy: gewählte Zahl wird übernommen, das Fenster bleibt offen", (await h.inputValue("#hz-temp")) !== was && (await h.isVisible("#hz-rooms-back")), await h.inputValue("#hz-temp"));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
