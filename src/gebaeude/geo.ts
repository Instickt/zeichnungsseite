/**
 * Geometrie der Gebäudeplanung ohne Bildschirm: Wandflächen, Räume, Dach und Treppen.
 * Alle Wände eines Geschosses werden zu einer Fläche vereinigt. Deren Löcher sind die Räume, deren Ränder die sichtbaren Wandflächen.
 */
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import type { Point } from "../viewport";
import { pointInPolygon, polygonArea } from "../plan/polygon";
import { clearHeight, elevation, storeyOf, wallLen, type House, type Item, type Opening, type Roof, type RoofPart, type RoomInfo, type Storey, type Wall } from "./model";

export const rad = (d: number): number => (d * Math.PI) / 180;
export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const turn = (p: Point, deg: number): Point => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
const r2 = (v: number): number => Math.round(v * 100) / 100;

/* ---------- Wände ---------- */
export interface Axis { u: Point; /** links der Zeichenrichtung */ n: Point; len: number }
export function axis(w: Wall): Axis { const len = wallLen(w) || 1, u = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }; return { u, n: { x: -u.y, y: u.x }, len }; }
export const onWall = (w: Wall, s: number, off = 0): Point => { const { u, n } = axis(w); return { x: w.a.x + u.x * s + n.x * off, y: w.a.y + u.y * s + n.y * off }; };
export function toWall(w: Wall, p: Point): { s: number; off: number } { const { u, n } = axis(w), dx = p.x - w.a.x, dy = p.y - w.a.y; return { s: dx * u.x + dy * u.y, off: dx * n.x + dy * n.y }; }
export const wallQuad = (w: Wall, s0 = 0, s1 = wallLen(w), t = w.t): Point[] => [onWall(w, s0, -t / 2), onWall(w, s1, -t / 2), onWall(w, s1, t / 2), onWall(w, s0, t / 2)];
/** Öffnung auf der Achse, innerhalb der Wand gehalten */
export function openingSpans(w: Wall, o: Opening): { a: number; b: number } { const L = wallLen(w), a = Math.max(1, o.s - o.w / 2), b = Math.min(L - 1, o.s + o.w / 2); return { a: Math.min(a, b), b: Math.max(a, b) }; }
export const openingQuad = (w: Wall, o: Opening, extra = 0): Point[] => wallQuad(w, o.s - o.w / 2, o.s + o.w / 2, w.t + extra * 2);
/** nächster Punkt auf der Achse */
export function nearestOnWall(w: Wall, p: Point): { s: number; dist: number } { const { s } = toWall(w, p), k = Math.max(0, Math.min(wallLen(w), s)); return { s: k, dist: dist(onWall(w, k), p) }; }

const ring = (P: Point[]): Ring => { const r = P.map((p): [number, number] => [r2(p.x), r2(p.y)]); r.push(r[0]); return r; };
/** Ecken schließen: Wo zwei Wände außen auseinanderklaffen, kommt das fehlende Stück bis zur Gehrung dazu */
function corners(walls: Wall[]): Polygon[] {
  const nodes = new Map<string, { p: Point; arms: { a: number; u: Point; t: number }[] }>();
  for (const w of walls) { const { u } = axis(w); for (const [p, d] of [[w.a, u], [w.b, { x: -u.x, y: -u.y }]] as const) { const k = `${Math.round(p.x / 2)}|${Math.round(p.y / 2)}`, n = nodes.get(k) ?? { p, arms: [] }; if (w.type === "trenner") continue; n.arms.push({ a: Math.atan2(d.y, d.x), u: d, t: w.t }); nodes.set(k, n); } }
  const out: Polygon[] = [];
  for (const { p, arms } of nodes.values()) {
    if (arms.length < 2) continue;
    arms.sort((x, y) => x.a - y.a);
    arms.forEach((A, i) => {
      const B = arms[(i + 1) % arms.length], gap = (B.a - A.a + Math.PI * 4) % (Math.PI * 2);
      if (gap <= Math.PI + 1e-3 || arms.length < 2) return;
      // linke Seite von A und rechte Seite von B
      const L = { x: p.x - (A.u.y * A.t) / 2, y: p.y + (A.u.x * A.t) / 2 }, R = { x: p.x + (B.u.y * B.t) / 2, y: p.y - (B.u.x * B.t) / 2 };
      const den = A.u.x * B.u.y - A.u.y * B.u.x;
      let X: Point | null = null;
      if (Math.abs(den) > 1e-6) { const k = ((R.x - L.x) * B.u.y - (R.y - L.y) * B.u.x) / den; X = { x: L.x + A.u.x * k, y: L.y + A.u.y * k }; if (dist(X, p) > Math.max(A.t, B.t) * 2.5) X = null; }
      const P = X ? [p, L, X, R] : [p, L, R];
      if (Math.abs(polygonArea(P)) > 1) out.push([ring(P)]);
    });
  }
  return out;
}
function unite(polys: Polygon[]): MultiPolygon {
  if (!polys.length) return [];
  try { return polygonClipping.union(polys[0], ...polys.slice(1)); } catch {
    // seltene Rundungsfälle der Bibliothek: auf ganze Millimeter gerundet klappt es
    const q = polys.map((p) => p.map((r) => r.map(([x, y]): [number, number] => [Math.round(x), Math.round(y)])));
    try { return polygonClipping.union(q[0], ...q.slice(1)); } catch { return q; }
  }
}
export function subtract(P: Point[], cut: Point[][]): Point[][][] {
  if (!cut.length) return [[P]];
  try { return polygonClipping.difference([ring(P)], ...cut.map((c): Polygon => [ring(c)])).map((g) => g.map(open)); } catch { return [[P]]; }
}
export function common(a: Point[], b: Point[]): number {
  try { return polygonClipping.intersection([ring(a)], [ring(b)]).reduce((s, g) => s + g.reduce((q, r, i) => q + (i ? -1 : 1) * Math.abs(polygonArea(open(r))), 0), 0); } catch { return 0; }
}
/** Ring ohne doppelte und ohne (fast) auf der Geraden liegende Punkte */
function open(r: Ring): Point[] {
  let P = r.slice(0, -1).map(([x, y]) => ({ x, y }));
  for (let again = true; again && P.length > 3; ) { const Q: Point[] = []; P.forEach((p, i) => { const a = Q.at(-1) ?? P.at(-1)!, b = P[(i + 1) % P.length], l = dist(a, b); if (dist(a, p) < 0.3 || (l > 1 && Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l < 0.2 && (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y) > 0 && dist(a, p) < l)) return; Q.push(p); }); again = Q.length < P.length && Q.length >= 3; if (Q.length >= 3) P = Q; }
  return P;
}
const ccw = (P: Point[]): Point[] => (polygonArea(P) < 0 ? [...P].reverse() : P);

/** sichtbares Stück einer Wandfläche; das Mauerwerk liegt links der Richtung p0 → p1 */
export interface Face { wall: Wall; /** 1 = linke Seite, -1 = rechte Seite, 0 = Stirnseite */ side: 1 | -1 | 0; p0: Point; p1: Point; /** Raum davor, null = außen */ room: Room | null }
export interface Room { key: string; info: RoomInfo | null; name: string; pts: Point[]; holes: Point[][]; /** Fläche innen in m² */ area: number; perimeter: number; center: Point }
export interface Level { storey: Storey; walls: Wall[]; /** Mauerwerk als Flächen mit Löchern */ solid: Point[][][]; outline: Point[][]; rooms: Room[]; faces: Face[]; /** je Wandhöhe ein eigener Körper: Neben einer niedrigen Wand bleibt die hohe sichtbar */ skins: { h?: number; solid: Point[][][]; faces: Face[] }[] }

/** gut lesbare Stelle im Raum: der Punkt mit dem größten Abstand zur Wand (grobes Raster, dann verfeinert) */
export function labelPoint(P: Point[], holes: Point[][] = []): Point {
  const X = P.map((p) => p.x), Y = P.map((p) => p.y); let x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), best: Point = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, bd = -Infinity;
  const mid = best;
  const depth = (q: Point) => { if (!pointInPolygon(q, P) || holes.some((h) => pointInPolygon(q, h))) return -1; let d = Infinity; for (const R of [P, ...holes]) for (let i = 0; i < R.length; i++) d = Math.min(d, segDist(q, R[i], R[(i + 1) % R.length])); return d; };
  for (let round = 0; round < 3; round++) {
    const n = 12, sx = (x1 - x0) / n, sy = (y1 - y0) / n;
    for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) { const q = { x: x0 + sx * i, y: y0 + sy * k }, d = depth(q) - dist(q, mid) * 1e-3; if (d > bd + 1e-6) { bd = d; best = q; } }
    x0 = best.x - sx; x1 = best.x + sx; y0 = best.y - sy; y1 = best.y + sy;
  }
  return best;
}
export function segDist(p: Point, a: Point, b: Point): number { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); }

const cache = new Map<string, { key: string; level: Level }>();
/** Räume und Wandflächen eines Geschosses; solange sich nichts ändert, kommt das fertige Ergebnis zurück */
export function level(h: House, id: string): Level {
  const storey = storeyOf(h, id), walls = h.walls.filter((w) => w.storey === storey.id), infos = h.rooms.filter((r) => r.storey === storey.id);
  const key = JSON.stringify([walls, infos, storey]), hit = cache.get(storey.id);
  if (hit?.key === key) return hit.level;
  const lv = compute(storey, walls, infos);
  if (cache.size > 80) cache.clear();
  cache.set(storey.id, { key, level: lv });
  return lv;
}

function compute(storey: Storey, walls: Wall[], infos: RoomInfo[]): Level {
  const real = walls.filter((w) => w.type !== "trenner"), quads = (l: Wall[]) => [...l.map((w): Polygon => [ring(wallQuad(w, 0, wallLen(w), w.type === "trenner" ? 2 : w.t))]), ...corners(l)];
  const U = unite(quads(real)), R = real.length === walls.length ? U : unite(quads(walls));
  const rooms: Room[] = [];
  const outers = R.map((g) => open(g[0]));
  for (const g of R) for (const hole of g.slice(1)) {
    const pts = ccw(open(hole)), holes = outers.filter((o) => o !== outers[R.indexOf(g)] && pointInPolygon(o[0], pts));
    const area = (Math.abs(polygonArea(pts)) - holes.reduce((s, o) => s + Math.abs(polygonArea(o)), 0)) / 1e6;
    if (area < 0.05) continue;
    let perimeter = 0; for (let i = 0; i < pts.length; i++) perimeter += dist(pts[i], pts[(i + 1) % pts.length]);
    rooms.push({ key: "", info: null, name: "", pts, holes, area, perimeter, center: labelPoint(pts, holes) });
  }
  // kleine Räume zuerst: ein Punkt gehört zum innersten Raum
  const taken = new Set<RoomInfo>();
  for (const r of [...rooms].sort((a, b) => a.area - b.area)) { const i = infos.find((q) => !taken.has(q) && inRoom(r, q.at)); if (i) { taken.add(i); r.info = i; } }
  rooms.sort((a, b) => b.center.y - a.center.y || a.center.x - b.center.x);
  let k = 1;
  for (const r of rooms) { r.key = r.info?.id ?? `raum-${Math.round(r.center.x)}-${Math.round(r.center.y)}`; r.name = r.info?.name || `Raum ${k++}`; }

  const facesOf = (solid: Point[][][], real: Wall[]): Face[] => {
  const faces: Face[] = [];
  const sides = real.flatMap((w) => { const x = axis(w); return ([1, -1] as const).map((side) => ({ w, side, u: x.u, len: x.len, o: onWall(w, 0, (side * w.t) / 2) })); });
  for (const g of solid) g.forEach((P0, gi) => {
    // außen gegen, innen mit dem Uhrzeigersinn: Mauerwerk immer links
    const P = (polygonArea(P0) > 0) === (gi === 0) ? P0 : [...P0].reverse();
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], L = dist(a, b);
      if (L < 0.5) return;
      const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, parts: { a: number; b: number; w: Wall; side: 1 | -1 }[] = [];
      for (const s of sides) {
        if (Math.abs(u.x * s.u.y - u.y * s.u.x) > 2e-3 || Math.abs((s.o.x - a.x) * u.y - (s.o.y - a.y) * u.x) > 1) continue;
        // Außenseite passt: Mauerwerk liegt links, also bei Seite „links“ gegen die Zeichenrichtung
        if ((s.side === 1) === u.x * s.u.x + u.y * s.u.y > 0) continue;
        const t0 = (s.o.x - a.x) * u.x + (s.o.y - a.y) * u.y, t1 = t0 + (u.x * s.u.x + u.y * s.u.y) * s.len, lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(L, Math.max(t0, t1));
        if (hi - lo > 1) parts.push({ a: lo, b: hi, w: s.w, side: s.side });
      }
      parts.sort((p, q) => p.a - q.a);
      const cuts: { a: number; b: number; w: Wall; side: 1 | -1 | 0 }[] = [];
      for (const p of parts) { const last = cuts.at(-1); if (last && p.b <= last.b + 1) continue; cuts.push({ ...p, a: last ? Math.max(p.a, last.b) : p.a }); }
      if (cuts.length) { cuts[0].a = 0; cuts.at(-1)!.b = L; for (let j = 1; j < cuts.length; j++) cuts[j - 1].b = cuts[j].a; }
      else { const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; let best: Wall | null = null, bd = Infinity; for (const w of real) { const d = Math.min(dist(m, w.a), dist(m, w.b)) + nearestOnWall(w, m).dist; if (d < bd) { bd = d; best = w; } } if (best) cuts.push({ a: 0, b: L, w: best, side: 0 }); }
      const at = (t: number): Point => ({ x: a.x + u.x * t, y: a.y + u.y * t });
      for (const c of cuts) {
        // an Raumtrennern wechselt der Raum mitten auf der Wand
        const stops = [c.a, c.b]; if (real.length !== walls.length) for (const r of rooms) for (const q of r.pts) { const t = (q.x - a.x) * u.x + (q.y - a.y) * u.y; if (t > c.a + 5 && t < c.b - 5 && Math.abs((q.x - a.x) * u.y - (q.y - a.y) * u.x) < 1) stops.push(t); }
        stops.sort((p, q) => p - q);
        for (let j = stops.length - 2; j > 0; j--) if (stops[j + 1] - stops[j] < 12) stops.splice(stops.length - 2 === j ? j : j + 1, 1);
        for (let j = 1; j < stops.length; j++) { if (stops[j] - stops[j - 1] < 0.5) continue; const m = at((stops[j] + stops[j - 1]) / 2), q = { x: m.x + u.y * 25, y: m.y - u.x * 25 }; faces.push({ wall: c.w, side: c.side, p0: at(stops[j - 1]), p1: at(stops[j]), room: rooms.find((r) => inRoom(r, q)) ?? null }); }
      }
    });
  });
  return faces;
  };
  const solid = U.map((g) => g.map(open)), faces = facesOf(solid, real), hs = [...new Set(real.map((w) => w.h))];
  const skins = hs.length < 2 ? [{ h: hs[0], solid, faces }] : hs.map((h) => { const l = real.filter((w) => w.h === h), q = unite(quads(l)).map((g) => g.map(open)); return { h, solid: q, faces: facesOf(q, l) }; });
  return { storey, walls, solid, outline: U.map((g) => ccw(open(g[0]))), rooms, faces, skins };
}
export const inRoom = (r: Room, p: Point): boolean => pointInPolygon(p, r.pts) && !r.holes.some((h) => pointInPolygon(p, h));
export const roomAt = (h: House, storey: string, p: Point): Room | null => level(h, storey).rooms.find((r) => inRoom(r, p)) ?? null;
/** hat die Wand eine Seite nach draußen? */
export function outerWalls(lv: Level): Set<string> { return new Set(lv.faces.filter((f) => f.side && !f.room).map((f) => f.wall.id)); }

/* ---------- Dach ---------- */
/** Dachfläche als Ebene in Dachkoordinaten: z = z0 + gx·x + gy·y; `e` = Richtung der Traufe, `up` = bergauf (Draufsicht) */
export interface RoofFace { gx: number; gy: number; z0: number; e: Point; up: Point; pitch: number; pts: Point[] }
export interface RoofEdge { kind: "first" | "grat" | "traufe" | "ortgang" | "knick"; len: number; a: Point; b: Point }
export const roofLocal = (r: Roof, p: Point): Point => turn({ x: p.x - r.x, y: p.y - r.y }, -r.rot);
export const roofWorld = (r: Roof, p: Point): Point => { const q = turn(p, r.rot); return { x: q.x + r.x, y: q.y + r.y }; };

function clipHalf(P: Point[], f: (p: Point) => number): Point[] {
  const out: Point[] = [];
  P.forEach((a, i) => { const b = P[(i + 1) % P.length], fa = f(a), fb = f(b); if (fa <= 0) out.push(a); if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); } });
  return out;
}
/** Dachflächen: Jedes dieser Dächer ist überall die niedrigste seiner Ebenen */
export function roofFaces(r: Roof): RoofFace[] {
  const W = r.w / 2, D = r.d / 2, g = Math.tan(rad(r.pitch)), S: Omit<RoofFace, "pts">[] = [];
  /** Ebene, die an der Kante mit Abstand c in Richtung `up` ansteigt */
  const plane = (up: Point, c: number, pitch: number, z = 0) => { const k = Math.tan(rad(pitch)); S.push({ gx: up.x * k, gy: up.y * k, z0: z + c * k, up, e: { x: up.y, y: -up.x }, pitch }); };
  const N = { x: 0, y: -1 }, SD = { x: 0, y: 1 }, O = { x: -1, y: 0 }, WE = { x: 1, y: 0 };
  switch (r.kind) {
    case "flach": S.push({ gx: 0, gy: 0, z0: 0, up: SD, e: WE, pitch: 0 }); break;
    case "pult": plane(SD, D, r.pitch); break;
    case "sattel": plane(SD, D, r.pitch); plane(N, D, r.pitch); break;
    case "walm": case "zelt": { plane(SD, D, r.pitch); plane(N, D, r.pitch); const p = r.kind === "zelt" ? (Math.atan((g * D) / W) * 180) / Math.PI : r.pitch; plane(WE, W, p); plane(O, W, p); break; }
    case "krueppel": { plane(SD, D, r.pitch); plane(N, D, r.pitch); const z = g * D * 0.62; plane(WE, W, r.pitch, z); plane(O, W, r.pitch, z); break; }
    case "mansarde": { const up = Math.min(r.pitch, 28), z = Math.tan(rad(r.pitch)) * D * 0.3; plane(SD, D, r.pitch); plane(N, D, r.pitch); plane(SD, D * 0.7, up, z); plane(N, D * 0.7, up, z); break; }
  }
  const hip = r.kind === "walm" || r.kind === "zelt", ov = r.kind === "flach" ? Math.min(r.eave, r.verge) : 0, ex = hip ? r.eave : r.kind === "flach" ? ov : r.verge, ey = r.kind === "flach" ? ov : r.eave;
  const base = [{ x: -W - ex, y: -D - ey }, { x: W + ex, y: -D - ey }, { x: W + ex, y: D + ey }, { x: -W - ex, y: D + ey }];
  return S.map((f, i) => ({ ...f, z0: f.z0 + r.knee, pts: S.reduce((P, q, k) => (k === i ? P : clipHalf(P, (p) => f.z0 + f.gx * p.x + f.gy * p.y - (q.z0 + q.gx * p.x + q.gy * p.y))), base) }));
}
export const faceZ = (f: RoofFace, p: Point): number => f.z0 + f.gx * p.x + f.gy * p.y;
/** Oberkante Dach über dem Fußboden an einer Stelle; null = kein Dach darüber */
export function roofTop(r: Roof, p: Point, faces = roofFaces(r)): number | null { const q = roofLocal(r, p); let z = Infinity; if (!faces.some((f) => pointInPolygon(q, f.pts) || f.pts.some((c, i) => segDist(q, c, f.pts[(i + 1) % f.pts.length]) < 1))) return null; for (const f of faces) z = Math.min(z, faceZ(f, q)); return z; }
/** senkrecht gemessene Dicke */
export const roofDrop = (r: Roof, f: RoofFace): number => r.t / Math.cos(rad(f.pitch));
export const slopeArea = (f: RoofFace): number => Math.abs(polygonArea(f.pts)) / Math.cos(rad(f.pitch)) / 1e6;
/** Mitte von Dachfenster, Gaube oder Solarfeld im Grundriss */
export function roofPartAt(r: Roof, p: Pick<RoofPart, "face" | "u" | "v">, faces = roofFaces(r)): Point | null {
  const f = faces[p.face]; if (!f) return null; const v = p.v * Math.cos(rad(f.pitch)); return roofWorld(r, { x: f.e.x * p.u + f.up.x * v, y: f.e.y * p.u + f.up.y * v });
}
/** Fläche der Dachfenster und Gauben über einem Raum (m²) */
export const roofLight = (h: House, storey: string, room: Room): number => h.roofs.filter((q) => q.storey === storey && q.parts.length).reduce((a, q) => { const F = roofFaces(q); return a + q.parts.reduce((b, p) => { const c = p.kind === "pv" ? null : roofPartAt(q, p, F); return c && inRoom(room, c) ? b + (p.w * p.h) / 1e6 : b; }, 0); }, 0);
export function roofEdges(r: Roof): RoofEdge[] {
  const F = roofFaces(r), out: RoofEdge[] = [];
  F.forEach((f, i) => f.pts.forEach((a, k) => {
    const b = f.pts[(k + 1) % f.pts.length]; if (dist(a, b) < 1) return;
    const za = faceZ(f, a), zb = faceZ(f, b), len = Math.hypot(dist(a, b), za - zb), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zm = (za + zb) / 2;
    const j = F.findIndex((q, x) => x !== i && Math.abs(faceZ(q, m) - zm) < 0.5 && q.pts.some((c, y) => segDist(m, c, q.pts[(y + 1) % q.pts.length]) < 1));
    if (j >= 0) { if (j > i) out.push({ kind: Math.abs(za - zb) > 1 ? "grat" : F[j].up.x * f.up.x + F[j].up.y * f.up.y > 0.5 ? "knick" : "first", len, a, b }); }
    else out.push({ kind: r.kind === "flach" ? "ortgang" : Math.abs(za - zb) < 1 ? (zm > r.knee + Math.tan(rad(f.pitch)) * r.d * 0.45 ? "first" : "traufe") : "ortgang", len, a, b });
  }));
  return out;
}

/** Unterkante aller Dächer dieses Geschosses als Funktion; Infinity = dort kein Dach */
export function underRoof(h: House, storey: string): ((p: Point) => number) & { breaks(a: Point, b: Point): number[]; any: boolean } {
  const R = h.roofs.filter((r) => r.storey === storey).map((r) => ({ r, F: roofFaces(r) }));
  const f = (p: Point): number => { let z = -Infinity; for (const { r, F } of R) { const t = roofTop(r, p, F); if (t !== null) { const q = roofLocal(r, p); let u = Infinity; for (const x of F) u = Math.min(u, faceZ(x, q) - roofDrop(r, x)); z = Math.max(z, u); } } return z === -Infinity ? Infinity : z; };
  /** Stellen 0..1 auf der Strecke, an denen die Dachfläche wechselt */
  const breaks = (a: Point, b: Point): number[] => {
    const out: number[] = [], planes: ((t: number) => number)[] = [];
    for (const { r, F } of R) {
      const p = roofLocal(r, a), q = roofLocal(r, b), at = (t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      for (const x of F) { planes.push((t) => faceZ(x, at(t)) - roofDrop(r, x)); }
      const X = F.flatMap((x) => x.pts.map((c) => c.x)), Y = F.flatMap((x) => x.pts.map((c) => c.y));
      for (const [v, d, c] of [[p.x, q.x - p.x, Math.min(...X)], [p.x, q.x - p.x, Math.max(...X)], [p.y, q.y - p.y, Math.min(...Y)], [p.y, q.y - p.y, Math.max(...Y)]]) if (Math.abs(d) > 1e-6) { const t = (c - v) / d; out.push(t - 1e-5, t + 1e-5); }
    }
    for (let i = 0; i < planes.length; i++) for (let k = i + 1; k < planes.length; k++) { const d0 = planes[i](0) - planes[k](0), d1 = planes[i](1) - planes[k](1); if (Math.abs(d0 - d1) > 1e-9) out.push(d0 / (d0 - d1)); }
    return out.filter((t) => t > 1e-4 && t < 1 - 1e-4).sort((x, y) => x - y);
  };
  return Object.assign(f, { breaks, any: R.length > 0 });
}
/** Oberkante einer Wandfläche von a nach b als Linienzug [Strecke, Höhe]: gerade, oder unter dem Dach entlang */
export function wallTop(h: House, w: Wall, outer: boolean, a: Point, b: Point, roof = underRoof(h, w.storey)): [number, number][] {
  const L = dist(a, b), H = w.h ?? storeyOf(h, w.storey).h;
  if (!roof.any || w.h !== undefined) return [[0, H], [L, H]];
  // Außenwände gehen bis ans Dach (Giebel), Innenwände höchstens bis zur Geschosshöhe
  const z = (t: number) => { const u = roof({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); return u === Infinity ? H : Math.max(1, outer ? u : Math.min(H, u)); };
  const ts = [0, ...roof.breaks(a, b), 1];
  // Innenwand: zusätzlich dort, wo das Dach die Geschosshöhe schneidet
  if (!outer) for (let i = ts.length - 1; i > 0; i--) { const p = (t: number) => roof({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }) - H, p0 = p(ts[i - 1]), p1 = p(ts[i]); if (Number.isFinite(p0) && Number.isFinite(p1) && p0 * p1 < 0) ts.splice(i, 0, ts[i - 1] + ((ts[i] - ts[i - 1]) * p0) / (p0 - p1)); }
  return ts.map((t) => [t * L, z(t)]);
}

/* ---------- Treppen ---------- */
export interface Tread { pts: Point[]; z: number }
export interface Stair { treads: Tread[]; rise: number; going: number; n: number; /** Laufweg unten → oben (örtlich) */ path: { x: number; y: number; z: number }[]; hole: Point[] }
export const isStair = (def: string): boolean => def.startsWith("treppe-");
/** Treppe in ihren eigenen Koordinaten (Mitte = 0/0, Antritt vorne bei −y); Stufenhöhe möglichst nah an 18 cm */
export function stair(it: Pick<Item, "def" | "w" | "d" | "h">): Stair {
  const W = it.w / 2, D = it.d / 2, n = Math.max(3, Math.round(it.h / 180)), rise = it.h / n, treads: Tread[] = [], path: Stair["path"] = [];
  const quad = (x0: number, y0: number, x1: number, y1: number): Point[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const kind = it.def.slice(7); let going = 0, hole = quad(-W, -D, W, D);
  if (kind === "wendel") {
    const R = Math.min(W, D), r0 = Math.min(90, R * 0.15), total = Math.min(Math.PI * 1.9, n * 0.5), m = n - 1, a0 = -Math.PI / 2;
    for (let i = 0; i < m; i++) { const p = a0 + (total * i) / m, q = a0 + (total * (i + 1.08)) / m, P: Point[] = [{ x: Math.cos(p) * r0, y: Math.sin(p) * r0 }]; for (let k = 0; k <= 4; k++) { const a = p + ((q - p) * k) / 4; P.push({ x: Math.cos(a) * R, y: Math.sin(a) * R }); } P.push({ x: Math.cos(q) * r0, y: Math.sin(q) * r0 }); treads.push({ pts: P, z: rise * (i + 1) }); const a = (p + q) / 2; path.push({ x: Math.cos(a) * R * 0.62, y: Math.sin(a) * R * 0.62, z: rise * (i + 1) }); }
    going = ((total / m) * R * 0.62) | 0; hole = Array.from({ length: 24 }, (_, i) => ({ x: Math.cos((i / 24) * Math.PI * 2) * (R + 30), y: Math.sin((i / 24) * Math.PI * 2) * (R + 30) }));
    path.unshift({ x: 0, y: -R - 250, z: 0 }); const e = a0 + total + 0.35; path.push({ x: Math.cos(e) * (R + 250), y: Math.sin(e) * (R + 250), z: it.h });
  } else if (kind === "u") {
    // zwei Läufe nebeneinander mit Podest hinten
    const lw = (it.w - 100) / 2, L = it.d - lw, m = n - 2, n1 = Math.ceil(m / 2), n2 = m - n1; going = L / n1;
    for (let i = 0; i < n1; i++) treads.push({ pts: quad(-W, -D + going * i, -W + lw, -D + going * (i + 1)), z: rise * (i + 1) });
    treads.push({ pts: quad(-W, D - lw, W, D), z: rise * (n1 + 1) });
    const g2 = L / Math.max(1, n2); for (let i = 0; i < n2; i++) treads.push({ pts: quad(W - lw, D - lw - g2 * (i + 1), W, D - lw - g2 * i), z: rise * (n1 + 2 + i) });
    path.push({ x: -W + lw / 2, y: -D - 250, z: 0 }, { x: -W + lw / 2, y: -D + 50, z: rise }, { x: -W + lw / 2, y: D - lw, z: rise * (n1 + 1) }, { x: -W + lw / 2, y: D - lw / 2, z: rise * (n1 + 1) }, { x: W - lw / 2, y: D - lw / 2, z: rise * (n1 + 1) }, { x: W - lw / 2, y: D - lw, z: rise * (n1 + 2) }, { x: W - lw / 2, y: -D + 50, z: rise * (n - 1) }, { x: W - lw / 2, y: -D - 250, z: it.h });
  } else if (kind === "l") {
    // Lauf nach hinten, Podest in der Ecke, Lauf nach rechts
    const lw = Math.min(1000, it.w * 0.45, it.d * 0.45), A = it.d - lw, B = it.w - lw, m = n - 2, n1 = Math.max(1, Math.round((m * A) / (A + B))), n2 = Math.max(1, m - n1); going = A / n1;
    for (let i = 0; i < n1; i++) treads.push({ pts: quad(-W, -D + going * i, -W + lw, -D + going * (i + 1)), z: rise * (i + 1) });
    treads.push({ pts: quad(-W, D - lw, -W + lw, D), z: rise * (n1 + 1) });
    const g2 = B / n2; for (let i = 0; i < n2; i++) treads.push({ pts: quad(-W + lw + g2 * i, D - lw, -W + lw + g2 * (i + 1), D), z: rise * (n1 + 2 + i) });
    path.push({ x: -W + lw / 2, y: -D - 250, z: 0 }, { x: -W + lw / 2, y: -D + 50, z: rise }, { x: -W + lw / 2, y: D - lw, z: rise * (n1 + 1) }, { x: -W + lw / 2, y: D - lw / 2, z: rise * (n1 + 1) }, { x: -W + lw, y: D - lw / 2, z: rise * (n1 + 2) }, { x: W - 50, y: D - lw / 2, z: rise * (n - 1) }, { x: W + 250, y: D - lw / 2, z: it.h });
    hole = [{ x: -W, y: -D }, { x: -W + lw, y: -D }, { x: -W + lw, y: D - lw }, { x: W, y: D - lw }, { x: W, y: D }, { x: -W, y: D }];
  } else {
    const m = n - 1; going = it.d / m;
    for (let i = 0; i < m; i++) treads.push({ pts: quad(-W, -D + going * i, W, -D + going * (i + 1)), z: rise * (i + 1) });
    path.push({ x: 0, y: -D - 250, z: 0 }, { x: 0, y: -D + 50, z: rise }, { x: 0, y: D - 50, z: rise * (n - 1) }, { x: 0, y: D + 250, z: it.h });
    // unten reicht die Kopfhöhe auch unter der Decke
    const free = Math.max(0, Math.floor((it.h - 2500) / rise)); hole = quad(-W, -D + going * Math.min(free, m - 4), W, D);
  }
  return { treads, rise, going, n, path, hole };
}
export const itemWorld = (it: Pick<Item, "x" | "y" | "rot">, p: Point): Point => { const q = turn(p, it.rot); return { x: q.x + it.x, y: q.y + it.y }; };
export const itemLocal = (it: Pick<Item, "x" | "y" | "rot">, p: Point): Point => turn({ x: p.x - it.x, y: p.y - it.y }, -it.rot);
export const itemQuad = (it: Pick<Item, "x" | "y" | "rot" | "w" | "d">, extra = 0): Point[] => { const W = it.w / 2 + extra, D = it.d / 2 + extra; return [{ x: -W, y: -D }, { x: W, y: -D }, { x: W, y: D }, { x: -W, y: D }].map((p) => itemWorld(it, p)); };
/** Öffnungen im Boden eines Geschosses durch Treppen von unten */
export function floorHoles(h: House, storey: string): Point[][] {
  const i = h.storeys.findIndex((s) => s.id === storey), low = h.storeys[i - 1];
  if (!low) return []; const lift = h.items.filter((x) => x.storey === storey && x.def.startsWith("aufzug"));
  // Der Schacht vom Aufzug ist offen, wenn der Aufzug auch in diesem Geschoss hält
  return h.items.filter((x) => x.storey === low.id).flatMap((x) => (isStair(x.def) ? (x.z + x.h > low.h - 300 ? [stair(x).hole.map((p) => itemWorld(x, p))] : []) : x.def.startsWith("aufzug") && lift.some((l) => dist(l, x) < 300) ? [itemQuad(x)] : []));
}
/** Wohnfläche: unter Schrägen zählt ab 2 m Höhe ganz, zwischen 1 und 2 m halb, darunter nicht (WoFlV § 4) */
export function livingArea(h: House, storey: string, r: Room): number {
  const roof = underRoof(h, storey), holes = floorHoles(h, storey), cut = holes.reduce((s, q) => s + common(r.pts, q), 0) / 1e6;
  const outdoor = r.info?.use === "terrasse" ? 0.25 : 1;
  if (!roof.any) return (r.area - cut) * outdoor;
  const X = r.pts.map((p) => p.x), Y = r.pts.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), st = Math.max(50, Math.max(x1 - x0, y1 - y0) / 120);
  let all = 0, count = 0; const H = clearHeight(h, storey);
  for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) { const p = { x, y }; if (!inRoom(r, p)) continue; all++; const z = Math.min(H, roof(p)); count += z >= 2000 ? 1 : z >= 1000 ? 0.5 : 0; }
  return all ? Math.max(0, (r.area * count) / all - cut) * outdoor : 0;
}
export const itemBase = (h: House, it: Item): number => elevation(h, it.storey) + it.z + lift(h, it);

/* ---------- Gelände am Hang ---------- */
const FAR = 80000;
/** Liegt das Grundstück schräg oder gibt es gemessene Höhen? */
export const hilly = (h: House): boolean => h.slope.pct > 0 || h.spots.length > 0;
/** Mitte des Gebäudes: Hier gilt die Geländehöhe unter dem Fußboden */
export function hillCenter(h: House): Point { const W = h.walls.filter((w) => w.storey === h.ground && w.h === undefined), P = W.length ? W.flatMap((w) => [w.a, w.b]) : h.zones.find((z) => z.type === "grundstueck")?.pts ?? [], X = P.map((p) => p.x), Y = P.map((p) => p.y); return P.length ? { x: (Math.min(...X) + Math.max(...X)) / 2, y: (Math.min(...Y) + Math.max(...Y)) / 2 } : { x: 0, y: 0 }; }
/** Höhe des Geländes über dem Fußboden vom Erdgeschoss, als Funktion für viele Punkte. Zwischen gemessenen Punkten wird nach Abstand gemittelt. */
export function terrain(h: House): (p: Point) => number {
  if (!hilly(h)) return () => -h.terrain; const c = hillCenter(h), a = (h.slope.dir * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), g = h.slope.pct / 100, flat = (p: Point) => -h.terrain - (g ? g * FAR * Math.tanh(((p.x - c.x) * ux + (p.y - c.y) * uy) / FAR) : 0), Q = h.spots.map((s) => ({ x: s.x, y: s.y, d: s.z - flat(s) }));
  return (p) => { let sum = 0, w = 0; for (const s of Q) { const q = (p.x - s.x) ** 2 + (p.y - s.y) ** 2; if (q < 1) return flat(p) + s.d; const k = 1 / (q * Math.sqrt(q)); sum += s.d * k; w += k; } return flat(p) + (w ? sum / w : 0); };
}
export const terrainZ = (h: House, p: Point): number => terrain(h)(p);
/** Um wie viel steht etwas außerhalb des Hauses höher als bei ebenem Gelände? */
export const lift = (h: House, it: { x: number; y: number; storey: string }): number => (it.storey !== h.ground || !hilly(h) || level(h, h.ground).outline.some((o) => pointInPolygon(it, o)) ? 0 : terrainZ(h, it) + h.terrain);
/** Tiefster und höchster Geländepunkt rund um das Haus, über dem Fußboden vom Erdgeschoss */
export function terrainAround(h: House): { lo: number; hi: number; mean: number } {
  const Z: number[] = [], T = terrain(h); for (const o of level(h, h.ground).outline) o.forEach((a, i) => { const b = o[(i + 1) % o.length], n = Math.max(1, Math.ceil(dist(a, b) / 1000)); for (let j = 0; j < n; j++) Z.push(T({ x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n })); });
  return Z.length ? { lo: Math.min(...Z), hi: Math.max(...Z), mean: Z.reduce((s, z) => s + z, 0) / Z.length } : { lo: -h.terrain, hi: -h.terrain, mean: -h.terrain };
}
/** überlappen zwei konvexe Vierecke? `eps` = erlaubte Berührung in mm */
export function overlap(a: Point[], b: Point[], eps = 1): boolean {
  for (const P of [a, b]) for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], l = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = (q.y - p.y) / l, ny = -(q.x - p.x) / l, r = (Q: Point[]) => { let lo = Infinity, hi = -Infinity; for (const v of Q) { const d = v.x * nx + v.y * ny; if (d < lo) lo = d; if (d > hi) hi = d; } return [lo, hi]; }, [a0, a1] = r(a), [b0, b1] = r(b); if (a1 <= b0 + eps || b1 <= a0 + eps) return false; }
  return true;
}

/** Höhenlinien in einem Rechteck, Höhe in mm über dem Fußboden vom Erdgeschoss */
export function contours(h: House, b: { x0: number; y0: number; x1: number; y1: number }): { z: number; seg: [Point, Point][] }[] {
  if (!hilly(h)) return []; const n = 56, T = terrain(h), dx = (b.x1 - b.x0) / n, dy = (b.y1 - b.y0) / n, Z: number[][] = []; let lo = Infinity, hi = -Infinity; for (let i = 0; i <= n; i++) { Z.push([]); for (let j = 0; j <= n; j++) { const z = T({ x: b.x0 + i * dx, y: b.y0 + j * dy }); Z[i].push(z); lo = Math.min(lo, z); hi = Math.max(hi, z); } }
  const st = [100, 250, 500, 1000, 2000, 5000, 10000].find((s) => (hi - lo) / s <= 14) ?? 20000, out: { z: number; seg: [Point, Point][] }[] = [];
  for (let z = Math.ceil(lo / st) * st; z <= hi; z += st) { const seg: [Point, Point][] = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const C = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], X: Point[] = []; for (let k = 0; k < 4; k++) { const [a, c] = C[k], [d, e] = C[(k + 1) % 4], p = Z[a][c], q = Z[d][e]; if (p > z !== q > z) { const t = (z - p) / (q - p); X.push({ x: b.x0 + (a + (d - a) * t) * dx, y: b.y0 + (c + (e - c) * t) * dy }); } } for (let k = 1; k < X.length; k += 2) seg.push([X[k - 1], X[k]]); } if (seg.length) out.push({ z, seg }); }
  return out;
}
