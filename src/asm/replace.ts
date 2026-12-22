/**
 * Bauteil ersetzen: zu jeder Fläche/Kante, an der eine Abhängigkeit hängt, wird am neuen Bauteil das passende
 * Gegenstück gesucht (gleiche Art, gleiche Richtung, möglichst gleiche Stelle). Findet sich keins, wird das offen
 * gemeldet – es wird nichts geraten.
 */
import { add, dist, dot, len, scale, sub, tdir, type Pose, type V3 } from "./vec";
import type { EdgeTopo, FaceTopo, PartGeom } from "./topo";
import type { AsmPart, Constraint, Ref } from "./model";

type Topo = FaceTopo | EdgeTopo;
const along = (a: V3, b: V3) => Math.abs(dot(a, b)) > 0.9995;
/** wie weit liegt b von a weg (mm)? null = andere Art oder Richtung, passt nie */
function cost(kind: Ref["kind"], a: Topo, b: Topo, shift: V3): number | null {
  if (a.kind !== b.kind || a.kind === "other") return null;
  if (kind === "face") {
    const x = a as FaceTopo, y = b as FaceTopo, p = add(y.p, shift), w = sub(p, x.p);
    if (x.kind === "plane") {
      if (dot(x.n!, y.n!) < 0.9995) return null;
      const h = Math.abs(dot(w, x.n!));
      return h + 0.25 * len(sub(w, scale(x.n!, dot(w, x.n!))));
    }
    if (!!x.internal !== !!y.internal || !along(x.axis!, y.axis!)) return null;
    const t = dot(w, x.axis!);
    return len(sub(w, scale(x.axis!, t))) + 0.25 * Math.abs(t) + Math.abs(x.r! - y.r!);
  }
  const x = a as EdgeTopo, y = b as EdgeTopo;
  if (x.kind === "circle") return along(x.axis!, y.axis!) ? dist(x.c!, add(y.c!, shift)) + Math.abs(x.r! - y.r!) : null;
  const dx = sub(x.b!, x.a!), dy = sub(y.b!, y.a!);
  if (!along(scale(dx, 1 / (len(dx) || 1)), scale(dy, 1 / (len(dy) || 1)))) return null;
  return dist(scale(add(x.a!, x.b!), 0.5), add(scale(add(y.a!, y.b!), 0.5), shift));
}
const mid = (g: PartGeom): V3 => scale(add(g.bbox[0], g.bbox[1]), 0.5);
const diag = (g: PartGeom) => dist(g.bbox[0], g.bbox[1]);

export interface RefMatch { from: number; kind: Ref["kind"]; to: number | null; off: number }
export interface ReplacePlan {
  /** Verschiebung des neuen Bauteils in seinen eigenen Koordinaten, damit es am alten Platz sitzt */
  shift: V3;
  matches: RefMatch[];
}
/** Gegenstücke für die benutzten Flächen/Kanten suchen (jedes höchstens einmal vergeben) */
export function planReplace(from: PartGeom, to: PartGeom, refs: Ref[]): ReplacePlan {
  const uniq = [...new Map(refs.map((r) => [`${r.kind}${r.id}`, r])).values()];
  // Weiter weg als das ist es sicher ein anderes Element
  const limit = Math.max(3, 0.35 * Math.max(diag(from), diag(to)));
  const tryShift = (shift: V3): ReplacePlan & { score: number } => {
    const cand: { i: number; to: number; c: number }[] = [];
    uniq.forEach((r, i) => {
      const src = r.kind === "face" ? from.faces[r.id] : from.edges[r.id];
      if (!src) return;
      for (const t of (r.kind === "face" ? to.faces : to.edges) as Topo[]) { const c = cost(r.kind, src, t, shift); if (c !== null && c <= limit) cand.push({ i, to: t.id, c }); }
    });
    cand.sort((a, b) => a.c - b.c);
    const got = new Map<number, { to: number; c: number }>(), used = new Set<string>();
    for (const x of cand) { const k = `${uniq[x.i].kind}${x.to}`; if (got.has(x.i) || used.has(k)) continue; got.set(x.i, x); used.add(k); }
    const matches = uniq.map((r, i): RefMatch => ({ from: r.id, kind: r.kind, to: got.get(i)?.to ?? null, off: got.get(i)?.c ?? Infinity }));
    return { shift, matches, score: matches.reduce((s, m) => s + (m.to === null ? limit * 3 : m.off), 0) + len(sub(add(mid(to), shift), mid(from))) * 0.01 };
  };
  // gleicher Nullpunkt (neue Fassung desselben Teils) oder Mitte auf Mitte (anders gezeichnetes Teil)
  const a = tryShift([0, 0, 0]), b = tryShift(sub(mid(from), mid(to)));
  const best = b.score < a.score - 1e-6 ? b : a;
  return { shift: best.shift, matches: best.matches };
}
/** Lage des neuen Bauteils am alten Platz */
export const replacedPose = (pose: Pose, shift: V3): Pose => ({ q: pose.q, p: add(pose.p, tdir(pose, shift)) });
export const refsOf = (cons: Constraint[], part: string): Ref[] => cons.flatMap((c) => [c.a, c.b]).filter((r) => r.part === part);
/** Abhängigkeiten eines Teils auf das neue Bauteil umschreiben; Rückgabe: was bleibt und was verloren geht */
export function remap(cons: Constraint[], part: AsmPart, plan: ReplacePlan): { keep: Constraint[]; lost: Constraint[] } {
  const to = (r: Ref): Ref | null => {
    if (r.part !== part.id) return r;
    const m = plan.matches.find((x) => x.kind === r.kind && x.from === r.id);
    return m && m.to !== null ? { ...r, id: m.to } : null;
  };
  const keep: Constraint[] = [], lost: Constraint[] = [];
  for (const c of cons) {
    if (c.a.part !== part.id && c.b.part !== part.id) { keep.push(c); continue; }
    const a = to(c.a), b = to(c.b);
    if (a && b) keep.push({ ...c, a, b }); else lost.push(c);
  }
  return { keep, lost };
}
