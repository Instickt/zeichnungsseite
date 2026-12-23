/**
 * Elektro: Kabel berechnen (Kupfer, PVC, 230/400 V). Gleiche Reihenfolge wie bei der Planung von Hand:
 * Betriebsstrom -> Sicherung -> Belastbarkeit (Verlegeart, Häufung, Temperatur) -> Spannungsfall -> Abschaltung.
 *
 * Werte: ABB „Kabel- und Leitungsdimensionierung“ 2CDC400027D0104 (10/2023), Tabelle 3 (25 °C, nach DIN VDE 0298-4), Tabelle 7
 * (Häufung) und Tabelle 5 (Temperatur, dort auf 30 °C bezogen). KAPPA und RHO_HOT sind so gewählt, dass die Längen der Tabellen
 * 11 und 13 herauskommen (siehe Test). Das ist eine Planungshilfe: Freigabe und Messung bleiben Sache der Elektrofachkraft.
 */
export type Verlegeart = "A1" | "A2" | "B1" | "B2" | "C" | "E";
export type Curve = "B" | "C";
export type Phases = 1 | 3;

export const VERLEGEART: Record<Verlegeart, string> = {
  A1: "Einzeladern im Rohr in gedämmter Wand",
  A2: "Kabel im Rohr in gedämmter Wand",
  B1: "Einzeladern im Rohr auf oder in der Wand",
  B2: "Kabel im Rohr oder Kanal auf der Wand",
  C: "Kabel direkt auf oder in der Wand",
  E: "Kabel frei in Luft, auf der Kabelrinne",
};
/** Auslösung der Sicherung, für die Auswahl */
export const CURVES: Record<Curve, string> = { B: "B, üblich für Licht und Steckdosen", C: "C, für Motoren und Geräte mit Anlaufstrom" };
export const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25] as const;
/** Belastbarkeit in A bei 25 °C: je Verlegeart erst 2, dann 3 belastete Adern, Spalten wie SECTIONS */
const IZ: Record<Verlegeart, [number[], number[]]> = {
  A1: [[16.5, 21, 28, 36, 49, 65, 85], [14.5, 19, 25, 33, 45, 59, 77]],
  A2: [[16.5, 19.5, 27, 34, 46, 60, 80], [14, 18.5, 24, 31, 41, 55, 72]],
  B1: [[18.5, 25, 34, 43, 60, 81, 107], [16.5, 22, 30, 38, 53, 72, 94]],
  B2: [[17.5, 24, 32, 40, 55, 73, 95], [16, 21, 29, 36, 50, 66, 85]],
  C: [[21, 29, 38, 49, 67, 90, 119], [18.5, 25, 35, 43, 63, 81, 102]],
  E: [[23, 32, 42, 54, 74, 100, 126], [19.5, 27, 36, 46, 64, 85, 107]],
};
export const RATINGS = [6, 10, 13, 16, 20, 25, 32, 40, 50, 63, 80, 100];
const GROUP: [number, number][] = [[1, 1], [2, 0.8], [3, 0.7], [4, 0.65], [5, 0.6], [6, 0.57], [8, 0.52], [10, 0.48], [12, 0.45], [14, 0.43]];
const TEMP30: [number, number][] = [[25, 1.06], [30, 1], [35, 0.94], [40, 0.87]];

export const KAPPA = 52; // m/(Ω·mm²), betriebswarm
const RHO_HOT = 0.0222; // Ω·mm²/m bei 80 °C (Kurzschluss)
const C_MIN = 0.95;
export const MAX_DROP = 3; // % ab Zähler

export const iz = (v: Verlegeart, a: number, ph: Phases): number => IZ[v][ph === 1 ? 0 : 1][SECTIONS.indexOf(a as 1.5)] ?? 0;
/** Zwischenwerte: immer der nächste ungünstigere Tabellenwert */
export const groupFactor = (n: number): number => (GROUP.find(([k]) => k >= n) ?? GROUP[GROUP.length - 1])[1];
export const tempFactor = (t: number): number => (TEMP30.find(([k]) => k >= t) ?? TEMP30[TEMP30.length - 1])[1] / 1.06;

export function current(watt: number, ph: Phases, cos = 1): number { return watt / (ph === 1 ? 230 * cos : Math.sqrt(3) * 400 * cos); }
export function dropPercent(amp: number, len: number, a: number, ph: Phases, cos = 1): number {
  const u = ((ph === 1 ? 2 : Math.sqrt(3)) * len * amp * cos) / (KAPPA * a);
  return (u / (ph === 1 ? 230 : 400)) * 100;
}
/** kleinster Kurzschlussstrom am Leitungsende (Außenleiter gegen Schutzleiter) */
export function faultCurrent(len: number, a: number, zv: number): number { return (C_MIN * 230) / (zv + (2 * len * RHO_HOT) / a); }
export const tripCurrent = (inA: number, c: Curve): number => inA * (c === "B" ? 5 : 10);

export interface CableInput {
  /** Leistung in W; null = Steckdosen, dann zählt die volle Sicherung */
  watt: number | null;
  phases: Phases;
  cos?: number;
  /** Länge bis zum entferntesten Punkt in m */
  length: number;
  verlegeart: Verlegeart;
  /** so viele Kabel liegen gebündelt nebeneinander, dieses mitgezählt */
  grouped: number;
  temp: number;
  curve: Curve;
  /** feste oder kleinste erlaubte Sicherung */
  fuse?: number;
  minFuse?: number;
  minSection?: number;
  /** Querschnitt vom Planer festgelegt: nur diesen prüfen */
  section?: number;
  /** Schleifenimpedanz bis zum Verteiler in Ω */
  zv: number;
  /** Spannungsfall vom Zähler bis zu diesem Verteiler in % */
  before?: number;
}
export interface CableResult {
  ok: boolean; ib: number; fuse: number; curve: Curve; section: number;
  iz: number; drop: number; ik: number; ia: number; maxLength: number;
  /** woran der nächstkleinere Querschnitt gescheitert ist */
  reason: "belastbarkeit" | "spannungsfall" | "abschaltung" | "mindest";
}
type Fail = Exclude<CableResult["reason"], "mindest">;

export function sizeCable(c: CableInput): CableResult {
  const cos = c.cos ?? 1, before = c.before ?? 0;
  const need = c.watt === null ? 0 : current(c.watt, c.phases, cos);
  const fuse = c.fuse ?? RATINGS.find((r) => r >= Math.max(need, c.minFuse ?? 0)) ?? RATINGS[RATINGS.length - 1];
  const ib = c.watt === null ? fuse : need;
  const f = groupFactor(c.grouped) * tempFactor(c.temp);
  const ia = tripCurrent(fuse, c.curve);
  const at = (a: number) => {
    const izr = iz(c.verlegeart, a, c.phases) * f, drop = before + dropPercent(ib, c.length, a, c.phases, cos), ik = faultCurrent(c.length, a, c.zv);
    const fail: Fail | null = izr < fuse || ib > fuse ? "belastbarkeit" : drop > MAX_DROP ? "spannungsfall" : ik < ia ? "abschaltung" : null;
    const lDrop = (MAX_DROP - before) / dropPercent(ib, 1, a, c.phases, cos), lTrip = (((C_MIN * 230) / ia - c.zv) * a) / (2 * RHO_HOT);
    return { fail, r: { ib, fuse, curve: c.curve, section: a, iz: izr, drop, ik, ia, maxLength: Math.max(0, Math.min(lDrop, lTrip)) } };
  };
  let reason: CableResult["reason"] = "mindest", last = at(SECTIONS[0]);
  for (const a of SECTIONS) {
    if (c.section ? a !== c.section : a < (c.minSection ?? 0)) continue;
    last = at(a);
    if (!last.fail) return { ok: true, reason, ...last.r };
    reason = last.fail;
  }
  return { ok: false, reason, ...last.r };
}

/** Kabelname, z. B. „NYM-J 3×1,5“ */
export const cableName = (a: number, ph: Phases, type: "NYM-J" | "NYY-J" = "NYM-J"): string => `${type} ${ph === 1 ? 3 : 5}×${String(a).replace(".", ",")}`;

/** Außendurchmesser in mm: grobe Richtwerte für NYM-J, je Hersteller etwas anders (nur für die Belegung der Kabelrinne) */
const OD: Record<Phases, number[]> = { 1: [9, 10.5, 12, 13.5, 16.5, 20, 25], 3: [10.5, 12.5, 14.5, 16, 19.5, 23, 28.5] };
export const outerDiameter = (a: number, ph: Phases): number => OD[ph][SECTIONS.indexOf(a as 1.5)];
/** Füllung einer Kabelrinne in % (Quadrate der Durchmesser gegen den Innenquerschnitt) */
export const trayFill = (cables: { section: number; phases: Phases }[], w: number, h: number): number => (cables.reduce((s, c) => s + outerDiameter(c.section, c.phases) ** 2, 0) / (w * h)) * 100;

/** Überschlag Beleuchtung nach dem Wirkungsgradverfahren: n = E·A / (Φ·η·WF), aufgerundet auf ein gleichmäßiges Raster */
export function luminaires(lux: number, w: number, l: number, lumen: number, eta: number, wf: number): { need: number; rows: number; cols: number; lux: number } {
  const need = (lux * w * l) / (lumen * eta * wf);
  let best = { rows: 1, cols: Math.ceil(need), score: Infinity };
  for (let rows = 1; rows <= Math.ceil(need); rows++) {
    const cols = Math.ceil(need / rows), ratio = l / cols / (w / rows);
    const score = rows * cols - need + 4 * Math.abs(Math.log(ratio));
    if (score < best.score) best = { rows, cols, score };
  }
  return { need, rows: best.rows, cols: best.cols, lux: (best.rows * best.cols * lumen * eta * wf) / (w * l) };
}
