// Schritt 113: „Befehl suchen“ zeigt sofort die Befehle aller Bereiche; ein Befehl aus einem anderen Bereich startet dort.
import { chromium, devices } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), at = (f) => new URL(f, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
const errors = [];
const AREAS = ["2D-Zeichnung", "3D-CAD", "Baugruppen", "Leitungsplanung", "Gebäudeplanung", "Mindmap & Struktur", "Besprechung", "Kühllast"];
await Promise.all([["PC", { viewport: { width: 1440, height: 900 } }], ["Handy", devices["Pixel 7"]]].map(async ([name, opts]) => {
  const phone = name === "Handy", ctx = await browser.newContext(opts);
  const start = async (file) => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(20000);
    p.on("pageerror", (e) => errors.push(`${name} ${file}: ${e.message}`));
    await p.goto(at(file));
    await p.waitForTimeout(400);
    return p;
  };
  const open = async (p) => {
    if (phone) { await p.tap(".m-top button"); await p.waitForTimeout(400); await p.tap("#cmd-search"); } else await p.keyboard.press("Control+q");
    await p.waitForFunction(() => document.querySelectorAll("#cmd-results li[role=option]").length > 100);
  };
  const choose = async (p, q, area, label) => {
    await open(p);
    await p.fill("#cmd-search", q);
    const i = await p.evaluate(([area, label]) => {
      let a = "";
      for (const li of document.querySelectorAll("#cmd-results .bkb-result-wrap li")) {
        if (li.classList.contains("bkb-result-area")) a = li.textContent;
        else if (a === area && li.querySelector("strong").textContent === label) return li.id;
      }
      return null;
    }, [area, label]);
    if (!i) throw new Error(`${name}: „${label}“ (${area}) nicht gefunden`);
    await (phone ? p.tap(`#${i}`) : p.click(`#${i}`));
  };

  // In jedem Bereich: sofort alles, ohne zu tippen, der offene Bereich zuerst
  for (const [file, own] of [["zeichnen.html", AREAS[0]], ["baugruppe.html", AREAS[2]], ["planung.html", AREAS[3]], ["gebaeude.html", AREAS[4]], ["struktur.html", AREAS[5]], ["besprechung.html", AREAS[6]], ["kuehllast.html", AREAS[7]]]) {
    const p = await start(file);
    if (file === "struktur.html") await p.evaluate(() => document.querySelector("dialog[open]")?.close());
    await open(p);
    const heads = await p.locator(".bkb-result-area").allTextContents();
    r.check(`${name} ${own}: alle Bereiche direkt da`, own === "Besprechung" ? AREAS.every((a) => a === own || heads.includes(a)) : AREAS.every((a) => heads.includes(a)) && heads[0] === own, heads.join(", "));
    if (file === "zeichnen.html") {
      const box = await p.locator("#cmd-results").boundingBox(), v = p.viewportSize();
      r.check(`${name}: Liste ganz auf dem Bildschirm`, box.x >= 0 && box.y >= 0 && box.x + box.width <= v.width && box.y + box.height <= v.height);
      await p.keyboard.press("Enter");
      r.check(`${name}: Enter ohne Auswahl löst nichts aus`, await p.isVisible("#cmd-results"));
      if (phone) {
        const small = await p.evaluate(() => [...document.querySelectorAll("#cmd-results li[role=option], .bkb-result-chips button")].filter((e) => e.getBoundingClientRect().height < 44).length);
        r.check("Handy: alle Ziele mindestens 44 px", small === 0);
        await p.tap(".bkb-result-chips button >> text=Kühllast");
        r.check("Handy: Sprungmarke zeigt den Bereich", await p.evaluate(() => { const l = document.getElementById("cmd-results").getBoundingClientRect(), h = [...document.querySelectorAll(".bkb-result-area")].find((e) => e.textContent === "Kühllast").getBoundingClientRect(); return h.top >= l.top && h.bottom <= l.bottom; }));
      }
    }
    await p.close();
  }

  // Anderer Bereich: Befehl startet dort
  let p = await start("zeichnen.html");
  await choose(p, "kanal", "Leitungsplanung", "Kanal");
  await p.waitForURL(/planung\.html/);
  await p.waitForFunction(() => window.__plan?.tool === "duct");
  r.check(`${name}: „Kanal“ aus 2D startet in der Leitungsplanung`, true);
  r.check(`${name}: Menü/Liste geschlossen`, !(await p.isVisible("#cmd-results")) && !(await p.evaluate(() => document.documentElement.classList.contains("m-drawer-open"))));
  // Register „Anordnen“/3D und Befehle auf derselben Seite
  await choose(p, "neues teil", "3D-CAD", "Neues Teil");
  await p.waitForFunction(() => document.body.classList.contains("mode-3d"));
  r.check(`${name}: „Neues Teil“ öffnet 3D-CAD`, new URL(p.url()).hash === "#3d");
  await choose(p, "rechteck", "2D-Zeichnung", "Rechteck");
  await p.waitForFunction(() => !document.body.classList.contains("mode-3d") && document.querySelector('[data-tool="rect"]').getAttribute("aria-pressed") === "true");
  r.check(`${name}: „Rechteck“ aus 3D startet in 2D`, true);
  // gerade nicht möglich (noch kein 3D-Teil): Bereich öffnen und Bescheid sagen
  await choose(p, "bohrung", "3D-CAD", "Bohrung");
  r.check(`${name}: nicht möglicher Befehl sagt Bescheid`, (await p.textContent(".cmd-tip")).includes("„Bohrung“"));
  // Dateiauswahl braucht einen echten Klick: auf den Knopf zeigen
  await choose(p, "öffnen", "Kühllast", "Öffnen");
  await p.waitForURL(/kuehllast\.html/);
  await p.waitForTimeout(1500); // nicht abfragen: Playwright-Abfragen zählen im Browser als Klick
  r.check(`${name}: Dateiauswahl – Hinweis am Knopf „Öffnen“`, (await p.getAttribute("#kl-open", "class")).includes("cmd-found"));
  const t = await p.locator(".cmd-tip").boundingBox(), v = p.viewportSize();
  r.check(`${name}: Hinweis auf dem Bildschirm`, t.x >= 0 && t.y >= 0 && t.x + t.width <= v.width && t.y + t.height <= v.height);
  await p.reload(); await p.waitForTimeout(800);
  r.check(`${name}: Befehl läuft nur einmal`, (await p.locator(".cmd-tip, .cmd-found").count()) === 0);
  // Mindmap beim ersten Besuch: erst das Startfenster, dann der Befehl
  await choose(p, "fischgräte", "Mindmap & Struktur", "Fischgräte");
  await p.waitForURL(/struktur\.html/);
  await p.waitForSelector("dialog[open]");
  await p.evaluate(() => document.querySelector("dialog[open]").close());
  await p.waitForFunction(() => window.__sm.doc.view === "fishbone");
  r.check(`${name}: Mindmap – Befehl läuft nach dem Startfenster`, true);
  await choose(p, "stückliste", "Baugruppen", "Stückliste");
  await p.waitForURL(/baugruppe\.html/);
  r.check(`${name}: Baugruppe öffnet sich`, true);
  await p.close();
}));
r.check("Jeder Menüband-Knopf hat eine eindeutige Adresse", await (async () => {
  const p = await browser.newPage();
  await p.goto(at("zeichnen.html"));
  return p.evaluate(async (files) => {
    for (const f of files) {
      const d = new DOMParser().parseFromString(await (await fetch(f)).text(), "text/html");
      for (const b of d.querySelectorAll(".bkb-bar button.rb")) {
        const a = b.id ? null : [...b.attributes].find((x) => x.name.startsWith("data-") && !x.name.startsWith("data-icon"));
        if (!b.id && (!a || d.querySelectorAll(`.bkb-bar [${a.name}="${a.value}"]`).length !== 1)) return false;
      }
    }
    return true;
  }, ["zeichnen.html", "baugruppe.html", "planung.html", "struktur.html", "kuehllast.html"]);
})());
r.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
