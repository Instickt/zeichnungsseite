// Schritt 190: Fragen vor dem Warenkorb aus dem Plan. Außengerät, Konsole und Kondensatpumpe, von günstig bis zur besten Lösung. PC, Tablet, Handy und kleines Handy.
// SHOP_DATA=<daten.json> nimmt eine echte Artikelliste, zum Beispiel für Bilder.
import { readFileSync } from "node:fs";
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { DATA, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const one = (id, name, group, price) => [id, name, id, [], [`o:${group}`], "", price, price, 1, [], 0, [[`${id}-v`, id, price, 1, []]]], list = JSON.parse(DATA);
if (!process.env.SHOP_DATA) list.P = [...list.P.filter((a) => !/pumpe|konsole/i.test(a[1])),
  ["bset", 'Kältemittelleitung schwarz 1/4"+3/8" KlimaSET mit Stromkabel & Kondensatleitung', "bset", [], ["o:leitungen/Sets"], "", 1, 1, 1, [["Überwurfmutter", ["Ja", "Nein"]], ["Länge", ["5 Meter", "10 Meter"]]], 0, [["b5", "b5", 80, 1, [0, 0]], ["b10", "b10", 150, 1, [0, 1]]]],
  one("kurz", "Wandkonsole lackiert mit Traverse - 350 x 400 x 800 mm, 60 + 60 kg", "befestigung/Wandkonsolen", 20), one("lack", "Wandkonsole lackiert mit Traverse - 465 x 400 x 800 mm, 80 + 80 kg", "befestigung/Wandkonsolen", 30), one("zink", "Set Wandkonsolen verzinkt 38 x 40 x 520 mm inkl. Vibrationsdämpfer M8", "befestigung/Wandkonsolen", 100), one("stahl", "Wandkonsole Edelstahl AISI304 mit Traverse - 520 x 400 x 780 mm, 100 + 100 kg", "befestigung/Wandkonsolen", 200),
  one("sockel4", "Dämpfungssockel Bodenkonsole SET 400 x 135 x 100 mm", "befestigung/Dämpfungssockel", 35), one("sockel6", "Bodenkonsole Dämpfungssockel Set 600 x 135 x 100 mm", "befestigung/Dämpfungssockel", 68), one("hoch", "Bodenkonsole Dämpfungssockel SET 600x200x230mm", "befestigung/Dämpfungssockel", 150),
  one("airli", "Airli B-40 Kondensatpumpe - 164 x 70 x 102 mm, max. 70 °C", "kondensat/Pumpen", 130), one("omega", "Kondensatpumpe Sauermann Omega Pack SI-20 Pumpe - 326 x 58 x 65 mm", "kondensat/Pumpen", 155), one("aqua", "Aspen Silent+ Mini Aqua - 213 x 38 x 36 mm", "kondensat/Pumpen", 202)];
const data = process.env.SHOP_DATA ? readFileSync(process.env.SHOP_DATA, "utf8") : JSON.stringify(list), real = !!process.env.SHOP_DATA;
/** Klimaanlage: `n` Außengeräte, ein Wandgerät, eine Klimaleitung. `rise`: hinter dem Wandgerät geht es nach oben. */
const draw = (p, o = {}) => p.evaluate(({ n = 1, mount = null, rise = false, pump = false }) => {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  window.__plan.editor.commit("Test", (q) => {
    const g = q.pages[0]; g.calibration = { mmPerPx: 1, method: "blank", note: "" };
    const dev = (id, kind, label, x, y, w, d, extra = {}) => ({ id, type: "device", kind, label, at: { x, y }, rotation: 0, width: w, depth: d, mountHeight: null, mountReference: "", color: "#37474f", model: "", note: "", ...extra });
    const pipe = (id, kind, dimension, lane) => ({ id, type: "pipe", kind, points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 2400 }], label: "", color: "#1565c0", diameter: null, dimension, material: "", insulation: "", flow: "none", heights: { start: rise ? 2600 : null, end: rise ? 2000 : null, vertical: null, reference: "" }, deviceId: null, endDeviceId: "wg", twin: true, bundle: "a", lane });
    g.elements = []; for (let i = 0; i < n; i++) g.elements.push(dev(`ag${i}`, "aussengeraet", `AG ${i + 1}`, 0, i * -1500, 850, 330, mount ? { mount } : {}));
    g.elements.push(dev("wg", "wandgeraet", "WG 1", 5000, 2400, 850, 220), pipe("s", "kaelte-saug", '3/8"', 0), pipe("f", "kaelte-fluessig", '1/4"', 1)); if (pump) g.elements.push(dev("kp", "kondensatpumpe", "KP 1", 5600, 2400, 150, 150));
  });
}, o);
const browser = await launch(); skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["tablet", 820, 1180, true], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !process.env.ONLY || t === process.env.ONLY)) {
  const o = { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "", data }, ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, o);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(real ? 2500 : 300); await p.screenshot({ path: `${SHOT}/190-${tag}-${n}.png` }); } };
  const on = (id) => p.getAttribute(id, "aria-pressed").then((v) => v === "true"), text = (s) => p.textContent(s).then((t) => t.replace(/\u00a0/g, " ")), cart = () => Object.fromEntries((o.lines ?? []).map((l) => [l.key.split("|")[0], l.n]));
  const small = () => p.evaluate(() => { const d = document.querySelector("#sc-dlg"), b = d.getBoundingClientRect(), y = d.querySelector(".sc-body"); return [...(b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || y.scrollWidth > y.clientWidth + 1 ? ["Fenster ragt hinaus"] : []), ...[...d.querySelectorAll("button")].filter((x) => x.offsetParent && x.id !== "sc-close" && (x.getBoundingClientRect().height < 43.5 || x.scrollWidth > x.clientWidth + 1)).map((x) => x.id || x.textContent)]; });
  const open = async () => { await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); await p.waitForTimeout(500); await p.click("#sc-pill"); await p.waitForSelector("#sc-dlg[open]"); };
  await p.goto(`https://www.shop-bkb.de/cad/planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor);

  // Nichts im Plan eingetragen: Ort wird gefragt, Gefälle ist die Empfehlung
  await draw(p); await p.evaluate(() => document.querySelector("#pl-fit").click()); await open(); await p.waitForSelector("#sc-q-place"); await shot("1-fragen");
  r.check(`${tag}: fragt zuerst, Ort noch offen`, !(await on("#sc-q-wand")) && !(await on("#sc-q-boden")) && await on("#sc-q-ab") && await p.isDisabled("#sc-ask-ok"));
  r.check(`${tag}: nichts gesendet, solange gefragt wird`, o.sent.length === 0);
  await p.click("#sc-q-wand"); r.check(`${tag}: Empfehlung ist vorgewählt, drei Vorschläge`, await on("#sc-q-wand-empfohlen") && await p.locator("#sc-q-place .sc-q-offer").count() === 3); await shot("2-wand");
  { const s = await small(); r.check(`${tag}: Fragen passen, Fingerziele groß genug`, !s.length, s.join(", ")); }
  await p.click("#sc-q-hoch"); r.check(`${tag}: Pumpe dazu, drei Vorschläge`, await on("#sc-q-pumpe-empfohlen") && await p.locator("#sc-q-water .sc-q-offer").count() === 3); await p.locator("#sc-q-water").scrollIntoViewIfNeeded(); await shot("3-pumpe");
  if (!real) {
    r.check(`${tag}: Summe der Empfehlung`, /255,00/.test(await text(".sc-total")), await text(".sc-total"));
    await p.click("#sc-q-all-guenstig"); r.check(`${tag}: günstig gilt für beides, zu kurze Konsole fehlt`, /160,00/.test(await text(".sc-total")) && !/350 x 400/.test(await text("#sc-body")), await text(".sc-total"));
    await p.click("#sc-q-all-beste"); r.check(`${tag}: das Beste gilt für beides`, /402,00/.test(await text(".sc-total")), await text(".sc-total"));
    await p.click("#sc-q-boden"); r.check(`${tag}: Bodenkonsole statt Wandkonsole`, await on("#sc-q-boden-beste") && !(await p.$("#sc-q-wand-beste")) && /352,00/.test(await text(".sc-total")), await text(".sc-total"));
    await p.click("#sc-q-pumpe-guenstig"); r.check(`${tag}: jede Art einzeln wählbar`, /280,00/.test(await text(".sc-total")));
    await p.click("#sc-q-wand"); await p.click("#sc-q-all-empfohlen");
  }
  await p.click("#sc-ask-ok"); await p.waitForSelector(".sc-asked"); await shot("4-liste"); r.check(`${tag}: Liste nennt die Antworten`, /an der Wand, Kondenswasser mit Pumpe/.test(await text(".sc-asked")) && await p.isVisible("#sc-part-geraet"));
  await p.locator("#sc-part-geraet").scrollIntoViewIfNeeded(); await shot("5-konsole"); { const s = await small(); r.check(`${tag}: Liste passt`, !s.length, s.join(", ")); }
  if (!real) {
    await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); r.check(`${tag}: Konsole und Pumpe liegen im Warenkorb`, cart().zink === 1 && cart().omega === 1 && !!cart().set, JSON.stringify(cart()));
    await p.click("#sc-colour-schwarz"); r.check(`${tag}: KlimaSET in Schwarz wählbar`, !(await p.isDisabled("#sc-way-set")) && await on("#sc-way-set") && /schwarz.*KlimaSET/.test(await text(".sc-pick")) && /dort als NYM-J 4 × 1,5/.test(await text("#sc-body")), await text(".sc-pick")); await p.click("#sc-colour-weiss");
    // zweites Außengerät: die Menge geht mit, ohne neue Frage
    await p.click("#sc-close"); await draw(p, { n: 2 }); await open(); await p.waitForSelector(".sc-asked"); await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); r.check(`${tag}: zweites Außengerät, zwei Konsolen, keine neue Frage`, cart().zink === 2 && cart().omega === 1, JSON.stringify(cart()));
    // eigene Stückzahl geht vor und bleibt auch bei null
    const step = p.locator("#sc-part-geraet .sc-step", { hasText: "Set Wandkonsolen" }); await step.locator("button", { hasText: "−" }).click(); r.check(`${tag}: eigene Stückzahl`, await step.locator(".sc-count b").textContent() === "1"); await step.locator("button", { hasText: "−" }).click(); r.check(`${tag}: null bleibt null, Pumpe unberührt`, await step.locator(".sc-count b").textContent() === "0" && await p.locator("#sc-part-geraet .sc-step", { hasText: "Omega" }).locator(".sc-count b").textContent() === "1");
    // Neu laden: Antworten bleiben. Ändern: vorige Antworten sind vorgewählt
    await p.click("#sc-close"); await p.waitForTimeout(1300); await p.reload(); await p.waitForFunction(() => window.__plan?.editor); await open(); await p.waitForSelector(".sc-asked"); r.check(`${tag}: Antworten nach dem Neuladen da`, /an der Wand/.test(await text(".sc-asked")));
    await p.click("#sc-ask-again"); r.check(`${tag}: Ändern zeigt die Antworten`, await on("#sc-q-wand") && await on("#sc-q-hoch")); await p.click("#sc-q-keine"); await p.click("#sc-q-ab"); r.check(`${tag}: nichts dazu`, /kommt nichts dazu/.test(await text(".sc-total"))); await p.click("#sc-ask-ok"); await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); r.check(`${tag}: ohne Konsole und Pumpe aus dem Korb`, !cart().zink && !cart().omega && !!cart().set, JSON.stringify(cart()));
    // Konsole und Pumpe im Plan eingetragen: neu gefragt, vorgewählt wie im Plan
    await p.click("#sc-close"); await draw(p, { mount: "boden", pump: true }); await open(); await p.waitForSelector("#sc-q-place"); r.check(`${tag}: Plan geht vor`, await on("#sc-q-boden") && await on("#sc-q-hoch") && /eingezeichnet/.test(await text(".sc-q-advice")));
    await p.click("#sc-ask-skip"); await p.waitForSelector(".sc-asked"); r.check(`${tag}: Überspringen lässt den Plan, wie er ist`, /Bodenkonsole/.test(await text("#sc-part-geraet")) && await p.isVisible("#sc-ask-again"));
    // Leitung steigt hinter dem Wandgerät an: Pumpe wird empfohlen
    await p.click("#sc-close"); await draw(p, { rise: true, mount: "wand" }); await open(); await p.waitForSelector("#sc-q-place"); r.check(`${tag}: Steigung erkannt, Pumpe empfohlen`, await on("#sc-q-hoch") && /2,60 m/.test(await text(".sc-q-advice")), await text(".sc-q-advice"));
  }
  await ctx.close();
}
r.check("keine Seitenfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
