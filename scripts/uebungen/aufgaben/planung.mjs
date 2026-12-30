// Übungen im Bereich Leitungsplanung (Klima und Heizung)
import { fileURLToPath } from "node:url";
const P = (k) => (x, y) => k.mm(x, y, "__plan");
const PLAN = [205, 100, 960, 600];
const elemente = (k) => k.page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project.pages[0].elements)));
const stueckliste = (k) => k.page.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).map((r) => ({ text: r.text, spec: r.spec, menge: r.qty })));
const geraet = async (k, art, wo, b, t) => { await k.klick("#pl-devices"); await k.klick(`#pl-dev-${art}`); await k.tipp(wo); await k.feld("#pl-mm-w", b); await k.feld("#pl-mm-d", t); };

const klima = {
  id: "klima", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Klimaanlage fürs Büro", neu: ["Klimaleitung zeichnen, KlimaSET bestellen", "Dein Plan füllt den Warenkorb", "Warenkorb fragt nach Konsole und Pumpe", "Projektrabatt steht schon im Plan", "Leitungscheck: Passt die Leitung zum Gerät?", "Gewerbepreise schon beim Zeichnen", "Bohrplan: Maße für jedes Loch in der Wand"],
  ziel: "Außengerät draußen, Wandgerät drinnen, eine Leitung durch die Wand. Das Programm misst die Länge mit und schreibt dir die Stückliste.",
  daten: [["Wand", "25 cm dick, 2,80 m hoch"], ["Außengerät", "800 × 300 mm"], ["Wandgerät", "800 × 220 mm"], ["Klimaleitung", "1/4\" + 3/8\""], ["Abstand der Geräte", "4 m"], ["Datenblatt (ausgedacht)", "15 m Länge, 5 m Höhe, vorgefüllt bis 7 m, danach 20 g je m"]],
  schritte: [
    { t: "Oben muss [Klima] gewählt sein. Tipp auf [Gebäudeelemente]: [Wand] und [Rechteck] sind schon an. Zieh in der Mitte eine senkrechte Wand auf, etwa 25 cm breit und 4 m lang.",
      tu: async (k) => { const m = P(k); await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick("#pl-building"); const b = await k.bild({ marken: ["#pl-building", "#pl-bld-wall", "#pl-bld-rect"], ausschnitt: [205, 40, 960, 600] }); await k.zieh(await m(8000, 4000), await m(8250, 8000)); return b; } },
    { t: "Höhe der Wand: **2,8** eintragen, dann [OK (Enter)].",
      tu: async (k) => { await k.feld("#pl-bld-height", "2,8", false); const b = await k.bild({ marken: ["#pl-bld-ok"], um: ["#pl-bld-pop"], ausschnitt: PLAN }); await k.klick("#pl-bld-ok"); k.pruefe("Wand 2,80 m", (await elemente(k))[0]?.height === 2800); return b; } },
    { t: "Tipp auf [Geräte] und wähle das [Außengerät].",
      tu: async (k) => { await k.klick("#pl-devices"); await k.warte(700); const b = await k.bild({ marken: ["#pl-devices", "#pl-dev-aussengeraet"], um: ["#pl-devlist"], ausschnitt: [205, 40, 960, 600] }); await k.klick("#pl-dev-aussengeraet"); return b; } },
    { t: "Setz es links von der Wand in den Plan. Im Fenster: **1** Innengerät, Breite **800**, Tiefe **300**, [Wandkonsole], dann [Fertig].",
      tu: async (k) => { const m = P(k); await k.tipp(await m(6500, 6000)); await k.klick("#pl-mm-units-1"); await k.feld("#pl-mm-w", "800"); await k.feld("#pl-mm-d", "300"); await k.klick("#pl-mm-wall"); const b = await k.bild({ marken: ["#pl-mm-units-1", "#pl-mm-w", "#pl-mm-d", "#pl-mm-wall", "#pl-mm-done"], ausschnitt: [330, 230, 700, 437] }); await k.klick("#pl-mm-done"); return b; } },
    { t: "Genauso das [Wandgerät]: wieder [Geräte], dann rechts von der Wand setzen, 4 m vom Außengerät entfernt. Breite **800**, Tiefe **220**, [Fertig].",
      tu: async (k) => { await geraet(k, "wandgeraet", await P(k)(10500, 6000), "800", "220"); const b = await k.bild({ marken: ["#pl-mm-w", "#pl-mm-d", "#pl-mm-done"], ausschnitt: PLAN }); await k.klick("#pl-mm-done"); return b; } },
    { t: "Wähle [Klimaleitung]. [Doppelleitung] und Größe **1/4\" + 3/8\"** antippen, dann [Punkt für Punkt].",
      tu: async (k) => { await k.klick('[data-ptool="pipe"]'); await k.klick(`#kt-box [data-size='1/4" + 3/8"']`); await k.warte(400); const b = await k.bild({ marken: ['[data-ptool="pipe"]', "#kt-box [data-way=doppel]", `#kt-box [data-size='1/4" + 3/8"']`, "#kt-go"], ausschnitt: [205, 60, 700, 437] }); await k.klick("#kt-go"); return b; } },
    { t: "Tipp erst auf das Außengerät, dann auf das Wandgerät. Die Leitung rastet an beiden ein, du siehst „Anschluss an WG 1“. Mit [Setzen] abschließen.",
      tu: async (k) => { const m = P(k); await k.tipp(await m(6500, 6000)); await k.tipp(await m(10500, 6000)); const b = await k.bild({ marken: [await m(6500, 6000), await m(10500, 6000), "#pl-float-set"], ausschnitt: [330, 230, 800, 500] }); await k.klick("#pl-float-set"); return b; } },
    { t: "Das Programm fragt: „Was läuft mit?“ Setz Haken bei [Kondensatleitung läuft mit] und [Strom- und Kommunikationsleitung läuft mit], dann [Übernehmen].",
      tu: async (k) => { await k.page.locator("#pl-mm-cond").check({ force: true }); await k.page.locator("#pl-mm-elec").check({ force: true }); const b = await k.bild({ marken: ["#pl-mm-cond", "#pl-mm-elec", "#pl-mm-apply"], ausschnitt: [500, 330, 660, 412] }); await k.klick("#pl-mm-apply"); await k.warte(400); if (await k.page.isVisible("#pl-mm-close")) await k.klick("#pl-mm-close"); return b; } },
    { t: "Tipp auf [Leitungsnetz] und dort auf [Durchbruch]. Die Stelle, an der die Leitung durch die Wand geht, ist rot markiert.",
      tu: async (k) => { await k.tipp({ x: 900, y: 700 }); k.zielbild = await k.bild({ ausschnitt: [405, 200, 420, 360], form: 560 / 480 }); await k.klick("#pl-net"); await k.klick("#pl-net-tab-durch");  return k.bild({ marken: ["#pl-net", "#pl-net-tab-durch"], ausschnitt: [205, 60, 960, 600] }); } },
    { t: "Tipp auf [Bohrplan]. Du siehst die Wand von vorne mit den Abständen zu beiden Enden. Trag als Bohrer **65** ein und wechsle auf [Seite B]: Dort sind links und rechts vertauscht.", tipp: "Die Höhe steht hier auf „offen“, weil bei der Leitung noch keine eingetragen ist.",
      tu: async (k) => { if (await k.page.isVisible("#pl-net-close")) await k.klick("#pl-net-close"); await k.klick("#pl-drill-open"); await k.page.waitForSelector("#pl-drill[open]"); await k.page.fill("#pl-drill-bit-1", "65"); await k.page.press("#pl-drill-bit-1", "Tab"); await k.warte(300); const links = () => k.page.textContent("#pl-drill .pl-drill-nums li b"), rechts = () => k.page.locator("#pl-drill .pl-drill-nums li b").nth(1).textContent(); const l = await links(), r = await rechts(); k.pruefe("ein Durchbruch", (await k.page.locator("#pl-drill .pl-drill-card").count()) === 1); const b = await k.bild({ marken: ["#pl-drill-bit-1", '#pl-drill [data-side="1"]'], um: ["#pl-drill"] }); await k.klick('#pl-drill [data-side="1"]'); k.pruefe("links und rechts vertauscht", (await links()) === r && (await rechts()) === l, `${l} ${r}`); await k.klick("#pl-drill-close"); return b; } },
    { t: "Tipp auf [Leitungscheck] und trag unsere Übungswerte ein: Länge **15**, Höhenunterschied **5**, vorgefüllt bis **7**, nachfüllen **20** g. Darunter: Höhe der Geräte **1**, senkrechte Stücke **2**. Oben steht: Es passt.", tipp: "Am eigenen Gerät nimmst du die Werte aus dessen Datenblatt.",
      tu: async (k) => { if (await k.page.isVisible("#pl-net-close")) await k.klick("#pl-net-close"); await k.klick("#kl-open-btn"); for (const [f, w] of [["each", "15"], ["maxrise", "5"], ["pre", "7"], ["gram", "20"], ["rise", "1"], ["extra", "2"]]) await k.feld(`#kl-${f}`, w); const s = await k.page.textContent("#kl-say"); k.pruefe("Leitung passt, nichts nachfüllen", /passen zum Datenblatt.*Nachfüllen musst du nichts/.test(s), s); const b = await k.bild({ marken: ["#kl-each", "#kl-maxrise", "#kl-pre", "#kl-gram", "#kl-rise", "#kl-extra"], um: ["#kl-dlg"] }); await k.klick("#kl-close"); return b; } },
    { t: "Zum Schluss [Stückliste]. Dort stehen die Doppelleitung mit der Länge, beide Geräte und die Konsole. Mit [Als CSV speichern (Excel)] nimmst du sie mit.",
      tu: async (k) => { if (await k.page.isVisible("#pl-net-close")) await k.klick("#pl-net-close"); await k.klick("#pl-bom-open"); await k.warte(500); const l = await stueckliste(k), d = l.find((r) => /^Doppelleitung/.test(r.text)); k.pruefe("Doppelleitung 4,2 m", d && Math.abs(d.menge - 4.2) < 0.25, JSON.stringify(l)); k.pruefe("Kondensat und Strom dabei", l.some((r) => /Kondensat/.test(r.text)) && l.some((r) => /Strom|Elektro|Steuer/i.test(r.text)), JSON.stringify(l)); return k.bild({ marken: [k.finde("Als CSV speichern (Excel)")], ausschnitt: [0, 0, 1440, 860], warte: 600 }); } },
  ],
  geschafft: ["In der Stückliste stehen rund 4 m Doppelleitung, dazu Kondensat und Strom.", "Unter „Leitungsnetz“ gibt es 0 offene Enden."],
  weiter: "Tipp auf [Warenkorb]: Das Programm fragt kurz nach Konsole und Kondenswasser und sucht dir die passenden Artikel aus dem Shop heraus. Bist du auf shop-bkb.de als Gewerbekunde angemeldet, stehen dort schon deine Preise. Bestellt wird dabei nichts.",
};

const decke = {
  id: "decke", bereich: "Leitungsplanung", stufe: 2, seite: "planung.html",
  titel: "Leitung unter der Decke, in 3D", neu: ["Leitung rastet an der Wand ein"],
  ziel: "Die Leitung geht draußen los, steigt nach oben und läuft unter der Decke zum Wandgerät. In der 3D-Ansicht siehst du sie von allen Seiten.",
  daten: [["Ebene 1", "Boden, ±0,00 m"], ["Ebene 2", "unter der Decke, 2,50 m"], ["Wand", "2,80 m hoch"], ["Klimaleitung", "1/4\" + 3/8\""]],
  schritte: [
    { t: "Zeichne wie in „Klimaanlage fürs Büro“ eine Wand mit **2,8** m Höhe und setz links davon das [Außengerät], 800 × 300 mm.",
      tu: async (k) => { const m = P(k); await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick("#pl-building"); await k.zieh(await m(8000, 4000), await m(8250, 8000)); await k.feld("#pl-bld-height", "2,8"); await k.klick("#pl-devices"); await k.merke(); await k.klick("#pl-dev-aussengeraet"); await k.tipp(await m(6500, 6000)); await k.feld("#pl-mm-w", "800"); await k.feld("#pl-mm-d", "300"); await k.klick("#pl-mm-done"); return k.bild({ marken: [], ausschnitt: [230, 60, 800, 500] }); } },
    { t: "Wähle [Klimaleitung], **1/4\" + 3/8\"**, [Punkt für Punkt]. Tipp auf das Außengerät und dann auf eine Stelle kurz vor der Wand. Dort [Setzen], im nächsten Fenster [Nur die Doppelleitung].",
      tu: async (k) => { const m = P(k); await k.klick('[data-ptool="pipe"]'); await k.klick(`#kt-box [data-size='1/4" + 3/8"']`); await k.merke(); await k.klick("#kt-go"); await k.tipp(await m(6500, 6000)); await k.tipp(await m(7500, 6000)); const b = await k.bild({ marken: [await m(6500, 6000), await m(7500, 6000), "#pl-float-set"], ausschnitt: [330, 230, 640, 400] }); await k.klick("#pl-float-set"); await k.merke(); await k.klick("#pl-mm-none"); return b; } },
    { t: "Tipp oben rechts am Plan auf [Ebene hinzufügen]. Höhe über Fußboden **2,5**, Name **Decke**, dann [Ebene anlegen].",
      tu: async (k) => { await k.klick("#pl-level-add"); await k.page.fill("#pl-level-new-height", "2,5"); await k.page.fill("#pl-level-new-name", "Decke"); await k.warte(1500); const b = await k.bild({ marken: ["#pl-level-new-height", "#pl-level-new-name", "#pl-level-new-ok"], um: ["#pl-level-dlg"] }); await k.klick("#pl-level-new-ok"); k.pruefe("zwei Ebenen", (await k.page.evaluate(() => window.__plan.editor.page.levels?.length)) === 2); return b; } },
    { t: "Du bist jetzt oben auf der neuen Ebene. Setz hier das [Wandgerät] rechts von der Wand, 800 × 220 mm.",
      tu: async (k) => { const m = P(k); await k.klick("#pl-devices"); await k.merke(); await k.klick("#pl-dev-wandgeraet"); await k.tipp(await m(10500, 6000)); await k.feld("#pl-mm-w", "800"); await k.feld("#pl-mm-d", "220"); await k.klick("#pl-mm-done"); return k.bild({ ausschnitt: [330, 100, 830, 519] }); } },
    { t: "Das freie Ende der Leitung von unten leuchtet. Zeichne von dort weiter: [Klimaleitung], das leuchtende Ende antippen, dann das Wandgerät, [Setzen]. Das senkrechte Stück kommt von selbst dazu.",
      tu: async (k) => { const m = P(k); await k.klick('[data-ptool="pipe"]'); await k.klick("#kt-go"); await k.tipp(await m(7500, 6000)); await k.tipp(await m(10500, 6000)); const b = await k.bild({ marken: ['[data-ptool="pipe"]', await m(7500, 6000), await m(10500, 6000), "#pl-float-set"], ausschnitt: [330, 60, 800, 500] }); await k.klick("#pl-float-set"); if (await k.page.isVisible("#pl-mm-none")) await k.klick("#pl-mm-none"); const l = await stueckliste(k), d = l.find((r) => /^Doppelleitung/.test(r.text)); k.pruefe("rund 6,5 m mit Steigstück", d && Math.abs(d.menge - 6.5) < 0.35, JSON.stringify(l)); return b; } },
    { t: "Tipp auf [Hinweis] und dann auf die Wand, dort, wo die Leitung hindurchgeht. Rechts den Text eintragen: **Kernbohrung**. Den Hinweis siehst du gleich auch in 3D.",
      tu: async (k) => { const m = P(k); await k.klick('[data-ptool="note"]'); await k.tipp(await m(8125, 6000)); await k.warte(300); await k.page.fill("#el-note-text", "Kernbohrung"); await k.page.locator("#el-note-text").blur(); await k.warte(300); k.pruefe("Hinweis steht im Plan", (await elemente(k)).some((e) => e.type === "note" && e.text === "Kernbohrung")); return k.bild({ marken: ['[data-ptool="note"]', await m(8125, 6000)], ausschnitt: [330, 60, 800, 500] }); } },
    { t: "[3D-Ansicht] leuchtet jetzt golden. Tipp darauf. Mit gedrückter Maustaste drehst du, mit dem Mausrad gehst du näher heran. Rot siehst du, wo die Leitung durch die Wand geht.",
      tu: async (k) => { const b1 = [k.finde("3D-Ansicht")]; void b1; await k.klick("#pl-3d-open"); await k.warte(2500); k.pruefe("Hinweis in 3D", await k.page.evaluate(() => window.__plan.view3d.info().notes.some((n) => n.visible))); k.zielbild = await k.bild({ ausschnitt: [440, 200, 560, 480], form: 560 / 480 }); return k.bild({ ausschnitt: [260, 130, 1000, 625] }); } },
  ],
  geschafft: ["In der Stückliste hat die Doppelleitung rund 6,5 m: 4 m waagrecht und 2,5 m nach oben.", "In 3D sitzt das Wandgerät oben an der Wand."],
  weiter: "Tipp in der 3D-Ansicht auf [Umgebung einblenden]. Mit [Für Kunden teilen] kann dein Kunde das Haus selbst drehen.",
};

const angebot = {
  id: "angebot", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Eigene Preise anlegen und ein Angebot schreiben", neu: ["Eigene Artikel und Stundensätze", "Windows-Programm: mit deinem Konto anmelden", "Bausätze: alles auf einmal ins Angebot"],
  ziel: "Du legst einmal fest, was bei dir eine Stunde und eine Inbetriebnahme kosten. Danach steht beides in jedem Angebot mit einem Tipp drin.",
  daten: [["Montage Geselle", "58 € je Stunde"], ["Inbetriebnahme", "150 € pauschal"], ["Notdienst", "110 € je Stunde"]],
  schritte: [
    { t: "Tipp auf [Angebot / Rechnung], dann auf [+ Angebot] und auf [Positionen]. Unter „Eigene Artikel und Stundensätze“ stehen schon Vorschläge, aber noch ohne Preis.",
      tu: async (k) => { await k.klick("#pl-sales-open"); await k.klick("#sl-new-angebot"); await k.klick("#sl-tab-positionen"); await k.warte(300); return k.bild({ marken: ["#sl-new-angebot", "#sl-tab-positionen", "#op-bar"], um: ["#op-bar"] }); } },
    { t: "Tipp auf [Inbetriebnahme] und trag **150** ein. Mit [Speichern] ist das dein fester Preis, und die Position steht im Angebot.", tipp: "Mit [Nur dieses Mal] gilt der Betrag nur für dieses Angebot.",
      tu: async (k) => { await k.page.locator(".op-chip", { hasText: "Inbetriebnahme" }).click(); await k.page.fill("#op-price", "150"); const b = await k.bild({ marken: ["#op-price", "#op-save"], um: ["#op-dialog"] }); await k.klick("#op-save"); k.pruefe("Inbetriebnahme steht im Angebot", (await k.page.inputValue("#sl-pos-title-0")) === "Inbetriebnahme"); return b; } },
    { t: "Tipp auf [Anlegen und ändern]. Trag bei „Montage Geselle“ **58** ein. Mit [+ Stundensatz] legst du einen eigenen an: Name **Notdienst**, Preis **110**. Dann [Speichern].",
      tu: async (k) => { await k.klick("#op-open"); const rows = k.page.locator('.op-row[data-sort="stunden"]'); await rows.nth(1).locator(".op-price").fill("58"); await k.klick("#op-add-stunden"); await rows.last().locator(".op-name").fill("Notdienst"); await rows.last().locator(".op-price").fill("110"); const b = await k.bild({ marken: ["#op-add-stunden"], um: ["#op-dialog"] }); await k.klick("#op-save"); k.pruefe("Notdienst gespeichert", /110,00/.test(await k.page.locator(".op-chip", { hasText: "Notdienst" }).textContent())); return b; } },
    { t: "Tipp auf [Montage Geselle] und trag bei der neuen Position die Menge **4** ein. Rechts siehst du die Summe.",
      tu: async (k) => { await k.page.locator(".op-chip", { hasText: "Montage Geselle" }).click(); await k.page.fill("#sl-pos-qty-1", "4"); await k.page.press("#sl-pos-qty-1", "Tab"); await k.warte(300); k.pruefe("4 Stunden zu 58 €", (await k.page.inputValue("#sl-pos-price-1")).startsWith("58")); return k.bild({ marken: ["#sl-pos-qty-1"], um: [".pl-sales-dialog"] }); } },
    { t: "Diese Kombination brauchst du öfter? Tipp auf [Als Bausatz speichern], nenn sie **Montage Satz 1**, setz den Haken bei [Favorit] und tipp auf [Speichern].",
      tu: async (k) => { await k.klick("#sl-save-kit"); await k.page.fill("#ks-name", "Montage Satz 1"); await k.page.check("#ks-star"); const b = await k.bild({ marken: ["#ks-name", "#ks-star", "#ks-save"], um: ["#ks-dialog"] }); await k.klick("#ks-save"); k.pruefe("Bausatz ist Favorit", /Montage Satz 1/.test(await k.page.textContent("#ks-favorites"))); return b; } },
  ],
  geschafft: ["Im Angebot stehen Inbetriebnahme und 4 Stunden Montage, zusammen 382 € netto.", "Beim nächsten Angebot holst du alles mit einem Tipp auf „Montage Satz 1“."],
  weiter: "Mit einem Konto für „Mein Betrieb“ gelten dieselben Preise auch dort. Im Windows-Programm meldest du dich dafür auf der Startseite an.",
};

const besuch = {
  id: "besuch", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Den Besuch beim Kunden vorbereiten", neu: ["Vor Ort im Grundriss weitermessen"],
  ziel: "Du zeichnest einen Raum, setzt deinen Standort hinein und holst das Handy dazu. Beim Kunden fängst du mit der Kamera genau dort an.",
  daten: [["Raum", "rund 5 × 4 m"], ["Wände", "2,50 m hoch"], ["Fürs Messen", "ein Handy mit Kamera"]],
  schritte: [
    { t: "Tipp auf [Gebäudeelemente] und zieh vier Wände auf, die zusammen einen Raum ergeben. Höhe **2,5**.",
      tu: async (k) => { const m = P(k); await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick("#pl-building"); for (const [a, b] of [[[6000, 3000], [11600, 3300]], [[6000, 7300], [11600, 7600]], [[6000, 3300], [6300, 7300]], [[11300, 3300], [11600, 7300]]]) { if (!(await k.page.isVisible("#pl-bld-height"))) await k.klick("#pl-building"); await k.zieh(await m(...a), await m(...b)); await k.feld("#pl-bld-height", "2,5"); } k.pruefe("vier Wände", (await k.page.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall" && e.height === 2500).length)) === 4); return k.bild({ marken: ["#pl-building"], ausschnitt: [230, 60, 800, 500] }); } },
    { t: "Tipp ganz links auf [Standort setzen] und dann im Raum auf die Stelle, an der du beim Kunden anfangen willst. Ungefähr reicht.",
      tu: async (k) => { const m = P(k); await k.klick("#pl-stand"); await k.tipp(await m(8000, 5000)); await k.warte(300); k.pruefe("Standort sitzt", await k.page.evaluate(() => !!window.__plan.editor.page.stand)); k.zielbild = await k.bild({ ausschnitt: [330, 140, 660, 480], form: 660 / 480 }); return k.bild({ marken: ["#pl-stand", await m(8000, 5000)], ausschnitt: [0, 60, 900, 563] }); } },
    { t: "Tipp auf [Handy dazuholen]. Hier legst du einen Raum an und schickst den Link zum Bearbeiten an dein Handy.",
      tu: async (k) => { await k.klick("#pl-stand-share"); await k.warte(500); return k.bild({ marken: ["#live-create"], um: ["#live-create"], rand: 220 }); } },
  ],
  geschafft: ["Der blaue Punkt sitzt im Raum.", "Auf dem Handy steht im selben Plan der Knopf „Kamera ab Standort“."],
  weiter: "Tipp auf dem Handy auf „Kamera ab Standort“ und ziele auf die zwei Ecken, die auf der Karte gelb sind. Steht ein Möbel davor, ziele weiter oben auf die Ecke. Danach zeigst du nur noch, wo die Leitung hin soll.",
};

const heizung = {
  id: "heizung", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Heizung: ein Wohnzimmer, das warm wird",
  ziel: "Du trägst Haus und Raum ein, bekommst die Heizlast und findest einen Heizkörper, der auch mit einer Wärmepumpe reicht.",
  daten: [["Haus", "Baujahr 1969 bis 1978, Köln"], ["Raum", "5 × 4 m, 2,50 m hoch"], ["Außenwände", "2"], ["Fenster", "1,2 × 1,3 m"], ["Darunter", "Keller"]],
  schritte: [
    { t: "Tipp oben auf [Heizung] und dann auf [Heizung planen]. Fang mit [1. Haus und Heizlast] an.",
      tu: async (k) => { await k.knopf("Heizung"); await k.klick("#pl-heating"); await k.warte(500); const b = await k.bild({ marken: ["#hz-go-haus"], um: ["#heizung"], ausschnitt: [80, 10, 1280, 800] }); await k.klick("#hz-go-haus"); return b; } },
    { t: "Tipp auf [Das Haus]. Baujahr **1969 bis 1978**, Stadt in der Nähe **Köln**. Der kälteste Tag draußen trägt sich von selbst ein.",
      tu: async (k) => { await k.klick("#hz-house, .hz-row"); await k.page.selectOption("#hz-age", { label: "1969 bis 1978" }); await k.page.selectOption("#hz-city", "Köln"); await k.warte(); k.pruefe("Köln −7 °C", (await k.page.inputValue("#hz-out")) === "-7"); return k.bild({ marken: ["#hz-age", "#hz-city"], ausschnitt: [320, 80, 1040, 650] }); } },
    { t: "Mit [+ Raum] legst du das Wohnzimmer an. Tipp im Bild zwei Wände an, die nach draußen gehen. Sie werden orange.",
      tu: async (k) => { const p = k.page; await k.klick("#hz-add"); await p.fill("#hz-rw", "5"); await p.fill("#hz-rd", "4"); await p.fill("#hz-rh", "2,5"); await p.fill("#hz-name", "Wohnzimmer"); const w = (i) => p.evaluate((i) => { const r = document.querySelector(`.hz-mini [data-wall="${i}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, i); await p.locator(".hz-mini").scrollIntoViewIfNeeded(); await k.tipp(await w(0)); await k.tipp(await w(1)); await p.mouse.move(700, 600); return k.bild({ marken: ["#hz-add", await w(0), await w(1)], ausschnitt: [320, 60, 1040, 650] }); } },
    { t: "Länge **5**, Breite **4**, Höhe **2,5**. Darunter bei Fenster einmal [+ Fenster 1,2 × 1,3] antippen.",
      tu: async (k) => { await k.klick("#hz-win"); return k.bild({ marken: ["#hz-rw", "#hz-rd", "#hz-rh", "#hz-win"], ausschnitt: [560, 90, 800, 500] }); } },
    { t: "Über dem Raum ist ein [Beheizter Raum], darunter [Keller oder Erdreich]. Jetzt fehlt nichts mehr und oben steht die Heizlast.",
      tu: async (k) => { const c = (t) => k.page.locator(".hz-chip", { hasText: t }).first(); await c("Beheizter Raum").click(); await c("Keller oder Erdreich").click(); await k.warte(); k.pruefe("Heizlast 1,3 kW", /1,3/.test(await k.page.textContent("#hz-load")), await k.page.textContent("#hz-load")); return k.bild({ marken: [c("Beheizter Raum"), c("Keller oder Erdreich"), "#hz-load"], ausschnitt: [320, 60, 1040, 650] }); } },
    { t: "Weiter mit [2. Heizkörper]. Lass die Vorlauftemperatur auf [45 °C] und tipp auf [Überall passende wählen].",
      tu: async (k) => { await k.klick('[data-nav="koerper"]'); await k.klick("#hz-fit-all"); await k.warte(400); const b = await k.bild({ marken: ['[data-nav="koerper"]', "#hz-fit-all"], ausschnitt: [80, 40, 1120, 700] }); k.zielbild = await k.bild({ ausschnitt: [320, 40, 720, 617], form: 560 / 480 }); k.pruefe("wird warm", /Alle Räume/.test(await k.page.textContent("#hz-verdict"))); return b; } },
  ],
  geschafft: ["Oben steht eine Heizlast von 1,3 kW.", "Bei den Heizkörpern steht grün: „Alle Räume werden mit 45 °C warm.“"],
  weiter: "Stell den Vorlauf auf 35 °C. Reicht der Heizkörper noch? Probier dann [3. Fußbodenheizung] aus.",
  hinweis: "Das ist eine Vorplanung mit Richtwerten. Sie ersetzt nicht die Heizlast nach DIN EN 12831.",
};

const mehrere = {
  id: "mehrere", bereich: "Leitungsplanung", stufe: 2, seite: "planung.html",
  titel: "Zwei Innengeräte an einem Außengerät", neu: ["Mehrere Innengeräte, ein Außengerät"],
  ziel: "Zwei Wandgeräte hängen an einem Außengerät. Ihre Leitungen laufen das letzte Stück zusammen im Kabelkanal, und trotzdem hat jedes Gerät seine eigene Leitung.",
  daten: [["Außengerät", "für 2 Innengeräte"], ["Wandgeräte", "800 × 220 mm"], ["Klimaleitung", "1/4\" + 3/8\""], ["Gemeinsames Stück", "2 m"]],
  schritte: [
    { t: "Tipp auf [Geräte], dann auf [Außengerät], und setz es links in den Plan. Wie viele Innengeräte? Tipp auf **2**, dann [Fertig].",
      tu: async (k) => { const m = P(k); await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick("#pl-devices"); await k.merke(); await k.klick("#pl-dev-aussengeraet"); await k.tipp(await m(6500, 6000)); await k.klick("#pl-mm-units-2"); const b = await k.bild({ marken: ["#pl-mm-units-2", "#pl-mm-done"], ausschnitt: PLAN }); await k.klick("#pl-mm-done"); k.pruefe("Außengerät für zwei", (await elemente(k)).some((e) => e.units === 2)); return b; } },
    { t: "Setz zwei Wandgeräte, je 800 × 220 mm: eins 4 m rechts vom Außengerät, das andere 2 m rechts und 2 m weiter oben.",
      tu: async (k) => { const m = P(k); await geraet(k, "wandgeraet", await m(10500, 6000), "800", "220"); await k.klick("#pl-mm-done"); await geraet(k, "wandgeraet", await m(8500, 8000), "800", "220"); await k.klick("#pl-mm-done"); return k.bild({ marken: [await m(10500, 6000), await m(8500, 8000)], ausschnitt: PLAN }); } },
    { t: "Zeichne mit [Klimaleitung], **1/4\" + 3/8\"**, [Punkt für Punkt] vom Außengerät zum rechten Wandgerät. [Setzen], dann Haken bei [Läuft im Kabelkanal] und [Übernehmen].",
      tu: async (k) => { const m = P(k); await k.klick('[data-ptool="pipe"]'); await k.klick(`#kt-box [data-size='1/4" + 3/8"']`); await k.merke(); await k.klick("#kt-go"); await k.tipp(await m(6500, 6000)); await k.tipp(await m(10500, 6000)); await k.klick("#pl-float-set"); await k.page.locator("#pl-mm-duct").check({ force: true }); const b = await k.bild({ marken: ["#pl-mm-duct", "#pl-mm-apply"], ausschnitt: PLAN }); await k.klick("#pl-mm-apply"); return b; } },
    { t: "Jetzt die zweite Leitung: vom oberen Wandgerät gerade auf die erste Leitung. [Setzen]. Das Programm fragt, wie es weitergeht. Tipp auf [Eigene Leitung bis AG 1].",
      tu: async (k) => { const m = P(k); await k.klick('[data-ptool="pipe"]'); await k.klick("#kt-go"); await k.tipp(await m(8500, 8000)); await k.tipp(await m(8500, 6000)); await k.klick("#pl-float-set"); const b = await k.bild({ marken: ["#pl-mm-own"], ausschnitt: PLAN }); await k.klick("#pl-mm-own"); return b; } },
    { t: "Tipp auf [Nur die Doppelleitung]. Im Kanal liegen nun zwei Leitungen. Das Programm schlägt eine Größe vor, in die alles passt. Tipp auf den Knopf mit der Größe.",
      tu: async (k) => { await k.klick("#pl-mm-none"); await k.warte(300); const b = await k.bild({ marken: ["#pl-mm-fit"], ausschnitt: PLAN }); await k.klick("#pl-mm-fit"); const l = await stueckliste(k), d = l.find((r) => /^Doppelleitung/.test(r.text)); k.pruefe("Doppelleitung 8 m", d && Math.abs(d.menge - 8) < 0.35, JSON.stringify(l)); k.zielbild = await k.bild({ ausschnitt: [330, 140, 660, 480], form: 660 / 480 }); return b; } },
  ],
  geschafft: ["In der Stückliste stehen rund 8 m Doppelleitung: 4 m für jedes Wandgerät.", "Am gemeinsamen Stück steht „2 Klimaleitungen“."],
  weiter: "Häng ein drittes Wandgerät dran. Das Außengerät zählt mit, und der Kanal wächst.",
};

const smart = {
  id: "smart", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Der Smart Assistent legt die Leitung", neu: ["Smart Assistent legt die Klimaleitung"],
  ziel: "Du setzt nur Wand und Geräte. Den Weg der Leitung schlägt das Programm vor, samt Durchbruch und senkrechtem Stück.",
  daten: [["Wand", "25 cm dick, 2,80 m hoch"], ["Außengerät", "Anschluss auf 0,30 m"], ["Wandgerät", "Anschluss auf 2,30 m"], ["Klimaleitung", "1/4\" + 3/8\""]],
  schritte: [
    { t: "Zeichne wie in „Klimaanlage fürs Büro“ eine senkrechte Wand mit **2,8** m Höhe. Setz links davon das [Außengerät] und rechts das [Wandgerät], jeweils mit [Fertig].",
      tu: async (k) => { const m = P(k); await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick("#pl-building"); await k.zieh(await m(8000, 4000), await m(8250, 8000)); await k.feld("#pl-bld-height", "2,8"); await geraet(k, "aussengeraet", await m(6500, 5200), "800", "300"); await k.klick("#pl-mm-done"); await geraet(k, "wandgeraet", await m(10500, 7000), "800", "220"); await k.klick("#pl-mm-done"); return k.bild({ marken: [await m(6500, 5200), await m(10500, 7000)], ausschnitt: PLAN }); } },
    { t: "Wähle [Klimaleitung], **1/4\" + 3/8\"**, und tipp unten auf [Smart Assistent].",
      tu: async (k) => { await k.klick('[data-ptool="pipe"]'); await k.klick(`#kt-box [data-size='1/4" + 3/8"']`); await k.warte(400); const b = await k.bild({ marken: ['[data-ptool="pipe"]', "#kt-smart"], ausschnitt: [205, 60, 700, 437] }); await k.klick("#kt-smart"); return b; } },
    { t: "Was baust du? Tipp auf [Single-Split]. Dann die Höhen: Außengerät **0,30**, Wandgerät **2,30**, [Weiter].",
      tu: async (k) => { await k.klick("#pl-smart-single"); const f = k.page.locator(".pl-smart-heights input"); await f.nth(0).fill("0,30"); await f.nth(1).fill("2,30"); const b = await k.bild({ marken: ["#pl-smart-heights-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-heights-ok"); return b; } },
    { t: "Der Weg liegt gelb im Plan. Passt er nicht, zieh ihn grob mit der Maus nach oder tipp auf die Wand, wo es durchgehen soll. Dann [Passt].",
      tu: async (k) => { await k.warte(400); const b = await k.bild({ marken: ["#pl-smart-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-ok"); return b; } },
    { t: "Der gelbe Punkt zeigt, wo es senkrecht runtergeht: draußen an der Wand. Du kannst ihn auf der Leitung verschieben. Dann [Hier senkrecht runter], [Zeichnen].",
      tu: async (k) => { const b = await k.bild({ marken: ["#pl-smart-jump-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-jump-ok"); await k.klick("#pl-smart-draw"); await k.warte(400); const l = await stueckliste(k), d = l.find((r) => /^Doppelleitung/.test(r.text)); k.pruefe("Doppelleitung 7,8 m", d && Math.abs(d.menge - 7.8) < 0.35, JSON.stringify(l)); k.zielbild = await k.bild({ ausschnitt: PLAN, form: 560 / 480 }); return b; } },
  ],
  geschafft: ["In der Stückliste stehen rund 8 m Doppelleitung, 2 m davon laufen senkrecht.", "Kondensat und Strom liegen gleich daneben."],
  weiter: "Setz zwei Wandgeräte und wähl [Multisplit]. Der Assistent geht dann jede Leitung einzeln mit dir durch.",
};

const vrv = {
  id: "vrv", bereich: "Leitungsplanung", stufe: 3, seite: "planung.html",
  titel: "VRV: Hauptstrang mit Abzweigern", neu: ["VRV: Hauptstrang mit Abzweigern"],
  ziel: "Zwei Innengeräte hängen mit Abzweigern an einem Hauptstrang. Das Programm trägt die Rohrgrößen ein und prüft die Grenzen.",
  daten: [["System", "Daikin VRV IV, 8 HP"], ["Innengeräte", "Index 100 und Index 63"], ["Höhen", "außen 0,30 m, innen 2,40 m"]],
  schritte: [
    { t: "Setz das [Außengerät] links in den Plan, ein [Wandgerät] 6 m rechts davon und ein zweites 3 m rechts und 2 m weiter oben. Jeweils [Fertig].",
      tu: async (k) => { const m = P(k); await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await geraet(k, "aussengeraet", await m(6000, 5500), "930", "765"); await k.klick("#pl-mm-done"); await geraet(k, "wandgeraet", await m(11500, 5500), "800", "220"); await k.klick("#pl-mm-done"); await geraet(k, "wandgeraet", await m(9000, 7500), "800", "220"); await k.klick("#pl-mm-done"); return k.bild({ marken: [await m(6000, 5500), await m(11500, 5500), await m(9000, 7500)], ausschnitt: PLAN }); } },
    { t: "[Klimaleitung], dann [Smart Assistent] und [VRV]. Höhen: Außengerät **0,30**, erstes Wandgerät **2,40**. Das zweite übernimmt den Wert. [Weiter].",
      tu: async (k) => { await k.klick('[data-ptool="pipe"]'); await k.klick("#kt-smart"); await k.klick("#pl-smart-vrv"); const f = k.page.locator(".pl-smart-heights input"); await f.nth(0).fill("0,30"); await f.nth(1).fill("2,40"); await f.nth(1).blur(); k.pruefe("Höhe übernommen", (await f.nth(2).inputValue()) === "2,40"); const b = await k.bild({ marken: ["#pl-smart-heights-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-heights-ok"); return b; } },
    { t: "Außengerät **8 HP**, das weiteste Gerät **Index 100**, das andere **Index 63**. Darunter steht, wie gut die Leistung passt. [Weiter].",
      tu: async (k) => { await k.page.selectOption("#pl-smart-hp", "8"); await k.page.selectOption("#pl-smart-index-0", "100"); await k.page.selectOption("#pl-smart-index-1", "63"); const b = await k.bild({ marken: ["#pl-smart-system-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-system-ok"); return b; } },
    { t: "Erst der Hauptstrang: [Passt], dann „Hier senkrecht runter“. Danach das zweite Gerät. Am grünen Punkt sitzt der Abzweiger. [Passt].",
      tu: async (k) => { await k.klick("#pl-smart-ok"); await k.klick("#pl-smart-jump-ok"); await k.warte(300); const b = await k.bild({ marken: ["#pl-smart-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-ok"); return b; } },
    { t: "[Zeichnen]. Im Fenster stehen Längen, Höhen und Leistung neben den Grenzen von Daikin.", tipp: "Vergleich die Werte immer mit der Anleitung zu deinem Gerät.",
      tu: async (k) => { await k.klick("#pl-smart-draw"); await k.warte(400); const l = await stueckliste(k); k.pruefe("ein Abzweigsatz", l.some((r) => /^Abzweigsatz/.test(r.text) && r.menge === 1), JSON.stringify(l)); const b = await k.bild({ um: ["#pl-smart-pop"], ausschnitt: PLAN }); k.zielbild = b; return b; } },
  ],
  geschafft: ["In der Stückliste steht ein Abzweigsatz.", "Keine Zeile im Fenster ist rot."],
  weiter: "Setz ein drittes Innengerät dazu und starte neu. Das Rohr wird zum Außengerät hin dicker.",
};
const freihand = {
  id: "freihand", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Freihand ziehen und schräg runter", neu: ["Freihand zeichnen, auch schräg hoch und runter"],
  ziel: "Du ziehst die Leitung in einem Zug, legst fest, wo sie runtergeht, und drehst sie auf 45°.",
  daten: [["Klimaleitung", "1/4\" + 3/8\""], ["Länge in der Draufsicht", "6 m"], ["Höhe am Anfang", "2,30 m"], ["Höhe am Ende", "0,30 m"], ["Winkel", "45°"]],
  schritte: [
    { t: "Wähle [Klimaleitung], **1/4\" + 3/8\"**, und tipp unten auf [Freihand].",
      tu: async (k) => { await k.klick("#pl-zoom-in"); await k.klick("#pl-zoom-in"); await k.klick('[data-ptool="pipe"]'); await k.klick(`#kt-box [data-size='1/4" + 3/8"']`); await k.warte(400); const b = await k.bild({ marken: ['[data-ptool="pipe"]', "#kt-free"], ausschnitt: [205, 60, 700, 437] }); await k.klick("#kt-free"); return b; } },
    { t: "Zieh mit gedrückter Maus ungefähr 6 m nach rechts. Daraus wird eine gerade Leitung. Tipp dann auf [Hoch oder runter].",
      tu: async (k) => { const m = P(k); await k.zieh(await m(6000, 6500), await m(12000, 6500)); await k.warte(300); const b = await k.bild({ marken: ["#pl-free-height"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-free-height"); return b; } },
    { t: "Am Anfang **2,30**, am Ende **0,30**, dann [Weiter].",
      tu: async (k) => { await k.page.fill("#pl-free-h0", "2,30"); await k.page.fill("#pl-free-h1", "0,30"); const b = await k.bild({ marken: ["#pl-free-heights-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-free-heights-ok"); return b; } },
    { t: "Der gelbe Punkt zeigt, wo es runtergeht. Du kannst ihn verschieben. Tipp auf [Schräg runter].",
      tu: async (k) => { const b = await k.bild({ marken: ["#pl-smart-slope"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-slope"); return b; } },
    { t: "Dreh den grünen Pfeil, bis er bei 45° einrastet, oder tipp auf [45°]. Dann [Passt] und [Zeichnen].", tipp: "Später ändern: Leitung antippen, dann „Winkel ändern“.",
      tu: async (k) => { await k.klick("#pl-smart-a45"); const b = await k.bild({ marken: ["#pl-smart-side", "#pl-smart-slope-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-slope-ok"); await k.klick("#pl-smart-draw"); await k.warte(400); const l = await stueckliste(k), d = l.find((r) => /^Doppelleitung/.test(r.text)); k.pruefe("Doppelleitung 6,8 m", d && Math.abs(d.menge - 6.83) < 0.2, JSON.stringify(l)); k.zielbild = await k.bild({ ausschnitt: PLAN, form: 560 / 480 }); return b; } },
  ],
  geschafft: ["In der Stückliste stehen rund 6,8 m Doppelleitung. Schräg gemessen ist sie länger als in der Draufsicht."],
  weiter: "Tipp die Leitung an, wähl [Winkel ändern] und stell sie auf senkrecht.",
};
const hausSkizze = {
  id: "skizze", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Ein Haus ohne Grundriss aufzeichnen", neu: ["Haus aufzeichnen, ganz ohne Grundriss"],
  ziel: "Du ziehst vier Außenwände und eine Innenwand grob auf, gibst die Breite ein und setzt eine Tür.",
  daten: [["Haus außen", "9 × 6 m"], ["Außenwand", "24 cm"], ["Innenwand", "12 cm"], ["Wandhöhe", "2,50 m"]],
  schritte: [
    { t: "Tipp auf [Gebäudeelemente] und dann auf [Haus aufzeichnen].",
      tu: async (k) => { await k.klick("#pl-building"); const b = await k.bild({ marken: ["#pl-building", "#pl-bld-sketch"], ausschnitt: [205, 40, 960, 600] }); await k.klick("#pl-bld-sketch"); return b; } },
    { t: "Zieh mit gedrückter Maus die vier Außenwände. Sie dürfen schief sein, das Programm macht sie gerade.",
      tu: async (k) => { for (const [a, b] of [[[380, 230], [900, 236]], [[900, 236], [895, 480]], [[895, 480], [384, 476]], [[384, 476], [380, 230]]]) await k.zieh({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }); await k.warte(300); k.pruefe("Umriss ist zu", /Außen ist zu/.test(await k.page.textContent("#pl-sketch-pop"))); return k.bild({ um: ["#pl-sketch-pop"], ausschnitt: PLAN }); } },
    { t: "Zieh dazwischen eine Wand von oben nach unten, dann [Weiter].",
      tu: async (k) => { await k.zieh({ x: 690, y: 238 }, { x: 694, y: 474 }); const b = await k.bild({ marken: ["#pl-sketch-next"], ausschnitt: PLAN }); await k.klick("#pl-sketch-next"); return b; } },
    { t: "Breite außen **9**, Tiefe außen **6**. Außenwand **24** und Innenwand **12** stehen schon da. Dann [Wände übernehmen].",
      tu: async (k) => { await k.page.fill("#pl-sketch-width", "9"); await k.page.fill("#pl-sketch-depth", "6"); await k.page.fill("#pl-sketch-outer", "24"); await k.page.fill("#pl-sketch-inner", "12"); const b = await k.bild({ marken: ["#pl-sketch-ok"], um: ["#pl-sketch-pop"], ausschnitt: PLAN }); await k.klick("#pl-sketch-ok"); k.pruefe("fünf Wände", (await elemente(k)).filter((e) => e.type === "wall").length === 5); return b; } },
    { t: "Tipp auf [Tür] und dann auf die Innenwand. Du kannst die Tür auch direkt aus dem Fenster in die Wand ziehen. [Fertig].", tipp: "Ein Klick auf die Tür dreht sie.",
      tu: async (k) => { await k.klick("#pl-sketch-door"); const w = (await elemente(k)).filter((e) => e.type === "wall").find((e) => Math.abs(e.points[1].x - e.points[0].x) < 200), m = await P(k)((w.points[0].x + w.points[1].x) / 2, (w.points[0].y + w.points[2].y) / 2); await k.tipp(m); const b = await k.bild({ marken: [m, "#pl-sketch-done"], ausschnitt: PLAN }); k.pruefe("Tür sitzt in der Innenwand", (await elemente(k)).some((e) => e.type === "opening" && e.wallId === w.id)); await k.klick("#pl-sketch-done"); k.zielbild = await k.bild({ ausschnitt: PLAN, form: 560 / 480 }); return b; } },
  ],
  geschafft: ["Fünf Wände und eine Tür stehen im Plan.", "Das Haus ist außen genau 9 m breit und 6 m tief."],
  weiter: "Setz die Geräte und leg die Leitung mit dem [Smart Assistenten].",
};
/** Dachschräge an einer Wand, Leitung darunter entlang */
const dach = {
  id: "dachschraege", bereich: "Leitungsplanung", stufe: 2, seite: "planung.html",
  titel: "Eine Leitung unter der Dachschräge", neu: ["Leitung unter der Dachschräge"],
  ziel: "Du gibst einer Wand eine Dachschräge und führst die Leitung genau darunter nach oben.",
  daten: [["Höhe an der Wand", "1,00 m"], ["Dachneigung", "35°"], ["Raumhöhe", "2,50 m"], ["Leitung", "von 0,80 m auf 2,20 m"]],
  schritte: [
    { t: "Zeichne ein Haus mit 9 × 6 m, wie in der Übung „Ein Haus ohne Grundriss aufzeichnen“. Tipp dann auf [Gebäudeelemente] und [Dachschräge].",
      tu: async (k) => { await k.page.evaluate(() => { const P = window.__plan; P.editor.commit("Haus", (pr) => { const g = pr.pages[0], w = (id, a, b, c, d) => g.elements.push({ id, type: "wall", shape: "rect", points: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }], height: 2500 }); w("o", 0, 5760, 9000, 6000); w("u", 0, 0, 9000, 240); w("l", 0, 240, 240, 5760); w("r", 8760, 240, 9000, 5760); }); P.fitAll(); }); await k.klick("#pl-building"); const b = await k.bild({ marken: ["#pl-building", "#pl-bld-roof"], ausschnitt: PLAN }); await k.klick("#pl-bld-roof"); return b; } },
    { t: "Tipp auf die untere Wand. Wand **1,00**, Neigung **35**, Raum **2,50**. Dann [Übernehmen].", tipp: "Mit dem Haken bekommt die Wand gegenüber dieselbe Schräge.",
      tu: async (k) => { await k.tipp(await P(k)(4500, 120)); await k.warte(500); await k.page.fill("#pl-roof-knee", "1,00"); await k.page.fill("#pl-roof-angle", "35"); await k.page.fill("#pl-roof-top", "2,50"); const b = await k.bild({ marken: ["#pl-roof-ok"], um: ["#pl-roof-pop"], ausschnitt: PLAN }); await k.klick("#pl-roof-ok"); k.pruefe("Schräge an der Wand", (await elemente(k)).find((e) => e.id === "u").roof?.angle === 35); return b; } },
    { t: "[Leitung zeichnen], [Doppelleitung], Größe [1/4\" + 3/8\"], dann [Freihand]. Zieh von der niedrigen Wand gerade nach oben in den Raum.",
      tu: async (k) => { await k.klick("#pl-roof-draw"); await k.warte(300); await k.merke(); await k.klick('#kt-box [data-line="paar"]'); await k.klick('#kt-box [data-size=\'1/4" + 3/8"\']'); await k.klick("#kt-free"); await k.zieh(await P(k)(2000, 420), await P(k)(2000, 4800)); await k.warte(300); return k.bild({ um: ["#pl-smart-pop"], ausschnitt: PLAN }); } },
    { t: "[Hoch oder runter]: am Anfang **0,80**, am Ende **2,20**, [Weiter]. Dann [Unter dem Dach entlang].",
      tu: async (k) => { await k.klick("#pl-free-height"); await k.page.fill("#pl-free-h0", "0,80"); await k.page.fill("#pl-free-h1", "2,20"); await k.klick("#pl-free-heights-ok"); const b = await k.bild({ marken: ["#pl-smart-under"], ausschnitt: PLAN }); await k.klick("#pl-smart-under"); return b; } },
    { t: "Dort steht jetzt „Passt unter die Dachschräge“. [Passt], dann [Zeichnen] und [In 3D ansehen].",
      tu: async (k) => { k.pruefe("passt darunter", /^Passt/.test(await k.page.textContent("#pl-smart-fit"))); const b = await k.bild({ marken: ["#pl-smart-slope-ok"], um: ["#pl-smart-pop"], ausschnitt: PLAN }); await k.klick("#pl-smart-slope-ok"); await k.klick("#pl-smart-draw"); await k.page.waitForSelector("#pl-free-more"); k.pruefe("Leitung mit 35°", (await elemente(k)).some((e) => e.type === "pipe" && e.slope && Math.abs(Math.hypot(e.points[1].x - e.points[0].x, e.points[1].y - e.points[0].y) - 1999.4) < 2)); return b; } },
  ],
  geschafft: ["Die Leitung steigt mit 35° unter dem Dach an, das schräge Stück ist 2,44 m lang.", "In 3D siehst du das Dach und die Leitung darunter."],
  weiter: "Tipp die Leitung an und dreh sie mit [Winkel ändern] steiler. Das Programm sagt dir, wenn sie ans Dach stößt.",
};
/** Heizung mit Strich, Tippen, Kringel und Kritzeln */
const zahl = async (k, art) => (await elemente(k)).filter((e) => e.kind === art).length;
const heizungZeichnen = {
  id: "heizung-zeichnen", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Heizung zeichnen: Strich, Tippen, Kringel", neu: ["Heizung zeichnen mit Finger, Stift oder Maus"],
  ziel: "Du setzt den Verteiler, ziehst die Hauptleitung, hängst einen Heizkörper unter das Fenster und legst eine Fußbodenheizung.",
  daten: [["Haus außen", "9 × 8 m"], ["Heizkörper", "100 cm breit"], ["Fußbodenheizung", "Abstand 15 cm"]],
  schritte: [
    { t: "Zeichne ein Haus mit 9 × 8 m und drei Räumen, wie in der Übung „Ein Haus ohne Grundriss aufzeichnen“. Tipp dann oben auf [Heizung] und auf [Heizung zeichnen].",
      tu: async (k) => {
        await k.page.evaluate(() => { const P = window.__plan; P.editor.commit("Haus", (pr) => {
          const g = pr.pages[0], w = (id, a, b, c, d) => g.elements.push({ id, type: "wall", shape: "rect", points: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }], height: 2500 }), o = (id, kind, wallId, x, y, width) => g.elements.push({ id, type: "opening", kind, wallId, at: { x, y }, angle: 0, width, height: kind === "door" ? 2010 : 1300, sill: kind === "door" ? 0 : 900, flip: 0 });
          w("u", 0, 0, 9000, 240); w("o", 0, 7760, 9000, 8000); w("l", 0, 240, 240, 7760); w("r", 8760, 240, 9000, 7760); w("m", 240, 5000, 8760, 5115); w("t", 4000, 5115, 4115, 7760); o("d1", "door", "m", 2000, 5057, 885); o("d2", "door", "m", 6000, 5057, 885); o("f", "window", "u", 4500, 120, 2000);
        }); P.fitAll(); });
        await k.knopf("Heizung"); await k.klick("#pl-heat-sketch"); await k.warte(300); return k.bild({ marken: ["#pl-heat-sketch"], um: ["#pl-heatsketch-pop"], ausschnitt: [80, 40, 960, 600] }); } },
    { t: "Tipp oben links an die Außenwand. Dort kommt der Verteiler hin. [Passt].",
      tu: async (k) => { await k.tipp(await P(k)(330, 6500)); await k.warte(200); const b = await k.bild({ marken: ["#pl-heat-ok"], um: ["#pl-heatsketch-pop"], ausschnitt: PLAN }); await k.klick("#pl-heat-ok"); k.pruefe("Verteiler sitzt", (await zahl(k, "heizkreisverteiler")) === 1); return b; } },
    { t: "Zieh mit gedrückter Maus vom Verteiler gerade nach unten in das große Zimmer. Daraus wird die Hauptleitung. [Passt].", tipp: "Der Strich darf wackeln. Die Leitung legt sich an die Wand.",
      tu: async (k) => { await k.zieh(await P(k)(330, 6500), await P(k)(420, 1500)); await k.warte(250); const b = await k.bild({ marken: ["#pl-heat-ok"], um: ["#pl-heatsketch-pop"], ausschnitt: PLAN }); await k.klick("#pl-heat-ok"); k.pruefe("Vor- und Rücklauf", (await zahl(k, "heizung-vl")) === 1 && (await zahl(k, "heizung-rl")) === 1); return b; } },
    { t: "Tipp an die Wand unter dem Fenster. Der Heizkörper rückt in die Mitte und hängt sich an die Hauptleitung. Breite [100], [Passt].",
      tu: async (k) => { await k.tipp(await P(k)(4300, 330)); await k.warte(250); k.pruefe("unter dem Fenster", /Unter dem Fenster/.test(await k.page.textContent("#pl-heat-sum"))); const b = await k.bild({ marken: ["#pl-heat-ok"], um: ["#pl-heatsketch-pop"], ausschnitt: PLAN }); await k.klick("#pl-heat-ok"); k.pruefe("Heizkörper angeschlossen", (await zahl(k, "heizkoerper")) === 1 && (await zahl(k, "heizung-vl")) === 2); return b; } },
    { t: "Mach mit gedrückter Maus einen Kringel in das Zimmer oben rechts. Abstand [15 cm], [Passt] und [Fertig].", tipp: "Wieder löschen: mit gedrückter Maus darüber kritzeln.",
      tu: async (k) => {
        const S = []; for (let i = 0; i < 20; i++) S.push(await P(k)(6300 + Math.cos(i / 3) * 1300, 6400 + Math.sin(i / 3) * 750));
        await k.page.mouse.move(S[0].x, S[0].y); await k.page.mouse.down(); for (const q of S) await k.page.mouse.move(q.x, q.y); await k.page.mouse.up(); await k.warte(300);
        const b = await k.bild({ marken: ["#pl-heat-ok"], um: ["#pl-heatsketch-pop"], ausschnitt: PLAN }); await k.klick("#pl-heat-ok"); k.pruefe("Heizkreis liegt", (await zahl(k, "fussboden")) === 2); await k.klick("#pl-heat-done"); k.zielbild = await k.bild({ ausschnitt: PLAN, form: 560 / 480 }); return b; } },
  ],
  geschafft: ["Im Plan liegen Verteiler, Hauptleitung, ein Heizkörper und ein Heizkreis.", "In der Stückliste stehen die Rohrlängen."],
  weiter: "Öffne noch einmal [Heizung zeichnen] und setz zwei weitere Heizkörper. Sie suchen sich selbst den kürzesten Weg.",
};
/** Übungsplan hochladen: dieselbe Datei, die der Leser unter /uebungen/ herunterlädt */
const planDatei = (name) => fileURLToPath(new URL(`../../../public/uebungen/${name}`, import.meta.url));
const imBild = (k, x, y, b, h) => k.page.evaluate(([x, y, b, h]) => { const r = document.querySelector("svg.drawing-svg image").getBoundingClientRect(); return { x: r.left + (x / b) * r.width, y: r.top + (y / h) * r.height }; }, [x, y, b, h]);
const hochladen = async (k, name) => { await k.page.setInputFiles("#pl-file-bg", planDatei(name)); await k.page.waitForFunction(() => window.__plan.editor.page.background && window.__plan.tool === "calibrate"); await k.warte(700); };
const waende = async (k) => (await elemente(k)).filter((e) => e.type === "wall").length;

const planHochladen = {
  id: "plan-hochladen", bereich: "Leitungsplanung", stufe: 1, seite: "planung.html",
  titel: "Aus einem Plan werden Wände", neu: ["Wände auch aus dunklen Plänen und Handyfotos", "Wände auch aus Plänen mit Boden und Möbeln", "Grundriss erkennen: Möbel bleiben draußen", "Vom Grundriss direkt in die 3D-Ansicht"],
  ziel: "Du lädst einen Grundriss hoch, nennst ein einziges Maß und lässt Wände, Türen und Fenster zeichnen. Betten, Sofa und Schränke bleiben draußen.",
  daten: [["Übungsplan", "shop-bkb.de/cad/uebungen/plan-dunkel.png"], ["Bekanntes Maß", "5 + 4 + 3 = 12 m, oben im Plan"], ["Raumhöhe", "2,50 m"]],
  schritte: [
    { t: "Öffne im Browser die Adresse des Übungsplans und speichere das Bild auf deinem Gerät. Tipp dann im Leitungsplan auf [Grundriss / Hallenplan einfügen] und wähle es aus.", tipp: "Mit einem eigenen Plan geht es genauso, auch mit einem Foto vom Papierplan.",
      tu: async (k) => { const b = await k.bild({ marken: [k.finde("Grundriss / Hallenplan einfügen")], ausschnitt: [0, 40, 960, 600] }); await hochladen(k, "plan-dunkel.png"); return b; } },
    { t: "Das Programm braucht ein bekanntes Maß. Zieh mit gedrückter Maus oben an der Maßkette von ganz links bis ganz rechts. Trag **12** ein, dann [Maßstab übernehmen].",
      tu: async (k) => { const a = await imBild(k, 110, 71, 1000, 864), z = await imBild(k, 884, 71, 1000, 864); await k.zieh(a, z); await k.page.waitForSelector("#pl-cal-pop-len"); await k.page.fill("#pl-cal-pop-len", "12"); const b = await k.bild({ marken: [a, z, "#pl-cal-pop-len", "#pl-cal-pop-ok"], ausschnitt: PLAN }); await k.klick("#pl-cal-pop-ok"); const mm = await k.page.evaluate(() => { const g = window.__plan.editor.page; return g.calibration.mmPerPx * g.background.widthPx; }); k.pruefe("Bild 15,5 m breit", Math.abs(mm - 15504) < 120, mm); return b; } },
    { t: "Jetzt fragt das Programm: „Wände, Türen und Fenster zeichnen lassen?“ Tipp auf [Ja, erkennen].",
      tu: async (k) => { await k.page.waitForSelector("#pl-detect-yes"); const b = await k.bild({ marken: ["#pl-detect-yes"], ausschnitt: PLAN }); await k.klick("#pl-detect-yes"); await k.page.waitForSelector("#pl-detect-sum", { timeout: 60000 }); return b; } },
    { t: "Alles Erkannte ist gelb. Die Möbel sind nicht dabei. Schau kurz drüber: Was nicht passt, tippst du an, dann fällt es weg.",
      tu: async (k) => { const s = await k.page.textContent("#pl-detect-sum"), n = s.match(/\d+/g).map(Number); k.pruefe("13 bis 14 Wände, Türen und Fenster", n[0] >= 13 && n[0] <= 14 && n[1] >= 3 && n[1] <= 6 && n[2] >= 4, s); return k.bild({ um: ["#pl-detect-sum"], ausschnitt: PLAN, warte: 900 }); } },
    { t: "Trag als Höhe **2,5** ein und drück Enter. Aus dem Bild sind richtige Wände geworden, auch die schrägen und der Erker.",
      tu: async (k) => { await k.page.fill("#pl-detect-height", "2,5"); const b = await k.bild({ marken: ["#pl-detect-height"], ausschnitt: PLAN }); await k.page.press("#pl-detect-height", "Enter"); await k.warte(700); const n = await waende(k); k.pruefe("Wände im Plan", n >= 13 && n <= 14, n); k.zielbild = await k.bild({ ausschnitt: PLAN, form: 560 / 480 }); return b; } },
    { t: "Tipp auf [3D-Ansicht] und dreh das Haus mit gedrückter Maustaste.",
      tu: async (k) => { await k.merke(); await k.klick("#pl-3d-open"); await k.warte(2500); return k.bild({ ausschnitt: [260, 130, 1000, 625] }); } },
  ],
  geschafft: ["Im Plan stehen 13 oder 14 Wände mit Türen und Fenstern.", "Kein Bett und kein Sofa ist zur Wand geworden."],
  weiter: "Probier es mit shop-bkb.de/cad/uebungen/plan-moebel.png, einem Plan mit Holzboden, Fliesen und dunklen Möbeln. Das Haus ist außen 11 m breit.",
};

const planHalle = {
  id: "plan-halle", bereich: "Leitungsplanung", stufe: 2, seite: "planung.html",
  titel: "Nur das Büro aus dem Hallenplan", neu: ["Hallen und Büros aus dem Plan zeichnen"],
  ziel: "Der Plan zeigt eine 60 m lange Halle. Du brauchst nur die vier Büros oben links. Mit einem Rahmen holst du genau diesen Teil heraus.",
  daten: [["Übungsplan", "shop-bkb.de/cad/uebungen/plan-halle.png"], ["Von Achse 1 bis Achse 11", "59,30 m"], ["Raumhöhe", "2,75 m"]],
  schritte: [
    { t: "Speichere den Übungsplan auf deinem Gerät und lade ihn mit [Grundriss / Hallenplan einfügen]. Zieh oben an der Maßkette von Achse 1 bis Achse 11. Trag **59,3** ein, dann [Maßstab übernehmen].", tipp: "Nimm bei großen Plänen immer ein langes Maß. Dann fällt ein kleiner Fehler beim Ziehen kaum auf.",
      tu: async (k) => { await k.merke(); await hochladen(k, "plan-halle.png"); const a = await imBild(k, 88.7, 51, 1400, 777), z = await imBild(k, 1301, 51, 1400, 777); await k.zieh(a, z); await k.page.waitForSelector("#pl-cal-pop-len"); await k.page.fill("#pl-cal-pop-len", "59,3"); const b = await k.bild({ marken: [a, z, "#pl-cal-pop-len", "#pl-cal-pop-ok"], ausschnitt: PLAN }); await k.klick("#pl-cal-pop-ok"); const mm = await k.page.evaluate(() => { const g = window.__plan.editor.page; return g.calibration.mmPerPx * g.background.widthPx; }); k.pruefe("Bild 68,5 m breit", Math.abs(mm - 68500) < 350, mm); return b; } },
    { t: "Das Programm merkt, dass der Plan groß ist. Tipp auf [Nur ein Bereich].",
      tu: async (k) => { await k.page.waitForSelector("#pl-detect-part"); const b = await k.bild({ marken: ["#pl-detect-part"], ausschnitt: PLAN }); await k.klick("#pl-detect-part"); await k.warte(300); return b; } },
    { t: "Zieh die Ecken des Rahmens so, dass er knapp um die Büros und den Flur oben links liegt. Dann [Erkennen].",
      tu: async (k) => {
        const m = P(k), rahmen = () => k.page.evaluate(() => window.__plan.detect.area); let a = await rahmen();
        await k.zieh(await m(a.x0, a.y1), await m(3000, -3000)); a = await rahmen(); await k.zieh(await m(a.x1, a.y0), await m(19500, -13500)); await k.warte(300);
        const b = await k.bild({ marken: [await m(3000, -3000), await m(19500, -13500), "#pl-area-ok"], ausschnitt: PLAN }); await k.klick("#pl-area-ok"); await k.page.waitForSelector("#pl-detect-sum", { timeout: 60000 }); return b; } },
    { t: "Gefunden sind die Wände, Türen und vier Fenster vom Büro. Regale und Maschinen aus der Halle sind nicht dabei. Höhe **2,75** eintragen und Enter drücken.",
      tu: async (k) => { const s = await k.page.textContent("#pl-detect-sum"), n = s.match(/\d+/g).map(Number); k.pruefe("Büro mit 4 Fenstern", n[0] >= 8 && n[0] <= 11 && n[1] >= 5 && n[2] === 4, s); await k.page.fill("#pl-detect-height", "2,75"); const b = await k.bild({ marken: ["#pl-detect-height"], ausschnitt: PLAN, warte: 900 }); await k.page.press("#pl-detect-height", "Enter"); await k.warte(900); const w = await waende(k); k.pruefe("Wände im Plan", w >= 8 && w <= 11, w); k.zielbild = await k.bild({ ausschnitt: PLAN, form: 560 / 480 }); return b; } },
    { t: "Tipp auf [3D-Ansicht]. Jetzt siehst du die Büros von allen Seiten, die Halle ist nicht dabei.",
      tu: async (k) => { await k.merke(); await k.klick("#pl-3d-open"); await k.warte(2500); return k.bild({ ausschnitt: [260, 130, 1000, 625] }); } },
  ],
  geschafft: ["Im Plan stehen nur die Büros mit Flur, nicht die ganze Halle.", "Alle vier Fenster an der Außenwand sind da."],
  weiter: "Setz in jedes Büro ein [Wandgerät] und draußen ein Außengerät. Wie das geht, steht in „Klimaanlage fürs Büro“.",
};
export default [klima, hausSkizze, planHochladen, planHalle, dach, smart, freihand, mehrere, vrv, decke, angebot, besuch, heizungZeichnen, heizung];
export { klima, decke, heizung };
