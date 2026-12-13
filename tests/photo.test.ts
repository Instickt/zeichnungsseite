import { describe, expect, it } from "vitest";
import { applyH, cornersFromEdges, homography, invert, isConvex, orderCorners, planRectify, rotationPlan, straightenAngle } from "../src/plan/photo";

const close = (a: { x: number; y: number }, b: { x: number; y: number }, eps = 1e-6) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(eps);

describe("Foto entzerren – Mathematik", () => {
  it("Homographie bildet die 4 Punkte exakt ab und ist umkehrbar", () => {
    const src = [{ x: 10, y: 20 }, { x: 300, y: 40 }, { x: 280, y: 260 }, { x: 30, y: 200 }];
    const dst = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }];
    const H = homography(src, dst);
    src.forEach((p, i) => close(applyH(H, p), dst[i]));
    const Hi = invert(H);
    dst.forEach((p, i) => close(applyH(Hi, p), src[i]));
  });
  it("lehnt Punkte auf einer Linie ab", () => {
    expect(() => homography([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toThrow();
  });
  it("sortiert Ecken im Uhrzeigersinn ab oben links und erkennt falsche Vierecke", () => {
    const o = orderCorners([{ x: 100, y: 100 }, { x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 0 }]);
    expect(o).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);
    expect(isConvex(o)).toBe(true);
    expect(isConvex([{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 100 }])).toBe(false);
  });
  it("Ecken aus zwei Kantenpaaren", () => {
    const c = cornersFromEdges([
      [{ x: -50, y: 0 }, { x: 150, y: 0 }], [{ x: -50, y: 100 }, { x: 150, y: 100 }],
      [{ x: 0, y: -20 }, { x: 0, y: 130 }], [{ x: 100, y: -20 }, { x: 100, y: 130 }],
    ]);
    expect(c.map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual([[0, 0], [100, 0], [100, 100], [0, 100]]);
  });
  it("Entzerrung mit Maßen: Rechteck im richtigen Seitenverhältnis und Maßstab", () => {
    // Trapez (Wand schräg fotografiert), echte Fläche 2400 × 1200 mm
    const corners = [{ x: 100, y: 100 }, { x: 700, y: 160 }, { x: 700, y: 440 }, { x: 100, y: 500 }];
    const r = planRectify(corners, 800, 600, 2400, 1200);
    expect(r.rect.w / r.rect.h).toBeCloseTo(2, 6);
    expect(r.pxPerMm).toBeCloseTo(r.rect.w / 2400, 9);
    const tl = applyH(r.H, corners[0]), br = applyH(r.H, corners[2]);
    close(tl, { x: r.rect.x, y: r.rect.y }, 1e-6);
    close(br, { x: r.rect.x + r.rect.w, y: r.rect.y + r.rect.h }, 1e-6);
  });
  it("ohne Maße kein Maßstab", () => {
    const r = planRectify([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], 100, 50, null, null);
    expect(r.pxPerMm).toBe(null);
  });
  it("Drehen und Ausrichten", () => {
    const r = rotationPlan(400, 200, 90);
    expect([r.outW, r.outH]).toEqual([200, 400]);
    close(applyH(r.H, { x: 0, y: 0 }), { x: 200, y: 0 }); // links oben → rechts oben
    expect(straightenAngle({ x: 0, y: 0 }, { x: 100, y: 10 })).toBeCloseTo(-5.71, 2);
    expect(straightenAngle({ x: 0, y: 0 }, { x: 5, y: 100 })).toBeCloseTo(2.86, 2);
  });
});
