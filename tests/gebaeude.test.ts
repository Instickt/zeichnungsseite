import { describe, expect, it } from "vitest";
import { emptyHouse, parse, serialize, type House, type Item, type Roof, type Wall } from "../src/gebaeude/model";
import { faceZ, floorHoles, level, livingArea, onWall, outerWalls, roofEdges, roofFaces, roofTop, slopeArea, stair, underRoof, wallTop } from "../src/gebaeude/geo";
import { perM2, thicknessOf, uValue, WALL_TYPES } from "../src/gebaeude/wallTypes";
import { polygonArea } from "../src/plan/polygon";

let n = 0;
const wall = (h: House, ax: number, ay: number, bx: number, by: number, t = 300, type = "frei"): Wall => { const w: Wall = { id: `w${n++}`, storey: h.storeys[0].id, a: { x: ax, y: ay }, b: { x: bx, y: by }, t, type }; h.walls.push(w); return w; };
/** 10 × 8 m Achsmaß mit einer Trennwand */
function box(): House { const h = emptyHouse(); wall(h, 0, 0, 10000, 0); wall(h, 10000, 0, 10000, 8000); wall(h, 10000, 8000, 0, 8000); wall(h, 0, 8000, 0, 0); wall(h, 4000, 0, 4000, 8000, 100); return h; }
const roof = (h: House, o: Partial<Roof> = {}): Roof => ({ id: "d1", storey: h.storeys[0].id, kind: "sattel", x: 5000, y: 4000, w: 10300, d: 8300, rot: 0, pitch: 45, knee: 2800, eave: 500, verge: 300, t: 300, mat: "dachziegel:rot", parts: [], ...o });

describe("Räume und Wände", () => {
  it("erkennt Räume mit Innenmaßen und schließt die Ecken", () => {
    const h = box(), lv = level(h, h.ground);
    expect(lv.rooms.map((r) => +r.area.toFixed(3)).sort((a, b) => a - b)).toEqual([+(3.8 * 7.7).toFixed(3), +(5.8 * 7.7).toFixed(3)]);
    expect(lv.outline).toHaveLength(1);
    expect(Math.abs(polygonArea(lv.outline[0])) / 1e6).toBeCloseTo(10.3 * 8.3, 3);
    expect(outerWalls(lv).size).toBe(4);
  });
  it("ordnet jeder Wandfläche Wand, Seite und Raum zu", () => {
    const h = box(), lv = level(h, h.ground), mid = h.walls[4], F = lv.faces.filter((f) => f.wall === mid && f.side);
    expect(F).toHaveLength(2);
    expect(new Set(F.map((f) => f.room)).size).toBe(2);
    expect(F.every((f) => f.room && Math.abs(Math.hypot(f.p1.x - f.p0.x, f.p1.y - f.p0.y) - 7700) < 0.1)).toBe(true);
    const out = lv.faces.filter((f) => !f.room).reduce((s, f) => s + Math.hypot(f.p1.x - f.p0.x, f.p1.y - f.p0.y), 0);
    expect(out).toBeCloseTo(2 * (10300 + 8300), 1);
  });
  it("teilt mit einem Raumtrenner ohne eine Wand zu bauen", () => {
    const h = emptyHouse(); wall(h, 0, 0, 10000, 0); wall(h, 10000, 0, 10000, 8000); wall(h, 10000, 8000, 0, 8000); wall(h, 0, 8000, 0, 0); wall(h, 5000, 0, 5000, 8000, 10, "trenner");
    const lv = level(h, h.ground); expect(lv.rooms).toHaveLength(2); expect(lv.solid).toHaveLength(1);
    const total = lv.faces.filter((f) => f.room).reduce((s, f) => s + Math.hypot(f.p1.x - f.p0.x, f.p1.y - f.p0.y), 0); expect(total).toBeCloseTo(2 * (9700 + 7700), 0);
    expect(new Set(lv.faces.filter((f) => f.wall === h.walls[0] && f.room).map((f) => f.room)).size).toBe(2);
  });
  it("kommt mit schrägen Wänden zurecht", () => {
    const h = emptyHouse(); wall(h, 0, 0, 8000, 1000, 365); wall(h, 8000, 1000, 6000, 7000, 240); wall(h, 6000, 7000, -1000, 5000, 365); wall(h, -1000, 5000, 0, 0, 240);
    const lv = level(h, h.ground); expect(lv.rooms).toHaveLength(1); expect(lv.outline).toHaveLength(1); expect(lv.outline[0].length).toBe(4); expect(lv.faces.filter((f) => f.side).length).toBe(8);
  });
  it("bleibt bei 300 Wänden schnell", () => {
    const h = emptyHouse(); for (let i = 0; i <= 12; i++) for (let k = 0; k < 12; k++) { wall(h, i * 4000, k * 4000, i * 4000, (k + 1) * 4000, 115); wall(h, k * 4000, i * 4000, (k + 1) * 4000, i * 4000, 115); }
    const t = performance.now(), lv = level(h, h.ground); expect(lv.rooms).toHaveLength(144); expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe("Dach", () => {
  it("rechnet Satteldach mit First, Traufe und Ortgang", () => {
    const h = box(), r = roof(h), F = roofFaces(r); expect(F).toHaveLength(2);
    expect(roofTop(r, { x: 5000, y: 4000 })).toBeCloseTo(2800 + 4150, 3); expect(roofTop(r, { x: 5000, y: -150 })).toBeCloseTo(2800, 3); expect(roofTop(r, { x: 5000, y: -900 })).toBeNull();
    expect(slopeArea(F[0])).toBeCloseTo((10.9 * (4.15 + 0.5)) / Math.cos(Math.PI / 4), 3);
    const E = roofEdges(r), sum = (k: string) => E.filter((e) => e.kind === k).reduce((s, e) => s + e.len, 0) / 1000;
    expect(sum("first")).toBeCloseTo(10.9, 3); expect(sum("traufe")).toBeCloseTo(21.8, 3); expect(sum("ortgang")).toBeCloseTo((4 * 4.65) / Math.cos(Math.PI / 4), 3);
  });
  it.each(["walm", "zelt", "krueppel", "pult", "mansarde", "flach"] as const)("deckt mit %s die ganze Grundfläche", (kind) => {
    const h = box(), r = roof(h, { kind, pitch: kind === "mansarde" ? 65 : kind === "flach" ? 0 : 30 }), F = roofFaces(r), ex = kind === "walm" || kind === "zelt" ? 500 : 300, ey = kind === "flach" ? 300 : 500;
    expect(F.reduce((s, f) => s + Math.abs(polygonArea(f.pts)), 0)).toBeCloseTo((10300 + 2 * ex) * (8300 + 2 * ey), -1);
    for (const f of F) for (const p of f.pts) for (const g of F) expect(faceZ(g, p)).toBeGreaterThan(faceZ(f, p) - 0.01);
  });
  it("lässt den Giebel bis unter das Dach wachsen", () => {
    const h = box(); h.roofs.push(roof(h)); const lv = level(h, h.ground), g = lv.faces.find((f) => f.wall === h.walls[1] && !f.room)!, top = wallTop(h, g.wall, true, g.p0, g.p1);
    expect(top).toHaveLength(3); expect(top[1][1]).toBeCloseTo(2800 + 4150 - 300 / Math.cos(Math.PI / 4), 0);
    expect(underRoof(h, h.ground)({ x: 5000, y: 4000 })).toBeCloseTo(top[1][1], 3);
  });
  it("zählt Fläche unter der Schräge nach Wohnflächenverordnung", () => {
    const h = emptyHouse(); wall(h, 0, 0, 10000, 0); wall(h, 10000, 0, 10000, 8000); wall(h, 10000, 8000, 0, 8000); wall(h, 0, 8000, 0, 0); h.roofs.push(roof(h, { knee: 300, t: 20 }));
    const r = level(h, h.ground).rooms[0], a = livingArea(h, h.ground, r); expect(a / r.area).toBeCloseTo(0.759, 1); expect(a).toBeLessThan(r.area * 0.8);
  });
});

describe("Treppen, Wandaufbau, Datei", () => {
  const it1 = (def: string, w: number, d: number): Item => ({ id: "t", storey: "g", def, x: 0, y: 0, rot: 0, z: 0, w, d, h: 2800 });
  it.each([["treppe-gerade", 1000, 4000], ["treppe-u", 2100, 2800], ["treppe-l", 2600, 2600], ["treppe-wendel", 1800, 1800]] as const)("%s steigt gleichmäßig bis oben", (def, w, d) => {
    const s = stair(it1(def, w, d)); expect(s.rise).toBeGreaterThan(160); expect(s.rise).toBeLessThan(200); expect(s.treads).toHaveLength(s.n - 1);
    s.treads.forEach((t, i) => expect(t.z).toBeCloseTo(s.rise * (i + 1), 6)); expect(s.path.at(-1)!.z).toBe(2800);
  });
  it("schneidet die Treppe aus der Decke darüber", () => { const h = box(); h.storeys.push({ id: "og", name: "OG", h: 2800, slab: 250 }); h.items.push({ ...it1("treppe-gerade", 1000, 4000), storey: h.ground }); expect(floorHoles(h, "og")).toHaveLength(1); expect(floorHoles(h, h.ground)).toHaveLength(0); });
  it("rechnet Steinbedarf und U-Wert", () => {
    expect(perM2(WALL_TYPES.ks175.layers[0].stone!)).toBeCloseTo(16, 0); expect(perM2(WALL_TYPES.backstein115.layers[0].stone!)).toBeCloseTo(48, 0);
    expect(thicknessOf("ks-wdvs")).toBe(365); expect(uValue("ks-wdvs")!).toBeGreaterThan(0.15); expect(uValue("ks-wdvs")!).toBeLessThan(0.24);
  });
  it("speichert und liest dasselbe Gebäude", () => { const h = box(); h.roofs.push(roof(h)); const f = parse(serialize({ house: h, assets: {} })); expect(f.house).toEqual(h); expect(() => parse("{}")).toThrow(); });
  it("legt Punkte auf der Wand richtig ab", () => { const h = box(); expect(onWall(h.walls[0], 1000, 150)).toEqual({ x: 1000, y: 150 }); });
});
