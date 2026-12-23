/**
 * Zuleitung, Schutzleiter und Potentialausgleich. Belastbarkeit aus derselben Tabelle wie die Stromkreise.
 * Schutzleiter und Schutzpotentialausgleich nach DIN VDE 0100-540: gleich dem Außenleiter bis 16 mm², bis 35 mm² genügen 16 mm²,
 * darüber die Hälfte; Potentialausgleich halb so groß wie der größte Schutzleiter, mindestens 6 mm², mehr als 25 mm² ist nicht nötig.
 */
import { SECTIONS, dropPercent, iz, tempFactor } from "./calc";
import type { Plan } from "./circuits";

const STEPS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];
const up = (a: number) => STEPS.find((s) => s >= a) ?? a;
export const protective = (a: number): number => (a <= 16 ? a : a <= 35 ? 16 : up(a / 2));
export const bonding = (pe: number): number => up(Math.min(25, Math.max(6, pe / 2)));

export interface Feeder {
  /** Belastbarkeit in A; null = Querschnitt steht nicht in der Tabelle */
  iz: number | null; ok: boolean | null;
  /** kleinster Querschnitt, der zur Vorsicherung passt; null = größer als die Tabelle */
  need: number | null;
  /** Spannungsfall bei der gerechneten Last in % */
  drop: number; pe: number; pa: number;
  /** größter Kurzschlussstrom am Verteiler in kA, Überschlag aus der Schleifenimpedanz */
  ik: number;
  /** nötiges Schaltvermögen der Sicherungsautomaten in kA */
  breaking: 6 | 10 | null;
}
export function feederOf(p: Plan): Feeder {
  const b = p.site.basis, f = tempFactor(b.temp), at = (a: number) => iz("C", a, 3) * f, known = (SECTIONS as readonly number[]).includes(b.feederSection);
  const cur = known ? at(b.feederSection) : null, pe = protective(b.feederSection);
  // Schleife = Hinweg und Rückweg; dreipolig fehlt der Rückweg, deshalb die halbe Impedanz
  const ik = (1.05 * 230) / (b.zv / 2) / 1000;
  return { iz: cur, ok: cur === null ? null : cur >= b.feederFuse, need: SECTIONS.find((a) => at(a) >= b.feederFuse) ?? null, drop: dropPercent(p.load.amp, b.feederLength, b.feederSection, 3), pe, pa: bonding(pe), ik, breaking: ik <= 6 ? 6 : ik <= 10 ? 10 : null };
}

/** Strom im Jahr; null, solange Stunden oder Preis fehlen (dafür wird nichts angenommen) */
export function yearly(p: Plan): { kwh: number; euro: number } | null {
  const { hours, price } = p.site.basis; if (!hours || !price) return null;
  const kwh = (p.load.used / 1000) * hours; return { kwh, euro: kwh * price };
}

/** Sollwerte zum Messen je Stromkreis */
export interface Target { zmax: number; zgoal: number; zcalc: number }
export const targetOf = (c: Plan["circuits"][number]): Target => ({ zmax: 230 / c.cable.ia, zgoal: ((230 / c.cable.ia) * 2) / 3, zcalc: (0.95 * 230) / c.cable.ik });
