import { describe, expect, it } from "vitest";
import { sub, turn, unit, v3, yawOf, type Ray, type V3 } from "../src/aufmass/geo";
import { intoPage, intoSite, siteOf, standStorey, storeysOf } from "../src/aufmass/site";
import { addLeg, connectHole, emptySurvey, endOf, endSurf, endWithDevice, endWithHole, points, startRun, type Survey } from "../src/aufmass/survey";
import { openOn, updateSurvey } from "../src/aufmass/toPlan";
import { Walk, alignOne, alignTwo, onStorey, storeyAt, type Route } from "../src/aufmass/walk";
import { passThroughs } from "../src/plan/building";
import { makeDevice } from "../src/plan/elements";
import { levelsOf } from "../src/plan/levels";
import { emptyPlanProject, type Opening, type PlanProject, type Wall } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { buildPlan, flattenPlan } from "../src/plan/liveDoc";

const wall = (id: string, x0: number, y0: number, x1: number, y1: number, height: number | null = 2500): Wall => ({ id, type: "wall", shape: "rect", points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], height });
const gap = (id: string, wallId: string, kind: "door" | "window", x: number, y: number, angle: number): Opening => ({ id, type: "opening", kind, wallId, at: { x, y }, angle, width: kind === "door" ? 900 : 1200, height: kind === "door" ? 2100 : 1200, sill: kind === "door" ? 0 : 900, flip: 0 });
/** zwei Räume (innen 4 × 3 m und 3 × 3 m), Außenwand 30 cm, Zwischenwand 12 cm mit Tür, Fenster unten im linken Raum */
function haus(): PlanProject {
  const p = emptyPlanProject(), g = p.pages[0];
  g.elements.push(wall("s", -300, -300, 7420, 0), wall("n", -300, 3000, 7420, 3300), wall("w", -300, 0, 0, 3000), wall("o", 7120, 0, 7420, 3000), wall("m", 4000, 0, 4120, 3000), gap("t", "m", "door", 4000, 1000, 90), gap("f", "s", "window", 2000, 0, 0));
  return p;
}
const ray = (o: V3, p: V3): Ray => ({ o, d: unit(sub(p, o)) });
const eye = v3(1500, 1500, 1500), walk = (at = { x: 1500, y: 1500 }) => new Walk(siteOf(haus().pages[0]), at);
const to = (w: Walk, from: V3, surf: Parameters<Walk["route"]>[1], p: V3, o = eye): Route => { const r = w.route(from, surf, w.hit(ray(o, p))!); if (typeof r === "string") throw new Error(r); return r; };

describe("Standort im Grundriss", () => {
  it("Blick trifft Wand, Boden, Decke und geht durch die offene Tür", () => {
    const w = walk();
    expect(w.indoors).toBe(true); expect(w.top).toBe(2500);
    expect(w.hit(ray(eye, v3(1000, 3000, 2000)))).toMatchObject({ surf: { kind: "wand" }, p: { x: expect.closeTo(1000, -1), y: expect.closeTo(2985, 0), z: expect.closeTo(2000, -1) } });
    expect(w.hit(ray(eye, v3(1500, 2500, 0)))!.surf.kind).toBe("boden");
    expect(w.hit(ray(eye, v3(1500, 2000, 2500)))!.surf.kind).toBe("decke");
    // Tür bei y = 550 … 1450: Der Blick landet an der Außenwand des zweiten Raums
    const far = w.hit(ray(eye, v3(4000, 1200, 1400)))!; expect(far.p.x).toBeCloseTo(7105, 0); expect(far.ring).not.toBe(w.here);
    expect(w.hit(ray(eye, v3(4000, 1200, 2300)))!.p.x).toBeCloseTo(3985, 0);
  });
  it("Ecken und Türkanten, die man sieht; keine hinter Wänden", () => {
    const w = walk(), c = w.corners();
    for (const [x, y] of [[0, 0], [0, 3000], [4000, 0], [4000, 3000]]) expect(c.some((q) => !q.door && Math.hypot(q.p.x - x, q.p.y - y) < 5)).toBe(true);
    expect(c.filter((q) => q.door && Math.abs(q.p.x - 4000) < 5)).toHaveLength(2);
    expect(c.some((q) => q.p.x < -10 || q.p.y < -10)).toBe(false);
    expect(w.pairs()[0]).toHaveLength(2); expect(w.doors()).toHaveLength(1);
  });
  it("zwei Ecken ergeben Standort und Blickrichtung, auch wenn der Punkt nur ungefähr gesetzt war", () => {
    const me = v3(1720, 1310, 0), yaw = 137, A = v3(0, 0, 0), B = v3(4000, 0, 0), cam = (p: V3) => turn(sub(p, me), -yaw);
    const { frame, stretch } = alignTwo(cam(A), cam(B), A, B);
    expect(frame.t.x).toBeCloseTo(me.x, 3); expect(frame.t.y).toBeCloseTo(me.y, 3); expect(stretch).toBeCloseTo(1, 6);
    expect(Math.cos(((frame.yaw - yaw) * Math.PI) / 180)).toBeCloseTo(1, 6);
    expect(alignOne(cam(A), A, { yaw }).t.x).toBeCloseTo(me.x, 3);
    expect(alignOne(cam(A), A, { at: me }).t.y).toBeCloseTo(me.y, 3);
    expect(yawOf(v3(0, 1, 0))).toBe(90);
  });
  it("Leitung läuft von selbst um die Ecke, erst hoch und dann hinüber", () => {
    const w = walk(), a = w.hit(ray(eye, v3(1000, 3000, 100)))!, r = to(w, a.p, a.surf, v3(4000, 2000, 2200));
    expect(r.legs).toHaveLength(3); expect(r.legs[0].to.z).toBeCloseTo(2200, 0); expect(r.legs[1].to.x).toBeCloseTo(3985, 0); expect(r.legs[1].to.y).toBeCloseTo(2985, 0);
    expect(r.legs.every((l) => l.surf.kind === "wand")).toBe(true); expect(r.over).toBeUndefined();
    expect(r.len).toBeCloseTo(2200 - a.p.z + 2985 + 985, -2);
  });
  it("warnt über einer Tür und einem Fenster, nicht darüber", () => {
    const w = walk(), a = w.hit(ray(eye, v3(4000, 2500, 1500)))!;
    expect(to(w, a.p, a.surf, v3(4000, 200, 1500)).over).toBe("Tür");
    const b = w.hit(ray(eye, v3(4000, 2500, 2300)))!; expect(to(w, b.p, b.surf, v3(4000, 200, 2300)).over).toBeUndefined();
    const c = w.hit(ray(eye, v3(500, 0, 1300)))!; expect(to(w, c.p, c.surf, v3(3500, 0, 1300)).over).toBe("Fenster");
  });
  it("anderer Raum: erst durch die Wand; Dicke und Platz dahinter aus dem Plan", () => {
    const w = walk(), a = w.hit(ray(eye, v3(4000, 2500, 2300)))!;
    expect(w.route(a.p, a.surf, w.hit(ray(eye, v3(4000, 1200, 1400)))!)).toBe("raum");
    expect(w.behind(a.p, a.surf.n)).toMatchObject({ thickness: 120, indoors: true });
    const s = w.hit(ray(eye, v3(500, 0, 2200)))!, out = w.behind(s.p, s.surf.n); expect(out.thickness).toBe(300); expect(out.indoors).toBe(false); expect(out.stand.y).toBeLessThan(-800);
  });
  it("Boden und Decke: an der Wand entlang verbunden", () => {
    const w = walk(), r = to(w, v3(1500, 1000, 0), { kind: "boden", n: v3(0, 0, 1) }, v3(1500, 3000, 2000));
    expect(r.legs.map((l) => l.surf.kind)).toEqual(["boden", "wand"]);
    const a = w.hit(ray(eye, v3(1000, 3000, 2000)))!, d = to(w, a.p, a.surf, v3(1020, 1800, 2500)); expect(d.legs.map((l) => l.surf.kind)).toEqual(["wand", "decke"]); expect(d.legs[1].to.x).toBeCloseTo(a.p.x, 3);
  });
  it("ohne Wandhöhe und bei gedrehtem Aufmaß", () => {
    const p = haus(); for (const e of p.pages[0].elements) if (e.type === "wall") e.height = null;
    expect(new Walk(siteOf(p.pages[0]), { x: 1500, y: 1500 }).top).toBeNull();
    const w = new Walk(siteOf(haus().pages[0], 30), intoSite({ x: 1500, y: 1500 }, 30)); expect(w.indoors).toBe(true); expect(w.corners().length).toBeGreaterThan(5);
    expect(intoPage(intoSite({ x: 1500, y: 700 }, 30), 30)).toEqual({ x: 1500, y: 700 });
  });

  /** Leitung im linken Raum, durch die Zwischenwand, rechts bis zum Gerät */
  function gemessen(p: PlanProject): Survey {
    const g = p.pages[0], s: Survey = { ...emptySurvey(), on: true, yaw: 0, sheet: g.id }, w = new Walk(siteOf(g), { x: 1500, y: 1500 }), a = w.hit(ray(eye, v3(1000, 3000, 2200)))!;
    const r = startRun(s, s.rooms[0].id, a.p, a.surf, "aussengeraet"); for (const l of to(w, a.p, a.surf, v3(4000, 2500, 2200)).legs) addLeg(r, l.to, l.surf);
    const n = endSurf(r).n, face = w.onFace(endOf(r), n); r.legs.at(-1)!.to = face; const h = endWithHole(s, r); h.p = face;
    const q = connectHole(s, h.id, "Raum 2", w.behind(face, n).thickness, false, 0), o = v3(5500, 1500, 1500), w2 = new Walk(siteOf(g), o);
    for (const l of to(w2, endOf(q), endSurf(q), v3(6000, 3000, 2200), o).legs) addLeg(q, l.to, l.surf);
    endWithDevice(s, q, "wandgeraet"); return s;
  }
  it("Aufmaß landet auf dem Blatt mit dem Grundriss, Wände und eigene Teile bleiben", () => {
    const p = haus(), g = p.pages[0], before = JSON.stringify(g.elements), s = gemessen(p);
    expect(openOn(p, g.id, s)).toBe(true); expect(updateSurvey(p, g.id, s)).toBe(true);
    expect(p.pages).toHaveLength(1); expect(JSON.stringify(g.elements.filter((e) => e.type === "wall" || e.type === "opening"))).toBe(before);
    expect(g.elements.filter((e) => e.type === "device")).toHaveLength(2); expect(g.elements.some((e) => e.type === "pipe")).toBe(true);
    expect(passThroughs(g).filter((x) => x.kind === "wand")).toHaveLength(1);
    expect(p.bom.manual.find((m) => m.text === "Wanddurchbruch")?.qty).toBe(1);
    // noch einmal schreiben ändert nichts, eine andere Höhe lässt keine alte Ebene zurück
    const once = JSON.stringify(g); updateSurvey(p, g.id, structuredClone(s)); expect(JSON.stringify(g)).toBe(once);
    const n = levelsOf(g).length, t = JSON.parse(JSON.stringify(s)) as Survey; for (const r of t.runs) { r.start.z += 90; r.legs.forEach((l) => (l.to.z += 90)); } t.holes[0].p.z += 90; t.devices.forEach((d) => (d.p.z += 90));
    updateSurvey(p, g.id, t); expect(levelsOf(g)).toHaveLength(n); expect(levelsOf(g).some((l) => l.height === 0)).toBe(true);
  });
  it("Gerät aus dem Plan wird angeschlossen, nicht doppelt gesetzt", () => {
    const p = haus(), g = p.pages[0], d = makeDevice({ x: 1000, y: 2900 }, "wandgeraet", "WG 7"); g.elements.push(d);
    const s: Survey = { ...emptySurvey(), on: true, yaw: 0, sheet: g.id }, w = walk(), a = w.hit(ray(eye, v3(1000, 3000, 2200)))!, r = startRun(s, s.rooms[0].id, a.p, a.surf); r.at = d.id;
    for (const l of to(w, a.p, a.surf, v3(3000, 3000, 2200)).legs) addLeg(r, l.to, l.surf); r.end = { kind: "plan", id: d.id };
    openOn(p, g.id, s); updateSurvey(p, g.id, s);
    const pipes = g.elements.filter((e) => e.type === "pipe"); expect(pipes[0]).toMatchObject({ deviceId: d.id, endDeviceId: d.id }); expect(g.elements.filter((e) => e.type === "device")).toHaveLength(1);
    expect(siteOf(g).marks.map((m) => m.label)).toEqual(["WG 7"]); expect(siteOf(g).lines).toHaveLength(0);
  });
  it("Standort und Aufmaß überstehen Speichern, Öffnen und den gemeinsamen Raum", () => {
    const p = haus(), g = p.pages[0], s = gemessen(p); g.stand = { x: 1500, y: 1500 }; openOn(p, g.id, s); updateSurvey(p, g.id, s);
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0]; expect(back.stand).toEqual({ x: 1500, y: 1500 }); expect(back.survey?.on).toBe(true); expect(back.survey?.runs.map((r) => points(r).length)).toEqual(s.runs.map((r) => points(r).length)); expect(back.camera).toBeUndefined();
    const room = buildPlan(flattenPlan(p, new Map()))!.pages[0]; expect(room.stand).toEqual(g.stand); expect(room.survey?.on).toBe(true);
  });
  it("sehr viele Wände: Der Blick bleibt schnell", () => {
    const p = haus(); for (let i = 0; i < 26_000; i++) { const x = 20_000 + (i % 260) * 300, y = Math.floor(i / 260) * 300; p.pages[0].elements.push(wall(`x${i}`, x, y, x + 200, y + 40, null)); }
    const w = new Walk(siteOf(p.pages[0]), { x: 1500, y: 1500 }), t = performance.now(); for (let i = 0; i < 100; i++) w.hit(ray(eye, v3(1000 + i, 3000, 2000)));
    expect((performance.now() - t) / 100).toBeLessThan(4);
  });
  it("Ebenen des Plans: Höhe rastet am Strich ein und wird nicht wieder geradegezogen", () => {
    const p = haus(), g = p.pages[0]; g.levels = [{ id: "ebene-0", name: "EG", height: 0, color: "#111111", background: null, mmPerPx: null }, { id: "l", name: "Unter der Decke", height: 2300, color: "#1e88e5", background: null, mmPerPx: null }];
    const w = new Walk(siteOf(g), { x: 1500, y: 1500 }); expect(w.levels.map((l) => l.name)).toEqual(["Unter der Decke"]); expect(storeysOf(g)).toHaveLength(1);
    const h = w.aim(ray(eye, v3(3000, 3000, 2240)))!; expect(h.level?.name).toBe("Unter der Decke"); expect(h.p.z).toBe(2300);
    expect(w.aim(ray(eye, v3(3000, 3000, 2000)))!.level).toBeUndefined();
    // gut 2 m weiter und nur 15 cm höher: ohne Ebene bliebe die Leitung auf ihrer Höhe
    const a = w.hit(ray(eye, v3(500, 3000, 2150)))!, r = w.route(a.p, a.surf, h) as Route; expect(r.legs.at(-1)!.to.z).toBe(2300);
  });
  it("Wandflächen haben ihre Türen und Fenster ausgespart", () => {
    const f = walk().seen(), door = f.find((e) => Math.abs(e.a.x - 4000) < 5 && Math.abs(e.b.x - 4000) < 5)!, win = f.find((e) => Math.abs(e.a.y) < 5 && Math.abs(e.b.y) < 5)!;
    expect(door.open).toHaveLength(1); expect(door.open[0].x1 - door.open[0].x0).toBeCloseTo(900, 0); expect(door.open[0]).toMatchObject({ z0: 0, z1: 2100 });
    expect(win.open[0]).toMatchObject({ z0: 900, z1: 2100 });
  });
  it("Stockwerke: jedes hat seine Wände, eine Ebene nur für Leitungen ist keins", () => {
    const p = haus(), g = p.pages[0], lv = (id: string, name: string, height: number) => ({ id, name, height, color: "#111111", background: null, mmPerPx: null });
    g.levels = [lv("ebene-0", "EG", 0), lv("d", "Unter der Decke", 2300), lv("og", "OG", 2800)];
    g.elements.push(...[wall("s2", -300, -300, 7420, 0), wall("n2", -300, 3000, 7420, 3300), wall("w2", -300, 0, 0, 3000), wall("o2", 7120, 0, 7420, 3000)].map((w) => ({ ...w, level: "og" })));
    const site = siteOf(g); expect(site.storeys).toEqual([{ floor: 0, name: "EG", top: 2500 }, { floor: 2800, name: "OG", top: 5300 }]);
    const eg = new Walk(onStorey(site, 0), { x: 1500, y: 1500 }), og = new Walk(onStorey(site, 2800), { x: 1500, y: 1500 });
    expect(eg.doors()).toHaveLength(1); expect(og.doors()).toHaveLength(0); expect(og.top).toBe(5300); expect(eg.top).toBe(2500);
    expect(og.hit(ray(v3(1500, 1500, 4300), v3(7120, 1500, 4300)))!.p.x).toBeCloseTo(7105, 0); // oben ist es ein einziger Raum
    expect(og.corners()[0].p.z).toBe(2800); expect(storeyAt(site, 2700)!.name).toBe("EG"); expect(storeyAt(site, 2800)!.name).toBe("OG");
    g.activeLevel = "d"; expect(standStorey(g)!.name).toBe("EG"); g.stand = { x: 1, y: 2, z: 2800 }; expect(standStorey(g)!.name).toBe("OG");
    expect(parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0].stand).toEqual({ x: 1, y: 2, z: 2800 });
  });
});
