/**
 * Kamerabild verfolgen, ohne AR-Dienste: läuft in jedem Browser mit Kamera.
 * Markante Stellen (Ecken von Tür, Fenster, Fugen) werden von Bild zu Bild wiedergefunden. Jede Stelle bekommt einen Ort auf
 * der Wand oder auf dem Boden, daraus ergibt sich in jedem Bild, wo das Handy steht. Welt in Metern, y nach oben; die Wand
 * geht durch den Punkt `wall.p` mit der Normalen `wall.n`, der Boden liegt bei y = 0. Kamera blickt nach -z.
 */
const LV = 3, HW = 4, N = (2 * HW + 1) ** 2;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** R * v und Rᵀ * v, R zeilenweise, Kamera nach Welt */
const mul = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const mulT = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
export const mat = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; };
export const flip = (R) => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
export function rot(w) { const a = Math.hypot(...w); if (a < 1e-9) return [1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1]; const [x, y, z] = w.map((v) => v / a), c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }

const log = (R) => { const a = Math.acos(Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2))), k = a < 1e-6 ? 0.5 : a / 2 / Math.sin(a); return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k]; };

/** 6 × 6 lösen (Cholesky); false, wenn unbestimmt */
function solve6(A, b) {
  const L = new Float64Array(36), x = new Float64Array(6);
  for (let i = 0; i < 6; i++) for (let j = 0; j <= i; j++) { let s = A[i * 6 + j]; for (let k = 0; k < j; k++) s -= L[i * 6 + k] * L[j * 6 + k]; if (i === j) { if (s <= 1e-12) return null; L[i * 7] = Math.sqrt(s); } else L[i * 6 + j] = s / L[j * 7]; }
  for (let i = 0; i < 6; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * 6 + k] * x[k]; x[i] = s / L[i * 7]; }
  for (let i = 5; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < 6; k++) s -= L[k * 6 + i] * x[k]; x[i] = s / L[i * 7]; }
  return x;
}

export class Follow {
  /** w, h: Größe des verkleinerten Kamerabilds, f: Brennweite in dessen Bildpunkten */
  constructor(w, h, f) { this.w = w; this.h = h; this.f = f; this.R = [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.C = [0, 1.6, 0]; this.wall = { p: [0, 0, -5], n: [0, 0, 1] }; this.pts = []; this.prev = null; this.good = 0; this.lost = 0; this.no = 0; this.T = new Float32Array(N); this.GX = new Float32Array(N); this.GY = new Float32Array(N); this.speed = [0, 0, 0]; }

  static gray(rgba, n) { const g = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = rgba[j] * 0.3 + rgba[j + 1] * 0.59 + rgba[j + 2] * 0.11; return g; }
  pyramid(g) { const P = [{ d: g, w: this.w, h: this.h }]; for (let l = 1; l < LV; l++) { const a = P[l - 1], w = a.w >> 1, h = a.h >> 1, d = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * a.w + 2 * x; d[y * w + x] = (a.d[i] + a.d[i + 1] + a.d[i + a.w] + a.d[i + a.w + 1]) / 4; } P.push({ d, w, h }); } return P; }

  /** um wie viel ist das ganze Bild verrutscht? Erst sehr grob, dann genauer; so geht auch bei schnellem Schwenk der Faden nicht verloren */
  shift(A, B) {
    const half = (a) => { const w = a.w >> 1, h = a.h >> 1, d = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * a.w + 2 * x; d[y * w + x] = (a.d[i] + a.d[i + 1] + a.d[i + a.w] + a.d[i + a.w + 1]) / 4; } return { d, w, h }; };
    const best = (a, b, cx, cy, n) => { const { w, h } = a; let e0 = 1e9, bx = cx, by = cy; for (let dy = cy - n; dy <= cy + n; dy++) for (let dx = cx - n; dx <= cx + n; dx++) { const x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx), y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy), k = (x1 - x0) * (y1 - y0); let m = 0, e = 0; for (let y = y0; y < y1; y++) for (let x = x0, i = y * w + x0, j = (y + dy) * w + x0 + dx; x < x1; x++, i++, j++) m += b.d[j] - a.d[i]; m /= k; for (let y = y0; y < y1; y++) for (let x = x0, i = y * w + x0, j = (y + dy) * w + x0 + dx; x < x1; x++, i++, j++) e += Math.abs(b.d[j] - a.d[i] - m); e = e / k + 0.02 * Math.hypot(dx, dy); if (e < e0) { e0 = e; bx = dx; by = dy; } } return [bx, by]; };
    const [x, y] = best(half(A[2]), half(B[2]), 0, 0, 7), q = best(A[2], B[2], 2 * x, 2 * y, 1); return [q[0] * 4, q[1] * 4];
  }

  /** Strahl durch einen Bildpunkt auf Wand oder Boden; null, wenn er nichts trifft */
  hit(x, y, onlyFloor = this.floor) {
    const d = mul(this.R, [(x - this.w / 2) / this.f, (this.h / 2 - y) / this.f, -1]), C = this.C, { p, n } = this.wall, at = (t) => [C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t], k = dot(d, n), tw = !onlyFloor && k < -0.05 ? ((p[0] - C[0]) * n[0] + (p[1] - C[1]) * n[1] + (p[2] - C[2]) * n[2]) / k : -1, tf = d[1] < -0.04 ? -C[1] / d[1] : -1;
    if (tw > 0 && tw < 40 && (tf < 0 || tw <= tf)) return at(tw); return tf > 0 && tf < 25 ? at(tf) : null;
  }
  project(X, R = this.R, C = this.C) { const v = mulT(R, [X[0] - C[0], X[1] - C[1], X[2] - C[2]]); return v[2] > -0.1 ? null : [this.w / 2 - v[0] / v[2] * this.f, this.h / 2 + v[1] / v[2] * this.f]; }

  /** Bildausschnitt um x, y in T, dazu die Ableitungen */
  patch(I, x, y, T, GX, GY) {
    const { d, w, h } = I, x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < HW + 1 || y0 < HW + 1 || x0 >= w - HW - 2 || y0 >= h - HW - 2) return false; const a = x - x0, b = y - y0, A = (1 - a) * (1 - b), B = a * (1 - b), C = (1 - a) * b, D = a * b; let k = 0;
    for (let v = -HW; v <= HW; v++) { let i = (y0 + v) * w + x0 - HW; for (let u = -HW; u <= HW; u++, i++, k++) { T[k] = A * d[i] + B * d[i + 1] + C * d[i + w] + D * d[i + w + 1]; if (GX) { GX[k] = (A * (d[i + 1] - d[i - 1]) + B * (d[i + 2] - d[i]) + C * (d[i + w + 1] - d[i + w - 1]) + D * (d[i + w + 2] - d[i + w])) / 2; GY[k] = (A * (d[i + w] - d[i - w]) + B * (d[i + w + 1] - d[i - w + 1]) + C * (d[i + 2 * w] - d[i]) + D * (d[i + 2 * w + 1] - d[i + 1])) / 2; } } }
    return true;
  }
  /** Vorlage T im Bild I suchen, Start bei x, y; gibt [x, y, Fehler] zurück. Helligkeit darf sich ändern. */
  find(I, x, y, T, GX, GY, steps) {
    let xx = 0, xy = 0, yy = 0, mx = 0, my = 0, mt = 0, dev = 0; for (let k = 0; k < N; k++) { mx += GX[k]; my += GY[k]; mt += T[k]; } mx /= N; my /= N; mt /= N;
    for (let k = 0; k < N; k++) { const a = GX[k] - mx, b = GY[k] - my; xx += a * a; xy += a * b; yy += b * b; dev += Math.abs(T[k] - mt); } const det = xx * yy - xy * xy; if (det < 1 || det < 1e-3 * (xx + yy) ** 2 / 4) return null;
    const { d, w, h } = I; let err = 0;
    for (let s = 0; s < steps; s++) {
      const x0 = Math.floor(x), y0 = Math.floor(y); if (!(x0 >= HW && y0 >= HW && x0 < w - HW - 1 && y0 < h - HW - 1)) return null; const a = x - x0, b = y - y0, A = (1 - a) * (1 - b), B = a * (1 - b), C = (1 - a) * b, D = a * b, J = this.J ??= new Float32Array(N); let k = 0, mj = 0;
      for (let v = -HW; v <= HW; v++) { let i = (y0 + v) * w + x0 - HW; for (let u = -HW; u <= HW; u++, i++, k++) mj += J[k] = A * d[i] + B * d[i + 1] + C * d[i + w] + D * d[i + w + 1]; } mj /= N; let ex = 0, ey = 0; err = 0;
      for (k = 0; k < N; k++) { const e = J[k] - mj - T[k] + mt; ex += e * (GX[k] - mx); ey += e * (GY[k] - my); err += Math.abs(e); }
      const dx = -(yy * ex - xy * ey) / det, dy = -(xx * ey - xy * ex) / det; x += dx; y += dy; if (dx * dx + dy * dy < 4e-4) break;
    }
    return [x, y, err / N, err / Math.max(dev, 1)]; // Fehler, Fehler gemessen am Kontrast der Vorlage
  }

  /** neue markante Stellen dort, wo noch keine sind */
  seed(P) {
    const { w, h } = this, I = P[0].d, live = this.pts.filter((p) => p.on), nx = Math.round(w / 26), ny = Math.round(h / 26), cw = (w - 16) / nx, ch = (h - 16) / ny, taken = new Set(live.map((p) => Math.floor((p.x - 8) / cw) + nx * Math.floor((p.y - 8) / ch))), found = [];
    for (let cy = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++) {
      if (taken.has(cx + nx * cy)) continue; let best = 0, bx = 0, by = 0;
      for (let y = Math.floor(8 + cy * ch); y < 8 + (cy + 1) * ch - 1; y += 2) for (let x = Math.floor(8 + cx * cw); x < 8 + (cx + 1) * cw - 1; x += 2) {
        let a = 0, b = 0, c = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const i = (y + v) * w + x + u, gx = I[i + 1] - I[i - 1], gy = I[i + w] - I[i - w]; a += gx * gx; b += gx * gy; c += gy * gy; }
        const m = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (m > best) { best = m; bx = x; by = y; }
      }
      if (best > 900) found.push([best, bx, by]);
    }
    found.sort((a, b) => b[0] - a[0]);
    for (const [, x, y] of found.slice(0, Math.max(0, 90 - live.length))) { const X = this.hit(x, y); if (!X) continue; const p = { x, y, X, on: true, bad: 0, age: 0, T: new Float32Array(N), GX: new Float32Array(N), GY: new Float32Array(N), C: this.C, x0: x, y0: y, no: this.no, dist: Math.hypot(X[0] - this.C[0], X[1] - this.C[1], X[2] - this.C[2]) }; if (!this.patch(P[0], x, y, p.T, p.GX, p.GY)) continue; const c = { T: new Float32Array(N), GX: new Float32Array(N), GY: new Float32Array(N) }; if (this.patch(P[2], x / 4 - 0.375, y / 4 - 0.375, c.T, c.GX, c.GY)) p.far = c; this.pts.push(p); }
    if (this.pts.length > 400) { const old = this.pts.filter((p) => !p.on).sort((a, b) => a.age - b.age).slice(0, this.pts.length - 400); const s = new Set(old); this.pts = this.pts.filter((p) => !s.has(p)); }
  }
  /** mit der jetzigen Lage von vorn anfangen, etwa wenn die Wand von Hand gedreht wurde */
  fresh() { this.pts = []; this.prev = null; this.key = this.ease = null; this.no = 0; this.lost = 0; this.speed = [0, 0, 0]; }
  /** Welt um das Handy größer oder kleiner machen: im Bild ändert sich nichts, nur der Maßstab zum Gestell */
  zoom(k) { const C = [...this.C], g = (X) => [C[0] + (X[0] - C[0]) * k, C[1] + (X[1] - C[1]) * k, C[2] + (X[2] - C[2]) * k], up = C[1] * (k - 1); const s = (X) => { const q = g(X); q[1] += up; return q; }; for (const p of this.pts) { p.X = s(p.X); p.C = s(p.C); p.dist *= k; } this.wall.p = s(this.wall.p); if (this.key) { this.key.C = s(this.key.C); this.key.way *= k; } this.C = s(this.C); this.speed = [0, 0, 0]; return s; }

  /** Kameralage aus den gefundenen Stellen, Ausreißer zählen kaum */
  solve(list, R, C) {
    let sig = 2.5; const f = this.f;
    for (let it = 0; it < 9; it++) {
      const A = new Float64Array(36), b = new Float64Array(6), res = [];
      for (const p of list) {
        const v = mulT(R, [p.X[0] - C[0], p.X[1] - C[1], p.X[2] - C[2]]), z = -v[2]; if (z < 0.1) { p.r = 1e9; continue; } const px = this.w / 2 + v[0] / z * f, py = this.h / 2 - v[1] / z * f, ex = px - p.x, ey = py - p.y, r = Math.hypot(ex, ey); p.r = r; res.push(r); const q = r / (sig * 3); if (q >= 1) continue; const W = (1 - q * q) ** 2;
        // Ableitung nach kleiner Drehung (Kameraachsen) und Verschiebung (Kameraachsen)
        const a = f / z, u = v[0] / z, t = v[1] / z, Jx = [-f * u * t, f * (1 + u * u), f * t, -a, 0, -a * u], Jy = [f * (1 + t * t), -f * u * t, f * u, 0, a, a * t];
        for (let i = 0; i < 6; i++) { b[i] -= W * (Jx[i] * ex + Jy[i] * ey); for (let j = 0; j <= i; j++) A[i * 6 + j] += W * (Jx[i] * Jx[j] + Jy[i] * Jy[j]); }
      }
      if (res.length < 6) return null; for (let i = 0; i < 6; i++) { A[i * 7] *= 1.0001; A[i * 7] += i < 3 ? 1 : 0.5; for (let j = i + 1; j < 6; j++) A[i * 6 + j] = A[j * 6 + i]; }
      const x = solve6(A, b); if (!x) return null; const t = mul(R, [x[3], x[4], x[5]]); C = [C[0] + t[0], C[1] + t[1], C[2] + t[2]]; R = mat(R, rot([x[0], x[1], x[2]])); res.sort((p, q) => p - q); sig = Math.max(0.7, Math.min(4, res[res.length >> 1] * 1.5)); if (Math.hypot(...x) < 1e-6) break;
    }
    const X = [R[0], R[3], R[6]], Y = [R[1], R[4], R[7]], lx = Math.hypot(...X); for (let i = 0; i < 3; i++) X[i] /= lx; const xy = dot(X, Y); for (let i = 0; i < 3; i++) Y[i] -= xy * X[i]; const ly = Math.hypot(...Y); for (let i = 0; i < 3; i++) Y[i] /= ly; const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
    return { R: [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]], C };
  }

  /** nächstes Kamerabild. Ohne Lagesensor: der ist dem Bild je nach Handy um einige Bilder voraus und machte die Verfolgung unruhiger. */
  next(gray) {
    const P = this.pyramid(gray); this.no++; if (this.ease && (this.ease.k -= 0.03) <= 0) this.ease = null; if (!this.prev) { this.prev = P; this.seed(P); this.key = { R: this.R, C: this.C, way: 0 }; this.good = this.pts.length; return true; }
    const go = this.shift(this.prev, P), R0 = mat(this.R, rot([go[1] / this.f, go[0] / this.f, 0])), C0 = this.C.map((v, i) => v + this.speed[i] * 0.6), list = [];
    for (const p of this.pts) if (p.on) { // von Bild zu Bild, grob nach fein
      let x = p.x + go[0], y = p.y + go[1], ok = true;
      for (let l = LV - 1; l >= 0 && ok; l--) { const s = 1 / (1 << l), o = (s - 1) / 2; if (!this.patch(this.prev[l], p.x * s + o, p.y * s + o, this.T, this.GX, this.GY)) { if (l === 0) ok = false; continue; } const q = this.find(P[l], x * s + o, y * s + o, this.T, this.GX, this.GY, l ? 8 : 10); if (!q) { if (l === 0) ok = false; continue; } x = (q[0] - o) / s; y = (q[1] - o) / s; if (l === 0 && q[2] > 14) ok = false; }
      if (!ok) { p.on = false; continue; } p.x = x; p.y = y; list.push(p);
    }
    let S = list.length >= 6 ? this.solve(list, R0, C0) : null; if (S) { let n = 0; for (const p of list) if (p.r < 2.5) n++; if (n < 6 || n < list.length * 0.3) S = null; }
    if (S && Math.hypot(S.C[0] - this.C[0], S.C[1] - this.C[1], S.C[2] - this.C[2]) > 0.6) S = null;
    if (S) { // gegen das erste Aussehen jeder Stelle prüfen: verhindert langsames Wegwandern, holt verdeckte Stellen zurück
      const extra = [], view = this.pts.filter((p) => p.on || this.no % 3 === 0); let tries = 0;
      for (const p of view) { const g = this.project(p.X, S.R, S.C); if (!g) continue; const d = Math.hypot(p.X[0] - S.C[0], p.X[1] - S.C[1], p.X[2] - S.C[2]), k = d / p.dist; if (k < 0.8 || k > 1.25) continue; if (!p.on && (g[0] < 10 || g[1] < 10 || g[0] > this.w - 10 || g[1] > this.h - 10 || tries++ > 25)) continue;
        const q = this.find(P[0], p.on ? p.x : g[0], p.on ? p.y : g[1], p.T, p.GX, p.GY, 8); if (!q || q[2] > 14 || q[3] > (p.on ? 0.8 : 0.5)) continue; if (Math.hypot(q[0] - (p.on ? p.x : g[0]), q[1] - (p.on ? p.y : g[1])) > (p.on ? 1.5 : 4)) continue; p.x = q[0]; p.y = q[1]; if (!p.on) { p.on = true; p.bad = 0; extra.push(p); } }
      S = this.solve(list.filter((p) => p.on).concat(extra), S.R, S.C) ?? S;
    }
    this.prev = P;
    if (!S) { this.lost++; this.good = 0; this.speed = [0, 0, 0]; this.R = R0; for (const p of this.pts) p.on = false; if (this.lost > 1) this.again(P); return false; }
    this.speed = S.C.map((v, i) => 0.5 * this.speed[i] + 0.5 * (v - this.C[i])); this.R = S.R; this.C = S.C; let n = 0; for (const p of this.pts) if (p.on) { p.age++; if (p.r > 2.5) { if (++p.bad > 4) p.dead = true; } else { p.bad = 0; n++; } } this.pts = this.pts.filter((p) => !p.dead); this.good = n; this.lost = 0; if (n < 60 && this.no % 4 === 0) this.seed(P); return true;
  }
  /**
   * Beim Herumgehen zeigt sich, wie schräg die Wand wirklich steht, wie das Handy geneigt war und wie weit die Kamera blickt.
   * Alles drei wird aus dem ersten und dem jetzigen Bild bestimmt. Gibt die Drehung der Wand zurück, damit das Gestell mitdreht,
   * sonst null. wall.p wandert dabei mit: im ersten Bild bleibt es an der gleichen Stelle.
   */
  refine() {
    if (this.floor || !this.key || this.no % 15) return null; const K = this.key, list = this.pts.filter((p) => p.on && p.no <= 1 && p.r < 5), way = Math.hypot(...this.C.map((v, i) => v - K.C[i])), far = Math.abs(dot(K.C.map((v, i) => v - this.wall.p[i]), this.wall.n));
    if (list.length < 16 || way < 0.14 * far || way < K.way * 1.2) return null; K.way = way; this.f0 ??= this.f;
    const now = { R: this.R, C: this.C, f: this.f, n: this.wall.n, p: this.wall.p, KR: K.R }, old = list.map((p) => p.X), local = mulT(K.R, now.p.map((v, i) => v - K.C[i]));
    const set = ([a, b, k]) => { const c = Math.cos(a), q = Math.sin(a), R = mat([1, 0, 0, 0, Math.cos(b), -Math.sin(b), 0, Math.sin(b), Math.cos(b)], now.KR); this.f = now.f * Math.exp(k); this.wall = { n: [now.n[0] * c + now.n[2] * q, now.n[1], now.n[2] * c - now.n[0] * q], p: mul(R, [local[0] * now.f / this.f, local[1] * now.f / this.f, local[2]]).map((v, i) => v + K.C[i]) }; return R; };
    const test = (v) => {
      const R = set(v); this.R = R; this.C = K.C; const use = []; for (const p of list) { const X = this.hit(p.x0, p.y0); if (X) { p.X = X; use.push(p); } } if (use.length < 12) return { e: 1e9, v };
      const S = this.solve(use, mat(mat(R, flip(now.KR)), now.R), now.C); if (!S) return { e: 1e9, v }; const l = use.map((p) => Math.min(4, p.r)), f = Math.log(this.f / this.f0); return { e: l.reduce((x, y) => x + y, 0) / l.length + f * f * 25 + v[1] * v[1] * 2, S, v, R };
    };
    const zero = test([0, 0, 0]); let best = zero; for (const h of [0.2, 0.1, 0.05, 0.025, 0.0125]) for (let go = 0; go < 4; go++) { const from = best; for (let i = 0; i < 3; i++) for (const d of [-h, h]) { const v = [...from.v]; v[i] += i === 2 ? d / 2 : d; if (Math.abs(v[i]) > 0.7) continue; const t = test(v); if (t.e < best.e) best = t; } if (best === from) break; }
    if (!best.S || best === zero || zero.e < 0.35 || best.e > zero.e * 0.85) { this.f = now.f; this.wall = { p: now.p, n: now.n }; this.R = now.R; this.C = now.C; list.forEach((p, i) => { p.X = old[i]; }); return null; }
    test(best.v); K.R = best.R; this.R = best.S.R; this.C = best.S.C; this.speed = [0, 0, 0]; this.pts = this.pts.filter((p) => p.on); const kept = new Set(list); for (const p of this.pts) if (!kept.has(p)) p.X = this.hit(p.x, p.y); this.pts = this.pts.filter((p) => p.X); return best.v[0];
  }
  /** wie refine, dreht und verschiebt aber gleich das Gestell `at` mit. Auf dem Bildschirm gleitet es in die bessere Lage, statt zu springen. */
  settle(at) {
    const was = this.shown(at), R = this.R, C = this.C, a = this.refine(); if (a === null) return false; at.turn += a; at.p = [...this.wall.p];
    const B = flip(rot([0, at.turn, 0])), D = mat(this.R, flip(R)), g = mat(B, mat(D, was.R)), v = mul(D, was.p.map((x, i) => x - C[i])).map((x, i) => x + this.C[i] - at.p[i]);
    this.ease = { w: log(g), t: mul(B, v), f: was.f, k: 1 }; return true;
  }
  /** wo das Gestell gerade gezeichnet wird: Drehung, Ort, Brennweite */
  shown(at) { const B = rot([0, at.turn, 0]), e = this.ease; if (!e || e.k <= 0) return { R: B, p: [...at.p], f: this.f }; const s = e.k * e.k * (3 - 2 * e.k), t = mul(B, e.t); return { R: mat(B, rot(e.w.map((v) => v * s))), p: at.p.map((v, i) => v + t[i] * s), f: this.f + (e.f - this.f) * s }; }
  /** Faden verloren: bekannte Stellen in der Umgebung suchen, sonst nach einer Weile von hier aus neu anfangen */
  again(P) {
    const hits = []; let tries = 0;
    for (const p of [...this.pts].sort((a, b) => b.age - a.age)) { if (tries > 60) break; const g = this.project(p.X); if (!g || g[0] < 0 || g[1] < 0 || g[0] > this.w || g[1] > this.h) continue; tries++; let [x, y] = g; if (p.far) { const c = this.find(P[2], x / 4 - 0.375, y / 4 - 0.375, p.far.T, p.far.GX, p.far.GY, 15); if (!c || c[3] > 0.6) continue; x = c[0] * 4 + 1.5; y = c[1] * 4 + 1.5; } const q = this.find(P[0], x, y, p.T, p.GX, p.GY, 12); if (q && q[3] < 0.6 && Math.hypot(q[0] - g[0], q[1] - g[1]) < 60) { p.x = q[0]; p.y = q[1]; hits.push(p); } }
    const S = hits.length >= 8 ? this.solve(hits, this.R, this.C) : null, inl = S ? hits.filter((p) => p.r < 2) : []; if (S && inl.length >= 8 && inl.length > hits.length * 0.4) { this.R = S.R; this.C = S.C; for (const p of inl) { p.on = true; p.bad = 0; } this.lost = 0; this.good = inl.length; return; }
    if (this.lost > 60) { this.pts = []; this.seed(P); this.good = this.pts.length; this.lost = 0; }
  }
}
