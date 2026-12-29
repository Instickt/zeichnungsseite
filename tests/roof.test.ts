import { describe, expect, it } from "vitest";
import { emptyPlanProject, type PlanPage, type Roof, type Wall } from "../src/plan/model";
import { angleAlong, bitsOf, hitsRoof, insideOf, oppositeOf, overWall, roofAt, roofTop, slopesOf, underRoof } from "../src/plan/roof";
import { parsePlan, serializePlan } from "../src/plan/storage";
import type { SmartWay } from "../src/plan/smartBuild";

/** Haus 9 × 6 m, Wände 240 mm; Traufwände oben und unten */
function house(roofs: Partial<Record<"o" | "u" | "l" | "r", Omit<Roof, "side">>> = {}): PlanPage {
  const p = emptyPlanProject().pages[0], w = (id: string, a: number, b: number, c: number, d: number) => p.elements.push({ id, type: "wall", shape: "rect", points: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }], height: 2500 });
  w("o", 0, 5760, 9000, 6000); w("u", 0, 0, 9000, 240); w("l", 0, 240, 240, 5760); w("r", 8760, 240, 9000, 5760);
  for (const [id, r] of Object.entries(roofs)) { const x = wall(p, id); x.roof = { ...r!, side: insideOf(p, x) }; }
  return p;
}
const wall = (p: PlanPage, id: string): Wall => p.elements.find((e) => e.id === id) as Wall;
const R35 = { knee: 1000, angle: 35, top: 2500 }, T35 = Math.tan((35 * Math.PI) / 180);
const way = (points: SmartWay["points"], height: number, x: Partial<SmartWay> = {}): SmartWay => ({ unit: "", points, joins: false, height, jump: null, ...x });

describe("Dachschräge", () => {
  it("steigt von jeder Wand in den Raum, egal wie die Wand gezeichnet ist", () => {
    for (const id of ["o", "u", "l", "r"] as const) {
      const p = house({ [id]: R35 }), [s] = slopesOf(p), mid = { x: 4500, y: 3000 };
      expect((mid.x - s.a.x) * s.n.x + (mid.y - s.a.y) * s.n.y).toBeGreaterThan(0); expect(s.run).toBeCloseTo(1500 / T35, 3); expect(roofTop(s)).toBeCloseTo(2500, 3);
      // Querwände sind überdeckt: das Dach ist so lang wie das Haus
      expect(Math.round(s.length)).toBe(id === "o" || id === "u" ? 9000 : 6000);
      wall(p, id).points.reverse(); wall(p, id).roof!.side = insideOf(p, wall(p, id)); const [t] = slopesOf(p); expect(t.n.x * s.n.x + t.n.y * s.n.y).toBeCloseTo(1, 6);
    }
  });
  it("Höhe des Dachs an einer Stelle", () => {
    const S = slopesOf(house({ u: R35 }));
    expect(roofAt(S, { x: 4000, y: 240 })).toBeCloseTo(1000, 3); expect(roofAt(S, { x: 4000, y: 1240 })).toBeCloseTo(1000 + 1000 * T35, 3); expect(roofAt(S, { x: 4000, y: 3500 })).toBe(null); expect(roofAt(S, { x: 4000, y: -500 })).toBe(null);
  });
  it("Satteldach: beide Seiten enden am First in der Mitte", () => {
    const p = house({ u: { ...R35, top: 6000 } }), o = oppositeOf(p, wall(p, "u"), wall(p, "u").roof!.side)!; expect(o.wall.id).toBe("o"); wall(p, "o").roof = { ...R35, top: 6000, side: o.side };
    const S = slopesOf(p); expect(S.map((s) => Math.round(s.run))).toEqual([2760, 2760]); expect(roofTop(S[0])).toBeCloseTo(1000 + 2760 * T35, 3);
    expect(overWall(S, wall(p, "l"), S[0].level).length).toBe(2); expect(overWall(S, wall(p, "o"), S[0].level).map((s) => s.wall.id)).toEqual(["o"]);
  });
  it("Pultdach reicht höchstens bis zur anderen Wand", () => { const [s] = slopesOf(house({ u: { knee: 2000, angle: 10, top: 9000 } })); expect(Math.round(s.run)).toBe(5760); });
  it("Leitung unter dem Dach entlang: hoch und runter, passt; senkrecht stößt sie an", () => {
    const p = house({ u: R35 }), S = slopesOf(p), P = [{ x: 330, y: 330 }, { x: 330, y: 5600 }];
    const up = way(P, 800), a = underRoof(S, up, 2200, 0)!; expect(a.angle).toBeCloseTo(35, 3); expect(a.run).toBeCloseTo(1400 / T35, 2);
    expect(hitsRoof(S, bitsOf({ ...up, jump: a.jump, run: a.run }, 2200, 0))).toBe(false); expect(hitsRoof(S, bitsOf({ ...up, jump: a.jump }, 2200, 0))).toBe(true); expect(hitsRoof(S, bitsOf({ ...up, jump: 3500 }, 2200, 0))).toBe(false);
    // steiler als das Dach stößt an
    expect(hitsRoof(S, bitsOf({ ...up, jump: a.jump, run: 1400 / Math.tan(Math.PI / 3) }, 2200, 0))).toBe(true);
    const down = way([...P].reverse(), 2200), b = underRoof(S, down, 800, 0)!; expect(b.angle).toBeCloseTo(35, 3); expect(b.jump + b.run).toBeLessThanOrEqual(5270); expect(hitsRoof(S, bitsOf({ ...down, jump: b.jump, run: b.run }, 800, 0))).toBe(false);
    // höher als die gerade Decke, oder längs zum Dach: kein Vorschlag
    expect(underRoof(S, up, 2600, 0)).toBe(null); expect(underRoof(S, way([{ x: 400, y: 600 }, { x: 8000, y: 600 }], 800), 2200, 0)).toBe(null);
  });
  it("höher eingesetzte Leitung bleibt unter dem Dach, auch auf einer anderen Ebene", () => {
    const S = slopesOf(house({ u: R35 })), P = [{ x: 330, y: 760 }, { x: 330, y: 5600 }], w = way(P, 300), a = underRoof(S, w, 1200, 1000)!;
    expect(hitsRoof(S, bitsOf({ ...w, jump: a.jump, run: a.run }, 1200, 1000))).toBe(false); expect(a.jump).toBeGreaterThan(40);
  });
  it("Winkel vom Dach in Laufrichtung", () => { const S = slopesOf(house({ u: R35 })); expect(angleAlong(S, { x: 330, y: 330 }, { x: 0, y: 1 }, true)).toBeCloseTo(35, 3); expect(angleAlong(S, { x: 330, y: 330 }, { x: 0, y: 1 }, false)).toBe(null); expect(angleAlong(S, { x: 330, y: 330 }, { x: 1, y: 0 }, true)).toBe(null); });
  it("übersteht Speichern und Laden, unsinnige Werte fallen weg", () => {
    const pr = emptyPlanProject(); pr.pages[0].elements = house({ u: R35, o: { knee: 1000, angle: 200, top: 2500 } }).elements;
    const E = parsePlan(serializePlan({ project: pr, assets: {} })).project.pages[0]; expect(wall(E, "u").roof).toMatchObject(R35); expect(wall(E, "o").roof).toBeUndefined();
  });
});
