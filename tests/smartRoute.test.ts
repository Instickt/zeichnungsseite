import { describe, expect, it } from "vitest";
import { smartRoute } from "../src/plan/smartRoute";
import type { WallBody } from "../src/plan/wallTrack";
import type { Point } from "../src/viewport";

const box = (x0: number, y0: number, x1: number, y1: number, holes: Point[][] = []): WallBody => ({ P: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], t: Math.min(x1 - x0, y1 - y0), holes });
const rect = (x0: number, y0: number, x1: number, y1: number) => box(x0, y0, x1, y1).P;
// Haus 9 × 6 m, Außenwand 240, eine Innenwand mit Tür, Fenster unten
const house = [box(0, 5760, 9000, 6000), box(0, 0, 9000, 240, [rect(1900, 0, 3300, 240)]), box(0, 240, 240, 5760), box(8760, 240, 9000, 5760), box(5200, 240, 5320, 5760)];
const out = { x: -400, y: 3200 }, unit = { x: 7200, y: 5650 }, clear = 90;
const len = (P: Point[]) => P.reduce((s, p, i) => s + (i ? Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) : 0), 0);
const square = (P: Point[]) => P.every((p, i) => !i || Math.abs(p.x - P[i - 1].x) < 1e-6 || Math.abs(p.y - P[i - 1].y) < 1e-6);

describe("Smart Assistent: Weg finden", () => {
  it("vom Außengerät zum Innengerät: rechtwinklig, an der Wand, nur nötige Durchbrüche", () => {
    const r = smartRoute({ from: unit, to: out, walls: house, clear })!;
    expect(r.points[0]).toEqual(unit); expect(r.points[r.points.length - 1]).toEqual(out);
    expect(square(r.points)).toBe(true); expect(r.holes.length).toBe(2); expect(r.joins).toBe(false); expect(len(r.points)).toBeLessThan(10600);
  });
  it("folgt dem groben Strich: unten herum statt oben", () => {
    const r = smartRoute({ from: unit, to: out, walls: house, clear, stroke: [unit, { x: 7300, y: 600 }, { x: 500, y: 500 }, { x: 300, y: 3000 }, out] })!;
    expect(Math.min(...r.points.map((p) => p.y))).toBeCloseTo(330, 0); expect(square(r.points)).toBe(true);
  });
  it("angetippte Stelle: Der Durchbruch sitzt dort", () => {
    const r = smartRoute({ from: unit, to: out, walls: house, clear, through: { x: 100, y: 1500 } })!;
    expect(r.holes.some((p) => Math.abs(p.x - 120) < 1 && Math.abs(p.y - 1500) < 1)).toBe(true); expect(square(r.points)).toBe(true);
  });
  it("weiter Umweg: rechnet auch mit Wänden, die weit weg stehen", () => {
    const far = [box(-10000, 500, 10000, 1500), box(-11000, 300, -9900, 1700), box(9900, 300, 11000, 1700)], r = smartRoute({ from: { x: 0, y: 0 }, to: { x: 0, y: 2000 }, walls: far, clear })!;
    expect(r.points.every((p) => !(p.x > -11000 && p.x < 11000 && p.y > 300 && p.y < 1700) || Math.abs(p.x) < 9900)).toBe(true); expect(Math.max(...r.points.map((p) => Math.abs(p.x)))).toBeGreaterThan(11000);
  });
  it("geht nicht durch das Fenster", () => {
    const r = smartRoute({ from: { x: 2600, y: 3000 }, to: { x: 2600, y: -800 }, walls: house, clear })!;
    expect(r.holes.length).toBe(1); expect(r.holes[0].x < 1900 || r.holes[0].x > 3300).toBe(true);
  });
  it("zweites Gerät hängt sich an die erste Leitung an", () => {
    const first = smartRoute({ from: unit, to: out, walls: house, clear })!, r = smartRoute({ from: { x: 3000, y: 4000 }, to: out, walls: house, clear, trunk: first.points })!;
    expect(r.joins).toBe(true); expect(len(r.points)).toBeLessThan(2000);
  });
  it("Innenwand, an die eine andere stößt: geht hindurch statt ums ganze Haus", () => {
    const walls = [box(0, 4000, 8000, 4115), box(3000, 4115, 3115, 8000)], r = smartRoute({ from: { x: 1000, y: 1000 }, to: { x: 6000, y: 6000 }, walls, clear })!;
    expect(r.points.every((p) => p.x >= 900 && p.x <= 6100)).toBe(true); expect(r.holes.length).toBeLessThanOrEqual(2); expect(len(r.points)).toBeLessThan(10100);
  });
  it("… aber nicht durch ein Fenster, nur weil es kürzer ist", () => {
    const walls = [box(0, 4000, 8000, 4115, [rect(200, 4000, 7800, 4115)]), box(3000, 4115, 3115, 8000)], r = smartRoute({ from: { x: 1000, y: 1000 }, to: { x: 6000, y: 6000 }, walls, clear })!;
    expect(r.points.some((p) => p.x < 0 || p.x > 8000)).toBe(true);
  });
  it("ohne Wände: gerader Weg mit einem Bogen", () => expect(smartRoute({ from: { x: 0, y: 0 }, to: { x: 4000, y: 2000 }, walls: [], clear })!.points.length).toBe(3));
  it("große Halle mit 200 Wänden bleibt schnell", () => {
    const many = [...house, ...Array.from({ length: 200 }, (_, i) => box(12000 + (i % 20) * 3000, Math.floor(i / 20) * 4000, 12120 + (i % 20) * 3000, Math.floor(i / 20) * 4000 + 3000))], t = performance.now();
    expect(smartRoute({ from: { x: 71000, y: 39000 }, to: out, walls: many, clear })).not.toBeNull(); expect(performance.now() - t).toBeLessThan(4000);
  });
});
