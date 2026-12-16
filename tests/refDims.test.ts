import { describe, expect, it } from "vitest";
import { applyDim, defaultRef, geoOf, refChoices, refDim, refDistance } from "../src/cad/sketchDims";
import type { SketchShape } from "../src/cad/model3d";

const box = [
  { a: { u: 0, v: 0 }, b: { u: 120, v: 0 } }, { a: { u: 120, v: 0 }, b: { u: 120, v: 60 } },
  { a: { u: 120, v: 60 }, b: { u: 0, v: 60 } }, { a: { u: 0, v: 60 }, b: { u: 0, v: 0 } },
];
const rect: SketchShape = { id: "r", kind: "rect", x: "32.5", y: "22.5", w: "25", h: "15" } as SketchShape;
const circ: SketchShape = { id: "c", kind: "circle", x: "30", y: "45", d: "8" } as SketchShape;
const val = (e: string) => Number(e);

describe("Maß-Leiste: Bezüge", () => {
  it("bietet linke/rechte Kante an, Nullpunkt fällt mit der linken Kante zusammen", () => {
    const c = refChoices(box, "x");
    expect(c.map((x) => x.ref)).toEqual([0, 120]);
    expect(c[0].label).toContain("linke Kante");
    expect(c[1].label).toContain("rechte Kante");
  });
  it("ohne Kanten nur der Nullpunkt", () => {
    expect(refChoices([], "y")).toEqual([{ ref: 0, label: "Nullpunkt (Kreuz)", edge: false }]);
  });
  it("Vorgabe ist die nächste Kante, Abstand von der zugewandten Seite", () => {
    const g = geoOf(rect, val)!;
    expect(defaultRef(rect, g, box, "x")).toBe(0);
    expect(refDistance(g, "x", 0)).toBe(20);
    expect(refDistance(g, "x", 120)).toBe(75);
  });
  it("Kreis misst ab der Mitte, Maßlinie ist änderbar", () => {
    const g = geoOf(circ, val)!;
    const d = refDim(circ, g, "y", 60)!;
    expect(d.value).toBe(15);
    expect(d.edit).toEqual({ sid: "c", field: "ry", ref: 60 });
    const q = applyDim(circ, g, "ry", 10, 60);
    expect(Number(String(q.y).replace(",", "."))).toBe(50);
  });
});
