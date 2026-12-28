import { describe, expect, it } from "vitest";
import { between, clash, placeRooms, type Plot } from "../src/aufmass/haus";
import { roomOf, middle } from "../src/aufmass/wandfoto";
import { emptySurvey } from "../src/aufmass/survey";
import { autoWalls } from "../src/aufmass/walls";
import { planPage } from "../src/aufmass/toPlan";

const room = (a: number, b: number) => roomOf([a, b], null)!, A: Plot = { pts: room(5000, 4000), put: null };
const box = (P: { x: number; y: number }[]) => [Math.min(...P.map((p) => p.x)), Math.min(...P.map((p) => p.y)), Math.max(...P.map((p) => p.x)), Math.max(...P.map((p) => p.y))];
describe("Räume zu einem Haus zusammensetzen", () => {
  it("oben, rechts, unten, links, mit Versatz von links", () => {
    const at = (wall: number, a: number, b: number, shift: number) => box(placeRooms([A, { pts: room(a, b), put: { to: 0, wall, shift, gap: 120 } }])[1]);
    expect(at(0, 3000, 2000, 500)).toEqual([500, 4120, 3500, 6120]);
    expect(at(1, 2000, 3000, 0)).toEqual([5120, 1000, 7120, 4000]);
    expect(at(2, 3000, 2000, 0)).toEqual([2000, -2120, 5000, -120]);
    expect(at(3, 2000, 3000, 500)).toEqual([-2120, 500, -120, 3500]);
  });
  it("dritter Raum hängt am zweiten; Überschneidung fällt auf", () => {
    const R: Plot[] = [A, { pts: room(3000, 4000), put: { to: 0, wall: 1, shift: 0, gap: 240 } }, { pts: room(3000, 2000), put: { to: 1, wall: 0, shift: 0, gap: 120 } }], P = placeRooms(R);
    expect(box(P[2])).toEqual([5240, 4120, 8240, 6120]); expect(clash(P[0], P[1])).toBe(false); expect(clash(P[1], P[2])).toBe(false); expect(between(R, 1)).toEqual([120, null, null, 240]);
    expect(clash(P[0], placeRooms([...R, { pts: room(9000, 2000), put: { to: 2, wall: 3, shift: -1900, gap: 0 } }])[3])).toBe(true);
  });
  it("schiefer Raum: Der nächste liegt trotzdem bündig an der Wand", () => {
    const S: Plot = { pts: roomOf([5000, 4000, 4500, 3600], 6200)!, put: null }, P = placeRooms([S, { pts: room(3000, 3000), put: { to: 0, wall: 2, shift: 0, gap: 120 } }]); expect(clash(P[0], P[1])).toBe(false);
    const [a, b] = [P[0][2], P[0][3]], l = Math.hypot(b.x - a.x, b.y - a.y), far = (p: { x: number; y: number }) => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l; expect(far(P[1][0])).toBeCloseTo(120, 0); expect(far(P[1][1])).toBeCloseTo(120, 0);
  });
  it("zwischen zwei Räumen steht genau eine Wand, mit der Tür darin", () => {
    const R: Plot[] = [A, { pts: room(3000, 3000), put: { to: 0, wall: 1, shift: 0, gap: 240 } }], P = placeRooms(R), s = emptySurvey("Raum 1"); s.rooms.push({ id: "r2", name: "Raum 2", floor: 0 });
    s.shapes = P.map((pts, i) => ({ id: `e${i}`, room: s.rooms[i].id, pts, height: 2500, typed: true, at: middle(pts), thick: between(R, i), openings: i ? [] : [{ wall: 1, kind: "door" as const, x0: 500, x1: 1400, z0: 0, z1: 2000 }] }));
    const W = autoWalls(s); expect(W.length).toBe(7); expect(box(W.find((w) => w.of?.length === 2)!.points)).toEqual([5000, -120, 5240, 4120]);
    const { page } = planPage(s, "x"); expect(page.elements.filter((e) => e.type === "opening").length).toBe(1); expect(page.elements.filter((e) => e.type === "wall").length).toBe(7);
  });
  it("die eingetippte Wand bleibt stehen, wenn die Leitung davor läuft; Dicke und Durchbruch kommen vom Loch", () => {
    const s = emptySurvey("Raum 1"), r = s.rooms[0].id, n = { x: -1, y: 0, z: 0 }, surf = { kind: "wand" as const, n };
    s.shapes = [{ id: "e", room: r, pts: room(5000, 4000), height: 2500, typed: true, at: { x: 2500, y: 2000, z: 0 }, right: [true, true, true, true], openings: [] }];
    s.runs = [{ id: "z1", room: r, start: { x: 4985, y: 1000, z: 1000 }, surf, from: null, legs: [{ to: { x: 4985, y: 1000, z: 2200 }, surf }] }] as typeof s.runs;
    s.holes = [{ id: "h", n: 1, p: { x: 4985, y: 1000, z: 2200 }, surf, thickness: 300, room: r }] as unknown as typeof s.holes;
    const w = autoWalls(s), east = w.filter((x) => x.points.some((p) => p.x > 5130)); expect(w).toHaveLength(4); expect(east).toHaveLength(1);
    expect(box(east[0].points).filter((_v, i) => i % 2 === 0)).toEqual([5000, 5300]); expect(east[0].holes).toHaveLength(1);
  });
  it("Loch in dem Teil der gemeinsamen Wand, der nur zum zweiten Raum gehört", () => {
    const s = emptySurvey("Raum 1"), r = s.rooms[0].id, n = { x: 1, y: 0, z: 0 }, surf = { kind: "wand" as const, n }, P = placeRooms([A, { pts: room(3000, 6000), put: { to: 0, wall: 1, shift: 0, gap: 120 } }]), low = Math.min(...P[1].map((p) => p.y));
    s.shapes = P.map((pts, i) => ({ id: `e${i}`, room: r, pts, height: 2500, typed: true, at: { x: 0, y: 0, z: 0 }, thick: i ? [null, null, null, 120] : [null, 120, null, null], openings: [] }));
    s.holes = [{ id: "h", n: 1, p: { x: 5120, y: low + 500, z: 1500 }, surf, thickness: 120, room: r }] as unknown as typeof s.holes;
    const w = autoWalls(s); expect(w).toHaveLength(7); const both = w.filter((x) => x.holes.length); expect(both).toHaveLength(1); expect(both[0].room!.len).toBe(6000);
  });
});
