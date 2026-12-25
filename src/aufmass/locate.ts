/**
 * Wo steht das Handy im Grundriss, und wohin schaut es? Gerechnet aus den Ecken, die man zeigt. Es zählt vor allem die Richtung:
 * Steht ein Schrank davor, zielt man einfach weiter oben auf die Ecke. Wer unten auf den Boden zielt, gibt zusätzlich die Entfernung her.
 * `edgeNear` sucht die senkrechte Raumkante im Kamerabild gleich neben dem Fadenkreuz. Beides rechnet nur auf dem Gerät.
 */
import { dot, v3, type Frame } from "./geo";
import { DEFAULT_FOV, type View } from "./openings";
import type { P2 } from "./walk";

const RAD = Math.PI / 180;
const wrap = (deg: number) => ((deg % 360) + 540) % 360 - 180;
/** Eine gezeigte Ecke, vom Körper aus: Richtung (Grad) und, wenn auf den Boden gezielt, wie weit sie nach der angenommenen Handyhöhe weg ist (mm) */
export interface Look { az: number; far: number | null }
/** miss = größte Abweichung der Richtungen (Grad); scale = echte Entfernung : gemessene, null = nie auf den Boden gezielt */
export interface Spot { frame: Frame; miss: number; scale: number | null; cost: number }

/** `near` = angetippter Standort: ungefähr richtig. `yaw` = Blickrichtung von vorhin, falls noch bekannt */
export function solveSpot(looks: Look[], corners: P2[], near: P2, floor: number, yawWas: number | null = null): Spot {
  const rest = (q: number[]): number[] => {
    const [x, y, yaw, s] = q, out = [(x - near.x) / 1200, (y - near.y) / 1200, s / 0.15, ...(yawWas === null ? [] : [wrap(yaw - yawWas) / 3])];
    looks.forEach((l, i) => {
      const dx = corners[i].x - x, dy = corners[i].y - y, d = Math.max(50, Math.hypot(dx, dy)); out.push(wrap(Math.atan2(dy, dx) / RAD - yaw - l.az));
      if (l.far !== null) out.push(Math.log(d / l.far / Math.exp(s)) / 0.08);
    }); return out;
  };
  const sum = (r: number[]) => r.reduce((a, b) => a + b * b, 0);
  let best = { cost: Infinity, q: [near.x, near.y, 0, 0] };
  for (const [ox, oy] of [[0, 0], [900, 0], [-900, 0], [0, 900], [0, -900]]) {
    const x = near.x + ox, y = near.y + oy; let sx = 0, sy = 0;
    looks.forEach((l, i) => { const a = (Math.atan2(corners[i].y - y, corners[i].x - x) / RAD - l.az) * RAD; sx += Math.cos(a); sy += Math.sin(a); });
    let q = [x, y, Math.atan2(sy, sx) / RAD, 0], c = sum(rest(q)), damp = 1e-2;
    for (let k = 0; k < 40; k++) {
      const r = rest(q), H = [5, 5, 0.05, 0.002], J = H.map((h, j) => { const p = [...q]; p[j] += h; return rest(p).map((v, i) => (v - r[i]) / h); });
      const A = J.map((a, i) => J.map((b, j) => a.reduce((m, v, n) => m + v * b[n], 0) * (i === j ? 1 + damp : 1))), B = J.map((a) => -a.reduce((m, v, n) => m + v * r[n], 0));
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const f = A[j][i] / A[i][i]; for (let n = i; n < 4; n++) A[j][n] -= f * A[i][n]; B[j] -= f * B[i]; }
      const d = [0, 0, 0, 0]; for (let i = 3; i >= 0; i--) d[i] = (B[i] - A[i].reduce((m, v, n) => m + (n > i ? v * d[n] : 0), 0)) / A[i][i];
      const p = q.map((v, i) => v + d[i]), e = sum(rest(p)); if (e < c) { const small = c - e < 1e-9; q = p; c = e; damp /= 4; if (small) break; } else if ((damp *= 6) > 1e8) break;
    }
    if (c < best.cost) best = { cost: c, q };
  }
  const [x, y, yaw, s] = best.q, miss = Math.max(...looks.map((l, i) => Math.abs(wrap(Math.atan2(corners[i].y - y, corners[i].x - x) / RAD - yaw - l.az))));
  return { frame: { yaw, t: v3(x, y, floor) }, miss, scale: looks.some((l) => l.far !== null) ? Math.exp(s) : null, cost: best.cost };
}
/**
 * So ungenau wird der Platz, wenn nur die Richtungen zählen (mm). Ecken und Standort auf einem gemeinsamen Kreis sind tückisch: Dort passt
 * jeder Platz auf dem Kreis gleich gut, und in einem rechteckigen Raum liegen alle vier Ecken auf so einem Kreis.
 */
export function vague(corners: P2[], at: P2): number {
  const A = [[1 / 1200 ** 2, 0, 0], [0, 1 / 1200 ** 2, 0], [0, 0, 1e-9]], e = 0.7 * RAD;
  for (const c of corners) { const dx = c.x - at.x, dy = c.y - at.y, d = Math.max(1, dx * dx + dy * dy), r = [dy / d / e, -dx / d / e, -1 / e]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; }
  const m = (a: number, b: number, c: number, d: number) => A[a][c] * A[b][d] - A[a][d] * A[b][c], det = A[0][0] * m(1, 2, 1, 2) - A[0][1] * m(1, 2, 0, 2) + A[0][2] * m(1, 2, 0, 1);
  return Math.sqrt(Math.max(0, (m(1, 2, 1, 2) + m(0, 2, 0, 2)) / det));
}
/** gezeigte Richtungen in der Reihenfolge, in der sie am besten zu den Ecken passen: Wer rechts und links verwechselt, soll es nicht merken */
export function sortLooks(looks: Look[], corners: P2[], near: P2, floor: number, yaw: number | null = null): { looks: Look[]; spot: Spot } {
  const all = (n: number[]): number[][] => (n.length < 2 ? [n] : n.flatMap((x) => all(n.filter((y) => y !== x)).map((r) => [x, ...r])));
  const T = all(looks.map((_, i) => i)).map((o) => { const L = o.map((i) => looks[i]); return { looks: L, spot: solveSpot(L, corners, near, floor, yaw) }; }), best = T.reduce((a, b) => (b.spot.cost < a.spot.cost ? b : a));
  return best.spot.cost < T[0].spot.cost * 0.4 - 0.5 ? best : T[0];
}

/** So weit neben dem Fadenkreuz wird eine Kante noch angenommen (Grad) */
export const EDGE_NEAR = 2;
/** Senkrechte Kante im Bild nahe der Bildmitte: um so viel Grad liegt sie links (+) oder rechts (−) vom Fadenkreuz; null = keine klare */
export function edgeNear(v: View, fov = DEFAULT_FOV): number | null {
  const m = Math.max(v.w, v.h) / 2 / Math.tan((fov * RAD) / 2), l = Math.hypot(v.f.x, v.f.y); if (l < 0.35) return null;
  const az = Math.atan2(v.f.y, v.f.x), STEP = 0.25, N = 18, rows: number[][] = [];
  const pixel = (a: number, e: number): number => {
    const d = v3(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)), z = dot(d, v.f); if (z < 0.4) return -1;
    const x = v.w / 2 - 0.5 + (dot(d, v.r) / z) * m, y = v.h / 2 - 0.5 - (dot(d, v.u) / z) * m, i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= v.w - 1 || j >= v.h - 1) return -1;
    const s = x - i, t = y - j, k = j * v.w + i, P = v.px; return (P[k] * (1 - s) + P[k + 1] * s) * (1 - t) + (P[k + v.w] * (1 - s) + P[k + v.w + 1] * s) * t;
  };
  const up = Math.asin(Math.max(-1, Math.min(1, v.f.z))) / RAD;
  for (let e = up - 24; e <= up + 24; e += 1) {
    if (Math.abs(e) > 65) continue; const c = Math.cos(e * RAD), row: number[] = [];
    for (let k = -N; k <= N; k++) { const w = 0.45 / c, a = k * STEP, p = pixel(az + (a + w) * RAD, e * RAD), q = pixel(az + (a - w) * RAD, e * RAD); row.push(p < 0 || q < 0 ? 0 : Math.max(-0.12, Math.min(0.12, Math.log((p + 12) / (q + 12))))); }
    rows.push(row);
  }
  if (rows.length < 20) return null;
  // Eine Raumkante läuft durch viele Zeilen mit gleichem Vorzeichen; Muster heben sich auf
  const run = Array.from({ length: 2 * N + 1 }, (_, k) => { let best = 0; for (let i = 0; i + 16 <= rows.length; i += 4) { let s = 0, n = 0; for (let j = i; j < i + 16; j++) { s += rows[j][k]; n += Math.abs(rows[j][k]) > 0.012 ? Math.sign(rows[j][k]) : 0; } best = Math.max(best, Math.abs(n) >= 11 ? Math.abs(s) / 16 : 0); } return best; });
  let k = -1; run.forEach((x, i) => { if (Math.abs(i - N) * STEP <= EDGE_NEAR && x > 0.018 && x >= (run[i - 1] ?? 0) && x >= (run[i + 1] ?? 0) && (k < 0 || x * (1 - Math.abs(i - N) / 14) > run[k] * (1 - Math.abs(k - N) / 14))) k = i; });
  if (k < 0) return null;
  // zwischen den Rasterschritten; so nah am Fadenkreuz zählt die Hand
  const a = run[k - 1] ?? 0, b = run[k], c = run[k + 1] ?? 0, d = a - 2 * b + c, x = (k - N + (d < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0)) * STEP;
  return Math.abs(x) < 0.3 ? 0 : x;
}
