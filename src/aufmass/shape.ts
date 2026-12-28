/**
 * Raum aus seinen Ecken: unten jede Ecke anzielen, dann einmal eine Ecke oben. Reine Rechnung, ohne Kamera.
 * Alle Längen sind Kameramaße (ungefähr), bis jemand sie eintippt.
 */
import { add, dist, dot, flat, mul, sub, v3, type Ray, type V3 } from "./geo";
import type { OpeningBox } from "./openings";
import type { Shot, Truth } from "./scale";

export interface Shape {
  id: string;
  room: string;
  /** Ecken am Boden der Reihe nach */
  pts: V3[];
  /** Ecken, wie die Kamera sie gemessen hat (fehlt = nichts begradigt oder eingetippt) */
  raw?: V3[];
  /** Stehen die Wände an dieser Ecke im rechten Winkel? So hat man es vor Ort gesagt; leer = nicht gefragt */
  right?: (boolean | null)[];
  /** Raumhöhe in mm; null = nicht gemessen */
  height: number | null;
  /** noch nicht geschlossen */
  open?: boolean;
  /** Maße eingetippt, nicht mit der Kamera aufgenommen */
  typed?: boolean;
  /** Standort beim Aufnehmen: liegt im Raum */
  at: V3;
  /** nur eine Wand mit ihren beiden Ecken, kein ganzer Raum */
  wall?: boolean;
  /** Wanddicke je Wand (mm), wo ein anderer Raum dahinter liegt; null = nicht bekannt */
  thick?: (number | null)[];
  /** Blicke der Kamera, um bei jedem nachgemessenen Maß alles neu zu rechnen */
  cam?: Shot & { truth: Truth; /** Neigung, mit der gerade gerechnet ist (Grad gegenüber der Aufnahme) */ tilt: number; /** Ecken oben an der Decke gezeigt: `eye` ist der Abstand vom Handy bis zur Decke, alles steht auf dem Kopf */ up?: true };
  /** Türen und Fenster */
  openings?: OpeningBox[];
}
export interface Edge { a: V3; b: V3; /** zeigt aus dem Raum hinaus */ out: V3; /** Ecke am Anfang bzw. Ende springt nach außen (übliche Raumecke) */ convex: [boolean, boolean] }

const area2 = (P: V3[]): number => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0);
/** Grundfläche in mm² */
export const areaOf = (s: Shape): number => (s.pts.length < 3 ? 0 : Math.abs(area2(s.pts)) / 2);

export function edgesOf(s: Shape): Edge[] {
  const P = s.pts, n = P.length; if (n < 2) return [];
  const ccw = n > 2 ? area2(P) > 0 : (P[1].x - P[0].x) * (s.at.y - P[0].y) - (P[1].y - P[0].y) * (s.at.x - P[0].x) > 0;
  const bend = (i: number): boolean => {
    if (s.open && (i === 0 || i === n - 1)) return false;
    const a = P[(i + n - 1) % n], b = P[i % n], c = P[(i + 1) % n], k = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    return ccw ? k > 0 : k < 0;
  };
  const out: Edge[] = [];
  for (let i = 0; i < (s.open ? n - 1 : n); i++) {
    const a = P[i], b = P[(i + 1) % n], d = flat(sub(b, a)); if (!d) continue;
    out.push({ a, b, out: ccw ? v3(d.y, -d.x, 0) : v3(-d.y, d.x, 0), convex: [bend(i), bend((i + 1) % n)] });
  }
  return out;
}

/** Ecken, die fast rechtwinklig gemessen sind, genau rechtwinklig machen. null = der Raum ist nicht rechtwinklig */
export function squareUp(P: V3[], tol = 14): V3[] | null {
  const n = P.length; if (n < 4 || n % 2) return null;
  let c = 0, s = 0;
  const E = P.map((p, i) => { const q = P[(i + 1) % n], l = Math.hypot(q.x - p.x, q.y - p.y), w = Math.atan2(q.y - p.y, q.x - p.x); c += l * Math.cos(4 * w); s += l * Math.sin(4 * w); return w; });
  const base = Math.atan2(s, c) / 4, ux = Math.cos(base), uy = Math.sin(base);
  const axis = E.map((w) => { const k = (w - base) / (Math.PI / 2), r = Math.round(k); return Math.abs(k - r) * 90 > tol ? -1 : ((r % 2) + 2) % 2; });
  if (axis.some((a, i) => a < 0 || a === axis[(i + 1) % n])) return null;
  const L = P.map((p) => [p.x * ux + p.y * uy, -p.x * uy + p.y * ux]);
  // Jede Wand liegt danach auf einer Geraden: Mittel ihrer beiden Ecken
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = axis[i] ? 0 : 1, m = (L[i][k] + L[j][k]) / 2; L[i][k] = L[j][k] = m; }
  return P.map((p, i) => v3(L[i][0] * ux - L[i][1] * uy, L[i][0] * uy + L[i][1] * ux, p.z));
}
/** Rechtwinklig machen, wie es vor Ort gesagt wurde: Überall 90 Grad erlaubt mehr Berichtigung, eine schräge Ecke gar keine */
export function squareShape(s: Shape, P = s.raw ?? s.pts): V3[] | null { const tol = squareTol(s); return tol === null ? null : squareUp(P, tol); }
/** So schief (Grad) darf eine Wand gemessen sein und gilt trotzdem als rechtwinklig. null = eine Ecke ist als schräg angegeben */
export function squareTol(s: Shape): number | null { const r = s.right ?? []; return r.some((x) => x === false) ? null : s.pts.every((_, i) => r[i]) ? 30 : 14; }
/** Wandlänge eintippen: Die Wand am Ende rückt samt allem, was auf ihrer Linie liegt */
export function setWall(s: Shape, i: number, mm: number): void {
  const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length], d = flat(sub(b, a)); if (!d || !(mm >= 1)) return;
  s.raw ??= s.pts; const shift = mul(d, mm - dist(a, b));
  s.pts = s.pts.map((p) => (p === b || (p !== a && Math.abs(dot(sub(p, b), d)) < 1) ? add(p, shift) : p));
}
/** Wo trifft der Blick eine Wand des Raums? */
export function hitWall(s: Shape, ray: Ray): { p: V3; n: V3 } | null {
  let best: { p: V3; n: V3; t: number } | null = null;
  for (const e of edgesOf(s)) {
    const k = dot(ray.d, e.out); if (k < 0.03) continue;
    const t = dot(sub(e.a, ray.o), e.out) / k; if (t <= 0 || (best && best.t < t)) continue;
    const p = add(ray.o, ray.d, t), u = flat(sub(e.b, e.a))!, x = dot(sub(p, e.a), u);
    if (x > -50 && x < dist(e.a, e.b) + 50 && p.z >= e.a.z - 50) best = { p, n: mul(e.out, -1), t };
  }
  return best && { p: best.p, n: best.n };
}
/** Wo trifft der Blick waagrecht auf eine Wand, und wie hoch? Für den Boden unter einer Wand, deren Ecken oben gezeigt sind */
export function wallFoot(P: V3[], open: boolean, ray: Ray): { p: V3; i: number; u: number } | null {
  const l = Math.hypot(ray.d.x, ray.d.y); if (l < 0.05) return null;
  const dx = ray.d.x / l, dy = ray.d.y / l; let best: { p: V3; i: number; u: number; t: number } | null = null;
  for (let i = 0; i < P.length - (open ? 1 : 0); i++) {
    const a = P[i], b = P[(i + 1) % P.length], ex = b.x - a.x, ey = b.y - a.y, k = dx * ey - dy * ex; if (Math.abs(k) < 1e-6) continue;
    const t = ((a.x - ray.o.x) * ey - (a.y - ray.o.y) * ex) / k, u = ((a.x - ray.o.x) * dy - (a.y - ray.o.y) * dx) / k; if (t <= 100 || u < -0.03 || u > 1.03 || (best && best.t < t)) continue;
    best = { t, i, u, p: v3(ray.o.x + dx * t, ray.o.y + dy * t, ray.o.z + (t * ray.d.z) / l) };
  }
  return best && { p: best.p, i: best.i, u: best.u };
}
/** Höhe über der Ecke, die der Blick am ehesten trifft (Handy zeigt auf die Ecke oben) */
export function cornerTop(s: Shape, ray: Ray): V3 | null {
  const d = flat(ray.d); if (!d) return null;
  const all = s.pts.map((p) => { const q = sub(p, ray.o), l = Math.hypot(q.x, q.y); return { p, l, k: l ? (q.x * d.x + q.y * d.y) / l : -1 }; }).sort((a, b) => b.k - a.k)[0];
  if (!all || all.k < 0.94) return null;
  const z = ray.o.z + (all.l * ray.d.z) / Math.hypot(ray.d.x, ray.d.y);
  return z - all.p.z > 300 && z - all.p.z < 15_000 ? v3(all.p.x, all.p.y, z) : null;
}
