/**
 * Explosionsansicht aus gespeicherten Schritten: Jeder Schritt zieht einige Teile um eine Strecke heraus.
 * Rückwärts gelesen ergeben die Schritte die Montage-Reihenfolge.
 */
import { isHidden, sortedSteps, uid, type AsmDoc, type AsmPart, type ExplodeStep } from "./model";
import { KIND_INFO } from "./normteile";
import { unitsOf, worldGeo, type Ctx } from "./solver";
import { add, dot, norm, scale, sub, tdir, tp, type V3 } from "./vec";

/** Verschiebung je Teil bei Fortschritt t (0 = zusammengebaut, 1 = alle Schritte ausgeführt) */
export function stepOffsets(steps: ExplodeStep[], t: number): Map<string, V3> {
  const out = new Map<string, V3>();
  steps.forEach((s, i) => {
    const k = Math.max(0, Math.min(1, t * steps.length - i));
    if (k > 0) for (const p of s.parts) out.set(p, add(out.get(p) ?? [0, 0, 0], scale(norm(s.dir), s.dist * k)));
  });
  return out;
}
/** Weg jedes Teils als Linienzug (Verschiebungen ab der eingebauten Lage) */
export function stepPaths(steps: ExplodeStep[], t: number): Map<string, V3[]> {
  const out = new Map<string, V3[]>();
  for (let i = 0; i < steps.length; i++) {
    const from = stepOffsets(steps, Math.min(t, i / steps.length)), to = stepOffsets(steps, Math.min(t, (i + 1) / steps.length));
    for (const p of steps[i].parts) {
      const b = to.get(p);
      if (!b) continue;
      const l = out.get(p) ?? [from.get(p) ?? [0, 0, 0] as V3];
      l.push(b); out.set(p, l);
    }
  }
  return out;
}
function extent(ctx: Ctx, p: AsmPart, d: V3): [number, number] {
  const g = ctx.geom(p.geom);
  let lo = Infinity, hi = -Infinity;
  if (g) for (let i = 0; i < 8; i++) { const t = dot(tp(p.pose, [g.bbox[i & 1][0], g.bbox[(i >> 1) & 1][1], g.bbox[(i >> 2) & 1][2]]), d); lo = Math.min(lo, t); hi = Math.max(hi, t); }
  return [lo, hi];
}
const AX: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const DIR_NAME = ["nach rechts", "nach links", "nach hinten", "nach vorne", "nach oben", "nach unten"];
export const dirName = (d: V3): string => { const i = AX.findIndex((a) => dot(a, norm(d)) > 0.999); return i < 0 ? "schräg" : DIR_NAME[i]; };
const r1 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Vorschlag: erst Muttern, Schrauben und Scheiben entlang ihrer Achse, danach die Teile einzeln weg vom festen Teil */
export function autoSteps(doc: AsmDoc, ctx: Ctx): ExplodeStep[] {
  const steps: ExplodeStep[] = [];
  const vis = doc.parts.filter((p) => !isHidden(doc, p)), std = vis.filter((p) => p.std), own = vis.filter((p) => !p.std);
  const all: V3[] = own.length ? own.flatMap((p) => { const g = ctx.geom(p.geom); return g ? [tp(p.pose, g.bbox[0]), tp(p.pose, g.bbox[1])] : []; }) : [];
  const size = all.length ? Math.max(...[0, 1, 2].map((k) => Math.max(...all.map((v) => v[k])) - Math.min(...all.map((v) => v[k])))) : 100;
  const gap = Math.max(8, size * 0.1);
  const mk = (name: string, parts: AsmPart[], dir: V3, dist: number) => { if (parts.length) steps.push({ id: uid("s"), name, ord: steps.length, parts: parts.map((p) => p.id), dir: dir.map(r1) as V3, dist: Math.round(dist) }); };
  // Normteile nach Auszugsrichtung bündeln (lokale z-Achse zeigt vom Bauteil weg)
  const outDir = (p: AsmPart) => tdir(p.pose, [0, 0, 1]);
  const bundles: { d: V3; parts: AsmPart[] }[] = [];
  for (const p of std) { const d = outDir(p), b = bundles.find((x) => dot(x.d, d) > 0.999); if (b) b.parts.push(p); else bundles.push({ d, parts: [p] }); }
  // Reihenfolge wie beim Zerlegen: Muttern, ihre Scheiben, Schrauben, Scheiben unterm Kopf (rückwärts = Montage)
  const of = (b: { parts: AsmPart[] }, t: string) => b.parts.filter((p) => KIND_INFO[p.std!.kind].type === t);
  const coaxial = (a: AsmPart, b: AsmPart, d: V3) => { const w = sub(a.pose.p, b.pose.p), k = dot(w, d), q = sub(w, scale(d, k)); return Math.hypot(...q) < 0.05 ? Math.abs(k) : Infinity; };
  const underNut = (w: AsmPart, b: { d: V3; parts: AsmPart[] }) => { const near = (t: string) => Math.min(Infinity, ...of(b, t).map((p) => coaxial(p, w, b.d))); return near("nut") < near("screw"); };
  // weiter außen sitzende Teile weiter herausziehen, damit nichts übereinander liegt
  for (const b of bundles) mk(`Muttern ${dirName(b.d)}`, of(b, "nut"), b.d, 3 * gap);
  for (const b of bundles) mk(`Scheiben ${dirName(b.d)}`, of(b, "washer").filter((w) => underNut(w, b)), b.d, 1.5 * gap);
  const lenOf = (b: { parts: AsmPart[] }) => Math.max(0, ...of(b, "screw").map((p) => p.std!.length ?? 0));
  for (const b of bundles) mk(`Schrauben ${dirName(b.d)}`, of(b, "screw"), b.d, lenOf(b) + 2.2 * gap);
  for (const b of bundles) mk(`Scheiben ${dirName(b.d)}`, of(b, "washer").filter((w) => !underNut(w, b)), b.d, lenOf(b) * 0.35 + gap);
  const units = unitsOf({ ...ctx, parts: own }).filter((u) => !u.some((p) => p.fixed));
  const fixed = own.filter((p) => !units.some((u) => u.includes(p)));
  const mid = (ps: AsmPart[]): V3 => scale(ps.reduce<V3>((s, p) => { const g = ctx.geom(p.geom); return g ? add(s, tp(p.pose, scale(add(g.bbox[0], g.bbox[1]), 0.5))) : s; }, [0, 0, 0]), 1 / Math.max(1, ps.length));
  // Teile, an denen andere hängen, zuletzt lösen
  const links = (u: AsmPart[]) => doc.constraints.filter((c) => !c.suppressed && u.some((p) => p.id === c.a.part || p.id === c.b.part)).length;
  units.sort((a, b) => links(a) - links(b));
  const done = new Set<string>();
  for (const u of units) {
    const ids = new Set(u.map((p) => p.id)), rest = own.filter((p) => !ids.has(p.id) && !done.has(p.id));
    // Richtung aus der Fläche, auf der das Teil aufliegt – sonst weg von der Mitte der übrigen Teile
    let dir: V3 | null = null;
    for (const c of doc.constraints) {
      const inA = ids.has(c.a.part), inB = ids.has(c.b.part);
      if (c.suppressed || c.type !== "anlage" || inA === inB || !rest.some((p) => p.id === (inA ? c.b.part : c.a.part))) continue;
      const g = worldGeo(ctx, inA ? c.b : c.a);
      if (g.t === "plane") { dir = g.n; break; }
    }
    if (!dir) { const w = sub(mid(u), mid(rest.length ? rest : fixed)); dir = AX.reduce((m, a) => (dot(a, w) > dot(m, w) ? a : m)); }
    const hi = Math.max(...rest.map((p) => extent(ctx, p, dir!)[1]), -Infinity), lo = Math.min(...u.map((p) => extent(ctx, p, dir!)[0]));
    const need = Number.isFinite(hi) ? Math.max(0, hi - lo) : 0;
    const dist = Math.min(need, size) + 2.5 * gap;
    // Normteile, die auf dieser Seite sitzen, wandern mit
    const onlyHere = (n: AsmPart) => !rest.some((p) => touches(doc, n.id, new Set([p.id])));
    const follow = std.filter((n) => touches(doc, n.id, ids) && (dot(outDir(n), dir!) > 0.5 || onlyHere(n)));
    mk(`${u.length > 1 ? "Unterbaugruppe" : u[0].name} ${dirName(dir)}`, [...u, ...follow], dir, dist);
    for (const p of u) done.add(p.id);
  }
  return steps;
}
/** hängt ein Normteil (auch über Scheibe/Mutter derselben Verschraubung) an einem dieser Teile? */
function touches(doc: AsmDoc, std: string, ids: Set<string>): boolean {
  return doc.constraints.some((c) => (c.a.part === std && ids.has(c.b.part)) || (c.b.part === std && ids.has(c.a.part)));
}

export interface MountStep { no: number; name: string; parts: string[]; before: string[]; offsets: Map<string, V3>; step: ExplodeStep | null }
/** vorgeschlagene Namen beschreiben das Auseinanderziehen („Muttern nach unten“) – beim Montieren heißt es „Muttern einsetzen“ */
const mountName = (n: string): string => n.replace(new RegExp(` (${[...DIR_NAME, "schräg"].join("|")})$`), " einsetzen");
/** Montage-Reihenfolge: erst die Grundteile, dann die Explosionsschritte rückwärts */
export function mountSteps(doc: AsmDoc): MountStep[] {
  const steps = sortedSteps(doc).map((s) => ({ ...s, parts: s.parts.filter((id) => doc.parts.some((p) => p.id === id && !isHidden(doc, p))) })).filter((s) => s.parts.length);
  const moved = new Set(steps.flatMap((s) => s.parts));
  const base = doc.parts.filter((p) => !moved.has(p.id) && !isHidden(doc, p)).map((p) => p.id);
  const out: MountStep[] = base.length ? [{ no: 1, name: "Grundteile bereitlegen", parts: base, before: [], offsets: new Map(), step: null }] : [];
  const have = [...base];
  for (let i = steps.length - 1; i >= 0; i--) {
    // Teil kommt erst dran, wenn es in keinem früheren Explosionsschritt vorkommt (sonst wird es später montiert)
    const now = steps[i].parts.filter((id) => !steps.slice(0, i).some((s) => s.parts.includes(id)));
    if (!now.length) continue;
    const off = scale(norm(steps[i].dir), steps[i].dist);
    out.push({ no: out.length + 1, name: mountName(steps[i].name), parts: now, before: [...have], offsets: new Map(now.map((id) => [id, off])), step: steps[i] });
    have.push(...now);
  }
  return out;
}
