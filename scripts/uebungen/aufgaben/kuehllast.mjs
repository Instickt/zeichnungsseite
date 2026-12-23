// Übung im Bereich Kühllast
export const buero = {
  id: "kuehllast", bereich: "Kühllast", stufe: 1, seite: "kuehllast.html",
  titel: "Wie viel Kühlung braucht das Büro?",
  ziel: "Mit wenigen Angaben schätzt du ab, wie stark das Klimagerät sein muss, und siehst, wie viel ein Sonnenschutz bringt.",
  daten: [["Raum", "25 m², 2,70 m hoch"], ["Außenwand", "Süd"], ["Fenster", "2 Stück, 1,2 × 1,4 m"], ["Personen", "2"]],
  schritte: [
    { t: "Raumfläche **25**, Raumhöhe **2,7**. Bei „Ausrichtung der Außenflächen“ einen Haken bei [Süd].",
      tu: async (k) => { const p = k.page; await p.waitForSelector("#kl-sec-required"); await p.fill("#kl-area", "25"); await p.fill("#kl-height", "2,7"); await p.check("#kl-ext-S"); return k.bild({ marken: ["#kl-area", "#kl-height", "#kl-ext-S"], ausschnitt: [230, 100, 720, 450] }); } },
    { t: "Fenster: Richtung **Süd**, Anzahl **2**, Breite **1,2**, Höhe **1,4**.",
      tu: async (k) => { const p = k.page; await p.fill("#kl-win-0-n", "2"); await p.fill("#kl-win-0-w", "1,2"); await p.fill("#kl-win-0-h", "1,4"); await p.locator("#kl-win-add").scrollIntoViewIfNeeded(); return k.bild({ marken: ["#kl-win-0-dir", "#kl-win-0-n", "#kl-win-0-w", "#kl-win-0-h"], um: ["#kl-win-0-dir"], rand: 70 }); } },
    { t: "Sonnenschutz: [Nein]. Personen: **2**. Dann oben [Kühllast berechnen].",
      tu: async (k) => { const p = k.page; await p.check("#kl-shading-nein"); await p.fill("#kl-persons", "2"); await k.klick("#kl-calc"); await k.warte(300); await p.locator("#kl-persons").scrollIntoViewIfNeeded(); const r = await p.evaluate(() => window.__kl.result); k.pruefe("Ergebnis da", r?.ok && r.total > 500, JSON.stringify(r?.total)); k.ohne = r.total; return k.bild({ marken: ["#kl-shading-nein", "#kl-persons", "#kl-calc"], ausschnitt: [0, 0, 1440, 860] }); } },
    { t: "Rechts steht das Ergebnis, darunter alle Annahmen. Merk dir die Zahl.",
      tu: async (k) => { const p = k.page; await p.evaluate(() => document.querySelector("#kl-total").scrollIntoView({ block: "center" })); k.zielbild = await k.bild({ um: ["#kl-total", "#kl-required"], rand: 30, form: 560 / 480 }); return k.bild({ marken: [k.page.locator("#kl-total").locator("xpath=..")], ausschnitt: [880, 180, 540, 337] }); } },
    { t: "Jetzt mit Sonnenschutz: [Ja] antippen, unter „Fenster und Verglasung“ bei „Art des Sonnenschutzes“ die drehbaren Lamellen außen wählen und noch einmal [Kühllast berechnen]. Die Zahl wird deutlich kleiner.",
      tu: async (k) => { const p = k.page; await p.check("#kl-shading-ja"); if (!(await p.isVisible("#kl-shading-type"))) await k.klick("#kl-g-window summary"); await p.selectOption("#kl-shading-type", "aussen-lamellen"); await k.klick("#kl-calc"); await k.warte(300); const r = await p.evaluate(() => window.__kl.result); k.pruefe("Sonnenschutz hilft", r.total < k.ohne, `${k.ohne} → ${r.total}`); console.log("Kühllast", Math.round(k.ohne), Math.round(r.total)); await p.locator("#kl-shading-type").evaluate((e) => e.scrollIntoView({ block: "center" })); return k.bild({ marken: ["#kl-shading-type", "#kl-calc"], ausschnitt: [180, 30, 1240, 775] }); } },
    { t: "Mit [PDF] speicherst du den Bericht, mit allen Eingaben und Annahmen.",
      tu: async (k) => { const b = await k.bild({ marken: ["#kl-pdf"], ausschnitt: [0, 30, 640, 400] }); const d = await k.laden(() => k.page.click("#kl-pdf")); k.pruefe("PDF gespeichert", /\.pdf$/.test(d.name), d.name); return b; } },
  ],
  geschafft: ["Das zweite Ergebnis ist kleiner als das erste.", "Der Bericht liegt als PDF auf deinem Rechner."],
  weiter: "Trag unter „Geräte, Beleuchtung und sonstige Wärmequellen“ noch 300 W für die Computer ein. Um wie viel steigt die Kühllast?",
  hinweis: "Das ist eine Abschätzung als erste Orientierung, keine Berechnung nach VDI 2078.",
};
export default [buero];
