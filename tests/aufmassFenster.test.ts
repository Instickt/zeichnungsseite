import { describe, expect, it } from "vitest";
import { gapInto } from "../src/aufmass/site";
import { levelsOf } from "../src/plan/levels";
import { emptyPlanProject, type PlanPage, type Wall } from "../src/plan/model";

const page = (): PlanPage => {
  const p = emptyPlanProject().pages[0], wall: Wall = { id: "w", type: "wall", shape: "rect", points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 120 }, { x: 0, y: 120 }], height: 2500 };
  p.elements.push(wall); return p;
};
const window_ = { kind: "window" as const, at: { x: 1500, y: 2 }, width: 1000, height: 1200, sill: 900, floor: 0 };
describe("Fenster vor Ort zeigen", () => {
  it("setzt das Fenster auf die Wandkante", () => { const o = gapInto(page(), 0, window_, "f"); expect(o).toMatchObject({ type: "opening", kind: "window", wallId: "w", at: { x: 1500, y: 0 }, width: 1000, height: 1200, sill: 900 }); });
  it("rechnet die Drehung vom Aufmaß heraus", () => { expect(gapInto(page(), 90, { ...window_, at: { x: 2, y: -1500 } }, "f")).toMatchObject({ at: { x: 1500, y: 0 } }); });
  it("Wand auf einem Podest: Brüstung zählt ab dem Fuß der Wand", () => {
    const p = page(); p.levels = [{ ...(p.levels ?? levelsOf(p))[0], id: "a", height: 0 }, { ...(p.levels ?? levelsOf(p))[0], id: "b", height: 500 }]; (p.elements[0] as Wall).level = "b";
    expect(gapInto(p, 0, window_, "f")).toMatchObject({ sill: 400, level: "b" }); expect(gapInto(p, 0, { ...window_, sill: 300 }, "f")).toMatch(/unter dem Fuß/);
  });
  it("lehnt ab, was nicht passt", () => {
    const p = page(); expect(gapInto(p, 0, { ...window_, at: { x: 1500, y: 900 } }, "f")).toMatch(/keine Wand/); expect(gapInto(p, 0, { ...window_, width: 4500 }, "f")).toMatch(/So breit/); expect(gapInto(p, 0, { ...window_, height: 1800 }, "f")).toMatch(/2,50 m hoch/);
    const o = gapInto(p, 0, window_, "f"); if (typeof o === "string") throw new Error(o); p.elements.push(o);
    expect(gapInto(p, 0, { ...window_, at: { x: 2200, y: 0 } }, "g")).toMatch(/schon ein Fenster/); expect(typeof gapInto(p, 0, { ...window_, at: { x: 2600, y: 0 } }, "g")).toBe("object");
  });
});
