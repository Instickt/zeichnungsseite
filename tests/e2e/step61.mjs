// Browser-Prüfung Schritt 61: Handy und Tablet bekommen die eigene Touch-Ansicht (html.m);
// „Desktop-Ansicht verwenden“ im Menü schaltet auf die feste Breite 1400 px um und wird gemerkt.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const pages = ["index.html", "zeichnen.html", "planung.html", "kuehllast.html", "baugruppe.html", "struktur.html"];
for (const [name, vp] of [["Handy", { width: 390, height: 844 }], ["Tablet", { width: 820, height: 1180 }], ["Handy quer", { width: 844, height: 390 }]]) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  for (const p of pages) {
    await page.goto(new URL(p, BASE).href);
    await page.waitForLoadState("load");
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => ({
      m: document.documentElement.classList.contains("m"),
      w: window.innerWidth,
      over: document.documentElement.scrollWidth > window.innerWidth + 1,
      top: !!document.querySelector(".m-top"),
      dock: document.querySelector(".bkb-ribbon")?.getBoundingClientRect().bottom ?? null,
    }));
    R.check(`${name} ${p}: Touch-Ansicht in Gerätebreite, ohne seitliches Überlaufen`, st.m && st.top && st.w === vp.width && !st.over, JSON.stringify(st));
    if (st.dock !== null) R.check(`${name} ${p}: Werkzeug-Dock unten am Rand`, Math.abs(st.dock - vp.height) < 2, String(st.dock));
  }
  R.check(`${name}: keine JS-Fehler`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}

// Drehrad: Auswahlliste antippen -> Rad, „Fertig“ übernimmt
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(new URL("kuehllast.html", BASE).href);
  await page.waitForSelector("#kl-form select");
  const sel = page.locator("#kl-form select").first();
  const before = await sel.inputValue();
  await sel.tap();
  await page.waitForSelector(".m-picker-wrap.is-open");
  const n = await page.locator(".m-wheel-item").count();
  R.check("Drehrad öffnet sich für Auswahllisten", n === (await sel.locator("option").count()), String(n));
  await page.locator(".m-wheel-item").nth(0).tap();
  await page.waitForTimeout(700);
  await page.tap(".m-pk-ok");
  await page.waitForTimeout(300);
  const after = await sel.inputValue();
  R.check("„Fertig“ übernimmt die Auswahl", after !== before || before === (await sel.locator("option").first().getAttribute("value")), `${before} -> ${after}`);
  // Zahlenfeld: +10 und Fertig
  const inp = page.locator("#kl-area");
  await inp.tap();
  await page.waitForSelector(".m-picker-wrap.is-open");
  await page.locator(".m-pk-step", { hasText: "+10" }).tap();
  await page.waitForTimeout(700);
  await page.tap(".m-pk-ok");
  await page.waitForTimeout(300);
  R.check("Zahlen-Drehrad setzt den Wert", /^\d+(,\d+)?$/.test(await inp.inputValue()), await inp.inputValue());
  await page.screenshot({ path: "test-results/step61-handy.png" });
  await ctx.close();
}

// Desktop-Ansicht wählbar und gemerkt
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(new URL("zeichnen.html", BASE).href);
  await page.tap(".m-top .m-icon-btn");
  await page.tap(".m-desktop");
  await page.waitForLoadState("load");
  await page.waitForTimeout(400);
  R.check("Desktop-Ansicht: feste Breite 1400 px", (await page.evaluate(() => window.innerWidth)) === 1400);
  await page.goto(new URL("planung.html", BASE).href);
  await page.waitForTimeout(300);
  R.check("Desktop-Ansicht bleibt gemerkt", (await page.evaluate(() => window.innerWidth)) === 1400 && (await page.isVisible(".m-back-mobile")));
  await page.tap(".m-back-mobile");
  await page.waitForLoadState("load");
  await page.waitForTimeout(300);
  R.check("Zurück zur Handy-Ansicht", await page.evaluate(() => document.documentElement.classList.contains("m") && window.innerWidth === 390));
  await ctx.close();
}

// Desktop bleibt unverändert
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(new URL("zeichnen.html", BASE).href);
  R.check("Desktop (Maus): keine Touch-Ansicht", await page.evaluate(() => !document.documentElement.classList.contains("m") && !document.querySelector(".m-top")));
  await page.close();
}
await browser.close();
process.exit(R.finish());
