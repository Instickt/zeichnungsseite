// Schritt 187: Rechte im Team der Betriebs-App. Nur ansehen, alles gesperrt, Monteur, Hauptnutzer. PC und Handy.
// Die Betriebs-App ist nachgestellt; das Programm läuft wie im Shop unter www.shop-bkb.de/cad.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), SHOP = "https://www.shop-bkb.de", KUNDE = "11111111-2222-4333-8444-555555555555";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }), errors = [];
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
const cookie = { name: "wixSession", url: SHOP, value: encodeURIComponent(JSON.stringify({ clientId: "x", tokens: { refreshToken: { value: "r", role: "member" } } })) };

function account(darf) {
  const papers = new Map(), plans = new Map(), parts = new Map(); let n = 0;
  const people = [{ id: KUNDE, name: "Familie Sommer", strasse: "Beispielweg 3", plz: "54321", ort: "Beispielort" }];
  const answer = (q, b) => {
    if (!b) {
      if (q.has("darf")) return { konto: "k1", darf };
      if (q.has("planung")) return { stand: "da", konto: "k1", darf, papiere: [...papers.values()], app: [], kunden: people, firma: { name: "Muster Klima" } };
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

const VIEW = { plan: "sehen", rechnungen: true }, NONE = { plan: "nein" }, WORK = { plan: "bearbeiten", aufmass: true };
const seen = (p) => p.evaluate(() => { const on = (id) => !document.getElementById(id).hidden; return { app: on("pl-app-open"), camera: on("pl-camera"), sales: on("pl-sales-open"), lock: document.body.classList.contains("team-readonly") }; });
const draw = (p) => p.evaluate(() => { const e = window.__plan.editor, n = e.project.pages.length; e.commit("Test", (x) => x.pages.push({ ...structuredClone(x.pages[0]), id: "neu" })); return e.project.pages.length - n; });
for (const [name, opts] of [["pc", { viewport: { width: 1400, height: 860 } }], ["handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  for (const [who, darf, want, adds] of [["nur ansehen", VIEW, { app: false, camera: false, sales: true, lock: true }, 0], ["kein Zugriff", NONE, { app: false, camera: false, sales: false, lock: true }, 0], ["Monteur", WORK, { app: true, camera: true, sales: false, lock: false }, 1], ["Hauptnutzer", null, { app: true, camera: true, sales: true, lock: false }, 1]]) {
    const acc = account(darf), p = await device(acc, opts); await open(p); await clear(p); await p.waitForTimeout(400);
    const got = await seen(p); r.check(`${name}, ${who}: zeigt das Richtige`, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
    r.check(`${name}, ${who}: Ändern ${adds ? "geht" : "geht nicht"}`, (await draw(p)) === adds);
    if (name === "handy") r.check(`handy, ${who}: Sprungmarke „Maß nehmen“ passt`, (await p.evaluate(() => [...document.querySelectorAll(".m-chips *")].some((c) => c.textContent.trim() === "Maß nehmen"))) === want.camera);
    if (darf === VIEW) {
      if (SHOT) { await p.screenshot({ path: `${SHOT}/rechte-${name}.png` }); }
      await click(p, "#pl-sales-open"); await p.waitForSelector("#sl-app:not([hidden])"); await p.click("#sl-app-act"); await p.waitForFunction(() => /gespeichert,/.test(document.querySelector("#sl-app").textContent));
      r.check(`${name}, ${who}: kein Angebot, keine EÜR, Firmendaten gesperrt`, await p.evaluate(() => document.getElementById("sl-new-angebot").hidden && document.getElementById("sl-euer").hidden && !document.getElementById("sl-new-rechnung").hidden && !!document.getElementById("sl-team-note") && document.getElementById("sl-c-name").disabled));
      if (SHOT) await p.screenshot({ path: `${SHOT}/rechte-firma-${name}.png` });
      // Rechte ändern sich: beim nächsten Öffnen gelten die neuen
      const next = await p.context().newPage(); darf.plan = "bearbeiten"; await open(next); await next.waitForFunction(() => !document.body.classList.contains("team-readonly")); r.check(`${name}: neue Rechte gelten beim nächsten Öffnen`, (await draw(next)) === 1); darf.plan = "sehen";
    }
    await p.context().close();
  }
}
r.check("keine Fehler im Programm", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
