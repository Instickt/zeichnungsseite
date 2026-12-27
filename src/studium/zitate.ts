/** Belege und Literaturverzeichnis in vier Zitierweisen. Reine Funktionen, geprüft in tests/studium.test.ts. */
import type { Arbeit, Quelle, Stil } from "./modell";

/** Stück mit Auszeichnung: k = kursiv */
export interface Stueck { t: string; k?: boolean }
const nach = (a: string): string => a.split(",")[0].trim();
const vor = (a: string): string => a.split(",").slice(1).join(",").trim();
const initialen = (a: string): string => vor(a).split(/[\s.]+/).filter(Boolean).map((v) => v.split("-").map((x) => `${x[0].toUpperCase()}.`).join("-")).join(" ");
export const jahrVon = (q: Quelle): string => q.jahr.trim() || "o. J.";
const wer = (q: Quelle): string[] => (q.autoren.length ? q.autoren : [q.titel.split(/[:.]/)[0].trim() || "Ohne Autor"]);

/** eindeutiges Kürzel: „Muster 2022“, bei Doppelungen „Muster 2022a“ */
export function kuerzelFuer(q: Pick<Quelle, "autoren" | "jahr" | "titel">, vorhanden: string[]): string {
  const basis = `${nach(q.autoren[0] ?? "") || q.titel.split(/\s+/).slice(0, 2).join(" ") || "Quelle"} ${q.jahr.trim() || "o. J."}`.replace(/[[\],]/g, "");
  if (!vorhanden.includes(basis)) return basis;
  for (const b of "abcdefghijklmnopqrstuvwxyz") if (!vorhanden.includes(basis + b)) return basis + b;
  return `${basis}-${vorhanden.length}`;
}

export interface Beleg { roh: string; vgl: boolean; kuerzel: string; seite: string }
const FORM = /\[(vgl\. )?([^[\]\n,]+? (?:\d{4}|o\. J\.)(?:[a-z]|-\d+)?)(?:, (S\. [^\]\n]+))?\]/g;
export const BILD = /^\[Bild: ([^\]\n]+)\]$/;
/** Text in normale Stücke und Belege zerlegen */
export function zerlege(text: string): (string | Beleg)[] {
  const out: (string | Beleg)[] = [];
  let i = 0;
  for (const m of text.matchAll(FORM)) {
    if (m.index > i) out.push(text.slice(i, m.index));
    out.push({ roh: m[0], vgl: !!m[1], kuerzel: m[2], seite: m[3] ?? "" });
    i = m.index + m[0].length;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
}
export const belege = (text: string): Beleg[] => zerlege(text).filter((x): x is Beleg => typeof x !== "string");
export const belegText = (q: Quelle, seite = "", vgl = false): string => `[${vgl ? "vgl. " : ""}${q.kuerzel}${seite.trim() ? `, S. ${seite.trim().replace(/^S\.\s*/, "").replace(/[[\]]/g, "")}` : ""}]`;

function namen(q: Quelle, und: string): string {
  const a = wer(q).map(nach);
  return a.length > 2 ? `${a[0]} et al.` : a.join(` ${und} `);
}
/** Buchstabe hinter dem Jahr, wenn dieselben Namen im selben Jahr mehrfach vorkommen */
function mitBuchstabe(q: Quelle): string { const m = /(?:\d{4}|o\. J\.)([a-z])$/.exec(q.kuerzel); return jahrVon(q) + (m ? (q.jahr.trim() ? m[1] : `-${m[1]}`) : ""); }

export function imText(b: Beleg, q: Quelle, stil: Stil, nummer: number): string {
  const s = b.seite ? `, ${b.seite}` : "", v = b.vgl ? "vgl. " : "";
  if (stil === "ieee") return `[${nummer}${s}]`;
  if (stil === "harvard") return `(${v}${namen(q, "und")} ${mitBuchstabe(q)}${s})`;
  return `(${v}${namen(q, "&")}, ${mitBuchstabe(q)}${s})`;
}
/** Fußnote: beim ersten Mal vollständig, danach kurz */
export function alsFussnote(b: Beleg, q: Quelle, erstes: boolean): Stueck[] {
  const s = b.seite ? `, ${b.seite}` : "", v = b.vgl ? "Vgl. " : "";
  if (!erstes) return [{ t: `${v}${namen(q, "/")} ${mitBuchstabe(q)}${s}.` }];
  const e = eintrag(q, "fussnote"); // Punkt am Ende durch die Seite ersetzen
  const l = e[e.length - 1]; e[e.length - 1] = { ...l, t: `${l.t.replace(/\.$/, "")}${b.seite ? `, hier ${b.seite}` : ""}.` };
  return [{ t: v }, ...e].filter((x) => x.t);
}

const link = (q: Quelle): string => (q.doi ? `https://doi.org/${q.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, "")}` : q.url);
const datum = (iso: string): string => iso.split("-").reverse().join(".");
/** ein Eintrag im Literaturverzeichnis */
export function eintrag(q: Quelle, stil: Stil): Stueck[] {
  const j = mitBuchstabe(q), a = wer(q), o: Stueck[] = [], add = (t: string, k = false) => { if (t) o.push(k ? { t, k } : { t }); };
  const ende = () => { const l = o[o.length - 1]; if (l && !/[.?!]$/.test(l.t)) add("."); };
  const adresse = link(q);
  if (stil === "apa") {
    const n = a.map((x) => (vor(x) ? `${nach(x)}, ${initialen(x)}` : nach(x)));
    add(n.length > 1 ? `${n.slice(0, -1).join(", ")}, & ${n[n.length - 1]}` : n[0]); ende(); add(` (${j}). `);
    if (q.typ === "artikel") { add(q.titel); ende(); add(" "); add(q.zeitschrift, true); if (q.band) { add(", "); add(q.band, true); } add(q.heft ? `(${q.heft})` : ""); add(q.seiten ? `, ${q.seiten}` : ""); add("."); }
    else if (q.typ === "beitrag") { add(q.titel); ende(); add(" In "); add(q.zeitschrift, true); add(q.seiten ? ` (S. ${q.seiten})` : ""); add("."); add(q.verlag ? ` ${q.verlag}.` : ""); }
    else { add(q.titel, true); ende(); add(q.verlag ? ` ${q.verlag}.` : ""); }
    if (q.typ === "web" && q.abruf) add(` Abgerufen am ${datum(q.abruf)}, von ${adresse}`); else if (adresse) add(` ${adresse}`);
    return o;
  }
  const voll = a.map((x) => (stil === "ieee" ? (vor(x) ? `${initialen(x)} ${nach(x)}` : nach(x)) : vor(x) ? `${nach(x)}, ${vor(x)}` : nach(x)));
  if (stil === "ieee") {
    add(voll.length > 1 ? `${voll.slice(0, -1).join(", ")} und ${voll[voll.length - 1]}` : voll[0]); add(", ");
    if (q.typ === "artikel" || q.typ === "beitrag") { add(`„${q.titel}“, ${q.typ === "beitrag" ? "in " : ""}`); add(q.zeitschrift, true); add(q.band ? `, Bd. ${q.band}` : ""); add(q.heft ? `, Nr. ${q.heft}` : ""); add(q.seiten ? `, S. ${q.seiten}` : ""); }
    else add(q.titel, true);
    add(q.ort || q.verlag ? `, ${[q.ort, q.verlag].filter(Boolean).join(": ")}` : ""); add(`, ${jahrVon(q)}.`);
  } else {
    add(voll.join(stil === "harvard" ? "; " : "/")); add(` (${j}): `);
    add(q.titel, q.typ === "buch" || q.typ === "web");
    if (q.typ === "artikel" || q.typ === "beitrag") { add(", in: "); add(q.zeitschrift, true); add(q.band ? `, Bd. ${q.band}` : ""); add(q.heft ? `, Nr. ${q.heft}` : ""); }
    add(q.ort || q.verlag ? `, ${[q.ort, q.verlag].filter(Boolean).join(": ")}` : ""); add(q.seiten && q.typ !== "buch" ? `, S. ${q.seiten}` : ""); add(".");
  }
  if (adresse) { add(` ${q.typ === "web" ? "" : "Online: "}${adresse}`); if (q.typ === "web" && q.abruf) add(` (abgerufen am ${datum(q.abruf)})`); add("."); }
  return o;
}

/** benutzte Quellen in Reihenfolge des Verzeichnisses (nach Name, bei Nummern nach erstem Auftreten) */
export function verzeichnis(a: Arbeit): Quelle[] {
  const da = new Map(a.quellen.map((q) => [q.kuerzel, q])), benutzt = new Set<Quelle>();
  for (const k of a.kapitel) for (const b of belege(k.text)) { const q = da.get(b.kuerzel); if (q) benutzt.add(q); }
  const l = [...benutzt];
  return a.info.stil === "ieee" ? l : l.sort((x, y) => wer(x).join().localeCompare(wer(y).join(), "de") || x.jahr.localeCompare(y.jahr) || x.kuerzel.localeCompare(y.kuerzel, "de"));
}
