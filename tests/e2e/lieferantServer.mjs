/**
 * Prüft den Lieferanten-Server und die Kundenlinks. Vorher starten:
 *   server/lieferant/.dev.vars mit BETREIBER_CODE="testcode123", LOKAL="1", WIX_API="http://localhost:8791"
 *   und WIX_CLIENT und MASTER_CLIENT (Client-ID aus public/shop-test/wix.js) und MASTER (sha256 von „m:master1“); dann dort: npx wrangler dev --port 8790
 *   Die Shop-Anmeldung wird hier nur nachgestellt (Port 8791), Wix selbst wird nie angesprochen.
 *   VITE_PARTNER_URL=http://localhost:8790 VITE_PARTNER_SHOP=http://localhost:5182/shop-test/#/konto npx vite build --outDir /tmp/lieferant  (und diesen Ordner auf Port 5182 ausliefern)
 * Aufruf: APP_URL=http://localhost:5182/ node tests/e2e/lieferantServer.mjs
 */
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.LIEFERANT_API ?? "http://localhost:8790", CODE = process.env.BETREIBER_CODE ?? "testcode123", O = { Origin: "http://localhost:5182" }, r = reporter();
const req = async (path, o = {}) => { const x = await fetch(API + path, { ...o, headers: { ...O, "Content-Type": "application/json", ...o.headers } }); return { s: x.status, d: await x.json().catch(() => null) }; };
const op = (a, b = {}, code = CODE) => req(`/op/${a}`, { method: "POST", headers: { "X-Betreiber": code }, body: JSON.stringify(b) }), konto = (key, body) => req("/konto", { method: body ? "PUT" : "GET", headers: { Authorization: `Bearer ${key}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
const rnd = () => Math.random().toString(36).slice(2, 12).padEnd(10, "x");

// ---- Server ----
const A = (await op("neu", { name: "Lieferant A", short: "LA" })).d, B = (await op("neu", { name: "Lieferant B" })).d; await op("preis", { id: A.id, cent: 4999 });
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

// ---- Anmeldung über das Shop-Konto ----
const CLIENT = /CLIENT = '([^']+)'/.exec(readFileSync("public/shop-test/wix.js", "utf8"))[1], b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const token = (mid, app = CLIENT, sig = "gut") => `OauthNG.JWS.${b64({ alg: "HS256" })}.${b64({ data: JSON.stringify({ instance: { appDefId: app }, mid }) })}.${sig}`;
const memberOf = (t) => { const p = t.split("."); return p[5 - 1] === "gut" ? JSON.parse(JSON.parse(Buffer.from(p[3], "base64url")).data).mid : null; };
const wix = createServer((q, a) => { const mid = memberOf(q.headers.authorization ?? ""); a.writeHead(mid ? 200 : 403, { "Content-Type": "application/json" }).end(JSON.stringify(mid ? { member: { id: mid, loginEmail: `${mid}@firma.example` } } : {})); }).listen(8791);
const shop = (a, b) => req(`/shop/${a}`, { method: "POST", body: JSON.stringify(b) }), enter = (code) => req("/eintritt", { method: "POST", body: JSON.stringify({ code }) }), post = (p, key, b = {}) => req(p, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify(b) });
const m1 = `m1${rnd()}`, m2 = `m2${rnd()}`;
r.check("gefälschte Shop-Anmeldung abgelehnt", (await shop("anmelden", { token: token(m1, CLIENT, "falsch") })).s === 401);
r.check("Anmeldung aus einem fremden Shop abgelehnt", (await shop("anfragen", { token: token(m1, "11111111-ad12-48b6-b502-f9a3d625ddcc"), name: "X" })).s === 401);
r.check("ohne Lieferanten-Konto kein Eintritt", (await shop("anmelden", { token: token(m1) })).s === 404);
const w = await shop("verbinden", { token: token(m1), key: A.key }), e1 = await enter(w.d.code);
r.check("Shop-Konto mit Schlüssel verbunden", w.s === 200 && (await konto(e1.d.session)).d.supplier.name === "Lieferant A");
r.check("Einmal-Code gilt nur einmal", (await enter(w.d.code)).s === 404);
r.check("zweites Shop-Konto kommt nicht an denselben Lieferanten", (await shop("verbinden", { token: token(m2), key: A.key })).s === 409);
await post("/abmelden", e1.d.session); r.check("Abmelden beendet die Sitzung", (await konto(e1.d.session)).s === 401 && (await konto(A.key)).s === 200);
// Verwaltung über das Master-Konto
const eb = (code) => req("/eintritt/verwaltung", { method: "POST", body: JSON.stringify({ code }) }), mb = await shop("verwaltung", { token: token("master1") }), be = await eb(mb.d.code), bs = be.d.session;
r.check("Master-Konto öffnet die Verwaltung ohne Code", mb.s === 200 && (await op("liste", {}, bs)).d.list.some((x) => x.id === A.id));
r.check("anderes Konto, gefälschte und fremde Anmeldung kommen nicht hinein", (await shop("verwaltung", { token: token(m1) })).s === 403 && (await shop("verwaltung", { token: token("master1", CLIENT, "falsch") })).s === 403 && (await shop("verwaltung", { token: token("master1", "11111111-ad12-48b6-b502-f9a3d625ddcc") })).s === 403);
r.check("Master-Code gilt nur einmal und nur für die Verwaltung", (await eb(mb.d.code)).s === 404 && (await enter((await shop("verwaltung", { token: token("master1") })).d.code)).s === 404 && (await konto(bs)).s === 401);
r.check("Lieferant kommt mit seinem Code nicht in die Verwaltung", (await eb((await shop("anmelden", { token: token(m1) })).d.code)).s === 404 && (await op("liste", {}, A.key)).s === 401);
await op("abmelden", {}, bs); r.check("Abmelden schließt die Verwaltung", (await op("liste", {}, bs)).s === 401 && (await op("liste")).s === 200);
const q = await shop("anfragen", { token: token(m2), name: "Neuer Lieferant" }), s2 = (await enter(q.d.code)).d.session, k2 = (await konto(s2)).d, C = (await op("liste")).d.list.find((x) => x.name === "Neuer Lieferant" && x.stand === "neu");
r.check("Anfrage legt ein Konto an, Links bleiben zu", k2.meta.stand === "neu" && k2.supplier.email === `${m2}@firma.example` && C && !C.open);
r.check("Abo erst nach dem Start", (await post("/konto/abo", s2, { cent: 4999 })).s === 409);
r.check("ohne Preis kein Abo", C.cent === 0 && (await op("stand", { id: C.id, stand: "abo" })).s === 409);
await op("stand", { id: C.id, stand: "test" }); r.check("ohne Preis kann der Lieferant nicht bestellen", (await post("/konto/abo", s2, { cent: 0 })).s === 409);
r.check("Betreiber setzt den Preis, und nur einen gültigen", (await op("preis", { id: C.id, cent: -5 })).s === 400 && (await op("preis", { id: C.id, cent: 4999 })).s === 200 && (await konto(s2)).d.cent === 4999);
r.check("anderer Preis wird nicht angenommen", (await post("/konto/abo", s2, { cent: 1 })).s === 409);
const ab = (await post("/konto/abo", s2, { cent: 4999 })).d.meta; r.check("Abo im Test: bezahlt wird erst nach 30 Tagen", ab.stand === "abo" && Math.abs(ab.contracts[0].from - Date.now() - 30 * 864e5) < 60_000 && !(await konto(s2)).d.months.length);
await op("preis", { id: C.id, cent: 9900 }); r.check("neuer Preis lässt das laufende Abo, wie es ist", (await konto(s2)).d.cent === 4999);
r.check("Kündigung im Test: Test läuft weiter", (await post("/konto/kuendigen", s2)).d.meta.stand === "test");
for (const [k, t] of [["wunsch", "Bitte\r\nmit Rabattfeld"], ["quatsch", "x"], ["wunsch", "  "]]) r.check(`Wunsch „${k}“, Text „${t.trim().slice(0, 5)}“`, (await post("/konto/wunsch", s2, { kind: k, text: t })).s === (k === "wunsch" && t.trim() ? 201 : 400));
const wu = async (id) => (await op("liste")).d.list.find((x) => x.id === id).wishes; let w1 = (await wu(C.id))[0]; r.check("Betreiber sieht den Wunsch, andere Lieferanten nicht", w1.text === "Bitte\nmit Rabattfeld" && w1.state === "neu" && !(await wu(A.id)).length && !(await konto(A.key)).d.wishes.length);
r.check("Betreiber antwortet, nur mit gültigem Stand", (await op("wunsch", { id: C.id, wish: w1.id, state: "quatsch" })).s === 400 && (await op("wunsch", { id: C.id, wish: "weg", state: "geplant" })).s === 404 && (await op("wunsch", { id: C.id, wish: w1.id, state: "geplant", answer: "Machen wir" })).s === 200);
w1 = (await konto(s2)).d.wishes[0]; r.check("Lieferant sieht Stand und Antwort", w1.state === "geplant" && w1.answer === "Machen wir"); r.check("ohne Anmeldung kein Wunsch", (await post("/konto/wunsch", "x".repeat(32), { kind: "wunsch", text: "a" })).s === 401);
let zu = 0; for (let i = 0; i < 11; i++) zu = (await post("/konto/wunsch", s2, { kind: "feedback", text: `Nr. ${i}` })).s; r.check("höchstens zehn am Tag", zu === 429 && (await wu(C.id)).length === 10);
await op("schluessel", { id: C.id }); r.check("neuer Schlüssel beendet auch Sitzungen", (await konto(s2)).s === 401);
await op("loeschen", { id: C.id });

// ---- Preisstufen, Grenze, Kündigung und Pause ----
const tiers = [{ max: 2, cent: 4999 }, { max: 20, cent: 6999 }, { max: 0, cent: 9999 }, { max: 0, cent: 99900, year: true }], vorher = (await op("liste")).d.tiers;
const S = (await op("neu", { name: "Lieferant S" })).d, dk = async () => (await konto(S.key)).d, kunden = (n0) => Array.from({ length: n0 }, (_, i) => ({ code: `dd${S.id.slice(0, 8)}${String.fromCharCode(97 + i)}`, name: `D${i}`, customerNo: "", email: "", blocked: false })), dput = async (n0) => { const k = await dk(); return konto(S.key, { rev: k.meta.rev, supplier: { ...k.supplier, email: "d@d.example", phone: "0123 45", clients: kunden(n0) } }); };
r.check("Preisstufen nur mit gültigen Angaben", (await op("tarife", { tiers: [{ max: 5, cent: 0 }] })).s === 400 && (await op("tarife", { tiers })).s === 200 && (await dk()).offers.length === 4 && (await konto(A.key)).d.offers.length === 1);
await op("stand", { id: S.id, stand: "test" }); await dput(3); r.check("Stufe unter der Kundenzahl geht nicht", (await post("/konto/abo", S.key, { cent: 4999, plan: "s2" })).d.error === "grenze");
await dput(2); r.check("falscher Preis zur Stufe geht nicht", (await post("/konto/abo", S.key, { cent: 4999, plan: "s20" })).s === 409); r.check("Stufe bestellt", (await post("/konto/abo", S.key, { cent: 4999, plan: "s2" })).d.meta.log[0].kind === "bestellt" && (await dk()).limit === 2);
r.check("über der Grenze kommt niemand dazu, alle anderen bleiben", (await dput(3)).d.error === "grenze" && (await req(`/k/${kunden(2)[1].code}`)).s === 200 && (await dput(2)).s === 200);
r.check("größere Stufe gibt sofort Platz", (await post("/konto/abo", S.key, { cent: 9999, plan: "s0" })).s === 200 && (await dput(3)).s === 200);
await post("/konto/kuendigen", S.key); await op("tarife", { tiers: vorher }); await op("preis", { id: S.id, cent: 5000 }); await op("stand", { id: S.id, stand: "gesperrt" }); await op("stand", { id: S.id, stand: "abo" });
r.check("Kunde erfährt erst nach der Kündigung ein Ende", !("bis" in (await req(`/k/${kunden(1)[0].code}`)).d)); const kd = (await post("/konto/kuendigen", S.key)).d.meta; r.check("gekündigt, Links laufen weiter", kd.stand === "ende" && (await req(`/k/${kunden(1)[0].code}`)).d.bis === kd.until);
r.check("Betreiber hat neue Meldungen und hakt sie ab", (await op("liste")).d.list.find((x) => x.id === S.id).log.filter((e) => !e.seen).length === 4 && (await op("gesehen", { id: S.id, nr: kd.log[0].nr })).d.meta.log[0].seen);
await op("stand", { id: S.id, stand: "gesperrt" }); const ps = await req(`/k/${kunden(1)[0].code}`); r.check("geschlossen: Kunde sieht Kontakt, keine Artikel und keinen Grund", ps.s === 404 && ps.d.pause.phone === "0123 45" && !/articles|clients|gesperrt|stand/.test(JSON.stringify(ps.d)));

// ---- Link auf einem anderen Gerät ----
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }), errors = [], url = (f) => new URL(f, BASE).href;
for (const mobile of [false, true]) {
  const n = mobile ? "Handy" : "PC", set = async (fn) => { const k = (await konto(A.key)).d; fn(k.supplier); return konto(A.key, { rev: k.meta.rev, supplier: k.supplier }); };
  const opt = mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 820 } };
  // Lieferant meldet sich an und legt einen Kunden an
  const lc = await browser.newContext(opt), l = await lc.newPage(); l.on("pageerror", (e) => errors.push(`${n} Konto: ${e.message}`));
  await l.goto(url("lieferant.html")); await l.fill("#key", "falsch"); await l.click("form .k"); await l.waitForFunction(() => /stimmt nicht|Zu viele/.test(document.querySelector('[role="alert"]')?.textContent ?? ""));
  await l.fill("#key", A.key); await l.click("form .k"); await l.waitForSelector("#n-name");
  r.check(`${n}: Konto zeigt das Testende`, /Testphase bis/.test(await l.textContent(".test")));
  await l.fill("#n-name", `Neu ${n}`); await l.fill("#n-no", "4711"); await l.click("form .k"); await l.waitForFunction(() => document.querySelector("#say")?.textContent === "Link ist fertig");
  const link = await l.locator(".cl code").first().textContent();
  // Kunde öffnet ihn in einem anderen Browser
  const cc = await browser.newContext(opt), p = await cc.newPage(); p.on("pageerror", (e) => errors.push(`${n} Kunde: ${e.message}`));
  await p.goto(link); await p.waitForSelector("#px-hello[open]", { timeout: 30000 });
  r.check(`${n}: Link geht auf einem anderen Gerät`, (await p.textContent("#px-hello h2")) === `Hallo Neu ${n}`); await p.click("#px-go");
  r.check(`${n}: kein Beispielplan und kein Zurück-Knopf`, !(await p.$("#px-back")) && await p.evaluate(() => window.__plan.editor.project.pages.every((g) => !g.elements.length)));
  // Leitung mit echten Klicks zeichnen: „Fertig“ darf nicht unter der Bestellleiste liegen
  if (mobile) await p.click("text=Ohne Grundriss"); await p.evaluate(() => document.querySelector('[data-ptool="pipe"]').click()); await p.locator("#kt-box .kt-chip[data-size]").nth(1).click(); await p.locator("#kt-box").getByText("Loszeichnen").click();
  for (const [x, y] of mobile ? [[90, 250], [280, 250], [280, 400]] : [[420, 350], [700, 350], [700, 520]]) { await p.waitForTimeout(350); if (mobile) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); }
  await p.click("#pl-poly-done", { timeout: 5000 }); await p.waitForSelector("#px-list li b", { state: "attached" }); r.check(`${n}: gezeichnete Leitung kommt in die Bestellliste`, /Ring/.test(await p.textContent("#px-list li b")));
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
  // Schulungsunterlagen: entstehen im Browser, mit Namen und Kontakt des Lieferanten
  await l.click('[data-tab="schulung"]'); const [pdf] = await Promise.all([l.waitForEvent("download", { timeout: 40000 }), l.click('[data-schulung="klima"]')]), roh = readFileSync(await pdf.path());
  r.check(`${n}: Schulung als PDF`, /^Klimaleitung.*\.pdf$/.test(pdf.suggestedFilename()) && roh.subarray(0, 5).toString() === "%PDF-" && roh.length > 400_000); r.check(`${n}: Schulung passt in die Breite`, await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.env.SHOTS) await l.screenshot({ path: `${process.env.SHOTS}/schulung-${n}.png` });
  // Wunsch schreiben; der Betreiber antwortet weiter unten
  await l.click('[data-tab="wuensche"]'); await l.selectOption("#w-art", "zusatz"); await l.fill("#w-text", `Bitte ein Feld für die Baustelle (${n}) <b>x</b>`); await l.click(".wu .k"); await l.waitForFunction(() => /^Danke/.test(document.querySelector("#say")?.textContent ?? ""));
  r.check(`${n}: Wunsch ist angekommen`, /Zusatzfunktion.*Angekommen.*Baustelle.*<b>x<\/b>/s.test(await l.locator("#w-liste .wl").first().textContent())); r.check(`${n}: Wünsche passen in die Breite`, await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.env.SHOTS) await l.screenshot({ path: `${process.env.SHOTS}/wunsch-${n}.png`, fullPage: true });
  // Vertrag: bestellen und wieder kündigen
  await l.click('[data-tab="vertrag"]'); await l.click('[data-plan="eigen"] .k'); await l.waitForSelector("dialog[open]"); if (mobile) await set((s) => { delete s.bill; }).then(() => l.reload()).then(() => l.click('[data-plan="eigen"] .k'));
  r.check(`${n}: Bestellung nennt Preis und ersten Monat`, /49,99.*netto.*Umsatzsteuer.*beginnt am/s.test(await l.textContent("dialog[open]"))); if (process.env.SHOTS) await l.screenshot({ path: `${process.env.SHOTS}/vertrag-${n}.png` });
  await l.click("text=Zahlungspflichtig bestellen"); r.check(`${n}: ohne Rechnungsanschrift keine Bestellung`, /Rechnungsanschrift/.test(await l.textContent('dialog[open] [role="alert"]')));
  for (const [k, v] of [["firma", "Lieferant A GmbH"], ["strasse", "Weg 1"], ["ort", "12345 Ort"]]) await l.fill(`dialog[open] [data-bill="${k}"]`, v);
  await l.click("text=Zahlungspflichtig bestellen"); await l.waitForSelector("#bestaetigung"); if (process.env.SHOTS) await l.screenshot({ path: `${process.env.SHOTS}/bestaetigt-${n}.png` }); await l.click("#bestaetigung .k.w2"); await l.waitForFunction(() => /danach Abo/.test(document.querySelector(".test")?.textContent ?? ""));
  await l.locator("main .k", { hasText: "Kündigen" }).click(); await l.click("dialog[open] .k:has-text('Jetzt kündigen')"); await l.waitForSelector("#bestaetigung");
  const [conf] = await Promise.all([l.waitForEvent("download"), l.click("#bestaetigung .k")]); r.check(`${n}: Kündigung mit Bestätigung als PDF`, /^Bestaetigung-Kuendigung-[A-Z0-9]{8}\.pdf$/.test(conf.suggestedFilename()) && readFileSync(await conf.path()).subarray(0, 5).toString() === "%PDF-"); await l.click("#bestaetigung .k.w2"); await l.waitForFunction(() => /^Testphase bis [\d.]+$/.test(document.querySelector(".test")?.textContent ?? "")); r.check(`${n}: Kündigung im Test`, true);
  r.check(`${n}: Vertrag passt in die Breite`, await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await l.click('[data-tab="bestellung"]'); await l.click("text=Abmelden"); await l.waitForSelector("#key"); r.check(`${n}: Abmelden, Anmeldung führt zum Shop`, /shop-test/.test(await l.getAttribute("#shop-login", "href")));
  // Verwaltung für den Betreiber
  const bc = await browser.newContext(opt), g = await bc.newPage(); g.on("pageerror", (e) => errors.push(`${n} Betreiber: ${e.message}`)); await g.goto(url("lieferant.html?betreiber"));
  await g.fill("#o-code", "falsch"); await g.click("form .k"); await g.waitForSelector("text=Dieser Code stimmt nicht."); await g.fill("#o-code", CODE); await g.click("form .k"); await g.waitForSelector("#o-liste");
  await g.fill("#o-name", `Probe ${n}`); await g.fill("#o-preis", "abc"); await g.click("form .k"); r.check(`${n}: ohne gültigen Preis wird nichts angelegt`, !(await g.$("#neuer-key"))); await g.fill("#o-preis", "79,50"); await g.click("form .k"); await g.waitForSelector("#neuer-key"); const nk2 = await g.textContent("#neuer-key"); r.check(`${n}: Betreiber legt an, Schlüssel gilt`, (await konto(nk2)).s === 200); await g.click("text=Fertig");
  const row = () => g.locator(".cl", { hasText: `Probe ${n}` }), yes = async (b, y) => { await row().locator(".k", { hasText: b }).click(); await g.click(`dialog[open] .k:has-text("${y}")`); await g.waitForSelector("dialog", { state: "detached" }); };
  r.check(`${n}: Preis steht in der Liste und beim Lieferanten`, /79,50/.test(await row().textContent()) && (await konto(nk2)).d.cent === 7950);
  await row().locator(".k", { hasText: "Preis ändern" }).click(); await g.fill("#o-preis-neu", "120"); await g.click("dialog[open] .k:has-text('Speichern')"); await g.waitForSelector("dialog", { state: "detached" }); r.check(`${n}: Preis geändert`, /120,00/.test(await row().textContent()) && (await konto(nk2)).d.cent === 12000);
  await yes("Starten", "Jetzt starten"); r.check(`${n}: Betreiber startet den Test`, /Test bis/.test(await row().textContent()) && (await konto(nk2)).d.meta.stand === "test"); if (process.env.SHOTS) await g.screenshot({ path: `${process.env.SHOTS}/betreiber-${n}.png` });
  r.check(`${n}: Verwaltung passt in die Breite`, await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const ws = g.locator("#o-wuensche .wl", { hasText: `(${n})` }); r.check(`${n}: Betreiber sieht Wunsch mit Lieferant und Datum`, /\d neu/.test(await g.textContent("#o-wuensche h2")) && /Zusatzfunktion/.test(await ws.textContent()) && /\d{4}/.test(await ws.locator("small").textContent()));
  await ws.locator("select").selectOption("fertig"); await ws.locator("textarea").fill("Ist jetzt drin."); if (process.env.SHOTS) await g.screenshot({ path: `${process.env.SHOTS}/wunsch-betreiber-${n}.png`, fullPage: true }); await ws.locator(".k", { hasText: "Speichern" }).click(); await g.waitForFunction(() => /^Gespeichert/.test(document.querySelector("#say")?.textContent ?? ""));
  r.check(`${n}: Antwort kommt beim Lieferanten an`, (await konto(A.key)).d.wishes.some((w) => w.text.includes(`(${n})`) && w.state === "fertig" && w.answer === "Ist jetzt drin."));
  await yes("Sperren", "Sperren"); r.check(`${n}: Betreiber sperrt`, (await konto(nk2)).d.meta.stand === "gesperrt"); await yes("Löschen", "Endgültig löschen"); r.check(`${n}: Betreiber löscht`, (await row().count()) === 0 && (await konto(nk2)).s >= 401); await bc.close();
  // Stufe wählen, Grenze erreichen, wechseln, kündigen, Pause, neu abschließen; der Betreiber sieht jede Meldung
  const old = (await op("liste")).d.tiers, vc = await browser.newContext(opt), v2 = await vc.newPage(), shot = async (q, name) => { if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/${name}-${n}.png`, fullPage: true }); }; v2.on("pageerror", (e) => errors.push(`${n} Stufen: ${e.message}`));
  const oc = await browser.newContext(opt), w2 = await oc.newPage(); w2.on("pageerror", (e) => errors.push(`${n} Verwaltung: ${e.message}`)); await w2.goto(url("lieferant.html?betreiber")); await w2.fill("#o-code", CODE); await w2.click("form .k"); await w2.waitForSelector("#o-tarife");
  { const mc = await browser.newContext(opt), m = await mc.newPage(); m.on("pageerror", (e) => errors.push(`${n} Master: ${e.message}`)); const go = async () => { await m.goto("about:blank"); await m.goto(url(`lieferant.html?betreiber#eintritt=${(await shop("verwaltung", { token: token("master1") })).d.code}`)); await m.waitForSelector("#o-tarife"); };
    await go(); const z = await m.locator(".zur").boundingBox(); r.check(`${n}: Master-Konto öffnet die Verwaltung direkt`, !(await m.$("#o-code")) && !/eintritt/.test(m.url()) && z.height >= 44 && /\/master$/.test(await m.getAttribute(".zur", "href")) && await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.env.SHOTS) await m.screenshot({ path: `${process.env.SHOTS}/master-${n}.png` });
    await m.reload(); await m.waitForSelector("#o-tarife"); await op("abmelden", {}, await m.evaluate(() => sessionStorage.getItem("bkbcadx.partner.betreiber"))); await m.reload(); await m.waitForSelector("#o-code"); r.check(`${n}: abgelaufene Sitzung sagt, wie es weitergeht`, /Master-Konto/.test(await m.textContent("[role=alert]")));
    await m.goto("about:blank"); await m.goto(url(`lieferant.html?betreiber#eintritt=${"x".repeat(32)}`)); await m.waitForSelector("#o-code"); r.check(`${n}: falscher Einmal-Code öffnet nichts`, /abgelaufen/.test(await m.textContent("[role=alert]"))); await mc.close(); }
  await op("tarife", { tiers: [] }); await w2.reload(); await w2.waitForSelector("#o-tarife"); r.check(`${n}: Standardpreise erst nur als Vorschlag`, /sehen ihn erst, wenn du speicherst/.test(await w2.textContent("#o-tarife")) && (await w2.locator(".tarif").count()) === 4);
  await w2.locator('.tarif [data-t="max"]').first().fill("2"); await w2.locator("#o-tarife .k", { hasText: "Standardpreise speichern" }).click(); await w2.click('dialog[open] .k:has-text("Speichern")'); await w2.waitForSelector("dialog", { state: "detached" }); r.check(`${n}: Standardpreise gespeichert`, (await op("liste")).d.tiers.map((x) => x.id).join() === "s2,s20,s0,s0j");
  const F = (await op("neu", { name: `Stufe ${n}` })).d; await op("stand", { id: F.id, stand: "test" }); const code = (c) => `ff${F.id.slice(0, 8)}${c}`; { const k = (await konto(F.key)).d; await konto(F.key, { rev: k.meta.rev, supplier: { ...k.supplier, email: "f@f.example", phone: "05733 1234", bill: { firma: "F GmbH", strasse: "Weg 2", ort: "12345 Ort" }, articles: sup.articles.slice(0, 2), clients: ["a", "b"].map((c) => ({ code: code(c), name: c, customerNo: "1", email: "", blocked: false })) } }); }
  await v2.goto(url("lieferant.html#vertrag")); await v2.fill("#key", F.key); await v2.click("form .k"); await v2.waitForSelector(".stufe"); r.check(`${n}: vier Stufen, Jahr mit Ersparnis`, (await v2.locator(".stufe").count()) === 4 && /200,88/.test(await v2.textContent('[data-plan="s0j"]'))); await shot(v2, "stufen");
  const order = async (id) => { await v2.click(`[data-plan="${id}"] .k`); await v2.click("text=Zahlungspflichtig bestellen"); await v2.waitForSelector("#bestaetigung"); const t = await v2.textContent("#bestaetigung"); await shot(v2, `ok-${id}`); await v2.click("#bestaetigung .k.w2"); return t; };
  r.check(`${n}: Stufe bestellt, Bestätigung nennt alles`, /beginnt am.*bis 2 Kunden.*49,99.*Nummer [A-Z0-9]{8}/s.test(await order("s2")));
  await v2.click('[data-tab="kunden"]'); r.check(`${n}: Hinweis, dass es voll ist`, /2 von 2 Kunden/.test(await v2.textContent("#eng"))); await shot(v2, "voll"); await v2.fill("#n-name", "Dritter"); await v2.fill("#n-no", "3"); await v2.click("form .k"); await v2.click("dialog[open] .k:has-text('Stufen ansehen')"); await v2.waitForSelector(".stufe.mein");
  r.check(`${n}: Wechsel auf die größere Stufe`, /Abo geändert.*bis 20 Kunden/s.test(await order("s20"))); await v2.click('[data-tab="kunden"]'); await v2.fill("#n-name", "Dritter"); await v2.fill("#n-no", "3"); await v2.click("form .k"); await v2.waitForFunction(() => document.querySelector("#say")?.textContent === "Link ist fertig"); r.check(`${n}: dritter Kunde passt jetzt`, true);
  await v2.click('[data-tab="vertrag"]'); await shot(v2, "vertrag-verlauf"); r.check(`${n}: Vertrag mit Stufen passt in die Breite`, await v2.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("main button")].every((b) => b.offsetHeight >= 44)));
  await w2.reload(); await w2.waitForSelector("#o-neu"); r.check(`${n}: Betreiber sieht die Meldungen`, (await w2.locator("#o-neu .meldung", { hasText: `Stufe ${n}` }).count()) === 2 && /Rechnung an: F GmbH/.test(await w2.textContent("#o-liste"))); await shot(w2, "meldungen"); r.check(`${n}: Verwaltung mit Preisen passt in die Breite`, await w2.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await w2.locator("#o-neu .meldung", { hasText: `Stufe ${n}` }).first().locator(".k").click(); await w2.waitForFunction((x) => [...document.querySelectorAll("#o-neu .meldung")].filter((e) => e.textContent.includes(x)).length === 1, `Stufe ${n}`); r.check(`${n}: Meldung abgehakt`, true); await oc.close();
  // laufendes Abo kündigen und zurücknehmen
  await op("preis", { id: F.id, cent: 5000 }); await op("stand", { id: F.id, stand: "gesperrt" }); await post("/konto/kuendigen", F.key); await op("stand", { id: F.id, stand: "abo" });
  await v2.reload(); await v2.waitForSelector("#v-stand"); await v2.locator("main .k", { hasText: "Kündigen" }).click(); await shot(v2, "kuendigen"); await v2.click("dialog[open] .k:has-text('Jetzt kündigen')"); await v2.waitForSelector("#bestaetigung"); r.check(`${n}: Kündigung sagt, bis wann die Links laufen`, /laufen noch bis zum \d\d\.\d\d\.\d{4}/.test(await v2.textContent("#bestaetigung"))); await v2.click("#bestaetigung .k.w2");
  const kc = await browser.newContext(opt), kp = await kc.newPage(); kp.on("pageerror", (e) => errors.push(`${n} Pause: ${e.message}`)); await kp.goto(url(`planung.html?k=${code("a")}`)); await kp.waitForSelector("#px-hello[open]", { timeout: 30000 }); await kp.click("#px-go"); r.check(`${n}: Kunde arbeitet nach der Kündigung normal weiter`, !(await kp.$("#px-ende")));
  await v2.click("text=Kündigung zurücknehmen"); await v2.click("text=Zahlungspflichtig bestellen"); await v2.waitForSelector("#bestaetigung"); r.check(`${n}: Kündigung zurückgenommen`, /ohne Unterbrechung/.test(await v2.textContent("#bestaetigung"))); await v2.click("#bestaetigung .k.w2");
  // Links zu: offene Seite bleibt offen, beim nächsten Öffnen kommt die Pausenseite mit Kontakt und Plan
  await op("stand", { id: F.id, stand: "gesperrt" });
  const sp = await kc.newPage(); await sp.goto(url(`planung.html?k=${code("a")}`)); await sp.waitForSelector("#px-hello[open], #px-ende[open]", { timeout: 30000 }); if (await sp.$("#px-hello[open]")) await sp.click("#px-go"); if (mobile) await sp.click("text=Ohne Grundriss"); await sp.waitForSelector("#px-ende[open]", { timeout: 10000 }); await shot(sp, "ende"); r.check(`${n}: offene Seite wird nicht zugemacht`, !!(await sp.$(".bkb-bar"))); await kp.close(); await sp.goto(url("lieferanten-angebot.html"));
  await sp.evaluate((c) => new Promise((ok) => { const q = indexedDB.open(`planung-${c}`, 1); q.onupgradeneeded = () => q.result.createObjectStore("autosave"); q.onsuccess = () => { const t = q.result.transaction("autosave", "readwrite"); t.objectStore("autosave").put(JSON.stringify({ project: { pages: [{ elements: [1] }] } }), "current"); t.oncomplete = () => { q.result.close(); ok(); }; }; }), code("a"));
  await sp.goto(url(`planung.html?k=${code("a")}`)); await sp.waitForSelector(".pause"); r.check(`${n}: Pausenseite mit Kontakt`, /Pause/.test(await sp.textContent(".pause h1")) && /05733 1234/.test(await sp.textContent(".pause")) && !/bkb/i.test(await sp.textContent(".pause"))); await shot(sp, "pause");
  const [plan] = await Promise.all([sp.waitForEvent("download"), sp.click("text=Plan als Datei sichern")]); r.check(`${n}: Plan lässt sich noch sichern`, plan.suggestedFilename() === "Mein-Plan.planung.json"); r.check(`${n}: Pausenseite passt in die Breite`, await sp.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await op("stand", { id: F.id, stand: "abo" }); await sp.click("text=Noch einmal versuchen"); await sp.waitForSelector("#px-list", { timeout: 30000, state: "attached" }); r.check(`${n}: derselbe Link geht danach wieder auf`, true); await kc.close(); await vc.close(); await op("loeschen", { id: F.id }); await op("tarife", { tiers: old });
  // vom Shop-Konto ins Lieferanten-Konto
  const mid = `${mobile ? "h" : "p"}${rnd()}`, sc = await browser.newContext(opt), z = await sc.newPage(); z.on("pageerror", (e) => errors.push(`${n} Shop: ${e.message}`));
  await sc.route(/\/wix\.js$/, async (x) => x.fulfill({ contentType: "text/javascript", body: readFileSync("public/shop-test/wix.js", "utf8").replace("{ api: '', seite: '' }", JSON.stringify({ api: API, seite: url("lieferant.html") })) }));
  await sc.route("https://www.wixapis.com/**", (x) => x.fulfill({ headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, contentType: "application/json", body: JSON.stringify(/members/.test(x.request().url()) ? { member: { loginEmail: "a@b.example", contact: { firstName: "Test" } } } : { orders: [], products: [], cart: null }) }));
  await sc.addInitScript((a) => { if (!localStorage.getItem("bkb-shop-besucher")) localStorage.setItem("bkb-shop-besucher", JSON.stringify({ a, r: "x", bis: Date.now() + 9e6, m: true })); }, token(mid));
  await z.goto(url("shop-test/index.html#/konto")); await z.click('[data-tu="l-anmelden"]'); await z.waitForSelector("#l-name"); if (process.env.SHOTS) await z.screenshot({ path: `${process.env.SHOTS}/shop-${n}.png` });
  await z.fill("#l-key", "falsch"); await z.click('[data-tu="l-verbinden"]'); await z.waitForFunction(() => /Schlüssel stimmt nicht|Zu viele Versuche/.test(document.body.textContent));
  await z.fill("#l-name", `Firma ${n}`); await z.click('[data-tu="l-anfragen"]'); await z.waitForSelector("#n-name");
  r.check(`${n}: vom Shop ins neue Lieferanten-Konto`, /Start/.test(await z.textContent(".test")) && !/eintritt/.test(z.url()));
  await z.goto(url("shop-test/index.html#/konto")); await z.click('[data-tu="l-anmelden"]'); await z.waitForSelector("#n-name"); r.check(`${n}: beim nächsten Mal direkt drin`, true);
  await sc.close(); for (const x of (await op("liste")).d.list) if (x.name === `Firma ${n}`) await op("loeschen", { id: x.id });
  await lc.close(); await cc.close();
}
wix.close(); wix.closeAllConnections(); await browser.close(); r.check("Keine Fehler auf den Seiten", !errors.length, errors.join(" | "));
// ---- Kündigung, Sperre, Löschen, Durchprobieren ----
await op("stand", { id: A.id, stand: "ende" }); r.check("Gekündigt: Links laufen noch", (await req(`/k/${c1}`)).s === 200);
await op("stand", { id: A.id, stand: "gesperrt" }); r.check("Konto gesperrt: alle Links zu", (await req(`/k/${c1}`)).s === 404);
await op("stand", { id: A.id, stand: "abo" }); const mo = (await op("liste")).d.list.find((x) => x.id === A.id).months;
r.check("Betreiber sieht offene Monate und hakt sie ab", mo.length >= 1 && !mo[0].paid && (await op("bezahlt", { id: A.id, month: mo[0].id })).d.months[0].paid); r.check("Abo: Links offen", (await req(`/k/${c1}`)).s === 200);
await op("loeschen", { id: A.id }); await op("loeschen", { id: B.id }); r.check("gelöscht: Konto und Links weg", (await konto(A.key)).s >= 401 && (await req(`/k/${c1}`)).s === 404 && !(await op("liste")).d.list.some((x) => x.id === A.id));
let kl = 0; for (let i = 0; i < 12; i++) kl = (await konto("x".repeat(32))).s; const D = (await op("neu", { name: "Lieferant D" })).d;
r.check("Schlüssel raten wird gebremst, der richtige geht weiter", kl === 429 && (await konto(D.key)).s === 200); await op("loeschen", { id: D.id });
let last = 0; for (let i = 0; i < 40 && last !== 429; i++) last = (await req(`/k/${rnd()}`)).s; r.check("Codes durchprobieren wird gebremst", last === 429);
process.exit(r.finish());
