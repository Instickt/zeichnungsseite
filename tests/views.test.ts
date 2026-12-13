import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole } from "../src/model";
import { buildSheet } from "../src/sheet";
import { edgeView, nearestDepth } from "../src/views";

const L = [{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 140, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 80 }, { x: 0, y: 80 }];

describe("Ansichten", () => {
  it("findet die vorderste Kante", () => {
    expect(nearestDepth(L, "x", 100)).toBe(0);
    expect(nearestDepth(L, "y", 60)).toBe(0);
    expect(nearestDepth(L, "y", 200)).toBe(Infinity);
  });

  it("zeichnet verdeckte Absatzkanten gestrichelt und Bohrungen verdeckt", () => {
    const h = makeHole({ x: 20, y: 20 }, 9);
    const prim = edgeView({ contour: L, holes: [h], t: 10, axis: "x", map: (u, z) => ({ x: u, y: -z }) });
    const lines = prim.filter((p) => p.t === "line");
    // Absatz bei x = 60 liegt hinter der Vorderkante -> verdeckt
    expect(lines.some((l) => l.t === "line" && l.kind === "hidden" && l.a.x === 60)).toBe(true);
    // Durchgangsbohrung: zwei verdeckte Linien über die ganze Dicke
    expect(lines.filter((l) => l.t === "line" && l.kind === "hidden" && (l.a.x === 15.5 || l.a.x === 24.5))).toHaveLength(2);
  });

  it("Sacklochbohrung ohne Tiefe: keine erfundene Tiefe", () => {
    const h = makeHole({ x: 20, y: 20 }, 9, "user", { depthType: "blind", counterbore: false, thread: false });
    const prim = edgeView({ contour: L, holes: [h], t: 10, axis: "x", map: (u, z) => ({ x: u, y: -z }) });
    expect(prim.filter((p) => p.t === "line" && p.kind === "hidden" && p.a.x !== 60)).toHaveLength(0);
  });

  it("Seiten- und 3D-Ansicht nur mit eingetragener Dicke", () => {
    const p = emptyProject();
    p.shapes.push(makeContour(L, true));
    const texts = () => buildSheet(p, "x").primitives.flatMap((q) => (q.t === "text" ? [q.text] : []));
    expect(texts()).not.toContain("Vorderansicht");
    expect(texts().some((t) => t.includes("sobald die Dicke eingetragen ist"))).toBe(true);
    p.meta.thickness = 8;
    expect(texts()).toContain("Vorderansicht");
    expect(texts()).toContain("Seitenansicht von links");
    expect(texts().some((t) => t.startsWith("3D-Ansicht"))).toBe(true);
    expect(texts()).toContain("8"); // Dickenmaß
  });
});
