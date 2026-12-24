// Schritt 160: Ansicht für Kunden eines Lieferanten – Konto, Link, Bestellliste, Logo überall, kein Weg zum Shop; ohne Link bleibt alles wie immer.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const LIST = 'Artikelnummer;Bezeichnung;Einheit\n1;"Duo-Kupferrohr isoliert 1/4"" + 3/8""";Ring 25 m\n2;Duo-Kupferrohr isoliert 6/10 x 1,0 mm;Ring 25 m\n3;Kondensatschlauch 16 mm;Rolle 30 m\n4;Dämpfungssockel 400 mm;Stück\n5;Kälteschelle 22 mm;Stück\n';
const r = reporter(), errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const url = (f) => new URL(f, BASE).href;
/** sichtbare Hinweise auf bkbCAD X, den Shop oder gesperrte Wege */
const leaks = (p) => p.evaluate(() => {
  const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden", bad = /bkb|shop|räume|für kunden teilen|2D-Zeichnung|3D-CAD|Mindmap/i;
  const text = [...document.querySelectorAll("body *")].filter((e) => !e.children.length && seen(e) && bad.test(`${e.textContent} ${e.getAttribute("title") ?? ""} ${e.getAttribute("alt") ?? ""}`)).map((e) => e.textContent.trim().slice(0, 60));
  return [...text, ...[...document.querySelectorAll("a[href]")].filter((a) => /bkb/i.test(a.href)).map((a) => a.href), ...(/bkb/i.test(document.title) ? [document.title] : [])];
});
for (const mobile of process.env.NUR ? [process.env.NUR === "handy"] : [false, true]) { // NUR=pc | handy: nur eine Ansicht
  const n = mobile ? "Handy" : "PC", ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 820 } }), p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
  // Konto: Kunde anlegen
  await p.goto(url("lieferant.html"));
  await p.fill("#n-name", "Testkunde GmbH"); await p.fill("#n-no", "4711"); await p.click("form .k");
  await p.click('[data-tab="artikel"]'); await p.setInputFiles("#a-file", { name: "liste.csv", mimeType: "text/csv", buffer: Buffer.from(LIST) });
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 5);
  r.check(`${n}: hochgeladene Artikelliste ist da und zugeordnet`, (await p.locator("tbody select").first().inputValue()) === "pair");
  r.check(`${n}: Artikelseite passt in die Breite`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.setInputFiles("#a-preise", { name: "preise.csv", mimeType: "text/csv", buffer: Buffer.from("Artikelnummer;EK;Preis netto\n1;50;100,00\n3;9;20,00\n4;1;5,50\n") }); await p.waitForFunction(() => /^3 von 5 /.test(document.querySelector("label.preise small").textContent));
  r.check(`${n}: Preisliste ändert nur Preise`, await p.evaluate(() => document.querySelector("tbody select").value === "pair" && document.querySelector("tbody .eur input").value === "100,00")); await p.check("#a-zeigen", { force: true });
  await p.click('[data-tab="kunden"]');
  const link = await p.locator(".cl code").first().textContent();
  { const q = await (await browser.newContext()).newPage(); await q.goto(url("planung.html?k=abcdefgh&pruefen")); await q.waitForSelector("#px-refused"); r.check(`${n}: Prüf-Zugang öffnet keinen Kundenlink`, !(await q.$("#pruefen-bar"))); await q.context().close(); }
  r.check(`${n}: neuer Kunde bekommt einen Link auf unsere Adresse, ohne Namen darin`, link.startsWith(new URL("planung.html?k=", BASE).href) && /k=[a-z0-9]{8}$/.test(link), link);
  r.check(`${n}: Konto passt in die Breite`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator(".cl .k", { hasText: "Ansehen" }).first().click();
  // Kundenansicht
  await p.waitForSelector("#px-hello[open]");
  r.check(`${n}: Kunde wird erkannt`, (await p.textContent("#px-hello h2")).includes("Testkunde GmbH"));
  await p.click("#px-go"); await p.waitForTimeout(500);
  r.check(`${n}: nichts zeigt auf bkbCAD X oder den Shop`, !(await leaks(p)).length, JSON.stringify(await leaks(p)));
  r.check(`${n}: Kunde sieht nichts vom Angebot für Lieferanten`, await p.evaluate(() => ![...document.querySelectorAll(".m-drawer-lief, a[href*=lieferant]")].some((e) => e.getClientRects().length)));
  r.check(`${n}: Logo steht oben`, await p.evaluate(() => document.querySelectorAll(".px-logo").length > 0));
  // Bestellliste läuft beim Zeichnen mit
  const list = () => p.evaluate(() => [...document.querySelectorAll("#px-list li b")].map((b) => b.textContent));
  const before = await list();
  await p.evaluate(() => window.__plan.editor.commit("Test", (q) => { q.pages[0].elements.find((x) => x.id === "k").points.at(-1).x = 60000; }));
  await p.waitForTimeout(500);
  r.check(`${n}: längere Leitung ändert die Liste`, JSON.stringify(await list()) !== JSON.stringify(before), `${before} → ${await list()}`);
  // nur Größen, die der Lieferant hat; Kabelkanal führt er nicht
  await p.evaluate(() => document.querySelector('[data-ptool="pipe"]').click()); await p.waitForSelector("#kt-box:not([hidden])");
  const chips = await p.evaluate(() => [...document.querySelectorAll("#kt-box .kt-chip[data-size]")].map((b) => b.dataset.size));
  r.check(`${n}: beim Zeichnen nur Größen des Lieferanten`, JSON.stringify(chips) === JSON.stringify(["offen lassen", '1/4" + 3/8"', "6 mm + 10 mm"]) && !(await p.$("#kt-own")), chips.join(" | "));
  await p.click("#kt-close"); r.check(`${n}: Kabelkanal ist weg`, await p.evaluate(() => [...document.querySelectorAll('[data-ptool="cable"], [data-tool="cable"]')].every((b) => !b.getClientRects().length)));
  // Artikelsuche: dazubestellen und damit zeichnen
  await p.click("#px-open-find"); await p.fill("#px-q", "schelle 22");
  r.check(`${n}: Artikelsuche findet genau einen`, (await p.locator(".px-art").count()) === 1); await p.click('.px-art[data-no="5"] .px-add'); await p.click('.px-art[data-no="5"] .px-step button:last-child');
  if (mobile) r.check("Handy: Artikelsuche passt und ist groß genug zum Tippen", await p.evaluate(() => { const d = document.querySelector("#px-find"); return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll("button, input")].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5); }));
  await p.fill("#px-q", "6/10"); await p.click(".px-art .px-draw"); await p.waitForSelector("#kt-box:not([hidden])");
  r.check(`${n}: Artikel einzeichnen wählt seine Größe`, (await p.locator("#kt-box .kt-chip.on[data-size]").first().getAttribute("data-size")) === "6 mm + 10 mm"); await p.click("#kt-close");
  r.check(`${n}: Dazubestelltes steht im Plan`, await p.evaluate(() => JSON.stringify(window.__plan.editor.project.order.extra) === '[{"no":"5","n":2}]'));
  r.check(`${n}: Summe läuft mit und nennt, was fehlt`, /^Zwischensumme netto.*Anfrage.*€$/.test((await p.textContent("#px-list .px-sum")).replace(/\s/g, " ")), await p.textContent("#px-list .px-sum"));
  await p.click("#px-open-order");
  r.check(`${n}: Preise der Zeilen ergeben die Summe`, await p.evaluate(() => { const c = (e) => Math.round(Number(e.textContent.replace(/[^\d,]/g, "").replace(",", ".")) * 100), l = [...document.querySelectorAll("#px-order .px-cost b:not(.ask)")]; return l.length > 2 && l.reduce((s, e) => s + c(e), 0) === c(document.querySelector("#px-order .px-total .net dd")) && !!document.querySelector("#px-order .px-cost .ask"); }), await p.textContent("#px-order .px-total"));
  r.check(`${n}: zwei Sockel je Außengerät`, await p.evaluate(() => [...document.querySelectorAll(".px-line")].some((l) => /Boden/.test(l.textContent) && l.querySelector("input").value === "2")), await p.textContent("#px-order .px-body"));
  r.check(`${n}: Kundennummer in der Bestellung`, (await p.textContent("#px-order")).includes("4711"));
  await p.click("#px-pdf"); await p.waitForFunction(() => window.__order); await p.click("#px-mail .px-head button");
  r.check(`${n}: Bestellung als PDF`, await p.evaluate(async () => { const f = window.__order.file, a = new Uint8Array(await f.arrayBuffer()); return f.size > 3000 && String.fromCharCode(...a.slice(0, 4)) === "%PDF" && !/bkb/i.test(new TextDecoder("latin1").decode(a)); }));
  if (mobile) r.check("Handy: Ziele für Finger mindestens 44 px", await p.evaluate(() => [...document.querySelectorAll("#px-order button, #px-order input, #px-order select")].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5)));
  await p.click("#px-close");
  await p.evaluate(() => document.querySelector("#pl-3d-open").click()); await p.waitForTimeout(1500);
  r.check(`${n}: 3D ohne „Für Kunden teilen“`, !(await leaks(p)).length, JSON.stringify(await leaks(p)));
  // gesperrter oder falscher Link: nie das normale Programm
  await p.goto(url("planung.html?k=xxxxxxxx")); await p.waitForTimeout(700);
  r.check(`${n}: ungültiger Link zeigt nur den Hinweis`, (await p.evaluate(() => document.body.innerText.trim())).startsWith("Dieser Link ist nicht aktiv") && !(await leaks(p)).length && !(await p.$(".bkb-bar")));
  await ctx.close();
  // ohne Link: normales Programm unverändert
  const c2 = await browser.newContext(), q = await c2.newPage(); await q.goto(url("planung.html")); await q.waitForTimeout(700);
  r.check(`${n}: ohne Link normales bkbCAD X`, await q.evaluate(() => !document.documentElement.classList.contains("px") && !document.getElementById("px-list") && /bkbCAD X/.test(document.querySelector(".bkb-brand").textContent)));
  await c2.close();
}
r.check("Keine Fehler auf den Seiten", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
