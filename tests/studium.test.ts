import { bleibtHier, duenn, fuehreZusammen, hatInhalt, teile, text3, zeiger } from "../src/studium/abgleich";
import { describe, expect, it } from "vitest";
import { ablegen, datumAus, doppelte, eintragAus, frageAus, infoAus, leereDoku, moduleAus, passendes, quellenAus, quellenLesen, verbinde } from "../src/studium/einsortieren";
import { bewertung, zuerst } from "../src/studium/bewertung";
import { fehlende, roterFaden } from "../src/studium/faden";
import { alternativen, satzBei } from "../src/studium/formulieren";
import { kiPruefung, pruefeAbsatz } from "../src/studium/ki";
import { erkenne } from "../src/studium/leitfaden";
import { ausRis, leereQuelle, suche } from "../src/studium/literatur";
import { neueArbeit, nummeriere, pruefeDatei, schnitt, uebernimm, unterschied, type Kapitel, type Quelle } from "../src/studium/modell";
import { prozentArbeit, prueferblick, sprache, zeitplan } from "../src/studium/pruefung";
import { pruefeBeitrag } from "../src/studium/teilen";
import { behalte, kalender } from "../src/studium/word";
import { belegText, belege, eintrag, imText, kuerzelFuer, verzeichnis } from "../src/studium/zitate";

const q = (o: Partial<Quelle>): Quelle => ({ ...leereQuelle(), id: "q", kuerzel: "Müller 2021", typ: "artikel", autoren: ["Müller, Anna"], jahr: "2021", titel: "Fachkräfte im Handwerk", zeitschrift: "Zeitschrift", band: "35", heft: "2", seiten: "11–29", ...o });
const kap = (id: string, titel: string, text = "", ebene: 1 | 2 | 3 = 1): Kapitel => ({ id, titel, text, ebene, seiten: 3, fertig: false });
const glatt = (s: { t: string }[]) => s.map((x) => x.t).join("");

describe("Belege und Verzeichnis", () => {
  it("setzt Kurzbelege in den Zitierweisen", () => {
    const b = belege(`Text ${belegText(q({}), "31", true)}.`)[0];
    expect(b).toMatchObject({ vgl: true, kuerzel: "Müller 2021", seite: "S. 31" });
    expect(imText(b, q({}), "apa", 1)).toBe("(vgl. Müller, 2021, S. 31)"); expect(imText(b, q({}), "harvard", 1)).toBe("(vgl. Müller 2021, S. 31)"); expect(imText(b, q({}), "ieee", 4)).toBe("[4, S. 31]");
    expect(glatt(eintrag(q({ doi: "10.1/x" }), "apa"))).toBe("Müller, A. (2021). Fachkräfte im Handwerk. Zeitschrift, 35(2), 11–29. https://doi.org/10.1/x");
  });
  it("vergibt eindeutige Kürzel und nimmt nur benutzte Quellen", () => {
    expect(kuerzelFuer(q({}), ["Müller 2021"])).toBe("Müller 2021a");
    const a = neueArbeit(); a.quellen = [q({}), q({ id: "r", kuerzel: "Alt 2000" })]; a.kapitel[0].text = "Satz [Müller 2021]."; expect(verzeichnis(a).map((x) => x.kuerzel)).toEqual(["Müller 2021"]);
  });
  it("liest RIS und Crossref", async () => {
    expect(ausRis("TY  - JOUR\nAU  - Müller, Anna\nTI  - Titel\nPY  - 2021\nSP  - 1\nEP  - 9\nER  - \n")[0]).toMatchObject({ typ: "artikel", seiten: "1–9", jahr: "2021" });
    let ziel = ""; const f = (async (u: string) => { ziel = u; return new Response(JSON.stringify({ message: { items: [{ title: ["A &amp; B"], type: "book", issued: { "date-parts": [[2020]] } }] } })); }) as unknown as typeof fetch;
    expect((await suche("Mitarbeiter binden", { ab: "2016", typ: "buch", kurz: false }, f))[0]).toMatchObject({ titel: "A & B", jahr: "2020" }); expect(ziel).toContain("from-pub-date%3A2016");
  });
});
describe("Alles hochladen", () => {
  it("zerlegt ein Literaturverzeichnis", () => {
    expect(eintragAus("Müller, A., Meier, B., & Schulz, C. (2021). Fachkräfte im Handwerk. Zeitschrift für Personal, 35(2), 11-29. https://doi.org/10.1234/zfp.21")).toMatchObject({ typ: "artikel", autoren: ["Müller, A.", "Meier, B.", "Schulz, C."], band: "35", heft: "2", seiten: "11–29", doi: "10.1234/zfp.21", zeitschrift: "Zeitschrift für Personal" });
    expect(eintragAus("Meier, Bernd / Schulz, Clara (2019): Bindung im Betrieb. 2. Auflage, Wiesbaden: Springer Gabler.")).toMatchObject({ typ: "buch", autoren: ["Meier, Bernd", "Schulz, Clara"], titel: "Bindung im Betrieb" });
    expect(eintragAus("Statistisches Bundesamt (2023). Verdienste. https://www.destatis.de/x Abgerufen am 3. März 2026")).toMatchObject({ typ: "web", autoren: ["Statistisches Bundesamt"], abruf: "2026-03-03", url: "https://www.destatis.de/x" });
    expect(quellenAus("Müller, A. (2021). Fachkräfte im\nHandwerk. Verlag.\nMeier, B. (2019). Bindung. Verlag.")).toHaveLength(2);
  });
  it("verbindet Klammern nur mit eindeutigen Quellen", () => {
    const r = verbinde("A (vgl. Müller, 2021, S. 14). B (Unbekannt, 2001). C (seit 2019). D (Müller 2021).", [q({})]);
    expect(r.text).toBe("A [vgl. Müller 2021, S. 14]. B (Unbekannt, 2001). C (seit 2019). D [Müller 2021]."); expect(r).toMatchObject({ zahl: 2, offen: 1 });
  });
  it("liest Titelblatt, Frage, Datum und Noten", () => {
    expect(infoAus("Fachhochschule Musterstadt\nBachelorarbeit\nBindung in kleinen Handwerksbetrieben\nvorgelegt von: Lena Beispiel\nMatrikelnummer: 7654321\nErstprüferin: Prof. Dr. Anna Schmidt\nAbgabe: 30.04.2027", "", "2026-12-27")).toEqual({ name: "Lena Beispiel", matrikel: "7654321", betreuung: "Prof. Dr. Anna Schmidt", hochschule: "Fachhochschule Musterstadt", art: "Bachelorarbeit", abgabe: "2027-04-30", titel: "Bindung in kleinen Handwerksbetrieben" });
    expect(infoAus("Abgabe: 30.04.2020", "", "2026-12-27").abgabe).toBeUndefined(); expect(datumAus("am 3. März 2026")).toBe("2026-03-03");
    expect(frageAus("Die Forschungsfrage lautet: „Welchen Einfluss hat Gleitzeit auf die Bindung?“").frage).toBe("Welchen Einfluss hat Gleitzeit auf die Bindung?");
    expect(moduleAus(["Nr.  Modul  ECTS  Note", "W101  Statistik  5  2,3", "Recht  6  bestanden", "Marketing  5,0  1,7", "Summe  16  2,0"]).map((m) => [m.name, m.ects, m.note, m.bestanden])).toEqual([["Statistik", 5, "2,3", true], ["Recht", 6, "", true], ["Marketing", 5, "1,7", true]]);
  });
  it("legt Text ab, ohne Vorhandenes zu überschreiben oder zu verdoppeln", () => {
    const a = neueArbeit(); a.kapitel[0].text = "Schon da."; a.info.name = "Alt"; const d = { ...leereDoku("Theorie.docx"), art: "arbeit" as const, text: "x", info: { name: "Neu", titel: "Ein Titel" }, quellen: [q({})], kapitel: [kap("k1", "Einführung", "Neu (Müller, 2021)."), kap("k2", "Grundlagen", "Basis."), kap("k3", "Begriff", "Unter.", 2)] };
    const r = ablegen(a, [d]); expect(r.a.kapitel[0].text).toBe("Schon da.\nNeu [Müller 2021]."); expect(r.a.info).toMatchObject({ name: "Alt", titel: "Ein Titel" });
    expect(nummeriere(r.a.kapitel).slice(0, 3).map((n, i) => `${n} ${r.a.kapitel[i].titel}`)).toEqual(["1 Einleitung", "2 Theorie", "2.1 Begriff"]); expect(a.kapitel[0].text).toBe("Schon da.");
    const nochmal = ablegen(r.a, [d]).a; expect(nochmal.kapitel[0].text).toBe(r.a.kapitel[0].text); expect(nochmal.quellen).toHaveLength(1);
  });
  it("behält bei einer halbfertigen Arbeit die fehlenden Kapitel aus dem Plan", () => {
    const a = neueArbeit(), d = { ...leereDoku("BA.docx"), art: "arbeit" as const, gliederung: true, kapitel: [kap("a", "Einleitung", "Text."), kap("b", "Theoretischer Hintergrund"), kap("c", "Begriffe", "x", 2)] };
    expect(ablegen(a, [d]).a.kapitel.map((k) => k.titel)).toEqual(["Einleitung", "Theoretischer Hintergrund", "Begriffe", "Methode", "Ergebnisse", "Diskussion", "Fazit"]);
  });
  it("verliert nichts: geschriebener Text bleibt trotz gewählter Gliederung, nicht erkannte Quellen bleiben liegen", () => {
    const a = neueArbeit(), d = { ...leereDoku("BA.docx"), art: "arbeit" as const, gliederung: true, rest: ["Komische Zeile"], kapitel: [kap("a", "Einleitung", "Neu."), kap("b", "Theorie")] }; a.kapitel[0].text = "Selbst geschrieben.";
    const r = ablegen(a, [d]).a; expect(r.kapitel[0].text).toBe("Selbst geschrieben.\nNeu."); expect(r.kapitel).toHaveLength(6); expect(r.unterlagen[0].text).toBe("Komische Zeile");
    const l = quellenLesen("World Health Organization (o. J.). Health guidance. https://who.int/example\nOhne Jahr, irgendwas.\nMeier, B. (2019). Bindung. Verlag.", true); expect(l.quellen.map((x) => x.jahr)).toEqual(["", "2019"]); expect(l.rest).toEqual(["Ohne Jahr, irgendwas."]);
  });
  it("lässt ältere Fassungen weg und ordnet Titel zu", () => {
    const t = "Ein langer Absatz, der in beiden Fassungen gleich vorkommt und deshalb auffällt."; const x = { ...leereDoku("v1", 1), art: "arbeit" as const, kapitel: [kap("1", "Einleitung", t)] }, y = { ...leereDoku("v2", 2), art: "arbeit" as const, kapitel: [kap("2", "Einleitung", `${t}\nMehr.`)] };
    doppelte([x, y]); expect([x.art, y.art]).toEqual(["nicht", "arbeit"]); expect(passendes("3 Methodisches Vorgehen", neueArbeit().kapitel)?.titel).toBe("Methode"); expect(passendes("Gleitzeit", neueArbeit().kapitel)).toBeNull();
  });
});
describe("Roter Faden", () => {
  it("gibt je Kapitel vor, was hineingehört, und merkt, wo er reißt", () => {
    const a = neueArbeit(); a.frage.frage = "Welchen Einfluss hat Gleitzeit auf die Bindung von Beschäftigten?"; a.methode.weg = "interview"; expect(roterFaden(a).every((x) => x.punkte.length >= 2 && x.aufgabe)).toBe(true); expect(roterFaden(a).every((x) => x.punkte.every((p) => !p.da))).toBe(true);
    a.kapitel[0].text = "Bislang ist wenig bekannt. Welchen Einfluss hat Gleitzeit auf die Bindung von Beschäftigten?"; expect(roterFaden(a)[0].punkte.map((p) => p.da)).toEqual([false, true, true, false]);
    expect(roterFaden(a)[2].punkte[0].text).toContain("Interviews"); a.kapitel[1].text = "Etwas ganz anderes steht hier. ".repeat(40); expect(roterFaden(a)[1].reisst).toBe(true); expect(fehlende(a)).toEqual([]); a.kapitel.pop(); expect(fehlende(a)).toEqual(["Fazit"]);
  });
});
describe("Prüfung der Arbeit", () => {
  it("bewertet je Bereich nur, was schon da ist", () => {
    const a = neueArbeit(), b = bewertung(a); expect(b.map((x) => x.name)).toEqual(["Frage und roter Faden", "Aufbau und Umfang", "Inhalt und eigene Leistung", "Methode", "Quellen und Form", "Sprache"]); expect(b[5].urteil).toBe("zu früh"); expect(b[1].urteil).toBe("stark"); expect(b[0].urteil).toBe("schwach"); expect(zuerst(b)[0].stand).toBe("fehlt");
    a.kapitel[1].text = "Das ist irgendwie total wichtig für alle Betriebe. ".repeat(30); a.kapitel.splice(2, 0, kap("u", "Begriff", "", 2)); const c = bewertung(a); expect(c[5].punkte[1].stand).toBe("fehlt"); expect(c[1].punkte[1].text).toContain("Begriff");
    a.kapitel.splice(3, 0, kap("v", "Zweiter", "", 2)); expect(bewertung(a)[1].punkte[1].stand).toBe("gut");
  });
});
describe("KI-Prüfung und Alternativen", () => {
  const KI = "In der heutigen Zeit spielt Mitarbeiterbindung eine entscheidende Rolle. Flexible Modelle eröffnen Betrieben ganzheitliche und vielfältige Möglichkeiten. Darüber hinaus stärken sie Motivation, Vertrauen und Zusammenhalt im Team. Unternehmen profitieren dabei von Zufriedenheit, Leistung und Loyalität gleichermaßen. Es ist wichtig zu betonen, dass Führung dabei maßgeblich bleibt.";
  it("markiert typische Absätze und lässt konkrete in Ruhe", () => {
    expect(pruefeAbsatz(KI)).toMatchObject({ stufe: "auffällig" }); expect(pruefeAbsatz(KI)!.marken.map(([v, b]) => KI.slice(v, b))).toContain("In der heutigen Zeit"); expect(pruefeAbsatz("Gerne! Hier ist eine kurze Einleitung.")?.stufe).toBe("eindeutig");
    expect(pruefeAbsatz("Von den acht Befragten nannten sechs die Vier-Tage-Woche als Grund, im Betrieb zu bleiben [Müller 2021, S. 14]. Zwei widersprachen. Für sie zählte der Lohn, weil sie allein für eine Familie sorgen und die Miete in den letzten drei Jahren stark gestiegen ist.")).toBeNull();
    const a = neueArbeit(); a.kapitel[0].text = KI; expect(kiPruefung(a)).toMatchObject({ geprueft: 1, funde: [{ kapitel: a.kapitel[0].id }] });
  });
  it("schlägt Ersatz vor, ohne Zitate und Belege anzufassen", () => {
    const l = alternativen("Darüber hinaus steigt nicht nur die Zufriedenheit, sondern auch die Leistung. „Jedoch“ bleibt [vgl. Daher 2020]."); expect(l.map((x) => x.stelle)).toEqual(["Darüber hinaus", "nicht nur die Zufriedenheit, sondern auch "]); expect(l[0].vorschlaege[0]).toBe("Außerdem"); expect(l[1].vorschlaege).toEqual(["sowohl die Zufriedenheit als auch ", "die Zufriedenheit und "]);
    expect("Eins. Zwei hier. Drei".slice(...satzBei("Eins. Zwei hier. Drei", 8)).trim()).toBe("Zwei hier.");
  });
});
describe("Prüfen und Planen", () => {
  it("erkennt Vorgaben im Leitfaden", () => { const v = erkenne(["Der Umfang beträgt 35 bis 45 Seiten. Rand links 3 cm. Zeilenabstand 1,5. Zitiert wird nach APA."]); expect(Object.assign({}, ...v.map((x) => x.setze))).toEqual({ seiten: 45, links: 30, zeile: 1.5, stil: "apa" }); });
  it("übernimmt Vorschläge nur, wenn der Absatz noch gleich ist", () => { expect(uebernimm("A\nB", "B", "C")).toBe("A\nC"); expect(uebernimm("A\nB2", "B", "C")).toBeNull(); expect(uebernimm("B\nA\nB", "B", "C")).toBeNull(); expect(unterschied("ein alter Satz", "ein neuer Satz").map((x) => x.art)).toEqual(["", "weg", "neu", ""]); });
  it("rechnet den Schnitt nach Punkten und schneidet ab", () => { const m = (note: string, ects: number) => ({ id: "x", name: "", note, ects, zaehlt: true, bestanden: true }); expect(schnitt([m("1,7", 5), m("2,3", 10)])).toBe(2.1); expect(schnitt([m("1,3", 5), m("1,7", 5), m("1,7", 5)])).toBe(1.5); expect(schnitt([m("", 5)])).toBeNull(); });
  it("leere Arbeit: Prüferblick, Zeitplan und Kalender laufen", () => { const a = neueArbeit(); expect(prozentArbeit(a)).toBeLessThan(10); expect(prueferblick(a).length).toBeGreaterThan(8); expect(zeitplan(a, "2026-12-27")).toBeNull(); a.info.abgabe = "2027-04-30"; expect(zeitplan(a, "2026-12-27")!.etappen.length).toBeGreaterThan(3); expect(kalender(a, new Date(2026, 11, 27), "17:00")).toContain("RRULE:FREQ=DAILY;UNTIL=20270430"); expect(sprache("Das  ist ein Test.").length).toBeGreaterThanOrEqual(0); });
  it("Kommentare bleiben an ihrem Kapitel, wenn davor eins wegfällt", () => { const l = [kap("e", "Eigenständigkeitserklärung", "x", 1), kap("a", "Einleitung", "x", 1), kap("t", "Theorie", "x", 1)], k = (n: number) => ({ text: "?", stelle: "", kapitel: n }) as Parameters<typeof behalte>[1][number]; const r = behalte(l, [k(1), k(0), k(-1)], (x) => x.id !== "e"); expect(r.kommentare.map((x) => r.kapitel[x.kapitel]?.titel)).toEqual(["Einleitung", undefined, undefined]); });
  it("Sicherung: fremde Daten werden geprüft", () => { const a = neueArbeit(); expect(pruefeDatei(JSON.parse(JSON.stringify(a)))).toEqual(a); expect(pruefeDatei({ v: 2 })).toBeNull(); const b = JSON.parse(JSON.stringify(a)); b.bilder = [{ data: "https://böse.example/x.png" }]; expect(pruefeDatei(b)!.bilder).toEqual([]); });
  it("nimmt über Links nur Erlaubtes an", () => {
    const f = { room: "abcdef123456", key: "", owner: "", token: "", umfang: ["k"], was: "", recht: "kommentieren" as const, bis: 1000, code: "", fuer: "" }, b = { id: "abcdef-1234", art: "hinweis", kapitel: "k", alt: "x", neu: "y", name: "", at: 1 };
    expect(pruefeBeitrag({ v: 1, b }, f)).toMatchObject({ stand: "offen", name: "Ohne Namen" }); expect(pruefeBeitrag({ v: 1, b: { ...b, art: "vorschlag" } }, f)).toBeNull(); expect(pruefeBeitrag({ v: 1, b: { ...b, kapitel: "z" } }, f)).toBeNull(); expect(pruefeBeitrag({ v: 1, b }, { ...f, recht: "lesen" })).toBeNull(); expect(pruefeBeitrag({ v: 1, b: { ...b, at: 1001 } }, f)).toBeNull();
  });
});
describe("Abgleich zwischen PC und Handy", () => {
  const um = (a: ReturnType<typeof neueArbeit>, f: (x: ReturnType<typeof neueArbeit>) => void) => { const x = structuredClone(a); f(x); return x; };
  const start = () => { const a = neueArbeit(); a.kapitel[0].text = "Eins ist hier.\nZwei ist da."; a.kapitel[1].text = "Drei."; return a; };
  const zusammen = (b: ReturnType<typeof neueArbeit>, m: ReturnType<typeof neueArbeit>, t: ReturnType<typeof neueArbeit>) => fuehreZusammen(duenn(b), duenn(m), duenn(t));
  it("behält Änderungen von beiden Geräten", () => {
    const b = start(), m = um(b, (x) => { x.kapitel[0].text = "Eins ist neu hier.\nZwei ist da."; x.info.titel = "Titel"; }), t = um(b, (x) => { x.kapitel[0].text += "\nNeuer Absatz."; x.kapitel[1].text = "Drei geändert."; x.info.name = "Mia"; }), r = zusammen(b, m, t);
    expect(r.kapitel[0].text).toBe("Eins ist neu hier.\nZwei ist da.\nNeuer Absatz."); expect(r.kapitel[1].text).toBe("Drei geändert."); expect(r.info).toMatchObject({ titel: "Titel", name: "Mia" }); expect(duenn(zusammen(b, t, m))).toBe(duenn(r));
  });
  it("wirft bei Streit um denselben Absatz nichts weg", () => { const r = text3("Der Satz.", "Der lange Satz.", "Der kurze Satz."); expect(r).toContain("lange"); expect(r).toContain("kurze"); expect(text3("Ein Wort hier und dort.", "Kein Wort hier und dort.", "Ein Wort hier und da.")).toBe("Kein Wort hier und da."); });
  it("löscht nur, was dort nicht geändert wurde, und behält die Reihenfolge", () => {
    const b = start(), [e, z] = b.kapitel.map((k) => k.id), weg = um(b, (x) => { x.kapitel = x.kapitel.filter((k) => k.id !== e && k.id !== z); }), t = um(b, (x) => { x.kapitel[1].text = "Drei und mehr."; }), r = zusammen(b, weg, t);
    expect(r.kapitel.map((k) => k.id)).not.toContain(e); expect(r.kapitel.map((k) => k.id)).toContain(z);
    const dreh = um(b, (x) => { x.kapitel.reverse(); }), neu = um(b, (x) => { x.kapitel.splice(1, 0, { ...x.kapitel[0], id: "neu", titel: "Neu", text: "" }); }), l = zusammen(b, dreh, neu).kapitel.map((k) => k.id); expect(l.filter((x) => x !== "neu")).toEqual(dreh.kapitel.map((k) => k.id)); expect(l).toContain("neu");
  });
  it("gleiche Stände bleiben gleich, leer ist leer", () => { const b = start(); expect(duenn(zusammen(b, b, b))).toBe(duenn(b)); expect(hatInhalt(neueArbeit())).toBe(false); expect(hatInhalt(b)).toBe(true); });
  it("Interviews verlassen das Gerät erst, wenn sie als anonym bestätigt sind, Links nie", () => {
    const b = start(), u = (id: string, art: string, anonym?: boolean) => ({ id, name: `${id} Anna Geheim`, art, text: `Text ${id}`, kapitel: "", at: 0, ...(anonym && { anonym }) }); b.unterlagen = [u("int", "Material"), u("ano", "Material", true), u("leit", "Leitfaden")];
    b.freigaben = [{ room: "abcdef123456", key: "GEHEIM", owner: "o", token: "t", umfang: [], was: "", recht: "lesen", bis: 1, code: "1", fuer: "" }]; expect(b.unterlagen.map(bleibtHier)).toEqual([true, false, false]);
    expect(duenn(b)).not.toMatch(/int Anna|GEHEIM/); expect(duenn(b)).toContain("ano Anna"); expect([...teile(b).keys()]).toEqual(["u-ano", "u-leit"]);
  });
  it("hält gleichnamige neue Quellen und Bilder von zwei Geräten auseinander", () => {
    const b = start(), q = (id: string, titel: string) => ({ id, kuerzel: "Muster 2022", typ: "artikel", autoren: ["Muster, Eva"], jahr: "2022", titel }) as unknown as ReturnType<typeof neueArbeit>["quellen"][number], bild = (id: string) => ({ id, titel: "Modell", data: "data:image/png;base64,AA" }) as unknown as ReturnType<typeof neueArbeit>["bilder"][number];
    const m = um(b, (x) => { x.quellen.push(q("qm", "Hier")); x.bilder.push(bild("bm")); x.kapitel[0].text += "\nVom PC [vgl. Muster 2022, S. 3].\n[Bild: Modell]"; }), t = um(b, (x) => { x.quellen.push(q("qt", "Dort")); x.bilder.push(bild("bt")); x.kapitel[1].text += "\nVom Handy [Muster 2022].\n[Bild: Modell]"; }), r = zusammen(b, m, t);
    expect(Object.fromEntries(r.quellen.map((x) => [x.id, x.kuerzel]))).toEqual({ qm: "Muster 2022a", qt: "Muster 2022" }); expect(r.kapitel[0].text).toContain("[vgl. Muster 2022a, S. 3]"); expect(r.kapitel[1].text).toContain("[Muster 2022]");
    expect(Object.fromEntries(r.bilder.map((x) => [x.id, x.titel]))).toEqual({ bm: "Modell (2)", bt: "Modell" }); expect(r.kapitel[0].text).toContain("[Bild: Modell (2)]"); expect(r.kapitel[1].text).toContain("[Bild: Modell]");
  });
  it("erkennt auch einzelne Antworten als Inhalt", () => { const b = neueArbeit(); b.antworten.x = { text: "Meine Antwort", punkte: [] }; expect(hatInhalt(b)).toBe(true); const h = neueArbeit(); h.abgabeHaken = [1]; expect(hatInhalt(h)).toBe(true); });
  it("hält den Schreibzeiger an seiner Stelle", () => { expect(zeiger("abc def", "NEU abc def", 7)).toBe(11); expect(zeiger("abc def", "abc def NEU", 3)).toBe(3); expect(zeiger("abc def", "abc", 7)).toBeLessThanOrEqual(3); });
});
