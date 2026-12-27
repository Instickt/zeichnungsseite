// Schritt 210: Eigene Artikel und Stundensätze in „Angebot / Rechnung“, auf dem Gerät und mit „Mein Betrieb“ (nachgestellt). PC und Handy.
import { launch, reporter, BASE } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), SHOP = "https://www.shop-bkb.de", browser = await launch(), errors = [];
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
const cookie = { name: "wixSession", url: SHOP, value: encodeURIComponent(JSON.stringify({ clientId: "x", tokens: { refreshToken: { value: "r", role: "member" } } })) };
const SIZES = [["pc", { viewport: { width: 1400, height: 860 } }], ["handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]];

const A = "33333333-2222-4333-8444-555555555555", V = "44444444-2222-4333-8444-555555555555";
const acc = { list: [{ id: "k1", text: "Wartung klein", einheit: "pauschal", einzel: 89, sorte: "pauschal" }], n: 0, kept: true, kits: [{ id: "22222222-2222-4333-8444-555555555555", name: "Satz aus der App", stern: true, immer: false, zeilen: [{ text: "Wartung klein", einheit: "pauschal", menge: 2, einzel: 89, pos: "k1" }] }], papers: new Map() };
function answer(q, b) {
  const own = () => ({ positionen: acc.list, am: `t${acc.n}`, gepflegt: acc.kept });
  if (q.has("preise")) return { preise: { [`${A}|${V}`]: { name: "Leitung", wahl: "25 m", ek: 100 } } };
  if (!b) return q.has("darf") ? { konto: "k1", darf: null } : { stand: "da", konto: "k1", darf: null, papiere: [...acc.papers.values()], app: [], kunden: [], firma: null, positionen: acc.list, positionenAm: `t${acc.n}`, positionenGepflegt: acc.kept, bausaetze: acc.kits, belege: [{ id: "b1", art: "rechnung", nr: "2026-07", name: "Familie Sommer", titel: "Wartung", tag: "2026-12-20", summe: 105.91, stand: "bezahlt", ziel: "/app#rechnungen" }, ...(acc.late ? [{ id: "b2", art: "rechnung", nr: "2026-08", name: "Neu", titel: "", tag: "2026-12-27", summe: 50, stand: "offen", ziel: "/app#rechnungen" }] : [])] };
  if (b.art === "positionen") { if (b.basis !== `t${acc.n}`) return { anders: acc.list, am: `t${acc.n}` }; acc.list = b.liste; acc.kept = true; acc.n++; return own(); }
  if (b.art === "bausatz") { acc.kits = [...acc.kits.filter((k) => k.id !== b.id), { id: b.id, name: b.name, stern: b.stern, immer: b.immer, zeilen: b.zeilen }]; return { bausaetze: acc.kits, ...own() }; }
  if (b.art === "planung") { const am = {}; for (const x of b.papiere) { am[x.id] = `p${++acc.n}`; if (x.daten === null) acc.papers.delete(x.id); else acc.papers.set(x.id, { ...x, am: am[x.id] }); } return { stand: "da", am }; }
  return { stand: "da", ok: true };
}
async function device(opts, login) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2, locale: "de-DE", timezoneId: "Europe/Berlin" }); if (login) await ctx.addCookies([cookie]);
  if (login) await ctx.route(`${SHOP}/**`, async (x) => {
    const u = new URL(x.request().url());
    if (u.pathname === "/api/app" && u.searchParams.has("preise") && acc.slow) await new Promise((ok) => setTimeout(ok, acc.slow));
    if (u.pathname === "/api/app") return x.fulfill({ json: answer(u.searchParams, x.request().method() === "POST" ? x.request().postDataJSON() : null) });
    if (!u.pathname.startsWith("/cad/")) return x.fulfill({ status: 200, contentType: "text/html", body: "<title>App</title>" });
    return x.fulfill({ response: await x.fetch({ url: new URL(u.pathname.slice(5) + u.search, BASE).href }) });
  });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message)); return p;
}
const start = async (p, base) => { await p.goto(`${base}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await p.evaluate(() => document.getElementById("pl-sales-open").click()); await p.waitForSelector("#sl-new-angebot"); };
const chip = (p, t) => p.locator(".op-chip", { hasText: t }), chipText = (p, t) => chip(p, t).textContent();
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/preise-${n}.png` }); };
const wide = (p) => p.evaluate(() => [...document.querySelectorAll(".op-dlg, .op-dlg *, .op-bar *")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).length);

await Promise.all(SIZES.map(async ([name, opts]) => {
  const p = await device(opts, false); await start(p, BASE); await p.click("#sl-new-angebot"); await p.click("#sl-tab-positionen");
  r.check(`${name}: beim ersten Mal steht „noch kein Preis eingetragen“`, (await chipText(p, "Inbetriebnahme")).includes("noch kein Preis eingetragen")); await shot(p, `${name}-1-leer`);
  await chip(p, "Inbetriebnahme").click(); const say = await p.textContent("#op-dialog");
  r.check(`${name}: Fenster erklärt den festen Preis und wo man ihn ändert`, /fester Preis gespeichert/.test(say) && /Ändern kannst du ihn jederzeit/.test(say)); await shot(p, `${name}-2-fragen`);
  await p.click("#op-save"); r.check(`${name}: ohne Betrag geht es nicht weiter`, await p.isVisible(".op-error"));
  await p.fill("#op-price", "150"); await p.click("#op-save");
  r.check(`${name}: steht mit Preis im Angebot`, (await p.inputValue("#sl-pos-title-0")) === "Inbetriebnahme" && (await p.inputValue("#sl-pos-price-0")).startsWith("150"));
  r.check(`${name}: danach steht der feste Preis da`, /150,00/.test(await chipText(p, "Inbetriebnahme")));
  await p.click("#op-open"); await p.click("#op-add-stunden"); const last = p.locator('.op-row[data-sort="stunden"]').last(); await last.locator(".op-name").fill("Notdienst am Wochenende"); await last.locator(".op-price").fill("110,50");
  r.check(`${name}: nichts ragt aus dem Bild`, (await wide(p)) === 0); await shot(p, `${name}-3-liste`);
  if (name === "handy") r.check("handy: Ziele mindestens 44 px", await p.evaluate(() => [...document.querySelectorAll(".op-dlg button, .op-dlg input, .op-chip")].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5)));
  await p.click("#op-save"); await chip(p, "Notdienst am Wochenende").click();
  r.check(`${name}: eigener Stundensatz lässt sich benennen und einsetzen`, (await p.inputValue("#sl-pos-title-1")) === "Notdienst am Wochenende" && (await p.inputValue("#sl-pos-price-1")).startsWith("110,5"));
  // anderer Preis nur in diesem Angebot
  await p.fill("#sl-pos-price-0", "120"); await p.press("#sl-pos-price-0", "Tab");
  r.check(`${name}: anderer Preis im Angebot ändert den festen Preis nicht`, /150,00/.test(await chipText(p, "Inbetriebnahme")));
  await p.waitForSelector("#sl-pos-keep-0"); await shot(p, `${name}-4-anders`); await p.click("#sl-pos-keep-0"); r.check(`${name}: auf Wunsch wird er zum festen Preis`, /120,00/.test(await chipText(p, "Inbetriebnahme")) && !(await p.isVisible("#sl-pos-keep-0")));
  await start(p, BASE); await p.click("#sl-new-rechnung"); await p.click("#sl-tab-positionen"); await chip(p, "Inbetriebnahme").click();
  r.check(`${name}: nach dem Neuladen gleich mit Preis in der Rechnung`, (await p.inputValue("#sl-pos-price-0")).startsWith("120"));
  await p.context().close();
}));

// mit „Mein Betrieb“ verbunden
const p = await device(SIZES[0][1], true); await start(p, `${SHOP}/cad/`); await p.waitForSelector("#sl-app:not([hidden])"); await p.click("#sl-app-act"); await p.waitForFunction(() => /gespeichert/i.test(document.querySelector("#sl-app").textContent));
acc.late = true; // inzwischen in der App geschrieben: kommt beim nächsten Abgleich in die offene Auswahl
await p.click("#sl-new-angebot"); await p.waitForSelector('option[value="app:b2"]', { state: "attached" }); r.check("verbunden: neue Rechnung aus der App erscheint im offenen Fenster", true);
await p.click("#sl-tab-positionen");
r.check("verbunden: Preise aus „Mein Betrieb“ sind da", /89,00/.test(await chipText(p, "Wartung klein")));
await p.click("#op-open"); await p.locator('.op-row[data-id="k1"] .op-price').fill("95"); await p.click("#op-save");
await p.waitForTimeout(100); for (let i = 0; i < 80 && acc.list[0]?.einzel !== 95; i++) await p.waitForTimeout(100);
r.check("verbunden: Änderung kommt in „Mein Betrieb“ an", acc.list[0]?.einzel === 95, JSON.stringify(acc.list));
await p.locator(".ks-chip", { hasText: "Satz aus der App" }).click(); await p.waitForSelector("#ks-note"); r.check("verbunden: Bausatz aus der App kommt mit dem festen Preis von heute", (await p.inputValue("#sl-pos-price-0")).startsWith("95") && (await p.inputValue("#sl-pos-qty-0")) === "2");
await p.click("#sl-save-kit"); await p.fill("#ks-name", "Aus dem Plan"); await p.click("#ks-save"); for (let i = 0; i < 80 && acc.kits.length < 2; i++) await p.waitForTimeout(100);
r.check("verbunden: neuer Bausatz kommt in „Mein Betrieb“ an", acc.kits.some((k) => k.name === "Aus dem Plan" && k.zeilen[0].menge === 2), JSON.stringify(acc.kits));
// zwei Bausätze sind immer dabei, der erste wartet auf Shop-Preise: Wer solange ein anderes Papier öffnet, bekommt dort nichts dazu
const always = (id, name, more) => ({ id, name, stern: false, immer: true, zeilen: [{ text: name, einheit: "Stück", menge: 1, einzel: 5, ...more }] });
const both = [always("55555555-2222-4333-8444-555555555555", "A Leitung", { artikel: A, variante: V, auf: 10 }), always("66666666-2222-4333-8444-555555555555", "B Kleinteile", {})]; acc.kits.push(...both);
await p.evaluate((l) => { const d = JSON.parse(localStorage.getItem("bkbcadx-bausaetze-v1")); d.liste.push(...l); localStorage.setItem("bkbcadx-bausaetze-v1", JSON.stringify(d)); }, both);
acc.slow = 1200; const offerId = await p.inputValue("#sl-doc"), had = await p.locator('[id^="sl-pos-title-"]').count(); await p.click("#sl-new-angebot"); await p.selectOption("#sl-doc", offerId); await p.waitForTimeout(2000); acc.slow = 0;
await p.click("#sl-tab-positionen"); r.check("Immer dabei: kommt nie in ein anderes Papier", (await p.locator('[id^="sl-pos-title-"]').count()) === had);
await p.click("#sl-new-angebot"); await p.click("#sl-tab-positionen"); await p.waitForFunction(() => document.querySelectorAll('[id^="sl-pos-title-"]').length === 2);
r.check("Shop-Artikel im Bausatz: Preis von heute mit Aufschlag", (await p.inputValue("#sl-pos-title-0")) === "Leitung, 25 m" && (await p.inputValue("#sl-pos-price-0")).startsWith("110"));
const opt = await p.evaluate(() => [...document.querySelectorAll("#pl-sales-dialog option, .pl-sales-dialog option")].find((o) => o.value === "app:b1")?.textContent ?? "");
r.check("verbunden: Rechnung aus „Mein Betrieb“ steht mit in der Auswahl", /2026-07/.test(opt) && /Familie Sommer/.test(opt) && /bezahlt/.test(opt), opt);
const [pop] = await Promise.all([p.context().waitForEvent("page"), p.locator("select", { has: p.locator('option[value="app:b1"]') }).selectOption("app:b1")]);
r.check("verbunden: sie öffnet sich in der App", /\/app#rechnungen$/.test(pop.url()), pop.url());
r.check("keine Fehler im Programm", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
