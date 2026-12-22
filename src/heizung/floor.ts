/**
 * Fußbodenheizung: Rohrverlegung für einen Raum aus seinen Ecken. Reine Rechnung, ohne Anzeige.
 *
 * Verlegt wird als Schnecke (bifilar): Vor- und Rücklauf liegen immer nebeneinander. Dafür wird der Raum in Felder von
 * 2 × Verlegeabstand geteilt. Ein Weg läuft durch alle Felder eines Heizkreises, das Rohr liegt links und rechts davon.
 * So stimmt der Abstand überall, nichts kreuzt sich, und auch der Weg zu hinteren Heizkreisen hat schon seinen Platz.
 * Die Länge wird am gezeichneten Rohr gemessen, nicht aus der Fläche geschätzt.
 * Einheit mm, y nach oben.
 */
import type { Point } from "../viewport";

export interface FloorOptions {
  /** Verlegeabstand */
  spacing: number;
  /** größte Länge eines Heizkreises samt Zuleitung */
  maxLength: number;
  /** Wand, an der die Rohre in den Raum kommen, und Stelle darauf (0…1) */
  wall: number;
  at: number;
  /** einfacher Weg vom Verteiler bis zu dieser Stelle */
  feed: number;
  /** Abstand der Rohre zur Wand, mindestens */
  edge: number;
}
export interface Circuit {
  /** Rohr vom Vorlauf bis zum Rücklauf, Bögen ausgerundet */
  path: Point[];
  /** Rohr im Raum */
  inRoom: number;
  /** mit Vor- und Rücklauf bis zum Verteiler */
  length: number;
  /** belegte Bodenfläche in mm² */
  area: number;
}
export interface FloorLayout {
  circuits: Circuit[];
  /** Raumfläche in mm² */
  area: number;
  length: number;
  /** alle Kreise halten die größte Länge ein */
  ok: boolean;
}

type Cell = { i: number; j: number };
const key = (i: number, j: number) => i * 100_003 + j;
/** rechts, oben, links, unten */
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** In Feldern gerechnet: mehr ergibt keinen sinnvollen Raum */
const MAX_CELLS = 6000;

export const polyArea = (P: Point[]): number => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
export const pathLength = (P: Point[]): number => P.reduce((s, p, i) => s + (i ? Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) : 0), 0);
function inside(P: Point[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].y > y !== P[j].y > y && x < ((P[j].x - P[i].x) * (y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c;
  return c;
}
function clearance(P: Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
  }
  return best;
}
const rotate = (p: Point, a: number): Point => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/** zusammenhängende Teile einer Menge von Feldern */
function parts(S: Map<number, Cell>): Map<number, Cell>[] {
  const left = new Set(S.keys()), out: Map<number, Cell>[] = [];
  for (const k0 of S.keys()) {
    if (!left.delete(k0)) continue;
    const m = new Map([[k0, S.get(k0)!]]), q = [S.get(k0)!];
    while (q.length) { const c = q.pop()!; for (const [a, b] of DIR) { const k = key(c.i + a, c.j + b); if (left.delete(k)) { m.set(k, S.get(k)!); q.push(S.get(k)!); } } }
    out.push(m);
  }
  return out.sort((a, b) => b.size - a.size);
}

interface Grid { cells: Map<number, Cell>; ox: number; oy: number; s: number }
/** Felder so in den Raum legen, dass möglichst viele hineinpassen und der Rand rundum gleich bleibt */
function gridOf(P: Point[], va: number, edge: number): Grid | null {
  const s = 2 * va, xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (((x1 - x0) / s) * ((y1 - y0) / s) > MAX_CELLS) return null;
  // Kandidaten: mittig im Umriss und bündig an jeder Wand
  const starts = (lo: number, hi: number, at: number[]) => {
    const n = Math.floor((hi - lo - 2 * edge + va) / s), mid = lo + ((hi - lo) - n * s) / 2, out = [mid];
    for (const a of at) out.push(a + edge - va / 2, a - edge + va / 2);
    return [...new Set(out.map((v) => Math.round((lo + ((((v - lo) % s) + s) % s)) * 10) / 10))].map((v) => ({ v, off: Math.min(Math.abs(v - mid) % s, s - (Math.abs(v - mid) % s)) }));
  };
  let best: (Grid & { off: number }) | null = null;
  const X = starts(x0, x1, xs), Y = starts(y0, y1, ys);
  for (const { v: ox, off: a } of X) for (const { v: oy, off: b } of Y) {
    const all = new Map<number, Cell>();
    for (let i = -1; ox + i * s < x1; i++) for (let j = -1; oy + j * s < y1; j++) {
      const cx = ox + (i + 0.5) * s, cy = oy + (j + 0.5) * s;
      if (inside(P, cx, cy) && [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([u, w]) => { const x = cx + (u * va) / 2, y = cy + (w * va) / 2; return inside(P, x, y) && clearance(P, x, y) >= edge - 0.5; })) all.set(key(i, j), { i, j });
    }
    const cells = parts(all)[0]; if (!cells) continue;
    if (!best || cells.size > best.cells.size || (cells.size === best.cells.size && a + b < best.off - 0.01)) best = { cells, ox, oy, s, off: a + b };
  }
  return best;
}

/** Weg durch alle Felder: erst der Gang zum Heizkreis, dann außen herum nach innen. Liefert je Feld das Feld davor. */
function spiral(S: Map<number, Cell>, way: Cell[], face: number, hand: 1 | -1): { from: Map<number, number>; bends: number } {
  const from = new Map<number, number>(), seen = new Set(way.map((c) => key(c.i, c.j))); let bends = 0;
  way.forEach((c, n) => { if (n) from.set(key(c.i, c.j), key(way[n - 1].i, way[n - 1].j)); });
  const last = way[way.length - 1], prev = way[way.length - 2];
  const go = (c0: Cell, d0: number) => {
    const stack = [{ c: c0, d: d0 }];
    while (stack.length) {
      const { c, d } = stack[stack.length - 1];
      const n = [d + hand, d, d - hand, d + 2].map((x) => (x + 8) % 4).find((x) => { const k = key(c.i + DIR[x][0], c.j + DIR[x][1]); return S.has(k) && !seen.has(k); });
      if (n === undefined) { stack.pop(); continue; }
      const q = { i: c.i + DIR[n][0], j: c.j + DIR[n][1] }, k = key(q.i, q.j);
      if (n !== d) bends++;
      seen.add(k); from.set(k, key(c.i, c.j)); stack.push({ c: q, d: n });
    }
  };
  go(last, prev ? DIR.findIndex(([a, b]) => a === last.i - prev.i && b === last.j - prev.j) : (face + 2) % 4);
  for (const c of [...way].reverse()) go(c, 0);
  return { from, bends };
}

/** Rohr rund um den Weg, am Eingang offen. Punkte im halben Raster. */
function around(S: Map<number, Cell>, from: Map<number, number>, root: Cell, face: number): Cell[] {
  const linked = (a: Cell, x: number) => { const k = key(a.i, a.j), q = key(a.i + DIR[x][0], a.j + DIR[x][1]); return from.get(k) === q || (S.has(q) && from.get(q) === k); };
  // Ecken eines Felds: 0 rechts unten, 1 rechts oben, 2 links oben, 3 links unten; Seite x liegt zwischen Ecke x und x + 1
  const C = [[1, 0], [1, 1], [0, 1], [0, 0]], at = (c: Cell, n: number): Cell => ({ i: 2 * c.i + C[n][0], j: 2 * c.j + C[n][1] });
  let c = root, n = (face + 1) % 4; const out = [at(c, n)];
  // gegen den Uhrzeigersinn: am Feld entlang bis zur nächsten Ecke oder hinüber ins Nachbarfeld
  for (let guard = 0; guard < 4 * S.size; guard++) {
    if (c === root && n === face) break;
    const x = n;
    if (linked(c, x)) { const d = DIR[x]; c = S.get(key(c.i + d[0], c.j + d[1]))!; n = (x + 3) % 4; } else n = (n + 1) % 4;
    out.push(at(c, n));
  }
  return out;
}

/** gerade Stücke zusammenfassen und Ecken mit Radius r ausrunden */
export function roundPath(P: Point[], r: number): Point[] {
  const Q = P.filter((p, i) => { if (!i || i === P.length - 1) return true; const a = P[i - 1], b = P[i + 1]; return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-3; });
  const out = [Q[0]];
  for (let i = 1; i < Q.length - 1; i++) {
    const p = Q[i], u = { x: Q[i - 1].x - p.x, y: Q[i - 1].y - p.y }, w = { x: Q[i + 1].x - p.x, y: Q[i + 1].y - p.y }, lu = Math.hypot(u.x, u.y), lw = Math.hypot(w.x, w.y), k = Math.min(r, lu / 2, lw / 2);
    const a = { x: p.x + (u.x / lu) * k, y: p.y + (u.y / lu) * k }, b = { x: p.x + (w.x / lw) * k, y: p.y + (w.y / lw) * k }, m = { x: a.x + b.x - p.x, y: a.y + b.y - p.y };
    for (let n = 0; n <= 4; n++) { const t = (n / 4) * (Math.PI / 2), q = { x: m.x - (b.x - p.x) * Math.cos(t) - (a.x - p.x) * Math.sin(t), y: m.y - (b.y - p.y) * Math.cos(t) - (a.y - p.y) * Math.sin(t) }; const l = out[out.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) > 0.5) out.push(q); }
  }
  out.push(Q[Q.length - 1]);
  return out;
}

interface Field { S: Map<number, Cell>; way: Cell[] }
/**
 * Raum in n Heizkreise teilen: vom Ende her ein Stück abnehmen, dazu ein Gang an der Wand entlang bis zum Eingang.
 * Der Rest muss zusammenhängen und den Eingang behalten. `straight` = Grenze möglichst gerade, dafür nicht ganz gleich lang.
 */
function divide(all: Map<number, Cell>, n: number, face: number, entry: { i: number; j: number }, straight: boolean): Field[] | null {
  let rest = new Map(all); const out: Field[] = [];
  const V = [...all.values()], span = (f: (c: Cell) => number) => Math.max(...V.map(f)) - Math.min(...V.map(f)), alongI = span((c) => c.i) >= span((c) => c.j);
  const u = alongI ? (c: Cell) => c.i : (c: Cell) => c.j, w = alongI ? (c: Cell) => c.j : (c: Cell) => c.i, eu = u(entry as Cell), ew = w(entry as Cell);
  /** Felder am Eingang: an dieser Wand, nächste zuerst */
  const doors = (m: Map<number, Cell>) => [...m.values()].filter((c) => !all.has(key(c.i + DIR[face][0], c.j + DIR[face][1]))).map((c) => ({ c, d: Math.hypot(c.i - entry.i, c.j - entry.j) })).sort((a, b) => a.d - b.d);
  for (let left = n; left > 1; left--) {
    const R = [...rest.values()], want = rest.size / left, far = Math.max(...R.map(u)) - eu >= eu - Math.min(...R.map(u)) ? 1 : -1;
    const rank = (c: Cell) => u(c) * far * 1000 + Math.abs(w(c) - ew);
    let way: Cell[] | null = null, T = new Map<number, Cell>(), extra: Map<number, Cell>[] = [], keep = rest, size = want;
    for (let turn = 0; turn < 4; turn++) {
      T = new Map(); const seed = R.reduce((a, b) => (rank(b) > rank(a) ? b : a)), open = new Map([[key(seed.i, seed.j), seed]]);
      while (T.size < size && open.size) {
        let c: Cell | null = null; for (const x of open.values()) if (!c || rank(x) > rank(c)) c = x;
        const k = key(c!.i, c!.j); open.delete(k); T.set(k, c!);
        for (const [a, b] of DIR) { const q = key(c!.i + a, c!.j + b); if (rest.has(q) && !T.has(q)) open.set(q, rest.get(q)!); }
      }
      if (straight) {
        // angefangene letzte Reihe voll machen oder weglassen
        const edge = Math.min(...[...T.values()].map((c) => u(c) * far)), row = R.filter((c) => u(c) * far === edge), has = row.filter((c) => T.has(key(c.i, c.j)));
        if (has.length * 2 >= row.length || has.length === T.size) for (const c of row) { if (DIR.some(([a, b]) => T.has(key(c.i + a, c.j + b)))) T.set(key(c.i, c.j), c); } else for (const c of has) T.delete(key(c.i, c.j));
      }
      let best: { way: Cell[]; keep: Map<number, Cell>; extra: Map<number, Cell>[]; cost: number } | null = null;
      const D = doors(rest).slice(0, 2 * n + 2);
      for (const s of D) for (const side of [1, -1]) {
        // eine Seite des Eingangs gehört den übrigen Kreisen
        const t = (c: Cell) => (face % 2 ? c.i : c.j) * side, shut = new Set(D.filter((x) => t(x.c) > t(s.c)).map((x) => key(x.c.i, x.c.j)));
        const path = T.has(key(s.c.i, s.c.j)) ? [s.c] : walk(rest, s.c, T, shut); if (!path) continue;
        const m = new Map(rest); for (const k of T.keys()) m.delete(k); for (const c of path) m.delete(key(c.i, c.j));
        const p = parts(m); if (!p.length) continue;
        const main = p.find((x) => doors(x).filter((e) => e.d <= n + 1).length >= left - 1); if (!main) continue;
        const lost = p.filter((x) => x !== main), cost = lost.reduce((a, x) => a + x.size, 0) * 4 + path.length + s.d * 1.5 + doors(main)[0].d * 2;
        if (!best || cost < best.cost) best = { way: path, keep: main, extra: lost, cost };
      }
      if (!best) return null;
      way = best.way; keep = best.keep; extra = best.extra;
      const got = rest.size - keep.size;
      if (straight ? Math.abs(got - want) < 3 : Math.abs(got - want) < 1) break;
      size = Math.max(1, size + want - got);
    }
    const S = new Map(T); for (const c of way!) S.set(key(c.i, c.j), c); for (const x of extra) for (const [k, c] of x) S.set(k, c);
    out.push({ S, way: way! }); rest = keep;
  }
  const e = doors(rest)[0]; if (!e) return null;
  out.push({ S: rest, way: [e.c] });
  return out;
}
/** kürzester Gang vom Eingang bis neben das Feld T, möglichst an der Wand oder am Nachbarkreis entlang */
function walk(S: Map<number, Cell>, a: Cell, T: Map<number, Cell>, shut: Set<number>): Cell[] | null {
  const free = (i: number, j: number) => { const k = key(i, j); return S.has(k) && !T.has(k); };
  const cost = (c: Cell) => { for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) if (!S.has(key(c.i + x, c.j + y))) return 1; return 4; };
  const best = new Map([[key(a.i, a.j), 0]]), from = new Map<number, Cell>(), open: Cell[][] = [[a]];
  for (let g = 0; g < open.length; g++) for (const c of open[g] ?? []) {
    if (g > best.get(key(c.i, c.j))!) continue;
    if (DIR.some(([x, y]) => T.has(key(c.i + x, c.j + y)))) { const out = [c]; for (let q = from.get(key(c.i, c.j)); q; q = from.get(key(q.i, q.j))) out.unshift(q); return out; }
    for (const [x, y] of DIR) {
      const k = key(c.i + x, c.j + y); if (!free(c.i + x, c.j + y) || shut.has(k)) continue;
      const q = S.get(k)!, h = g + cost(q); if (h < (best.get(k) ?? Infinity)) { best.set(k, h); from.set(k, c); (open[h] ??= []).push(q); }
    }
  }
  return null;
}

/** null = In diesen Raum passt mit diesem Abstand kein Rohr */
export function layFloor(room: Point[], o: FloorOptions): FloorLayout | null {
  const n = room.length; if (n < 3 || !(o.spacing >= 40) || !(o.maxLength > 0)) return null;
  // Raum gerade legen: längste Wand waagrecht
  let turn = 0, long = 0;
  room.forEach((p, i) => { const q = room[(i + 1) % n], l = Math.hypot(q.x - p.x, q.y - p.y); if (l > long) { long = l; turn = -Math.atan2(q.y - p.y, q.x - p.x); } });
  const P = room.map((p) => rotate(p, turn)), va = o.spacing, g = gridOf(P, va, o.edge); if (!g) return null;
  const wl = ((o.wall % n) + n) % n, a = P[wl], b = P[(wl + 1) % n], t = Math.max(0, Math.min(1, o.at)), E = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  const ccw = P.reduce((s, p, i) => { const q = P[(i + 1) % n]; return s + p.x * q.y - q.x * p.y; }, 0) > 0, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = ((b.y - a.y) / l) * (ccw ? 1 : -1), ny = (-(b.x - a.x) / l) * (ccw ? 1 : -1);
  const face = DIR.reduce((m, d, i) => (d[0] * nx + d[1] * ny > DIR[m][0] * nx + DIR[m][1] * ny + 1e-6 ? i : m), 0);
  const entry = { i: (E.x - g.ox) / g.s - 0.5, j: (E.y - g.oy) / g.s - 0.5 }, area = polyArea(room), each = 4 * va;
  const toWall = (p: Point): Point => {
    // gerade weiter bis zur Wand
    const [dx, dy] = DIR[face]; let best = Infinity;
    for (let i = 0; i < n; i++) { const q = P[i], r = P[(i + 1) % n], ex = r.x - q.x, ey = r.y - q.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue; const s = ((q.x - p.x) * ey - (q.y - p.y) * ex) / den, v = ((q.x - p.x) * dy - (q.y - p.y) * dx) / den; if (s > 0 && v >= -1e-6 && v <= 1 + 1e-6) best = Math.min(best, s); }
    return best < Infinity ? { x: p.x + dx * best, y: p.y + dy * best } : p;
  };
  const build = (F: Field[]): FloorLayout => {
    const circuits = F.map(({ S, way }): Circuit => {
      const [x, y] = ([1, -1] as const).map((h) => spiral(S, way, face, h)), T = x.bends <= y.bends ? x : y;
      const pts = around(S, T.from, way[0], face).map((q) => ({ x: g.ox + (q.i + 0.5) * va, y: g.oy + (q.j + 0.5) * va }));
      const path = roundPath([toWall(pts[0]), ...pts, toWall(pts[pts.length - 1])], va / 2).map((p) => rotate(p, -turn)), inRoom = pathLength(path);
      return { path, inRoom, length: inRoom + 2 * o.feed, area: S.size * g.s * g.s };
    }).reverse();
    return { circuits, area, length: circuits.reduce((s, c) => s + c.length, 0), ok: circuits.every((c) => c.length <= o.maxLength) };
  };
  const room1 = o.maxLength - 2 * o.feed, least = room1 > each ? Math.max(1, Math.ceil((g.cells.size * each * 0.97) / room1)) : 1;
  let last: FloorLayout | null = null;
  for (let k = least; k <= least + 4; k++) {
    for (const straight of k > 1 ? [true, false] : [false]) {
      const F = divide(g.cells, k, face, entry, straight); if (!F) continue;
      last = build(F); if (last.ok) return last;
    }
  }
  return last ?? build(divide(g.cells, 1, face, entry, false)!);
}
