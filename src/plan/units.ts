/** Längen in der Planung: Anzeige und Eingabe in mm, cm oder m. */
import { PLAN_UNIT_MM, type PlanPage, type PlanUnit } from "./model";

export function formatPlanNumber(mm: number, unit: PlanUnit): string {
  const v = mm / PLAN_UNIT_MM[unit];
  const digits = unit === "m" ? 2 : unit === "cm" ? 1 : 0;
  return v.toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

/** Länge als Text. Ohne Maßstab gibt es keine Länge, nur einen deutlichen Hinweis. */
export function formatPlanLength(worldLen: number, page: PlanPage, unit: PlanUnit): string {
  if (!page.calibration) return "Länge unbekannt (Maßstab fehlt)";
  return `${formatPlanNumber(worldLen, unit)} ${unit}`;
}

/** Liest eine Längenangabe („12,5“, „12,5 m“, „1250 mm“). Ohne Einheit gilt `unit`. Ergebnis in mm. */
export function parsePlanLength(text: string, unit: PlanUnit): { ok: true; mm: number } | { ok: false; error: string } {
  const t = text.trim().replace(/\s+/g, "").toLowerCase();
  if (!t) return { ok: false, error: "Bitte einen Wert eingeben." };
  const m = /^(-?\d+(?:[.,]\d+)?)(mm|cm|m)?$/.exec(t);
  if (!m) return { ok: false, error: "Bitte eine Zahl eingeben, z. B. 12,5 oder 12,5 m." };
  const v = parseFloat(m[1].replace(",", "."));
  const u = (m[2] as PlanUnit | undefined) ?? unit;
  if (!(v > 0)) return { ok: false, error: "Der Wert muss größer als 0 sein." };
  return { ok: true, mm: v * PLAN_UNIT_MM[u] };
}
