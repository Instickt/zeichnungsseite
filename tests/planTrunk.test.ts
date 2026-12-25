import { describe, expect, it } from "vitest";
import { computeBom } from "../src/plan/bom";
import { makeDevice, makePipe, placeholderDevice } from "../src/plan/elements";
import { emptyPlanProject, makePage, type Device, type Duct, type Pipe, type PlanProject } from "../src/plan/model";
import { addCompanions } from "../src/plan/mouseMenu";
import { mergeLines, networkOf, splitLine } from "../src/plan/network";
import { lineRuns } from "../src/plan/runs3d";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { ductCheck, growOutdoor, indoorsAt, meetingOf, routeOf, setAlong, sharedLength } from "../src/plan/trunk";

const at = (x: number, y: number) => ({ x, y });
const line = (id: string, p: [number, number][], from: string | null = null, to: string | null = null): Pipe => ({ ...makePipe(p.map(([x, y]) => at(x, y)), "kaelte-saug"), id, deviceId: from, endDeviceId: to, diameter: 9.52, dimension: '3/8"' });
/** AG bei 0/0, WG 1 am Ende einer 10 m langen Leitung; WG 2 und WG 3 treffen bei 6 m und 8 m darauf */
function plan(): { p: PlanProject; g: PlanProject["pages"][0] } {
  const p = emptyPlanProject(), g = p.pages[0] ?? makePage("plan", "Blatt 1");
  p.pages = [g]; p.activePageId = g.id;
  g.calibration = { mmPerPx: 1, method: "blank", note: "" } as never;
  const dev = (id: string, kind: Device["kind"], x: number, y: number) => ({ ...makeDevice(at(x, y), kind, id.toUpperCase()), id });
  g.elements = [dev("ag", "aussengeraet", 0, 0), dev("w1", "wandgeraet", 10000, 0), dev("w2", "wandgeraet", 6000, 3000), dev("w3", "wandgeraet", 8000, 4000),
    line("a", [[0, 0], [10000, 0]], "ag", "w1"), line("b", [[6000, 3000], [6000, 0]], "w2"), line("c", [[8000, 4000], [8000, 0]], "w3")];
  return { p, g };
}
const pipe = (g: PlanProject["pages"][0], id: string) => g.elements.find((e) => e.id === id) as Pipe;
const own = (g: PlanProject["pages"][0], id: string) => setAlong(g, id, false, meetingOf(g, id, false));
const roundtrip = (p: PlanProject) => parsePlan(serializePlan({ project: p } as never)).project;
const metres = (p: PlanProject) => computeBom(p).filter((r) => r.group === "Rohrleitungen").reduce((s, r) => s + (r.qty ?? 0), 0);

describe("Mehrere Innengeräte an einem Außengerät", () => {
  it("erkennt, wo eine Leitung auf den Weg zum Außengerät trifft", () => {
    const { g } = plan(), m = meetingOf(g, "b", false);
    expect(m).toMatchObject({ hostId: "a", toStart: true });
    expect(m!.device!.id).toBe("ag");
    expect(meetingOf(g, "b", true)).toBeNull();
    expect(meetingOf(g, "a", true)).toBeNull();
  });
  it("eigene Leitungen zählen bis zum Außengerät, Abzweige nur einmal", () => {
    const { p, g } = plan();
    expect(metres(p)).toBeCloseTo(17);
    expect(networkOf(g).parts.filter((x) => x.kind !== "bogen")).toHaveLength(2);
    own(g, "b"); own(g, "c");
    expect(sharedLength(g, pipe(g, "b"))).toBeCloseTo(6000);
    expect(metres(p)).toBeCloseTo(10 + 9 + 12);
    const rows = computeBom(p);
    expect(rows.find((r) => r.line)!.line!.pieces.map(Math.round).sort((x, y) => x - y)).toEqual([9000, 10000, 12000]);
    expect(rows.some((r) => /T-Stück|Abzweig/.test(r.text))).toBe(false);
    const net = networkOf(g);
    expect(net.systems.filter((s) => s.devices.some((d) => d.id === "ag"))).toHaveLength(3);
    expect(net.nodeOf("b", false)).toMatchObject({ along: true, open: false, target: "ag" });
    expect(net.riders.get("a")!.map((r) => r.line.id)).toEqual(["b", "c"]);
  });
  it("zurück zum Abzweig", () => {
    const { p, g } = plan(); own(g, "b"); setAlong(g, "b", false, null);
    expect(pipe(g, "b").along).toBeUndefined(); expect(metres(p)).toBeCloseTo(17);
  });
  it("Kette: läuft neben einer Leitung, die selbst einzeln läuft", () => {
    const { g } = plan(); own(g, "b");
    g.elements.push(line("d", [[9000, 1500], [6000, 1500]]));
    const m = meetingOf(g, "d", false)!;
    expect(m).toMatchObject({ hostId: "b", toStart: false }); expect(m.device!.id).toBe("ag");
    setAlong(g, "d", false, m); expect(sharedLength(g, pipe(g, "d"))).toBeCloseTo(7500);
  });
  it("Teilen und Zusammenfassen der anderen Leitung ändert nichts", () => {
    const { g } = plan(); own(g, "b"); own(g, "c");
    splitLine(g, "a", at(7000, 0), "a2");
    expect(pipe(g, "b").along!.id).toBe("a"); expect(pipe(g, "c").along!.id).toBe("a2");
    expect(sharedLength(g, pipe(g, "c"))).toBeCloseTo(8000);
    expect(mergeLines(g, { id: "a", atStart: false }, { id: "a2", atStart: true })).toBe(true);
    expect(sharedLength(g, pipe(g, "c"))).toBeCloseTo(8000); expect(sharedLength(g, pipe(g, "b"))).toBeCloseTo(6000);
  });
  it("Ende weggezogen oder andere Leitung fehlt: keine gemeinsame Strecke mehr", () => {
    const { g } = plan(); own(g, "b");
    pipe(g, "b").points[1] = at(6000, 900); expect(routeOf(g, pipe(g, "b"))).toBeNull(); expect(networkOf(g).nodeOf("b", false)!.open).toBe(true);
    pipe(g, "b").points[1] = at(6000, 0); g.elements = g.elements.filter((e) => e.id !== "a"); expect(routeOf(g, pipe(g, "b"))).toBeNull();
  });
  it("Bögen der gemeinsamen Strecke zählen je Leitung", () => {
    const { p, g } = plan(); pipe(g, "a").points = [at(0, 0), at(3000, 0), at(3000, 0), at(3000, -2000), at(6000, -2000), at(6000, 0), at(10000, 0)].filter((_, i) => i !== 2);
    own(g, "b");
    const bends = computeBom(p).filter((r) => /Bogen/.test(r.text)).reduce((s, r) => s + (r.qty ?? 0), 0);
    expect(bends).toBeGreaterThanOrEqual(7);
  });
  it("Strom läuft einzeln mit, Kondensat und Kabelkanal bleiben verbunden", () => {
    const { p, g } = plan(); own(g, "b");
    addCompanions(p, "b", "kaelte-fluessig", { second: true, refr: false, duct: true, cond: true, elec: true });
    const pack = g.elements.filter((e): e is Pipe | Duct => (e.type === "pipe" || e.type === "duct") && e.bundle === pipe(g, "b").bundle);
    expect(pack.filter((e) => e.along).map((e) => (e as Pipe).kind).sort()).toEqual(["elektro", "kaelte-fluessig", "kaelte-saug"]);
    expect(pack.some((e) => e.type === "duct" && e.along)).toBe(false);
  });
  it("Außengerät wächst mit den Innengeräten, eingetragene Zahl wird nie kleiner", () => {
    const { p, g } = plan(), ag = g.elements[0] as Device;
    expect(placeholderDevice(ag)).toEqual({ w: 900, h: 350 });
    own(g, "b"); own(g, "c"); expect(indoorsAt(g, ag).map((d) => d.id).sort()).toEqual(["w1", "w2", "w3"]);
    growOutdoor(g); expect(ag.units).toBe(3);
    ag.units = 5; growOutdoor(g); expect(ag.units).toBe(5);
    expect(computeBom(p).find((r) => /Außengerät/.test(r.text))!.spec).toMatch(/Multi-Split für 5 Innengeräte/);
    const w = [1, 2, 4, 5].map((units) => placeholderDevice({ kind: "aussengeraet", units }).w); expect(w).toEqual([...w].sort((a, b) => a - b));
  });
  it("prüft den gemeinsamen Kabelkanal", () => {
    const { p, g } = plan();
    addCompanions(p, "a", "kaelte-fluessig", { second: true, refr: false, duct: true, cond: true, elec: true });
    for (const e of g.elements) if (e.type === "pipe") e.diameter ??= e.kind === "kondensat" ? 16 : 6.35;
    const d = g.elements.find((e): e is Duct => e.type === "duct")!; d.width = 60; d.height = 45;
    own(g, "b"); own(g, "c");
    for (const id of ["b", "c"]) addCompanions(p, id, "kaelte-fluessig", { second: true, refr: false, duct: false, cond: false, elec: true });
    for (const e of g.elements) if (e.type === "pipe") e.diameter ??= 6.35;
    const c = ductCheck(g, "b")!; expect(c).toMatchObject({ count: 3, ok: false }); expect(c.box!.w).toBeGreaterThan(60);
    d.width = c.box!.w; d.height = c.box!.h; expect(ductCheck(g, "b")!.ok).toBe(true);
  });
  it("bleibt beim Speichern erhalten, verwaiste Angaben fallen weg", () => {
    const { p, g } = plan(); own(g, "b"); (g.elements[0] as Device).units = 4;
    const q = roundtrip(p);
    expect(pipe(q.pages[0], "b").along).toEqual({ id: "a", atStart: false, toStart: true }); expect((q.pages[0].elements[0] as Device).units).toBe(4);
    g.elements = g.elements.filter((e) => e.id !== "a");
    expect(pipe(roundtrip(p).pages[0], "b").along).toBeUndefined();
  });
  it("3D: jede eigene Leitung liegt auch auf der gemeinsamen Strecke", () => {
    const { g } = plan(); own(g, "b"); own(g, "c");
    const s = lineRuns(g).filter((r) => r.shared); expect(s.map((r) => r.line.id)).toEqual(["b", "c"]);
    expect(Math.abs(s[0].points[0].y)).toBeGreaterThan(0); expect(s[0].points[0].y).not.toBeCloseTo(s[1].points[0].y);
  });
});
