/**
 * Kabel verlegen sich selbst: kürzester Weg über Wände und Kabelkanäle (dort „billig“), quer durch den Raum nur bis zur Leuchte.
 * Je Stromkreis entsteht ein Baum: Jedes weitere Bauteil schließt am nächsten schon verlegten Punkt an.
 * Gesucht wird auf den Linien der Wände und Bauteile; ein schräg liegendes Gebäude wird dafür gerade gedreht.
 */
import type { Point } from "../viewport";
import { height, isHome, type Dev, type Site } from "./model";
import { besideWindow } from "./outfit";

export interface Branch { dev: string; pts: Point[]; /** Weg vom Verteiler bis hierher in m, mit Höhen */ far: number }
export interface Route { branches: Branch[]; /** Kabel gesamt in m */ total: number; /** weitester Punkt in m */ far: number; farDev: string }
interface Track { a: Point; b: Point; /** halbe Breite */ h: number; cost: number }

const FREE = 6, TURN = 0.35;
/** häufigste Wandrichtung, 0..90° im Bogenmaß */
function mainAngle(L: { a: Point; b: Point }[]): number {
  const sum = new Map<number, number>();
  for (const { a, b } of L) { const l = Math.hypot(b.x - a.x, b.y - a.y), d = Math.round((((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 90) * 4) / 4 % 90; sum.set(d, (sum.get(d) ?? 0) + l); }
  const best = [...sum].sort((x, y) => y[1] - x[1])[0];
  return best ? (best[0] * Math.PI) / 180 : 0;
}

export class Router {
  private tracks: Track[] = [];
  private cos: number; private sin: number;
  constructor(private site: Site) {
    const home = isHome(site), edges = (pts: Point[], inset: number) => pts.map((a, i) => { const b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = { x: (-(b.y - a.y) / l) * inset, y: ((b.x - a.x) / l) * inset }; return { a: { x: a.x + n.x, y: a.y + n.y }, b: { x: b.x + n.x, y: b.y + n.y } }; });
    const raw: { a: Point; b: Point; h: number; cost: number }[] = [];
    // Im Haus liegen Kabel in der Wand, im Betrieb innen davor
    if (home || !site.rooms.length) for (const w of site.walls) { const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, e = w.t / 2, u = { x: ((w.b.x - w.a.x) / l) * e, y: ((w.b.y - w.a.y) / l) * e }; raw.push({ a: { x: w.a.x - u.x, y: w.a.y - u.y }, b: { x: w.b.x + u.x, y: w.b.y + u.y }, h: Math.max(w.t / 2, 20), cost: 1 }); }
    for (const r of site.rooms) if (!home) raw.push(...edges(r.pts, 120).map((e) => ({ ...e, h: 125, cost: 1 }))); else if (r.own || !site.walls.length) raw.push(...edges(r.pts, 0).map((e) => ({ ...e, h: 60, cost: 1 })));
    for (const t of site.trays) for (let i = 1; i < t.pts.length; i++) raw.push({ a: t.pts[i - 1], b: t.pts[i], h: Math.max((t.w ?? 0) / 2, 60), cost: 0.35 });
    const w = mainAngle(raw); this.cos = Math.cos(w); this.sin = Math.sin(w);
    this.tracks = raw.map((t) => ({ ...t, a: this.turn(t.a), b: this.turn(t.b) }));
  }
  private turn(p: Point): Point { return { x: p.x * this.cos + p.y * this.sin, y: p.y * this.cos - p.x * this.sin }; }
  private back(p: Point): Point { return { x: p.x * this.cos - p.y * this.sin, y: p.y * this.cos + p.x * this.sin }; }
  private costAt(p: Point): number {
    let c = FREE;
    for (const t of this.tracks) {
      const x = t.b.x - t.a.x, y = t.b.y - t.a.y, l2 = x * x + y * y || 1, k = Math.max(0, Math.min(1, ((p.x - t.a.x) * x + (p.y - t.a.y) * y) / l2)), d = Math.hypot(p.x - t.a.x - x * k, p.y - t.a.y - y * k);
      if (d <= t.h + 1) c = Math.min(c, t.cost * (1 + d / t.h));
    }
    return c;
  }
  private lines(devs: Dev[]): [number[], number[]] {
    const X: number[] = [], Y: number[] = [];
    for (const t of this.tracks) {
      const x = Math.abs(t.b.x - t.a.x), y = Math.abs(t.b.y - t.a.y), n = Math.min(x, y) < 20 ? 1 : Math.ceil(Math.max(x, y) / 400);
      for (let i = 0; i <= n; i++) { X.push(t.a.x + ((t.b.x - t.a.x) * i) / n); Y.push(t.a.y + ((t.b.y - t.a.y) * i) / n); }
    }
    for (const d of devs) { const p = this.turn(d.at); X.push(p.x); Y.push(p.y); }
    const uniq = (L: number[]) => L.sort((a, b) => a - b).filter((v, i) => i === 0 || v - L[i - 1] > 2);
    return [uniq(X), uniq(Y)];
  }

  route(from: Dev, devs: Dev[]): Route {
    const [X, Y] = this.lines([from, ...devs]), nx = X.length, ny = Y.length, N = nx * ny, near = (L: number[], v: number) => L.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(L[b] - v) ? i : b), 0);
    const cell = (p: Point) => { const q = this.turn(p); return near(Y, q.y) * nx + near(X, q.x); }, pt = (c: number): Point => ({ x: X[c % nx], y: Y[Math.floor(c / nx)] });
    const cost = new Float32Array(N * 2).fill(-1), D = [1, nx, -1, -nx];
    const step = (c: number, k: number): { n: number; len: number; w: number } | null => {
      const n = c + D[k]; if (n < 0 || n >= N || (k % 2 === 0 && Math.floor(n / nx) !== Math.floor(c / nx))) return null;
      const lo = Math.min(c, n), i = lo * 2 + (k % 2), a = pt(lo), b = pt(Math.max(c, n)), len = (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 1000;
      if (cost[i] < 0) cost[i] = this.costAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      return { n, len, w: len * cost[i] };
    };
    const up = Math.abs(this.site.routeZ - height(from)) / 1000, start = cell(from.at), far = new Map<number, number>([[start, up]]), branches: Branch[] = [];
    let total = up, best = 0, farDev = from.id;
    const dist = new Float64Array(N * 5), prev = new Int32Array(N * 5);
    for (const d of [...devs].sort((a, b) => Math.hypot(a.at.x - from.at.x, a.at.y - from.at.y) - Math.hypot(b.at.x - from.at.x, b.at.y - from.at.y))) {
      const goal = cell(d.at); dist.fill(Infinity); prev.fill(-1);
      // Suche ab allen schon verlegten Punkten, jeder Knick kostet etwas (Zustand: Punkt × Richtung, 4 = Start)
      const heap: [number, number][] = [], push = (v: number, s: number) => { let i = heap.length; heap.push([v, s]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ; ) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      // Rückweg zum Verteiler ein wenig mitzählen, sonst entstehen unnötig lange Ketten
      for (const [c, l] of far) { const s = c * 5 + 4; dist[s] = l * 0.6; push(dist[s], s); }
      let end = -1;
      while (heap.length) {
        const [v, s] = pop(); if (v > dist[s]) continue;
        const c = Math.floor(s / 5), dir = s % 5; if (c === goal) { end = s; break; }
        for (let k = 0; k < 4; k++) { const e = step(c, k); if (!e) continue; const w = v + e.w + (dir !== 4 && dir !== k ? TURN : 0) + 1e-4, t = e.n * 5 + k; if (w < dist[t] - 1e-9) { dist[t] = w; prev[t] = s; push(w, t); } }
      }
      const cells: number[] = []; for (let s = end; s >= 0; s = prev[s]) cells.push(Math.floor(s / 5));
      cells.reverse();
      let l = far.get(cells[0]) ?? 0; const l0 = l;
      for (let i = 1; i < cells.length; i++) { const a = pt(cells[i - 1]), b = pt(cells[i]); l += (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 1000; if (!far.has(cells[i])) far.set(cells[i], l); }
      // unter Fenstern: oben bis neben das Fenster, dort herunter und unten zurück (hin und her höchstens der doppelte Abstand)
      const down = (Math.abs(this.site.routeZ - height(d)) + 2 * (besideWindow(this.site, d)?.extra ?? 0)) / 1000;
      total += l - l0 + down;
      if (l + down > best) { best = l + down; farDev = d.id; }
      const P = cells.map(pt), pts = P.filter((p, i) => i === 0 || i === P.length - 1 || (P[i - 1].x === p.x) !== (P[i + 1].x === p.x)).map((p) => this.back(p));
      branches.push({ dev: d.id, pts, far: l + down });
    }
    return { branches, total, far: best, farDev };
  }
}
