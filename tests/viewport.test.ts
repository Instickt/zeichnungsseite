import { describe, expect, it } from "vitest";
import { Viewport, gridStep } from "../src/viewport";

describe("Ansicht", () => {
  it("rechnet Bildschirm <-> mm hin und zurück", () => {
    const vp = new Viewport();
    vp.setSize(800, 600);
    vp.center = { x: 10, y: 20 };
    vp.scale = 3;
    const w = { x: 42.5, y: -7 };
    const back = vp.toWorld(vp.toScreen(w));
    expect(back.x).toBeCloseTo(w.x, 9);
    expect(back.y).toBeCloseTo(w.y, 9);
  });

  it("y-Achse zeigt nach oben", () => {
    const vp = new Viewport();
    vp.setSize(800, 600);
    expect(vp.toScreen({ x: 0, y: 10 }).y).toBeLessThan(vp.toScreen({ x: 0, y: 0 }).y);
  });

  it("Zoom behält den Punkt unter dem Mauszeiger", () => {
    const vp = new Viewport();
    vp.setSize(800, 600);
    const anchor = { x: 123, y: 456 };
    const before = vp.toWorld(anchor);
    vp.zoomAt(anchor, 2.7);
    const after = vp.toWorld(anchor);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it("Rasterabstand folgt der Reihe 1-2-5", () => {
    expect(gridStep(4)).toBe(5); // 5 mm * 4 px = 20 px >= 12
    expect(gridStep(12)).toBe(1);
    expect(gridStep(0.5)).toBe(50);
  });
});

describe("Raster in Zoll", () => {
  it("nutzt Zoll-Schritte (0,1 in = 2,54 mm)", () => {
    // 4 px/mm: 0,1 in = 10,16 px < 12, 0,2 in = 20,32 px -> 0,2 in
    expect(gridStep(4, 12, 25.4)).toBeCloseTo(5.08, 9);
    expect(gridStep(5, 12, 25.4)).toBeCloseTo(2.54, 9);
  });
});
