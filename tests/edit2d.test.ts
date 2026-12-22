import { describe, expect, it } from "vitest";
import { arcOf, bulgeForRadius, bulgeThrough, circleOf, contourKind, edgeArc, exactBounds, flatPoints, makeCircle, makeEllipse } from "../src/arcs";
import { bakeCorners, circularMoves, copies, extendAt, joinContours, linearMoves, offsetContour, sideOf, splitAt, transformItem, trimAt } from "../src/edit2d";
import { signedArea } from "../src/geometry";
import { attachedContours, cutoutContours, findIssues, outerContour, partContour } from "../src/measure";
import { emptyProject, makeContour, makeHole, type Contour } from "../src/model";
import { parseProject, serializeProject } from "../src/storage";

const P = (x: number, y: number) => ({ x, y });
const rect = (x: number, y: number, w: number, h: number) => makeContour([P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)], true);
const line = (...p: [number, number][]) => makeContour(p.map(([x, y]) => P(x, y)), false);
const arc = (a: [number, number], b: [number, number], k: number): Contour => ({ ...line(a, b), bulges: [k] });
const proj = (...shapes: Contour[]) => { const p = emptyProject(); p.shapes.push(...shapes); return p; };
const good = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error((r as unknown as { error: string }).error); return r as Extract<T, { ok: true }>; };
const area = (c: Contour) => Math.abs(signedArea(flatPoints(c, 0.5)));

describe("Bögen", () => {
  it("Halbkreis, Radius und Punkt auf dem Bogen", () => {
    const g = arcOf(P(10, 0), P(-10, 0), 1)!;
    expect(g.r).toBeCloseTo(10); expect(g.c.x).toBeCloseTo(0); expect(g.sweep).toBeCloseTo(Math.PI);
    expect(bulgeThrough(P(10, 0), P(0, 10), P(-10, 0))).toBeCloseTo(1);
    expect(bulgeThrough(P(10, 0), P(0, -10), P(-10, 0))).toBeCloseTo(-1);
    // drei Viertel eines Kreises
    const k = bulgeThrough(P(10, 0), P(-10, 0), P(0, -10));
    expect(arcOf(P(10, 0), P(0, -10), k)!.sweep).toBeCloseTo(1.5 * Math.PI);
    expect(bulgeForRadius(P(0, 0), P(20, 0), 9, 1)).toBeNull();
    expect(arcOf(P(0, 0), P(20, 0), bulgeForRadius(P(0, 0), P(20, 0), 25, -0.2)!)!.r).toBeCloseTo(25);
  });
  it("Kreis und Ellipse: Ausdehnung und Erkennung", () => {
    const c = makeCircle(P(5, 7), 12.5);
    expect(circleOf(c)).toEqual({ c: P(5, 7), r: 12.5 });
    expect(exactBounds(c)).toEqual({ minX: -7.5, maxX: 17.5, minY: -5.5, maxY: 19.5 });
    const e = makeEllipse({ center: P(0, 0), w: 80, h: 30, rot: 0 });
    expect(contourKind(e)).toBe("ellipse");
    expect(exactBounds(e).maxX).toBeCloseTo(40); expect(exactBounds(e).maxY).toBeCloseTo(15);
    expect(area(e)).toBeCloseTo(Math.PI * 40 * 15, -1);
    for (const q of flatPoints(e)) expect(Math.abs((q.x / 40) ** 2 + (q.y / 15) ** 2 - 1)).toBeLessThan(0.006);
  });
  it("Speichern und Öffnen erhält Bögen, Ellipse, Hilfsgeometrie und Wellennuten", () => {
    const p = proj(makeCircle(P(0, 0), 50), makeEllipse({ center: P(0, 0), w: 30, h: 10, rot: 20 }), { ...line([0, 0], [10, 0]), construction: true });
    (p.shapes[1] as Contour).positionStatus = "confirmed";
    p.shaft.segments.push({ id: "sg1", diameter: 30, length: 60, chamferLeft: null, chamferRight: null } as never);
    p.shaft.keyways = [{ id: "k1", seg: "sg1", from: 5, length: 40, width: 8, depth: 4 }];
    p.shaft.grooves = [{ id: "g1", seg: "sg1", from: 50, width: 1.6, diameter: 28.6 }];
    const q = parseProject(serializeProject(p));
    expect(q.shapes).toEqual(p.shapes);
    expect(q.shaft.keyways).toEqual(p.shaft.keyways); expect(q.shaft.grooves).toEqual(p.shaft.grooves);
  });
});

describe("Teil aus Bögen", () => {
  it("Kreis als Außenkontur, Ausschnitt, Hilfsgeometrie zählt nicht", () => {
    const outer = makeCircle(P(0, 0), 60), cut = makeEllipse({ center: P(0, 0), w: 30, h: 20, rot: 0 }), aux = { ...makeCircle(P(0, 0), 200), construction: true };
    const p = proj(outer, cut, aux);
    expect(outerContour(p)?.id).toBe(outer.id);
    expect(cutoutContours(p).map((c) => c.id)).toEqual([cut.id]);
    const f = (v: number) => String(v);
    const texts = findIssues(p, f).map((i) => i.text);
    expect(texts).toContain("Außenform: Durchmesser nur geschätzt (≈ Ø 120)");
    expect(texts.filter((t) => t.startsWith("Ausschnitt 1"))).toHaveLength(2);
    expect(texts.some((t) => /Kante|weitere/.test(t))).toBe(false);
  });
  it("angebautes Teil behält echte Bögen im gemeinsamen Umriss", () => {
    const p = proj(rect(0, 0, 100, 60), makeCircle(P(100, 30), 20));
    expect(attachedContours(p)).toHaveLength(1);
    const u = partContour(p)!;
    expect(u.points.length).toBeLessThan(12);
    expect(exactBounds(u)).toMatchObject({ minX: 0, maxX: 120, minY: 0, maxY: 60 });
    expect(area(u)).toBeCloseTo(6000 + (Math.PI * 400) / 2, -1);
  });
});

describe("Trimmen, Verlängern, Teilen", () => {
  it("Linie zwischen zwei Kreuzungen", () => {
    const a = line([0, 0], [100, 0]), b = line([30, -10], [30, 10]), c = line([70, -10], [70, 10]);
    const r = good(trimAt(proj(a, b, c), a.id, P(50, 1)));
    expect(r.pieces.map((q) => q.points)).toEqual([[P(0, 0), P(30, 0)], [P(70, 0), P(100, 0)]]);
    expect(good(trimAt(proj(a, b, c), a.id, P(90, 0))).pieces[0].points).toEqual([P(0, 0), P(70, 0)]);
  });
  it("Kreis und Rechteck an der Kreuzung", () => {
    const k = makeCircle(P(0, 0), 10), l = line([-20, 0], [20, 0]);
    const r = good(trimAt(proj(k, l), k.id, P(0, 10)));
    expect(r.pieces).toHaveLength(1);
    expect(exactBounds(r.pieces[0]).maxY).toBeCloseTo(0); expect(exactBounds(r.pieces[0]).minY).toBeCloseTo(-10);
    const q = rect(0, 0, 40, 20), v = line([20, -5], [20, 25]);
    const s = good(trimAt(proj(q, v), q.id, P(40, 10)));
    expect(s.pieces[0].points).toEqual([P(20, 20), P(0, 20), P(0, 0), P(20, 0)]);
  });
  it("Trimmen durch Bohrung und ohne Schnittpunkt", () => {
    const l = line([0, 0], [50, 0]), p = proj(l);
    expect(trimAt(p, l.id, P(10, 0)).ok).toBe(false);
    p.shapes.push(makeHole(P(25, 0), 10));
    expect(good(trimAt(p, l.id, P(25, 0))).pieces.map((q) => q.points)).toEqual([[P(0, 0), P(20, 0)], [P(30, 0), P(50, 0)]]);
  });
  it("Verlängern bis zur Linie und Bogen weiterführen", () => {
    const a = line([0, 0], [10, 0]), w = line([40, -20], [40, 20]);
    expect(good(extendAt(proj(a, w), a.id, P(9, 0))).contour.points).toEqual([P(0, 0), P(40, 0)]);
    expect(extendAt(proj(a, w), a.id, P(1, 0)).ok).toBe(false);
    const b = arc([10, 0], [0, 10], Math.tan(Math.PI / 8)), h = line([-30, 0], [0, 0]);
    const r = good(extendAt(proj(b, h), b.id, P(1, 10))).contour;
    expect(r.points[1].x).toBeCloseTo(-10); expect(edgeArc(r, 0)!.sweep).toBeCloseTo(Math.PI);
  });
  it("Teilen: offen in zwei, geschlossen bekommt einen Eckpunkt", () => {
    const a = line([0, 0], [10, 0]);
    expect(good(splitAt(a, P(4, 1))).pieces.map((q) => q.points)).toEqual([[P(0, 0), P(4, 0)], [P(4, 0), P(10, 0)]]);
    const r = { ...rect(0, 0, 40, 20), corners: [null, { type: "radius" as const, size: 5 }, null, null] };
    const s = good(splitAt(r, P(20, 0)));
    expect(s.vertex).toBe(true); expect(s.pieces[0].points).toHaveLength(5); expect(s.pieces[0].corners?.[2]).toEqual({ type: "radius", size: 5 });
    expect(splitAt(makeCircle(P(0, 0), 5), P(5, 0)).ok).toBe(false);
  });
});

describe("Verbinden", () => {
  it("vier Linien ergeben eine geschlossene Kontur, Reihenfolge und Richtung egal", () => {
    const r = good(joinContours([line([0, 0], [40, 0]), line([0, 20], [40, 20]), line([40, 20], [40, 0]), line([0, 20], [0, 0])]));
    expect(r.contour.closed).toBe(true); expect(r.contour.points).toHaveLength(4); expect(area(r.contour)).toBe(800);
  });
  it("Lücke zwischen zwei Linien, gerade Linien verschmelzen, zu weit entfernte Linien melden", () => {
    const r = good(joinContours([line([0, 0], [10, 0]), line([20, 5], [30, 5])]));
    expect(r.bridged).toBe(1); expect(r.contour.points).toHaveLength(4);
    expect(good(joinContours([line([0, 0], [10, 0]), line([10, 0], [30, 0])])).contour.points).toEqual([P(0, 0), P(30, 0)]);
    expect(joinContours([line([0, 0], [10, 0]), line([10, 0], [30, 9]), line([90, 0], [99, 0])]).ok).toBe(false);
  });
  it("Linie und Halbkreis", () => {
    const r = good(joinContours([line([10, 0], [-10, 0]), arc([10, 0], [-10, 0], 1)])).contour;
    expect(r.closed).toBe(true); expect(r.points.length).toBeGreaterThanOrEqual(3); expect(area(r)).toBeCloseTo(Math.PI * 50, 0);
  });
});

describe("Versetzen", () => {
  it("Rechteck innen und außen", () => {
    const c = rect(0, 0, 40, 20), inn = sideOf(c, P(20, 5));
    expect(exactBounds(good(offsetContour(c, 5, inn)).contour)).toEqual({ minX: 5, minY: 5, maxX: 35, maxY: 15 });
    expect(exactBounds(good(offsetContour(c, 5, sideOf(c, P(-3, -3)))).contour)).toEqual({ minX: -5, minY: -5, maxX: 45, maxY: 25 });
    expect(offsetContour(c, 11, inn).ok).toBe(false);
  });
  it("Radius an der Ecke: innen kleiner bzw. weg, außen größer", () => {
    const c = { ...rect(0, 0, 40, 20), corners: [null, null, { type: "radius" as const, size: 4 }, null] };
    const s = sideOf(c, P(20, 10));
    expect(good(offsetContour(c, 3, s)).contour.bulges?.filter((b) => b).length).toBe(1);
    const weg = good(offsetContour(c, 6, s)).contour;
    expect(weg.points).toHaveLength(4); expect(area(weg)).toBeCloseTo(28 * 8);
    const aussen = good(offsetContour(c, 6, -s as 1 | -1)).contour, i = aussen.bulges!.findIndex((b) => b);
    expect(edgeArc(aussen, i)!.r).toBeCloseTo(10);
  });
  it("Kreis und offener Winkel", () => {
    expect(circleOf(good(offsetContour(makeCircle(P(0, 0), 10), 3, sideOf(makeCircle(P(0, 0), 10), P(20, 0)))).contour)!.r).toBeCloseTo(13);
    expect(offsetContour(makeCircle(P(0, 0), 10), 12, sideOf(makeCircle(P(0, 0), 10), P(1, 0))).ok).toBe(false);
    const l = line([0, 0], [20, 0], [20, 30]);
    expect(good(offsetContour(l, 2, sideOf(l, P(5, 5)))).contour.points).toEqual([P(0, 2), P(18, 2), P(18, 30)]);
  });
  it("Fasen und Radien als echte Kanten ändern die Fläche nicht", () => {
    const c = { ...rect(0, 0, 40, 20), corners: [{ type: "chamfer" as const, size: 2 }, null, { type: "radius" as const, size: 4 }, null] };
    expect(area(bakeCorners(c))).toBeCloseTo(800 - 2 - (16 - Math.PI * 4), 2);
  });
});

describe("Verschieben, Drehen, Spiegeln, Muster", () => {
  it("dreht und spiegelt Bögen, Ellipse und Bohrung", () => {
    const b = arc([10, 0], [0, 10], Math.tan(Math.PI / 8));
    transformItem(b, { type: "mirror", a: P(0, 0), b: P(0, 1) });
    expect(edgeArc(b, 0)!.c.x).toBeCloseTo(0); expect(edgeArc(b, 0)!.r).toBeCloseTo(10); expect(b.points[0]).toEqual(P(-10, 0));
    const e = makeEllipse({ center: P(10, 0), w: 20, h: 8, rot: 30 });
    transformItem(e, { type: "mirror", a: P(0, 0), b: P(1, 0) }); expect(e.ellipse!.rot).toBeCloseTo(150);
    transformItem(e, { type: "rotate", center: P(0, 0), deg: 90 }); expect(e.ellipse!.center).toEqual(P(0, 10)); expect(e.ellipse!.rot).toBeCloseTo(60);
  });
  it("Reihe und Kreismuster", () => {
    const h = makeHole(P(20, 0), 6);
    expect(copies([h], linearMoves(3, 10, 2, 15)).map((q) => q.kind === "hole" && q.center)).toEqual([P(30, 0), P(40, 0), P(20, 15), P(30, 15), P(40, 15)]);
    const k = copies([h], circularMoves(P(0, 0), 4, 360));
    expect(k.map((q) => q.kind === "hole" && q.center)).toEqual([P(0, 20), P(-20, 0), P(0, -20)].map((q) => ({ x: q.x + 0, y: q.y + 0 })));
    expect(new Set([h, ...k].map((q) => q.id)).size).toBe(4);
    expect(circularMoves(P(0, 0), 3, 90).map((m) => m.type === "rotate" && m.deg)).toEqual([45, 90]);
  });
  it("Gruppen bleiben je Kopie zusammen", () => {
    const a = { ...rect(0, 0, 5, 5), group: "g1" }, b = { ...rect(10, 0, 5, 5), group: "g1" };
    const c = copies([a, b], linearMoves(3, 50, 1, 0));
    expect(c[0].group).toBe(c[1].group); expect(c[0].group).not.toBe("g1"); expect(c[2].group).not.toBe(c[0].group);
  });
});
