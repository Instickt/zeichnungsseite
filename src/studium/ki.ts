/**
 * KI-Prüfung: markiert Absätze, die nach KI klingen. Feste Merkmale (Floskeln, gleich lange Sätze, nichts Konkretes, Reste aus einem Chat).
 * Das ist ein Hinweis und nie ein Beweis: Auch große Erkennungsprogramme liegen oft falsch. Deshalb gibt es keine Prozentzahl.
 */
import { absaetze, woerter, type Arbeit } from "./modell";
import { BILD, belege } from "./zitate";

export type KiStufe = "eindeutig" | "auffällig" | "leicht";
export interface KiFund { kapitel: string; text: string; stufe: KiStufe; gruende: string[]; /** Stellen im Absatz zum Markieren */ marken: [number, number][] }
const REST = /(?:als (?:ein )?(?:ki|künstliche intelligenz|ki-sprachmodell|sprachmodell)\b[^.]{0,60}(?:kann|habe|bin)|(?:gerne|natürlich|selbstverständlich)[!,] hier (?:ist|sind|kommt)|ich hoffe, (?:das|dies) hilft|lass mich wissen, (?:wenn|ob)|möchtest du, dass ich|soll ich (?:den text|noch|dir)|hier ist (?:eine|die) (?:überarbeitete|verbesserte|umformulierte) (?:version|fassung)|utm_source=(?:chatgpt|openai)[\w.]*|\boaicite\b|contentReference|turn\d+(?:search|view)\d+|\*\*[^*\n]+\*\*|\[(?:quelle|name|jahr|datum) (?:einfügen|ergänzen)\])/gi;
const FLOSKEL = /(?:in der heutigen (?:zeit|(?:schnelllebigen|digitalen|modernen|globalisierten) (?:welt|zeit|gesellschaft|arbeitswelt))|in einer zunehmend \p{L}+ welt|es ist (?:wichtig|entscheidend|unerlässlich) zu (?:beachten|betonen|erwähnen|verstehen)|spiel(?:t|en) (?:\p{L}+ ){0,3}eine (?:entscheidende|zentrale|wesentliche|maßgebliche|wichtige|bedeutende) rolle|von (?:entscheidender|zentraler|großer|wesentlicher) bedeutung|nicht nur [^.;]{3,80} sondern auch|(?:zusammenfassend|abschließend) lässt sich (?:sagen|festhalten|feststellen)|integraler bestandteil|vielfältige (?:möglichkeiten|aspekte|herausforderungen)|vielschichtig\p{L}*|facettenreich\p{L}*|ganzheitlich\p{L}*|nahtlos\p{L}*|maßgeblich\p{L}*|(?:eröffnet|bietet) (?:neue|zahlreiche|vielfältige) (?:möglichkeiten|chancen|perspektiven)|stellt (?:einen|eine) (?:wichtigen?|entscheidenden?|zentralen?|wesentlichen?) (?:schritt|faktor|aspekt|baustein)|wertvolle (?:erkenntnisse|einblicke)|tiefgreifend\p{L}*|unverzichtbar\p{L}*|darüber hinaus|des weiteren|letztendlich|nachhaltig (?:stärken|fördern|verbessern))/giu;
const saetze = (t: string): number[] => t.replace(/\b(?:z\. ?B|d\. ?h|u\. ?a|vgl|bzw|ca|Abb|Nr|S|et al|Dr|Prof|usw)\./g, "x").split(/(?<=[.!?])\s+/).map(woerter).filter((n) => n > 2);
export function pruefeAbsatz(t: string): Omit<KiFund, "kapitel" | "text"> | null {
  const n = woerter(t), marken: [number, number][] = [], gruende: string[] = [];
  const reste = [...t.matchAll(REST)]; for (const m of reste) marken.push([m.index, m.index + m[0].length]);
  if (reste.length) return { stufe: "eindeutig", gruende: ["Hier steht noch ein Rest aus einem Chat mit einer KI."], marken };
  if (n < 25) return null;
  const fl = [...t.matchAll(FLOSKEL)]; let p = Math.min(3, fl.length); for (const m of fl) marken.push([m.index, m.index + m[0].length]);
  if (fl.length) gruende.push(fl.length === 1 ? "Eine typische Floskel" : `${fl.length} typische Floskeln`);
  const s = saetze(t), mittel = s.reduce((x, y) => x + y, 0) / s.length, streu = Math.sqrt(s.reduce((x, y) => x + (y - mittel) ** 2, 0) / s.length) / mittel;
  if (s.length >= 4 && streu < 0.22) { p++; gruende.push("Alle Sätze sind fast gleich lang"); }
  if (n >= 45 && !belege(t).length && !/\d|„|\(/.test(t)) { p++; gruende.push("Nichts Konkretes: keine Zahl, kein Beleg, kein Beispiel"); }
  if ((t.match(/\s[–—]\s/g) ?? []).length >= 2) { p++; gruende.push("Viele Gedankenstriche"); }
  if ((t.match(/\p{L}+, \p{L}+(?: \p{L}+)? und \p{L}+/gu) ?? []).length >= 2) { p++; gruende.push("Mehrere Aufzählungen aus genau drei Teilen"); }
  return p >= 2 && gruende.length >= 2 || p >= 3 ? { stufe: p >= 3 ? "auffällig" : "leicht", gruende, marken } : null;
}
const RANG = { eindeutig: 0, "auffällig": 1, leicht: 2 };
export function kiPruefung(a: Arbeit): { funde: KiFund[]; geprueft: number } {
  let geprueft = 0; const funde: KiFund[] = [];
  for (const k of a.kapitel) for (const t of absaetze(k.text)) { if (BILD.test(t)) continue; const f = pruefeAbsatz(t); if (woerter(t) >= 25 || f) geprueft++; if (f) funde.push({ ...f, kapitel: k.id, text: t }); }
  return { funde: funde.sort((x, y) => RANG[x.stufe] - RANG[y.stufe]), geprueft };
}
