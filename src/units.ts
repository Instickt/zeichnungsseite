/**
 * Einheiten: Intern rechnet die App IMMER in Millimetern.
 * Umgerechnet wird nur bei Eingabe und Anzeige.
 */

export type Unit = "mm" | "cm" | "in";

export const UNITS: { id: Unit; label: string; mmPerUnit: number }[] = [
  { id: "mm", label: "Millimeter (mm)", mmPerUnit: 1 },
  { id: "cm", label: "Zentimeter (cm)", mmPerUnit: 10 },
  { id: "in", label: "Zoll (in)", mmPerUnit: 25.4 }, // 1 Zoll = 25,4 mm (exakt, internationale Definition)
];

export function mmPerUnit(unit: Unit): number {
  const u = UNITS.find((x) => x.id === unit);
  if (!u) throw new Error(`Unbekannte Einheit: ${unit}`);
  return u.mmPerUnit;
}

export function toMm(value: number, unit: Unit): number {
  return value * mmPerUnit(unit);
}

export function fromMm(mm: number, unit: Unit): number {
  return mm / mmPerUnit(unit);
}

/** Formatiert einen mm-Wert in der gewählten Einheit mit deutschem Dezimalkomma. */
export function formatLength(mm: number, unit: Unit, decimals?: number): string {
  const d = decimals ?? (unit === "in" ? 3 : unit === "cm" ? 2 : 2);
  const v = fromMm(mm, unit);
  // Überflüssige Nullen entfernen: 12,50 -> 12,5 ; 12,00 -> 12
  const fixed = v.toFixed(d).replace(/\.?0+$/, "");
  return `${fixed.replace(".", ",")} ${unit}`;
}

export type ParseResult = { ok: true; mm: number } | { ok: false; error: string };

/**
 * Liest eine Längeneingabe. Erlaubt Komma oder Punkt als Dezimaltrennzeichen
 * und optional eine Einheit direkt dahinter ("12,5", "1.2 cm", "0,5in").
 * Ohne Einheit gilt `defaultUnit`.
 */
export function parseLength(input: string, defaultUnit: Unit): ParseResult {
  const text = input.trim().toLowerCase().replace(/\s+/g, "");
  if (text === "") return { ok: false, error: "Bitte einen Wert eingeben." };
  const m = /^([+-]?\d+(?:[.,]\d+)?|[+-]?[.,]\d+)(mm|cm|in|zoll|")?$/.exec(text);
  if (!m) {
    return {
      ok: false,
      error: `„${input.trim()}“ ist keine gültige Länge. Beispiel: 12,5 oder 12,5 mm`,
    };
  }
  const value = Number(m[1].replace(",", "."));
  let unit: Unit = defaultUnit;
  if (m[2]) unit = m[2] === "zoll" || m[2] === '"' ? "in" : (m[2] as Unit);
  if (!Number.isFinite(value)) return { ok: false, error: "Der Wert ist keine Zahl." };
  return { ok: true, mm: toMm(value, unit) };
}
