/**
 * Metrisches ISO-Regelgewinde (ISO 261/262, Grundprofil ISO 68-1).
 * Steigungen aus ISO 261 (Regelgewinde, Reihe 1 und 2). Kernlochbohrung = d − P (übliche Regel, z. B. M8 → 6,8).
 */
export interface ThreadSize { name: string; d: number; P: number }

export const ISO_COARSE: ThreadSize[] = [
  ["M1", 1, 0.25], ["M1,2", 1.2, 0.25], ["M1,6", 1.6, 0.35], ["M2", 2, 0.4], ["M2,5", 2.5, 0.45], ["M3", 3, 0.5],
  ["M4", 4, 0.7], ["M5", 5, 0.8], ["M6", 6, 1], ["M8", 8, 1.25], ["M10", 10, 1.5], ["M12", 12, 1.75],
  ["M14", 14, 2], ["M16", 16, 2], ["M18", 18, 2.5], ["M20", 20, 2.5], ["M22", 22, 2.5], ["M24", 24, 3],
  ["M27", 27, 3], ["M30", 30, 3.5], ["M33", 33, 3.5], ["M36", 36, 4], ["M42", 42, 4.5], ["M48", 48, 5],
].map(([name, d, P]) => ({ name: name as string, d: d as number, P: P as number }));

export function threadSize(name: string): ThreadSize | null {
  const n = name.trim().toUpperCase().replace(".", ",");
  return ISO_COARSE.find((t) => t.name.toUpperCase() === n) ?? null;
}

/** Profilmaße: H = 0,866 P; Außen-Kern d3 = d − 1,22687 P; Innen-Kern D1 = d − 1,08253 P. */
export function threadProfile(t: ThreadSize): { H: number; d3: number; D1: number; tapDrill: number } {
  const H = (Math.sqrt(3) / 2) * t.P;
  return { H, d3: t.d - (17 / 12) * H, D1: t.d - (5 / 4) * H, tapDrill: Math.round((t.d - t.P) * 100) / 100 };
}

/**
 * Vorschlag aus dem Durchmesser der angetippten Zylinderfläche. Außen (Bolzen): Durchmesser ≈ Nenndurchmesser
 * (bis 0,2 mm darunter). Innen (Bohrung): Durchmesser ≈ Kernlochbohrung d − P (±0,1 mm). Sonst null – dann nicht raten.
 */
export function suggestThread(diameter: number, internal: boolean): ThreadSize | null {
  if (internal) return ISO_COARSE.find((t) => Math.abs(diameter - (t.d - t.P)) <= 0.1 + 1e-9) ?? null;
  return ISO_COARSE.find((t) => diameter <= t.d + 1e-6 && diameter >= t.d - 0.2 - 1e-9) ?? null;
}

type V3 = [number, number, number];
/** Achse aus "px;py;pz;dx;dy;dz"; Richtung so gedreht, dass ihre größte Komponente positiv ist. */
export function parseAxis(s: string): { p: V3; dir: V3 } | null {
  const n = s.split(";").map(Number);
  if (n.length !== 6 || n.some((x) => !Number.isFinite(x))) return null;
  let dir: V3 = [n[3], n[4], n[5]];
  const L = Math.hypot(...dir);
  if (!(L > 0)) return null;
  dir = dir.map((x) => x / L) as V3;
  const k = [0, 1, 2].reduce((a, b) => (Math.abs(dir[b]) > Math.abs(dir[a]) ? b : a), 0);
  if (dir[k] < 0) dir = dir.map((x) => -x) as V3;
  return { p: [n[0], n[1], n[2]], dir };
}
export function formatAxis(p: V3, dir: V3): string {
  return [...p, ...dir].map((x) => String(Math.round(x * 1e6) / 1e6)).join(";");
}
/** Namen der beiden Enden (Anfang = kleinere Lage entlang der Achse). */
export function axisEndNames(dir: V3): { start: string; end: string } {
  const k = [0, 1, 2].reduce((a, b) => (Math.abs(dir[b]) > Math.abs(dir[a]) ? b : a), 0);
  return k === 2 ? { start: "unten", end: "oben" } : k === 0 ? { start: "links", end: "rechts" } : { start: "vorn", end: "hinten" };
}
