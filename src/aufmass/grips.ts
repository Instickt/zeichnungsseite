/** Gesetzte Punkte mit dem Finger verschieben: welche Punkte gehen, und wohin dürfen sie? Reine Rechnung, ohne Kamera. */
import { add, cross, dist, dot, len, sub, unit, UP, type Ray, type V3 } from "./geo";
import { farSide, MIN_LEG, onPlane, type Survey } from "./survey";

export interface Grip { p: V3; /** Ecke von diesem Raum, sonst ein Punkt der Leitung */ shape?: string }
const same = (a: V3, b: V3) => dist(a, b) < 1;
/** Alles, was am Loch oder an einem Gerät aus dem Plan hängt, bleibt, wo es ist */
export function runGrips(s: Survey, room: string | null): Grip[] {
  const out: V3[] = [], stuck: V3[] = s.holes.flatMap((h) => [h.p, farSide(h, h.thickness)]);
  for (const r of s.runs) { if (r.at) stuck.push(r.start); if (r.end?.kind === "plan" && r.legs.length) stuck.push(r.legs[r.legs.length - 1].to); r.legs.forEach((l, i) => { if (l.through) stuck.push(i ? r.legs[i - 1].to : r.start, l.to); }); }
  for (const r of s.runs) if (r.legs.length && (!room || r.room === room)) for (const p of [r.start, ...r.legs.map((l) => l.to)]) if (!stuck.some((q) => same(p, q)) && !out.some((q) => same(p, q))) out.push(p);
  return out.map((p) => ({ p }));
}
/** Flächen, auf denen der Punkt liegen muss, und seine Nachbarn */
function around(s: Survey, p: V3): { n: V3[]; near: V3[] } {
  const n: V3[] = [], near: V3[] = [], put = (v: V3) => { if (!n.some((q) => Math.abs(dot(q, v)) > 0.999)) n.push(v); };
  for (const r of s.runs) {
    const P = [r.start, ...r.legs.map((l) => l.to)];
    P.forEach((q, i) => { if (!same(p, q)) return; if (i) { put(r.legs[i - 1].surf.n); near.push(P[i - 1]); } if (r.legs[i]) { put(r.legs[i].surf.n); near.push(P[i + 1]); } });
  }
  return { n, near };
}
/** Wohin zeigt der Finger? Auf derselben Fläche; wo zwei Flächen zusammenstoßen, nur entlang der Kante. null = geht dort nicht */
export function gripTo(s: Survey, g: Grip, ray: Ray): V3 | null {
  if (g.shape) return onPlane(ray, g.p, UP, 15_000);
  const { n, near } = around(s, g.p); if (!n.length || n.length > 2) return null;
  let to: V3 | null;
  if (n.length === 2) {
    // Kante zwischen zwei Flächen: der Punkt darauf, der dem Blick am nächsten ist
    const d = unit(cross(n[0], n[1])), w = sub(g.p, ray.o), b = dot(ray.d, d), k = 1 - b * b; if (len(d) < 0.5 || k < 1e-4) return null;
    to = add(g.p, d, (b * dot(ray.d, w) - dot(d, w)) / k);
  } else {
    to = onPlane(ray, g.p, n[0], 15_000); if (!to) return null;
    // An der Wand waagrecht und senkrecht zu den Nachbarn einrasten
    if (Math.abs(n[0].z) < 0.5) { const x = cross(UP, n[0]); for (const q of near) { const h = dot(sub(q, to), x), v = q.z - to.z; if (Math.abs(v) < 60 && Math.abs(h) > MIN_LEG) to = add(to, UP, v); else if (Math.abs(h) < 60 && Math.abs(v) > MIN_LEG) to = add(to, x, h); } }
  }
  return near.some((q) => dist(q, to!) < MIN_LEG) || dist(to, ray.o) > 15_000 ? null : to;
}
/** Den Punkt überall mitnehmen, wo er vorkommt. Eingetippte Maße daneben gelten danach nicht mehr */
export function moveGrip(s: Survey, g: Grip, to: V3): void {
  const from = g.p;
  if (g.shape) { const x = s.shapes?.find((y) => y.id === g.shape); if (x) x.pts = x.pts.map((p) => (same(p, from) ? to : p)); g.p = to; return; }
  for (const r of s.runs) {
    const free = (i: number) => { const l = r.legs[i]; if (l) { delete l.typed; delete l.raw; } };
    if (same(r.start, from)) { r.start = to; free(0); }
    r.legs.forEach((l, i) => { if (same(l.to, from)) { l.to = to; free(i); free(i + 1); } });
  }
  for (const d of s.devices) if (same(d.p, from)) d.p = to;
  g.p = to;
}
/** Richtung vom Mittelpunkt aus drehen, je Punkt um so viel, wie `by` für seine Richtung sagt */
export const swing = (p: V3, c: V3, by: (deg: number) => number): V3 => { const q = sub(p, c), a = by((Math.atan2(q.y, q.x) * 180) / Math.PI) * (Math.PI / 180), k = Math.cos(a), i = Math.sin(a); return add(c, { x: q.x * k - q.y * i, y: q.x * i + q.y * k, z: q.z }); };
