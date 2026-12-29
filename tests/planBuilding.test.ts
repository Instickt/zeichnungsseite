import { describe, expect, it } from "vitest";
import { emptyPlanProject, type Wall, type Opening, type Ceiling } from "../src/plan/model";
import { makePipe } from "../src/plan/elements";
import { addLevel, levelsOf } from "../src/plan/levels";
import {
  rectFromCorners, outlineOf, polygonArea, nearestEdge, depthThrough, openingSize, openingGeo,
  snapToWall, reattachOpening, rectThickness, setRectThickness, dragRectCorner, wallBands, passThroughs, DOOR_DEFAULT, WINDOW_PLACEHOLDER,
} from "../src/plan/building";
import { parsePlan, serializePlan } from "../src/plan/storage";

const wall = (points = rectFromCorners({ x: 0, y: 0 }, { x: 5000, y: 240 }), height: number | null = 2500): Wall =>
  ({ id: "w1", type: "wall", shape: "rect", points, height }) as Wall;
const door = (at = { x: 2500, y: 0 }): Opening =>
  ({ id: "o1", type: "opening", kind: "door", wallId: "w1", at, angle: 0, width: null, height: null, sill: null, flip: 0 }) as Opening;

describe("Gebäudeelemente – Geometrie", () => {
  it("Rechteck und runde Wand haben den richtigen Umriss", () => {
    expect(polygonArea(outlineOf(wall()))).toBeCloseTo(5000 * 240);
    const round = { ...wall([{ x: 0, y: 0 }, { x: 1000, y: 0 }]), shape: "round" } as Wall;
    const P = outlineOf(round);
    expect(P).toHaveLength(48);
    // Mittelpunkt + Punkt auf dem Rand → Kreis mit Radius 1000
    expect(Math.abs(polygonArea(P))).toBeGreaterThan(Math.PI * 1e6 * 0.98);
  });

  it("findet die nächste Kante und misst die Wandstärke", () => {
    const P = outlineOf(wall());
    const hit = nearestEdge(P, { x: 2500, y: -30 })!;
    expect(hit.dist).toBeCloseTo(30);
    expect(hit.q.y).toBeCloseTo(0);
    const d = depthThrough(P, { x: hit.q.x + hit.n.x * 1e-3, y: hit.q.y + hit.n.y * 1e-3 }, hit.n);
    expect(d).toBeCloseTo(240, 0);
  });

  it("Tür hat 90 × 220 cm als Standard, Fenster ohne Maße ist Platzhalter", () => {
    expect(DOOR_DEFAULT).toEqual({ width: 900, height: 2200 });
    expect(openingSize(door())).toMatchObject({ width: 900, height: 2200, sill: 0, placeholder: false });
    const win = { ...door(), kind: "window" } as Opening;
    expect(openingSize(win)).toMatchObject({ ...WINDOW_PLACEHOLDER, placeholder: true });
  });

  it("Öffnung geht ganz durch die Wand", () => {
    const g = openingGeo(door(), wall())!;
    expect(g.depth).toBeCloseTo(240, 0);
    expect(g.width).toBe(900);
    const ys = g.rect.map((p) => p.y);
    expect(Math.min(...ys)).toBeLessThan(0);
    expect(Math.max(...ys)).toBeGreaterThan(240);
  });

  it("Tür rastet an der Wand ein und bleibt ganz auf der Kante", () => {
    const page = emptyPlanProject().pages[0];
    page.elements.push(wall());
    const lv = levelsOf(page)[0].id;
    const s = snapToWall(page, lv, { x: 100, y: -50 }, 400, 900)!;
    expect(s).not.toBeNull();
    expect(s.at.x).toBeCloseTo(450);
    expect(snapToWall(page, lv, { x: 100, y: -2000 }, 400, 900)).toBeNull();
  });

  it("Öffnung wandert mit, wenn die Wand verschoben wird", () => {
    const w = wall();
    const o = door({ x: 2500, y: 0 });
    w.points = w.points.map((p) => ({ x: p.x, y: p.y + 1000 }));
    o.at = { x: 2500, y: 1000 + 5 };
    reattachOpening(o, w);
    expect(o.at.y).toBeCloseTo(1000);
  });

  it("Wand wird an der Tür in Höhenbänder zerlegt", () => {
    const page = emptyPlanProject().pages[0];
    const w = wall();
    page.elements.push(w, door());
    const bands = wallBands(page, w);
    expect(bands.map((b) => [b.z0, b.z1])).toEqual([[0, 2200], [2200, 2500]]);
    expect(bands[0].shape.length).toBe(2); // links und rechts der Tür
    expect(bands[1].shape.length).toBe(1); // Sturz durchgehend
    expect(wallBands(page, wall(undefined, null))).toEqual([]);
  });
});

describe("Gebäudeelemente – Wandstärke", () => {
  it("Wandstärke eingeben: Mittellinie und Länge bleiben", () => {
    const P = rectFromCorners({ x: 0, y: 0 }, { x: 5000, y: 240 });
    expect(rectThickness(P)).toBeCloseTo(240);
    const Q = setRectThickness(P, 300);
    expect(rectThickness(Q)).toBeCloseTo(300);
    expect(Math.abs(polygonArea(Q))).toBeCloseTo(5000 * 300);
    expect(Q.reduce((s, q) => s + q.y, 0) / 4).toBeCloseTo(120);
  });
  it("Ecke ziehen: Rechteck bleibt rechteckig, Gegenecke bleibt", () => {
    const P = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: -3000 }, { x: 0, y: -3000 }];
    const Q = dragRectCorner(P, 1, { x: 350, y: 40 });
    expect(Q[3]).toEqual(P[3]);
    expect(Q[1]).toEqual({ x: 350, y: 40 });
    expect(Q[0].x).toBeCloseTo(0);
    expect(Q[2].y).toBeCloseTo(-3000);
  });
});

describe("Gebäudeelemente – Durchgänge", () => {
  it("meldet Wanddurchgang, aber nicht in der Türöffnung", () => {
    const page = emptyPlanProject().pages[0];
    page.elements.push(wall());
    const pipe = makePipe([{ x: 1000, y: -1000 }, { x: 1000, y: 1000 }], "kaelte-saug");
    page.elements.push(pipe);
    const hits = passThroughs(page);
    expect(hits.filter((h) => h.kind === "wand")).toHaveLength(1);
    expect(hits[0].x).toBeCloseTo(1000);
    // durch die Tür: kein Durchgang (Leitung auf Bodenhöhe liegt in der Türöffnung)
    const page2 = emptyPlanProject().pages[0];
    page2.elements.push(wall(), door({ x: 1000, y: 0 }), makePipe([{ x: 1000, y: -1000 }, { x: 1000, y: 1000 }], "kaelte-saug"));
    expect(passThroughs(page2).filter((h) => h.kind === "wand")).toHaveLength(0);
  });

  it("meldet Deckendurchgang nur mit gezeichneter Decke", () => {
    const page = emptyPlanProject().pages[0];
    const ground = levelsOf(page)[0];
    const r = addLevel(page, 3000);
    if ("error" in r) throw new Error(r.error);
    const a = makePipe([{ x: 0, y: 0 }, { x: 2000, y: 0 }], "kaelte-saug");
    a.level = ground.id;
    const b = makePipe([{ x: 2000, y: 0 }, { x: 2000, y: 3000 }], "kaelte-saug");
    b.level = r.level.id;
    b.join = { id: a.id, atStart: false };
    page.elements.push(a, b);
    expect(passThroughs(page).filter((h) => h.kind === "decke")).toHaveLength(0);
    r.level.ceiling = true;
    const c = { id: "c1", type: "ceiling", shape: "rect", points: rectFromCorners({ x: -1000, y: -1000 }, { x: 6000, y: 6000 }), thickness: 200, level: r.level.id } as Ceiling;
    page.elements.push(c);
    expect(passThroughs(page).filter((h) => h.kind === "decke")).toHaveLength(1);
  });

  it("Wände, Türen und Decken überstehen Speichern und Laden", () => {
    const p = emptyPlanProject();
    const page = p.pages[0];
    page.elements.push({ ...wall(), sketched: true }, { ...door(), flip: 3 } as Opening);
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project;
    const els = back.pages[0].elements;
    expect(els.map((e) => e.type)).toEqual(["wall", "opening"]);
    expect((els[1] as Opening).flip).toBe(3);
    expect((els[0] as Wall).sketched).toBe(true); // 3D bleibt nach dem Laden da
    // Öffnung ohne Wand wird verworfen
    const p2 = emptyPlanProject();
    p2.pages[0].elements.push(door());
    expect(parsePlan(serializePlan({ project: p2, assets: {} })).project.pages[0].elements).toHaveLength(0);
  });
});
