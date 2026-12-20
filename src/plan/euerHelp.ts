/**
 * Erklärung „So funktioniert die EÜR“ mit eigenen kleinen Animationen (SVG).
 * Zahlen und Namen in den Bildern sind Beispiele.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt } from "../guide";

const coin = (x: number, y: number, c: string) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="5" fill="${c}" stroke="#0003"/>`;

/** 1: Einnahmen minus Ausgaben = Gewinn */
function svgIdea(): string {
  let t = txt(22, 22, "Einnahmen", 10, "#2e7d32", 700) + txt(104, 22, "Ausgaben", 10, "#c62828", 700) + txt(186, 22, "Gewinn", 10, "#0b5cad", 700);
  // Münzen fallen nacheinander auf die Stapel
  for (let i = 0; i < 5; i++) {
    const y = 112 - i * 9, at = 0.05 + i * 0.07;
    t += `<g opacity="0">${anim("opacity", `0;0;1;1`, `0;${at};${at + 0.03};1`)}${move(`0 -40;0 -40;0 0;0 0`, `0;${at};${at + 0.06};1`)}${coin(46, y, "#66bb6a")}</g>`;
  }
  for (let i = 0; i < 3; i++) {
    const y = 112 - i * 9, at = 0.4 + i * 0.07;
    t += `<g opacity="0">${anim("opacity", `0;0;1;1`, `0;${at};${at + 0.03};1`)}${move(`0 -40;0 -40;0 0;0 0`, `0;${at};${at + 0.06};1`)}${coin(128, y, "#ef5350")}</g>`;
  }
  t += txt(84, 100, "−", 22, "#555", 700) + txt(162, 100, "=", 22, "#555", 700);
  for (let i = 0; i < 2; i++) t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.72;0.76;1")}${coin(206, 112 - i * 9, "#42a5f5")}</g>`;
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.8;0.85;1")}<rect x="170" y="124" width="74" height="18" rx="9" fill="#0b5cad"/>${txt(181, 137, "Gewinn", 10, "#fff", 700)}</g>`;
  return svgFrame(t, "Einnahmen minus Ausgaben ergibt den Gewinn");
}

/** 2: Es zählt der Zahlungstag */
function svgPaid(): string {
  const box = (x: number, year: string, c: string) => `<rect x="${x}" y="30" width="104" height="86" rx="8" fill="#fff" stroke="${c}" stroke-width="2"/><rect x="${x}" y="30" width="104" height="20" rx="8" fill="${c}"/>${txt(x + 34, 45, year, 11, "#fff", 700)}`;
  let t = box(18, "EÜR 2026", "#607d8b") + box(138, "EÜR 2027", "#0b5cad");
  // Rechnung im Dezember geschrieben
  t += `<g>${move("0 0;0 0;120 0;120 0", "0;0.45;0.75;1")}<rect x="34" y="60" width="72" height="44" rx="4" fill="#fffde7" stroke="#f9a825"/>${txt(40, 74, "Rechnung", 9, "#6d4c41", 700)}${txt(40, 87, "vom 20.12.", 9, "#6d4c41")}<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.5;0.55;1")}${txt(40, 99, "bezahlt 05.01.", 9, "#2e7d32", 700)}</g></g>`;
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.42;0.46;1")}<path d="M112 22 q14 -14 28 0" fill="none" stroke="#2e7d32" stroke-width="2" marker-end="url(#ah)"/>${txt(96, 14, "Geld kommt erst im Januar", 8.5, "#2e7d32", 600)}</g>`;
  t += `<defs><marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#2e7d32"/></marker></defs>`;
  t += txt(30, 136, "Maßgeblich ist der Tag, an dem das Geld fließt.", 9, "#333", 600);
  return svgFrame(t, "Eine Rechnung vom Dezember, die im Januar bezahlt wird, gehört ins neue Jahr");
}

/** 3: Beleg lesen, prüfen, bestätigen */
function svgReceipt(): string {
  let t = `<rect x="94" y="56" width="152" height="74" rx="6" fill="#fff" stroke="#c9ced6"/>`;
  t += txt(102, 70, "Datum      Beleg       Netto", 8.5, "#555", 700);
  t += `<rect x="98" y="78" width="144" height="18" rx="3" fill="#f6f7f9"/>${txt(102, 90, "05.01.    RE-117    1.200,00", 8.5, "#333")}`;
  // neue Zeile erscheint gelb und wird nach „Geprüft“ normal
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.38;0.42;1")}<rect x="98" y="100" width="144" height="18" rx="3" fill="#fff3c4">${anim("fill", "#fff3c4;#fff3c4;#e8f5e9;#e8f5e9", "0;0.78;0.8;1")}</rect>${txt(102, 112, "14.03.    LI-4711    1.200,00", 8.5, "#333")}</g>`;
  t += `<g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.45;0.5;0.78;0.82")}<rect x="200" y="122" width="44" height="16" rx="4" fill="#f0a030"/>${txt(205, 134, "Geprüft", 8.5, "#1b1406", 700)}</g>`;
  // PDF fliegt in die Tabelle
  t += `<g>${move("0 0;0 0;110 50;110 50", "0;0.12;0.36;1")}<g opacity="1">${anim("opacity", "1;1;0;0", "0;0.34;0.38;1")}<path d="M18 14 h38 l12 12 v44 h-50 z" fill="#fff" stroke="#c62828" stroke-width="1.5"/><rect x="18" y="46" width="50" height="14" fill="#c62828"/>${txt(30, 57, "PDF", 9, "#fff", 700)}</g></g>`;
  t += txt(14, 98, "nur im Browser", 8.5, "#2e7d32", 600) + txt(14, 110, "gelesen – nichts", 8.5, "#2e7d32", 600) + txt(14, 122, "hochgeladen", 8.5, "#2e7d32", 600);
  t += `<g>${move("40 140;40 140;222 130;222 130;240 145", "0;0.5;0.68;0.8;1")}${CURSOR}</g>` + ripple(222, 130, 0.72);
  return svgFrame(t, "PDF-Beleg wird gelesen, die Zeile ist gelb bis du Geprüft antippst");
}

/** 4: Ergebnis als PDF, Werte in die Anlage EÜR bei ELSTER */
function svgFiling(): string {
  let t = `<rect x="22" y="18" width="88" height="114" rx="5" fill="#fff" stroke="#c9ced6"/><rect x="22" y="18" width="88" height="7" rx="3" fill="#0b5cad"/>`;
  t += txt(30, 40, "EÜR 2026", 10, "#0b5cad", 700);
  for (let i = 0; i < 4; i++) t += `<rect x="30" y="${50 + i * 10}" width="${60 - (i % 2) * 18}" height="4" rx="2" fill="#dde3ea"/>`;
  t += `<rect x="30" y="96" width="72" height="22" rx="4" fill="#e8f5e9"/>${txt(35, 111, "Gewinn 12.480 €", 8.5, "#1b5e20", 700)}`;
  // Pfeil zu ELSTER
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.35;0.45;1")}<path d="M118 75 H150" stroke="#555" stroke-width="2" stroke-dasharray="4 3"/><path d="M150 69 L160 75 L150 81 Z" fill="#555"/></g>`;
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.5;0.6;1")}<rect x="166" y="40" width="80" height="70" rx="8" fill="#fff" stroke="#455a64" stroke-width="2"/>${txt(178, 62, "Anlage EÜR", 10, "#263238", 700)}${txt(178, 78, "über ELSTER", 9, "#455a64")}${txt(178, 94, "Werte eintragen", 9, "#455a64")}</g>`;
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.78;0.84;1")}<circle cx="236" cy="42" r="10" fill="#2e7d32"/><path d="M231 42 l4 4 l7 -8" fill="none" stroke="#fff" stroke-width="2.5"/></g>`;
  return svgFrame(t, "Die Übersicht als PDF ist die Grundlage für die Anlage EÜR, die über ELSTER abgegeben wird");
}

export interface EuerHelpCard { id: string; title: string; text: string; svg: () => string }

export const EUER_HELP: EuerHelpCard[] = [
  { id: "idee", title: "Worum geht's?", svg: svgIdea,
    text: "Die EÜR zeigt, was dein Betrieb im Jahr verdient hat: Alles, was reinkam, minus alles, was du für den Betrieb ausgegeben hast. Das Ergebnis ist dein Gewinn – darauf rechnet das Finanzamt die Steuer. Eine Bilanz brauchst du dafür nicht." },
  { id: "datum", title: "Es zählt der Zahltag", svg: svgPaid,
    text: "Entscheidend ist, wann das Geld wirklich geflossen ist – nicht, wann die Rechnung geschrieben wurde. Eine Rechnung vom Dezember, die im Januar bezahlt wird, gehört ins neue Jahr. Deshalb fragt die Tabelle nach dem Zahlungsdatum." },
  { id: "belege", title: "Belege einlesen", svg: svgReceipt,
    text: "Eigene Rechnungen holst du mit einem Klick dazu. Eingangs- und Ausgangsrechnungen als PDF liest die Seite direkt im Browser – nichts wird hochgeladen oder gespeichert. Erkanntes ist gelb, bis du es mit dem Beleg verglichen und „Geprüft“ gedrückt hast." },
  { id: "abgabe", title: "Ergebnis und Abgabe", svg: svgFiling,
    text: "Ist alles vollständig, speicherst du die Übersicht als PDF mit deinem Logo. Beim Finanzamt gibst du die amtliche „Anlage EÜR“ elektronisch über ELSTER ab – die Zahlen dafür hast du jetzt sauber beisammen." },
];

/** Kurze Merkpunkte unter den Karten */
export const EUER_TIPS: string[] = [
  "Umsatzsteuer: Die Steuer, die du von Kunden bekommst, zählt als Einnahme. Die Steuer, die du beim Einkauf zahlst (Vorsteuer), und deine Zahlungen ans Finanzamt zählen als Ausgabe. Das rechnet die Übersicht automatisch.",
  "Kleinunternehmer (§ 19 UStG): ohne Umsatzsteuer – du trägst einfach den bezahlten Betrag ein.",
  "Anschaffungen bis 800 € netto zählen sofort als Ausgabe, teurere werden über mehrere Jahre abgeschrieben.",
  "Geschäftsessen zählen zu 70 %, Geschenke an Geschäftspartner nur bis 50 € pro Person und Jahr.",
  "Bewahre die Original-Belege auf – Buchungsbelege 8 Jahre, Bücher und Aufzeichnungen 10 Jahre.",
];
