import { describe, expect, it } from "vitest";
import { polygonSizes, radiusFromFlats, regularPolygon } from "../src/polygon";

describe("regelmäßiges Vieleck", () => {
  it("Sechskant SW 13: Flächenabstand 13, Seite 13/√3, unten waagrecht", () => {
    const R = radiusFromFlats(6, 13);
    const p = regularPolygon({ x: 0, y: 0 }, 6, R);
    const ys = p.map((q) => q.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(13, 5);
    expect(p[0].y).toBeCloseTo(p[1].y, 6);
    expect(polygonSizes(6, R).side).toBeCloseTo(13 / Math.sqrt(3), 6);
  });
  it("Fünfeck: Inkreis-Ø stimmt", () => {
    const R = radiusFromFlats(5, 30);
    expect(polygonSizes(5, R).flats).toBeCloseTo(30, 9);
    expect(regularPolygon({ x: 0, y: 0 }, 5, R)).toHaveLength(5);
  });
});
