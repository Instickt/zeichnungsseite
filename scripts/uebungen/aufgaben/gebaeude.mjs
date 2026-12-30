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
    { t: "Mit [Gebäude] gehst du zurück. Das Teil steht auch hier, in 2D und in 3D.",
      tu: async (k) => { const b = await k.bild({ marken: [".pl-house-back"], ausschnitt: [160, 40, 1280, 800] }); await k.klick(".pl-house-back"); await k.page.waitForURL(/gebaeude/, { timeout: 30000 }); await k.page.waitForFunction(() => window.__gb?.S.h.items.some((i) => i.def.startsWith("part:")), null, { timeout: 40000 }); await k.warte(1500); k.zielbild = await k.bild({ ausschnitt: [240, 180, 880, 560], form: 560 / 480 }); return b; } },
  ],
  geschafft: ["Das Haus ist in beiden Bereichen dasselbe.", "Deine Lochplatte steht im Leitungsplan und im Gebäude."],
  weiter: "Zeichne im Leitungsplan eine Klimaleitung und geh zurück ins Gebäude. Sie läuft dort in 3D an der Wand entlang.",
};
export default [zimmer, verbunden];
