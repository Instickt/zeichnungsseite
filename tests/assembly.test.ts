import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDevice, makeDuct, makePipe } from "../src/plan/elements";
import { assemblyCsv, assemblyIssues, makeStep, period, suggestSteps } from "../src/plan/assembly";
import { parsePlan, serializePlan } from "../src/plan/storage";

describe("Montageplanung", () => {
  it("schlägt nur Schritte für vorhandene Bauteile vor, ohne Termine und Personal", () => {
    const p = emptyPlanProject();
    p.pages[0].elements.push(makeDevice({ x: 0, y: 0 }, "wandgeraet", "WG 1"), makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kaelte-saug"), makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kondensat"));
    const s = suggestSteps(p);
    expect(s.map((x) => x.title)).toEqual(["Geräte setzen und befestigen", "Kältemittelleitungen verlegen", "Kondensatleitungen verlegen"]);
    expect(s.every((x) => x.start === "" && x.crew === null && x.staff === "")).toBe(true);
    p.pages[0].elements.push(makeDuct([{ x: 0, y: 0 }, { x: 1, y: 0 }], "abluft", "rect"));
    expect(suggestSteps(p).some((x) => x.title === "Luftkanäle montieren" && x.scope.includes("Abluft"))).toBe(true);
  });
  it("meldet offene Angaben und unlogische Zeiträume", () => {
    const a = makeStep("Leitungen verlegen");
    const b = { ...makeStep("Geräte"), start: "2026-12-20", end: "2026-12-18", crew: 2 };
    const t = assemblyIssues([a, b]).map((x) => x.text);
    expect(t).toContain("Leitungen verlegen: Termin offen");
    expect(t).toContain("Leitungen verlegen: Personal offen");
    expect(t).toContain("Geräte: Ende liegt vor dem Beginn");
    expect(period(b)).toBe("20.12.2026 – 18.12.2026");
  });
  it("speichert und exportiert", () => {
    const p = emptyPlanProject();
    p.assembly.steps.push({ ...makeStep("Kanal montieren", "Halle 2"), start: "2026-12-14", crew: 3, staff: "Team Nord" });
    p.assembly.notes = "Hebebühne vor Ort";
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project;
    expect(back.assembly).toEqual(p.assembly);
    const csv = assemblyCsv(back);
    expect(csv).toContain('"1";"Kanal montieren";"Halle 2";"14.12.2026";"";"3";"Team Nord"');
    expect(csv).toContain("Hebebühne vor Ort");
  });
});
