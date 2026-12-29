import { describe, expect, it } from "vitest";
import { evenPaper, findSheet, sheetRatio } from "../src/plan/paperSheet";
import { inkOf, traceWall } from "../src/plan/wallTrace";
import type { Point } from "../src/viewport";

const image = (w: number, h: number, f: (x: number, y: number) => number) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), o = (y * w + x) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255; } return d; };
const inside = (c: Point[], x: number, y: number) => c.every((p, i) => { const q = c[(i + 1) % 4]; return (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x) >= 0; });

describe("Plan abfotografieren", () => {
  const W = 900, H = 1200, corners = [{ x: 170, y: 190 }, { x: 760, y: 140 }, { x: 820, y: 1010 }, { x: 110, y: 960 }];
  it("findet die vier Ecken vom schiefen Blatt auf dunklem Tisch", () => {
    const s = findSheet(image(W, H, (x, y) => (inside(corners, x, y) ? 225 - x / 20 : 70 + ((x * 7 + y * 13) % 9))), W, H);
    expect(s.sure).toBeGreaterThan(0.6); expect(s.cut).toBeFalsy();
    s.corners.forEach((c, i) => expect(Math.hypot(c.x - corners[i].x, c.y - corners[i].y)).toBeLessThan(8));
  });
  it("ohne Blatt im Bild ist sich das Programm nicht sicher", () => expect(findSheet(image(W, H, (x, y) => 120 + ((x * 7 + y * 13) % 9)), W, H).sure).toBeLessThan(0.5));
  it("ein gerade fotografiertes A4-Blatt bleibt A4", () => expect(sheetRatio([{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 948 }, { x: 100, y: 948 }], W, H)).toBeCloseTo(1 / Math.SQRT2, 2));
  it("nimmt Schatten vom Papier und lässt Striche dunkel", () => {
    const d = image(400, 400, (x, y) => (Math.abs(x - 200) < 4 ? 20 : 240 - y * 0.35));
    evenPaper(d, 400, 400);
    expect(d[(20 * 400 + 100) * 4]).toBeGreaterThan(235); expect(d[(380 * 400 + 100) * 4]).toBeGreaterThan(235); expect(d[(380 * 400 + 200) * 4]).toBeLessThan(60);
  });
});

describe("Wand nachfahren", () => {
  // 10 mm je Bildpunkt: Wand quer (y 100–124), Wand hoch (x 500–511), dazu eine schräge
  const W = 700, H = 600, mm = 10, wall = (x: number, y: number) => (y >= 100 && y < 124 && x >= 50 && x < 512) || (x >= 500 && x < 512 && y >= 100 && y < 400) || (Math.abs(y - (560 - (x - 100) * 0.5)) < 11 && x >= 100 && x < 400);
  const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(Math.abs(v - b[i]), `${a}`).toBeLessThanOrEqual(2));
  const ink = inkOf(image(W, H, (x, y) => (wall(x, y) ? 40 : 235)), W, H), box = (P: Point[]) => [Math.min(...P.map((p) => p.x)), Math.min(...P.map((p) => p.y)), Math.max(...P.map((p) => p.x)), Math.max(...P.map((p) => p.y))].map(Math.round);
  it("rastet auf der Linie ein, übernimmt Dicke und Enden", () => near(box(traceWall(ink, [{ x: 70, y: 95 }, { x: 250, y: 128 }, { x: 480, y: 118 }], mm, [], 20)!), [50, 100, 512, 124]));
  it("schließt an die vorhandene Wand an", () => {
    const a = traceWall(ink, [{ x: 70, y: 110 }, { x: 480, y: 110 }], mm, [], 20)!, b = box(traceWall(ink, [{ x: 495, y: 150 }, { x: 510, y: 380 }], mm, [a], 20)!);
    expect(b[1]).toBeLessThanOrEqual(124); near([b[0], b[2], b[3]], [500, 512, 400]);
  });
  it("kann auch schräge Wände", () => {
    const P = traceWall(ink, [{ x: 110, y: 558 }, { x: 390, y: 408 }], mm, [], 20)!, a = (Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x) * 180) / Math.PI;
    expect(a).toBeGreaterThan(-28.5); expect(a).toBeLessThan(-24.5);
  });
  it("heller Strich auf dunklem Grund geht genauso", () => near(box(traceWall(inkOf(image(W, H, (x, y) => (wall(x, y) ? 220 : 25)), W, H), [{ x: 70, y: 95 }, { x: 480, y: 118 }], mm, [], 20)!), [50, 100, 512, 124]));
  it("ohne Linie entsteht eine Wand, wo gezogen wurde", () => near(box(traceWall(ink, [{ x: 100, y: 300 }, { x: 300, y: 302 }], mm, [], 20)!), [100, 289, 300, 313]));
  it("ein Tippen ist keine Wand", () => expect(traceWall(ink, [{ x: 100, y: 100 }, { x: 105, y: 100 }], mm, [], 20)).toBeNull());
});
