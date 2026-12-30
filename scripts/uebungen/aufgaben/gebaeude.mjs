// Übungen im Bereich Gebäudeplanung
const mm = (k, x, y) => k.page.evaluate(([x, y]) => { const g = window.__gb, r = g.plan.canvas.getBoundingClientRect(), q = g.plan.vp.toScreen({ x, y }); return { x: r.left + q.x, y: r.top + q.y }; }, [x, y]);
const haus = (k, f, a) => k.page.evaluate(`(${f})(window.__gb.S.h, window.__gb, ${JSON.stringify(a ?? null)})`);
const zu = async (k) => { for (const b of await k.page.locator(".gb-win-x:visible").all()) await b.click().catch(() => {}); await k.warte(300); };
export const zimmer = {
  id: "gartenzimmer", bereich: "Gebäudeplanung", stufe: 1, seite: "gebaeude.html", neu: ["Gebäudeplanung: dein ganzes Haus in 2D und 3D"],
  titel: "Den ersten Raum bauen",
  ziel: "Du ziehst einen Raum auf, setzt Tür und Fenster ein, gehst in 3D darum herum und siehst, wie viele Steine du brauchst.",
  daten: [["Raum", "5,00 × 4,00 m"], ["Einbau", "1 Tür, 1 Fenster"]],
  schritte: [
    { t: "Beim Öffnen fragt das Programm: „Was möchtest du planen?“ Wähl [Leer anfangen].",
      tu: async (k) => { const b = await k.bild({ marken: ['[data-start="empty"]'], ausschnitt: [160, 60, 1120, 700] }); await k.klick('[data-start="empty"]'); await k.warte(600); return b; } },
    { t: "Wähl [Raum] und zieh mit gedrückter Maustaste ein Rechteck auf. Die Maße laufen mit. Bei **5,00 × 4,00 m** lässt du los, dann stehen vier Wände.",
      tu: async (k) => { await k.klick("#gb-room"); await k.zieh(await mm(k, 0, 0), await mm(k, 5000, 4000)); await k.warte(700); const n = await haus(k, "(h) => h.walls.length"); k.pruefe("vier Wände", n === 4, n); return k.bild({ marken: ["#gb-room"], ausschnitt: [0, 40, 1280, 800] }); } },
    { t: "Wähl [Tür] und tipp auf die untere Wand. Dann [Fenster] und auf die obere Wand. Beides sitzt gleich richtig in der Wand.",
      tu: async (k) => { const w = await haus(k, "(h) => { const y = h.walls.flatMap((w) => [w.a.y, w.b.y]), x = h.walls.flatMap((w) => [w.a.x, w.b.x]); return { x: (Math.min(...x) + Math.max(...x)) / 2, u: Math.min(...y), o: Math.max(...y) }; }"); await k.klick("#gb-door"); await k.tipp(await mm(k, w.x - 900, w.u)); await k.klick("#gb-window"); await k.tipp(await mm(k, w.x, w.o)); await k.taste("Escape"); await k.warte(500); const o = await haus(k, "(h) => h.openings.map((o) => o.kind).sort().join()"); k.pruefe("Tür und Fenster", o === "fenster,tuer", o); return k.bild({ marken: ["#gb-door", "#gb-window"], ausschnitt: [0, 40, 1280, 800] }); } },
    { t: "Tipp in der Leiste oben auf [Smart-Menü]. Schreib **Dach** und schau, was es dir anbietet. Mit dem Kreuz schließt du es wieder.",
      tu: async (k) => { await k.klick("#gb-smart"); await k.page.keyboard.type("Dach"); await k.warte(500); const b = await k.bild({ marken: ["#gb-smart"], ausschnitt: [0, 40, 1280, 800] }); await k.taste("Escape"); await zu(k); return b; } },
    { t: "Wechsel oben ins Register [Auswerten] und wähl [Mengen]. Hier stehen Steine, Putz und Boden, schon mit Verschnitt.",
      tu: async (k) => { await k.page.locator('[data-ribbon="calc"]').first().click(); await k.warte(300); await k.klick("#gb-quant"); await k.warte(600); const t = await k.page.locator("#gb-quant-win").innerText(); k.pruefe("Mengen", /Stück/.test(t)); const b = await k.bild({ marken: ["#gb-quant"], ausschnitt: [160, 40, 1280, 800] }); await zu(k); return b; } },
    { t: "Im Register [Ansicht] zeigt [3D] deinen Raum ganz groß. Zieh mit der Maus, um dich zu drehen.",
      tu: async (k) => { await k.page.locator('[data-ribbon="view"]').first().click(); await k.warte(300); await k.klick("#gb-v-3d"); await k.warte(1500); k.zielbild = await k.bild({ ausschnitt: [240, 180, 880, 560], form: 560 / 480 }); return k.bild({ marken: ["#gb-v-3d"], ausschnitt: [0, 40, 1280, 800] }); } },
  ],
  geschafft: ["Vier Wände mit Tür und Fenster, in 2D und 3D gleich.", "Bei den Mengen stehen die Steine in Stück."],
  weiter: "Tipp den Raum an und such dir einen anderen Boden aus. Oder fang mit „Einfamilienhaus“ an und lauf im Rundgang durch die Zimmer.",
};
const planMm = (k, x, y) => k.page.evaluate(([x, y]) => { const q = window.__plan.canvas.viewport.toScreen({ x, y }), r = document.querySelector("#pl-canvas-host svg").getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, [x, y]);
export const verbunden = {
  id: "haus-leitungsplan", bereich: "Gebäudeplanung", stufe: 2, seite: "gebaeude.html", braucht: "lochplatte", neu: ["Eigene 3D-Teile im Leitungsplan"],
  titel: "Vom Haus in den Leitungsplan",
  ziel: "Du nimmst ein fertiges Haus, planst im Leitungsplan darin weiter und setzt dort dein eigenes 3D-Teil ein. Zurück im Haus steht es an derselben Stelle.",
  daten: [["Haus", "Beispiel „Einfamilienhaus“"], ["Eigenes Teil", "deine Lochplatte aus der Übung im 3D-CAD (STEP)"]],
  schritte: [
    { t: "Wähl beim Öffnen [Einfamilienhaus]. Das Haus ist schon eingerichtet.",
      tu: async (k) => { const b = await k.bild({ marken: ['[data-start="haus"]'], ausschnitt: [160, 60, 1120, 700] }); await k.klick('[data-start="haus"]'); await k.warte(1500); return b; } },
    { t: "Wähl oben [Leitungsplan] und dann [In den Leitungsplan übernehmen].",
      tu: async (k) => { await k.klick("#gb-toplan"); await k.warte(500); const b = await k.bild({ marken: ["#gb-toplan", "#gb-link-win .primary"], ausschnitt: [160, 40, 1280, 800] }); await k.klick("#gb-link-win .primary"); await k.page.waitForURL(/planung/, { timeout: 30000 }); await k.page.waitForFunction(() => window.__plan?.editor.page.house, null, { timeout: 40000 }); await k.warte(1200); return b; } },
    { t: "Dein Haus liegt jetzt im Leitungsplan. Oben wechselst du das Geschoss. Tipp auf [Eigenes Teil], wähl [Aus einer Datei] und nimm deine Lochplatte.",
      tu: async (k) => { await k.klick("#pl-own-part"); await k.warte(500); const b = await k.bild({ marken: ["#pl-own-part", "#pl-house-bar"], ausschnitt: [0, 0, 1440, 860] }); await k.page.setInputFiles("#own-part-file", k.abgelegt("lochplatte.step")); await k.page.waitForFunction(() => !document.getElementById("pl-own-win"), null, { timeout: 60000 }); return b; } },
    { t: "Tipp ins Wohnzimmer. Das Teil steht in echter Größe im Plan. Mit [Fertig] ist es übernommen.",
      tu: async (k) => { await k.tipp(await planMm(k, 3500, 2500)); await k.warte(700); const n = await k.page.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.part).length); k.pruefe("eigenes Teil im Plan", n === 1, n); const b = await k.bild({ marken: [k.finde("Fertig")], ausschnitt: [160, 40, 1280, 800] }); await k.knopf("Fertig"); return b; } },
    { t: "Tipp auf [Klimaleitung] und [Punkt für Punkt]. Beginn im Wohnzimmer und setz den zweiten Punkt an die Wand. Mit **Dachgeschoss** geht die Leitung dort nach oben, und du zeichnest gleich weiter. Mit Enter ist sie fertig.",
      tu: async (k) => { await k.page.locator('[data-ptool="pipe"]').first().click(); await k.warte(400); await k.page.getByText("Punkt für Punkt").first().click(); await k.warte(400); await k.tipp(await planMm(k, 3000, 3600)); await k.tipp(await planMm(k, 5400, 3600)); const hoch = '#pl-float-floor [data-floor="up"]'; const b = await k.bild({ marken: [hoch], ausschnitt: [160, 40, 1280, 800] }); await k.klick(hoch); await k.warte(700); await k.tipp(await planMm(k, 5400, 5200)); await k.taste("Enter"); await k.warte(500); const n = await k.page.evaluate(() => window.__plan.editor.project.pages.filter((g) => g.elements.some((e) => e.type === "pipe" && e.floors)).length); k.pruefe("Leitung in zwei Geschossen", n === 2, n); return b; } },
    { t: "Mit [Gebäude] gehst du zurück. Das Teil steht auch hier, in 2D und in 3D.",
      tu: async (k) => { const b = await k.bild({ marken: [".pl-house-back"], ausschnitt: [160, 40, 1280, 800] }); await k.klick(".pl-house-back"); await k.page.waitForURL(/gebaeude/, { timeout: 30000 }); await k.page.waitForFunction(() => window.__gb?.S.h.items.some((i) => i.def.startsWith("part:")), null, { timeout: 40000 }); await k.warte(1500); k.zielbild = await k.bild({ ausschnitt: [240, 180, 880, 560], form: 560 / 480 }); return b; } },
  ],
  geschafft: ["Das Haus ist in beiden Bereichen dasselbe.", "Deine Lochplatte steht im Leitungsplan und im Gebäude.", "Eine Leitung läuft durch beide Geschosse."],
  weiter: "Leg im Leitungsplan einen Kabelkanal über die Leitung und geh zurück ins Gebäude. Dort liegt sie auch in 3D im Kanal.",
};
const wegklicken = (k) => k.page.evaluate(() => document.activeElement?.blur?.());
export const fertigung = {
  id: "fertigungsstrasse", bereich: "Gebäudeplanung", stufe: 2, seite: "gebaeude.html", neu: ["Hallen, Hochhäuser und ganze Fertigungsstraßen planen"],
  titel: "Schafft die Fertigung genug?",
  ziel: "Du öffnest eine fertige Halle mit Maschinen, verlangst mehr Teile am Tag und behebst den Engpass mit einem Klick.",
  daten: [["Halle", "Beispiel „Fertigungsstraße“"], ["Gebraucht am Tag", "erst 90, dann 150 Stück"]],
  schritte: [
    { t: "Wähl beim Öffnen [Fertigungsstraße]. Die Halle steht mit zehn Arbeitsplätzen da.",
      tu: async (k) => { const b = await k.bild({ marken: ['[data-start="fertigung"]'], ausschnitt: [160, 60, 1120, 740] }); await k.klick('[data-start="fertigung"]'); await k.warte(1800); return b; } },
    { t: "Wechsel oben ins Register [Einrichten] und wähl [Fertigungsstraße]. Oben steht, wie viele Teile am Tag fertig werden und welcher Platz am langsamsten ist.",
      tu: async (k) => { await k.page.locator('[data-ribbon="fit"]').first().click(); await k.warte(300); await k.klick("#gb-flow"); await k.warte(600); const t = await k.page.locator("#gb-flow-win").innerText(); k.pruefe("Zeiten passen", /Die Zeiten passen/.test(t) && /Lackierkabine/.test(t), t.slice(0, 120)); return k.bild({ marken: ["#gb-flow", "#gb-flow-win .gb-flow-head"], ausschnitt: [160, 40, 1280, 800] }); } },
    { t: "Trag bei **Gebraucht am Tag** 150 ein. Jetzt fehlen Teile, und die Lackierkabine ist zu langsam.",
      tu: async (k) => { await k.feld("#gb-demand", "150"); await wegklicken(k); await k.warte(700); const t = await k.page.locator("#gb-flow-win").innerText(); k.pruefe("zu langsam", /Es fehlen \d+ Stück/.test(t), t.slice(0, 120)); return k.bild({ marken: ["#gb-demand"], ausschnitt: [160, 40, 1280, 800] }); } },
    { t: "Tipp bei der Lackierkabine auf [Noch einen Platz dazu]. Die Zeiten passen wieder.",
      tu: async (k) => { const z = k.page.locator("#gb-flow-win .gb-fix").first(); await z.scrollIntoViewIfNeeded(); const b = await k.bild({ marken: [z], ausschnitt: [160, 40, 1280, 800] }); await z.click(); await k.warte(700); const t = await k.page.locator("#gb-flow-win").innerText(); k.pruefe("Zeiten passen wieder", /Die Zeiten passen/.test(t), t.slice(0, 120)); return b; } },
    { t: "Mit [In 3D laufen lassen] siehst du, wie die Teile von Maschine zu Maschine wandern.",
      tu: async (k) => { await k.page.locator("#gb-flow-3d").scrollIntoViewIfNeeded(); const b = await k.bild({ marken: ["#gb-flow-3d"], ausschnitt: [160, 40, 1280, 800] }); await k.klick("#gb-flow-3d"); await k.warte(2200); await zu(k); await k.warte(900); k.zielbild = await k.bild({ ausschnitt: [240, 180, 880, 560], form: 560 / 480 }); return b; } },
  ],
  geschafft: ["150 Stück am Tag sind möglich.", "Der Engpass ist weg, und du weißt, welcher Platz als Nächstes knapp wird."],
  weiter: "Tipp einen Platz an und trag deine eigenen Zeiten ein. Die Vorgaben sind Beispielwerte, miss sie an der echten Maschine.",
};
export const pruefen = {
  id: "haus-pruefen", bereich: "Gebäudeplanung", stufe: 1, seite: "gebaeude.html", neu: ["Bilder wie Fotos und fremde Pläne öffnen", "Geschoss mit einem Tipp löschen"],
  titel: "Haus prüfen und fotografieren",
  ziel: "Du lässt ein Haus prüfen, machst ein Bild wie ein Foto davon und speicherst den Plan für andere Programme.",
  daten: [["Haus", "Beispiel „Einfamilienhaus“"], ["Ergebnis", "1 Foto, 1 IFC-Datei"]],
  schritte: [
    { t: "Wähl beim Öffnen [Einfamilienhaus].",
      tu: async (k) => { const b = await k.bild({ marken: ['[data-start="haus"]'], ausschnitt: [160, 60, 1120, 740] }); await k.klick('[data-start="haus"]'); await k.warte(1500); return b; } },
    { t: "Wechsel oben ins Register [Auswerten] und wähl [Alles prüfen]. Die Liste sagt dir, was passt, was fehlt und wer es am Ende bestätigen muss.",
      tu: async (k) => { await k.page.locator('[data-ribbon="calc"]').first().click(); await k.warte(300); await k.klick("#gb-check"); await k.warte(900); k.pruefe("Liste", (await k.page.locator("#gb-check-win").innerText()).length > 200); const b = await k.bild({ marken: ["#gb-check"], ausschnitt: [160, 40, 1280, 800] }); await zu(k); return b; } },
    { t: "Wähl [Foto]. Such dir das Licht aus, zum Beispiel [Abendsonne], und bei **Blick** „Von außen“. Dann speicher das Bild.",
      tu: async (k) => { await k.klick("#gb-shot"); await k.page.waitForSelector("#gb-photo-save:not([disabled])", { timeout: 60000 }); const lang = { timeout: 60000 }; await k.finde("Abendsonne", "#gb-photo-win").click(lang); await k.page.locator("#gb-photo-win select").selectOption({ label: "Von außen" }, lang); await k.page.waitForFunction(() => Number(document.querySelector("#gb-photo-win canvas")?.dataset.k) >= 16, null, { timeout: 90000 }); const b = await k.bild({ marken: [k.finde("Abendsonne", "#gb-photo-win"), "#gb-photo-save"], ausschnitt: [160, 40, 1280, 800] }); const d = await k.laden(() => k.page.locator("#gb-photo-save").click(lang)); k.pruefe("Bilddatei", /\.(jpe?g|png)$/.test(d.name), d.name); k.zielbild = await k.bild({ ausschnitt: [380, 120, 700, 600], form: 560 / 480 }); await zu(k); return b; } },
    { t: "Wähl [IFC und DXF] und speicher die IFC-Datei. Damit arbeiten Architekten und Statiker weiter. Solche Dateien öffnest du genauso auch hier.",
      tu: async (k) => { await k.klick("#gb-ifc"); await k.warte(500); const s = k.page.locator(".gb-win:visible button").filter({ hasText: /IFC/ }).first(); const b = await k.bild({ marken: ["#gb-ifc", s], ausschnitt: [160, 40, 1280, 800] }); const d = await k.laden(() => s.click()); k.pruefe("IFC-Datei", /\.ifc$/.test(d.name), d.name); await zu(k); return b; } },
    { t: "Links in der Liste stehen die Geschosse. Der Pfeil nach oben setzt ein neues darauf, der Papierkorb daneben nimmt es wieder weg. Rückgängig geht immer.",
      tu: async (k) => { const n = () => k.page.locator(".gb-tr-storey").count(), vor = await n(); await k.klick("#gb-tree [title='Neues Geschoss darüber']"); await k.warte(700); k.pruefe("Geschoss dazu", (await n()) === vor + 1); const weg = ".gb-tr-storey.on [title$=' löschen']"; const b = await k.bild({ marken: ["#gb-tree [title='Neues Geschoss darüber']", weg], ausschnitt: [0, 100, 1000, 700] }); await k.klick(weg); await k.warte(500); k.pruefe("Geschoss gelöscht", (await n()) === vor); return b; } },
  ],
  geschafft: ["Du kennst die offenen Punkte von deinem Haus.", "Foto und IFC-Datei liegen in deinen Downloads."],
  weiter: "Die Prüfung ist eine Vorprüfung. Bauantrag, Statik und Energienachweis macht am Ende immer ein Fachbüro.",
};
export default [zimmer, verbunden, pruefen, fertigung];
