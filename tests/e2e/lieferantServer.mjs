/**
 * Prüft den Lieferanten-Server und die Kundenlinks. Vorher starten:
 *   cd server/lieferant && printf 'BETREIBER_CODE="testcode123"\nLOKAL="1"\n' > .dev.vars && npx wrangler dev --port 8790
 *   VITE_PARTNER_URL=http://localhost:8790 npx vite build --outDir /tmp/lieferant  (und diesen Ordner auf Port 5182 ausliefern)
 * Aufruf: APP_URL=http://localhost:5182/ node tests/e2e/lieferantServer.mjs
 */
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.LIEFERANT_API ?? "http://localhost:8790", CODE = process.env.BETREIBER_CODE ?? "testcode123", O = { Origin: "http://localhost:5182" }, r = reporter();
const req = async (path, o = {}) => { const x = await fetch(API + path, { ...o, headers: { ...O, "Content-Type": "application/json", ...o.headers } }); return { s: x.status, d: await x.json().catch(() => null) }; };
const op = (a, b = {}, code = CODE) => req(`/op/${a}`, { method: "POST", headers: { "X-Betreiber": code }, body: JSON.stringify(b) }), konto = (key, body) => req("/konto", { method: body ? "PUT" : "GET", headers: { Authorization: `Bearer ${key}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
const rnd = () => Math.random().toString(36).slice(2, 12).padEnd(10, "x");

// ---- Server ----
const A = (await op("neu", { name: "Lieferant A", short: "LA" })).d, B = (await op("neu", { name: "Lieferant B" })).d;
r.check("Betreiber legt Lieferanten an", A?.key?.length === 32 && B?.id !== A?.id);
r.check("falscher Betreiber-Code abgelehnt", (await op("liste", {}, "falsch")).s === 401);
r.check("fremde Seite abgelehnt", (await req("/konto", { headers: { Origin: "https://boese.example" } })).s === 403);
r.check("ohne Schlüssel kein Konto", (await konto("x".repeat(32))).s === 401);
const a0 = (await konto(A.key)).d, c1 = rnd(), c2 = rnd(), art = (no, use, size, pack, per, show = true) => ({ no, name: `Artikel ${no}`, group: "Leitungen", use, size, pack, per, show });
const big = Array.from({ length: 4000 }, (_, i) => art(`N${i}`, "", "", "Stück", 1));
const sup = { ...a0.supplier, source: "intern", color: "#c2571a", email: "bestellung@a.example", articles: [art("P1", "pair", '1/4" + 3/8"', "Ring 25 m", 25), art("D1", "drain", "16 mm", "Rolle 30 m", 30), art("GEHEIM", "", "", "Stück", 1, false), ...big], pics: { x: "data:image/svg+xml;base64,AAAA" }, clients: [{ code: c1, name: "Kunde Eins", customerNo: "1", email: "", blocked: false }, { code: c2, name: "Kunde Zwei", customerNo: "2", email: "zwei@kunde.example", blocked: false }] };
const put = await konto(A.key, { rev: a0.meta.rev, supplier: sup });
r.check("Konto mit 4000 Artikeln gespeichert", put.s === 200 && (await konto(A.key)).d.supplier.articles.length === 4003, JSON.stringify(put.d).slice(0, 90));
r.check("unsicheres Bild wird verworfen", !Object.keys((await konto(A.key)).d.supplier.pics).length);
r.check("veralteter Stand überschreibt nichts", (await konto(A.key, { rev: a0.meta.rev, supplier: { ...sup, name: "Alt" } })).s === 409 && (await konto(A.key)).d.supplier.name === "Lieferant A");
r.check("vor dem Start sind die Links zu", (await req(`/k/${c1}`)).s === 404);
r.check("Lieferant kann sich nicht selbst starten", (await req("/op/stand", { method: "POST", headers: { Authorization: `Bearer ${A.key}` }, body: JSON.stringify({ id: A.id, stand: "abo" }) })).s === 401);
const t = (await op("stand", { id: A.id, stand: "test" })).d.meta;
r.check("Start: genau 30 Tage Test", Math.abs(t.until - Date.now() - 30 * 864e5) < 60_000);
r.check("Test gibt es nur einmal", (await op("stand", { id: A.id, stand: "test" })).s === 409);
const v = (await req(`/k/${c1}`)).d, vt = JSON.stringify(v);
r.check("Kunde sieht nur sich selbst und nur eingeschaltete Artikel", v?.supplier.clients.length === 1 && !/Kunde Zwei|zwei@|GEHEIM|intern/.test(vt) && v.supplier.articles.length === 4002);
const b0 = (await konto(B.key)).d; r.check("anderer Lieferant sieht nichts davon", !/Kunde Eins|P1/.test(JSON.stringify(b0)));
r.check("fremder Code lässt sich nicht übernehmen", (await konto(B.key, { rev: b0.meta.rev, supplier: { ...b0.supplier, clients: [{ code: c1, name: "Klau", customerNo: "", email: "", blocked: false }] } })).s === 409 && (await req(`/k/${c1}`)).d.supplier.name === "Lieferant A");
const nk = (await op("schluessel", { id: B.id })).d.key; r.check("neuer Schlüssel macht den alten ungültig", (await konto(B.key)).s === 401 && (await konto(nk)).s === 200);

// ---- Link auf einem anderen Gerät ----
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }), errors = [], url = (f) => new URL(f, BASE).href;
for (const mobile of [false, true]) {
  const n = mobile ? "Handy" : "PC", set = async (fn) => { const k = (await konto(A.key)).d; fn(k.supplier); return konto(A.key, { rev: k.meta.rev, supplier: k.supplier }); };
  const opt = mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 820 } };
  // Lieferant meldet sich an und legt einen Kunden an
  const lc = await browser.newContext(opt), l = await lc.newPage(); l.on("pageerror", (e) => errors.push(`${n} Konto: ${e.message}`));
  await l.goto(url("lieferant.html")); await l.fill("#key", "falsch"); await l.click("form .k"); await l.waitForFunction(() => /stimmt nicht/.test(document.querySelector('[role="alert"]')?.textContent ?? ""));
  await l.fill("#key", A.key); await l.click("form .k"); await l.waitForSelector("#n-name");
  r.check(`${n}: Konto zeigt das Testende`, /Testphase bis/.test(await l.textContent(".test")));
  await l.fill("#n-name", `Neu ${n}`); await l.fill("#n-no", "4711"); await l.click("form .k"); await l.waitForFunction(() => document.querySelector("#say")?.textContent === "Link ist fertig");
  const link = await l.locator(".cl code").first().textContent();
  // Kunde öffnet ihn in einem anderen Browser
  const cc = await browser.newContext(opt), p = await cc.newPage(); p.on("pageerror", (e) => errors.push(`${n} Kunde: ${e.message}`));
  await p.goto(link); await p.waitForSelector("#px-hello[open]", { timeout: 30000 });
  r.check(`${n}: Link geht auf einem anderen Gerät`, (await p.textContent("#px-hello h2")) === `Hallo Neu ${n}`); await p.click("#px-go");
  r.check(`${n}: kein Beispielplan und kein Zurück-Knopf`, !(await p.$("#px-back")) && await p.evaluate(() => window.__plan.editor.project.pages.every((g) => !g.elements.length)));
  // offline weiterarbeiten
  await cc.route(`${API}/**`, (x) => x.abort()); await p.reload(); await p.waitForSelector("#px-list"); r.check(`${n}: Server weg, Planer geht weiter`, true);
  const n2 = await cc.newPage(); await n2.goto(url("planung.html?k=abcdefghjk")); await n2.waitForSelector("#px-refused button"); r.check(`${n}: ohne Netz klarer Hinweis`, /Keine Verbindung/.test(await n2.textContent("#px-refused"))); await n2.close(); await cc.unroute(`${API}/**`);
  // sperren im Konto
  await l.locator(".cl").first().locator(".k", { hasText: "Sperren" }).click(); await l.waitForFunction(() => document.querySelector("#say")?.textContent === "Link gesperrt");
  await p.reload(); await p.waitForFunction(() => /nicht aktiv/.test(document.querySelector("#px-refused")?.textContent ?? "")); r.check(`${n}: gesperrter Link geht zu`, !(await p.$(".bkb-bar")));
  await l.locator(".cl").first().locator(".k", { hasText: "Freigeben" }).click(); await l.waitForFunction(() => document.querySelector("#say")?.textContent === "Link freigegeben");
  await p.reload(); await p.waitForSelector("#px-list"); r.check(`${n}: wieder freigegeben`, true);
  // zwei Fenster: nichts überschreiben
  await set((s) => { s.phone = "123"; }); await l.locator(".cl").first().locator(".k", { hasText: "Sperren" }).click(); await l.waitForFunction(() => /woanders geändert/.test(document.querySelector("#say")?.textContent ?? "")); r.check(`${n}: gleichzeitige Änderung wird gemeldet`, true);
  await l.reload(); await l.waitForSelector("#n-name"); r.check(`${n}: bleibt angemeldet`, true);
  await l.locator(".cl .k", { hasText: "Ansehen" }).first().click(); await l.waitForSelector("#px-hello[open]"); await l.click("#px-go"); await l.click("#px-back"); await l.waitForSelector("#n-name"); r.check(`${n}: Ansehen und zurück ins Konto`, true);
  r.check(`${n}: Konto passt in die Breite`, await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await lc.close(); await cc.close();
}
await browser.close(); r.check("Keine Fehler auf den Seiten", !errors.length, errors.join(" | "));
// ---- Kündigung, Sperre, Löschen, Durchprobieren ----
await op("stand", { id: A.id, stand: "ende" }); r.check("Gekündigt: Links laufen noch", (await req(`/k/${c1}`)).s === 200);
await op("stand", { id: A.id, stand: "gesperrt" }); r.check("Konto gesperrt: alle Links zu", (await req(`/k/${c1}`)).s === 404);
await op("stand", { id: A.id, stand: "abo" }); r.check("Abo: Links offen", (await req(`/k/${c1}`)).s === 200);
await op("loeschen", { id: A.id }); await op("loeschen", { id: B.id }); r.check("gelöscht: Konto und Links weg", (await konto(A.key)).s === 401 && (await req(`/k/${c1}`)).s === 404 && !(await op("liste")).d.list.some((x) => x.id === A.id));
let last = 0; for (let i = 0; i < 40 && last !== 429; i++) last = (await req(`/k/${rnd()}`)).s; r.check("Codes durchprobieren wird gebremst", last === 429);
process.exit(r.finish());
