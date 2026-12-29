/**
 * Wand mit dem Finger (oder der Maus) nachfahren: Aus dem groben Strich wird eine gerade Wand, die auf der dunklen Linie im
 * Grundriss einrastet und deren Dicke übernimmt. Reine Geometrie in Bildpunkten (y nach unten).
 */
import type { Point } from "../viewport";

export interface Ink { w: number; h: number; m: Uint8Array }

/** Dunkle Striche auf hellem Papier – bei hellen Strichen auf dunklem Grund umgekehrt */
export function inkOf(d: Uint8ClampedArray, w: number, h: number): Ink {
  const n = w * h, lum = new Uint8Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[(lum[i] = Math.round(d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11))]++;
  const share = (q: number) => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= n * q) return i; } return 255; };
  const paper = share(0.5), m = new Uint8Array(n);
  if (paper < 100) { const t = paper + (share(0.995) - paper) * 0.45; for (let i = 0; i < n; i++) m[i] = lum[i] > t ? 1 : 0; }
  else { const t = paper * 0.6; for (let i = 0; i < n; i++) m[i] = lum[i] < t ? 1 : 0; }
  return { w, h, m };
}

/** Grenzen in mm – nur zum Einrasten, sie werden nie als Maß eingetragen */
const MIN_LENGTH = 400, REACH = 450, THIN = 115, GUESS = 240;

/**
 * @param path Strich des Nutzers @param walls vorhandene Wände (je 4 Ecken), an die die neue anschließt
 * @param finger so ungenau darf der Strich sein (Bildpunkte)
 * @returns 4 Ecken der Wand oder null (zu kurz)
 */
export function traceWall(ink: Ink, path: Point[], mm: number, walls: Point[][], finger: number): Point[] | null {
  const a = path[0], b = path[path.length - 1];
  if (path.length < 2 || Math.hypot(b.x - a.x, b.y - a.y) * mm < MIN_LENGTH) return null;
  const raw = Math.atan2(b.y - a.y, b.x - a.x), axis = (Math.round(raw / (Math.PI / 2)) * Math.PI) / 2, straight = Math.abs(raw - axis) < 0.21, R = Math.round(Math.max(REACH / mm, finger));
  type Try = { d: Point; n: Point; mid: number; u0: number; u1: number; dark: number[]; pos: number; best: number };
  const at = (t: Pick<Try, "d" | "n">, u: number, c: number): number => { const x = Math.round(u * t.d.x + c * t.n.x), y = Math.round(u * t.d.y + c * t.n.y); return x >= 0 && y >= 0 && x < ink.w && y < ink.h ? ink.m[y * ink.w + x] : 0; };
  // quer zum Strich absuchen: Wo ist es auf der ganzen Länge am dunkelsten?
  const read = (th: number): Try => {
    const d = { x: Math.cos(th), y: Math.sin(th) }, n = { x: -d.y, y: d.x }, U = [a, b].map((p) => p.x * d.x + p.y * d.y), C = path.map((p) => p.x * n.x + p.y * n.y).sort((x, y) => x - y);
    const t: Try = { d, n, mid: Math.round(C[C.length >> 1]), u0: Math.round(Math.min(...U)), u1: Math.round(Math.max(...U)), dark: [], pos: -1, best: 0 };
    for (let c = t.mid - R; c <= t.mid + R; c++) {
      let k = 0, m = 0;
      for (let u = t.u0; u <= t.u1; u += 2) { k += at(t, u, c); m++; }
      const g = k / m - (Math.abs(c - t.mid) / R) * 0.15;
      t.dark.push(k / m);
      if (g > t.best) { t.best = g; t.pos = c; }
    }
    return t;
  };
  let t = read(straight ? axis : raw);
  // schräge Wand: die Richtung mit der dunkelsten Linie nehmen
  if (!straight) for (let g = -7; g <= 7; g++) { const o = read(raw + (g * Math.PI) / 180); if (o.best > t.best) t = o; }
  let { u0, u1 } = t, lo = t.mid - GUESS / 2 / mm, hi = t.mid + GUESS / 2 / mm;
  if (t.best > 0.3) {
    const base = t.mid - R, Q = t.dark, m = Q[t.pos - base] * 0.55;
    lo = hi = t.pos;
    while (lo > base && Q[lo - 1 - base] > m) lo--;
    while (hi < base + Q.length - 1 && Q[hi + 1 - base] > m) hi++;
    hi++;
    if ((hi - lo) * mm < 50) {
      // nur ein Strich: Gibt es die zweite Wandseite daneben? Sonst eine dünne Wand um den Strich
      const other = Q.map((z, i) => ({ z, c: i + base })).filter((o) => o.z > m * 1.3 && Math.abs(o.c - t.pos) * mm > 70 && Math.abs(o.c - t.pos) * mm < 480).sort((x, y) => Math.abs(x.c - t.pos) - Math.abs(y.c - t.pos))[0];
      if (other) { lo = Math.min(lo, other.c); hi = Math.max(hi, other.c + 1); } else { const c = (lo + hi) / 2; lo = c - THIN / 2 / mm; hi = c + THIN / 2 / mm; }
    }
    // Enden bis zum Ende der Linie verlängern oder kürzen
    const c = Math.round((lo + hi) / 2), on = (u: number) => at(t, u, c) || at(t, u, Math.round(lo + 1)) || at(t, u, Math.round(hi - 1)), far = 700 / mm;
    for (let i = 0; i < far && on(u0 - 1); i++) u0--;
    for (let i = 0; i < far && on(u1 + 1); i++) u1++;
    for (let i = 0; i < far && u0 < u1 && !on(u0); i++) u0++;
    for (let i = 0; i < far && u1 > u0 && !on(u1); i++) u1--;
  }
  // an vorhandene Wände anschließen (Ecke, T-Stoß)
  if (straight) for (const p of walls) {
    const X = p.map((q) => q.x * t.d.x + q.y * t.d.y), C = p.map((q) => q.x * t.n.x + q.y * t.n.y), x0 = Math.min(...X), x1 = Math.max(...X), near = (u: number, v: number) => Math.abs(u - v) < REACH / mm;
    if (Math.min(...C) > hi + 300 / mm || Math.max(...C) < lo - 300 / mm || x1 - x0 > 700 / mm) continue;
    if (near(u0, x0) || near(u0, x1)) u0 = x0;
    if (near(u1, x1) || near(u1, x0)) u1 = x1;
  }
  if ((u1 - u0) * mm < MIN_LENGTH / 2) return null;
  return [[u0, lo], [u1, lo], [u1, hi], [u0, hi]].map(([u, c]) => ({ x: u * t.d.x + c * t.n.x, y: u * t.d.y + c * t.n.y }));
}
