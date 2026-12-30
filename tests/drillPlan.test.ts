import { describe, expect, it } from "vitest";
import { drills } from "../src/plan/drillPlan";
import { makePipe } from "../src/plan/elements";
import { rectFromCorners } from "../src/plan/building";
import { addLevel } from "../src/plan/levels";
import { emptyPlanProject, type Opening, type PlanPage, type Wall } from "../src/plan/model";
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
    expect(d.height).toBeCloseTo(2200);
    // ohne eingetragene Höhe gibt es kein Maß
    l.heights = { ...l.heights, start: null, end: null };
    expect(drills(p).list[0].height).toBeNull();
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
});
