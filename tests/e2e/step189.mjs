// Schritt 189: Aus der Betriebs-App in den Leitungsplan (?kunde=…) und mit „Zurück zu …“ wieder zum Kunden. Der Plan ist dann gespeichert, mit Stückliste. PC und Handy.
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
    return { stand: "da", ok: true, plan: b.art === "plan" ? (plans.set(b.plan, { id: b.plan, name: b.name, kunde: b.kunde, am: "t", fassung: b.fassung, teile: b.teile }), plans.get(b.plan)) : undefined };
    
  };
  return { papers, plans, parts, answer, posts: [] };
}
async function device(acc, opts, login = true) {
  const ctx = await browser.newContext({ ...opts, locale: "de-DE", timezoneId: "Europe/Berlin" }); if (login) await ctx.addCookies([cookie]);
  await ctx.route(`${SHOP}/**`, async (x) => {
    const u = new URL(x.request().url());
    if (u.pathname === "/app") return x.fulfill({ contentType: "text/html", body: "App" });
    if (u.pathname === "/api/app") { if (acc.off) return x.abort(); const b = x.request().method() === "POST" ? x.request().postDataJSON() : null; if (b) acc.posts.push(b); return x.fulfill({ json: acc.answer(u.searchParams, b) }); }
    if (!u.pathname.startsWith("/cad/")) return x.fulfill({ status: 404, body: "" });
    return x.fulfill({ response: await x.fetch({ url: new URL(u.pathname.slice(5) + u.search, BASE).href }) });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
const open = async (p, q = "") => { await p.goto(`${SHOP}/cad/planung.html${q}`); await p.waitForFunction(() => window.__plan?.detect); };
const click = (p, s) => p.evaluate((s) => document.querySelector(s).click(), s), clear = (p) => p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));

const back = "#pl-app-return", draw = (p, n) => p.evaluate((n) => window.__plan.editor.commit("t", (pr) => { pr.pages[0].elements.push({ id: `pipe-${n}`, type: "pipe", kind: "kaelte-saug", color: "#1565c0", points: [{ x: 0, y: 900 * n }, { x: 4000, y: 900 * n }], diameter: 12, dimension: "", label: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" } }); }), n);
const shown = (p) => p.waitForFunction((s) => !document.querySelector(s).hidden, back), home = (p) => p.waitForURL(`${SHOP}/app#kunde/${KUNDE}`);
for (const [name, opts] of [["pc", { viewport: { width: 1400, height: 860 } }], ["handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const acc = account(null), p = await device(acc, opts), tap = () => (name === "handy" ? p.tap(back) : p.click(back)), plansSent = () => acc.posts.filter((x) => x.art === "plan");
  await open(p); await p.waitForTimeout(400); r.check(`${name}: ohne Kunden kein Knopf`, await p.evaluate((s) => document.querySelector(s).hidden, back));
  await open(p, `?kunde=${KUNDE}`); await shown(p); await clear(p); r.check(`${name}: zeigt, zu wem es zurückgeht`, /Zurück zu\s*Familie Sommer/.test(await p.innerText(back)), await p.innerText(back));
  const box = await p.locator(back).boundingBox(); r.check(`${name}: groß genug für den Finger`, box.height >= 44, String(box.height));
  await tap(); await home(p); r.check(`${name}: leerer Plan wird nicht gespeichert`, plansSent().length === 0);
  await open(p, `?kunde=${KUNDE}`); await shown(p); await clear(p); await draw(p, 1); if (SHOT) { await p.waitForTimeout(3500); await p.screenshot({ path: `${SHOT}/zurueck-${name}.png` }); }
  await p.waitForTimeout(900); // die Sicherung folgt 0,3 Sekunden nach der letzten Änderung
  await p.reload(); await p.waitForFunction(() => window.__plan?.detect); await shown(p); await clear(p); r.check(`${name}: nach dem Neuladen noch da`, (await p.evaluate(() => window.__plan.editor.page.elements.length)) === 1);
  await tap(); await home(p); const one = plansSent().at(-1); r.check(`${name}: gespeichert beim richtigen Kunden`, plansSent().length === 1 && one.kunde === KUNDE && /^Plan vom /.test(one.name), JSON.stringify(one));
  const m = acc.posts.find((x) => x.nr === "material"), rows = m ? JSON.parse(Buffer.from(m.daten, "base64").toString("utf8")) : []; r.check(`${name}: Stückliste liegt dabei`, m?.fassung === one.fassung && rows.length === 1 && rows[0].m === 4 && rows[0].e === "m", JSON.stringify(rows));
  await open(p); await shown(p); await clear(p); acc.off = true; await draw(p, 2); await tap(); await p.waitForSelector("#pl-app-retry"); r.check(`${name}: ohne Internet bleibt man und wird gefragt`, p.url().includes("/cad/")); acc.off = false; await p.click("#pl-app-retry"); await home(p); r.check(`${name}: danach gespeichert`, plansSent().length === 2 && plansSent()[1].plan === one.plan);
  await open(p); await shown(p); await clear(p); await draw(p, 3); await p.waitForTimeout(900); await open(p, `?kunde=${KUNDE}`); await p.waitForSelector("#pl-app-replace"); r.check(`${name}: angefangener Plan verschwindet nicht ohne Nachfrage`, (await p.evaluate(() => window.__plan.editor.page.elements.length)) === 3);
  await p.context().close();
}
r.check("keine Fehler im Programm", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
