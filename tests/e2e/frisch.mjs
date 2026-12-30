// Nach einer Veröffentlichung: Eine noch offene Seite sichert sich, lädt sich einmal neu und macht weiter, ohne Fehlermeldung.
// Läuft mit der gebauten Fassung: `npm run build && node tests/e2e/frisch.mjs`. Die „neue Fassung“ ist dieselbe mit anderen Dateinamen.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { launch, reporter } from "./helpers.mjs";

const SITE = "https://probe.test/cad/", SHOT = process.env.SHOT_DIR ?? "";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2" };
const r = reporter(), browser = await launch(["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
/** Datei → Name in der neuen Fassung, in allen Texten ersetzt */
const names = readdirSync("dist/assets").filter((f) => /\.(m?js|css)$/.test(f)), renew = (t) => names.reduce((s, n) => (s.includes(n) ? s.replaceAll(n, `neu-${n}`) : s), t);

async function visitor(opts) {
  const ctx = await browser.newContext({ locale: "de-DE", ...opts }), s = { version: "alt", loads: 0, online: true };
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (!u.href.startsWith(SITE) || !s.online) return route.abort();
    let rel = decodeURIComponent(u.pathname.slice(5)) || "index.html";
    if (rel.endsWith(".html") && route.request().resourceType() === "document") s.loads++;
    const isNew = rel.startsWith("assets/neu-"), code = /^assets\/.*\.(m?js|css)$/.test(rel);
    if (code && isNew !== (s.version === "neu")) return route.fulfill({ status: 404, contentType: "text/html", body: "weg" });
    if (isNew) rel = rel.replace("neu-", "");
    const file = join("dist", rel), type = TYPES[extname(rel)] ?? "application/octet-stream";
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    const body = readFileSync(file);
    return route.fulfill({ contentType: type, body: s.version === "neu" && /\.(html|m?js|css)$/.test(rel) ? renew(body.toString("utf8")) : body });
  });
  const p = await ctx.newPage(); p.setDefaultTimeout(20000);
  // Im Leerlauf holt die Seite spätere Teile schon vorher. Hier soll sie das nicht, sonst fehlt nach dem Wechsel nichts.
  await p.addInitScript(() => { if (!sessionStorage.getItem("bkb-frisch")) { window.requestIdleCallback = () => 0; window.__red = []; } });
  return { p, s, ctx };
}
const red = (p) => p.evaluate(() => !!document.getElementById("app-error"));
const PC = { viewport: { width: 1400, height: 860 } }, HANDY = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

for (const [name, opts] of [["pc", PC], ["handy", HANDY]]) {
  const { p, s, ctx } = await visitor(opts);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect);
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const e = window.__plan.editor; e.project.meta.name = "Bleibt da"; e.notify(); });
  s.version = "neu"; const before = s.loads;
  // sofort nach der Änderung: noch vor der normalen Sicherung
  await p.evaluate(() => { window.__plan.editor.project.meta.name = "Letzte Änderung"; document.querySelector("#pl-sales-open").click(); });
  await p.waitForSelector("#frisch-laedt"); if (SHOT) await p.screenshot({ path: join(SHOT, `frisch-${name}-1.png`) });
  r.check(`${name}: keine rote Fehlermeldung`, !(await red(p)));
  await p.waitForSelector("#frisch-fertig"); if (SHOT) await p.screenshot({ path: join(SHOT, `frisch-${name}-2.png`) });
  r.check(`${name}: genau einmal neu geladen`, s.loads === before + 1, String(s.loads - before));
  r.check(`${name}: die letzte Änderung ist noch da`, (await p.evaluate(() => window.__plan.editor.project.meta.name)) === "Letzte Änderung");
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-sales-open").click(); }); await p.waitForSelector("#pl-sales[open]");
  r.check(`${name}: danach geht das Fenster auf`, !(await red(p)));
  await ctx.close();
}
{
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  s.version = "neu"; const before = s.loads;
  await p.evaluate(() => { const d = document.createElement("dialog"); d.id = "probe"; d.innerHTML = "<input id=probe-in>"; document.body.append(d); d.showModal(); });
  await p.fill("#probe-in", "halb fertig"); await p.evaluate(() => { document.querySelector("#pl-sales-open").click(); });
  await p.waitForSelector("#frisch-da"); await p.waitForTimeout(1500);
  r.check("Halb ausgefülltes Fenster: wartet", s.loads === before && (await p.inputValue("#probe-in")) === "halb fertig");
  await p.evaluate(() => document.querySelector("#probe").close()); await p.waitForSelector("#frisch-fertig");
  r.check("Fenster zu: lädt von selbst neu", s.loads === before + 1); await ctx.close();
}
{
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  s.version = "neu"; const before = s.loads;
  await p.evaluate(() => { document.body.classList.add("live-on"); document.querySelector("#pl-sales-open").click(); });
  await p.waitForSelector("#frisch-da button"); await p.waitForTimeout(1200);
  r.check("Gemeinsamer Raum: der Nutzer entscheidet", s.loads === before); await ctx.close();
}
{
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  s.version = "neu"; const before = s.loads;
  await p.evaluate(() => { document.body.classList.add("live-on"); const d = document.createElement("dialog"); d.id = "probe"; d.textContent = "Fenster"; document.body.append(d); d.showModal(); document.querySelector("#pl-sales-open").click(); });
  await p.waitForSelector("#frisch-da button"); await p.evaluate(() => document.querySelector("#probe").close()); await p.waitForTimeout(200);
  r.check("Knopf bleibt nach dem Schließen vom Fenster sichtbar", await p.isVisible("#frisch-da button")); await ctx.close();
}
{ // Feld in der Leiste, das erst beim Verlassen übernommen wird
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  await p.evaluate(() => { const i = document.createElement("input"); i.id = "probe-feld"; i.style.cssText = "position:fixed;top:0;left:0;z-index:9999"; i.addEventListener("change", () => { window.__plan.editor.project.meta.name = i.value; }); document.body.append(i); });
  s.version = "neu"; const before = s.loads; await p.fill("#probe-feld", "halb"); await p.evaluate(() => { document.querySelector("#pl-sales-open").click(); });
  await p.waitForSelector("#frisch-da"); await p.waitForTimeout(900); const waited = s.loads === before;
  await p.press("#probe-feld", "Tab"); await p.waitForSelector("#frisch-fertig");
  r.check("Angefangene Eingabe wird erst übernommen", waited && (await p.evaluate(() => window.__plan.editor.project.meta.name)) === "halb"); await ctx.close();
}
{
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  s.version = "neu"; const before = s.loads;
  await p.evaluate(() => { indexedDB.open = () => { throw new Error("voll"); }; document.querySelector("#pl-sales-open").click(); });
  await p.waitForSelector("#frisch-stop"); await p.waitForTimeout(1200);
  r.check("Sichern klappt nicht: Seite bleibt stehen", s.loads === before); await ctx.close();
}
{
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  s.online = false; const before = s.loads; await p.evaluate(() => { document.querySelector("#pl-sales-open").click(); }); await p.waitForTimeout(1500);
  r.check("Ohne Internet wird nicht neu geladen", s.loads === before && !(await p.$("#frisch-laedt")));
  await p.evaluate(() => { setTimeout(() => { throw new Error("Echter Fehler"); }, 0); void Promise.reject(new TypeError("Failed to fetch dynamically imported module: x")); }); await p.waitForTimeout(500);
  r.check("Echte Fehler stehen weiter da", /Echter Fehler[\s\S]*dynamically/.test(await p.textContent("#app-error"))); await ctx.close();
}
{
  const { p, s, ctx } = await visitor(PC);
  await p.goto(`${SITE}zeichnen.html`); await p.waitForFunction(() => window.__app);
  await p.evaluate(() => { window.__app.editor.project.meta.title = "Halter"; }); s.version = "neu"; const before = s.loads;
  await p.evaluate(() => document.querySelector("#tab-3d").click());
  await p.waitForSelector("#frisch-fertig", { timeout: 40000 });
  r.check("3D-CAD: einmal neu geladen, Projekt da, wieder im 3D-CAD", s.loads === before + 1 && await p.evaluate(() => window.__app.editor.project.meta.title === "Halter" && document.querySelector("#tab-3d").getAttribute("aria-selected") === "true") && !(await red(p))); await ctx.close();
}
{ // Der Browser hat noch die alte Seite, ihre Dateien sind schon weg
  const { p, s, ctx } = await visitor(PC);
  await ctx.route(`${SITE}struktur.html`, async (x) => { if (s.loads++ === 0) return x.fulfill({ contentType: "text/html; charset=utf-8", body: readFileSync("dist/struktur.html") }); return x.fallback(); });
  s.version = "neu"; await p.goto(`${SITE}struktur.html`); await p.waitForFunction(() => window.__sm);
  r.check("Alte Seite aus dem Zwischenspeicher: lädt sich neu", !(await red(p))); await ctx.close();
}
for (const [name, opts, bad] of [["PC, zweimal abgelehnt", PC, 2], ["Handy, immer abgelehnt", HANDY, 99]]) { // Server lehnt beim Start eine Datei ab (429)
  const { p, s, ctx } = await visitor(opts); let left = bad, no = 0;
  const main = readFileSync("dist/planung.html", "utf8").match(/type="module"[^>]*src="[^"]*\/([^"/]+\.js)"/)[1];
  await ctx.route(`**/assets/${main}`, (x) => (left-- > 0 ? (no++, x.fulfill({ status: 429, body: "" })) : x.fallback()));
  await p.goto(`${SITE}planung.html`); await p.waitForSelector("#frisch-nochmal"); if (SHOT) await p.screenshot({ path: join(SHOT, `frisch-429-${bad}.png`) });
  r.check(`${name}: ruhiger Hinweis, keine rote Meldung`, !(await red(p)));
  if (bad < 9) { await p.waitForFunction(() => window.__plan?.detect); r.check(`${name}: startet von selbst`, s.loads === 3, String(s.loads)); await p.waitForTimeout(2500); r.check(`${name}: Zähler ist zurück`, (await p.evaluate(() => sessionStorage.getItem("bkb-nochmal"))) === null); }
  else {
    await p.waitForSelector("#frisch-haengt", { timeout: 40000 }); if (SHOT) await p.screenshot({ path: join(SHOT, "frisch-haengt.png") }); const at = s.loads; await p.waitForTimeout(4000);
    r.check(`${name}: nach drei Versuchen Schluss`, at === 4 && s.loads === 4, String(s.loads)); left = 0; await p.click("#frisch-haengt button"); await p.waitForFunction(() => window.__plan?.detect);
    r.check(`${name}: „Neu laden“ geht`, !(await red(p)));
  }
  await ctx.close();
}
for (const [name, busy] of [["nichts angefasst", false], ["schon benutzt", true]]) { // Nur die Gestaltung wird abgelehnt, das Programm läuft
  const { p, s, ctx } = await visitor(PC); let left = 1;
  await ctx.route("**/assets/*.css", (x) => (left-- > 0 ? x.fulfill({ status: 429, body: "" }) : x.fallback()));
  await p.goto(`${SITE}planung.html`); await p.waitForSelector("#frisch-nochmal"); await p.waitForFunction(() => window.__plan?.editor);
  await p.evaluate(() => { const e = window.__plan.editor; e.project.meta.name = "Schon da"; e.notify(); });
  if (busy) { await p.keyboard.press("Shift"); await p.waitForSelector("#frisch-haengt button"); await p.waitForTimeout(3000); r.check("Gestaltung fehlt, schon benutzt: lädt nicht von selbst neu", s.loads === 1, String(s.loads)); await p.click("#frisch-haengt button"); }
  await p.waitForFunction(() => performance.getEntriesByType("navigation")[0].type === "reload" && window.__plan?.detect);
  await p.waitForFunction(() => window.__plan.editor.project.meta.name === "Schon da", null, { timeout: 10000 }).catch(() => {}); // der gesicherte Plan kommt kurz nach dem Start
  r.check(`Gestaltung fehlt, ${name}: Arbeit bleibt erhalten`, s.loads === 2 && (await p.evaluate(() => window.__plan.editor.project.meta.name)) === "Schon da", String(s.loads)); await ctx.close();
}
await browser.close();
process.exit(r.finish());
