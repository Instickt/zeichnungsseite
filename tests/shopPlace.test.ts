import { describe, expect, it } from "vitest";
import { crosses, findSpot, overlaps, type Box } from "../src/shop/place";

const area: Box = { x: 0, y: 50, w: 412, h: 690 }, size = { w: 110, h: 44 }, none = { boxes: [], lines: [] };
const freeOf = (taken: Box[]) => (b: Box) => !taken.some((t) => overlaps(b, t, 4));

describe("Platz für den Warenkorb-Knopf", () => {
  it("sitzt oben links, wenn alles frei ist", () => expect(findSpot(area, size, () => true, none)).toMatchObject({ x: 10, y: 60 }));
  it("weicht einem Feld aus und bleibt in der Fläche", () => {
    const box = { x: 0, y: 50, w: 412, h: 120 }, s = findSpot(area, size, freeOf([box]), none)!;
    expect(overlaps(s, box, 0)).toBe(false); expect(s.y + s.h).toBeLessThanOrEqual(area.y + area.h);
  });
  it("meidet Gezeichnetes, nimmt es aber in Kauf, wenn sonst nichts frei ist", () => {
    const line: [number, number, number, number] = [0, 80, 412, 80];
    expect(crosses(line, findSpot(area, size, () => true, { boxes: [], lines: [line] })!)).toBe(false);
    expect(findSpot(area, size, () => true, { boxes: [area], lines: [] })).not.toBeNull();
  });
  it("findet nichts, wenn alles belegt ist", () => expect(findSpot(area, size, freeOf([area]), none)).toBeNull());
  it("Schräge neben dem Knopf zählt nicht als Treffer", () => {
    expect(crosses([0, 200, 200, 0], { x: 0, y: 0, w: 40, h: 40 })).toBe(false); expect(crosses([0, 60, 60, 0], { x: 0, y: 0, w: 40, h: 40 })).toBe(true);
  });
});
