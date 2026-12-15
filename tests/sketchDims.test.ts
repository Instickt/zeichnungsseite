import { describe, expect, it } from "vitest";
import { applyDim, geoOf, hitShape, moveShape, shapeDims } from "../src/cad/sketchDims";
import type { SketchShape } from "../src/cad/model3d";

const val = (e: string) => Number(e.replace(",", "."));
const rect = (x: number, y: number, w: number, h: number): SketchShape => ({ id: "r", kind: "rect", x: String(x), y: String(y), w: String(w), h: String(h), r: "0", d: "" });
const circ = (x: number, y: number, d: number): SketchShape => ({ id: "c", kind: "circle", x: String(x), y: String(y), w: "", h: "", r: "0", d: String(d) });

describe("Skizzenmaße", () => {
  it("Rechteck: Breite, Höhe und Abstände zur nächstliegenden Kante", () => {
    const s = rect(30, 20, 20, 10); // Kanten x 20..40, y 15..25
    const d = shapeDims(s, geoOf(s, val)!, 5);
    const by = (f: string) => d.find((x) => x.edit?.field === f)!.value;
    expect([by("w"), by("h"), by("dx"), by("dy")]).toEqual([20, 10, 20, 15]);
  });
  it("Abstand ändern verschiebt, Breite ändern hält die Kante zum Nullpunkt", () => {
    const s = rect(30, 20, 20, 10);
    const m = applyDim(s, geoOf(s, val)!, "dx", 25);
    expect([val(m.x), val(m.w)]).toEqual([35, 20]);
    const w = applyDim(s, geoOf(s, val)!, "w", 30);
    expect([val(w.x), val(w.w)]).toEqual([35, 30]); // linke Kante bleibt bei 20
    // links vom Nullpunkt: nächstliegende Kante ist die rechte
    const n = rect(-30, 20, 20, 10); // x -40..-20
    const g = geoOf(n, val)!;
    expect(shapeDims(n, g, 5).find((x) => x.edit?.field === "dx")!.value).toBe(20);
    const n2 = applyDim(n, g, "dx", 5);
    expect(val(n2.x)).toBe(-15); // rechte Kante -5
  });
  it("Kreis: Durchmesser und Abstand zum Mittelpunkt", () => {
    const c = circ(40, 30, 10);
    const g = geoOf(c, val)!;
    const d = shapeDims(c, g, 5);
    expect(d.map((x) => x.value)).toEqual([10, 40, 30]);
    expect(val(applyDim(c, g, "dy", 12).y)).toBe(12);
    expect(val(applyDim(c, g, "d", 16).d)).toBe(16);
    expect(() => applyDim(c, g, "d", 0)).toThrow();
  });
  it("Kontur: strecken und verschieben, Treffer innen", () => {
    const p: SketchShape = { id: "p", kind: "poly", x: "", y: "", w: "", h: "", r: "0", d: "", closed: true, pts: [{ x: "10", y: "10" }, { x: "30", y: "10" }, { x: "10", y: "20" }] };
    const g = geoOf(p, val)!;
    const s = applyDim(p, g, "w", 40);
    expect(s.pts!.map((q) => val(q.x))).toEqual([10, 50, 10]);
    const m = moveShape(p, g, 5, -2);
    expect(m.pts![1]).toEqual({ x: "35", y: "8" });
    expect(hitShape([p], val, { u: 12, v: 12 }, 0.5)).toBe("p");
    expect(hitShape([p], val, { u: 28, v: 19 }, 0.5)).toBeNull();
  });
});
