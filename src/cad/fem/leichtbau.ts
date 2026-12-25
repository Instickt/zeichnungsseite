/** Leichtbau: Aus der Materialverteilung (0…1 je Knoten) wird ein geschlossener Körper, der sich ansehen und als STL speichern lässt. */
import type { KernErgebnis } from "./typen";
import { ACHT } from "./anzeige";

export interface TopoNetz { pos: Float32Array; idx: Uint32Array; volumen: number }

/** Verteilung über die Nachbarn mitteln, sonst zeichnet sich das Netz am Rand als Zacken ab. Seiten mit Last oder Lager bleiben voll stehen. */
function geglaettet(e: KernErgebnis): Float32Array {
  const D = e.dichte!, n = e.knoten;
  let d = Float32Array.from(D);
  {
    const s = new Float32Array(n), z = new Uint16Array(n);
    for (let el = 0; el < e.elemente; el++) { let m = 0; for (let k = 0; k < 10; k++) m += d[e.tets[10 * el + k]]; m /= 10; for (let k = 0; k < 10; k++) { const i = e.tets[10 * el + k]; s[i] += m; z[i]++; } }
    d = d.map((x, i) => (z[i] ? s[i] / z[i] : x));
  }
  return d.map((x, i) => (D[i] > 0.985 ? Math.max(x, Math.min(D[i], x + 0.35)) : x));
}

export function topoNetz(e: KernErgebnis, grenze: number): TopoNetz {
  const D = geglaettet(e), n = e.knoten, d = Float32Array.from(D, (x) => { const v = x - grenze; return Math.abs(v) < 1e-6 ? 1e-6 : v; });
  const pos: number[] = [], idx: number[] = [], nr = new Map<number, number>(), innen: number[] = [];
  const knoten = (k: number): number => { let i = nr.get(k); if (i === undefined) { nr.set(k, (i = pos.length / 3)); pos.push(e.X[3 * k], e.X[3 * k + 1], e.X[3 * k + 2]); innen.push(0); } return i; };
  const schnitt = (a: number, b: number): number => { if (a > b) [a, b] = [b, a]; const key = (a + 1) * n + b; let i = nr.get(key); if (i === undefined) { nr.set(key, (i = pos.length / 3)); const t = d[a] / (d[a] - d[b]); for (let c = 0; c < 3; c++) pos.push(e.X[3 * a + c] + t * (e.X[3 * b + c] - e.X[3 * a + c])); innen.push(1); } return i; };
  // Schnittfläche im Inneren
  for (let el = 0; el < e.elemente; el++) {
    const T = 10 * el; let m = 0; for (let k = 0; k < 10; k++) if (d[e.tets[T + k]] > 0) m++;
    if (!m || m === 10) continue;
    for (let s = 0; s < 32; s += 4) {
      const q = [0, 1, 2, 3].map((i) => e.tets[T + ACHT[s + i]]), a = q.filter((x) => d[x] > 0), b = q.filter((x) => d[x] <= 0);
      if (!a.length || !b.length) continue;
      const v = a.length === 2 ? [schnitt(a[0], b[0]), schnitt(a[0], b[1]), schnitt(a[1], b[1]), schnitt(a[1], b[0])] : a.length === 1 ? b.map((x) => schnitt(a[0], x)) : a.map((x) => schnitt(x, b[0]));
      // Außenseite zeigt vom Material weg
      const P = (i: number) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], [A, B, C] = [P(v[0]), P(v[1]), P(v[2])], o = a[0];
      const x = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
      const s0 = x[0] * (e.X[3 * o] - A[0]) + x[1] * (e.X[3 * o + 1] - A[1]) + x[2] * (e.X[3 * o + 2] - A[2]);
      if (s0 > 0) v.reverse();
      for (let i = 2; i < v.length; i++) idx.push(v[0], v[i - 1], v[i]);
    }
  }
  const ni = innen.slice(), offen = new Map<string, [number, number]>(), rand = new Map<number, { n: number[]; fest: boolean }>();
  // offene Kanten der Schnittfläche = Umriss auf der Außenseite
  for (let i = 0; i < idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = idx[i + j], b = idx[i + ((j + 1) % 3)], k = a < b ? `${a},${b}` : `${b},${a}`; if (offen.has(k)) offen.delete(k); else offen.set(k, [a, b]); }
  // Oberfläche vom Teil, so weit dort Material bleibt
  for (let t = 0; t < e.triTag.length; t++) {
    const k = [0, 1, 2, 3, 4, 5].map((i) => e.tri[6 * t + i]);
    const p = k.slice(0, 3).map((q) => [e.X[3 * q], e.X[3 * q + 1], e.X[3 * q + 2]]), u = p[1].map((x, c) => x - p[0][c]), w = p[2].map((x, c) => x - p[0][c]), nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], nl = Math.hypot(...nn) || 1, N = nn.map((x) => x / nl);
    for (const [a, b, c] of [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]]) {
      const q = [k[a], k[b], k[c]], v: number[] = [];
      for (let i = 0; i < 3; i++) { const x = q[i], y = q[(i + 1) % 3]; if (d[x] > 0) v.push(knoten(x)); if (d[x] > 0 !== d[y] > 0) { const s = schnitt(x, y); ni[s] = 0; v.push(s); const g = rand.get(s); if (!g) rand.set(s, { n: N, fest: false }); else if (g.n[0] * N[0] + g.n[1] * N[1] + g.n[2] * N[2] < 0.97) g.fest = true; } }
      for (let i = 2; i < v.length; i++) idx.push(v[0], v[i - 1], v[i]);
    }
  }
  while (ni.length < pos.length / 3) ni.push(0);
  // lose Krümel ohne Verbindung zum Rest weglassen
  const opa = Int32Array.from({ length: pos.length / 3 }, (_, i) => i), wurzel = (i: number): number => { while (opa[i] !== i) i = opa[i] = opa[opa[i]]; return i; };
  for (let i = 0; i < idx.length; i += 3) { opa[wurzel(idx[i])] = wurzel(idx[i + 1]); opa[wurzel(idx[i + 1])] = wurzel(idx[i + 2]); }
  const zahl = new Map<number, number>(); for (let i = 0; i < idx.length; i += 3) { const w = wurzel(idx[i]); zahl.set(w, (zahl.get(w) ?? 0) + 1); }
  const viel = 0.03 * Math.max(0, ...zahl.values());
  let ziel = 0; for (let i = 0; i < idx.length; i += 3) if (zahl.get(wurzel(idx[i]))! >= viel) { idx[ziel] = idx[i]; idx[ziel + 1] = idx[i + 1]; idx[ziel + 2] = idx[i + 2]; ziel += 3; }
  idx.length = ziel;
  // innere Fläche glätten (Taubin: ohne zu schrumpfen); der Umriss auf einer Außenseite glättet sich nur entlang dieser Seite
  const umriss = [...offen.values()].filter(([a, b]) => rand.has(a) && rand.has(b));
  const m = pos.length / 3, P = Float32Array.from(pos), S = new Float32Array(3 * m), Z = new Uint16Array(m);
  for (let r = 0; r < 160; r++) {
    S.fill(0); Z.fill(0);
    for (let i = 0; i < idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = idx[i + j], b = idx[i + ((j + 1) % 3)]; if (!ni[a]) continue; for (let c = 0; c < 3; c++) S[3 * a + c] += P[3 * b + c]; Z[a]++; }
    for (const [a, b] of umriss) for (const [x, y] of [[a, b], [b, a]]) if (!rand.get(x)!.fest) { for (let c = 0; c < 3; c++) S[3 * x + c] += P[3 * y + c]; Z[x]++; }
    const f = r % 2 ? -0.61 : 0.6;
    for (let a = 0; a < m; a++) if ((ni[a] || Z[a] >= 2) && Z[a]) for (let c = 0; c < 3; c++) P[3 * a + c] += f * (S[3 * a + c] / Z[a] - P[3 * a + c]);
  }
  let V = 0;
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [3 * idx[i], 3 * idx[i + 1], 3 * idx[i + 2]]; V += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
  return { pos: P, idx: Uint32Array.from(idx), volumen: Math.abs(V) };
}

export function stl(n: TopoNetz): Uint8Array {
  const t = n.idx.length / 3, b = new DataView(new ArrayBuffer(84 + 50 * t));
  b.setUint32(80, t, true);
  for (let i = 0; i < t; i++) {
    const v = [0, 1, 2].map((k) => { const j = 3 * n.idx[3 * i + k]; return [n.pos[j], n.pos[j + 1], n.pos[j + 2]]; }), u = v[1].map((x, c) => x - v[0][c]), w = v[2].map((x, c) => x - v[0][c]), N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...N) || 1;
    [...N.map((x) => x / l), ...v.flat()].forEach((x, c) => b.setFloat32(84 + 50 * i + 4 * c, x, true));
  }
  return new Uint8Array(b.buffer);
}
