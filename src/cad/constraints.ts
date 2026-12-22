/**
 * Geometrische Bedingungen und Maße zwischen Skizzenelementen (waagrecht, parallel, gleich lang, Tangente, Länge …).
 * Reine Rechnung ohne Oberfläche und ohne CAD-Kern: Der Löser verschiebt Punkte und Kreise so wenig wie möglich,
 * bis alle Bedingungen stimmen. Felder mit Formeln (z. B. „dicke / 2“) bleiben unangetastet – sie gelten als fest.
 */
import type { SketchShape } from "./model3d";

/** Teil eines Elements: Eckpunkt bzw. Kreismitte, Linie (Punkt i → i+1), Kreis selbst oder der Nullpunkt. */
export interface SkRef { s: string; k: "pt" | "edge" | "circle" | "origin"; i: number }
export type SkConstraintType =
  | "horizontal" | "vertical" | "parallel" | "perpendicular" | "equal" | "coincident" | "midpoint" | "tangent" | "fix"
  | "length" | "distance" | "angle" | "diameter";
export interface SkConstraint { id: string; type: SkConstraintType; refs: SkRef[]; /** Maß als Formel (Länge, Abstand, Winkel, Durchmesser) */ value?: string; /** fix: feste Lage */ at?: [number, number] }

export const CONSTRAINT_LABEL: Record<SkConstraintType, string> = {
  horizontal: "Waagrecht", vertical: "Senkrecht", parallel: "Parallel", perpendicular: "Rechtwinklig", equal: "Gleich groß", coincident: "Aufeinander", midpoint: "Auf Mitte", tangent: "Tangente", fix: "Fest",
  length: "Länge", distance: "Abstand", angle: "Winkel", diameter: "Durchmesser",
};
export const CONSTRAINT_SIGN: Record<SkConstraintType, string> = {
  horizontal: "―", vertical: "|", parallel: "∥", perpendicular: "⊾", equal: "=", coincident: "●", midpoint: "◬", tangent: "⌒", fix: "⚓", length: "↔", distance: "↔", angle: "∠", diameter: "Ø",
};
export const NEEDS_VALUE = new Set<SkConstraintType>(["length", "distance", "angle", "diameter"]);

type P = { u: number; v: number };
type Num = (e: string) => number;

/** Welche Bedingungen passen zu dieser Auswahl? */
export function possible(refs: SkRef[]): SkConstraintType[] {
  const k = refs.map((r) => (r.k === "origin" ? "pt" : r.k)).sort().join("+");
  if (refs.length > 1 && refs.every((r) => r.k === refs[0].k && r.s === refs[0].s && r.i === refs[0].i)) return [];
  switch (k) {
    case "edge": return ["horizontal", "vertical", "length"];
    case "circle": return ["diameter"];
    case "pt": return refs[0].k === "origin" ? [] : ["fix"];
    case "edge+edge": return ["parallel", "perpendicular", "equal", "angle"];
    case "pt+pt": return ["coincident", "horizontal", "vertical", "distance"];
    case "edge+pt": return ["coincident", "midpoint", "distance"];
    case "circle+circle": return ["equal", "coincident", "tangent"];
    case "circle+edge": return ["tangent"];
    case "circle+pt": return ["coincident"];
    default: return [];
  }
}

const PLAIN = /^\s*[-−]?\d+(?:[.,]\d+)?\s*$/;
const FIELDS: Record<SketchShape["kind"], ("x" | "y" | "w" | "h" | "d")[]> = { rect: ["x", "y", "w", "h"], circle: ["x", "y", "d"], text: ["x", "y"], poly: [] };

/** Zugriff auf die Zahlen einer Skizze: Werte in einem Feld, veränderlich nur die einfachen Zahlen. */
class Sys {
  val: number[] = [];
  free: number[] = [];
  private at = new Map<string, number>();
  constructor(readonly shapes: SketchShape[], num: Num) {
    const put = (key: string, e: string) => { this.at.set(key, this.val.length); if (PLAIN.test(e)) this.free.push(this.val.length); this.val.push(num(e)); };
    for (const s of shapes) {
      if (s.ref) { (s.pts ?? []).forEach((p, i) => { this.at.set(`${s.id}.x${i}`, this.val.length); this.val.push(num(p.x)); this.at.set(`${s.id}.y${i}`, this.val.length); this.val.push(num(p.y)); }); continue; }
      if (s.kind === "poly") (s.pts ?? []).forEach((p, i) => { put(`${s.id}.x${i}`, p.x); put(`${s.id}.y${i}`, p.y); });
      else for (const k of FIELDS[s.kind]) put(`${s.id}.${k}`, s[k]);
    }
  }
  g(key: string): number { const i = this.at.get(key); return i === undefined ? NaN : this.val[i]; }
  index(key: string): number | undefined { return this.at.get(key); }
  shape(id: string): SketchShape | undefined { return this.shapes.find((s) => s.id === id); }
  pt(r: SkRef, i = r.i): P {
    if (r.k === "origin") return { u: 0, v: 0 };
    const s = this.shape(r.s);
    if (!s) return { u: NaN, v: NaN };
    if (s.kind === "poly") { const n = s.pts?.length ?? 0, j = n ? ((i % n) + n) % n : 0; return { u: this.g(`${s.id}.x${j}`), v: this.g(`${s.id}.y${j}`) }; }
    const x = this.g(`${s.id}.x`), y = this.g(`${s.id}.y`);
    if (s.kind !== "rect") return { u: x, v: y };
    const w = this.g(`${s.id}.w`) / 2, h = this.g(`${s.id}.h`) / 2;
    const [a, b] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][((i % 4) + 4) % 4];
    return { u: x + a * w, v: y + b * h };
  }
  edge(r: SkRef): [P, P] { return [this.pt(r), this.pt(r, r.i + 1)]; }
  dia(r: SkRef): number { return this.g(`${r.s}.d`); }
}
const len = (a: P, b: P) => Math.hypot(b.u - a.u, b.v - a.v);
const unit = (a: P, b: P): P => { const l = len(a, b) || 1e-12; return { u: (b.u - a.u) / l, v: (b.v - a.v) / l }; };
/** Abstand eines Punktes von der (unendlichen) Geraden, mit Vorzeichen */
const off = (p: P, [a, b]: [P, P]) => { const d = unit(a, b); return (p.u - a.u) * -d.v + (p.v - a.v) * d.u; };
/** Winkelfehler wie Millimeter gewichten */
const ANG = 20;

function residual(c: SkConstraint, y: Sys, num: Num): number[] {
  const [a, b] = c.refs;
  const v = c.value !== undefined ? num(c.value) : NaN;
  const two = (): [P, P] => (a.k === "edge" ? y.edge(a) : [y.pt(a), y.pt(b)]);
  switch (c.type) {
    case "horizontal": { const [p, q] = two(); return [q.v - p.v]; }
    case "vertical": { const [p, q] = two(); return [q.u - p.u]; }
    case "parallel": { const d = unit(...y.edge(a)), e = unit(...y.edge(b)); return [ANG * (d.u * e.v - d.v * e.u)]; }
    case "perpendicular": { const d = unit(...y.edge(a)), e = unit(...y.edge(b)); return [ANG * (d.u * e.u + d.v * e.v)]; }
    case "equal": return a.k === "edge" ? [len(...y.edge(a)) - len(...y.edge(b))] : [y.dia(a) - y.dia(b)];
    case "coincident": {
      const e = a.k === "edge" ? a : b.k === "edge" ? b : null;
      if (e) return [off(y.pt(e === a ? b : a), y.edge(e))];
      const p = y.pt(a), q = y.pt(b);
      return [p.u - q.u, p.v - q.v];
    }
    case "midpoint": { const e = a.k === "edge" ? a : b, p = y.pt(e === a ? b : a), [q, r] = y.edge(e); return [p.u - (q.u + r.u) / 2, p.v - (q.v + r.v) / 2]; }
    case "tangent": {
      if (a.k === "circle" && b.k === "circle") {
        const D = len(y.pt(a), y.pt(b)), r1 = y.dia(a) / 2, r2 = y.dia(b) / 2;
        // außen oder innen berühren – was näher liegt
        return [Math.abs(D - (r1 + r2)) <= Math.abs(D - Math.abs(r1 - r2)) ? D - (r1 + r2) : D - Math.abs(r1 - r2)];
      }
      const e = a.k === "edge" ? a : b, k = e === a ? b : a;
      return [Math.abs(off(y.pt(k), y.edge(e))) - y.dia(k) / 2];
    }
    case "fix": { const p = y.pt(a); return [p.u - (c.at?.[0] ?? 0), p.v - (c.at?.[1] ?? 0)]; }
    case "length": return [len(...y.edge(a)) - v];
    case "distance": {
      const e = a.k === "edge" ? a : b?.k === "edge" ? b : null;
      return [e ? Math.abs(off(y.pt(e === a ? b : a), y.edge(e))) - v : len(y.pt(a), y.pt(b)) - v];
    }
    case "angle": {
      const d = unit(...y.edge(a)), e = unit(...y.edge(b));
      // Winkel zwischen den Linien (0…180°), Richtung der Linien egal: der kleinere Fehler zählt
      const now = Math.atan2(Math.abs(d.u * e.v - d.v * e.u), d.u * e.u + d.v * e.v), w = (v * Math.PI) / 180;
      const x1 = now - w, x2 = Math.PI - now - w;
      return [ANG * (Math.abs(x1) <= Math.abs(x2) ? x1 : x2)];
    }
    case "diameter": return [y.dia(a) - v];
  }
}

export interface SolveResult {
  shapes: SketchShape[];
  ok: boolean;
  /** Bedingungen, die sich nicht erfüllen lassen (IDs) */
  failed: string[];
  /** noch frei bewegliche Größen (0 = voll bestimmt) */
  dof: number;
  /** Bedingungen, die nichts Neues festlegen (Anzahl überzähliger Gleichungen) */
  redundant: number;
}
const TOL = 2e-3;

/** Gibt es alle Elemente und Teile, auf die sich die Bedingung bezieht, noch? */
export function valid(c: SkConstraint, shapes: SketchShape[]): boolean {
  return c.refs.length > 0 && c.refs.every((r) => {
    if (r.k === "origin") return true;
    const s = shapes.find((x) => x.id === r.s);
    if (!s) return false;
    if (r.k === "circle") return s.kind === "circle";
    if (s.kind === "poly") { const n = s.pts?.length ?? 0; return r.k === "pt" ? r.i < n : r.i < (s.closed ? n : n - 1); }
    return r.k === "pt" ? r.i < (s.kind === "rect" ? 4 : 1) : s.kind === "rect" && r.i < 4;
  });
}

/** Welche Bedingungen sind gerade nicht erfüllt? (nur prüfen, nichts verschieben) */
export function violated(shapes: SketchShape[], cs: SkConstraint[], num: Num): string[] {
  const y = new Sys(shapes, num);
  return cs.filter((c) => !valid(c, shapes) || residual(c, y, num).some((r) => !(Math.abs(r) < TOL))).map((c) => c.id);
}

/**
 * Skizze an die Bedingungen anpassen. `hold`: Elemente, die möglichst stehen bleiben (gerade bearbeitet).
 * Gelingt es nicht, bleiben die Elemente unverändert und `failed` nennt die widersprüchlichen Bedingungen.
 */
export function solve(shapes: SketchShape[], all: SkConstraint[], num: Num, hold: string[] = []): SolveResult {
  const cs = all.filter((c) => valid(c, shapes));
  const y = new Sys(shapes, num);
  const F = y.free;
  const weight = F.map(() => 1);
  for (const id of hold) {
    const s = shapes.find((x) => x.id === id);
    if (!s) continue;
    const keys = s.kind === "poly" ? (s.pts ?? []).flatMap((_, i) => [`x${i}`, `y${i}`]) : FIELDS[s.kind];
    for (const k of keys) { const i = y.index(`${id}.${k}`), j = i === undefined ? -1 : F.indexOf(i); if (j >= 0) weight[j] = 0.02; }
  }
  // Größen (Breite, Durchmesser) sollen sich eher nicht ändern, wenn Verschieben reicht
  for (const s of shapes) if (s.kind === "rect" || s.kind === "circle") for (const k of s.kind === "rect" ? ["w", "h"] : ["d"]) { const j = F.indexOf(y.index(`${s.id}.${k}`) ?? -1); if (j >= 0) weight[j] *= 0.2; }
  const all0 = () => cs.flatMap((c) => residual(c, y, num));
  const norm = (r: number[]) => r.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const jac = (r0: number[]) => {
    const J = r0.map(() => new Float64Array(F.length));
    F.forEach((i, j) => {
      const x = y.val[i], e = 1e-6 * Math.max(1, Math.abs(x));
      y.val[i] = x + e; const p = all0(); y.val[i] = x - e; const m = all0(); y.val[i] = x;
      for (let k = 0; k < r0.length; k++) J[k][j] = (p[k] - m[k]) / (2 * e);
    });
    return J;
  };
  const start = [...y.val];
  let r = all0();
  const bad = r.some((x) => !Number.isFinite(x));
  if (!bad) for (let it = 0; it < 80 && norm(r) > 1e-9; it++) {
    const J = jac(r), m = r.length;
    // kleinste Verschiebung: dx = W Jᵀ (J W Jᵀ + λ)⁻¹ r
    const A = Array.from({ length: m }, (_, a) => Float64Array.from({ length: m + 1 }, (_, b) => {
      if (b === m) return r[a];
      let s = a === b ? 1e-10 : 0;
      for (let j = 0; j < F.length; j++) s += J[a][j] * weight[j] * J[b][j];
      return s;
    }));
    const z = gauss(A);
    if (!z) break;
    const dx = F.map((_, j) => { let s = 0; for (let k = 0; k < m; k++) s += J[k][j] * z[k]; return s * weight[j]; });
    const x0 = F.map((i) => y.val[i]), n0 = r.reduce((s, x) => s + x * x, 0);
    let step = 1, better = false;
    for (let h = 0; h < 12; h++, step /= 2) {
      F.forEach((i, j) => (y.val[i] = x0[j] - step * dx[j]));
      const q = all0();
      if (q.every(Number.isFinite) && q.reduce((s, x) => s + x * x, 0) < n0) { r = q; better = true; break; }
    }
    if (!better) { F.forEach((i, j) => (y.val[i] = x0[j])); break; }
  }
  const J = bad ? [] : jac(r), rk = rank(J);
  // Größen dürfen nicht verschwinden oder negativ werden
  const flat = shapes.some((s) => (s.kind === "rect" && !(y.g(`${s.id}.w`) > 1e-3 && y.g(`${s.id}.h`) > 1e-3)) || (s.kind === "circle" && !(y.g(`${s.id}.d`) > 1e-3)));
  const failed = cs.filter((c) => residual(c, y, num).some((x) => !(Math.abs(x) < TOL))).map((c) => c.id);
  const ok = !bad && !flat && !failed.length;
  const info = { dof: F.length - rk, redundant: Math.max(0, r.length - rk) };
  if (!ok) return { shapes, ok, failed: failed.length ? failed : cs.map((c) => c.id), ...info };
  if (y.val.every((x, i) => Math.abs(x - start[i]) < 1e-7 || Number.isNaN(x))) return { shapes, ok, failed: [], ...info };
  const str = (key: string, old: string) => { const i = y.index(key)!; return Math.abs(y.val[i] - start[i]) < 1e-7 ? old : String(Math.round(y.val[i] * 1e4) / 1e4 + 0).replace(".", ","); };
  const out = shapes.map((s): SketchShape => {
    if (s.ref) return s;
    if (s.kind === "poly") return { ...s, pts: (s.pts ?? []).map((p, i) => ({ x: str(`${s.id}.x${i}`, p.x), y: str(`${s.id}.y${i}`, p.y) })) };
    const q = { ...s };
    for (const k of FIELDS[s.kind]) q[k] = str(`${s.id}.${k}`, s[k]);
    return q;
  });
  return { shapes: out, ok, failed: [], ...info };
}

/** Lineares Gleichungssystem (erweiterte Matrix) mit Zeilentausch */
function gauss(A: Float64Array[]): number[] | null {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < 1e-14) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = c + 1; i < n; i++) { const f = A[i][c] / A[c][c]; if (f) for (let j = c; j <= n; j++) A[i][j] -= f * A[c][j]; }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}
function rank(J: Float64Array[]): number {
  const A = J.map((r) => Float64Array.from(r)), cols = A[0]?.length ?? 0;
  let k = 0;
  for (let c = 0; c < cols && k < A.length; c++) {
    let p = k;
    for (let i = k + 1; i < A.length; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < 1e-6) continue;
    [A[k], A[p]] = [A[p], A[k]];
    for (let i = k + 1; i < A.length; i++) { const f = A[i][c] / A[k][c]; if (f) for (let j = c; j < cols; j++) A[i][j] -= f * A[k][j]; }
    k++;
  }
  return k;
}

/** Punkt, Linie, Kreis oder Nullpunkt unter dem Zeiger (Punkte vor Linien). */
export function hitRef(shapes: SketchShape[], num: Num, p: P, tol: number): SkRef | null {
  const y = new Sys(shapes, num);
  let best: { r: SkRef; d: number } | null = null;
  const tryIt = (r: SkRef, d: number, lim = tol) => { if (d <= lim && (!best || d < best.d)) best = { r, d }; };
  for (const s of shapes) {
    if (s.ref || s.kind === "text") continue;
    const n = s.kind === "poly" ? s.pts?.length ?? 0 : s.kind === "rect" ? 4 : 1;
    for (let i = 0; i < n; i++) { const r: SkRef = { s: s.id, k: "pt", i }; tryIt(r, len(y.pt(r), p)); }
  }
  if (!best) tryIt({ s: "", k: "origin", i: 0 }, Math.hypot(p.u, p.v));
  if (best) return (best as { r: SkRef }).r;
  for (const s of shapes) {
    if (s.ref || s.kind === "text") continue;
    if (s.kind === "circle") { const r: SkRef = { s: s.id, k: "circle", i: 0 }; tryIt(r, Math.abs(len(y.pt({ ...r, k: "pt" }), p) - y.dia(r) / 2)); continue; }
    if (s.curve) continue; // auf der Kurve selbst gibt es keine geraden Linien
    const n = s.kind === "rect" ? 4 : s.closed ? s.pts?.length ?? 0 : (s.pts?.length ?? 1) - 1;
    for (let i = 0; i < n; i++) {
      const r: SkRef = { s: s.id, k: "edge", i }, [a, b] = y.edge(r), L2 = (b.u - a.u) ** 2 + (b.v - a.v) ** 2;
      const t = L2 ? Math.max(0, Math.min(1, ((p.u - a.u) * (b.u - a.u) + (p.v - a.v) * (b.v - a.v)) / L2)) : 0;
      tryIt(r, Math.hypot(p.u - a.u - t * (b.u - a.u), p.v - a.v - t * (b.v - a.v)));
    }
  }
  return best ? (best as { r: SkRef }).r : null;
}

/** Zeichenpunkte eines Bezugs (Punkt: 1, Linie: 2, Kreis: Mitte und Durchmesser) für die Anzeige. */
export function refGeo(shapes: SketchShape[], r: SkRef, num: Num): { pts: P[]; d?: number } {
  const y = new Sys(shapes, num);
  if (r.k === "edge") return { pts: y.edge(r) };
  return r.k === "circle" ? { pts: [y.pt({ ...r, k: "pt" })], d: y.dia(r) } : { pts: [y.pt(r)] };
}
/** Aktueller Wert eines Maßes (Vorbelegung beim Anlegen). */
export function measureNow(shapes: SketchShape[], type: SkConstraintType, refs: SkRef[], num: Num): number {
  const y = new Sys(shapes, num);
  const r = residual({ id: "", type, refs, value: "0" }, y, () => 0)[0];
  return type === "angle" ? Math.abs(r / ANG) * (180 / Math.PI) : Math.abs(r);
}
