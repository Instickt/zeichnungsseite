import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDevice, makePipe } from "../src/plan/elements";
import { assistantFindings, nextStep, ASSISTANT_DISCLAIMER } from "../src/plan/assistant";

describe("Assistent (lokal)", () => {
  it("findet Lücken und Widersprüche, ohne Werte zu ergänzen", () => {
    const p = emptyPlanProject();
    p.meta.name = "Test"; p.meta.object = "Ort";
    const wg = makeDevice({ x: 0, y: 0 }, "wandgeraet", "WG 1");
    const k = makePipe([{ x: 0, y: 0 }, { x: 3000, y: 0 }], "kondensat");
    k.deviceId = wg.id;
    k.heights.start = 2500; k.heights.end = 2600; // steigt
    p.pages[0].elements.push(wg, k, makeDevice({ x: 5, y: 5 }, "wandgeraet", "WG 1"));
    const before = JSON.stringify(p);
    const t = assistantFindings(p).map((f) => f.text);
    expect(JSON.stringify(p)).toBe(before); // nichts verändert
    expect(t.some((x) => x.includes("steigt"))).toBe(true);
    expect(t.some((x) => x.includes("„WG 1“ kommt 2-mal vor"))).toBe(true);
    expect(t.some((x) => x.includes("Durchmesser/Dimension offen"))).toBe(true);
    expect(t.some((x) => x.includes("keine Kältemittelleitung"))).toBe(true);
    expect(t.join(" ")).not.toMatch(/geprüft und freigegeben|ist korrekt|normgerecht/);
  });
  it("nennt einen nächsten Schritt und betont, dass nichts geprüft wird", () => {
    const p = emptyPlanProject();
    expect(nextStep(p)).toContain("Hallenplan laden");
    expect(ASSISTANT_DISCLAIMER).toContain("nicht für geprüft");
  });
});
