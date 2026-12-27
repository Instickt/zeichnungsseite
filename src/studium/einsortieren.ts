/**
 * „Alles hochladen“: viele Dateien auf einmal lesen, erkennen, was sie sind, und an die richtige Stelle legen.
 * Feste Regeln, keine KI. Alles bleibt auf dem Gerät. Nichts landet ohne Bestätigung in der Arbeit.
 */
import { erkenne, type Vorgabe } from "./leitfaden";
import { ausRis, doiAus, leereQuelle, type Fund } from "./literatur";
import { absaetze, heute, neueId, nummeriere, woerter, type Arbeit, type Bild, type Frage, type Info, type Kapitel, type Modul } from "./modell";
import { seitenVon } from "./pruefung";
import { behalte, type Kommentar } from "./word";
import { kuerzelFuer } from "./zitate";

export const ARTEN = {
  arbeit: "Teil meiner Arbeit", expose: "Exposé oder Idee", leitfaden: "Leitfaden der Hochschule", literatur: "Fachliteratur zum Lesen", quellenliste: "Liste mit Quellen",
  noten: "Noten und Prüfungen", rueckmeldung: "Rückmeldung zur Arbeit", notizen: "Eigene Notizen", material: "Material, z. B. Interview", bild: "Bild", nicht: "Weglassen",
} as const;
export type Art = keyof typeof ARTEN;
export type Eintrag = Fund & { buchstabe?: string };
export interface Doku {
  id: string; name: string; at: number; art: Art; sicher: boolean; warum: string; fehler: string; hinweise: string[];
  text: string; seiten: string[]; vorn: string; titel: string; kapitel: Kapitel[]; kommentare: Kommentar[]; bilder: Omit<Bild, "id" | "quelle">[]; vorgaben: Vorgabe[]; module: Modul[]; quellen: Eintrag[]; /** Zeilen aus dem Literaturverzeichnis, die sich nicht zerlegen ließen */ rest: string[];
  info: Partial<Info>; frage: Partial<Frage>; weg: Arbeit["methode"]["weg"];
  /** abgewählte Einzelheiten, z. B. „info.name“ */
  ohne: string[]; /** eigene Wahl je Kapitel: Kapitel-Id, „neu“ oder „weg“ */ wahl: Record<string, string>; /** Gliederung dieser Datei übernehmen */ gliederung: boolean; /** Kapitel für Material */ zu: string;
}
export const leereDoku = (name: string, at = 0): Doku => ({ id: neueId(), name, at, art: "nicht", sicher: false, warum: "", fehler: "", hinweise: [], text: "", seiten: [], vorn: "", titel: "", kapitel: [], kommentare: [], bilder: [], vorgaben: [], module: [], quellen: [], rest: [], info: {}, frage: {}, weg: "", ohne: [], wahl: {}, gliederung: false, zu: "" });

/* ---------- Angaben herauslesen ---------- */
const MON = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
export function datumAus(t: string): string {
  const m = /(\d{1,2})\.\s*(\d{1,2}|\p{L}{3,9})\.?\s*(20\d\d)/u.exec(t), mo = m && (/\d/.test(m[2]) ? Number(m[2]) : MON.findIndex((x) => x.startsWith(m[2].toLowerCase())) + 1);
  if (!m || !mo || mo > 12 || Number(m[1]) > 31 || !Number(m[1])) return "";
  return `${m[3]}-${String(mo).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}
const NAME = "((?:(?:Prof|Dr|Dipl|rer|nat|phil|habil|med|Ing|M|B|A|Sc)\\.?[ -]*)*\\p{Lu}[\\p{L}'’-]+(?: (?:von|van|de|zu|\\p{Lu}[\\p{L}'’.-]*)){1,4})";
/** Titelblatt lesen */
export function infoAus(vorn: string, titel = "", jetzt = heute()): Partial<Info> {
  const t = vorn.slice(0, 5000), zeilen = t.split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 40), o: Partial<Info> = {};
  const nimm = (k: "name" | "betreuung" | "zweit" | "matrikel" | "studiengang", r: RegExp) => { const m = r.exec(t); if (m) o[k] = m[1].replace(/\s+/g, " ").trim(); };
  nimm("name", new RegExp(`(?:[Vv]orgelegt von|[Vv]erfasst von|[Ee]ingereicht von|Verfasser(?:in)?|Autor(?:in)?|(?<!\\p{L})Name|Vor- und Nachname)\\s*:?\\s*(?:Frau |Herrn? )?${NAME}`, "u"));
  nimm("betreuung", new RegExp(`(?:Erstprüfer(?:in)?|Erstgutachter(?:in)?|Betreuer(?:in)?|Betreuende[rn]? (?:Dozent(?:in)?|Professor(?:in)?)|Betreuung|Betreut (?:von|durch))\\s*:?\\s*${NAME}`, "u"));
  nimm("zweit", new RegExp(`(?:Zweitprüfer(?:in)?|Zweitgutachter(?:in)?|Zweitbetreuer(?:in)?)\\s*:?\\s*${NAME}`, "u"));
  nimm("matrikel", /Matrikel(?:nummer|[- ]?Nr\.?)?\s*:?\s*(\d{5,10})/i); nimm("studiengang", /(?:Studiengang|Studienfach)\s*:?[ \t]*\n?\s*([^\n]{3,80})/i);
  const hs = zeilen.find((x) => x.length < 90 && /(universität|hochschule|university|akademie)/i.test(x) && !/leitfaden|richtlinie|prüf/i.test(x)); if (hs) o.hochschule = hs;
  const art = /(Bachelor|Master|Haus|Seminar|Projekt|Diplom)[- ]?(?:arbeit|thesis)/i.exec(t); if (art) o.art = `${art[1][0].toUpperCase()}${art[1].slice(1).toLowerCase()}arbeit`; else if (/praktikumsbericht/i.test(t)) o.art = "Praktikumsbericht";
  const ab = datumAus(/(?:abgabe(?:datum|termin|frist)?|eingereicht am|abzugeben (?:bis|am))[^\d]{0,30}(\d[^\n]{5,22})/i.exec(t)?.[1] ?? ""); if (ab >= jetzt) o.abgabe = ab;
  const kq = datumAus(/kolloquium[^\d\n]{0,30}(\d[^\n]{5,22})/i.exec(t)?.[1] ?? ""); if (kq >= jetzt) o.kolloquium = kq;
  const th = /(?:thema|titel)(?: der (?:arbeit|bachelorarbeit|masterarbeit))?\s*:\s*\n?[„"]?([^\n“"]{10,250})/i.exec(t)?.[1].trim();
  const frei = zeilen.filter((x) => x.length >= 20 && x.length < 260 && !/universität|hochschule|fakultät|fachbereich|studiengang|matrikel|vorgelegt|erlangung|prüfer|gutachter|betreu|abgabe|eingereicht|(?:bachelor|master|haus)[- ]?(?:arbeit|thesis)|@|straße|verfasser|\d{5}|semester|thema/i.test(x)).sort((x, y) => y.length - x.length)[0];
  const n = titel.length >= 10 && !/^(microsoft word|dokument|unbenannt)/i.test(titel) ? titel : th ?? (o.name || o.matrikel || o.art ? frei : ""); if (n) o.titel = n.replace(/\s+/g, " ");
  return o;
}
export function frageAus(text: string): Partial<Frage> {
  const t = text.replace(/\s+/g, " "), o: Partial<Frage> = {};
  const m = /(?:forschungsfrage|leitfrage|zentrale frage|fragestellung)[^?]{0,300}?[:„"“.]\s*[„"“]?(\p{Lu}[^?.!:]{15,300}\?)/iu.exec(t) ?? /((?:Welche[nrs]?|Wie|Inwiefern|Inwieweit|Warum|Was)\s[^?.!:]{25,300}\?)/u.exec(t); if (m) o.frage = m[1].trim();
  const th = /(?:^|\s)Thema\s*:\s*([^.;:]{5,150})/u.exec(t); if (th) o.thema = th[1].trim();
  return o;
}
/** Noten aus einem Notenspiegel: je Zeile Name, Punkte, Note in beliebiger Reihenfolge */
export function moduleAus(zeilen: string[]): Modul[] {
  const out: Modul[] = [], kopf = zeilen.find((z) => /note/i.test(z) && /ects|leistungspunkte|\blp\b|\bcp\b|credits|punkte/i.test(z)) ?? "", noteZuerst = !kopf || kopf.search(/note/i) < kopf.search(/ects|leistungspunkte|\blp\b|\bcp\b|credits|punkte/i);
  for (const z of zeilen) {
    const m = /^\s*(?:(?=\S*\d)[\w./-]{2,14}\s+)?(\p{L}[^\t;|]*?[\p{L}).])[\t ;|]+(?=[\d(]|BE\b|bestanden)(.+)$/iu.exec(z); if (!m || m[1].length < 3 || /^(gesamt|summe|durchschnitt|seite|datum|matrikel|wintersemester|sommersemester|wise|sose|geboren|stand|semester|notenschnitt|ects|abschluss)/i.test(m[1])) continue;
    const rest = m[2].replace(/\d{1,2}\.\d{1,2}\.\d{2,4}/g, " ").replace(/\b(?:WS|SS|WiSe|SoSe)\s*\d{2,4}(?:\/\d{2,4})?/gi, " ").replace(/\b20\d\d(?:\/\d{2,4})?\b/g, " ");
    const zahlen = [...rest.matchAll(/(?<![\d,.])(\d{1,2}(?:[.,]\d{1,2})?)(?![\d,.]*\d)/g)].map((x) => x[1].replace(".", ",")), ist = (x: string) => /^(?:[1-3],[037]0?|4,00?|5,00?)$/.test(x);
    const noten = zahlen.filter(ist), note = noten.length > 1 && !noteZuerst ? noten[noten.length - 1] : noten[0] ?? "", i = zahlen.indexOf(note), ects = zahlen.filter((_, j) => j !== i).map((x) => Number(x.replace(",", "."))).find((n) => n >= 1 && n <= 30);
    if (!ects || (!note && !/bestanden|\bBE\b/i.test(rest))) continue;
    out.push({ id: neueId(), name: m[1].replace(/\s+/g, " ").trim(), ects, note: note.slice(0, 3), zaehlt: true, bestanden: note ? Number(note.replace(",", ".")) <= 4 : !/nicht bestanden/i.test(rest) });
  }
  return out;
}

/* ---------- Literaturverzeichnis ---------- */
function autorenAus(t: string): string[] {
  const s = t.replace(/\((?:Hrsg|Hg|Eds?)\.?\)/gi, "").replace(/\bet al\.?|\bu\. ?a\./gi, "").replace(/\s*(?:&|\bund\b|\band\b)\s*/g, "; ").replace(/,\s*;/g, ";").trim();
  return s.split(/\s*[;/]\s*/).filter(Boolean).flatMap((x) => { const l = [...x.matchAll(/(\p{L}[\p{L}'’ -]*?),\s*((?:\p{Lu}\.[ -]?)+|\p{Lu}[\p{L}-]+(?:\s\p{Lu}[\p{L}]*\.?)*)(?=,|$)/gu)].map((m) => `${m[1].trim()}, ${m[2].trim()}`); return l.length ? l : [x.replace(/[.,\s]+$/, "")]; }).filter((x) => x.length > 1).map((x) => x.replace(/((?:^|[ ,.-])\p{Lu})$/u, "$1."));
}
export function eintragAus(zeile: string): Eintrag | null {
  const z = zeile.replace(/^\[\d+\]\s*|^[•\-–]\s*/, "").replace(/\s+/g, " ").trim(), m = /^(.{2,300}?)[,.]?\s*\((\d{4}|o\. ?J\.)([a-z])?(?:, [^)]*)?\)\s*[.:,]?\s*(.{5,})$/.exec(z); if (!m) return null;
  const q: Eintrag = { ...leereQuelle(), autoren: autorenAus(m[1]), jahr: /\d/.test(m[2]) ? m[2] : "", notiz: `Übernommen aus deiner Datei: ${z}` }; if (m[3]) q.buchstabe = m[3];
  let r = m[4]; q.doi = doiAus(r); q.url = q.doi ? "" : /https?:\/\/[^\s<>"]+/.exec(r)?.[0].replace(/[.,;)]+$/, "") ?? "";
  r = r.replace(/(?:DOI:?\s*)?(?:https?:\/\/\S+|10\.\d{4,9}\/\S+)/gi, "").replace(/[([]?(?:Online|Abgerufen|Zugriff|Zugegriffen|Letzter (?:Zugriff|Abruf)|Verfügbar unter|Abruf)\b[^\d]{0,25}(?:\d{1,2}\.\s?(?:\d{1,2}\.|\p{L}+)\s?\d{4})?[)\]]?\.?/giu, "").trim();
  const t = /^(.+?)(?:,? in:?\s+(?=\p{Lu})|[?!]\s+|(?<!\d)\.\s+(?:In:?\s+)?(?=\p{Lu}|\d)(?![^(]*\)))(.*)$/u.exec(r); q.titel = (t ? t[1] + (/[?!]/.test(r[t[1].length] ?? "") ? r[t[1].length] : "") : r).replace(/[.,\s]+$/, ""); const c = t?.[2].trim() ?? "", imBuch = /\bIn:?\s+\p{Lu}/u.test(r) && /\(S\. |Hrsg/.test(r);
  const j = /^(.+?),?\s*(?:Bd\.|Jg\.|Vol\.)?\s*(\d{1,4})\s*(?:\((\d[^)]*)\)|,?\s*(?:Nr\.|H\.|Heft|No\.)\s*(\d+))?,?\s*(?:(?:S\.|pp?\.)\s*)?(\d+\s*[–-]\s*\d+)?/.exec(c);
  const s = /(?:S\.|pp\.)\s*(\d+\s*[–-]\s*\d+)/.exec(c);
  if (imBuch) { q.typ = "beitrag"; q.zeitschrift = c.split(/\s*\(S\.|, S\./)[0].trim(); q.seiten = s?.[1] ?? ""; q.verlag = /\)\.\s*([^.]{2,80})\.?$/.exec(c)?.[1] ?? ""; }
  else if (j && j[1].length > 2 && (j[3] || j[4] || j[5]) && !/auflage|aufl\./i.test(c.slice(0, j[0].length + 8))) { q.typ = "artikel"; q.zeitschrift = j[1].replace(/,$/, ""); q.band = j[2]; q.heft = j[3] ?? j[4] ?? ""; q.seiten = (j[5] ?? "").replace(/\s*-\s*/, "–"); }
  else { q.typ = q.url && !c ? "web" : "buch"; const o = /^([^:.]{2,40}):\s*(.+?)\.?$/.exec(c); q.ort = o ? o[1] : ""; q.verlag = (o ? o[2] : c).replace(/\.$/, "").slice(0, 200); if (q.typ === "web") q.abruf = datumAus(z.slice(m[1].length + 7)); }
  return q.titel.length > 2 && q.autoren.length ? q : null;
}
/** `ganze` = jede Zeile ist ein ganzer Eintrag (Word); sonst können Einträge umgebrochen sein (PDF) */
export function quellenLesen(text: string, ganze = false): { quellen: Eintrag[]; rest: string[] } {
  const l: string[] = [], quellen: Eintrag[] = [], rest: string[] = [];
  for (const z of text.split("\n").map((x) => x.trim()).filter(Boolean)) { if (ganze || !l.length || /^(?:\[\d+\]\s*)?[\p{Lu}][^()]{1,250}\((?:\d{4}|o\. ?J\.)/u.test(z)) l.push(z); else l[l.length - 1] += `${/-$/.test(l[l.length - 1]) ? "" : " "}${z}`; }
  for (const z of l) { const q = eintragAus(z); if (q) quellen.push(q); else rest.push(z); }
  return { quellen, rest };
}
export const quellenAus = (text: string): Eintrag[] => quellenLesen(text).quellen;
const nachname = (a: string): string => a.split(",")[0].trim().toLowerCase();
/** (Muster, 2022, S. 31) im Text mit der passenden Quelle verbinden; nur wenn sie eindeutig ist */
export function verbinde(text: string, quellen: { kuerzel: string; autoren: string[]; jahr: string }[]): { text: string; zahl: number; offen: number } {
  let zahl = 0, offen = 0;
  const t = text.replace(/\((vgl\.\s|siehe\s)?([^()\d;]{2,90}?),?\s+(\d{4})([a-z])?(?:\s*[,:]\s*(?:S\.|pp?\.)?\s*(\d+(?:\s*[–-]\s*\d+)?(?:\s*ff?\.?)?))?\)/giu, (ganz, v: string | undefined, wer: string, jahr: string, b = "", s = "") => {
    if (!/^[\p{Lu}]|^(?:von|van|de)\s/u.test(wer.trim())) return ganz;
    const n = nachname(wer.split(/\s*(?:&|\/|,|\bund\b|\band\b|\bet al)/)[0]), p = quellen.filter((q) => nachname(q.autoren[0] ?? "") === n && q.jahr === jahr && (b ? q.kuerzel.endsWith(jahr + b) : true));
    if (p.length !== 1) { offen++; return ganz; } zahl++; return `[${v ? "vgl. " : ""}${p[0].kuerzel}${s ? `, S. ${s}` : ""}]`;
  });
  return { text: t, zahl, offen };
}

/* ---------- Kapitel zuordnen ---------- */
const GRUPPEN: [RegExp, RegExp][] = [
  [/einleitung|einführung|problemstellung/i, /ziel (?:dieser|der) arbeit|aufbau der arbeit|gliedert sich|gewinnt an bedeutung|an bedeutung gewonnen|forschungsfrage/gi],
  [/theor|grundlagen|stand der forschung|hintergrund|begriff|literatur/i, /wird (?:im folgenden )?verstanden|definition|definier|nach \p{Lu}\p{L}+ \(\d{4}|theorie|modell/giu],
  [/method|vorgehen|forschungsdesign|untersuchungsdesign/i, /stichprobe|fragebogen|leitfadeninterview|erhebung|inhaltsanalyse|teilnehmende|gütekriterien|operationalis/gi],
  [/ergebnis|auswertung|resultat|befund/i, /prozent der|% der|der befragten|\bn ?= ?\d|mittelwert|signifikan|die befragten/gi],
  [/diskussion|interpretation|einordnung/i, /limitation|einschränkend|stimmt mit|widerspr|lässt sich (?:damit|dadurch) erklären|implikation/gi],
  [/fazit|schluss|ausblick|zusammenfassung/i, /zusammenfassend|abschließend|künftige forschung|ausblick|lässt sich festhalten/gi],
];
const glatt = (t: string): string => t.toLowerCase().replace(/^\d+(\.\d+)*\.?\s*/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function passendes(titel: string, liste: Kapitel[]): Kapitel | null {
  const t = glatt(titel); if (!t) return null; const gleich = liste.find((k) => glatt(k.titel) === t); if (gleich) return gleich;
  const g = GRUPPEN.find(([r]) => r.test(t)), haupt = liste.filter((k) => k.ebene === 1); return (g && haupt.find((k) => g[0].test(k.titel))) || null;
}
/** Text ohne Überschrift: Dateiname zuerst, dann typische Wörter */
export function rate(name: string, text: string, liste: Kapitel[]): Kapitel | null {
  const n = name.replace(/\.\w+$/, "").replace(/[_-]+/g, " "), direkt = passendes(n, liste) ?? liste.find((k) => glatt(k.titel).length > 4 && glatt(n).includes(glatt(k.titel))); if (direkt) return direkt;
  const p = GRUPPEN.map(([r, w]) => ({ r, n: (text.match(w) ?? []).length })).sort((x, y) => y.n - x.n); return p[0].n >= 2 && p[0].n > p[1].n ? liste.find((k) => k.ebene === 1 && p[0].r.test(k.titel)) ?? null : null;
}

/* ---------- Was ist das? ---------- */
const VERZ = /^(literatur(?:verzeichnis)?|quellen(?:verzeichnis)?|bibliogra(?:ph|f)ie|references)$/i, WEG = /^(?:inhalt|inhaltsverzeichnis|abbildungsverzeichnis|tabellenverzeichnis|.*(?:eigenständigkeits|selbstständigkeits|selbständigkeits)erklärung|eidesstattliche.*|ehrenwörtliche.*)$/i;
/** `d` ist gelesen (Text, Kapitel …); hier werden Art und Angaben bestimmt */
export function erkunde(d: Doku, typ: "word" | "pdf" | "text"): Doku {
  const n = d.name.toLowerCase().replace(/[_-]+/g, " "), t = d.text, anfang = t.slice(0, 5000), erste = (d.seiten[0] ?? "") + (d.seiten[1] ?? ""), p: Partial<Record<Art, number>> = {}, plus = (a: Art, x: number) => { p[a] = (p[a] ?? 0) + x; };
  const verz = d.kapitel.filter((k) => VERZ.test(k.titel.trim())); { const l = verz.map((k) => quellenLesen(k.text, typ === "word")); d.quellen = l.flatMap((x) => x.quellen); d.rest = d.quellen.length ? l.flatMap((x) => x.rest) : []; }
  if (verz.length && !d.quellen.length) d.hinweise.push("Das Literaturverzeichnis konnte ich nicht in einzelne Quellen zerlegen. Es bleibt als Kapitel stehen, trag die Quellen bitte von Hand ein.");
  Object.assign(d, behalte(d.kapitel, d.kommentare, (k) => !WEG.test(k.titel.trim()) && !(VERZ.test(k.titel.trim()) && d.quellen.length)));
  const bekannt = d.kapitel.filter((k) => GRUPPEN.some(([r]) => r.test(k.titel))).length, zeilen = d.seiten.flatMap((s) => s.split("\n")); d.module = moduleAus(zeilen); d.vorgaben = erkenne(d.seiten);
  if (/noten|leistungs(?:übersicht|nachweis|spiegel)|transcript|studienverlauf/.test(n)) plus("noten", 4); if (/notenspiegel|leistungsübersicht|transcript of records|notenübersicht/i.test(anfang)) plus("noten", 3); if (d.module.length >= 3) plus("noten", 3);
  if (/leitfaden|richtlinie|merkblatt|vorgaben|hinweise (?:zur|zum|für)|prüfungsordnung/.test(n)) plus("leitfaden", 4); if (/leitfaden|richtlinie|hinweise zur (?:anfertigung|erstellung|gestaltung)|merkblatt/i.test(anfang.slice(0, 1500)) && !/interviewleitfaden/i.test(n + anfang.slice(0, 1500))) plus("leitfaden", 3); if (d.vorgaben.length >= 3) plus("leitfaden", 2);
  if (/expos[eé]|disposition|proposal/.test(n)) plus("expose", 5); if (/expos[eé]/i.test(anfang.slice(0, 600))) plus("expose", 4);
  if (/feedback|rückmeldung|gutachten|anmerkungen/.test(n)) plus("rueckmeldung", 5);
  if (/notiz|ideen|gedanken|brainstorm|stichpunkte/.test(n)) plus("notizen", 5); if (typ === "text") plus("notizen", 2);
  if (/transkript|interview|fragebogen|umfrage|praktikum|protokoll|einwilligung|auswertung/.test(n)) plus("material", 4); if ((t.match(/^(?:I|B|IP|B\d|Interviewer(?:in)?|Befragte[r]?)\s?:/gm) ?? []).length >= 4) plus("material", 4);
  if (typ === "pdf") { if (doiAus(erste)) plus("literatur", 3); if (/\babstract\b|keywords|schlüsselwörter/i.test(erste)) plus("literatur", 2); if (/\bISSN\b|\bISBN\b|\bjournal\b|\bvol\. ?\d|zeitschrift für|verlag/i.test(erste)) plus("literatur", 2); if (/\b(?:19|20)\d\d\b/.test(n)) plus("literatur", 1); }
  if (typ === "word") plus("arbeit", 1); if (/einleitung|theorie|methodik|kapitel|bachelorarbeit|masterarbeit|thesis|hausarbeit|entwurf|fassung|fazit|diskussion/.test(n)) plus("arbeit", 3); if (bekannt >= 3) plus("arbeit", 4); else if (bekannt) plus("arbeit", 1);
  d.info = infoAus(d.vorn || (d.kapitel.length ? "" : erste || anfang), d.titel); if (d.info.matrikel || (d.info.name && d.info.art)) plus("arbeit", 3);
  if (typ === "word" && d.quellen.length >= 3 && !d.kapitel.some((k) => k.text)) plus("quellenliste", 6); else if (/literaturverzeichnis|quellen|literaturliste/.test(n)) { if (!d.quellen.length) { const r = quellenLesen(t, typ !== "pdf"); d.quellen = r.quellen; d.rest = r.quellen.length ? r.rest : []; } if (d.quellen.length) plus("quellenliste", 5); }
  const l = (Object.entries(p) as [Art, number][]).sort((x, y) => y[1] - x[1]), [a, b] = l; d.art = a && a[1] >= 2 ? a[0] : typ === "pdf" ? "material" : "arbeit"; d.sicher = !!a && a[1] >= 4 && a[1] - (b?.[1] ?? 0) >= 2;
  d.frage = d.art === "arbeit" || d.art === "expose" || d.art === "notizen" ? frageAus(d.art === "arbeit" ? d.kapitel.filter((k) => GRUPPEN[0][0].test(k.titel)).map((k) => k.text).join(" ") || t.slice(0, 20000) : t) : {};
  const me = d.kapitel.filter((k) => GRUPPEN[2][0].test(k.titel)).map((k) => k.text).join(" ") || (d.art === "expose" ? t : ""); d.weg = /interview/i.test(me) ? "interview" : /fragebogen|umfrage|befragung/i.test(me) ? "umfrage" : /literaturarbeit|literaturrecherche|literature review/i.test(me) ? "literatur" : "";
  if (d.rest.length) d.hinweise.push(`${d.rest.length} ${d.rest.length === 1 ? "Zeile" : "Zeilen"} aus dem Literaturverzeichnis konnte ich nicht zerlegen, zum Beispiel „${d.rest[0].slice(0, 80)}“. Sie ${d.rest.length === 1 ? "kommt" : "kommen"} zu deinen Unterlagen.`);
  if (!t.trim()) { d.art = "nicht"; d.sicher = true; d.fehler = typ === "pdf" ? "Diese PDF ist eingescannt und enthält nur Bilder von Seiten. Den Text darin kann ich nicht lesen." : "In dieser Datei steht kein Text."; }
  return d;
}
/** Angaben zu einem Fachartikel aus dem PDF selbst; mit DOI werden sie genauer nachgeschlagen */
export function quelleAusPdf(d: Doku, autor: string): Eintrag {
  const q: Eintrag = leereQuelle(), s = d.seiten.slice(0, 3).join("\n"); q.doi = doiAus(s); q.typ = /\bISBN\b/.test(s) ? "buch" : "artikel";
  q.titel = d.titel.length >= 8 && !/\.(docx?|pdf|indd|qxd)$|^microsoft word|^untitled/i.test(d.titel) ? d.titel : (d.seiten[0] ?? "").split("\n").map((x) => x.trim()).filter((x) => x.length > 15 && x.length < 220 && !/doi|issn|vol\.|www\.|http|journal|zeitschrift|copyright|©/i.test(x))[0] ?? d.name.replace(/\.pdf$/i, "");
  q.autoren = autor ? autor.split(/\s*;\s*|\s+(?:and|und|&)\s+/).map((x) => (x.includes(",") ? x : x.replace(/^(.*)\s(\S+)$/, "$2, $1"))).filter(Boolean) : []; q.jahr = /©\s*((?:19|20)\d\d)|\(((?:19|20)\d\d)\)|\b((?:19|20)\d\d)\b/.exec(s)?.slice(1).find(Boolean) ?? /(?:19|20)\d\d/.exec(d.name)?.[0] ?? "";
  q.kurz = (/(?:abstract|zusammenfassung)\s*[:.]?\s*([\s\S]{100,1800}?)(?=\n\s*(?:keywords|schlüsselwörter|schlagw|1\.?\s+\p{Lu}|introduction|einleitung))/iu.exec(s)?.[1] ?? "").replace(/-\n/g, "").replace(/\s+/g, " ").trim(); return q;
}
/** gleiche Arbeit in mehreren Fassungen: nur die neueste nehmen */
export function doppelte(l: Doku[]): void {
  const s = (d: Doku) => new Set(d.kapitel.flatMap((k) => absaetze(k.text)).filter((x) => x.length > 60).map(glatt)), w = l.filter((d) => d.art === "arbeit").map((d) => ({ d, s: s(d) }));
  for (const x of w) for (const y of w) if (x !== y && x.d.art === "arbeit" && y.d.art === "arbeit" && x.s.size && (x.d.at < y.d.at || (x.d.at === y.d.at && (x.s.size < y.s.size || (x.s.size === y.s.size && l.indexOf(x.d) > l.indexOf(y.d))))) && [...x.s].filter((t) => y.s.has(t)).length / x.s.size > 0.5) { x.d.art = "nicht"; x.d.sicher = true; x.d.warum = `Sieht aus wie eine ältere Fassung von „${y.d.name}“.`; }
}

/* ---------- Ablegen ---------- */
/** Datei, deren Gliederung übernommen wird. Nur solange noch nichts geschrieben ist, sonst ginge Text verloren. */
export const gliedert = (a: Arbeit, l: Doku[]): Doku | undefined => (a.kapitel.some((k) => k.text.trim()) ? undefined : l.find((d) => d.art === "arbeit" && d.gliederung));
/** Gliederung, die nach dem Ablegen gilt */
export const kuenftig = (a: Arbeit, l: Doku[]): Kapitel[] => { const g = gliedert(a, l); return g ? ergaenzt(g.kapitel, a.kapitel) : a.kapitel; };
/** Eine halbfertige Arbeit hat noch nicht alle Kapitel: fehlende Hauptkapitel (z. B. Diskussion, Fazit) aus dem Plan an ihrer Stelle behalten */
function ergaenzt(neu: Kapitel[], plan: Kapitel[]): Kapitel[] {
  const o = [...neu]; let nach = -1;
  for (const p of plan.filter((k) => k.ebene === 1)) {
    const da = passendes(p.titel, o); if (da) { nach = o.indexOf(da); while (nach + 1 < o.length && o[nach + 1].ebene > 1) nach++; } else if (GRUPPEN.some(([r]) => r.test(p.titel))) o.splice(++nach, 0, p);
  }
  return o;
}
/** Seiten aus dem Plan übernehmen und auf Unterkapitel verteilen */
function seitenPlan(k: Kapitel[], plan: Kapitel[]): Kapitel[] {
  return k.map((x, i) => {
    const ist = Math.max(1, Math.round(seitenVon(x.text))); let h = i; while (h > 0 && k[h].ebene > 1) h--;
    const p = passendes(k[h].titel, plan)?.seiten ?? 0; let kinder = 0; for (let j = h + 1; j < k.length && k[j].ebene > 1; j++) kinder++;
    return { ...x, text: "", seiten: Math.max(ist, kinder ? (i === h ? 1 : Math.round((p - 1) / kinder)) : p) };
  });
}
export function zielVon(d: Doku, k: Kapitel, liste: Kapitel[]): string {
  const w = d.wahl[k.id]; if (w && (w === "neu" || w === "weg" || liste.some((x) => x.id === w))) return w;
  // Unterkapitel wandern mit ihrem Hauptkapitel, außer es gibt genau dieses schon
  if (k.ebene > 1 && d.kapitel.length > 1) return liste.find((x) => glatt(x.titel) === glatt(k.titel))?.id ?? "neu";
  const p = passendes(k.titel, liste) ?? (d.kapitel.length === 1 ? rate(d.name, k.text, liste) : null); return p?.id ?? "neu";
}
export const zuVon = (d: Doku, liste: Kapitel[]): string => (d.zu === "-" ? "" : liste.some((k) => k.id === d.zu) ? d.zu : rate(d.name, d.text, liste)?.id ?? liste.find((k) => (/fragebogen|einwilligung|interviewleitfaden/i.test(d.name) ? GRUPPEN[2] : /transkript|interview|auswertung/i.test(d.name) ? GRUPPEN[3] : GRUPPEN[0])[0].test(k.titel) && d.art === "material")?.id ?? "");
export interface Ablage { a: Arbeit; /** Kapitel mit neuem Text */ neu: Set<string>; bericht: { text: string; ziel: string }[] }
const mehr = (n: number, e: string, m: string): string => `${n} ${n === 1 ? e : m}`;
/** Reine Funktion: Arbeit mit den Dateien darin. Vorhandenes wird nie überschrieben, nur ergänzt. */
export function ablegen(alt: Arbeit, l: Doku[]): Ablage {
  const a = structuredClone(alt), neu = new Set<string>(), bericht: Ablage["bericht"] = [], sag = (text: string, ziel: string) => bericht.push({ text, ziel }), dran = l.filter((d) => d.art !== "nicht");
  let quellen = 0, module = 0, aufgaben = 0, gedanken = 0, bilder = 0, angaben = 0, verbunden = 0, offen = 0;
  // 1. Quellen zuerst, damit die Belege im Text sie finden
  const nimmQuelle = (e: Eintrag) => { const { buchstabe, ...q } = e; if (a.quellen.some((x) => (q.doi && x.doi.toLowerCase() === q.doi.toLowerCase()) || (glatt(x.titel) === glatt(q.titel) && x.jahr === q.jahr))) return; const da = a.quellen.map((x) => x.kuerzel), basis = kuerzelFuer(q, []); a.quellen.push({ ...structuredClone(q), kuerzel: buchstabe && !da.includes(basis + buchstabe) ? basis + buchstabe : kuerzelFuer(q, da) }); quellen++; };
  for (const d of dran) if (["arbeit", "expose", "literatur", "quellenliste"].includes(d.art) && !d.ohne.includes("quellen")) d.quellen.forEach(nimmQuelle);
  // 2. Gliederung
  const g = gliedert(a, dran);
  if (g) { a.kapitel = seitenPlan(kuenftig(a, dran), a.kapitel); sag(`Gliederung mit ${mehr(a.kapitel.length, "Kapitel", "Kapiteln")} nach „${g.name}“`, "gliederung"); }
  const liste = [...a.kapitel];
  const anhaengen = (k: Kapitel, t: string) => { const da = new Set(absaetze(k.text)), v = verbinde(t, a.quellen), n = absaetze(v.text).filter((x) => !da.has(x)); if (!n.length) return; verbunden += v.zahl; offen += v.offen; k.text += `${k.text && !k.text.endsWith("\n") ? "\n" : ""}${n.join("\n")}`; k.fertig = false; neu.add(k.id); };
  for (const d of dran) {
    // 3. Angaben nur in leere Felder
    const setze = <T extends object>(o: T, neuWerte: Partial<T>, art: string, leer: (k: keyof T) => boolean) => { for (const k of Object.keys(neuWerte) as (keyof T)[]) if (neuWerte[k] && !d.ohne.includes(`${art}.${String(k)}`) && leer(k) && o[k] !== neuWerte[k]) { o[k] = neuWerte[k]!; angaben++; } };
    if (d.art === "arbeit" || d.art === "expose") { setze(a.info, d.info, "info", (k) => !a.info[k] || (k === "art" && a.info.art === "Bachelorarbeit")); setze(a.frage, d.frage, "frage", (k) => !a.frage[k]); if (d.weg && !a.methode.weg && !d.ohne.includes("weg")) { a.methode.weg = d.weg; angaben++; } }
    else if (d.art === "notizen") setze(a.frage, d.frage, "frage", (k) => !a.frage[k]);
    // 4. Bilder, Titel müssen eindeutig sein
    const um = new Map<string, string>(); if (d.art === "arbeit" || d.art === "bild") for (const b of d.bilder) { if (a.bilder.some((x) => x.data === b.data)) { um.set(b.titel, a.bilder.find((x) => x.data === b.data)!.titel); continue; } let t = b.titel, n = 2; while (a.bilder.some((x) => x.titel === t)) t = `${b.titel} ${n++}`; um.set(b.titel, t); a.bilder.push({ ...b, titel: t, id: neueId(), quelle: "" }); bilder++; }
    if (d.art === "arbeit") {
      const stapel: { eigen: number; ziel: number }[] = []; let nach = a.kapitel.length - 1, w = 0;
      for (const k of d.kapitel) {
        const z = d === g ? k.id : zielVon(d, k, liste); if (z === "weg") continue;
        const text = k.text.replace(/^\[Bild: ([^\]\n]+)\]$/gm, (_, t: string) => `[Bild: ${um.get(t) ?? t}]`); while (stapel.length && stapel[stapel.length - 1].eigen >= k.ebene) stapel.pop();
        let ziel = z === "neu" ? undefined : a.kapitel.find((x) => x.id === z);
        if (!ziel) { const e = Math.min(3, stapel.length ? stapel[stapel.length - 1].ziel + 1 : 1) as 1 | 2 | 3; ziel = { id: k.id, ebene: e, titel: k.titel, text: "", seiten: Math.max(1, Math.round(seitenVon(k.text))), fertig: false }; while (e === 1 && nach + 1 < a.kapitel.length && a.kapitel[nach + 1].ebene > 1) nach++; a.kapitel.splice(++nach, 0, ziel); }
        else { nach = a.kapitel.indexOf(ziel); if (stapel.length === 0 || ziel.ebene <= stapel[stapel.length - 1].ziel) while (nach + 1 < a.kapitel.length && a.kapitel[nach + 1].ebene > ziel.ebene) nach++; }
        stapel.push({ eigen: k.ebene, ziel: ziel.ebene }); w += woerter(text); anhaengen(ziel, text);
      }
      if (w) sag(`${mehr(w, "Wort", "Wörter")} Text aus „${d.name}“`, `schreiben/${[...neu][0] ?? ""}`);
    }
    if (!d.ohne.includes("kommentare")) for (const k of d.kommentare) { const titel = d.kapitel[k.kapitel]?.titel ?? "", text = `${k.text}${k.stelle ? ` (zu „${k.stelle.slice(0, 80)}${k.stelle.length > 80 ? "…" : ""}“)` : ""}`; if (!k.text.trim() || a.aufgaben.some((x) => x.text === text)) continue; a.aufgaben.push({ id: neueId(), text, kapitel: a.kapitel.find((x) => glatt(x.titel) === glatt(titel))?.id ?? passendes(titel, a.kapitel)?.id ?? "", datum: "", erledigt: false, von: k.von }); aufgaben++; }
    const material = (art: string, kapitel: string) => { if (!a.unterlagen.some((u) => u.name === d.name && u.text === d.text)) a.unterlagen.push({ id: neueId(), name: d.name, art, text: d.text.slice(0, 1_500_000), kapitel, at: Date.now() }); };
    if (d.rest.length && ["arbeit", "expose", "quellenliste"].includes(d.art)) { const text = d.rest.join("\n"), name = `Noch einzutragende Quellen aus ${d.name}`; if (!a.unterlagen.some((u) => u.name === name && u.text === text)) { a.unterlagen.push({ id: neueId(), name, art: "Quellen", text, kapitel: "", at: Date.now() }); sag(`${mehr(d.rest.length, "Zeile", "Zeilen")} aus dem Literaturverzeichnis nicht erkannt, liegt bei den Unterlagen`, "hochladen"); } }
    if (d.art === "leitfaden") { const v = d.vorgaben.filter((x) => !d.ohne.includes(x.was)); for (const x of v) Object.assign(a.info, x.setze); material("Leitfaden", ""); sag(v.length ? `${mehr(v.length, "Vorgabe", "Vorgaben")} deiner Hochschule eingestellt` : `„${d.name}“ bei den Unterlagen abgelegt`, "einrichten"); }
    else if (d.art === "expose") { material("Exposé", zuVon(d, a.kapitel)); sag(`Exposé „${d.name}“ bei den Unterlagen abgelegt`, "hochladen"); }
    else if (d.art === "material") { material("Material", zuVon(d, a.kapitel)); sag(`„${d.name}“ bei den Unterlagen abgelegt`, "hochladen"); }
    else if (d.art === "noten") for (const m of d.module) { if (d.ohne.includes(`modul.${m.id}`) || a.module.some((x) => glatt(x.name) === glatt(m.name))) continue; a.module.push({ ...m }); module++; }
    else if (d.art === "rueckmeldung") for (const t of absaetze(d.text).filter((x) => x.length > 12).slice(0, 80)) { const text = t.replace(/^[-•\d.)]+\s*/, "").slice(0, 600); if (!a.aufgaben.some((x) => x.text === text)) { a.aufgaben.push({ id: neueId(), text, kapitel: rate("", t, a.kapitel)?.id ?? "", datum: "", erledigt: false, von: d.name.replace(/\.\w+$/, "") }); aufgaben++; } }
    else if (d.art === "notizen") for (const t of absaetze(d.text).slice(0, 150)) if (!a.gedanken.some((x) => x.text === t)) { a.gedanken.push({ id: neueId(), text: t.slice(0, 5000), kapitel: rate("", t, a.kapitel)?.id ?? "" }); gedanken++; }
  }
  if (angaben) sag(`${mehr(angaben, "Angabe", "Angaben")} eingetragen, zum Beispiel Name, Titel oder Forschungsfrage`, a.frage.frage !== alt.frage.frage ? "frage" : "einrichten");
  if (quellen) sag(mehr(quellen, "Quelle", "Quellen"), "literatur"); if (verbunden) sag(`${mehr(verbunden, "Beleg", "Belege")} im Text mit der Quelle verbunden`, "literatur");
  if (offen) sag(`${mehr(offen, "Klammer", "Klammern")} wie (Muster, 2022) ohne passende Quelle. Der Text bleibt, wie er ist`, "literatur");
  if (module) sag(mehr(module, "Modul", "Module"), "studium"); if (aufgaben) sag(mehr(aufgaben, "Aufgabe", "Aufgaben"), "aufgaben"); if (gedanken) sag(mehr(gedanken, "Notiz", "Notizen"), "aufgaben"); if (bilder) sag(mehr(bilder, "Bild", "Bilder"), "bilder");
  return { a, neu, bericht };
}
export const kapitelNamen = (liste: Kapitel[]): [string, string][] => { const n = nummeriere(liste); return liste.map((k, i) => [k.id, `${n[i]} ${k.titel}`]); };
export { ausRis };
