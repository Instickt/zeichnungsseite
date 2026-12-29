/**
 * Dachschräge an einer Wand: Kniestock (Höhe an der Wand), Neigung und Raumhöhe, ab der die Decke wieder gerade ist.
 * Reine Geometrie (mm), gleich gerechnet für Plan, Seitenansicht, 3D und die Frage „Passt die Leitung darunter?“.
 */
import type { Point } from "../viewport";
import { depthThrough, outlineOf, pointInPolygon } from "./building";
import { levelOfElement } from "./levels";
import type { PlanPage, Roof, Wall } from "./model";
import { cutAt, dropOf, lengthOf, runOf, type SmartWay } from "./smartBuild";

/** Abstand der Leitungsmitte zum Dach: so liegt sie, bzw. so nah darf sie höchstens heran (mm, quer zum Dach) */
export const ROOF_GAP = 80, ROOF_MIN = 40;
export interface Slope {
  wall: Wall; level: string;
  /** Innenkante der Wand; von hier steigt das Dach in Richtung `n` */
  a: Point; b: Point; u: Point; n: Point; length: number; thick: number;
  /** Höhen im Gebäude (mm), Steigung je mm, Länge der Schräge in der Draufsicht */
  knee: number; tan: number; run: number;
}
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y, sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const move = (p: Point, d: Point, s: number): Point => ({ x: p.x + d.x * s, y: p.y + d.y * s });

export const canRoof = (w: Wall): boolean => w.shape === "rect" && w.points.length === 4;
/** Lange Kante auf der gewählten Seite und die Richtung in den Raum */
function edgeOf(w: Wall, side: 1 | -1): { a: Point; b: Point; u: Point; n: Point; length: number; thick: number } | null {
  const P = w.points, l = (i: number): number => Math.hypot(P[(i + 1) % 4].x - P[i].x, P[(i + 1) % 4].y - P[i].y), k = (l(0) >= l(1) ? 0 : 1) + (side === 1 ? 0 : 2), a = P[k], b = P[(k + 1) % 4], length = l(k);
  if (length < 1) return null;
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }, o = P[(k + 2) % 4], d = sub(o, b), n0 = { x: -u.y, y: u.x }, n = dot(n0, d) > 0 ? { x: u.y, y: -u.x } : n0;
  return { a, b, u, n, length, thick: Math.abs(dot(d, n)) };
}
const wallsAt = (page: PlanPage, w: Wall): Wall[] => { const lv = levelOfElement(page, w).id; return page.elements.filter((x): x is Wall => x.type === "wall" && x.id !== w.id && levelOfElement(page, x).id === lv); };
/** Seite, auf der die übrigen Wände stehen: dort ist der Raum */
export function insideOf(page: PlanPage, w: Wall): 1 | -1 {
  const e = edgeOf(w, 1), P = wallsAt(page, w).flatMap(outlineOf);
  if (!e || !P.length) return 1;
  const c = { x: (Math.min(...P.map((q) => q.x)) + Math.max(...P.map((q) => q.x))) / 2, y: (Math.min(...P.map((q) => q.y)) + Math.max(...P.map((q) => q.y))) / 2 };
  return dot(sub(c, e.a), e.n) >= -e.thick / 2 ? 1 : -1;
}
function rawOf(page: PlanPage, w: Wall): Slope | null {
  const r = w.roof, e = r && canRoof(w) ? edgeOf(w, r.side) : null;
  if (!r || !e) return null;
  let { a, b, length } = e;
  const lv = levelOfElement(page, w), others = wallsAt(page, w);
  // endet die Wand an einer Querwand, reicht das Dach bis über deren Außenkante
  const past = (p: Point, d: Point): number => { const q = move(move(p, e.n, -e.thick / 2), d, 20); const x = others.find((o) => pointInPolygon(q, outlineOf(o))); return x ? Math.min(1000, depthThrough(outlineOf(x), q, d) + 20) : 0; };
  const pa = past(a, { x: -e.u.x, y: -e.u.y }), pb = past(b, e.u);
  a = move(a, e.u, -pa); b = move(b, e.u, pb); length += pa + pb;
  // weiter als das Haus reicht das Dach nicht
  let reach = Infinity;
  const far = others.flatMap((o) => { const P = outlineOf(o), s = P.map((q) => dot(sub(q, a), e.u)); return Math.max(...s) > 100 && Math.min(...s) < length - 100 ? [Math.max(...P.map((q) => dot(sub(q, a), e.n)))] : []; });
  if (far.length && Math.max(...far) > 200) reach = Math.max(...far);
  const tan = Math.tan((r.angle * Math.PI) / 180), rise = Math.max(0, r.top - r.knee);
  return { wall: w, level: lv.id, a, b, u: e.u, n: e.n, length, thick: e.thick, knee: lv.height + r.knee, tan, run: Math.min(rise / tan, reach) };
}
/** Alle Dachschrägen des Blatts; zwei gegenüberliegende enden am First */
export function slopesOf(page: PlanPage): Slope[] {
  const S = page.elements.flatMap((e) => (e.type === "wall" && e.roof ? rawOf(page, e) ?? [] : []));
  const runs = S.map((s) => {
    let run = s.run;
    for (const t of S) {
      if (t === s || t.level !== s.level || dot(s.n, t.n) > -0.99) continue;
      const D = dot(sub(t.a, s.a), s.n), c = [t.a, t.b].map((q) => dot(sub(q, s.a), s.u));
      if (D <= 0 || Math.max(...c) < 100 || Math.min(...c) > s.length - 100) continue;
      const x = (t.knee - s.knee + D * t.tan) / (s.tan + t.tan);
      if (x > 0) run = Math.min(run, x);
    }
    return run;
  });
  return S.map((s, i) => ({ ...s, run: runs[i] }));
}
/** Unterkante des Dachs an dieser Stelle (Höhe im Gebäude); null = hier ist keine Schräge */
export function roofAt(S: Slope[], p: Point): number | null {
  let z: number | null = null;
  for (const s of S) {
    const d = sub(p, s.a), x = dot(d, s.n), y = dot(d, s.u);
    if (y < -1 || y > s.length + 1 || x < -s.thick || x > s.run + 1) continue;
    const v = s.knee + x * s.tan; if (z === null || v < z) z = v;
  }
  return z;
}
export const roofTop = (s: Slope): number => s.knee + s.run * s.tan;

export interface Bit { a: Point; b: Point; z0: number; z1: number }
/** Stößt eines der Stücke ans Dach? */
export function hitsRoof(S: Slope[], bits: Bit[]): boolean {
  if (!S.length) return false;
  return bits.some((t) => {
    const l = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), n = Math.max(1, Math.ceil(l / 50));
    for (let i = 0; i <= n; i++) {
      const f = i / n, p = { x: t.a.x + (t.b.x - t.a.x) * f, y: t.a.y + (t.b.y - t.a.y) * f }, r = roofAt(S, p), z = l < 1 ? Math.max(t.z0, t.z1) : t.z0 + (t.z1 - t.z0) * f;
      if (r !== null && z + ROOF_MIN > r) return true;
    }
    return false;
  });
}
/** Ein Weg als Stücke mit Höhen (im Gebäude); leer, solange Höhen fehlen */
export function bitsOf(w: SmartWay, out: number | null, floor: number): Bit[] {
  const line = (P: Point[], z: number): Bit[] => P.slice(1).map((b, i) => ({ a: P[i], b, z0: z + floor, z1: z + floor }));
  if (w.height === null) return [];
  if (w.joins || w.jump === null || out === null || Math.abs(out - w.height) < 1) return line(w.points, w.height);
  const c = cutAt(w.points, w.jump), D = dropOf(w, out);
  return [...line(c.a, w.height), ...D.map((d) => ({ a: d.points[0], b: d.points[1], z0: d.z0 + floor, z1: d.z1 + floor })), ...line(w.run ? cutAt(c.b, w.run).b : c.b, out)];
}
/** Dach entlang einer Strecke, für die Seitenansicht: `x` ab dem Punkt `at` (mm Weglänge), Höhe über `z` */
export function profile(S: Slope[], P: Point[], at: number, z: number): { x: number; z: number }[][] {
  const all = lengthOf(P), res: { x: number; z: number }[][] = []; let cur: { x: number; z: number }[] | null = null;
  for (let s = 0; S.length && s <= all; s += 40) { const r = roofAt(S, cutAt(P, s).at); if (r === null) { cur = null; continue; } if (!cur) res.push(cur = []); cur.push({ x: s - at, z: r - z }); }
  return res.filter((q) => q.length > 1);
}
/** Neigung des Dachs in Laufrichtung `u` (Grad); null, wenn es dort nicht in die passende Richtung geht */
export function angleAlong(S: Slope[], p: Point, u: Point, up: boolean): number | null {
  for (const s of S) {
    const d = sub(p, s.a), x = dot(d, s.n), y = dot(d, s.u), k = dot(u, s.n) * s.tan * (up ? 1 : -1);
    if (k > 0.05 && y > -1 && y < s.length + 1 && x > -s.thick - 200 && x < s.run + 1000) return (Math.atan(k) * 180) / Math.PI;
  }
  return null;
}
/** Schräge, die genau unter dem Dach entlangläuft: Stelle des Höhensprungs, Länge und Winkel. null = geht auf diesem Weg nicht */
export function underRoof(S: Slope[], w: SmartWay, out: number | null, floor: number): { jump: number; run: number; angle: number } | null {
  if (!S.length || w.joins || w.height === null || out === null || Math.abs(out - w.height) < 50) return null;
  const up = out > w.height, low = Math.min(out, w.height) + floor, high = Math.max(out, w.height) + floor, all = lengthOf(w.points);
  let s0 = 0;
  for (let i = 1; i < w.points.length; i++) {
    const p = w.points[i - 1], q = w.points[i], l = Math.hypot(q.x - p.x, q.y - p.y), from = s0; s0 += l;
    if (l < 100) continue;
    const u = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    for (const s of S) {
      const c = dot(u, s.n), k = Math.abs(c) * s.tan;
      if (k < 0.05 || c > 0 !== up) continue;
      const y = [p, q].map((v) => dot(sub(v, s.a), s.u)); if (Math.max(...y) < 0 || Math.min(...y) > s.length) continue;
      // senkrechter Abstand, damit quer zum Dach ROOF_GAP frei bleibt
      const gap = ROOF_GAP * Math.hypot(1, s.tan), x0 = dot(sub(p, s.a), s.n), x1 = dot(sub(q, s.a), s.n), angle = (Math.atan(k) * 180) / Math.PI, run = runOf(high - low, angle);
      if (high + gap > roofTop(s) + 1) continue;
      const x = Math.max((low + gap - s.knee) / s.tan, Math.min(x0, x1), 0), at = from + (x - x0) / c, jump = Math.max(from, up ? at : at - run);
      if (jump + run > s0 + 1) continue;
      const res = { jump: Math.min(jump, Math.max(0, all - run)), run, angle };
      if (!hitsRoof(S, bitsOf({ ...w, jump: res.jump, run }, out, floor))) return res;
    }
  }
  return null;
}
/** Gegenüberliegende Außenwand (für das Satteldach) */
export function oppositeOf(page: PlanPage, w: Wall, side: 1 | -1): { wall: Wall; side: 1 | -1 } | null {
  const e = edgeOf(w, side); let best: { wall: Wall; side: 1 | -1 } | null = null, far = 500;
  if (e) for (const o of wallsAt(page, w)) if (canRoof(o)) for (const k of [1, -1] as const) {
    const f = edgeOf(o, k); if (!f || dot(f.n, e.n) > -0.99) continue;
    const s = [f.a, f.b].map((q) => dot(sub(q, e.a), e.u)), D = dot(sub(f.a, e.a), e.n);
    if (Math.min(Math.max(...s), e.length) - Math.max(Math.min(...s), 0) > e.length * 0.6 && D > far) { far = D; best = { wall: o, side: k }; }
  }
  return best;
}
/** Umriss der Schräge in der Draufsicht (ab der Innenkante) */
export const stripOf = (s: Slope): Point[] => [s.a, s.b, move(s.b, s.n, s.run), move(s.a, s.n, s.run)];
/** Schrägen, die diese Wand oben begrenzen: solche, unter denen sie der Länge nach ganz steht */
export function overWall(S: Slope[], w: Wall, level: string): Slope[] {
  const P = outlineOf(w);
  return S.filter((s) => s.level === level && (s.wall.id === w.id || P.every((q) => { const y = dot(sub(q, s.a), s.u); return y > -400 && y < s.length + 400; })) && P.some((q) => { const x = dot(sub(q, s.a), s.n); return x > -s.thick - 1 && x < s.run; }));
}
export const roofText = (r: Roof): string => `Dachschräge ${r.angle.toLocaleString("de-DE", { maximumFractionDigits: 1 })}°`;
