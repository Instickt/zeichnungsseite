/**
 * Löser der Baugruppe. Jedes bewegliche Teil hat 6 Freiheitsgrade (3 verschieben, 3 drehen um seine Mitte).
 * Jede Abhängigkeit liefert Abweichungen (Restfehler), die der Löser mit dem Levenberg-Marquardt-Verfahren
 * auf null bringt. Bleibt ein Rest, widersprechen sich Abhängigkeiten: dann wird gesucht, welche es ist,
 * und ein verständlicher Grund geschrieben.
 */
import { add, cross, dist, dot, fmt, len, norm, qbetween, qconj, qexp, qlog, qmul, qnorm, rot, scale, sub, tdir, tp, type Pose, type Q, type V3 } from "./vec";
import type { EdgeTopo, FaceTopo, PartGeom } from "./topo";
import { CTYPE, type AsmPart, type Constraint, type CType, type Ref } from "./model";

export type Geo =
  | { t: "plane"; p: V3; n: V3; label: string }
  | { t: "axis"; p: V3; d: V3; r: number; label: string; internal?: boolean; circle?: boolean; c?: V3 }
  | { t: "line"; a: V3; b: V3; m: V3; d: V3; len: number; label: string }
  | { t: "other"; label: string };

export interface Ctx {
  parts: AsmPart[];
  geom: (geomKey: string) => PartGeom | undefined;
  /** starre Unterbaugruppe, zu der ein Teil gehört – deren Teile bewegen sich wie ein Körper */
  body?: (part: string) => string | null;
}
/** Teile, die sich gemeinsam bewegen: einzeln oder als starre Unterbaugruppe */
export function unitsOf(ctx: Ctx): AsmPart[][] {
  if (!ctx.body) return ctx.parts.map((p) => [p]);
  const m = new Map<string, AsmPart[]>();
  for (const p of ctx.parts) { const k = ctx.body(p.id) ?? `=${p.id}`; const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); }
  return [...m.values()];
}
/** Abhängigkeit zwischen zwei Teilen derselben starren Unterbaugruppe (wirkt beim Bewegen nicht) */
export function innerCon(ctx: Ctx, c: Constraint): boolean { const b = ctx.body?.(c.a.part); return !!b && b === ctx.body!(c.b.part); }

export function topoOf(ctx: Ctx, ref: Ref): FaceTopo | EdgeTopo | undefined {
  const part = ctx.parts.find((p) => p.id === ref.part);
  const g = part && ctx.geom(part.geom);
  if (!g) return undefined;
  return ref.kind === "face" ? g.faces[ref.id] : g.edges[ref.id];
}
/** Beschreibung eines Elements in Worten (für Liste, Hinweise, Fehler) */
export function refLabel(ctx: Ctx, ref: Ref): string {
  const t = topoOf(ctx, ref), part = ctx.parts.find((p) => p.id === ref.part);
  const who = part ? part.name : "?";
  if (!t) return `${who}: Element fehlt`;
  return `${who}: ${topoLabel(ref.kind, t)}`;
}
export function topoLabel(kind: "face" | "edge", t: FaceTopo | EdgeTopo): string {
  if (kind === "face") {
    const f = t as FaceTopo;
    if (f.kind === "plane") return "ebene Fläche";
    if (f.kind === "cyl") return f.internal ? `Bohrung Ø ${fmt(2 * f.r!, 2)}` : `Zylinder Ø ${fmt(2 * f.r!, 2)}`;
    return "gekrümmte Fläche";
  }
  const e = t as EdgeTopo;
  if (e.kind === "line") return `gerade Kante ${fmt(e.length, 1)} mm`;
  if (e.kind === "circle") return `${e.full ? "Kreiskante" : "Bogenkante"} Ø ${fmt(2 * e.r!, 2)}`;
  return "Kurvenkante";
}

/** Lage eines Elements in der Welt (mit der Lage seines Teils) */
export function worldGeo(ctx: Ctx, ref: Ref, pose?: Pose): Geo {
  const part = ctx.parts.find((p) => p.id === ref.part);
  const t = topoOf(ctx, ref);
  const label = refLabel(ctx, ref);
  if (!part || !t) return { t: "other", label };
  const P = pose ?? part.pose;
  if (ref.kind === "face") {
    const f = t as FaceTopo;
    if (f.kind === "plane") return { t: "plane", p: tp(P, f.p), n: tdir(P, f.n!), label };
    if (f.kind === "cyl") return { t: "axis", p: tp(P, f.p), d: tdir(P, f.axis!), r: f.r!, internal: f.internal, label };
    return { t: "other", label };
  }
  const e = t as EdgeTopo;
  if (e.kind === "line") {
    const a = tp(P, e.a!), b = tp(P, e.b!);
    return { t: "line", a, b, m: scale(add(a, b), 0.5), d: norm(sub(b, a)), len: e.length, label };
  }
  if (e.kind === "circle") { const c = tp(P, e.c!); return { t: "axis", p: c, c, d: tdir(P, e.axis!), r: e.r!, circle: true, label }; }
  return { t: "other", label };
}

/** Welche Abhängigkeiten passen zu diesen zwei Elementen? Sonst ein Grund, warum nicht. */
export function allowedTypes(ctx: Ctx, a: Ref, b: Ref): { types: CType[]; reason?: string } {
  const pa = ctx.parts.find((p) => p.id === a.part), pb = ctx.parts.find((p) => p.id === b.part);
  if (!pa || !pb) return { types: [], reason: "Element nicht gefunden." };
  if (a.part === b.part) return { types: [], reason: "Beide Elemente gehören zum selben Teil. Eine Abhängigkeit verbindet immer zwei verschiedene Teile." };
  if (pa.fixed && pb.fixed) return { types: [], reason: `„${pa.name}“ und „${pb.name}“ sind beide fixiert oder gesperrt – keins davon darf sich bewegen. Löse bei einem Teil „Fixieren“ bzw. „Sperren“.` };
  const ga = worldGeo(ctx, a), gb = worldGeo(ctx, b);
  const k = (g: Geo) => g.t;
  const pair = [k(ga), k(gb)].sort().join("+");
  if (pair === "plane+plane") return { types: ["anlage", "buendig", "parallel", "winkel"] };
  if (pair === "axis+axis") {
    const both = (ga as { circle?: boolean }).circle && (gb as { circle?: boolean }).circle;
    return { types: both ? ["mittelpunkt", "konzentrisch", "winkel"] : ["konzentrisch", "winkel"] };
  }
  if (pair === "line+line") return { types: ["kante", "winkel"] };
  if (pair === "line+plane") return { types: ["kanteflaeche"] };
  const what = (g: Geo) => (g.t === "plane" ? "eine ebene Fläche" : g.t === "axis" ? "eine Rundung (Bohrung/Kreis)" : g.t === "line" ? "eine gerade Kante" : "eine Freiform");
  if (ga.t === "other" || gb.t === "other") return { types: [], reason: "Freiformflächen und -kanten haben keine eindeutige Lage. Wähle ebene Flächen, Bohrungen, Kreiskanten oder gerade Kanten." };
  return { types: [], reason: `${what(ga)[0].toUpperCase()}${what(ga).slice(1)} und ${what(gb)} ergeben zusammen keine sinnvolle Abhängigkeit. Sinnvoll sind: Fläche + Fläche, Rundung + Rundung, Kante + Kante oder Kante + Fläche.` };
}

/** Restfehler einer Abhängigkeit (0 = erfüllt). Längen in mm, Richtungen ohne Einheit. */
export function residual(c: Constraint, ga: Geo, gb: Geo): number[] {
  const v = c.value ?? 0;
  switch (c.type) {
    case "anlage": if (ga.t === "plane" && gb.t === "plane") return [...add(ga.n, gb.n), dot(sub(gb.p, ga.p), ga.n) - v]; break;
    case "buendig": if (ga.t === "plane" && gb.t === "plane") return [...sub(ga.n, gb.n), dot(sub(gb.p, ga.p), ga.n) - v]; break;
    case "parallel": if (ga.t === "plane" && gb.t === "plane") return [...sub(ga.n, gb.n)]; break;
    case "konzentrisch": if (ga.t === "axis" && gb.t === "axis") {
      const r = [...cross(ga.d, gb.d), ...cross(sub(gb.p, ga.p), ga.d)];
      if (c.value !== undefined) r.push(dot(sub(gb.p, ga.p), ga.d) - v);
      return r;
    } break;
    case "mittelpunkt": if (ga.t === "axis" && gb.t === "axis") return [...sub(gb.p, add(ga.p, scale(ga.d, v))), ...cross(ga.d, gb.d)]; break;
    case "kante": if (ga.t === "line" && gb.t === "line") return [...sub(gb.m, add(ga.m, scale(ga.d, v))), ...cross(ga.d, gb.d)]; break;
    case "kanteflaeche": {
      const [L, P] = ga.t === "line" ? [ga, gb] : [gb, ga];
      if (L.t === "line" && P.t === "plane") return [dot(sub(L.a, P.p), P.n) - v, dot(sub(L.b, P.p), P.n) - v];
      break;
    }
    case "winkel": {
      const da = dirOf(ga), db = dirOf(gb);
      if (!da || !db || ga.t !== gb.t) break;
      const al = ((c.angle ?? 0) * Math.PI) / 180;
      // Flächen: Richtung der Normalen zählt; Kanten/Achsen haben keine Richtung → Vorzeichen folgt der Lage
      const d0 = dot(da, db), s = ga.t === "plane" || d0 >= 0 ? 1 : -1;
      const sb = scale(db, s);
      // nahe 0° wie „parallel“ (glatt), sonst Winkelabweichung im Bogenmaß
      const r = al < 0.01 ? [...cross(da, sb)] : [Math.atan2(len(cross(da, sb)), dot(da, sb)) - al];
      if (c.axis) { const k = AXES[c.axis]; r.push(dot(da, k) - s * dot(db, k)); }
      return r;
    }
  }
  return [1e3];
}

const AXES: Record<"x" | "y" | "z", V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
/** Richtung eines Elements: Flächennormale, Achse oder Kantenrichtung */
export function dirOf(g: Geo): V3 | null { return g.t === "plane" ? g.n : g.t === "axis" || g.t === "line" ? g.d : null; }
/** gemessener Winkel zwischen zwei Elementen in Grad (Flächen über die Normalen, Kanten/Achsen ohne Richtung) */
export function angleBetween(ga: Geo, gb: Geo): number | null {
  const a = dirOf(ga), b = dirOf(gb);
  if (!a || !b) return null;
  let d = Math.max(-1, Math.min(1, dot(a, b)));
  if (ga.t !== "plane" && d < 0) d = -d;
  return (Math.acos(d) * 180) / Math.PI;
}

export interface SolveResult { poses: Map<string, Pose>; ok: boolean; err: Map<string, number>; iterations: number }
const center = (ctx: Ctx, part: AsmPart, pose: Pose): V3 => {
  const g = ctx.geom(part.geom);
  if (!g) return pose.p;
  const c: V3 = scale(add(g.bbox[0], g.bbox[1]), 0.5);
  return tp(pose, c);
};
/** Lage um den Punkt c drehen (dq) und um t verschieben */
export function moveAbout(pose: Pose, c: V3, dq: Q, t: V3 = [0, 0, 0]): Pose {
  return { p: add(add(c, rot(dq, sub(pose.p, c))), t), q: qnorm(qmul(dq, pose.q)) };
}
/** Mitte einer Bewegungseinheit */
export function unitCenter(ctx: Ctx, unit: AsmPart[], poses?: Map<string, Pose>): V3 {
  return scale(unit.reduce<V3>((s, p) => add(s, center(ctx, p, poses?.get(p.id) ?? p.pose)), [0, 0, 0]), 1 / unit.length);
}
/** kleine Bewegung anwenden: verschieben um t, drehen um w (rad) um die Mitte der Einheit */
function applyDelta(ctx: Ctx, unit: AsmPart[], poses: Map<string, Pose>, t: V3, w: V3, out = poses): void {
  const c = unitCenter(ctx, unit, poses), dq = qexp(w);
  for (const p of unit) out.set(p.id, moveAbout(poses.get(p.id)!, c, dq, t));
}

export interface Extra { part: string; grab?: V3; target?: V3; q?: Q; w: number }

function isSatisfied(c: Constraint, r: number[]): boolean {
  if (r.length === 1 && r[0] === 1e3) return false;
  return Math.max(...r.map(Math.abs)) < (c.type === "parallel" ? 2e-5 : c.type === "winkel" ? 2e-4 : 2e-3);
}
/** Größe der Abweichung für die Anzeige */
const errSize = (r: number[]) => Math.hypot(...r);

/**
 * Löst die Abhängigkeiten. Bewegt werden nur nicht fixierte Teile, die an einer aktiven Abhängigkeit hängen
 * (und ein gerade gezogenes Teil). Rückgabe: neue Lagen, ob alles erfüllt ist und der Rest je Abhängigkeit.
 */
export function solve(ctx: Ctx, cons: Constraint[], opts: { start?: Map<string, Pose>; extra?: Extra; maxIter?: number } = {}): SolveResult {
  const poses = new Map<string, Pose>(ctx.parts.map((p) => [p.id, opts.start?.get(p.id) ?? p.pose]));
  const active = cons.filter((c) => !c.suppressed);
  const free = unitsOf(ctx).filter((u) => !u.some((p) => p.fixed) && u.some((p) => active.some((c) => c.a.part === p.id || c.b.part === p.id) || opts.extra?.part === p.id));
  const n = free.length * 6;
  const resAll = (P: Map<string, Pose>): number[] => {
    const out: number[] = [];
    for (const c of active) out.push(...residual(c, worldGeo(ctx, c.a, P.get(c.a.part)), worldGeo(ctx, c.b, P.get(c.b.part))));
    const ex = opts.extra;
    if (ex) {
      const pose = P.get(ex.part)!;
      if (ex.grab && ex.target) out.push(...scale(sub(tp(pose, ex.grab), ex.target), ex.w));
      if (ex.q) out.push(...scale(qlog(qmul(pose.q, qconj(ex.q))), ex.w * 50));
    }
    return out;
  };
  const errMap = (P: Map<string, Pose>) => {
    const m = new Map<string, number>();
    for (const c of active) {
      const r = residual(c, worldGeo(ctx, c.a, P.get(c.a.part)), worldGeo(ctx, c.b, P.get(c.b.part)));
      m.set(c.id, isSatisfied(c, r) ? 0 : errSize(r));
    }
    return m;
  };
  let it = 0;
  if (n > 0) {
    let r = resAll(poses);
    let cost = r.reduce((s, x) => s + x * x, 0);
    let lambda = 1e-3;
    const maxIter = opts.maxIter ?? 200;
    const eps = 1e-6;
    for (; it < maxIter && cost > 1e-16; it++) {
      // numerische Jacobi-Matrix
      const m = r.length;
      const J: Float64Array[] = Array.from({ length: n }, () => new Float64Array(m));
      free.forEach((unit, k) => {
        const base = unit.map((p) => poses.get(p.id)!);
        const back = () => unit.forEach((p, i) => poses.set(p.id, base[i]));
        for (let j = 0; j < 6; j++) {
          const t: V3 = [0, 0, 0], w: V3 = [0, 0, 0];
          if (j < 3) t[j] = eps; else w[j - 3] = eps;
          applyDelta(ctx, unit, poses, t, w);
          const r2 = resAll(poses);
          back();
          const col = J[k * 6 + j];
          for (let i = 0; i < m; i++) col[i] = (r2[i] - r[i]) / eps;
        }
      });
      // Normalgleichungen
      const A = Array.from({ length: n }, () => new Float64Array(n));
      const g = new Float64Array(n);
      for (let a = 0; a < n; a++) {
        for (let b = a; b < n; b++) { let s = 0; const ca = J[a], cb = J[b]; for (let i = 0; i < m; i++) s += ca[i] * cb[i]; A[a][b] = A[b][a] = s; }
        let s = 0; for (let i = 0; i < m; i++) s += J[a][i] * r[i]; g[a] = -s;
      }
      let improved = false;
      for (let tries = 0; tries < 12 && !improved; tries++) {
        const M = A.map((row, a) => { const x = Float64Array.from(row); x[a] += lambda * (row[a] + 1e-9); return x; });
        const d = solveLinear(M, Float64Array.from(g));
        if (!d) { lambda *= 10; continue; }
        const trial = new Map(poses);
        free.forEach((unit, k) => {
          // Schrittweite begrenzen (große Sprünge machen das Verfahren instabil)
          let t: V3 = [d[k * 6], d[k * 6 + 1], d[k * 6 + 2]], w: V3 = [d[k * 6 + 3], d[k * 6 + 4], d[k * 6 + 5]];
          if (len(w) > 0.5) w = scale(w, 0.5 / len(w));
          if (len(t) > 1e4) t = scale(t, 1e4 / len(t));
          applyDelta(ctx, unit, poses, t, w, trial);
        });
        const r2 = resAll(trial);
        const c2 = r2.reduce((s, x) => s + x * x, 0);
        if (c2 < cost) { for (const [k, v] of trial) poses.set(k, v); r = r2; const gain = cost - c2; cost = c2; lambda = Math.max(1e-9, lambda / 3); improved = true; if (gain < 1e-22) it = maxIter; }
        else lambda *= 4;
      }
      if (!improved) break;
    }
  }
  const err = errMap(poses);
  const ok = [...err.values()].every((e) => e === 0);
  return { poses, ok, err, iterations: it };
}

/** Gauß-Elimination mit Spaltenpivot; null bei singulärer Matrix */
export function solveLinear(A: Float64Array[], b: Float64Array): Float64Array | null {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-14) return null;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
  return x;
}

/**
 * Teil vor dem Lösen direkt an die richtige Stelle setzen (nur wenn es noch an keiner anderen Abhängigkeit hängt).
 * Das sieht für den Nutzer nachvollziehbar aus („springt an die Bohrung“) und vermeidet Sattelpunkte,
 * z. B. wenn zwei Flächen anfangs in dieselbe statt gegeneinander schauen.
 */
export function snapPose(ctx: Ctx, c: Constraint, movingPart: string): Pose | null {
  const part = ctx.parts.find((p) => p.id === movingPart);
  if (!part) return null;
  const other = c.a.part === movingPart ? c.b : c.a;
  const refM = c.a.part === movingPart ? c.a : c.b;
  const G0 = worldGeo(ctx, other), M = worldGeo(ctx, refM);
  const v = c.value ?? 0;
  let pose = part.pose;
  const rotateAbout = (q: Q, pivot: V3): Pose => ({ p: add(pivot, rot(q, sub(pose.p, pivot))), q: qnorm(qmul(q, pose.q)) });
  if ((c.type === "anlage" || c.type === "buendig" || c.type === "parallel") && G0.t === "plane" && M.t === "plane") {
    const target = c.type === "anlage" ? scale(G0.n, -1) : G0.n;
    pose = rotateAbout(qbetween(M.n, target), M.p);
    if (c.type !== "parallel") {
      const P2 = new Map([[movingPart, pose]]);
      const A = worldGeo(ctx, c.a, P2.get(c.a.part)) as Extract<Geo, { t: "plane" }>, B = worldGeo(ctx, c.b, P2.get(c.b.part)) as Extract<Geo, { t: "plane" }>;
      const d = dot(sub(B.p, A.p), A.n);
      pose = { ...pose, p: add(pose.p, scale(A.n, c.b.part === movingPart ? v - d : d - v)) };
    }
    return pose;
  }
  if ((c.type === "konzentrisch" || c.type === "mittelpunkt") && G0.t === "axis" && M.t === "axis") {
    const start = pose;
    const place = (sign: number): Pose => {
      pose = start;
      pose = rotateAbout(qbetween(M.d, scale(G0.d, sign)), M.p);
      const M2 = worldGeo(ctx, refM, pose) as Extract<Geo, { t: "axis" }>;
      const goal = c.type === "mittelpunkt" ? G0.p : add(G0.p, scale(G0.d, dot(sub(M2.p, G0.p), G0.d)));
      return { ...pose, p: add(pose.p, sub(goal, M2.p)) };
    };
    // Bohrung auf Bohrung (beide innen bzw. Kreiskanten): die Teile sollen außen aneinander liegen, nicht ineinander
    const stacking = (G0.internal || G0.circle) && (M.internal || M.circle) && c.value === undefined;
    const otherPart = ctx.parts.find((p) => p.id === other.part);
    const near = dot(M.d, G0.d) >= 0 ? 1 : -1;
    if (!stacking || !otherPart) return place(near);
    const span = (pp: AsmPart, P: Pose): [number, number] => {
      const g = ctx.geom(pp.geom); if (!g) return [0, 0];
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 8; i++) { const q = tp(P, [g.bbox[i & 1][0], g.bbox[(i >> 1) & 1][1], g.bbox[(i >> 2) & 1][2]]); const t = dot(sub(q, G0.p), G0.d); lo = Math.min(lo, t); hi = Math.max(hi, t); }
      return [lo, hi];
    };
    const [o0, o1] = span(otherPart, otherPart.pose);
    const overlap = (P: Pose) => { const [m0, m1] = span(part, P); return Math.max(0, Math.min(m1, o1) - Math.max(m0, o0)); };
    if (c.type === "mittelpunkt") {
      // Ausrichtung wählen, bei der die Teile am wenigsten ineinander stecken
      const a1 = place(near), a2 = place(-near);
      return overlap(a2) < overlap(a1) - 1e-6 ? a2 : a1;
    }
    // Konzentrisch: entlang der Achse auf die Seite schieben, auf der das Teil vorher war
    const P1 = place(near);
    const ov = overlap(P1);
    if (ov <= 1e-6) return P1;
    const [m0, m1] = span(part, P1);
    const before = span(part, start), side = (before[0] + before[1]) / 2 >= (o0 + o1) / 2 ? 1 : -1;
    const shift = side > 0 ? o1 - m0 : o0 - m1;
    return { ...P1, p: add(P1.p, scale(G0.d, shift)) };
  }
  if (c.type === "winkel") {
    const d0 = dirOf(G0), dm = dirOf(M);
    if (!d0 || !dm) return null;
    const al = ((c.angle ?? 0) * Math.PI) / 180;
    let target: V3;
    if (c.axis) {
      const k: V3 = c.axis === "x" ? [1, 0, 0] : c.axis === "y" ? [0, 1, 0] : [0, 0, 1];
      // Richtung des anderen Elements um die Achse k drehen
      const sgn = c.b.part === movingPart ? 1 : -1;
      target = rot(qexp(scale(k, al * sgn)), d0);
    } else {
      let u = sub(dm, scale(d0, dot(dm, d0)));
      if (len(u) < 1e-6) u = Math.abs(d0[0]) < 0.9 ? cross(d0, [1, 0, 0]) : cross(d0, [0, 1, 0]);
      u = norm(u);
      target = add(scale(d0, Math.cos(al)), scale(u, Math.sin(al)));
    }
    if (M.t !== "plane" && dot(dm, target) < 0) target = scale(target, -1);
    const pivot = M.t === "plane" ? M.p : M.t === "line" ? M.m : (M as Extract<Geo, { t: "axis" }>).p;
    return rotateAbout(qbetween(dm, target), pivot);
  }
  if (c.type === "kante" && G0.t === "line" && M.t === "line") {
    const target = dot(M.d, G0.d) < 0 ? scale(G0.d, -1) : G0.d;
    pose = rotateAbout(qbetween(M.d, target), M.m);
    const M2 = worldGeo(ctx, refM, pose) as Extract<Geo, { t: "line" }>;
    return { ...pose, p: add(pose.p, sub(G0.m, M2.m)) };
  }
  if (c.type === "kanteflaeche") {
    if (M.t === "line" && G0.t === "plane") {
      const inPlane = sub(M.d, scale(G0.n, dot(M.d, G0.n)));
      if (len(inPlane) > 1e-6) pose = rotateAbout(qbetween(M.d, norm(inPlane)), M.m);
      const M2 = worldGeo(ctx, refM, pose) as Extract<Geo, { t: "line" }>;
      return { ...pose, p: add(pose.p, scale(G0.n, -dot(sub(M2.m, G0.p), G0.n))) };
    }
    if (M.t === "plane" && G0.t === "line") {
      const inPlane = sub(G0.d, scale(M.n, dot(G0.d, M.n)));
      if (len(inPlane) > 1e-6) pose = rotateAbout(qbetween(norm(inPlane), G0.d), M.p);
      const M2 = worldGeo(ctx, refM, pose) as Extract<Geo, { t: "plane" }>;
      return { ...pose, p: add(pose.p, scale(M2.n, dot(sub(G0.m, M2.p), M2.n))) };
    }
  }
  return null;
}

/** Welches Teil bewegt sich beim Anlegen einer Abhängigkeit? Das nicht fixierte, bevorzugt das zuletzt gewählte (b). */
export function movingPartFor(ctx: Ctx, c: Constraint): string | null {
  const pa = ctx.parts.find((p) => p.id === c.a.part), pb = ctx.parts.find((p) => p.id === c.b.part);
  if (pb && !pb.fixed) return pb.id;
  if (pa && !pa.fixed) return pa.id;
  return null;
}

export interface Problem { id: string; role: "culprit" | "involved"; message: string; detail: string }

/** Verständlicher Grund, warum eine Abhängigkeit nicht erfüllt werden kann. */
export function explain(ctx: Ctx, c: Constraint, all: Constraint[], poses: Map<string, Pose>): { message: string; detail: string } {
  const ga = worldGeo(ctx, c.a, poses.get(c.a.part)), gb = worldGeo(ctx, c.b, poses.get(c.b.part));
  const nameA = ctx.parts.find((p) => p.id === c.a.part)?.name ?? "?", nameB = ctx.parts.find((p) => p.id === c.b.part)?.name ?? "?";
  const head = `„${CTYPE[c.type].name}“ zwischen ${refLabel(ctx, c.a)} und ${refLabel(ctx, c.b)} kann nicht erfüllt werden.`;
  const others = all.filter((o) => o.id !== c.id && !o.suppressed && (o.a.part === c.b.part || o.b.part === c.b.part || o.a.part === c.a.part || o.b.part === c.a.part));
  // Sonderfall: zwei Bohrungspaare zwischen denselben Teilen mit unterschiedlichem Abstand
  if ((c.type === "konzentrisch" || c.type === "mittelpunkt") && ga.t === "axis" && gb.t === "axis") {
    const twin = others.find((o) => (o.type === "konzentrisch" || o.type === "mittelpunkt") && new Set([o.a.part, o.b.part, c.a.part, c.b.part]).size === 2);
    if (twin) {
      const sameOrder = twin.a.part === c.a.part;
      const ta = worldGeo(ctx, sameOrder ? twin.a : twin.b, poses.get(c.a.part)), tb = worldGeo(ctx, sameOrder ? twin.b : twin.a, poses.get(c.b.part));
      if (ta.t === "axis" && tb.t === "axis") {
        const dA = axisDistance(ga, ta), dB = axisDistance(gb, tb);
        if (Math.abs(dA - dB) > 1e-3) return { message: `${head} Die Bohrungen haben unterschiedliche Abstände: an „${nameA}“ ${fmt(dA, 2)} mm, an „${nameB}“ ${fmt(dB, 2)} mm.`, detail: `Beide Bohrungspaare können nicht gleichzeitig fluchten. Prüfe die Lochabstände in den Teilen – oder nimm bei der zweiten Bohrung keine feste Abhängigkeit.` };
      }
    }
    const ang = Math.acos(Math.min(1, Math.abs(dot(ga.d, gb.d)))) * 180 / Math.PI;
    const off = len(cross(sub(gb.p, ga.p), ga.d));
    if (ang > 0.05) return { message: `${head} Die Achsen stehen ${fmt(ang, 1)}° schief zueinander.`, detail: otherList(ctx, others) };
    return { message: `${head} Die Achsen liegen ${fmt(off, 2)} mm auseinander.`, detail: otherList(ctx, others) };
  }
  if ((c.type === "anlage" || c.type === "buendig" || c.type === "parallel") && ga.t === "plane" && gb.t === "plane") {
    const want = c.type === "anlage" ? -1 : 1;
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(ga.n, gb.n) * want))) * 180 / Math.PI;
    if (ang > 0.05) return { message: `${head} Die Flächen stehen ${fmt(ang, 1)}° verdreht${c.type === "anlage" ? " (sie müssten genau gegeneinander schauen)" : ""}.`, detail: otherList(ctx, others) };
    const gap = dot(sub(gb.p, ga.p), ga.n) - (c.value ?? 0);
    return { message: `${head} Es bleibt ein Abstand von ${fmt(Math.abs(gap), 2)} mm${c.value ? ` (gewünscht ${fmt(c.value, 2)} mm)` : ""}.`, detail: otherList(ctx, others) };
  }
  if (c.type === "kante" && ga.t === "line" && gb.t === "line") {
    const ang = Math.acos(Math.min(1, Math.abs(dot(ga.d, gb.d)))) * 180 / Math.PI;
    return { message: `${head} ${ang > 0.05 ? `Die Kanten stehen ${fmt(ang, 1)}° schief.` : `Die Kantenmitten liegen ${fmt(dist(ga.m, gb.m), 2)} mm auseinander.`}`, detail: otherList(ctx, others) };
  }
  if (c.type === "winkel") {
    const now = angleBetween(ga, gb);
    if (now !== null) return { message: `${head} Gewünscht ${fmt(c.angle ?? 0, 1)}°${c.axis ? ` um die ${c.axis.toUpperCase()}-Achse` : ""}, möglich sind gerade ${fmt(now, 1)}°.`, detail: otherList(ctx, others) || (c.axis ? `Mit Drehachse ${c.axis.toUpperCase()} müssen beide Richtungen gleich weit von dieser Achse abstehen. Probiere eine andere Achse oder „beliebig“.` : "") };
  }
  return { message: head, detail: otherList(ctx, others) };
}
function otherList(ctx: Ctx, others: Constraint[]): string {
  if (!others.length) return "";
  return `Grund: Die Teile sind durch ${others.length === 1 ? "diese Abhängigkeit" : "diese Abhängigkeiten"} schon festgelegt: ${others.map((o) => `„${CTYPE[o.type].short}“ (${refLabel(ctx, o.a)} ↔ ${refLabel(ctx, o.b)})`).join(", ")}.`;
}
/** Abstand zweier (paralleler) Achsen im selben Teil */
function axisDistance(a: Extract<Geo, { t: "axis" }>, b: Extract<Geo, { t: "axis" }>): number {
  return len(cross(sub(b.p, a.p), a.d));
}

/**
 * Widersprüche finden: Ist nicht alles erfüllt, wird nacheinander (neueste zuerst) je eine Abhängigkeit
 * weggelassen. Geht es ohne sie, ist sie der Auslöser (rot), die anderen beteiligten werden orange markiert.
 * Rückgabe: Lösung ohne die Auslöser (das Modell bleibt gültig) und die Probleme.
 */
export function solveWithDiagnosis(ctx: Ctx, cons: Constraint[], start?: Map<string, Pose>): { result: SolveResult; problems: Problem[]; failed: Set<string> } {
  const first = solve(ctx, cons, { start });
  if (first.ok) return { result: first, problems: [], failed: new Set() };
  const failed = new Set<string>();
  let work = cons.filter((c) => !c.suppressed);
  let result = first;
  for (let round = 0; round < 4 && !result.ok; round++) {
    let found = false;
    for (let i = work.length - 1; i >= 0; i--) {
      const without = work.filter((_, k) => k !== i);
      const r = solve(ctx, without, { start });
      if (r.ok) { failed.add(work[i].id); work = without; result = r; found = true; break; }
    }
    if (!found) break;
  }
  if (!result.ok) for (const [id, e] of result.err) if (e > 0) failed.add(id);
  const problems: Problem[] = [];
  for (const id of failed) {
    const c = cons.find((x) => x.id === id)!;
    const ex = explain(ctx, c, cons, result.poses);
    problems.push({ id, role: "culprit", ...ex });
    for (const o of cons) if (!failed.has(o.id) && !o.suppressed && (o.a.part === c.b.part || o.b.part === c.b.part || o.a.part === c.a.part || o.b.part === c.a.part) && !problems.some((p) => p.id === o.id)) problems.push({ id: o.id, role: "involved", message: `Beteiligt an: ${CTYPE[c.type].short}`, detail: "" });
  }
  return { result, problems, failed };
}

/** rot = Richtungen, in die sich das Teil noch drehen kann; axis = Drehachse in Weltlage, wenn es genau eine ist */
export interface Freedom { dof: number; move: number; turn: number; rot: number; axis?: { p: V3; d: V3 } }
/** Freiheitsgrade je Teil (0 = voll bestimmt). Aus dem Nullraum der Jacobi-Matrix. */
export function freedoms(ctx: Ctx, cons: Constraint[]): Map<string, Freedom> {
  const active = cons.filter((c) => !c.suppressed);
  const out = new Map<string, Freedom>();
  const units = unitsOf(ctx), free = units.filter((u) => !u.some((p) => p.fixed));
  for (const u of units) for (const p of u) out.set(p.id, free.includes(u) ? { dof: 6, move: 3, turn: 3, rot: 3 } : { dof: 0, move: 0, turn: 0, rot: 0 });
  const n = free.length * 6;
  if (!n || !active.length) return out;
  const poses = new Map(ctx.parts.map((p) => [p.id, p.pose]));
  const resAll = (P: Map<string, Pose>) => active.flatMap((c) => residual(c, worldGeo(ctx, c.a, P.get(c.a.part)), worldGeo(ctx, c.b, P.get(c.b.part))));
  // zentrale Differenzen: genauer als einseitige, damit doppelt festgelegte Richtungen sauber als abhängig erkannt werden
  const m = resAll(poses).length, eps = 1e-5;
  const J: Float64Array[] = Array.from({ length: n }, () => new Float64Array(m));
  free.forEach((unit, k) => {
    const base = unit.map((p) => poses.get(p.id)!);
    const back = () => unit.forEach((p, i) => poses.set(p.id, base[i]));
    for (let j = 0; j < 6; j++) {
      const t: V3 = [0, 0, 0], w: V3 = [0, 0, 0];
      if (j < 3) t[j] = eps; else w[j - 3] = eps;
      applyDelta(ctx, unit, poses, t, w);
      const rp = resAll(poses);
      back();
      applyDelta(ctx, unit, poses, scale(t, -1), scale(w, -1));
      const rm = resAll(poses);
      back();
      for (let i = 0; i < m; i++) J[k * 6 + j][i] = (rp[i] - rm[i]) / (2 * eps);
    }
  });
  // Nullraum über die Stufenform der Jacobi-Matrix; Zeilen vorher auf Länge 1 bringen (ändert den Nullraum nicht,
  // macht aber Millimeter- und Richtungs-Zeilen vergleichbar – wichtig bei vielen Teilen)
  const rows: number[][] = [];
  for (let i = 0; i < m; i++) {
    const row = Array.from({ length: n }, (_, k) => J[k][i]);
    const l = Math.hypot(...row);
    if (l > 1e-9) rows.push(row.map((x) => x / l));
  }
  const basis = nullspace(rows, n);
  free.forEach((unit, k) => {
    const sub6 = (from: number, to: number) => basis.map((v) => v.slice(k * 6 + from, k * 6 + to));
    const dof = rank(sub6(0, 6), 1e-6), move = rank(sub6(0, 3), 1e-6), turns = sub6(3, 6), rotN = rank(turns, 1e-6);
    let axis: Freedom["axis"];
    if (rotN === 1) {
      // Drehachse: Punkt, dessen Geschwindigkeit nur noch entlang der Achse zeigt (Scharnier); in der Ebene frei → Teilmitte
      const v = basis.map((x) => x.slice(k * 6, k * 6 + 6)).sort((a, b2) => len(b2.slice(3) as V3) - len(a.slice(3) as V3))[0];
      const w = v.slice(3) as V3, c = unitCenter(ctx, unit);
      const p = dof <= 2 ? add(c, scale(cross(w, v.slice(0, 3) as V3), 1 / dot(w, w))) : c;
      let d = norm(w);
      const main = d.reduce((m2, x, i2) => (Math.abs(x) > Math.abs(d[m2]) + 1e-6 ? i2 : m2), 0);
      if (d[main] < 0) d = scale(d, -1);
      axis = { p, d };
    }
    for (const part of unit) out.set(part.id, { dof, move, turn: Math.max(0, dof - move), rot: rotN, axis });
  });
  return out;
}
/** Basis des Nullraums (Stufenform mit Spaltenpivot) */
export function nullspace(rowsIn: number[][], n: number, tol = 1e-5): number[][] {
  const R = rowsIn.map((r) => [...r]);
  const pivCols: number[] = [];
  let r = 0;
  for (let c = 0; c < n && r < R.length; c++) {
    let p = r;
    for (let i = r + 1; i < R.length; i++) if (Math.abs(R[i][c]) > Math.abs(R[p][c])) p = i;
    if (Math.abs(R[p][c]) < tol) continue;
    [R[r], R[p]] = [R[p], R[r]];
    const d = R[r][c];
    for (let k = c; k < n; k++) R[r][k] /= d;
    for (let i = 0; i < R.length; i++) if (i !== r && R[i][c] !== 0) { const f = R[i][c]; for (let k = c; k < n; k++) R[i][k] -= f * R[r][k]; }
    pivCols.push(c); r++;
  }
  const piv = new Set(pivCols);
  const basis: number[][] = [];
  for (let f = 0; f < n; f++) {
    if (piv.has(f)) continue;
    const v = new Array(n).fill(0); v[f] = 1;
    pivCols.forEach((c, i) => { v[c] = -R[i][f]; });
    basis.push(v);
  }
  return basis;
}
/** Rang einer Liste von Vektoren (Zeilen) */
export function rank(rowsIn: number[][], tol = 1e-6): number {
  const rows = rowsIn.map((r) => [...r]);
  if (!rows.length) return 0;
  let rk = 0; const cols = rows[0].length;
  for (let c = 0; c < cols && rk < rows.length; c++) {
    let p = rk;
    for (let r = rk + 1; r < rows.length; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[p][c])) p = r;
    if (Math.abs(rows[p][c]) < tol) continue;
    [rows[rk], rows[p]] = [rows[p], rows[rk]];
    for (let r = 0; r < rows.length; r++) if (r !== rk) { const f = rows[r][c] / rows[rk][c]; for (let k = c; k < cols; k++) rows[r][k] -= f * rows[rk][k]; }
    rk++;
  }
  return rk;
}
