/** Flächen in der Draufsicht, ohne Abhängigkeit zum übrigen Plan */
import type { Point } from "../viewport";

export function polygonArea(P: Point[]): number {
  let s = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - b.x * a.y; }
  return s / 2;
}

export function pointInPolygon(p: Point, P: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
