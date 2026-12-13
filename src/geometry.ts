/** Kleine Geometrie-Hilfsfunktionen (alle Werte in mm). */
import type { Point } from "./viewport";

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Kürzester Abstand von p zur Strecke a–b. */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

export function distToPolyline(p: Point, pts: Point[], closed: boolean): number {
  let best = Infinity;
  const n = pts.length;
  if (n === 1) return dist(p, pts[0]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) best = Math.min(best, distToSegment(p, pts[i], pts[(i + 1) % n]));
  return best;
}

export function snapToGrid(p: Point, step: number): Point {
  return { x: roundTo(Math.round(p.x / step) * step), y: roundTo(Math.round(p.y / step) * step) };
}

/** Rundet Gleitkomma-Rauschen weg (z. B. 0.30000000000000004 -> 0.3). */
export function roundTo(v: number, decimals = 6): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

/** Fläche mit Vorzeichen (positiv = gegen den Uhrzeigersinn). */
export function signedArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function bounds(pts: Point[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (pts.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}
