/** Gemeinsames für fremde Pläne (IFC und DXF): rohe Wände zusammenführen, Ecken schließen und als Gebäude aufbauen */
import { newId, type House, type Opening, type OpeningKind, type Wall } from "./model";
import type { Point } from "../viewport";
import { WALL_TYPES, thicknessOf } from "./wallTypes";
import { level, outerWalls } from "./geo";
import { norm, useOf } from "./smart";
import type { RoomUse } from "./model";

/** „Büro 2“ ist ein Büro: Nutzung aus dem Namen, wenn sie klar ist */
export const named = (n: string): { use?: RoomUse } => { const use = useOf(norm(n)); return use ? { use } : {}; };

export interface RawHole { /** Mitte ab a */ s: number; w: number; h: number; sill: number; kind: OpeningKind }
export interface RawWall { a: Point; b: Point; t: number; h?: number; arc?: string; holes: RawHole[] }

const unit = (w: { a: Point; b: Point }) => { const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }; return { u, n: { x: -u.y, y: u.x }, L }; };
const at = (w: RawWall, p: Point) => { const { u, n } = unit(w), x = p.x - w.a.x, y = p.y - w.a.y; return { s: x * u.x + y * u.y, off: x * n.x + y * n.y }; };

/** Wandschichten, die als einzelne Wände nebeneinander liegen (Mauerwerk, Dämmung, Putz), werden eine Wand */
export function mergeLayers(L: RawWall[]): RawWall[] {
  const W = [...L].sort((p, q) => q.t - p.t), out: RawWall[] = [];
  for (const w of W) {
    const host = w.arc ? undefined : out.find((o) => {
      if (o.arc) return false; const x = unit(o), y = unit(w); if (Math.abs(x.u.x * y.u.y - x.u.y * y.u.x) > 0.01) return false;
      const A = at(o, w.a), B = at(o, w.b), lo = Math.min(A.s, B.s), hi = Math.max(A.s, B.s), over = Math.min(hi, x.L) - Math.max(lo, 0), gap = Math.abs(A.off) - (o.t + w.t) / 2;
      return over > 0.75 * Math.max(x.L, y.L) && gap < 45 && Math.abs(A.off) + (o.t + w.t) / 2 <= 700;
    });
    if (!host) { out.push({ ...w, holes: [...w.holes] }); continue; }
    const { n, u, L: len } = unit(host), off = at(host, w.a).off, lo = Math.min(-host.t / 2, off - w.t / 2), hi = Math.max(host.t / 2, off + w.t / 2), m = (lo + hi) / 2;
    for (const o of w.holes) { const p = unit(w), s = at(host, { x: w.a.x + p.u.x * o.s, y: w.a.y + p.u.y * o.s }).s; if (s > 0 && s < len && !host.holes.some((q) => Math.abs(q.s - s) < (q.w + o.w) / 2 && Math.abs(q.sill - o.sill) < 600)) host.holes.push({ ...o, s }); }
    host.a = { x: host.a.x + n.x * m, y: host.a.y + n.y * m }; host.b = { x: host.a.x + u.x * len, y: host.a.y + u.y * len }; host.t = hi - lo; if (host.h && w.h) host.h = Math.max(host.h, w.h);
  }
  return out;
}

/** Wandenden an die Achse der Nachbarwand legen, damit Räume dicht sind */
export function closeCorners(L: RawWall[]): void {
  const B = L.map((w) => ({ ...w, ...unit(w) })), moves: { w: RawWall; end: "a" | "b"; p: Point }[] = [];
  L.forEach((w, i) => {
    if (w.arc) return; const me = B[i];
    for (const end of ["a", "b"] as const) {
      const e = me[end], dir = end === "a" ? -1 : 1; let best: { p: Point; d: number } | null = null;
      B.forEach((o, j) => {
        if (i === j) return; const cr = me.u.x * o.u.y - me.u.y * o.u.x; if (Math.abs(cr) < 0.12) return;
        const k = ((o.a.x - e.x) * o.u.y - (o.a.y - e.y) * o.u.x) / cr, p = { x: e.x + me.u.x * k, y: e.y + me.u.y * k }, along = k * dir, r = o.t / 2 / Math.abs(cr) + 90;
        if (along > r || along < -r - (Math.abs(cr) < 0.9 ? o.t : 0)) return; const s = (p.x - o.a.x) * o.u.x + (p.y - o.a.y) * o.u.y, ex = me.t / 2 / Math.abs(cr) + 90; if (s < -ex || s > o.L + ex) return;
        if (!best || Math.abs(k) < best.d) best = { p, d: Math.abs(k) };
      });
      if (best) moves.push({ w, end, p: (best as { p: Point }).p });
    }
  });
  for (const { w, end, p } of moves) { if (end === "a") { const { u } = unit(w), d = (p.x - w.a.x) * u.x + (p.y - w.a.y) * u.y; for (const o of w.holes) o.s -= d; } w[end] = p; }
}

const nearest = (t: number, outer: boolean): string => {
  let best = outer ? "ks-wdvs" : "ks115", d = Infinity; for (const [id, T] of Object.entries(WALL_TYPES)) { if (T.group !== (outer ? "Außenwand" : "Innenwand")) continue; const q = Math.abs(thicknessOf(id) - t); if (q < d - 0.5) { d = q; best = id; } } return best;
};
/** Fensterart nach der Größe */
export const styleOf = (o: Pick<RawHole, "kind" | "w" | "h" | "sill">, outer: boolean): string => {
  if (o.kind === "durchgang") return o.w > 1500 ? "breit" : "offen"; if (o.kind === "tor") return o.w > 3200 && o.h > 2600 ? "hallentor" : "sektional";
  if (o.kind === "tuer") return outer ? (o.w > 1400 ? "hausseite" : "haus") : o.w > 1300 ? "doppel" : "glatt";
  if (o.w > 3200) return "band"; if (o.sill < 200 && o.h > 1700) return o.w > 1300 ? "boden2" : "boden1"; return o.w > 1900 ? "3fl" : o.w > 1200 ? "2fl" : o.w < 450 ? "fest" : "1fl";
};

/** Wände mit Öffnungen in ein Geschoss setzen */
export function placeWalls(h: House, storey: string, L: RawWall[]): { walls: Wall[]; openings: number } {
  closeCorners(L); const made: { w: Wall; r: RawWall }[] = []; let openings = 0;
  for (const r of L) {
    if (Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y) < 60) continue; const t = Math.round(Math.max(20, r.t));
    const w: Wall = { id: newId("w"), storey, a: { x: Math.round(r.a.x), y: Math.round(r.a.y) }, b: { x: Math.round(r.b.x), y: Math.round(r.b.y) }, t, type: "ks115", ...(r.h ? { h: Math.round(r.h) } : {}), ...(r.arc ? { arc: r.arc } : {}) }; h.walls.push(w); made.push({ w, r });
  }
  const out = outerWalls(level(h, storey));
  for (const { w, r } of made) {
    const outer = out.has(w.id) && w.t >= 150; w.type = nearest(w.t, outer); const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), used: [number, number][] = [];
    for (const o of [...r.holes].sort((p, q) => q.w - p.w)) {
      const width = Math.round(Math.min(o.w, len - 20)), s = Math.round(Math.max(width / 2, Math.min(len - width / 2, o.s))); if (width < 200 || o.h < 150 || used.some(([a, b]) => s - width / 2 < b - 5 && s + width / 2 > a + 5)) continue;
      used.push([s - width / 2, s + width / 2]); const op: Opening = { id: newId("o"), wall: w.id, kind: o.kind, style: styleOf(o, outer), s, w: width, h: Math.round(o.h), sill: Math.round(Math.max(0, o.sill)), flip: 0 }; h.openings.push(op); openings++;
    }
  }
  return { walls: made.map((m) => m.w), openings };
}
