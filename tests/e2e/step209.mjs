// Schritt 209: Wer im Shop als Betrieb angemeldet ist, sieht im Leitungsplan gleich seine Preise. Der Betrag muss zum Shop-Warenkorb passen.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { DATA, drawPlan, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], SHOP = "https://www.shop-bkb.de", browser = await launch(); skipStartChoice(browser);
const P = JSON.parse(DATA).P, LIST = new Map(P.flatMap((a) => a[11].map((v) => [`${a[0]}|${v[0]}`, v[2]]))), RATE = process.env.SHOP_DATA ? Object.fromEntries(P.map((a) => [a[0], 0.12])) : { set: 0.12, weiss: 0.12, rohr20: 0.07, kanal: 0.15, konsole: 0.2 };
const access = { art: "gewerbe", artikel: Object.entries(RATE).map(([id, s]) => [s, [id]]) };
// So rechnet der Shop: Abzug je Stück, auf ganze Cent abgerundet, brutto
const cost = (key, n) => { const p = LIST.get(key), a = RATE[key.split("|")[0]] ?? 0; return n * (p - Math.floor(p * a * 100 + 1e-6) / 100); };
const member = (value, valid = true) => ({ name: "wixSession", url: SHOP, value: encodeURIComponent(JSON.stringify({ clientId: "test-client", tokens: { accessToken: { value: "t", expiresAt: Math.floor(Date.now() / 1000) + (valid ? 9000 : -9000) }, refreshToken: { value, role: "member" } } })) });
const num = (t) => Number(/([\d.]+,\d\d)/.exec(t)[1].replace(".", "").replace(",", "."));
for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["handy", 412, 860, true], ["klein", 320, 568, true]]) {
  const start = async (o, cookie) => {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, o); if (cookie) await ctx.addCookies([cookie]);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
    await p.goto(`${SHOP}/cad/planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor); await drawPlan(p); await p.evaluate(() => document.querySelector("#pl-fit").click());
    await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); return { ctx, p };
  };
  const list = async (p) => { await p.click("#sc-pill"); await p.click("#sc-ask-skip"); await p.waitForSelector("#sc-dlg[open] .sc-row"); };
  const fresh = (x = {}) => ({ lines: null, id: 0, sent: [], loads: 0, down: false, gone: "", ...x });
  const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(process.env.SHOP_DATA ? 2500 : 300); await p.screenshot({ path: `${SHOT}/209-${tag}-${n}.png` }); } };

  const guest = fresh({ access }), g = await start(guest); await list(g.p); const normal = num(await g.p.textContent(".sc-total strong"));
  r.check(`${tag}: ohne Anmeldung Shop-Preise, keine Anfrage, Weg zur Anmeldung`, !guest.asked && /inkl\. MwSt/.test(await g.p.textContent(".sc-total")) && await g.p.getAttribute("#sc-login a", "href") === `${SHOP}/konto`); await shot(g.p, "gast");
  // In einem anderen Fenster angemeldet: beim Zurückkommen stehen die eigenen Preise da
  await g.ctx.addCookies([member("neu")]); await g.p.evaluate(() => window.dispatchEvent(new Event("focus"))); await g.p.waitForSelector("#sc-prices");
  r.check(`${tag}: nach dem Anmelden sofort eigene Preise`, /Gewerbepreise/.test(await g.p.textContent("#sc-prices")) && num(await g.p.textContent(".sc-total strong")) < normal / 1.19);
  await g.ctx.clearCookies(); await g.p.evaluate(() => window.dispatchEvent(new Event("focus"))); await g.p.waitForSelector("#sc-login"); r.check(`${tag}: nach dem Abmelden wieder Shop-Preise`, num(await g.p.textContent(".sc-total strong")) === normal); await g.ctx.close();

  const o = fresh({ access, cost }), { ctx, p } = await start(o, member("betrieb")); r.check(`${tag}: Schild zeigt den Nettopreis`, /netto/.test(await p.textContent("#sc-pill")), await p.textContent("#sc-pill")); await shot(p, "plan");
  await list(p); await shot(p, "liste"); const total = num(await p.textContent(".sc-total strong")), text = await p.textContent(".sc-total");
  r.check(`${tag}: netto, mit Bruttobetrag, alter Preis daneben`, /netto, zzgl\. Versand/.test(text) && /Mit 19 % MwSt/.test(text) && await p.locator(".sc-was s").count() > 0, text);
  const over = await p.evaluate(() => { const y = document.querySelector("#sc-dlg .sc-body"); return y.scrollWidth - y.clientWidth; }); r.check(`${tag}: nichts ragt heraus`, over <= 1, String(over));
  await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); const cart = o.lines.reduce((s, l) => s + cost(l.key, l.n), 0), said = num(await p.textContent(".sc-msg"));
  r.check(`${tag}: Preis im Plan = Preis im Warenkorb`, Math.abs(total - cart / 1.19) < 0.006 && said === total, `${total} / ${(cart / 1.19).toFixed(2)} / ${said}`); await shot(p, "im-korb"); await ctx.close();

  // Abgemeldet, während der Shop noch rechnet: Die Preise des alten Kontos dürfen nicht stehen bleiben
  let let_go; const slow = fresh({ access, hold: new Promise((f) => { let_go = f; }) }), sc = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m }); await shop(sc, slow); await sc.addCookies([member("weg")]);
  const s = await sc.newPage(); s.setDefaultTimeout(8000); await s.goto(`${SHOP}/cad/planung.html${m ? "?mobil" : ""}`); await s.waitForFunction(() => window.__plan?.editor); await drawPlan(s); await s.waitForTimeout(900); r.check(`${tag}: kein Preis, bevor der eigene feststeht`, slow.asked === 1 && await s.isHidden("#sc-pill"));
  await sc.clearCookies(); let_go(); await s.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); r.check(`${tag}: abgemeldet beim Laden: Shop-Preise`, num(await s.textContent("#sc-pill")) === normal && !/netto/.test(await s.textContent("#sc-pill"))); await sc.close();

  // Shop antwortet nicht: normale Preise, aber mit Hinweis; abgelaufene Anmeldung wird still verlängert
  const down = fresh(), d = await start(down, member("betrieb")); await list(d.p); r.check(`${tag}: Preise nicht erreichbar: Hinweis statt Schweigen`, /laden gerade nicht/.test(await d.p.textContent("#sc-prices")) && num(await d.p.textContent(".sc-total strong")) === normal); await d.ctx.close();
  const old = fresh({ access }), a = await start(old, member("alt", false)); await list(a.p); r.check(`${tag}: abgelaufene Anmeldung wird verlängert`, /Gewerbepreise/.test(await a.p.textContent("#sc-prices")) && old.sent.some((s) => /refresh_token/.test(s))); await a.ctx.close();
}
r.check("keine Skriptfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
