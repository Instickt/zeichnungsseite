// Schritt 223: Projektrabatt des Shops im Warenkorb aus dem Plan. Zeile, neue Summe und Schild; nicht mit Betriebszugang, nicht ohne Angaben vom Shop.
// SHOP_DATA=<daten.json> (mit „projekt“) nimmt eine echte Artikelliste, zum Beispiel für Bilder.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { DATA, drawPlan, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, real = !!process.env.SHOP_DATA, errors = [], SHOP = "https://www.shop-bkb.de", browser = await launch(); skipStartChoice(browser);
const raw = JSON.parse(DATA), data = real ? DATA : JSON.stringify({ ...raw, projekt: { stufen: [[75, 3], [150, 5], [300, 8], [600, 10]], ohne: ["kanal"] } });
const num = (t) => Number(/([\d.]+,\d\d)/.exec(t)[1].replace(".", "").replace(",", "."));
const member = { name: "wixSession", url: SHOP, value: encodeURIComponent(JSON.stringify({ clientId: "test-client", tokens: { accessToken: { value: "t", expiresAt: Math.floor(Date.now() / 1000) + 9000 }, refreshToken: { value: "b", role: "member" } } })) };
await Promise.all([["pc", 1440, 900, false], ["tablet", 820, 1180, true], ["handy", 412, 860, true], ["klein", 320, 568, true]].map(async ([tag, width, height, m]) => {
  const start = async (x, cookie) => {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "", ...x }); if (cookie) await ctx.addCookies([cookie]);
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
    await p.goto(`${SHOP}/cad/planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor); await drawPlan(p); await p.evaluate(() => document.querySelector("#pl-fit").click());
    await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); const pill = num(await p.textContent("#sc-pill")); await p.click("#sc-pill"); await p.click("#sc-ask-skip"); await p.waitForSelector(".sc-row"); return { ctx, p, pill };
  };
  const { ctx, p, pill } = await start({ data }), t = async (s) => (await p.textContent(s)).replace(/\u00a0/g, " ");
  if (SHOT) { await p.waitForTimeout(real ? 2500 : 300); await p.screenshot({ path: `${SHOT}/223-${tag}.png` }); }
  const cells = await p.locator("#sc-less > *").allTextContents(), [full, off] = [num(cells[1]), num(cells[3])], sum = num(await t(".sc-total strong"));
  // KlimaSET 9 m und 5 m: 118 € und 70 €, Kanal 2 × 103 € ohne Rabatt. Zusammen 291 € aufwärts, die Stufe zählt alles
  r.check(`${tag}: Zeile, Betrag und neue Summe passen`, /Projektrabatt \d+ %/.test(cells[2]) && Math.abs(full - off - sum) < 0.006 && pill === sum, `${cells.join(" | ")} | ${sum} | Schild ${pill}`);
  if (!real) { const percent = Number(/\d+/.exec(cells[2])[0]); r.check(`${tag}: Rabatt nur auf erlaubte Artikel, Stufe nach allem`, percent === (full >= 300 ? 8 : 5) && off < (full * percent) / 100 - 1 && /Nicht jeder Artikel/.test(await t(".sc-total")), `${full} ${off}`); }
  r.check(`${tag}: Hinweis auf den Preis im Warenkorb`, /Es gilt der Preis im Warenkorb/.test(await t(".sc-total")));
  const bad = await p.evaluate(() => { const d = document.querySelector("#sc-dlg").getBoundingClientRect(), b = document.querySelector(".sc-body"), f = document.querySelector(".sc-foot"); return [d.right > innerWidth + 1, d.bottom > innerHeight + 1, b.clientHeight < 120, f.scrollWidth > f.clientWidth + 1, b.scrollWidth > b.clientWidth + 1].join(); }); r.check(`${tag}: Fenster passt, Liste bleibt lesbar`, !bad.includes("true"), bad);
  await ctx.close();
  if (real) return;
  const a = await start({ data: DATA }); r.check(`${tag}: ohne Angaben vom Shop wie bisher`, !(await a.p.$("#sc-less")) && num(await a.p.textContent(".sc-total strong")) === full && a.pill === full); await a.ctx.close();
  const b = await start({ data, access: { art: "gewerbe", artikel: [[0.12, ["set"]]] } }, member); r.check(`${tag}: mit Betriebszugang kein Projektrabatt`, !(await b.p.$("#sc-less")) && /netto/.test(await b.p.textContent(".sc-total"))); await b.ctx.close();
}));
r.check("keine Seitenfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
