import { describe, expect, it } from "vitest";
import { recognizeStroke } from "../src/recognize";
import type { Point } from "../src/viewport";

// deterministisches „Zittern“, damit Tests reproduzierbar sind
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);

function sampleSegment(a: Point, b: Point, n: number, jitter: number): Point[] {
  return Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n + rnd() * jitter, y: a.y + ((b.y - a.y) * i) / n + rnd() * jitter }));
}
function polyStroke(corners: Point[], jitter = 1): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < corners.length; i++) pts.push(...sampleSegment(corners[i], corners[(i + 1) % corners.length], 20, jitter));
  pts.push({ ...corners[0] });
  return pts;
}

describe("Skizzenerkennung", () => {
  it("erkennt ein gezittertes Rechteck als achsparalleles Vieleck", () => {
    const r = recognizeStroke(polyStroke([{ x: 0, y: 0 }, { x: 100, y: 2 }, { x: 99, y: 60 }, { x: 1, y: 59 }]));
    expect(r.kind).toBe("polygon");
    if (r.kind !== "polygon") return;
    expect(r.points).toHaveLength(4);
    // waagrecht/senkrecht ausgerichtet
    for (let i = 0; i < 4; i++) {
      const a = r.points[i], b = r.points[(i + 1) % 4];
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
  });

  it("erkennt einen Kreis als Bohrung", () => {
    const pts = Array.from({ length: 60 }, (_, i) => {
      const t = (i / 60) * Math.PI * 2;
      return { x: 50 + 10 * Math.cos(t) + rnd() * 0.6, y: 30 + 10 * Math.sin(t) + rnd() * 0.6 };
    });
    pts.push(pts[0]);
    const r = recognizeStroke(pts);
    expect(r.kind).toBe("circle");
    if (r.kind !== "circle") return;
    expect(r.diameter).toBeGreaterThanOrEqual(19);
    expect(r.diameter).toBeLessThanOrEqual(21);
    expect(r.center).toEqual({ x: 50, y: 30 });
  });

  it("erkennt eine L-Form mit 6 Ecken", () => {
    const r = recognizeStroke(polyStroke([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 30 }, { x: 40, y: 30 }, { x: 40, y: 80 }, { x: 0, y: 80 }]));
    expect(r.kind).toBe("polygon");
    if (r.kind === "polygon") expect(r.points).toHaveLength(6);
  });

  it("meldet schräge Kanten im Hinweis", () => {
    const r = recognizeStroke(polyStroke([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 70 }]));
    expect(r.kind).toBe("polygon");
    if (r.kind === "polygon") {
      expect(r.points).toHaveLength(3);
      expect(r.note).toContain("schräg");
    }
  });

  it("offener Strich wird nicht als Form ausgegeben, sondern begründet abgelehnt", () => {
    const r = recognizeStroke(sampleSegment({ x: 0, y: 0 }, { x: 100, y: 50 }, 30, 0.5));
    expect(r.kind).toBe("none");
    if (r.kind === "none") expect(r.reason).toContain("nicht geschlossen");
  });
});
