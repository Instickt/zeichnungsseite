/**
 * Ecken aus dem Plan an ihre echte Stelle im Bild ziehen: Daraus folgt, wo man steht, wohin man schaut und wie hoch das Handy ist.
 * Der Raum behält seine Maße, nur der Standort ändert sich. Oben oder unten ist gleich, solange die Höhe im Plan steht.
 */
import { v3, type Frame, type V3 } from "./geo";

const RAD = Math.PI / 180, KEYS = 4;
/** `p` = Ecke im Plan, `d` = Richtung vom Handy aus (vor dem Drehen in den Plan), `off` = Kamera gegen den Drehpunkt in Augenhöhe */
export interface Pin { p: V3; d: V3; off: V3; /** nicht selbst gezogen, nur aus dem bisherigen Standort übernommen */ soft?: boolean }
export interface Pinned { frame: Frame; eye: number; /** größte Abweichung einer gezogenen Ecke (Grad) */ miss: number }

/** Richtung, in der das Handy die Ecke sehen müsste */
export function facing(p: V3, f: Frame, eye: number, off: V3): V3 {
  const a = -f.yaw * RAD, x = p.x - f.t.x, y = p.y - f.t.y, q = v3(x * Math.cos(a) - y * Math.sin(a) - off.x, x * Math.sin(a) + y * Math.cos(a) - off.y, p.z - f.t.z - eye - off.z), l = Math.hypot(q.x, q.y, q.z) || 1; return v3(q.x / l, q.y / l, q.z / l);
}
/** Abweichung quer und hoch (Grad) */
const gap = (a: V3, b: V3): [number, number] => {
  const az = Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x), el = (v: V3) => Math.atan2(v.z, Math.hypot(v.x, v.y)); return [(Math.atan2(Math.sin(az), Math.cos(az)) * Math.cos(el(b))) / RAD, (el(a) - el(b)) / RAD];
};
/**
 * Die zuletzt gezogene Ecke (letzte in der Liste) zählt am meisten: Sie liegt danach genau unter dem Finger. Bei nur einer wird vor allem gedreht,
 * ab zwei steht der Standort fest.
 */
export function alignPins(pins: Pin[], now: Frame, eye: number): Pinned {
  const hard = pins.filter((p) => !p.soft).length, free = hard > 1, near = free ? 1500 : 250, high = free ? 250 : 60;
  const at = (q: number[]): Frame => ({ yaw: q[0], t: v3(q[1] * 1000, q[2] * 1000, now.t.z) });
  const rest = (q: number[]): number[] => {
    const f = at(q), out = [((q[1] * 1000 - now.t.x) / near) * 0.5, ((q[2] * 1000 - now.t.y) / near) * 0.5, ((q[3] * 1000 - eye) / high) * 0.5];
    pins.forEach((p, i) => { const g = gap(facing(p.p, f, q[3] * 1000, p.off), p.d), w = p.soft ? 0.15 : i === pins.length - 1 ? 8 : 2; out.push(g[0] * w, g[1] * w); }); return out;
  };
  const sum = (r: number[]) => r.reduce((a, b) => a + b * b, 0), last = pins[pins.length - 1];
  // Erst grob dorthin drehen, wo die gezogene Ecke jetzt liegt
  let q = [now.yaw - gap(last.d, facing(last.p, now, eye, last.off))[0], now.t.x / 1000, now.t.y / 1000, eye / 1000]; const plain = [now.yaw, q[1], q[2], q[3]]; if (sum(rest(plain)) < sum(rest(q))) q = plain;
  let c = sum(rest(q)), damp = 1e-2;
  for (let k = 0; k < 40; k++) {
    const r = rest(q), H = [1e-3, 1e-4, 1e-4, 1e-4], J = H.map((h, j) => { const p = [...q]; p[j] += h; return rest(p).map((v, i) => (v - r[i]) / h); });
    const A = J.map((a, i) => J.map((b, j) => a.reduce((m, v, n) => m + v * b[n], 0) * (i === j ? 1 + damp : 1))), B = J.map((a) => -a.reduce((m, v, n) => m + v * r[n], 0));
    for (let i = 0; i < KEYS; i++) for (let j = i + 1; j < KEYS; j++) { const f = A[j][i] / A[i][i]; for (let n = i; n < KEYS; n++) A[j][n] -= f * A[i][n]; B[j] -= f * B[i]; }
    const d = Array<number>(KEYS).fill(0); for (let i = KEYS - 1; i >= 0; i--) d[i] = (B[i] - A[i].reduce((m, v, n) => m + (n > i ? v * d[n] : 0), 0)) / A[i][i];
    const p = q.map((v, i) => v + d[i]), e = sum(rest(p)); if (e < c) { const small = c - e < 1e-10; q = p; c = e; damp /= 4; if (small) break; } else if ((damp *= 6) > 1e8) break;
  }
  const f = at(q), tall = Math.max(500, Math.min(2600, q[3] * 1000)), miss = Math.max(0, ...pins.filter((p) => !p.soft).map((p) => Math.hypot(...gap(facing(p.p, f, tall, p.off), p.d)))); return { frame: f, eye: tall, miss };
}
/** Neue Ecke dazu. Passt eine früher gezogene nicht mehr dazu (man ist weitergegangen), gilt sie nicht länger */
export function withPin(pins: Pin[], add: Pin, now: Frame, eye: number): { pins: Pin[]; got: Pinned } {
  const same = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 5; let list = [...pins.filter((p) => !same(p.p, add.p)), add], got = alignPins(list, now, eye);
  while (got.miss > 2.5 && list.length > 1) { list = list.slice(1); got = alignPins(list, now, eye); }
  return { pins: list, got };
}
