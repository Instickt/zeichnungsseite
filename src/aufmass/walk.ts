/**
 * Mit bekannten Wänden messen (Standort im Grundriss): Die Wände stehen schon im Plan, das Handy steht an einem bekannten Punkt.
 * Dann sagt der Blick allein, welche Wand gemeint ist, wie hoch der Punkt liegt, um welche Ecken die Leitung bis dahin
 * läuft und was hinter der Wand kommt. Reine Rechnung in mm, ohne Kamera und ohne Anzeige.
 */
import polygonClipping, { type Polygon } from "polygon-clipping";
import { UP, add, dist, dot, flat, mul, sub, turn, unit, v3, yawOf, type Frame, type Ray, type V3 } from "./geo";
import { vague } from "./locate";
import type { Surface } from "./survey";

export interface P2 { x: number; y: number }
/** Tür oder Fenster: Grundfläche quer durch die Wand, Höhen über dem Fußboden der Wand schon eingerechnet */
export interface Gap { rect: P2[]; z0: number; z1: number; door: boolean; /** Mitte und die vier Ecken an den Wandflächen */ mid: P2; jambs: { p: P2; n: P2 }[] }
export interface SiteWall { outline: P2[]; z0: number; /** Oberkante, null = Höhe nicht eingetragen */ z1: number | null; /** nur Anschauung aus einem früheren Aufmaß: Dicke gilt nicht */ rough?: boolean }
/** im Plan vorbereitetes Gerät */
export interface SiteMark { id: string; label: string; p: P2; z: number | null; /** Höhe der Ebene, auf der es liegt */ level: number }
/** Stockwerk: Fußboden, auf dem Wände stehen; `top` = Oberkante dieser Wände */
export interface Storey { floor: number; name: string; top: number | null }
/** Ebene des Plans als Höhe, auf der eine Leitung laufen soll */
export interface SiteLevel { z: number; name: string; color: string }
export interface Site { storeys: Storey[]; levels: SiteLevel[]; walls: SiteWall[]; gaps: Gap[]; floor: number; marks: SiteMark[]; /** schon geplante Leitungen, nur zum Ansehen */ lines: { pts: V3[]; color: string }[] }

/** So nah am Strich einer Ebene rastet die Höhe ein (mm) */
const LEVEL_SNAP = 90;
/** Nur was auf einem Stockwerk steht. Ein Bauteil gehört dazu, wenn es bis in Brusthöhe des Stockwerks reicht. */
export function onStorey(site: Site, floor: number): Site {
  if (site.storeys.length < 2) return site;
  const next = site.storeys.find((x) => x.floor > floor + 1)?.floor ?? Infinity;
  return { ...site, floor,
    walls: site.walls.filter((w) => w.z0 < floor + 1000 && (w.z1 === null ? Math.abs(w.z0 - floor) < 1000 : w.z1 > floor + 1000)),
    gaps: site.gaps.filter((g) => g.z1 > floor + 100 && g.z0 < Math.min(next, floor + 2500)),
    marks: site.marks.filter((m) => m.level > floor - 1 && m.level < next - 1),
    lines: site.lines.filter((l) => l.pts.some((p) => p.z > floor - 50 && p.z < next)) };
}
/** Stockwerk zu einer Höhe: das oberste, das nicht darüber liegt */
export const storeyAt = (site: Site, z: number): Storey | null => site.storeys.filter((x) => x.floor <= z + 1).at(-1) ?? site.storeys[0] ?? null;

/** So weit vor der Wand liegt die Leitung (mm); kleiner als die kürzeste Strecke, damit nie ein Stummel entsteht */
export const OFF = 15;
/** so weit um den Standort werden Wände beachtet, und höchstens so viele (sehr große Pläne) */
const REACH = 60_000, MOST = 700;
const SNAP = Math.tan((7 * Math.PI) / 180);

interface Edge { a: V3; b: V3; u: V3; len: number; /** zeigt von der Wand weg */ n: V3; ring: number; i: number; z0: number; z1: number | null; rough: boolean }
export interface Corner { p: V3; /** Türkante statt Raumecke */ door: boolean; far: number }
export interface Hit { p: V3; surf: Surface; ring: number; /** Höhe ist auf dieser Ebene eingerastet */ level?: SiteLevel }
export interface Face { a: V3; b: V3; n: V3; top: number | null; /** Türen und Fenster darin: Abstand vom Anfang der Kante und Höhen */ open: { x0: number; x1: number; z0: number; z1: number }[] }
export interface Route { legs: { to: V3; surf: Surface }[]; len: number; /** läuft quer durch eine Öffnung */ over?: "Tür" | "Fenster"; /** Oberkante der Öffnung */ above?: number }
export type Blocked = "raum" | "weg";

const inside = (P: P2[], x: number, y: number): boolean => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].y > y !== P[j].y > y && x < ((P[j].x - P[i].x) * (y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c; return c; };
const area2 = (P: P2[]): number => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0);
const gapTo = (P: P2[], c: P2): number => { let d = Infinity; P.forEach((a, i) => { const b = P[(i + 1) % P.length], x = b.x - a.x, y = b.y - a.y, l = x * x + y * y, t = l ? Math.max(0, Math.min(1, ((c.x - a.x) * x + (c.y - a.y) * y) / l)) : 0; d = Math.min(d, Math.hypot(a.x + x * t - c.x, a.y + y * t - c.y)); }); return d; };

/** Wände, die im Plan nur aneinanderstoßen, etwas überlappen lassen (mm): Sonst bleiben durch Rundung Ritzen und der Raum gilt als offen */
const LAP = 4;
function lap(P: P2[]): P2[] {
  if (P.length !== 4) return P;
  const d = (a: P2, b: P2) => Math.hypot(b.x - a.x, b.y - a.y), k = d(P[0], P[1]) >= d(P[1], P[2]) ? 0 : 1, out = [...P];
  for (const [i, j] of [[k, k + 1], [(k + 3) % 4, k + 2]]) { const a = P[i], b = P[j % 4], l = d(a, b) || 1, x = ((b.x - a.x) / l) * LAP, y = ((b.y - a.y) / l) * LAP; out[i] = { x: a.x - x, y: a.y - y }; out[j % 4] = { x: b.x + x, y: b.y + y }; }
  return out;
}
/** Umriss ohne doppelte Punkte und ohne Punkte, die auf einer Geraden liegen */
function clean(R: P2[]): P2[] {
  let P = R.filter((p, i) => { const q = R[(i + 1) % R.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 2; });
  for (let again = true; again && P.length > 3;) { again = false; P = P.filter((p, i, A) => { if (again) return true; const a = A[(i + A.length - 1) % A.length], b = A[(i + 1) % A.length], l = Math.hypot(b.x - a.x, b.y - a.y), h = l ? Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l : 0; if (h < LAP + 1) { again = true; return false; } return true; }); }
  return P;
}

export class Walk {
  readonly edges: Edge[] = [];
  private rings: P2[][] = [];
  private holes = new Set<number>();
  private gaps: Gap[];
  /** Raumhöhe über dem Fußboden, wenn man drinnen steht und die Wände eine Höhe haben */
  readonly top: number | null;
  /** Umriss, vor dem man steht (-1 = kein geschlossener Raum) */
  readonly here: number;
  constructor(readonly site: Site, readonly at: P2) {
    const near = site.walls.map((w) => ({ w, d: gapTo(w.outline, at) })).filter((x) => x.d < REACH).sort((a, b) => a.d - b.d).slice(0, MOST).map((x) => x.w);
    this.gaps = site.gaps.filter((g) => Math.hypot(g.mid.x - at.x, g.mid.y - at.y) < REACH + 5000);
    const poly = (w: SiteWall): Polygon => { const P = lap(w.outline); return [[...P, P[0]].map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10] as [number, number])]; };
    let rings: P2[][];
    try { rings = near.length ? polygonClipping.union(poly(near[0]), ...near.slice(1).map(poly)).flatMap((p) => p.map((r, k) => { const P = r.slice(0, -1).map(([x, y]) => ({ x, y })); return (area2(P) > 0) === (k === 0) ? P : P.reverse(); })) : []; }
    catch { rings = near.map((w) => (area2(w.outline) > 0 ? w.outline : [...w.outline].reverse())); }
    for (const R of rings) {
      const P = clean(R); if (P.length < 3) continue;
      const ring = this.rings.push(P) - 1; if (area2(P) < 0) this.holes.add(ring);
      P.forEach((p, i) => {
        // die Wand liegt links von der Kante
        const q = P[(i + 1) % P.length], len = Math.hypot(q.x - p.x, q.y - p.y), u = v3((q.x - p.x) / len, (q.y - p.y) / len, 0), n = v3(u.y, -u.x, 0);
        const m = { x: (p.x + q.x) / 2 - n.x * 10, y: (p.y + q.y) / 2 - n.y * 10 }, w = near.find((x) => inside(x.outline, m.x, m.y));
        this.edges.push({ a: v3(p.x, p.y, 0), b: v3(q.x, q.y, 0), u, len, n, ring, i, z0: w?.z0 ?? site.floor, z1: w?.z1 ?? null, rough: !!w?.rough });
      });
    }
    this.here = this.roomAt(at);
    const tops = this.edges.filter((e) => e.ring === this.here && e.z1 !== null).map((e) => e.z1!);
    this.top = this.indoors && tops.length ? Math.max(...tops) : null;
  }
  /** gibt es im Plan überhaupt einen geschlossenen Raum? */
  get closed(): boolean { return this.holes.size > 0; }
  get indoors(): boolean { return this.here >= 0; }
  /** Raum um den Punkt, -1 = draußen oder nicht rundum geschlossen */
  roomAt(p: P2): number { let best = -1, a = Infinity; for (const r of this.holes) if (inside(this.rings[r], p.x, p.y)) { const s = Math.abs(area2(this.rings[r])); if (s < a) { a = s; best = r; } } return best; }
  /** steckt der Punkt in einer Wand? */
  solid(p: P2): boolean { return this.site.walls.some((w) => inside(w.outline, p.x, p.y)) && !this.gaps.some((g) => g.door && inside(g.rect, p.x, p.y)); }
  private gapAt(p: V3, n: V3): Gap | undefined { return this.gaps.find((g) => p.z > g.z0 - 1 && p.z < g.z1 && inside(g.rect, p.x - n.x * 20, p.y - n.y * 20)); }

  /** Ebenen des Plans, die in diesem Raum als Höhe in Frage kommen */
  get levels(): SiteLevel[] { const { floor, storeys } = this.site, top = this.top ?? (storeys.find((x) => x.floor > floor + 1)?.floor ?? floor + 3500); return this.site.levels.filter((l) => l.z > floor + 150 && l.z <= top); }
  /** wie `hit`, an der Wand rastet die Höhe auf den Ebenen des Plans ein */
  aim(ray: Ray): Hit | null {
    const x = this.hit(ray); if (x?.surf.kind !== "wand") return x;
    const l = this.levels.filter((q) => Math.abs(q.z - x.p.z) < LEVEL_SNAP).sort((a, b) => Math.abs(a.z - x.p.z) - Math.abs(b.z - x.p.z))[0];
    return l ? { ...x, p: { ...x.p, z: l.z }, level: l } : x;
  }
  /** Worauf zeigt die Kamera? Durch offene Türen geht der Blick hindurch. */
  hit(ray: Ray, max = 30_000): Hit | null {
    let best: Hit | null = null, t0 = max;
    const { floor } = this.site;
    if (ray.d.z < -1e-3) { const t = (floor - ray.o.z) / ray.d.z; if (t > 0 && t < t0) { t0 = t; best = { p: { ...add(ray.o, ray.d, t), z: floor }, surf: { kind: "boden", n: UP }, ring: -1 }; } }
    if (this.top !== null && ray.d.z > 1e-3) { const t = (this.top - ray.o.z) / ray.d.z; if (t > 0 && t < t0) { t0 = t; best = { p: { ...add(ray.o, ray.d, t), z: this.top }, surf: { kind: "decke", n: v3(0, 0, -1) }, ring: -1 }; } }
    for (const e of this.edges) {
      const k = dot(ray.d, e.n); if (k > -0.02) continue;
      const t = dot(sub(e.a, v3(ray.o.x, ray.o.y, 0)), e.n) / k; if (t <= 0 || t >= t0) continue;
      const p = add(ray.o, ray.d, t), x = (p.x - e.a.x) * e.u.x + (p.y - e.a.y) * e.u.y; if (x < -1 || x > e.len + 1) continue;
      if (this.gapAt(p, e.n)?.door) continue;
      t0 = t; best = { p: add(p, e.n, OFF), surf: { kind: "wand", n: e.n }, ring: e.ring };
    }
    return best;
  }
  /** freie Sicht am Boden entlang; Türen sind offen, Fenster nicht */
  clear(a: P2, b: P2, short = 0): boolean {
    const l = Math.hypot(b.x - a.x, b.y - a.y); if (l <= short) return true;
    const dx = (b.x - a.x) / l, dy = (b.y - a.y) / l, L = l - short;
    for (const e of this.edges) {
      const k = dx * e.n.x + dy * e.n.y; if (Math.abs(k) < 1e-6) continue;
      const t = ((e.a.x - a.x) * e.n.x + (e.a.y - a.y) * e.n.y) / k; if (t <= 1 || t >= L) continue;
      const x = a.x + dx * t, y = a.y + dy * t, s = (x - e.a.x) * e.u.x + (y - e.a.y) * e.u.y; if (s < 0 || s > e.len) continue;
      if (!this.gaps.some((g) => g.door && inside(g.rect, x - e.n.x * 20, y - e.n.y * 20))) return false;
    }
    return true;
  }
  /** Ecken am Boden, die man vom Standort aus sieht: Raumecken und Türkanten */
  corners(from: P2 = this.at): Corner[] {
    // In einer Halle oder ganz nah an der Ecke lieber eine ungünstige Ecke als gar keine
    const near = this.cornersIn(from, 600, 9000, 100), far = near.length > 1 ? near : this.cornersIn(from, 250, REACH, 100); return far.length > 1 ? far : this.cornersIn(from, 250, REACH, 0);
  }
  /** `edge` = kleinere Absätze zählen nicht als Ecke: In schiefen Plänen sind das oft nur Zacken */
  private cornersIn(from: P2, min: number, max: number, edge: number): Corner[] {
    const all: Corner[] = [], z = this.site.floor;
    const see = (p: P2, door: boolean) => { const far = Math.hypot(p.x - from.x, p.y - from.y); if (far > min && far < max && !all.some((c) => Math.hypot(c.p.x - p.x, c.p.y - p.y) < 40) && this.clear(from, p, 40)) all.push({ p: v3(p.x, p.y, z), door, far }); };
    this.edges.forEach((e, i) => { const last = this.edges[i - 1]?.ring === e.ring ? this.edges[i - 1] : this.edges.filter((x) => x.ring === e.ring).at(-1)!; if (e.len < edge || last.len < edge) return; if (!this.gaps.some((g) => g.door && inside(g.rect, e.a.x, e.a.y))) see(e.a, false); });
    for (const g of this.gaps) if (g.door) for (const j of g.jambs) if ((from.x - j.p.x) * j.n.x + (from.y - j.p.y) * j.n.y > 0) see(j.p, true);
    return all.sort((a, b) => a.far - b.far).slice(0, 40);
  }
  /** zwei gut unterscheidbare Ecken in handlicher Entfernung, möglichst weit auseinander; beste Paare zuerst */
  pairs(from: P2 = this.at): [Corner, Corner][] {
    const C = this.corners(from), out: { q: number; pair: [Corner, Corner] }[] = [];
    const fit = (c: Corner) => (c.far < 1200 ? 0.6 : c.far < 4500 ? 1 : 4500 / c.far) * (c.door ? 0.85 : 1) * (C.some((o) => o !== c && dist(o.p, c.p) < 350) ? 0.6 : 1);
    C.forEach((a, i) => C.slice(i + 1).forEach((b) => {
      const w = Math.abs(((yawOf(sub(a.p, v3(from.x, from.y, 0))) - yawOf(sub(b.p, v3(from.x, from.y, 0))) + 540) % 360) - 180), q = fit(a) * fit(b) * Math.sin((Math.min(w, 90) * Math.PI) / 180) * (w > 150 ? 0.7 : 1);
      if (w > 20) out.push({ q, pair: [a, b] });
    }));
    return out.sort((a, b) => b.q - a.q).map((x) => x.pair);
  }
  /** noch eine Ecke dazu: die, mit der der Platz am genauesten wird, auch wenn der angetippte Standort etwas danebenliegt */
  another(have: Corner[], from: P2 = this.at): Corner | null {
    const yaw = (c: Corner) => yawOf(sub(c.p, v3(from.x, from.y, 0))), apart = (c: Corner) => Math.min(...have.map((o) => Math.abs(((yaw(c) - yaw(o) + 540) % 360) - 180)));
    const round = [[0, 0], [500, 0], [-500, 0], [0, 500], [0, -500]].map(([x, y]) => ({ x: from.x + x, y: from.y + y }));
    return this.corners(from).filter((c) => apart(c) > 20).map((c) => ({ c, q: round.reduce((s, p) => s + vague([...have, c].map((o) => o.p), p), 0) * (c.door ? 1.15 : 1) * (c.far < 1000 ? 1.4 : 1) })).sort((a, b) => a.q - b.q)[0]?.c ?? null;
  }
  /** Türen in Sichtweite: Dort geht es zu Fuß weiter */
  doors(from: P2 = this.at): V3[] { return this.gaps.filter((g) => g.door && this.clear(from, g.mid, 60)).map((g) => v3(g.mid.x, g.mid.y, Math.min(g.z1, this.site.floor + 2100))); }
  /** Kanten, die man vom Standort aus sieht, für die Linien im Kamerabild */
  seen(from: P2 = this.at): Face[] {
    const c = v3(from.x, from.y, 0), out: Face[] = [];
    for (const e of this.edges) {
      if (dot(sub(c, e.a), e.n) <= 0) continue;
      const at = (t: number) => add(add(e.a, e.u, e.len * t), e.n, 5);
      if ([0.02, 0.25, 0.5, 0.75, 0.98].some((t) => { const q = at(t); return dist(q, c) < 12_000 && this.clear(from, q, 20); })) out.push({ a: { ...e.a, z: this.site.floor }, b: { ...e.b, z: this.site.floor }, n: e.n, top: e.z1, open: this.openIn(e) });
    }
    return out;
  }

  private openIn(e: Edge): Face["open"] {
    return this.gaps.flatMap((g) => {
      const x = g.jambs.filter((j) => dot(v3(j.n.x, j.n.y, 0), e.n) > 0.9 && Math.abs(dot(sub(v3(j.p.x, j.p.y, 0), e.a), e.n)) < 60).map((j) => dot(sub(v3(j.p.x, j.p.y, 0), e.a), e.u));
      if (x.length < 2) return []; const x0 = Math.max(0, Math.min(...x)), x1 = Math.min(e.len, Math.max(...x)); return x1 - x0 > 50 ? [{ x0, x1, z0: g.z0, z1: g.z1 }] : [];
    });
  }
  /** Wandkante, an der der Punkt liegt */
  private edgeOf(p: V3, n: V3): Edge | null {
    let best: Edge | null = null, bd = 120;
    for (const e of this.edges) { if (dot(e.n, n) < 0.95) continue; const d = Math.abs(dot(sub(p, e.a), v3(e.n.x, e.n.y, 0))), x = dot(sub(p, e.a), e.u), o = Math.max(0, -x, x - e.len); if (d + o < bd) { bd = d + o; best = e; } }
    return best;
  }
  ringOf(p: V3, surf: Surface): number { return surf.kind === "wand" ? this.edgeOf(p, surf.n)?.ring ?? -1 : -1; }
  /** Ecke zwischen Kante i und i+1, um OFF vor beide Wände gerückt */
  private bend(ring: number, i: number): V3 {
    const E = this.edges.filter((e) => e.ring === ring), a = E[i], b = E[(i + 1) % E.length], k = OFF / Math.max(0.2, 1 + dot(a.n, b.n));
    return add(add(b.a, a.n, k), b.n, k);
  }
  /** Weg der Leitung von `from` bis zur Stelle, auf die man zeigt: an den Wänden entlang, waagrecht und senkrecht */
  route(from: V3, surf: Surface, hit: Hit): Route | Blocked {
    const legs: Route["legs"] = [], W = (n: V3): Surface => ({ kind: "wand", n });
    let cur = from; const go = (to: V3, s: Surface) => { if (dist(cur, to) >= 20) { legs.push({ to, surf: s }); cur = to; } };
    const done = (): Route => {
      const r: Route = { legs, len: 0 }; let a = from;
      for (const l of legs) {
        const L = dist(a, l.to); r.len += L;
        if (l.surf.kind === "wand" && !r.over) for (let s = 0; s <= L; s += 100) { const g = this.gapAt(add(a, unit(sub(l.to, a)), s), l.surf.n); if (g) { r.over = g.door ? "Tür" : "Fenster"; r.above = g.z1; break; } }
        a = l.to;
      }
      return r;
    };
    const to = hit.p, kind = hit.surf.kind;
    if (surf.kind === "wand" && kind === "wand") {
      const A = this.edgeOf(from, surf.n), B = this.edgeOf(to, hit.surf.n); if (!B) return "weg";
      // Wand nicht im Plan (z. B. hinter einem Loch mit offener Wanddicke): gerade hinüber
      if (!A) { go(to, W(B.n)); return done(); }
      if (A.ring !== B.ring) return "raum";
      const E = this.edges.filter((e) => e.ring === A.ring), n = E.length, corners: { p: V3; n: V3 }[] = [];
      if (A !== B) {
        // kürzere Richtung um den Raum
        const walk = (s: 1 | -1) => { const out: { p: V3; n: V3 }[] = []; let i = A.i, L = 0, q = from; while (i !== B.i) { const c = this.bend(A.ring, s > 0 ? i : (i + n - 1) % n); L += Math.hypot(c.x - q.x, c.y - q.y); out.push({ p: c, n: E[i].n }); q = c; i = (i + s + n) % n; } return { out, L: L + Math.hypot(to.x - q.x, to.y - q.y) }; };
        const f = walk(1), b = walk(-1); corners.push(...(f.L <= b.L ? f : b).out);
      }
      const last = corners.at(-1)?.p ?? from; let flatL = 0, q = from; for (const c of corners) { flatL += Math.hypot(c.p.x - q.x, c.p.y - q.y); q = c.p; } flatL += Math.hypot(to.x - last.x, to.y - last.y);
      const dz = Math.abs(to.z - from.z), up = !corners.length && (flatL < 40 || flatL < SNAP * dz), level = !up && (dz < 40 || (!hit.level && dz < SNAP * flatL)), z = level ? from.z : to.z;
      if (up) { go({ ...from, z }, W(A.n)); return done(); }
      // hinüber geht es immer oben: erst hoch, wenn das Ziel höher liegt, sonst erst am Ende hinunter
      const first = z > from.z; if (first) go({ ...from, z }, W(A.n));
      const h = first ? z : from.z;
      for (const c of corners) go({ ...c.p, z: h }, W(c.n));
      go({ ...to, z: h }, W(B.n)); go({ ...to, z }, W(B.n)); return done();
    }
    if (surf.kind === "wand") {
      const A = this.edgeOf(from, surf.n), z = to.z; go({ ...from, z }, W(A?.n ?? surf.n));
      if (!this.clear(cur, to)) return "raum";
      go(this.straight(cur, to, surf.n), hit.surf); return done();
    }
    if (kind === "wand") {
      const foot = { ...to, z: from.z }; if (!this.clear(from, foot, OFF + 5)) return "raum";
      go(foot, surf); go(to, W(hit.surf.n)); return done();
    }
    if (kind !== surf.kind) return "weg";
    if (!this.clear(from, to)) return "raum";
    go(this.straight(from, { ...to, z: from.z }, this.edges.length ? this.edges.reduce((a, e) => (dist(e.a, from) < dist(a.a, from) ? e : a)).n : null), surf); return done();
  }
  /** an Boden und Decke rechtwinklig zur Wand einrasten */
  private straight(a: V3, b: V3, n: V3 | null): V3 { const d = sub(b, a), f = n && flat(n); if (f) for (const k of [f, turn(f, 90)]) { const s = dot(d, k), o = dot(d, turn(k, 90)); if (Math.abs(o) < SNAP * Math.abs(s)) return add(a, k, s); } return b; }

  /** Stelle direkt auf der Wandfläche (ohne den Abstand der Leitung) */
  onFace(p: V3, n: V3): V3 { const e = this.edgeOf(p, n); return e ? add(p, e.n, -dot(sub(p, { ...e.a, z: p.z }), e.n)) : p; }
  /** Was ist hinter der Wand? Dicke laut Plan (null = unklar) und ein Platz auf der anderen Seite, von dem aus man das Loch sieht */
  behind(p: V3, n: V3): { thickness: number | null; stand: P2; indoors: boolean } {
    const e = this.edgeOf(p, n), o = this.onFace(p, n), d = mul(e?.n ?? n, -1); let t = Infinity;
    for (const x of this.edges) { const k = dot(d, x.n); if (k < 0.05) continue; const q = dot(sub(x.a, { ...o, z: 0 }), x.n) / k; if (q < 5 || q > t) continue; const c = add(o, d, q), s = (c.x - x.a.x) * x.u.x + (c.y - x.a.y) * x.u.y; if (s >= -1 && s <= x.len + 1) t = q; }
    const real = Number.isFinite(t) && t < 1000 ? t : null, far = add(o, d, (real ?? 200) + 5);
    let go = 2000; while (go > 500 && !this.clear(far, add(far, d, go + 200))) go -= 100;
    const stand = add(far, d, go);
    return { thickness: real === null || e?.rough ? null : Math.round(real), stand: { x: stand.x, y: stand.y }, indoors: this.roomAt(stand) >= 0 };
  }
}

/** Zwei angezielte Ecken (vom Handy aus gemessen, Ursprung unter dem Handy) und ihre Lage im Plan → wo steht das Handy, wohin schaut es? */
export function alignTwo(a: V3, b: V3, A: V3, B: V3): { frame: Frame; /** echt : gemessen */ stretch: number } {
  const yaw = yawOf(sub(B, A)) - yawOf(sub(b, a)), m = turn(mul(add(a, b), 0.5), yaw), M = mul(add(A, B), 0.5);
  return { frame: { yaw, t: v3(M.x - m.x, M.y - m.y, A.z) }, stretch: dist(A, B) / Math.max(1, dist(a, b)) };
}
/** Eine Ecke reicht, wenn die Richtung schon bekannt ist (`yaw`) oder der Standort genau stimmt (`at`) */
export function alignOne(a: V3, A: V3, known: { yaw: number } | { at: P2 }): Frame {
  const yaw = "yaw" in known ? known.yaw : yawOf(sub(A, v3(known.at.x, known.at.y, A.z))) - yawOf(a), q = turn(a, yaw);
  return { yaw, t: v3(A.x - q.x, A.y - q.y, A.z) };
}
