/**
 * Fotografierter Plan: das Blatt im Foto finden, sein wahres Seitenverhältnis bestimmen und das Papier gleichmäßig hell machen.
 * Rein rechnerisch (keine KI, kein Server), nur auf diesem Gerät.
 */
import type { Point as P } from "../viewport";

export interface Sheet { corners: P[]; /** 0..1, unter 0,5 = lieber nachsehen lassen */ sure: number; /** ein Stück vom Blatt liegt außerhalb des Fotos */ cut?: boolean }

function hull(p: P[]): P[] {
  p.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (q: P[]) => { const o: P[] = []; for (const c of q) { while (o.length > 1 && (o[o.length - 1].x - o[o.length - 2].x) * (c.y - o[o.length - 2].y) - (o[o.length - 1].y - o[o.length - 2].y) * (c.x - o[o.length - 2].x) <= 0) o.pop(); o.push(c); } o.pop(); return o; };
  return [...half(p), ...half(p.slice().reverse())];
}
const area = (p: P[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
const cut = (a: P, b: P, c: P, d: P): P | null => { const n = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x); if (Math.abs(n) < 1e-6) return null; const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / n; return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }; };

/** Vieleck auf vier Seiten bringen: immer die Seite weglassen, deren Wegfall am wenigsten Fläche dazugibt */
function four(h: P[], w: number, ht: number): P[] | null {
  const p = h.slice(), rim = (a: P, b: P) => (a.x < 1.5 && b.x < 1.5) || (a.y < 1.5 && b.y < 1.5) || (a.x > w - 1.5 && b.x > w - 1.5) || (a.y > ht - 1.5 && b.y > ht - 1.5);
  while (p.length > 4) {
    let best = -1, add = Infinity, at: P | null = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], d = p[(i + 2) % p.length];
      const q = cut(a, b, d, c); if (!q) continue;
      // Schnittpunkt muss vor den beiden Nachbarseiten liegen
      if ((q.x - b.x) * (b.x - a.x) + (q.y - b.y) * (b.y - a.y) < 0 || (q.x - c.x) * (c.x - d.x) + (q.y - c.y) * (c.y - d.y) < 0) continue;
      // am Bildrand abgeschnittene Ecken sind keine Blattkanten: zuerst weglassen
      const g = area([b, q, c]) * (rim(b, c) ? .04 : 1); if (g < add) { add = g; best = i; at = q; }
    }
    if (best < 0 || !at) return null;
    const j = (best + 1) % p.length; p[best] = at; p.splice(j, 1);
  }
  return p.length === 4 ? p : null;
}

const clip = (q: P[], w: number, h: number): P[] => [[1, 0, 0], [-1, 0, w], [0, 1, 0], [0, -1, h]].reduce((p, [a, b, c]) => p.flatMap((s, i) => { const e = p[(i + 1) % p.length], ds = a * s.x + b * s.y + c, de = a * e.x + b * e.y + c, t = ds / (ds - de), m = { x: s.x + (e.x - s.x) * t, y: s.y + (e.y - s.y) * t }; return ds >= 0 ? (de >= 0 ? [e] : [m]) : de >= 0 ? [m, e] : []; }), q);

export function findSheet(data: Uint8ClampedArray, W: number, H: number): Sheet {
  const k = Math.max(W, H) / 420, w = Math.round(W / k), h = Math.round(H / k), N = w * h;
  // verkleinern und glätten
  const v = new Float32Array(N), c = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const o = (Math.min(H - 1, Math.floor((y + (j + .5) / 4) * k)) * W + Math.min(W - 1, Math.floor((x + (i + .5) / 4) * k))) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2]; n++; }
    r /= n; g /= n; b /= n; const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    v[y * w + x] = lo; c[y * w + x] = hi - lo;
  }
  // Striche auf dem Papier überdecken: hellster Wert der Umgebung, danach zurück
  const pass = (s: Float32Array, R: number, max: boolean) => { const f = max ? Math.max : Math.min, t = new Float32Array(N), o = new Float32Array(N); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = s[y * w + x]; for (let i = Math.max(0, x - R); i <= Math.min(w - 1, x + R); i++) m = f(m, s[y * w + i]); t[y * w + x] = m; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = t[y * w + x]; for (let i = Math.max(0, y - R); i <= Math.min(h - 1, y + R); i++) m = f(m, t[i * w + x]); o[y * w + x] = m; } return o; };
  const L = pass(pass(v, 3, true), 3, false);
  const hist = new Array(256).fill(0); for (const q of L) hist[Math.min(255, Math.round(q))]++;
  let sum = 0; hist.forEach((n, i) => (sum += n * i));
  let wb = 0, sb = 0, top = -1, otsu = 128; hist.forEach((n, i) => { wb += n; sb += n * i; const wf = N - wb; if (!wb || !wf) return; const d = sb / wb - (sum - sb) / wf, z = wb * wf * d * d; if (z > top) { top = z; otsu = i; } });
  let best: { q: P[]; s: number } | null = null;
  // zweite Lesart: von der hellen Mitte aus weiterlaufen, ein weicher Schatten stört nicht, die Blattkante hält auf
  const G = pass(L, 1, true), g0 = pass(L, 1, false); for (let i = 0; i < N; i++) G[i] -= g0[i];
  for (const off of [0, -30, -18, -9, 9, 18, 30, 45, 1007, 1010, 1014, 1019, 1025]) {
    const t = off > 1000 ? 0 : otsu + off; if (!t ? false : t < 20 || t > 250) continue;
    let m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = (t ? L[i] > t : G[i] < off - 1000) ? 1 : 0;
    // größte zusammenhängende helle Fläche
    const id = new Int32Array(N), st: number[] = []; let no = 0, big = 0, size = 0;
    for (let i = 0; i < N; i++) if (m[i] && !id[i]) { no++; let n = 0; id[i] = no; st.push(i); while (st.length) { const o = st.pop()!; n++; const x = o % w; for (const j of [x ? o - 1 : -1, x < w - 1 ? o + 1 : -1, o - w, o + w]) if (j >= 0 && j < N && m[j] && !id[j]) { id[j] = no; st.push(j); } } if (n > size) { size = n; big = no; } }
    if (size < N * .1) continue;
    if (!t) { const z = new Float32Array(N); for (let i = 0; i < N; i++) z[i] = id[i] === big ? 1 : 0; const e = pass(z, 1, true); for (let i = 0; i < N; i++) id[i] = e[i] ? big : 0; }
    const E: P[] = []; let edge = 0;
    for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (id[y * w + x] === big) { if (a < 0) a = x; b = x; } if (a >= 0) { E.push({ x: a, y }, { x: b + 1, y }, { x: a, y: y + 1 }, { x: b + 1, y: y + 1 }); if (a === 0) edge++; if (b === w - 1) edge++; } }
    for (let x = 0; x < w; x++) { if (id[x] === big) edge++; if (id[(h - 1) * w + x] === big) edge++; }
    const H0 = hull(E); let q = four(H0, w, h); if (!q) continue;
    // Seiten an den echten Blattrand legen (robust gegen Knicke und Finger am Rand)
    let B = E.concat(); for (let x = 0; x < w; x++) { let a = -1, b = -1; for (let y = 0; y < h; y++) if (id[y * w + x] === big) { if (a < 0) a = y; b = y; } if (a >= 0) B.push({ x: x + .5, y: a }, { x: x + .5, y: b + 1 }); }
    B = B.filter((p) => p.x > 2 && p.y > 2 && p.x < w - 2 && p.y < h - 2);
    const side = q.map((a, i) => { const b = q![(i + 1) % 4], D = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / D, uy = (b.y - a.y) / D; let n0 = 0, n1 = 0, use = B.filter((p) => { const u = (p.x - a.x) * ux + (p.y - a.y) * uy, z = (p.x - a.x) * -uy + (p.y - a.y) * ux; return u > D * .06 && u < D * .94 && Math.abs(z) < 5; }); for (let r = 0; r < 3 && use.length > 12; r++) { let su = 0, sz = 0, suu = 0, suz = 0; const z = use.map((p) => { const u = (p.x - a.x) * ux + (p.y - a.y) * uy, y = (p.x - a.x) * -uy + (p.y - a.y) * ux; su += u; sz += y; suu += u * u; suz += u * y; return [u, y]; }), n = use.length, d = n * suu - su * su; if (Math.abs(d) < 1) break; n1 = (n * suz - su * sz) / d; n0 = (sz - n1 * su) / n; use = use.filter((_, i) => Math.abs(z[i][1] - n0 - n1 * z[i][0]) < 2.2 - r * .5); } const at = (u: number) => ({ x: a.x + ux * u - uy * (n0 + n1 * u), y: a.y + uy * u + ux * (n0 + n1 * u) }); return [at(0), at(D)]; });
    const r = side.map((s, i) => cut(...(side[(i + 3) % 4] as [P, P]), ...(s as [P, P]))); if (r.every((p, i) => p && Math.hypot(p.x - q![i].x, p.y - q![i].y) < 14)) q = r as P[];
    const A = area(q), In = area(clip(q, w, h)), fill = area(H0) / In, solid = size / In, len = q.map((a, i) => Math.hypot(a.x - q![(i + 1) % 4].x, a.y - q![(i + 1) % 4].y)), rel = Math.min(...len) / Math.max(...len);
    if (In > N * .985 || In < N * .12 || A > In * 1.6 || rel < .25) continue;
    // Kontrast am Rand: innen hell, außen dunkler
    let jump = 0; q.forEach((a, i) => { const b = q![(i + 1) % 4], D = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / D, ny = (b.x - a.x) / D, mx = q!.reduce((s, p) => s + p.x / 4, 0), my = q!.reduce((s, p) => s + p.y / 4, 0), sg = (mx - a.x) * nx + (my - a.y) * ny > 0 ? 1 : -1; let ok = 0, n = 0; for (let u = .08; u < .93; u += .05) { const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, g = (d: number) => { const X = Math.round(x + nx * sg * d), Y = Math.round(y + ny * sg * d); return X < 0 || Y < 0 || X >= w || Y >= h ? null : L[Y * w + X]; }, ii = g(5), oo = g(-5); if (ii === null || oo === null) continue; n++; if (ii - oo > 14) ok++; } jump += n ? ok / n / 4 : .1; });
    const s = Math.min(1, fill) * .3 + Math.min(1, solid) * .25 + jump * .45 - Math.min(.25, edge / (w + h));
    if (!best || s > best.s + .004) best = { q, s };
  }
  const full = [{ x: W * .06, y: H * .06 }, { x: W * .94, y: H * .06 }, { x: W * .94, y: H * .94 }, { x: W * .06, y: H * .94 }];
  if (!best || best.s < .6) return { corners: full, sure: 0 };
  // im Uhrzeigersinn, oben links zuerst
  let q = best.q.map((p) => ({ x: p.x * k, y: p.y * k })); const mx = q.reduce((s, p) => s + p.x / 4, 0), my = q.reduce((s, p) => s + p.y / 4, 0);
  q = q.sort((a, b) => Math.atan2(a.y - my, a.x - mx) - Math.atan2(b.y - my, b.x - mx)); const i = q.reduce((m, p, j) => (p.x + p.y < q[m].x + q[m].y ? j : m), 0);
  return { corners: [...q.slice(i), ...q.slice(0, i)], sure: Math.min(1, best.s), cut: q.some((p) => p.x < -W * .02 || p.y < -H * .02 || p.x > W * 1.02 || p.y > H * 1.02) };
}

/** wahres Seitenverhältnis Breite:Höhe aus der Perspektive (Bildmitte = Kameramitte); nahe an DIN A wird DIN A genommen */
export function sheetRatio(c: P[], W: number, H: number): number {
  const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y), plain = (d(c[0], c[1]) + d(c[3], c[2])) / (d(c[0], c[3]) + d(c[1], c[2]));
  const m = (p: P) => [p.x - W / 2, p.y - H / 2, 1], [m1, m2, m4, m3] = c.map(m), X = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const x14 = X(m1, m4), k2 = dot(x14, m3) / dot(X(m2, m4), m3), k3 = dot(x14, m2) / dot(X(m3, m4), m2), n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]), big = Math.max(W, H);
  let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  // Handys: Brennweite etwa 0,6 bis 1,6 mal lange Bildseite; außerhalb ist die Rechnung nicht verlässlich
  if (!(f2 > (.55 * big) ** 2 && f2 < (1.8 * big) ** 2)) f2 = (.78 * big) ** 2;
  const len = (n: number[]) => (n[0] ** 2 + n[1] ** 2) / f2 + n[2] ** 2, r = Math.sqrt(len(n2) / len(n3)), v = Number.isFinite(r) && r > .2 && r < 5 ? r : plain;
  for (const a of [Math.SQRT2, Math.SQRT1_2]) if (Math.abs(v / a - 1) < .13) return a;
  return v;
}

/** Schatten und Farbstich vom Papier nehmen: Der Untergrund wird überall gleich hell, Striche bleiben. Ändert `d` selbst. */
export function evenPaper(d: Uint8ClampedArray, W: number, H: number): void {
  const c = 40, w = Math.ceil(W / c), h = Math.ceil(H / c), tone = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l: number[][] = [[], [], []];
    for (let j = 2; j < c; j += 4) for (let i = 2; i < c; i += 4) { const X = x * c + i, Y = y * c + j; if (X < W && Y < H) for (let k = 0; k < 3; k++) l[k].push(d[(Y * W + X) * 4 + k]); }
    l.forEach((q, k) => { q.sort((a, b) => a - b); tone[k][y * w + x] = q[Math.floor(q.length * 0.85)] ?? 255; });
  }
  // dicke Wände dürfen den Untergrund nicht dunkel machen: erst den hellsten Wert der Nachbarfelder nehmen, dann genauso weit zurück
  // (ringsum zwei Felder Rand, damit der Verlauf auch am Blattrand stimmt)
  const pw = w + 4, ph = h + 4, clamp = (v: number, m: number) => Math.min(m - 1, Math.max(0, v));
  const base = tone.map((s) => {
    let a = new Float32Array(pw * ph);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) a[y * pw + x] = s[clamp(y - 2, h) * w + clamp(x - 2, w)];
    for (let r = 0; r < 4; r++) {
      const f = r < 2 ? Math.max : Math.min, o = a.slice();
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { let q = a[y * pw + x]; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) q = f(q, a[clamp(y + j, ph) * pw + clamp(x + i, pw)]); o[y * pw + x] = q; }
      a = o;
    }
    return a;
  });
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1, y / c - 0.5)), y0 = Math.floor(fy), b = fy - y0, y1 = Math.min(h - 1, y0 + 1);
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1, x / c - 0.5)), x0 = Math.floor(fx), a = fx - x0, x1 = Math.min(w - 1, x0 + 1), o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) { const s = base[k], t = (y0 + 2) * pw + 2, u = (y1 + 2) * pw + 2, q = (s[t + x0] * (1 - a) + s[t + x1] * a) * (1 - b) + (s[u + x0] * (1 - a) + s[u + x1] * a) * b; d[o + k] = Math.min(255, (d[o + k] / Math.max(40, q)) * 250); }
    }
  }
}
