/**
 * Kabel verlegen sich selbst: kürzester Weg über Wände und Kabelrinnen (dort „billig“), quer durch den Raum nur bis zur Leuchte.
 * Je Stromkreis entsteht ein Baum: Jedes weitere Bauteil schließt am nächsten schon verlegten Punkt an.
 */
import type { Point } from "../viewport";
import { height, type Dev, type Site } from "./model";
import { besideWindow } from "./outfit";

export interface Branch { dev: string; pts: Point[]; /** Weg vom Verteiler bis hierher in m, mit Höhen */ far: number }
export interface Route { branches: Branch[]; /** Kabel gesamt in m */ total: number; /** weitester Punkt in m */ far: number; farDev: string }

export class Router {
  private nx: number; private ny: number; private ox: number; private oy: number; private cost: Float32Array; private g: number;
  constructor(private site: Site) {
    const xs = site.walls.flatMap((w) => [w.a.x, w.b.x]), ys = site.walls.flatMap((w) => [w.a.y, w.b.y]), g = (this.g = site.grid);
    this.ox = Math.min(...xs) - 2 * g; this.oy = Math.min(...ys) - 2 * g;
    this.nx = Math.round((Math.max(...xs) - this.ox) / g) + 3; this.ny = Math.round((Math.max(...ys) - this.oy) / g) + 3;
    this.cost = new Float32Array(this.nx * this.ny).fill(6);
    const paint = (a: Point, b: Point, c: number) => {
      const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / g));
      for (let i = 0; i <= n; i++) { const k = this.cell({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }); this.cost[k] = Math.min(this.cost[k], c); }
    };
    // In der Halle liegen Kabel innen vor der Außenwand, im Haus in der Wand
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, edge = (v: number, l: number[], m: number) => (site.wohnung || (v !== Math.min(...l) && v !== Math.max(...l)) ? v : v + Math.sign(m - v) * 2 * g);
    for (const w of site.walls) { const f = (p: Point) => ({ x: edge(p.x, xs, cx), y: edge(p.y, ys, cy) }); paint(f(w.a), f(w.b), 1); }
    for (const t of site.trays) for (let i = 1; i < t.pts.length; i++) paint(t.pts[i - 1], t.pts[i], 0.35);
  }
  private cell(p: Point): number {
    const x = Math.min(this.nx - 1, Math.max(0, Math.round((p.x - this.ox) / this.g))), y = Math.min(this.ny - 1, Math.max(0, Math.round((p.y - this.oy) / this.g)));
    return y * this.nx + x;
  }
  private pt(c: number): Point { return { x: this.ox + (c % this.nx) * this.g, y: this.oy + Math.floor(c / this.nx) * this.g }; }

  route(from: Dev, devs: Dev[]): Route {
    const { nx, ny, g } = this, N = nx * ny, up = Math.abs(this.site.routeZ - height(from)) / 1000;
    const start = this.cell(from.at), far = new Map<number, number>([[start, up]]), branches: Branch[] = [];
    let total = up, best = 0, farDev = from.id;
    const D = [1, nx, -1, -nx];
    for (const d of [...devs].sort((a, b) => Math.hypot(a.at.x - from.at.x, a.at.y - from.at.y) - Math.hypot(b.at.x - from.at.x, b.at.y - from.at.y))) {
      const goal = this.cell(d.at), dist = new Float32Array(N * 5).fill(Infinity), prev = new Int32Array(N * 5).fill(-1);
      // Suche ab allen schon verlegten Punkten, jeder Knick kostet etwas (Zustand: Zelle × Richtung, 4 = Start)
      const buckets: number[][] = [], push = (s: number, c: number) => { (buckets[Math.round(c * 20)] ??= []).push(s); };
      // Rückweg zum Verteiler ein wenig mitzählen, sonst entstehen unnötig lange Ketten
      for (const [c, l] of far) { const s = c * 5 + 4; dist[s] = l * 0.6; push(s, dist[s]); }
      let end = -1;
      for (let b = 0; b < buckets.length && end < 0; b++) for (const s of buckets[b] ?? []) {
        if (Math.round(dist[s] * 20) !== b) continue;
        const c = Math.floor(s / 5), dir = s % 5;
        if (c === goal) { end = s; break; }
        for (let k = 0; k < 4; k++) {
          const n = c + D[k];
          if (n < 0 || n >= N || (k % 2 === 0 && Math.floor(n / nx) !== Math.floor(c / nx))) continue;
          const v = Math.fround(dist[s] + (n === goal ? 1 : this.cost[n]) * (g / 1000) + (dir !== 4 && dir !== k ? 0.35 : 0) + 0.001), t = n * 5 + k;
          if (v < dist[t] - 1e-6) { dist[t] = v; prev[t] = s; if (Math.round(v * 20) === b) buckets[b].push(t); else push(t, v); }
        }
      }
      const cells: number[] = [];
      for (let s = end; s >= 0; s = prev[s]) cells.push(Math.floor(s / 5));
      cells.reverse();
      let l = far.get(cells[0]) ?? 0;
      for (let i = 1; i < cells.length; i++) { l += g / 1000; if (!far.has(cells[i])) far.set(cells[i], l); }
      // unter Fenstern: oben bis neben das Fenster, dort herunter und unten zurück (hin und her höchstens der doppelte Abstand)
      const down = (Math.abs(this.site.routeZ - height(d)) + 2 * (besideWindow(this.site, d)?.extra ?? 0)) / 1000;
      total += ((cells.length - 1) * g) / 1000 + down;
      if (l + down > best) { best = l + down; farDev = d.id; }
      const P = cells.map((c) => this.pt(c)), pts = P.filter((p, i) => i === 0 || i === P.length - 1 || (P[i - 1].x === p.x) !== (P[i + 1].x === p.x));
      branches.push({ dev: d.id, pts, far: l + down });
    }
    return { branches, total, far: best, farDev };
  }
}
