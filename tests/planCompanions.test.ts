import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDuct, makePipe } from "../src/plan/elements";
import { addCompanions, companionKinds, existingCompanions, fillDuct, mainOfBundle, removeCompanions } from "../src/plan/mouseMenu";

const kinds = (p: ReturnType<typeof emptyPlanProject>) => p.pages[0].elements.map((e) => (e.type === "pipe" ? e.kind : e.type === "duct" ? e.medium : e.type)).sort();

describe("Was läuft mit? – alle Begleiter für die Klimamontage", () => {
  it("fragt zu jeder Leitungsart alle anderen Begleiter ab", () => {
    expect(companionKinds("kondensat")).toEqual(["refr", "duct", "elec"]);
    expect(companionKinds("elektro")).toEqual(["refr", "duct", "cond"]);
    expect(companionKinds("kaelte-saug")).toEqual(["second", "duct", "cond", "elec"]);
    expect(companionKinds("kaelte-fluessig")).toEqual(["second", "duct", "cond", "elec"]);
  });

  it("Kondensat mit Kältemittel, Kabelkanal und Strom: legt Saug- und Flüssigkeitsleitung an, Abwahl entfernt beide", () => {
    const p = emptyPlanProject();
    const k = makePipe([{ x: 0, y: 0 }, { x: 4000, y: 0 }], "kondensat");
    p.pages[0].elements.push(k);
    addCompanions(p, k.id, null, { refr: true, duct: true, elec: true });
    expect(kinds(p)).toEqual(["elektro", "kabel", "kaelte-fluessig", "kaelte-saug", "kondensat"]);
    expect([...existingCompanions(p, k.id)].sort()).toEqual(["duct", "elec", "refr"]);
    const lanes = p.pages[0].elements.filter((e) => e.type === "pipe").map((e) => e.lane);
    expect(new Set(lanes).size).toBe(lanes.length);
    expect(removeCompanions(p, k.id, null, ["refr"])).toBe(2);
    expect(kinds(p)).toEqual(["elektro", "kabel", "kondensat"]);
  });

  it("Strom mit Kältemittel und Kondensat", () => {
    const p = emptyPlanProject();
    const s = makePipe([{ x: 0, y: 0 }, { x: 2000, y: 0 }], "elektro");
    p.pages[0].elements.push(s);
    addCompanions(p, s.id, null, { refr: true, cond: true });
    expect(kinds(p)).toEqual(["elektro", "kaelte-fluessig", "kaelte-saug", "kondensat"]);
  });

  it("Kabelkanal: gewählte Leitungen liegen danach im Kanal (ein Paket)", () => {
    const p = emptyPlanProject();
    const d = makeDuct([{ x: 0, y: 0 }, { x: 3000, y: 0 }], "kabel", "rect");
    p.pages[0].elements.push(d);
    fillDuct(p, d.id, { refr: true, cond: true, elec: true });
    expect(kinds(p)).toEqual(["elektro", "kabel", "kaelte-fluessig", "kaelte-saug", "kondensat"]);
    const els = p.pages[0].elements;
    expect(new Set(els.map((e) => (e.type === "pipe" || e.type === "duct" ? e.bundle : ""))).size).toBe(1);
    const main = mainOfBundle(p, d.id)!;
    expect(els.find((e) => e.id === main)?.type === "pipe").toBe(true);
    expect([...existingCompanions(p, main)].sort()).toEqual(["cond", "duct", "elec", "second"]);
  });

  it("Kabelkanal nur mit Strom", () => {
    const p = emptyPlanProject();
    const d = makeDuct([{ x: 0, y: 0 }, { x: 3000, y: 0 }], "kabel", "rect");
    p.pages[0].elements.push(d);
    fillDuct(p, d.id, { refr: false, cond: false, elec: true });
    expect(kinds(p)).toEqual(["elektro", "kabel"]);
  });
});
