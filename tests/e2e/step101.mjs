// Browser-Prüfung Schritt 101: Handy – Angebot/Rechnung und EÜR lesbar (eine Spalte, Positionen als Karten).
import { launch, reporter, BASE } from "./helpers.mjs";
const R = reporter();
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(new URL("planung.html", BASE).href);
await page.waitForTimeout(1500);
for (const d of await page.$$("dialog[open]")) await d.evaluate((x) => x.close());
await page.evaluate(() => document.getElementById("pl-sales-open").click());
await page.waitForTimeout(800);
await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/m-sales-1.png` });
await page.evaluate(() => document.getElementById("sl-new-angebot").click());
await page.waitForTimeout(600);
const tabs = await page.evaluate(() => [...document.querySelectorAll("[id^=sl-tab-]")].map((b) => b.id));
for (const t of tabs) if (/pos/.test(t)) await page.evaluate((t) => document.getElementById(t).click(), t);
await page.waitForTimeout(400);
for (let k = 0; k < 2; k++) { await page.evaluate(() => document.getElementById("sl-add-pos")?.click()); await page.waitForTimeout(300); }
await page.evaluate(() => { const t = document.getElementById("sl-pos-title-0"); if (t) { t.value = "Kupferrohr 12 mm verlegen"; t.dispatchEvent(new Event("input")); } });
await page.evaluate(() => document.getElementById("sl-pos")?.scrollIntoView());
await page.waitForTimeout(400);
await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/m-sales-2.png` });
{
  const c = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); const t = document.getElementById("sl-pos"); const tr = t.querySelector("tbody tr"); const L = document.querySelector(".sl-left").getBoundingClientRect(), Rr = document.querySelector(".sl-right").getBoundingClientRect();
    return { thead: getComputedStyle(t.querySelector("thead")).display, row: getComputedStyle(tr).display, label: tr.children[1].dataset.label, stacked: Rr.top >= L.bottom - 1, wide: d.scrollWidth <= d.clientWidth + 1 && document.querySelector(".sl-body").scrollWidth <= document.querySelector(".sl-body").clientWidth + 1 }; });
  R.check("Angebot am Handy: Positionen als Karten mit Beschriftung", c.thead === "none" && c.row === "grid" && c.label === "Menge", JSON.stringify(c));
  R.check("Angebot am Handy: eine Spalte (Vorschau unter den Eingaben), nichts ragt seitlich heraus", c.stacked && c.wide, JSON.stringify(c));
  R.check("Angebot am Handy: Knöpfe oben in einer wischbaren Zeile", await page.evaluate(() => { const r = document.querySelector(".pl-sales-dialog[open] .m-headrow"); return !!r && r.children.length >= 4 && r.getBoundingClientRect().height < 70; }));
}
await page.evaluate(() => document.querySelector(".sl-right")?.scrollIntoView());
await page.waitForTimeout(400);
await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/m-sales-3.png` });
await page.evaluate(() => document.getElementById("sl-euer").click());
await page.waitForTimeout(800);
await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/m-euer-1.png` });
await page.evaluate(() => { document.getElementById("eu-explain-toggle").click(); });
await page.evaluate(() => document.getElementById("eu-add-in").click());
await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector(".eu-table")?.scrollIntoView());
await page.waitForTimeout(300);
await page.screenshot({ path: `${process.env.SHOTS ?? "test-results"}/m-euer-2.png` });
R.check("EÜR am Handy: Buchung als Karte, Erklärung und Tabelle untereinander", await page.evaluate(() => { const t = document.querySelector(".eu-table"); const tr = t.querySelector("tbody tr"); return getComputedStyle(t.querySelector("thead")).display === "none" && getComputedStyle(tr).display === "grid" && document.querySelector(".pl-euer-dialog .sl-body").scrollWidth <= document.querySelector(".pl-euer-dialog .sl-body").clientWidth + 1; }));
R.check("Keine Fehler", errs.length === 0, errs.join(" | "));
await browser.close();
process.exit(R.finish());
