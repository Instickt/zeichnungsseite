import { describe, expect, it } from "vitest";
import { DAIKIN_VRV4 } from "../src/plan/vrv";
import { makeDevice } from "../src/plan/elements";
import { strandLength } from "../src/plan/levels";
import { emptyPlanProject, type Pipe, type PlanPage } from "../src/plan/model";
import { networkOf } from "../src/plan/network";
import { smartRoute } from "../src/plan/smartRoute";
import { angleOf, buildSmart, runOf, cutAt, trunkOf, vrvBranch, wayLength, type SmartPlan } from "../src/plan/smartBuild";
import { indoorsAt, routeOf } from "../src/plan/trunk";

function setup() {
  const p = emptyPlanProject(), pg: PlanPage = p.pages[0];
  pg.calibration = { mmPerPx: 1, method: "blank", note: "" } as never;
  const out = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG"), a = makeDevice({ x: 10000, y: 3000 }, "wandgeraet", "IG 1"), b = makeDevice({ x: 6000, y: 3000 }, "wandgeraet", "IG 2");
  pg.elements.push(out, a, b);
  return { p, pg, out, a, b };
}
const way = (unit: string, points: [number, number][], o: object = {}) => ({ unit, points: points.map(([x, y]) => ({ x, y })), joins: false, height: null, jump: null, ...o });

describe("Smart Assistent: Leitungen anlegen", () => {
  it("teilt einen Weg an der richtigen Stelle", () => { const c = cutAt([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 500 }], 1200); expect(c.at).toEqual({ x: 1000, y: 200 }); expect(c.a.length).toBe(3); expect(c.b.length).toBe(2); });
  it("Single-Split mit Höhensprung: drei Stücke, richtige Länge, am Gerät angeschlossen", () => {
    const { p, pg, out, a } = setup(), plan: SmartPlan = { out: out.id, height: 300, twin: true, cond: true, elec: true, duct: true, ways: [way(a.id, [[10000, 3000], [10000, 0], [0, 0]], { height: 2300, jump: 12000 })] };
    const [id] = buildSmart(p, plan), main = pg.elements.find((e) => e.id === id) as Pipe;
    expect(strandLength(pg, main)).toBeCloseTo(15000, 3); expect(wayLength(plan, plan.ways[0])).toBeCloseTo(15000, 3);
    expect(pg.elements.filter((e) => e.type === "pipe" && e.kind === "kaelte-saug").length).toBe(3);
    expect(pg.elements.filter((e) => e.type === "pipe" && e.kind === "kaelte-fluessig" && e.twin).length).toBe(3);
    expect(indoorsAt(pg, out).map((d) => d.id)).toEqual([a.id]);
    expect(networkOf(pg).systems.filter((s) => s.family.startsWith("rohr|kaelte")).length).toBe(2);
  });
  it("Multisplit: Die zweite Leitung läuft neben der ersten mit und zählt den ganzen Weg", () => {
    const { p, pg, out, a, b } = setup(), plan: SmartPlan = { out: out.id, height: 300, twin: true, cond: true, elec: true, duct: true, ways: [way(a.id, [[10000, 3000], [10000, 0], [0, 0]], { height: 2300, jump: 12000 }), way(b.id, [[6000, 3000], [6000, 0]], { height: 2300, joins: true })] };
    const ids = buildSmart(p, plan), second = pg.elements.find((e) => e.id === ids[1]) as Pipe;
    expect(routeOf(pg, second)?.device?.id).toBe(out.id); expect(routeOf(pg, second)!.length).toBeCloseTo(8000, 3);
    expect(wayLength(plan, plan.ways[1])).toBeCloseTo(11000, 3);
    expect(indoorsAt(pg, out).length).toBe(2); expect((pg.elements.find((e) => e.id === out.id) as { units?: number }).units).toBe(2);
    // Kanal auch am eigenen Stück der zweiten Leitung, auf der gemeinsamen Strecke nur einmal
    expect(pg.elements.filter((e) => e.type === "duct").length).toBe(4);
  });
  it("Ebene im ersten Stock: Höhen ab deren Boden", () => {
    const { p, pg, out, a } = setup(); pg.levels = [{ id: "eg", name: "EG", height: 0 }, { id: "og", name: "OG", height: 3000 }] as never; out.level = a.level = "og";
    buildSmart(p, { out: out.id, height: 300, level: "og", twin: true, cond: false, elec: false, duct: false, ways: [way(a.id, [[10000, 3000], [10000, 0], [0, 0]], { height: 2300, jump: 12000 })] });
    const g = pg.elements.filter((e): e is Pipe => e.type === "pipe" && e.kind === "kaelte-saug"); expect(g.map((e) => [e.heights.start, e.heights.end])).toEqual([[5300, 5300], [5300, 3300], [3300, 3300]]); expect(strandLength(pg, g[0])).toBeCloseTo(15000, 3);
  });
  it("schräg statt senkrecht: Stücke an der Ecke geteilt, wirkliche Länge, Höhe durchgehend", () => {
    const { p, pg, out, a } = setup(), run = runOf(2000, 45); expect(run).toBeCloseTo(2000, 6); expect(angleOf(2000, run)).toBeCloseTo(45, 6);
    const plan: SmartPlan = { out: out.id, height: 300, twin: true, cond: true, elec: false, duct: false, ways: [way(a.id, [[10000, 3000], [10000, 0], [0, 0]], { height: 2300, jump: 2000, run })] };
    const [id] = buildSmart(p, plan), g = pg.elements.filter((e): e is Pipe => e.type === "pipe" && e.kind === "kaelte-saug");
    expect(g.map((e) => [e.heights.start, e.heights.end])).toEqual([[2300, 2300], [2300, 1300], [1300, 300], [300, 300]]); expect(g.filter((e) => e.slope).every((e) => e.points.length === 2)).toBe(true);
    expect(strandLength(pg, pg.elements.find((e) => e.id === id) as Pipe)).toBeCloseTo(11000 + Math.hypot(2000, 2000), 3); expect(wayLength(plan, plan.ways[0])).toBeCloseTo(11000 + Math.hypot(2000, 2000), 3);
    expect(networkOf(pg).systems.length).toBe(3); expect(indoorsAt(pg, out).length).toBe(1);
  });
  it("Höhe offen: eine Leitung ohne erfundene Höhe", () => {
    const { p, pg, out, a } = setup(), [id] = buildSmart(p, { out: out.id, height: null, twin: false, cond: false, elec: false, duct: false, ways: [way(a.id, [[10000, 3000], [0, 3000], [0, 0]])] });
    expect((pg.elements.find((e) => e.id === id) as Pipe).heights).toEqual(expect.objectContaining({ start: null, end: null }));
  });
});

describe("Smart Assistent: VRV", () => {
  it("Hauptstrang in Stücken mit Größen, Abzweigsätze, alle Geräte an einem System", () => {
    const { p, pg, out, a, b } = setup();
    const plan: SmartPlan = { out: out.id, height: 300, twin: true, cond: true, elec: true, duct: false, vrv: { series: DAIKIN_VRV4, hp: 8, index: { [a.id]: 100, [b.id]: 63 } }, ways: [way(a.id, [[10000, 3000], [10000, 0], [0, 0]], { height: 2300, jump: 12000 }), way(b.id, [[6000, 3000], [6000, 0]], { joins: true, height: 2500 })] };
    buildSmart(p, plan);
    const gas = pg.elements.filter((e): e is Pipe => e.type === "pipe" && e.kind === "kaelte-saug");
    expect(gas.map((e) => e.dimension)).toEqual(['5/8"', '3/4"', '3/4"', '3/4"', '5/8"', '5/8"']);
    expect(gas.every((e) => !e.along && !e.twin)).toBe(true); expect(strandLength(pg, gas[0])).toBeCloseTo(15000, 3);
    const f = pg.elements.filter((e) => e.type === "fitting"); expect(f.length).toBe(1); expect(f[0]).toMatchObject({ dimension: "KHRQ22M29T9", at: { x: 6000, y: 0 } });
    expect(indoorsAt(pg, out).length).toBe(2); expect(networkOf(pg).systems.map((s) => s.devices.length)).toEqual([3, 3, 3, 3]);
  });
  it("Innengerät neben dem Außengerät: geht trotzdem vom Hauptstrang ab, ein System, kein doppeltes T-Stück", () => {
    const { p, pg, out, a, b } = setup(); b.at = { x: 0, y: 1000 }; a.at = { x: 10000, y: 0 };
    const first = way(a.id, [[10000, 0], [0, 0]], { height: 2300, jump: 6000 }), r = smartRoute({ from: b.at, to: out.at, walls: [], clear: 90, trunk: trunkOf(first, 300), mustJoin: true })!;
    expect(r.joins).toBe(true);
    buildSmart(p, { out: out.id, height: 300, twin: true, cond: true, elec: true, duct: false, vrv: { series: DAIKIN_VRV4, hp: 8, index: { [a.id]: 100, [b.id]: 63 } }, ways: [first, { ...way(b.id, []), points: r.points, joins: r.joins, height: 2300, jump: null }] });
    const net = networkOf(pg), cold = net.systems.filter((s) => s.family.startsWith("rohr|kaelte")); expect(cold.map((s) => s.devices.length)).toEqual([3, 3]);
    expect(net.parts.filter((x) => (x.kind === "t-stueck" || x.kind === "abzweig") && x.line.type === "pipe" && x.line.kind.startsWith("kaelte"))).toEqual([]);
  });
  it("Abzweiger nie in der Wand, Abgänge laufen nicht in ihr entlang", () => {
    const wall = { P: [{ x: 4900, y: -5000 }, { x: 5100, y: -5000 }, { x: 5100, y: 5000 }, { x: 4900, y: 5000 }], t: 200, holes: [] }, main = [{ x: 10000, y: 0 }, { x: 0, y: 0 }], ends: { x: number; y: number }[] = [];
    for (const y of [1000, 2000, 3000]) {
      const P = vrvBranch({ from: { x: 6000, y }, walls: [wall], clear: 90 }, main, 10000, ends)!, e = P[P.length - 1]; ends.push(e);
      expect(e.y).toBe(0); expect(e.x < 4700 || e.x > 5300).toBe(true); expect(P.every((q, i) => !i || !(q.x > 4900 && q.x < 5100 && P[i - 1].x === q.x))).toBe(true);
    }
    const xs = ends.map((e) => e.x).sort((a, b) => a - b); expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(499); expect(xs[2] - xs[1]).toBeGreaterThanOrEqual(499);
  });
  it("Innengerät direkt am Hauptstrang bekommt auch einen Abzweiger", () => {
    const P = vrvBranch({ from: { x: 6000, y: 0 }, walls: [], clear: 90 }, [{ x: 10000, y: 0 }, { x: 0, y: 0 }], 10000, [{ x: 6000, y: 0 }])!;
    expect(Math.abs(P[P.length - 1].x - 6000)).toBeGreaterThanOrEqual(499); expect(P[P.length - 1].y).toBe(0);
  });
});
