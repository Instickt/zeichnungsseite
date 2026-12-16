/**
 * Normteil-Bibliothek (Regelgewinde M3–M12). Maße als Nennmaße aus den Normtabellen, geprüft am 16.12.2026 an:
 * ISO 4762 (engineersedge.com), ISO 4017 (boltsparts.github.io), ISO 4032 (wermac.org),
 * ISO 7089 (westfieldfasteners.co.uk), Durchgangslöcher ISO 273 fein/mittel/grob (albanycountyfasteners.com).
 * Darstellung vereinfacht: ohne Gewinde, Kanten nicht gefast – für Lage, Stückliste und Kollisionsprüfung.
 */
export type StdKind = "ISO4762" | "ISO4017" | "ISO4032" | "ISO7089";
export type Size = "M3" | "M4" | "M5" | "M6" | "M8" | "M10" | "M12";
export const SIZES: Size[] = ["M3", "M4", "M5", "M6", "M8", "M10", "M12"];

export interface SizeData {
  d: number; pitch: number;
  /** ISO 4762: Kopfdurchmesser, Kopfhöhe, Schlüsselweite Innensechskant */
  dk: number; k: number; sw: number;
  /** ISO 4017: Kopfhöhe, Schlüsselweite */
  k4017: number; s4017: number;
  /** ISO 4032: Schlüsselweite, Mutterhöhe */
  sNut: number; m: number;
  /** ISO 7089: innen, außen, Dicke */
  d1: number; d2: number; h: number;
  /** ISO 273 Durchgangsloch fein / mittel / grob */
  hole: [number, number, number];
  /** übliche Kernlochbohrung für Innengewinde */
  core: number;
}
export const DATA: Record<Size, SizeData> = {
  M3: { d: 3, pitch: 0.5, dk: 5.5, k: 3, sw: 2.5, k4017: 2, s4017: 5.5, sNut: 5.5, m: 2.4, d1: 3.2, d2: 7, h: 0.5, hole: [3.2, 3.4, 3.6], core: 2.5 },
  M4: { d: 4, pitch: 0.7, dk: 7, k: 4, sw: 3, k4017: 2.8, s4017: 7, sNut: 7, m: 3.2, d1: 4.3, d2: 9, h: 0.8, hole: [4.3, 4.5, 4.8], core: 3.3 },
  M5: { d: 5, pitch: 0.8, dk: 8.5, k: 5, sw: 4, k4017: 3.5, s4017: 8, sNut: 8, m: 4.7, d1: 5.3, d2: 10, h: 1, hole: [5.3, 5.5, 5.8], core: 4.2 },
  M6: { d: 6, pitch: 1, dk: 10, k: 6, sw: 5, k4017: 4, s4017: 10, sNut: 10, m: 5.2, d1: 6.4, d2: 12, h: 1.6, hole: [6.4, 6.6, 7], core: 5 },
  M8: { d: 8, pitch: 1.25, dk: 13, k: 8, sw: 6, k4017: 5.3, s4017: 13, sNut: 13, m: 6.8, d1: 8.4, d2: 16, h: 1.6, hole: [8.4, 9, 10], core: 6.8 },
  M10: { d: 10, pitch: 1.5, dk: 16, k: 10, sw: 8, k4017: 6.4, s4017: 16, sNut: 16, m: 8.4, d1: 10.5, d2: 20, h: 2, hole: [10.5, 11, 12], core: 8.5 },
  M12: { d: 12, pitch: 1.75, dk: 18, k: 12, sw: 10, k4017: 7.5, s4017: 18, sNut: 18, m: 10.8, d1: 13, d2: 24, h: 2.5, hole: [13, 13.5, 14.5], core: 10.2 },
};
/** übliche Handelslängen für Schrauben (mm) */
export const LENGTHS = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120];

export const KIND_INFO: Record<StdKind, { name: string; short: string; screw: boolean; text: string }> = {
  ISO4762: { name: "Zylinderschraube mit Innensechskant", short: "Zylinderschraube", screw: true, text: "Der Klassiker im Maschinenbau: kleiner Kopf, mit Inbusschlüssel anziehbar – passt auch in Senkungen." },
  ISO4017: { name: "Sechskantschraube, Gewinde bis Kopf", short: "Sechskantschraube", screw: true, text: "Mit Maul- oder Ringschlüssel anziehbar; braucht außen herum Platz für den Schlüssel." },
  ISO4032: { name: "Sechskantmutter", short: "Mutter", screw: false, text: "Gegenstück zur Schraube bei Durchgangsbohrungen ohne Gewinde." },
  ISO7089: { name: "Scheibe (flach)", short: "Scheibe", screw: false, text: "Verteilt die Kraft unter Kopf oder Mutter und schont die Oberfläche." },
};

export interface StdSpec { kind: StdKind; size: Size; length?: number }
export const stdKey = (s: StdSpec) => `std:${s.kind}:${s.size}${s.length ? "x" + s.length : ""}`;
export const stdName = (s: StdSpec) => (s.length ? `${s.size} × ${s.length} ${KIND_INFO[s.kind].short}` : `${KIND_INFO[s.kind].short} ${s.size}`);
export const stdNorm = (s: StdSpec) => `ISO ${s.kind.slice(3)} – ${s.size}${s.length ? " × " + s.length : ""}`;
export function parseStdKey(key: string): StdSpec | null {
  const m = /^std:(ISO\d+):(M\d+)(?:x(\d+))?$/.exec(key);
  if (!m || !(m[1] in KIND_INFO) || !(m[2] in DATA)) return null;
  return { kind: m[1] as StdKind, size: m[2] as Size, length: m[3] ? Number(m[3]) : undefined };
}

export type HoleClass = { type: "clearance"; size: Size; fit: "fein" | "mittel" | "grob" } | { type: "core"; size: Size } | null;
/** Bohrungsdurchmesser einer Norm-Größe zuordnen (Durchgangsloch nach ISO 273 oder Kernloch). Passt nichts: null. */
export function classifyHole(dia: number, tol = 0.06): HoleClass {
  for (const s of SIZES) {
    const fits = ["fein", "mittel", "grob"] as const;
    const i = DATA[s].hole.findIndex((h) => Math.abs(h - dia) <= tol);
    if (i >= 0) return { type: "clearance", size: s, fit: fits[i] };
  }
  for (const s of SIZES) if (Math.abs(DATA[s].core - dia) <= 0.15) return { type: "core", size: s };
  return null;
}

/**
 * Schraubenlänge nach Faustregel:
 * Durchgang mit Mutter: Klemmlänge + Scheibe(n) + Mutterhöhe + 2 Gewindegänge Überstand.
 * Gewindeloch: Klemmlänge + Scheibe + Einschraubtiefe 1 × d (Stahl) – höchstens bis zur Tiefe der Gewindebohrung.
 * Ergebnis: nächste Handelslänge, die mindestens so lang ist (bzw. bei Gewindelöchern nicht länger als möglich).
 */
export function screwLength(o: { size: Size; grip: number; washers: number; nut: boolean; threadDepth?: number }): { length: number | null; need: number; max?: number; rule: string } {
  const D = DATA[o.size];
  if (o.nut) {
    const need = o.grip + o.washers * D.h + D.m + 2 * D.pitch;
    const length = LENGTHS.find((l) => l >= need - 1e-6) ?? null;
    return { length, need, rule: `Klemmlänge ${f(o.grip)} + ${o.washers} Scheibe(n) à ${f(D.h)} + Mutter ${f(D.m)} + 2 Gewindegänge ${f(2 * D.pitch)} = ${f(need)} mm` };
  }
  const need = o.grip + o.washers * D.h + D.d;
  const max = o.threadDepth !== undefined ? o.grip + o.washers * D.h + o.threadDepth : undefined;
  const fit = LENGTHS.filter((l) => l >= need - 1e-6 && (max === undefined || l <= max + 1e-6));
  return { length: fit[0] ?? null, need, max, rule: `Klemmlänge ${f(o.grip)} + ${o.washers} Scheibe(n) à ${f(D.h)} + Einschraubtiefe 1 × d = ${f(D.d)} → mind. ${f(need)} mm${max !== undefined ? `, höchstens ${f(max)} mm (Tiefe der Gewindebohrung)` : ""}` };
}
const f = (x: number) => (Math.round(x * 10) / 10).toLocaleString("de-DE");
