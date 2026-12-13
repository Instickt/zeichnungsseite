import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole, type Contour } from "../src/model";
import { edgeLength, findIssues, holeOffset, setEdgeLength, setHoleDiameter, setHolePosition } from "../src/measure";
import { formatLength, parseLength } from "../src/units";

const rect = () => makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }], true);
const fmt = (mm: number) => formatLength(mm, "mm");

describe("Kantenlänge setzen", () => {
  it("Rechteck bleibt rechtwinklig, gegenüberliegende Seite wird mitgenommen", () => {
    const c = rect();
    const r = setEdgeLength(c, 0, 120);
    expect(r.ok).toBe(true);
    expect(c.points).toEqual([{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 60 }, { x: 0, y: 60 }]);
    expect(c.edgeStatus[0]).toBe("confirmed");
    expect(r.affected).toEqual([2]); // obere Kante ändert sich mit
    expect(c.edgeStatus[2]).toBe("estimated");
  });

  it("Höhe über die rechte Kante ändern", () => {
    const c = rect();
    setEdgeLength(c, 1, 45.5);
    expect(c.points[2]).toEqual({ x: 100, y: 45.5 });
    expect(c.points[3]).toEqual({ x: 0, y: 45.5 });
  });

  it("meldet, wenn eine bestätigte Kante dadurch verändert wird", () => {
    const c = rect();
    setEdgeLength(c, 2, 100); // obere Kante bestätigen (unverändert)
    expect(c.edgeStatus[2]).toBe("confirmed");
    const r = setEdgeLength(c, 0, 80);
    expect(r.unconfirmed).toEqual([2]);
    expect(c.edgeStatus[2]).toBe("estimated");
  });

  it("Zoll-Eingabe ergibt exakte mm-Geometrie", () => {
    const c = rect();
    const v = parseLength('4 in', "mm");
    if (!v.ok) throw new Error();
    setEdgeLength(c, 0, v.mm);
    expect(edgeLength(c, 0)).toBeCloseTo(101.6, 9);
  });

  it("L-Form: nur der rechte Teil wird gestreckt", () => {
    const l: Contour = makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 30 }, { x: 40, y: 30 }, { x: 40, y: 80 }, { x: 0, y: 80 }], true);
    setEdgeLength(l, 0, 110);
    expect(l.points).toEqual([{ x: 0, y: 0 }, { x: 110, y: 0 }, { x: 110, y: 30 }, { x: 40, y: 30 }, { x: 40, y: 80 }, { x: 0, y: 80 }]);
  });

  it("lehnt Länge 0 und negative Werte ab", () => {
    expect(setEdgeLength(rect(), 0, 0).ok).toBe(false);
    expect(setEdgeLength(rect(), 0, -5).ok).toBe(false);
  });
});

describe("Bohrungen", () => {
  it("Lage bezieht sich auf die linke untere Ecke der Außenkontur", () => {
    const p = emptyProject();
    const c = makeContour([{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 80 }, { x: 10, y: 80 }], true);
    const h = makeHole({ x: 33, y: 41 }, 8);
    p.shapes.push(c, h);
    expect(holeOffset(p, h)).toEqual({ x: 23, y: 21 });
    setHolePosition(p, h, 25, 30);
    expect(h.center).toEqual({ x: 35, y: 50 });
    expect(h.positionStatus).toBe("confirmed");
    expect(setHoleDiameter(h, 0).ok).toBe(false);
    setHoleDiameter(h, 8.5);
    expect(h.diameterStatus).toBe("confirmed");
  });
});

describe("Fehlende Angaben", () => {
  it("leeres Projekt: Kontur, Benennung, Werkstoff, Dicke fehlen", () => {
    const texts = findIssues(emptyProject(), fmt).map((i) => i.text);
    expect(texts.some((t) => t.includes("Außenkontur"))).toBe(true);
    expect(texts).toContain("Werkstoff fehlt");
    expect(texts).toContain("Dicke der Platte fehlt");
  });

  it("geschätzte Maße werden als fehlend gemeldet, bestätigte nicht", () => {
    const p = emptyProject();
    p.meta = { title: "Platte", material: "S235JR", thickness: 5, author: "", generalTolerance: "" };
    const c = rect();
    p.shapes.push(c);
    expect(findIssues(p, fmt).filter((i) => i.level === "missing")).toHaveLength(4);
    c.edgeStatus = ["confirmed", "confirmed", "confirmed", "confirmed"];
    expect(findIssues(p, fmt).filter((i) => i.level === "missing")).toHaveLength(0);
  });

  it("warnt bei Bohrung außerhalb, Überschneidung und schrägen Kanten", () => {
    const p = emptyProject();
    p.shapes.push(rect(), makeHole({ x: 150, y: 30 }, 10), makeHole({ x: 20, y: 30 }, 10), makeHole({ x: 25, y: 30 }, 10));
    const t = findIssues(p, fmt).map((i) => i.text).join("\n");
    expect(t).toContain("Bohrung 1 liegt außerhalb");
    expect(t).toContain("überschneiden sich");
    const q = emptyProject();
    q.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 40 }], true));
    expect(findIssues(q, fmt).some((i) => i.level === "limit" && i.text.includes("schräg"))).toBe(true);
  });
});
