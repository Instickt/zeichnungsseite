import { describe, expect, it } from "vitest";
import { drills, setDrillBit } from "../src/plan/drillPlan";
import { makeDuct, makePipe } from "../src/plan/elements";
import { rectFromCorners } from "../src/plan/building";
import { addLevel } from "../src/plan/levels";
import { lineSizeText, numberedPasses } from "../src/plan/netDraw";
import { emptyPlanProject, type Opening, type PlanPage, type Wall } from "../src/plan/model";
import { buildPlan, flattenPlan } from "../src/plan/liveDoc";
import { parsePlan, serializePlan } from "../src/plan/storage";

const w = (id: string, a: number, b: number, c: number, d: number, extra: Partial<Wall> = {}): Wall => ({ id, type: "wall", shape: "rect", points: rectFromCorners({ x: a, y: b }, { x: c, y: d }), height: 2500, ...extra }) as Wall;
/** Haus 6 × 5 m außen, Wände 24 cm; die Südwand läuft durch, Ost und West stoßen von innen an */
const house = (): Wall[] => [w("s", 0, 0, 6000, 240), w("n", 0, 4760, 6000, 5000), w("we", 0, 240, 240, 4760), w("o", 5760, 240, 6000, 4760)];
const page = (...more: PlanPage["elements"]): PlanPage => { const p = emptyPlanProject().pages[0]; p.elements.push(...more); return p; };
const pipe = (x: number) => makePipe([{ x, y: 1500 }, { x, y: -500 }], "kaelte-saug");

describe("Bohrplan", () => {
  it("innen bis zur Raumecke, außen bis zur Hausecke, links und rechts vertauscht", () => {
    const { list, skipped } = drills(page(...house(), pipe(1500)));
    expect(skipped).toHaveLength(0);
    expect(list).toHaveLength(1);
    const [i, a] = list[0].sides;
    expect([i.name, a.name]).toEqual(["Von innen", "Von außen"]);
    // innen schaut man nach Süden: rechts liegt Westen
    expect(i.right).toBeCloseTo(1260); expect(i.left).toBeCloseTo(4260);
    expect(a.left).toBeCloseTo(1500); expect(a.right).toBeCloseTo(4500);
    expect(list[0].thickness).toBeCloseTo(240);
  });
  it("gleiches Ergebnis, egal wie herum Wand und Leitung gezeichnet sind", () => {
    const rev = makePipe([{ x: 1500, y: -500 }, { x: 1500, y: 1500 }], "kaelte-saug");
    const [i] = drills(page(...house().map((x) => ({ ...x, points: [...x.points].reverse() })), rev)).list[0].sides;
    expect(i.name).toBe("Von innen"); expect(i.right).toBeCloseTo(1260); expect(i.left).toBeCloseTo(4260);
  });
  it("Wand aus zwei Stücken zählt als eine, eine Zwischenwand ist die Ecke", () => {
    const [, ...rest] = house(), split = [w("s1", 0, 0, 2000, 240), w("s2", 2000, 0, 6000, 240)];
    const s = drills(page(...split, ...rest, pipe(1500))).list[0].sides;
    expect(s[0].left).toBeCloseTo(4260); expect(s[1].right).toBeCloseTo(4500);
    const z = drills(page(...house(), w("z", 3000, 240, 3115, 4760), pipe(1500))).list[0].sides;
    expect(z[0].left).toBeCloseTo(1500); expect(z[1].right).toBeCloseTo(4500);
  });
  it("Fenster steht auf jeder Seite an der richtigen Stelle", () => {
    const win = { id: "f", type: "opening", kind: "window", wallId: "s", at: { x: 3000, y: 0 }, angle: 0, width: 1000, height: 1200, sill: 900, flip: 0 } as Opening;
    const [i, a] = drills(page(...house(), win, pipe(1500))).list[0].sides;
    expect(a.openings[0].from).toBeCloseTo(1000); expect(a.openings[0].to).toBeCloseTo(2000);
    expect(i.openings[0].from).toBeCloseTo(-2000); expect(i.openings[0].to).toBeCloseTo(-1000);
  });
  it("schräge Wand: gemessen wird entlang der Wand", () => {
    const r = (p: { x: number; y: number }) => ({ x: (p.x - p.y) * Math.SQRT1_2, y: (p.x + p.y) * Math.SQRT1_2 });
    const turned = house().map((x) => ({ ...x, points: x.points.map(r) }));
    const [i, a] = drills(page(...turned, makePipe([r({ x: 1500, y: 1500 }), r({ x: 1500, y: -500 })], "kaelte-saug"))).list[0].sides;
    expect(i.right).toBeCloseTo(1260); expect(a.left).toBeCloseTo(1500);
  });
  it("Höhe zählt ab dem Fußboden der Ebene", () => {
    const p = page(), up = addLevel(p, 3000);
    if ("error" in up) throw new Error(up.error);
    const l = pipe(1500); l.level = up.level.id; l.heights = { ...l.heights, start: 5200, end: 5200 };
    p.elements.push(...house().map((x) => ({ ...x, level: up.level.id })), l);
    const d = drills(p).list[0];
    expect(d.sides[0].height).toBeCloseTo(2200);
    // ohne eingetragene Höhe gibt es kein Maß
    l.heights = { ...l.heights, start: null, end: null };
    expect(drills(p).list[0].sides[0].height).toBeNull();
  });
  it("Wände aus der Kamera bekommen keine Maße, der Bohrer bleibt gespeichert", () => {
    const pr = emptyPlanProject(), p = pr.pages[0];
    p.elements.push(...house(), pipe(1500));
    p.drillBits = { [drills(p).list[0].key]: 65, falsch: -1 };
    const pg = parsePlan(serializePlan({ project: pr, assets: {} })).project.pages[0];
    expect(drills(pg).list[0].bit).toBe(65);
    expect(Object.keys(pg.drillBits!)).toHaveLength(1);
  });
  it("Leitung geht zweimal durch dieselbe Wand: zwei Löcher mit eigenem Bohrer", () => {
    const l = makePipe([{ x: 1500, y: 1500 }, { x: 1500, y: -500 }, { x: 4000, y: -500 }, { x: 4000, y: 1500 }], "kaelte-saug");
    const { list } = drills(page(...house(), l));
    expect(list).toHaveLength(2);
    expect(new Set(list.map((d) => d.key)).size).toBe(2);
    expect(list[1].sides[1].left).toBeCloseTo(4000);
  });
  it("Leitung geht schräg durch die Wand: jede Seite hat ihre eigene Stelle", () => {
    // 45 Grad: innen (y = 240) bei x = 1740, außen (y = 0) bei x = 1500
    const [i, a] = drills(page(...house(), makePipe([{ x: 2500, y: 1000 }, { x: 1000, y: -500 }], "kaelte-saug"))).list[0].sides;
    expect(i.right).toBeCloseTo(1500); expect(a.left).toBeCloseTo(1500);
    const d = drills(page(...house(), makePipe([{ x: 2500, y: 1000 }, { x: 1000, y: -500 }], "kaelte-saug"))).list[0];
    expect(d.slant).toBeCloseTo(240);
    expect(drills(page(...house(), pipe(1500))).list[0].slant).toBe(0);
  });
  it("Knick in der Wand und Gefälle: Stelle und Höhe gelten für die jeweilige Wandseite", () => {
    const l = makePipe([{ x: 1500, y: 1120 }, { x: 1500, y: 120 }, { x: 1400, y: 120 }, { x: 1400, y: -780 }], "kaelte-saug");
    l.heights = { ...l.heights, start: 2200, end: 2000 };
    const d = drills(page(...house(), l)).list[0], [i, a] = d.sides;
    expect(i.right).toBeCloseTo(1260); expect(a.left).toBeCloseTo(1400); expect(d.slant).toBeCloseTo(100);
    expect(i.height).toBeCloseTo(2200 - 200 * 880 / 2000); expect(a.height).toBeCloseTo(2200 - 200 * 1220 / 2000);
  });
  it("zwei Leitungen treffen sich in der Wand: ein Loch mit Maßen auf beiden Seiten", () => {
    const { list, skipped } = drills(page(...house(), makePipe([{ x: 1500, y: 1500 }, { x: 1500, y: 120 }], "kaelte-saug"), makePipe([{ x: 1500, y: 120 }, { x: 1500, y: -500 }], "kaelte-saug")));
    expect(skipped).toHaveLength(0); expect(list).toHaveLength(1);
    expect(list[0].sides[1].left).toBeCloseTo(1500);
  });
  it("dickes Rohr ohne eingetragene Höhe: Höhe bleibt offen", () => {
    const l = pipe(1500); l.diameter = 200;
    expect(drills(page(...house(), l)).list[0].sides.map((s) => s.height)).toEqual([null, null]);
    l.heights = { ...l.heights, start: 30, end: 30 };
    expect(drills(page(...house(), l)).list[0].sides[0].height).toBeCloseTo(30);
  });
  it("fällt eines von zwei Löchern weg, erbt das andere dessen Bohrer nicht", () => {
    const l = makePipe([{ x: 1500, y: 1500 }, { x: 1500, y: -500 }, { x: 4000, y: -500 }, { x: 4000, y: 1500 }], "kaelte-saug"), p = page(...house(), l);
    setDrillBit(p, drills(p).list[0], 65); setDrillBit(p, drills(p).list[1], 40);
    expect(drills(p).list.map((d) => d.bit)).toEqual([65, 40]);
    l.points[0] = { x: 1500, y: -300 };
    expect(drills(p).list.map((d) => d.bit)).toEqual([null]);
    setDrillBit(p, drills(p).list[0], 40);
    expect(Object.values(p.drillBits!)).toEqual([40]);
    setDrillBit(p, drills(p).list[0], null);
    expect(p.drillBits).toBeUndefined();
  });
  it("Leitungen treffen sich in der Wand: eine fremde Leitung in anderer Höhe zählt nicht mit", () => {
    const h = (l: ReturnType<typeof makePipe>, z: number | null) => ({ ...l, heights: { ...l.heights, start: z, end: z } });
    const a = h(makePipe([{ x: 1500, y: 1500 }, { x: 1500, y: 120 }], "kaelte-saug"), 2000), b = makePipe([{ x: 1500, y: 120 }, { x: 1500, y: -500 }], "kaelte-saug");
    const other = h(makePipe([{ x: 1500, y: 120 }, { x: 1500, y: -900 }], "kaelte-saug"), 5000);
    expect(drills(page(...house(), other, a, h(b, 2000))).list[0].sides.map((s) => s.height)).toEqual([2000, 2000]);
    // zweites Stück ohne Höhe: nur diese Seite bleibt offen
    expect(drills(page(...house(), a, b)).list[0].sides.map((s) => s.height)).toEqual([2000, null]);
  });
  it("gemeinsame Strecke: auch das Stück neben der anderen Leitung bekommt seine Maße", () => {
    // f folgt h schräg durch die Südwand und liegt mit vier weiteren daneben
    const host = { ...makePipe([{ x: 1000, y: -500 }, { x: 4500, y: 3000 }], "kaelte-saug"), id: "h" }, p = page(...house(), host);
    host.heights = { ...host.heights, start: 2000, end: 2000 };
    for (let i = 0; i < 5; i++) p.elements.push({ ...makePipe([{ x: 5000, y: 2500 + i * 50 }, { x: 4000 + i * 50, y: 2500 + i * 50 }], "kaelte-saug"), id: `r${i}`, along: { id: "h", atStart: false, toStart: true } });
    const n = numberedPasses(p).filter((q) => q.kind === "wand").length, r = drills(p);
    expect(n).toBeGreaterThan(1); expect(r.skipped).toHaveLength(0); expect(r.list).toHaveLength(n);
    expect(r.list.every((d) => d.sides.every((s) => s.height === 2000))).toBe(true);
  });
  it("Kanal zeigt seine eingetragene Größe", () => {
    const d = { ...makeDuct([{ x: 1500, y: 1500 }, { x: 1500, y: -500 }], "zuluft", "rect"), width: 300, height: 150 as number | null }, p = page(...house(), d);
    expect(lineSizeText(p, d.id)).toBe("300 × 150 mm"); d.height = null; expect(lineSizeText(p, d.id)).toBe("Größe offen");
  });
  it("Wand aus zwei Schalen: gemessen wird an den Flächen, an die man herankommt", () => {
    const [, ...rest] = house(), two = [w("s1", 0, 0, 6000, 120), w("s2", 0, 120, 6000, 240)];
    const l = makePipe([{ x: 2500, y: 1000 }, { x: 1000, y: -500 }], "kaelte-saug"), d = drills(page(...two, ...rest, l)).list;
    expect(d).toHaveLength(1); expect(d[0].thickness).toBeCloseTo(240); expect(d[0].slant).toBeCloseTo(240);
    expect(d[0].sides.map((s) => s.at.y).sort((a, b) => a - b).map(Math.round)).toEqual([0, 240]);
    expect(d[0].sides[1].left).toBeCloseTo(1500);
  });
  it("Wandseiten nicht parallel: lieber kein Maß als ein falsches", () => {
    const odd = { id: "k", type: "wall", shape: "contour", height: 2500, points: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 480 }, { x: 0, y: 240 }] } as Wall;
    const r = drills(page(odd, pipe(1500)));
    expect(r.list).toHaveLength(0); expect(r.skipped[0].why).toMatch(/nicht parallel/);
  });
  it("Höhe gilt nicht für die Mitte: bleibt offen", () => {
    const d = { ...makeDuct([{ x: 1500, y: 1500 }, { x: 1500, y: -500 }], "zuluft", "rect"), width: 300, height: 150 };
    const at = (reference: string) => { d.heights = { start: 2000, end: 2000, vertical: null, reference }; return drills(page(...house(), d)).list[0].sides.map((s) => [s.height, s.open]); };
    expect(at("UK Kanal")).toEqual([[null, "bezug"], [null, "bezug"]]); expect(at("")[0]).toEqual([null, "bezug"]);
    expect(at("Mitte Kanal")).toEqual([[2000, null], [2000, null]]);
  });
  it("Live-Raum: jeder Bohrer ist ein eigener Eintrag", () => {
    const pr = emptyPlanProject(), p = pr.pages[0]; p.elements.push(...house(), pipe(1500), pipe(4000));
    const none = flattenPlan(pr, new Map());
    drills(p).list.forEach((d, i) => setDrillBit(p, d, [65, 40][i]));
    const all = flattenPlan(pr, new Map()), fresh = [...all.keys()].filter((k) => !none.has(k));
    expect(fresh).toHaveLength(2); expect(all.get(`p:${p.id}`)).toEqual(none.get(`p:${p.id}`));
    expect(buildPlan(all)!.pages[0].drillBits).toEqual(p.drillBits);
    all.delete(fresh[0]); expect(Object.keys(buildPlan(all)!.pages[0].drillBits!)).toHaveLength(1);
  });
  it("Fenster im Nachbarstück derselben Wand wird mitgezeichnet", () => {
    const [, ...rest] = house(), split = [w("s1", 0, 0, 2000, 240), w("s2", 2000, 0, 6000, 240)];
    const win = { id: "f", type: "opening", kind: "window", wallId: "s2", at: { x: 3000, y: 0 }, angle: 0, width: 1000, height: 1200, sill: 900, flip: 0 } as Opening, back = { ...win, id: "g", wallId: "n", at: { x: 3000, y: 5000 } } as Opening;
    const [i, a] = drills(page(...split, ...rest, win, back, pipe(1500))).list[0].sides;
    expect(a.openings.map((o) => [o.from, o.to])).toEqual([[1000, 2000]]); expect(i.openings.map((o) => [o.from, o.to])).toEqual([[-2000, -1000]]);
  });
  it("dicht am freien Wandende zählt die Wandfläche, nicht die Stirnseite", () => {
    const { list, skipped } = drills(page(w("s", 0, 0, 6000, 240), pipe(80)));
    expect(skipped).toHaveLength(0); expect(list[0].thickness).toBeCloseTo(240);
    expect(list[0].sides.map((x) => Math.round(Math.min(x.left, x.right)))).toEqual([80, 80]);
  });
  it("steile Leitung über der Wandkante: kein Maß oberhalb der Wand", () => {
    const l = makePipe([{ x: 1500, y: 1120 }, { x: 1500, y: -880 }], "kaelte-saug"); l.heights = { ...l.heights, start: 3400, end: 1400 };
    const r = drills(page(...house(), l)); expect(r.list).toHaveLength(0); expect(r.skipped[0].why).toMatch(/über oder unter/);
  });
});
