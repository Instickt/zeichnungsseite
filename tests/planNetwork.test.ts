import { describe, expect, it } from "vitest";
import { emptyPlanProject, type Pipe, type PlanPage } from "../src/plan/model";
import { makeDevice, makeDuct, makePipe, makePipeFitting } from "../src/plan/elements";
import { applyLinks, buildNetwork, captureLinks, deviceAccepts, mergeLines, setSystemFlow, splitLine } from "../src/plan/network";
import { addLevel } from "../src/plan/levels";
import { computeBom } from "../src/plan/bom";
import { flattenPlan, buildPlan } from "../src/plan/liveDoc";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { lineRuns } from "../src/plan/runs3d";
import { passThroughs } from "../src/plan/building";

const P = (...c: [number, number][]) => c.map(([x, y]) => ({ x, y }));
function setup() { const p = emptyPlanProject(); return { p, pg: p.pages[0] as PlanPage }; }
const pipe = (pts: [number, number][], kind: Pipe["kind"], dim?: [string, number]) => { const e = makePipe(P(...pts), kind); if (dim) { e.dimension = dim[0]; e.diameter = dim[1]; } return e; };

/** Außengerät links, Hauptleitung nach rechts zu WG 1, Abzweig nach oben zu WG 2 */
function split() {
  const { p, pg } = setup();
  const ag = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG 1"), w1 = makeDevice({ x: 10000, y: 0 }, "wandgeraet", "WG 1"), w2 = makeDevice({ x: 5000, y: 4000 }, "wandgeraet", "WG 2");
  const main = pipe([[0, 0], [10000, 0]], "kaelte-fluessig", ["Cu 10×1", 10]);
  main.deviceId = ag.id; main.endDeviceId = w1.id;
  const br = pipe([[5000, 0], [5000, 4000]], "kaelte-fluessig", ["Cu 6×1", 6]);
  br.endDeviceId = w2.id;
  pg.elements.push(ag, w1, w2, main, br);
  return { p, pg, ag, w1, w2, main, br };
}

describe("Leitungsnetz", () => {
  it("erkennt den Abzweig und fasst beide Leitungen zu einem System zusammen", () => {
    const { pg } = split(), n = buildNetwork(pg);
    expect(n.systems).toHaveLength(1);
    expect(n.systems[0].devices.map((d) => d.label).sort()).toEqual(["AG 1", "WG 1", "WG 2"]);
    expect(n.systems[0].open).toHaveLength(0);
    expect(n.parts.map((x) => x.kind)).toEqual(["t-stueck"]);
    expect(n.parts[0].dims).toEqual(["Cu 10×1", "Cu 6×1", "Cu 10×1"]);
  });
  it("berechnet die Fließrichtung vom Außengerät weg und bei der Saugleitung hin", () => {
    const { pg, main, br } = split();
    const f = buildNetwork(pg).flows;
    expect([f.get(main.id)!.flow, f.get(br.id)!.flow, f.get(br.id)!.auto]).toEqual(["forward", "forward", true]);
    main.kind = br.kind = "kaelte-saug";
    const g = buildNetwork(pg).flows;
    expect([g.get(main.id)!.flow, g.get(br.id)!.flow]).toEqual(["backward", "backward"]);
  });
  it("gibt bei Strom, offenen Fällen und Widersprüchen keine Richtung vor", () => {
    const { pg } = setup();
    const a = pipe([[0, 0], [1000, 0]], "trinkwasser"), b = pipe([[1000, 0], [2000, 0]], "trinkwasser");
    pg.elements.push(a, b);
    expect(buildNetwork(pg).flows.size).toBe(0);
    a.flow = "forward";
    expect(buildNetwork(pg).flows.get(b.id)).toMatchObject({ flow: "forward", auto: true });
    b.flow = "backward";
    expect(buildNetwork(pg).systems[0].conflict).toBe(true);
  });
  it("Umkehren gilt für das ganze System", () => {
    const { pg, main, br } = split();
    setSystemFlow(pg, main.id, "backward");
    const f = buildNetwork(pg).flows;
    expect([f.get(main.id)!.flow, f.get(main.id)!.auto, f.get(br.id)!.flow]).toEqual(["backward", false, "backward"]);
  });
  it("verbindet verschiedene Leitungsarten nie, zwei Leitungen am selben Gerät bleiben getrennt", () => {
    const { pg } = setup();
    const ag = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG 1");
    const a = pipe([[0, 0], [3000, 0]], "kaelte-saug"), b = pipe([[0, 0], [0, 3000]], "kaelte-saug"), c = pipe([[3000, 0], [6000, 0]], "kondensat");
    pg.elements.push(ag, a, b, c);
    expect(buildNetwork(pg).systems).toHaveLength(3);
    expect(deviceAccepts("kondensatpumpe", { pipe: "kaelte-saug" })).toBe(false);
    expect(deviceAccepts("lueftungsgeraet", { duct: "zuluft" })).toBe(true);
  });
  it("Reduzierung, Verbinder und Bögen; Strom braucht keine Bögen", () => {
    const { pg } = setup();
    pg.elements.push(pipe([[0, 0], [1000, 0]], "heizung-vl", ["Cu 22×1", 22]), pipe([[1000, 0], [2000, 0]], "heizung-vl", ["Cu 28×1,5", 28]), pipe([[2000, 0], [3000, 0], [3000, 900]], "heizung-vl", ["Cu 28×1,5", 28]), pipe([[0, 5000], [1000, 5000], [1000, 6000]], "elektro"));
    const parts = buildNetwork(pg).parts;
    expect(parts.map((x) => x.kind).sort()).toEqual(["bogen", "reduzierung", "verbinder"]);
    expect(parts.find((x) => x.kind === "reduzierung")!.dims).toEqual(["Cu 28×1,5", "Cu 22×1"]);
  });
  it("Formteil von Hand ersetzt das automatische, gebogenes Rohr hat keine Bögen", () => {
    const { pg, main } = split();
    pg.elements.push(makePipeFitting({ x: 5000, y: 0 }, "abzweig", "kaelte-fluessig"));
    expect(buildNetwork(pg).parts).toHaveLength(0);
    main.points = P([0, 0], [0, -1000], [10000, -1000], [10000, 0]);
    expect(buildNetwork(pg).parts.filter((x) => x.kind === "bogen")).toHaveLength(2);
    main.bent = true;
    expect(buildNetwork(pg).parts.filter((x) => x.kind === "bogen")).toHaveLength(0);
  });
  it("Kreuzung: Höhen entscheiden, wer oben liegt, sonst bleibt es offen", () => {
    const { pg } = setup();
    const a = pipe([[0, 0], [2000, 0]], "kondensat", ["PVC 32", 32]), b = pipe([[1000, -1000], [1000, 1000]], "heizung-vl", ["Cu 28×1,5", 28]);
    pg.elements.push(a, b);
    let x = buildNetwork(pg).crossings;
    expect(x).toHaveLength(1);
    expect([x[0].upper, x[0].gap, x[0].joinable]).toEqual([null, null, false]);
    b.over = [a.id];
    expect(buildNetwork(pg).crossings[0]).toMatchObject({ upper: b.id, source: "hand" });
    a.heights.start = a.heights.end = 2800; b.heights.start = b.heights.end = 2700;
    x = buildNetwork(pg).crossings;
    expect(x[0]).toMatchObject({ upper: a.id, source: "hoehe", gap: 70 });
    b.heights.start = b.heights.end = 2790;
    expect(buildNetwork(pg).crossings[0].gap).toBeLessThan(0);
  });
  it("gleiche Art: Kreuzung lässt sich verbinden", () => {
    const { pg } = setup();
    const a = pipe([[0, 0], [2000, 0]], "heizung-vl"), b = pipe([[1000, -1000], [1000, 1000]], "heizung-vl");
    pg.elements.push(a, b);
    expect(buildNetwork(pg).systems).toHaveLength(2);
    splitLine(pg, a.id, { x: 1000, y: 0 }, "neu");
    const n = buildNetwork(pg);
    expect([n.systems.length, n.crossings.length, n.parts.map((q) => q.kind)]).toEqual([1, 0, ["kreuz"]]);
  });
  it("teilen und zusammenfassen ergibt wieder die alte Leitung", () => {
    const { pg, main, w1 } = split();
    main.heights.start = 0; main.heights.end = 1000;
    const back = splitLine(pg, main.id, { x: 2500, y: 0 }, "hinten")!;
    expect([main.heights.end, back.heights.start, back.endDeviceId, main.endDeviceId]).toEqual([250, 250, w1.id, null]);
    expect(mergeLines(pg, { id: main.id, atStart: false }, { id: "hinten", atStart: true })).toBe(true);
    expect([main.points, main.endDeviceId, main.heights.end]).toEqual([P([0, 0], [10000, 0]), w1.id, 1000]);
  });
});

describe("Angeschlossenes geht mit", () => {
  it("Gerät verschoben: Leitungsende und Abzweig wandern mit", () => {
    const { pg, ag, main, br } = split();
    const links = captureLinks(pg);
    ag.at = { x: 0, y: 1000 };
    applyLinks(pg, links, new Set([ag.id]));
    expect(main.points).toEqual(P([0, 1000], [10000, 0]));
    expect(br.points[0]).toEqual({ x: 5000, y: 500 });
  });
  it("Abzweigleitung verschoben: ihr Ende gleitet auf der Hauptleitung, das Geräteende bleibt", () => {
    const { pg, main, br } = split();
    const links = captureLinks(pg);
    for (let i = 0; i < 3; i++) { br.points = br.points.map((q) => ({ x: q.x + 500, y: q.y + 100 })); applyLinks(pg, links, new Set([br.id])); }
    expect(br.points).toEqual(P([6500, 0], [5000, 4000]));
    expect(main.points).toEqual(P([0, 0], [10000, 0]));
  });
  it("gemeinsames Ende gezogen: beide Leitungen bleiben verbunden; Abzweigende lässt sich abziehen", () => {
    const { pg } = setup();
    const a = pipe([[0, 0], [1000, 0]], "heizung-vl"), b = pipe([[1000, 0], [2000, 0]], "heizung-vl");
    pg.elements.push(a, b);
    let links = captureLinks(pg);
    a.points[1] = { x: 1000, y: 400 };
    applyLinks(pg, links, new Set([a.id]), [{ id: a.id, atStart: false }]);
    expect(b.points[0]).toEqual({ x: 1000, y: 400 });
    const s = split();
    links = captureLinks(s.pg);
    s.br.points[0] = { x: 5000, y: 900 };
    applyLinks(s.pg, links, new Set([s.br.id]), [{ id: s.br.id, atStart: true }]);
    expect(s.br.points[0]).toEqual({ x: 5000, y: 900 });
    expect(s.main.points).toEqual(P([0, 0], [10000, 0]));
  });
  it("Steigleitung bleibt senkrecht, auch wenn die untere Leitung verschoben wird", () => {
    const { pg } = setup();
    addLevel(pg, 3000);
    const up = pg.activeLevel!;
    const a = pipe([[0, 0], [1000, 0]], "heizung-vl"), b = pipe([[1000, 0], [1000, 2000]], "heizung-vl");
    b.level = up; b.join = { id: a.id, atStart: false };
    pg.elements.push(a, b);
    const n = buildNetwork(pg);
    expect(n.systems).toHaveLength(1);
    expect(n.changes.map((c) => [c.kind, c.from, c.to])).toEqual([["steigleitung", 0, 3000]]);
    expect(n.parts.filter((x) => x.riser).map((x) => x.count)).toEqual([2]);
    const links = captureLinks(pg);
    a.points = a.points.map((q) => ({ x: q.x, y: q.y + 500 }));
    applyLinks(pg, links, new Set([a.id]));
    expect(b.points).toEqual(P([1000, 500], [1000, 2000]));
  });
});

describe("Schräge und senkrechte Stücke aus dem Kamera-Aufmaß", () => {
  /** waagrecht auf 0 → senkrecht auf 2 m → 45° auf 3 m */
  function survey() {
    const { pg } = setup();
    const a = pipe([[0, 0], [1000, 0]], "kaelte-saug", ["Cu 18×1", 18]), v = pipe([[1000, 0], [1000, 0]], "kaelte-saug", ["Cu 18×1", 18]), s = pipe([[1000, 0], [2000, 0]], "kaelte-saug", ["Cu 18×1", 18]);
    a.heights.start = a.heights.end = 0;
    v.slope = s.slope = true; v.heights.start = 0; v.heights.end = 2000; s.heights.start = 2000; s.heights.end = 3000;
    v.join = { id: a.id, atStart: false }; s.join = { id: v.id, atStart: false };
    pg.elements.push(a, v, s);
    return { pg, a, v, s };
  }
  it("bilden ein System mit wirklicher Länge, Bögen nach dem Winkel im Raum und ohne Höhensprung", () => {
    const n = buildNetwork(survey().pg);
    expect(n.systems).toHaveLength(1);
    expect(n.systems[0].length).toBeCloseTo(3000 + Math.SQRT2 * 1000, 3);
    expect(n.systems[0].open).toHaveLength(2);
    expect(n.parts.map((p) => [p.kind, p.angle])).toEqual([["bogen", 90], ["bogen", 45]]);
    expect(n.changes.map((c) => c.kind)).toEqual(["gefaelle", "gefaelle"]);
  });
  it("senkrechtes Stück mit freiem oberen Ende hat dort ein offenes Ende, nichts verbindet sich mit der falschen Höhe", () => {
    const { pg, v, s } = survey();
    pg.elements = pg.elements.filter((e) => e !== s);
    const b = pipe([[1000, 0], [1000, 900]], "kaelte-saug");
    b.heights.start = b.heights.end = 2000;
    expect(buildNetwork(pg).nodeOf(v.id, false)!.open).toBe(true);
    pg.elements.push(b);
    const n = buildNetwork(pg);
    expect(n.nodeOf(b.id, true)).toBe(n.nodeOf(v.id, false));
    expect(n.nodeOf(b.id, true)).not.toBe(n.nodeOf(v.id, true));
  });
  it("senkrechtes Stück bleibt beim Verschieben senkrecht und die 3D-Höhen stimmen", () => {
    const { pg, a, v, s } = survey();
    const links = captureLinks(pg);
    a.points = a.points.map((q) => ({ x: q.x, y: q.y + 500 }));
    applyLinks(pg, links, new Set([a.id]));
    expect([v.points, s.points]).toEqual([P([1000, 500], [1000, 500]), P([1000, 500], [2000, 0])]);
    expect(lineRuns(pg).map((r) => r.points.map((q) => q.z))).toEqual([[0, 0], [0, 2000], [2000, 3000]]);
  });
});

describe("Speichern, gemeinsam arbeiten, Stückliste", () => {
  it("neue Angaben überstehen Datei und Live-Raum; alte Pläne bleiben unverändert", () => {
    const { p, pg, main, br } = split();
    main.system = "Kälte 1"; main.over = [br.id]; main.bent = true; pg.passGap = 20;
    const d = makeDuct(P([0, 9000], [3000, 9000]), "zuluft", "round");
    d.deviceId = pg.elements[0].id;
    pg.elements.push(d, makePipeFitting({ x: 5000, y: 0 }, "endkappe", "kaelte-fluessig"));
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project;
    expect(back.pages[0].elements.find((e) => e.id === main.id)).toMatchObject({ system: "Kälte 1", over: [br.id], bent: true });
    expect(back.pages[0].elements.find((e) => e.id === d.id)).toMatchObject({ deviceId: pg.elements[0].id });
    expect(back.pages[0].elements.at(-1)).toMatchObject({ kind: "endkappe", pipeKind: "kaelte-fluessig" });
    expect(back.pages[0].passGap).toBe(20);
    const live = buildPlan(flattenPlan(p, new Map()))!;
    expect(live.pages[0].elements).toEqual(back.pages[0].elements);
    expect(live.pages[0].passGap).toBe(20);
    const old = split(), again = parsePlan(serializePlan({ project: old.p, assets: {} })).project.pages[0];
    for (const k of ["system", "over", "bent", "passGap"]) expect(JSON.stringify(again)).not.toContain(`"${k}"`);
  });
  it("Formteile stehen mit Maß in der Stückliste, offene Maße bleiben offen", () => {
    const { p, br } = split();
    let r = computeBom(p).find((x) => x.text.startsWith("T-Stück"))!;
    expect([r.qty, r.spec, r.status]).toEqual([1, "Cu 10×1 / Cu 6×1 / Cu 10×1", "auto"]);
    br.dimension = ""; br.diameter = null;
    r = computeBom(p).find((x) => x.text.startsWith("T-Stück"))!;
    expect([r.spec, r.status]).toEqual(["Cu 10×1 / offen / Cu 10×1", "offen"]);
  });
  it("Durchbruch: Leitung mit Gefälle trifft die Wand in der richtigen Höhe", () => {
    const { pg } = setup();
    const a = pipe([[0, 0], [2000, 0]], "kondensat");
    a.heights.start = 2000; a.heights.end = 1000;
    pg.elements.push({ id: "w", type: "wall", shape: "rect", points: P([950, -500], [1050, -500], [1050, 500], [950, 500]), height: 2500 }, a);
    const x = passThroughs(pg);
    expect(x).toHaveLength(1);
    expect(x[0].z).toBeCloseTo(1500, 3);
  });
});
