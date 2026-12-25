/**
 * Statik des Aluprofil-Konfigurators: räumliches Stabwerk (6 Freiheitsgrade je Knoten, Biegung nach Bernoulli), nachgiebige
 * Winkelverbindungen, Punktlasten der Maschine, Schnee und Wind auf Dächer. Ergebnis ist eine Vorbemessung (Richtwerte),
 * kein Standsicherheitsnachweis.
 * Quellen: Schnee DIN EN 1991-1-3/NA (Formeln bei Dlubal, Verwehung am Höhensprung: BVM-Arbeitshilfe AH-010), Wind DIN EN
 * 1991-1-4/NA (Vordach-Beiwerte ebenda), Wandanker fischer SXRL 10 und FIS V M10 (zulässige Lasten), Winkel und Nut item
 * Baureihe 8 (1000 N und 50 Nm je Winkel). Annahmen ohne Quelle: Steifigkeit der Winkel, Werte der anderen Profilgrößen.
 */
import { SYSTEMS, TEMPLATES, add, dot, cross, span, weight, wheelOf, MAX_CUT, MIN_CUT } from "./engine.js";

export const E = 70000, G9 = 9.81, FYD = 200 / 1.1; // N/mm², m/s², EN AW-6063 T66
const K_WINKEL = 4e6; // Nmm je rad und Winkel bei 40 mm, Annahme
export const WALLS = { beton: { name: "Beton", N: 1.5, V: 3.4 }, vollziegel: { name: "Vollziegel", N: 3.43, V: 3.43 }, kalk: { name: "Kalksandstein, voll", N: 3.43, V: 2.57 }, lochziegel: { name: "Lochziegel", N: 1.0, V: 1.86 }, daemmung: { name: "Wand mit Dämmung", N: 1.0, V: 1.86, warn: true } };
export const SNOW = { "1": [0.19, 0.91, 0.65, 1], "1a": [0.19, 0.91, 0.81, 1.25], "2": [0.25, 1.91, 0.85, 1], "2a": [0.25, 1.91, 1.06, 1.25], "3": [0.31, 2.91, 1.10, 1] };
export const WIND = { "1": ["Zone 1, Binnenland", 0.5], "2": ["Zone 2, Binnenland", 0.65], "3": ["Zone 3, Binnenland", 0.8], "4": ["Zone 4, Binnenland", 0.95], "2k": ["Zone 2, Küste", 0.85], "3k": ["Zone 3, Küste", 1.05], "4k": ["Zone 4, Küste", 1.25] };
// h1/h, dann für h1/d1 <= 1 und >= 3,5 je: Abwärtslast, Aufwärtslast in der Fläche (Bereich A) und am Rand (Bereich B)
const CP = [[0.1, 1.1, -0.9, -1.4, 0.9, -0.2, -0.5], [0.2, 0.8, -0.9, -1.4, 0.5, -0.2, -0.5], [0.3, 0.7, -0.9, -1.4, 0.4, -0.2, -0.5], [0.5, 0.7, -1.0, -1.5, 0.3, -0.2, -0.5], [0.6, 0.7, -1.1, -1.6, 0.3, -0.4, -0.7], [0.7, 0.7, -1.2, -1.7, 0.3, -0.7, -1.0], [0.8, 0.7, -1.4, -1.9, 0.3, -1.0, -1.3], [0.9, 0.7, -1.7, -2.2, 0.3, -1.3, -1.6], [1, 0.7, -2.0, -2.5, 0.3, -1.6, -1.9]];
const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));

/** Schnee und Wind auf das Dach in kN/m² (Grundfläche) */
export function climate(st) {
  const T = TEMPLATES[st.t], [a, c, min, f] = SNOW[st.zone], sk = Math.max(min, f * (a + c * ((st.alt + 140) / 760) ** 2)), d = st.d / 1000, q = WIND[st.wind][1];
  if (T.free) return { sk, mu: 0.8, s: 0.8 * sk, q, down: 0.5 * q, up: -1.4 * q };
  const hs = st.above, drift = hs > 0.5 ? Math.max(0, Math.min((10 + d) / (2 * hs), 2 * hs / sk - 0.8)) : 0, mu = Math.min(d <= 3 ? 2 : 2.4, 0.8 + drift);
  const h1 = st.h / 1000, H = h1 + Math.max(0, hs), k = h1 / H, r = (h1 / d - 1) / 2.5; let i = CP.findIndex((x) => x[0] >= k); if (i < 0) i = CP.length - 1;
  const lo = CP[Math.max(0, i - 1)], hi = CP[i], t = hi[0] === lo[0] ? 1 : (k - lo[0]) / (hi[0] - lo[0]), v = (j) => mix(lo[j], hi[j], t);
  const w = st.w / 1000, e = Math.min(d / 4, w / 2), inner = (w - 2 * e) * (d - e) / w / d;
  return { sk, mu, s: mu * sk, q, down: mix(v(1), v(4), r) * q, up: (inner * mix(v(2), v(5), r) + (1 - inner) * mix(v(3), v(6), r)) * q };
}

/* ---------- Gleichungslöser: Hüllen-Cholesky mit Umordnung ---------- */
class System {
  constructor() { this.n = 0; this.a = new Map(); }
  dof(k) { const o = this.n; this.n += k; return o; }
  put(i, j, v) { if (i < j) [i, j] = [j, i]; const k = i * 65536 + j; this.a.set(k, (this.a.get(k) ?? 0) + v); }
  factor(fixed) {
    const n = this.n, nb = Array.from({ length: n }, () => []); for (const k of this.a.keys()) { const i = Math.floor(k / 65536), j = k % 65536; if (i !== j) { nb[i].push(j); nb[j].push(i); } }
    const seen = new Uint8Array(n), ord = []; // Cuthill-McKee
    for (;;) { let s = -1; for (let i = 0; i < n; i++) if (!seen[i] && (s < 0 || nb[i].length < nb[s].length)) s = i; if (s < 0) break; seen[s] = 1; const q = [s]; for (let h = 0; h < q.length; h++) { ord.push(q[h]); for (const j of nb[q[h]].filter((x) => !seen[x]).sort((x, y) => nb[x].length - nb[y].length)) { seen[j] = 1; q.push(j); } } }
    ord.reverse(); const pos = new Int32Array(n); ord.forEach((o, i) => { pos[o] = i; });
    const first = Int32Array.from({ length: n }, (_, i) => i); for (const k of this.a.keys()) { const i = pos[Math.floor(k / 65536)], j = pos[k % 65536], hi = Math.max(i, j); first[hi] = Math.min(first[hi], Math.min(i, j)); }
    const L = Array.from({ length: n }, (_, i) => new Float64Array(i - first[i] + 1)); for (const [k, v] of this.a) { const i = pos[Math.floor(k / 65536)], j = pos[k % 65536], hi = Math.max(i, j); L[hi][Math.min(i, j) - first[hi]] += v; }
    for (const f of fixed) L[pos[f]][pos[f] - first[pos[f]]] += 1e12;
    for (let i = 0; i < n; i++) { const Li = L[i], fi = first[i]; for (let j = fi; j <= i; j++) { const Lj = L[j], fj = first[j]; let s = Li[j - fi]; for (let k = Math.max(fi, fj); k < j; k++) s -= Li[k - fi] * Lj[k - fj]; if (j < i) Li[j - fi] = s / Lj[j - fj]; else { if (!(s > 1e-9)) return false; Li[j - fi] = Math.sqrt(s); } } }
    this.L = L; this.first = first; this.pos = pos; return true;
  }
  solve(f) {
    const { L, first, pos, n } = this, y = new Float64Array(n), out = new Float64Array(n); for (let i = 0; i < n; i++) y[pos[i]] = f[i];
    for (let i = 0; i < n; i++) { let s = y[i]; const Li = L[i], fi = first[i]; for (let k = fi; k < i; k++) s -= Li[k - fi] * y[k]; y[i] = s / Li[i - fi]; }
    for (let i = n - 1; i >= 0; i--) { const Li = L[i], fi = first[i]; y[i] /= Li[i - fi]; for (let k = fi; k < i; k++) y[k] -= Li[k - fi] * y[i]; }
    for (let i = 0; i < n; i++) out[i] = y[pos[i]]; return out;
  }
}

/** Steifigkeit eines Stabs, lokal: x = d, y = u, z = v */
function stiff(L, A, Iy, Iz, J) {
  const k = Array.from({ length: 12 }, () => new Float64Array(12)), G = E / 2.6, s = (i, j, v) => { k[i][j] = v; k[j][i] = v; };
  s(0, 0, E * A / L); s(6, 6, E * A / L); s(0, 6, -E * A / L); s(3, 3, G * J / L); s(9, 9, G * J / L); s(3, 9, -G * J / L);
  for (const [w, r, I, g] of [[1, 5, Iz, 1], [2, 4, Iy, -1]]) { const a = 12 * E * I / L ** 3, b = 6 * E * I / L ** 2 * g, c = 4 * E * I / L; s(w, w, a); s(w + 6, w + 6, a); s(w, w + 6, -a); s(w, r, b); s(w, r + 6, b); s(w + 6, r, -b); s(w + 6, r + 6, -b); s(r, r, c); s(r + 6, r + 6, c); s(r, r + 6, c / 2); }
  return k;
}

/* ---------- Modell ---------- */
/** Gerechnet wird ohne Türen (sie hängen nur) und ohne Griff */
function model(M) {
  const { st } = M, S = SYSTEMS[st.sys], b = S.b, sys = new System(), beams = M.beams.filter((q) => !q.door), by = new Map(beams.map((q) => [q.id, { q, ts: [], end: [null, null] }])), dach = TEMPLATES[st.t].kind === "dach", fixed = [], supports = [], anchors = [];
  const param = (q, p) => Math.min(q.len, Math.max(0, dot(add(p, q.p, -1), q.d))), at = (q, t) => add(q.p, q.d, t);
  const mark = (B, t) => { const x = B.ts.find((y) => Math.abs(y.t - t) < 1.5); if (x) return x; const n = { t }; B.ts.push(n); return n; };
  const links = [...M.joints.filter((j) => by.has(j.beam) && by.has(j.on)).map((j) => ({ ...j, F: at(by.get(j.beam).q, j.end * by.get(j.beam).q.len) })), ...M.hinges.filter((g) => by.has(g.beam) && by.has(g.on)).map((g) => ({ beam: g.beam, end: g.end, on: g.on, F: g.F, pin: cross(by.get(g.beam).q.d, g.d1) }))];
  for (const l of links) { l.n1 = mark(by.get(l.on), param(by.get(l.on).q, l.F)); (by.get(l.on).on ??= new Set()).add(l.n1.t); by.get(l.beam).end[l.end] = l; }
  for (const B of by.values()) { const { q } = B; mark(B, 0); mark(B, q.len); const N = q.post ? 4 : Math.max(4, Math.min(10, Math.round(q.len / 120))); for (let i = 1; i < N; i++) { const t = q.len * i / N; if (!B.ts.some((x) => Math.abs(x.t - t) < q.len / N * 0.4)) B.ts.push({ t }); } }
  // Wandanker: gleichmäßig auf jedem Wandprofil
  const wall = beams.filter((q) => q.wall), hor = wall.find((q) => q.id === "wand"); let nh = 0;
  if (hor) { nh = Math.max(st.dowels, Math.ceil((st.w - 120) / 600) + 1); for (let i = 0; i < nh; i++) anchors.push({ B: by.get("wand"), n: mark(by.get("wand"), 60 + (st.w - 120) * i / (nh - 1)) }); }
  for (const q of wall) if (q !== hor) { const k = Math.max(2, Math.ceil((q.len - 100) / 700) + 1); for (let i = 0; i < k; i++) anchors.push({ B: by.get(q.id), n: mark(by.get(q.id), 50 + (q.len - 100) * i / (k - 1)) }); }
  for (const B of by.values()) { B.ts.sort((x, y) => x.t - y.t); for (const n of B.ts) { n.p = at(B.q, n.t); n.r = sys.dof(3); } }
  for (const B of by.values()) for (const e of [0, 1]) { const l = B.end[e]; if (!l) continue; const own = e ? B.ts.at(-1) : B.ts[0]; own.link = l; } // Enden teilen die Verschiebung des Gegenprofils
  const pull = (n, d = 0) => { if (n.u === undefined) { if (n.link && d < 9) { n.u = pull(n.link.n1, d + 1); n.p = n.link.n1.p; } else n.u = sys.dof(3); } return n.u; };
  for (const B of by.values()) for (const n of B.ts) pull(n);
  for (const a of anchors) for (let i = 0; i < 3; i++) fixed.push(a.n.u + i);
  for (const B of by.values()) if (B.q.d[2] > 0.99 && !B.end[0] && B.q.p[2] < 110 && !B.q.wall) { const n = B.ts[0]; for (let i = 0; i < 3; i++) fixed.push(n.u + i); supports.push({ n, id: B.q.id, p: B.q.p }); }
  if (!dach && st.wallfix) for (const id of st.wallIds ?? ["p_hl", "p_hr"]) { const n = by.get(id)?.ts.at(-1); if (n) for (let i = 0; i < 2; i++) fixed.push(n.u + i); }
  // Stäbe
  const els = [];
  for (const B of by.values()) { const { q } = B, s = q.dbl ? S.D : S.S, A = s.kg / 0.0027, J = 0.15 * s.Iu * (q.dbl ? 2 : 1); B.A = A; B.I = s;
    for (let i = 0; i + 1 < B.ts.length; i++) { const n0 = B.ts[i], n1 = B.ts[i + 1], D = add(n1.p, n0.p, -1), L = Math.max(1, Math.hypot(...D)), d = D.map((x) => x / L); let v = add(q.v, d, -dot(q.v, d)); const m = Math.hypot(...v); v = v.map((x) => x / m);
      const R = [d, cross(v, d), v], k = stiff(L, A, s.Iv, s.Iu, J), map = [n0.u, n0.r, n1.u, n1.r], g = Array.from({ length: 12 }, () => new Float64Array(12));
      for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) { let v2 = 0; for (let p = 0; p < 3; p++) for (let r = 0; r < 3; r++) v2 += R[p][x] * k[a * 3 + p][c * 3 + r] * R[r][y]; g[a * 3 + x][c * 3 + y] = v2; }
      for (let i2 = 0; i2 < 12; i2++) for (let j2 = 0; j2 <= i2; j2++) { const gi = map[i2 / 3 | 0] + i2 % 3, gj = map[j2 / 3 | 0] + j2 % 3; sys.put(gi, gj, gi === gj && i2 !== j2 ? 2 * g[i2][j2] : g[i2][j2]); }
      els.push({ B, i, L, R, k, map }); } }
  // verschraubte und eingenutete Platten halten den Rahmen im Winkel: als zwei gekreuzte Zug-Druck-Stäbe
  for (const p of M.plates) { const [A, C] = (p.roof ? [p.on[0], p.on.at(-1)] : p.shear ?? []).map((i) => by.get(i)); if (!A || !C || A === C) continue; const c = p.slot ? 2e5 : 4e6; for (const [m, n] of [[A.ts[0], C.ts.at(-1)], [A.ts.at(-1), C.ts[0]]]) { const D = add(n.p, m.p, -1), L = Math.hypot(...D), d = D.map((x) => x / L), k = c / L; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const v = k * d[i] * d[j]; if (j <= i) { sys.put(m.u + i, m.u + j, v); sys.put(n.u + i, n.u + j, v); } sys.put(m.u + i, n.u + j, m.u + i === n.u + j ? -2 * v : -v); } } }
  // Verdrehfedern an den Stößen; Gelenke drehen um ihre Achse frei
  for (const B of by.values()) for (const e of [0, 1]) { const l = B.end[e]; if (!l) continue; const own = e ? B.ts.at(-1) : B.ts[0], k0 = K_WINKEL * (b / 40) ** 2 * (l.pin ? 2 : Math.max(0.4, l.n)); let ax = null; if (l.pin) { const m = Math.hypot(...l.pin); ax = m > 0.02 ? l.pin.map((x) => x / m) : [1, 0, 0]; }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const k = k0 * ((i === j ? 1 : 0) - (ax ? ax[i] * ax[j] * 0.999 : 0)); if (j <= i) { sys.put(own.r + i, own.r + j, k); sys.put(l.n1.r + i, l.n1.r + j, k); } sys.put(own.r + i, l.n1.r + j, -k); } }
  for (let i = 0; i < sys.n; i++) sys.put(i, i, 1e-3);
  const ok = sys.factor(fixed); return { sys, by, els, ok, fixed, supports, anchors, dach, b, S, nh };
}

/** Last auf ein Profil an der Stelle t, auf die beiden Nachbarknoten verteilt */
function drop(f, B, t, F) { const i = Math.max(0, Math.min(B.ts.length - 2, B.ts.findIndex((n) => n.t > t) - 1)), j = t >= B.q.len ? B.ts.length - 2 : i, a = B.ts[j], c = B.ts[j + 1], k = Math.min(1, Math.max(0, (t - a.t) / (c.t - a.t))); for (let x = 0; x < 3; x++) { f[a.u + x] += F[x] * (1 - k); f[c.u + x] += F[x] * k; } }
/** Flächenlast: jedes kleine Feld geht auf das nächste Profil (ergibt die üblichen Dreiecks- und Trapezlasten) */
function area(f, P, plate, N) {
  const on = plate.on.map((i) => P.by.get(i)).filter(Boolean); if (!on.length || !N) return; let x0, y0, X, Y;
  if (plate.dims) { x0 = plate.o[0]; y0 = plate.o[1]; X = plate.dims[0]; Y = plate.dims[1] * plate.v[1]; } else { [x0, y0] = plate.o; [X, Y] = plate.size; }
  const n = 24; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const p = [x0 + X * (i + 0.5) / n, y0 + Y * (j + 0.5) / n], [B, t] = nearest(on, p); drop(f, B, t, [0, 0, -N / n / n]); }
}
function nearest(on, p) { let best = null, m = Infinity, tt = 0; for (const B of on) { const { q } = B, h = Math.hypot(q.d[0], q.d[1]), t = Math.min(q.len, Math.max(0, ((p[0] - q.p[0]) * q.d[0] + (p[1] - q.p[1]) * q.d[1]) / h / h)), e = Math.hypot(q.p[0] + q.d[0] * t - p[0], q.p[1] + q.d[1] * t - p[1]); if (e < m - 0.01) { m = e; best = B; tt = t; } } return [best, tt, m]; }
/** Maschinenfuß: auf dem Profil direkt, sonst nach dem Hebelgesetz auf die beiden nächsten gegenüberliegenden Profile */
function foot(f, P, plate, p, N) {
  const on = plate.on.map((i) => P.by.get(i)).filter(Boolean), [B, t, e] = nearest(on, p); if (!B) return 0; if (e <= P.b / 2 + 12) { drop(f, B, t, [0, 0, -N]); return 0; }
  let best = null; for (const k of [0, 1]) { const o = 1 - k, par = on.filter((x) => Math.abs(x.q.d[o]) > 0.9 && x.q.p[o] <= p[o] + 1 && x.q.p[o] + x.q.len >= p[o] - 1), lo = par.filter((x) => x.q.p[k] <= p[k]).sort((x, y) => y.q.p[k] - x.q.p[k])[0], hi = par.filter((x) => x.q.p[k] > p[k]).sort((x, y) => x.q.p[k] - y.q.p[k])[0]; if (lo && hi && (!best || hi.q.p[k] - lo.q.p[k] < best.g)) best = { g: hi.q.p[k] - lo.q.p[k], lo, hi, k, o }; }
  if (!best) { drop(f, B, t, [0, 0, -N]); return e; }
  const r = (p[best.k] - best.lo.q.p[best.k]) / best.g; drop(f, best.lo, p[best.o] - best.lo.q.p[best.o], [0, 0, -N * (1 - r)]); drop(f, best.hi, p[best.o] - best.hi.q.p[best.o], [0, 0, -N * r]); return e;
}

/* ---------- Auswertung ---------- */
const kgTxt = (x) => `${Math.round(x).toLocaleString("de-DE")} kg`, mmTxt = (x) => `${(x < 9.95 ? Math.round(x * 10) / 10 : Math.round(x)).toLocaleString("de-DE")} mm`, pc = (x) => `${Math.round(x * 100)} %`;
/** Ergebnis: Zeilen für die Anzeige, Verformung, Fußlasten, Auslastung je Profil. Ohne belegte Werte (`ohne`) bleibt nur, was nicht von der Festigkeit abhängt. */
export function analyse(M) {
  const res = rechne(M); if (!SYSTEMS[M.st.sys].ohne || !res.P.ok) return res;
  res.rows = res.rows.filter((r) => ["offen", "fuesse", "kippen", "auflage"].includes(r.id)); res.rows.unshift({ id: "ohne", title: "Tragkraft", level: "warn", text: "Für diese Profilreihe haben wir keine geprüften Werte. Das Programm sagt dir hier nicht, wie viel dein Gestell trägt." });
  res.util = new Map(); res.sls = null; res.ohne = true; for (const B of res.P.by.values()) B.sag = 0; return res;
}
function rechne(M) {
  const { st } = M, T = TEMPLATES[st.t], P = model(M), out = [], res = { rows: out, P, util: new Map(), feet: [], mass: {}, dowels: 0 };
  const push = (id, title, level, text, o = {}) => out.push({ id, title, level, text, ...o });
  if (!P.ok || !M.beams.length) { push("offen", "Zusammenhalt", "bad", "Das Gestell hält so nicht zusammen: mindestens ein Profil hat keine Verbindung.", { fix: "undo" }); return res; }
  const F = () => new Float64Array(P.sys.n), g = F(), cases = {};
  let frame = 0; const cg = [0, 0, 0]; let total = 0; const mass = (kg, p) => { total += kg; for (let i = 0; i < 3; i++) cg[i] += kg * p[i]; };
  for (const B of P.by.values()) { const kg = B.I.kg * B.q.len / 1000; frame += kg; const n = B.ts.length; for (let i = 0; i + 1 < n; i++) { const w = B.I.kg * (B.ts[i + 1].t - B.ts[i].t) / 1000 * G9 / 2; g[B.ts[i].u + 2] -= w; g[B.ts[i + 1].u + 2] -= w; } mass(kg, add(B.q.p, B.q.d, B.q.len / 2)); }
  let plates = 0; for (const p of M.plates) { const kg = weight(p); if (!kg) continue; plates += kg; mass(kg, p.dims ? add(add(p.o, p.u, p.dims[0] / 2), p.v, p.dims[1] / 2) : add(p.o, p.size, 0.5)); if (p.on?.length) area(g, P, p, kg * G9); else { const post = [...P.by.values()].filter((B) => B.q.post || B.q.id.startsWith("oben")); for (const B of post) drop(g, B, B.q.len / 2, [0, 0, -kg * G9 / post.length]); } } // Wände und Scheiben hängen gleichmäßig am Rahmen
  for (const q of M.beams) if (q.door) { const kg = SYSTEMS[st.sys].S.kg * q.len / 1000, post = [...P.by.values()].filter((B) => B.q.post); frame += kg; mass(kg, add(q.p, q.d, q.len / 2)); for (const B of post) drop(g, B, B.q.len / 2, [0, 0, -kg * G9 / post.length]); }
  const lim = P.dach ? 200 : 300, solve = (f) => P.sys.solve(f); cases.g = solve(g); let gaps = [];
  if (P.dach) {
    const c = climate(st), roof = M.plates.find((p) => p.roof) ?? { on: M.beams.filter((q) => q.rafter).map((q) => q.id), o: [0, 0, 0], size: [st.w, st.d + 60] }, A = roof.dims ? roof.dims[0] * roof.dims[1] * roof.v[1] / 1e6 : st.w * st.d / 1e6, one = F(); area(one, P, roof, 1000 * A); const u = solve(one), sc = (k) => u.map((x) => x * k);
    Object.assign(cases, { s: sc(c.s), down: sc(c.down), up: sc(c.up) }); Object.assign(res, { climate: c, roofArea: A });
    if (T.free) { const hx = F(), hy = F(), tops = [...P.by.values()].filter((B) => B.q.rail), H = c.q * 1.3 * 0.25 * 1000; for (const B of tops) { drop(hx, B, B.q.len / 2, [H * st.d / 1000 / tops.length + 0.02 * c.s * A * 1000 / tops.length, 0, 0]); drop(hy, B, B.q.len / 2, [0, H * st.w / 1000 / tops.length + 0.02 * c.s * A * 1000 / tops.length, 0]); } cases.hx = solve(hx); cases.hy = solve(hy); }
  } else {
    const q = F(), live = M.plates.filter((p) => p.live), last = (p) => p.last ?? st.load; for (const p of live) { area(q, P, p, last(p) * G9); mass(last(p), [p.o[0] + p.size[0] / 2, p.o[1] + p.size[1] / 2, p.o[2] + p.size[2] + 100]); }
    for (const p of M.plates) if (p.shelf) { area(q, P, p, 40 * G9); mass(40, [st.w / 2, st.d / 2, p.o[2] + 100]); }
    const m = st.mach, plat = live.at(-1); if (m && plat) { gaps = m.pts.map(([x, y]) => foot(q, P, plat, [m.x + x, m.y + y], 1)); q.fill(0); for (const p of live) area(q, P, p, last(p) * G9); for (const p of M.plates) if (p.shelf) area(q, P, p, 40 * G9); const sh = shares(m); m.pts.forEach(([x, y], i) => foot(q, P, plat, [m.x + x, m.y + y], m.kg * G9 * sh[i])); mass(m.kg, [m.x, m.y, plat.o[2] + plat.size[2] + m.h / 2]); res.share = sh; }
    cases.q = solve(q); const load = live.reduce((a, p) => a + last(p), 0) + (m?.kg ?? 0) + 40 * M.plates.filter((p) => p.shelf).length, H = 100 + 0.05 * load * G9; res.push = H; res.load = load;
    for (const [k, v] of [["hx", [H / 2, 0, 0]], ["hy", [0, H / 2, 0]]]) { const f = F(), top = [...P.by.values()].filter((B) => st.topIds ? st.topIds.includes(B.q.id) && Math.abs(B.q.d[k === "hx" ? 0 : 1]) > 0.9 : (k === "hx" ? /_(v|h)$/ : /_(l|r)$/).test(B.q.id) && (B.q.id.startsWith("oben") || B.q.id.startsWith(`e${st.levels - 1}_`))); for (const B of top) drop(f, B, B.q.len / 2, st.topIds ? v.map((x) => x * 2 / top.length) : v); cases[k] = solve(f); }
  }
  const sum = (o) => { const u = F(); for (const [k, f] of Object.entries(o)) if (cases[k]) for (let i = 0; i < u.length; i++) u[i] += cases[k][i] * f; return u; };
  const sls = P.dach ? sum({ g: 1, s: 1 }) : sum({ g: 1, q: 1 });
  const uls = P.dach ? [sum({ g: 1.35, s: 1.5, down: 0.9, hx: 0.9 }), sum({ g: 1.35, s: 1.5, down: 0.9, hy: 0.9 }), sum({ g: 1, up: 1.5, hx: 1.5 }), sum({ g: 1, up: 1.5, hy: 1.5 })] : [sum({ g: 1.35, q: 1.5, hx: 1.5 }), sum({ g: 1.35, q: 1.5, hy: 1.5 })];
  res.sls = sls; res.cases = cases; res.lim = lim;

  // Durchbiegung: größte Abweichung von der geraden Linie zwischen den Enden
  let worst = null; for (const B of P.by.values()) { if (B.q.post || B.q.grip) continue; const ts = B.ts, a = ts[0], z = ts.at(-1), cuts = ts.filter((n, i) => i === 0 || i === ts.length - 1 || M.beams.some((q) => q.post && !B.q.tilt && P.by.get(q.id)?.end[1]?.n1 === n)); let f = 0, Lm = B.q.len;
    for (let c = 0; c + 1 < cuts.length; c++) { const p = cuts[c], r = cuts[c + 1], L = r.t - p.t; for (const n of ts) if (n.t > p.t && n.t < r.t) { const k = (n.t - p.t) / L; let s = 0; for (let i = 0; i < 3; i++) s += (sls[n.u + i] - sls[p.u + i] * (1 - k) - sls[r.u + i] * k) ** 2; s = Math.sqrt(s); if (s / L > f / Lm) { f = s; Lm = L; } } }
    const free = !B.end[1] && B.end[0] && B.q.d[2] < 0.5 && !B.q.wall; if (free && B.q.id.startsWith("x")) { let s = 0; for (let i = 0; i < 3; i++) s += (sls[z.u + i] - sls[a.u + i]) ** 2; f = Math.max(f, Math.sqrt(s)); Lm = B.q.len * 2; }
    B.sag = f; const r = f / (Lm / lim); if (!worst || r > worst.r) worst = { B, f, r, L: Lm }; }
  // Spannung, Knicken, Verbindungen
  let sig = null, buck = null, hold = null; const jf = new Map();
  for (const u of uls) { const N = new Map(); for (const e of P.els) { const loc = new Float64Array(12); for (let a = 0; a < 4; a++) for (let p = 0; p < 3; p++) { let s = 0; for (let x = 0; x < 3; x++) s += e.R[p][x] * u[e.map[a] + x]; loc[a * 3 + p] = s; } const f = e.k.map((row) => row.reduce((s, k, j) => s + k * loc[j], 0)), { B } = e, hz = B.q.dbl ? P.b : P.b / 2;
      for (const o of [0, 6]) { const s = Math.abs(f[o]) / B.A + Math.abs(f[o + 4]) / (B.I.Iv / hz) + Math.abs(f[o + 5]) / (B.I.Iu / (P.b / 2)), r = s / FYD; if (r > (res.util.get(B.q.id) ?? 0)) res.util.set(B.q.id, r); if (!sig || r > sig.r) sig = { B, s, r }; }
      if (f[0] > (N.get(B) ?? 0)) N.set(B, f[0]);
      for (const [o, end, last] of [[0, 0, e.i === 0], [6, 1, e.i === B.ts.length - 2]]) { const l = B.end[end]; if (!last || !l || l.pin) continue; const along = end ? -f[6] : f[0], Q = Math.hypot(f[o + 1], f[o + 2]), pullN = Math.max(0, -along), mo = Math.hypot(f[o + 4], f[o + 5]) / 1000, n = Math.max(l.n, 0.5), cap = P.S.hold[0] * (1 + (P.dach && st.bolt && B.q.post ? 2.5 * (B.q.dbl ? 2 : 1) / n : 0)), r = Math.max((Q + pullN) / 1.5 / n / cap, mo / 1.5 / n / P.S.hold[1]); if (!hold || r > hold.r) hold = { B, r, cap, F: (Q + pullN) / 1.5 / n, M: mo / 1.5 / n, l }; jf.set(l, Math.max(jf.get(l) ?? 0, r)); } }
    for (const [B, n] of N) { const marks = [0, ...[...B.on ?? []].sort((x, y) => x - y), B.q.len], seg = Math.max(...marks.slice(1).map((x, i) => x - marks[i])), Lk = (B.q.post && !(P.dach && !T.free) ? 2 : 1) * seg, cr = Math.PI ** 2 * E * Math.min(B.I.Iu, B.I.Iv) / Lk ** 2, r = 3 * n / cr; if (n > 1 && (!buck || r > buck.r)) buck = { B, r, k: cr / n }; } }
  const R = (u, n) => [0, 1, 2].map((i) => -1e12 * u[n.u + i]); // Auflagerkraft = Steifigkeit der Festhaltung mal Restweg

  const lvl = (r) => (r <= 1 ? "ok" : "bad"), sysUp = nextSys(st.sys) ? "sys" : null, postFix = !st.bigPost ? "bigpost" : st.posts < 7 ? "posts" : sysUp, braced = st.items.some((i) => i.k === "aussteif"), up = (B) => (B.q.rafter ? (B.q.dbl ? "rafters" : "double") : B.q.dbl || B.q.tilt || B.q.post ? sysUp : "double");
  const sagFix = (w) => (w.B.q.id === "vorn" || w.B.q.id === "hinten" ? (w.B.q.dbl ? (st.posts < 7 ? "posts" : sysUp) : "double") : /^(oben_[vh])$/.test(w.B.q.id) && w.B.q.dbl && ["gestell", "werkbank"].includes(st.t) && !st.items.some((i) => i.k === "mitte") ? "mitte" : up(w.B));
  if (worst) push("biegung", "Durchbiegung", lvl(worst.r), `${worst.B.q.name} biegt sich unter voller Last ${mmTxt(worst.f)} durch. Üblich sind höchstens ${mmTxt(worst.L / lim)}.`, { value: worst.r, beam: worst.B.q.id, fix: worst.r > 1 ? sagFix(worst) : null });
  push("spannung", "Festigkeit", lvl(sig.r), `Am stärksten beansprucht ist: ${sig.B.q.name}. Das Aluminium ist zu ${pc(sig.r)} ausgelastet, mit Sicherheit gerechnet.`, { value: sig.r, beam: sig.B.q.id, fix: sig.r > 1 ? (sig.B.q.post ? (P.dach ? postFix : braced ? sysUp : "brace") : up(sig.B)) : null });
  res.hold = hold; if (hold) push("winkel", "Verbindungen", lvl(hold.r), `Je Winkel kommen höchstens ${Math.round(hold.F)} N und ${Math.round(hold.M)} Nm an (${hold.B.q.name}). ${hold.cap > P.S.hold[0] ? "Mit der Schraube durch den Träger hält die Stelle je Winkel" : "Ein Winkel dieser Größe verträgt"} etwa ${Math.round(hold.cap)} N und ${P.S.hold[1]} Nm.`, { value: hold.r, beam: hold.B.q.id, fix: hold.r > 1 ? (P.dach && hold.B.q.post && hold.F / hold.cap > hold.M / P.S.hold[1] ? (st.bolt ? postFix : "bolt") : hold.M / P.S.hold[1] > hold.F / hold.cap && (needBrace(st, true).length || needBrace(st, false).length) && !(P.dach && !T.free) ? "brace" : sysUp) : null });
  if (buck && buck.r > 0.02) push("knick", "Stützen", lvl(buck.r), `${buck.B.q.name} knickt rechnerisch erst bei der ${buck.k > 50 ? "mehr als 50" : Math.floor(buck.k)}-fachen Last aus. Mindestens das 3-Fache soll es sein.`, { value: buck.r, beam: buck.B.q.id, fix: buck.r > 1 ? (P.dach ? postFix : sysUp) : null });
  const sway = (k) => { if (!cases[k]) return 0; let m = 0; for (const B of P.by.values()) for (const n of B.ts) m = Math.max(m, Math.hypot(cases[k][n.u], cases[k][n.u + 1])); return m; }, hxs = sway("hx"), hys = sway("hy");
  if (cases.hx) { const s = Math.max(hxs, hys), max = st.h / 150, dir = hxs >= hys ? "seitlich" : "nach vorn und hinten"; push("wackeln", P.dach ? "Standfestigkeit bei Wind" : "Wackeln", s <= max ? "ok" : s <= 2 * max && !P.dach ? "warn" : "bad", s > 200 ? "Ohne Eckstreben kippt das Gestell zur Seite weg. Es braucht Schrägen in den Ecken." : P.dach ? `Bei Sturm gibt das Dach ${dir} rechnerisch ${mmTxt(s)} nach. Mehr als ${mmTxt(max)} sollen es nicht sein.` : `Drückt man oben mit ${Math.round((res.push ?? 0) / G9)} kg dagegen, gibt es ${dir} ${mmTxt(s)} nach. Unter ${mmTxt(max)} fühlt es sich stabil an.`, { value: s / max, fix: s > max ? (needBrace(st, hxs >= hys).length ? "brace" : P.dach ? postFix : sysUp) : null, dir: hxs >= hys ? "x" : "y" }); }

  // Auflager
  const foots = P.supports.map((s) => { const r = R(sls, s.n), w = uls.map((u) => R(u, s.n)); return { ...s, kg: r[2] / G9, lift: Math.min(0, ...w.slice(P.dach ? 2 : 9).map((x) => x[2])) / G9 }; }); res.feet = foots;
  if (foots.length) { const mx = Math.max(...foots.map((f) => f.kg)), W = st.base === "rolle" ? wheelOf(st.sys) : null, mn = Math.min(...foots.map((f) => f.kg));
    if (W) push("fuesse", "Rollen", mx <= W.max ? "ok" : "bad", `Auf der am stärksten belasteten Rolle stehen ${kgTxt(mx)}. Sie trägt laut Shop ${W.max} kg.`, { value: mx / W.max, fix: mx > W.max ? "feet" : null });
    else if (!P.dach) push("fuesse", st.base === "fuss" ? "Last je Fuß" : "Last je Ecke", mn < -1 ? "bad" : "ok", mn < -1 ? "Ein Fuß hebt ab. Die Last steht zu weit am Rand." : `Der Boden muss an der stärksten Stelle ${kgTxt(mx)} tragen, an der schwächsten ${kgTxt(mn)}.`, {});
    else { const lift = -Math.min(0, ...foots.map((f) => f.lift)), need = Math.max(lift, 80), cm = Math.ceil(Math.cbrt(need / 2300) * 20) * 5; res.found = { need, cm: Math.max(40, cm) }; push("fundament", "Fundament je Stütze", "info", `Jede Stütze drückt mit bis zu ${kgTxt(mx)}, bei Sturm zieht der Wind mit bis zu ${kgTxt(lift)} nach oben. Dafür reicht rechnerisch ein Betonklotz von ${Math.max(40, cm)} × ${Math.max(40, cm)} cm, ${Math.max(80, cm)} cm tief (frostfrei).`); } }
  res.mass = { frame, plates, load: res.load ?? 0, total: frame + plates + (res.load ?? 0) };
  if (!P.dach && foots.length > 2) { const c = cg.map((x) => x / total), xs = foots.map((f) => f.p[0]), ys = foots.map((f) => f.p[1]), e = Math.min(c[0] - Math.min(...xs), Math.max(...xs) - c[0], c[1] - Math.min(...ys), Math.max(...ys) - c[1]), ang = Math.atan2(e, c[2]) * 180 / Math.PI, H = total * e / Math.max(st.h, 1); res.cg = c; if (st.wallfix) push("kippen", "Kippen", "ok", "Oben an der Wand festgeschraubt, kann also nicht kippen.", {}); else
    push("kippen", "Kippen", ang < 6 ? "bad" : ang < 11 ? "warn" : "ok", `Der Schwerpunkt liegt ${Math.round(c[2] / 10)} cm hoch. Es kippt erst, wenn man oben mit etwa ${kgTxt(H)} zur Seite drückt oder es ${Math.round(ang)}° schräg steht.${ang < 11 ? (st.base === "rolle" ? " Bitte breiter oder niedriger bauen." : " Bitte an der Wand festschrauben.") : ""}`, { value: 11 / Math.max(ang, 0.5), fix: ang < 11 && st.base !== "rolle" ? "wallfix" : null }); }
  if (gaps.length) { const loose = gaps.filter((e) => e > 30).length; push("auflage", "Auflagepunkte der Maschine", loose ? "warn" : "ok", loose ? `${loose} von ${gaps.length} Maschinenfüßen ${loose === 1 ? "steht" : "stehen"} zwischen den Profilen, nur auf der Platte. Besser liegt ein Profil darunter.` : "Alle Maschinenfüße stehen direkt über einem Profil.", { fix: loose ? "cross" : null }); res.gaps = gaps; }

  // Wand
  if (P.anchors.length) { const Wd = WALLS[st.wall], combos = [sum({ g: 1, s: 1, down: 0.6 }), sum({ g: 0.9, up: 1 })]; let r = 0, pullM = 0, shear = 0; for (const u of combos) for (const a of P.anchors) { const [x, y, z] = R(u, a.n), N = Math.max(0, -y) / 1000, V = Math.hypot(x, z) / 1000; pullM = Math.max(pullM, N); shear = Math.max(shear, V); r = Math.max(r, N / Wd.N + V / Wd.V); }
    res.anchor = { r, pull: pullM, shear, n: P.anchors.length }; res.dowels = P.anchors.length;
    push("wand", "Befestigung an der Wand", r > 1 ? "bad" : Wd.warn ? "warn" : "ok", `${P.anchors.length} Wandanker, jeder hält bis zu ${kgTxt(shear * 102)} Gewicht und ${kgTxt(pullM * 102)} Zug. In „${Wd.name}“ ist er damit zu ${pc(r)} ausgelastet.${Wd.warn ? " Durch die Dämmung braucht es besondere Abstandsanker: bitte eine Fachperson fragen." : ""}`, { value: r, fix: r > 1 ? "dowels" : null }); }
  return res;
}
/** Anteil je Maschinenfuß: gleich verteilt um den Schwerpunkt (kleinste Quadrate) */
export function shares(m) {
  const n = m.pts.length, sx = m.pts.reduce((s, p) => s + p[0], 0) / n, sy = m.pts.reduce((s, p) => s + p[1], 0) / n; let xx = 0, yy = 0, xy = 0; for (const [x, y] of m.pts) { xx += (x - sx) ** 2; yy += (y - sy) ** 2; xy += (x - sx) * (y - sy); }
  const D = xx * yy - xy * xy; if (D < 1) return m.pts.map(() => 1 / n); const a = (-sx * yy + sy * xy) / D, c = (-sy * xx + sx * xy) / D; return m.pts.map(([x, y]) => 1 / n + a * (x - sx) + c * (y - sy));
}
export const nextSys = (s) => { if (SYSTEMS[s].ohne) return null; const k = Object.keys(SYSTEMS).filter((x) => !SYSTEMS[x].ohne), i = k.indexOf(s); return k[i + 1] ?? null; };

/** Seiten, an denen noch Eckstreben fehlen: x = gegen seitliches Wackeln (vorn/hinten), sonst links/rechts */
const needBrace = (st, x) => { const T = TEMPLATES[st.t]; return (T.free ? (x ? ["v", "h"] : ["l"]) : T.kind ? (x ? ["v"] : []) : x ? ["h", "v"] : ["l", "r"]).filter((f) => !st.items.some((i) => i.k === "aussteif" && i.face === f)); };
/** Wendet die vorgeschlagene Abhilfe einer Zeile an; gibt den Text für die Meldung zurück */
export function applyFix(st, row, M) {
  const id = row.beam, T = TEMPLATES[st.t], brace = (x) => { const f = needBrace(st, x).slice(0, T.kind ? 1 : 2); f.forEach((face, i) => st.items.push({ id: `e${face}${st.items.length + i}`, k: "aussteif", face })); return f.length; };
  switch (row.fix) {
    case "double": { if (/^sparren/.test(id)) { st.bigRafter = true; return "Sparren doppelt hoch"; } st.doubled[id] = true; const pair = { v: "h", h: "v", l: "r", r: "l" }[id.at(-1)]; if (/_[vhlr]$/.test(id)) st.doubled[id.slice(0, -1) + pair] = true; if (/^quer/.test(id)) for (const q of M.beams) if (/^quer/.test(q.id)) st.doubled[q.id] = true; return "Stärkeres Profil"; }
    case "sys": st.sys = nextSys(st.sys) ?? st.sys; return `Größeres Profil: ${SYSTEMS[st.sys].name}`;
    case "rafters": st.rafters++; return "Ein Sparren mehr";
    case "posts": st.posts++; return "Eine Stütze mehr";
    case "bolt": st.bolt = true; return "Stützen durch den Träger verschraubt";
    case "wallfix": st.wallfix = true; return "An der Wand befestigt";
    case "bigpost": st.bigPost = true; return "Stützen doppelt tief";
    case "mitte": st.items.push({ id: `m${st.items.length}`, k: "mitte" }); return "Mittelstütze";
    case "brace": if (!brace(row.dir !== "y")) brace(row.dir === "y"); return "Eckstreben 45°";
    case "dowels": st.dowels = Math.max(st.dowels, Math.ceil((st.w - 120) / 600) + 1) + 2; return "Zwei Wandanker mehr";
    case "cross": { const m = st.mach, b = SYSTEMS[st.sys].b, xs = []; for (const [x] of m.pts) { const X = Math.min(st.w - 1.5 * b - 2, Math.max(1.5 * b + 2, m.x + x)); if (!xs.some((y) => Math.abs(y - X) < b + 4)) xs.push(X); } st.crossX = xs.sort((x, y) => x - y); return "Profile unter die Maschinenfüße"; }
    default: return null;
  }
}
/** Alles passend machen: Abhilfen der Reihe nach anwenden, bis nichts mehr rot ist */
export function makeFit(st, build) {
  const done = []; for (let i = 0; i < 24; i++) { const M = build(st), R = analyse(M), row = R.rows.filter((r) => r.fix && r.fix !== "undo" && (r.level === "bad" || (r.level === "warn" && ["auflage", "kippen"].includes(r.id)))).sort((x, y) => (y.level === "bad") - (x.level === "bad"))[0]; if (!row) break; const before = JSON.stringify(st), big = nextSys(st.sys) && row.value > 1.8 && !["cross", "brace", "dowels", "wallfix", "bolt"].includes(row.fix); let t = applyFix(st, big ? { ...row, fix: "sys" } : row, M); if (JSON.stringify(st) === before && nextSys(st.sys)) t = applyFix(st, { ...row, fix: "sys" }, M); if (!t || JSON.stringify(st) === before) break; done.push(t); }
  return [...new Set(done)];
}

/** Hinweise ohne Rechnung */
export function hints(M) {
  const { st } = M, out = [], long = M.beams.filter((q) => q.len > MAX_CUT + 0.01), short = M.beams.filter((q) => q.len < MIN_CUT);
  if (long.length) out.push({ id: "lang", title: "Lange Profile", level: "warn", beam: long[0].id, text: `${long.length === 1 ? "Ein Profil ist" : `${long.length} Profile sind`} länger als 1980 mm. Im Motedis-Shop geht das nur auf Anfrage.` });
  if (short.length) out.push({ id: "kurz", title: "Kurze Profile", level: "warn", beam: short[0].id, text: `${short.length === 1 ? "Ein Profil ist" : `${short.length} Profile sind`} kürzer als 50 mm. So kurz schneidet der Shop nicht zu.` });
  for (const t of M.notes) out.push({ id: "hinweis", title: "Hinweis", level: "warn", text: t });
  return out;
}
