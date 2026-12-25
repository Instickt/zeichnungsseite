import { describe, expect, it } from "vitest";
import { passThroughs, rectFromCorners, wallBodies } from "../src/plan/building";
import { makeNote, makePipe } from "../src/plan/elements";
import { emptyPlanProject, type PlanPage, type Wall } from "../src/plan/model";
import { customerPlan } from "../src/plan/customerShare";
import { emptyCustomer, parseCustomer } from "../src/plan/customerPage";
import { alignToWalls, trackWall } from "../src/plan/wallTrack";

const wall = (id: string, x0: number, y0: number, x1: number, y1: number): Wall => ({ id, type: "wall", shape: "rect", points: rectFromCorners({ x: x0, y: y0 }, { x: x1, y: y1 }), height: 2500 });
/** Raum 5 × 4 m, Wände 240 mm, innen von (0,0) bis (5000,4000) */
const room = (): PlanPage => {
  const page = emptyPlanProject().pages[0];
  page.elements.push(wall("unten", -240, -240, 5240, 0), wall("oben", -240, 4000, 5240, 4240), wall("links", -240, 0, 0, 4000), wall("rechts", 5000, 0, 5240, 4000));
  return page;
};
const count = (...pts: [number, number][]) => { const g = room(); g.elements.push(makePipe(pts.map(([x, y]) => ({ x, y })), "heizung-vl")); return passThroughs(g).filter((p) => p.kind === "wand").length; };

describe("Durchbruch nur, wenn die Leitung wirklich durch die Wand geht", () => {
  it("quer und schräg hindurch, auch durch zwei Wände", () => {
    expect(count([1000, 2000], [1000, -1000])).toBe(1);
    expect(count([1000, 1000], [2500, -1000])).toBe(1);
    expect(count([-1000, 2000], [6000, 2000])).toBe(2);
    expect(count([500, 500], [-700, -700])).toBe(1); // genau durch die Ecke
  });
  it("an der Wand entlang, in der Wand, gestreift oder in ihr zu Ende: keiner", () => {
    expect(count([100, 0], [4900, 0])).toBe(0);
    expect(count([100, -60], [4900, -60])).toBe(0);
    expect(count([100, 40], [2500, -50], [4900, 40])).toBe(0);
    expect(count([200, 30], [4800, -40])).toBe(0);
    expect(count([-1000, -120], [6000, -120])).toBe(0); // der Länge nach durch die ganze Wand
    expect(count([2000, 2000], [2000, -100])).toBe(0);
    expect(count([2000, 2000], [2000, -100], [3000, -100], [3000, 2000])).toBe(0); // Schlitz, kommt auf derselben Seite heraus
  });
  it("in der Wand abgeknickt und drüben heraus ist einer, senkrechtes Stück in der Wand keiner", () => {
    expect(count([2000, 2000], [2000, -100], [2600, -100], [2600, -1000])).toBe(1);
    const g = room(), p = makePipe([{ x: 2000, y: -100 }, { x: 2000, y: -100 }], "heizung-vl");
    p.heights.start = 100; p.heights.end = 2000; g.elements.push(p);
    expect(passThroughs(g)).toHaveLength(0);
  });
  it("zwei Leitungen, die sich in der Wand treffen, zählen als ein Durchbruch", () => {
    const g = room();
    g.elements.push(makePipe([{ x: 1000, y: 2000 }, { x: 1000, y: -120 }], "heizung-vl"), makePipe([{ x: 1000, y: -120 }, { x: 1000, y: -2000 }], "heizung-vl"));
    expect(passThroughs(g)).toHaveLength(1);
  });
});

describe("Leitung rastet an der Wand ein", () => {
  const bodies = wallBodies(room(), 10, ""), o = { clear: 50, reach: 100 };
  it("nah an der Wand und in ihr: 50 mm davor", () => {
    for (const y of [130, 40, -100]) expect(trackWall(bodies, { x: 2000, y }, null, o)?.p.y).toBeCloseTo(y < -120 ? -290 : 50);
    expect(trackWall(bodies, { x: 2000, y: 600 }, null, o)).toBeNull();
  });
  it("läuft weiter an der Wand, auch wenn der Zeiger hinter sie rutscht", () => {
    expect(trackWall(bodies, { x: 4000, y: -260 }, { x: 500, y: 50 }, o)?.p).toEqual({ x: 4000, y: 50 });
  });
  it("kommt quer an: bleibt davor; klar dahinter angesetzt: geht hindurch", () => {
    expect(trackWall(bodies, { x: 2000, y: -200 }, { x: 2000, y: 2000 }, o)?.p.y).toBeCloseTo(50);
    expect(trackWall(bodies, { x: 2000, y: -900 }, { x: 2000, y: 2000 }, o)).toBeNull();
  });
  it("Ecke innen und außen", () => {
    const i = trackWall(bodies, { x: 4980, y: 30 }, { x: 500, y: 50 }, o)!, a = trackWall(bodies, { x: 5330, y: -310 }, null, o)!;
    expect([i.corner, Math.round(i.p.x), Math.round(i.p.y)]).toEqual([true, 4950, 50]);
    expect([a.corner, Math.round(a.p.x), Math.round(a.p.y)]).toEqual([true, 5290, -290]);
  });
  it("durch eine Tür rastet nichts ein", () => {
    const b = structuredClone(bodies); b[0].holes.push(rectFromCorners({ x: 1500, y: -240 }, { x: 2500, y: 0 }));
    expect(trackWall(b, { x: 2000, y: -120 }, { x: 2000, y: 1500 }, o)).toBeNull();
  });
  it("ganze Leitung in die Ecke geschoben: liegt vor beiden Wänden", () => {
    const d = alignToWalls(bodies, [{ x: 20, y: 3000 }, { x: 20, y: -30 }, { x: 3000, y: -30 }], o);
    expect([Math.round(d.x), Math.round(d.y)]).toEqual([30, 80]);
  });
});

describe("Hinweise beim Kunden", () => {
  it("gehen nur auf Wunsch mit, ohne leere und ausgeblendete", () => {
    const p = emptyPlanProject(), g = p.pages[0], n = makeNote({ x: 0, y: 0 }, { x: 500, y: 500 });
    n.text = "Hier kommt die Kernbohrung"; g.elements.push(n, makeNote({ x: 9, y: 9 }, { x: 10, y: 10 }));
    const notes = (on: boolean) => JSON.parse(customerPlan(p, g, {}, false, "X", on)).project.pages[0].elements.length;
    expect([notes(true), notes(false)]).toEqual([1, 0]);
    g.layers.hinweise.visible = false;
    expect(notes(true)).toBe(0);
  });
  it("eine Seite, die schon online ist, zeigt sie erst nach dem Anhaken", () => {
    const link = { id: "abcdefghijkl", key: "k".repeat(20), secret: "s".repeat(20), at: "", name: "" }, old: Record<string, boolean> = { background: true, steps: true, dates: true, protocols: true };
    expect(parseCustomer({ show: old, link })?.show.notes).toBe(false);
    expect(parseCustomer({ show: { ...old, notes: true }, link })?.show.notes).toBe(true);
    expect(emptyCustomer().show.notes).toBe(true);
  });
});
