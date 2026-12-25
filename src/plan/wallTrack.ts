/**
 * Leitungen und Wände: an der Wand entlang einrasten und echte Durchbrüche erkennen. Reine Geometrie in der Draufsicht (mm).
 *
 * Ein Durchbruch ist es nur, wenn die Leitung auf der einen Seite in die Wand geht und auf der anderen wieder heraus.
 * Läuft sie an der Wand entlang, streift sie sie oder endet sie in ihr, ist das kein Durchbruch.
 */
import type { Point } from "../viewport";
import { pointInPolygon, polygonArea } from "./polygon";

/** Wand in der Draufsicht: Umriss, Stärke (0 = unbekannt) und Tür- und Fensterflächen in Höhe der Leitung */
export interface WallBody { P: Point[]; t: number; holes: Point[][] }
interface Edge { a: Point; u: Point; /** nach außen */ n: Point; len: number }

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const along = (a: Point, u: Point, k: number): Point => ({ x: a.x + u.x * k, y: a.y + u.y * k });
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function edgesOf(P: Point[]): Edge[] {
  const ccw = polygonArea(P) > 0, out: Edge[] = [];
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length], len = distance(a, b);
    if (len < 1e-6) return;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    out.push({ a, u, n: ccw ? { x: u.y, y: -u.x } : { x: -u.y, y: u.x }, len });
  });
  return out;
}

/* ---------- Durchbrüche ---------- */
/** Stück einer Leitung in einer Wand; `nIn`/`nOut` = Wandseite, durch die sie hinein- und hinausgeht (null = Leitung beginnt bzw. endet hier) */
export interface Stretch { wall: number; s0: number; s1: number; nIn: Point | null; nOut: Point | null; dIn: Point; dOut: Point; /** Lage der Mitte: Abschnitt und Anteil */ seg: number; t: number; bent: boolean }

/** unter rund 17° zur Wandfläche ist es ein Streifen, kein Bohren */
const STEEP = 0.3;
const steep = (d: Point, n: Point): boolean => Math.abs(dot(d, n)) >= STEEP;

/** alle Stücke der Leitung, die in dieser Wand liegen (über Knicke hinweg zusammengefasst) */
export function stretchesIn(P: Point[], pts: Point[], wall = 0): Stretch[] {
  const E = edgesOf(P), out: Stretch[] = [];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], v = sub(pts[i], a), len = Math.hypot(v.x, v.y);
    if (len < 1e-6) continue; // senkrechtes Stück
    const d = { x: v.x / len, y: v.y / len }, cuts: { k: number; n: Point | null }[] = [{ k: 0, n: null }, { k: len, n: null }];
    for (const e of E) {
      const den = dot(d, e.n);
      if (Math.abs(den) < 1e-9) continue;
      const k = -dot(sub(a, e.a), e.n) / den, w = dot(sub(along(a, d, k), e.a), e.u);
      if (k > -1e-6 && k < len + 1e-6 && w > -1e-6 && w < e.len + 1e-6) cuts.push({ k: Math.max(0, Math.min(len, k)), n: e.n });
    }
    cuts.sort((p, q) => p.k - q.k);
    /** Wandseite an dieser Stelle; in einer Ecke die, durch die es steiler geht */
    const side = (k: number, into: boolean): Point | null => cuts.reduce<Point | null>((m, c) => (c.n && Math.abs(c.k - k) < 1e-5 && (dot(d, c.n) < 0) === into && (!m || Math.abs(dot(d, c.n)) > Math.abs(dot(d, m))) ? c.n : m), null);
    for (let j = 1; j < cuts.length; j++) {
      const k0 = cuts[j - 1].k, k1 = cuts[j].k;
      if (k1 - k0 < 1e-5 || !pointInPolygon(along(a, d, (k0 + k1) / 2), P)) continue;
      const last = out[out.length - 1], cur: Stretch = { wall, s0: s + k0, s1: s + k1, nIn: side(k0, true), nOut: side(k1, false), dIn: d, dOut: d, seg: i - 1, t: (k0 + k1) / 2 / len, bent: false };
      if (last && cur.s0 - last.s1 < 1e-4) {
        if (cur.s1 - cur.s0 > last.s1 - last.s0) { last.seg = cur.seg; last.t = cur.t; }
        last.bent ||= Math.abs(d.x * last.dOut.y - d.y * last.dOut.x) > 1e-6;
        last.s1 = cur.s1; last.nOut = cur.nOut; last.dOut = d;
      } else out.push(cur);
    }
    s += len;
  }
  return out;
}

/** Geht dieses Stück von der einen Wandseite zur anderen durch? */
function crosses(x: Stretch, t: number): boolean {
  if (!x.nIn || !x.nOut || !steep(x.dIn, x.nIn) || !steep(x.dOut, x.nOut)) return false;
  const c = dot(x.nIn, x.nOut), L = x.s1 - x.s0;
  if (c > 0.5) return false; // kommt auf derselben Seite wieder heraus
  // der Länge nach in der Wand
  if (t > 0 && !x.bent && L > 3.6 * t) return false;
  // über Eck: nur, wenn wirklich Wand dazwischen liegt
  return c < -0.5 || (!x.bent && L >= 0.9 * t);
}

export interface Passes { /** Durchbrüche dieser Leitung */ through: Stretch[]; /** Leitung beginnt oder endet in der Wand: Durchbruch nur, wenn eine andere dort weitergeht */ half: Stretch[] }
/** `solid` = steht dort in Höhe der Leitung wirklich Wand (keine Tür, richtiges Stockwerk)? */
export function passesOf(walls: WallBody[], pts: Point[], solid: (x: Stretch) => boolean = () => true): Passes {
  const all = walls.flatMap((w, i) => stretchesIn(w.P, pts, i)).filter(solid).sort((a, b) => a.s0 - b.s0);
  const through: Stretch[] = [], half: Stretch[] = [];
  for (let i = 0; i < all.length;) {
    // aneinanderstoßende Wände (Ecke, zwei Schalen) zusammen ansehen
    const g = [all[i]];
    let end = all[i++].s1;
    while (i < all.length && all[i].s0 <= end + 1) { end = Math.max(end, all[i].s1); g.push(all[i++]); }
    const own = g.filter((x) => crosses(x, walls[x.wall].t));
    if (own.length) { own.forEach((x, k) => { if (!k || x.s0 > own[k - 1].s1 + 1) through.push(x); }); continue; }
    const tail = g.reduce((a, b) => (b.s1 > a.s1 ? b : a)), big = g.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a));
    if (g.length > 1 && crosses({ ...g[0], s1: end, nOut: tail.nOut, dOut: tail.dOut, bent: g.some((x) => x.bent) }, g.reduce((n, x) => n + walls[x.wall].t, 0))) through.push(big);
    else if (!g[0].nIn !== !tail.nOut) half.push({ ...big, s0: g[0].s0, s1: end, nIn: g[0].nIn, dIn: g[0].dIn, nOut: tail.nOut, dOut: tail.dOut });
  }
  return { through, half };
}
/** Zwei Leitungen treffen sich in der Wand: gehen sie zusammen hindurch? */
export function halvesCross(a: Stretch, b: Stretch): boolean {
  const na = a.nIn ?? a.nOut!, nb = b.nIn ?? b.nOut!;
  return dot(na, nb) < -0.5 && steep(a.nIn ? a.dIn : a.dOut, na) && steep(b.nIn ? b.dIn : b.dOut, nb);
}

/* ---------- Einrasten ---------- */
export interface WallTrack { p: Point; corner: boolean }
export interface TrackOptions {
  /** Abstand der Leitungsachse von der Wandfläche */
  clear: number;
  /** Fangbereich */
  reach: number;
  /** Punkt nach Raster, falls die Leitung entlang der Wand gleitet (sonst der Zeiger) */
  base?: Point;
  /** Winkelfang: Punkt in gerasteter Richtung vom letzten Punkt aus */
  turned?: Point;
}

const inHole = (w: WallBody, p: Point): boolean => w.holes.some((o) => pointInPolygon(p, o));
const inWall = (walls: WallBody[], p: Point): boolean => walls.some((w) => pointInPolygon(p, w.P) && !inHole(w, p));

/**
 * Punkt neben die Wand setzen, solange der Zeiger an oder in ihr ist. Von `last` aus bleibt die Leitung auf ihrer Seite.
 * null = hier rastet nichts ein, auch nicht, wenn der Zeiger klar auf der anderen Seite steht: Dann soll sie hindurch.
 */
export function trackWall(walls: WallBody[], w: Point, last: Point | null, o: TrackOptions): WallTrack | null {
  const { clear, reach } = o, near: { e: Edge; cost: number }[] = [], pull: Edge[] = [];
  let hold: { e: Edge; cost: number } | null = null;
  for (const b of walls) {
    const E = edgesOf(b.P), inside = pointInPolygon(w, b.P), t = b.t || Infinity;
    const at = E.map((e) => ({ e, d: dot(sub(w, e.a), e.n), s: dot(sub(w, e.a), e.u) }));
    // etwas über das Wandende hinaus: dort sitzt die Außenecke
    const beside = (x: { s: number; e: Edge }) => x.s >= -clear - reach && x.s <= x.e.len + clear + reach;
    for (const x of at) {
      if (beside(x) && x.d >= -Math.min(t, 500) - reach && x.d <= clear + reach) pull.push(x.e);
      // Die Leitung läuft schon an dieser Wand: Ein Schlenker in oder über die Wand zählt nicht
      if (!last || !beside(x) || x.d > clear) continue;
      const d0 = dot(sub(last, x.e.a), x.e.n), run = Math.abs(x.s - dot(sub(last, x.e.a), x.e.u));
      if (d0 >= -1e-6 && d0 <= clear + reach && d0 - x.d < 0.2 * run && x.d >= -Math.min(t, 500) - reach && (!hold || clear - x.d < hold.cost)) hold = { e: x.e, cost: clear - x.d };
    }
    if (inHole(b, w)) continue;
    if (inside) {
      // Seite, von der die Leitung kommt, sonst die nächste
      const from = last && !pointInPolygon(last, b.P) ? stretchesIn(b.P, [last, w])[0]?.nIn : null;
      const own = from ? at.filter((x) => x.e.n === from || dot(x.e.n, from) > 0.999) : at;
      const best = own.filter(beside).reduce<(typeof at)[number] | null>((m, x) => (!m || x.d > m.d ? x : m), null);
      if (best) near.push({ e: best.e, cost: 0 });
    } else for (const x of at) if (x.d >= 0 && x.d <= clear + reach && beside(x)) near.push({ e: x.e, cost: Math.abs(x.d - clear) });
  }
  const line = (e: Edge) => along(e.a, e.n, clear), onto = (e: Edge, p: Point) => along(line(e), e.u, dot(sub(p, e.a), e.u));
  const ok = (p: Point) => !inWall(walls, p);
  for (const { e } of hold ? [hold] : near.sort((a, b) => a.cost - b.cost)) {
    const L = line(e), depth = (x: Edge) => Math.max(0, clear - dot(sub(w, x.a), x.n));
    // Ecke: Hier treffen sich die Bahnen zweier Wände
    let corner: { p: Point; d: number } | null = null;
    for (const f of pull) {
      const den = e.u.x * f.u.y - e.u.y * f.u.x;
      if (Math.abs(den) < 0.3) continue;
      const M = line(f), k = ((M.x - L.x) * f.u.y - (M.y - L.y) * f.u.x) / den, p = along(L, e.u, k), d = distance(p, w);
      if (d <= reach + Math.hypot(depth(e), depth(f)) && (!corner || d < corner.d) && ok(p) && !(last && distance(p, last) < 1)) corner = { p, d };
    }
    if (corner) return { p: corner.p, corner: true };
    const s = dot(sub(w, e.a), e.u);
    if (s < -clear || s > e.len + clear) continue;
    let p = onto(e, o.base ?? w);
    if (last && o.turned && Math.abs(dot(sub(last, e.a), e.n) - clear) > 5) {
      // kommt von weiter weg: die gerastete Richtung bis an die Wand verlängern
      const v = sub(o.turned, last), den = dot(v, e.n), k = den ? (clear - dot(sub(last, e.a), e.n)) / den : -1, q = along(last, v, k);
      if (k > 0 && distance(q, onto(e, w)) <= reach + depth(e)) p = q;
    }
    if (ok(p)) return { p, corner: false };
  }
  return null;
}

/** Ganze Leitung verschieben: Versatz, mit dem ihre Stücke neben der Wand liegen, statt in ihr */
export function alignToWalls(walls: WallBody[], pts: Point[], o: { clear: number; reach: number }): Point {
  const total = { x: 0, y: 0 }, edges = walls.flatMap((w) => edgesOf(w.P).map((e) => ({ e, t: w.t || 200 })));
  let first: Edge | null = null;
  // zweimal: an der einen Wand und in der Ecke an der anderen
  for (let round = 0; round < 2; round++) {
    let best: { by: number; e: Edge } | null = null;
    for (let i = 1; i < pts.length; i++) {
      const a = { x: pts[i - 1].x + total.x, y: pts[i - 1].y + total.y }, v = sub(pts[i], pts[i - 1]), len = Math.hypot(v.x, v.y);
      if (len < 200) continue;
      for (const { e, t } of edges) {
        if (Math.abs(v.x * e.u.y - v.y * e.u.x) > 0.02 * len || (first && Math.abs(dot(e.n, first.n)) > 0.7)) continue;
        const s0 = dot(sub(a, e.a), e.u), s1 = s0 + dot(v, e.u), d = dot(sub(a, e.a), e.n), over = Math.min(e.len, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
        if (over < 100 || d < -t / 2 || d > o.clear + o.reach) continue;
        if (!best || Math.abs(o.clear - d) < Math.abs(best.by)) best = { by: o.clear - d, e };
      }
    }
    if (!best) break;
    total.x += best.e.n.x * best.by; total.y += best.e.n.y * best.by;
    first = best.e;
  }
  return total;
}
