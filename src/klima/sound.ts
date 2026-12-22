/**
 * Schall eines Außengeräts nachts beim Nachbarn, nach dem Leitfaden der Länder (LAI) für stationäre Geräte.
 * Abschätzung für freie Ausbreitung; Mauern, tiefe Töne und andere Geräte in der Nähe sind nicht berücksichtigt.
 */
export type Zone = "WR" | "WA" | "MI";
export type Place = "frei" | "wand" | "ecke";
export type Tone = "leise" | "hoerbar" | "deutlich";
/** Immissionsrichtwerte der TA Lärm für die Nacht, 22 bis 6 Uhr */
export const NIGHT: Record<Zone, { name: string; limit: number }> = { WR: { name: "Reines Wohngebiet", limit: 35 }, WA: { name: "Allgemeines Wohngebiet", limit: 40 }, MI: { name: "Mischgebiet", limit: 45 } };
export const REFLECT: Record<Place, { name: string; db: number }> = { frei: { name: "Frei", db: 0 }, wand: { name: "Vor einer Wand", db: 3 }, ecke: { name: "In einer Ecke", db: 6 } };
/** Tabelle des Leitfadens enthält schon 3 dB; davon wird ab- oder dazugezählt */
export const TONES: Record<Tone, { name: string; db: number }> = { leise: { name: "Kein Brummton", db: -3 }, hoerbar: { name: "Brummton hörbar", db: 0 }, deutlich: { name: "Deutlich hörbar", db: 3 } };
const BASE_TONE = 3;
/** So viel soll unter dem Richtwert bleiben, damit weitere Geräte in der Nachbarschaft Platz haben */
export const MARGIN = 6;
export interface SoundInput { lw: number; place: Place; tone: Tone; distance: number; zone: Zone }
const source = (s: Pick<SoundInput, "lw" | "place" | "tone">): number => s.lw + REFLECT[s.place].db + TONES[s.tone].db + BASE_TONE - 8;
export const soundAt = (s: SoundInput): number => source(s) - 20 * Math.log10(Math.max(1, s.distance));
export const soundDistance = (s: Omit<SoundInput, "distance">, margin = MARGIN): number => Math.max(1, 10 ** ((source(s) - (NIGHT[s.zone].limit - margin)) / 20));
export type Verdict = "gut" | "knapp" | "zulaut";
/** auf ganze dB gerundet wie angezeigt, damit Zahl und Urteil nie auseinanderlaufen */
export function verdict(s: SoundInput): { db: number; limit: number; level: Verdict; need: number } {
  const db = Math.ceil(soundAt(s) - 1e-6), limit = NIGHT[s.zone].limit;
  return { db, limit, level: db <= limit - MARGIN ? "gut" : db <= limit ? "knapp" : "zulaut", need: Math.ceil(soundDistance(s) * 10) / 10 };
}
export const SOUND_SOURCES = [
  { text: "Rechenweg, Zuschläge und Abstände", name: "LAI-Leitfaden für stationäre Geräte", url: "https://umwelt.bremen.de/sixcms/media.php/13/Leitfaden-LAI-Stationaere.pdf" },
  { text: "Richtwerte für die Nacht", name: "Stadt Nürnberg, Merkblatt", url: "https://www.nuernberg.de/imperia/md/umweltamt/dokumente/laerm/merkblatt_luftwaermepumpen.pdf" },
];
