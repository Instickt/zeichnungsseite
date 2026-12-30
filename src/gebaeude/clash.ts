/** Kollisionen: findet alles, was ineinander liegt oder sich im Weg steht, und schlägt eine Lösung vor */
import type { Point } from "../viewport";
import { defOf, itemName, opsOf, shapeKey } from "./catalog";
import { solidsOf, type Solid } from "./kit";
import { axis, dist, floorHoles, isStair, itemQuad, itemWorld, level, onWall, openingSpans, outerWalls, overlap, segDist, stair, underRoof, wallQuad } from "./geo";
import { above, clearHeight, elevation, storeyOf, wallLen, type House, type Item, type Opening, type PlanLine, type Wall } from "./model";
import { openingName, swing } from "./openings";

export interface Fix { label: string; run: (h: House) => void }
export interface Clash {
  id: string; level: "fehler" | "hinweis"; title: string; text: string;
  /** beteiligte Bauteile, das erste wird beim Beheben verschoben */ ids: string[];
  storey: string; at: { x: number; y: number; z: number }; fix?: Fix;
}
interface Box { it: Item; q: Point[]; z0: number; z1: number; c: Point; r: number; stair?: boolean; solids?: { q: Point[]; z0: number; z1: number }[] }

/** kürzester Weg, um a aus b herauszuschieben (Vektor für a); null = berühren sich nicht */
export function mtv(a: Point[], b: Point[]): Point | null {
  let best = Infinity, v: Point = { x: 0, y: 0 };
  for (const P of [a, b]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], l = Math.hypot(q.x - p.x, q.y - p.y); if (l < 1e-6) continue;
    const n = { x: (q.y - p.y) / l, y: -(q.x - p.x) / l }, A = a.map((c) => c.x * n.x + c.y * n.y), B = b.map((c) => c.x * n.x + c.y * n.y), l1 = Math.max(...B) - Math.min(...A), l2 = Math.max(...A) - Math.min(...B);
    if (l1 <= 0 || l2 <= 0) return null;
    if (l1 < best) { best = l1; v = { x: n.x * l1, y: n.y * l1 }; } if (l2 < best) { best = l2; v = { x: -n.x * l2, y: -n.y * l2 }; }
  }
  return v;
}
const EPS = 12;
const solidCache = new Map<string, Solid[]>();
const shapeOf = (h: House, it: Item): Solid[] => { const k = shapeKey(it); let s = solidCache.get(k); if (!s) { s = solidsOf(opsOf(h, it)); if (solidCache.size > 2000) solidCache.clear(); solidCache.set(k, s); } return s; };
const boxOf = (h: House, it: Item): Box => {
  const z = elevation(h, it.storey) + it.z, q = itemQuad(it), b: Box = { it, q, z0: z, z1: z + it.h, c: { x: it.x, y: it.y }, r: Math.hypot(it.w, it.d) / 2 };
  // Treppe: Platz unter den Stufen bleibt nutzbar, darüber braucht man Kopfhöhe
  if ((b.stair = isStair(it.def))) b.solids = stair(it).treads.map((t) => ({ q: t.pts.map((p) => itemWorld(it, p)), z0: z + t.z - 260, z1: z + t.z + 1900 }));
  return b;
};
const seat = /stuhl|hocker|sessel-|bank$|barhocker/, table = /tisch|insel|theke|essgruppe|arbeitsplatz|werkbank/;
/** dürfen diese Sachen ineinander stehen? (Stuhl unter dem Tisch, Teppich, Person) */
function allowed(h: House, a: Item, b: Item): boolean {
  const A = defOf(h, a.def), B = defOf(h, b.def); if (A.flat || B.flat || A.person || B.person) return true;
  return (seat.test(a.def) && table.test(b.def)) || (seat.test(b.def) && table.test(a.def));
}
type Piece = { q: Point[]; z0: number; z1: number };
const fine = (h: House, b: Box): Piece[] => (b.solids ??= shapeOf(h, b.it).map((s) => ({ q: s.q.map(([x, y]) => itemWorld(b.it, { x, y })), z0: b.z0 + s.z0, z1: b.z0 + s.z1 })));
/** berühren sich zwei Gegenstände? Rückgabe: wie tief (mm), 0 = nein */
function hits(h: House, a: Box, b: Box): number {
  const z = (p: { z0: number; z1: number }, q: { z0: number; z1: number }) => p.z0 < q.z1 - 8 && p.z1 > q.z0 + 8;
  if (dist(a.c, b.c) > a.r + b.r || (!(a.stair || b.stair) && !z(a, b)) || !overlap(a.q, b.q, EPS)) return 0;
  if (a.stair && b.stair) return a.z1 - 300 > b.z0 && b.z1 - 300 > a.z0 ? 100 : 0;
  let deep = 0; for (const p of fine(h, a)) if (z(p, b) || b.stair) for (const q of fine(h, b)) if (z(p, q) && overlap(p.q, q.q, EPS)) { const v = mtv(p.q, q.q); if (v) deep = Math.max(deep, Math.min(Math.hypot(v.x, v.y), Math.max(EPS, Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0)))); }
  return deep;
}
/** Wandstücke, durch die ein Gegenstand dieser Höhe nicht passt (Öffnungen ausgespart) */
function wallPieces(h: House, w: Wall, z0: number, z1: number): Point[][] {
  const H = w.h ?? storeyOf(h, w.storey).h; if (z0 >= H - 5 || z1 <= 5 || w.type === "trenner") return [];
  const L = wallLen(w), cuts = h.openings.filter((o) => o.wall === w.id && o.sill <= z0 + 25 && o.sill + o.h >= z1 - 25).map((o) => openingSpans(w, o)).sort((a, b) => a.a - b.a), out: Point[][] = []; let s = 0;
  for (const c of [...cuts, { a: L, b: L }]) { if (c.a - s > 5) out.push(wallQuad(w, s, c.a)); s = Math.max(s, c.b); }
  return out;
}
const move = (id: string, v: Point, label = "Zur Seite rücken"): Fix => { const l = Math.hypot(v.x, v.y) || 1, k = (l + 10) / l; return { label, run: (h) => { const it = h.items.find((x) => x.id === id); if (it) { it.x = Math.round(it.x + v.x * k); it.y = Math.round(it.y + v.y * k); } } }; };
const cm = (mm: number): string => `${Math.max(1, Math.round(mm / 10)).toLocaleString("de-DE")} cm`;
/** Drehkreis einer Tür als Vieleck */
export function swingPolys(w: Wall, o: Opening): Point[][] {
  const { u, n } = axis(w), c = onWall(w, o.s), to = (x: number, y: number): Point => ({ x: c.x + u.x * x + n.x * y, y: c.y + u.y * x + n.y * y });
  return swing(o).map(({ hinge: [hx], shut: [sx], open: [, oy], r }) => { const s = Math.sign(sx - hx), t = Math.sign(oy), P = [to(hx, (t * w.t) / 2)]; for (let i = 0; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); P.push(to(hx + s * Math.cos(a) * r, t * Math.max(w.t / 2, Math.sin(a) * r))); } return P; });
}
const lineHalf = (l: PlanLine): number => (l.round ? l.w : Math.max(l.w, l.h)) / 2;
type P3 = [number, number, number];
/** kleinster Abstand zweier Strecken im Raum und die Stelle */
export function segSeg(a: P3, b: P3, c: P3, d: P3): { d: number; at: P3 } {
  const sub = (p: P3, q: P3): P3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p: P3, q: P3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], u = sub(b, a), v = sub(d, c), w = sub(a, c), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), den = A * C - B * B, cl = (x: number) => Math.max(0, Math.min(1, x));
  let s = den > 1e-6 ? cl((B * E - C * D) / den) : 0; const t = C ? cl((B * s + E) / C) : 0; s = A ? cl((B * t - D) / A) : 0;
  const p: P3 = [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s], q: P3 = [c[0] + v[0] * t, c[1] + v[1] * t, c[2] + v[2] * t]; return { d: Math.hypot(...sub(p, q)), at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] };
}

/** Kollisionen eines einzelnen Gegenstands (schnell genug für jede Mausbewegung) */
export function itemClashes(h: House, it: Item): string[] {
  if (defOf(h, it.def).flat || defOf(h, it.def).person) return []; const b = boxOf(h, it), out: string[] = [], fix = defOf(h, it.def).mount;
  for (const o of h.items) if (o.id !== it.id && Math.abs(o.x - it.x) < b.r + 6000 && !allowed(h, it, o) && hits(h, b, boxOf(h, o))) out.push(o.id);
  for (const w of h.walls) if (w.storey === it.storey && Math.abs(w.a.x + w.b.x - 2 * it.x) / 2 < wallLen(w) / 2 + b.r + w.t && wallPieces(h, w, it.z, it.z + it.h).some((p) => { const v = mtv(b.q, p); return v && Math.hypot(v.x, v.y) > (fix === "wand" ? 40 : 20); })) out.push(w.id);
  return out;
}

export function clashes(h: House): Clash[] {
  const out: Clash[] = [], B = h.items.filter((i) => { const d = defOf(h, i.def); return !d.flat && !d.person; }).map((i) => boxOf(h, i)), name = (i: Item) => itemName(h, i);
  const add = (c: Clash): void => { if (out.length < 400) out.push(c); };
  // Gegenstand gegen Gegenstand: nach x sortiert, damit nur Nachbarn verglichen werden
  const S = [...B].sort((a, b) => a.c.x - a.r - (b.c.x - b.r));
  for (let i = 0; i < S.length; i++) for (let k = i + 1; k < S.length && S[k].c.x - S[k].r < S[i].c.x + S[i].r; k++) {
    let a = S[i], b = S[k]; if (allowed(h, a.it, b.it)) continue; const deep = hits(h, a, b); if (!deep) continue;
    if (a.it.w * a.it.d > b.it.w * b.it.d || a.stair) [a, b] = [b, a];
    const v = mtv(a.q, b.q);
    add({ id: `i:${[a.it.id, b.it.id].sort().join(":")}`, level: "fehler", title: `${name(a.it)} steckt in ${name(b.it)}`, text: `Die beiden liegen ${cm(deep)} ineinander.`, ids: [a.it.id, b.it.id], storey: a.it.storey, at: { x: (a.c.x + b.c.x) / 2, y: (a.c.y + b.c.y) / 2, z: Math.max(a.z0, b.z0) }, ...(v ? { fix: move(a.it.id, v) } : {}) });
  }
  for (const st of h.storeys) {
    const lv = level(h, st.id), H = clearHeight(h, st.id), e = elevation(h, st.id), roof = underRoof(h, st.id), its = B.filter((b) => b.it.storey === st.id), hasRooms = lv.rooms.length > 0, up = above(h, st.id);
    for (const b of its) {
      const d = defOf(h, b.it.def), tol = d.mount === "wand" ? 40 : 20;
      for (const w of lv.walls) {
        if (segDist(b.c, w.a, w.b) > b.r + w.t) continue; let v: Point | null = null;
        for (const p of wallPieces(h, w, b.it.z, b.it.z + b.it.h)) { const m = mtv(b.q, p); if (m && Math.hypot(m.x, m.y) > tol && (!v || Math.hypot(m.x, m.y) > Math.hypot(v.x, v.y))) v = m; }
        if (v) { add({ id: `w:${b.it.id}:${w.id}`, level: "fehler", title: `${name(b.it)} steckt in der Wand`, text: `${cm(Math.hypot(v.x, v.y))} tief in der Wand.`, ids: [b.it.id, w.id], storey: st.id, at: { ...b.c, z: b.z0 }, fix: move(b.it.id, v, "Vor die Wand rücken") }); break; }
      }
      const inside = hasRooms && lv.rooms.some((r) => overlap(b.q, r.pts.length === 4 ? r.pts : b.q)) && lv.outline.length > 0 && lv.rooms.some((r) => ptIn(b.c, r.pts)), top = b.it.z + b.it.h;
      if (!inside || b.stair) continue;
      if (up && top > H + 5 && !floorHoles(h, up.id).some((q) => ptIn(b.c, q))) add({ id: `h:${b.it.id}`, level: "fehler", title: `${name(b.it)} ragt in die Decke`, text: `Lichte Raumhöhe ${cm(H)}, gebraucht werden ${cm(top)}.`, ids: [b.it.id], storey: st.id, at: { ...b.c, z: e + H }, fix: d.mount === "boden" ? undefined : { label: "Unter die Decke setzen", run: (x) => { const i = x.items.find((q) => q.id === b.it.id); if (i) i.z = Math.max(0, Math.round(H - i.h)); } } });
      if (roof.any) { const free = Math.min(...b.q.map(roof)); if (top > free + 15) add({ id: `d:${b.it.id}`, level: "fehler", title: `${name(b.it)} ragt in die Dachschräge`, text: `An dieser Stelle sind nur ${cm(Math.max(0, free))} Höhe frei.`, ids: [b.it.id], storey: st.id, at: { ...b.c, z: e + b.it.z } }); }
    }
    // Türen und Fenster
    for (const w of lv.walls) {
      const L = wallLen(w), O = h.openings.filter((o) => o.wall === w.id).sort((a, b) => a.s - b.s);
      O.forEach((o, i) => {
        const p = onWall(w, o.s), at = { ...p, z: e + o.sill + o.h / 2 }, N = openingName(o);
        for (const q of O.slice(i + 1)) if (q.s - q.w / 2 < o.s + o.w / 2 - 5 && o.sill < q.sill + q.h && q.sill < o.sill + o.h) add({ id: `o:${o.id}:${q.id}`, level: "fehler", title: `${N} und ${openingName(q)} überschneiden sich`, text: "Zwei Öffnungen liegen an derselben Stelle der Wand.", ids: [q.id, o.id], storey: st.id, at, ...(o.s + o.w / 2 + q.w + 60 < L ? { fix: { label: "Auseinanderrücken", run: (x: House) => { const t = x.openings.find((k) => k.id === q.id); if (t) t.s = Math.round(o.s + o.w / 2 + q.w / 2 + 60); } } } : {}) });
        if (o.s - o.w / 2 < -5 || o.s + o.w / 2 > L + 5) add({ id: `l:${o.id}`, level: "fehler", title: `${N} ragt über das Wandende`, text: o.w > L ? "Die Öffnung ist breiter als die Wand." : "Die Öffnung passt an dieser Stelle nicht ganz in die Wand.", ids: [o.id, w.id], storey: st.id, at, ...(o.w < L - 20 ? { fix: { label: "In die Wand schieben", run: (x: House) => { const t = x.openings.find((k) => k.id === o.id); if (t) t.s = Math.round(Math.max(o.w / 2 + 10, Math.min(L - o.w / 2 - 10, o.s))); } } } : {}) });
        if (o.sill + o.h > (w.h ?? st.h) + 5) add({ id: `t:${o.id}`, level: "fehler", title: `${N} ist höher als die Wand`, text: `Oberkante ${cm(o.sill + o.h)}, Wandhöhe ${cm(w.h ?? st.h)}.`, ids: [o.id], storey: st.id, at });
        for (const poly of swingPolys(w, o)) for (const b of its) {
          if (b.it.z > o.h || b.z1 - e < 60 || dist(b.c, p) > b.r + o.w * 1.3 || defOf(h, b.it.def).mount === "decke") continue; if (!overlap(b.q, poly, 40) || !fine(h, b).some((t) => t.z0 - e < 1900 && t.z1 - e > 60 && overlap(t.q, poly, 40))) continue;
          add({ id: `s:${o.id}:${b.it.id}`, level: "hinweis", title: `${N} schlägt an ${name(b.it)}`, text: "Die Tür lässt sich nicht ganz öffnen.", ids: [o.id, b.it.id], storey: st.id, at: { ...p, z: e + 1000 }, fix: { label: "Tür andersherum öffnen", run: (x) => { const t = x.openings.find((k) => k.id === o.id); if (!t) return; const was = t.flip; for (const f of [was ^ 1, was ^ 2, was ^ 3]) { t.flip = f; if (!swingPolys(w, t).some((g) => its.some((k) => k.it.z < t.h && defOf(x, k.it.def).mount !== "decke" && !k.stair && overlap(k.q, g, 40)))) return; } t.flip = was ^ 2; } } });
        }
        // Tür endet an einer Wand
        for (const poly of swingPolys(w, o)) for (const x of lv.walls) if (x !== w && x.type !== "trenner" && (x.h ?? 9e9) > 900 && dist(p, x.a) + dist(p, x.b) < wallLen(x) + 3 * o.w) for (const piece of wallPieces(h, x, 0, 1000)) { const m = mtv(poly, piece); if (m && Math.hypot(m.x, m.y) > 160) add({ id: `sw:${o.id}:${x.id}`, level: "hinweis", title: `${N} schlägt gegen eine Wand`, text: "Der Türflügel hat dort keinen Platz.", ids: [o.id, x.id], storey: st.id, at: { ...p, z: e + 1000 }, fix: { label: "Anschlag wechseln", run: (hh) => { const t = hh.openings.find((k) => k.id === o.id); if (t) t.flip ^= 1; } } }); }
      });
    }
    // doppelte Wände
    lv.walls.forEach((a, i) => { for (const b of lv.walls.slice(i + 1)) { const A = axis(a), C = axis(b); if (Math.abs(A.u.x * C.u.y - A.u.y * C.u.x) > 0.02 || !overlap(wallQuad(a), wallQuad(b), 20)) continue; const m = mtv(wallQuad(a), wallQuad(b)); if (!m || Math.hypot(m.x, m.y) < 25 || Math.min(A.len, C.len) < 60) continue; const s = [b.a, b.b].map((p) => (p.x - a.a.x) * A.u.x + (p.y - a.a.y) * A.u.y), len = Math.min(A.len, Math.max(...s)) - Math.max(0, Math.min(...s)); if (len < 50) continue; const small = A.len <= C.len ? a : b; add({ id: `ww:${a.id}:${b.id}`, level: "fehler", title: "Zwei Wände liegen übereinander", text: `Auf ${cm(len)} Länge doppelt.`, ids: [small.id, small === a ? b.id : a.id], storey: st.id, at: { x: (small.a.x + small.b.x) / 2, y: (small.a.y + small.b.y) / 2, z: e + 1000 }, ...(len > wallLen(small) - 30 && !h.openings.some((o) => o.wall === small.id) ? { fix: { label: "Kürzere Wand entfernen", run: (x: House) => { x.walls = x.walls.filter((w) => w.id !== small.id); } } } : {}) }); } });
    for (const z of h.zones) if (z.storey === st.id && (z.type === "koerper" || z.type === "pool") && z.pts.length > 2) for (const b of its) { const z0 = e + z.z, z1 = z0 + (z.type === "pool" ? 200 : z.h); if (b.z0 < z1 - 8 && b.z1 > z0 + 8 && ptIn(b.c, z.pts)) add({ id: `z:${z.id}:${b.it.id}`, level: "fehler", title: `${name(b.it)} steckt in ${z.name || (z.type === "pool" ? "Pool" : "eigenem Körper")}`, text: "Beides liegt an derselben Stelle.", ids: [b.it.id, z.id], storey: st.id, at: { ...b.c, z: b.z0 } }); }
  }
  lineClashes(h, B, out);
  return out.sort((a, b) => Number(a.level === "hinweis") - Number(b.level === "hinweis"));
}
function ptIn(p: Point, P: Point[]): boolean { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].y > p.y !== P[j].y > p.y && p.x < ((P[j].x - P[i].x) * (p.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c; return c; }

/** Leitungen aus dem Leitungsplan gegen Einrichtung, Türen, Fenster und einander */
function lineClashes(h: House, B: Box[], out: Clash[]): void {
  const seen = new Set<string>(), push = (c: Clash) => { if (seen.has(c.id) || out.length >= 400) return; seen.add(c.id); out.push(c); }, storeyAt = (z: number) => { let s = h.storeys[0]; for (const x of h.storeys) if (elevation(h, x.id) - 50 <= z) s = x; return s.id; };
  // im Kabelkanal zählt der Kanal, nicht jede Leitung darin
  const own = (k: string) => k.replace(/\.\d+$/, ""), seg = h.lines.flatMap((l) => l.pts.slice(1).map((b, i) => ({ l, a: l.pts[i], b, r: lineHalf(l), i }))), ends = (l: PlanLine) => [l.pts[0], l.pts[l.pts.length - 1]];
  const trays = seg.filter((s) => s.l.sort === "kabel" && !s.l.round), inTray = (l: PlanLine, at: P3) => !!l.tray && trays.some((t) => own(t.l.id) === l.tray && segSeg(t.a, t.b, at, at).d < Math.hypot(t.l.w, t.l.h) / 2 + 5);
  for (const s of seg) {
    if (s.l.tray && inTray(s.l, [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2])) continue; const strip = quad3(s.a, s.b, s.r), z0 = Math.min(s.a[2], s.b[2]) - s.r, z1 = Math.max(s.a[2], s.b[2]) + s.r, m: Point = { x: (s.a[0] + s.b[0]) / 2, y: (s.a[1] + s.b[1]) / 2 }, half = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 2 + s.r;
    for (const b of B) {
      if (dist(b.c, m) > b.r + half || b.z0 > z1 - 5 || b.z1 < z0 + 5 || !overlap(strip, b.q, 5)) continue;
      // Anschluss: eine Leitung darf in ihrem Gerät enden
      const big = itemQuad(b.it, 180); if (ends(s.l).some((p) => ptIn({ x: p[0], y: p[1] }, big) && p[2] > b.z0 - 400 && p[2] < b.z1 + 400)) continue;
      if (!fine(h, b).some((t) => t.z0 < z1 && t.z1 > z0 && overlap(t.q, strip, 5))) continue;
      push({ id: `li:${s.l.id}:${b.it.id}`, level: "fehler", title: `${s.l.name} läuft durch ${itemName(h, b.it)}`, text: `Leitung in ${cm(s.a[2] - elevation(h, b.it.storey))} Höhe. Verschiebe das Möbel oder verlege die Leitung im Leitungsplan.`, ids: [b.it.id, s.l.id], storey: b.it.storey, at: { ...b.c, z: s.a[2] } });
    }
    for (const o of h.openings) {
      const w = h.walls.find((x) => x.id === o.wall); if (!w) continue; const e = elevation(h, w.storey) + o.sill; if (z0 > e + o.h || z1 < e || dist(onWall(w, o.s), m) > half + o.w) continue; const sp = openingSpans(w, o); if (!overlap(strip, wallQuad(w, sp.a + 10, sp.b - 10), 5)) continue;
      push({ id: `lo:${s.l.id}:${o.id}`, level: "fehler", title: `${s.l.name} läuft durch ${openingName(o)}`, text: "Die Leitung kreuzt eine Tür- oder Fensteröffnung.", ids: [o.id, s.l.id], storey: w.storey, at: { ...onWall(w, o.s), z: s.a[2] } });
    }
  }
  if (seg.length > 1500) return;
  for (let i = 0; i < seg.length; i++) for (let k = i + 1; k < seg.length; k++) {
    const a = seg[i], b = seg[k]; if (a.l === b.l ||  Math.min(a.a[0], a.b[0]) - a.r > Math.max(b.a[0], b.b[0]) + b.r || Math.max(a.a[0], a.b[0]) + a.r < Math.min(b.a[0], b.b[0]) - b.r) continue;
    const g = segSeg(a.a, a.b, b.a, b.b), need = (a.l.round ? a.l.w : a.l.h) / 2 + (b.l.round ? b.l.w : b.l.h) / 2; if (g.d > need - 4 || inTray(a.l, g.at) || inTray(b.l, g.at)) continue;
    if ([...ends(a.l), ...ends(b.l)].some((p) => Math.hypot(p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]) < need + 120)) continue;
    push({ id: `ll:${[a.l.id, b.l.id].sort().join(":")}`, level: "fehler", title: `${a.l.name} und ${b.l.name} kreuzen sich auf gleicher Höhe`, text: "Lege eine der beiden Leitungen im Leitungsplan höher oder tiefer.", ids: [a.l.id, b.l.id], storey: storeyAt(g.at[2]), at: { x: g.at[0], y: g.at[1], z: g.at[2] } });
  }
}
function quad3(a: P3, b: P3, r: number): Point[] { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), u = l < 1 ? { x: 1, y: 0 } : { x: dx / l, y: dy / l }, n = { x: -u.y * r, y: u.x * r }, e = l < 1 ? { x: u.x * r, y: u.y * r } : { x: 0, y: 0 }; return [{ x: a[0] - n.x - e.x, y: a[1] - n.y - e.y }, { x: b[0] - n.x + e.x, y: b[1] - n.y + e.y }, { x: b[0] + n.x + e.x, y: b[1] + n.y + e.y }, { x: a[0] + n.x - e.x, y: a[1] + n.y - e.y }]; }

/** Tipps, die keine Kollision sind: fehlende Türen, dunkle Räume, steile Treppen */
export function advice(h: House): Clash[] {
  const out: Clash[] = [];
  for (const st of h.storeys) {
    const lv = level(h, st.id), outer = outerWalls(lv), e = elevation(h, st.id);
    for (const r of lv.rooms) {
      const F = lv.faces.filter((f) => f.room === r), on = h.openings.filter((o) => F.some((f) => f.wall.id === o.wall && f.side && segDist(onWall(f.wall, o.s), f.p0, f.p1) < f.wall.t / 2 + 5)), at = { ...r.center, z: e }, has = (k: string) => on.some((o) => o.kind === k), open = F.some((f) => f.wall.type === "trenner") || lv.walls.some((w) => w.type === "trenner" && segDist(r.center, w.a, w.b) < 1e9 && r.pts.some((p) => segDist(p, w.a, w.b) < 30));
      if (!open && !has("tuer") && !has("durchgang") && !has("tor") && !on.some((o) => ["boden2", "hebeschiebe"].includes(o.style)) && r.area > 0.8) out.push({ id: `tuer:${r.key}`, level: "hinweis", title: `${r.name} hat keine Tür`, text: "Der Raum ist rundum geschlossen.", ids: [], storey: st.id, at });
      const u = r.info?.use; if (u && ["wohnen", "schlafen", "kind", "buero", "kueche", "essen"].includes(u) && !open) { const g = on.filter((o) => o.kind === "fenster" && outer.has(o.wall)).reduce((s, o) => s + (o.w * o.h) / 1e6, 0), roofWin = h.roofs.some((q) => q.storey === st.id && q.parts.some((p) => p.kind !== "pv")); if (!roofWin && g < r.area / 8) out.push({ id: `licht:${r.key}`, level: "hinweis", title: `${r.name} bekommt wenig Tageslicht`, text: `Fenster ${g.toLocaleString("de-DE", { maximumFractionDigits: 1 })} m² bei ${r.area.toLocaleString("de-DE", { maximumFractionDigits: 1 })} m² Fläche. Viele Landesbauordnungen verlangen etwa ein Achtel.`, ids: [], storey: st.id, at }); }
    }
    for (const it of h.items) if (it.storey === st.id && isStair(it.def)) { const s = stair(it), step = 2 * s.rise + s.going, up = above(h, st.id); if (s.rise > 200 || s.going < 230) out.push({ id: `treppe:${it.id}`, level: "hinweis", title: "Treppe ist sehr steil", text: `Steigung ${Math.round(s.rise)} mm, Auftritt ${Math.round(s.going)} mm, Schrittmaß ${Math.round(step)} mm. Bequem sind 590 bis 650 mm.`, ids: [it.id], storey: st.id, at: { x: it.x, y: it.y, z: e } }); if (up && Math.abs(it.z + it.h - st.h) > 15) out.push({ id: `th:${it.id}`, level: "hinweis", title: "Treppe endet nicht auf dem Boden darüber", text: `Es fehlen oder überstehen ${cm(Math.abs(it.z + it.h - st.h))}.`, ids: [it.id], storey: st.id, at: { x: it.x, y: it.y, z: e }, fix: { label: "Höhe anpassen", run: (x) => { const t = x.items.find((q) => q.id === it.id); if (t) t.h = st.h - t.z; } } }); }
  }
  return out;
}
