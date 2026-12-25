/**
 * Raumecke im Kamerabild selbst finden: Dort treffen sich drei Linien, die senkrechte Kante zwischen zwei Wänden und je eine Linie
 * links und rechts, wo die Wand auf den Boden (oder die Decke) trifft. Zwei davon müssen mindestens klar zu sehen sein. Ein Türrahmen hat
 * links und rechts dieselbe gerade Linie, eine Möbelecke zeigt in die andere Richtung. Gerechnet wird nur auf dem Gerät.
 */
import { add, dot, mul, unit, v3, type V3 } from "./geo";
import { DEFAULT_FOV, type View } from "./openings";

const RAD = Math.PI / 180;
/** Stelle im Bild, von der Bildmitte aus gemessen; y nach unten, in Bildpunkten von `View` */
interface Px { x: number; y: number }
export interface Seen {
  /** Blickrichtung zur Ecke */
  dir: V3;
  /** Winkel zwischen den beiden Wänden, von oben gesehen (Grad) */
  angle: number;
  /** Blick zu den Enden der drei Linien: senkrecht, links, rechts */
  ends: [V3, V3, V3];
  sure: number;
}
/** so weit neben dem Fadenkreuz wird gesucht (Grad) */
export const CORNER_NEAR = 8;
const MIN = 0.02, LEN = 34, FROM = 4;

/** `up` = Ecke oben an der Decke, sonst unten am Boden. null = hier ist keine klare Ecke */
export function cornerNear(v: View, up: boolean, fov = DEFAULT_FOV): Seen | null {
  const m = Math.max(v.w, v.h) / 2 / Math.tan((fov * RAD) / 2), W = v.w, H = v.h, cx = W / 2 - 0.5, cy = H / 2 - 0.5, L = new Float32Array(W * H);
  for (let i = 0; i < L.length; i++) L[i] = Math.log(v.px[i] + 14);
  const g = (x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return NaN; const s = x - i, t = y - j, k = j * W + i; return (L[k] * (1 - s) + L[k + 1] * s) * (1 - t) + (L[k + W] * (1 - s) + L[k + W + 1] * s) * t; };
  const ray = (p: Px): V3 => unit(add(add(mul(v.f, m), v.r, p.x), v.u, -p.y)), px = (d: V3): Px | null => { const z = dot(d, v.f); return z < 0.2 ? null : { x: (dot(d, v.r) / z) * m, y: (-dot(d, v.u) / z) * m }; };
  /** So klar läuft von `p` in Richtung (dx, dy) eine Kante: überall derselbe Helligkeitssprung */
  const line = (p: Px, dx: number, dy: number, len: number, step = 3, wide = 1.4): number => {
    let s = 0, n = 0, k = 0; for (let t = FROM; t <= len; t += step) { const x = cx + p.x + dx * t, y = cy + p.y + dy * t, d = g(x - dy * wide, y + dx * wide) - g(x + dy * wide, y - dx * wide); if (!(d === d)) return 0; const c = d > 0.14 ? 0.14 : d < -0.14 ? -0.14 : d; s += c; k++; if (c > 0.012) n++; else if (c < -0.012) n--; }
    return Math.abs(n) < k * 0.66 ? 0 : Math.abs(s) / k;
  };
  /** lotrecht im Bild: vom Boden nach oben, von der Decke nach unten */
  const plumb = (p: Px): Px | null => { const d = ray(p), q = px(unit(add(d, v3(0, 0, up ? -0.05 : 0.05)))); if (!q) return null; const l = Math.hypot(q.x - p.x, q.y - p.y); return l < 1e-3 ? null : { x: (q.x - p.x) / l, y: (q.y - p.y) / l }; };
  type Hit = { p: Px; b: Px; l: number; r: number; V: number; Lq: number; Rq: number; score: number };
  /** Winkel unter der Waagrechten: `side` −1 links, 1 rechts; gedreht um das Lot */
  const arm = (b: Px, side: number, a: number): Px => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD), hx = up ? b.y : -b.y, hy = up ? -b.x : b.x; return { x: hx * c * side - b.x * s, y: hy * c * side - b.y * s }; };
  const best = (p: Px, b: Px, V: number, len: number, step: number, l0 = 2, l1 = 80, r0 = l0, r1 = l1): Hit | null => {
    let l = 0, lq = 0, r = 0, rq = 0; for (let a = l0; a <= l1; a += step) { const q = arm(b, -1, a), s = line(p, q.x, q.y, len); if (s > lq) { lq = s; l = a; } } if (lq < MIN) return null;
    for (let a = r0; a <= r1; a += step) { const q = arm(b, 1, a), s = line(p, q.x, q.y, len); if (s > rq) { rq = s; r = a; } } if (rq < MIN) return null;
    return { p, b, l, r, V, Lq: lq, Rq: rq, score: (V ? Math.min(V, 0.08) + Math.min(lq, 0.08) + Math.min(rq, 0.08) : 2 * Math.min(lq, rq) + lq + rq) - Math.hypot(p.x, p.y) * 0.0006 }; // ohne Lot zählt der stärkste Sprung, sonst gewinnt eine Fuge im Boden
  };
  const turnOf = (h: Hit, side: number, a: number): V3 | null => { const q = arm(h.b, side, a), A = ray(h.p), B = ray({ x: h.p.x + q.x * 20, y: h.p.y + q.y * 20 }); if (A.z * B.z <= 0 || Math.abs(B.z) < 0.02) return null; return unit(add(mul(B, 1 / Math.abs(B.z)), A, -1 / Math.abs(A.z))); };
  function wall(h: Hit): number | null { const a = turnOf(h, -1, h.l), b = turnOf(h, 1, h.r); if (!a || !b) return null; const w = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD; return w > 60 && w < 128 ? w : null; }
  const R = m * Math.tan(CORNER_NEAR * RAD), hits: Hit[] = [];
  for (let y = -R; y <= R; y += 2) for (let x = -R; x <= R; x += 1.5) {
    if (x * x + y * y > R * R) continue; const p = { x, y }, e = ray(p).z; if (up ? e < 0.05 : e > -0.05) continue;
    const b = plumb(p); if (!b) continue; const V = line(p, b.x, b.y, LEN); if (V < MIN) continue; const h = best(p, b, V, LEN, 6); if (h && wall(h) !== null) hits.push(h);
  }
  // Gleich helle Wände: Die senkrechte Kante ist nicht zu sehen. Dann reichen die beiden anderen Linien, sie müssen aber klarer sein
  const two = !hits.length;
  if (two) for (let y = -R; y <= R; y += 2) for (let x = -R; x <= R; x += 3) {
    if (x * x + y * y > R * R) continue; const p = { x, y }, e = ray(p).z; if (up ? e < 0.05 : e > -0.05) continue; const b = plumb(p), h = b && best(p, b, 0, LEN, 6); if (h && Math.min(h.Lq, h.Rq) > MIN * 1.6 && wall(h) !== null) hits.push(h);
  }
  if (!hits.length) return null;
  const fine = (h: Hit): Hit => { let q = h; for (const s of [1, 0.5]) { const c = q; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const p = { x: c.p.x + i * s, y: c.p.y + j * s }, b = plumb(p); if (!b) continue; const V = two ? 0 : line(p, b.x, b.y, LEN + 10, 2); if (!two && V < MIN) continue; const n = best(p, b, V, LEN + 10, 2 * s, c.l - 5 * s, c.l + 5 * s, c.r - 5 * s, c.r + 5 * s); if (n && n.score > q.score && wall(n) !== null) q = n; } } return q; };
  hits.sort((a, b) => b.score - a.score); let top = fine({ ...hits[0], score: 0 }); if (!top.score) return null;
  // Eine Fußleiste gibt zwei gleiche Linien übereinander: Die am Boden zählt
  const low = hits.filter((h) => { const d = (top.p.x - h.p.x) * h.b.x + (top.p.y - h.p.y) * h.b.y, off = Math.abs((h.p.x - top.p.x) * h.b.y - (h.p.y - top.p.y) * h.b.x); return d > 2.5 && d < 9 && off < 2 && Math.abs(h.l - top.l) < 12 && Math.abs(h.r - top.r) < 12 && Math.min(h.Lq, h.Rq) > MIN * 1.5 && h.score > top.score * 0.5; }).sort((a, b) => b.score - a.score)[0];
  if (low) { const f = fine({ ...low, score: 0 }); if (f.score) top = f; }
  // Jede der drei Linien für sich genau einpassen; die Ecke ist ihr Schnittpunkt
  const fit = (d: Px): { d: Px; o: number } => {
    let b = { d, o: 0, s: 0 }; for (let w = -8; w <= 8; w += 1) { const c = Math.cos(w * RAD), z = Math.sin(w * RAD), q = { x: d.x * c - d.y * z, y: d.x * z + d.y * c }; for (let o = -3.5; o <= 3.5; o += 0.5) { const e = line({ x: top.p.x - q.y * o, y: top.p.y + q.x * o }, q.x, q.y, LEN + 12, 2, 0.7); if (e > b.s) b = { d: q, o, s: e }; } }
    return b;
  };
  let F = [top.b, arm(top.b, -1, top.l), arm(top.b, 1, top.r)].map((d) => ({ d, o: 0 }));
  for (let k = 0; k < 4; k++) {
    F = F.map((f) => fit(f.d)); let xx = 0, xy = 0, yy = 0, bx = 0, by = 0;
    for (const f of two ? F.slice(1) : F) { const nx = -f.d.y, ny = f.d.x; xx += nx * nx; xy += nx * ny; yy += ny * ny; bx += nx * f.o; by += ny * f.o; }
    const det = xx * yy - xy * xy; if (det < 0.05) break; const q = { x: (yy * bx - xy * by) / det, y: (xx * by - xy * bx) / det }, far = Math.hypot(q.x, q.y); if (far > 14) return null;
    top.p = { x: top.p.x + q.x, y: top.p.y + q.y }; if (far < 0.4) break;
  }
  // Jede Linie muss auf ihrer ganzen Länge zu sehen sein. Die Kante eines Möbelstücks hört vorher auf
  const whole = (d: Px): boolean => { let way = 0; for (let t = 0; t < 48; t += 12) { let ok = false, out = false; for (let o = -1; o <= 1 && !ok; o += 0.5) { let s = 0, n = 0; for (let k = FROM + t; k < FROM + t + 12; k += 1.5) { const x = cx + top.p.x + d.x * k - d.y * o, y = cy + top.p.y + d.y * k + d.x * o, e = g(x - d.y, y + d.x) - g(x + d.y, y - d.x); if (!(e === e)) { out = true; break; } s += e; n++; } if (out) break; const q = s / n; ok = Math.abs(q) > MIN * 0.8 && (!way || q * way > 0); if (ok && !way) way = q; } if (!ok && !out) return false; } return true; };
  if (!whole(F[1].d) || !whole(F[2].d)) return null;
  // Hört unter der Linie der „Boden“ auf und die Wand geht darunter weiter, ist es die Oberkante eines Möbelstücks.
  // Das passiert auf einen Schlag, ein Boden im Lichtschein wird nur langsam heller
  const ends = (d: Px): boolean => {
    const k = -d.y * top.b.x + d.x * top.b.y > 0 ? 1 : -1, tone = (t0: number, side: number): number => { let q = 0, n = 0; for (let t = t0; t < t0 + 8; t += 1.5) for (let o = 2.5; o <= 5.5; o += 1) { const e = g(cx + top.p.x + d.x * t - d.y * o * k * side, cy + top.p.y + d.y * t + d.x * o * k * side); if (e === e) { q += e; n++; } } return n < 12 ? NaN : q / n; };
    const w = (tone(10, 1) + tone(18, 1)) / 2, f = (tone(10, -1) + tone(18, -1)) / 2, step = Math.abs(f - w); if (!(step > MIN * 2)) return false;
    for (let t = 26, n = 0; t <= 66; t += 4) { n = Math.abs(tone(t, 1) - w) < step * 0.3 && Math.abs(tone(t, -1) - w) < step * 0.3 ? n + 1 : 0; if (n > 1 && Math.abs(tone(t - 16, -1) - f) < step * 0.35) return true; }
    return false;
  };
  if (ends(F[1].d) || ends(F[2].d)) return null;
  // Läuft eine der Linien hinter der Ecke gerade weiter, ist es eine durchgehende Wand mit Tür oder Schrank
  for (const [f, q] of [[F[1], top.Lq], [F[2], top.Rq]] as const) for (let w = -6; w <= 6; w += 2) for (let o = -1; o <= 1; o++) { const c = Math.cos(w * RAD), z = Math.sin(w * RAD), dx = -(f.d.x * c - f.d.y * z), dy = -(f.d.x * z + f.d.y * c); if (line({ x: top.p.x - dy * o, y: top.p.y + dx * o }, dx, dy, LEN) > Math.max(MIN, q * 0.4)) return null; }
  const floor = (d: Px): V3 | null => { const A = ray(top.p), B = ray({ x: top.p.x + d.x * 25, y: top.p.y + d.y * 25 }); return Math.abs(B.z) < 0.02 || A.z * B.z <= 0 ? null : unit(add(mul(B, 1 / Math.abs(B.z)), A, -1 / Math.abs(A.z))); };
  const A = floor(F[1].d), B = floor(F[2].d); if (!A || !B) return null; const a = Math.acos(Math.max(-1, Math.min(1, dot(A, B)))) / RAD; if (a < (two ? 72 : 60) || a > (two ? 108 : 128)) return null;
  const far = (q: Px): V3 => ray({ x: top.p.x + q.x * 44, y: top.p.y + q.y * 44 });
  return { dir: ray(top.p), angle: a, ends: [far(two ? top.b : F[0].d), far(F[1].d), far(F[2].d)], sure: top.score };
}
