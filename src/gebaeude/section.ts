/** Schnitt durchs Gebäude: was die Ebene trifft (Wände, Decken, Dach, Gelände), dazu Höhen und Räume. Reine Rechnung */
import type { Point } from "../viewport";
import { pointInPolygon } from "../plan/polygon";
import { floorHoles, inRoom, isStair, level, openingSpans, outerWalls, terrain, toWall, underRoof, roofFaces, roofLocal, roofTop, faceZ, roofDrop, wallQuad, wallTop } from "./geo";
import { clearHeight, elevation, wallLen, type House } from "./model";

export type SecDir = "s" | "o";
/** u = Weg nach rechts im Bild, z = Höhe über Fußboden Erdgeschoss */
export interface UZ { u: number; z: number }
export interface Section { dir: SecDir; at: number; u0: number; u1: number; z0: number; z1: number; solid: { kind: "wand" | "decke" | "dach"; pts: UZ[]; hatch?: string }[]; open: { u0: number; u1: number; z0: number; z1: number; window: boolean }[]; ground: UZ[]; levels: { z: number; name: string; h: number }[]; rooms: { name: string; u: number; z: number; clear: number }[]; top: number }
/** Punkt im Grundriss zu einer Stelle im Schnitt */
export const secPoint = (dir: SecDir, at: number, u: number): Point => (dir === "s" ? { x: u, y: at } : { x: at, y: u });
const U = (dir: SecDir, p: Point) => (dir === "s" ? p.x : p.y), D = (dir: SecDir, p: Point) => (dir === "s" ? p.y : p.x);

/** Strecken, auf denen die Schnittlinie in einer Fläche liegt */
export function spansIn(P: Point[], dir: SecDir, at: number): [number, number][] {
  const X: number[] = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], da = D(dir, a) - at, db = D(dir, b) - at; if (da > 0 !== db > 0) X.push(U(dir, a) + ((U(dir, b) - U(dir, a)) * da) / (da - db)); }); X.sort((a, b) => a - b); const out: [number, number][] = []; for (let i = 0; i + 1 < X.length; i += 2) if (X[i + 1] - X[i] > 1) out.push([X[i], X[i + 1]]); return out;
}
const minus = (A: [number, number][], B: [number, number][]): [number, number][] => B.reduce((L, [c, d]) => L.flatMap(([a, b]): [number, number][] => (d <= a || c >= b ? [[a, b]] : ([[a, c], [d, b]] as [number, number][]).filter(([x, y]) => y - x > 1))), A);
const merge = (A: [number, number][]): [number, number][] => { const L = [...A].sort((a, b) => a[0] - b[0]), out: [number, number][] = []; for (const s of L) { const e = out[out.length - 1]; if (e && s[0] <= e[1] + 2) e[1] = Math.max(e[1], s[1]); else out.push([s[0], s[1]]); } return out; };

/** gute Stelle für den Schnitt: durch die Treppe oder die Mitte, aber nicht längs durch eine Wand */
export function goodCut(h: House, dir: SecDir): number {
  const W = h.walls.filter((w) => w.h === undefined), Q = W.flatMap((w) => [D(dir, w.a), D(dir, w.b)]), st = h.items.find((i) => isStair(i.def)), mid = st ? D(dir, st) : Q.length ? (Math.min(...Q) + Math.max(...Q)) / 2 : 0;
  let best = mid, s0 = Infinity; for (let d = -2000; d <= 2000; d += 125) { const at = mid + d + 7; let along = 0; for (const w of W) for (const [a, b] of spansIn(wallQuad(w), dir, at)) if (b - a > 900) along += b - a; const s = along * 4 + Math.abs(d) * (st ? 3 : 1); if (s < s0) { s0 = s; best = at; } } return best;
}

export function section(h: House, dir: SecDir, at: number): Section {
  const solid: Section["solid"] = [], open: Section["open"] = [], levels: Section["levels"] = [], rooms: Section["rooms"] = [];
  h.storeys.forEach((s, i) => {
    const z = elevation(h, s.id), lv = level(h, s.id), out = outerWalls(lv), under = underRoof(h, s.id), up = h.storeys[i + 1], lvUp = up ? level(h, up.id) : null; levels.push({ z, name: s.name, h: s.h });
    for (const w of h.walls) {
      if (w.storey !== s.id) continue; for (const [a, b] of spansIn(wallQuad(w), dir, at)) {
        const pa = secPoint(dir, at, a), pb = secPoint(dir, at, b), T = wallTop(h, w, out.has(w.id), pa, pb, under), m = toWall(w, secPoint(dir, at, (a + b) / 2)), L = wallLen(w), low = i && !within(level(h, h.storeys[i - 1].id).outline, secPoint(dir, at, (a + b) / 2)) ? -s.slab : 0;
        const cap = (u: number) => { const d = u - a; let k = 0; while (k < T.length - 2 && T[k + 1][0] < d) k++; const [x0, y0] = T[k], [x1, y1] = T[k + 1]; const v = x1 - x0 < 1e-6 ? y1 : y0 + ((y1 - y0) * (d - x0)) / (x1 - x0); return lvUp && w.h === undefined && within(lvUp.outline, secPoint(dir, at, u)) ? Math.min(v, s.h - (up?.slab ?? 0)) : v; };
        const O = b - a > w.t * 4 ? [] : h.openings.filter((o) => { if (o.wall !== w.id) return false; const q = openingSpans(w, o); return m.s > Math.max(0, q.a) && m.s < Math.min(L, q.b); }), strip = (z0: number, top?: number) => { const us = [a, ...T.slice(1, -1).map((t) => a + t[0]), b], tp = us.map((u) => ({ u, z: z + (top === undefined ? cap(u) : Math.min(top, cap(u))) })); if (Math.max(...tp.map((p) => p.z)) - (z + z0) > 5) solid.push({ kind: "wand", hatch: w.type, pts: [{ u: a, z: z + z0 }, { u: b, z: z + z0 }, ...tp.reverse()] }); };
        const o = O[0]; if (!o) strip(low); else { if (o.sill > 0 || low) strip(low, o.sill); strip(o.sill + o.h); open.push({ u0: a, u1: b, z0: z + o.sill, z1: z + Math.min(o.sill + o.h, cap((a + b) / 2)), window: o.kind === "fenster" }); }
      }
    }
    const holes = floorHoles(h, s.id).flatMap((o) => spansIn(o, dir, at)); for (const [a, b] of minus(merge(lv.outline.flatMap((o) => spansIn(o, dir, at))), holes)) solid.push({ kind: "decke", pts: [{ u: a, z: z - s.slab }, { u: b, z: z - s.slab }, { u: b, z }, { u: a, z }] });
    for (const r of lv.rooms) { const S = spansIn(r.pts, dir, at).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0]; if (!S || S[1] - S[0] < 900) continue; const u = (S[0] + S[1]) / 2, p = secPoint(dir, at, u); if (!inRoom(r, p)) continue; const f = under(p), c = Math.min(clearHeight(h, s.id), Number.isFinite(f) ? f : Infinity); if (c < 1300) continue; rooms.push({ name: r.name, u, z: z + Math.min(1350, c * 0.5), clear: c }); }
  });
  // Dach: Oberkante und Unterkante entlang der Linie
  for (const r of h.roofs) {
    const F = roofFaces(r), z = elevation(h, r.storey), all = F.flatMap((f) => f.pts), R = Math.hypot(Math.max(...all.map((p) => Math.abs(p.x))), Math.max(...all.map((p) => Math.abs(p.y)))), c = U(dir, r), N = Math.ceil((2 * R) / 60); let run: { u: number; t: number; b: number }[] = [];
    const flush = () => { if (run.length > 1) { const keep = run.filter((p, i) => !i || i === run.length - 1 || Math.abs(run[i - 1].t + run[i + 1].t - 2 * p.t) > 0.5 || Math.abs(run[i - 1].b + run[i + 1].b - 2 * p.b) > 0.5); solid.push({ kind: "dach", pts: [...keep.map((p) => ({ u: p.u, z: z + p.b })), ...[...keep].reverse().map((p) => ({ u: p.u, z: z + p.t }))] }); } run = []; };
    for (let i = 0; i <= N; i++) { const u = c - R + (2 * R * i) / N, p = secPoint(dir, at, u), t = roofTop(r, p, F); if (t === null) { flush(); continue; } const q = roofLocal(r, p); let b = Infinity; for (const f of F) b = Math.min(b, faceZ(f, q) - roofDrop(r, f)); run.push({ u, t, b }); } flush();
  }
  const P = solid.flatMap((s) => s.pts), us = P.map((p) => p.u), zs = P.map((p) => p.z), u0 = P.length ? Math.min(...us) : 0, u1 = P.length ? Math.max(...us) : 10000, Z = terrain(h), ground: UZ[] = []; for (let k = 0; k <= 60; k++) { const u = u0 - 4000 + ((u1 - u0 + 8000) * k) / 60; ground.push({ u, z: Z(secPoint(dir, at, u)) }); }
  const top = P.length ? Math.max(...zs) : 0; return { dir, at, u0, u1, z0: Math.min(P.length ? Math.min(...zs) : 0, ...ground.map((g) => g.z)), z1: top, solid, open, ground, levels, rooms, top };
}
function within(O: Point[][], p: Point): boolean { return O.some((o) => pointInPolygon(p, o)); }
