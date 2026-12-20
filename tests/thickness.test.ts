import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole, type Contour, type Project } from "../src/model";
import { maxThickness, partContour, thicknessAt, thicknessLayers } from "../src/measure";
import { baseFromProject } from "../src/cad/base";
import { buildSheet } from "../src/sheet";
import { steppedView } from "../src/views";
import { parseProject, serializeProject } from "../src/storage";

/** Platte 100 × 40, 5 mm dick; rechts angebaut ein Stück 30 × 40 mit eigener Dicke. */
function stepped(own: number | null = 8): { p: Project; plate: Contour; add: Contour } {
  const p = emptyProject();
  p.meta = { title: "Stufe", material: "S235JR", thickness: 5, author: "", generalTolerance: "" };
  const plate = makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }], true);
  const add = makeContour([{ x: 100, y: 0 }, { x: 130, y: 0 }, { x: 130, y: 40 }, { x: 100, y: 40 }], true);
  plate.edgeStatus = plate.edgeStatus.map(() => "confirmed");
  add.edgeStatus = add.edgeStatus.map(() => "confirmed");
  if (own !== null) add.thickness = own;
  p.shapes.push(plate, add);
  return { p, plate, add };
}

describe("eigene Dicke angebauter Konturen", () => {
  it("ohne eigene Dicke gibt es keine Stufen", () => {
    const { p } = stepped(null);
    expect(thicknessLayers(p)).toBeNull();
    expect(maxThickness(p)).toBe(5);
  });

  it("bildet Stufen: unten der ganze Umriss, darüber nur das dickere Teil", () => {
    const { p } = stepped(8);
    const L = thicknessLayers(p)!;
    expect(L.map((l) => [l.z0, l.z1])).toEqual([[0, 5], [5, 8]]);
    expect(L[0].pieces).toHaveLength(1);
    const xs0 = L[0].pieces[0].points.map((q) => q.x);
    expect([Math.min(...xs0), Math.max(...xs0)]).toEqual([0, 130]);
    const xs1 = L[1].pieces[0].points.map((q) => q.x);
    expect([Math.min(...xs1), Math.max(...xs1)]).toEqual([100, 130]);
    expect(maxThickness(p)).toBe(8);
    expect(thicknessAt(L, 5, { x: 50, y: 20 })).toBe(5);
    expect(thicknessAt(L, 5, { x: 115, y: 20 })).toBe(8);
    // Umriss für die Draufsicht bleibt die Vereinigung
    expect(partContour(p)!.points).toHaveLength(4);
  });

  it("dünneres Anbauteil: die Platte bildet die obere Stufe", () => {
    const { p } = stepped(3);
    const L = thicknessLayers(p)!;
    expect(L.map((l) => l.z1)).toEqual([3, 5]);
    const xs1 = L[1].pieces[0].points.map((q) => q.x);
    expect([Math.min(...xs1), Math.max(...xs1)]).toEqual([0, 100]);
  });

  it("3D: Grundkörper in der kleinsten Dicke, dickeres Teil als eigenes Prisma, keine Warnung „eigener Körper“", () => {
    const { p } = stepped(8);
    p.shapes.push(makeHole({ x: 115, y: 20 }, 6), makeHole({ x: 20, y: 20 }, 6));
    const r = baseFromProject(p);
    expect(r.spec.kind).toBe("plate");
    if (r.spec.kind !== "plate") return;
    expect(r.spec.t).toBe(5);
    expect(r.spec.tMax).toBe(8);
    expect(r.spec.extra).toHaveLength(1);
    expect(r.spec.extra![0]).toMatchObject({ mode: "add", h: 8, separate: false });
    expect(r.spec.holes.map((h) => h.top)).toEqual([8, 5]);
    expect(r.warnings.some((w) => w.includes("eigener Körper"))).toBe(false);
  });

  it("3D ohne eigene Dicke: angebaute Kontur ist kein eigener Körper mehr", () => {
    const { p } = stepped(null);
    const r = baseFromProject(p);
    if (r.spec.kind !== "plate") throw new Error("kein Plattenkörper");
    expect(r.spec.extra ?? []).toHaveLength(0);
    expect(r.spec.tMax).toBeUndefined();
    expect(r.warnings.some((w) => w.includes("eigener Körper"))).toBe(false);
  });

  it("Zeichnung: Dickenmaße 5 und 8, Stufenkante in der Draufsicht", () => {
    const { p } = stepped(8);
    const prim = buildSheet(p, "2026-12-20").primitives;
    const texts = prim.filter((x) => x.t === "text").map((x) => (x as { text: string }).text);
    expect(texts).toContain("5");
    expect(texts).toContain("8");
    const flat = stepped(null).p;
    const t2 = buildSheet(flat, "2026-12-20").primitives.filter((x) => x.t === "text").map((x) => (x as { text: string }).text);
    expect(t2).not.toContain("8");
  });

  it("Vorderansicht: Stufenkante bei 5 von 0 bis 100, Oberkante bei 8 von 100 bis 130", () => {
    const { p } = stepped(8);
    const L = thicknessLayers(p)!;
    const layers = L.map((l) => ({ z0: l.z0, z1: l.z1, pieces: l.pieces.map((c) => ({ pts: c.points })) }));
    const prim = steppedView({ contour: L[0].pieces[0].points, holes: [], slots: [], grooves: [], t: 8, axis: "x", map: (u, z) => ({ x: u, y: z }) }, layers, (q) => thicknessAt(L, 5, q));
    const lines = prim.filter((x) => x.t === "line") as { a: { x: number; y: number }; b: { x: number; y: number }; kind: string }[];
    const horiz = (z: number) => lines.filter((l) => Math.abs(l.a.y - z) < 1e-6 && Math.abs(l.b.y - z) < 1e-6).map((l) => [Math.min(l.a.x, l.b.x), Math.max(l.a.x, l.b.x), l.kind]);
    expect(horiz(0)).toEqual([[0, 130, "thick"]]);
    expect(horiz(5)).toEqual([[0, 100, "thick"]]);
    expect(horiz(8)).toEqual([[100, 130, "thick"]]);
    // senkrechte Stufenkante bei x = 100 von 5 bis 8
    expect(lines.some((l) => Math.abs(l.a.x - 100) < 1e-6 && Math.abs(l.b.x - 100) < 1e-6 && Math.min(l.a.y, l.b.y) === 5 && Math.max(l.a.y, l.b.y) === 8 && l.kind === "thick")).toBe(true);
  });

  it("speichert und lädt die eigene Dicke", () => {
    const { p } = stepped(8);
    const back = parseProject(serializeProject(p));
    const c = back.shapes.filter((s) => s.kind === "contour") as Contour[];
    expect(c.map((x) => x.thickness ?? null)).toEqual([null, 8]);
  });
});
