import { describe, expect, it } from "vitest";
import { layFloor, pathLength, polyArea, type FloorOptions } from "../src/heizung/floor";
import { PARTS, SETUP0 } from "../src/heizung/parts";
import { addTypedRoom, halves, insertFloor, insertParts, typedRoom } from "../src/heizung/toPlan";
import { FLOOR_PIPES } from "../src/heizung/rules";
import { emptyPlanProject } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { computeBom } from "../src/plan/bom";
import type { Point } from "../src/viewport";

const P = (l: number[][]): Point[] => l.map(([x, y]) => ({ x, y }));
const ROOMS: Record<string, Point[]> = {
  rechteck: P([[0, 0], [4000, 0], [4000, 3450], [0, 3450]]), gross: P([[0, 0], [8000, 0], [8000, 5000], [0, 5000]]),
  L: P([[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5500], [0, 5500]]), schief: P([[0, 0], [5000, 0], [6200, 2500], [4000, 4600], [-300, 4000]]),
  // im Uhrzeigersinn und gedreht
  gedreht: P([[0, 0], [1500, 2598], [4964, 598], [3464, -2000]]),
};
const opt = (o: Partial<FloorOptions> = {}): FloorOptions => ({ spacing: 150, maxLength: 100_000, wall: 0, at: 0.5, feed: 0, edge: 50, ...o });
const toSeg = (p: Point, a: Point, b: Point) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
/** alle 40 mm ein Punkt, mit Weg ab Anfang */
const sample = (Q: Point[]) => { const out: { p: Point; s: number }[] = []; let s = 0; for (let i = 1; i < Q.length; i++) { const l = Math.hypot(Q[i].x - Q[i - 1].x, Q[i].y - Q[i - 1].y), n = Math.max(1, Math.ceil(l / 40)); for (let k = 0; k < n; k++) out.push({ p: { x: Q[i - 1].x + ((Q[i].x - Q[i - 1].x) * k) / n, y: Q[i - 1].y + ((Q[i].y - Q[i - 1].y) * k) / n }, s: s + (l * k) / n }); s += l; } return out; };

describe("Fußbodenheizung verlegen", () => {
  for (const [name, room] of Object.entries(ROOMS)) for (const spacing of [100, 200]) it(`${name}, ${spacing} mm: Abstand stimmt, nichts kreuzt sich, Boden ist belegt`, () => {
    const f = layFloor(room, opt({ spacing, wall: 1, at: 0.3 }))!; expect(f.ok).toBe(true);
    const all = f.circuits.flatMap((c, k) => sample(c.path).map((q) => ({ ...q, k }))), cell = new Map<string, typeof all>();
    for (const q of all) { const id = `${Math.floor(q.p.x / spacing)},${Math.floor(q.p.y / spacing)}`; (cell.get(id) ?? cell.set(id, []).get(id)!).push(q); }
    let near = Infinity;
    for (const q of all) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const o of cell.get(`${Math.floor(q.p.x / spacing) + x},${Math.floor(q.p.y / spacing) + y}`) ?? []) if (o.k !== q.k || Math.abs(o.s - q.s) > spacing * 3) near = Math.min(near, Math.hypot(o.p.x - q.p.x, o.p.y - q.p.y));
    expect(near).toBeGreaterThan(spacing * 0.98);
    // Abstand zur Wand, außer dort, wo das Rohr hereinkommt
    for (const c of f.circuits) for (const { p, s } of sample(c.path)) if (s > 200 && s < c.inRoom - 200) expect(Math.min(...room.map((a, i) => toSeg(p, a, room[(i + 1) % room.length])))).toBeGreaterThan(49);
    const covered = f.circuits.reduce((s, c) => s + c.area, 0) / polyArea(room); expect(covered).toBeGreaterThan(name === "schief" ? 0.8 : 0.85); expect(covered).toBeLessThanOrEqual(1.03);
  });
  it("jeder Eingang an jeder Wand ergibt gültige Kreise", () => {
    for (const room of [ROOMS.gross, ROOMS.L]) for (let wall = 0; wall < room.length; wall++) for (const at of [0.1, 0.5, 0.9]) { const f = layFloor(room, opt({ wall, at, feed: 3000 })); expect(f?.ok, `Wand ${wall} bei ${at}`).toBe(true); }
  });
  it("Zuleitung zählt je Kreis hin und zurück, Höchstlänge ergibt mehr Kreise", () => {
    const a = layFloor(ROOMS.gross, opt())!, b = layFloor(ROOMS.gross, opt({ feed: 2000 }))!;
    expect(b.circuits[0].length - b.circuits[0].inRoom).toBe(4000); expect(layFloor(ROOMS.gross, opt({ maxLength: 60_000 }))!.circuits.length).toBeGreaterThan(a.circuits.length);
  });
  it("zu kleiner oder unsinniger Raum: keine Verlegung", () => { expect(layFloor(P([[0, 0], [200, 0], [200, 200], [0, 200]]), opt())).toBeNull(); expect(layFloor(P([[0, 0], [10, 0]]), opt())).toBeNull(); });
  it("Hälften ergeben zusammen das ganze Rohr", () => { const c = layFloor(ROOMS.rechteck, opt())!.circuits[0], [a, b] = halves(c.path); expect(pathLength(a)).toBeCloseTo(pathLength(b), 3); expect(pathLength(a) + pathLength(b)).toBeCloseTo(c.inRoom, 3); });
});
describe("Heizung im Plan", () => {
  it("Rohr und Geräte überstehen Speichern und Öffnen und stehen in der Stückliste", () => {
    const p = emptyPlanProject(), f = layFloor(typedRoom(8000, 5000).pts, opt({ feed: 3000 }))!, r = addTypedRoom(p, typedRoom(8000, 5000)); insertFloor(p, r, f, { pipe: FLOOR_PIPES[1], spacing: 150, feed: 3000 });
    insertParts(p, PARTS.filter((x) => x.need(SETUP0) === "ja").map((part) => ({ part, qty: 1 })));
    const q = parsePlan(serializePlan({ project: p, assets: {} })).project, bom = computeBom(q);
    expect(bom.find((x) => x.text === "Fußbodenheizung, Rohr")!.qty! + bom.find((x) => /bis zum Verteiler/.test(x.text))!.qty!).toBeCloseTo(f.length / 1000, 0);
    expect(q.pages.flatMap((g) => g.elements).filter((e) => e.type === "device").map((e) => (e as { kind: string }).kind)).toContain("waermepumpe");
  });
  it("jedes Teil „je nach Haus“ sagt, wann man es braucht", () => { for (const x of PARTS) if (x.need({ split: false, water: true, floor: true, radiators: true }) === "je" || x.need({ split: true, water: true, floor: true, radiators: false }) === "je") expect(x.when, x.id).toBeTruthy(); });
});
