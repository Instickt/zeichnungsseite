import { describe, expect, it } from "vitest";
import { FRAME0, UP, add, dist, len, reanchor, sub, toWorld, turn, unit, v3, type Ray, type V3 } from "../src/aufmass/geo";
import { addLeg, aim, anotherFromStart, connectHole, continueFrom, emptySurvey, endOf, endWithDevice, endWithHole, holeWays, jump, lastDir, legLength, readSurvey, setLength, spots, startRun, startShape, totalLength, type Heading, type Surface, type Survey } from "../src/aufmass/survey";
import { insertSurvey, updateSurvey } from "../src/aufmass/toPlan";
import { SHOW, autoWalls } from "../src/aufmass/walls";
import { areaOf, cornerTop, hitWall, setWall, squareUp } from "../src/aufmass/shape";
import { passThroughs } from "../src/plan/building";
import { computeBom } from "../src/plan/bom";
import { lineRuns } from "../src/plan/runs3d";
import { emptyPlanProject } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";

const BODEN = { kind: "boden" as const, n: UP };
const at = (o: V3, p: V3): Ray => ({ o, d: unit(sub(p, o)) });
const near = (a: V3, b: V3, mm = 1) => expect(dist(a, b), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`).toBeLessThan(mm);

/** Außengerät am Boden → 2 m zur Hauswand → 2,5 m hoch → Durchbruch (36 cm) → innen 3 m rechts → Ecke → 1,5 m → Wandgerät → weiter 1 m → Durchbruch 2 */
function haus(thickness: number | null = 360): Survey {
  const s = emptySurvey(), eye = v3(-1000, -1500, 1500);
  const r = startRun(s, s.rooms[0].id, v3(0, 0, 0), BODEN, "aussengeraet");
  let a = aim(at(eye, v3(5, 2000, 0)), r.start, BODEN, null, v3(0, 1, 0))!;
  addLeg(r, a.p, BODEN);
  let h: Heading = jump("hoch", 90, lastDir(s, r), BODEN, v3(0, 1, 0));
  a = aim(at(eye, v3(30, 2000, 2500)), endOf(r), h.surf, h.lock, null)!;
  addLeg(r, a.p, h.surf);
  const d = endWithHole(s, r);
  const q = connectHole(s, d.id, "Raum 1", thickness, thickness !== null, 0);
  const inner = endOf(q), S = q.legs[0]?.surf ?? q.surf;
  // innen nach Süden auf die Wand geschaut; dort geht es nach rechts (= Westen)
  h = jump("rechts", 90, lastDir(s, q), S, v3(0, -1, 0));
  addLeg(q, add(inner, h.lock!, 3000), h.surf);
  h = jump("rechts", 90, lastDir(s, q), h.surf, v3(0, -1, 0));
  addLeg(q, add(endOf(q), h.lock!, 1500), h.surf);
  endWithDevice(s, q, "wandgeraet");
  const w = continueFrom(s, q.id);
  addLeg(w, add(endOf(w), h.lock!, 1000), h.surf);
  endWithHole(s, w);
  return s;
}

describe("Kamera-Aufmaß: Rechenkern", () => {
  it("Zielen: rastet gerade ein, Sperre läuft nur in einer Richtung", () => {
    const s = haus(), r = s.runs[0];
    near(r.legs[0].to, v3(0, 2000, 0), 2);
    near(r.legs[1].to, v3(0, 2000, 2500), 2);
    const a = aim(at(v3(0, 0, 1500), v3(900, 3000, 2600)), v3(0, 3000, 1000), { kind: "wand", n: v3(0, -1, 0) }, UP, null)!;
    near(a.p, v3(0, 3000, 2600));
    expect(aim(at(v3(0, 0, 1500), v3(0, -3000, 1500)), v3(0, 3000, 1000), { kind: "wand", n: v3(0, -1, 0) }, UP, null)).toBeNull();
  });
  it("Wandsprung: hoch, rechts, links, um die Ecke, 45°", () => {
    const wall = { kind: "wand" as const, n: v3(0, -1, 0) }; // Blick nach Norden
    near(jump("rechts", 90, UP, wall, v3(0, 1, 0)).lock!, v3(1, 0, 0), 0.01);
    near(jump("links", 90, UP, wall, v3(0, 1, 0)).lock!, v3(-1, 0, 0), 0.01);
    near(jump("rechts", 45, UP, wall, v3(0, 1, 0)).lock!, v3(Math.SQRT1_2, 0, Math.SQRT1_2), 0.01);
    near(jump("hoch", 45, v3(1, 0, 0), wall, v3(0, 1, 0)).lock!, v3(Math.SQRT1_2, 0, Math.SQRT1_2), 0.01);
    const e = jump("rechts", 90, v3(1, 0, 0), wall, v3(0, 1, 0)); // Raumecke: nächste Wand kommt auf mich zu
    near(e.lock!, v3(0, -1, 0), 0.01); near(e.surf.n, v3(-1, 0, 0), 0.01); expect(e.corner).toBe("innen");
    const o = jump("links", 90, v3(1, 0, 0), wall, v3(0, 1, 0)); // Hausecke: nächste Wand geht weg
    near(o.lock!, v3(0, 1, 0), 0.01); near(o.surf.n, v3(1, 0, 0), 0.01); expect(o.corner).toBe("aussen");
    near(jump("hoch", 90, v3(0, 1, 0), BODEN, v3(0, 1, 0)).surf.n, v3(0, -1, 0), 0.01);
    expect(jump("decke", 90, UP, wall, v3(0, 1, 0)).surf.n.z).toBe(-1);
  });
  it("Längen, Durchbrüche und Fortsetzung", () => {
    const s = haus();
    expect(totalLength(s)).toBeCloseTo(2000 + 2500 + 360 + 3000 + 1500 + 1000, -1);
    expect(s.holes.map((h) => h.n)).toEqual([1, 2]);
    near(s.runs[1].legs[0].to, v3(0, 2360, 2500), 3);
    near(s.runs[1].legs[1].to, v3(-3000, 2360, 2500), 3);
    near(s.runs[1].legs[2].to, v3(-3000, 3860, 2500), 3);
    expect(spots(s).map((x) => x.text)).toEqual(["AG 1 (weitere Leitung)", "WG 1 (Leitung fortführen)"]);
    const z = anotherFromStart(s, s.runs[0].id); expect(z.device).toBe(s.runs[0].device);
    expect(JSON.stringify(readSurvey(JSON.stringify(s)))).toBe(JSON.stringify(s)); expect(readSurvey("{}")).toBeNull();
  });
  it("Maß eintippen: alles dahinter rückt mit", () => {
    const s = haus(), before = structuredClone(s);
    expect(setLength(s, s.runs[0].id, 0, 2500)).toBe(true);
    expect(legLength(s.runs[0], 0)).toBeCloseTo(2500); expect(legLength(s.runs[0], 1)).toBeCloseTo(legLength(before.runs[0], 1));
    near(endOf(s.runs[2]), add(endOf(before.runs[2]), v3(0, 500, 0)), 3); near(s.holes[1].p, endOf(s.runs[2])); near(s.devices[1].p, endOf(s.runs[1]));
    setLength(s, s.runs[1].id, 0, 240); expect(s.holes[0].thickness).toBe(240); expect(s.holes[0].measured).toBe(false);
  });
  it("Neu ausrichten: Kamera-Welt passt danach wieder zum bekannten Punkt", () => {
    const cam = v3(400, 900, 1200), n = unit(v3(1, 1, 0));
    const f = reanchor(FRAME0, toWorld(FRAME0, cam), v3(5000, 0, 2500), n, v3(0, -1, 0));
    near(toWorld(f, cam), v3(5000, 0, 2500)); near(turn(n, f.yaw), v3(0, -1, 0), 0.01);
    const g = reanchor(f, toWorld(f, cam), v3(1, 2, 3), v3(0, -1, 0), v3(1, 0, 0));
    near(toWorld(g, cam), v3(1, 2, 3)); expect(len(sub(toWorld(g, v3(0, 0, 0)), toWorld(g, cam)))).toBeCloseTo(len(cam));
  });
});

describe("Kamera-Aufmaß → Leitungsplan", () => {
  const put = (s: Survey) => { const p = emptyPlanProject(); insertSurvey(p, s); return p; };
  const metres = (p: ReturnType<typeof put>, text: RegExp) => computeBom(p).find((r) => text.test(r.text))?.qty;
  it("Stückliste zählt genau die gemessene Länge, mit allen Begleitleitungen", () => {
    const s = haus(); s.along = { second: true, duct: true, cond: true, elec: true };
    const p = put(s), m = totalLength(s) / 1000;
    for (const t of [/Saugleitung/, /Flüssigkeitsleitung/, /^Kabelkanal/, /Kondensat/, /^Strom/]) expect(metres(p, t), String(t)).toBeCloseTo(m, 2);
    expect(metres(p, /Wanddurchbruch/)).toBe(2);
    expect(p.pages).toHaveLength(1); expect(p.pages[0].name).toBe("Aufmaß 1");
  });
  it("Enden hängen an den Geräten, Höhen und Räume stimmen", () => {
    const p = put(haus()), g = p.pages[0], ag = g.elements.find((e) => e.type === "device" && e.kind === "aussengeraet")!, wg = g.elements.find((e) => e.type === "device" && e.kind === "wandgeraet")!;
    const pipes = g.elements.filter((e) => e.type === "pipe");
    expect(pipes.filter((e) => e.deviceId === ag.id)).toHaveLength(1);
    expect(pipes.filter((e) => e.endDeviceId === wg.id)).toHaveLength(1); expect(pipes.filter((e) => e.deviceId === wg.id)).toHaveLength(1);
    expect(wg.type === "device" && wg.mountHeight).toBeGreaterThan(2490);
    expect(g.elements.filter((e) => e.type === "note").map((e) => e.type === "note" && e.text)[0]).toMatch(/Durchbruch 1 · Außen → Raum 1\nWand 0,36 m/);
  });
  it("Schräg und senkrecht bis zum Gerät: wirkliche Länge, in 3D ohne Lücke", () => {
    const s = emptySurvey(), W = { kind: "wand" as const, n: v3(0, -1, 0) };
    const r = startRun(s, s.rooms[0].id, v3(0, 0, 400), W, "aussengeraet");
    addLeg(r, v3(0, 0, 1000), W); addLeg(r, v3(1000, 0, 2000), W); addLeg(r, v3(3000, 0, 2000), W); addLeg(r, v3(3000, 0, 1500), W);
    endWithDevice(s, r, "truhengeraet"); s.along = { second: true, duct: false, cond: false, elec: false };
    const p = put(s), want = (600 + Math.SQRT2 * 1000 + 2000 + 500) / 1000;
    expect(metres(p, /Saugleitung/)).toBeCloseTo(want, 2); expect(metres(p, /Flüssigkeitsleitung/)).toBeCloseTo(want, 2);
    const runs = lineRuns(p.pages[0], (e) => e.type === "pipe" && e.kind === "kaelte-saug").flatMap((x) => [...(x.riser ?? []), ...x.points]);
    for (let i = 1; i < runs.length; i++) if (dist(runs[i - 1], runs[i]) > 0) expect(dist(runs[i - 1], runs[i])).toBeGreaterThan(0);
    expect(Math.max(...runs.map((q) => q.z))).toBeGreaterThan(1990); expect(Math.min(...runs.map((q) => q.z))).toBeLessThan(410);
    // Datei speichern und öffnen ändert nichts an den Längen
    const again = parsePlan(serializePlan({ project: p, assets: {} })).project;
    expect(metres(again, /Saugleitung/)).toBeCloseTo(want, 2);
  });
  it("unbekannte Wanddicke bleibt offen", () => {
    const p = put(haus(null)); expect(p.pages[0].elements.some((e) => e.type === "note" && /Dicke offen/.test(e.text))).toBe(true);
  });
  it("vorhandener Plan bleibt, neues Blatt kommt dazu", () => {
    const p = emptyPlanProject(); insertSurvey(p, haus()); insertSurvey(p, haus());
    expect(p.pages.map((x) => x.name)).toEqual(["Aufmaß 1", "Aufmaß 2"]);
    const labels = p.pages.flatMap((x) => x.elements).filter((e) => e.type === "device").map((e) => e.type === "device" && e.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("Bildwinkel beim einfachen Messen", () => {
  it("lange Bildseite 62°, auch wenn das Video beschnitten wird", async () => {
    const { fovFor } = await import("../src/aufmass/tracker");
    expect(fovFor(9 / 19.5, 9 / 16)).toBeCloseTo(62, 5); // hochkant, Höhe voll
    expect(fovFor(16 / 9, 16 / 9)).toBeCloseTo(37.35, 1); // quer, genau passend
    expect(fovFor(19.5 / 9, 16 / 9)).toBeLessThan(37); // quer, oben und unten beschnitten
    expect(fovFor(3 / 4, 9 / 16)).toBeLessThan(62); // iPad hochkant, oben und unten beschnitten
  });
});

describe("Kamera-Blatt beim Empfänger", () => {
  it("ohne gemerkte Ebene ist die mit den meisten Teilen aktiv, sonst wie bisher die unterste", async () => {
    const { makePage } = await import("../src/plan/model"), { activeLevel } = await import("../src/plan/levels"), { makePipe } = await import("../src/plan/elements");
    const g = makePage("plan", "Aufmaß 1"), pipe = makePipe([{ x: 0, y: 0 }, { x: 1000, y: 0 }], "kaelte-saug"); pipe.level = "b";
    g.levels = ["a", "b"].map((id, i) => ({ id, name: id, height: i * 450, color: "#123456", background: null, mmPerPx: null })); g.elements.push(pipe);
    expect(activeLevel(g).id).toBe("a"); g.camera = true; expect(activeLevel(g).id).toBe("b");
  });
});

describe("Echte Maße übernehmen", () => {
  const measured = () => {
    // Kamera misst alles 10 % zu lang (2,2 / 1,1 / 3,3 m statt 2 / 1 / 3 m)
    const s = emptySurvey(), F: Surface = { kind: "boden", n: UP }, W: Surface = { kind: "wand", n: v3(0, -1, 0) };
    const r = startRun(s, s.rooms[0].id, v3(0, 0, 0), F, "aussengeraet");
    addLeg(r, v3(0, 2200, 0), F); addLeg(r, v3(0, 2200, 1100), W); addLeg(r, v3(3300, 2200, 1100), W);
    endWithDevice(s, r, "wandgeraet"); s.along = { second: true, duct: false, cond: false, elec: true };
    return { s, r };
  };
  const lens = (s: Survey) => s.runs.flatMap((r) => r.legs.map((_, i) => Math.round(legLength(r, i))));
  it("rechnet die anderen Strecken im Verhältnis mit, senkrecht und waagrecht getrennt, und wieder zurück", async () => {
    const { refit } = await import("../src/aufmass/survey"), { s, r } = measured();
    s.fit = true; setLength(s, r.id, 0, 2000); expect(lens(s)).toEqual([2000, 1000, 3000]);
    setLength(s, r.id, 1, 880); expect(lens(s)).toEqual([2000, 880, 3000]); // senkrecht hat nun ein eigenes Verhältnis
    refit(s); refit(s); expect(lens(s)).toEqual([2000, 880, 3000]);
    expect(s.devices[1].p).toMatchObject(endOf(r)); s.fit = false; refit(s); expect(lens(s)).toEqual([2000, 880, 3300]);
  });
  it("Abgleich am Maßband hebt den Neigungsfehler auf", async () => {
    const { tiltFix } = await import("../src/aufmass/tracker"), eye = 1500, err = 1.7, k = Math.PI / 180;
    const cam = (real: number, fix: number) => eye / Math.tan(Math.atan2(eye, real) - err * k + fix * k);
    const t = tiltFix(eye, cam(3000, 0), 3000, 0)!; expect(t).toBeCloseTo(err, 6);
    expect(cam(6000, 0)).toBeGreaterThan(6700); expect(cam(6000, t)).toBeCloseTo(6000, 3);
    expect(tiltFix(eye, cam(3000, t), 3000, t)).toBeCloseTo(err, 6); expect(tiltFix(eye, 3000, 900, 0)).toBeNull();
  });
  it("Blatt nach Änderung: eigene Angaben und Ergänzungen bleiben, Längen und Begleitleitungen stimmen", async () => {
    const { updateSurvey } = await import("../src/aufmass/toPlan"), { makeNote } = await import("../src/plan/elements"), { s, r } = measured();
    let p = emptyPlanProject(); const page = insertSurvey(p, s), n0 = page.elements.length;
    const main = page.elements.find((e) => e.id === `${r.id}-3`)!, second = page.elements.find((e) => e.type === "pipe" && e.kind === "kaelte-fluessig")!;
    Object.assign(main, { material: "Kupfer", diameter: 12 }); Object.assign(second, { material: "Cu weich" }); page.elements.push(makeNote({ x: 5, y: 5 }, { x: 50, y: 50 }));
    p = parsePlan(serializePlan({ project: p, assets: {} })).project; const g = p.pages.find((x) => x.id === page.id)!; expect(g.survey?.runs.length).toBe(1);
    const q = structuredClone(g.survey!); q.fit = true; setLength(q, r.id, 0, 2000); expect(updateSurvey(p, g.id, q)).toBe(true);
    expect(g.elements.length).toBe(n0 + 1); expect(g.elements.find((e) => e.id === main.id)).toMatchObject({ material: "Kupfer", diameter: 12 });
    expect(g.elements.find((e) => e.id === second.id)).toMatchObject({ material: "Cu weich" });
    const sum = (kind: string) => computeBom(p).filter((b) => b.unit === "m" && b.key.includes(kind)).reduce((m, b) => m + (b.qty ?? 0), 0);
    for (const kind of ["kaelte-saug", "kaelte-fluessig", "elektro"]) expect(sum(kind)).toBeCloseTo(6, 2);
    // weiter gemessen: neue Leitung hinter dem Gerät, auch die Begleitleitungen laufen mit
    const w = structuredClone(g.survey!), c = continueFrom(w, r.id), e = endOf(c); addLeg(c, add(e, v3(1500, 0, 0)), { kind: "wand", n: v3(0, -1, 0) });
    expect(updateSurvey(p, g.id, w)).toBe(true); for (const kind of ["kaelte-saug", "kaelte-fluessig", "elektro"]) expect(sum(kind)).toBeCloseTo(7.5, 2);
    expect(g.elements.filter((x) => x.type === "device").length).toBe(2);
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project; expect(computeBom(back)).toEqual(computeBom(p));
  });
});

describe("Wände zum Aufmaß", () => {
  const N = v3(0, -1, 0), wand = { kind: "wand" as const, n: N };
  const build = (thickness: number | null) => {
    const s = emptySurvey(), r = startRun(s, s.rooms[0].id, v3(0, 0, 0), wand);
    addLeg(r, v3(0, 0, 2200), wand); addLeg(r, v3(1000, 0, 2200), wand); const h = endWithHole(s, r);
    const i = connectHole(s, h.id, "Raum 1", thickness, false, 0), y = thickness ?? 0, inn = { kind: "wand" as const, n: v3(0, 1, 0) };
    addLeg(i, v3(-1000, y, 2200), inn); addLeg(i, v3(-1000, y + 1500, 2200), { kind: "wand", n: v3(1, 0, 0) }); s.yaw = 0;
    return s;
  };
  it("eine Wand je Fläche, beide Seiten des Durchbruchs sind dieselbe Wand", () => {
    const w = autoWalls(build(300)); expect(w.length).toBe(2);
    expect(w[0].points.map((p) => p.y).sort((a, b) => a - b)).toEqual([0, 0, 300, 300]); expect(w[0].holes).toEqual([v3(1000, 150, 2200)]);
    // Innenecke: Die zweite Wand beginnt an der ersten und liegt hinter der Leitung
    expect(Math.min(...w[1].points.map((p) => p.y))).toBe(300); expect(Math.max(...w[1].points.map((p) => p.x))).toBe(-1000);
    expect(Math.min(...w[0].points.map((p) => p.x))).toBe(-1000 - SHOW.thickness);
  });
  it("offene Dicke: Leitung bleibt gleich lang, die Wand liegt mittig um sie", () => { const w = autoWalls(build(null)); expect(w.length).toBe(2); expect(w[0].points.map((p) => p.y).sort((a, b) => a - b)).toEqual([-60, -60, 60, 60]); });
  it("im Plan: Durchgang ohne erfundenen Abstand zur Kante; gelöschte Wand kommt nicht wieder, alte Aufmaße bekommen ihre Wände", () => {
    const p = emptyPlanProject(), s = build(300), g = insertSurvey(p, s), m = passThroughs(g);
    expect(m.length).toBe(1); expect(m[0]).toMatchObject({ kind: "wand", z: 2200, floorZ: 0 }); expect(m[0].edgeDist).toBeUndefined();
    const again = parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0].elements.filter((e) => e.type === "wall"); expect(again.length).toBe(2); expect(again[0]).toHaveProperty("auto.holes.0.z", 2200);
    g.elements = g.elements.filter((e) => e.type !== "wall"); updateSurvey(p, g.id, structuredClone(g.survey!)); expect(g.elements.some((e) => e.type === "wall")).toBe(false);
    delete g.survey!.walls; updateSurvey(p, g.id, structuredClone(g.survey!)); expect(g.elements.filter((e) => e.type === "wall").length).toBe(2);
  });
});

describe("Raum aus Ecken", () => {
  const room = (P: V3[]) => { const s = emptySurvey("Raum 1"), x = startShape(s, s.rooms[0].id, v3(1000, 1000, 0)); x.pts = P; x.height = 2500; delete x.open; s.yaw = 0; return { s, x }; };
  const Q = [v3(0, 0, 0), v3(4000, 60, 0), v3(3960, 3000, 0), v3(-30, 2950, 0)];
  it("fast rechtwinklig wird rechtwinklig, schiefe Räume bleiben schief", () => {
    const q = squareUp(Q)!; for (let i = 0; i < 4; i++) { const a = sub(q[(i + 1) % 4], q[i]), b = sub(q[(i + 2) % 4], q[(i + 1) % 4]); expect(Math.abs(a.x * b.x + a.y * b.y)).toBeLessThan(1); expect(dist(q[i], Q[i])).toBeLessThan(60); }
    expect(squareUp([v3(0, 0, 0), v3(4000, 0, 0), v3(5500, 3000, 0), v3(0, 3000, 0)])).toBeNull(); expect(squareUp([v3(0, 0, 0), v3(4000, 0, 0), v3(0, 3000, 0)])).toBeNull();
    const L = [v3(0, 0, 0), v3(4000, 0, 0), v3(4000, 2000, 0), v3(2000, 2000, 0), v3(2000, 4000, 0), v3(0, 4000, 0)]; squareUp(L)!.forEach((p, i) => near(p, L[i]));
    const { x } = room(L.map((p) => ({ ...p }))); expect(areaOf(x)).toBeCloseTo(12e6, 0); setWall(x, 0, 5000); expect(dist(x.pts[0], x.pts[1])).toBeCloseTo(5000); expect(dist(x.pts[1], x.pts[2])).toBeCloseTo(2000); expect(x.pts[3].x).toBe(2000);
  });
  it("Wände liegen außen, Reihenfolge der Ecken egal; Ecken sind geschlossen", () => {
    const P = [v3(0, 0, 0), v3(4000, 0, 0), v3(4000, 3000, 0), v3(0, 3000, 0)];
    for (const o of [P, [...P].reverse()]) {
      const w = autoWalls(room(o).s), all = w.flatMap((x) => x.points); expect(w.length).toBe(4);
      expect([Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))]).toEqual([-120, 4120, -120, 3120]); expect(w.every((x) => x.top === 2500)).toBe(true);
      for (const x of w) { const cx = x.points.reduce((n, p) => n + p.x, 0) / 4 - 2000, cy = x.points.reduce((n, p) => n + p.y, 0) / 4 - 1500; expect(cx * x.room!.out.x + cy * x.room!.out.y).toBeGreaterThan(0); }
    }
  });
  it("Leitung an einer Raumwand und Durchbruch: keine doppelte Wand", () => {
    const { s } = room([v3(0, 300, 0), v3(4000, 300, 0), v3(4000, 3300, 0), v3(0, 3300, 0)]), out = { kind: "wand" as const, n: v3(0, -1, 0) }, inn = { kind: "wand" as const, n: v3(0, 1, 0) };
    const r = startRun(s, s.rooms[0].id, v3(1000, 0, 0), out); addLeg(r, v3(1000, 0, 2000), out); const h = endWithHole(s, r), i = connectHole(s, h.id, "Raum 1", 300, false, 0); addLeg(i, v3(2500, 380, 2000), inn);
    const w = autoWalls(s); expect(w.length).toBe(4); const a = w.find((x) => x.holes.length)!; expect(a.points.map((p) => p.x).sort((x, y) => x - y)).toEqual([-120, -120, 4120, 4120]); expect(a.points.map((p) => p.y).sort((x, y) => x - y)).toEqual([0, 0, 300, 300]);
  });
  it("Speichern und Öffnen: Raum, Maße und Schild bleiben gleich", () => {
    const p = emptyPlanProject(), g = insertSurvey(p, room(Q).s), again = parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0];
    expect(again.elements).toEqual(parsePlan(serializePlan({ project: { ...p, pages: [again] }, assets: {} })).project.pages[0].elements); expect(again.survey!.shapes).toEqual(g.survey!.shapes);
    expect(g.elements.filter((e) => e.type === "measure").length).toBe(4); expect(g.elements.some((e) => e.type === "note" && /Raum 1\n≈ 11,\d m² · Höhe 2,50 m/.test(e.text))).toBe(true);
  });
  it("Blick trifft Wand und Ecke oben", () => {
    const { x } = room([v3(0, 0, 0), v3(4000, 0, 0), v3(4000, 3000, 0), v3(0, 3000, 0)]), eye = v3(2000, 1500, 1500);
    near(hitWall(x, at(eye, v3(4000, 1000, 2000)))!.p, v3(4000, 1000, 2000)); near(cornerTop(x, at(eye, v3(4000, 3000, 2400)))!, v3(4000, 3000, 2400)); expect(cornerTop(x, at(eye, v3(4000, 1500, 2400)))).toBeNull();
  });
  it("Loch gleich nach einer Ecke liegt in der neuen Wand, geradeaus geht durch die Querwand", () => {
    const s = emptySurvey(), wall = { kind: "wand" as const, n: v3(0, -1, 0) }, r = startRun(s, s.rooms[0].id, v3(0, 0, 2000), wall); addLeg(r, v3(-2000, 0, 2000), wall);
    const c = jump("links", 90, v3(-1, 0, 0), wall, v3(0, 1, 0)); expect(c.corner).toBe("innen");
    near(endWithHole(s, r, c.surf).surf.n, v3(1, 0, 0), 0.01);
    expect(holeWays(UP, wall).map((w) => w.id)).toEqual(["wand"]);
    near(holeWays(v3(-1, 0, 0), wall)[1].surf.n, v3(1, 0, 0), 0.01);
    const D = holeWays(v3(0, 1, 0), { kind: "decke", n: v3(0, 0, -1) }); expect(D.map((w) => w.id)).toEqual(["gerade", "links", "rechts", "decke"]);
    near(D[2].surf.n, v3(-1, 0, 0), 0.01);
  });
});
