// Schritt 150: Besuche zählen. Vorher: bkb-live auf 8787 (wrangler.local.toml), bkb-besprechung auf 8789
// (.dev.vars mit BETREIBER_CODE), App mit VITE_LIVE_URL=http://localhost:8787 gebaut.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
import fs from "node:fs";
const API = "http://localhost:8787", MEET = process.env.MEET_API ?? "http://localhost:8789", CODE = process.env.BETREIBER_CODE ?? "testcode123", SHOT = process.env.SHOT_DIR ?? "";
const d = JSON.parse(fs.readFileSync("/tmp/lt/op.json", "utf8"));
const r = reporter(), errors = [];
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const stats = async (t = d.token) => { const x = await fetch(`${API}/op/stats?t=${t}`, { headers: { Origin: "http://localhost:4190" } }); return x.ok ? x.json() : x.status; };
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 150)); } return false; };
async function ctx({ human = true, creds = null, dnt = false, ...o } = {}) {
  const c = await b.newContext({ viewport: { width: 1366, height: 800 }, ...o });
  await c.addInitScript(([hu, cr, dn]) => {
    if (hu) Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    if (dn) Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => "1" });
    if (cr) localStorage.setItem("bkbcadx.live.operator", cr);
  }, [human, creds && JSON.stringify(creds), dnt]);
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.hits = [];
  p.on("request", (q) => { if (q.url().endsWith("/hit")) p.hits.push({ m: q.method(), b: q.postData(), h: q.headers() }); });
  return p;
}
const day = (s) => s.days.find((x) => x.day === s.today) ?? { visits: 0, pages: 0 };
const s0 = await stats();
r.check("Zahlen nur mit Betreiber-Code", (await stats("falsch")) === 403);
const bad = async (body, o = "http://localhost:4190") => (await fetch(`${API}/hit`, { method: "POST", headers: { Origin: o }, body })).status;
r.check("Server lehnt Unsinn und fremde Seiten ab", (await bad("x")) === 400 && (await bad('{"id":"0123456789abcdef","a":"fremd"}')) === 400 && (await bad('{"id":"0123456789abcdef","a":"start"}', "https://boese.example")) === 403);

const A = await ctx();
await A.goto(BASE); await until(async () => (await stats()).live === s0.live + 1);
let s = await stats();
r.check("Startseite geöffnet: 1 online, 1 Besuch mehr", s.live === s0.live + 1 && day(s).visits === day(s0).visits + 1, JSON.stringify(s.areas));
r.check("Meldung enthält nur Zufallsnummer und Bereich", A.hits.length === 1 && Object.keys(JSON.parse(A.hits[0].b)).sort().join() === "a,first,id,n" && !A.hits[0].h.cookie && !A.hits[0].h.referer);
r.check("nichts auf dem Gerät gespeichert, keine Cookies", await A.evaluate((id) => !JSON.stringify({ ...localStorage, ...sessionStorage }).includes(id), JSON.parse(A.hits[0].b).id) && !(await A.context().cookies()).length);
await A.evaluate(() => { location.href = "planung.html"; });
await until(async () => (await stats()).areas.leitungsplan === (s0.areas.leitungsplan ?? 0) + 1);
s = await stats();
r.check("Weiter zum Leitungsplan: gleicher Besuch, eine Seite mehr, weiter 1 online", day(s).visits === day(s0).visits + 1 && day(s).pages === day(s0).pages + 2 && s.live === s0.live + 1, JSON.stringify(s));
for (const [pg, a] of [["zeichnen", "zeichnen"], ["baugruppe", "baugruppe"], ["struktur", "mindmap"], ["gebaeude", "gebaeude"], ["kuehllast", "kuehllast"], ["besprechung", "besprechung"]]) {
  const p = await ctx(); await p.goto(new URL(`${pg}.html`, BASE).href);
  r.check(`${pg}: wird gezählt`, await until(async () => ((await stats()).areas[a] ?? 0) === (s0.areas[a] ?? 0) + 1));
  await p.goto("about:blank");
}
r.check("Fenster zu: gleich wieder weniger online", await until(async () => (await stats()).live === s0.live + 1), String((await stats()).live));
for (const [n, o] of [["Betreiber", { creds: d }], ["Nicht verfolgen", { dnt: true }], ["Roboter", { human: false }]]) {
  const p = await ctx(o); await p.goto(BASE); await p.waitForTimeout(700);
  r.check(`${n}: wird nicht gezählt`, p.hits.length === 0); await p.context().close();
}
for (const [n, o] of [["pc", {}], ["handy", { viewport: { width: 393, height: 830 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36" }], ["klein", { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36" }]]) {
  const O = await ctx({ creds: d, ...o });
  await O.goto(new URL(`besprechung.html?server=${encodeURIComponent(MEET)}#betreiber=${CODE}`, BASE).href);
  await O.click("#mt-op-tab-besucher"); await O.waitForSelector("#mt-v-live");
  const now = await stats();
  r.check(`${n}: Übersicht zeigt die echten Zahlen`, (await O.textContent("#mt-v-live b")) === String(now.live) && (await O.textContent("#mt-v-today b")) === String(day(now).visits) && /Leitungsplan/.test(await O.textContent("#mt-v-areas")));
  r.check(`${n}: nichts ragt heraus`, await O.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#mt-visits *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
  if (SHOT) {
    // Beispielzahlen nur für die Bilder
    const D = [14, 22, 19, 9, 6, 17, 24, 21, 12], t = now.today;
    await O.route("**/op/stats*", (q) => q.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { live: 3, areas: { leitungsplan: 2, zeichnen: 1 }, today: t, days: D.map((v, i) => ({ day: new Date(Date.parse(`${t}T12:00:00Z`) - i * 864e5).toISOString().slice(0, 10), visits: v, pages: v * 2 + i, max: 3 + (i % 3), areas: { start: 12, leitungsplan: 9, zeichnen: 6, mindmap: 3 } })) } }));
    await O.reload(); await O.click("#mt-op-tab-besucher"); await O.waitForSelector("#mt-v-live"); await O.screenshot({ path: `${SHOT}/besucher-${n}.png` });
  }
  await O.context().close();
}
// „Anonyme Zählung“ in der Fußzeile erklärt sich selbst (PC: Fußzeile, Handy: Menü)
const UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36";
for (const [n, o] of [["pc", {}], ["handy", { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, userAgent: UA }]]) {
  const p = await ctx({ human: false, ...o });
  for (const pg of ["index", "zeichnen", "baugruppe", "struktur", "planung", "gebaeude", "kuehllast", "besprechung"]) {
    await p.goto(new URL(`${pg}.html`, BASE).href); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
    const url = p.url();
    if (n === "handy") { await p.locator(".m-burger, #m-burger, [aria-label*='Menü']").first().click(); await p.locator(".m-drawer-legal button", { hasText: "Anonyme Zählung" }).click(); }
    else await p.locator("[data-count-info]").click();
    const ok = await p.waitForSelector("#count-info[open]", { timeout: 3000 }).then(() => p.evaluate(() => { const e = document.querySelector("#count-info"), b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight + 1 && e.scrollWidth <= e.clientWidth && c.color !== c.backgroundColor; }), () => false);
    if (SHOT) await p.screenshot({ path: `${SHOT}/info-${n}-${pg}.png` });
    await p.click("#count-info-close").catch(() => {}); await p.waitForSelector("#count-info", { state: "detached", timeout: 2000 }).catch(() => {});
    r.check(`${n} ${pg}: Hinweis zur Zählung öffnet und schließt`, ok && p.url() === url && !(await p.$("#count-info")));
  }
  await p.context().close();
}
r.check("keine Fehler", !errors.length, errors.join(" | "));
await b.close(); process.exit(r.finish());
