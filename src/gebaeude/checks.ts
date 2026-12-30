/** gemeinsame Form aller Prüfungen (Baurecht, Abstandsflächen, Statik, Energie, Fertigung) */
import type { Point } from "../viewport";
export type CheckLevel = "ok" | "info" | "warn";
export interface Check { level: CheckLevel; title: string; text: string; /** Vorschrift oder Quelle */ law?: string; storey?: string; ids?: string[]; at?: Point }
export const ok = (title: string, text: string, law?: string): Check => ({ level: "ok", title, text, ...(law ? { law } : {}) });
export const de = (v: number, n = 2): string => v.toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: n });
/** Meter mit zwei Stellen aus Millimetern */
export const mt = (mm: number): string => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const worst = (C: Check[]): CheckLevel => (C.some((c) => c.level === "warn") ? "warn" : C.some((c) => c.level === "info") ? "info" : "ok");
