/**
 * Smart Assistent: Aus einem grob gezogenen Strich wird der beste Leitungsweg. Er läuft rechtwinklig an den Wänden entlang, geht nur
 * quer durch Wände, meidet Fenster und Türen und kann neben einer schon gezeichneten Leitung mitlaufen. Reine Geometrie (mm).
 */
import type { Point } from "../viewport";
import { pointInPolygon } from "./polygon";
import { edgesOf, stretchesIn, type WallBody } from "./wallTrack";

export interface RouteInput {
  from: Point; to: Point; walls: WallBody[];
  /** Abstand der Leitungsachse von der Wand */
  clear: number;
  /** grober Strich vom Nutzer: Der Weg bleibt möglichst in seiner Nähe */
  stroke?: Point[];
  /** schon gezeichnete Leitung zum Ziel: Kommt der Weg dort an, läuft er daneben weiter */
  trunk?: Point[];
  /** VRV: muss auf `trunk` enden, nicht am Ziel */
  mustJoin?: boolean;
  /** hier soll es durch die Wand gehen (angetippte Stelle) */
  through?: Point;
  /** Aufschlag für Strecken frei durch den Raum (1 = gleich teuer wie an der Wand) */
  free?: number;
  /** Räume, die der Weg nicht verlassen darf (Heizung: nicht außen ums Haus) */
  stay?: Point[][];
}
export interface SmartRoute { points: Point[]; /** ab hier läuft der Weg neben der vorhandenen Leitung */ joins: boolean; /** Durchbrüche: Mitte in der Wand */ holes: Point[] }

/** „Kosten“ in mm Umweg: Bogen, Durchbruch, Fenster im Weg */
const BEND = 450, HOLE = 1500, WINDOW = 8000, FREE = 1.35, THICK = 900;
const d2 = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
function toLine(p: Point, L: Point[]): number {
  let m = Infinity;
  for (let i = 1; i < L.length; i++) { const a = L[i - 1], x = L[i].x - a.x, y = L[i].y - a.y, l = x * x + y * y, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / l)) : 0; m = Math.min(m, Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t)); }
  return m;
}
/** gleiche Punkte und Punkte auf gerader Strecke weglassen */
export function tidy(P: Point[]): Point[] {
  const o: Point[] = [];
  for (const p of P) {
    const a = o[o.length - 2], b = o[o.length - 1];
    if (b && d2(b, p) < 1) continue;
    if (a && Math.abs((b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x)) < 1e-3 * d2(a, b) * d2(b, p) && (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) > 0) o.pop();
    o.push({ x: p.x, y: p.y });
  }
  return o;
}

interface Heap { k: number[]; v: number[] }
const push = (h: Heap, k: number, v: number): void => { let i = h.k.length; h.k.push(k); h.v.push(v); while (i) { const p = (i - 1) >> 1; if (h.k[p] <= k) break; h.k[i] = h.k[p]; h.v[i] = h.v[p]; i = p; } h.k[i] = k; h.v[i] = v; };
const pop = (h: Heap): [number, number] => {
  const r: [number, number] = [h.k[0], h.v[0]], k = h.k.pop()!, v = h.v.pop()!, n = h.k.length;
  if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && h.k[c + 1] < h.k[c]) c++; if (h.k[c] >= k) break; h.k[i] = h.k[c]; h.v[i] = h.v[c]; i = c; } h.k[i] = k; h.v[i] = v; }
  return r;
};

/** Bester Weg oder null (z. B. rundum eingeschlossen) */
export function smartRoute(o: RouteInput): SmartRoute | null {
  if (o.through) {
    const t = crossingAt(o.walls, o.through, o.clear);
    if (!t) return null;
    const via = (a: Point, b: Point): Point[] | null => { const p = search({ ...o, to: a, trunk: undefined, mustJoin: false }), q = p && search({ ...o, from: b }); return p && q ? [...p, ...q] : null; };
    const ways = [via(t.a, t.b), via(t.b, t.a)].filter((x): x is Point[] => !!x).sort((a, b) => length(a) - length(b));
    return ways[0] ? done(o, tidy(ways[0])) : null;
  }
  const p = search(o);
  return p && done(o, tidy(p));
}
const length = (P: Point[]): number => P.reduce((s, p, i) => s + (i ? d2(P[i - 1], p) : 0), 0);
function done(o: RouteInput, points: Point[]): SmartRoute {
  return { points, holes: holesOf(points, o.walls), joins: !!o.mustJoin || !!o.trunk && d2(points[points.length - 1], o.to) > 1 };
}
/** Mitte jedes Wanddurchbruchs auf diesem Weg */
export function holesOf(points: Point[], walls: WallBody[]): Point[] {
  return walls.flatMap((w, i) => stretchesIn(w.P, points, i).filter((s) => s.nIn && s.nOut).map((s) => { const a = points[s.seg], b = points[s.seg + 1]; return { x: a.x + (b.x - a.x) * s.t, y: a.y + (b.y - a.y) * s.t }; }));
}
/** Durchbruch an einer angetippten Stelle: je ein Punkt vor und hinter der nächsten Wand */
export function crossingAt(walls: WallBody[], p: Point, clear: number): { a: Point; b: Point } | null {
  let best: { a: Point; b: Point; d: number } | null = null;
  for (const w of walls) for (const e of edgesOf(w.P)) {
    const s = Math.max(clear, Math.min(e.len - clear, (p.x - e.a.x) * e.u.x + (p.y - e.a.y) * e.u.y)), on = { x: e.a.x + e.u.x * s, y: e.a.y + e.u.y * s }, d = d2(on, p);
    if (best && d >= best.d) continue;
    // gerade durch die Wand bis zur anderen Seite
    const far = stretchesIn(w.P, [{ x: on.x + e.n.x * clear, y: on.y + e.n.y * clear }, { x: on.x - e.n.x * THICK, y: on.y - e.n.y * THICK }])[0];
    if (!far?.nOut) continue;
    best = { d, a: { x: on.x + e.n.x * clear, y: on.y + e.n.y * clear }, b: { x: on.x - e.n.x * (far.s1), y: on.y - e.n.y * (far.s1) } };
  }
  return best && best.d <= 1000 ? { a: best.a, b: best.b } : null;
}

/** Führt ein Umweg aus dem betrachteten Bereich heraus, wird mit mehr Wänden neu gesucht: Kein Weg geht durch eine Wand, die nicht mitgezählt hat */
function search(o: RouteInput): Point[] | null {
  // Wo Wände aneinanderstoßen, sperrt eine Bahn in der anstoßenden Wand den Weg quer hindurch: einmal ohne diese Bahnen suchen
  const p = reach(o, false), q = reach(o, true);
  // nur wenn er kürzer ist und auch mit Bögen, Durchbrüchen und Fenstern gerechnet besser
  return (q && (!p || (q.cost < p.cost && length(q.points) < 0.9 * length(p.points))) ? q : p)?.points ?? null;
}
interface Found { points: Point[]; cost: number }
function reach(o: RouteInput, open: boolean): Found | null {
  const all = [o.from, o.to, ...(o.stroke ?? []), ...(o.trunk ?? [])], X = all.map((p) => p.x), Y = all.map((p) => p.y);
  for (let m = 4000; ; m *= 4) {
    const r = within(o, m, open), out = !r || r.points.some((p) => p.x < Math.min(...X) - m + 1000 || p.x > Math.max(...X) + m - 1000 || p.y < Math.min(...Y) - m + 1000 || p.y > Math.max(...Y) + m - 1000);
    if (!out || m > 2e5) return r;
  }
}
function within(o: RouteInput, m: number, open: boolean): Found | null {
  const { from, to, clear, stroke, trunk } = o;
  // nur Wände in der Nähe zählen, das hält es auch in großen Hallen schnell
  const all = [from, to, ...(stroke ?? []), ...(trunk ?? [])], X0 = Math.min(...all.map((p) => p.x)) - m, X1 = Math.max(...all.map((p) => p.x)) + m, Y0 = Math.min(...all.map((p) => p.y)) - m, Y1 = Math.max(...all.map((p) => p.y)) + m;
  const walls = o.walls.map((w) => ({ w, x0: Math.min(...w.P.map((p) => p.x)), x1: Math.max(...w.P.map((p) => p.x)), y0: Math.min(...w.P.map((p) => p.y)), y1: Math.max(...w.P.map((p) => p.y)) })).filter((b) => b.x1 > X0 && b.x0 < X1 && b.y1 > Y0 && b.y0 < Y1);
  // Bahnen: neben jeder Wand, durch beide Geräte und auf der vorhandenen Leitung
  const xs = [from.x, to.x], ys = [from.y, to.y];
  for (const p of trunk ?? []) { xs.push(p.x); ys.push(p.y); }
  for (const { w } of walls) for (const e of edgesOf(w.P)) {
    if (open) {
      const lane = { x: e.a.x + (e.u.x * e.len) / 2 + e.n.x * clear, y: e.a.y + (e.u.y * e.len) / 2 + e.n.y * clear };
      if (walls.some((b) => b.w !== w && pointInPolygon(lane, b.w.P))) continue;
    }
    if (Math.abs(e.n.x) > 0.99) xs.push(e.a.x + e.n.x * clear);
    if (Math.abs(e.n.y) > 0.99) ys.push(e.a.y + e.n.y * clear);
  }
  const lanes = (v: number[], keep: number[]) => { const s = [...new Set(v)].sort((a, b) => a - b), out: number[] = []; for (const x of s) { const l = out[out.length - 1]; if (l === undefined || x - l > 15) out.push(x); else if (keep.includes(x) && !keep.includes(l)) out[out.length - 1] = x; else if (keep.includes(x)) out.push(x); } return out; };
  const X = lanes(xs, [from.x, to.x, ...(trunk ?? []).map((p) => p.x)]), Y = lanes(ys, [from.y, to.y, ...(trunk ?? []).map((p) => p.y)]), W = X.length, N = W * Y.length;
  const at = (i: number): Point => ({ x: X[i % W], y: Y[Math.floor(i / W)] });
  const S = Y.indexOf(from.y) * W + X.indexOf(from.x), E = Y.indexOf(to.y) * W + X.indexOf(to.x);
  const near = (p: Point, q: Point, r: number) => walls.filter((b) => Math.max(p.x, q.x) + r >= b.x0 && Math.min(p.x, q.x) - r <= b.x1 && Math.max(p.y, q.y) + r >= b.y0 && Math.min(p.y, q.y) - r <= b.y1);
  const inside = new Map<number, boolean>();
  const blocked = (i: number): boolean => { if (i === S || i === E) return false; let b = inside.get(i); if (b === undefined) { const p = at(i); b = near(p, p, 0).some((q) => pointInPolygon(p, q.w.P)) || !!o.stay && !o.stay.some((r) => pointInPolygon(p, r)); inside.set(i, b); } return b; };
  const memo = new Map<number, number>();
  const cost = (i: number, j: number): number => {
    const key = Math.min(i, j) * N + Math.max(i, j), old = memo.get(key);
    if (old !== undefined) return old;
    const p = at(i), q = at(j), len = d2(p, q), mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, end = i === S || i === E || j === S || j === E;
    let c = 0, beside = false;
    for (const { w } of near(p, q, clear + 25)) {
      for (const s of stretchesIn(w.P, [p, q])) {
        // ein Gerät sitzt oft dicht an oder in der Wand: Von dort darf es heraus
        if ((!s.nIn || !s.nOut) && !(end && s.s1 - s.s0 < THICK)) c = Infinity;
        else if (s.nIn && s.nOut && (s.s1 - s.s0 > THICK || Math.abs(s.nIn.x + s.nOut.x) + Math.abs(s.nIn.y + s.nOut.y) > 0.1)) c = Infinity;
        else c += s.nIn && s.nOut ? HOLE : 0;
      }
      const n = Math.abs(p.x - q.x) > Math.abs(p.y - q.y) ? { x: 0, y: 1 } : { x: 1, y: 0 };
      for (const k of [1, -1]) if (pointInPolygon({ x: mid.x + n.x * k * (clear + 20), y: mid.y + n.y * k * (clear + 20) }, w.P)) beside = true;
      // vor einem Fenster oder einer Tür entlang oder dort hindurch
      if (w.holes.some((g) => crosses(p, q, g, clear + 20))) c += WINDOW;
    }
    c += len * (beside ? 1 : o.free ?? FREE) * (stroke && stroke.length > 1 ? 1 + 0.9 * Math.min(4, toLine(mid, stroke) / 1000) : 1);
    memo.set(key, c);
    return c;
  };
  const goal = (i: number): boolean => { if (i === E && !o.mustJoin) return true; if (!trunk) return false; const p = at(i); return toLine(p, trunk) < 1; };
  // kürzester Weg mit Richtung (Bögen kosten)
  const best = new Float64Array(N * 4).fill(Infinity), prev = new Int32Array(N * 4).fill(-1), h: Heap = { k: [], v: [] }, step = [1, -1, W, -W];
  for (let d = 0; d < 4; d++) { best[S * 4 + d] = 0; push(h, 0, S * 4 + d); }
  while (h.k.length) {
    const [k, v] = pop(h), i = v >> 2, d = v & 3;
    if (k > best[v]) continue;
    if (goal(i) && i !== S) { const out: Point[] = []; for (let c = v; c >= 0; c = prev[c]) out.push(at(c >> 2)); return { points: out.reverse(), cost: k }; }
    for (let e = 0; e < 4; e++) {
      if (e === (d ^ 1)) continue;
      const x = i % W, j = i + step[e];
      if ((e === 0 && x === W - 1) || (e === 1 && x === 0) || j < 0 || j >= N || blocked(j)) continue;
      const c = k + cost(i, j) + (e === d ? 0 : BEND), n = j * 4 + e;
      if (c < best[n]) { best[n] = c; prev[n] = v; push(h, c, n); }
    }
  }
  return null;
}
/** Läuft das (gerade) Stück durch die Fläche oder näher als `r` an ihr vorbei? */
function crosses(p: Point, q: Point, G: Point[], r: number): boolean {
  const gx = G.map((g) => g.x), gy = G.map((g) => g.y);
  return Math.max(p.x, q.x) > Math.min(...gx) - (p.x === q.x ? r : 0) && Math.min(p.x, q.x) < Math.max(...gx) + (p.x === q.x ? r : 0) && Math.max(p.y, q.y) > Math.min(...gy) - (p.y === q.y ? r : 0) && Math.min(p.y, q.y) < Math.max(...gy) + (p.y === q.y ? r : 0);
}
