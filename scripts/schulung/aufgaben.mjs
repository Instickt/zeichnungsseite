/**
 * Schulungsunterlagen für die Kunden der Lieferanten. Die Schritte laufen in der echten Kundenansicht; {kurz} wird beim
 * Herunterladen zum Namen des Lieferanten. Knopf-Namen in [ ] müssen wirklich auf dem Bildschirm stehen, sonst bricht der Lauf ab.
 */
import { decke, heizung } from "../uebungen/aufgaben/planung.mjs";

const P = (k) => (x, y) => k.mm(x, y, "__plan");
const PLAN = [205, 60, 960, 600];
const liste = (k) => k.page.evaluate(() => [...document.querySelectorAll("#px-list li")].map((l) => l.textContent));

/** Von der ersten Leitung bis zur Bestellung; geraete = der Lieferant führt selbst Klimageräte */
const bestellen = (geraete) => ({
  id: geraete ? "bestellen-geraete" : "bestellen", bereich: "klima", geraete, wenn: { geraete },
  titel: "Vom ersten Strich bis zur Bestellung",
  ziel: "Du setzt zwei Klimageräte, verbindest sie mit einer Leitung und schickst die fertige Liste an {kurz}. Rechne beim ersten Mal mit zehn Minuten.",
  schritte: [
    { t: "Öffne den Link, den du von {kurz} bekommen hast. Tipp auf [Los geht’s].",
      tu: async (k) => { await k.page.waitForSelector("#px-hello[open]"); const b = await k.bild({ marken: ["#px-go"], um: ["#px-hello"], rand: 40 }); await k.klick("#px-go"); return b; } },
    { t: geraete ? "Tipp auf [Geräte] und dann auf das Außengerät, das du brauchst." : "Tipp auf [Geräte] und dann auf [Außengerät].",
      tu: async (k) => { await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick("#pl-devices"); await k.warte(700); const z = geraete ? ".px-model" : "#pl-dev-aussengeraet"; const b = await k.bild({ marken: ["#pl-devices", z], um: ["#pl-devlist"], ausschnitt: PLAN }); await k.klick(z); return b; } },
    { t: `Tipp im Plan auf die Stelle, an der es stehen soll. Sag zuerst, wie viele Innengeräte dran sollen. Wähle [Bodenkonsole] oder [Wandkonsole] und die passende Größe, dann [Fertig].`,
      tu: async (k) => { await k.tipp(await P(k)(6500, 6000)); await k.klick("#pl-mm-units-1"); if (!geraete) { await k.feld("#pl-mm-w", "800"); await k.feld("#pl-mm-d", "300"); } await k.klick("#pl-mm-floor"); await k.klick(".pl-mm-kinds button"); await k.warte(300); const b = await k.bild({ marken: ["#pl-mm-floor", ".pl-mm-kinds button", "#pl-mm-done"], um: ["#pl-mm"], rand: 30, warte: 500 }); await k.klick("#pl-mm-done"); return b; } },
    { t: geraete ? "Genauso das Wandgerät: wieder [Geräte], Gerät antippen, in den Plan setzen, [Fertig]." : "Genauso das [Wandgerät]: wieder [Geräte], in den Plan setzen, [Fertig].",
      tu: async (k) => { await k.klick("#pl-devices"); await k.merke(); await k.klick(geraete ? '.px-model[data-no^="61-"]' : "#pl-dev-wandgeraet"); await k.tipp(await P(k)(10500, 6000)); if (!geraete) { await k.feld("#pl-mm-w", "800"); await k.feld("#pl-mm-d", "220"); } const b = await k.bild({ marken: [await P(k)(10500, 6000), "#pl-mm-done"], um: ["#pl-mm"], rand: 30 }); await k.klick("#pl-mm-done"); return b; } },
    { t: "Wähle [Klimaleitung]. Tipp auf die Größe, die dein Gerät braucht, zum Beispiel **1/4\" + 3/8\"**, dann [Punkt für Punkt].",
      tu: async (k) => { await k.klick('[data-ptool="pipe"]'); await k.klick(`#kt-box [data-size='1/4" + 3/8"']`); await k.warte(400); const b = await k.bild({ marken: ['[data-ptool="pipe"]', `#kt-box [data-size='1/4" + 3/8"']`, "#kt-go"], ausschnitt: [205, 60, 700, 437] }); await k.klick("#kt-go"); return b; } },
    { t: "Tipp auf das Außengerät, dann auf das Wandgerät. Die Leitung rastet an beiden ein. Mit [Setzen] bist du fertig.",
      tu: async (k) => { const m = P(k); await k.tipp(await m(6500, 6000)); await k.tipp(await m(10500, 6000)); const b = await k.bild({ marken: [await m(6500, 6000), await m(10500, 6000), "#pl-float-set"], ausschnitt: [430, 330, 640, 300] }); await k.klick("#pl-float-set"); return b; } },
    { t: "Das Programm fragt, was mitläuft. Setz den Haken bei [Kondensatleitung läuft mit] und tipp auf [Übernehmen].",
      tu: async (k) => { await k.page.locator("#pl-mm-cond").check({ force: true }); const b = await k.bild({ marken: ["#pl-mm-cond", "#pl-mm-apply"], um: ["#pl-mm"], rand: 30 }); await k.klick("#pl-mm-apply"); await k.warte(500); if (await k.page.isVisible("#pl-mm-close")) await k.klick("#pl-mm-close"); await k.tipp({ x: 900, y: 240 }); return b; } },
    { t: "Unten links zählt die Bestellliste mit. Stimmt alles, tipp auf [Bestellen].",
      tu: async (k) => { const l = await liste(k); k.pruefe("Leitung und Kondensat in der Liste", l.some((t) => /Doppelleitung/.test(t)) && l.some((t) => /Kondensat/.test(t)), JSON.stringify(l)); k.zielbild = await k.bild({ ausschnitt: [205, 350, 780, 480], form: 1.6 }); return k.bild({ marken: ["#px-open-order"], um: ["#px-list"], rand: 24 }); } },
    { t: "Prüf die Mengen und trag ein, wohin geliefert wird. Mit [An {kurz} senden] geht die Liste als PDF an {kurz}.", breit: true,
      tu: async (k) => { await k.klick("#px-open-order"); await k.warte(400); k.pruefe("nichts offen", /Alles zugeordnet/.test(await k.page.textContent("#px-order .px-foot"))); return k.bild({ marken: ["#px-order .px-qty input", "#px-send"], um: ["#px-order"], rand: 10, form: 1.2 }); } },
  ],
  geschafft: ["In der Bestellliste steht hinter jeder Zeile eine Menge.", "Die Bestellung liegt als PDF in deiner E-Mail an {kurz}."],
  weiter: "Am PC wird das PDF gespeichert und eine E-Mail vorbereitet. Das PDF hängst du dort noch an. Am Handy ist es schon dabei.",
});

const suche = {
  id: "suche", bereich: "klima", geraete: true, wenn: {},
  titel: "Einen Artikel dazubestellen",
  ziel: "Nicht alles steht im Plan. Kleinteile und Zubehör suchst du dir direkt aus dem Angebot von {kurz}.",
  schritte: [
    { t: "Tipp unten links auf [Artikel suchen].",
      tu: async (k) => { await k.page.waitForSelector("#px-hello[open]"); await k.klick("#px-go"); return k.bild({ marken: ["#px-open-find"], um: ["#px-list"], rand: 24 }); } },
    { t: "Such nach Name, Größe oder Nummer. Mit [Dazubestellen] kommt der Artikel in deine Liste.",
      tu: async (k) => { await k.klick("#px-open-find"); await k.warte(300); await k.page.locator("#px-find input").first().fill("Pumpe"); await k.warte(400); return k.bild({ marken: ["#px-find input", "#px-find .px-add"], ausschnitt: [230, 10, 980, 612] }); } },
  ],
  geschafft: ["Der Artikel steht in der Bestellliste."], weiter: "In der Bestellung selbst findest du die Suche unter „+ Artikel dazu“.",
};

const preise = {
  id: "preise", bereich: "klima", geraete: true, preise: true, wenn: { feature: "preise" },
  titel: "Sehen, was es kostet",
  ziel: "Du siehst schon beim Zeichnen, was deine Bestellung bei {kurz} kostet.",
  schritte: [
    { t: "Tipp unten links auf [Artikel suchen] und nimm mit [Dazubestellen] einen Artikel in die Liste. Sein Preis steht gleich dabei.",
      tu: async (k) => { await k.page.waitForSelector("#px-hello[open]"); await k.klick("#px-go"); await k.klick("#px-open-find"); await k.page.locator("#px-find input").first().fill("Konsole"); await k.warte(400); return k.bild({ marken: ["#px-find .px-price", "#px-find .px-add"], ausschnitt: [230, 10, 980, 612] }); } },
    { t: "Tipp auf [Bestellen]. Unter der Liste steht die Summe, netto und mit Mehrwertsteuer. Änderst du die Menge, rechnet sie neu.", breit: true,
      tu: async (k) => { await k.klick("#px-find .px-add"); await k.klick("#px-find-close"); await k.klick("#px-open-order"); await k.warte(400); k.pruefe("Summe steht da", /Summe netto\s*[\d.,]+\s*€/.test(await k.page.textContent("#px-order .px-total"))); return k.bild({ marken: ["#px-order .px-qty input", "#px-order .px-total .net dd"], um: ["#px-order"], rand: 10, form: 1.2 }); } },
  ],
  geschafft: ["Unter der Bestellung steht eine Summe."], weiter: "Steht bei einem Artikel „Preis auf Anfrage“, fehlt er in der Summe. Den Preis nennt dir {kurz}.",
};

const ohneHello = (s) => ({ ...s, tu: async (k) => { await k.page.waitForSelector("#px-hello[open]"); await k.klick("#px-go"); return s.tu(k); } });
const in3d = { ...decke, bereich: "klima", geraete: false, wenn: { feature: "d3" }, weiter: "Tipp in der 3D-Ansicht auf [Umgebung einblenden]. Dann siehst du das Gerät draußen vor dem Haus.",
  schritte: decke.schritte.map((s, i) => (i ? s : ohneHello({ ...s, t: "Tipp auf [Gebäudeelemente], zieh eine Wand auf und gib ihr **2,8** m Höhe. Links davon setzt du das [Außengerät], 800 × 300 mm." }))) };
const warm = { ...heizung, bereich: "heizung", geraete: false, wenn: {}, weiter: "Stell den Vorlauf auf 35 °C. Reicht der Heizkörper noch? Probier dann [3. Fußbodenheizung] aus.", schritte: heizung.schritte.map((s, i) => (i ? s : ohneHello(s))) };

export const BEREICHE = [
  { id: "klima", titel: "Klimaleitung planen und bestellen", sub: "In wenigen Schritten vom leeren Plan bis zur fertigen Bestellung.", lektionen: [bestellen(true), bestellen(false), in3d, suche, preise] },
  { id: "heizung", titel: "Heizung planen", sub: "Vom Haus über die Heizlast bis zum passenden Heizkörper.", lektionen: [warm] },
];
