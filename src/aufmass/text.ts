/** Meter mit zwei Nachkommastellen */
export const fmt = (mm: number): string => `${(mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
/** „2,45“ (Meter) → mm; null = keine Zahl */
export function parseM(t: string): number | null { const v = Number(t.trim().replace(/\s*m$/i, "").replace(",", ".")); return t.trim() && Number.isFinite(v) && v > 0 && v < 200 ? v * 1000 : null; }
