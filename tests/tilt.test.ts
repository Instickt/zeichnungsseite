import { describe, expect, it } from "vitest";
import { buildSmart, type SmartPlan } from "../src/plan/smartBuild";
import { emptyPlanProject } from "../src/plan/model";
import type { Pipe } from "../src/plan/model";
import { retilt, tiltAt } from "../src/plan/tilt";

describe("Winkel nachträglich ändern", () => {
  const draw = (run?: number) => {
    const p = emptyPlanProject(), pg = p.pages[0], plan: SmartPlan = { out: "", height: 2300, twin: true, cond: true, elec: false, duct: false, ways: [{ unit: "", points: [{ x: 0, y: 0 }, { x: 8000, y: 0 }], joins: false, height: 300, jump: 2000, run }] };
    buildSmart(p, plan);
    return { p, pg, pipes: (k: string) => pg.elements.filter((e): e is Pipe => e.type === "pipe" && e.kind === k) };
  };
  it("senkrecht wird schräg, das nächste Stück und die Begleitleitungen rücken mit", () => {
    const { pg, pipes } = draw(), g = pipes("kaelte-saug"), t = tiltAt(pg, g[2].id)!;
    expect(t.line.id).toBe(g[1].id); expect(t.angle).toBe(90);
    retilt(pg, t, 45);
    for (const k of ["kaelte-saug", "kaelte-fluessig", "kondensat"]) { const q = pipes(k); expect(q[1].points[1].x).toBeCloseTo(4000, 3); expect(q[2].points[0].x).toBeCloseTo(4000, 3); expect(q[2].points[1].x).toBe(8000); }
    retilt(pg, tiltAt(pg, g[1].id)!, 90); expect(pipes("kaelte-saug")[1].points[1].x).toBe(2000);
  });
  it("flacher als der Platz erlaubt geht nicht; ohne Höhensprung kein Winkel", () => {
    const { pg, pipes } = draw(2000), g = pipes("kaelte-saug"), t = tiltAt(pg, g[1].id)!;
    expect(t.angle).toBeCloseTo(45, 3); retilt(pg, t, 5); expect(pipes("kaelte-saug")[1].points[1].x).toBeCloseTo(7950, 0);
    g[1].heights.end = g[1].heights.start; expect(tiltAt(pg, g[1].id)).toBeNull();
  });
});
