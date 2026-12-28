/**
 * Wände zum Aufmaß: Überall, wo die Leitung an einer Wand läuft, um eine Ecke geht oder durch die Wand muss, entsteht
 * eine Wand im Plan, damit man die 3D-Ansicht versteht. Lage und Richtung kommen aus dem Aufmaß, die Wanddicke nur, wenn
 * sie dort angegeben ist. Länge, Höhe und eine offene Dicke sind reine Anschauung (Wall.auto) und gelten nirgends als Maß.
 */
import { PLACEHOLDER_DEVICE_MM } from "../plan/elements";
import { deviceHeight } from "../plan/deviceHeight";
import { add, dist, dot, flat, sub, v3, type V3 } from "./geo";
import { edgesOf } from "./shape";
import { farSide, room, shapes, type Survey } from "./survey";

/** Anschauung, solange nichts gemessen ist (mm) */
export const SHOW = { thickness: 120, height: 2500, margin: 500 } as const;
export interface AutoWall { id: string; /** vier Ecken in der Draufsicht */ points: { x: number; y: number }[]; base: number; top: number; /** Mitte der Durchbrüche */ holes: V3[]; /** Wand eines aufgenommenen Raums: Richtung nach außen und gemessene Länge (mm) */ room?: { out: V3; len: number; typed?: boolean }; /** Raumwände, die hier stehen: Raum, Nummer der Wand, ihre erste Ecke und ihre Richtung */ of?: { shape: string; i: number; a: V3; u: V3 }[] }
interface W { id: string; n: V3; u: V3; /** Lage der Wandfläche auf der Seite von n */ c: number; t: number | null; /** Durchbruch mit offener Dicke: beide Seiten liegen auf derselben Fläche */ thin: boolean; lo: number; hi: number; end: [number | null, number | null]; base: number; top: number; holes: V3[]; room?: AutoWall["room"]; of?: AutoWall["of"] }

/** gleiche Richtung (5°) und gleiche Fläche (mm) */
const SAME_DIR = 0.996, SAME_PLANE = 80, NEAR = 3000, /** so weit darf die Wand eines aufgenommenen Raums neben der Wand liegen, an der die Leitung läuft */ SAME_ROOM = 250;

export function autoWalls(s: Survey): AutoWall[] {
  const out: W[] = [];
  const holes = s.holes.filter((h) => h.surf.kind === "wand");
  const floor = (id: string) => room(s, id).floor;
  const on = (w: W, n: V3, p: V3): boolean => { const k = dot(w.n, n), d = dot(w.n, p) - w.c; return (k > SAME_DIR && Math.abs(d) < SAME_PLANE) || (k < -SAME_DIR && Math.abs(d + (w.t ?? 0)) < SAME_PLANE); };
  const touch = (w: W, p: V3, side: number, up: number) => { const x = dot(w.u, p); w.lo = Math.min(w.lo, x - side); w.hi = Math.max(w.hi, x + side); w.top = Math.max(w.top, p.z + up); };
  const wallAt = (key: string, nn: V3, a: V3, b: V3, roomId: string): W => {
    const n = flat(nn)!, f = floor(roomId) ?? Math.min(a.z, b.z, 0);
    let w = out.find((x) => { const p = dot(x.u, a), q = dot(x.u, b); return on(x, n, a) && Math.max(p, q) > x.lo - NEAR && Math.min(p, q) < x.hi + NEAR; });
    if (!w) {
      const u = v3(-n.y, n.x, 0);
      w = { id: `wand-${key}`, n, u, c: dot(n, a), t: null, thin: false, lo: Infinity, hi: -Infinity, end: [null, null], base: f, top: f + SHOW.height, holes: [] };
      // Durchbrüche in dieser Wand, von welcher Seite auch immer gebohrt
      for (const h of holes) {
        const k = dot(n, h.surf.n), d = dot(n, h.p) - w.c, t = h.thickness;
        if (!(k > SAME_DIR ? Math.abs(d) < SAME_PLANE : k < -SAME_DIR && Math.abs(d + (t ?? 0)) < SAME_PLANE)) continue;
        if (t === null) w.thin = w.t === null; else { w.t ??= t; w.thin = false; }
      }
      out.push(w);
    }
    w.base = Math.min(w.base, f);
    touch(w, a, 0, 300); touch(w, b, 0, 300);
    return w;
  };
  for (const r of s.runs) {
    let last: { w: W; dir: V3; n: V3 } | null = null;
    r.legs.forEach((l, i) => {
      const a = i ? r.legs[i - 1].to : r.start, d = flat(sub(l.to, a));
      if (l.surf.kind !== "wand" || l.through || dist(a, l.to) < 1) { last = null; return; }
      const w = wallAt(`${r.id}-${i}`, l.surf.n, a, l.to, r.room), n = flat(l.surf.n)!;
      if (last && last.w !== w && d && dot(n, last.n) < SAME_DIR) {
        // Ecke: beide Wände treffen sich genau hier; innen deckt die erste die Dicke der zweiten mit ab
        const inner = dot(d, last.n) > 0, A = last.w, sa = Math.sign(dot(A.u, last.dir)) || 1, sb = -(Math.sign(dot(w.u, d)) || 1);
        A.end[sa > 0 ? 1 : 0] = dot(A.u, a) + (inner ? sa * (w.t ?? SHOW.thickness) : 0);
        w.end[sb > 0 ? 1 : 0] = dot(w.u, a);
      }
      last = d ? { w, dir: d, n } : last && last.w === w ? last : null;
    });
  }
  // geht die Leitung geradeaus durch eine Querwand, läuft sie an ihr nicht entlang: die Wand steht trotzdem da
  for (const h of holes) if (!out.some((x) => on(x, h.surf.n, h.p))) wallAt(h.id, h.surf.n, h.p, h.p, h.room);
  for (const g of s.devices) {
    if (g.surf.kind !== "wand" || !flat(g.surf.n)) continue;
    const w = out.find((x) => on(x, g.surf.n, g.p)), ph = PLACEHOLDER_DEVICE_MM[g.kind];
    if (w) touch(w, g.p, ph.w / 2 - SHOW.margin / 2, deviceHeight(g.kind, ph.w, ph.h) + 150);
  }
  for (const h of holes) { const w = out.find((x) => on(x, h.surf.n, h.p)); if (w) { touch(w, h.p, 0, 300); const q = farSide(h, h.thickness); w.holes.push(v3((h.p.x + q.x) / 2, (h.p.y + q.y) / 2, h.p.z)); } }
  // Aufgenommene Räume: Wo schon eine Wand mit Leitung steht, gilt deren Lage und der Raum gibt Länge und Höhe vor
  const plain: AutoWall[] = [], used = new Set<W>();
  const pairs: { w: AutoWall; a: V3; b: V3; u: V3; out: V3; t: number; /** Raumecken ohne Zuschlag an den Außenecken */ in: V3[] }[] = [];
  for (const x of shapes(s)) edgesOf(x).forEach((e, i) => {
    const h = x.height ?? SHOW.height, base = e.a.z, len = dist(e.a, e.b), side = e.convex.map((c) => (c ? SHOW.thickness : 0)), mid = add(e.a, sub(e.b, e.a), 0.5);
    const w = out.find((y) => { const k = dot(y.n, e.out), d = dot(y.n, mid) - y.c, p = dot(y.u, e.a), q = dot(y.u, e.b); return Math.abs(k) > 0.98 && Math.min(Math.abs(d), Math.abs(d + (y.t ?? 0))) < SAME_ROOM && Math.max(p, q) > y.lo && Math.min(p, q) < y.hi; });
    const of = { shape: x.id, i, a: e.a, u: flat(sub(e.b, e.a))! };
    // Eingetippte Wände bleiben, wo sie sind, auch wenn die Leitung ein paar Millimeter davor läuft. Von ihr kommen nur Dicke und Durchbrüche
    if (w && x.typed) used.add(w);
    else if (w) {
      const p = dot(w.u, e.a), q = dot(w.u, e.b), up = p < q, lo = Math.min(p, q) - side[up ? 0 : 1], hi = Math.max(p, q) + side[up ? 1 : 0];
      // von beiden Seiten gezeigt: Die Wand reicht so weit, wie einer der beiden Räume an ihr entlanggeht
      w.end = w.room && w.end[0] !== null && w.end[1] !== null ? [Math.min(w.end[0], lo), Math.max(w.end[1], hi)] : [lo, hi]; (w.of ??= []).push(of); w.lo = Math.max(w.lo, lo); w.hi = Math.min(w.hi, hi); if (x.height !== null) w.top = Math.max(base + h, ...w.holes.map((g) => g.z + 200)); w.room = { out: e.out, len }; return;
    }
    const u = flat(sub(e.b, e.a))!, a = add(e.a, u, -side[0]), b = add(e.b, u, side[1]), known = x.thick?.[i] ?? null, drill = w ? w.holes.filter((q) => dot(q, u) > dot(e.a, u) - 1 && dot(q, u) < dot(e.b, u) + 1) : [], t = known ?? w?.t ?? SHOW.thickness, R = (p: V3) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
    // Zwei Räume teilen sich diese Wand: Sie steht nur einmal da und reicht so weit wie beide zusammen
    const twin = known === null ? undefined : pairs.find((y) => dot(y.out, e.out) < -0.999 && y.t === t && Math.abs(dot(y.out, sub(e.a, y.a)) - t) < 5 && Math.max(dot(y.u, a), dot(y.u, b)) > dot(y.u, y.a) && Math.min(dot(y.u, a), dot(y.u, b)) < dot(y.u, y.b));
    if (twin) {
      const q = [twin.a, twin.b, a, b].map((p) => dot(twin.u, sub(p, twin.a))), A = add(twin.a, twin.u, Math.min(...q)), B = add(twin.a, twin.u, Math.max(...q)); twin.a = A; twin.b = B; twin.in.push(e.a, e.b); const span = twin.in.map((p) => dot(twin.u, p));
      Object.assign(twin.w, { points: [R(A), R(B), R(add(B, twin.out, t)), R(add(A, twin.out, t))], top: Math.max(twin.w.top, base + h, ...drill.map((g) => g.z + 200)), room: { ...twin.w.room!, len: Math.max(...span) - Math.min(...span) }, holes: [...twin.w.holes, ...drill.filter((g) => !twin.w.holes.some((o) => dist(o, g) < 1))], of: [...twin.w.of!, of] }); return;
    }
    plain.push({ id: `wand-${x.id}-${i}`, points: [R(a), R(b), R(add(b, e.out, t)), R(add(a, e.out, t))], base, top: Math.max(base + h, ...drill.map((g) => g.z + 200)), holes: drill, room: { out: e.out, len, ...(x.typed ? { typed: true } : {}) }, of: [of] });
    if (known !== null) pairs.push({ w: plain[plain.length - 1], a, b, u, out: e.out, t, in: [e.a, e.b] });
  });
  return [...out.filter((w) => !used.has(w)).map((w) => {
    // eine Ecke begrenzt die Wand, außer es ist dahinter noch etwas gemessen
    const [e0, e1] = w.end, lo = e0 !== null && e0 <= w.lo + SAME_PLANE ? e0 : w.lo - SHOW.margin, hi = e1 !== null && e1 >= w.hi - SAME_PLANE ? e1 : w.hi + SHOW.margin;
    const t = w.t ?? SHOW.thickness, f = w.c + (w.thin ? t / 2 : 0), at = (x: number, y: number) => { const p = add(add(v3(0, 0, 0), w.u, x), w.n, y); return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }; };
    return { id: w.id, points: [at(lo, f), at(hi, f), at(hi, f - t), at(lo, f - t)], base: w.base, top: w.top, holes: w.holes, ...(w.room ? { room: w.room } : {}), ...(w.of ? { of: w.of } : {}) };
  }), ...plain];
}
