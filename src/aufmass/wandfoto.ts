/**
 * Wand für Wand: Aus einem einzelnen Foto und den gemessenen Maßen der Wand folgt, von wo das Foto aufgenommen ist. Reine Rechnung, ohne Oberfläche.
 *
 * Die Wand liegt in der Ebene y = 0: x läuft vom linken zum rechten Ende (wie man davorsteht), z nach oben, y in die Wand hinein. Jedes Foto wird
 * für sich gerechnet, deshalb kann sich zwischen zwei Wänden nichts verschieben. Länge und Höhe kommen vom Laser, nie aus dem Foto.
 */
import { add, cross, dot, unit, v3, type V3 } from "./geo";
import type { View } from "./openings";
import type { Shape } from "./shape";

const RAD = Math.PI / 180;
export interface Pt { x: number; y: number }
/** Ecken der Wand: 0 unten links, 1 unten rechts, 2 oben rechts, 3 oben links. Kanten: 0 unten, 1 rechts, 2 oben, 3 links */
export type Mark = { corner: number; at: Pt } | { edge: number; at: Pt };
export interface WallSize { len: number; height: number }
/** Lage beim Auslösen laut Sensor (Grad): `pitch` = nach oben, `roll` = im Uhrzeigersinn gekippt */
export interface Tilt { pitch: number; roll: number }
export interface Photo { w: number; h: number; /** Lage laut Sensor, null = unbekannt (Bild aus der Galerie) */ tilt: Tilt | null }
/** Standort und Blickrichtung zur Wand. `f` = Brennweite in Bildpunkten */
export interface Pose { yaw: number; pitch: number; roll: number; at: V3; f: number }
export interface Solved { pose: Pose; /** So weit liegen die gezeigten Punkte daneben (mm auf der Wand, Mittel) */ off: number; /** genug Punkte, damit die Lage eindeutig ist */ sure: boolean }

export const cornerOf = (s: WallSize, i: number): V3 => v3(i === 1 || i === 2 ? s.len : 0, 0, i >= 2 ? s.height : 0);
/** Anfang und Ende einer Kante */
export const edgeOf = (s: WallSize, k: number): [V3, V3] => [cornerOf(s, k), cornerOf(s, (k + 1) % 4)];

export interface Axes { f: V3; r: V3; u: V3 }
export function axes(p: { yaw: number; pitch: number; roll: number }): Axes {
  const a = p.yaw * RAD, b = p.pitch * RAD, c = p.roll * RAD, f = v3(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)), r0 = v3(Math.cos(a), -Math.sin(a), 0), u0 = cross(r0, f);
  return { f, r: add(v3(r0.x * Math.cos(c), r0.y * Math.cos(c), r0.z), u0, -Math.sin(c)), u: add(v3(u0.x * Math.cos(c), u0.y * Math.cos(c), u0.z * Math.cos(c)), r0, Math.sin(c)) };
}
/** Punkt im Raum → Stelle im Bild (Bildpunkte, y nach unten). null = hinter der Kamera */
export function project(pose: Pose, size: { w: number; h: number }, p: V3, A = axes(pose)): Pt | null {
  const d = add(p, pose.at, -1), z = dot(d, A.f); return z < 30 ? null : { x: size.w / 2 + (dot(d, A.r) / z) * pose.f, y: size.h / 2 - (dot(d, A.u) / z) * pose.f };
}
/** Stelle im Bild → Punkt auf der Wand (x entlang, z hoch, mm). null = schaut an der Wand vorbei */
export function onWall(pose: Pose, size: { w: number; h: number }, q: Pt): { x: number; z: number } | null {
  const A = axes(pose), d = add(add(A.f, A.r, (q.x - size.w / 2) / pose.f), A.u, -(q.y - size.h / 2) / pose.f); if (d.y < 0.02) return null;
  const t = -pose.at.y / d.y; return { x: pose.at.x + d.x * t, z: pose.at.z + d.z * t };
}

/** Übliche Handykamera: Blickwinkel über die lange Seite (Grad) */
export const PHONE_FOV = 66;
const focal = (w: number, h: number, fov = PHONE_FOV) => Math.max(w, h) / 2 / Math.tan((fov * RAD) / 2);
/** so genau trifft man eine Ecke mit dem Finger (Anteil der langen Bildseite) */
const TAP = 0.0025;
/** So wenig weiß man vorher: Lage laut Sensor (Grad), ohne Sensor (Grad), Brennweite (Anteil), Augenhöhe (mm) */
const LEVEL = 1.2, FREE_PITCH = 25, FREE_ROLL = 6, FOCAL = 0.08, EYE = 1450, EYE_OFF = 350;

/** Lage, aus der man vor der Wand anfängt zu suchen: gerade davor, so weit weg, dass sie ungefähr ins Bild passt */
export function guess(ph: Photo, s: WallSize, room?: number): Pose {
  const f = focal(ph.w, ph.h), far = room ? Math.max(1200, room - 500) : Math.max(1500, (s.len * f) / ph.w, (s.height * f) / ph.h);
  return { yaw: 0, pitch: ph.tilt?.pitch ?? 0, roll: ph.tilt?.roll ?? 0, at: v3(s.len / 2, -far, EYE), f };
}
const KEYS = 7;
const pack = (p: Pose): number[] => [p.yaw, p.pitch, p.roll, p.at.x / 1000, p.at.y / 1000, p.at.z / 1000, Math.log(p.f)];
const unpack = (q: number[]): Pose => ({ yaw: q[0], pitch: q[1], roll: q[2], at: v3(q[3] * 1000, q[4] * 1000, q[5] * 1000), f: Math.exp(q[6]) });

function residuals(q: number[], ph: Photo, s: WallSize, marks: Mark[]): number[] {
  const p = unpack(q), A = axes(p), tap = Math.max(ph.w, ph.h) * TAP, out: number[] = [], BAD = 4000;
  for (const m of marks) {
    if ("corner" in m) { const c = project(p, ph, cornerOf(s, m.corner), A); out.push(c ? (c.x - m.at.x) / tap : BAD, c ? (c.y - m.at.y) / tap : BAD); continue; }
    // Kante: Nur der Abstand zur Linie zählt, wo auf der Kante man hinzeigt ist egal. Ein Stück Kante vor der Kamera genügt
    const [a, b] = edgeOf(s, m.edge), n = v3(A.f.x, A.f.y, A.f.z), L = a, da = dot(add(a, p.at, -1), n), db = dot(add(b, p.at, -1), n);
    if (da < 60 && db < 60) { out.push(BAD); continue; }
    const cut = (g: V3, gd: number, o: V3, od: number) => (gd >= 60 ? g : add(o, add(g, o, -1), (od - 60) / (od - gd))), P = project(p, ph, cut(L, da, b, db), A), Q = project(p, ph, cut(b, db, L, da), A);
    if (!P || !Q) { out.push(BAD); continue; }
    const l = Math.hypot(Q.x - P.x, Q.y - P.y) || 1; out.push(((m.at.x - P.x) * (Q.y - P.y) - (m.at.y - P.y) * (Q.x - P.x)) / l / tap);
  }
  const t = ph.tilt; out.push((q[1] - (t?.pitch ?? 0)) / (t ? LEVEL : FREE_PITCH), (q[2] - (t?.roll ?? 0)) / (t ? LEVEL : FREE_ROLL), (q[6] - Math.log(focal(ph.w, ph.h))) / FOCAL, (p.at.z - EYE) / EYE_OFF, q[0] / 45, (p.at.x - s.len / 2) / Math.max(4000, s.len));
  // Die Kamera steht vor der Wand
  out.push(p.at.y > -300 ? (p.at.y + 300) / 20 : 0); return out;
}
/** Kleinste Abweichung suchen (Levenberg-Marquardt) */
function descend(q: number[], cost: (q: number[]) => number[], steps = 40): { q: number[]; c: number } {
  let r = cost(q), c = r.reduce((a, x) => a + x * x, 0), lam = 1e-2; const n = q.length;
  for (let it = 0; it < steps; it++) {
    const J = q.map((_, i) => { const e = 1e-4, k = [...q]; k[i] += e; return cost(k).map((x, j) => (x - r[j]) / e); }), H = J.map((a) => J.map((b) => a.reduce((s, x, i) => s + x * b[i], 0))), g = J.map((a) => a.reduce((s, x, i) => s + x * r[i], 0));
    let better = false;
    for (let tries = 0; tries < 8 && !better; tries++) {
      const M = H.map((row, i) => [...row.map((x, j) => (i === j ? x * (1 + lam) + 1e-9 : x)), -g[i]]);
      for (let i = 0; i < n; i++) { let b = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[b][i])) b = j; [M[i], M[b]] = [M[b], M[i]]; const d = M[i][i] || 1e-12; for (let j = i; j <= n; j++) M[i][j] /= d; for (let j = 0; j < n; j++) if (j !== i && M[j][i]) { const k = M[j][i]; for (let l = i; l <= n; l++) M[j][l] -= k * M[i][l]; } }
      const k = q.map((x, i) => x + M[i][n]), rk = cost(k), ck = rk.reduce((a, x) => a + x * x, 0);
      if (Number.isFinite(ck) && ck < c) { const gain = c - ck; q = k; r = rk; c = ck; lam = Math.max(1e-7, lam / 5); better = true; if (gain < 1e-7 * (1 + c)) return { q, c }; } else lam *= 6;
    }
    if (!better) break;
  }
  return { q, c };
}
const enough = (ph: Photo, marks: Mark[]): boolean => {
  const c = marks.filter((m) => "corner" in m).length, e = marks.length - c, upright = marks.some((m) => ("corner" in m ? true : m.edge % 2 === 1)), level = marks.some((m) => ("corner" in m ? true : m.edge % 2 === 0));
  // Mit Sensor fehlen Standort und Drehung (4 Werte), ohne ihn dazu Neigung und Kippen
  return upright && level && 2 * c + e >= (ph.tilt ? 4 : 6);
};
/** Von wo ist das Foto aufgenommen? Mit zwei Ecken (Sensor bekannt) bzw. drei (Bild aus der Galerie) ist es eindeutig, jede weitere macht es genauer */
export function solve(ph: Photo, s: WallSize, marks: Mark[], from?: Pose | null, room?: number): Solved {
  const cost = (q: number[]) => residuals(q, ph, s, marks), g = guess(ph, s, room), starts: Pose[] = from ? [from] : [];
  if (marks.length && (!from || enough(ph, marks))) for (const yaw of [0, -35, 35]) for (const k of [1, 0.6, 1.7]) starts.push({ ...g, yaw, at: v3(g.at.x + Math.tan(yaw * RAD) * g.at.y * k * 0.8, g.at.y * k, g.at.z) });
  else if (!starts.length) starts.push(g);
  let best = { q: pack(starts[0]), c: Infinity }; for (const p of starts) { const r = descend(pack(p), cost); if (r.c < best.c) best = r; }
  const pose = unpack(best.q); return { pose, off: offOf(pose, ph, s, marks), sure: enough(ph, marks) };
}
/** Mittlerer Abstand der gezeigten Stellen auf der Wand (mm) */
function offOf(p: Pose, ph: Photo, s: WallSize, marks: Mark[]): number {
  const d = marks.flatMap((m) => { const w = onWall(p, ph, m.at); if (!w) return []; if ("corner" in m) { const c = cornerOf(s, m.corner); return [Math.hypot(w.x - c.x, w.z - c.z)]; } return [Math.abs(m.edge === 0 ? w.z : m.edge === 1 ? w.x - s.len : m.edge === 2 ? w.z - s.height : w.x)]; });
  return d.length ? Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length) : 0;
}
/**
 * Gegenprobe: Welche Wandlänge passt am besten zum Foto, wenn nur die Höhe stimmt? Erst mit allen vier Ecken aussagekräftig.
 * Zeigt Zahlendreher und vertauschte Wände, ersetzt aber kein Maß
 */
export function lengthSeen(ph: Photo, s: WallSize, marks: Mark[], from: Pose): number | null {
  if (marks.filter((m) => "corner" in m).length < 4) return null;
  const at = (k: number[]) => residuals(k.slice(0, KEYS), ph, { ...s, len: Math.exp(k[KEYS]) * 1000 }, marks), r = descend([...pack(from), Math.log(s.len / 1000)], at, 60); return Math.exp(r.q[KEYS]) * 1000;
}

/** Kamerabild in Weltrichtungen für die Suche nach Türen und Fenstern; die Wand liegt wie oben beschrieben */
export function viewOf(pose: Pose, w: number, h: number, px: ArrayLike<number>, full: { w: number; h: number }): { view: View; fov: number } {
  const A = axes(pose); return { view: { w, h, px, o: pose.at, ...A }, fov: (2 * Math.atan(Math.max(full.w, full.h) / 2 / pose.f)) / RAD };
}
/** Handylage aus den Winkeln des Bewegungssensors (Grad), `turn` = Drehung der Anzeige */
export function tiltOf(beta: number, gamma: number, turn: number): Tilt {
  const b = beta * RAD, g = gamma * RAD, up = v3(-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)), t = turn * RAD;
  // `up` = oben in Achsen des Handys (rechts, zum oberen Rand, aus der Anzeige heraus); die Kamera schaut nach hinten
  const x = up.x * Math.cos(t) - up.y * Math.sin(t), y = up.x * Math.sin(t) + up.y * Math.cos(t), z = up.z; return { pitch: -Math.asin(Math.max(-1, Math.min(1, z))) / RAD, roll: Math.atan2(-x, y) / RAD + 0 };
}

/* ---------- Raum aus getippten Maßen ---------- */
/** Vier Wände im Uhrzeigersinn, von innen gesehen von links nach rechts. Rechtwinklig reichen Länge und Breite, sonst alle vier und die Diagonale von Ecke 1 zu Ecke 3 */
export function roomOf(L: number[], diagonal: number | null): V3[] | null {
  const [a, b, c = a, d = b] = L; if (!(a > 0 && b > 0 && c > 0 && d > 0)) return null;
  if (diagonal === null) return [v3(0, b, 0), v3(a, b, 0), v3(a, 0, 0), v3(0, 0, 0)];
  const g = diagonal; if (g >= a + b || g >= c + d || a >= g + b || b >= g + a || c >= g + d || d >= g + c) return null;
  // Ecke 1 oben links, Ecke 2 rechts daneben; Ecke 3 liegt rechts herum, Ecke 4 auf der anderen Seite der Diagonale
  const p0 = v3(0, 0, 0), p1 = v3(a, 0, 0), k = (a * a + g * g - b * b) / (2 * a), p2 = v3(k, -Math.sqrt(Math.max(0, g * g - k * k)), 0), u = unit(p2), m = (d * d + g * g - c * c) / (2 * g), q = Math.sqrt(Math.max(0, d * d - m * m)), n = v3(u.y, -u.x, 0);
  const p3 = add(add(p0, u, m), n, q); return [p0, p1, p2, p3];
}
/** Nur zwei Wände, die in einer Ecke zusammenstoßen; `diagonal` = Abstand ihrer freien Enden, null = rechter Winkel */
export function cornerOfTwo(a: number, b: number, diagonal: number | null): V3[] | null {
  if (!(a > 0 && b > 0)) return null; if (diagonal === null) return [v3(0, 0, 0), v3(a, 0, 0), v3(a, -b, 0)];
  const g = diagonal; if (g >= a + b || g <= Math.abs(a - b)) return null;
  const k = (a * a + g * g - b * b) / (2 * a); return [v3(0, 0, 0), v3(a, 0, 0), v3(k, -Math.sqrt(Math.max(0, g * g - k * k)), 0)];
}
export const diagonalOf = (a: number, b: number): number => Math.hypot(a, b);
/** Standpunkt mitten im Raum */
export const middle = (P: V3[]): V3 => { const s = P.reduce((a, p) => add(a, p), v3(0, 0, 0)); return v3(s.x / P.length, s.y / P.length, 0); };
/** Stelle auf Wand i (mm ab ihrer linken Ecke, Höhe) im Raum, `n` zeigt in den Raum */
export function placeOn(x: Shape, i: number, along: number, z: number): { p: V3; n: V3 } {
  const a = x.pts[i], b = x.pts[(i + 1) % x.pts.length], u = unit(add(b, a, -1)), n = v3(u.y, -u.x, 0); return { p: add(v3(a.x, a.y, a.z + z), u, along), n };
}
