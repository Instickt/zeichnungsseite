/** Bauen und Verschieben: Fangpunkte, Räume, Öffnungen, Gegenstände an die Wand, Dach und Geschosse. Ohne Oberfläche, damit es sich prüfen lässt */
import type { Point } from "../viewport";
import { defOf, type Def } from "./catalog";
import { itemClashes } from "./clash";
import { atFace, wallRot } from "./furnish";
import { axis, dist, floorHoles, inRoom, isStair, itemQuad, level, nearestOnWall, onWall, outerWalls, segDist, toWall, underRoof, wallQuad } from "./geo";
import { ROOF, above, below, clearHeight, newId, storeyOf, wallLen, type House, type Item, type Opening, type Roof, type RoofKind, type Storey, type Wall } from "./model";
import type { OpeningDef } from "./openings";
import type { Snap } from "./plan2d";
import { WALL_TYPES, thicknessOf } from "./wallTypes";

export interface Snapped { p: Point; snap: Snap | null; guides: [Point, Point][] }
const roundTo = (v: number, s: number) => Math.round(v / s) * s;
/** Fang: Wandenden, Wände, gerade Linien zu anderen Ecken, 45°-Schritte, sonst Raster */
export function snap(h: House, storey: string, p: Point, tol: number, from: Point | null = null, skip: ReadonlySet<string> = new Set(), grid = 50): Snapped {
  const W = h.walls.filter((w) => w.storey === storey && !skip.has(w.id)), ends = W.flatMap((w) => [w.a, w.b]); let best: Point | null = null, bd = tol;
  for (const e of ends) { const d = dist(e, p); if (d < bd) { bd = d; best = e; } } if (best) return { p: { ...best }, snap: { ...best, kind: "ecke" }, guides: [] };
  let q = { ...p }; const guides: [Point, Point][] = []; let fx = false, fy = false;
  if (from) { const dx = p.x - from.x, dy = p.y - from.y, L = Math.hypot(dx, dy), a = Math.atan2(dy, dx), s = Math.round(a / (Math.PI / 4)) * (Math.PI / 4); if (L > 1 && Math.abs(Math.sin(a - s)) * L < tol * 1.6) { const l = Math.cos(a - s) * L, c = Math.round(Math.cos(s) * 1e9) / 1e9, n = Math.round(Math.sin(s) * 1e9) / 1e9; q = { x: from.x + c * l, y: from.y + n * l }; fx = Math.abs(c) < 1e-6; fy = Math.abs(n) < 1e-6; if (!fx && !fy) { const r = roundTo(l, grid); q = { x: from.x + c * r, y: from.y + n * r }; fx = fy = true; } guides.push([from, q]); } }
  // auf einer Wand
  for (const w of W) { if (segDist(q, w.a, w.b) > Math.max(tol * 0.8, w.t / 2)) continue; const { u } = axis(w), n = nearestOnWall(w, q); let r: Point; if (fx || fy) { const den = fx ? u.x : u.y; if (Math.abs(den) < 1e-6) continue; const t = fx ? (from!.x - w.a.x) / den : (from!.y - w.a.y) / den; if (t < -1 || t > wallLen(w) + 1) continue; r = onWall(w, t); } else r = onWall(w, roundTo(n.s, grid / 5)); return { p: r, snap: { ...r, kind: "wand" }, guides }; }
  // Flucht zu anderen Ecken
  let gx: Point | null = null, gy: Point | null = null, dx = tol * 0.7, dy = tol * 0.7; for (const e of ends) { if (!fx && Math.abs(e.x - q.x) < dx) { dx = Math.abs(e.x - q.x); gx = e; } if (!fy && Math.abs(e.y - q.y) < dy) { dy = Math.abs(e.y - q.y); gy = e; } }
  if (gx && !(fx && fy)) q.x = gx.x; if (gy && !(fx && fy)) q.y = gy.y; if (gx) guides.push([gx, q]); if (gy) guides.push([gy, q]);
  const o = from ?? { x: 0, y: 0 }; if (!fx && !gx) q.x = o.x + roundTo(q.x - o.x, grid); if (!fy && !gy) q.y = o.y + roundTo(q.y - o.y, grid);
  return { p: q, snap: gx || gy ? { ...q, kind: "linie" } : { ...q, kind: "raster" }, guides };
}
export const newWall = (storey: string, a: Point, b: Point, type: string, t = thicknessOf(type), h?: number): Wall => ({ id: newId("w"), storey, a: { x: Math.round(a.x), y: Math.round(a.y) }, b: { x: Math.round(b.x), y: Math.round(b.y) }, t, type, ...(h ? { h } : {}) });

/** Wand einsetzen, aber nicht doppelt: Stücke, die schon auf einer Wand liegen, entfallen */
export function addWall(h: House, w: Wall): Wall[] {
  const L = wallLen(w); if (L < 20) return []; const { u } = axis(w), gone: [number, number][] = [];
  for (const o of h.walls) { if (o.storey !== w.storey || (o.type === "trenner") !== (w.type === "trenner")) continue; const x = axis(o); if (Math.abs(x.u.x * u.y - x.u.y * u.x) > 0.01) continue; const A = toWall(w, o.a), B = toWall(w, o.b); if (Math.abs(A.off) > Math.max(o.t, w.t) / 2 + 5) continue; gone.push([Math.min(A.s, B.s), Math.max(A.s, B.s)]); }
  gone.sort((p, q) => p[0] - q[0]); const out: Wall[] = []; let s = 0; for (const [a, b] of [...gone, [L, L] as [number, number]]) { if (a - s > 60) out.push({ ...w, id: s === 0 && a >= L ? w.id : newId("w"), a: s === 0 ? w.a : onWall(w, s), b: a >= L ? w.b : onWall(w, a) }); s = Math.max(s, b); if (s >= L) break; }
  h.walls.push(...out); return out;
}
/** Raum mit Innenmaß zwischen zwei Ecken; vorhandene Wände werden mitbenutzt */
export function roomWalls(storey: string, a: Point, b: Point, type: string): Wall[] {
  const t = thicknessOf(type) / 2, x0 = Math.min(a.x, b.x) - t, x1 = Math.max(a.x, b.x) + t, y0 = Math.min(a.y, b.y) - t, y1 = Math.max(a.y, b.y) + t, P = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]; return P.map((p, i) => newWall(storey, p, P[(i + 1) % 4], type));
}
/** Wandart für einen neuen Raum: in einem vorhandenen Raum innen, sonst außen */
export const roomType = (h: House, storey: string, a: Point, b: Point, outer: string, inner: string): string => (level(h, storey).rooms.some((r) => inRoom(r, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) ? inner : outer);
/** Raum bauen. Grenzt er genau an einen vorhandenen, wird die gemeinsame Außenwand zur Innenwand und beide Innenmaße bleiben. Rückgabe: Mitte */
export function buildRoom(h: House, storey: string, p: Point, q: Point, outer: string, inner: string): Point {
  const type = roomType(h, storey, p, q, outer, inner), tin = thicknessOf(inner), R = { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) };
  if (type === outer) for (const w of h.walls.filter((x) => x.storey === storey && WALL_TYPES[x.type]?.group === "Außenwand" && x.t > tin + 40)) {
    const v = Math.abs(w.a.x - w.b.x) < 2, z = Math.abs(w.a.y - w.b.y) < 2; if (!v && !z) continue; const pos = v ? w.a.x : w.a.y, lo = v ? R.x0 : R.y0, hi = v ? R.x1 : R.y1, dir = Math.abs(pos + w.t / 2 - lo) < 12 ? -1 : Math.abs(pos - w.t / 2 - hi) < 12 ? 1 : 0; if (!dir) continue;
    const s0 = Math.min(v ? w.a.y : w.a.x, v ? w.b.y : w.b.x) + w.t / 2, s1 = Math.max(v ? w.a.y : w.a.x, v ? w.b.y : w.b.x) - w.t / 2; if (Math.abs(s0 - (v ? R.y0 : R.x0)) > 60 || Math.abs(s1 - (v ? R.y1 : R.x1)) > 60) continue; if (!level(h, storey).faces.some((f) => f.wall.id === w.id && f.room)) continue;
    const { n } = axis(w), d = ((w.t - tin) / 2) * dir, k = v ? n.x : n.y, by = (w.t - tin) * dir; moveWall(h, JSON.parse(JSON.stringify(h.walls)) as Wall[], w.id, d * k); w.type = inner; w.t = tin; delete w.l; delete w.r; if (v) { R.x0 += by; R.x1 += by; } else { R.y0 += by; R.y1 += by; } break;
  }
  for (const w of roomWalls(storey, { x: R.x0, y: R.y0 }, { x: R.x1, y: R.y1 }, type)) addWall(h, w); return { x: (R.x0 + R.x1) / 2, y: (R.y0 + R.y1) / 2 };
}
/** Raumecke an vorhandene Wandflächen legen */
export function snapInner(h: House, storey: string, p: Point, tol: number, grid = 50): Point {
  const q = { x: roundTo(p.x, grid), y: roundTo(p.y, grid) }; let dx = tol, dy = tol; for (const w of h.walls) { if (w.storey !== storey) continue; const c = wallQuad(w), v = Math.abs(w.a.x - w.b.x) < 1, z = Math.abs(w.a.y - w.b.y) < 1; if (v) for (const x of [c[0].x, c[3].x]) if (Math.abs(x - p.x) < dx && p.y > Math.min(w.a.y, w.b.y) - 2500 && p.y < Math.max(w.a.y, w.b.y) + 2500) { dx = Math.abs(x - p.x); q.x = x; } if (z) for (const y of [c[0].y, c[3].y]) if (Math.abs(y - p.y) < dy && p.x > Math.min(w.a.x, w.b.x) - 2500 && p.x < Math.max(w.a.x, w.b.x) + 2500) { dy = Math.abs(y - p.y); q.y = y; } } return q;
}
/** Wand quer verschieben; angeschlossene Wände gehen mit, Öffnungen bleiben an ihrem Platz */
export function moveWall(h: House, base: Wall[], id: string, d: number, holes: Opening[] = h.openings.map((o) => ({ ...o }))): void {
  const w0 = base.find((w) => w.id === id); if (!w0) return; const { n } = axis(w0), v = { x: n.x * d, y: n.y * d }, near = (a: Point, b: Point) => dist(a, b) < 6;
  for (const o0 of base) {
    const o = h.walls.find((x) => x.id === o0.id); if (!o) continue; if (o0.id === id) { o.a = { x: w0.a.x + v.x, y: w0.a.y + v.y }; o.b = { x: w0.b.x + v.x, y: w0.b.y + v.y }; continue; } if (o0.storey !== w0.storey) continue;
    const X = axis(o0), par = Math.abs(X.u.x * n.x + X.u.y * n.y) < 0.02;
    for (const k of ["a", "b"] as const) { const e = o0[k], touch = near(e, w0.a) || near(e, w0.b) || (!par && segDist(e, w0.a, w0.b) < w0.t / 2 + 8); if (!touch) { if (o[k].x !== e.x || o[k].y !== e.y) o[k] = { ...e }; continue; } if (par) { o[k] = { ...e }; continue; } const c = X.u.x * n.x + X.u.y * n.y, l = d / c; o[k] = { x: e.x + X.u.x * l, y: e.y + X.u.y * l }; }
    // Öffnungen: Abstand zum festen Ende halten
    const da = (o.a.x - o0.a.x) * X.u.x + (o.a.y - o0.a.y) * X.u.y; for (const q of h.openings) if (q.wall === o.id) { const s0 = holes.find((k) => k.id === q.id)?.s; if (s0 !== undefined) q.s = Math.round(s0 - da); }
  }
}
export function moveCorner(h: House, storey: string, from: Point, to: Point): void { for (const w of h.walls) if (w.storey === storey) for (const k of ["a", "b"] as const) if (dist(w[k], from) < 6) w[k] = { x: Math.round(to.x), y: Math.round(to.y) }; }
/** Länge einer Wand setzen: das Ende b wandert, angeschlossene Wände gehen mit */
export function setWallLength(h: House, id: string, len: number): void { const w = h.walls.find((x) => x.id === id); if (!w || len < 50) return; const { u } = axis(w), to = { x: w.a.x + u.x * len, y: w.a.y + u.y * len }, d = { x: to.x - w.b.x, y: to.y - w.b.y }, from = { ...w.b }; for (const o of h.walls) { if (o.storey !== w.storey || o === w) continue; const A = dist(o.a, from) < 6, B = dist(o.b, from) < 6; if (!A && !B) continue; const x = axis(o); if (Math.abs(x.u.x * u.x + x.u.y * u.y) < 0.05) { const other = A ? { ...o.b } : { ...o.a }; for (const q of h.walls) if (q !== o && q !== w && q.storey === w.storey) for (const k of ["a", "b"] as const) if (dist(q[k], other) < 6) q[k] = { x: q[k].x + d.x, y: q[k].y + d.y }; o.a = { x: o.a.x + d.x, y: o.a.y + d.y }; o.b = { x: o.b.x + d.x, y: o.b.y + d.y }; } else o[A ? "a" : "b"] = { ...to }; } w.b = to; }
export function splitWall(h: House, id: string, s: number): void { const w = h.walls.find((x) => x.id === id); if (!w) return; const L = wallLen(w), q = onWall(w, s), n: Wall = { ...w, id: newId("w"), a: { x: Math.round(q.x), y: Math.round(q.y) }, b: { ...w.b } }; if (s < 100 || s > L - 100) return; w.b = { ...n.a }; h.walls.push(n); for (const o of h.openings) if (o.wall === id && o.s > s) { o.wall = n.id; o.s -= s; } }

/* ---------- Runde Wände ---------- */
/** Eine runde Wand ist eine Kette kurzer Stücke mit gemeinsamer Kennung `arc`, von a nach b sortiert */
export function arcChain(h: House, arc: string): Wall[] {
  const W = h.walls.filter((w) => w.arc === arc), out: Wall[] = []; let c = W.find((w) => !W.some((o) => o !== w && dist(o.b, w.a) < 6)) ?? W[0]; while (c && !out.includes(c)) { out.push(c); const e = c.b; c = W.find((w) => !out.includes(w) && dist(w.a, e) < 6)!; } return out;
}
/** Wände, die zu dieser gehören: bei einer runden alle Stücke */
export const arcIds = (h: House, id: string): string[] => { const w = h.walls.find((x) => x.id === id); return w?.arc ? h.walls.filter((x) => x.arc === w.arc).map((x) => x.id) : [id]; };
/** die eine gerade oder runde Wand, die ausgewählt ist */
export function arcOf(h: House, sel: ReadonlySet<string>): { chain: Wall[]; a: Point; b: Point; mid: Point; sag: number; ring: boolean; len: number } | null {
  if (!sel.size) return null; const w = h.walls.find((x) => sel.has(x.id)); if (!w || (sel.size > 1 && !w.arc)) return null; const C = w.arc ? arcChain(h, w.arc) : [w]; if (w.arc && [...sel].some((id) => !C.some((x) => x.id === id))) return null;
  const a = C[0].a, b = C[C.length - 1].b, ring = C.length > 2 && dist(a, b) < 6, mid = C.length % 2 ? onWall(C[(C.length - 1) / 2], wallLen(C[(C.length - 1) / 2]) / 2) : C[C.length / 2].a, L = dist(a, b) || 1; return { chain: C, a, b, mid, ring, sag: ring ? 0 : ((mid.x - a.x) * -(b.y - a.y) + (mid.y - a.y) * (b.x - a.x)) / L, len: C.reduce((s, x) => s + wallLen(x), 0) };
}
/** Punkte auf dem Bogen von a nach b mit Stich `sag` (positiv = links von a nach b) */
export function arcPoints(a: Point, b: Point, sag: number, chord = 700): Point[] {
  const L = dist(a, b); if (L < 1 || Math.abs(sag) < 30) return [a, b]; const g = Math.abs(sag), R = (L * L / 4 + g * g) / (2 * g), half = 2 * Math.atan2(2 * g, L), arc = 2 * half * R, n = Math.max(2, 2 * Math.round(Math.max(Math.min(arc / chord, 48), (half * 2) / 0.42) / 2)), s = Math.sign(sag), u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, nn = { x: -u.y * s, y: u.x * s }, c = { x: (a.x + b.x) / 2 + nn.x * (g - R), y: (a.y + b.y) / 2 + nn.y * (g - R) };
  return Array.from({ length: n + 1 }, (_, i) => { if (!i) return a; if (i === n) return b; const t = -half + (2 * half * i) / n; return { x: c.x + nn.x * R * Math.cos(t) + u.x * R * Math.sin(t), y: c.y + nn.y * R * Math.cos(t) + u.y * R * Math.sin(t) }; });
}
/** Wand biegen oder gerade ziehen. Türen und Fenster bleiben und rücken an die passende Stelle. Rückgabe: Kennungen der neuen Stücke */
export function bendWall(h: House, ids: ReadonlySet<string>, sag: number, a?: Point, b?: Point): string[] {
  const A = arcOf(h, ids); if (!A || A.ring) return [...ids]; const old = A.chain, w0 = old[0], from = a ?? A.a, to = b ?? A.b, open: { o: Opening; f: number }[] = []; let run = 0; for (const w of old) { for (const o of h.openings) if (o.wall === w.id) open.push({ o, f: (run + o.s) / A.len }); run += wallLen(w); }
  const max = dist(from, to) * 0.5; sag = Math.max(-max, Math.min(max, sag)); const P = arcPoints(from, to, sag, Math.max(700, ...open.map((q) => q.o.w + 160))), arc = P.length > 2 ? w0.arc ?? newId("b") : undefined, N = P.slice(1).map((p, i): Wall => { const w: Wall = { ...w0, id: i < old.length ? old[i].id : newId("w"), a: { x: Math.round(P[i].x), y: Math.round(P[i].y) }, b: { x: Math.round(p.x), y: Math.round(p.y) } }; if (arc) w.arc = arc; else delete w.arc; return w; });
  // Innenwände, die an dieser Wand enden, laufen in ihrer Richtung bis zur neuen Rundung
  for (const o of h.walls) { if (o.storey !== w0.storey || old.includes(o)) continue; for (const k of ["a", "b"] as const) {
    const e = o[k], far = o[k === "a" ? "b" : "a"]; if (dist(e, A.a) < 6 || dist(e, A.b) < 6 || !old.some((w) => segDist(e, w.a, w.b) < w.t / 2 + 8)) continue; const l = dist(e, far) || 1, u = { x: (e.x - far.x) / l, y: (e.y - far.y) / l }; let best = Infinity;
    for (const w of N) { const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, den = u.x * ey - u.y * ex; if (Math.abs(den) < 1e-6) continue; const t = ((w.a.x - far.x) * ey - (w.a.y - far.y) * ex) / den, q = ((w.a.x - far.x) * u.y - (w.a.y - far.y) * u.x) / den; if (t > 100 && q >= -0.001 && q <= 1.001 && Math.abs(t - l) < Math.abs(best - l)) best = t; }
    if (best < Infinity) { if (k === "a") for (const q of h.openings) if (q.wall === o.id) q.s += Math.round(best - l); o[k] = { x: Math.round(far.x + u.x * best), y: Math.round(far.y + u.y * best) }; }
  } }
  const at = h.walls.indexOf(w0), gone = new Set(old.map((w) => w.id)); h.walls = h.walls.filter((w) => !gone.has(w.id)); h.walls.splice(Math.max(0, at), 0, ...N); const L = N.map(wallLen), sum = L.reduce((s, x) => s + x, 0);
  for (const { o, f } of open) { let s = f * sum, i = 0; while (i < N.length - 1 && s > L[i]) s -= L[i++]; o.wall = N[i].id; o.w = Math.min(o.w, L[i] - 40); o.s = Math.round(Math.max(o.w / 2 + 10, Math.min(L[i] - o.w / 2 - 10, s))); } return N.map((w) => w.id);
}
/** runder oder ovaler Raum im aufgezogenen Rechteck (Innenmaß) */
export function ringWalls(storey: string, a: Point, b: Point, type: string): Wall[] {
  const t = thicknessOf(type) / 2, rx = Math.abs(a.x - b.x) / 2 + t, ry = Math.abs(a.y - b.y) / 2 + t, c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, n = Math.max(16, Math.min(48, 4 * Math.round((Math.PI * (rx + ry)) / 900 / 4))), arc = newId("b"), P = Array.from({ length: n }, (_, i) => ({ x: c.x + rx * Math.cos((i / n) * 2 * Math.PI), y: c.y + ry * Math.sin((i / n) * 2 * Math.PI) })); return P.map((p, i) => ({ ...newWall(storey, p, P[(i + 1) % n], type), arc }));
}

/* ---------- Öffnungen ---------- */
/** nächste Wand unter dem Zeiger und die passende Stelle; weicht Ecken und anderen Öffnungen aus */
export function openingAt(h: House, storey: string, p: Point, d: Pick<OpeningDef, "kind" | "style" | "w" | "h" | "sill">, tol: number, keep?: Opening, only?: string): { wall: Wall; o: Opening; bad: boolean } | null {
  let best: Wall | null = null, bd = Infinity; for (const w of h.walls) { if (w.storey !== storey || w.type === "trenner" || (only && w.id !== only)) continue; const q = segDist(p, w.a, w.b); if (q < Math.max(tol, w.t / 2 + 40) && q < bd) { bd = q; best = w; } } if (!best) return null;
  const L = wallLen(best), { s: raw, off } = toWall(best, p), w = keep?.w ?? d.w, lo = w / 2, hi = L - w / 2; let s = Math.max(lo, Math.min(hi, roundTo(raw, 10))); const lv = level(h, storey);
  // Raumkanten der Wand: Tür nicht in die Ecke einer Querwand
  const F = lv.faces.filter((f) => f.wall === best && f.side).map((f) => [toWall(best!, f.p0).s, toWall(best!, f.p1).s].sort((a, b) => a - b)).filter(([a, b]) => raw >= a && raw <= b), a = Math.max(0, ...F.map((f) => f[0])), b = Math.min(L, ...F.map((f) => f[1])); if (F.length && b - a > w + 60) { s = Math.max(a + w / 2 + 30, Math.min(b - w / 2 - 30, s)); const mid = (a + b) / 2; if (Math.abs(s - mid) < tol * 0.5) s = mid; }
  const other = h.openings.filter((o) => o.wall === best!.id && o.id !== keep?.id); for (const o of other) { const need = (o.w + w) / 2 + 60; if (Math.abs(o.s - s) < need && Math.abs(o.s - s) > need - tol) s = o.s + Math.sign(s - o.s || 1) * need; }
  const inside = lv.rooms.length > 0 && outerWalls(lv).has(best.id) ? (lv.faces.find((f) => f.wall === best && f.room && f.side)?.side ?? 1) : off >= 0 ? 1 : -1; const flip = keep ? keep.flip : (inside === 1 ? 0 : 2) | (F.length && s - a > b - s ? 1 : 0);
  const bad = w > L - 5 || other.some((o) => Math.abs(o.s - s) < (o.w + w) / 2 - 5 && (keep?.sill ?? d.sill) < o.sill + o.h && o.sill < (keep?.sill ?? d.sill) + (keep?.h ?? d.h));
  return { wall: best, bad, o: keep ? { ...keep, wall: best.id, s: Math.round(s) } : { id: newId("o"), wall: best.id, kind: d.kind, style: d.style, s: Math.round(s), w, h: d.h, sill: d.sill, flip } };
}

/* ---------- Gegenstände ---------- */
export const newItem = (d: Def, storey: string, p: Point, rot = 0): Item => ({ id: newId(d.person ? "p" : "m"), storey, def: d.id, x: Math.round(p.x), y: Math.round(p.y), rot, z: d.z, w: d.w, d: d.d, h: d.h, ...(d.mat ? { mat: d.mat } : {}), ...(d.person ? { walks: true } : {}) });
/** Gegenstand an der Stelle p: rückt an die Wand, richtet sich aus und hängt sich unter die Decke. `free` = ohne Fang */
export function settle(h: House, it: Item, p: Point, tol: number, free = false): { it: Item; guides: [Point, Point][] } {
  const d = defOf(h, it.def), out: Item = { ...it, x: Math.round(p.x), y: Math.round(p.y) }, guides: [Point, Point][] = [], lv = level(h, it.storey), room = lv.rooms.find((r) => inRoom(r, p));
  if (d.mount === "decke") { const roof = underRoof(h, it.storey), H = clearHeight(h, it.storey); if (it.z === d.z || it.z > 1200) out.z = Math.max(0, Math.round(Math.min(H, ...(roof.any ? itemQuad(out).map(roof).filter(Number.isFinite) : [])) - it.h)); }
  if (free || d.person) return { it: out, guides };
  if (d.mount !== "decke" && !d.flat && (room || d.mount === "wand")) {
    // zur nächsten Wandfläche drehen: Wandgeräte immer, Möbel nur in der Nähe
    let best: { f: (typeof lv.faces)[number]; t: number; d: number } | null = null; for (const f of lv.faces) { if (!f.side || (room && f.room !== room) || (!room && f.room)) continue; const L = dist(f.p0, f.p1); if (L < Math.min(it.w * 0.5, 200)) continue; const e = segDist(p, f.p0, f.p1), t = ((p.x - f.p0.x) * (f.p1.x - f.p0.x) + (p.y - f.p0.y) * (f.p1.y - f.p0.y)) / L; if (!best || e < best.d) best = { f, t, d: e }; }
    const reach = d.mount === "wand" ? 1500 : Math.max(Math.min(it.d, 900) / 2 + Math.max(tol, 120), 0);
    if (best && best.d < reach && !isStair(it.def)) { const L = dist(best.f.p0, best.f.p1), side = Math.abs(((((it.rot - wallRot(best.f)) % 180) + 270) % 180) - 90) < 50, depth = d.mount === "wand" || !side ? it.d : it.w, wide = d.mount === "wand" || !side ? it.w : it.d; if (d.mount === "wand" || best.d < depth / 2 + Math.max(tol, 120)) { let t = Math.max(Math.min(wide / 2, L / 2), Math.min(L - Math.min(wide / 2, L / 2), best.t)); if (t - wide / 2 < tol) t = wide / 2 + 5; else if (L - t - wide / 2 < tol) t = L - wide / 2 - 5; else if (Math.abs(t - L / 2) < tol * 0.5) t = L / 2; if (d.mount === "wand" || !side) out.rot = ((Math.round(wallRot(best.f) * 100) / 100) % 360 + 360) % 360; else { const r = wallRot(best.f), k = Math.round((it.rot - r) / 90); out.rot = (((r + k * 90) % 360) + 360) % 360; } const q = atFace(best.f, t, depth, 3); out.x = Math.round(q.x); out.y = Math.round(q.y); return { it: out, guides }; } }
  }
  // Flucht mit anderen Gegenständen im selben Raum
  let dx = tol * 0.6, dy = tol * 0.6; for (const o of h.items) { if (o.id === it.id || o.storey !== it.storey || dist(o, p) > 6000) continue; if (Math.abs(o.x - p.x) < dx) { dx = Math.abs(o.x - p.x); out.x = o.x; guides[0] = [{ x: o.x, y: o.y }, { x: o.x, y: p.y }]; } if (Math.abs(o.y - p.y) < dy) { dy = Math.abs(o.y - p.y); out.y = o.y; guides[1] = [{ x: o.x, y: o.y }, { x: p.x, y: o.y }]; } }
  return { it: out, guides: guides.filter(Boolean) };
}
export const free = (h: House, it: Item): boolean => itemClashes(h, it).length === 0;
/** freien Platz in der Nähe suchen */
export function nearFree(h: House, it: Item, step = 150, rings = 24): Item | null {
  const lv = level(h, it.storey), room = lv.rooms.find((r) => inRoom(r, it)); for (let r = 0; r <= rings; r++) for (let i = 0; i < Math.max(1, r * 8); i++) { const a = (i / Math.max(1, r * 8)) * Math.PI * 2, t = { ...it, x: Math.round(it.x + Math.cos(a) * r * step), y: Math.round(it.y + Math.sin(a) * r * step) }; if (room && !itemQuad(t).every((p) => inRoom(room, p))) continue; if (free(h, t)) return t; } return null;
}
export function duplicate(h: House, ids: ReadonlySet<string>, dx = 400, dy = -400): string[] {
  const out: string[] = []; for (const i of h.items.filter((x) => ids.has(x.id))) { const n = { ...i, id: newId("m"), x: i.x + dx, y: i.y + dy }; delete n.planId; const f = defOf(h, i.def).person ? n : (nearFree(h, n) ?? n); h.items.push(f); out.push(f.id); } for (const z of h.zones.filter((x) => ids.has(x.id))) { const n = { ...z, id: newId("z"), pts: z.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })) }; h.zones.push(n); out.push(n.id); }
  for (const o of h.openings.filter((x) => ids.has(x.id))) { const w = h.walls.find((x) => x.id === o.wall); if (!w) continue; const L = wallLen(w); for (const s of [o.s + o.w + 150, o.s - o.w - 150]) if (s > o.w / 2 && s < L - o.w / 2 && !h.openings.some((q) => q.wall === w.id && Math.abs(q.s - s) < (q.w + o.w) / 2)) { const n = { ...o, id: newId("o"), s }; h.openings.push(n); out.push(n.id); break; } } return out;
}

/* ---------- Dach und Geschosse ---------- */
/** Kopien runder Wände bekommen je Geschoss eine eigene Kennung, sonst ändert ein Geschoss die anderen mit */
const freshArcs = (): ((w: Wall) => { arc?: string }) => { const m = new Map<string, string>(); return (w) => { if (!w.arc) return {}; if (!m.has(w.arc)) m.set(w.arc, newId("w")); return { arc: m.get(w.arc)! }; }; };
/** Dach passend zu den Außenwänden des obersten Geschosses */
export function fitRoof(h: House, storey: string, kind: RoofKind, o: Partial<Pick<Roof, "pitch" | "knee" | "mat" | "eave" | "verge">> = {}): Roof | null {
  const lv = level(h, storey), P = lv.outline.reduce<Point[]>((m, q) => (area(q) > area(m) ? q : m), []); if (P.length < 3) return null; let lw: [Point, Point] = [P[0], P[1]]; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; if (dist(p, q) > dist(...lw)) lw = [p, q]; });
  let a = Math.atan2(lw[1].y - lw[0].y, lw[1].x - lw[0].x); a = Math.round((a * 180) / Math.PI * 100) / 100; const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180), X = P.map((p) => p.x * c + p.y * s), Y = P.map((p) => -p.x * s + p.y * c), w = Math.max(...X) - Math.min(...X), d = Math.max(...Y) - Math.min(...Y), mx = (Math.max(...X) + Math.min(...X)) / 2, my = (Math.max(...Y) + Math.min(...Y)) / 2, turn = d > w && kind !== "zelt", H = storeyOf(h, storey).h, flat = kind === "flach", lift = flat ? 350 : 280 / Math.cos(((o.pitch ?? ROOF[kind].pitch) * Math.PI) / 180);
  const rot = (((a + (turn ? 90 : 0)) % 180) + 180) % 180; return { id: newId("d"), storey, kind, x: Math.round(mx * c - my * s), y: Math.round(mx * s + my * c), w: Math.round(turn ? d : w), d: Math.round(turn ? w : d), rot, pitch: o.pitch ?? ROOF[kind].pitch, knee: Math.round(o.knee ?? H + lift), eave: o.eave ?? (flat ? 0 : 500), verge: o.verge ?? (flat ? 0 : 300), t: flat ? 350 : 280, mat: o.mat ?? (flat ? "bitumen:anthrazit" : "dachziegel:anthrazit"), parts: [] };
}
const area = (P: Point[]): number => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
/** Geschoss dazu: Außenwände von nebenan übernehmen, Dach wandert nach oben */
export function addStorey(h: House, up: boolean, all = false): Storey {
  const from = up ? h.storeys[h.storeys.length - 1] : h.storeys[0], g = h.storeys.findIndex((s) => s.id === h.ground), n = h.storeys.length - 1 - g + (up ? 1 : 0), s: Storey = { id: newId("g"), name: up ? (n === 1 ? "Obergeschoss" : `${n}. Obergeschoss`) : g === 0 ? "Keller" : `Untergeschoss ${g + 1}`, h: up ? from.h : 2500, slab: from.slab || 250 };
  if (up) h.storeys.push(s); else h.storeys.unshift(s); const outer = outerWalls(level(h, from.id)), map = new Map<string, string>(), arc = freshArcs();
  for (const w of h.walls.filter((x) => x.storey === from.id && (all || outer.has(x.id)) && x.h === undefined)) { const id = newId("w"); map.set(w.id, id); h.walls.push({ ...w, id, ...arc(w), storey: s.id, a: { ...w.a }, b: { ...w.b }, ...(up ? {} : { type: "beton200", t: Math.max(200, w.t) }) }); }
  if (up) { for (const o of h.openings.filter((x) => map.has(x.wall) && x.kind === "fenster")) h.openings.push({ ...o, id: newId("o"), wall: map.get(o.wall)! }); for (const r of h.roofs) if (r.storey === from.id) r.storey = s.id; } return s;
}
/** ganzes Geschoss samt Räumen und Einrichtung n-mal darüber setzen (Personen nur einmal); alles darüber rückt hoch */
export function repeatStorey(h: House, id: string, n: number): Storey[] {
  const i = h.storeys.findIndex((s) => s.id === id), src = h.storeys[i], g = h.storeys.findIndex((s) => s.id === h.ground), made: Storey[] = []; if (!src) return made; n = Math.min(n, 80 - h.storeys.length);
  const W = h.walls.filter((w) => w.storey === id), O = new Map(W.map((w) => [w.id, h.openings.filter((o) => o.wall === w.id)])), I = h.items.filter((x) => x.storey === id && !defOf(h, x.def).person), R = h.rooms.filter((r) => r.storey === id), Z = i === g ? [] : h.zones.filter((z) => z.storey === id);
  for (let k = 0; k < n; k++) {
    const s: Storey = { ...src, id: newId("g") }; made.push(s);
    const arc = freshArcs(); for (const w of W) { const wid = newId("w"); h.walls.push({ ...w, id: wid, ...arc(w), storey: s.id, a: { ...w.a }, b: { ...w.b } }); for (const o of O.get(w.id)!) if (i !== g || o.style !== "haus") h.openings.push({ ...o, id: newId("o"), wall: wid }); }
    for (const x of I) { const { planId: _, ...rest } = x; void _; h.items.push({ ...rest, id: newId("m"), storey: s.id }); } for (const r of R) h.rooms.push({ ...r, id: newId("r"), storey: s.id, at: { ...r.at } }); for (const z of Z) h.zones.push({ ...z, id: newId("z"), storey: s.id, pts: z.pts.map((p) => ({ ...p })) });
  }
  h.storeys.splice(i + 1, 0, ...made); const top = made[made.length - 1]; if (top && i + 1 + made.length === h.storeys.length) for (const r of h.roofs) if (r.storey === id) r.storey = top.id;
  // Namen von unten durchzählen, eigene Namen bleiben
  h.storeys.forEach((s, k) => { if (k > g && (made.includes(s) || /^(\d+\. )?Obergeschoss$/.test(s.name))) s.name = h.storeys.length - g > 2 ? `${k - g}. Obergeschoss` : "Obergeschoss"; }); return made;
}
export function removeStorey(h: House, id: string): boolean { if (h.storeys.length < 2) return false; const up = above(h, id), low = below(h, id), to = low ?? up!; for (const r of h.roofs) if (r.storey === id && low) r.storey = low.id; const W = new Set(h.walls.filter((w) => w.storey === id).map((w) => w.id)); h.walls = h.walls.filter((w) => w.storey !== id); h.openings = h.openings.filter((o) => !W.has(o.wall)); for (const k of ["items", "zones", "rooms", "roofs", "dims", "labels", "underlays"] as const) (h[k] as { storey: string }[]) = (h[k] as { storey: string }[]).filter((x) => x.storey !== id) as never; h.storeys = h.storeys.filter((s) => s.id !== id); if (h.ground === id) h.ground = to.id; return true; }
/** Treppe passend zur Geschosshöhe */
export const stairItem = (h: House, d: Def, storey: string, p: Point): Item => ({ ...newItem(d, storey, p), h: storeyOf(h, storey).h });
export { floorHoles };
