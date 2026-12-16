import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC, measureShapeVolumeProperties, type Shape3D } from "replicad";
import { analyse, type PartGeom } from "../src/asm/topo";
import { buildStd, demoParts } from "../src/asm/shapes";
import { allowedTypes, angleBetween, worldGeo, freedoms, snapPose, solve, solveWithDiagnosis, movingPartFor, type Ctx } from "../src/asm/solver";
import { findJoints, placements, stdFaces } from "../src/asm/holes";
import { classifyHole, screwLength, stdKey, parseStdKey } from "../src/asm/normteile";
import { emptyDoc, parse, serialize, uid, type AsmPart, type Constraint } from "../src/asm/model";
import { QI, dot, qaxis, tdir, tp, type V3 } from "../src/asm/vec";

let OC: any;
beforeAll(async () => {
  OC = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(OC as never);
}, 60000);

const geo = (s: Shape3D) => analyse(s, OC, measureShapeVolumeProperties(s).volume);
function setup() {
  const geoms = new Map<string, PartGeom>();
  const parts: AsmPart[] = demoParts().map((d, i) => {
    geoms.set(`file:${i}`, geo(d.shape));
    return { id: `p${i}`, name: d.name, geom: `file:${i}`, color: "#999999", fixed: i === 0, pose: { p: [i * 200, 0, 0] as V3, q: [...QI] as [number, number, number, number] } };
  });
  const ctx: Ctx = { parts, geom: (k) => geoms.get(k) };
  return { ctx, geoms, parts };
}
const findFace = (g: PartGeom, pred: (f: PartGeom["faces"][number]) => boolean) => g.faces.find(pred)!.id;

function addC(ctx: Ctx, cons: Constraint[], c: Omit<Constraint, "id">) {
  const full = { ...c, id: uid("c") } as Constraint;
  const mv = movingPartFor(ctx, full);
  const othersOnMv = cons.some((o) => o.a.part === mv || o.b.part === mv);
  if (mv && !othersOnMv) { const p = snapPose(ctx, full, mv); if (p) ctx.parts.find((x) => x.id === mv)!.pose = p; }
  cons.push(full);
  const r = solveWithDiagnosis(ctx, cons);
  for (const [id, pose] of r.result.poses) ctx.parts.find((x) => x.id === id)!.pose = pose;
  return r;
}

describe("Baugruppe – Steckbrief aus dem CAD-Kern", () => {
  it("erkennt Ebenen mit Außennormale, Bohrungen innen und Kreiskanten", () => {
    const { geoms } = setup();
    const g = geoms.get("file:0")!; // Grundplatte 160×100×12 mit 4 Bohrungen Ø9
    const top = g.faces.filter((f) => f.kind === "plane" && f.n![2] > 0.99);
    expect(top.length).toBe(1);
    expect(top[0].p[2]).toBeCloseTo(12, 5);
    const holes = g.faces.filter((f) => f.kind === "cyl");
    expect(holes.length).toBe(4);
    expect(holes.every((h) => h.internal && Math.abs(h.r! - 4.5) < 1e-6 && Math.abs(h.t1! - h.t0! - 12) < 1e-3)).toBe(true);
    expect(g.edges.filter((e) => e.kind === "circle" && e.full).length).toBe(8);
    expect(g.mesh.faceGroups.length).toBe(g.faces.length);
    const bolt = geo(buildStd({ kind: "ISO4762", size: "M8", length: 30 }));
    const sf = stdFaces(bolt);
    expect(sf.bottom).not.toBeNull();
    expect(sf.shaft).not.toBeNull();
    expect(bolt.faces[sf.shaft!].internal).toBe(false);
    const nut = geo(buildStd({ kind: "ISO4032", size: "M8" }));
    expect(stdFaces(nut).bore).not.toBeNull();
  });
});

describe("Baugruppe – Abhängigkeiten und Löser", () => {
  it("bietet nur sinnvolle Paare an", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g1 = geoms.get("file:1")!;
    const plane0 = findFace(g0, (f) => f.kind === "plane"), hole1 = findFace(g1, (f) => f.kind === "cyl");
    const r = allowedTypes(ctx, { part: "p0", kind: "face", id: plane0 }, { part: "p1", kind: "face", id: hole1 });
    expect(r.types).toEqual([]);
    expect(r.reason).toMatch(/keine sinnvolle Abhängigkeit/);
    expect(allowedTypes(ctx, { part: "p0", kind: "face", id: plane0 }, { part: "p0", kind: "face", id: plane0 }).reason).toMatch(/selben Teil/);
    expect(allowedTypes(ctx, { part: "p0", kind: "face", id: plane0 }, { part: "p1", kind: "face", id: findFace(g1, (f) => f.kind === "plane") }).types).toContain("anlage");
  });
  it("setzt den Winkel mit Anlage + 2 × Konzentrisch fest auf die Platte", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g1 = geoms.get("file:1")!;
    const cons: Constraint[] = [];
    const plateTop = findFace(g0, (f) => f.kind === "plane" && f.n![2] > 0.99);
    const brBottom = findFace(g1, (f) => f.kind === "plane" && f.n![2] < -0.99);
    let r = addC(ctx, cons, { type: "anlage", a: { part: "p0", kind: "face", id: plateTop }, b: { part: "p1", kind: "face", id: brBottom } });
    expect(r.problems).toEqual([]);
    expect(freedoms(ctx, cons).get("p1")!.dof).toBe(3);
    const hP = (x: number, y: number) => findFace(g0, (f) => f.kind === "cyl" && Math.abs(f.p[0] - x) < 1e-6 && Math.abs(f.p[1] - y) < 1e-6);
    const hB = (y: number) => findFace(g1, (f) => f.kind === "cyl" && Math.abs(f.axis![2]) > 0.99 && Math.abs(f.p[1] - y) < 1e-6);
    r = addC(ctx, cons, { type: "konzentrisch", a: { part: "p0", kind: "face", id: hP(20, 20) }, b: { part: "p1", kind: "face", id: hB(20) } });
    expect(r.problems).toEqual([]);
    expect(freedoms(ctx, cons).get("p1")!.dof).toBe(1);
    r = addC(ctx, cons, { type: "konzentrisch", a: { part: "p0", kind: "face", id: hP(20, 80) }, b: { part: "p1", kind: "face", id: hB(80) } });
    expect(r.problems).toEqual([]);
    expect(freedoms(ctx, cons).get("p1")!.dof).toBe(0);
    const pose = ctx.parts[1].pose;
    // Unterseite des Winkels liegt auf z = 12, Bohrung (30|20) des Winkels über (20|20) der Platte
    expect(tp(pose, [30, 20, 0])[2]).toBeCloseTo(12, 4);
    expect(tp(pose, [30, 20, 0])[0]).toBeCloseTo(20, 4);
    expect(tp(pose, [30, 20, 0])[1]).toBeCloseTo(20, 4);
    // dann automatisch verschrauben: zwei Stellen, M8 (Ø 9 = mittel), mit Mutter
    const joints = findJoints(ctx);
    expect(joints.length).toBe(2);
    for (const j of joints) {
      expect(j.problem).toBeUndefined();
      expect(j.size).toBe("M8");
      expect(j.tapped).toBe(false);
      expect(j.grip).toBeCloseTo(22, 3);
      expect(dot(j.u, [0, 0, 1])).toBeCloseTo(1, 6);
      // 22 + 2·1,6 + 6,8 + 2·1,25 = 34,5 → 35
      expect(j.length).toBe(35);
      const pl = placements(j, "ISO4762", true);
      expect(pl.map((p) => p.role)).toEqual(["washerHead", "screw", "washerNut", "nut"]);
      expect(pl[1].pose.p[2]).toBeCloseTo(22 + 1.6, 4);
      expect(tdir(pl[3].pose, [0, 0, 1])[2]).toBeCloseTo(-1, 6);
    }
  });
  it("meldet widersprüchliche Lochabstände mit klarer Begründung und lässt das Modell gültig", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g2 = geoms.get("file:2")!;
    const cons: Constraint[] = [];
    const plateTop = findFace(g0, (f) => f.kind === "plane" && f.n![2] > 0.99);
    const strapBottom = findFace(g2, (f) => f.kind === "plane" && f.n![2] < -0.99);
    addC(ctx, cons, { type: "anlage", a: { part: "p0", kind: "face", id: plateTop }, b: { part: "p2", kind: "face", id: strapBottom } });
    const hP = (x: number, y: number) => findFace(g0, (f) => f.kind === "cyl" && Math.abs(f.p[0] - x) < 1e-6 && Math.abs(f.p[1] - y) < 1e-6);
    const hS = (x: number) => findFace(g2, (f) => f.kind === "cyl" && Math.abs(f.p[0] - x) < 1e-6);
    addC(ctx, cons, { type: "konzentrisch", a: { part: "p0", kind: "face", id: hP(20, 20) }, b: { part: "p2", kind: "face", id: hS(20) } });
    const r = addC(ctx, cons, { type: "konzentrisch", a: { part: "p0", kind: "face", id: hP(20, 80) }, b: { part: "p2", kind: "face", id: hS(60) } });
    const culprit = r.problems.find((p) => p.role === "culprit")!;
    expect(culprit.id).toBe(cons[2].id);
    expect(culprit.message).toMatch(/unterschiedliche Abstände: an „Grundplatte \(Beispiel\)“ 60 mm, an „Lasche \(Beispiel\)“ 40 mm/);
    expect(r.problems.some((p) => p.role === "involved")).toBe(true);
    // ohne den Auslöser bleiben die anderen erfüllt
    const ok = solve(ctx, cons.slice(0, 2));
    expect(ok.ok).toBe(true);
  });
  it("Kante auf Kante legt die ganze Kante auf die Kante (Mitten übereinander)", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g2 = geoms.get("file:2")!;
    const e0 = g0.edges.find((e) => e.kind === "line" && Math.abs(e.length - 160) < 1e-6)!;
    const e2 = g2.edges.find((e) => e.kind === "line" && Math.abs(e.length - 80) < 1e-6)!;
    const cons: Constraint[] = [];
    const r = addC(ctx, cons, { type: "kante", a: { part: "p0", kind: "edge", id: e0.id }, b: { part: "p2", kind: "edge", id: e2.id } });
    expect(r.problems).toEqual([]);
    const P = ctx.parts[2].pose;
    const m2 = tp(P, [(e2.a![0] + e2.b![0]) / 2, (e2.a![1] + e2.b![1]) / 2, (e2.a![2] + e2.b![2]) / 2]);
    const m0: V3 = [(e0.a![0] + e0.b![0]) / 2, (e0.a![1] + e0.b![1]) / 2, (e0.a![2] + e0.b![2]) / 2];
    expect(Math.hypot(m2[0] - m0[0], m2[1] - m0[1], m2[2] - m0[2])).toBeLessThan(1e-3);
    expect(freedoms(ctx, cons).get("p2")!.dof).toBe(1);
  });
  it("findet auch aus verdrehter Lage zurück (Flächen schauen anfangs in dieselbe Richtung)", () => {
    const { ctx, geoms } = setup();
    ctx.parts[1].pose = { p: [300, 50, 40], q: qaxis([1, 1, 0], 2.5) };
    const g0 = geoms.get("file:0")!, g1 = geoms.get("file:1")!;
    const cons: Constraint[] = [];
    const r = addC(ctx, cons, { type: "anlage", a: { part: "p0", kind: "face", id: findFace(g0, (f) => f.kind === "plane" && f.n![2] > 0.99) }, b: { part: "p1", kind: "face", id: findFace(g1, (f) => f.kind === "plane" && f.n![2] < -0.99) } });
    expect(r.problems).toEqual([]);
  });
});

describe("Normteile", () => {
  it("ordnet Bohrungen zu und rechnet die Schraubenlänge nachvollziehbar", () => {
    expect(classifyHole(9)).toEqual({ type: "clearance", size: "M8", fit: "mittel" });
    expect(classifyHole(6.6)).toEqual({ type: "clearance", size: "M6", fit: "mittel" });
    expect(classifyHole(6.8)).toEqual({ type: "core", size: "M8" });
    expect(classifyHole(7.7)).toBeNull();
    const t = screwLength({ size: "M6", grip: 10, washers: 1, nut: false, threadDepth: 15 });
    expect(t.need).toBeCloseTo(17.6, 6);
    expect(t.length).toBe(20);
    expect(screwLength({ size: "M6", grip: 10, washers: 1, nut: false, threadDepth: 5 }).length).toBeNull();
    expect(parseStdKey(stdKey({ kind: "ISO4762", size: "M8", length: 35 }))).toEqual({ kind: "ISO4762", size: "M8", length: 35 });
  });
  it("Datei speichern und laden; ein Teil ist immer fixiert", () => {
    const d = emptyDoc();
    d.parts.push({ id: "a", name: "A", geom: "file:1", color: "#123456", fixed: false, pose: { p: [1, 2, 3], q: [0, 0, 0, 1] } });
    d.files["file:1"] = { name: "a.step", text: "ISO-10303-21;" };
    const back = parse(serialize(d));
    expect(back.parts[0].fixed).toBe(true);
    expect(back.files["file:1"].name).toBe("a.step");
    expect(() => parse("{}")).toThrow(/Baugruppen-Datei/);
  });
});

describe("Baugruppe – Einstellungen je Abhängigkeit (Versatz, Winkel, nicht ineinander)", () => {
  const span = (ctx: Ctx, id: string, axis: V3) => {
    const p = ctx.parts.find((x) => x.id === id)!, g = ctx.geom(p.geom)!;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 8; i++) { const q = tp(p.pose, [g.bbox[i & 1][0], g.bbox[(i >> 1) & 1][1], g.bbox[(i >> 2) & 1][2]]); const t = dot(q, axis); lo = Math.min(lo, t); hi = Math.max(hi, t); }
    return [lo, hi];
  };
  it("Bohrung auf Bohrung (konzentrisch) legt die Lasche außen an statt ineinander", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g2 = geoms.get("file:2")!;
    // Lasche über der Platte starten, dann Bohrung auf Bohrung
    ctx.parts[2].pose = { p: [0, 0, 60], q: [...QI] as [number, number, number, number] };
    const cons: Constraint[] = [];
    const h0 = findFace(g0, (f) => f.kind === "cyl"), h2 = findFace(g2, (f) => f.kind === "cyl");
    const r = addC(ctx, cons, { type: "konzentrisch", a: { part: "p0", kind: "face", id: h0 }, b: { part: "p2", kind: "face", id: h2 } });
    expect(r.failed.size).toBe(0);
    const [p0, p1] = span(ctx, "p0", [0, 0, 1]), [l0] = span(ctx, "p2", [0, 0, 1]);
    expect(p0).toBeCloseTo(0, 3);
    expect(l0).toBeGreaterThanOrEqual(p1 - 1e-6); // liegt oben drauf, nicht in der Platte
  });
  it("Versatz bei Mittelpunkt und Abstand entlang der Achse bei Konzentrisch", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g2 = geoms.get("file:2")!;
    const cons: Constraint[] = [];
    const e0 = g0.edges.find((e) => e.kind === "circle" && e.c![2] > 11.9)!.id, e2 = g2.edges.find((e) => e.kind === "circle" && e.c![2] < 0.1)!.id;
    addC(ctx, cons, { type: "mittelpunkt", a: { part: "p0", kind: "edge", id: e0 }, b: { part: "p2", kind: "edge", id: e2 }, value: 5 });
    const A = worldGeo(ctx, cons[0].a), B = worldGeo(ctx, cons[0].b);
    if (A.t !== "axis" || B.t !== "axis") throw new Error("Achsen erwartet");
    expect(Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2])).toBeCloseTo(5, 3);
    // Versatz ändern → Teil rückt nach
    cons[0].value = 20;
    const r = solveWithDiagnosis(ctx, cons);
    expect(r.failed.size).toBe(0);
  });
  it("Winkel zwischen Flächen (30° um die Y-Achse) und Freiheitsgrade", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g2 = geoms.get("file:2")!;
    const cons: Constraint[] = [];
    const top0 = findFace(g0, (f) => f.kind === "plane" && f.n![2] > 0.99), bot2 = findFace(g2, (f) => f.kind === "plane" && f.n![2] < -0.99);
    expect(allowedTypes(ctx, { part: "p0", kind: "face", id: top0 }, { part: "p2", kind: "face", id: bot2 }).types).toContain("winkel");
    const r = addC(ctx, cons, { type: "winkel", a: { part: "p0", kind: "face", id: top0 }, b: { part: "p2", kind: "face", id: bot2 }, angle: 150, axis: "y" });
    expect(r.failed.size).toBe(0);
    const w = angleBetween(worldGeo(ctx, cons[0].a), worldGeo(ctx, cons[0].b))!;
    expect(w).toBeCloseTo(150, 2);
    const n = (worldGeo(ctx, cons[0].b) as { n: V3 }).n;
    expect(Math.abs(n[1])).toBeLessThan(1e-3); // nur um Y gedreht
    expect(freedoms(ctx, cons).get("p2")!.dof).toBe(4);
  });
  it("Winkel zwischen Kanten ohne Achse nimmt einen Freiheitsgrad", () => {
    const { ctx, geoms } = setup();
    const g0 = geoms.get("file:0")!, g2 = geoms.get("file:2")!;
    const cons: Constraint[] = [];
    const l0 = g0.edges.find((e) => e.kind === "line")!.id, l2 = g2.edges.find((e) => e.kind === "line")!.id;
    const r = addC(ctx, cons, { type: "winkel", a: { part: "p0", kind: "edge", id: l0 }, b: { part: "p2", kind: "edge", id: l2 }, angle: 45 });
    expect(r.failed.size).toBe(0);
    expect(angleBetween(worldGeo(ctx, cons[0].a), worldGeo(ctx, cons[0].b))!).toBeCloseTo(45, 2);
    expect(freedoms(ctx, cons).get("p2")!.dof).toBe(5);
  });
});
