import { describe, expect, it } from "vitest";
import { v3, type Frame } from "../src/aufmass/geo";
import { alignPins, facing, withPin, type Pin } from "../src/aufmass/pins";

const C = [[0, 0], [5550, 0], [5550, 5060], [0, 5060]], O = v3(0, 0, 0), T: Frame = { yaw: 38, t: v3(2300, 2160, 0) }, EYE = 1520;
const pin = (i: number, z: number, f = T, eye = EYE): Pin => { const p = v3(C[i][0], C[i][1], z); return { p, d: facing(p, f, eye, O), off: O }; };
const off = (f: Frame) => Math.hypot(f.t.x - T.t.x, f.t.y - T.t.y);

describe("Ecken an ihre Stelle ziehen", () => {
  const wrong: Frame = { yaw: 61, t: v3(3000, 1500, 0) };
  it("zwei Ecken unten: Standort, Richtung und Höhe stimmen", () => { const g = alignPins([pin(0, 0), pin(1, 0)], wrong, 1400); expect(off(g.frame)).toBeLessThan(40); expect(g.frame.yaw).toBeCloseTo(38, 0); expect(Math.abs(g.eye - EYE)).toBeLessThan(25); expect(g.miss).toBeLessThan(0.2); });
  it("zwei Ecken oben: genauso", () => { const g = alignPins([pin(2, 2500), pin(3, 2500)], wrong, 1400); expect(off(g.frame)).toBeLessThan(40); expect(Math.abs(g.eye - EYE)).toBeLessThan(25); });
  it("oben und unten gemischt, vier Ecken mit etwas Zittern", () => { const P = [pin(0, 0), pin(1, 2500), pin(2, 0), pin(3, 2500)].map((p, i) => ({ ...p, d: v3(p.d.x + (i % 2 ? 0.004 : -0.004), p.d.y + 0.003, p.d.z) })), g = alignPins(P, wrong, 1400); expect(off(g.frame)).toBeLessThan(60); });
  it("eine Ecke: es wird vor allem gedreht, die Ecke liegt unter dem Finger", () => { const g = alignPins([pin(1, 0)], { yaw: 25, t: T.t }, EYE); expect(g.miss).toBeLessThan(0.3); expect(off(g.frame)).toBeLessThan(300); expect(Math.abs(g.frame.yaw - 38)).toBeLessThan(4); });
  it("weitergegangen: alte Ecken fallen weg, die neuen zählen", () => {
    const old: Frame = { yaw: 38, t: v3(1200, 1200, 0) }, was = [pin(0, 0, old), pin(1, 0, old)], a = withPin(was, pin(2, 0), old, EYE), b = withPin(a.pins, pin(3, 0), a.got.frame, a.got.eye), c = withPin(b.pins, pin(0, 0), b.got.frame, b.got.eye);
    expect(c.got.miss).toBeLessThan(1); expect(off(c.got.frame)).toBeLessThan(80);
  });
});
