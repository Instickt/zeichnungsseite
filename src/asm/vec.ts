/** Kleine Vektor- und Drehungs-Rechnung für die Baugruppe (ohne three.js, damit sie testbar bleibt). */
export type V3 = [number, number, number];
/** Quaternion [x, y, z, w] */
export type Q = [number, number, number, number];
export interface Pose { p: V3; q: Q }

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const dist = (a: V3, b: V3): number => len(sub(a, b));

export const QI: Q = [0, 0, 0, 1];
export function qmul(a: Q, b: Q): Q {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function qnorm(q: Q): Q { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
export const qconj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
/** Drehvektor (Achse · Winkel in rad) → Quaternion */
export function qexp(w: V3): Q {
  const a = len(w);
  if (a < 1e-12) return qnorm([w[0] / 2, w[1] / 2, w[2] / 2, 1]);
  const s = Math.sin(a / 2) / a;
  return [w[0] * s, w[1] * s, w[2] * s, Math.cos(a / 2)];
}
/** Quaternion → Drehvektor (kürzester Weg) */
export function qlog(q: Q): V3 {
  let [x, y, z, w] = qnorm(q);
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.hypot(x, y, z);
  if (s < 1e-12) return [2 * x, 2 * y, 2 * z];
  const a = 2 * Math.atan2(s, w);
  return [x / s * a, y / s * a, z / s * a];
}
export const qaxis = (axis: V3, angle: number): Q => qexp(scale(norm(axis), angle));
export function rot(q: Q, v: V3): V3 {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
/** Drehung, die Richtung a auf Richtung b bringt */
export function qbetween(a: V3, b: V3): Q {
  a = norm(a); b = norm(b);
  const d = dot(a, b);
  if (d > 1 - 1e-12) return [...QI];
  if (d < -1 + 1e-12) {
    let ax = cross([1, 0, 0], a);
    if (len(ax) < 1e-6) ax = cross([0, 1, 0], a);
    return qaxis(ax, Math.PI);
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
export const tp = (pose: Pose, v: V3): V3 => add(rot(pose.q, v), pose.p);
export const tdir = (pose: Pose, v: V3): V3 => rot(pose.q, v);
/** 4×4-Matrix (Spalten zuerst, wie three.js) */
export function poseMatrix(pose: Pose): number[] {
  const [x, y, z, w] = pose.q;
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [1 - (yy + zz), xy + wz, xz - wy, 0, xy - wz, 1 - (xx + zz), yz + wx, 0, xz + wy, yz - wx, 1 - (xx + yy), 0, pose.p[0], pose.p[1], pose.p[2], 1];
}
/** Achse und Winkel (Grad) einer Drehung – für den CAD-Kern */
export function qAxisAngle(q: Q): { axis: V3; deg: number } {
  const w = qlog(q), a = len(w);
  return a < 1e-12 ? { axis: [0, 0, 1], deg: 0 } : { axis: scale(w, 1 / a), deg: a * 180 / Math.PI };
}
export const fmt = (x: number, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: d });
