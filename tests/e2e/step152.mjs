// Schritt 152: Warenkorb aus dem Plan. Artikel zuordnen, auswählen, in den Shop-Warenkorb legen und nachführen. PC, Handy und kleines Handy.
// Der Shop ist nachgebaut (kleine Artikelliste, Warenkorb im Speicher); SHOP_DATA=<daten.json> nimmt eine echte Liste, z. B. für Bilder.
import { existsSync, readFileSync } from "node:fs";
import { BASE, launch, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], SHOP = "https://www.shop-bkb.de", CAD = `${SHOP}/cad/`;
const steps = [1, 2, 3, 4, 5, 9, 10, 20], cut = (id, name, base) => [id, name, id, [], ["o:leitungen/Auf Länge"], "", 1, 1, 1, [["Länge", steps.map((m) => `${m} Meter`)], ["Überwurfmutter", ["Nein", "Ja"]]], 0, steps.flatMap((m, i) => [0, 1].map((j) => [`${id}-${m}-${j}`, `S${m}`, base + m * 10 + j * 15, 1, [i, j]]))];
const one = (id, name, group, price, sku = "X", extra = []) => [id, name, id, [], [`o:${group}`], "", price, price, 1, extra.length ? [["Ausführung", extra.map((e) => e[0])]] : [], 0, extra.length ? extra.map((e, i) => [`${id}-${i}`, e[1], e[2], 1, [i]]) : [[`${id}-v`, sku, price, 1, []]]];
export const DATA = process.env.SHOP_DATA ? readFileSync(process.env.SHOP_DATA, "utf8") : JSON.stringify({ stand: "2026-12-23", lang: ["kanal"], P: [
  cut("weiss", 'Kältemittelleitung 1/4"+3/8" weiß, 1 - 20 Meter - Zuschnitt', 5), cut("schwarz", 'Kältemittelleitung SCHWARZ 1/4"+3/8", 1 - 20 Meter - Zuschnitt', 9),
  ["set", 'Isolierte Kältemittelleitung 1/4" + 3/8" mit NYM-J 4x1,5mm² & Kondensatleitung', "set", [], ["o:leitungen/Sets"], "", 1, 1, 1, [["Länge", steps.map((m) => `${m} Meter`)]], 0, steps.map((m, i) => [`set-${m}`, `K${m}`, 10 + m * 12, 1, [i]])],
  one("rohr20", "Abflussrohr hart, weiß, 2 m lang - 10 Stück", "kondensat/Abflussrohr hart", 33, "A", [["Ø 20 mm", "A20", 33], ["Ø 25 mm", "A25", 44]]), one("bogen20", "Abflussrohr Bogen 90°, weiß", "kondensat/Abflussrohr hart", 3, "B", [["Ø 20 mm", "B20", 3.13], ["Ø 25 mm", "B25", 3.43]]),
  one("spiral16", "Kondensatleitung glatte Innenseite - Ø 16 mm - 30 Meter", "kondensat/Kondensatleitung", 40), one("spiral16s", "Kondensatleitung SCHWARZ glatte Innenseite - Ø 16 mm - 25 Meter", "kondensat/Kondensatleitung", 55),
  one("nym", "Typ NYM-J 5x1,5mm² - 50 Meter", "elektro/NYM-J", 80), one("kanal", "OptimalDuct Kanal mit Deckel, 110 x 75 mm, 2 m lang, weiß, 4 Stück", "kanal/OptimalDuct 110 x 75", 103, "ADP-2600-010"),
  one("innen", "OptimalDuct Innenecke 90°, 110 x 75 mm, weiß, 10 Stück", "kanal/OptimalDuct 110 x 75", 55, "ADP-2621-010"), one("aussen", "OptimalDuct Außenecke 90°, 110 x 75 mm, weiß, 10 Stück", "kanal/OptimalDuct 110 x 75", 56, "ADP-2622-010"),
  one("pumpe", "Kondensatpumpe Mini", "kondensat/Pumpen", 130), one("konsole", "Wandkonsole mit Traverse", "befestigung/Wandkonsolen", 31)] });
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", webp: "image/webp", woff2: "font/woff2", wasm: "application/wasm", json: "application/json" };
/** Shop nachbauen: Programm unter /cad, Startseite, Artikelliste und Warenkorb */
export async function shop(ctx, o) {
  await ctx.route(`${SHOP}/**`, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/cad/")) { const f = u.pathname.slice(5) || "index.html"; if (process.env.DIST && existsSync(`${process.env.DIST}/${f}`)) return route.fulfill({ body: readFileSync(`${process.env.DIST}/${f}`), contentType: TYPES[f.split(".").pop()] ?? "application/octet-stream" }); const a = await fetch(new URL(f + u.search, BASE)); return route.fulfill({ status: a.status, body: Buffer.from(await a.arrayBuffer()), contentType: a.headers.get("content-type") ?? "text/plain" }); }
    if (u.pathname === "/") return route.fulfill({ contentType: "text/html", headers: { "access-control-allow-origin": "*" }, body: '<!DOCTYPE html><html data-echt="1" data-basis="/s/test/" data-wix="test-client"></html>' });
    if (u.pathname === "/s/test/daten.json") { o.loads++; return o.down ? route.abort() : route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: o.data ?? DATA }); }
    if (u.pathname === "/api/zugang") { o.asked = (o.asked ?? 0) + 1; await o.hold; return o.access ? route.fulfill({ json: o.access }) : route.fulfill({ status: 502, json: { fehler: true } }); }
    // Vite im Entwicklungsbetrieb ruft Module mit Adressen ab der Wurzel
    const a = await fetch(new URL(u.pathname + u.search, BASE)); return route.fulfill({ status: a.status, body: Buffer.from(await a.arrayBuffer()), contentType: a.headers.get("content-type") ?? "text/plain" });
  });
  await ctx.route("https://www.wixapis.com/**", (route) => {
    const q = route.request(), u = new URL(q.url()), head = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, b = q.postDataJSON?.();
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: head });
    const send = (x, status = 200) => route.fulfill({ status, headers: head, contentType: "application/json", body: JSON.stringify(x) });
    o.sent.push(q.postData() ?? "");
    if (u.pathname === "/oauth2/token") return send({ access_token: "tok", refresh_token: "ref", expires_in: 14400 });
    if (q.method() === "GET") return o.lines ? send({ cart: view(o) }) : send({}, 404);
    o.lines ??= [];
    if (u.pathname.endsWith("add-line-items")) { if (b.catalogItems.some((c) => o.gone && c.catalogReference.catalogItemId === o.gone)) return send({ message: "weg" }, 400); for (const c of b.catalogItems) { const key = `${c.catalogReference.catalogItemId}|${c.catalogReference.options.variantId}`, l = o.lines.find((x) => x.key === key); if (l) l.n += c.quantity; else o.lines.push({ id: `z${++o.id}`, key, n: c.quantity }); } }
    if (u.pathname.endsWith("update-line-items")) for (const l of b.lineItems) o.lines.find((x) => x.id === l.lineItemId).n = l.quantity.newQuantity;
    if (u.pathname.endsWith("remove-line-items")) o.lines = o.lines.filter((x) => !b.lineItemIds.includes(x.id));
    return send({ cart: view(o) });
  });
}
const PRICE = new Map(JSON.parse(DATA).P.flatMap((a) => a[11].map((v) => [`${a[0]}|${v[0]}`, v[2]])));
const view = (o) => ({ id: "korb-1", subtotal: { amount: String(o.lines.reduce((s, l) => s + (o.cost?.(l.key, l.n) ?? l.n * (PRICE.get(l.key) ?? 0)), 0)) }, lineItems: o.lines.map((l) => ({ id: l.id, quantityInfo: { confirmedQuantity: l.n }, source: { catalogReference: { catalogItemId: l.key.split("|")[0], options: { variantId: l.key.split("|")[1] } } } })) });
/** Beispielplan: Doppelleitung in zwei Zügen, Kondensat mit Bogen, Strom, Kanal mit Ecke, Pumpe, Konsole und eine Leitung ohne Größe */
export const drawPlan = (p, drain = "16 mm") => p.evaluate((size) => {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  window.__plan.editor.commit("Test", (q) => {
    const g = q.pages[0]; g.calibration = { mmPerPx: 1, method: "blank", note: "" };
    const h = () => ({ start: null, end: null, vertical: null, reference: "" });
    const pipe = (id, kind, dimension, points, x = {}) => ({ id, type: "pipe", kind, points, label: "", color: { "kaelte-saug": "#1565c0", "kaelte-fluessig": "#6a1b9a", kondensat: "#00838f", elektro: "#ef6c00" }[kind] ?? "#2e7d32", diameter: null, dimension, material: "", insulation: "", flow: "none", heights: h(), deviceId: null, endDeviceId: null, ...x });
    const dev = (id, kind, label, x, y, w, d, extra = {}) => ({ id, type: "device", kind, label, at: { x, y }, rotation: 0, width: w, depth: d, mountHeight: null, mountReference: "", color: "#37474f", model: "", note: "", ...extra });
    const run = (b, pts) => [pipe(`${b}s`, "kaelte-saug", '3/8"', pts, { twin: true, bundle: b, lane: 0 }), pipe(`${b}f`, "kaelte-fluessig", '1/4"', pts, { twin: true, bundle: b, lane: 1 })];
    g.elements.push(dev("ag", "aussengeraet", "AG 1", 0, 0, 900, 350, { mount: "wand" }), dev("w1", "wandgeraet", "WG 1", 6000, 2400, 900, 250), dev("w2", "wandgeraet", "WG 2", 4000, -1800, 900, 250), dev("kp", "kondensatpumpe", "KP 1", 6900, 2400, 150, 150),
      ...run("a", [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 2400 }]), ...run("b", [{ x: 0, y: -300 }, { x: 4000, y: -300 }, { x: 4000, y: -1800 }].map((v, i) => (i ? v : { x: 1000, y: -300 }))),
      pipe("k", "kondensat", size, [{ x: 6200, y: 2400 }, { x: 6200, y: -900 }, { x: 0, y: -900 }]), pipe("e", "elektro", "5×1,5 mm²", [{ x: 0, y: 300 }, { x: 5700, y: 300 }, { x: 5700, y: 2400 }]), pipe("t", "trinkwasser", "", [{ x: 0, y: 3500 }, { x: 2000, y: 3500 }]),
      { id: "kk", type: "duct", points: [{ x: 500, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 2000 }], medium: "kabel", label: "", color: "#6d6f73", shape: "rect", width: 110, height: 75, diameter: null, basis: "outer", material: "", insulation: "", flow: "none", heights: h() });
  });
}, drain);
if (process.argv[1].endsWith("step152.mjs")) {
  const browser = await launch(); skipStartChoice(browser); const only = process.env.ONLY;
  for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !only || t === only)) {
    const o = { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "" }, real = !!process.env.SHOP_DATA;
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, o);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
    const shot = async (n) => { if (SHOT) { await p.waitForTimeout(real ? 2500 : 300); await p.screenshot({ path: `${SHOT}/152-${tag}-${n}.png` }); } };
    const fits = () => p.evaluate(() => { const d = document.querySelector("#sc-dlg"), b = d.getBoundingClientRect(), y = d.querySelector(".sc-body"); return b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1 && y.scrollWidth <= y.clientWidth + 1; });
    const text = (s) => p.textContent(s), cart = () => Object.fromEntries((o.lines ?? []).map((l) => [l.key, l.n]));
    await p.goto(`${CAD}planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor);
    r.check(`${tag}: leerer Plan: kein Schild, nichts geladen`, await p.isHidden("#sc-pill") && o.loads === 0);
    await drawPlan(p); await p.evaluate(() => document.querySelector("#pl-fit").click());
    await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill")?.textContent ?? "")); await shot("1-plan");
    r.check(`${tag}: Schild zählt mit, ohne den Shop-Warenkorb anzufassen`, /Artikel/.test(await p.getAttribute("#sc-pill", "aria-label")) && o.sent.length === 0, await text("#sc-pill"));
    const spot = await p.evaluate(() => { const e = document.querySelector("#sc-pill"), b = e.getBoundingClientRect(), t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e.contains(t) && b.height >= (document.documentElement.classList.contains("m") ? 44 : 32) && b.right <= innerWidth; }); r.check(`${tag}: Schild ist frei und groß genug`, spot);
    await p.click("#sc-pill"); await p.click("#sc-ask-skip"); await p.waitForSelector("#sc-dlg[open] .sc-row"); await shot("2-liste"); r.check(`${tag}: Fenster passt`, await fits());
    if (m) { const s = await p.evaluate(() => [...document.querySelectorAll("#sc-dlg button, #sc-dlg .sc-link")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.id || b.textContent)); r.check(`${tag}: Fingerziele`, !s.length, s.join(", ")); }
    r.check(`${tag}: offene Größe wird genannt`, /Größe im Plan noch offen/.test(await text(".sc-rest")));
    if (!real) {
      // Zuerst gilt das KlimaSET: Kabel und Kondensat stecken darin
      await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); { const k = cart(); r.check(`${tag}: KlimaSET ersetzt die einzelnen Leitungen`, k["set|set-9"] === 1 && k["set|set-5"] === 1 && !Object.keys(k).some((x) => /weiss|spiral|nym/.test(x)) && k["kanal|kanal-v"] === 1, JSON.stringify(k)); }
      await p.click("#sc-way-einzeln"); r.check(`${tag}: Grundpreis je Meter`, /9 m: 12,22 €, 5 m: 14,00 € pro Meter/.test((await text(".sc-pick .sc-base")).replace(/\u00a0/g, " ")), await text(".sc-pick .sc-base"));
      // 8,4 m → 9 m und 4,5 m → 5 m, mit Überwurfmutter
      await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); let c = cart();
      r.check(`${tag}: Leitungen auf Länge, nie zu kurz`, c["weiss|weiss-9-1"] === 1 && c["weiss|weiss-5-1"] === 1, JSON.stringify(c));
      r.check(`${tag}: Spiralschlauch ohne Bogen, Kabel und Kanal dabei`, c["spiral16|spiral16-v"] === 1 && !Object.keys(c).some((k) => /bogen|rohr/.test(k)) && c["nym|nym-v"] === 1 && c["kanal|kanal-v"] === 1, JSON.stringify(c));
      r.check(`${tag}: Pumpe, Konsole und Ecke nur nach eigener Wahl`, !Object.keys(c).some((k) => /pumpe|konsole|innen|aussen/.test(k)));
      r.check(`${tag}: nichts aus dem Plan übertragen`, !o.sent.some((s) => /AG 1|WG 1|points|Hallenplan/.test(s)));
      r.check(`${tag}: Rückmeldung mit Summe, Knopf ruht`, /Liegt im Warenkorb/.test(await text(".sc-msg")) && await p.isDisabled("#sc-go")); await shot("3-drin"); r.check(`${tag}: Fenster passt nach dem Hineinlegen`, await fits());
      await p.click("#sc-colour-schwarz"); r.check(`${tag}: Schwarz gilt für Leitung und Kondensat`, /SCHWARZ/.test(await text(".sc-pick")) && await p.isDisabled("#sc-way-set") && /Kondensatleitung SCHWARZ/.test(await text("#sc-body")) && /In Schwarz gibt es das/.test(await text("#sc-body"))); await p.click("#sc-colour-weiss");
      // eigene Ware im Korb bleibt, Wahl ändern führt nur den Anteil des Plans nach
      o.lines.push({ id: "eigen", key: "pumpe|pumpe-v", n: 2 }); o.lines.find((l) => l.key === "nym|nym-v").n = 3;
      await p.locator(".sc-row", { hasText: "Doppelleitung" }).locator(".sc-more").click(); await p.locator(".sc-offer", { hasText: "SCHWARZ" }).filter({ hasText: "mit Überwurfmutter" }).click();
      await p.locator(".sc-step", { hasText: "Kondensatpumpe" }).locator("button", { hasText: "+" }).click(); await p.locator(".sc-step", { hasText: "Innenecke" }).locator("button", { hasText: "+" }).click();
      await p.locator(".sc-row", { hasText: "Strom- und" }).locator("input").uncheck(); r.check(`${tag}: Knopf sagt Aktualisieren`, /aktualisieren/.test(await text("#sc-go"))); await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); c = cart();
      r.check(`${tag}: nachgeführt, eigene Ware bleibt`, c["schwarz|schwarz-9-1"] === 1 && !c["weiss|weiss-9-1"] && c["pumpe|pumpe-v"] === 3 && c["innen|innen-v"] === 1 && c["nym|nym-v"] === 2, JSON.stringify(c));
      // Reserve: 8,4 + 1 → 10 m und 4,5 + 1 → 9 m (nächste Länge im Shop)
      await p.click("#sc-spare-1"); await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); c = cart(); r.check(`${tag}: Reserve zählt je Stück`, c["schwarz|schwarz-10-1"] === 1 && c["schwarz|schwarz-9-1"] === 1 && !c["schwarz|schwarz-5-1"], JSON.stringify(c));
      // ausverkauft: der Rest kommt trotzdem an
      o.gone = "konsole"; await p.locator(".sc-step", { hasText: "Wandkonsole" }).locator("button", { hasText: "+" }).click(); await p.click("#sc-go"); await p.waitForSelector(".sc-msg.bad"); r.check(`${tag}: Ausverkauftes wird genannt`, /Wandkonsole/.test(await text(".sc-msg"))); o.gone = "";
      await p.click("#sc-close"); await p.waitForTimeout(1300); await p.reload(); await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill")?.textContent ?? "")); await p.click("#sc-pill"); await p.waitForSelector(".sc-row");
      r.check(`${tag}: Auswahl nach dem Neuladen noch da`, /SCHWARZ/.test(await text(".sc-pick")) && await p.getAttribute("#sc-spare-1", "aria-pressed") === "true");
      // Leitung löschen: Schild und Korb gehen mit
      await p.click("#sc-close"); await p.evaluate(() => window.__plan.editor.commit("weg", (q) => { q.pages[0].elements = q.pages[0].elements.filter((e) => e.id !== "bs" && e.id !== "bf"); })); await p.waitForTimeout(600); await p.click("#sc-pill"); await p.waitForSelector(".sc-row"); await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); c = cart(); r.check(`${tag}: gelöschte Leitung geht aus dem Korb`, c["schwarz|schwarz-10-1"] === 1 && Object.keys(c).filter((k) => k.startsWith("schwarz")).length === 1, JSON.stringify(c));
    } else {
      await p.click("#sc-colour-schwarz"); await shot("2-schwarz"); await p.click("#sc-colour-weiss"); const top = (s) => p.locator(s).first(); await p.locator(".sc-row", { hasText: "Doppelleitung" }).locator(".sc-more").click(); await shot("3-auswahl"); await p.locator(".sc-row", { hasText: "Doppelleitung" }).locator(".sc-more").click();
      await p.locator(".sc-step").first().locator("button", { hasText: "+" }).click(); await top(".sc-step").scrollIntoViewIfNeeded(); await shot("4-selbst"); await p.click("#sc-go"); await p.waitForSelector(".sc-msg"); await p.evaluate(() => { document.querySelector(".sc-body").scrollTop = 0; }); await shot("5-drin");
    }
    await ctx.close();
  }
  if (!only && !process.env.SHOP_DATA) {
    // andere Adresse (GitHub Pages): Liste ja, Warenkorb nur im Shop; ohne Netz eine verständliche Meldung
    const o = { lines: null, id: 0, sent: [], loads: 0, down: true, gone: "" }, ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await shop(ctx, o); const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.editor); await drawPlan(p); await p.waitForTimeout(700); r.check("andere Adresse: lädt erst beim Öffnen, bis dahin kein Knopf", o.loads === 0 && await p.isHidden("#sc-pill"));
    await p.evaluate(() => document.querySelector("#sc-open-btn").click()); await p.waitForSelector("#sc-retry"); r.check("ohne Netz: Meldung und neuer Versuch", /nicht laden/.test(await p.textContent("#sc-body"))); o.down = false; await p.click("#sc-retry"); await p.click("#sc-ask-skip"); await p.waitForSelector(".sc-row");
    r.check("andere Adresse: Weg in den Shop statt Knopf", await p.isVisible("#sc-shop") && !(await p.$("#sc-go")) && o.sent.length === 0);
    for (const [w, hh] of [[1440, 900], [1280, 800], [700, 800], [412, 860], [320, 568]]) { await p.setViewportSize({ width: w, height: hh }); const ok = await p.evaluate(() => { const box = (q) => document.querySelector(q).getBoundingClientRect(), t = box(".sc-total"), g = box(".sc-go"), s = box(".sc-total strong"), n = box(".sc-go small"), l = box("#sc-shop"); return s.height < 40 && t.width > 200 && g.top >= t.bottom - 1 && n.width > 200 && (l.left >= n.right - 1 || l.top >= n.bottom - 1) && l.right <= innerWidth; }); r.check(`andere Adresse: Fußzeile bei ${w} px sauber`, ok); if (SHOT) await p.screenshot({ path: `${SHOT}/152-fremd-${w}.png` }); }
    await ctx.close();
  }
  r.check("keine Seitenfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
}
