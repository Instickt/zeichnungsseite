/**
 * Normteil-Bibliothek (Regelgewinde M3–M20). Maße als Nennmaße aus Normtabellen.
 * Geprüft am 16.12.2026: ISO 4762 (engineersedge.com), ISO 4017 (boltsparts.github.io), ISO 4032 (wermac.org),
 * ISO 7089 (westfieldfasteners.co.uk), Durchgangslöcher ISO 273 fein/mittel/grob (albanycountyfasteners.com).
 * Geprüft am 22.12.2026: M16/M20 sowie ISO 4014 und ISO 4035 (github.com/boltsparts/BOLTS), ISO 7380-1 und ISO 10642
 * (engineersedge.com, theoretischer Kopfdurchmesser), DIN 985 (aspenfasteners.com, westfieldfasteners.co.uk),
 * ISO 7093-1 (fasten.it), Durchgangslöcher M16/M20 (amesweb.info), Kernlöcher (accu-components.com).
 * Darstellung vereinfacht: ohne Gewinde, Kanten nicht gefast – für Lage, Stückliste und Kollisionsprüfung.
 */
export type StdKind = "ISO4762" | "ISO4017" | "ISO4014" | "ISO7380" | "ISO10642" | "ISO4032" | "ISO4035" | "DIN985" | "ISO7089" | "ISO7093";
export type Size = "M3" | "M4" | "M5" | "M6" | "M8" | "M10" | "M12" | "M16" | "M20";
export const SIZES: Size[] = ["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M16", "M20"];

export interface SizeData {
  d: number; pitch: number;
  /** ISO 4762: Kopfdurchmesser, Kopfhöhe, Schlüsselweite Innensechskant */
  dk: number; k: number; sw: number;
  /** ISO 4017 und ISO 4014: Kopfhöhe, Schlüsselweite */
  k4017: number; s4017: number;
  /** ISO 4032: Schlüsselweite, Mutterhöhe */
  sNut: number; m: number;
  /** ISO 7089: innen, außen, Dicke */
  d1: number; d2: number; h: number;
  /** ISO 273 Durchgangsloch fein / mittel / grob */
  hole: [number, number, number];
  /** übliche Kernlochbohrung für Innengewinde */
  core: number;
  /** ISO 7380-1 (Flachkopf): Kopfdurchmesser, Kopfhöhe, Innensechskant */
  btn?: [number, number, number];
  /** ISO 10642 (Senkkopf 90°): theoretischer Kopfdurchmesser, Kopfhöhe, Innensechskant */
  csk: [number, number, number];
  /** ISO 4035 (niedrige Mutter): Höhe */
  mThin: number;
  /** DIN 985 (selbstsichernd): Schlüsselweite, Höhe */
  lock: [number, number];
  /** ISO 7093-1 (große Scheibe): außen, Dicke */
  big: [number, number];
  /** ISO 4014: kürzeste genormte Länge */
  l4014: number;
}
export const DATA: Record<Size, SizeData> = {
  M3: { d: 3, pitch: 0.5, dk: 5.5, k: 3, sw: 2.5, k4017: 2, s4017: 5.5, sNut: 5.5, m: 2.4, d1: 3.2, d2: 7, h: 0.5, hole: [3.2, 3.4, 3.6], core: 2.5, btn: [5.7, 1.65, 2], csk: [6.72, 1.86, 2], mThin: 1.8, lock: [5.5, 4], big: [9, 0.8], l4014: 20 },
  M4: { d: 4, pitch: 0.7, dk: 7, k: 4, sw: 3, k4017: 2.8, s4017: 7, sNut: 7, m: 3.2, d1: 4.3, d2: 9, h: 0.8, hole: [4.3, 4.5, 4.8], core: 3.3, btn: [7.6, 2.2, 2.5], csk: [8.96, 2.48, 2.5], mThin: 2.2, lock: [7, 5], big: [12, 1], l4014: 25 },
  M5: { d: 5, pitch: 0.8, dk: 8.5, k: 5, sw: 4, k4017: 3.5, s4017: 8, sNut: 8, m: 4.7, d1: 5.3, d2: 10, h: 1, hole: [5.3, 5.5, 5.8], core: 4.2, btn: [9.5, 2.75, 3], csk: [11.2, 3.1, 3], mThin: 2.7, lock: [8, 5], big: [15, 1], l4014: 25 },
  M6: { d: 6, pitch: 1, dk: 10, k: 6, sw: 5, k4017: 4, s4017: 10, sNut: 10, m: 5.2, d1: 6.4, d2: 12, h: 1.6, hole: [6.4, 6.6, 7], core: 5, btn: [10.5, 3.3, 4], csk: [13.44, 3.72, 4], mThin: 3.2, lock: [10, 6], big: [18, 1.6], l4014: 30 },
  M8: { d: 8, pitch: 1.25, dk: 13, k: 8, sw: 6, k4017: 5.3, s4017: 13, sNut: 13, m: 6.8, d1: 8.4, d2: 16, h: 1.6, hole: [8.4, 9, 10], core: 6.8, btn: [14, 4.4, 5], csk: [17.92, 4.96, 5], mThin: 4, lock: [13, 8], big: [24, 2], l4014: 40 },
  M10: { d: 10, pitch: 1.5, dk: 16, k: 10, sw: 8, k4017: 6.4, s4017: 16, sNut: 16, m: 8.4, d1: 10.5, d2: 20, h: 2, hole: [10.5, 11, 12], core: 8.5, btn: [17.5, 5.5, 6], csk: [22.4, 6.2, 6], mThin: 5, lock: [17, 10], big: [30, 2.5], l4014: 45 },
  M12: { d: 12, pitch: 1.75, dk: 18, k: 12, sw: 10, k4017: 7.5, s4017: 18, sNut: 18, m: 10.8, d1: 13, d2: 24, h: 2.5, hole: [13, 13.5, 14.5], core: 10.2, btn: [21, 6.6, 8], csk: [26.88, 7.44, 8], mThin: 6, lock: [19, 12], big: [37, 3], l4014: 50 },
  M16: { d: 16, pitch: 2, dk: 24, k: 16, sw: 14, k4017: 10, s4017: 24, sNut: 24, m: 14.8, d1: 17, d2: 30, h: 3, hole: [17, 17.5, 18.5], core: 14, btn: [28, 8.8, 10], csk: [33.6, 8.8, 10], mThin: 8, lock: [24, 16], big: [50, 3], l4014: 65 },
  M20: { d: 20, pitch: 2.5, dk: 30, k: 20, sw: 17, k4017: 12.5, s4017: 30, sNut: 30, m: 18, d1: 21, d2: 37, h: 3, hole: [21, 22, 24], core: 17.5, csk: [40.32, 10.16, 12], mThin: 10, lock: [30, 20], big: [60, 4], l4014: 80 },
};
/** übliche Handelslängen für Schrauben (mm) */
export const LENGTHS = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150];

export type StdType = "screw" | "nut" | "washer";
export const KIND_INFO: Record<StdKind, { name: string; short: string; norm: string; type: StdType; screw: boolean; text: string }> = {
  ISO4762: { name: "Zylinderschraube mit Innensechskant", short: "Zylinderschraube", norm: "ISO 4762", type: "screw", screw: true, text: "Der Klassiker im Maschinenbau: kleiner Kopf, mit Inbusschlüssel anziehbar – passt auch in Senkungen." },
  ISO4017: { name: "Sechskantschraube, Gewinde bis Kopf", short: "Sechskantschraube", norm: "ISO 4017", type: "screw", screw: true, text: "Mit Maul- oder Ringschlüssel anziehbar; braucht außen herum Platz für den Schlüssel." },
  ISO4014: { name: "Sechskantschraube mit Schaft", short: "Sechskantschraube mit Schaft", norm: "ISO 4014", type: "screw", screw: true, text: "Glatter Schaft unter dem Kopf, Gewinde nur vorne – für längere Verbindungen." },
  ISO7380: { name: "Flachkopfschraube mit Innensechskant", short: "Flachkopfschraube", norm: "ISO 7380-1", type: "screw", screw: true, text: "Flacher, runder Kopf für sichtbare Stellen und wenig Platz nach oben. Nicht für hohe Vorspannung." },
  ISO10642: { name: "Senkschraube mit Innensechskant", short: "Senkschraube", norm: "ISO 10642", type: "screw", screw: true, text: "Schließt bündig mit der Fläche ab. Die Bohrung braucht dafür eine 90°-Senkung. Die Länge zählt mit Kopf." },
  ISO4032: { name: "Sechskantmutter", short: "Mutter", norm: "ISO 4032", type: "nut", screw: false, text: "Gegenstück zur Schraube bei Durchgangsbohrungen ohne Gewinde." },
  ISO4035: { name: "Sechskantmutter, niedrige Form", short: "Niedrige Mutter", norm: "ISO 4035", type: "nut", screw: false, text: "Halb so hoch, als Kontermutter oder bei wenig Platz. Trägt weniger als eine normale Mutter." },
  DIN985: { name: "Sechskantmutter, selbstsichernd (Klemmteil)", short: "Sicherungsmutter", norm: "DIN 985", type: "nut", screw: false, text: "Mit Kunststoffring gegen Losdrehen, z. B. bei Vibration. Nur einmal verwenden." },
  ISO7089: { name: "Scheibe (flach)", short: "Scheibe", norm: "ISO 7089", type: "washer", screw: false, text: "Verteilt die Kraft unter Kopf oder Mutter und schont die Oberfläche." },
  ISO7093: { name: "Scheibe, große Reihe", short: "Große Scheibe", norm: "ISO 7093-1", type: "washer", screw: false, text: "Etwa dreimal so breit wie die Schraube – für weiches Material, dünnes Blech und Langlöcher." },
};
export const kindsOf = (t: StdType): StdKind[] => (Object.keys(KIND_INFO) as StdKind[]).filter((k) => KIND_INFO[k].type === t);
/** Größen, die es in dieser Norm hier gibt */
export const sizesOf = (k: StdKind): Size[] => SIZES.filter((s) => k !== "ISO7380" || DATA[s].btn);
/** Längen, die zu Norm und Größe passen (Untergrenze: ISO 4014 laut Norm, sonst Kopf bzw. etwa 1 × d) */
export const lengthsOf = (k: StdKind, s: Size): number[] => (KIND_INFO[k].screw ? LENGTHS.filter((l) => l >= (k === "ISO4014" ? DATA[s].l4014 : k === "ISO10642" ? DATA[s].csk[1] + DATA[s].d * 0.75 : DATA[s].d)) : []);

export const nutHeight = (k: StdKind, s: Size): number => (k === "DIN985" ? DATA[s].lock[1] : k === "ISO4035" ? DATA[s].mThin : DATA[s].m);
export const washerHeight = (k: StdKind, s: Size): number => (k === "ISO7093" ? DATA[s].big[1] : DATA[s].h);

/** Ausführung: Festigkeitsklasse bzw. Werkstoff und Oberfläche */
export const GRADES: Record<StdType, string[]> = {
  screw: ["8.8", "10.9", "12.9", "A2-70", "A4-70", "A4-80"],
  nut: ["8", "10", "A2-70", "A4-70", "A4-80"],
  washer: ["200 HV", "300 HV", "A2", "A4"],
};
export const FINISHES = ["blank", "verzinkt", "brüniert", "Zinklamelle"];
export const isStainless = (grade?: string): boolean => /^A[24]/.test(grade ?? "");
/** passende Ausführung von Mutter und Scheibe zur Schraube */
export function matchGrade(screw: string, t: StdType): string {
  if (t === "screw") return screw;
  if (isStainless(screw)) return t === "nut" ? screw : screw.slice(0, 2);
  const strong = screw === "10.9" || screw === "12.9";
  return t === "nut" ? (strong ? "10" : "8") : strong ? "300 HV" : "200 HV";
}
/** Werkstoff und Dichte (g/cm³) aus der Ausführung; ohne Angabe wird Stahl angenommen */
export function stdMaterial(s: StdSpec): { name: string; density: number } {
  if (/^A2/.test(s.grade ?? "")) return { name: "Edelstahl A2", density: 7.9 };
  if (/^A4/.test(s.grade ?? "")) return { name: "Edelstahl A4", density: 8.0 };
  return { name: "Stahl", density: 7.85 };
}

export interface StdSpec { kind: StdKind; size: Size; length?: number; grade?: string; finish?: string }
/** Schlüssel der Geometrie (ohne Ausführung – die ändert die Form nicht) */
export const stdKey = (s: StdSpec) => `std:${s.kind}:${s.size}${s.length ? "x" + s.length : ""}`;
export const stdName = (s: StdSpec) => (s.length ? `${s.size} × ${s.length} ${KIND_INFO[s.kind].short}` : `${KIND_INFO[s.kind].short} ${s.size}`);
export const stdNorm = (s: StdSpec) => `${KIND_INFO[s.kind].norm} – ${s.size}${s.length ? " × " + s.length : ""}`;
export const stdExec = (s: StdSpec) => [s.grade, isStainless(s.grade) ? undefined : s.finish].filter(Boolean).join(", ");
export function parseStdKey(key: string): StdSpec | null {
  const m = /^std:((?:ISO|DIN)\d+):(M\d+)(?:x(\d+))?$/.exec(key);
  if (!m || !(m[1] in KIND_INFO) || !(m[2] in DATA)) return null;
  return { kind: m[1] as StdKind, size: m[2] as Size, length: m[3] ? Number(m[3]) : undefined };
}

export type HoleClass = { type: "clearance"; size: Size; fit: "fein" | "mittel" | "grob" } | { type: "core"; size: Size } | null;
/** Alle Norm-Größen, zu denen ein Bohrungsdurchmesser passt (Ø 17,5 ist z. B. Durchgang M16 und Kernloch M20) */
export function classifyHoleAll(dia: number, tol = 0.06): NonNullable<HoleClass>[] {
  const out: NonNullable<HoleClass>[] = [], fits = ["fein", "mittel", "grob"] as const;
  for (const s of SIZES) {
    const i = DATA[s].hole.findIndex((h) => Math.abs(h - dia) <= tol);
    if (i >= 0) out.push({ type: "clearance", size: s, fit: fits[i] });
  }
  for (const s of SIZES) if (Math.abs(DATA[s].core - dia) <= 0.15) out.push({ type: "core", size: s });
  return out;
}
/** Bohrungsdurchmesser einer Norm-Größe zuordnen (Durchgangsloch nach ISO 273 oder Kernloch). Passt nichts: null. */
export const classifyHole = (dia: number, tol = 0.06): HoleClass => classifyHoleAll(dia, tol)[0] ?? null;

/**
 * Schraubenlänge nach Faustregel:
 * Durchgang mit Mutter: Klemmlänge + Scheibe(n) + Mutterhöhe + 2 Gewindegänge Überstand.
 * Gewindeloch: Klemmlänge + Scheibe + Einschraubtiefe 1 × d (Stahl) – höchstens bis zur Tiefe der Gewindebohrung.
 * Ergebnis: nächste Handelslänge, die mindestens so lang ist (bzw. bei Gewindelöchern nicht länger als möglich).
 */
export function screwLength(o: { size: Size; grip: number; washers: number; nut: boolean; threadDepth?: number; nutH?: number; washerH?: number; lengths?: number[] }): { length: number | null; need: number; max?: number; rule: string } {
  const D = DATA[o.size], h = o.washerH ?? D.h, m = o.nutH ?? D.m, list = o.lengths ?? LENGTHS;
  if (o.nut) {
    const need = o.grip + o.washers * h + m + 2 * D.pitch;
    const length = list.find((l) => l >= need - 1e-6) ?? null;
    return { length, need, rule: `Klemmlänge ${f(o.grip)} + ${o.washers} Scheibe(n) à ${f(h)} + Mutter ${f(m)} + 2 Gewindegänge ${f(2 * D.pitch)} = ${f(need)} mm` };
  }
  const need = o.grip + o.washers * h + D.d;
  const max = o.threadDepth !== undefined ? o.grip + o.washers * h + o.threadDepth : undefined;
  const fit = list.filter((l) => l >= need - 1e-6 && (max === undefined || l <= max + 1e-6));
  return { length: fit[0] ?? null, need, max, rule: `Klemmlänge ${f(o.grip)} + ${o.washers} Scheibe(n) à ${f(h)} + Einschraubtiefe 1 × d = ${f(D.d)} → mind. ${f(need)} mm${max !== undefined ? `, höchstens ${f(max)} mm (Tiefe der Gewindebohrung)` : ""}` };
}
const f = (x: number) => (Math.round(x * 10) / 10).toLocaleString("de-DE");
