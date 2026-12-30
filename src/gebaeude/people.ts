/** Personen: laufen durch Türen und über Treppen, weichen Möbeln aus und wechseln die Etage. Reine Rechnung, ohne Bildschirm. */
import type { Point } from "../viewport";
import { pointInPolygon } from "../plan/polygon";
import { defOf } from "./catalog";
import { dist, floorHoles, isStair, itemBase, hilly, terrain, itemQuad, itemWorld, level, openingSpans, segDist, stair, wallQuad } from "./geo";
import { ZONE, elevation, type House, type Item } from "./model";

const CELL = 150, BODY = 170;
interface Grid { storey: string; x0: number; y0: number; nx: number; ny: number; free: Uint8Array; z: number }
interface Link { a: number; b: number; path: { x: number; y: number; z: number }[]; lift: boolean }
export interface Step { x: number; y: number; z: number; storey: string }
export interface Walker { id: string; x: number; y: number; z: number; storey: string; /** Blickrichtung in Grad wie `rot` */ rot: number; phase: number; moving: boolean; route: Step[]; wait: number }

/** begehbare Flächen aller Geschosse */
export class Nav {
  private up: Float32Array | null = null; grids: Grid[] = []; links: Link[] = []; private from: number[] = []; private size = 0;
  constructor(readonly h: House) {
    const lvs = h.storeys.map((s) => level(h, s.id)), P = lvs.flatMap((l) => l.outline.flat()).concat(h.items.map((i) => ({ x: i.x, y: i.y })), h.zones.flatMap((z) => z.pts)), X = P.map((p) => p.x), Y = P.map((p) => p.y), m = 3000;
    const x0 = (P.length ? Math.min(...X) : 0) - m, y0 = (P.length ? Math.min(...Y) : 0) - m, w = Math.min(90000, (P.length ? Math.max(...X) : 0) + m - x0), d = Math.min(90000, (P.length ? Math.max(...Y) : 0) + m - y0), nx = Math.ceil(w / CELL), ny = Math.ceil(d / CELL);
    for (const [i, s] of h.storeys.entries()) {
      const g: Grid = { storey: s.id, x0, y0, nx, ny, free: new Uint8Array(nx * ny), z: elevation(h, s.id) }, lv = lvs[i], fill = (Q: Point[], v: 0 | 1) => this.fill(g, Q, v);
      if (s.id === h.ground) g.free.fill(1); else for (const r of lv.rooms) { fill(r.pts, 1); for (const q of r.holes) fill(q, 0); }
      for (const q of lv.walls) if (q.type !== "trenner") fill(wallQuad(q, -BODY, Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) + BODY, q.t + BODY * 2), 0);
      for (const z of h.zones) if (z.storey === s.id) { if (z.type === "pool" || (z.type === "koerper" && z.z < 1800)) fill(z.pts, 0); else if (ZONE[z.type].line) for (let k = 1; k < z.pts.length; k++) this.line(g, z.pts[k - 1], z.pts[k], BODY + (z.type === "hecke" ? 300 : 30)); }
      for (const it of h.items) { if (it.storey !== s.id) continue; const def = defOf(h, it.def); if (def.person || def.flat || def.mount === "decke" || it.z > 1700 || it.h < 60) continue; fill(itemQuad(it, BODY * 0.6), 0); }
      for (const q of floorHoles(h, s.id)) fill(q, 0);
      // Türen zuletzt: ein schmaler Streifen bleibt immer frei
      for (const o of h.openings) { const q = lv.walls.find((x) => x.id === o.wall); if (!q || o.sill > 200 || (o.kind === "fenster" && !["boden2", "hebeschiebe"].includes(o.style))) continue; const sp = openingSpans(q, o), c = (sp.a + sp.b) / 2, half = Math.max(CELL * 0.8, (sp.b - sp.a) / 2 - BODY); fill(wallQuad(q, c - half, c + half, q.t + BODY * 2 + CELL * 2), 1); }
      this.grids.push(g);
    }
    this.size = nx * ny; if (hilly(h)) { const g = this.grids[h.storeys.findIndex((s) => s.id === h.ground)], T = terrain(h), O = level(h, h.ground).outline; this.up = Float32Array.from({ length: nx * ny }, (_, c) => { const p = { x: x0 + ((c % nx) + 0.5) * CELL, y: y0 + (Math.floor(c / nx) + 0.5) * CELL }; return g?.free[c] && !O.some((o) => pointInPolygon(p, o)) ? T(p) + h.terrain : 0; }); }
    for (const [i, s] of h.storeys.entries()) for (const it of h.items) {
      if (it.storey !== s.id || i + 1 >= h.storeys.length) continue;
      const lift = it.def.startsWith("aufzug"); if (!lift && !isStair(it.def)) continue;
      const z0 = this.grids[i].z + it.z, zt = this.grids[i + 1].z, path = lift ? [{ x: 0, y: -it.d / 2 - 350, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: zt - z0 }, { x: 0, y: -it.d / 2 - 350, z: zt - z0 }] : stair(it).path, W = path.map((p) => ({ ...itemWorld(it, p), z: z0 + p.z })), a = this.near(i, W[0], 1400), b = this.near(i + 1, W.at(-1)!, 1400);
      if (a >= 0 && b >= 0 && Math.abs(W.at(-1)!.z - zt) < 400) { W.at(-1)!.z = zt; this.links.push({ a: i * this.size + a, b: (i + 1) * this.size + b, path: W, lift }); }
    }
  }
  private fill(g: Grid, Q: Point[], v: 0 | 1): void {
    const Y = Q.map((p) => p.y), a = Math.max(0, Math.floor((Math.min(...Y) - g.y0) / CELL)), b = Math.min(g.ny - 1, Math.ceil((Math.max(...Y) - g.y0) / CELL));
    for (let j = a; j <= b; j++) { const y = g.y0 + (j + 0.5) * CELL, X: number[] = []; Q.forEach((p, i) => { const q = Q[(i + 1) % Q.length]; if (p.y > y !== q.y > y) X.push(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)); }); X.sort((p, q) => p - q); for (let i = 0; i + 1 < X.length; i += 2) for (let k = Math.max(0, Math.ceil((X[i] - g.x0) / CELL - 0.5)); k < g.nx && g.x0 + (k + 0.5) * CELL <= X[i + 1]; k++) g.free[j * g.nx + k] = v; }
  }
  private line(g: Grid, a: Point, b: Point, r: number): void { for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (segDist({ x: g.x0 + (i + 0.5) * CELL, y: g.y0 + (j + 0.5) * CELL }, a, b) < r) g.free[j * g.nx + i] = 0; }
  private at(i: number, p: Point): number { const g = this.grids[i], x = Math.floor((p.x - g.x0) / CELL), y = Math.floor((p.y - g.y0) / CELL); return x < 0 || y < 0 || x >= g.nx || y >= g.ny ? -1 : y * g.nx + x; }
  isFree(i: number, p: Point): boolean { const c = this.at(i, p); return c >= 0 && this.grids[i].free[c] === 1; }
  /** nächste freie Zelle */
  near(i: number, p: Point, max = 3000): number {
    const g = this.grids[i], x = Math.floor((p.x - g.x0) / CELL), y = Math.floor((p.y - g.y0) / CELL), R = Math.ceil(max / CELL); let best = -1, bd = Infinity;
    for (let r = 0; r <= R; r++) { if (best >= 0 && r > Math.sqrt(bd) + 1) break; for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const a = x + dx, b = y + dy, d = dx * dx + dy * dy; if (a >= 0 && b >= 0 && a < g.nx && b < g.ny && d < bd && g.free[b * g.nx + a]) { bd = d; best = b * g.nx + a; } } }
    return best;
  }
  pos(n: number): Step { const i = Math.floor(n / this.size), c = n % this.size, g = this.grids[i]; const p = { x: g.x0 + ((c % g.nx) + 0.5) * CELL, y: g.y0 + (Math.floor(c / g.nx) + 0.5) * CELL, z: g.z, storey: g.storey }; if (this.up && g.storey === this.h.ground) p.z += this.up[c]; return p; }
  /** Weg über alle Geschosse (A*), null = nicht erreichbar */
  route(si: number, p: Point, ti: number, q: Point): Step[] | null {
    const a = this.near(si, p), b = this.near(ti, q); if (a < 0 || b < 0) return null;
    const N = this.size, start = si * N + a, goal = ti * N + b, G = new Float32Array(N * this.grids.length).fill(Infinity), prev = new Int32Array(G.length).fill(-1), end = this.pos(goal), heap: [number, number][] = [], via = new Map<number, Link>();
    const push = (f: number, n: number) => { heap.push([f, n]); let i = heap.length - 1; while (i) { const k = (i - 1) >> 1; if (heap[k][0] <= heap[i][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } }, pop = () => { const t = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return t; };
    const H = (n: number) => { const c = this.pos(n); return Math.floor(n / N) === ti ? Math.hypot(c.x - end.x, c.y - end.y) : 0; };
    const byNode = new Map<number, { to: number; l: Link; c: number }[]>(); for (const l of this.links) { let c = 0; for (let i = 1; i < l.path.length; i++) c += Math.hypot(l.path[i].x - l.path[i - 1].x, l.path[i].y - l.path[i - 1].y, l.path[i].z - l.path[i - 1].z); for (const [x, y] of [[l.a, l.b], [l.b, l.a]]) byNode.set(x, [...(byNode.get(x) ?? []), { to: y, l, c }]); }
    G[start] = 0; push(H(start), start);
    while (heap.length) {
      const [f, n] = pop(); if (n === goal) break; if (f - H(n) > G[n] + 1) continue;
      const i = Math.floor(n / N), g = this.grids[i], c = n % N, x = c % g.nx, y = Math.floor(c / g.nx), go = (m: number, w: number) => { const v = G[n] + w; if (v < G[m] - 0.01) { G[m] = v; prev[m] = n; push(v + H(m), m); return true; } return false; };
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const a2 = x + dx, b2 = y + dy; if (a2 < 0 || b2 < 0 || a2 >= g.nx || b2 >= g.ny || !g.free[b2 * g.nx + a2]) continue; if (dx && dy && (!g.free[y * g.nx + a2] || !g.free[b2 * g.nx + x])) continue; go(i * N + b2 * g.nx + a2, dx && dy ? CELL * 1.4142 : CELL); }
      for (const e of byNode.get(n) ?? []) if (go(e.to, e.c)) via.set(e.to, e.l);
    }
    if (G[goal] === Infinity) return null;
    const out: Step[] = []; let seg: Step[] = [], n = goal;
    const flush = () => { if (seg.length) out.unshift(...this.smooth(seg.reverse())); seg = []; };
    while (n >= 0) { seg.push(this.pos(n)); const m = prev[n]; if (m >= 0 && Math.floor(m / N) !== Math.floor(n / N)) { flush(); const l = via.get(n)!, up = l.a === m, W = up ? l.path : [...l.path].reverse(), sa = this.pos(m).storey, sb = this.pos(n).storey; out.unshift(...W.map((w, i) => ({ ...w, storey: i < W.length / 2 ? sa : sb }))); } n = m; }
    flush(); return out;
  }
  private smooth(P: Step[]): Step[] { const g = this.grids.findIndex((x) => x.storey === P[0].storey), out = [P[0]]; let i = 0; while (i < P.length - 1) { let k = Math.min(P.length - 1, i + 60); while (k > i + 1 && !this.sees(g, P[i], P[k])) k--; out.push(P[k]); i = k; } return out; }
  sees(g: number, a: Point, b: Point): boolean { const n = Math.ceil(dist(a, b) / 60); for (let i = 0; i <= n; i++) if (!this.isFree(g, { x: a.x + ((b.x - a.x) * i) / (n || 1), y: a.y + ((b.y - a.y) * i) / (n || 1) })) return false; return true; }
  random(rnd = Math.random): { i: number; p: Point } | null { this.from = this.grids.map((_, i) => i); for (let t = 0; t < 40; t++) { const i = this.from[(rnd() * this.from.length) | 0], R = level(this.h, this.grids[i].storey).rooms, r = R[(rnd() * R.length) | 0]; if (!r) continue; const X = r.pts.map((p) => p.x), Y = r.pts.map((p) => p.y), p = { x: Math.min(...X) + rnd() * (Math.max(...X) - Math.min(...X)), y: Math.min(...Y) + rnd() * (Math.max(...Y) - Math.min(...Y)) }; if (pointInPolygon(p, r.pts) && this.isFree(i, p)) return { i, p }; } return null; }
}

const SPEED = 1150;
export class Crowd {
  walkers = new Map<string, Walker>(); private nav: Nav | null = null; private key = ""; private h: House | null = null; paused = false;
  /** Gebäude hat sich geändert */
  sync(h: House): void {
    this.h = h; const P = h.items.filter((i) => defOf(h, i.def).person), ids = new Set(P.map((p) => p.id));
    for (const k of this.walkers.keys()) if (!ids.has(k)) this.walkers.delete(k);
    for (const it of P) { const w = this.walkers.get(it.id), was = w && (w as Walker & { src?: string }).src, src = `${it.x}|${it.y}|${it.rot}|${it.storey}|${it.z}`; if (!w || was !== src) this.walkers.set(it.id, Object.assign(this.fresh(h, it), { src })); }
    const key = JSON.stringify([h.walls, h.openings, h.storeys, h.zones, h.items.filter((i) => !ids.has(i.id)).map((i) => [i.def, i.x, i.y, i.rot, i.w, i.d, i.h, i.z, i.storey])]);
    if (key !== this.key) { this.key = key; this.nav = null; for (const w of this.walkers.values()) if (w.route.length) { w.route = []; w.moving = false; w.wait = 0.4; } }
  }
  private fresh(h: House, it: Item): Walker { return { id: it.id, x: it.x, y: it.y, z: itemBase(h, it), storey: it.storey, rot: it.rot, phase: 0, moving: false, route: [], wait: 0.5 + Math.random() * 1.5 }; }
  get map(): Nav | null { if (!this.nav && this.h) this.nav = new Nav(this.h); return this.nav; }
  goto(id: string, storey: string, p: Point): boolean { const w = this.walkers.get(id), n = this.map; if (!w || !n || !this.h) return false; const si = this.h.storeys.findIndex((s) => s.id === w.storey), ti = this.h.storeys.findIndex((s) => s.id === storey), r = n.route(si, w, ti, p); if (!r) return false; w.route = r; w.moving = true; w.wait = 0; return true; }
  /** Etage wechseln: über die Treppe, sonst direkt hinübergesetzt. Rückgabe: wie */
  hop(id: string, dir: 1 | -1): "treppe" | "sprung" | "ende" {
    const w = this.walkers.get(id), h = this.h, n = this.map; if (!w || !h || !n) return "ende";
    const i = h.storeys.findIndex((s) => s.id === w.storey), t = h.storeys[i + dir]; if (!t) return "ende";
    const c = level(h, t.id).rooms.find((r) => pointInPolygon(w, r.pts))?.center ?? level(h, t.id).rooms[0]?.center ?? w;
    if (this.goto(id, t.id, c)) return "treppe";
    const k = n.near(i + dir, w, 20000), p = k >= 0 ? n.pos(k + (i + dir) * n.grids[0].nx * n.grids[0].ny) : { ...w, z: elevation(h, t.id) }; Object.assign(w, { x: p.x, y: p.y, z: elevation(h, t.id), storey: t.id, route: [], moving: false }); return "sprung";
  }
  /** ein Zeitschritt in Sekunden; true = es bewegt sich etwas */
  step(dt: number): boolean {
    if (this.paused || !this.h) return false; let any = false;
    for (const w of this.walkers.values()) {
      const it = this.h.items.find((x) => x.id === w.id);
      if (!w.route.length) {
        if (w.moving) { w.moving = false; any = true; }
        if (!it?.walks) continue;
        any = true; w.wait -= dt; if (w.wait > 0) continue;
        const t = this.map?.random(); w.wait = 1.5 + Math.random() * 4; if (t) this.goto(w.id, this.h.storeys[t.i].id, t.p); continue;
      }
      any = true; let left = SPEED * dt * (defOf(this.h, it?.def ?? "").person === "kind" ? 0.85 : 1);
      while (left > 0 && w.route.length) {
        const t = w.route[0], dx = t.x - w.x, dy = t.y - w.y, dz = t.z - w.z, d = Math.hypot(dx, dy, dz);
        if (Math.hypot(dx, dy) > 5) { const want = (Math.atan2(dy, dx) * 180) / Math.PI + 90, diff = ((((want - w.rot) % 360) + 540) % 360) - 180; w.rot += diff * Math.min(1, dt * 9); }
        if (d <= left) { w.x = t.x; w.y = t.y; w.z = t.z; w.storey = t.storey; w.route.shift(); left -= d; } else { const k = left / d; w.x += dx * k; w.y += dy * k; w.z += dz * k; left = 0; }
      }
      w.phase += dt * 6.4; w.moving = w.route.length > 0;
    }
    return any;
  }
}
