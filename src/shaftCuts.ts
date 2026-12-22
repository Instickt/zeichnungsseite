/**
 * Passfedernuten und Einstiche auf der Welle: Lage, Prüfungen und Beschriftung (mm).
 * Gezeichnet und modelliert wird nur, was vollständig eingetragen ist und auf den Absatz passt.
 */
import type { Shaft, ShaftGroove, ShaftKeyway } from "./model";
import type { PlacedSegment, ShaftIssue } from "./shaft";

const EPS = 1e-6;

export interface PlacedKeyway { k: ShaftKeyway; x0: number; x1: number; w: number; depth: number; r: number; index: number }
export interface PlacedGroove { g: ShaftGroove; x0: number; x1: number; /** Radius am Nutgrund */ rg: number; r: number; index: number }

const segOf = (placed: PlacedSegment[], id: string) => placed.find((s) => s.seg.id === id && !s.placeholder);

export function placedKeyways(sh: Shaft, placed: PlacedSegment[]): PlacedKeyway[] {
  return (sh.keyways ?? []).flatMap((k) => {
    const s = segOf(placed, k.seg);
    if (!s || k.from === null || k.length === null || k.width === null || k.depth === null || keywayError(k, s)) return [];
    return [{ k, x0: s.x0 + k.from, x1: s.x0 + k.from + k.length, w: k.width, depth: k.depth, r: s.r, index: s.index }];
  });
}
export function placedGrooves(sh: Shaft, placed: PlacedSegment[]): PlacedGroove[] {
  return (sh.grooves ?? []).flatMap((g) => {
    const s = segOf(placed, g.seg);
    if (!s || g.from === null || g.width === null || g.diameter === null || grooveError(g, s)) return [];
    return [{ g, x0: s.x0 + g.from, x1: s.x0 + g.from + g.width, rg: g.diameter / 2, r: s.r, index: s.index }];
  }).sort((a, b) => a.x0 - b.x0);
}

/** Warum die Nut so nicht auf den Absatz passt (null = passt bzw. noch unvollständig). */
export function keywayError(k: ShaftKeyway, s: PlacedSegment): string | null {
  const len = s.x1 - s.x0;
  if (k.length !== null && k.width !== null && k.length < k.width - EPS) return "Die Länge muss mindestens so groß sein wie die Breite (runde Enden).";
  if (k.width !== null && k.width >= 2 * s.r - EPS) return "Die Nut ist breiter als der Absatz dick ist.";
  if (k.depth !== null && k.depth >= s.r - EPS) return "Die Nut ist zu tief: Sie reicht bis zur Wellenmitte.";
  if (k.depth !== null && k.width !== null && k.depth <= s.r - Math.sqrt(Math.max(0, s.r * s.r - (k.width * k.width) / 4)) + EPS) return "Die Nut ist zu flach für diese Breite.";
  if (k.from !== null && k.length !== null && k.from + k.length > len + EPS) return "Die Nut ragt über den Absatz hinaus.";
  return null;
}
export function grooveError(g: ShaftGroove, s: PlacedSegment): string | null {
  if (g.diameter !== null && g.diameter >= 2 * s.r - EPS) return "Der Durchmesser am Nutgrund muss kleiner sein als der Absatz.";
  if (g.from !== null && g.from < s.cl - EPS) return "Der Einstich liegt in der Fase bzw. im Radius am linken Rand.";
  if (g.from !== null && g.width !== null && g.from + g.width > s.x1 - s.x0 - s.cr + EPS) return "Der Einstich ragt über den Absatz (bzw. in die Fase am rechten Rand) hinaus.";
  return null;
}

export function shaftCutIssues(sh: Shaft, placed: PlacedSegment[]): ShaftIssue[] {
  const out: ShaftIssue[] = [];
  const check = (name: string, seg: string, miss: [string, number | null][], err: (s: PlacedSegment) => string | null, field: string) => {
    for (const [t, v] of miss) if (v === null) out.push({ level: "missing", text: `${name}: ${t} fehlt`, field });
    const s = segOf(placed, seg), e = s && err(s);
    if (e) out.push({ level: "warning", text: `${name}: ${e} Sie wird nicht gezeichnet.`.replace("Sie wird", name.startsWith("Einstich") ? "Er wird" : "Sie wird"), field });
  };
  (sh.keyways ?? []).forEach((k, i) => check(`Passfedernut ${i + 1}`, k.seg, [["Abstand", k.from], ["Länge", k.length], ["Breite", k.width], ["Tiefe", k.depth]], (s) => keywayError(k, s), `kw-${k.id}`));
  (sh.grooves ?? []).forEach((g, i) => check(`Einstich ${i + 1}`, g.seg, [["Abstand", g.from], ["Breite", g.width], ["Durchmesser am Nutgrund", g.diameter]], (s) => grooveError(g, s), `gr-${g.id}`));
  return out;
}
/** Kennbuchstabe des Querschnitts durch die i-te Passfedernut */
export const keywayLetter = (i: number): string => String.fromCharCode(65 + (i % 26));
