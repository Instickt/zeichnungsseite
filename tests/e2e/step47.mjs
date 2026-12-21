// Startseite (Home): Logo, Name, Begrüßung, vier Bereiche, Home-Reiter überall, alte Links #2d/#3d
import { launch, reporter, BASE } from "./helpers.mjs";
const R = reporter();
const browser = await launch();
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(BASE);
await page.waitForSelector(".pillars");
R.check("Link führt auf die Startseite", (await page.title()).includes("Home"), await page.title());
R.check("Logo und Programmname sichtbar", await page.isVisible(".hero-logo svg") && (await page.textContent("#hero-title")).trim() === "bkbCAD X");
const greet = (await page.textContent("#hero-greet")).trim();
R.check("Herzliche Begrüßung", /willkommen/.test(greet), greet);
const titles = await page.locator(".pillar h2").allTextContents();
R.check("Sieben Bereiche: 2D, 3D, Baugruppen, Leitungsplanung, Kühllast, Mindmap & Struktur, Besprechung", titles.join("|") === "2D-Zeichnung|3D-CAD|Baugruppen|Leitungsplanung|Kühllast|Mindmap & Struktur|Besprechung", titles.join("|"));
R.check("Jeder Bereich hat Bild und Beschreibung", (await page.locator(".pillar .pillar-art svg").count()) === 7 && (await page.locator(".pillar p").count()) === 7);
const partner = await page.evaluate(() => { const i = document.querySelector(".hero-partner img"); const r = i.getBoundingClientRect(); const h = document.querySelector(".hero").getBoundingClientRect(); return { ok: i.complete && i.naturalWidth > 0, right: h.right - r.right, top: r.top - h.top, x: r.left - h.left, hw: h.width }; });
R.check("Shop-BKB-Logo oben rechts in der Begrüßung, geladen", partner.ok && partner.x > partner.hw / 2 && partner.top < 80, JSON.stringify(partner));
R.check("Reiter „Home“ ist aktiv", (await page.getAttribute("#area-home", "aria-current")) === "page");
await page.screenshot({ path: "test-results/step47-home.png", fullPage: true });

// Karten führen in die Bereiche, „Home“ führt jeweils zurück
const goes = [["#pillar-2d", "svg.drawing-svg", "zeichnen.html"], ["#pillar-plan", "#area-plan[aria-current]", "planung.html"], ["#pillar-cool", "#area-cooling[aria-current]", "kuehllast.html"]];
for (const [card, sel, file] of goes) {
  await page.click(card);
  await page.waitForSelector(sel);
  R.check(`${card} öffnet ${file}`, page.url().includes(file), page.url());
  R.check(`${file}: Reiter „Home“ vorhanden`, (await page.textContent("#area-home")).trim() === "Home");
  await page.click("#area-home");
  await page.waitForSelector(".pillars");
  R.check(`${file}: „Home“ führt zurück zur Startseite`, await page.isVisible("#pillar-2d"));
}
await page.click("#pillar-3d");
await page.waitForFunction(() => document.body.classList.contains("mode-3d"), null, { timeout: 20000 }).catch(() => {});
R.check("3D-Karte öffnet das 3D-CAD", page.url().endsWith("zeichnen.html#3d") && (await page.getAttribute("#area-3d", "aria-current")) === "page", page.url());

// alte Lesezeichen
await page.goto(new globalThis.URL("index.html#3d", BASE).href);
await page.waitForURL(/zeichnen\.html#3d/);
R.check("Altes Lesezeichen index.html#3d führt ins 3D-CAD", page.url().includes("zeichnen.html#3d"), page.url());

// Handy
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
m.on("pageerror", (e) => errors.push(e.message));
await m.goto(BASE);
await m.waitForSelector(".pillars");
const ow = await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
R.check("Handy: kein seitliches Scrollen", ow);
await m.screenshot({ path: "test-results/step47-home-handy.png", fullPage: true });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
