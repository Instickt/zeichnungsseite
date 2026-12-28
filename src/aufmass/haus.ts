/** Mehrere Räume zu einem Haus zusammensetzen: Jeder weitere Raum hängt mit einer Wand an einem früheren. Reine Rechnung. */
import { add, dot, unit, v3, type V3 } from "./geo";

/** Wo der Raum hängt: an Wand `wall` vom Raum `to`, `shift` mm von deren linkem Ende (von innen gesehen), dazwischen eine Wand mit `gap` mm */
export interface Place { to: number; wall: number; shift: number; gap: number }
export interface Plot { /** Ecken im eigenen Raum, rechts herum */ pts: V3[]; put: Place | null }

/** Die Wand des neuen Raums, die an der anderen liegt */
export const facingWall = (wall: number): number => (wall + 2) % 4;
const into = (a: V3, b: V3): { u: V3; out: V3 } => { const u = unit(add(b, a, -1)); return { u, out: v3(-u.y, u.x, 0) }; };

/** Ecken aller Räume an ihrer Stelle im Haus. Ein Raum hängt immer an einem, der vor ihm in der Liste steht */
export function placeRooms(R: Plot[]): V3[][] {
  const all: V3[][] = [];
  for (const { pts, put } of R) {
    const host = put && all[put.to]; if (!host) { all.push(pts); continue; }
    const n = host.length, m = pts.length, { u, out } = into(host[put.wall], host[(put.wall + 1) % n]), j = facingWall(put.wall), a = pts[j], b = pts[(j + 1) % m], w = unit(add(b, a, -1));
    // Die beiden Wände laufen gegeneinander: Das Ende der neuen liegt am Anfang der alten
    const c = -dot(w, u), s = -(w.x * u.y - w.y * u.x), spin = (p: V3) => v3(p.x * c - p.y * s, p.x * s + p.y * c, p.z), end = add(add(host[put.wall], u, put.shift), out, put.gap), t = add(end, spin(b), -1);
    all.push(pts.map((p) => { const q = add(spin(p), t); return v3(Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10, q.z); }));
  }
  return all;
}
/** Überschneiden sich zwei Räume um mehr als ein paar Millimeter? */
export function clash(A: V3[], B: V3[]): boolean {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const { out } = into(P[i], P[(i + 1) % P.length]), a = A.map((p) => dot(p, out)), b = B.map((p) => dot(p, out)); if (Math.min(...b) > Math.max(...a) - 5 || Math.min(...a) > Math.max(...b) - 5) return false;
  }
  return true;
}
/** Wandstücke, an denen schon ein anderer Raum liegt: Dicke dazwischen je Wand, sonst null */
export function between(R: Plot[], k: number): (number | null)[] {
  const out: (number | null)[] = R[k].pts.map(() => null), put = R[k].put; if (put) out[facingWall(put.wall)] = put.gap;
  R.forEach((r) => { if (r.put?.to === k) out[r.put.wall] ??= r.put.gap; }); return out;
}
