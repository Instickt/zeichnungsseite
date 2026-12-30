import { describe, expect, it } from "vitest";
import { applyChange, applyErase, attachLoose, findErase, heatSite, insertDevice, insertFloorPlan, insertMain, lengthOf, looseRadiators, placeAt, planFloor, planMain, readGesture, tryOut, wallFace, type HeatSite } from "../src/heizung/sketch";
import { emptyPlanProject, type Opening, type Pipe, type PlanProject, type Wall } from "../src/plan/model";
import { v3 } from "../src/aufmass/geo";
import { emptySurvey } from "../src/aufmass/survey";
import { networkOf } from "../src/plan/network";
import { GROUND_ID } from "../src/plan/levels";
import type { Point } from "../src/viewport";

const P = (x: number, y: number): Point => ({ x, y }), L = GROUND_ID;
const wall = (id: string, x0: number, y0: number, x1: number, y1: number): Wall => ({ id, type: "wall", shape: "rect", points: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], height: 2500 });
// Haus 9 × 8 m: unten Wohnen, oben links Technik, oben rechts Bad. Tür Wohnen–Technik, Tür Wohnen–Bad, Fenster unten
function house(): PlanProject {
  const p = emptyPlanProject(), g = p.pages[0];
  const open = (id: string, kind: "door" | "window", wallId: string, x: number, y: number, angle: number, width: number): Opening => ({ id, type: "opening", kind, wallId, at: P(x, y), angle, width, height: kind === "door" ? 2010 : 1300, sill: kind === "door" ? 0 : 900, flip: 0 });
  g.elements = [wall("u", 0, 0, 9000, 240), wall("o", 0, 7760, 9000, 8000), wall("l", 0, 240, 240, 7760), wall("r", 8760, 240, 9000, 7760), wall("m", 240, 5000, 8760, 5115), wall("t", 4000, 5115, 4115, 7760),
    open("d1", "door", "m", 2000, 5057, 0, 885), open("d2", "door", "m", 6000, 5057, 0, 885), open("f1", "window", "u", 4500, 120, 0, 2000)];
  return p;
}
const sized = <T,>(e: T): T => e, site = (p: PlanProject): HeatSite => heatSite(p.pages[0], L), pipes = (p: PlanProject): Pipe[] => p.pages[0].elements.filter((e): e is Pipe => e.type === "pipe");
const put = (p: PlanProject, at: Point, kind: "heizkoerper" | "heizkreisverteiler", width = kind === "heizkoerper" ? 1000 : 700) => { const s = site(p), x = placeAt(s, wallFace(s, at)!, kind, width)!; applyChange(p, tryOut(p, (q) => { insertDevice(q, L, kind, x, sized); })); return x; };
const inHouse = (Q: Point[]): boolean => Q.every((q) => q.x > 240 && q.x < 8760 && q.y > 240 && q.y < 7760);
const square = (Q: Point[]): boolean => Q.every((p, i) => !i || Math.abs(p.x - Q[i - 1].x) < 0.2 || Math.abs(p.y - Q[i - 1].y) < 0.2);
const devices = (p: PlanProject, kind: string) => p.pages[0].elements.filter((e) => e.type === "device" && e.kind === kind);

describe("Heizung zeichnen: Bewegung erkennen", () => {
  const S = 0.05, wave = (n: number, f: (t: number) => Point) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  it("Tippen, Strich, Kringel, Kritzeln", () => {
    expect(readGesture([P(0, 0), P(60, 40)], S)).toBe("tippen");
    expect(readGesture(wave(30, (t) => P(t * 5000, Math.sin(t * 9) * 120)), S)).toBe("strich");
    expect(readGesture(wave(40, (t) => P(Math.cos(t * 6.6) * 900, Math.sin(t * 6.6) * 700)), S)).toBe("kringel");
    expect(readGesture(wave(60, (t) => P(t * 1200, Math.abs(((t * 5) % 2) - 1) * 900)), S)).toBe("kritzeln");
  });
  it("Strich um eine Ecke ist weder Kringel noch Kritzeln", () => expect(readGesture([...wave(20, (t) => P(t * 4000, 0)), ...wave(20, (t) => P(4000, t * 3000)), ...wave(20, (t) => P(4000 - t * 2500, 3000))], S)).toBe("strich"));
});

describe("Heizung zeichnen: legt sich selbst", () => {
  it("findet die drei Räume und die Seite, auf die man tippt", () => {
    const s = site(house()); expect(s.rooms.length).toBe(3);
    expect(wallFace(s, P(4500, 400))!.n).toEqual({ x: -0, y: 1 }); expect(wallFace(s, P(3000, 4900))!.n.y).toBe(-1);
  });
  it("Heizkörper rückt unters Fenster und nie vor eine Tür", () => {
    const s = site(house()), w = placeAt(s, wallFace(s, P(3900, 300))!, "heizkoerper", 1000)!;
    expect(w.window).toBe(true); expect(w.at).toEqual(P(4500, 330));
    const d = placeAt(s, wallFace(s, P(2000, 4900))!, "heizkoerper", 1000)!;
    expect(Math.abs(d.at.x - 2000)).toBeGreaterThan(442 + 500); expect(d.at.y).toBeLessThan(5000);
  });
  it("Hauptleitung aus grobem Strich: beginnt am Verteiler, bleibt im Haus, geht nicht durch die Tür", () => {
    const p = house(); put(p, P(300, 6500), "heizkreisverteiler");
    const s = site(p), m = planMain(s, [P(7900, 700), P(8300, 4300), P(5200, 4500), P(3400, 4700), P(3200, 5600), P(600, 5400), P(420, 6400)], 400, sized)!;
    expect(m.from.device?.kind).toBe("heizkreisverteiler"); expect(square(m.points)).toBe(true); expect(inHouse(m.points)).toBe(true);
    applyChange(p, tryOut(p, (q) => insertMain(q, L, m, sized)));
    expect(pipes(p).map((e) => [e.kind, e.lane])).toEqual([["heizung-vl", 0], ["heizung-rl", 1]]); expect(pipes(p)[0].deviceId).toBe(devices(p, "heizkreisverteiler")[0].id);
  });
  it("Heizkörper hängt sich an die Hauptleitung, mit T-Stück in Vor- und Rücklauf", () => {
    const p = house(); put(p, P(300, 6500), "heizkreisverteiler");
    const m = planMain(site(p), [P(420, 6400), P(3300, 5400), P(3300, 4700), P(8500, 4600), P(8500, 700)], 400, sized)!;
    applyChange(p, tryOut(p, (q) => insertMain(q, L, m, sized))); const before = networkOf(p.pages[0]).systems.length;
    put(p, P(4500, 300), "heizkoerper"); put(p, P(8700, 2500), "heizkoerper");
    const net = networkOf(p.pages[0]), rad = devices(p, "heizkoerper");
    expect(pipes(p).length).toBe(6); for (const r of rad) expect(pipes(p).filter((e) => e.deviceId === r.id).map((e) => e.kind).sort()).toEqual(["heizung-rl", "heizung-vl"]);
    expect(net.systems.length).toBe(before); expect(net.parts.filter((x) => x.kind === "t-stueck" || x.kind === "abzweig").length).toBeGreaterThanOrEqual(2);
    expect(pipes(p).every((e) => square(e.points) && inHouse(e.points))).toBe(true);
  });
  it("ohne Hauptleitung geht der erste Heizkörper zum Verteiler, der zweite an dessen Leitung", () => {
    const p = house(); put(p, P(300, 6500), "heizkreisverteiler"); put(p, P(4500, 300), "heizkoerper"); put(p, P(7000, 300), "heizkoerper");
    const v = pipes(p).filter((e) => e.kind === "heizung-vl"); expect(v.length).toBe(2); expect(v[0].endDeviceId).toBeTruthy(); expect(v[1].endDeviceId).toBeNull(); expect(lengthOf(v[1].points)).toBeLessThan(5000);
  });
  it("erst Heizkörper, dann Hauptleitung: lose Heizkörper werden angeschlossen", () => {
    const p = house(); put(p, P(4500, 300), "heizkoerper"); put(p, P(8700, 2500), "heizkoerper"); expect(pipes(p).length).toBe(0);
    const m = planMain(site(p), [P(400, 700), P(400, 4600), P(8300, 4700)], 400, sized)!; let n = 0;
    applyChange(p, tryOut(p, (q) => { insertMain(q, L, m, sized); n = attachLoose(q, L, sized); }));
    expect(n).toBe(2); expect(pipes(p).length).toBe(6);
  });
  it("Kringel: Fußbodenheizung mit Weg zum Verteiler, neuer Abstand ersetzt die alte", () => {
    const p = house(); put(p, P(300, 6500), "heizkreisverteiler");
    const run = (gap: number) => { const s = site(p), r = s.rooms.find((q) => q.pts.some((c) => c.x > 8000 && c.y > 7000))!, f = planFloor(s, r, gap)!; applyChange(p, tryOut(p, (q) => insertFloorPlan(q, s, r, f))); return f; };
    const f = run(150); expect(f.feed).toBeGreaterThan(5000); expect(f.feed).toBeLessThan(12000); expect(f.layout.ok).toBe(true);
    const n = pipes(p).length; expect(n).toBe(f.layout.circuits.length * 2); const g = run(200); expect(pipes(p).length).toBe(g.layout.circuits.length * 2);
    expect(p.bom.manual.filter((x) => x.id.endsWith("weg")).length).toBe(1);
  });
  it("Kritzeln: Heizkörper samt eigener Leitung weg, Hauptleitung bleibt", () => {
    const p = house(); put(p, P(300, 6500), "heizkreisverteiler"); const m = planMain(site(p), [P(420, 6400), P(3300, 5400), P(3300, 4700), P(8500, 4600)], 400, sized)!;
    applyChange(p, tryOut(p, (q) => insertMain(q, L, m, sized))); put(p, P(4500, 300), "heizkoerper"); expect(pipes(p).length).toBe(4);
    const x = findErase(site(p), [P(4200, 250), P(4500, 500), P(4600, 250), P(4900, 500)]); expect(x.devices.length).toBe(1);
    applyChange(p, tryOut(p, (q) => applyErase(q, x))); expect(devices(p, "heizkoerper").length).toBe(0); expect(pipes(p).length).toBe(2);
    applyChange(p, tryOut(p, (q) => applyErase(q, findErase(site(q), [P(6800, 4500), P(7000, 5000), P(7100, 4500), P(7300, 5000)])))); expect(pipes(p).length).toBe(0); expect(devices(p, "heizkreisverteiler").length).toBe(1);
  });
});
describe("Heizung zeichnen: spitze Ecken", () => it("Kritzeln mit dem Finger, dicht abgetastet", () => {
  const Z = [P(4000, 250), P(4250, 700), P(4400, 250), P(4650, 700), P(4800, 250), P(5000, 700)], Q = Z.flatMap((q, i) => (i ? Array.from({ length: 6 }, (_, k) => P(Z[i - 1].x + ((q.x - Z[i - 1].x) * (k + 1)) / 6, Z[i - 1].y + ((q.y - Z[i - 1].y) * (k + 1)) / 6)) : [q]));
  expect(readGesture(Q, 0.05)).toBe("kritzeln");
}));

describe("Heizung zeichnen: gesperrte Ebenen", () => it("Kritzeln löscht dort nichts", () => {
  const p = house(), g = p.pages[0], Z = [P(4200, 250), P(4500, 500), P(4600, 250), P(4900, 500)]; put(p, P(300, 6500), "heizkreisverteiler"); put(p, P(4500, 300), "heizkoerper");
  g.layers.rohre.locked = true; let x = findErase(site(p), Z); expect(x.devices.length).toBe(1); expect(x.lines.length).toBe(0);
  g.layers.geraete.locked = true; x = findErase(site(p), Z); expect([x.devices.length, x.lines.length, x.floors.length]).toEqual([0, 0, 0]);
}));
describe("Heizung zeichnen: mehrere Ebenen", () => {
  it("Leitung unten macht einen Heizkörper oben nicht angeschlossen", () => {
    const p = house(), g = p.pages[0]; g.levels = [{ id: L, name: "EG", height: 0 }, { id: "og", name: "OG", height: 2800 }] as never;
    put(p, P(300, 6500), "heizkreisverteiler"); put(p, P(4500, 300), "heizkoerper");
    const d = devices(p, "heizkoerper")[0]; g.elements.push({ ...structuredClone(d), id: "oben", level: "og" } as never);
    expect(looseRadiators(heatSite(g, L)).length).toBe(0); expect(looseRadiators(heatSite(g, "og")).map((x) => x.id)).toEqual(["oben"]);
  });
  it("aufgenommener Raum unten: Fußbodenheizung oben bekommt eigene Kennung und Ebene", () => {
    const p = house(), g = p.pages[0], up = g.elements.map((e) => ({ ...structuredClone(e), id: `o-${e.id}`, level: "og", ...(e.type === "opening" ? { wallId: `o-${e.wallId}` } : {}) }));
    g.levels = [{ id: L, name: "EG", height: 0 }, { id: "og", name: "OG", height: 2800 }] as never; g.elements.push(...(up as never[]));
    g.survey = { ...emptySurvey("Bad"), yaw: 0 }; g.survey.shapes = [{ id: "bad", room: g.survey.rooms[0].id, pts: [[4115, 5115], [8760, 5115], [8760, 7760], [4115, 7760]].map(([x, y]) => v3(x, y, 0)), height: 2500, typed: true, at: v3(6400, 6400, 0) }];
    const run = (level: string) => { const s = heatSite(g, level), r = s.rooms.find((q) => q.pts.some((c) => c.x > 8000 && c.y > 7000))!, f = planFloor(s, r, 200)!; applyChange(p, tryOut(p, (q) => insertFloorPlan(q, s, r, f))); return f.room.id; };
    expect(run(L)).toBe("bad"); const n = pipes(p).length; expect(run("og")).not.toBe("bad");
    expect(pipes(p).length).toBe(2 * n); expect(pipes(p).filter((e) => e.level === "og").length).toBe(n);
  });
});
