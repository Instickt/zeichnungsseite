/** Leichtes Modell fürs Handy: Nuten nur als Rinne, keine Bohrungen, alles gleicher Farbe in einem Stück. */
import * as THREE from "three";

/** Vereinfachter Umriss eines Körpers */
export function slim(s) {
  if (s.kind !== "beam") return s; const xs = s.outline.map((p) => p[0]), ys = s.outline.map((p) => p[1]), W = Math.max(...xs), H = Math.max(...ys), b = 2 * Math.min(W, H), t = b * 0.11, n = b * 0.12, out = [];
  const side = (x, y, dx, dy, len) => { out.push([x, y]); const k = Math.round(len / b); for (let i = 0; i < k; i++) { const c = (i + 0.5) * b, at = (a, d) => [x + dx * a - dy * d, y + dy * a + dx * d]; out.push(at(c - t, 0), at(c - t, n), at(c + t, n), at(c + t, 0)); } };
  side(-W, -H, 1, 0, 2 * W); side(W, -H, 0, 1, 2 * H); side(W, H, -1, 0, 2 * W); side(-W, H, 0, -1, 2 * H);
  return { ...s, outline: out, circles: [] };
}
const COL = { beam: 0xc9d0d8, bracket: 0x7d8894, foot: 0x2b2f35, steel: 0x9aa3ae };
/** Alle Körper zu wenigen Netzen verschmelzen: eins je Farbe */
export function merged(list, Mat = THREE.MeshLambertMaterial) {
  const by = new Map(), g = new THREE.Group();
  for (const s0 of list) {
    const s = slim(s0), op = s.kind === "plate" ? s.opacity : 1, color = s.kind === "plate" ? s.color : COL[s.kind], key = `${color}|${op}`; let o = by.get(key); if (!o) by.set(key, o = { color, op, p: [], n: [] });
    const at = ([x, y], z) => [0, 1, 2].map((k) => s.o[k] + s.u[k] * x + s.v[k] * y + s.d[k] * z), dir = (x, y) => [0, 1, 2].map((k) => s.u[k] * x + s.v[k] * y), P = s.outline, tri = (a, b, c, n) => { o.p.push(...a, ...b, ...c); o.n.push(...n, ...n, ...n); };
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.01) return; const n = dir((b[1] - a[1]) / l, -(b[0] - a[0]) / l), A = at(a, 0), B = at(b, 0), C = at(b, s.len), D = at(a, s.len); tri(A, B, C, n); tri(A, C, D, n); });
    const neg = s.d.map((x) => -x); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P.map(([x, y]) => new THREE.Vector2(x, y)), [])) { tri(at(P[a], s.len), at(P[b], s.len), at(P[c], s.len), s.d); tri(at(P[c], 0), at(P[b], 0), at(P[a], 0), neg); }
  }
  for (const o of by.values()) { const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(o.p, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(o.n, 3)); const m = new THREE.Mesh(q, new Mat({ color: o.color, transparent: o.op < 1, opacity: o.op, depthWrite: o.op >= 1 })); if (o.op < 1) m.renderOrder = 2; g.add(m); }
  return g;
}

/** Vorbereitete Größen für die 3D-App von Google (sie kann nur fertige Dateien aus dem Netz öffnen) */
export const SIZES = {
  vordach: { w: [1000, 1500, 1900, 2500, 3000], d: [800, 1000, 1300] }, terrasse: { w: [3000, 4000, 5000, 6000], d: [2000, 2800, 3500] }, carport: { w: [3000, 5000, 6000], d: [2900] },
  werkbank: { w: [1000, 1300, 1600, 2000], d: [600, 700, 800] }, gestell: { w: [800, 1200, 1600], d: [600, 800] }, regal: { w: [800, 1000, 1500], d: [400, 600] }, wagen: { w: [700, 900, 1200], d: [550] }, haube: { w: [500, 700, 1000], d: [600] }, frei: { w: [600, 1000, 1500], d: [600] },
};
export function nearest(st) { const S = SIZES[st.t], n = (a, v) => a.reduce((x, y) => (Math.abs(y - v) < Math.abs(x - v) ? y : x)), w = n(S.w, st.w), d = n(S.d, st.d); return { w, d, file: `${st.t}-${w}x${d}.glb` }; }
