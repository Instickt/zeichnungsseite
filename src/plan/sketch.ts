/**
 * Haus aufzeichnen ohne Grundriss: Aus groben Strichen werden gerade Achsen, daraus mit Breite, Tiefe und Wandstärken richtige Wände.
 * Außen liegt die Achse auf der Außenkante (die Breite ist das Außenmaß), innen in der Mitte der Wand. Reine Geometrie (mm).
 */
import type { Point } from "../viewport";

/** Strecke auf einer Achse: waagrecht (`c` = y, `a`..`b` = x) oder senkrecht (`c` = x, `a`..`b` = y) */
export interface Axis { flat: boolean; c: number; a: number; b: number }
/** `side`: Außenwand, Innenseite in Richtung +1 oder -1 der Querachse; 0 = Innenwand */
export interface AxisWall extends Axis { side: -1 | 0 | 1 }
const d2 = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

/** Knicke eines Strichs (Douglas-Peucker) */
export function corners(P: Point[], tol: number): Point[] {
  if (P.length < 3) return P;
  const a = P[0], b = P[P.length - 1], l = d2(a, b);
  let k = 0, far = tol;
  for (let i = 1; i < P.length - 1; i++) { const d = l < 1 ? d2(P[i], a) : Math.abs((b.x - a.x) * (P[i].y - a.y) - (b.y - a.y) * (P[i].x - a.x)) / l; if (d > far) { far = d; k = i; } }
  return k ? [...corners(P.slice(0, k + 1), tol).slice(0, -1), ...corners(P.slice(k), tol)] : [a, b];
}

/** Aus den Strichen gerade Achsen: rechtwinklig, gleiche Fluchten zusammengelegt, Enden an die Nachbarn gezogen */
export function axesOf(strokes: Point[][]): Axis[] {
  const all = strokes.flat();
  if (!all.length) return [];
  const X = all.map((p) => p.x), Y = all.map((p) => p.y), size = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)), tol = size * 0.055;
  const S: Axis[] = [];
  for (const s of strokes) {
    const C = corners(s, tol), own: Axis[] = [];
    for (let i = 1; i < C.length; i++) {
      const p = C[i - 1], q = C[i], flat = Math.abs(q.x - p.x) >= Math.abs(q.y - p.y), last = own[own.length - 1];
      const [u, v, m] = flat ? [p.x, q.x, (p.y + q.y) / 2] : [p.y, q.y, (p.x + q.x) / 2];
      if (last?.flat === flat) { const w0 = last.b - last.a, w1 = Math.abs(v - u); last.c = (last.c * w0 + m * w1) / (w0 + w1 || 1); last.a = Math.min(last.a, u, v); last.b = Math.max(last.b, u, v); }
      else own.push({ flat, c: m, a: Math.min(u, v), b: Math.max(u, v) });
    }
    S.push(...own.filter((x) => x.b - x.a > tol));
  }
  // gleiche Flucht: gewichtet mitteln
  for (const flat of [true, false]) {
    const L = S.filter((x) => x.flat === flat).sort((p, q) => p.c - q.c);
    // Liegen zwei Stücke nebeneinander statt hintereinander, sind es zwei Wände (schmaler Flur) – außer sie decken sich fast (nachgezogen)
    const same = (p: Axis, q: Axis): boolean => { const d = Math.abs(p.c - q.c), over = Math.min(p.b, q.b) - Math.max(p.a, q.a); return d < tol * 0.45 || (d < tol * 1.4 && over < Math.min(p.b - p.a, q.b - q.a) * 0.3); };
    const groups: Axis[][] = [];
    for (const x of L) { const G = groups.filter((g) => g.every((y) => same(x, y))).pop(); if (G) G.push(x); else groups.push([x]); }
    for (const G of groups) {
      const w = G.reduce((s, x) => s + x.b - x.a, 0), c = G.reduce((s, x) => s + x.c * (x.b - x.a), 0) / w;
      for (const x of G) x.c = c;
    }
  }
  // Enden an die nächste quer laufende Achse; zuerst die Enden, dann prüfen, was wirklich dort liegt
  const pull = (e: number, x: Axis): number => {
    let best = e, d = tol * 2;
    for (const y of S) if (y.flat !== x.flat && x.c > y.a - tol * 2 && x.c < y.b + tol * 2 && Math.abs(y.c - e) < d) { d = Math.abs(y.c - e); best = y.c; }
    return best;
  };
  const ends = S.map((x) => [pull(x.a, x), pull(x.b, x)]);
  S.forEach((x, i) => { [x.a, x.b] = ends[i]; });
  // überlappende Stücke auf derselben Achse vereinen
  const out: Axis[] = [];
  for (const x of S.filter((q) => q.b - q.a > tol).sort((p, q) => Number(p.flat) - Number(q.flat) || p.c - q.c || p.a - q.a)) {
    const last = out[out.length - 1];
    if (last && last.flat === x.flat && Math.abs(last.c - x.c) < 1e-6 && x.a <= last.b + 1e-6) last.b = Math.max(last.b, x.b); else out.push({ ...x });
  }
  return out;
}

const uniq = (V: number[]): number[] => [...new Set(V)].sort((a, b) => a - b);
/** Außen oder innen? Von außen „fluten“: Was die Flut nicht erreicht, ist Raum. `closed` = es gibt mindestens einen geschlossenen Raum */
export function sortWalls(A: Axis[]): { walls: AxisWall[]; closed: boolean } {
  const xs = uniq(A.flatMap((x) => (x.flat ? [x.a, x.b] : [x.c]))), ys = uniq(A.flatMap((x) => (x.flat ? [x.c] : [x.a, x.b]))), nx = xs.length + 1, ny = ys.length + 1;
  // Zelle (i, j) liegt zwischen xs[i-1]..xs[i] und ys[j-1]..ys[j]; Rand = draußen
  const wall = (flat: boolean, c: number, a: number, b: number): boolean => A.some((x) => x.flat === flat && x.c === c && x.a <= a && x.b >= b);
  const out = new Set<number>([0]), todo = [0], id = (i: number, j: number): number => j * nx + i;
  while (todo.length) {
    const k = todo.pop()!, i = k % nx, j = (k - i) / nx;
    const go = (p: number, q: number, shut: boolean): void => { if (p >= 0 && q >= 0 && p < nx && q < ny && !shut && !out.has(id(p, q))) { out.add(id(p, q)); todo.push(id(p, q)); } };
    const inY = j > 0 && j < ny - 1, inX = i > 0 && i < nx - 1;
    go(i + 1, j, inY && i < nx - 1 && wall(false, xs[i], ys[j - 1], ys[j])); go(i - 1, j, inY && i > 0 && wall(false, xs[i - 1], ys[j - 1], ys[j]));
    go(i, j + 1, inX && j < ny - 1 && wall(true, ys[j], xs[i - 1], xs[i])); go(i, j - 1, inX && j > 0 && wall(true, ys[j - 1], xs[i - 1], xs[i]));
  }
  const walls: AxisWall[] = [];
  for (const x of A) {
    const V = x.flat ? xs : ys, at = (x.flat ? ys : xs).indexOf(x.c);
    for (let i = V.indexOf(x.a) + 1; i <= V.indexOf(x.b); i++) {
      const lo = out.has(x.flat ? id(i, at) : id(at, i)), hi = out.has(x.flat ? id(i, at + 1) : id(at + 1, i)), side = lo === hi ? 0 : lo ? 1 : -1, last = walls[walls.length - 1];
      if (last && last.flat === x.flat && last.c === x.c && last.b === V[i - 1] && last.side === side) last.b = V[i]; else walls.push({ flat: x.flat, c: x.c, a: V[i - 1], b: V[i], side });
    }
  }
  return { walls, closed: out.size < nx * ny };
}

export interface HouseSize { /** Außenmaße (mm) */ width: number; depth: number; outer: number; inner: number }
export const spanOf = (A: Axis[]): { x0: number; y0: number; width: number; depth: number } => {
  const X = A.flatMap((x) => (x.flat ? [x.a, x.b] : [x.c])), Y = A.flatMap((x) => (x.flat ? [x.c] : [x.a, x.b])), x0 = Math.min(...X), y0 = Math.min(...Y);
  return { x0, y0, width: Math.max(...X) - x0, depth: Math.max(...Y) - y0 };
};
/** Wände als Rechtecke (je 4 Ecken); linke untere Außenecke in `at` */
export function houseOf(A: Axis[], o: HouseSize, at: Point): { points: Point[]; outer: boolean }[] {
  const s = spanOf(A), fx = s.width ? o.width / s.width : 1, fy = s.depth ? o.depth / s.depth : fx, X = (v: number): number => Math.round(at.x + (v - s.x0) * fx), Y = (v: number): number => Math.round(at.y + (v - s.y0) * fy);
  const { walls: W } = sortWalls(A.map((x) => (x.flat ? { flat: true, c: Y(x.c), a: X(x.a), b: X(x.b) } : { flat: false, c: X(x.c), a: Y(x.a), b: Y(x.b) })));
  const T = o.outer, t = o.inner;
  /** Quer laufende Wände am Punkt (`e` auf der eigenen Achse, `c` quer dazu) */
  const cross = (w: AxisWall, e: number): AxisWall[] => W.filter((x) => x.flat !== w.flat && Math.abs(x.c - e) < 1 && x.a <= w.c + 1 && x.b >= w.c - 1);
  return W.map((w) => {
    /** Verlängerung am Ende (`dir` +1 = Ende b), damit Ecken voll sind und sich nichts doppelt */
    const grow = (e: number, dir: 1 | -1): number => {
      const Q = cross(w, e), out = Q.find((x) => x.side), more = W.some((x) => x !== w && x.flat === w.flat && x.c === w.c && (dir > 0 ? x.a === e : x.b === e));
      if (more && !out) return 0;
      if (w.side) {
        if (!out) return 0;
        // Innenseite der Querwand zeigt zu uns: Hausecke. Sonst einspringende Ecke
        const convex = out.side === -dir;
        return w.flat ? (convex ? 0 : T) : convex ? -T : 0;
      }
      if (out) return out.side === -dir ? -T : 0;
      const q = Q[0];
      if (!q) return 0;
      const through = q.a < w.c - 1 && q.b > w.c + 1 || Q.length > 1;
      return through || !w.flat ? -t / 2 : t / 2;
    };
    const a = w.a - grow(w.a, -1), b = w.b + grow(w.b, 1), [lo, hi] = w.side ? (w.side > 0 ? [w.c, w.c + T] : [w.c - T, w.c]) : [w.c - t / 2, w.c + t / 2];
    return { outer: w.side !== 0, points: w.flat ? [{ x: a, y: lo }, { x: b, y: lo }, { x: b, y: hi }, { x: a, y: hi }] : [{ x: lo, y: a }, { x: hi, y: a }, { x: hi, y: b }, { x: lo, y: b }], ok: b - a > 50 };
  }).filter((w) => w.ok).map(({ points, outer }) => ({ points, outer }));
}
