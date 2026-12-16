/**
 * „Schrauben automatisch setzen“: findet Bohrungen verschiedener Teile, die genau fluchten (gleiche Achse),
 * ordnet den Durchmesser einer Norm-Größe zu (Durchgangsloch ISO 273 oder Kernloch für ein Gewinde) und schlägt
 * Schraube, Scheiben und Mutter mit nachvollziehbarer Länge vor. Nichts wird geraten: Passt eine Bohrung zu
 * keiner Größe oder fehlt eine ebene Auflage, wird das als Grund angezeigt und die Stelle nicht befüllt.
 */
import { add, cross, dot, len, norm, qbetween, scale, sub, tdir, tp, type Pose, type V3 } from "./vec";
import type { Ctx } from "./solver";
import type { FaceTopo, PartGeom } from "./topo";
import { DATA, classifyHole, screwLength, type Size, type StdKind, type StdSpec } from "./normteile";
import type { Ref } from "./model";

export interface WorldHole { part: string; face: number; p: V3; d: V3; r: number; t0: number; t1: number }
export interface Layer { part: string; face: number; s0: number; s1: number; dia: number; cls: ReturnType<typeof classifyHole> }
export interface Joint {
  id: string;
  /** Punkt auf der Achse (Bezug für die Längen s) und Richtung zur Kopfseite */
  o: V3;
  u: V3;
  layers: Layer[];
  size: Size | null;
  tapped: boolean;
  grip: number;
  threadDepth?: number;
  /** Auflage unter dem Kopf / unter der Mutter */
  headFace?: Ref;
  nutFace?: Ref;
  headHole?: Ref;
  nutHole?: Ref;
  top: number;
  bottom: number;
  length: number | null;
  rule: string;
  problem?: string;
  already?: boolean;
}

export function worldHoles(ctx: Ctx): WorldHole[] {
  const out: WorldHole[] = [];
  for (const part of ctx.parts) {
    if (part.std || part.hidden) continue;
    const g = ctx.geom(part.geom);
    if (!g) continue;
    for (const f of g.faces) if (f.kind === "cyl" && f.internal) out.push({ part: part.id, face: f.id, p: tp(part.pose, f.p), d: norm(tdir(part.pose, f.axis!)), r: f.r!, t0: f.t0!, t1: f.t1! });
  }
  return out;
}
const coaxial = (a: { p: V3; d: V3 }, b: { p: V3; d: V3 }, tol = 0.05) => len(cross(a.d, b.d)) < 1e-3 && len(cross(sub(b.p, a.p), a.d)) < tol;

/** Planfläche des Teils, die die Achse am Punkt q mit Normale n schneidet (Auflage am Bohrungsrand) */
function planeAt(g: PartGeom, pose: Pose, q: V3, n: V3): number | null {
  let best: { id: number; area: number } | null = null;
  for (const f of g.faces) {
    if (f.kind !== "plane") continue;
    const fn = tdir(pose, f.n!), fp = tp(pose, f.p);
    if (dot(fn, n) < 1 - 1e-6 || Math.abs(dot(sub(q, fp), fn)) > 0.02) continue;
    if (!best || f.area > best.area) best = { id: f.id, area: f.area };
  }
  return best?.id ?? null;
}

export function findJoints(ctx: Ctx, kind: StdKind = "ISO4762", washers = true): Joint[] {
  const holes = worldHoles(ctx);
  const used = new Set<number>();
  const joints: Joint[] = [];
  holes.forEach((h, i) => {
    if (used.has(i)) return;
    const grp = [i];
    holes.forEach((k, j) => { if (j !== i && !used.has(j) && coaxial(h, k)) grp.push(j); });
    const parts = new Set(grp.map((j) => holes[j].part));
    if (parts.size < 2) return;
    grp.forEach((j) => used.add(j));
    const o = h.p;
    let u = h.d;
    const layers: Layer[] = grp.map((j) => {
      const k = holes[j];
      const sgn = dot(k.d, u) > 0 ? 1 : -1;
      const c = dot(sub(k.p, o), u);
      const a = c + sgn * k.t0, b = c + sgn * k.t1;
      return { part: k.part, face: k.face, s0: Math.min(a, b), s1: Math.max(a, b), dia: 2 * k.r, cls: classifyHole(2 * k.r) };
    });
    // Kopfseite: gegenüber einem Gewindeloch, sonst oben (z) bzw. vorne
    const core = layers.filter((l) => l.cls?.type === "core");
    let flip = false;
    if (core.length) {
      const cMid = (core[0].s0 + core[0].s1) / 2, all = layers.map((l) => (l.s0 + l.s1) / 2);
      flip = cMid > Math.min(...all) + 1e-6 && cMid >= Math.max(...all) - 1e-6;
    } else {
      const up: V3 = [0, 0, 1];
      const z = dot(u, up);
      flip = Math.abs(z) > 1e-6 ? z < 0 : (dot(u, [1, 0, 0]) || dot(u, [0, 1, 0])) < 0;
    }
    if (flip) { u = scale(u, -1); for (const l of layers) [l.s0, l.s1] = [-l.s1, -l.s0]; }
    layers.sort((a, b) => b.s1 - a.s1);
    const id = `j${joints.length + 1}`;
    const j: Joint = { id, o, u, layers, size: null, tapped: false, grip: 0, top: layers[0].s1, bottom: Math.min(...layers.map((l) => l.s0)), length: null, rule: "" };
    const clear = layers.filter((l) => l.cls?.type === "clearance");
    const coreL = layers.filter((l) => l.cls?.type === "core");
    const bad = layers.find((l) => !l.cls);
    if (bad) { j.problem = `Bohrung Ø ${fm(bad.dia)} in „${name(ctx, bad.part)}“ passt zu keinem Durchgangsloch (ISO 273) und keinem Kernloch M3–M12 – hier wird nichts automatisch gesetzt.`; joints.push(j); return; }
    const sizes = new Set(layers.map((l) => l.cls!.size));
    if (sizes.size > 1) { j.problem = `Die fluchtenden Bohrungen gehören zu verschiedenen Größen (${[...sizes].join(", ")}) – bitte prüfen.`; joints.push(j); return; }
    j.size = [...sizes][0];
    if (coreL.length > 1 || (coreL.length && coreL[0] !== layers[layers.length - 1])) { j.problem = "Das Gewindeloch liegt nicht am Ende des Bohrungsstapels – bitte von Hand verschrauben."; joints.push(j); return; }
    if (!clear.length) { j.problem = "Nur Gewindelöcher, kein Durchgangsloch – hier kann keine Schraube durch."; joints.push(j); return; }
    j.tapped = coreL.length === 1;
    const top = clear[0].s1;
    j.top = top;
    const headPart = ctx.parts.find((p) => p.id === clear[0].part)!;
    const hf = planeAt(ctx.geom(headPart.geom)!, headPart.pose, add(o, scale(u, top)), u);
    j.headHole = { part: clear[0].part, kind: "face", id: clear[0].face };
    if (hf === null) { j.problem = `Am Bohrungsrand von „${headPart.name}“ gibt es keine ebene Auflage für den Schraubenkopf.`; joints.push(j); return; }
    j.headFace = { part: headPart.id, kind: "face", id: hf };
    if (j.tapped) {
      const c = coreL[0];
      j.grip = top - c.s1;
      j.threadDepth = c.s1 - c.s0;
      j.bottom = c.s0;
      const L = screwLength({ size: j.size, grip: j.grip, washers: washers ? 1 : 0, nut: false, threadDepth: j.threadDepth });
      j.length = L.length; j.rule = L.rule;
      if (L.length === null) j.problem = `Keine Handelslänge passt (${L.rule}).`;
    } else {
      const last = clear[clear.length - 1];
      j.bottom = last.s0;
      j.grip = top - last.s0;
      const lastPart = ctx.parts.find((p) => p.id === last.part)!;
      const nf = planeAt(ctx.geom(lastPart.geom)!, lastPart.pose, add(o, scale(u, last.s0)), scale(u, -1));
      j.nutHole = { part: last.part, kind: "face", id: last.face };
      if (nf === null) { j.problem = `Am Bohrungsende von „${lastPart.name}“ gibt es keine ebene Auflage für die Mutter.`; joints.push(j); return; }
      j.nutFace = { part: lastPart.id, kind: "face", id: nf };
      const L = screwLength({ size: j.size, grip: j.grip, washers: washers ? 2 : 0, nut: true });
      j.length = L.length; j.rule = L.rule;
      if (L.length === null) j.problem = `Keine Handelslänge passt (${L.rule}).`;
    }
    // schon verschraubt? (ein Normteil sitzt auf derselben Achse)
    j.already = ctx.parts.some((p) => p.std && (p.std.kind === "ISO4762" || p.std.kind === "ISO4017") && coaxial({ p: p.pose.p, d: tdir(p.pose, [0, 0, 1]) }, { p: o, d: u }, 0.1));
    void kind;
    joints.push(j);
  });
  return joints;
}
const fm = (x: number) => (Math.round(x * 100) / 100).toLocaleString("de-DE");
const name = (ctx: Ctx, id: string) => ctx.parts.find((p) => p.id === id)?.name ?? "?";

export interface Placement { spec: StdSpec; pose: Pose; role: "screw" | "washerHead" | "washerNut" | "nut" }
/** Lage der Normteile einer Verschraubung (Normteile: Achse = lokale z-Achse, Auflage bei z = 0). */
export function placements(j: Joint, kind: StdKind, washers: boolean): Placement[] {
  if (!j.size || !j.length) return [];
  const D = DATA[j.size];
  const up = qbetween([0, 0, 1], j.u), down = qbetween([0, 0, 1], scale(j.u, -1));
  const at = (s: number): V3 => add(j.o, scale(j.u, s));
  const out: Placement[] = [];
  let head = j.top;
  if (washers) { out.push({ spec: { kind: "ISO7089", size: j.size }, pose: { p: at(head), q: up }, role: "washerHead" }); head += D.h; }
  out.push({ spec: { kind, size: j.size, length: j.length }, pose: { p: at(head), q: up }, role: "screw" });
  if (!j.tapped) {
    let s = j.bottom;
    if (washers) { out.push({ spec: { kind: "ISO7089", size: j.size }, pose: { p: at(s), q: down }, role: "washerNut" }); s -= D.h; }
    out.push({ spec: { kind: "ISO4032", size: j.size }, pose: { p: at(s), q: down }, role: "nut" });
  }
  return out;
}

/** Flächen eines Normteils finden: Auflage unten (z = 0, Normale −z), oben, Bohrung bzw. Schaft */
export function stdFaces(g: PartGeom): { bottom: number | null; top: number | null; bore: number | null; shaft: number | null } {
  let bottom: number | null = null, top: number | null = null, bore: number | null = null, shaft: number | null = null, topZ = -Infinity;
  for (const f of g.faces) {
    if (f.kind === "plane" && Math.abs(f.n![2] + 1) < 1e-6 && Math.abs(f.p[2]) < 1e-6) bottom = f.id;
    if (f.kind === "plane" && Math.abs(f.n![2] - 1) < 1e-6 && f.p[2] > topZ) { topZ = f.p[2]; top = f.id; }
    if (f.kind === "cyl" && f.internal) bore = f.id;
    if (f.kind === "cyl" && !f.internal && (f.p[2] + (f.t0 ?? 0)) < -1e-6 && Math.abs(Math.abs(f.axis![2]) - 1) < 1e-6) shaft = f.id;
  }
  return { bottom, top, bore, shaft };
}
export type { FaceTopo };
