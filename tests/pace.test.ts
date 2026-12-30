import { afterEach, describe, expect, it, vi } from "vitest";
import { FLOOR, Pace, paced } from "../src/pace";
describe("Pace", () => {
  it("beginnt auf dem Handy gröber und merkt sich, was das Gerät schafft", () => { expect(new Pace(3, true, 0).ratio).toBe(1.25); expect(new Pace(1, false, 0).ratio).toBe(1); expect(new Pace(3, true, 0.8).ratio).toBe(0.8); });
  it("geht nach wenigen langsamen Bildern herunter, aber nie unter die Grenze", () => { const p = new Pace(3, true, 0); let n = 0; while (!p.note(40)) n++; expect(n).toBeLessThan(7); expect(p.ratio).toBeLessThan(1.25); for (let i = 0; i < 200; i++) p.note(60); expect(p.ratio).toBe(FLOOR); });
  it("wird bei glatten Bildern feiner, aber pendelt nicht", () => { const p = new Pace(2, true, 1); for (let i = 0; i < 160; i++) p.note(16); expect(p.ratio).toBeCloseTo(1.2); for (let i = 0; i < 3; i++) p.note(60); expect(p.ratio).toBeLessThan(1); const seen = new Set<number>(); for (let i = 0; i < 2000; i++) { p.note(16); seen.add(p.ratio); } expect(Math.max(...seen)).toBeLessThan(1.2); });
  it("zählt Pausen nicht mit", () => { const p = new Pace(3, true, 0); for (let i = 0; i < 50; i++) p.note(900); expect(p.ratio).toBe(1.25); });
});

describe("paced", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** Bildschirm mit 60 Takten je Sekunde; ein Bild braucht `cost` ms, eine Bewegung kommt alle `every` ms */
  function run(cost: number, every: number, count: number): { ratio: number; drawn: number; still: number } {
    let now = 0, id = 0, frame: { at: number; f: (t: number) => void } | null = null; const timers = new Map<number, { at: number; f: () => void }>();
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => { frame = { at: (Math.floor(now / 16) + 1) * 16, f }; return ++id; });
    vi.stubGlobal("window", { setTimeout: (f: () => void, ms: number) => { timers.set(++id, { at: now + ms, f }); return id; } }); vi.stubGlobal("clearTimeout", (n: number) => timers.delete(n));
    let ratio = 1, drawn = 0, still = 0; const pace = new Pace(1, false, 0), gl = { getPixelRatio: () => ratio, setPixelRatio: (r: number) => { ratio = r; } };
    const move = paced(gl, (s) => { if (s) still++; else drawn++; now += cost; }, pace);
    let next = 0, left = count;
    for (const end = count * every + 2000; now < end; now++) {
      if (left && now >= next) { left--; next += every; move(); }
      const f = frame as { at: number; f: (t: number) => void } | null; if (f && now >= f.at) { frame = null; f.f(now); }
      for (const [n, t] of timers) if (now >= t.at) { timers.delete(n); t.f(); }
    }
    return { ratio: pace.ratio, drawn, still };
  }
  it("hält einzelne Drehungen am Mausrad nicht für ein langsames Gerät", () => { expect(run(3, 100, 60)).toEqual({ ratio: 1, drawn: 60, still: 1 }); });
  it("merkt ein langsames Gerät auch bei seltenen Bewegungen", () => { expect(run(90, 150, 60).ratio).toBeLessThan(0.85); });
  it("wird nach der Bewegung immer noch einmal scharf, auch wenn ein Bild lange dauert", () => { expect(run(260, 20, 30).still).toBe(1); });
});
