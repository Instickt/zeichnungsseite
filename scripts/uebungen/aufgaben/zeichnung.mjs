// Übungen im Bereich 2D-Zeichnung
const projekt = (k) => k.page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project)));
const FLAECHE = [230, 125, 890, 556]; // Zeichenfläche ohne Menüband
const MIT_BAND = [0, 0, 1120, 560];
const fertigeZeichnung = (k) => k.bild({ um: ["#sheet-dialog"], rand: 0, warte: 700 });

const halteplatte = {
  id: "halteplatte", bereich: "2D-Zeichnung", stufe: 1, seite: "zeichnen.html#2d",
  titel: "Halteplatte mit vier Bohrungen",
  ziel: "Du zeichnest eine Platte mit vier Bohrungen und runden Ecken. Am Ende speicherst du eine fertige Werkstattzeichnung als PDF.",
  daten: [["Platte", "180 × 110 mm"], ["Höhe", "8 mm"], ["Bohrungen", "4 × Ø 9 mm"], ["Abstand zum Rand", "20 mm"], ["Ecken", "Radius 10 mm"]],
  schritte: [
    { t: "Wähle oben [Rechteck]. Drück unten links auf die Zeichenfläche, zieh nach rechts oben und lass los. Es muss noch nicht genau sein.",
      tu: async (k) => { await k.knopf("Rechteck"); const p = await k.mm(180, 110); await k.zieh(await k.mm(0, 0), p); return k.bild({ marken: [k.finde("Rechteck")], ausschnitt: MIT_BAND }); } },
    { t: "Es fragt jetzt: „Wie hoch ist das Teil?“ Trag **8** ein und tipp auf [Übernehmen].",
      tu: async (k) => { await k.feld("#h2d-height", "8", false); const b = await k.bild({ marken: ["#h2d-ok"], um: ["#h2d-pop"], rand: 26 }); await k.klick("#h2d-ok"); return b; } },
    { t: "Tipp oben links auf das Schild [Maße]. Trag Breite **180** und Höhe **110** ein und tipp auf [Übernehmen]. Das ≈ vor den Maßen verschwindet, sie sind jetzt genau.",
      tu: async (k) => { await k.klick("#h2d-chip-dims"); await k.feld("#tp-w", "180", false); await k.feld("#tp-h", "110", false); const b = await k.bild({ marken: ["#h2d-chip-dims"], um: ["[data-pop=dims]"], rand: 26 }); await k.klick("#tp-ok"); return b; } },
    { t: "Wähle [Bohrung]. Drück in der Nähe der Ecke unten links auf die Platte und zieh ein kleines Stück nach außen.",
      tu: async (k) => { await k.knopf("Bohrung"); await k.zieh(await k.mm(25, 25), await k.mm(30, 25)); return k.bild({ marken: [k.finde("Bohrung")], ausschnitt: MIT_BAND }); } },
    { t: "Rechts stehen die Angaben zur Bohrung. Durchmesser **9**, dann [Setzen]. Abstand von links **20**, Abstand von unten **20**, dann [Lage setzen].",
      tu: async (k) => { const r = k.page.locator("#panel"); await r.getByLabel(/^Durchmesser/).first().fill("9"); await r.getByRole("button", { name: "Setzen", exact: true }).first().click(); await k.warte(); await k.page.getByLabel(/Abstand von links/).fill("20"); await k.page.getByLabel(/Abstand von unten/).fill("20"); await k.merke(); const l = r.getByRole("button", { name: "Lage setzen" }); const b = await k.bild({ marken: [l], ausschnitt: [560, 200, 880, 550] }); await l.click(); await k.warte(); return b; } },
    { t: "Die anderen drei Bohrungen macht das Programm. Öffne oben [Zeichnen & Ändern] und wähle [Reihe]. Tipp die Bohrung an, dann auf [Weiter].",
      tu: async (k) => { await k.knopf("Zeichnen & Ändern"); await k.page.evaluate(() => window.__app.editor.select(null)); await k.klick('.rb[data-tool="rowpattern"]'); await k.tipp(await k.mm(24.5, 20)); const b = await k.bild({ marken: ['.rb[data-tool="rowpattern"]', "#tp-next"], ausschnitt: MIT_BAND }); await k.klick("#tp-next"); return b; } },
    { t: "Nach rechts: Anzahl **2**, Abstand **140**. Nach oben: Anzahl **2**, Abstand **70**. Alle vier Bohrungen erscheinen als Vorschau. Tipp auf [Übernehmen].",
      tu: async (k) => { for (const [f, w] of [["nx", "2"], ["dx", "140"], ["ny", "2"], ["dy", "70"]]) await k.feld(`#tp-${f}`, w, false); const b = await k.bild({ marken: ["#tp-ok"], ausschnitt: FLAECHE }); await k.klick("#tp-ok"); return b; } },
    { t: "Jetzt die runden Ecken. Geh zurück auf [Start] und wähle [Radius]. Tipp zwei Kanten an, die sich in einer Ecke treffen. Trag **10** ein und drück Enter. Mach das an allen vier Ecken.",
      tu: async (k) => { await k.knopf("Start"); await k.klick("#btn-edge-radius"); let b; const e = [[[0, 55], [90, 0]], [[90, 0], [180, 55]], [[180, 55], [90, 110]], [[90, 110], [0, 55]]]; for (const [i, [p, q]] of e.entries()) { await k.tipp(await k.mm(...p)); await k.tipp(await k.mm(...q)); if (!(await k.page.isVisible("#edge-size"))) await k.klick("#btn-edge-radius"); await k.page.fill("#edge-size", "10"); if (!i) b = await k.bild({ marken: ["#btn-edge-radius", await k.mm(0, 55), await k.mm(90, 0), "#edge-size"], ausschnitt: [0, 0, 1120, 830] }); await k.page.press("#edge-size", "Enter"); await k.warte(); }
        const p = await projekt(k), c = p.shapes.find((s) => s.kind === "contour"); k.pruefe("vier Ecken mit Radius 10", c.corners?.filter((x) => x?.type === "radius" && x.size === 10).length === 4, JSON.stringify(c.corners)); return b; } },
    { t: "Kopierte Bohrungen gelten zuerst als geschätzt, das erkennst du am roten Punkt links in der Liste. Tipp die drei neuen Bohrungen nacheinander an und jedes Mal rechts auf [≈ Lage übernehmen].",
      tu: async (k) => { await k.taste("Escape"); await k.knopf("Auswahl"); let b; for (const [i, [x, y]] of [[160, 20], [20, 90], [160, 90]].entries()) { await k.tipp(await k.mm(x + 4.5, y)); const l = k.page.getByRole("button", { name: /Lage übernehmen/ }).first(); await l.scrollIntoViewIfNeeded(); if (!i) b = await k.bild({ marken: [await k.mm(x + 4.5, y), l], ausschnitt: [560, 125, 880, 700] }); await l.click(); await k.warte(); } return b; } },
    { t: "Öffne rechts [Teil]. Benennung: **Halteplatte**, Werkstoff: **S235JR**. Ohne diese Angaben steht auf der Zeichnung „fehlt“.",
      tu: async (k) => { await k.knopf("Teil"); await k.feld("#meta-title", "Halteplatte"); await k.feld("#meta-material", "S235JR"); return k.bild({ marken: ["#meta-title", "#meta-material"], ausschnitt: [560, 200, 880, 550] }); } },
    { t: "Tipp auf [Zeichnung erstellen]. Prüf die Maße und tipp auf [PDF exportieren]. Fertig!",
      tu: async (k) => { await k.knopf("Zeichnung erstellen"); await k.warte(900); const b = await k.bild({ marken: ["#btn-export-pdf"], um: ["#sheet-dialog"], rand: 0 }); k.zielbild = await k.bild({ um: ["#sheet-dialog svg"], rand: -4, form: 0.1 }); const d = await k.laden(() => k.klick("#btn-export-pdf")); k.pruefe("PDF gespeichert", /\.pdf$/.test(d.name), d.name);
        const p = await projekt(k), l = p.shapes.filter((s) => s.kind === "hole"); k.pruefe("vier Bohrungen Ø 9", l.length === 4 && l.every((x) => x.diameter === 9), JSON.stringify(l)); k.pruefe("Lage", [[20, 20], [160, 20], [20, 90], [160, 90]].every(([x, y]) => l.some((o) => Math.abs(o.center.x - x) < 0.01 && Math.abs(o.center.y - y) < 0.01)), JSON.stringify(l.map((o) => o.center))); k.pruefe("keine Angabe fehlt", !/Angaben fehlen/i.test(await k.page.textContent("#sheet-dialog")), await k.page.textContent("#sheet-dialog")); return b; } },
  ],
  geschafft: ["Auf der Zeichnung stehen 180, 110, 8 und Ø 9.", "Oben rechts steht nicht mehr „Angaben fehlen“.", "Kein Maß hat noch ein ≈ davor."],
  weiter: "Mach aus den Bohrungen ein Gewinde M8: Bohrung antippen und rechts [Gewinde] wählen.",
};
export default [halteplatte];
export { halteplatte };
