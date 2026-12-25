// Übungen im Bereich 3D-CAD
/** Handgriffe im 3D-CAD: Punkte in der Skizze (mm), Punkte am Teil (mm), warten bis gerechnet ist */
export function cad(k) {
  const p = k.page;
  const ruhe = async () => { for (let i = 0; i < 2; i++) { await p.evaluate(() => window.__app.ws3d.idle()); await k.warte(150); } };
  return {
    ruhe,
    start: async () => { await p.waitForFunction(() => window.__app?.ws3d?.isOpen); await p.waitForSelector("#w3-create"); await ruhe(); },
    sk: (u, v) => p.evaluate(([u, v]) => { const q = new DOMPoint(u, -v).matrixTransform(document.querySelector("#w3-skg").getScreenCTM()); return { x: q.x, y: q.y }; }, [u, v]),
    an: (x, y, z) => p.evaluate((q) => { const w = window.__app.ws3d, r = w.viewHost.querySelector("canvas").getBoundingClientRect(), s = w.viewer.toScreen(q); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y, z]),
    wert: async (sel, v) => { await p.fill(sel, v); await p.press(sel, "Enter"); await ruhe(); },
    vorschau: async () => { await k.warte(300); await p.waitForFunction(() => !window.__app.ws3d.trialBusy); await k.warte(150); },
    volumen: () => p.evaluate(() => window.__app.ws3d.last.props.volume / 1000),
    iso: async () => { await k.knopf("Iso"); await k.knopf("Einpassen"); await k.warte(500); },
  };
}
const nah = (a, b, t = 0.02) => Math.abs(a - b) <= t;
export const BAND3D = [0, 0, 1120, 700], TEIL = [240, 130, 880, 550];

/** Zielbild vom fertigen Teil, dann als STEP speichern */
async function speichern(k, name) {
  const c = cad(k);
  await k.taste("Escape"); await c.iso();
  k.zielbild = await k.bild({ ausschnitt: [400, 185, 560, 480], form: 560 / 480, warte: 900 });
  await k.klick("#btn-3d-export"); await k.warte(400);
  const b = await k.bild({ marken: ["#btn-3d-export", "#btn-3d-step, button:has-text('STEP exportieren')"], ausschnitt: [560, 40, 640, 400] });
  const d = await k.laden(() => k.finde("STEP exportieren (.step)").click());
  k.pruefe("STEP gespeichert", /\.step$/i.test(d.name), d.name); k.ablegen(name, d.pfad);
  return b;
}

const halter = {
  id: "halter", bereich: "3D-CAD", stufe: 1, seite: "zeichnen.html#3d",
  titel: "Halter mit Zapfen",
  ziel: "Aus zwei einfachen Skizzen wird ein richtiges 3D-Teil: eine Platte, darauf ein Zapfen, mittendurch eine Bohrung. Danach brichst du die Kanten.",
  daten: [["Platte", "120 × 80 × 15 mm"], ["Zapfen", "Ø 40 mm, 30 mm hoch"], ["Bohrung", "Ø 20 mm, ganz durch"], ["Fase am Zapfen", "2 mm"], ["Radius links", "10 mm"]],
  schritte: [
    { t: "Wähle [Rechteck ziehen]. Drück genau auf das rote Kreuz und zieh nach rechts oben. Trag in der orangen Leiste Breite **120** und Höhe **80** ein, jeweils mit Enter.",
      tu: async (k) => { const c = cad(k); await c.start(); await k.knopf("Rechteck ziehen"); await k.zieh(await c.sk(0, 0), await c.sk(110, 70)); await c.ruhe(); await c.wert("#w3-dim-w", "120"); await c.wert("#w3-dim-h", "80"); return k.bild({ marken: ["#w3-sk-rect", "#w3-dim-w", "#w3-dim-h"], ausschnitt: [240, 130, 850, 530] }); } },
    { t: "Im Fenster „Neues Teil – wie hoch?“ trägst du **15** ein. Die goldene Vorschau zeigt schon das Ergebnis. Tipp auf [3D-Teil erstellen].",
      tu: async (k) => { const c = cad(k); await k.page.fill("#w3-hp-height", "15"); await c.vorschau(); const b = await k.bild({ marken: ["#w3-hp-ok"], ausschnitt: TEIL, warte: 700 }); await k.klick("#w3-hp-ok"); await c.ruhe(); k.pruefe("Platte 144 cm³", nah(await c.volumen(), 144)); return b; } },
    { t: "Tipp die Oberseite der Platte an und wähle [Skizze erstellen]. Die Ansicht dreht sich von oben auf die Fläche.",
      tu: async (k) => { const c = cad(k); await k.warte(500); const o = await c.an(35, 25, 15); await k.tipp(o); await c.ruhe(); const b = await k.bild({ marken: [await c.an(35, 25, 15), "#w3-fp-sketch"], ausschnitt: TEIL }); await k.klick("#w3-fp-sketch"); await c.ruhe(); return b; } },
    { t: "Wähle [Kreis ziehen] und zieh in der Mitte einen Kreis auf. Trag oben ein: Ø **40**, Mitte waagrecht **60**, Mitte senkrecht **40**. Dann [Fertig].",
      tu: async (k) => { const c = cad(k); await k.knopf("Kreis ziehen"); await k.zieh(await c.sk(58, 38), await c.sk(76, 38)); await c.ruhe(); await c.wert("#w3-dim-d", "40"); await c.wert("#w3-dim-x", "60"); await c.wert("#w3-dim-y", "40"); const b = await k.bild({ marken: ["#w3-dim-d", "#w3-dim-x", "#w3-dim-y", "#w3-sk-done"], ausschnitt: TEIL }); await k.klick("#w3-sk-done"); await c.ruhe(); return b; } },
    { t: "Höhe **30**, [Aufsetzen] bleibt gewählt. Tipp auf [Übernehmen]: Der Zapfen steht auf der Platte.",
      tu: async (k) => { const c = cad(k); await k.page.fill("#w3-hp-height", "30"); await c.vorschau(); const b = await k.bild({ marken: ["#w3-hp-height", "#w3-hp-ok"], ausschnitt: TEIL, warte: 700 }); await k.klick("#w3-hp-ok"); await c.ruhe(); k.pruefe("mit Zapfen 181,7 cm³", nah(await c.volumen(), 181.7), await c.volumen()); return b; } },
    { t: "Tipp oben auf [Iso], dann siehst du das Teil wieder schräg. Tipp auf die Oberseite vom Zapfen und wähle [Bohrung].",
      tu: async (k) => { const c = cad(k); await c.iso(); await k.tipp(await c.an(60, 40, 45)); await c.ruhe(); await k.warte(400); const b = await k.bild({ marken: [k.finde("Iso"), await c.an(60, 40, 45), "#w3-fp-hole"], ausschnitt: [240, 60, 960, 600] }); await k.klick("#w3-fp-hole"); await c.ruhe(); return b; } },
    { t: "Ø **20** und Enter. Rechts im Bereich „Bohrung“ setzt du x auf **60** und y auf **40**, dann sitzt sie genau in der Mitte. Oben mit [Fertig] abschließen.",
      tu: async (k) => { const c = cad(k); await c.wert("#w3-dim-d", "20"); await c.wert("#w3-x", "60"); await c.wert("#w3-y", "40"); const b = await k.bild({ marken: ["#w3-dim-d", "#w3-x", "#w3-y", "#w3-pl-done"], ausschnitt: [240, 130, 1200, 700] }); await k.klick("#w3-pl-done"); await c.ruhe(); k.pruefe("mit Bohrung 167,56 cm³", nah(await c.volumen(), 167.56), await c.volumen()); return b; } },
    { t: "Wieder [Iso]. Tipp die obere runde Kante vom Zapfen an. Wähle [Fase], trag **2** ein und drück [OK].",
      tu: async (k) => { const c = cad(k); await c.iso(); const w = 200 * Math.PI / 180; await k.tipp(await c.an(60 + 20 * Math.cos(w), 40 + 20 * Math.sin(w), 45)); await c.ruhe(); await k.klick("#w3-pop-chamfer"); await k.page.keyboard.type("2"); await c.vorschau(); await k.warte(400); const b = await k.bild({ marken: [await c.an(60 + 20 * Math.cos(w), 40 + 20 * Math.sin(w), 45), "#w3-pop-chamfer", k.page.getByRole("button", { name: "OK", exact: true })], ausschnitt: TEIL }); await k.taste("Enter"); await c.ruhe(); k.pruefe("mit Fase 167,32 cm³", nah(await c.volumen(), 167.32), await c.volumen()); return b; } },
    { t: "Jetzt die senkrechte Kante ganz links an der Platte: antippen, [Radius] wählen, **10** eintragen, [OK].",
      tu: async (k) => { const c = cad(k); await c.iso(); const q = [0, 0, 7]; await k.tipp(await c.an(...q)); await c.ruhe(); await k.klick("#w3-pop-fillet"); await k.page.keyboard.type("10"); await c.vorschau(); await k.warte(400); const b = await k.bild({ marken: [await c.an(...q), "#w3-pop-fillet"], ausschnitt: TEIL }); await k.taste("Enter"); await c.ruhe(); k.pruefe("mit Radius 167,0 cm³", nah(await c.volumen(), 167.0), await c.volumen()); return b; } },
    { t: "Fertig! Tipp oben rechts auf [STEP / STL] und dann auf [STEP exportieren (.step)]. STEP können fast alle CAD-Programme öffnen.",
      tu: (k) => speichern(k, "halter.step") },
  ],
  geschafft: ["Unten links steht 120 × 80 × 45 mm und rund 167 cm³.", "Im Konstruktionsbaum links haben alle Schritte einen grünen Punkt."],
  weiter: "Tipp links im Baum auf „Skizze 1“ und ändere die Höhe von 30 auf 50. Bohrung und Fase wandern von selbst mit.",
};

const lochplatte = {
  id: "lochplatte", bereich: "3D-CAD", stufe: 2, seite: "zeichnen.html#3d",
  titel: "Lochplatte mit Muster",
  ziel: "Du setzt eine einzige Bohrung und lässt das Programm die anderen fünf machen. Die Platte speicherst du als STEP, denn in der nächsten Übung schraubst du zwei davon zusammen.",
  daten: [["Platte", "160 × 100 × 10 mm"], ["Bohrungen", "6 × Ø 9 mm"], ["Erste Bohrung", "20 mm vom Rand"], ["Abstand", "60 mm in beide Richtungen"]],
  schritte: [
    { t: "Neues 3D-Teil: [Rechteck ziehen] ab dem roten Kreuz, Breite **160**, Höhe **100**. Im Fenster Höhe des Teils **10**, dann [3D-Teil erstellen].",
      tu: async (k) => { const c = cad(k); await c.start(); await k.knopf("Rechteck ziehen"); await k.zieh(await c.sk(0, 0), await c.sk(110, 70)); await c.ruhe(); await c.wert("#w3-dim-w", "160"); await c.wert("#w3-dim-h", "100"); await k.page.fill("#w3-hp-height", "10"); await c.vorschau(); const b = await k.bild({ marken: ["#w3-hp-ok"], ausschnitt: TEIL, warte: 700 }); await k.klick("#w3-hp-ok"); await c.ruhe(); return b; } },
    { t: "Tipp die Oberseite nahe der vorderen Ecke an und wähle [Bohrung].",
      tu: async (k) => { const c = cad(k); await c.iso(); await k.tipp(await c.an(22, 22, 10)); await c.ruhe(); await k.warte(400); const b = await k.bild({ marken: [await c.an(22, 22, 10), "#w3-fp-hole"], ausschnitt: TEIL }); await k.klick("#w3-fp-hole"); await c.ruhe(); return b; } },
    { t: "Trag oben Ø **9**, Mitte waagrecht **20** und Mitte senkrecht **20** ein, jeweils mit Enter. Dann [Fertig].",
      tu: async (k) => { const c = cad(k); await c.wert("#w3-dim-d", "9"); await c.wert("#w3-dim-x", "20"); await c.wert("#w3-dim-y", "20"); const b = await k.bild({ marken: ["#w3-dim-d", "#w3-dim-x", "#w3-dim-y", "#w3-pl-done"], ausschnitt: TEIL }); await k.klick("#w3-pl-done"); await c.ruhe(); return b; } },
    { t: "Wähle oben [Muster]. Ein Fenster führt dich durch drei Schritte. Als Vorlage tippst du deine Bohrung an.",
      tu: async (k) => { const c = cad(k); await c.iso(); await k.klick("[data-add3d=pattern]"); await c.ruhe(); const b = await k.bild({ marken: ["[data-add3d=pattern]", k.page.locator("[id^=w3-pw-src-]").first()], ausschnitt: [240, 40, 880, 550] }); await k.page.locator("[id^=w3-pw-src-]").first().click(); await c.ruhe(); return b; } },
    { t: "Wähle [Rechteckig]. Trag ein: Anzahl in x **3**, Abstand x **60**, Anzahl in y **2**, Abstand y **60**. Goldene Kreise zeigen, wo die Bohrungen hinkommen. Dann [Muster erstellen].",
      tu: async (k) => { const c = cad(k); await k.klick("#w3-pw-rect"); await c.ruhe(); for (const [f, v] of [["nx", "3"], ["dx", "60"], ["ny", "2"], ["dy", "60"]]) await k.page.fill(`#w3-pw-${f}`, v); await k.warte(300); const b = await k.bild({ marken: ["#w3-pw-ok"], um: ["#w3-patwiz"], ausschnitt: [240, 60, 960, 600] }); await k.klick("#w3-pw-ok"); await c.ruhe(); k.pruefe("6 Bohrungen", nah(await c.volumen(), 160 - 6 * Math.PI * 4.5 ** 2 / 100, 0.02), await c.volumen()); return b; } },
    { t: "Tipp auf [STEP / STL], dann auf [STEP exportieren (.step)]. Merk dir, wo die Datei liegt. Du brauchst sie gleich in der Übung „Zwei Platten verschrauben“.",
      tu: (k) => speichern(k, "lochplatte.step") },
  ],
  geschafft: ["Die Platte hat sechs gleiche Bohrungen.", "Unten links steht 160 × 100 × 10 mm und rund 156 cm³."],
  weiter: "Stell das Muster auf 5 Stück mit Abstand 30: links im Baum „Muster“ antippen und rechts die Zahlen ändern.",
};
const rechnen = {
  id: "fem", bereich: "3D-CAD", stufe: 2, seite: "zeichnen.html#3d", neu: ["FEM-Analyse: Hält dein Teil?"],
  titel: "Hält die Konsole?",
  ziel: "Eine Stahlplatte ragt aus der Wand und trägt rund 100 kg. Du lässt ausrechnen, wie weit sie sich biegt und wie sicher sie hält.",
  daten: [["Platte", "200 × 40 × 12 mm"], ["Werkstoff", "Baustahl S235JR"], ["Fest an der Wand", "schmale Seite rechts"], ["Last von oben", "1000 N (rund 100 kg)"]],
  schritte: [
    { t: "Neues 3D-Teil: [Rechteck ziehen] ab dem roten Kreuz, Breite **200**, Höhe **40**. Im Fenster Höhe des Teils **12**, dann [3D-Teil erstellen].",
      tu: async (k) => { const c = cad(k); await c.start(); await k.knopf("Rechteck ziehen"); await k.zieh(await c.sk(0, 0), await c.sk(110, 40)); await c.ruhe(); await c.wert("#w3-dim-w", "200"); await c.wert("#w3-dim-h", "40"); await k.page.fill("#w3-hp-height", "12"); await c.vorschau(); const b = await k.bild({ marken: ["#w3-hp-ok"], ausschnitt: TEIL, warte: 700 }); await k.klick("#w3-hp-ok"); await c.ruhe(); return b; } },
    { t: "Tipp oben auf [Iso] und wechsle dann in den Reiter [FEM-Analyse].",
      tu: async (k) => { const c = cad(k); await c.iso(); const b = await k.bild({ marken: ["#tab-fem"], ausschnitt: [0, 0, 880, 550] }); await k.klick("#tab-fem"); await k.page.waitForFunction(() => window.__app.ws3d.fem.zustand.bereit); return b; } },
    { t: "Tipp auf [Werkstoff], wähle **Baustahl S235JR** und dann [Übernehmen].",
      tu: async (k) => { await k.klick("#btn-fem-werkstoff"); await k.page.selectOption("#fem-mat", "Baustahl S235JR"); await k.warte(300); const b = await k.bild({ marken: ["#btn-fem-werkstoff", "#fem-mat", "#fem-win-ok"], ausschnitt: [0, 40, 960, 600] }); await k.klick("#fem-win-ok"); return b; } },
    { t: "Tipp die schmale Seite rechts an und wähle [Feste Einspannung]. Dort hängt die Platte an der Wand. Dann [Übernehmen].",
      tu: async (k) => { const c = cad(k), q = [200, 20, 6]; await k.tipp(await c.an(...q)); await k.warte(300); const b = await k.bild({ marken: [await c.an(...q), "[data-fem-wahl=fem-fest]"], ausschnitt: TEIL }); await k.klick("[data-fem-wahl=fem-fest]"); await k.warte(200); await k.klick("#fem-win-ok"); return b; } },
    { t: "Tipp die Oberseite an und wähle [Kraft]. Trag **1000** ein. Die Pfeile am Teil zeigen, wohin die Kraft drückt. Dann [Übernehmen].",
      tu: async (k) => { const c = cad(k); await k.tipp(await c.an(100, 20, 12)); await k.warte(300); await k.klick("[data-fem-wahl=fem-kraft]"); await k.page.fill("#fem-wert", "1000"); await k.warte(400); const b = await k.bild({ marken: [await c.an(100, 20, 12), "#fem-wert", "#fem-win-ok"], ausschnitt: TEIL }); await k.klick("#fem-win-ok"); return b; } },
    { t: "Tipp auf [Rechnen]. Nach ein paar Sekunden siehst du das Ergebnis am Teil: Rot heißt viel Spannung, Blau wenig. In der Karte steht, ob es hält.",
      tu: async (k) => { await k.klick("#btn-fem-rechnen"); await k.page.waitForFunction(() => { const z = window.__app.ws3d.fem.zustand; return !z.rechnet && z.ergebnis && !z.ergebnis.vorlaeufig; }, null, { timeout: 180000 }); await k.warte(500); const u = await k.page.evaluate(() => window.__app.ws3d.fem.zustand.ergebnis.umax); k.pruefe("Durchbiegung rund 0,83 mm", nah(u, 0.827, 0.03), u); k.zielbild = await k.bild({ ausschnitt: TEIL }); return k.bild({ marken: ["#btn-fem-rechnen"], um: ["#fem-karte"], ausschnitt: [240, 40, 880, 550] }); } },
    { t: "Tipp auf [Bewegen]: Die Platte federt sichtbar auf und ab. Mit [Bericht (PDF)] speicherst du alles zum Weitergeben.",
      tu: async (k) => { await k.klick("#btn-fem-bewegen"); await k.warte(700); const b = await k.bild({ marken: ["#btn-fem-bewegen", "#btn-fem-bericht"], ausschnitt: [560, 40, 640, 400] }); await k.klick("#btn-fem-bewegen"); return b; } },
  ],
  geschafft: ["In der Karte steht „Hält rechnerisch“ und eine Sicherheit von rund 2.", "Unter „Verformung“ steht als größter Wert rund 0,83 mm."],
  weiter: "Mach die Platte im 3D-CAD 24 statt 12 mm hoch und rechne neu. Sie biegt sich dann nur noch rund ein Achtel so weit.",
};
export default [halter, lochplatte, rechnen];
export { halter, lochplatte };
