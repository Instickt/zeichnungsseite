// Schritt 233: Ändert sich der Plan kurz vor dem Klick (gemeinsamer Raum, Kamera), geht keine alte Menge in den Warenkorb. PC, Handy und kleines Handy.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { drawPlan, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], browser = await launch(); skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !process.env.NUR || process.env.NUR === t)) {
  const o = { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "" }; let posts = 0;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, o);
  await ctx.route("https://www.wixapis.com/ecom/**", (route) => { if (route.request().method() === "POST") posts++; return route.fallback(); });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(`https://www.shop-bkb.de/cad/planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor); await drawPlan(p);
  await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill")?.textContent ?? "")); await p.click("#sc-pill"); await p.waitForSelector("#sc-dlg[open] #sc-ask-skip, #sc-dlg[open] .sc-row"); if (await p.$("#sc-ask-skip")) await p.click("#sc-ask-skip"); await p.waitForSelector(".sc-row");
  const cart = () => JSON.stringify(Object.fromEntries((o.lines ?? []).filter((l) => l.n).map((l) => [l.key, l.n]).sort())), text = () => p.textContent("#sc-dlg"), good = () => p.waitForSelector(".sc-msg:not(.bad)");
  // `n` Kopien vom Kabelkanal, wie ein fremder Stand aus dem Raum; `clicks` Klicks sofort danach
  const foreign = (n, clicks) => p.evaluate(([k, c]) => { const ed = window.__plan.editor, q = structuredClone(ed.project), l = q.pages[0].elements, d = l.find((e) => e.type === "duct"); q.pages[0].elements = [...l.filter((e) => e.type !== "duct"), ...Array.from({ length: k }, (_, i) => ({ ...structuredClone(d), id: `duct-${i}` }))]; ed.replace(q, true); for (let i = 0; i < c; i++) document.querySelector("#sc-go").click(); }, [n, clicks]);
  await p.click("#sc-go"); await good(); const one = cart(); await p.waitForTimeout(700);
  // Knopf erst wieder frei, wenn sich etwas unterscheidet
  await foreign(2, 0); await p.waitForFunction(() => !document.querySelector("#sc-go").disabled); let n = posts;
  await foreign(3, 2); await p.waitForTimeout(500);
  r.check(`${tag}: Änderung und Doppelklick sofort danach: nichts gesendet`, posts === n && cart() === one, `${posts - n} ${cart()}`);
  r.check(`${tag}: neue Liste mit Hinweis`, /gerade geändert/.test(await text()) && /nichts in den Warenkorb/.test(await text()) && !(await p.isDisabled("#sc-go")));
  const look = await p.evaluate(() => { const d = document.querySelector("#sc-dlg").getBoundingClientRect(), f = document.querySelector(".sc-foot"), b = document.querySelector("#sc-go").getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(document.querySelector("#sc-go")); if (g.getBoundingClientRect().right > b.right) return 0; return d.right <= innerWidth + 1 && d.bottom <= innerHeight + 1 && f.scrollWidth <= f.clientWidth + 1 && b.bottom <= d.bottom + 1 && document.querySelector(".sc-body").clientHeight; });
  r.check(`${tag}: Fenster passt, die Liste bleibt sichtbar`, look > 60, String(look)); if (SHOT) await p.screenshot({ path: `${SHOT}/233-${tag}.png` });
  await p.waitForTimeout(400); await p.click("#sc-go"); await good(); const three = cart();
  const total = (s) => Object.values(JSON.parse(s)).reduce((a, x) => a + x, 0);
  r.check(`${tag}: nach dem zweiten Klick liegt die neue Menge im Korb`, total(three) > total(one), `${one} ${three}`);
  // Laufend neue Stände: Die Wartezeit fängt jedes Mal neu an, trotzdem geht nichts Altes hinein
  await p.waitForTimeout(700); await foreign(2, 0); await p.waitForFunction(() => !document.querySelector("#sc-go").disabled); n = posts;
  for (let i = 0; i < 5; i++) { await foreign(4 + i, 0); await p.waitForTimeout(150); } await foreign(9, 1); await p.waitForTimeout(300);
  r.check(`${tag}: laufende Änderungen: nichts gesendet`, posts === n && cart() === three);
  // Andere Änderung ohne andere Mengen: kein unnötiger Halt
  await p.waitForTimeout(800); await p.evaluate(() => { const ed = window.__plan.editor, q = structuredClone(ed.project); q.meta.note = "neu"; ed.replace(q, true); document.querySelector("#sc-go").click(); }); await good();
  r.check(`${tag}: gleiche Mengen gehen ohne Rückfrage hinein`, posts > n && total(cart()) > total(three), cart());
  await ctx.close();
}
r.check("keine Seitenfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
