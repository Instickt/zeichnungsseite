import { describe, expect, test } from "vitest";
import { makeContour, makeHole, makeSlot, emptyProject } from "../src/model";
import { alignDelta, circularPattern, contourPattern, contourProblems, copyShape, mirrorShape, offsetContourPoints, pointsAlong, rotateShape, selfIntersections, shapeBox, translateShape } from "../src/transform";

const rect = () => makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], true);

describe("Spiegeln, Drehen, Duplizieren", () => {
  test("Bohrung an senkrechter Achse spiegeln", () => {
    const h = makeHole({ x: 20, y: 10 }, 8);
    mirrorShape(h, "vertical", 50);
    expect(h.center).toEqual({ x: 80, y: 10 });
  });
  test("Kontur spiegeln: Kantenstatus wandert mit, Umlaufsinn bleibt", () => {
    const c = makeContour([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 10 }, { x: 0, y: 30 }], true);
    c.edgeStatus = ["confirmed", "estimated", "estimated", "estimated"]; // Kante 1 = unten, 40 lang
    mirrorShape(c, "vertical", 0);
    const lens = c.points.map((p, i) => Math.hypot(c.points[(i + 1) % 4].x - p.x, c.points[(i + 1) % 4].y - p.y));
    const k = c.edgeStatus.indexOf("confirmed");
    expect(lens[k]).toBeCloseTo(40);
  });
  test("Nut bleibt links-nach-rechts nach dem Spiegeln", () => {
    const s = makeSlot({ x: 10, y: 10 }, { x: 30, y: 10 }, 6);
    mirrorShape(s, "vertical", 0);
    expect(s.start.x).toBeLessThan(s.end.x);
    expect(s.start).toEqual({ x: -30, y: 10 });
  });
  test("Kopie hat neue id, gleiche Werte", () => {
    const h = makeHole({ x: 1, y: 2 }, 5);
    const c = copyShape(h);
    expect(c.id).not.toBe(h.id);
    expect(c.center).toEqual(h.center);
    translateShape(c, 10, 0);
    expect(h.center.x).toBe(1);
  });
  test("Drehen um 90°", () => {
    const h = makeHole({ x: 10, y: 0 }, 5);
    rotateShape(h, { x: 0, y: 0 }, 90);
    expect(h.center.x).toBeCloseTo(0);
    expect(h.center.y).toBeCloseTo(10);
  });
});

describe("Muster", () => {
  test("kreisförmig: 6 Bohrungen rundum", () => {
    const h = makeHole({ x: 50, y: 0 }, 5);
    const cs = circularPattern(h, { x: 0, y: 0 }, 6);
    expect(cs).toHaveLength(5);
    expect((cs[2] as typeof h).center.x).toBeCloseTo(-50);
  });
  test("kreisförmig mit Teilwinkel: 3 Stück über 90°", () => {
    const cs = circularPattern(makeHole({ x: 10, y: 0 }, 2), { x: 0, y: 0 }, 3, 90);
    expect((cs[1] as any).center.y).toBeCloseTo(10);
  });
  test("Punkte entlang geschlossener Kontur gleichmäßig", () => {
    const pts = pointsAlong(rect().points, true, 6);
    expect(pts).toHaveLength(6);
    expect(pts[1].p).toEqual({ x: 50, y: 0 });
  });
  test("entlang Kontur mit Randabstand nach innen", () => {
    const r = contourPattern(makeHole({ x: 0, y: 0 }, 4), rect(), 4, 10, 10);
    expect(r!.first).toEqual({ x: 10, y: 10 });
    expect(r!.copies).toHaveLength(3);
    for (const c of r!.copies) { const b = shapeBox(c); expect(b.minX).toBeGreaterThanOrEqual(0); expect(b.minY).toBeGreaterThanOrEqual(0); expect(b.maxX).toBeLessThanOrEqual(100); expect(b.maxY).toBeLessThanOrEqual(50); }
  });
});

describe("Versetzen und Ausrichten", () => {
  test("Rechteck 5 mm nach außen", () => {
    const p = offsetContourPoints(rect(), 5)!;
    const b = { minX: Math.min(...p.map((q) => q.x)), maxX: Math.max(...p.map((q) => q.x)) };
    expect(b).toEqual({ minX: -5, maxX: 105 });
  });
  test("zu weit nach innen: null", () => {
    expect(offsetContourPoints(rect(), -30)).toBeNull();
  });
  test("an links ausrichten", () => {
    const h = makeHole({ x: 30, y: 30 }, 10);
    expect(alignDelta(h, { minX: 0, minY: 0, maxX: 100, maxY: 50 }, "left")).toEqual({ x: -25, y: 0 });
  });
});

describe("Konturprüfung", () => {
  test("offen, Selbstüberschneidung, Überschneidung", () => {
    const p = emptyProject();
    const bow = makeContour([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }], true);
    expect(selfIntersections(bow.points, true).length).toBe(1);
    const open = makeContour([{ x: 0, y: 0 }, { x: 5, y: 0 }], false);
    const a = rect();
    const b = makeContour([{ x: 90, y: 10 }, { x: 120, y: 10 }, { x: 120, y: 20 }, { x: 90, y: 20 }], true);
    p.shapes.push(bow, open, a, b);
    const t = contourProblems(p).map((x) => x.text).join(" | ");
    expect(t).toMatch(/überschneidet sich selbst/);
    expect(t).toMatch(/ist offen/);
    expect(t).toMatch(/Kontur 3 und Kontur 4 überschneiden sich/);
  });
  test("saubere Platte: keine Probleme", () => {
    const p = emptyProject();
    p.shapes.push(rect(), makeContour([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }], true));
    expect(contourProblems(p)).toEqual([]);
  });
});
