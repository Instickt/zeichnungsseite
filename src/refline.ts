/**
 * Hilfslinien (Mittellinie, Symmetrielinie, Schnittverlauf): gemeinsame Geometrie
 * für Zeichenfläche und Blatt. Linienarten angelehnt an ISO 128 (nicht normgeprüft).
 */
import type { Project, RefLine } from "./model";
import { outerContour } from "./measure";
import type { Point } from "./viewport";

export const isHorizontal = (l: RefLine) => Math.abs(l.a.y - l.b.y) < 1e-9;
export const isVertical = (l: RefLine) => Math.abs(l.a.x - l.b.x) < 1e-9;

/** Schnittverläufe der Reihe nach mit A, B, … benennen. */
export function sectionLetter(p: Project, l: RefLine): string {
  const i = (p.lines ?? []).filter((x) => x.type === "section").indexOf(l);
  return String.fromCharCode(65 + Math.max(0, i));
}

/** Blickrichtung (Welt) eines Schnitts: waagrecht nach oben (+y), senkrecht nach rechts (+x); flip kehrt um. */
export function viewDir(l: RefLine): Point {
  const s = l.flip ? -1 : 1;
  return isVertical(l) ? { x: s, y: 0 } : { x: 0, y: s };
}

/** Symmetriezeichen: je Ende zwei kurze Striche quer zur Linie (Länge/Abstand in derselben Einheit wie `len`). */
export function symmetryMarks(a: Point, b: Point, len: number, gap: number): [Point, Point][] {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-9) return [];
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, n = { x: -u.y, y: u.x };
  const out: [Point, Point][] = [];
  for (const [end, dir] of [[a, 1], [b, -1]] as const) {
    for (const k of [0.5, 1.5]) {
      const c = { x: end.x + u.x * dir * (len * 0.4 + gap * k), y: end.y + u.y * dir * (len * 0.4 + gap * k) };
      out.push([{ x: c.x - n.x * len / 2, y: c.y - n.y * len / 2 }, { x: c.x + n.x * len / 2, y: c.y + n.y * len / 2 }]);
    }
  }
  return out;
}

/** Enden eines Schnittverlaufs: immer 5 mm über die aktuelle Außenkontur hinaus (folgt Änderungen am Teil). */
export function sectionEnds(p: Project, l: RefLine): [Point, Point] {
  const oc = outerContour(p);
  if (!oc) return [l.a, l.b];
  const xs = oc.points.map((q) => q.x), ys = oc.points.map((q) => q.y);
  const m = 5;
  if (isVertical(l)) return [{ x: l.a.x, y: Math.min(...ys) - m }, { x: l.a.x, y: Math.max(...ys) + m }];
  return [{ x: Math.min(...xs) - m, y: l.a.y }, { x: Math.max(...xs) + m, y: l.a.y }];
}
