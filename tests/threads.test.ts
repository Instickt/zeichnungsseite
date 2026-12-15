import { describe, expect, it } from "vitest";
import { suggestThread, threadProfile, threadSize } from "../src/cad/threads";

describe("ISO-Regelgewinde", () => {
  it("Vorschläge: Bohrung 6,8 → M8, Bolzen 8 → M8, 7,3 → keiner", () => {
    expect(suggestThread(6.8, true)?.name).toBe("M8");
    expect(suggestThread(8, false)?.name).toBe("M8");
    expect(suggestThread(10.2, true)?.name).toBe("M12");
    expect(suggestThread(7.3, false)).toBeNull();
    expect(suggestThread(7.3, true)).toBeNull();
  });
  it("M8: Steigung 1,25, Kern d3 ≈ 6,466, D1 ≈ 6,647", () => {
    const t = threadSize("m8")!;
    expect(t.P).toBe(1.25);
    const p = threadProfile(t);
    expect(p.d3).toBeCloseTo(6.466, 3);
    expect(p.D1).toBeCloseTo(6.647, 3);
    expect(p.tapDrill).toBe(6.75);
  });
});
