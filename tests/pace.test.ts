import { describe, expect, it } from "vitest";
import { FLOOR, Pace } from "../src/pace";
describe("Pace", () => {
  it("beginnt auf dem Handy gröber und merkt sich, was das Gerät schafft", () => { expect(new Pace(3, true, 0).ratio).toBe(1.25); expect(new Pace(1, false, 0).ratio).toBe(1); expect(new Pace(3, true, 0.8).ratio).toBe(0.8); });
  it("geht nach wenigen langsamen Bildern herunter, aber nie unter die Grenze", () => { const p = new Pace(3, true, 0); let n = 0; while (!p.note(40)) n++; expect(n).toBeLessThan(7); expect(p.ratio).toBeLessThan(1.25); for (let i = 0; i < 200; i++) p.note(60); expect(p.ratio).toBe(FLOOR); });
  it("wird bei glatten Bildern feiner, aber pendelt nicht", () => { const p = new Pace(2, true, 1); for (let i = 0; i < 160; i++) p.note(16); expect(p.ratio).toBeCloseTo(1.2); for (let i = 0; i < 3; i++) p.note(60); expect(p.ratio).toBeLessThan(1); const seen = new Set<number>(); for (let i = 0; i < 2000; i++) { p.note(16); seen.add(p.ratio); } expect(Math.max(...seen)).toBeLessThan(1.2); });
  it("zählt Pausen nicht mit", () => { const p = new Pace(3, true, 0); for (let i = 0; i < 50; i++) p.note(900); expect(p.ratio).toBe(1.25); });
});
