import { describe, expect, it } from "vitest";
import { mark, mergeHeating, missing, newPlan, parseHeating, ready, sampleHouse, type HeatPlan } from "../src/heizung/calc";
import { buildPlan, flattenPlan, mergePlans } from "../src/plan/liveDoc";
import { emptyPlanProject } from "../src/plan/model";

const edit = (p: HeatPlan, fn: (q: HeatPlan) => void): HeatPlan => { const q = structuredClone(p); fn(q); return q; };
describe("Heizung: offene Angaben", () => {
  it("ein neues Haus gibt nichts vor", () => { const p = newPlan(); expect(ready(p)).toBe(false); expect(missing(p, true)[0].text).toBe("Baujahr, Ort oder kältester Tag, Personen"); });
  it("offen bleibt beim Sichern und Laden offen", () => { const p = newPlan(); mark(p, "age"); const q = parseHeating(JSON.parse(JSON.stringify(p)))!; expect(q.open).not.toContain("age"); expect(q.open).toContain("outside"); });
  it("Beispielhaus ist vollständig", () => expect(ready(sampleHouse(), true)).toBe(true));
});
describe("Heizung: gemeinsam", () => {
  const base = sampleHouse();
  it("verschiedene Felder im selben Raum bleiben beide", () => { const a = edit(base, (p) => { p.rooms[0].name = "Stube"; }), b = edit(base, (p) => { p.rooms[0].temp = 22; p.pump.cold = 7; }), m = mergeHeating(base, a, b); expect([m.rooms[0].name, m.rooms[0].temp, m.pump.cold]).toEqual(["Stube", 22, 7]); });
  it("neue und gelöschte Räume", () => { const a = edit(base, (p) => { p.rooms.push({ ...structuredClone(p.rooms[0]), id: "neu" }); }), b = edit(base, (p) => { p.rooms.shift(); }), m = mergeHeating(base, a, b); expect(m.rooms.map((r) => r.id)).toEqual([...base.rooms.slice(1).map((r) => r.id), "neu"]); });
  it("von anderen gelöscht, hier gerade geändert: bleibt", () => { const m = mergeHeating(base, edit(base, (p) => { p.rooms[0].temp = 23; }), edit(base, (p) => { p.rooms.shift(); })); expect(m.rooms.find((r) => r.id === base.rooms[0].id)?.temp).toBe(23); });
  it("beide füllen verschiedene offene Angaben aus", () => { const b0 = newPlan(), m = mergeHeating(b0, edit(b0, (p) => mark(p, "age")), edit(b0, (p) => mark(p, "outside"))); expect(m.open).toEqual(["persons", "place", "distance", "zone", "rise"]); });
  it("Einträge im gemeinsamen Raum ergeben wieder denselben Plan", () => {
    const p = emptyPlanProject(); p.heating = parseHeating(base)!; const e = flattenPlan(p, new Map());
    expect([...e.keys()].filter((k) => k.startsWith("hr:")).length).toBe(8); expect(buildPlan(e, p)!.heating).toEqual(p.heating);
    expect(buildPlan(flattenPlan(emptyPlanProject(), new Map()))!.heating).toBeUndefined();
    const into = emptyPlanProject(); into.heating = edit(parseHeating(base)!, (q) => { q.age = "2002"; }); expect(mergePlans(into, p).project.heating!.age).toBe("2002");
  });
});
