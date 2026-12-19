import { describe, expect, it } from "vitest";
import { tiltedDrillDir, type V3 } from "../src/cad/tilt";

const deg = (a: V3, b: V3) => (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))))) * 180) / Math.PI;
const up: V3 = [0, 0, 1];

describe("Bohrung im Winkel", () => {
  it("Kante: 90° = senkrecht, 60° kippt zur Kante hin", () => {
    const d90 = tiltedDrillDir(up, { ref: "edge", dir: [1, 0, 0] }, 90) as V3;
    expect(d90[2]).toBeCloseTo(-1, 9);
    const d60 = tiltedDrillDir(up, { ref: "edge", dir: [1, 0, 0] }, 60) as V3;
    expect(deg(d60, [1, 0, 0])).toBeCloseTo(60, 6);
    expect(d60[2]).toBeLessThan(0);
    const f = tiltedDrillDir(up, { ref: "edge", dir: [1, 0, 0], flip: true }, 60) as V3;
    expect(deg(f, [-1, 0, 0])).toBeCloseTo(60, 6);
  });
  it("Seitenfläche: 0° = senkrecht, 30° gegen die Fläche", () => {
    const d0 = tiltedDrillDir(up, { ref: "face", dir: [1, 0, 0] }, 0) as V3;
    expect(d0[2]).toBeCloseTo(-1, 6);
    const d30 = tiltedDrillDir(up, { ref: "face", dir: [1, 0, 0] }, 30) as V3;
    expect(90 - deg(d30, [1, 0, 0])).toBeCloseTo(30, 4);
    expect(d30[0]).toBeGreaterThan(0);
  });
  it("verständliche Meldungen bei unmöglichen Angaben", () => {
    expect(typeof tiltedDrillDir(up, { ref: "edge", dir: [0, 0, 1] }, 45)).toBe("string");
    expect(typeof tiltedDrillDir(up, { ref: "face", dir: [0, 0, -1] }, 45)).toBe("string");
    expect(typeof tiltedDrillDir(up, { ref: "edge", dir: [1, 0, 0] }, 0)).toBe("string");
    expect(typeof tiltedDrillDir(up, { ref: "face", dir: [1, 0, 0] }, 95)).toBe("string");
  });
});
