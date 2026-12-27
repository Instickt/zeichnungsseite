/**
 * Maßstab aus einer nachgemessenen Wand. Reine Rechnung, ohne Kamera.
 * Die Kamera kennt nur Winkel: Wie weit eine Ecke weg ist, folgt aus der Höhe des Handys und aus seiner Neigung. Beides ist nie genau
 * bekannt. Eine echte Länge legt die Höhe fest. Der kleine Fehler des Neigungssensors zeigt sich daran, dass gegenüberliegende
 * Wände nicht zusammenpassen; er wird nur so weit berichtigt, wie die Messung es hergibt.
 */
import { v3, type V3 } from "./geo";
import { squareUp } from "./shape";

/** Aufgenommen mit dieser Handyhöhe (mm); Ecken vom Standort aus, z = 0 am Boden; tops = Höhe über einer der Ecken */
export interface Shot { eye: number; /** so weit hält man das Handy vor sich (mm): Beim Umdrehen wandert es auf einem Kreis mit */ reach: number; pts: V3[]; tops: { i: number; z: number; /** nicht über der Ecke, sondern so weit (0…1) auf der Wand zur nächsten */ u?: number }[]; /** Wand ohne Raum: letzte Ecke ist nicht mit der ersten verbunden */ open?: boolean }
export interface Truth { /** Wand i geht von Ecke i zur nächsten */ walls: { i: number; mm: number }[]; height: number | null }
export interface Fit { eye: number; reach: number; /** so viel tiefer zeigt das Handy, als beim Aufnehmen gerechnet (Grad) */ tilt: number; pts: V3[]; height: number | null; /** derselbe Raum mit lauter rechten Winkeln, falls die Blicke dazu passen; die nachgemessenen Wände stimmen genau */ square?: V3[] }

const RAD = Math.PI / 180;
/** so genau zielt eine ruhige Hand (Grad) und so weit liegt der Neigungssensor üblicherweise daneben (Grad) */
const AIM = 0.4, TILT = 1.2, MAX_TILT = 4, /** Ecken oben gezeigt: Abstand bis zur Decke, in Hallen viele Meter (mm) */ MAX_EYE = 15_000;
/** so verschieden halten Leute das Handy vor sich (mm) */
const REACH = 80;

const along = (P: V3[], t: { i: number; u?: number }): number => { const a = P[t.i], b = P[(t.i + 1) % P.length], u = t.u ?? 0; return Math.hypot(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u); };
/** Dieselben Blicke, anders gerechnet: andere Handyhöhe, andere Neigung, anderer Abstand zum Körper */
export function recast(s: Shot, eye: number, tilt: number, reach = s.reach): { pts: V3[]; tops: number[] } | null {
  const far: number[] = [];
  for (const p of s.pts) { const a = Math.atan2(s.eye, Math.hypot(p.x, p.y) - s.reach) + tilt * RAD; if (a < 1.5 * RAD || a > 89 * RAD) return null; far.push(eye / Math.tan(a)); }
  const pts = s.pts.map((p, i) => { const d = Math.hypot(p.x, p.y); return v3((p.x / d) * (far[i] + reach), (p.y / d) * (far[i] + reach), 0); });
  return { pts, tops: s.tops.map((t) => eye + (along(pts, t) - reach) * Math.tan(Math.atan2(t.z - s.eye, along(s.pts, t) - s.reach) - tilt * RAD)) };
}
const wallLen = (P: V3[], i: number): number => { const a = P[i], b = P[(i + 1) % P.length]; return Math.hypot(b.x - a.x, b.y - a.y); };
/** Um wie viel verschiebt sich ein Bodenpunkt in dieser Entfernung, wenn die Hand um AIM daneben zielt (mm)? */
const slip = (eye: number, d: number) => ((eye * eye + d * d) / eye) * AIM * RAD;

/** Handyhöhe und Neigung so bestimmen, dass die echten Maße stimmen. null = nichts Brauchbares gemessen */
export function fitShot(s: Shot, t: Truth, /** so schief dürfen Wände gemessen sein und gelten als rechtwinklig (Grad), null = Raum hat schräge Ecken */ tol: number | null = 14): Fit | null {
  if (!t.walls.length && !(t.height && s.tops.length)) return null;
  let best: { cost: number; eye: number; tilt: number; reach: number } | null = null;
  const holds = s.reach ? [-160, -120, -80, -40, 0, 40, 80, 120, 160].map((x) => s.reach + x) : [0];
  for (const reach of holds) for (let tilt = -MAX_TILT; tilt <= MAX_TILT + 0.01; tilt += 0.1) {
    let eye = s.eye, cost = Infinity;
    // Die Handyhöhe folgt fast geradlinig aus den Maßen: ein paar Schritte reichen
    for (let step = 0; step < 4; step++) {
      const now = recast(s, eye, tilt, reach); if (!now) { cost = Infinity; break; }
      const far = now.pts.map((p) => Math.hypot(p.x, p.y)), more = recast(s, eye * 1.01, tilt, reach)!;
      const rows = t.walls.map((w) => ({ m: wallLen(now.pts, w.i), up: wallLen(more.pts, w.i), mm: w.mm, e: Math.hypot(slip(eye, far[w.i]), slip(eye, far[(w.i + 1) % far.length]), 5) }));
      if (t.height) for (const [j, x] of s.tops.entries()) rows.push({ m: now.tops[j], up: more.tops[j], mm: t.height, e: Math.hypot(slip(eye, far[x.i]) * (t.height / far[x.i]), far[x.i] * AIM * RAD * 1.5, 10) });
      // Fast rechtwinklige Räume sind rechtwinklig: Was dafür verrückt werden muss, ist Messfehler
      const q = s.open ? null : squareUp(now.pts, 18);
      cost = (tilt / TILT) ** 2 + ((reach - s.reach) / REACH) ** 2 + rows.reduce((a, r) => a + ((r.m - r.mm) / r.e) ** 2, 0)
        + (q ? q.reduce((a, p, i) => a + (Math.hypot(p.x - now.pts[i].x, p.y - now.pts[i].y) / slip(eye, far[i])) ** 2, 0) : s.open ? 0 : 40);
      if (step === 3) break;
      const g = rows.map((r) => (r.up - r.m) / (eye * 0.01)); eye += rows.reduce((a, r, i) => a + (g[i] * (r.mm - r.m)) / r.e ** 2, 0) / rows.reduce((a, r, i) => a + (g[i] / r.e) ** 2, 0);
      if (!(eye > 200 && eye < MAX_EYE)) { cost = Infinity; break; }
    }
    if (cost < (best?.cost ?? Infinity)) best = { cost, eye, tilt, reach };
  }
  if (!best) return null;
  const sq = s.open || tol === null ? null : squareFit(s, t, best, tol), near = sq && recast(s, sq.eye, sq.tilt, sq.reach); if (near) best = { ...best, ...sq };
  const r = near ?? recast(s, best.eye, best.tilt, best.reach)!;
  return { ...(near ? { square: sq!.square } : {}), eye: best.eye, tilt: best.tilt, reach: best.reach, pts: r.pts, height: t.height ?? (r.tops.length ? r.tops.reduce((a, z) => a + z, 0) / r.tops.length : null) };
}

/** So genau stimmt die Richtung zur Seite (Grad): Das Kamerabild hält sie fest, die Neigung kommt nur vom Sensor */
const SIDE = 0.35, DOWN = 0.5;
/**
 * Rechtwinkliger Raum: Welche Wände erklären alle Blicke zusammen am besten? Zur Seite ist ein Blick viel genauer als nach unten.
 * Vier Richtungen legen Form und Standort im Rechteck schon fest, die Neigung hilft nur mit. null = Raum ist nicht rechtwinklig
 */
function squareFit(s: Shot, t: Truth, from: { eye: number; tilt: number; reach: number }, tol: number): { eye: number; tilt: number; reach: number; square: V3[] } | null {
  const now = recast(s, from.eye, from.tilt, from.reach), q = now && squareUp(now.pts, tol); if (!q) return null;
  const n = q.length, base = Math.atan2(q[1].y - q[0].y, q[1].x - q[0].x), cb = Math.cos(base), sb = Math.sin(base);
  // Wand i liegt auf einer Geraden: gerade Wände quer zur ersten Richtung, ungerade längs
  const line = q.map((p, i) => (i % 2 ? p.x * cb + p.y * sb : -p.x * sb + p.y * cb));
  const look = s.pts.map((p) => ({ az: Math.atan2(p.y, p.x), low: Math.atan2(s.eye, Math.hypot(p.x, p.y) - s.reach) }));
  const corners = (x: number[]): V3[] => { const c = Math.cos(base + x[3]), d = Math.sin(base + x[3]); return q.map((_, i) => { const a = x[4 + i], b = x[4 + ((i + n - 1) % n)], [u, v] = i % 2 ? [a, b] : [b, a]; return v3(u * c - v * d, u * d + v * c, 0); }); };
  const miss = (x: number[]): number[] => {
    const [eye, tilt, reach] = x, P = corners(x), out = [tilt / TILT, (reach - s.reach) / REACH];
    P.forEach((p, i) => { const az = Math.atan2(p.y, p.x) - look[i].az, d = Math.hypot(p.x, p.y); out.push(Math.atan2(Math.sin(az), Math.cos(az)) / (SIDE * RAD), (Math.atan2(eye, d - reach) - look[i].low - tilt * RAD) / (DOWN * RAD)); });
    for (const w of t.walls) out.push((wallLen(P, w.i) - w.mm) / 3);
    if (t.height) for (const k of s.tops) { const far = along(P, k) - reach; out.push((eye + far * Math.tan(Math.atan2(k.z - s.eye, along(s.pts, k) - s.reach) - tilt * RAD) - t.height) / Math.hypot(far * AIM * RAD * 1.5, 10)); }
    return out;
  };
  let x = [from.eye, from.tilt, from.reach, 0, ...line], r = miss(x), cost = r.reduce((a, e) => a + e * e, 0), damp = 1e-3; const step = x.map((_, i) => (i === 1 ? 0.01 : i === 3 ? 1e-4 : 1));
  for (let k = 0; k < 40; k++) {
    const J = x.map((_, i) => { const y = [...x]; y[i] += step[i]; return miss(y).map((e, j) => (e - r[j]) / step[i]); });
    const A = J.map((a, i) => [...J.map((b, j) => a.reduce((m, e, l) => m + e * b[l], 0) * (i === j ? 1 + damp : 1)), -a.reduce((m, e, l) => m + e * r[l], 0)]), d = solve(A); if (!d) return null;
    const y = x.map((e, i) => e + d[i]), r1 = miss(y), c1 = r1.reduce((a, e) => a + e * e, 0);
    if (!(c1 < cost)) { damp *= 10; if (damp > 1e6) break; continue; }
    const done = cost - c1 < 1e-6; x = y; r = r1; cost = c1; damp = Math.max(1e-9, damp / 10); if (done) break;
  }
  if (Math.abs(x[1]) > MAX_TILT || !(x[0] > 200 && x[0] < MAX_EYE)) return null;
  return { eye: x[0], tilt: x[1], reach: x[2], square: corners(x) };
}
/** Gleichungen lösen (letzte Spalte = rechte Seite) */
function solve(A: number[][]): number[] | null {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; if (!(Math.abs(A[p][i]) > 1e-15)) return null; [A[i], A[p]] = [A[p], A[i]];
    for (let j = 0; j < n; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k]; }
  }
  return A.map((a, i) => a[n] / a[i]);
}

/**
 * Welche Wand soll nachgemessen werden? Die, nach der alle anderen am wenigsten danebenliegen: jede Ecke einmal etwas verschoben,
 * das Handy einmal etwas geneigt, dann mit jeder Wand neu gerechnet. `skip` = Wände, an die man nicht herankommt.
 */
export function wallsToMeasure(s: Shot): number[] {
  const n = s.pts.length, W = Array.from({ length: s.open ? n - 1 : n }, (_, i) => i), L = W.map((i) => wallLen(s.pts, i)), all = L.reduce((a, b) => a + b, 0);
  const shifts: V3[][] = [];
  for (const t of [-1, 1]) { const r = recast(s, s.eye, t); if (r) shifts.push(r.pts); }
  s.pts.forEach((p, i) => { const d = Math.hypot(p.x, p.y), e = slip(s.eye, d); for (const [x, y] of [[p.x / d, p.y / d], [-p.y / d, p.x / d]]) shifts.push(s.pts.map((q, j) => (j === i ? v3(q.x + x * e, q.y + y * e, 0) : q))); });
  const miss = W.map((i) => shifts.reduce((a, P) => { const k = L[i] / wallLen(P, i); return a + W.reduce((b, j) => b + (wallLen(P, j) * k - L[j]) ** 2, 0); }, 0));
  // Ganz kurze Wände taugen nicht als Maßstab, auch wenn sonst nichts dagegen spricht
  return W.sort((a, b) => (L[a] < Math.min(1000, all / n / 2) ? 1 : 0) - (L[b] < Math.min(1000, all / n / 2) ? 1 : 0) || miss[a] - miss[b]);
}
