import { describe, expect, it } from "vitest";
import { axesOf, houseOf, sortWalls } from "../src/plan/sketch";
import type { Point } from "../src/viewport";

/** wackeliger Strich durch die Punkte */
const wobble = (P: [number, number][], amp = 90): Point[] => P.slice(1).flatMap(([x, y], i) => Array.from({ length: 21 }, (_, k) => { const f = k / 20, s = Math.sin(k * 1.9 + i) * amp; return { x: P[i][0] + (x - P[i][0]) * f + s * 0.6, y: P[i][1] + (y - P[i][1]) * f + s }; }));
const area = (H: { points: Point[] }[]): number => H.reduce((s, w) => s + (w.points[1].x - w.points[0].x) * (w.points[2].y - w.points[1].y), 0);
const overlap = (H: { points: Point[] }[]): number => { let s = 0; for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) { const [a, b] = [H[i].points, H[j].points], w = Math.min(a[2].x, b[2].x) - Math.max(a[0].x, b[0].x), h = Math.min(a[2].y, b[2].y) - Math.max(a[0].y, b[0].y); if (w > 0 && h > 0) s += w * h; } return s; };
const O = { width: 9000, depth: 6000, outer: 240, inner: 120 };

describe("Haus grob aufzeichnen", () => {
  it("ein Strich außen herum und eine Wand dazwischen: fünf Wände, Außenmaß stimmt, nichts doppelt", () => {
    const A = axesOf([wobble([[100, 50], [8000, -60], [8100, 5000], [-50, 5100], [60, 200]]), wobble([[4700, 200], [4650, 4850]])]), S = sortWalls(A);
    expect(S.closed).toBe(true); expect(A.length).toBe(5);
    const H = houseOf(A, O, { x: 0, y: 0 }); expect(H.length).toBe(5); expect(H.filter((w) => w.outer).length).toBe(4);
    const X = H.flatMap((w) => w.points.map((p) => p.x)), Y = H.flatMap((w) => w.points.map((p) => p.y)); expect([Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)]).toEqual([0, 9000, 0, 6000]);
    expect(overlap(H)).toBe(0); expect(area(H)).toBe(9000 * 6000 - 8520 * 5520 + 120 * 5520);
  });
  it("vier einzelne Striche, die sich nicht ganz treffen, werden geschlossen", () => {
    const A = axesOf([wobble([[0, 0], [7800, 0]]), wobble([[8000, 200], [8000, 4800]]), wobble([[7700, 5000], [250, 5000]]), wobble([[0, 4700], [0, 300]])]); expect(sortWalls(A).closed).toBe(true); expect(A.length).toBe(4);
  });
  it("L-Haus: einspringende Ecke ist gefüllt, nichts doppelt", () => {
    const A = axesOf([wobble([[0, 0], [9000, 0], [9000, 3000], [5000, 3000], [5000, 6000], [0, 6000], [0, 0]], 60)]), H = houseOf(A, O, { x: 0, y: 0 }); expect(H.length).toBe(6); expect(H.every((w) => w.outer)).toBe(true); expect(overlap(H)).toBe(0);
    // Rechenprobe: Ring mit 240 mm Dicke = Umfang · T − 4 · T² (5 Hausecken, 1 einspringende)
    expect(Math.abs(area(H) - (30000 * 240 - 4 * 240 * 240))).toBeLessThan(400000);
  });
  it("Innenwände: T-Stoß und Ecke ohne Lücke und ohne Überlappung", () => {
    const A = axesOf([wobble([[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]], 40), wobble([[0, 3000], [9000, 3000]], 40), wobble([[4000, 3000], [4000, 6000]], 40), wobble([[6500, 3000], [6500, 1500], [9000, 1500]], 40)]), H = houseOf(A, O, { x: 0, y: 0 });
    expect(H.filter((w) => !w.outer).length).toBe(4); expect(overlap(H)).toBe(0);
  });
  it("schmaler Flur: zwei Wände nebeneinander bleiben zwei, ein nachgezogener Strich bleibt eine", () => {
    const ring = wobble([[0, 0], [12000, 0], [12000, 8000], [0, 8000], [0, 0]], 40), size = { width: 12000, depth: 8000, outer: 300, inner: 115 };
    const H = houseOf(axesOf([ring, wobble([[5000, 0], [5000, 8000]], 40), wobble([[5900, 0], [5900, 8000]], 40)]), size, { x: 0, y: 0 }); expect(H.length).toBe(6); expect(overlap(H)).toBe(0);
    const X = H.filter((w) => !w.outer).map((w) => (w.points[0].x + w.points[1].x) / 2).sort((a, b) => a - b); expect(Math.abs(X[1] - X[0] - 900)).toBeLessThan(60);
    expect(axesOf([ring, wobble([[5000, 0], [5000, 8000]], 40), wobble([[5150, 100], [5150, 7900]], 40)]).length).toBe(5);
    expect(axesOf([ring, wobble([[5000, 0], [5000, 4000]], 40), wobble([[5500, 4000], [5500, 8000]], 40)]).length).toBe(5);
  });
  it("offen gelassen: kein Raum, aber Wände", () => { const S = sortWalls(axesOf([wobble([[0, 0], [8000, 0], [8000, 5000]])])); expect(S.closed).toBe(false); expect(S.walls.length).toBe(2); expect(axesOf([])).toEqual([]); });
});
