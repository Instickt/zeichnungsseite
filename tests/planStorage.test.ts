import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDuct, makeFitting, makePipe } from "../src/plan/elements";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { planIssues } from "../src/plan/issues";

describe("Planung: Leitungen speichern", () => {
  it("speichert Rohr, Kanal und Formteil ohne Verlust und ohne Ergänzungen", () => {
    const p = emptyPlanProject();
    const pipe = makePipe([{ x: 0, y: 0 }, { x: 1000, y: 0 }], "kondensat");
    pipe.diameter = 22;
    pipe.heights.start = 2800;
    pipe.heights.end = 0;
    const duct = makeDuct([{ x: 0, y: 500 }, { x: 3000, y: 500 }], "abluft", "round");
    const fit = makeFitting({ x: 100, y: 500 }, "bogen", "abluft");
    p.pages[0].elements.push(pipe, duct, fit);
    const back = parsePlan(serializePlan({ project: p, assets: {} }));
    const [a, b, c] = back.project.pages[0].elements;
    expect(a).toEqual(pipe);
    expect(b).toEqual(duct);
    expect(c).toEqual(fit);
    expect(b.type === "duct" && b.diameter).toBe(null); // bleibt offen
  });
  it("weist auf offene Maße und Höhen hin", () => {
    const p = emptyPlanProject();
    p.pages[0].elements.push(makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kaelte-saug"));
    const t = planIssues(p, p.pages[0]).map((i) => i.text).join(" | ");
    expect(t).toContain("1 Leitung ohne Maß");
    expect(t).toContain("ohne Höhenangabe");
  });
});
