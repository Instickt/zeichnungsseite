import { describe, expect, it } from "vitest";
import { dist, v3, type V3 } from "../src/aufmass/geo";
import { findFov, frontOf, keepOpenings, openingsIn, retilt, type OpeningBox } from "../src/aufmass/openings";
import { fitShot, recast, wallsToMeasure, type Shot } from "../src/aufmass/scale";
import { squareUp, type Shape } from "../src/aufmass/shape";
import { emptySurvey, rescale, startShape, wallKnown } from "../src/aufmass/survey";
import { planPage } from "../src/aufmass/toPlan";
import { rng, shoot, type Panel } from "./aufmassBild";

const RAD = Math.PI / 180;
/** Was das Handy sieht: echte Höhe `eye`, Sensor meldet `bias` Grad zu hoch, Hand zittert um `aim` Grad; die Seite glaubt an 1,40 m und 30 cm Abstand */
function sight(P: [number, number][], me: [number, number], eye: number, bias: number, aim: number, rnd: () => number, h = 2500): Shot {
  const g = () => (rnd() + rnd() + rnd() - 1.5) * 2 * aim * RAD, e0 = 1400, reach = 300;
  const d = P.map(([x, y]) => Math.hypot(x - me[0], y - me[1]) - reach), low = d.map((l) => Math.atan2(eye, l) - bias * RAD + g());
  const pts = P.map(([x, y], i) => { const a = Math.atan2(y - me[1], x - me[0]) + g(), l = e0 / Math.tan(low[i]) + reach; return v3(Math.cos(a) * l, Math.sin(a) * l, 0); });
  return { eye: e0, reach, pts, tops: [{ i: 0, z: e0 + (e0 / Math.tan(low[0])) * Math.tan(Math.atan2(h - eye, d[0]) + bias * RAD + g()) }] };
}
const walls = (P: V3[]) => P.map((p, i) => dist(p, P[(i + 1) % P.length]));
const ROOM: [number, number][] = [[0, 0], [5200, 0], [5200, 3600], [0, 3600]], REAL = [5200, 3600, 5200, 3600];

describe("Maßstab aus einer nachgemessenen Wand", () => {
  it("rechnet ohne Zielfehler Handyhöhe und alle Wände richtig aus", () => {
    const s = sight(ROOM, [2300, 1500], 1580, 0, 0, () => 0.5), f = fitShot(s, { walls: [{ i: 0, mm: 5200 }], height: null })!;
    expect(f.eye).toBeCloseTo(1580, -1); walls(f.pts).forEach((l, i) => expect(Math.abs(l - REAL[i])).toBeLessThan(15)); expect(f.height!).toBeCloseTo(2500, -1.5);
  });
  it("bleibt mit üblichen Fehlern bei etwa 1 % und ist weit genauer als ohne Maß", () => {
    const rnd = rng(3), good: number[] = [], bad: number[] = [];
    for (let k = 0; k < 40; k++) {
      const s = sight(ROOM, [1800 + 1600 * rnd(), 1300 + 1000 * rnd()], 1250 + 350 * rnd(), 2 * rnd() - 1, 0.3, rnd), i = wallsToMeasure(s)[0], f = fitShot(s, { walls: [{ i, mm: REAL[i] }], height: null })!;
      walls(squareUp(f.pts, 18)!).forEach((l, j) => { if (j !== i) good.push(Math.abs(l / REAL[j] - 1)); }); walls(s.pts).forEach((l, j) => bad.push(Math.abs(l / REAL[j] - 1)));
    }
    const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]; expect(mid(good)).toBeLessThan(0.015); expect(mid(bad)).toBeGreaterThan(3 * mid(good));
  });
  it("rechtwinkliger Raum: Die Richtung zur Seite zählt mehr als die Neigung, in der Halle bleibt der Fehler klein", () => {
    const rnd = rng(9), HALL: [number, number][] = [[0, 0], [28000, 0], [28000, 17000], [0, 17000]], L = [28000, 17000, 28000, 17000], one: number[] = [], plain: number[] = [];
    for (let k = 0; k < 40; k++) {
      const s = sight(HALL, [11000 + 6000 * rnd(), 7000 + 3000 * rnd()], 1350 + 250 * rnd(), 0.8 * rnd() - 0.4, 0.2, rnd), f = fitShot(s, { walls: [{ i: 0, mm: L[0] }], height: null }); if (!f?.square) continue;
      const q = walls(f.square); expect(q[0]).toBeCloseTo(L[0], -1); expect(q[0]).toBeCloseTo(q[2], 3); one.push(Math.abs(q[1] / L[1] - 1)); plain.push(Math.abs(walls(squareUp(f.pts, 18) ?? f.pts)[1] / L[1] - 1));
    }
    const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]; expect(one.length).toBeGreaterThan(30); expect(mid(one)).toBeLessThan(0.008); expect(mid(one)).toBeLessThan(mid(plain));
  });
  it("zwei gemessene Wände legen den rechtwinkligen Raum genau fest", () => {
    const rnd = rng(4), s = sight(ROOM, [2300, 1500], 1500, 0.7, 0.3, rnd), f = fitShot(s, { walls: [{ i: 0, mm: 5200 }, { i: 1, mm: 3600 }], height: null })!;
    walls(f.square!).forEach((l, i) => expect(Math.abs(l - REAL[i])).toBeLessThan(5));
  });
  it("Ecken oben an einer hohen Hallendecke gehen auch", () => {
    // Auf dem Kopf gerechnet: `eye` ist der Abstand vom Handy bis zur Decke, hier 6,1 m statt angenommener 1,1 m
    const HALL: [number, number][] = [[0, 0], [24000, 0], [24000, 15000], [0, 15000]], s = { ...sight(HALL, [11000, 7000], 6100, 0, 0, () => 0.5), tops: [] }, f = fitShot(s, { walls: [{ i: 0, mm: 24000 }], height: null })!;
    expect(f.eye).toBeCloseTo(6100, -2); walls(f.square!).forEach((l, i) => expect(Math.abs(l - [24000, 15000, 24000, 15000][i])).toBeLessThan(60));
  });
  it("schlägt keine kurze Wand zum Messen vor", () => {
    const P: [number, number][] = [[0, 0], [4000, 0], [4000, 2500], [3400, 2500], [3400, 3500], [0, 3500]], s = sight(P, [1900, 1700], 1450, 0, 0, () => 0.5);
    expect(wallsToMeasure(s).slice(0, 2)).not.toContain(2); expect([...wallsToMeasure(s)].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("lässt sich ohne Maß und bei unmöglichen Blicken nicht täuschen", () => {
    const s = sight(ROOM, [2300, 1500], 1500, 0, 0, () => 0.5); expect(fitShot(s, { walls: [], height: null })).toBeNull(); expect(recast({ ...s, pts: [v3(90_000, 0, 0)], tops: [] }, 1400, -4)).toBeNull();
    expect(recast(s, s.eye, 0)!.pts[2].x).toBeCloseTo(s.pts[2].x, 6);
  });
  it("vergrößert alles gleichmäßig um einen festen Punkt", () => {
    const s = emptySurvey("Raum 1"), x = startShape(s, s.rooms[0].id, v3(0, 0, 0), true); x.pts = [v3(-1000, 2000, 0), v3(3000, 2000, 0)];
    rescale(s, 1.1, v3(-1000, 2000, 0)); expect(x.pts[0].x).toBe(-1000); expect(dist(x.pts[0], x.pts[1])).toBeCloseTo(4400); expect(s.rooms[0].floor).toBe(0);
    expect(wallKnown(s, s.rooms[0].id, v3(500, 2000, 1800), v3(0, -1, 0))).toBe(true); expect(wallKnown(s, s.rooms[0].id, v3(9000, 2000, 1800), v3(0, -1, 0))).toBe(false);
  });
});

describe("Türen und Fenster", () => {
  const P = ROOM.map(([x, y]) => v3(x, y, 0)), pair = (i: number): [V3, V3] => [P[i], P[(i + 1) % 4]];
  const T: Panel[] = [{ wall: 0, x0: 700, x1: 1580, z0: 0, z1: 2030, tone: 150, frame: 60 }, { wall: 2, x0: 1500, x1: 3000, z0: 900, z1: 2150, tone: 250, frame: 60 }, { wall: 2, x0: 3600, x1: 5000, z0: 0, z1: 1200, tone: 70, out: 400 }];
  const rnd = rng(9), views = [-6, 14].flatMap((pitch) => Array.from({ length: 18 }, (_, k) => { const yaw = k * 20 + 5 * rnd(), a = yaw * RAD; return shoot({ w: 5200, d: 3600, h: 2500, wall: 195 }, T, { x: 2400 + 300 * Math.cos(a), y: 1700 + 300 * Math.sin(a), z: 1450, yaw, pitch: pitch + 6 * rnd() - 3, fov: 69 }, [120, 160], 8, rnd); }));
  const fov = findFov(views, [0, 1, 2, 3].map(pair), 2500);
  it("findet den Blickwinkel der Kamera aus den Bildern", () => expect(Math.abs(fov - 69)).toBeLessThan(4));
  it("findet Tür und Fenster an der richtigen Stelle, eine leere Wand bleibt leer", () => {
    const o = [0, 1, 2, 3].flatMap((i) => openingsIn(frontOf(...pair(i), 2500, views, fov), i)), is = (q: OpeningBox, t: Panel) => [q.x0 - t.x0, q.x1 - t.x1, q.z0 - t.z0, q.z1 - t.z1].every((d) => Math.abs(d) < 130);
    expect(o.map((q) => q.kind)).toEqual(["door", "window"]); expect(is(o[0], T[0])).toBe(true); expect(is(o[1], T[1])).toBe(true);
  });
  it("dreht Bilder beim Berichtigen der Neigung um die waagrechte Achse nach unten", () => {
    const v = retilt({ ...views[0], f: v3(1, 0, 0), r: v3(0, -1, 0), u: v3(0, 0, 1) }, 2, 1500, 300); expect(v.f.z).toBeCloseTo(-Math.sin(2 * RAD)); expect(v.r.y).toBeCloseTo(-1); expect(v.o).toEqual(v3(300, 0, 1500));
  });
  it("kommen als richtige Bauteile in den Plan und wandern mit, wenn eine Wand länger wird", () => {
    const s = emptySurvey("Raum 1"), x: Shape = startShape(s, s.rooms[0].id, v3(2000, 1500, 0)); x.pts = P.map((p) => ({ ...p })); delete x.open; x.height = 2500;
    x.openings = [{ wall: 0, kind: "door", x0: 700, x1: 1580, z0: 0, z1: 2030 }, { wall: 2, kind: "window", x0: 1500, x1: 3000, z0: 900, z1: 2150 }];
    const e = planPage(s, "Aufmaß").page.elements, o = e.filter((q) => q.type === "opening"); expect(o).toHaveLength(2);
    for (const q of o) expect(e.some((w) => w.type === "wall" && w.id === q.wallId)).toBe(true);
    expect(o[0]).toMatchObject({ kind: "door", width: 880, height: 2030, sill: null }); expect(o[1]).toMatchObject({ kind: "window", width: 1500, height: 1250, sill: 900 });
    keepOpenings(x, () => { x.pts[1].x *= 2; x.pts[2].x *= 2; }); expect(x.openings[0].x0).toBeCloseTo(1400);
  });
});

describe("Ecken oben an der Decke", () => {
  it("eine gemessene Wand und der Boden unter einer Wand geben Raum, Raumhöhe und Handyhöhe", () => {
    // Raum 4,0 × 3,5 × 2,6 m, Handy 1,56 m hoch und 30 cm vor dem Körper; gerechnet wird alles kopfüber ab der Decke
    const at = { x: 1700, y: 1500 }, eye = 1560, high = 2600, P = [[0, 0], [4000, 0], [4000, 3500], [0, 3500]].map(([x, y]) => v3(x - at.x, y - at.y, 0)), k = 1100 / (high - eye);
    const seen = P.map((p) => { const d = Math.hypot(p.x, p.y), f = (d - 300) * k + 300; return v3((p.x / d) * f, (p.y / d) * f, 0); });
    // Boden in der Mitte von Wand 0
    const mid = v3((seen[0].x + seen[1].x) / 2, (seen[0].y + seen[1].y) / 2, 0);
    const u = 0.5, dirs = Math.atan2(mid.y, mid.x), dist0 = (1500 / Math.abs(Math.sin(dirs))), drop = (Math.hypot(mid.x, mid.y) - 300) * (eye / (dist0 - 300));
    const r = fitShot({ eye: 1100, reach: 300, pts: seen, tops: [{ i: 0, u, z: 1100 + drop }] }, { walls: [{ i: 0, mm: 4000 }], height: null })!;
    expect(Math.abs(r.eye - (high - eye))).toBeLessThan(25); expect(Math.abs(r.height! - high)).toBeLessThan(60); expect(Math.abs(Math.hypot(r.pts[2].x - r.pts[1].x, r.pts[2].y - r.pts[1].y) - 3500)).toBeLessThan(40);
  });
  it("lässt einen Raum mit schrägen Ecken schräg", () => {
    const P: [number, number][] = [[0, 0], [5200, 0], [6400, 3600], [1200, 3600]], s = sight(P, [2300, 1500], 1500, 0, 0, () => 0.5), t = { walls: [{ i: 0, mm: 5200 }], height: null };
    const f = fitShot(s, t, null)!; expect(f.square).toBeUndefined(); expect(Math.abs(walls(f.pts)[1] - 3795)).toBeLessThan(80); expect(Math.abs(walls(f.pts)[3] - 3795)).toBeLessThan(80);
  });
});
