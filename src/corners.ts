/**
 * Fasen und Radien an den Ecken der Außenkontur.
 *
 * Die Eckpunkte der Kontur bleiben die (gedachten) scharfen Ecken. Daran hängen
 * Längenmaße und Bohrungslagen wie bisher. Die tatsächliche Umrisslinie mit Fasen
 * und Radien wird daraus berechnet (`outline`).
 */
import { arcInner, edgeArc, edgeDir, bulgeAt, isArcEdge } from "./arcs";
import { dist } from "./geometry";
import type { Contour, Corner } from "./model";
import type { Point } from "./viewport";

const EPS = 1e-6;

export function cornerAt(c: Contour, i: number): Corner | null {
  // Fase/Radius gibt es nur zwischen zwei geraden Kanten
  return (c.closed && !touchesArc(c, i) && c.corners?.[i]) || null;
}

/** Grenzt an Ecke i ein Bogen? Dann sind dort weder Fase noch Eckenradius möglich. */
export function touchesArc(c: Contour, i: number): boolean {
  if (!c.bulges) return false;
  const n = c.points.length;
  return isArcEdge(c, i) || isArcEdge(c, (i - 1 + n) % n);
}

/** Geht die Kontur an Punkt i ohne Knick durch (Bogen tangential an Linie oder Bogen)? */
function isSmoothVertex(c: Contour, i: number): boolean {
  const n = c.points.length;
  if (!c.closed && (i === 0 || i === n - 1)) return false;
  if (!touchesArc(c, i)) return false;
  const a = (i - 1 + n) % n, b = (i + 1) % n;
  const u = edgeDir(c.points[a], c.points[i], bulgeAt(c, a), true), v = edgeDir(c.points[i], c.points[b], bulgeAt(c, i), false);
  return u.x * v.x + u.y * v.y > Math.cos((1.5 * Math.PI) / 180);
}

/** Einheitsvektoren von Ecke i zu den Nachbarpunkten und der Innenwinkel (rad). */
function cornerFrame(c: Contour, i: number) {
  const n = c.points.length;
  const P = c.points[i], A = c.points[(i - 1 + n) % n], B = c.points[(i + 1) % n];
  const la = dist(P, A), lb = dist(P, B);
  if (la < EPS || lb < EPS) return null;
  const u1 = { x: (A.x - P.x) / la, y: (A.y - P.y) / la };
  const u2 = { x: (B.x - P.x) / lb, y: (B.y - P.y) / lb };
  const angle = Math.acos(Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y)));
  return { P, u1, u2, angle, la, lb };
}

/** Abstand von der scharfen Ecke bis zum Beginn der Fase/des Radius auf jeder Kante. */
export function cornerSetback(c: Contour, i: number): number {
  const k = cornerAt(c, i);
  if (!k || k.size === null) return 0;
  const f = cornerFrame(c, i);
  if (!f || f.angle < 1e-3 || Math.PI - f.angle < 1e-3) return 0;
  return k.type === "chamfer" ? k.size : k.size / Math.tan(f.angle / 2);
}

/** Ist die Ecke ein rechter Winkel? */
export function isRightAngle(c: Contour, i: number): boolean {
  const f = cornerFrame(c, i);
  return !!f && Math.abs(f.angle - Math.PI / 2) < 1e-4;
}

export interface CornerGeometry {
  /** Anfang/Ende der Fase bzw. des Bogens (in Laufrichtung der Kontur) */
  t1: Point;
  t2: Point;
  /** Bogenpunkte (nur Radius), inkl. t1 und t2 */
  arc?: Point[];
  center?: Point;
  /** Punkt mitten auf der Fase bzw. dem Bogen (für die Beschriftung) */
  mid: Point;
}

export function cornerGeometry(c: Contour, i: number, segments = 12): CornerGeometry | null {
  const k = cornerAt(c, i);
  const d = cornerSetback(c, i);
  const f = cornerFrame(c, i);
  if (!k || !f || d <= EPS) return null;
  const t1 = { x: f.P.x + f.u1.x * d, y: f.P.y + f.u1.y * d };
  const t2 = { x: f.P.x + f.u2.x * d, y: f.P.y + f.u2.y * d };
  if (k.type === "chamfer") return { t1, t2, mid: { x: (t1.x + t2.x) / 2, y: (t1.y + t2.y) / 2 } };
  const r = k.size as number;
  const bis = { x: f.u1.x + f.u2.x, y: f.u1.y + f.u2.y };
  const bl = Math.hypot(bis.x, bis.y);
  const cd = r / Math.sin(f.angle / 2);
  const center = { x: f.P.x + (bis.x / bl) * cd, y: f.P.y + (bis.y / bl) * cd };
  const a1 = Math.atan2(t1.y - center.y, t1.x - center.x);
  let a2 = Math.atan2(t2.y - center.y, t2.x - center.x);
  let da = a2 - a1;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  a2 = a1 + da;
  const arc = Array.from({ length: segments + 1 }, (_, s) => {
    const a = a1 + (da * s) / segments;
    return { x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) };
  });
  const am = a1 + da / 2;
  return { t1, t2, arc, center, mid: { x: center.x + r * Math.cos(am), y: center.y + r * Math.sin(am) } };
}

export interface Outline {
  pts: Point[];
  /** true = Punkt liegt auf einem Bogen bzw. an einem tangentialen Übergang (keine Körperkante) */
  smooth: boolean[];
}

/** Tatsächliche Umrisslinie der Kontur mit Fasen und Radien. */
export function outline(c: Contour, segments = 12): Outline {
  const pts: Point[] = [], smooth: boolean[] = [];
  c.points.forEach((p, i) => {
    const g = c.closed ? cornerGeometry(c, i, segments) : null;
    if (!g) {
      pts.push(p);
      smooth.push(c.bulges ? isSmoothVertex(c, i) : false);
    } else if (g.arc) {
      g.arc.forEach((q) => { pts.push(q); smooth.push(true); });
    } else {
      pts.push(g.t1, g.t2);
      smooth.push(false, false);
    }
    // Bogenkante auflösen
    const arc = c.bulges && (c.closed || i < c.points.length - 1) ? edgeArc(c, i) : null;
    if (arc) for (const q of arcInner(arc)) { pts.push(q); smooth.push(true); }
  });
  return { pts, smooth };
}

/** Beschriftung, z. B. „2×45°“, „Fase 2“ oder „R5“. */
export function cornerLabel(c: Contour, i: number, f: (mm: number) => string): string | null {
  const k = cornerAt(c, i);
  if (!k || k.size === null) return null;
  if (k.type === "radius") return `R${f(k.size)}`;
  return isRightAngle(c, i) ? `${f(k.size)}×45°` : `Fase ${f(k.size)}`;
}

export interface CornerIssue {
  index: number;
  level: "missing" | "warning";
  text: string;
}

/** Fehlende Maße und zu große Fasen/Radien. */
export function cornerIssues(c: Contour): CornerIssue[] {
  const out: CornerIssue[] = [];
  if (!c.closed) return out;
  const n = c.points.length;
  for (let i = 0; i < n; i++) {
    const k = cornerAt(c, i);
    if (!k) continue;
    const name = `Ecke ${i + 1}: ${k.type === "chamfer" ? "Fase" : "Radius"}`;
    if (k.size === null) {
      out.push({ index: i, level: "missing", text: `${name} – Maß fehlt` });
      continue;
    }
    const f = cornerFrame(c, i);
    if (!f || Math.PI - f.angle < 1e-3) {
      out.push({ index: i, level: "warning", text: `${name} – an dieser Ecke nicht möglich (Kanten liegen in einer Linie)` });
      continue;
    }
    const d = cornerSetback(c, i);
    const prev = (i - 1 + n) % n, next = (i + 1) % n;
    if (d + cornerSetback(c, prev) > f.la + EPS || d + cornerSetback(c, next) > f.lb + EPS) {
      out.push({ index: i, level: "warning", text: `${name} ist zu groß für die angrenzenden Kanten` });
    }
  }
  return out;
}
