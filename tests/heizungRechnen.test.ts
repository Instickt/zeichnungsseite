import { describe, expect, it } from "vitest";
import { CITIES, RAD_LENGTHS, bivalence, flowNeeded, hotWater, houseLoad, litres, needAt, newPlan, parseHeating, pickPipe, pipeFlow, pumpSize, radiatorPower, roomLoss, runs, sampleHouse, soundDistance, suggestRadiator, vessel, type RoomPlan } from "../src/heizung/calc";
import { insertPlanned, typedRoom, addTypedRoom } from "../src/heizung/toPlan";
import { emptyPlanProject } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { buildPlan, flattenPlan, mergePlans } from "../src/plan/liveDoc";

const room = (q: Partial<RoomPlan> = {}): RoomPlan => ({ id: "a", name: "A", kind: "wohnen", pts: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }], height: 2500, outer: [0], glass: 2, above: "warm", below: "warm", temp: 20, floor: false, radiator: null, ...q });

describe("Heizlast", () => {
  it("von Hand nachgerechnet: eine Außenwand, ein Fenster, Lüften", () => {
    const p = newPlan(); p.age = "1978"; p.outside = -12; // 32 K
    const l = roomLoss(p, room());
    expect(l.wall).toBeCloseTo((12.5 - 2) * 1.1 * 32, 6); expect(l.window).toBeCloseTo(2 * 2.8 * 32, 6); expect(l.air).toBeCloseTo(0.34 * 50 * 0.5 * 32, 6);
    expect(l.total).toBeCloseTo(l.wall + l.window + l.air, 6); expect(l.roof + l.base).toBe(0);
  });
  it("Dach und Keller zählen nur, wenn sie da sind; Dämmen hilft immer oder schadet nie", () => {
    const p = newPlan(), a = roomLoss(p, room()).total, b = roomLoss(p, room({ above: "dach" })).total, c = roomLoss(p, room({ below: "kalt" })).total; expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(a);
    for (const age of ["1918", "1978", "2002"]) { p.age = age; p.renewed = { wall: false, roof: false, base: false, window: false }; const x = roomLoss(p, room({ above: "dach", below: "kalt" })).total; p.renewed = { wall: true, roof: true, base: true, window: true }; expect(roomLoss(p, room({ above: "dach", below: "kalt" })).total).toBeLessThanOrEqual(x); }
  });
  it("mehr Fenster als Wand gibt keine negative Wand", () => { const l = roomLoss(newPlan(), room({ glass: 400 })); expect(l.wall).toBe(0); expect(l.window).toBeCloseTo(12.5 * 2.8 * 32, 6); });
});
describe("Heizkörper", () => {
  it("Normleistung bei 75/65/20 und bekannter Wert bei 55/45", () => { const x = { type: 22 as const, height: 600, length: 1000 }; expect(radiatorPower(x, 75, 20)).toBeCloseTo(1688, 0); expect(radiatorPower(x, 55, 20) / 1688).toBeCloseTo(0.51, 1); });
  it("der Vorschlag reicht, der nächstkürzere nicht", () => { for (const w of [300, 800, 1500]) { const s = suggestRadiator(w, 45, 20)!, i = RAD_LENGTHS.indexOf(s.length); expect(radiatorPower(s, 45, 20)).toBeGreaterThanOrEqual(w); if (i) expect(radiatorPower({ ...s, length: RAD_LENGTHS[i - 1] }, 45, 20)).toBeLessThan(w); } });
  it("nötiger Vorlauf ist der kleinste, der reicht", () => { const x = { type: 22 as const, height: 600, length: 1000 }, f = flowNeeded(x, 900, 20)!; expect(radiatorPower(x, f, 20)).toBeGreaterThanOrEqual(900); expect(radiatorPower(x, f - 1, 20)).toBeLessThan(900); expect(flowNeeded(x, 9000, 20)).toBeNull(); });
  it("kälter als der Raum gibt keine Wärme", () => expect(radiatorPower({ type: 22, height: 600, length: 1000 }, 35, 30)).toBe(0));
});
describe("Wärmepumpe und Schall", () => {
  it("Heizlast, Warmwasser und Sperrzeit", () => { const p = sampleHouse(), l = houseLoad(p) / 1000; expect(pumpSize(p)).toBeCloseTo(l + 0.8, 6); p.block = 4; expect(pumpSize(p)).toBeCloseTo((l + 0.8) * 1.2, 6); expect(needAt(p, p.outside)).toBeCloseTo(pumpSize(p), 6); });
  it("Bivalenzpunkt liegt auf beiden Linien; großes Gerät braucht keinen Heizstab", () => { const p = sampleHouse(); expect(bivalence(p)).toBeNull(); p.pump.cold = 7; p.pump.mild = 8; const b = bivalence(p)!; expect(b.temp).toBeGreaterThan(p.outside); expect(b.rod).toBeGreaterThan(1); p.pump.cold = 20; p.pump.mild = 22; expect(bivalence(p)!.rod).toBe(0); });
  it("Abstände wie in der Tabelle des LAI-Leitfadens (60 dB: 5,9 / 10,9 / 19,7 m), nie darunter", () => { for (const [z, m] of [["MI", 5.9], ["WA", 10.9], ["WR", 19.7]] as const) { const d = soundDistance(60, "frei", z); expect(d).toBeGreaterThanOrEqual(m); expect(d).toBeLessThan(m * 1.1); } });
});
describe("Rohre und Speicher", () => {
  it("Wassermenge und Reibung", () => { expect(litres(1163, 10)).toBeCloseTo(100, 6); const f = pipeFlow(1000, 25, 0.0015); expect(f.speed).toBeCloseTo(0.566, 2); expect(f.drop).toBeGreaterThan(120); expect(f.drop).toBeLessThan(190); expect(pipeFlow(0, 20, 0.0015).drop).toBe(0); });
  it("gewähltes Rohr hält die Grenzen ein; zu viel Wasser wird gemeldet", () => { for (const r of runs(sampleHouse())) { expect(r.ok).toBe(true); expect(r.flow.drop).toBeLessThanOrEqual(100); expect(r.flow.speed).toBeLessThanOrEqual(1); } expect(pickPipe(1e6, "kupfer", 1).ok).toBe(false); });
  it("Warmwasser nach IKZ: 4 Personen, 50 °C, rund 250 l", () => { const p = sampleHouse(); expect(hotWater(p).size).toBe(250); });
  it("Ausdehnungsgefäß: Formel von Hand, zu hohe Anlage ist nicht möglich", () => { const v = vessel(sampleHouse()); expect(v.need).toBeCloseTo(((v.grow + v.reserve) * 3.5) / (2.5 - v.pre), 6); expect(v.size!).toBeGreaterThanOrEqual(v.need); expect(vessel({ ...sampleHouse(), rise: 30 }).size).toBeNull(); });
  it("jede Stadt liegt im üblichen Bereich", () => { for (const [, t] of CITIES) { expect(t).toBeLessThanOrEqual(-7); expect(t).toBeGreaterThanOrEqual(-16); } });
});
describe("Sichern und gemeinsamer Raum", () => {
  it("überlebt Speichern, Öffnen und den Live-Abgleich", () => {
    const p = emptyPlanProject(); p.heating = sampleHouse(); expect(parsePlan(serializePlan({ project: p, assets: {} })).project.heating).toEqual(p.heating);
    expect(buildPlan(flattenPlan(p, new Map()))!.heating).toEqual(p.heating); expect(mergePlans(emptyPlanProject(), p).project.heating).toEqual(p.heating);
    expect(buildPlan(flattenPlan(emptyPlanProject(), new Map()))!.heating).toBeUndefined();
  });
  it("Unsinn aus einer Datei wird abgefangen", () => { expect(parseHeating("x")).toBeNull(); const q = parseHeating({ age: "9999", outside: 900, rooms: [{ id: "a", pts: [{ x: 0, y: 0 }] }, { id: "b", pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], outer: [0, 7, "x"], radiator: { type: 99, height: 600 } }] })!; expect(q.rooms).toHaveLength(1); expect(q.rooms[0].outer).toEqual([0]); expect(q.rooms[0].radiator).toBeNull(); expect(q.outside).toBeLessThanOrEqual(5); });
});
describe("In den Plan", () => {
  it("Größen an den Geräten, Heizkörper im gezeichneten Raum, zweimal verdoppelt nichts, eigene Marke bleibt", () => {
    const p = emptyPlanProject(), h = sampleHouse(), r = addTypedRoom(p, typedRoom(4000, 3000)); h.rooms[2].from = r.id; h.rooms[2].outer = [0];
    expect(insertPlanned(p, h)).toBe(1); const count = () => p.pages.flatMap((g) => g.elements).length, a = count(), b = p.bom.manual.length;
    const hk = p.pages.flatMap((g) => g.elements).find((e) => e.id === "hzhk-b3")!; if (hk.type !== "device") throw Error(); expect(hk.width).toBe(1000); expect(hk.at.y).toBeGreaterThan(0); expect(hk.at.y).toBeLessThan(200); expect(Math.abs(hk.rotation) % 360).toBe(180);
    const wp = p.pages.flatMap((g) => g.elements).find((e) => e.type === "device" && e.kind === "waermepumpe")!; if (wp.type !== "device") throw Error(); expect(wp.model).toContain("9,4 kW"); wp.model = "Marke X"; wp.note = "";
    insertPlanned(p, h); expect(count()).toBe(a); expect(p.bom.manual.length).toBe(b); expect(wp.model).toBe("Marke X");
    h.rooms[2].floor = true; insertPlanned(p, h); expect(p.pages.flatMap((g) => g.elements).some((e) => e.id === "hzhk-b3")).toBe(false);
  });
});
