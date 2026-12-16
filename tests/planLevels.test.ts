import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDevice, makeDuct, makeFitting, makePipe } from "../src/plan/elements";
import { addLevel, freePorts, levelsOf, looseEnds, removeLevel, riserOf, strandLength, levelView, formatHeight } from "../src/plan/levels";
import { computeBom } from "../src/plan/bom";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { addCompanions, existingCompanions, mainOfBundle, pairOf, removeCompanions } from "../src/plan/mouseMenu";

function twoLevels() {
  const p = emptyPlanProject();
  const page = p.pages[0];
  const ground = levelsOf(page)[0];
  const r = addLevel(page, 2800);
  if ("error" in r) throw new Error(r.error);
  const a = makePipe([{ x: 0, y: 0 }, { x: 5800, y: 0 }], "kaelte-saug");
  a.level = ground.id;
  const b = makePipe([{ x: 5800, y: 0 }, { x: 5800, y: 14000 }], "kaelte-saug");
  b.level = r.level.id;
  b.join = { id: a.id, atStart: false };
  page.elements.push(a, b);
  return { p, page, ground, upper: r.level, a, b };
}

describe("Ebenen der Leitungsplanung", () => {
  it("hat ohne angelegte Ebenen genau eine Ebene auf Bodenhöhe", () => {
    const page = emptyPlanProject().pages[0];
    const ls = levelsOf(page);
    expect(ls).toHaveLength(1);
    expect(ls[0].height).toBe(0);
    expect(page.levels).toBeUndefined();
  });

  it("lehnt eine zweite Ebene auf derselben Höhe ab", () => {
    const page = emptyPlanProject().pages[0];
    expect("level" in addLevel(page, 2500)).toBe(true);
    expect(addLevel(page, 2500)).toEqual({ error: expect.any(String) });
    expect(addLevel(page, Number.NaN)).toEqual({ error: expect.any(String) });
  });

  it("zeigt freie Enden anderer Ebenen, belegte nicht", () => {
    const { page, ground, upper, a } = twoLevels();
    // auf Ebene 1 ist nur noch das freie Ende oben (Ende der Fortsetzung) sichtbar
    const onGround = looseEnds(page, ground.id);
    expect(onGround.every((x) => x.level.id === upper.id)).toBe(true);
    expect(onGround.some((x) => !x.atStart)).toBe(true);
    // auf Ebene 2: das Ende von a ist belegt, nur sein Anfang ist frei
    const onUpper = looseEnds(page, upper.id);
    expect(onUpper.map((x) => [x.id, x.atStart])).toEqual([[a.id, true]]);
  });

  it("rechnet das senkrechte Stück aus den Ebenenhöhen", () => {
    const { page, a, b } = twoLevels();
    expect(riserOf(page, a)).toBeNull();
    expect(riserOf(page, b)?.length).toBe(2800);
    expect(strandLength(page, a)).toBeCloseTo(5800 + 2800 + 14000, 6);
  });

  it("zählt das senkrechte Stück in der Stückliste mit", () => {
    const { p } = twoLevels();
    const row = computeBom(p).find((r) => r.text === "Kältemittel Saugleitung")!;
    expect(row.qty).toBeCloseTo(22.6, 6);
    expect(row.source).toContain("senkrechter Stücke");
  });

  it("zählt bei einem Luftkanal je Ebenenwechsel 2 Bögen", () => {
    const p = emptyPlanProject();
    const page = p.pages[0];
    const up = addLevel(page, 3000);
    if ("error" in up) throw new Error(up.error);
    const d1 = makeDuct([{ x: 0, y: 0 }, { x: 2000, y: 0 }], "zuluft", "rect");
    const d2 = makeDuct([{ x: 2000, y: 0 }, { x: 4000, y: 0 }], "zuluft", "rect");
    d2.level = up.level.id; d2.join = { id: d1.id, atStart: false };
    page.elements.push(d1, d2);
    const bends = computeBom(p).filter((r) => r.key.startsWith("bend|"));
    expect(bends.reduce((s, r) => s + (r.qty ?? 0), 0)).toBe(2);
  });

  it("schreibt eine Konsole in die Stückliste", () => {
    const p = emptyPlanProject();
    const d = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG 1");
    d.mount = "wand";
    p.pages[0].elements.push(d);
    expect(computeBom(p).some((r) => r.text === "Wandkonsole" && r.qty === 1)).toBe(true);
  });

  it("legt Begleitleitungen im selben Bündel an", () => {
    const p = emptyPlanProject();
    const a = makePipe([{ x: 0, y: 0 }, { x: 3000, y: 0 }], "kaelte-saug");
    p.pages[0].elements.push(a);
    addCompanions(p, a.id, "kaelte-fluessig", { second: true, duct: true, cond: true, elec: true });
    const els = p.pages[0].elements;
    expect(els).toHaveLength(5);
    expect(new Set(els.map((e) => (e as { bundle?: string }).bundle)).size).toBe(1);
    expect(els.map((e) => e.type === "pipe" ? e.kind : "kabel").sort()).toEqual(["elektro", "kabel", "kaelte-fluessig", "kaelte-saug", "kondensat"].sort());
  });

  it("löscht beim Entfernen einer Ebene ihre Bauteile und löst Fortsetzungen", () => {
    const { page, upper, a, b } = twoLevels();
    const c = makePipe([{ x: 5800, y: 0 }, { x: 0, y: 0 }], "kaelte-saug");
    c.join = { id: b.id, atStart: false };
    page.elements.push(c);
    expect(removeLevel(page, upper.id)).toBe(true);
    expect(page.elements.map((e) => e.id)).toEqual([a.id, c.id]);
    expect(c.join).toBeNull();
    expect(removeLevel(page, levelsOf(page)[0].id)).toBe(false);
  });

  it("zeigt in der Ebenenansicht nur die Bauteile dieser Ebene", () => {
    const { page, upper, b } = twoLevels();
    expect(levelView(page, upper.id).elements).toEqual([b]);
  });

  it("speichert Ebenen und Fortsetzungen ohne Verlust", () => {
    const { p } = twoLevels();
    const back = parsePlan(serializePlan({ project: p, assets: {} }));
    expect(back.project.pages[0].levels).toEqual(p.pages[0].levels);
    expect(back.project.pages[0].elements).toEqual(p.pages[0].elements);
  });

  it("verwirft Fortsetzungen auf nicht vorhandene Leitungen beim Laden", () => {
    const { p, b } = twoLevels();
    p.pages[0].elements = [b];
    const back = parsePlan(serializePlan({ project: p, assets: {} }));
    const e = back.project.pages[0].elements[0];
    expect(e.type === "pipe" && e.join).toBeFalsy();
  });

  it("zeigt freie Abgänge eines T-Stücks, bis dort eine Leitung beginnt", () => {
    const p = emptyPlanProject();
    const page = p.pages[0];
    const g = levelsOf(page)[0].id;
    page.elements.push(makeDuct([{ x: 0, y: 0 }, { x: 4000, y: 0 }], "zuluft", "rect"));
    page.elements.push(makeFitting({ x: 4000, y: 0 }, "t-stueck", "zuluft"));
    const ports = freePorts(page, g);
    expect(ports.map((x) => [Math.round(x.port.point.x), Math.round(x.port.point.y)])).toEqual([[4000, 150], [4000, -150]]);
    page.elements.push(makeDuct([{ ...ports[0].port.point }, { x: 4000, y: 3000 }], "zuluft", "rect"));
    expect(freePorts(page, g)).toHaveLength(1);
  });

  it("zählt Ecken im Luftkanal als Bogen, aber nicht doppelt, wenn dort schon ein Bogen von Hand sitzt", () => {
    const p = emptyPlanProject();
    const page = p.pages[0];
    page.elements.push(makeDuct([{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2000 }, { x: 0, y: 2000 }], "zuluft", "rect"));
    const bends = () => computeBom(p).filter((r) => r.key.startsWith("bend|")).reduce((s, r) => s + (r.qty ?? 0), 0);
    expect(bends()).toBe(2);
    const f = makeFitting({ x: 3000, y: 0 }, "bogen", "zuluft");
    f.angle = "90°";
    page.elements.push(f);
    expect(bends()).toBe(1);
  });

  it("ergänzt Begleitleitungen nachträglich auf allen Ebenen des Strangs, mit Anschluss nach unten", () => {
    const { p, page, a, b, upper } = twoLevels();
    addCompanions(p, b.id, "kaelte-fluessig", { second: false, duct: false, cond: true, elec: false });
    const cond = page.elements.filter((e) => e.type === "pipe" && e.kind === "kondensat");
    expect(cond).toHaveLength(2);
    const lower = cond.find((e) => e.level !== upper.id)!, up = cond.find((e) => e.level === upper.id)!;
    expect(up.type === "pipe" && up.join).toEqual({ id: lower.id, atStart: false });
    expect(lower.type === "pipe" && lower.bundle).toBe(a.bundle);
    // zweiter Durchgang: Vorhandenes bleibt, nur Fehlendes kommt dazu
    expect([...existingCompanions(p, a.id)]).toEqual(["cond"]);
    addCompanions(p, a.id, "kaelte-fluessig", { second: false, duct: true, cond: true, elec: false });
    expect(page.elements.filter((e) => e.type === "pipe" && e.kind === "kondensat")).toHaveLength(2);
    expect(page.elements.filter((e) => e.type === "duct" && e.medium === "kabel")).toHaveLength(2);
    expect(computeBom(p).find((r) => r.text === "Kondensatleitung")?.qty).toBeCloseTo(22.6, 6);
  });

  it("findet zur angetippten Begleitleitung die Hauptleitung und entfernt abgewählte Begleitleitungen auf dem ganzen Strang", () => {
    const { p, page, a, b } = twoLevels();
    addCompanions(p, a.id, "kaelte-fluessig", { second: false, duct: true, cond: true, elec: true });
    const elec = page.elements.find((e) => e.type === "pipe" && e.kind === "elektro" && e.level !== b.level)!;
    expect(mainOfBundle(p, elec.id)).toBe(a.id);
    expect(removeCompanions(p, a.id, "kaelte-fluessig", ["cond"])).toBe(2);
    expect(page.elements.filter((e) => e.type === "pipe" && e.kind === "kondensat")).toHaveLength(0);
    expect(page.elements.filter((e) => e.type === "pipe" && e.kind === "elektro")).toHaveLength(2);
    expect(page.elements.filter((e) => e.type === "pipe" && e.kind === "kaelte-saug")).toHaveLength(2);
  });

  it("fragt bei jeder Leitung nach Begleitleitungen: Heizung Vorlauf bekommt den Rücklauf, Trinkwasser keine zweite Leitung", () => {
    expect(pairOf("heizung-vl")).toBe("heizung-rl");
    expect(pairOf("kaltwasser-rl")).toBe("kaltwasser-vl");
    expect(pairOf("trinkwasser")).toBeNull();
    const p = emptyPlanProject();
    const page = p.pages[0];
    const hz = makePipe([{ x: 0, y: 0 }, { x: 3000, y: 0 }], "heizung-vl");
    const tw = makePipe([{ x: 0, y: 1000 }, { x: 3000, y: 1000 }], "trinkwasser");
    page.elements.push(hz, tw);
    addCompanions(p, hz.id, pairOf(hz.kind), { second: true, duct: false, cond: false, elec: true });
    addCompanions(p, tw.id, pairOf(tw.kind), { second: true, duct: true, cond: false, elec: false });
    const kinds = page.elements.map((e) => (e.type === "pipe" ? e.kind : e.type === "duct" ? e.medium : e.type)).sort();
    expect(kinds).toEqual(["elektro", "heizung-rl", "heizung-vl", "kabel", "trinkwasser"]);
    expect([...existingCompanions(p, hz.id)].sort()).toEqual(["elec", "second"]);
  });

  it("schreibt Höhen lesbar", () => {
    expect(formatHeight(2500)).toBe("+2,50 m");
    expect(formatHeight(0)).toBe("±0,00 m");
  });
});
