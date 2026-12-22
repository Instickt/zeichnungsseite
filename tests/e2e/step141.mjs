// Schritt 141: Mit Raum-Code beitreten (Leitungsplan, Mindmap, Besprechung) über Startseite, „Räume“ und „Befehl suchen“. Raum-Server auf 8787.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], sent = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 1.5 : 1 };
async function open(opts, url, name) {
  const ctx = await browser.newContext(opts); await ctx.addInitScript((n) => localStorage.setItem("bkbcadx.live.name", n), name);
  const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); p.on("request", (q) => { if (q.url().includes("/code/")) sent.push(q.postData()); });
  await p.goto(new URL(url, BASE).href); await p.waitForTimeout(900); return p;
}
let n = 0; const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOT}/141-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const until = (p, f, a) => p.waitForFunction(f, a).then(() => true, () => false);
const fits = (p, s) => p.evaluate((q) => { const d = document.querySelector(q), b = d.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && d.scrollWidth <= d.clientWidth + 1 && [...d.querySelectorAll(".code-box button,.code-open,.dialog-actions button")].every((x) => x.getBoundingClientRect().height >= 44); }, s);
const code = async (p) => { await p.click("[data-code-new]"); await p.waitForSelector("[data-code]"); return p.getAttribute("[data-code]", "data-code"); };
// Handy: Leitungsplan-Raum, Code zeigen
const h = await open(M, "planung.html?mobil", "Marcel"); await h.click("#pl-start-blank").catch(() => {});
await h.evaluate(() => document.querySelector("#pl-live").click()); await h.waitForSelector("#live-create"); r.check("ohne Raum: „Code eingeben“ gleich oben", await h.isVisible("#live-create >> xpath=ancestor::form//button[@data-code-enter]"));
await h.click("#live-create"); await h.waitForSelector("[data-code-new]"); r.check("Code kommt erst auf Wunsch", !(await h.locator("[data-code]").count()));
const c = await code(h); r.check("sechs Ziffern, Restzeit steht da", /^\d{6}$/.test(c) && /Gilt noch (10:00|9:5\d)/.test(await h.textContent(".code-box"))); r.check("Handy: alles passt, Knöpfe groß genug", await fits(h, "#live-dlg")); r.check("Handy: nach dem Anlegen steht das Fenster oben", (await h.evaluate(() => document.querySelector("#live-dlg").scrollTop)) < 5); await shot(h, "handy-code");
// PC: Startseite
const pc = await open(PC, "index.html", "Büro"); await shot(pc, "pc-start"); await pc.click("#cta-code"); await pc.fill("#code-in", "11111"); r.check("fünf Ziffern reichen nicht", await pc.isDisabled("#code-go"));
const bad = c === "111111" ? "222222" : "111111"; await pc.fill("#code-in", bad); r.check("falscher Code: klare Meldung", await until(pc, () => /gibt es nicht/.test(document.querySelector(".code-msg").textContent))); await shot(pc, "pc-falsch");
await pc.fill("#code-in", c); await pc.waitForURL(/planung\.html#live=/); await pc.click("#live-join-go"); r.check("PC ist über den Code im Raum", await until(pc, () => window.__plan?.live?.session?.online && window.__plan.live.session.peers.length === 2)); r.check("mit Rechten zum Bearbeiten, nicht als Besitzer", (await pc.evaluate(() => window.__plan.live.session.role)) === "edit");
r.check("Handy meldet, dass der Code benutzt wurde", await until(h, () => /Ein Gerät hat den Code benutzt/.test(document.querySelector(".code-box")?.textContent ?? ""))); r.check("Code bleibt stehen, obwohl jemand kam", (await h.getAttribute("[data-code]", "data-code")) === c); await shot(h, "handy-benutzt");
const key = new URL(pc.url()).hash.split(".")[1]; r.check("Schlüssel und Link gehen nie lesbar an den Server", sent.length > 3 && !sent.some((s) => s.includes(key) || /live=|planung/.test(s)));
// Laptop: Befehl suchen auf einer anderen Seite
const l = await open(PC, "zeichnen.html", "Laptop"); await l.click("#cmd-search"); await l.fill("#cmd-search", "code"); r.check("„code“ findet den Befehl", /Raum mit Code betreten/.test(await l.textContent("#cmd-results")));
await l.fill("#cmd-search", `${c.slice(0, 3)} ${c.slice(3)}`); r.check("Ziffern: Raum steht zuerst", new RegExp(`^Raum ${c.slice(0, 3)} ${c.slice(3)} betreten`).test(await l.textContent("#cmd-opt-0"))); await shot(l, "laptop-suche"); await l.press("#cmd-search", "Enter"); await l.waitForURL(/planung\.html#live=/); await l.click("#live-join-go"); r.check("Laptop ist auch drin", await until(l, () => window.__plan?.live?.session?.peers.length === 3));
await h.evaluate(() => document.querySelector("[data-code-new]").click()); await h.waitForFunction((o) => { const e = document.querySelector("[data-code]"); return e && e.dataset.code !== o; }, c);
const x = await open(PC, "kuehllast.html", "Fremd"); await x.click("#cmd-search"); await x.fill("#cmd-search", c); await x.press("#cmd-search", "Enter"); r.check("Neuer Code: der alte gilt nicht mehr", await until(x, () => /gibt es nicht/.test(document.querySelector(".code-msg")?.textContent ?? "")));
await x.fill("#cmd-search", "12345678").catch(() => {}); 
const c2 = await h.getAttribute("[data-code]", "data-code"); await h.close(); await x.fill("#code-in", ""); await x.fill("#code-in", c2); r.check("Seite mit dem Code zu: verständliche Meldung", await x.waitForFunction(() => /antwortet nicht|gibt es nicht/.test(document.querySelector(".code-msg").textContent), null, { timeout: 32000 }).then(() => true, () => false));
// Mindmap → Handy über „Räume“
const m = await open(PC, "struktur.html", "Chef"); await m.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector(".live-green").click(); }); await m.click("#live-create"); await m.waitForSelector("[data-code-new]"); const c3 = await code(m); await shot(m, "pc-code");
const h2 = await open(M, "planung.html?mobil", "Handy"); await h2.click("#pl-start-blank").catch(() => {}); await h2.click("#live-m-people"); await h2.click("#live-rooms-dlg [data-code-enter]"); await h2.fill("#code-in", c3.slice(0, 5)); r.check("Handy: Eingabe passt", await fits(h2, "#code-dlg")); await shot(h2, "handy-eingeben");
await h2.fill("#code-in", c3); await h2.waitForURL(/struktur\.html#live=/); await h2.click("#live-join-go"); r.check("Mindmap: Handy kommt aus dem Leitungsplan hinein", await until(m, () => /2 von/.test(document.querySelector("#live-dlg").textContent)));
// Besprechung (ohne deren Server: nur der Weg dorthin)
const b = await open(PC, "besprechung.html#r=abcdefghjk2345", "Leitung"); const has = await b.evaluate(() => !!document.querySelector("#mt-join-link")); await b.goto(new URL("besprechung.html", BASE).href); await b.waitForSelector("#mt-join-link"); await b.fill("#mt-join-link", "111111"); await b.press("#mt-join-link", "Enter"); r.check("Besprechung: Code-Feld öffnet die Eingabe", !has && (await b.isVisible("#code-dlg")));
// Raum der Besprechung nachgestellt: Einladung zeigt den Code, ein PC landet damit in der Besprechung
const mock = (p) => p.route(/\/b\/[A-Za-z0-9]+$/, (q) => q.fulfill({ json: { title: "Baustelle", count: 0, max: 6 }, headers: { "Access-Control-Allow-Origin": "*" } }));
const L = await open(M, "besprechung.html?mobil", "Leitung"); await mock(L); await L.evaluate(() => { localStorage.setItem("bkb-besprechung-meine", JSON.stringify([{ room: "abcdefghjk2345", title: "Baustelle", leit: "x".repeat(24), at: Date.now() }])); location.hash = "#r=abcdefghjk2345"; }); await L.waitForSelector("[data-code-new]"); const c4 = await code(L); r.check("Besprechung: Handy zeigt den Code, passt in die Breite", await L.evaluate(() => { const b = document.querySelector(".code-box").getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; })); await shot(L, "besprechung-code");
await b.keyboard.press("Escape"); await b.context().route(/\/b\/[A-Za-z0-9]+$/, (q) => q.fulfill({ json: { title: "Baustelle", count: 0, max: 6 }, headers: { "Access-Control-Allow-Origin": "*" } })); await b.fill("#mt-join-link", c4); await b.press("#mt-join-link", "Enter"); r.check("Besprechung: der Code führt hinein", await b.waitForURL(/#r=abcdefghjk2345$/).then(() => true, () => false));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
