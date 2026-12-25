// Schritt 186: Leitungsplanung und Betriebs-App. Verbinden, Rechnung speichern, Plan einem Kunden zuordnen, zweites Gerät. PC und Handy.
// Die Betriebs-App ist nachgestellt; das Programm läuft wie im Shop unter www.shop-bkb.de/cad.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), SHOP = "https://www.shop-bkb.de", KUNDE = "11111111-2222-4333-8444-555555555555";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }), errors = [];
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
const cookie = { name: "wixSession", url: SHOP, value: encodeURIComponent(JSON.stringify({ clientId: "x", tokens: { refreshToken: { value: "r", role: "member" } } })) };

function account() {
  const papers = new Map(), plans = new Map(), parts = new Map(); let n = 0;
  const people = [{ id: KUNDE, name: "Familie Sommer", strasse: "Beispielweg 3", plz: "54321", ort: "Beispielort" }];
  const answer = (q, b) => {
    if (!b) {
      if (q.has("planung")) return { stand: "da", konto: "k1", papiere: [...papers.values()], app: [], kunden: people, firma: { name: "Muster Klima" } };
      if (q.has("plaene")) return { stand: "da", konto: "k1", kunden: people, plaene: [...plans.values()] };
      return { stand: "da", daten: parts.get(`${q.get("plan")}/${q.get("teil")}`) ?? "" };
    }
    if (b.art === "planung") { const am = {}; for (const x of b.papiere) { if (x.daten === null) papers.delete(x.id); else papers.set(x.id, { ...x, am: am[x.id] = `t${++n}` }); } return { stand: "da", am }; }
    return { stand: "da", ok: true, plan: b.art === "plan" ? { id: b.plan } : undefined };
  };
  return { papers, plans, parts, answer, posts: [] };
}
async function device(acc, opts, login = true) {
  const ctx = await browser.newContext({ ...opts, locale: "de-DE", timezoneId: "Europe/Berlin" }); if (login) await ctx.addCookies([cookie]);
  await ctx.route(`${SHOP}/**`, async (x) => {
    const u = new URL(x.request().url());
    if (u.pathname === "/api/app") { const b = x.request().method() === "POST" ? x.request().postDataJSON() : null; if (b) acc.posts.push(b); return x.fulfill({ json: acc.answer(u.searchParams, b) }); }
    if (!u.pathname.startsWith("/cad/")) return x.fulfill({ status: 404, body: "" });
    return x.fulfill({ response: await x.fetch({ url: new URL(u.pathname.slice(5) + u.search, BASE).href }) });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
const open = async (p, q = "") => { await p.goto(`${SHOP}/cad/planung.html${q}`); await p.waitForFunction(() => window.__plan?.detect); };
const click = (p, s) => p.evaluate((s) => document.querySelector(s).click(), s), clear = (p) => p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));

for (const [name, opts] of [["pc", { viewport: { width: 1400, height: 860 } }], ["handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const acc = account(), p = await device(acc, opts); await open(p); await clear(p);
  await click(p, "#pl-sales-open"); await p.waitForSelector("#sl-app:not([hidden])");
  r.check(`${name}: vor dem Verbinden wird nichts gespeichert`, acc.posts.length === 0 && /Verbinden/.test(await p.textContent("#sl-app")));
  await p.click("#sl-app-act"); await p.waitForFunction(() => /gespeichert,/.test(document.querySelector("#sl-app").textContent));
  await p.click("#sl-new-rechnung"); await p.selectOption("#sl-cu-app", KUNDE);
  r.check(`${name}: Kunde aus der App füllt die Anschrift`, (await p.inputValue("#sl-cu-street")) === "Beispielweg 3" && (await p.inputValue("#sl-cu-city")) === "Beispielort");
  await p.waitForTimeout(2200); const paper = [...acc.papers.values()].find((x) => x.art === "rechnung");
  r.check(`${name}: Rechnung liegt im Konto`, paper?.daten.customer.name === "Familie Sommer" && paper.daten.customer.appId === KUNDE);
  if (name === "handy") r.check("handy: Knöpfe mindestens 44 px", await p.evaluate(() => [...document.querySelectorAll("#sl-app button, #sl-app a")].filter((b) => b.offsetParent).every((b) => b.getBoundingClientRect().height >= 44)));
  const second = await device(acc, opts); await open(second, `?papier=${paper.id}`); await second.waitForSelector("#pl-sales[open]"); await second.waitForSelector("#sl-app:not([hidden])"); await second.click("#sl-app-act");
  await second.waitForFunction(() => document.querySelector("#sl-cu-name")?.value === "Familie Sommer");
  r.check(`${name}: zweites Gerät zeigt die Rechnung, Adresse aufgeräumt`, !second.url().includes("papier"));
  await second.waitForFunction(() => document.querySelector("#sl-app-act")?.textContent === "Trennen"); await second.click("#sl-app-act");
  r.check(`${name}: nach dem Trennen steht da, dass alles im Konto bleibt`, /Getrennt.*bleibt dort/.test(await second.textContent("#sl-app")) && acc.papers.has(paper.id)); await second.context().close();
  await clear(p); await click(p, "#pl-app-open"); await p.waitForSelector("#pl-app-who");
  if (SHOT) await p.screenshot({ path: `${SHOT}/betriebsapp-${name}.png` });
  const before = acc.posts.length; await p.click("#pl-app-save"); await p.waitForTimeout(300);
  r.check(`${name}: ohne Kunde wird nichts zugeordnet`, acc.posts.length === before && await p.isVisible("#pl-app-who"));
  await p.selectOption("#pl-app-who", KUNDE); await p.fill("#pl-app-name", "Schlafzimmer"); await p.click("#pl-app-save"); await p.waitForFunction(() => !!window.__plan.editor.project.appPlan);
  const sent = acc.posts.slice(before), id = await p.evaluate(() => window.__plan.editor.project.appPlan);
  r.check(`${name}: Plan mit Bild und Teil beim Kunden`, sent.some((x) => x.art === "planteil" && x.nr === "bild") && sent.some((x) => x.art === "planteil" && x.nr === "0") && sent.at(-2).art === "plan" && JSON.stringify(sent.at(-2)).includes(KUNDE) && sent.at(-1).nr === "material", JSON.stringify(sent.map((x) => [x.art, x.nr])));
  r.check(`${name}: Hilfe mit bewegtem Bild`, await p.evaluate(() => !!document.querySelector('svg[aria-label^="Kunde zuordnen"] animate, svg[aria-label^="Kunde zuordnen"] animateTransform')), id);
  await p.context().close();
  const guest = await device(account(), opts, false); await open(guest); await clear(guest);
  r.check(`${name}: ohne Anmeldung ist nichts davon zu sehen`, await guest.evaluate(() => document.getElementById("pl-app-open").hidden));
  await guest.context().close();
}
r.check("keine Fehler im Programm", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
