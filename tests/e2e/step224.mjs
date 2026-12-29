// Schritt 224: Warenkorb ohne doppelte Mengen. Antwort vom Shop geht verloren, zwei Fenster, Doppelklick, Neuladen. PC, Handy und kleines Handy.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { drawPlan, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], CAD = "https://www.shop-bkb.de/cad/", browser = await launch(); skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !process.env.NUR || process.env.NUR === t)) {
  const o = { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "" };
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, o);
  // „danach“: Der Shop bekommt die Änderung, die Antwort geht verloren. „weg“: gar keine Verbindung.
  let lose = "", posts = 0, wait = 0;
  await ctx.route("https://www.wixapis.com/ecom/**", async (route) => {
    const q = route.request(), u = q.url(), w = q.method() === "POST"; if (w) posts++;
    if (wait && w) await new Promise((d) => setTimeout(d, wait));
    if (lose === "weg") return route.abort();
    if (lose === "danach" && w) {
      const b = q.postDataJSON(); lose = ""; o.lines ??= [];
      if (u.endsWith("add-line-items")) for (const c of b.catalogItems) o.lines.push({ id: `z${++o.id}`, key: `${c.catalogReference.catalogItemId}|${c.catalogReference.options.variantId}`, n: c.quantity });
      return route.abort();
    }
    return route.fallback();
  });
  const start = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`)); await p.goto(`${CAD}planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor); return p; };
  const list = async (p) => { await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill")?.textContent ?? "")); await p.click("#sc-pill"); await p.waitForSelector("#sc-dlg[open] #sc-ask-skip, #sc-dlg[open] .sc-row, #sc-dlg[open] .sc-doubt"); if (await p.$("#sc-ask-skip")) await p.click("#sc-ask-skip"); };
  const cart = () => JSON.stringify(Object.fromEntries((o.lines ?? []).map((l) => [l.key, l.n]))), fits = (p) => p.evaluate(() => { const b = document.querySelector("#sc-dlg").getBoundingClientRect(), y = document.querySelector(".sc-body"); return b.left >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 && y.scrollWidth <= y.clientWidth + 1; });
  const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOT}/224-${tag}-${n}.png` }); } };
  const p = await start(); await drawPlan(p); await p.evaluate(() => document.querySelector("#pl-fit").click()); await list(p); await p.waitForSelector(".sc-row");
  lose = "danach"; await p.click("#sc-go"); await p.waitForSelector(".sc-doubt"); const first = cart(), n = await p.locator(".sc-doubt").count();
  r.check(`${tag}: Antwort verloren: Frage statt Wiederholung`, posts === 1 && n >= 3 && /lässt sich nicht sicher sagen/.test(await p.textContent("#sc-body")) && !/Liegt im Warenkorb\./.test(await p.textContent("#sc-dlg")), `${posts} ${first}`);
  const rows = await p.evaluate(() => [...document.querySelectorAll(".sc-doubt")].map((x) => ({ name: x.querySelector("b").textContent, over: x.scrollHeight - x.clientHeight })));
  r.check(`${tag}: jede Zeile lesbar und eindeutig`, new Set(rows.map((x) => x.name)).size === rows.length && rows.every((x) => x.over <= 1), JSON.stringify(rows));
  await shot(p, "1-frage"); r.check(`${tag}: Fenster passt`, await fits(p));
  if (m) { const s = await p.evaluate(() => [...document.querySelectorAll("#sc-dlg button, #sc-dlg .sc-link")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.id || b.textContent)); r.check(`${tag}: Fingerziele`, !s.length, s.join(", ")); }
  await p.click("#sc-doubt-later"); await p.waitForTimeout(1300); await p.reload(); await p.waitForFunction(() => window.__plan?.editor); await p.waitForFunction(() => /prüfen/.test(document.querySelector("#sc-pill")?.getAttribute("aria-label") ?? ""));
  await p.click("#sc-pill"); await p.waitForSelector(".sc-doubt"); r.check(`${tag}: nach dem Neuladen noch offen, nichts gesendet`, posts === 1 && cart() === first);
  await p.click("#sc-doubt-ok"); await p.waitForSelector(".sc-msg:not(.bad)"); r.check(`${tag}: bestätigt, Mengen unverändert`, posts === 1 && cart() === first && await p.isDisabled("#sc-go"), cart());
  // Verbindung ganz weg, dann nachsehen und eine Menge ändern
  await p.click("#sc-way-einzeln"); lose = "weg"; await p.click("#sc-go"); await p.waitForSelector(".sc-msg.bad"); r.check(`${tag}: ohne Netz schon beim Lesen: nichts gesendet, einfache Meldung`, posts === 1 && /nicht erreichbar/.test(await p.textContent(".sc-msg"))); lose = "";
  await p.click("#sc-way-set"); await p.click("#sc-spare-1"); let cut = true; await ctx.route("https://www.wixapis.com/ecom/**", (route) => { if (!cut) return route.fallback(); if (route.request().method() === "POST") { lose = "weg"; } return route.fallback(); });
  const before = cart(); await p.click("#sc-go"); await p.waitForSelector("#sc-doubt-look"); await shot(p, "2-ohne-netz"); r.check(`${tag}: kein Netz: erst nachsehen`, /nichts doppelt/.test(await p.textContent("#sc-body")) && cart() === before && await fits(p)); const tries = posts; cut = false; lose = "";
  await p.click("#sc-doubt-look"); await p.waitForSelector(".sc-doubt"); await p.click("#sc-doubt-ok"); await p.waitForSelector(".sc-msg:not(.bad)"); const k = JSON.parse(cart()); r.check(`${tag}: danach stimmt der Korb`, posts > tries && Object.values(k).every((x) => x === 1) && k["set|set-10"] === 1 && !k["set|set-5"], cart());
  // zwei Fenster mit demselben Plan, gleichzeitig und doppelt geklickt
  const q = await start(); await list(q); await q.waitForSelector(".sc-row"); await p.click("#sc-spare-0").catch(() => {}); await q.evaluate(() => document.querySelector("#sc-spare-0")?.click());
  posts = 0; wait = 150; const both = (x) => x.evaluate(() => { const b = document.querySelector("#sc-go"); b.click(); document.querySelector("#sc-go").click(); }); await Promise.all([both(p), both(q)]); for (const x of [p, q]) await x.waitForFunction(() => document.querySelector("#sc-go")?.disabled && !/Moment/.test(document.querySelector("#sc-go").textContent)); wait = 0;
  const z = JSON.parse(cart()); r.check(`${tag}: zwei Fenster und Doppelklick legen einmal hinein`, z["set|set-9"] === 1 && z["set|set-5"] === 1 && Object.values(z).every((x) => x === 1) && posts <= 3, `${posts} ${cart()}`);
  await ctx.close();
}
r.check("keine Seitenfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
