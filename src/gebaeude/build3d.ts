/** Baut aus dem Gebäude die 3D-Körper je Geschoss. Jede Fläche weiß, zu welchem Bauteil sie gehört, damit man sie anklicken kann. */
import * as THREE from "three";
import polygonClipping, { type Polygon } from "polygon-clipping";
import type { Point } from "../viewport";
import { pointInPolygon } from "../plan/polygon";
import { hilly, terrain, openingSpans, dist, faceZ, floorHoles, level, onWall, outerWalls, roofEdges, roofDrop, roofFaces, roofWorld, segDist, underRoof, wallTop, type Face, type Level } from "./geo";
import { geometryOf, materialOf, surface, type Geo } from "./mesh";
import { Kit, type Cls, type Op } from "./kit";
import { ZONE, above, below, clearHeight, elevation, storeyOf, type House, type Opening, type Roof, type Wall, type Zone } from "./model";
import { buildOpening, type Leaf } from "./openings";
import { parseMat, shade } from "./materials";

/** Klick auf eine Fläche: Bauteil und Stelle; `side` bei Wänden, `room` bei Böden und Innenwänden */
export interface Hit { id: string; kind: "wall" | "opening" | "room" | "ceil" | "roof" | "zone" | "ground" | "line"; side?: 1 | -1 | 0; room?: string; storey: string }
interface Buf { pos: number[]; nor: number[]; uv: number[]; hits: Hit[]; tri: number[] }

/** sammelt Dreiecke je Oberfläche */
export class Soup {
  private b = new Map<string, Buf>();
  private get(mat: string): Buf { let x = this.b.get(mat); if (!x) this.b.set(mat, (x = { pos: [], nor: [], uv: [], hits: [], tri: [] })); return x; }
  tri(mat: string, hit: Hit, a: V, b: V, c: V, n: V, ua: U, ub: U, uc: U): void { const x = this.get(mat); x.pos.push(...a, ...b, ...c); x.nor.push(...n, ...n, ...n); x.uv.push(...ua, ...ub, ...uc); if (x.hits.at(-1) !== hit) { x.hits.push(hit); x.tri.push(x.pos.length / 9 - 1); } }
  /** Viereck gegen den Uhrzeigersinn, von der Sichtseite aus */
  quad(mat: string, hit: Hit, a: V, b: V, c: V, d: V, ua: U, ub: U, uc: U, ud: U): void {
    const n = normal(a, b, c); this.tri(mat, hit, a, b, c, n, ua, ub, uc); this.tri(mat, hit, a, c, d, n, ua, uc, ud);
  }
  /** Fläche in der Ebene z(p); up = von oben sichtbar */
  flat(mat: string, hit: Hit, rings: Point[][], z: (p: Point) => number, up: boolean, uv: (p: Point) => U = (p) => [p.x, p.y]): void {
    const c = rings[0].map((p) => new THREE.Vector2(p.x, p.y)), holes = rings.slice(1).map((r) => r.map((p) => new THREE.Vector2(p.x, p.y)));
    if (THREE.ShapeUtils.isClockWise(c)) c.reverse(); holes.forEach((r) => { if (!THREE.ShapeUtils.isClockWise(r)) r.reverse(); });
    const all = [c, ...holes].flat(); let n: V | null = null;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(c, holes)) {
      const P = (up ? [i, j, k] : [i, k, j]).map((q) => all[q]), V = P.map((p): V => [p.x, p.y, z(p)]); n ??= normal(V[0], V[1], V[2]); if (Math.abs(n[2]) < 1e-9) n = [0, 0, up ? 1 : -1];
      if (n[2] > 0 !== up) n = [-n[0], -n[1], -n[2]];
      this.tri(mat, hit, V[0], V[1], V[2], n, uv(P[0]), uv(P[1]), uv(P[2]));
    }
  }
  meshes(to: THREE.Object3D, role: string): void {
    for (const [mat, x] of this.b) {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(x.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(x.nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(x.uv, 2)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat.startsWith("@") ? special(mat) : surface(mat)); m.castShadow = role !== "ground" && mat !== "@wasser"; m.receiveShadow = true; m.userData = { hits: x.hits, tri: x.tri, role }; to.add(m);
    }
  }
}
type V = [number, number, number]; type U = [number, number];
function normal(a: V, b: V, c: V): V { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; }
const specials = new Map<string, THREE.Material>();
export function special(id: string): THREE.Material {
  let m = specials.get(id); if (m) return m;
  m = id === "@wasser" ? new THREE.MeshStandardMaterial({ color: "#3fa9c9", roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.72 }) : id === "@schnitt" ? new THREE.MeshStandardMaterial({ color: "#5b6166", roughness: 0.95 }) : id === "@glas" ? materialOf("glas") : new THREE.MeshStandardMaterial({ color: id.slice(1), roughness: 0.7 });
  if (id === "@glas") { m = new THREE.MeshStandardMaterial({ color: "#bfdbe6", roughness: 0.06, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }); }
  specials.set(id, m); return m;
}
export function hitAt(mesh: THREE.Object3D, tri: number): Hit | null { const { hits, tri: T } = mesh.userData as { hits?: Hit[]; tri?: number[] }; if (!hits || !T) return null; let a = 0, b = T.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (T[m] <= tri) a = m; else b = m - 1; } return hits[a] ?? null; }

export interface Door { opening: Opening; wall: Wall; group: THREE.Group; leaves: { g: THREE.Group; leaf: Leaf }[]; open: number }
export interface Built { group: THREE.Group; doors: Door[]; roof: THREE.Group; ceil: THREE.Group; /** Schnittflächen oben auf den Wänden */ cap: THREE.Group; dispose(): void }

/** gleiche Fenster und Türen nur einmal formen; die Grundformen bleiben liegen, eingebaut werden Kopien */
const kits = new Map<string, Geo>(); function kitGeo(ops: Op[]): Geo { const k = JSON.stringify(ops); let g = kits.get(k); if (!g) { if (kits.size > 300) { for (const x of kits.values()) for (const y of x.values()) y.dispose(); kits.clear(); } kits.set(k, (g = geometryOf(ops))); } return g; }
/** feste Teile vieler Öffnungen je Material zu einem Netz zusammenlegen: das hält auch Hochhäuser flüssig */
class Batch {
  private m = new Map<Cls, { p: { g: THREE.BufferGeometry; e: ArrayLike<number> }[]; hits: Hit[]; tri: number[]; n: number }>();
  add(ops: Op[], hit: Hit, at: THREE.Matrix4): void { for (const [cls, g] of kitGeo(ops)) { let x = this.m.get(cls); if (!x) this.m.set(cls, (x = { p: [], hits: [], tri: [], n: 0 })); x.hits.push(hit); x.tri.push(x.n / 3); x.n += g.attributes.position.count; x.p.push({ g, e: at.elements }); } }
  meshes(to: THREE.Object3D): void {
    for (const [cls, x] of this.m) {
      const P = new Float32Array(x.n * 3), N = new Float32Array(x.n * 3), C = new Float32Array(x.n * 3), U = new Float32Array(x.n * 2); let v = 0;
      // gedreht wird nur um die Hochachse, darum reichen Sinus und Kosinus
      for (const { g, e } of x.p) { const p = g.attributes.position.array, n = g.attributes.normal.array, k = g.attributes.position.count, c = e[0], s = e[1]; for (let i = 0, a = 0, b = v * 3; i < k; i++, a += 3, b += 3) { P[b] = c * p[a] - s * p[a + 1] + e[12]; P[b + 1] = s * p[a] + c * p[a + 1] + e[13]; P[b + 2] = p[a + 2] + e[14]; N[b] = c * n[a] - s * n[a + 1]; N[b + 1] = s * n[a] + c * n[a + 1]; N[b + 2] = n[a + 2]; } C.set(g.attributes.color.array, v * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, v * 2); v += k; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3)); g.setAttribute("uv", new THREE.BufferAttribute(U, 2)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, materialOf(cls)); m.castShadow = cls !== "glas"; m.receiveShadow = cls !== "glas"; m.userData = { own: true, hits: x.hits, tri: x.tri }; to.add(m);
    }
  }
}
const addKit = (to: THREE.Object3D, ops: Op[], hit?: Hit, shadow = true): void => { for (const [cls, k] of kitGeo(ops)) { const g = new THREE.BufferGeometry().copy(k), m = new THREE.Mesh(g, materialOf(cls)); m.castShadow = shadow && cls !== "glas"; m.receiveShadow = cls !== "glas"; m.userData = { own: true, ...(hit ? { hits: [hit], tri: [0] } : {}) }; to.add(m); } };
export const wallMat = (h: House, f: Pick<Face, "wall" | "side" | "room">): string => (f.side === 1 ? f.wall.l : f.side === -1 ? f.wall.r : undefined) ?? (f.room ? f.room.info?.wall ?? h.int : h.ext);

/** ein Geschoss; `cut` = Höhe, in der die Wände gekappt werden (Puppenhaus-Ansicht) */
export function buildStorey(h: House, id: string, cut = Infinity): Built {
  const S = storeyOf(h, id), lv = level(h, id), z0 = elevation(h, id), group = new THREE.Group(), roof = new THREE.Group(), ceil = new THREE.Group(), cap = new THREE.Group(), caps = new Soup(), walls = new Soup(), floors = new Soup(), ceils = new Soup(), doors: Door[] = [];
  group.position.z = z0; group.add(roof, ceil, cap); roof.visible = true;
  const under = underRoof(h, id), low = below(h, id), up = above(h, id), lowOut = low ? level(h, low.id).outline : [], outer = outerWalls(lv);
  for (const sk of lv.skins) {
    for (const f of sk.faces) skin(walls, h, lv, f, f.room ? 0 : !low ? -S.slab : lowOut.some((o) => pointInPolygon({ x: (f.p0.x + f.p1.x) / 2 - (f.p1.y - f.p0.y) / dist(f.p0, f.p1) * 20, y: (f.p0.y + f.p1.y) / 2 + ((f.p1.x - f.p0.x) / dist(f.p0, f.p1)) * 20 }, o)) ? 0 : -S.slab, cut, wallTop(h, f.wall, outer.has(f.wall.id), f.p0, f.p1, under), id);
    const H = Math.min(sk.h ?? S.h, cut);
    if (!under.any || H < 1500 || sk.h !== undefined) for (const P of sk.solid) (sk.h === undefined ? caps : walls).flat(H < (sk.h ?? S.h) ? "@schnitt" : sk.h === undefined ? "@schnitt" : h.ext, { id: sk.faces[0]?.wall.id ?? "", kind: "wall", side: 0, storey: id }, P, () => H, true);
  }
  // Laibungen, Rahmen und Flügel; beweglich bleiben nur Türen
  const batch = new Batch();
  for (const w of lv.walls) for (const o of h.openings) {
    if (o.wall !== w.id) continue;
    const { a, b } = openingSpans(w, o), top = Math.min(o.sill + o.h, cut), hit: Hit = { id: o.id, kind: "opening", storey: id }, q = (s: number, y: number, z: number): V => { const p = onWall(w, s, y); return [p.x, p.y, z]; }, t = w.t / 2;
    if (o.sill < cut) {
      const m = h.int, inner = o.kind === "fenster" || o.kind === "tor" ? "@#e9e7e1" : m;
      walls.quad(inner, hit, q(a, -t, o.sill), q(a, t, o.sill), q(a, t, top), q(a, -t, top), [0, 0], [w.t, 0], [w.t, o.h], [0, o.h]); walls.quad(inner, hit, q(b, t, o.sill), q(b, -t, o.sill), q(b, -t, top), q(b, t, top), [0, 0], [w.t, 0], [w.t, o.h], [0, o.h]);
      if (top === o.sill + o.h) walls.quad(inner, hit, q(a, -t, top), q(a, t, top), q(b, t, top), q(b, -t, top), [0, 0], [w.t, 0], [w.t, o.w], [0, o.w]);
      walls.quad(o.sill ? inner : "@#8f8a80", hit, q(a, t, o.sill), q(a, -t, o.sill), q(b, -t, o.sill), q(b, t, o.sill), [0, 0], [w.t, 0], [w.t, o.w], [0, o.w]);
      const outside = outer.has(w.id) ? (lv.faces.find((f) => f.wall === w && !f.room && f.side)?.side ?? 0) : 0, part = buildOpening(o, w.t, outside as 1 | -1 | 0), g = new THREE.Group(), p = onWall(w, o.s); g.position.set(p.x, p.y, 0); g.rotation.z = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
      g.updateMatrix(); batch.add(part.fixed, hit, g.matrix); if (o.kind !== "tuer") { for (const l of part.leaves) batch.add(l.ops, hit, new THREE.Matrix4().makeTranslation(l.x, l.y, 0).premultiply(g.matrix)); continue; }
      const door: Door = { opening: o, wall: w, group: g, leaves: [], open: 0 };
      for (const l of part.leaves) { const lg = new THREE.Group(); lg.position.set(l.x, l.y, 0); addKit(lg, l.ops, hit); g.add(lg); door.leaves.push({ g: lg, leaf: l }); }
      group.add(g); if (door.leaves.length) { doors.push(door); setDoor(door, REST); }
    }
  }
  batch.meshes(group);
  // Fußböden, Decken, Sockelleisten
  const holes = floorHoles(h, id);
  for (const r of lv.rooms) {
    const mat = r.info?.floor ?? h.floor, hit: Hit = { id: r.key, kind: "room", room: r.key, storey: id }, cutUp = up ? floorHoles(h, up.id) : [];
    for (const P of minus([r.pts, ...r.holes], holes)) floors.flat(mat, hit, P, () => 0, true);
    if (up) for (const P of minus([r.pts, ...r.holes], cutUp)) ceils.flat(r.info?.ceil ?? h.ceil, { ...hit, kind: "ceil" }, P, () => clearHeight(h, id), false);
    for (const o of holes) for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; if (pointInPolygon(a, r.pts)) floors.quad("@#d9d6cf", hit, [b.x, b.y, 0], [a.x, a.y, 0], [a.x, a.y, -S.slab], [b.x, b.y, -S.slab], [0, 0], [1, 0], [1, 1], [0, 1]); }
  }
  // unter Wänden und in Türen
  for (const P of lv.solid) floors.flat("@#8f8a80", { id: "", kind: "room", storey: id }, P, () => -1, true);
  for (const f of lv.faces) if (f.room && f.room.info?.skirt !== false && f.wall.type !== "glas") skirt(walls, h, f, id);
  // Dachterrasse: Geschoss darüber ist kleiner; Überstand: es ist größer
  if (up) { const uo = level(h, up.id).outline; if (uo.length) for (const g of diff(lv.outline, uo)) { const R = new Soup(); R.flat("kies:hellgrau", { id: "", kind: "ceil", storey: id }, g, () => S.h + 4, true); R.meshes(ceil, "ceil"); } else for (const o of lv.outline) ceils.flat("kies:hellgrau", { id: "", kind: "ceil", storey: id }, [o], () => S.h + 2, true); }
  if (low && lowOut.length) for (const g of diff(lv.outline, lowOut)) floors.flat(h.ext, { id: "", kind: "room", storey: id }, g, () => -S.slab, false);
  walls.meshes(group, "wall"); floors.meshes(group, "floor"); ceils.meshes(ceil, "ceil"); caps.meshes(cap, "wall");
  for (const r of h.roofs) if (r.storey === id) buildRoof(h, r, roof);
  const T = terrain(h), rise = isGround(h, id) && hilly(h) ? (p: Point) => T(p) + h.terrain : null; for (const z of h.zones) if (z.storey === id) buildZone(z, group, isGround(h, id) ? -h.terrain : 0, rise);
  return { group, doors, roof, ceil, cap, dispose: () => group.traverse((o) => { if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose(); }) };
}
const REST = 0;
export const isGround = (h: House, id: string): boolean => h.ground === id;
/** Türflügel stellen: 0 = zu, 1 = offen */
export function setDoor(d: Door, k: number): void { d.open = k; for (const { g, leaf } of d.leaves) if (leaf.slide !== undefined) g.position.x = leaf.x + leaf.slide * k; else g.rotation.z = leaf.dir * k * 1.5; }

const poly = (R: Point[][]): Polygon => R.map((r) => [...r.map((p): [number, number] => [p.x, p.y]), [r[0].x, r[0].y]]), back = (M: [number, number][][][]): Point[][][] => M.map((g) => g.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y }))));
function minus(R: Point[][], cut: Point[][]): Point[][][] { if (!cut.length) return [R]; try { return back(polygonClipping.difference(poly(R), ...cut.map((c) => poly([c]))) as never); } catch { return [R]; } }
function diff(a: Point[][], b: Point[][]): Point[][][] { try { return back(polygonClipping.difference(a.map((o) => poly([o])), ...b.map((o) => poly([o]))) as never).filter((g) => { const A = Math.abs(THREE.ShapeUtils.area(g[0] as never)); return A > 60000; }); } catch { return []; } }

/** Wandfläche mit Öffnungen: senkrechte Streifen zwischen allen Kanten */
function skin(S: Soup, h: House, lv: Level, f: Face, zb: number, cut: number, top: [number, number][], storey: string): void {
  const L = dist(f.p0, f.p1), u = { x: (f.p1.x - f.p0.x) / L, y: (f.p1.y - f.p0.y) / L }, mat = f.wall.type === "glas" ? "@glas" : wallMat(h, f), hit: Hit = { id: f.wall.id, kind: "wall", side: f.side, storey, ...(f.room ? { room: f.room.key } : {}) };
  const holes: { a: number; b: number; z0: number; z1: number }[] = [], ts = [0, L, ...top.map((t) => t[0])];
  if (f.side) for (const o of h.openings) { if (o.wall !== f.wall.id) continue; const s = openingSpans(f.wall, o), t = (q: number) => { const p = onWall(f.wall, q); return (p.x - f.p0.x) * u.x + (p.y - f.p0.y) * u.y; }, x = t(s.a), y = t(s.b), a = Math.max(0, Math.min(x, y)), b = Math.min(L, Math.max(x, y)); if (b - a > 1) { holes.push({ a, b, z0: o.sill, z1: o.sill + o.h }); ts.push(a, b); } }
  const T = [...new Set(ts.map((t) => Math.round(Math.max(0, Math.min(L, t)) * 100) / 100))].sort((a, b) => a - b), at = (t: number): number => { for (let i = 1; i < top.length; i++) if (t <= top[i][0] + 0.01) { const [a, za] = top[i - 1], [b, zb2] = top[i], k = b - a < 1e-6 ? 1 : (t - a) / (b - a); return Math.min(cut, za + (zb2 - za) * k); } return Math.min(cut, top.at(-1)![1]); };
  const base = f.p0.x * u.x + f.p0.y * u.y, P = (t: number, z: number): V => [f.p0.x + u.x * t, f.p0.y + u.y * t, z], q = (a: number, b: number, z0: number, z1: number, za: number, zb2: number) => { if (Math.max(za, zb2) - Math.min(z0, z1) < 0.5) return; S.quad(mat, hit, P(a, z0), P(b, z1), P(b, zb2), P(a, za), [base + a, z0], [base + b, z1], [base + b, zb2], [base + a, za]); };
  void lv;
  for (let i = 1; i < T.length; i++) {
    const a = T[i - 1], b = T[i], m = (a + b) / 2; if (b - a < 0.05) continue;
    // kurz neben der Kante messen, damit Sprünge (Dachrand) sauber bleiben
    const e = Math.min(0.02, (b - a) / 4), za = at(a + e), zc = at(b - e), H = holes.filter((x) => x.a < m && x.b > m).sort((x, y) => x.z0 - y.z0); let z = zb;
    for (const x of H) { const lo = Math.min(x.z0, za, zc); if (lo > z) q(a, b, z, z, lo, lo); z = Math.max(z, x.z1); }
    if (z < Math.max(za, zc)) q(a, b, Math.min(z, za), Math.min(z, zc), za, zc);
  }
}
function skirt(S: Soup, h: House, f: Face, storey: string): void {
  const L = dist(f.p0, f.p1); if (L < 60) return;
  const u = { x: (f.p1.x - f.p0.x) / L, y: (f.p1.y - f.p0.y) / L }, n = { x: u.y, y: -u.x }, hit: Hit = { id: f.wall.id, kind: "wall", side: f.side, storey, ...(f.room ? { room: f.room.key } : {}) }, H = 62, t = 14, cuts: [number, number][] = [];
  if (f.side) for (const o of h.openings) if (o.wall === f.wall.id && o.sill < H) { const s = openingSpans(f.wall, o), g = o.kind === "tuer" ? 50 : 0, q = (k: number) => { const p = onWall(f.wall, k); return (p.x - f.p0.x) * u.x + (p.y - f.p0.y) * u.y; }, a = q(s.a), b = q(s.b); cuts.push([Math.min(a, b) - g, Math.max(a, b) + g]); }
  cuts.sort((a, b) => a[0] - b[0]); let from = 0;
  const seg = (a: number, b: number) => { if (b - a < 20) return; const p = (s: number, o: number, z: number): V => [f.p0.x + u.x * s + n.x * o, f.p0.y + u.y * s + n.y * o, z]; S.quad("@#f1efe9", hit, p(a, t, 0), p(b, t, 0), p(b, t, H), p(a, t, H), [0, 0], [1, 0], [1, 1], [0, 1]); S.quad("@#f1efe9", hit, p(a, t, H), p(b, t, H), p(b, 0, H), p(a, 0, H), [0, 0], [1, 0], [1, 1], [0, 1]); };
  for (const [a, b] of cuts) { seg(from, Math.min(L, a)); from = Math.max(from, b); } seg(from, L);
}

/* ---------- Dach ---------- */
function buildRoof(h: House, r: Roof, to: THREE.Object3D): void {
  const F = roofFaces(r), S = new Soup(), hit: Hit = { id: r.id, kind: "roof", storey: r.storey }, k = new Kit([shade(parseMat(r.mat).color, -0.08)]), W = (p: Point) => roofWorld(r, p), cos = (d: number) => Math.cos((d * Math.PI) / 180);
  F.forEach((f, i) => {
    if (f.pts.length < 3) return;
    const c = cos(f.pitch), uvOf = (l: Point): U => [l.x * f.e.x + l.y * f.e.y, (l.x * f.up.x + l.y * f.up.y) / c], place = (u: number, v: number): Point => ({ x: f.e.x * u + f.up.x * v * c, y: f.e.y * u + f.up.y * v * c });
    const win = r.parts.filter((p) => p.face === i && p.kind === "fenster"), rect = (p: { u: number; v: number; w: number; h: number }, e = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => place(p.u + (a * (p.w + e)) / 2, p.v + (b * (p.h + e)) / 2));
    const inside = win.filter((p) => rect(p, 40).every((q) => pointInPolygon(q, f.pts))), rings = [f.pts, ...inside.map((p) => rect(p))], world = (l: Point): Point => W(l);
    const inv = new Map<string, Point>(), key = (p: Point) => `${p.x.toFixed(2)}|${p.y.toFixed(2)}`, R = rings.map((q) => q.map((l) => { const w = world(l); inv.set(key(w), l); return w; })), L = (p: Point) => inv.get(key(p)) ?? { x: 0, y: 0 }, drop = roofDrop(r, f);
    S.flat(r.mat, hit, R, (p) => faceZ(f, L(p)), true, (p) => uvOf(L(p))); S.flat(r.kind === "flach" ? h.ceil : "farbe:weiss", hit, R, (p) => faceZ(f, L(p)) - drop, false);
    // Bauteile auf der Dachfläche liegen in einer Gruppe, deren z-Achse senkrecht auf der Fläche steht
    for (const p of r.parts) {
      if (p.face !== i) continue;
      const g = new THREE.Group(), o = place(p.u, p.v), w = W(o), ew = W({ x: o.x + f.e.x, y: o.y + f.e.y }), ex = new THREE.Vector3(ew.x - w.x, ew.y - w.y, 0), uw = W({ x: o.x + f.up.x, y: o.y + f.up.y }), ey = new THREE.Vector3((uw.x - w.x) * c, (uw.y - w.y) * c, Math.sin((f.pitch * Math.PI) / 180)), ez = new THREE.Vector3().crossVectors(ex, ey), q = new Kit([p.kind === "pv" ? "#1b2a3d" : "#4b5054"]), ph: Hit = { id: r.id, kind: "roof", storey: r.storey };
      if (p.kind === "fenster") { for (const s of [-1, 1]) { q.box("1", (s * (p.w - 50)) / 2, 0, -30, 60, p.h, 110, 4).box("1", 0, (s * (p.h - 50)) / 2, -30, p.w, 60, 110, 4); q.box("#f1f0ec", s * (p.w / 2 - 6), 0, -r.t, 12, p.h, r.t - 20).box("#f1f0ec", 0, s * (p.h / 2 - 6), -r.t, p.w, 12, r.t - 20); } q.box("#9fc3d6", 0, 0, 20, p.w - 90, p.h - 90, 16, 0, "glas"); g.matrix.makeBasis(ex, ey, ez); }
      else if (p.kind === "pv") { const nx = p.nx ?? 4, ny = p.ny ?? 2, mw = p.w / nx, mh = p.h / ny; for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) { const x = (a - (nx - 1) / 2) * mw, y = (b - (ny - 1) / 2) * mh; q.box("#9aa3a9", x, y, 60, mw - 16, mh - 16, 34, 0, "metall").box("1", x, y, 78, mw - 44, mh - 44, 20, 0, "glanz"); for (let j = 1; j < 6; j++) q.box("#3a4d66", x - mw / 2 + (j * mw) / 6, y, 97, 5, mh - 50, 3); } g.matrix.makeBasis(ex, ey, ez); }
      else {
        // Schleppgaube: Vorderwand senkrecht, Dach läuft flach in die Dachfläche
        const depth = p.h * c, rise = p.h * Math.sin((f.pitch * Math.PI) / 180), fr = Math.min(1500, rise * 0.8), hw = p.w / 2, fw = depth / 2;
        q.colors[0] = parseMat(h.ext).color; const y0 = -fw, zb = -rise / 2; q.side("1", 0, p.w, [[y0, zb - 40], [y0, zb + fr], [fw, rise / 2 + 20], [y0 + 10, zb - 40]]);
        q.box("#f4f4f1", 0, y0 - 6, zb + 160, p.w * 0.72, 60, fr - 300, 4).box("#9fc3d6", 0, y0 - 40, zb + 220, p.w * 0.72 - 110, 10, fr - 420, 0, "glas").box("#f4f4f1", 0, y0 - 42, zb + 200, 50, 14, fr - 380);
        const a = Math.atan2(rise - fr, depth), len = Math.hypot(depth + 260, rise - fr); q.box(parseMat(r.mat).color, 0, -100, zb + fr + (rise - fr) / 2 - 40, p.w + 260, len, 90, 8, "matt", { rx: (a * 180) / Math.PI }); void hw;
        const fu = new THREE.Vector3(uw.x - w.x, uw.y - w.y, 0); g.matrix.makeBasis(ex, fu, new THREE.Vector3(0, 0, 1));
      }
      g.matrixAutoUpdate = false; g.matrix.setPosition(w.x, w.y, faceZ(f, o)); addKit(g, q.ops, ph); to.add(g);
    }
  });
  const edge = "@#e6e3db", cen = (r.kind === "flach" ? 0 : 1), dark = "#7c8184";
  for (const e of roofEdges(r)) {
    const f = F.find((x) => x.pts.some((c, i) => Math.min(segDist(e.a, c, x.pts[(i + 1) % x.pts.length]) + segDist(e.b, c, x.pts[(i + 1) % x.pts.length])) < 2))!, A = W(e.a), B = W(e.b), za = faceZ(f, e.a), zb = faceZ(f, e.b), d = roofDrop(r, f), fk = new Kit([k.colors[0]]);
    if (e.kind === "traufe" || e.kind === "ortgang" || (e.kind === "first" && F.length === 1)) {
      S.quad(edge, hit, [A.x, A.y, za - d], [B.x, B.y, zb - d], [B.x, B.y, zb], [A.x, A.y, za], [0, 0], [1, 0], [1, 1], [0, 1]); S.quad(edge, hit, [B.x, B.y, zb - d], [A.x, A.y, za - d], [A.x, A.y, za], [B.x, B.y, zb], [0, 0], [1, 0], [1, 1], [0, 1]);
      if (e.kind === "traufe") { const o = roofWorld(r, { x: (e.a.x + e.b.x) / 2 - f.up.x * 65, y: (e.a.y + e.b.y) / 2 - f.up.y * 65 }), m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, dx = o.x - m.x, dy = o.y - m.y; fk.tube(dark, 66, [[A.x + dx, A.y + dy, za - 60], [B.x + dx, B.y + dy, zb - 60]]); }
    } else fk.tube("1", e.kind === "knick" ? 30 : 95, [[A.x, A.y, za - 20], [B.x, B.y, zb - 20]], "matt");
    if (fk.ops.length) addKit(to, fk.ops, hit);
  }
  if (!cen) { const q = new Kit(["#d5d8da"]), P = F[0].pts; P.forEach((a, i) => { const b = P[(i + 1) % P.length], A = W(a), B = W(b), l = dist(A, B); q.box("1", (A.x + B.x) / 2, (A.y + B.y) / 2, faceZ(F[0], a), l + 120, 120, 220, 4, "metall", { rz: (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI }); }); addKit(to, q.ops, hit); }
  S.meshes(to, "roof");
}

/* ---------- Flächen, Pool, Zaun, Hecke ---------- */
function buildZone(z: Zone, to: THREE.Object3D, base: number, up: ((p: Point) => number) | null): void {
  const U = up ?? (() => 0); if (z.type === "grundstueck") { buildPlot(z, to, base, U); return; } if (up && z.type === "pool") base += U(z.pts.reduce((s, p) => ({ x: s.x + p.x / z.pts.length, y: s.y + p.y / z.pts.length }), { x: 0, y: 0 }));
  if (up && z.type === "koerper") up = null; const V = up && z.type !== "pool" ? up : () => 0;
  const S = new Soup(), hit: Hit = { id: z.id, kind: "zone", storey: z.storey }, k = new Kit([parseMat(z.mat).color]), b = z.type === "koerper" ? z.z : base + z.z, P = z.pts, side = (pts: Point[], z0: number, z1: number, mat: string, inside = false) => { const ccw = THREE.ShapeUtils.area(pts as never) > 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], [a, c] = ccw !== inside ? [p, q] : [q, p], l = dist(a, c); if (l > 0.5) S.quad(mat, hit, [a.x, a.y, z0 + V(a)], [c.x, c.y, z0 + V(c)], [c.x, c.y, z1 + V(c)], [a.x, a.y, z1 + V(a)], [0, z0], [l, z0], [l, z1], [0, z1]); }); };
  if (!ZONE[z.type].line && P.length >= 3) {
    if (z.type === "pool") {
      const c = { x: P.reduce((s, p) => s + p.x, 0) / P.length, y: P.reduce((s, p) => s + p.y, 0) / P.length }, out = P.map((p) => { const l = dist(p, c) || 1; return { x: p.x + ((p.x - c.x) / l) * 380, y: p.y + ((p.y - c.y) / l) * 380 }; });
      S.flat("granit:hellgrau", hit, [out, P], () => b + 40, true); side(out, b - 20, b + 40, "granit:hellgrau"); side(P, b - z.h, b + 40, z.mat, true); S.flat(z.mat, hit, [P], () => b - z.h, true); S.flat("@wasser", hit, [P], () => b - 70, true);
    } else {
      S.flat(z.mat, hit, [P], (p) => b + z.h + V(p), true); side(P, b, b + z.h, z.type === "beet" ? "granit:grau" : z.mat); if (z.type === "koerper") S.flat(z.mat, hit, [P], () => b, false);
      if (z.type === "beet") { const X = P.map((p) => p.x), Y = P.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), C = ["#e0557b", "#f2c94c", "#ffffff", "#7e6fd6", "#e07b24"]; let n = 0; for (let i = 0; i < 1500 && n < 160; i++) { const p = { x: x0 + ((i * 0.6180339) % 1) * (x1 - x0), y: y0 + ((i * 0.7548776) % 1) * (y1 - y0) }; if (!pointInPolygon(p, P) || i * 90000 > (x1 - x0) * (y1 - y0)) continue; n++; const s = 90 + (i % 5) * 28; const v = V(p); k.ball(i % 3 ? "#4f8a36" : "#6b9a4a", p.x, p.y, v + b + z.h + s * 0.7, s, s, s * 0.9, "blatt"); if (i % 2) k.ball(C[i % 5], p.x + 30, p.y - 20, v + b + z.h + s * 1.6, 42, 42, 30, "blatt"); } }
    }
  } else for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], c = P[i], l = dist(a, c), m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, rz = (Math.atan2(c.y - a.y, c.x - a.x) * 180) / Math.PI, at = (t: number): [number, number] => [a.x + (c.x - a.x) * t, a.y + (c.y - a.y) * t], va = (t: number): number => V(a) + (V(c) - V(a)) * t;
    if (z.type === "hecke") { const u = { x: (c.x - a.x) / l, y: (c.y - a.y) / l }, w = 300, q = [[-w, -w], [l + w, -w], [l + w, w], [-w, w]].map(([s, o]) => ({ x: a.x + u.x * s - u.y * o, y: a.y + u.y * s + u.x * o })); S.flat(z.mat, hit, [q], (p) => b + z.h + V(p), true); side(q, b, b + z.h, z.mat); }
    else if (z.type === "zaun") { const n = Math.max(1, Math.round(l / 2000)); for (let j = 0; j <= n; j++) k.box("1", ...at(j / n), b + va(j / n), 60, 60, z.h + 40, 0, "metall", { rz }); for (const q of [0.2, 0.85]) if (up) k.tube("1", 20, [[a.x, a.y, b + z.h * q + V(a)], [c.x, c.y, b + z.h * q + V(c)]], "metall"); else k.box("1", m.x, m.y, b + z.h * q, l, 40, 40, 0, "metall", { rz }); const s = Math.max(1, Math.min(400, Math.round(l / 125))); for (let j = 0; j < s; j++) k.box("1", ...at((j + 0.5) / s), b + 60 + va((j + 0.5) / s), 30, 18, z.h - 60, 0, "metall", { rz }); }
    else { const n = Math.max(1, Math.round(l / 1200)); for (let j = 0; j <= n; j++) k.box("1", ...at(j / n), b, 42, 42, z.h, 0, "metall", { rz }); k.tube("1", 24, [[a.x, a.y, b + z.h], [c.x, c.y, b + z.h]]); const s = Math.max(1, Math.min(400, Math.round(l / 115))); for (let j = 0; j < s; j++) k.cyl("1", ...at((j + 0.5) / s), b + 90, 7, z.h - 110, "metall"); k.box("1", m.x, m.y, b + 80, l, 24, 24, 0, "metall", { rz }); }
  }
  S.meshes(to, "zone"); if (k.ops.length) addKit(to, k.ops, hit);
}

/** Grundstücksgrenze: Linie knapp über dem Boden und Grenzsteine an den Ecken */
function buildPlot(z: Zone, to: THREE.Object3D, base: number, U: (p: Point) => number): void {
  const k = new Kit(["#e5533d"]), hit: Hit = { id: z.id, kind: "zone", storey: z.storey };
  z.pts.forEach((a, i) => { const c = z.pts[(i + 1) % z.pts.length], n = Math.max(1, Math.ceil(dist(a, c) / 1200)), at = (t: number): V => { const p = { x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t }; return [p.x, p.y, base + U(p) + 45]; }; k.box("#d9d5cb", a.x, a.y, base + U(a) - 20, 150, 150, 130, 8); for (let j = 0; j < n; j++) k.tube("1", 26, [at((j + 0.12) / n), at((j + 0.88) / n)], "matt"); });
  addKit(to, k.ops, hit);
}

/** Gelände mit Aussparungen für Haus und Pools */
export function buildGround(h: House): THREE.Group {
  const g = new THREE.Group(), S = new Soup(), lv = level(h, h.ground), P = [...lv.outline.flat(), ...h.zones.flatMap((z) => (z.storey === h.ground ? z.pts : [])), ...h.items.filter((i) => i.storey === h.ground).map((i) => ({ x: i.x, y: i.y }))], X = P.map((p) => p.x), Y = P.map((p) => p.y), cx = P.length ? (Math.min(...X) + Math.max(...X)) / 2 : 0, cy = P.length ? (Math.min(...Y) + Math.max(...Y)) / 2 : 0, E = Math.max(22000, P.length ? Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) * 0.5 + 9000 : 0), R = 260000;
  const disc = Array.from({ length: 64 }, (_, i) => ({ x: cx + Math.cos((i / 64) * Math.PI * 2) * R, y: cy + Math.sin((i / 64) * Math.PI * 2) * R })), cut = [...lv.outline, ...h.zones.filter((z) => z.type === "pool" && z.storey === h.ground).map((z) => z.pts)];
  const hit: Hit = { id: "", kind: "ground", storey: h.ground };
  if (!hilly(h)) for (const q of minus([disc], cut)) S.flat(h.lawn, hit, q, () => -h.terrain, true);
  else {
    // am Hang: feines Netz ums Haus, nach außen gröber
    const grid = (c: number): number[] => { const a = [0]; for (let d = 1500, x = 0; x < R; d *= x > E ? 1.35 : 1) { x += d; a.push(x); } return [...a.slice(1).reverse().map((x) => c - x), ...a.map((x) => c + x)]; }, X2 = grid(cx), Y2 = grid(cy), Z = terrain(h), boxes = cut.map((c) => [Math.min(...c.map((p) => p.x)), Math.max(...c.map((p) => p.x)), Math.min(...c.map((p) => p.y)), Math.max(...c.map((p) => p.y))]);
    for (let i = 1; i < X2.length; i++) for (let j = 1; j < Y2.length; j++) { const x0 = X2[i - 1], x1 = X2[i], y0 = Y2[j - 1], y1 = Y2[j], q = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], near = cut.filter((_, n) => x1 > boxes[n][0] && x0 < boxes[n][1] && y1 > boxes[n][2] && y0 < boxes[n][3]); for (const g2 of near.length ? minus([q], near) : [[q]]) S.flat(h.lawn, hit, g2, Z, true); }
    // Sockel, wo das Gelände unter die Bodenplatte fällt
    if (!below(h, h.ground)) for (const o of lv.outline) { const ccw = THREE.ShapeUtils.area(o as never) > 0, zb = -storeyOf(h, h.ground).slab; o.forEach((p, i) => { const c = o[(i + 1) % o.length], n = Math.max(1, Math.ceil(dist(p, c) / 1000)), at = (t: number) => ({ x: p.x + (c.x - p.x) * t, y: p.y + (c.y - p.y) * t }); for (let j = 0; j < n; j++) { let a = at(j / n), b = at((j + 1) / n); if (!ccw) [a, b] = [b, a]; const za = Math.min(zb, Z(a) - 200), zc = Math.min(zb, Z(b) - 200); if (za < zb - 1 || zc < zb - 1) S.quad("beton:grau", hit, [a.x, a.y, za], [b.x, b.y, zc], [b.x, b.y, zb], [a.x, a.y, zb], [0, za], [dist(a, b), zc], [dist(a, b), zb], [0, zb]); } }); }
  }
  S.meshes(g, "ground"); g.userData = { center: { x: cx, y: cy }, radius: E }; return g;
}
/** Leitungen aus dem Leitungsplan */
export function buildLines(h: House): THREE.Group {
  const g = new THREE.Group();
  for (const l of h.lines) {
    const hit: Hit = { id: l.id, kind: "line", storey: h.ground }, k = new Kit([l.color]);
    if (l.round) for (let i = 1; i < l.pts.length; i++) {
      const [ax, ay, az] = l.pts[i - 1]; if (Math.hypot(...l.pts[i].map((v, n) => v - l.pts[i - 1][n])) < 1) continue;
      k.tube("1", l.w / 2, [l.pts[i - 1], l.pts[i]], l.sort === "kanal" ? "metall" : "matt");
      if (i > 1) k.ball("1", ax, ay, az, l.w / 2, l.w / 2, l.w / 2, l.sort === "kanal" ? "metall" : "matt");
    } else boxLine(k, l);
    if (k.ops.length) addKit(g, k.ops, hit);
  }
  return g;
}
/** Eckiger Kanal. Ein Kabelkanal ist oben offen mit durchsichtigem Deckel, damit man die Leitungen darin sieht. */
function boxLine(k: Kit, l: House["lines"][number]): void {
  const P = l.pts.filter((p, i) => !i || Math.hypot(...p.map((v, n) => v - l.pts[i - 1][n])) >= 1), open = l.sort === "kabel", T = Math.min(3, l.w / 8, l.h / 8);
  const S = P.slice(1).map((b, i) => { const a = P[i], dx = b[0] - a[0], dy = b[1] - a[1], f = Math.hypot(dx, dy); return { a, b, len: Math.hypot(f, b[2] - a[2]), up: Math.atan2(b[2] - a[2], f), dir: f > 1 ? Math.atan2(dy, dx) : NaN }; });
  // senkrechte Stücke übernehmen die Richtung vom nächsten waagrechten
  for (let i = 1; i < S.length; i++) if (Number.isNaN(S[i].dir)) S[i].dir = S[i - 1].dir;
  for (let i = S.length - 1; i >= 0; i--) if (Number.isNaN(S[i].dir)) S[i].dir = S[i + 1]?.dir ?? 0;
  const half = (v: number) => Math.max(-1.5, Math.min(1.5, Math.tan(v / 2)));
  /** Knick zwischen zwei Stücken: zur Seite und nach oben */
  const bend = (i: number) => { const p = S[i - 1], q = S[i]; if (!p || !q) return { side: 0, up: 0 }; const d = q.dir - p.dir; return { side: half(Math.atan2(Math.sin(d), Math.cos(d))), up: half(q.up - p.up) }; };
  S.forEach((s, i) => {
    const A = bend(i), B = bend(i + 1), c = Math.cos(s.dir), n = Math.sin(s.dir), cu = Math.cos(s.up), su = Math.sin(s.up);
    /** Platte: seitlich v, hoch z (von der Achse), Breite, Höhe, Verlängerung vorn und hinten */
    const plate = (v: number, z: number, w: number, h: number, ea: number, eb: number, m: "metall" | "glas" | "matt") => {
      const len = s.len + ea + eb; if (len < 1) return; const t = (s.len + eb - ea) / 2, x = t * cu - z * su, y = t * su + z * cu;
      k.box("1", s.a[0] + x * c - v * n, s.a[1] + x * n + v * c, s.a[2] + y - h / 2, len, w, h, 0, m, { rz: (s.dir * 180) / Math.PI, ry: (-s.up * 180) / Math.PI });
    };
    const w = l.w / 2, h = l.h / 2, side = (q: typeof A) => Math.abs(q.side) * w, high = (q: typeof A) => Math.abs(q.up) * h;
    if (!open) { plate(0, 0, l.w, l.h, Math.max(side(A), high(A)), Math.max(side(B), high(B)), "metall"); return; }
    plate(0, -h + T / 2, l.w, T, side(A) + A.up * h, side(B) + B.up * h, "matt"); plate(0, h - T / 2, l.w, T, side(A) - A.up * h, side(B) - B.up * h, "glas");
    for (const v of [1, -1]) plate(v * (w - T / 2), 0, T, l.h, high(A) - v * A.side * w, high(B) - v * B.side * w, "matt");
  });
}
