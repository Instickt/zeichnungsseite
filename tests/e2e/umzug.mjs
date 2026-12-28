// Umzug: Die alte Adresse leitet jede Seite in den Shop um. Läuft mit der gebauten Fassung: `npm run build && node tests/e2e/umzug.mjs`.
// Nicht in run-all.mjs, weil der Entwicklungsserver die Weiterleitung nicht enthält. Der Shop ist hier nur eine leere Antwort.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { launch, reporter } from "./helpers.mjs";

const OLD = "https://instickt.github.io/zeichnungsseite/", SHOP = "https://www.shop-bkb.de/cad/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".json": "application/json" };
const r = reporter(), browser = await launch();

async function visitor(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "www.shop-bkb.de") return route.fulfill({ contentType: "text/html", body: "<title>Shop</title>" });
    if (u.hostname !== "instickt.github.io") return route.abort();
    let file = join("dist", decodeURIComponent(u.pathname.slice("/zeichnungsseite/".length)));
    if (u.pathname.endsWith("/")) file = join(file, "index.html");
    return existsSync(file) ? route.fulfill({ contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) }) : route.fulfill({ status: 404, body: "" });
  });
  const p = await ctx.newPage();
  /** Öffnet eine alte Adresse und sagt, wo man landet */
  p.lands = async (path) => { await p.goto("about:blank"); await p.goto(OLD + path, { waitUntil: "commit" }).catch(() => {}); await p.waitForTimeout(3000); return p.url(); };
  /** Legt etwas im Speicher der alten Adresse ab */
  p.store = async (fn, arg) => { await p.goto(`${OLD}favicon.svg`); await p.evaluate(fn, arg); };
  return p;
}

const fresh = async (name, path, want, opts) => { const p = await visitor(opts), at = await p.lands(path); r.check(name, at === want, at); await p.context().close(); };
const pages = readdirSync("dist").filter((f) => f.endsWith(".html"));
await Promise.all([
  fresh("Startadresse", "", `${SHOP}index.html`),
  ...pages.map((f) => fresh(f, f, SHOP + f)),
  fresh("Suche und Raum bleiben in der Adresse", "struktur.html?x=1#live=abc.key.tok&m=1", `${SHOP}struktur.html?x=1#live=abc.key.tok&m=1`),
  fresh("Handy", "planung.html#foto", `${SHOP}planung.html#foto`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
  fresh("Kundenlink eines Lieferanten bleibt", "planung.html?k=m7x2kq9d", `${OLD}planung.html?k=m7x2kq9d`),
  fresh("Konfigurator eines Lieferanten bleibt", "konfigurator.html?f=abc&w=x", `${OLD}konfigurator.html?f=abc&w=x`),
  fresh("Windows-Programm bleibt", "index.html", `${OLD}index.html`, { userAgent: "Mozilla/5.0 Chrome/150.0.0.0 Electron/45.0.0 Safari/537.36" }),
]);

{ // Kunde eines Lieferanten geht im selben Tab weiter
  const p = await visitor(); await p.store(() => sessionStorage.setItem("bkbcadx.partner.code", "m7x2kq9d"));
  const at = await p.lands("kuehllast.html"); r.check("Kunde eines Lieferanten bleibt auch auf den anderen Seiten", at === `${OLD}kuehllast.html`, at);
}
{ // nur Einstellungen und leere Pläne: sofort weiter
  const p = await visitor();
  await p.store(async () => {
    localStorage.setItem("bkb-besprechung-name", "Test");
    localStorage.setItem("zeichnungsseite:autosave", JSON.stringify({ project: { part: "plate", shapes: [], sketch: [], lines: [], shaft: { segments: [], bores: [] } } }));
    await new Promise((ok) => { const q = indexedDB.open("zeichnungsseite-planung", 1); q.onupgradeneeded = () => q.result.createObjectStore("autosave"); q.onsuccess = () => { q.result.close(); ok(); }; });
  });
  const at = await p.lands("planung.html#foto"); r.check("Ohne eigene Arbeit geht es sofort weiter", at === `${SHOP}planung.html#foto`, at);
}
{ // Datenbank antwortet nicht: niemand bleibt auf einer leeren Seite hängen
  const p = await visitor(); await p.store(() => localStorage.setItem("bkb-besprechung-name", "Test"));
  await p.addInitScript(() => { IDBFactory.prototype.databases = () => new Promise(() => {}); });
  await p.lands("index.html"); await p.waitForTimeout(6000); r.check("Datenbank hängt: trotzdem weiter", p.url() === `${SHOP}index.html`, p.url());
}
{ // Heizung ohne Zeichnung und ein Gast, dessen Änderungen noch nicht gesendet sind
  const p = await visitor();
  await p.store(async () => {
    const room = (id, more) => localStorage.setItem(`bkbcadx.live.v1.${id}`, JSON.stringify({ kind: "plan", at: Date.now(), title: id, link: { room: id }, offline: [], unacked: [], ...more }));
    room("Gesendet", {}); room("Offline", { offline: [["a", {}, 1]] }); room("Unterwegs", { unacked: [["a", {}, 1]] });
    await new Promise((ok) => { const q = indexedDB.open("zeichnungsseite-planung", 1); q.onupgradeneeded = () => q.result.createObjectStore("autosave"); q.onsuccess = () => { const t = q.result.transaction("autosave", "readwrite"); t.objectStore("autosave").put(JSON.stringify({ project: { pages: [{ elements: [] }], heating: { rooms: [] } } }), "current"); t.oncomplete = () => { q.result.close(); ok(); }; }; });
  });
  await p.lands("planung.html"); const names = (await p.locator("#liste li span").allTextContents()).sort().join("|");
  r.check("Heizung ohne Zeichnung und nicht gesendete Änderungen werden genannt", names === "Gemeinsamer Raum „Offline“|Gemeinsamer Raum „Unterwegs“|Leitungsplan", names);
}
for (const mobile of [false, true]) { // Gespeichertes: anzeigen, öffnen oder weiter
  const who = mobile ? "Handy" : "PC", p = await visitor(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {});
  await p.store(async () => {
    localStorage.setItem("zeichnungsseite:autosave", JSON.stringify({ project: { part: "plate", shapes: [{ id: "a" }] } }));
    localStorage.setItem("bkbcadx.live.v1.r1", JSON.stringify({ kind: "plan", owner: true, at: Date.now(), title: "<b>Halle</b>", link: { room: "r1" } }));
    localStorage.setItem("bkbcadx.live.v1.r2", JSON.stringify({ kind: "plan", owner: false, at: Date.now(), title: "Gast", link: { room: "r2" } }));
    await new Promise((ok) => { const q = indexedDB.open("bkbcadx-baugruppe", 1); q.onupgradeneeded = () => q.result.createObjectStore("kv"); q.onsuccess = () => { const t = q.result.transaction("kv", "readwrite"); t.objectStore("kv").put(JSON.stringify({ parts: [{ id: "p" }] }), "current"); t.oncomplete = () => { q.result.close(); ok(); }; }; });
  });
  const at = await p.lands("baugruppe.html?x=1#y"), names = await p.locator("#liste li span").allTextContents();
  r.check(`${who}: Hinweis nennt, was hier noch liegt`, at.startsWith(`${OLD}umzug/`) && names.join("|") === "Zeichnung|Baugruppe|Gemeinsamer Raum „<b>Halle</b>“", names.join("|"));
  const small = await p.evaluate(() => [...document.querySelectorAll("#weiter, li button")].filter((e) => e.getBoundingClientRect().height < 44).length);
  r.check(`${who}: Knöpfe groß genug, nichts ragt hinaus`, small === 0 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT_DIR) await p.screenshot({ path: join(process.env.SHOT_DIR, `umzug-${mobile ? "handy" : "pc"}.png`) });
  await p.locator("li button").first().click(); await p.waitForTimeout(1200);
  r.check(`${who}: „Öffnen“ bringt zur alten Seite`, p.url().startsWith(`${OLD}zeichnen.html`), p.url());
  await p.evaluate(() => sessionStorage.clear());
  await p.lands("baugruppe.html?x=1#y"); await p.locator("#weiter").click(); await p.waitForTimeout(400);
  r.check(`${who}: „Weiter“ führt zur gleichen Seite im Shop`, p.url() === `${SHOP}baugruppe.html?x=1#y`, p.url());
  const again = await p.lands("index.html"); r.check(`${who}: danach geht es immer direkt weiter`, again === `${SHOP}index.html`, again);
}
await browser.close();
process.exit(r.finish());
