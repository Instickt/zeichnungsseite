import { describe, expect, it } from "vitest";
import { makePage, emptyPlanProject, type PlanPage } from "../src/plan/model";
import { makeDuct, makePipe } from "../src/plan/elements";
import { floorEnds, floorRise, floorStrand, linkFloors, neighbours, syncFloors, unlinkFloor, wholeHouse } from "../src/plan/floors";
import { lineRuns, lineShape } from "../src/plan/runs3d";
import { computeBom } from "../src/plan/bom";
import { lineLengthWithRiser } from "../src/plan/levels";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { passThroughs } from "../src/plan/building";

function house() {
  const p = emptyPlanProject(), eg = p.pages[0], og: PlanPage = makePage(eg.kind, "Obergeschoss"), n = (g: PlanPage, z: number) => { g.house = { id: "h1", storey: `s${z}`, z, at: 1 } as PlanPage["house"]; };
  eg.name = "Erdgeschoss"; n(eg, 0); n(og, 2800); if (!p.pages.includes(og)) p.pages.push(og);
  const a = makePipe([{ x: 0, y: 0 }, { x: 4000, y: 0 }], "kaelte-saug"), b = makePipe([{ x: 4000, y: 0 }, { x: 4000, y: 3000 }], "kaelte-saug");
  eg.elements.push(a); og.elements.push(b);
  return { p, eg, og, a, b, link: () => linkFloors(p, { page: og.id, id: b.id, atStart: true }, { page: eg.id, id: a.id, atStart: false }) };
}

describe("Leitungen über mehrere Geschosse", () => {
  it("kennt Geschosse darüber und darunter und bietet deren freie Enden an", () => {
    const { p, eg, og } = house();
    expect(neighbours(p, eg).up).toBe(og); expect(neighbours(p, og).down).toBe(eg); expect(neighbours(p, og).up).toBeUndefined();
    expect(floorEnds(p, og).some((e) => e.floor === eg.id && e.point.x === 4000)).toBe(true);
  });
  it("verbindet, zählt das senkrechte Stück einmal und zeigt es räumlich", () => {
    const { p, eg, og, a, b, link } = house(), before = computeBom(p); expect(link()).toBe(true); expect(link()).toBe(false);
    expect(floorRise(a)).toBe(2800); expect(floorRise(b)).toBe(0);
    expect(lineLengthWithRiser(eg, a) - 4000).toBeCloseTo(2800); expect(lineLengthWithRiser(og, b)).toBeCloseTo(3000);
    expect(JSON.stringify(computeBom(p))).not.toBe(JSON.stringify(before));
    const up = lineRuns(eg).filter((r) => r.floor); expect(up).toHaveLength(1); expect(up[0].points[1].z - up[0].points[0].z).toBeCloseTo(2800);
    expect(lineRuns(og).every((r) => !r.floor && !r.riser)).toBe(true);
    expect(floorStrand(p, eg.id, a.id).map((x) => x.id)).toEqual([a.id, b.id]);
    eg.elements.push({ ...structuredClone(a), id: "decke", type: "ceiling" } as never); expect(() => passThroughs(eg)).not.toThrow();
  });
  it("zieht das andere Ende mit und räumt nach dem Löschen auf", () => {
    const { p, og, a, b, link } = house(); link(); const old = structuredClone(p);
    a.points[1] = { x: 4500, y: 0 }; syncFloors(p, old); expect(b.points[0]).toEqual({ x: 4500, y: 0 });
    a.heights.end = 300; syncFloors(p, p); expect(a.floors!.end!.dz).toBe(2500);
    og.elements = []; syncFloors(p, p); expect(a.floors).toBeUndefined();
  });
  it("löst die Verbindung auf beiden Seiten", () => { const { p, eg, a, b, link } = house(); link(); unlinkFloor(p, { page: eg.id, id: a.id, atStart: false }); expect(a.floors).toBeUndefined(); expect(b.floors).toBeUndefined(); });
  it("bleibt beim Speichern und Öffnen erhalten", () => {
    const { p, link } = house(); link(); const q = parsePlan(serializePlan({ project: p, assets: {} })).project, x = q.pages[0].elements[0], y = q.pages[1].elements[0];
    expect(x.type === "pipe" && x.floors?.end?.id).toBe(y.id); expect(x.type === "pipe" && x.floors?.end?.dz).toBe(2800);
  });
  it("zählt das Stück zwischen den Geschossen im ganzen Haus genau einmal, mit den eingetragenen Höhen", () => {
    const { p, eg, og, a, b, link } = house(); a.heights.end = 1000; b.heights.start = 0; link(); expect(a.floors!.end!.dz).toBe(1800);
    for (const g of [eg, og]) { const w = wholeHouse(p, g); expect(w.elements.reduce((s, e) => s + (e.type === "pipe" ? lineLengthWithRiser(w, e) : 0), 0)).toBeCloseTo(7000 + 1800); }
  });
  it("rechnet Anlagen über das ganze Haus", () => { const { p, eg, og, b, a, link } = house(); link(); const w = wholeHouse(p, eg), l = w.elements.find((e) => e.id === b.id); expect(w.elements).toHaveLength(2); expect(l?.type === "pipe" && l.join?.id).toBe(a.id); expect(og.elements).toHaveLength(1); });
});

describe("Leitungen im Kabelkanal", () => {
  const packed = (sizes: number[], w = 110, h = 60) => {
    const { p, eg } = house(); eg.elements = []; const P = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 2000 }], duct = makeDuct(P, "kabel", "rect"); duct.width = w; duct.height = h; duct.bundle = "B"; eg.elements.push(duct);
    sizes.forEach((d, i) => { const x = makePipe(P, "kaelte-saug"); x.diameter = d || null; x.bundle = "B"; x.lane = i + 1; eg.elements.push(x); });
    return { p, eg, duct, runs: lineRuns(eg) };
  };
  it.each([[[22, 12, 25]], [[22, 12, 25, 40, 30]], [[0, 0, 0, 0]]])("liegen %j mit ihrer ganzen Dicke im Kanal", (sizes) => {
    const { duct, runs } = packed(sizes), D = runs.find((r) => r.line === duct)!, sh = lineShape(duct);
    for (const r of runs) if (r !== D) { expect(r.inside).toBe(duct); r.points.slice(0, 2).forEach((q, i) => { expect(Math.abs(q.y - D.points[i].y) + r.shape.w / 2).toBeLessThanOrEqual(sh.w / 2 + 0.01); expect(Math.abs(q.z - D.points[i].z) + r.shape.w / 2).toBeLessThanOrEqual(sh.h / 2 + 0.01); }); }
    const L = runs.filter((r) => r !== D); for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) expect(Math.hypot(L[i].points[0].y - L[k].points[0].y, L[i].points[0].z - L[k].points[0].z)).toBeGreaterThan(sizes[0] ? (L[i].shape.w + L[k].shape.w) / 2 - 1 : 5);
  });
  it("lassen Leitungen ohne Kanal, wo sie waren", () => { const { eg } = packed([22, 12]); eg.elements.shift(); expect(lineRuns(eg).every((r) => !r.inside)).toBe(true); });
  it("gilt auch für Leitungen, die später über den Kanal gezeichnet werden, nur auf dieser Strecke", () => {
    const { eg, duct } = packed([]); const x = makePipe([{ x: -1000, y: 20 }, { x: 4000, y: 20 }, { x: 4000, y: 1500 }], "kaelte-saug"); x.diameter = 22; eg.elements.push(x);
    const r = lineRuns(eg).find((q) => q.line === x)!, D = lineRuns(eg).find((q) => q.line === duct)!; expect(r.inside).toBe(duct); expect(r.points[0].x).toBe(-1000); expect(r.points[0].y).toBe(20);
    expect(r.points).toHaveLength(5); for (const q of r.points.slice(1, 3)) expect(Math.abs(q.z - D.points[0].z)).toBeLessThanOrEqual(19 + 0.01); expect(Math.abs(r.points[1].y)).toBeLessThan(1); expect(Math.abs(r.points[4].x - 4000)).toBeLessThan(1);
    const far = makePipe([{ x: 0, y: 200 }, { x: 4000, y: 200 }], "kaelte-saug"); eg.elements.push(far); expect(lineRuns(eg).find((q) => q.line === far)!.inside).toBeUndefined();
  });
});
