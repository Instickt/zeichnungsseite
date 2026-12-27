/** Aus der Arbeit wird eine Folge von Bausteinen (Überschrift, Absatz, Bild …). Daraus entstehen die Seiten (seiten.ts) und die Word-Datei (word.ts). */
import { absaetze, datumDe, nummeriere, type Arbeit, type Bild } from "./modell";
import { BILD, alsFussnote, eintrag, imText, verzeichnis, zerlege, type Stueck } from "./zitate";

export interface Lauf extends Stueck { fuss?: Stueck[]; /** Beleg ohne Quelle */ fehlt?: boolean }
export type Block =
  | { art: "h"; ebene: 1 | 2 | 3; nr: string; text: string; kap: string; neueSeite?: boolean }
  | { art: "p"; laeufe: Lauf[]; kap: string; roh: string; punkt?: boolean }
  | { art: "leer"; kap: string }
  | { art: "bild"; bild: Bild; nr: number; kap: string }
  | { art: "lit"; laeufe: Lauf[]; nr?: number };

export const kopf = (a: Arbeit): { titel: string; art: string; zeilen: [string, string][]; hochschule: string; studiengang: string } => {
  const i = a.info, z: [string, string][] = [["Vorgelegt von", i.name], ["Matrikelnummer", i.matrikel], ["Erstprüfung", i.betreuung], ["Zweitprüfung", i.zweit], ["Abgabe", [i.ort, i.abgabe && datumDe(i.abgabe)].filter(Boolean).join(", ")]];
  return { titel: i.titel || a.frage.frage || "Titel der Arbeit", art: i.art, hochschule: i.hochschule, studiengang: i.studiengang, zeilen: z.filter(([, w]) => w) };
};
export const ERKLAERUNG = "Hiermit erkläre ich, dass ich die vorliegende Arbeit selbstständig verfasst und keine anderen als die angegebenen Quellen und Hilfsmittel benutzt habe. Alle Stellen, die wörtlich oder sinngemäß aus anderen Quellen übernommen wurden, sind als solche kenntlich gemacht. Die Arbeit wurde in gleicher oder ähnlicher Form noch keiner Prüfungsbehörde vorgelegt.";
export const quelleBild = (b: Bild): string => (b.quelle.trim() ? ` (${/^(eigene|quelle)/i.test(b.quelle.trim()) ? b.quelle.trim() : `Quelle: ${b.quelle.trim()}`})` : "");

export function satz(a: Arbeit): { text: Block[]; literatur: Block[]; bilder: { nr: number; titel: string }[] } {
  const da = new Map(a.quellen.map((q) => [q.kuerzel, q])), nummern = new Map(verzeichnis(a).map((q, i) => [q.kuerzel, i + 1])), nr = nummeriere(a.kapitel);
  const text: Block[] = [], bilder: { nr: number; titel: string }[] = [], schon = new Set<string>();
  a.kapitel.forEach((k, i) => {
    text.push({ art: "h", ebene: k.ebene, nr: nr[i], text: k.titel || "Ohne Titel", kap: k.id });
    if (!k.text.trim() && !(a.kapitel[i + 1]?.ebene > k.ebene)) text.push({ art: "leer", kap: k.id });
    for (const roh of absaetze(k.text)) {
      const m = BILD.exec(roh), b = m && a.bilder.find((x) => x.titel === m[1]);
      if (b) { bilder.push({ nr: bilder.length + 1, titel: b.titel }); text.push({ art: "bild", bild: b, nr: bilder.length, kap: k.id }); continue; }
      const punkt = /^[-•*] /.test(roh), laeufe: Lauf[] = [];
      for (const s of zerlege(punkt ? roh.slice(2) : roh)) {
        if (typeof s === "string") { laeufe.push({ t: s }); continue; }
        const q = da.get(s.kuerzel);
        if (!q) laeufe.push({ t: s.roh, fehlt: true });
        else if (a.info.stil === "fussnote") {
          const v = laeufe.at(-1); if (v) v.t = v.t.replace(/\s+$/, "");
          laeufe.push({ t: "", fuss: alsFussnote(s, q, !schon.has(q.id)) }); schon.add(q.id);
        } else laeufe.push({ t: imText(s, q, a.info.stil, nummern.get(q.kuerzel) ?? 0) });
      }
      text.push({ art: "p", laeufe, kap: k.id, roh, ...(punkt ? { punkt } : {}) });
    }
  });
  const literatur: Block[] = verzeichnis(a).map((q, i) => ({ art: "lit", laeufe: eintrag(q, a.info.stil), ...(a.info.stil === "ieee" ? { nr: i + 1 } : {}) }));
  return { text, literatur, bilder };
}
