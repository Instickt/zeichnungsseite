import { describe, expect, it } from "vitest";
import { hitRef, measureNow, possible, solve, violated, type SkConstraint, type SkRef } from "../src/cad/constraints";
import { evalExpr, makeSketchShape, type SketchShape } from "../src/cad/model3d";

const num = (vars: Record<string, number> = {}) => (e: string) => { try { return evalExpr(e, vars); } catch { return NaN; } };
const poly = (id: string, pts: [number, number][], closed = true): SketchShape => ({ ...makeSketchShape("poly"), id, pts: pts.map(([x, y]) => ({ x: String(x), y: String(y) })), closed });
const circle = (id: string, x: number, y: number, d: number): SketchShape => ({ ...makeSketchShape("circle"), id, x: String(x), y: String(y), d: String(d) });
const E = (s: string, i: number): SkRef => ({ s, k: "edge", i }), P = (s: string, i = 0): SkRef => ({ s, k: "pt", i }), C = (s: string): SkRef => ({ s, k: "circle", i: 0 }), O: SkRef = { s: "", k: "origin", i: 0 };
let n = 0;
const c = (type: SkConstraint["type"], refs: SkRef[], value?: string, at?: [number, number]): SkConstraint => ({ id: `c${n++}`, type, refs, ...(value !== undefined ? { value } : {}), ...(at ? { at } : {}) });
const pts = (s: SketchShape) => s.pts!.map((p) => [num()(p.x), num()(p.y)]);

describe("Bedingungen in Skizzen", () => {
  it("schiefes Viereck wird zum Rechteck 80 × 50, voll bestimmt", () => {
    const sh = [poly("a", [[1, 2], [77, 5], [82, 48], [-3, 55]])];
    const cs = [c("horizontal", [E("a", 0)]), c("perpendicular", [E("a", 0), E("a", 1)]), c("parallel", [E("a", 0), E("a", 2)]), c("parallel", [E("a", 1), E("a", 3)]), c("length", [E("a", 0)], "80"), c("length", [E("a", 1)], "breite / 2"), c("coincident", [P("a", 0), O])];
    const r = solve(sh, cs, num({ breite: 100 }));
    expect(r).toMatchObject({ ok: true, dof: 0, redundant: 0 });
    const want = [[0, 0], [80, 0], [80, 50], [0, 50]];
    pts(r.shapes[0]).forEach((p, i) => { expect(p[0]).toBeCloseTo(want[i][0], 3); expect(p[1]).toBeCloseTo(want[i][1], 3); });
    expect(violated(r.shapes, cs, num({ breite: 100 }))).toEqual([]);
    // Parameter geändert: gleiche Bedingungen, neue Lage
    expect(pts(solve(r.shapes, cs, num({ breite: 60 })).shapes[0])[2][1]).toBeCloseTo(30, 3);
  });
  it("Tangente, konzentrisch, gleich groß, auf Mitte, Winkel, Abstand", () => {
    const sh = [poly("a", [[0, 0], [100, 0]], false), circle("k", 30, 22, 30), circle("m", 35, 20, 10), poly("b", [[0, 0], [50, 40]], false)];
    const cs = [c("fix", [P("a", 0)], undefined, [0, 0]), c("fix", [P("a", 1)], undefined, [100, 0]), c("tangent", [E("a", 0), C("k")]), c("coincident", [C("k"), C("m")]), c("diameter", [C("k")], "40"), c("coincident", [P("b", 0), P("a", 0)]), c("angle", [E("a", 0), E("b", 0)], "30"), c("length", [E("b", 0)], "60")];
    const r = solve(sh, cs, num());
    expect(r.ok).toBe(true); expect(r.dof).toBe(2); // Kreis entlang der Linie, Durchmesser von m
    const k = r.shapes[1], m = r.shapes[2], v = num();
    expect(v(k.d)).toBeCloseTo(40, 3); expect(Math.abs(v(k.y))).toBeCloseTo(20, 3);
    expect([v(m.x), v(m.y)]).toEqual([expect.closeTo(v(k.x), 3), expect.closeTo(v(k.y), 3)]);
    expect(pts(r.shapes[3])[1][0]).toBeCloseTo(60 * Math.cos(Math.PI / 6), 3);
    const r2 = solve(r.shapes, [...cs, c("midpoint", [P("k"), E("a", 0)]), c("equal", [C("k"), C("m")])], num());
    expect(r2.ok).toBe(false); // Mitte liegt auf der Linie, die der Kreis nur berühren soll
    expect(r2.shapes).toBe(r.shapes);
  });
  it("Widerspruch ändert nichts und wird benannt; Formeln bleiben fest", () => {
    const a = poly("a", [[0, 0], [50, 0], [50, 30]]);
    const cs = [c("length", [E("a", 0)], "50"), c("length", [E("a", 0)], "60")];
    const r = solve([a], cs, num());
    expect(r.ok).toBe(false); expect(r.failed.length).toBeGreaterThan(0); expect(r.shapes[0]).toBe(a);
    a.pts![1].x = "b"; a.pts![1].y = "0";
    const q = solve([a], [c("length", [E("a", 0)], "60")], num({ b: 50 }));
    expect(q.ok).toBe(true); expect(q.shapes[0].pts![1].x).toBe("b"); expect(pts(q.shapes[0])[0][0]).toBeCloseTo(-10, 3);
  });
  it("gerade bearbeitetes Element bleibt stehen, das andere folgt", () => {
    const r = solve([circle("k", 0, 0, 10), circle("m", 20, 0, 10)], [c("coincident", [P("k"), P("m")])], num(), ["m"]);
    expect(Math.abs(num()(r.shapes[1].x) - 20)).toBeLessThan(0.5);
  });
  it("Auswahl: Punkt vor Linie, Nullpunkt, mögliche Bedingungen, Vorbelegung der Maße", () => {
    const sh = [poly("a", [[10, 10], [50, 10], [50, 40]])];
    expect(hitRef(sh, num(), { u: 10.5, v: 10 }, 2)).toEqual(P("a", 0));
    expect(hitRef(sh, num(), { u: 30, v: 11 }, 2)).toEqual(E("a", 0));
    expect(hitRef(sh, num(), { u: 0, v: 1 }, 2)).toEqual(O);
    expect(possible([E("a", 0), E("a", 1)])).toContain("perpendicular");
    expect(possible([E("a", 0), E("a", 0)])).toEqual([]);
    expect(measureNow(sh, "length", [E("a", 0)], num())).toBeCloseTo(40);
    expect(measureNow(sh, "angle", [E("a", 0), E("a", 1)], num())).toBeCloseTo(90);
  });
});
