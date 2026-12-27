/**
 * Prüferblick, Fortschritt, nächster Schritt, Sprach-Hinweise und Kolloquium.
 * Alles feste Regeln auf dem Gerät, keine KI. Eine Note wird nie vorhergesagt.
 */
import { absaetze, ectsGeschafft, nummeriere, tageBis, woerter, type Arbeit, type Kapitel } from "./modell";
import { BILD, belege } from "./zitate";

export type Stand = "gut" | "fast" | "fehlt" | "spaeter";
export interface Punkt { gruppe: string; frage: string; stand: Stand; text: string; ziel: string }

const WORTE_JE_SEITE = 300;
export const seitenVon = (t: string): number => woerter(t) / WORTE_JE_SEITE;
export type Rolle = "einleitung" | "theorie" | "methode" | "ergebnis" | "diskussion" | "fazit";
export const ROLLE: Record<Rolle, RegExp> = { einleitung: /einleit|einführ/i, theorie: /theor|grundlag|stand der|forschungsstand|begriff/i, methode: /method|vorgehen|forschungsdesign/i, ergebnis: /ergebnis|auswertung|analyse/i, diskussion: /diskuss|interpret/i, fazit: /fazit|schluss|ausblick|zusammenfass/i };
/** Text eines Hauptkapitels mit seinen Unterkapiteln */
export function teil(a: Arbeit, r: Rolle): { da: boolean; kap: Kapitel | null; text: string } {
  const i = a.kapitel.findIndex((k) => k.ebene === 1 && ROLLE[r].test(k.titel));
  if (i < 0) return { da: false, kap: null, text: "" };
  let t = a.kapitel[i].text;
  for (let j = i + 1; j < a.kapitel.length && a.kapitel[j].ebene > 1; j++) t += `\n${a.kapitel[j].text}`;
  return { da: true, kap: a.kapitel[i], text: t };
}
const FUELL = new Set("Kapitel Abbildung Tabelle Seite Arbeit Bachelorarbeit Masterarbeit Ergebnis Ergebnisse Bereich Beispiel Möglichkeit Rahmen Hinblick Folgenden Einleitung Diskussion Theorie Methode Studien Autoren Personen Menschen".split(" "));
/** oft benutzte Hauptwörter der Theorie */
export function begriffe(t: string): string[] {
  const n = new Map<string, number>();
  for (const m of t.replace(/\[[^\]\n]*\]/g, " ").matchAll(/(?<![.!?:]\s{0,3})(?<=\s)\p{Lu}[\p{Ll}-]{6,}/gu)) if (!FUELL.has(m[0])) n.set(m[0], (n.get(m[0]) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
}
/** Absätze ab drei Sätzen ohne Beleg (Einleitung, Theorie) */
export function ohneBeleg(a: Arbeit): { kapitel: string; text: string }[] {
  const out: { kapitel: string; text: string }[] = [];
  let r = "";
  for (const k of a.kapitel) {
    if (k.ebene === 1) r = ROLLE.theorie.test(k.titel) ? "t" : "";
    if (r) for (const p of absaetze(k.text)) if (!BILD.test(p) && !belege(p).length && woerter(p) >= 25) out.push({ kapitel: k.id, text: p });
  }
  return out;
}
export function belegFehler(a: Arbeit): { unbekannt: { kapitel: string; text: string }[]; unbenutzt: string[] } {
  const da = new Set(a.quellen.map((q) => q.kuerzel)), benutzt = new Set<string>(), unbekannt: { kapitel: string; text: string }[] = [];
  for (const k of a.kapitel) for (const b of belege(k.text)) { benutzt.add(b.kuerzel); if (!da.has(b.kuerzel)) unbekannt.push({ kapitel: k.id, text: b.roh }); }
  return { unbekannt, unbenutzt: a.quellen.filter((q) => !benutzt.has(q.kuerzel)).map((q) => q.kuerzel) };
}
export function bildFehler(a: Arbeit): string[] {
  const t = a.kapitel.map((k) => k.text).join("\n"), out: string[] = [];
  for (const b of a.bilder) {
    if (!t.includes(`[Bild: ${b.titel}]`)) out.push(`„${b.titel}“ ist noch in keinem Kapitel eingefügt.`);
    if (!b.quelle.trim()) out.push(`Bei „${b.titel}“ fehlt die Herkunft.`);
  }
  for (const m of t.matchAll(/^\s*\[Bild: ([^\]\n]+)\]\s*$/gm)) if (!a.bilder.some((b) => b.titel === m[1])) out.push(`Zu „${m[1]}“ im Text gibt es kein Bild.`);
  return out;
}

export function prueferblick(a: Arbeit, jetzt = new Date().getFullYear()): Punkt[] {
  const p: Punkt[] = [], add = (gruppe: string, frage: string, stand: Stand, text: string, ziel: string) => p.push({ gruppe, frage, stand, text, ziel });
  const f = a.frage, e = teil(a, "einleitung"), t = teil(a, "theorie"), m = teil(a, "methode"), er = teil(a, "ergebnis"), d = teil(a, "diskussion"), z = teil(a, "fazit");
  const auf = (x: { kap: Kapitel | null }) => (x.kap ? `schreiben/${x.kap.id}` : "gliederung");
  const G1 = "Frage und roter Faden", G2 = "Inhalt und eigene Leistung", G3 = "Methode", G4 = "Quellen und Form";
  const offen = [!f.gruppe && "bei wem", !f.ort && "wo", !f.zeit && "wann"].filter(Boolean);
  add(G1, "Ist die Frage klar und eng genug?", !f.frage.trim() ? "fehlt" : offen.length || !/\?\s*$/.test(f.frage) ? "fast" : "gut", !f.frage.trim() ? "Du hast noch keine Forschungsfrage eingetragen." : !/\?\s*$/.test(f.frage) ? "Formuliere sie als Frage mit Fragezeichen." : offen.length ? `Noch offen: ${offen.join(", ")}?` : "", "frage");
  if (woerter(e.text) < 80) add(G1, "Steht die Frage in der Einleitung?", "spaeter", "Prüfbar, sobald die Einleitung Text hat.", auf(e));
  else {
    const kern = begriffsKern(f.frage), drin = kern.filter((w) => e.text.toLowerCase().includes(w));
    add(G1, "Steht die Frage in der Einleitung?", !kern.length ? "fast" : drin.length >= Math.ceil(kern.length * 0.6) ? "gut" : "fehlt", drin.length >= Math.ceil(kern.length * 0.6) && kern.length ? "" : "Schreib die Forschungsfrage ausdrücklich hinein.", auf(e));
  }
  if (woerter(z.text) < 60) add(G1, "Beantwortet das Fazit die Frage?", "spaeter", "Prüfbar, sobald das Fazit steht.", auf(z));
  else { const kern = begriffsKern(f.frage), drin = kern.filter((w) => z.text.toLowerCase().includes(w)); add(G1, "Beantwortet das Fazit die Frage?", kern.length && drin.length >= Math.ceil(kern.length / 2) ? "gut" : "fast", kern.length && drin.length >= Math.ceil(kern.length / 2) ? "" : "Die Wörter aus deiner Frage kommen im Fazit kaum vor. Gib die Antwort in einem klaren Satz.", auf(z)); }

  const bg = begriffe(t.text);
  if (!t.text.trim() || woerter(d.text) < 60) add(G2, "Taucht die Theorie in der Diskussion wieder auf?", "spaeter", "Prüfbar, sobald Theorie und Diskussion Text haben.", auf(d));
  else { const weg = bg.filter((w) => !d.text.includes(w.slice(0, Math.max(6, w.length - 2)))); add(G2, "Taucht die Theorie in der Diskussion wieder auf?", !weg.length ? "gut" : weg.length > bg.length / 2 ? "fehlt" : "fast", weg.length ? `Diese Begriffe fehlen dort: ${weg.slice(0, 5).join(", ")}.` : "", auf(d)); }
  if (woerter(d.text) < 60) add(G2, "Werden eigene Ergebnisse mit anderen Studien verglichen?", "spaeter", "Prüfbar, sobald die Diskussion steht.", auf(d));
  else { const n = new Set(belege(d.text).map((b) => b.kuerzel)).size; add(G2, "Werden eigene Ergebnisse mit anderen Studien verglichen?", n >= 3 ? "gut" : n ? "fast" : "fehlt", n >= 3 ? "" : n ? "Bisher nur mit wenigen Quellen. Nimm auch eine, die dir widerspricht." : "In der Diskussion steht noch keine Quelle.", auf(d)); }
  const alles = d.text + z.text;
  add(G2, "Sind die Grenzen der Arbeit offen genannt?", woerter(alles) < 80 ? "spaeter" : /grenze[n ]|limitation|einschränk|nicht verallgemeiner|nicht repräsentativ/i.test(alles) ? "gut" : "fehlt", woerter(alles) < 80 ? "Prüfbar, sobald die Diskussion steht." : /grenze[n ]|limitation|einschränk|nicht verallgemeiner|nicht repräsentativ/i.test(alles) ? "" : "Schreib, was deine Arbeit nicht zeigen kann und warum.", auf(d));

  add(G3, "Ist begründet, warum dieser Weg gewählt wurde?", !a.methode.weg ? "fehlt" : a.methode.warum.trim().length < 40 ? "fast" : "gut", !a.methode.weg ? "Du hast noch keine Methode gewählt." : a.methode.warum.trim().length < 40 ? "Schreib ein bis zwei Sätze mit „weil“." : "", "methode");
  if (woerter(m.text) < 80) add(G3, "Könnte es jemand genauso wiederholen?", "spaeter", "Prüfbar, sobald das Methodenkapitel Text hat.", auf(m));
  else {
    const weg = [[/stichprobe|ausgewählt|auswahl|teilnehm|suchbegriff|datenbank/i, "wen oder was du ausgewählt hast"], [/durchgeführt|zeitraum|fragebogen|leitfaden|gesucht|befragt/i, "wie du vorgegangen bist"], [/ausgewertet|auswertung|kodier|mittelwert|inhaltsanalyse|vergleich/i, "wie du ausgewertet hast"]].filter(([r]) => !(r as RegExp).test(m.text)).map(([, w]) => w);
    add(G3, "Könnte es jemand genauso wiederholen?", !weg.length ? "gut" : weg.length === 3 ? "fehlt" : "fast", weg.length ? `Es fehlt noch: ${weg.join(", ")}.` : "", auf(m));
  }
  if (er.kap && woerter(er.text) > 80 && /meiner meinung|ich finde|leider|zum glück/i.test(er.text)) add(G3, "Bleiben die Ergebnisse ohne eigene Meinung?", "fast", "Im Ergebniskapitel steht eine Wertung. Die gehört in die Diskussion.", auf(er));

  const ob = ohneBeleg(a), bf = belegFehler(a);
  add(G4, "Sind Aussagen aus der Theorie belegt?", !t.text.trim() ? "spaeter" : ob.length ? (ob.length > 3 ? "fehlt" : "fast") : "gut", !t.text.trim() ? "Prüfbar, sobald die Theorie Text hat." : ob.length ? `${ob.length === 1 ? "Ein längerer Absatz hat" : `${ob.length} längere Absätze haben`} keinen Beleg: „${ob[0].text.slice(0, 60)}…“` : "", ob.length ? `schreiben/${ob[0].kapitel}` : auf(t));
  add(G4, "Stimmen Belege und Verzeichnis überein?", !a.quellen.length ? "spaeter" : bf.unbekannt.length ? "fehlt" : "gut", !a.quellen.length ? "Prüfbar, sobald du Quellen hast." : bf.unbekannt.length ? `Zu ${bf.unbekannt[0].text} gibt es keine Quelle.` : "", bf.unbekannt.length ? `schreiben/${bf.unbekannt[0].kapitel}` : "literatur");
  const n = a.quellen.length, alt = a.quellen.filter((q) => Number(q.jahr) && Number(q.jahr) < jetzt - 10).length;
  add(G4, "Reichen die Quellen, und sind sie aktuell?", !n ? "fehlt" : n < 15 || alt > n / 2 ? "fast" : "gut", !n ? "Noch keine Quelle abgelegt." : n < 15 ? `Bisher ${n}. Als grobe Orientierung nennt ein Leitfaden der Uni Marburg mindestens 15 für gute Arbeiten. Es zählt, was deine Betreuung sagt.` : alt > n / 2 ? "Mehr als die Hälfte ist älter als zehn Jahre." : "", "literatur");
  const ungelesen = a.quellen.filter((q) => !q.gelesen && !bf.unbenutzt.includes(q.kuerzel));
  if (ungelesen.length) add(G4, "Hast du gelesen, was du zitierst?", "fast", `Noch nicht als gelesen markiert: ${ungelesen.slice(0, 3).map((q) => q.kuerzel).join(", ")}${ungelesen.length > 3 ? " …" : ""}`, "literatur");
  const bi = bildFehler(a);
  if (a.bilder.length || bi.length) add(G4, "Haben alle Bilder Titel, Herkunft und einen Platz?", bi.length ? "fehlt" : "gut", bi[0] ?? "", "bilder");
  return p;
}
export const begriffsKern = (f: string): string[] => [...new Set((f.match(/\p{Lu}[\p{L}-]{4,}/gu) ?? []).filter((w) => !/^(Welche[nrsm]?|Inwiefern|Inwieweit|Einfluss|Warum|Wodurch|Wann|Woran)$/.test(w)).map((w) => w.toLowerCase().slice(0, Math.max(5, w.length - 2))))];

/* ---------- Fortschritt ---------- */
export type Schritt = "einrichten" | "frage" | "gliederung" | "literatur" | "methode" | "schreiben" | "ueberarbeiten" | "abgeben" | "kolloquium";
export const SCHRITTE: Schritt[] = ["einrichten", "frage", "gliederung", "literatur", "methode", "schreiben", "ueberarbeiten", "abgeben", "kolloquium"];
export const ABGABE = ["Titelblatt nach Vorgabe geprüft", "Eigenständigkeitserklärung gelesen und unterschrieben", "Jemand Fachfremdes hat Korrektur gelesen", "PDF Seite für Seite angesehen", "Dateiname und Format nach Vorgabe", "Abgegeben und Beleg abgelegt"];
/** Anteil geschafft je Schritt, 0 bis 1 */
export function anteile(a: Arbeit): Record<Schritt, number> {
  const i = a.info, b = (...x: unknown[]) => x.filter(Boolean).length / x.length;
  const ziel = a.kapitel.reduce((n, k) => n + k.seiten, 0) || i.seiten;
  const geschrieben = a.kapitel.length ? a.kapitel.reduce((n, k) => n + (k.fertig ? k.seiten : Math.min(k.seiten, seitenVon(k.text))), 0) / ziel : 0;
  const p = prueferblick(a), reif = geschrieben >= 0.7;
  const kolloquium = Object.values(a.antworten).filter((x) => x.punkte.length >= 2).length;
  return {
    einrichten: b(i.titel, i.name, i.hochschule, i.studiengang, i.ki !== "offen"), frage: b(a.frage.thema, a.frage.gruppe, a.frage.frage), gliederung: a.kapitel.length >= 3 && a.kapitel.some((k) => k.ebene > 1) ? 1 : a.kapitel.length >= 3 ? 0.5 : 0,
    literatur: Math.min(1, a.quellen.filter((q) => q.gelesen).length / 15), methode: b(a.methode.weg, a.methode.warum.trim().length >= 40), schreiben: Math.min(1, geschrieben),
    ueberarbeiten: reif ? p.filter((x) => x.stand === "gut").length / p.length : 0, abgeben: a.abgabeHaken.length / ABGABE.length, kolloquium: Math.min(1, kolloquium / 8),
  };
}
const GEWICHT: Record<Schritt, number> = { einrichten: 4, frage: 8, gliederung: 6, literatur: 14, methode: 6, schreiben: 45, ueberarbeiten: 8, abgeben: 5, kolloquium: 4 };
export const prozentArbeit = (a: Arbeit): number => { const x = anteile(a); return Math.floor(SCHRITTE.reduce((n, s) => n + x[s] * GEWICHT[s], 0)); };
export const prozentStudium = (a: Arbeit): number => Math.min(100, Math.floor((ectsGeschafft(a.module) / a.ectsZiel) * 100));

export interface Naechster { titel: string; warum: string; minuten: number; ziel: string }
/** der eine nächste Schritt, mit Grund */
export function naechster(a: Arbeit): Naechster {
  const nr = nummeriere(a.kapitel), n = (titel: string, warum: string, minuten: number, ziel: string): Naechster => ({ titel, warum, minuten, ziel });
  const v = a.beitraege.filter((b) => b.stand === "offen");
  if (v.length) return n(`${v.length === 1 ? "Einen Vorschlag" : `${v.length} Vorschläge`} ansehen`, "Jemand hat über deinen Link etwas geschickt.", 5, `schreiben/${v[0].kapitel}`);
  const au = a.aufgaben.filter((x) => !x.erledigt && x.datum && tageBis(x.datum) <= 0)[0];
  if (au) return n(au.text, "Diese Aufgabe ist heute dran.", 20, au.kapitel ? `schreiben/${au.kapitel}` : "aufgaben");
  if (!a.info.titel && !a.frage.thema && !a.kapitel.some((k) => k.text)) return n("Sag, wo du stehst", "Dann bekommst du die passenden ersten Aufgaben.", 2, "anfang");
  if (!a.frage.frage.trim()) return n("Deine Forschungsfrage aufschreiben", "An ihr richtet sich alles andere aus.", 20, "frage");
  if (!a.info.hochschule || a.info.ki === "offen") return n("Die Vorgaben deiner Hochschule eintragen", "Sie bestimmen, wie Seiten und Belege aussehen müssen.", 10, "einrichten");
  if (a.quellen.length < 3) return n("Drei passende Quellen ablegen", "Ohne Quellen lässt sich der Theorieteil nicht schreiben.", 30, "literatur");
  if (!a.methode.weg) return n("Deine Methode wählen", "Eine Umfrage oder Interviews brauchen Vorlauf.", 20, "methode");
  const bf = belegFehler(a).unbekannt[0]; if (bf) return n(`Den Beleg ${bf.text} klären`, "Zu diesem Beleg gibt es keine Quelle.", 5, `schreiben/${bf.kapitel}`);
  const i = a.kapitel.findIndex((k, j) => !k.fertig && k.seiten > 0 && !(a.kapitel[j + 1]?.ebene > k.ebene && !k.text));
  const leer = a.kapitel.findIndex((k, j) => !k.fertig && !k.text.trim() && k.seiten > 0 && !(a.kapitel[j + 1]?.ebene > k.ebene));
  const dran = a.kapitel.findIndex((k) => !k.fertig && k.text.trim() && k.id === a.zuletzt), w = dran >= 0 ? dran : i >= 0 && a.kapitel[i].text.trim() ? i : leer >= 0 ? leer : i;
  if (w >= 0) { const k = a.kapitel[w]; return k.text.trim() ? n(`Weiter an ${nr[w]} ${k.titel}`, "Hier hast du zuletzt geschrieben. Ein Absatz reicht für heute.", 30, `schreiben/${k.id}`) : n(`Den ersten Absatz für ${nr[w]} ${k.titel}`, "Er darf holprig sein. Verbessern kommt später.", 20, `schreiben/${k.id}`); }
  const p = prueferblick(a).find((x) => x.stand === "fehlt" || x.stand === "fast"); if (p) return n(p.frage, p.text, 20, p.ziel);
  if (a.abgabeHaken.length < ABGABE.length) return n("Die Abgabe vorbereiten", "Der Text steht. Jetzt zählen Formalien.", 30, "abgeben");
  return n("Fürs Kolloquium üben", "Wer die Fragen schon laut beantwortet hat, geht ruhiger hinein.", 20, "kolloquium");
}

/* ---------- Sprache ---------- */
export interface Hinweis { art: string; stelle: string; tipp: string; neu?: string }
const FALSCH: [RegExp, string, string][] = [
  [/\b([Ww])iederspr(ech|ich|ach|uch|üch|och)/g, "$1iderspr$2", "Gegen etwas sprechen schreibt man ohne ie."], [/\b([Ww])iederspiegel/g, "$1iderspiegel", "„widerspiegeln“ schreibt man ohne ie."], [/\b([Ss])tandart/g, "$1tandard", "Am Ende mit d."],
  [/\bseperat/g, "separat", "Mit a in der Mitte."], [/\b([Ee])ndgültich/g, "$1ndgültig", "Mit g am Ende."], [/\bvorraus/g, "voraus", "Mit nur einem r."], [/\bim vorraus\b/gi, "im Voraus", "Mit nur einem r."], [/\bzumindestens\b/g, "zumindest", "Entweder „zumindest“ oder „mindestens“."], [/\bdesweiteren\b/gi, "des Weiteren", "Zwei Wörter."],
  [/\b([Gg])arnicht\b/g, "$1ar nicht", "Immer getrennt."], [/\b([Aa])ufjedenfall\b/g, "$1uf jeden Fall", "Drei Wörter."], [/\beinzigste/g, "einzige", "„einzig“ lässt sich nicht steigern."], [/\b([Aa])greg/g, "$1ggreg", "Mit gg."], [/\bdass selbe\b/g, "dasselbe", "Ein Wort."], [/\bRhytmus\b/g, "Rhythmus", "Mit th."],
];
export function sprache(t: string): Hinweis[] {
  const out: Hinweis[] = [], rein = t.replace(/\[[^\]\n]*\]/g, (x) => "#".repeat(x.length));
  for (const [r, neu, tipp] of FALSCH) for (const m of rein.matchAll(r)) { const n = m[0].replace(new RegExp(r.source, r.flags.replace("g", "")), neu); if (n !== m[0]) out.push({ art: "Rechtschreibung", stelle: m[0], tipp, neu: n }); }
  for (const m of rein.matchAll(/(?<!\p{L})(\p{L}{2,})\s+\1(?!\p{L})/gu)) if (!/^(die|der|das|sie)$/i.test(m[1])) out.push({ art: "Doppeltes Wort", stelle: m[0], tipp: "Steht zweimal hintereinander.", neu: m[1] });
  for (const s of t.replace(/\b(z\. ?B|d\. ?h|u\. ?a|vgl|bzw|ca|Abb|Nr|S|et al|Dr|Prof|usw|o\. ?J)\./g, (x) => x.replace(/\./g, "‧")).split(/(?<=[.!?])\s+|\n+/)) { const n = woerter(s); if (n > 35) out.push({ art: "Langer Satz", stelle: s.replace(/‧/g, "."), tipp: `${n} Wörter. Mach zwei Sätze daraus, dann wird der Gedanke klarer.` }); }
  for (const m of rein.matchAll(/(?<!\p{L})(irgendwie|total|quasi|sozusagen|natürlich|selbstverständlich|heutzutage|ein bisschen|echt|super)(?!\p{L})/giu)) out.push({ art: "Wortwahl", stelle: m[0], tipp: "Klingt umgangssprachlich. Streichen oder genauer sagen." });
  return out;
}
/** erster Satz jedes Absatzes: daran sieht man den roten Faden */
export const faden = (t: string): string[] => absaetze(t).filter((p) => !BILD.test(p)).map((p) => (/^.*?[^.\d][.!?](?=\s|$)/.exec(p.replace(/\[[^\]\n]*\]/g, "").replace(/\s+([.,])/g, "$1")) ?? [p.slice(0, 160)])[0]);

/* ---------- Kolloquium ---------- */
export interface Pruefungsfrage { id: string; stufe: number; frage: string; bezug: string }
export const STUFEN = ["Verstehen", "Begründen", "Verteidigen", "Weiterdenken"];
export const PUNKTE = ["Ich habe die Frage direkt beantwortet", "Ich habe einen Grund genannt (weil …)", "Ich habe eine Stelle oder Quelle aus meiner Arbeit genannt"];
export function fragen(a: Arbeit): Pruefungsfrage[] {
  const out: Pruefungsfrage[] = [], f = (stufe: number, id: string, frage: string, bezug: string) => out.push({ id, stufe, frage, bezug });
  const w = a.methode.weg, wer = a.frage.gruppe, nr = nummeriere(a.kapitel), bf = belegFehler(a);
  f(0, "worum", "Worum geht es in Ihrer Arbeit? Bitte in zwei Minuten.", "ganze Arbeit"); f(0, "antwort", "Wie lautet die Antwort auf Ihre Forschungsfrage in einem Satz?", a.frage.frage || "Forschungsfrage"); f(0, "warum", "Warum ist dieses Thema wichtig, und für wen?", "Einleitung");
  const bg = begriffe(teil(a, "theorie").text); for (const b of bg.slice(0, 2)) f(0, `begriff-${bg.indexOf(b)}`, `Was verstehen Sie in Ihrer Arbeit unter „${b}“?`, "Theorie");
  f(1, "eng", wer ? `Warum haben Sie sich auf ${wer} beschränkt?` : "Wie haben Sie Ihr Thema eingegrenzt, und warum so?", "Forschungsfrage");
  f(1, "methode", w === "umfrage" ? "Warum haben Sie eine Umfrage gewählt und keine Interviews?" : w === "interview" ? "Warum Interviews und keine Umfrage mit mehr Personen?" : w === "literatur" ? "Warum haben Sie keine eigenen Daten erhoben?" : "Warum haben Sie diese Methode gewählt?", "Methode");
  f(1, "auswahl", w === "literatur" ? "Nach welchen Regeln haben Sie Ihre Quellen ausgewählt?" : "Wie haben Sie die Personen ausgewählt, und wen haben Sie so nicht erreicht?", "Methode"); f(1, "aufbau", "Warum ist Ihre Arbeit genau so aufgebaut?", "Gliederung");
  const oft = [...a.quellen].filter((q) => !bf.unbenutzt.includes(q.kuerzel)).slice(0, 3);
  for (const q of oft) f(2, `quelle-${q.id}`, `Sie stützen sich auf ${q.kuerzel}. Was spricht gegen diese Quelle?`, q.titel);
  f(2, "grenzen", w === "umfrage" ? "Wie sehr kann man Ihren Zahlen trauen?" : w === "interview" ? "Was sagen so wenige Gespräche überhaupt aus?" : "Wo liegen die Grenzen Ihrer Arbeit?", "Diskussion"); f(2, "gegen", "Welche Studie widerspricht Ihnen, und warum überzeugt sie Sie nicht?", "Diskussion"); f(2, "anders", "Was würden Sie heute anders machen?", "ganze Arbeit");
  const kurz = a.kapitel.findIndex((k) => k.seiten >= 3 && k.text && seitenVon(k.text) < k.seiten / 2); if (kurz >= 0) f(2, "kurz", `Kapitel ${nr[kurz]} „${a.kapitel[kurz].titel}“ ist recht kurz. Was haben Sie weggelassen?`, `Kapitel ${nr[kurz]}`);
  f(3, "praxis", wer ? `Was würden Sie ${wer} morgen raten?` : "Was sollte jemand aus der Praxis morgen anders machen?", "Fazit"); f(3, "weiter", "Welche Frage müsste man als Nächstes untersuchen, und wie?", "Fazit"); f(3, "ort", a.frage.ort ? `Gilt Ihr Ergebnis auch außerhalb von ${a.frage.ort}?` : "Gilt Ihr Ergebnis auch in einem anderen Land?", "Diskussion"); f(3, "neu", "Was weiß man durch Ihre Arbeit, das man vorher nicht wusste?", "ganze Arbeit");
  return out;
}

/* ---------- Zeitplan ---------- */
export interface Etappe { schritt: Schritt; bis: string }
/** Rückwärts vom Abgabedatum: offene Schritte nach Aufwand verteilt, am Ende bleibt Puffer. Rechnet sich jeden Tag neu. */
export function zeitplan(a: Arbeit, von: string): { etappen: Etappe[]; puffer: number; tage: number; knapp: boolean } | null {
  if (!a.info.abgabe) return null;
  const tage = tageBis(a.info.abgabe, von); if (tage < 1) return { etappen: [], puffer: 0, tage, knapp: true };
  const x = anteile(a), offen = SCHRITTE.filter((s) => s !== "kolloquium" && x[s] < 1).map((s) => ({ s, g: GEWICHT[s] * (1 - x[s]) })), summe = offen.reduce((n, o) => n + o.g, 0);
  const puffer = Math.min(14, Math.max(tage > 6 ? 2 : 0, Math.round(tage * 0.12))), netto = tage - puffer; let g = 0;
  const rest = a.kapitel.reduce((n, k) => n + (k.fertig ? 0 : Math.max(0, k.seiten - seitenVon(k.text))), 0);
  return { tage, puffer, knapp: rest / Math.max(1, netto) > 1.5, etappen: offen.map((o) => { g += o.g; const t = new Date(`${von}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + Math.max(1, Math.round((g / summe) * netto))); return { schritt: o.s, bis: t.toISOString().slice(0, 10) }; }) };
}
