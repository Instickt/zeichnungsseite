// Schritt 231: Ein Fenster mit älterem Plan ändert den Warenkorb nicht von selbst. Zwei Fenster, so lassen, übernehmen, Neuladen. PC, Handy und kleines Handy.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { drawPlan, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], browser = await launch(); skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !process.env.NUR || process.env.NUR === t)) {
  const o = { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "" }; let posts = 0;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, o);
  await ctx.route("https://www.wixapis.com/ecom/**", (route) => { if (route.request().method() === "POST") posts++; return route.fallback(); });
  const ready = (p) => p.waitForFunction(() => window.__plan?.editor), start = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`)); await p.goto(`https://www.shop-bkb.de/cad/planung.html${m ? "?mobil" : ""}`); await ready(p); return p; };
  const list = async (p) => { await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill")?.textContent ?? "")); await p.click("#sc-pill"); await p.waitForSelector("#sc-dlg[open] #sc-ask-skip, #sc-dlg[open] .sc-row"); if (await p.$("#sc-ask-skip")) await p.click("#sc-ask-skip"); await p.waitForSelector(".sc-row"); };
  const cart = () => JSON.stringify(Object.fromEntries((o.lines ?? []).filter((l) => l.n).map((l) => [l.key, l.n]).sort())), good = (p) => p.waitForSelector(".sc-msg:not(.bad)"), fill = (p) => p.evaluate(() => window.__plan.editor.project.cartFill), text = (p) => p.textContent("#sc-dlg");
  const a = await start(); await drawPlan(a); await list(a); await a.click("#sc-go"); await good(a); const one = cart(), f1 = await fill(a); await a.waitForTimeout(700);
  const b = await start(); await list(b); r.check(`${tag}: zweites Fenster kennt die Füllung, keine Frage nötig`, !!f1 && (await fill(b)) === f1 && await b.isDisabled("#sc-go"));
  // Im ersten Fenster ändert sich der Plan: Kabelkanal kommt weg
  await a.evaluate(() => window.__plan.editor.commit("weg", (p) => { p.pages[0].elements = p.pages[0].elements.filter((e) => e.type !== "duct"); })); await a.waitForFunction(() => !document.querySelector("#sc-go").disabled); await a.click("#sc-go"); await good(a); const two = cart(), n = posts;
  r.check(`${tag}: der weitergezeichnete Plan wird ohne Frage übernommen`, two !== one && !two.includes("kanal"), two);
  await b.waitForFunction(() => !document.querySelector("#sc-go").disabled); await b.click("#sc-go"); await b.waitForSelector("#sc-older-keep");
  r.check(`${tag}: altes Fenster fragt, statt zu ändern`, cart() === two && posts === n && /Ist dieser Plan noch aktuell/.test(await text(b)) && /im Warenkorb: 0/.test(await text(b)) && !/Liegt im Warenkorb\./.test(await text(b)), await b.textContent("#sc-body"));
  if (SHOT) { await b.waitForTimeout(300); await b.screenshot({ path: `${SHOT}/231-${tag}.png` }); }
  const look = await b.evaluate(() => { const d = document.querySelector("#sc-dlg").getBoundingClientRect(), y = document.querySelector(".sc-body"), f = document.querySelector(".sc-foot"); return { fits: d.right <= innerWidth + 1 && d.bottom <= innerHeight + 1 && y.scrollWidth <= y.clientWidth + 1 && f.scrollWidth <= f.clientWidth + 1, small: [...document.querySelectorAll("#sc-dlg button, #sc-dlg .sc-link")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.id) }; });
  r.check(`${tag}: Fenster passt, Fingerziele groß genug`, look.fits && (!m || !look.small.length), JSON.stringify(look));
  await b.click("#sc-older-keep"); await b.waitForSelector(".sc-row"); r.check(`${tag}: „so lassen“ ändert nichts`, cart() === two && posts === n && /unverändert/.test(await text(b)));
  // Keine Verbindung beim Übernehmen: Die Frage bleibt, und es steht dabei, dass es nicht ging
  const cut = (route) => route.abort(); await b.click("#sc-go"); await b.waitForSelector("#sc-older-take"); await b.route("https://www.wixapis.com/ecom/**", cut); await b.click("#sc-older-take"); await b.waitForSelector("#sc-dlg .sc-msg.bad");
  r.check(`${tag}: ohne Verbindung steht der Grund dabei, nichts ist geändert`, /nicht erreichbar/.test(await text(b)) && !!(await b.$("#sc-older-take")) && cart() === two && posts === n && await b.evaluate(() => { const f = document.querySelector(".sc-foot"), d = document.querySelector("#sc-dlg").getBoundingClientRect(); return f.scrollWidth <= f.clientWidth + 1 && f.getBoundingClientRect().bottom <= d.bottom + 1; })); await b.unroute("https://www.wixapis.com/ecom/**", cut);
  await b.click("#sc-older-take"); await good(b); r.check(`${tag}: erst nach dem Ja gilt dieser Plan`, cart() === one && posts > n, cart());
  await a.waitForFunction(() => !document.querySelector("#sc-go").disabled); const k = posts; await a.click("#sc-go"); await a.waitForSelector("#sc-older-keep"); r.check(`${tag}: jetzt fragt das andere Fenster`, posts === k && cart() === one);
  await b.waitForTimeout(700); await b.reload(); await ready(b); await list(b); r.check(`${tag}: nach dem Neuladen weiter aktuell`, await b.isDisabled("#sc-go") && !!(await fill(b)));
  await ctx.close();
}
r.check("keine Seitenfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
