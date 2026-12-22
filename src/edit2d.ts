/**
 * Bearbeiten der 2D-Zeichnung: Trimmen, Verlängern, Teilen, Verbinden, Versetzen sowie
 * Verschieben, Kopieren, Drehen, Spiegeln und Muster.
 * Reine Rechnung ohne Oberfläche (Einheit mm); die Werkzeuge dazu stehen in `editTools.ts`.
 */
import { arcInner, arcLength, arcOf, arcPoint, bulgeAt, circleOf, edgeDir, setCircle, setEllipse } from "./arcs";
import { cornerGeometry } from "./corners";
import { dist, distToPolyline, roundTo } from "./geometry";
import type { Item } from "./editor";
import { makeContour, newId, type Contour, type Project, type ValueStatus } from "./model";
import { slotDir } from "./slot";
import type { Point } from "./viewport";

const EPS = 1e-6;
/** Enden, die näher beieinander liegen, gelten als verbunden (mm). */
export const JOIN_TOL = 0.01;

/** Strecke oder Bogen von a nach b (k = tan(Öffnungswinkel/4), 0 = gerade). */
export interface Seg { a: Point; b: Point; k: number; status: ValueStatus }

// „+ 0“ macht aus −0 eine 0
const rp = (p: Point): Point => ({ x: roundTo(p.x) + 0, y: roundTo(p.y) + 0 });
const mod = (a: number, n: number) => ((a % n) + n) % n;
const TAU = 2 * Math.PI;

export function segsOf(c: Contour): Seg[] {
  const n = c.closed ? c.points.length : c.points.length - 1;
  return Array.from({ length: n }, (_, i) => ({ a: c.points[i], b: c.points[(i + 1) % c.points.length], k: bulgeAt(c, i), status: c.edgeStatus[i] ?? "estimated" }));
}
export const segLength = (s: Seg): number => { const g = arcOf(s.a, s.b, s.k); return g ? arcLength(g) : dist(s.a, s.b); };
const reverseSeg = (s: Seg): Seg => ({ a: s.b, b: s.a, k: -s.k, status: s.status });

/** Punkt an der Stelle t (0 = Anfang, 1 = Ende). */
export function segPoint(s: Seg, t: number): Point {
  const g = arcOf(s.a, s.b, s.k);
  return g ? arcPoint(g, t) : { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
}
export function segPoly(s: Seg): Point[] {
  const g = arcOf(s.a, s.b, s.k);
  return g ? [s.a, ...arcInner(g), s.b] : [s.a, s.b];
}
/** Teilstück von t1 bis t2. */
function subSeg(s: Seg, t1: number, t2: number): Seg {
  if (t1 === 0 && t2 === 1) return s;
  const g = arcOf(s.a, s.b, s.k);
  return { a: t1 === 0 ? s.a : segPoint(s, t1), b: t2 === 1 ? s.b : segPoint(s, t2), k: g ? Math.tan((g.sweep * (t2 - t1)) / 4) : 0,
    // eine gekürzte Linie hat eine neue Länge; ein gekürzter Bogen behält seinen Radius
    status: g ? s.status : "estimated" };
}
/** Stelle t von p auf der Trägerlinie bzw. dem Trägerkreis; Bögen liefern 0…(2π/Öffnung). */
function paramOf(s: Seg, p: Point): number {
  const g = arcOf(s.a, s.b, s.k);
  if (!g) { const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y; return ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / (dx * dx + dy * dy || 1); }
  let d = mod((Math.atan2(p.y - g.c.y, p.x - g.c.x) - g.a0) * Math.sign(g.sweep), TAU);
  if (TAU - d < 1e-7) d = 0;
  return d / Math.abs(g.sweep);
}

/** Schnittpunkte der unbegrenzten Trägerlinien/-kreise. */
export function carrierHits(s: Seg, o: Seg): Point[] {
  const g = arcOf(s.a, s.b, s.k), h = arcOf(o.a, o.b, o.k);
  if (!g && !h) {
    const d1 = { x: s.b.x - s.a.x, y: s.b.y - s.a.y }, d2 = { x: o.b.x - o.a.x, y: o.b.y - o.a.y };
    const den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) < 1e-9 * Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y)) return [];
    const t = ((o.a.x - s.a.x) * d2.y - (o.a.y - s.a.y) * d2.x) / den;
    return [{ x: s.a.x + d1.x * t, y: s.a.y + d1.y * t }];
  }
  if (g && h) {
    const d = dist(g.c, h.c);
    if (d < EPS || d > g.r + h.r + EPS || d < Math.abs(g.r - h.r) - EPS) return [];
    const x = (d * d + g.r * g.r - h.r * h.r) / (2 * d), y2 = g.r * g.r - x * x;
    const u = { x: (h.c.x - g.c.x) / d, y: (h.c.y - g.c.y) / d }, m = { x: g.c.x + u.x * x, y: g.c.y + u.y * x };
    if (y2 <= 1e-7 * g.r) return [m];
    const y = Math.sqrt(y2);
    return [{ x: m.x - u.y * y, y: m.y + u.x * y }, { x: m.x + u.y * y, y: m.y - u.x * y }];
  }
  const line = g ? o : s, arc = (g ?? h)!;
  const l = dist(line.a, line.b);
  if (l < 1e-9) return [];
  const u = { x: (line.b.x - line.a.x) / l, y: (line.b.y - line.a.y) / l };
  const t = (arc.c.x - line.a.x) * u.x + (arc.c.y - line.a.y) * u.y;
  const f = { x: line.a.x + u.x * t, y: line.a.y + u.y * t }, h2 = arc.r * arc.r - (dist(f, arc.c)) ** 2;
  if (h2 < -1e-7 * arc.r) return [];
  if (h2 <= 1e-7 * arc.r) return [f];
  const q = Math.sqrt(h2);
  return [{ x: f.x - u.x * q, y: f.y - u.y * q }, { x: f.x + u.x * q, y: f.y + u.y * q }];
}
const onSeg = (s: Seg, p: Point): boolean => {
  if (dist(p, s.a) < 1e-5 || dist(p, s.b) < 1e-5) return true;
  const t = paramOf(s, p);
  return t >= 0 && t <= 1;
};
/** Schnittpunkte, die auf beiden Stücken liegen. */
export const segHits = (s: Seg, o: Seg): Point[] => carrierHits(s, o).filter((p) => onSeg(s, p) && onSeg(o, p));

/** Fasen und Radien der Ecken als echte Kanten; die Kontur sieht danach genauso aus. */
export function bakeCorners(c: Contour): Contour {
  if (!c.corners?.some((k) => k)) return c;
  const n = c.points.length, segs: Seg[] = [];
  const g = c.points.map((_, i) => cornerGeometry(c, i));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, gi = g[i];
    if (gi) {
      let sweep = 0;
      if (gi.center) {
        const u = { x: gi.t1.x - gi.center.x, y: gi.t1.y - gi.center.y }, v = { x: gi.t2.x - gi.center.x, y: gi.t2.y - gi.center.y };
        sweep = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
      }
      segs.push({ a: rp(gi.t1), b: rp(gi.t2), k: gi.center ? Math.tan(sweep / 4) : 0, status: "confirmed" });
    }
    const a = gi ? rp(gi.t2) : c.points[i], b = g[j] ? rp(g[j]!.t1) : c.points[j];
    if (dist(a, b) > EPS) segs.push({ a, b, k: bulgeAt(c, i), status: c.edgeStatus[i] ?? "estimated" });
  }
  return fromSegs(segs, true, c);
}

/** Kontur aus aneinanderhängenden Stücken; Eigenschaften (Hilfsgeometrie, Höhe …) von `like`. */
export function fromSegs(segsIn: Seg[], closed: boolean, like: Contour | null, id = newId("c")): Contour {
  let segs = segsIn;
  // geschlossene Konturen brauchen mindestens drei Punkte: Bögen teilen
  while (closed && segs.length < 3) {
    const i = segs.reduce((m, s, j) => (segLength(s) > segLength(segs[m]) ? j : m), 0);
    segs = [...segs.slice(0, i), subSeg(segs[i], 0, 0.5), subSeg(segs[i], 0.5, 1), ...segs.slice(i + 1)];
  }
  const points = segs.map((s) => rp(s.a));
  if (!closed) points.push(rp(segs[segs.length - 1].b));
  const c = makeContour(points, closed, like?.origin ?? "user");
  c.id = id;
  c.edgeStatus = segs.map((s) => s.status);
  if (segs.some((s) => Math.abs(s.k) > 1e-9)) c.bulges = segs.map((s) => s.k);
  if (like?.construction) c.construction = true;
  if (closed && like?.thickness != null) c.thickness = like.thickness;
  if (like?.group) c.group = like.group;
  if (like?.note) c.note = like.note;
  return c;
}

/* ------------------------------------------------------------------ */
/* Grenzen für Trimmen und Verlängern                                  */
/* ------------------------------------------------------------------ */
const seg = (a: Point, b: Point, k = 0): Seg => ({ a, b, k, status: "estimated" });
function circleSegs(m: Point, r: number): Seg[] {
  const q = Math.tan(Math.PI / 8), P = [{ x: m.x + r, y: m.y }, { x: m.x, y: m.y + r }, { x: m.x - r, y: m.y }, { x: m.x, y: m.y - r }];
  return P.map((p, i) => seg(p, P[(i + 1) % 4], q));
}
/** Alle Kanten eines Elements, an denen getrimmt bzw. bis zu denen verlängert werden kann. */
export function itemSegs(it: Item): Seg[] {
  if (it.kind === "contour") return it.origin === "suggestion" ? [] : segsOf(bakeCorners(it));
  if (it.kind === "hole") return circleSegs(it.center, it.diameter / 2);
  if (it.kind === "refline") return [seg(it.a, it.b)];
  if (it.kind === "slot") {
    const d = slotDir(it), r = it.width / 2, n = { x: -d.y * r, y: d.x * r };
    const p = (m: Point, s: number) => ({ x: m.x + n.x * s, y: m.y + n.y * s });
    return [seg(p(it.start, -1), p(it.end, -1)), seg(p(it.end, -1), p(it.end, 1), 1), seg(p(it.end, 1), p(it.start, 1)), seg(p(it.start, 1), p(it.start, -1), 1)];
  }
  return [];
}
const others = (p: Project, id: string): Seg[] => [...p.shapes, ...(p.lines ?? [])].filter((x) => x.id !== id).flatMap(itemSegs);

export type EditResult<T> = { ok: true } & T | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const nearestSeg = (segs: Seg[], p: Point): { i: number; t: number } => {
  let i = 0, best = Infinity;
  segs.forEach((s, j) => { const d = distToPolyline(p, segPoly(s), false); if (d < best) { best = d; i = j; } });
  const g = arcOf(segs[i].a, segs[i].b, segs[i].k);
  let t = paramOf(segs[i], p);
  // neben dem Bogen: zum näheren Ende
  if (g && t > 1) t = t - 1 > (TAU / Math.abs(g.sweep) - 1) / 2 ? 0 : 1;
  return { i, t: Math.max(0, Math.min(1, t)) };
};

/* ------------------------------------------------------------------ */
/* Trimmen                                                             */
/* ------------------------------------------------------------------ */
/** Schneidet das angetippte Stück bis zu den nächsten Schnittpunkten heraus. */
export function trimAt(p: Project, id: string, at: Point): EditResult<{ pieces: Contour[]; removed: Point[] }> {
  const src = p.shapes.find((s) => s.id === id);
  if (!src || src.kind !== "contour") return fail("Trimmen geht bei Linien, Bögen, Kreisen und Konturen. Bohrungen, Langlöcher und Nuten bleiben immer ganz.");
  if (src.locked) return fail("Fixiert: zuerst „Fixierung lösen“.");
  const segs = segsOf(bakeCorners(src));
  const cutBy = others(p, id);
  const cuts: number[] = [];
  const n = segs.length;
  segs.forEach((s, i) => {
    const add = (q: Point) => { const t = dist(q, s.a) < 1e-5 ? 0 : dist(q, s.b) < 1e-5 ? 1 : paramOf(s, q); cuts.push(i + t); };
    for (const o of cutBy) for (const q of segHits(s, o)) add(q);
    // eigene Kanten, die sich kreuzen (nicht die gemeinsamen Ecken)
    segs.forEach((o, j) => {
      if (Math.abs(i - j) < 1) return;
      const adj = j === i + 1 || i === j + 1 || (src.closed && Math.abs(i - j) === n - 1);
      for (const q of segHits(s, o)) if (!adj || (dist(q, s.a) > 1e-5 && dist(q, s.b) > 1e-5)) add(q);
    });
  });
  const total = n;
  const wrap = (v: number) => (src.closed && Math.abs(v - total) < 1e-7 ? 0 : v);
  let list = [...new Set(cuts.map((v) => roundTo(wrap(v), 7)))].sort((a, b) => a - b);
  if (!src.closed) list = list.filter((v) => v > 1e-6 && v < total - 1e-6);
  if (!list.length) return fail("Hier kreuzt keine andere Linie. Zum Entfernen des ganzen Elements „Löschen“ verwenden.");
  const hit = nearestSeg(segs, at), s0 = hit.i + hit.t;
  const slice = (from: number, to: number): Seg[] => {
    const out: Seg[] = [];
    for (let i = Math.floor(from + 1e-9); i < to - 1e-9; i++) {
      const t1 = Math.max(0, from - i), t2 = Math.min(1, to - i);
      if (t2 - t1 > 1e-9) { const q = subSeg(segs[i % n], t1 < 1e-9 ? 0 : t1, t2 > 1 - 1e-9 ? 1 : t2); if (segLength(q) > 1e-5) out.push(q); }
    }
    return out;
  };
  const poly = (s: Seg[]) => s.flatMap((q, i) => (i ? segPoly(q).slice(1) : segPoly(q)));
  if (src.closed) {
    if (list.length < 2) return fail("Eine geschlossene Form braucht zwei Schnittpunkte, damit ein Stück herausgetrennt werden kann.");
    const next = list.find((v) => v > s0) ?? list[0] + total;
    const prev = [...list].reverse().find((v) => v <= s0) ?? list[list.length - 1] - total;
    const keep = slice(mod(next, total), mod(next, total) + total - (next - prev));
    return { ok: true, pieces: keep.length ? [fromSegs(keep, false, src, src.id)] : [], removed: poly(slice(mod(prev, total), mod(prev, total) + next - prev)) };
  }
  const prev = [...list].reverse().find((v) => v <= s0) ?? 0, next = list.find((v) => v > s0) ?? total;
  const parts = [slice(0, prev), slice(next, total)].filter((x) => x.length);
  return { ok: true, pieces: parts.map((x, i) => fromSegs(x, false, src, i ? newId("c") : src.id)), removed: poly(slice(prev, next)) };
}

/* ------------------------------------------------------------------ */
/* Verlängern                                                          */
/* ------------------------------------------------------------------ */
/** Verlängert das nähere Ende einer offenen Linie bis zur nächsten anderen Linie. */
export function extendAt(p: Project, id: string, at: Point): EditResult<{ contour: Contour; added: Point[] }> {
  const src = p.shapes.find((s) => s.id === id);
  if (!src || src.kind !== "contour" || src.closed) return fail("Verlängern geht bei offenen Linien, Bögen und Polylinien. Geschlossene Formen haben kein Ende.");
  if (src.locked) return fail("Fixiert: zuerst „Fixierung lösen“.");
  const segs = segsOf(src);
  const pos = nearestSeg(segs, at);
  // Hälfte (nach Länge), auf die getippt wurde
  const len = segs.map(segLength), before = len.slice(0, pos.i).reduce((a, b) => a + b, 0) + len[pos.i] * pos.t;
  const atStart = before < len.reduce((a, b) => a + b, 0) / 2;
  const s = atStart ? reverseSeg(segs[0]) : segs[segs.length - 1];
  const g = arcOf(s.a, s.b, s.k);
  const limit = g ? TAU / Math.abs(g.sweep) - 1e-3 : Infinity;
  let best: { t: number; q: Point } | null = null;
  const rest = atStart ? segs.slice(1) : segs.slice(0, -1);
  for (const o of [...others(p, id), ...rest]) for (const q of carrierHits(s, o)) {
    if (!onSeg(o, q)) continue;
    const t = paramOf(s, q);
    if (dist(q, s.b) > 1e-5 && t > 1 && t < limit && (!best || t < best.t)) best = { t, q };
  }
  if (!best) return fail("In dieser Richtung liegt keine Linie, bis zu der verlängert werden kann.");
  const long: Seg = { a: s.a, b: best.q, k: g ? Math.tan((g.sweep * best.t) / 4) : 0, status: g ? s.status : "estimated" };
  const out = atStart ? [reverseSeg(long), ...segs.slice(1)] : [...segs.slice(0, -1), long];
  const added = segPoly(g ? { a: s.b, b: best.q, k: Math.tan((g.sweep * (best.t - 1)) / 4), status: "estimated" } : seg(s.b, best.q));
  return { ok: true, contour: fromSegs(out, false, src, src.id), added };
}

/* ------------------------------------------------------------------ */
/* Teilen                                                              */
/* ------------------------------------------------------------------ */
/** Nächster Punkt auf dem Element (für Vorschau und genaues Teilen). */
export function nearestOn(c: Contour, at: Point): Point {
  const segs = segsOf(c), h = nearestSeg(segs, at);
  return segPoint(segs[h.i], h.t);
}
/** Teilt an der angetippten Stelle: offene Züge in zwei Elemente, geschlossene bekommen dort einen Eckpunkt. */
export function splitAt(c: Contour, at: Point): EditResult<{ pieces: Contour[]; vertex: boolean }> {
  if (c.locked) return fail("Fixiert: zuerst „Fixierung lösen“.");
  if (c.ellipse || circleOf(c)) return fail("Kreis und Ellipse haben keine Kanten zum Teilen. Mit „Trimmen“ lässt sich ein Stück heraustrennen.");
  const segs = segsOf(c), h = nearestSeg(segs, at), s = segs[h.i];
  const L = segLength(s), atA = h.t * L < 1e-4, atB = (1 - h.t) * L < 1e-4;
  if (c.closed) {
    if (atA || atB) return fail("Hier ist schon ein Eckpunkt.");
    const out = structuredClone(c), i = h.i, one = subSeg(s, 0, h.t), two = subSeg(s, h.t, 1);
    out.points.splice(i + 1, 0, rp(one.b));
    out.edgeStatus.splice(i, 1, one.status, two.status);
    if (c.bulges) { out.bulges = segs.map((q) => q.k); out.bulges.splice(i, 1, one.k, two.k); }
    if (c.corners) { out.corners = c.points.map((_, k) => c.corners![k] ?? null); out.corners.splice(i + 1, 0, null); }
    return { ok: true, pieces: [out], vertex: true };
  }
  const first = segs.slice(0, h.i), last = segs.slice(h.i + 1);
  if (atA) last.unshift(s); else if (atB) first.push(s); else { first.push(subSeg(s, 0, h.t)); last.unshift(subSeg(s, h.t, 1)); }
  if (!first.length || !last.length) return fail("Hier endet die Linie schon.");
  return { ok: true, pieces: [fromSegs(first, false, c, c.id), fromSegs(last, false, c)], vertex: false };
}

/* ------------------------------------------------------------------ */
/* Verbinden                                                           */
/* ------------------------------------------------------------------ */
const dirAt = (s: Seg, end: boolean) => edgeDir(s.a, s.b, s.k, end);
/** Zwei aufeinanderfolgende Stücke ohne Knick zu einem zusammenfassen (Gerade+Gerade, gleicher Kreis). */
function mergeSegs(x: Seg, y: Seg): Seg | null {
  const g = arcOf(x.a, x.b, x.k), h = arcOf(y.a, y.b, y.k);
  const status: ValueStatus = "estimated";
  if (!g && !h) { const u = dirAt(x, true), v = dirAt(y, false); return u.x * v.x + u.y * v.y > 1 - 1e-9 ? { a: x.a, b: y.b, k: 0, status } : null; }
  if (g && h && dist(g.c, h.c) < 1e-3 && Math.abs(g.r - h.r) < 1e-3 && g.sweep * h.sweep > 0 && Math.abs(g.sweep + h.sweep) < 1.5 * Math.PI)
    return { a: x.a, b: y.b, k: Math.tan((g.sweep + h.sweep) / 4), status: x.status === "confirmed" && y.status === "confirmed" ? "confirmed" : "estimated" };
  return null;
}
/**
 * Verbindet offene Linien zu einem Zug; treffen sich Anfang und Ende, entsteht eine geschlossene Kontur.
 * Bei genau zwei Linien (oder einer einzelnen) wird eine Lücke mit einer geraden Linie geschlossen.
 */
export function joinContours(list: Contour[]): EditResult<{ contour: Contour; bridged: number }> {
  const open = list.filter((c) => !c.closed);
  if (!open.length) return fail("Bitte offene Linien, Bögen oder Polylinien wählen. Geschlossene Formen sind schon verbunden.");
  if (list.some((c) => c.locked)) return fail("Fixiert: zuerst „Fixierung lösen“.");
  let chain = segsOf(open[0]);
  const rest = open.slice(1).map(segsOf);
  let bridged = 0;
  const attach = (tol: number): boolean => {
    const S = chain[0].a, E = chain[chain.length - 1].b;
    let best: { i: number; d: number; mode: 0 | 1 | 2 | 3 } | null = null;
    rest.forEach((r, i) => {
      const a = r[0].a, b = r[r.length - 1].b;
      [dist(E, a), dist(E, b), dist(S, b), dist(S, a)].forEach((d, mode) => { if (d <= tol && (!best || d < best.d - 1e-12)) best = { i, d, mode: mode as 0 | 1 | 2 | 3 }; });
    });
    if (!best) return false;
    const { i, d, mode } = best as { i: number; d: number; mode: 0 | 1 | 2 | 3 };
    let r = rest.splice(i, 1)[0];
    if (mode === 1 || mode === 3) r = r.map(reverseSeg).reverse();
    const [x, y] = mode < 2 ? [chain, r] : [r, chain];
    chain = linkSegs(x, y, d > JOIN_TOL);
    if (d > JOIN_TOL) bridged++;
    return true;
  };
  while (rest.length && attach(JOIN_TOL));
  if (rest.length === 1 && open.length === 2) attach(Infinity);
  if (rest.length) return fail(`${rest.length === 1 ? "Eine Linie berührt" : `${rest.length} Linien berühren`} die anderen nicht. Zuerst verlängern oder trimmen, bis sich die Enden treffen – oder immer nur zwei Linien wählen, dann wird die Lücke gerade geschlossen.`);
  let closed = false;
  const S = chain[0].a, E = chain[chain.length - 1].b;
  if (chain.length > 1 || Math.abs(chain[0].k) > 0) {
    if (dist(S, E) <= JOIN_TOL && chain.length > 1) closed = true;
    else if (open.length === 1 && chain.length > 1) { chain.push(seg(E, S)); bridged++; closed = true; }
  }
  if (open.length === 1 && !closed) return fail("Bitte mindestens zwei Linien wählen, die verbunden werden sollen.");
  if (closed) {
    chain[chain.length - 1] = { ...chain[chain.length - 1], b: chain[0].a };
    const m = chain.length > 3 ? mergeSegs(chain[chain.length - 1], chain[0]) : null;
    if (m) chain = [m, ...chain.slice(1, -1)];
  }
  return { ok: true, contour: fromSegs(chain, closed, open[0], open[0].id), bridged };
}
function linkSegs(x: Seg[], y: Seg[], bridge: boolean): Seg[] {
  const l = x[x.length - 1], f = y[0];
  if (bridge) return [...x, seg(l.b, f.a), ...y];
  const f2 = { ...f, a: l.b }, m = mergeSegs(l, f2);
  return m ? [...x.slice(0, -1), m, ...y.slice(1)] : [...x, f2, ...y.slice(1)];
}

/* ------------------------------------------------------------------ */
/* Versetzen (parallele Kontur)                                        */
/* ------------------------------------------------------------------ */
/** Auf welcher Seite der Laufrichtung liegt p? +1 = links, −1 = rechts. */
export function sideOf(c: Contour, p: Point): 1 | -1 {
  const segs = segsOf(bakeCorners(c)), h = nearestSeg(segs, p), q = segPoint(segs[h.i], h.t);
  const mitte = h.t > 1e-6 && h.t < 1 - 1e-6;
  const cross = (d: Point) => d.x * (p.y - q.y) - d.y * (p.x - q.x);
  const dirOn = (s: Seg, t: number) => { const g = arcOf(s.a, s.b, s.k); return g ? edgeDir(s.a, q, Math.tan((g.sweep * Math.max(t, 1e-9)) / 4), true) : dirAt(s, false); };
  if (mitte) return cross(dirOn(segs[h.i], h.t)) >= 0 ? 1 : -1;
  // an einer Ecke: Summe der beiden Laufrichtungen entscheidet
  const n = segs.length, i = h.t >= 0.5 ? h.i : h.i - 1;
  const u = i >= 0 || c.closed ? dirAt(segs[mod(i, n)], true) : dirAt(segs[0], false);
  const v = i + 1 < n || c.closed ? dirAt(segs[mod(i + 1, n)], false) : u;
  return cross({ x: u.x + v.x, y: u.y + v.y }) >= 0 ? 1 : -1;
}

/** Parallele zur Kontur im Abstand `d` (positiv) auf der Seite `side`. */
export function offsetContour(c: Contour, d: number, side: 1 | -1): EditResult<{ contour: Contour }> {
  if (!(d > 0)) return fail("Der Abstand muss größer als 0 sein.");
  const s = d * side;
  const k = circleOf(c);
  if (k) {
    const ccw = (c.bulges![0] ?? 0) > 0, r = k.r + (ccw ? -s : s);
    if (r <= EPS) return fail(TOO_BIG);
    const out = structuredClone(c); out.id = newId("c"); setCircle(out, k.c, r); delete out.locked; delete out.group;
    return { ok: true, contour: out };
  }
  type P = { src: Seg; off: Seg };
  const shift = (q: Seg): Seg | null => {
    const u = dirAt(q, false), v = dirAt(q, true), g = arcOf(q.a, q.b, q.k);
    if (g && g.r - s * Math.sign(g.sweep) <= 1e-6) return null;
    return { a: { x: q.a.x - u.y * s, y: q.a.y + u.x * s }, b: { x: q.b.x - v.y * s, y: q.b.y + v.x * s }, k: q.k, status: q.status };
  };
  const src = segsOf(bakeCorners(c));
  let list = src.map((q): P | null => { const off = shift(q); return off && { src: q, off }; }).filter((q): q is P => !!q);
  if (!list.length) return fail(TOO_BIG);
  // Stücke, die beim Versetzen verschwinden (z. B. kleine Radien innen), fallen weg; danach neu verschneiden
  for (let round = 0; round < src.length + 1; round++) {
    const n = list.length;
    if (c.closed && n < 2) return fail(TOO_BIG);
    const joints: (Point | Seg)[] = [];
    for (let i = 0; i < (c.closed ? n : n - 1); i++) {
      const x = list[i], y = list[(i + 1) % n];
      if (dist(x.off.b, y.off.a) < 1e-6) { joints.push(x.off.b); continue; }
      const mid = { x: (x.off.b.x + y.off.a.x) / 2, y: (x.off.b.y + y.off.a.y) / 2 };
      const hits = carrierHits(x.off, y.off).sort((p, q) => dist(p, mid) - dist(q, mid));
      if (hits.length) joints.push(hits[0]);
      // Bogen und Linie treffen sich nach dem Versetzen nicht mehr: runder Übergang um die alte Ecke
      else if (dist(x.src.b, y.src.a) < 1e-4) joints.push({ a: x.off.b, b: y.off.a, k: arcAround(x.src.b, x.off.b, y.off.a), status: "estimated" });
      else return fail(TOO_BIG);
    }
    const cut: Seg[] = list.map((q, i) => {
      const from = c.closed || i > 0 ? joints[mod(i - 1, joints.length)] : null, to = c.closed || i < n - 1 ? joints[i] : null;
      const a = !from ? q.off.a : "k" in from ? from.b : from, b = !to ? q.off.b : "k" in to ? to.a : to;
      return trimmed(q.off, a, b);
    });
    const bad = cut.findIndex((q, i) => flipped(list[i].off, q));
    if (bad < 0) {
      const all: Seg[] = [];
      cut.forEach((q, i) => { if (segLength(q) > 1e-6) all.push(q); const j = joints[i]; if (j && "k" in j) all.push(j); });
      if (all.length < (c.closed ? 2 : 1)) return fail(TOO_BIG);
      const out = fromSegs(all, c.closed, { ...c, group: undefined, note: undefined });
      if (c.closed && selfCrossing(all)) return fail(TOO_BIG);
      return { ok: true, contour: out };
    }
    list = list.filter((_, i) => i !== bad);
    if (!list.length) return fail(TOO_BIG);
  }
  return fail(TOO_BIG);
}
const TOO_BIG = "Der Abstand ist zu groß: Auf dieser Seite bleibt von der Form nichts übrig.";
function arcAround(m: Point, a: Point, b: Point): number {
  const u = { x: a.x - m.x, y: a.y - m.y }, v = { x: b.x - m.x, y: b.y - m.y };
  return Math.tan(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y) / 4);
}
/** Stück q auf seinem Träger mit neuen Enden a und b. */
function trimmed(q: Seg, a: Point, b: Point): Seg {
  const g = arcOf(q.a, q.b, q.k);
  if (!g) return { a, b, k: 0, status: q.status };
  const s = Math.sign(g.sweep), ang = (p: Point) => Math.atan2(p.y - g.c.y, p.x - g.c.x);
  // Änderung der Enden als kleinster Winkel, damit ein kurzer Bogen nicht zum fast vollen Kreis wird
  const near = (w: number) => { const m = mod(w + Math.PI, TAU) - Math.PI; return m; };
  const da = near(ang(a) - g.a0) * s, db = near(ang(b) - (g.a0 + g.sweep)) * s;
  const sweep = Math.abs(g.sweep) - da + db;
  return { a, b, k: Math.tan((Math.max(-6.2, Math.min(6.2, sweep)) * s) / 4), status: q.status };
}
function flipped(q: Seg, r: Seg): boolean {
  if (Math.abs(q.k) > 1e-9) return q.k * r.k <= 0;
  return (q.b.x - q.a.x) * (r.b.x - r.a.x) + (q.b.y - q.a.y) * (r.b.y - r.a.y) <= 0;
}
function selfCrossing(segs: Seg[]): boolean {
  const n = segs.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segHits(segs[i], segs[j]).length) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Verschieben, Drehen, Spiegeln, Muster                               */
/* ------------------------------------------------------------------ */
export type Move =
  | { type: "move"; dx: number; dy: number }
  | { type: "rotate"; center: Point; deg: number }
  | { type: "mirror"; a: Point; b: Point };

function mapper(m: Move): (p: Point) => Point {
  if (m.type === "move") return (p) => rp({ x: p.x + m.dx, y: p.y + m.dy });
  if (m.type === "rotate") {
    const w = (m.deg * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w);
    return (p) => rp({ x: m.center.x + (p.x - m.center.x) * c - (p.y - m.center.y) * s, y: m.center.y + (p.x - m.center.x) * s + (p.y - m.center.y) * c });
  }
  const d = { x: m.b.x - m.a.x, y: m.b.y - m.a.y }, l2 = d.x * d.x + d.y * d.y || 1;
  return (p) => { const t = ((p.x - m.a.x) * d.x + (p.y - m.a.y) * d.y) / l2; return rp({ x: 2 * (m.a.x + d.x * t) - p.x, y: 2 * (m.a.y + d.y * t) - p.y }); };
}

/** Kann das Element so bewegt werden? Offene Nuten und Absätze hängen an der Außenkontur, Schnitte bleiben waagrecht/senkrecht. */
export function canTransform(it: Item, m: Move): boolean {
  if (it.kind === "notch" || it.kind === "step") return false;
  if (it.kind === "refline" && it.type === "section") return m.type === "move";
  return true;
}

/** Bewegt das Element (verändert es direkt). Formmaße bleiben bestätigt, die Lage gilt als neu gezeichnet. */
export function transformItem(it: Item, m: Move): void {
  if (!canTransform(it, m)) return;
  const f = mapper(m);
  if (it.kind === "contour") {
    const k = circleOf(it);
    const turned = m.type === "rotate" ? m.deg : 0;
    delete it.positionStatus;
    if (k) { setCircle(it, f(k.c), k.r); return; }
    if (it.ellipse) {
      const axis = m.type === "mirror" ? (Math.atan2(m.b.y - m.a.y, m.b.x - m.a.x) * 180) / Math.PI : 0;
      const rot = mod(m.type === "mirror" ? 2 * axis - it.ellipse.rot : it.ellipse.rot + turned, 180);
      setEllipse(it, { ...it.ellipse, center: f(it.ellipse.center), rot: roundTo(rot) });
      return;
    }
    it.points = it.points.map(f);
    if (m.type === "mirror" && it.bulges) it.bulges = it.bulges.map((b) => -b);
  } else if (it.kind === "stroke") it.points = it.points.map(f);
  else if (it.kind === "refline") {
    if (it.type === "section" && m.type === "move") {
      const horiz = Math.abs(it.b.y - it.a.y) < 1e-9;
      const g = mapper({ type: "move", dx: horiz ? 0 : m.dx, dy: horiz ? m.dy : 0 });
      it.a = g(it.a); it.b = g(it.b);
    } else { it.a = f(it.a); it.b = f(it.b); }
  } else if (it.kind === "hole") { it.center = f(it.center); it.positionStatus = "estimated"; }
  else if (it.kind === "slot") { it.start = f(it.start); it.end = f(it.end); it.positionStatus = "estimated"; }
}

/** Kopien der Elemente für jede Bewegung; Gruppen bleiben je Kopie zusammen (neue Gruppe). */
export function copies(items: Item[], moves: Move[]): Item[] {
  const out: Item[] = [];
  for (const m of moves) {
    const groups = new Map<string, string>();
    for (const it of items) {
      if (!canTransform(it, m)) continue;
      const q = structuredClone(it);
      q.id = newId(it.kind === "stroke" ? "s" : it.kind === "refline" ? "l" : it.kind.charAt(0));
      delete q.locked;
      if (q.group) { if (!groups.has(q.group)) groups.set(q.group, newId("g")); q.group = groups.get(q.group); }
      transformItem(q, m);
      out.push(q);
    }
  }
  return out;
}
/** Elemente ins Projekt legen (jede Art an ihren Platz). */
export function addItems(p: Project, items: Item[]): void {
  for (const it of items) {
    if (it.kind === "stroke") p.sketch.push(it);
    else if (it.kind === "refline") (p.lines ??= []).push(it);
    else p.shapes.push(it);
  }
}

/** Reihe: Bewegungen aller Kopien (ohne das Original). */
export function linearMoves(nx: number, dx: number, ny: number, dy: number): Move[] {
  const out: Move[] = [];
  for (let j = 0; j < Math.max(1, ny); j++) for (let i = 0; i < Math.max(1, nx); i++) if (i || j) out.push({ type: "move", dx: roundTo(i * dx), dy: roundTo(j * dy) });
  return out;
}
/** Kreismuster: `count` Stück insgesamt über `deg` Grad (360 = voller Kreis, sonst liegen erstes und letztes auf den Enden). */
export function circularMoves(center: Point, count: number, deg: number): Move[] {
  const step = Math.abs(Math.abs(deg) - 360) < 1e-9 ? deg / count : deg / Math.max(1, count - 1);
  return Array.from({ length: Math.max(0, count - 1) }, (_, i) => ({ type: "rotate" as const, center, deg: step * (i + 1) }));
}
/** Muster ohne Mitdrehen: jede Kopie behält ihre Ausrichtung, nur ihre Mitte wandert auf dem Kreis. */
export function keepOrientation(moves: Move[], ref: Point): Move[] {
  return moves.map((m) => { if (m.type !== "rotate") return m; const q = mapper(m)(ref); return { type: "move", dx: roundTo(q.x - ref.x), dy: roundTo(q.y - ref.y) }; });
}
