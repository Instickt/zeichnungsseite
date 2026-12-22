import { describe, expect, it } from "vitest";
import { bomCsv, bomTotal, bomTree, totalMass } from "../src/asm/bom";
import { mountSteps, stepOffsets } from "../src/asm/explode";
import { emptyDoc, isHidden, isLocked, itemKey, parse, partsIn, placeNode, dissolveGroup, rigidOf, serialize, treeOf, nodeId, type AsmDoc, type AsmPart } from "../src/asm/model";
import { stdKey, stdMaterial, type StdSpec } from "../src/asm/normteile";
import type { PartGeom } from "../src/asm/topo";

const part = (id: string, geom: string, extra: Partial<AsmPart> = {}): AsmPart => ({ id, name: id, geom, color: "#5b8def", fixed: false, pose: { p: [0, 0, 0], q: [0, 0, 0, 1] }, ...extra });
const spec = (grade: string): StdSpec => ({ kind: "ISO4762", size: "M8", length: 30, grade, finish: "verzinkt" });
const doc = (): AsmDoc => ({ ...emptyDoc(), files: { "file:a": { name: "a.step", text: "A" }, "file:b": { name: "b.step", text: "B" } },
  parts: [part("a", "file:a", { fixed: true }), part("b1", "file:b", { name: "Bolzen" }), part("b2", "file:b", { name: "Bolzen (2)" }), part("s1", stdKey(spec("8.8")), { std: spec("8.8") }), part("s2", stdKey(spec("A2-70")), { std: spec("A2-70") })],
  groups: [{ id: "g1", name: "Außen" }, { id: "g2", name: "Innen", parent: "g1" }] });
/** Würfel 10 × 10 × 10: genügt für Volumen und Schwerpunkt */
const cube = (): PartGeom => {
  const v = [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10], t = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { volume: 1000, mesh: { vertices: new Float32Array(v), triangles: new Uint32Array(t) } } as unknown as PartGeom;
};

describe("Baugruppenbaum", () => {
  it("Verschachteln, Sperren und Ausblenden gelten für alles darunter", () => {
    const d = doc();
    expect(placeNode(d, "b1", "g2", null)).toBe(true);
    expect(partsIn(d, "g1").map((p) => p.id)).toEqual(["b1"]);
    d.groups[0].hidden = true; d.groups[0].locked = true; d.groups[0].rigid = true;
    const b = d.parts.find((p) => p.id === "b1")!;
    expect([isHidden(d, b), isLocked(d, b), rigidOf(d, b)]).toEqual([true, true, "g1"]);
    expect(isHidden(d, d.parts.find((p) => p.id === "b2")!)).toBe(false);
  });
  it("eine Gruppe passt nicht in sich selbst", () => expect(placeNode(doc(), "g1", "g2", null)).toBe(false));
  it("Reihenfolge und Auflösen", () => {
    const d = doc(); d.groups = [d.groups[0]];
    placeNode(d, "b2", undefined, "a");
    expect(treeOf(d).filter((n) => n.kind === "part").map(nodeId).slice(0, 2)).toEqual(["b2", "a"]);
    placeNode(d, "b1", "g1", null); dissolveGroup(d, "g1");
    expect(d.groups).toEqual([]); expect(d.parts.find((p) => p.id === "b1")!.group).toBeUndefined();
  });
  it("Speichern und Öffnen behält Gruppen, Angaben und Schritte; alte Dateien gehen weiter auf", () => {
    const d = doc(); d.items["file:a"] = { no: "100-01" }; d.steps = [{ id: "e1", name: "Bolzen", parts: ["b1"], dir: [0, 0, 1], dist: 50 }]; placeNode(d, "b1", "g2", null);
    const r = parse(serialize(d));
    expect([r.groups.length, r.items["file:a"].no, r.steps[0].dist, r.parts.find((p) => p.id === "b1")!.group]).toEqual([2, "100-01", 50, "g2"]);
    const old = JSON.parse(serialize(doc())); delete old.groups; delete old.items; delete old.steps;
    expect(parse(JSON.stringify(old)).groups).toEqual([]);
  });
});

describe("Stückliste", () => {
  const geom = () => cube();
  it("gleiche Teile zählen als Instanzen, andere Ausführung ist eine eigene Position", () => {
    const rows = bomTotal(doc(), geom);
    expect(rows.map((r) => r.qty).sort()).toEqual([1, 1, 1, 2]);
    expect(rows.find((r) => r.name === "Bolzen")!.qty).toBe(2);
    expect(itemKey(doc().parts[3])).not.toBe(itemKey(doc().parts[4]));
  });
  it("Gewicht: geschätzt, berechnet, eingegeben", () => {
    const d = doc(), row = () => bomTotal(d, geom).find((r) => r.name === "a")!;
    expect([row().massSrc, row().mass]).toEqual(["geschätzt", expect.closeTo(0.00785, 6)]);
    d.items["file:a"] = { material: "Aluminium", density: 2.7 }; expect([row().massSrc, row().mass]).toEqual(["berechnet", expect.closeTo(0.0027, 6)]);
    d.items["file:a"].mass = 0.5; expect([row().massSrc, row().mass]).toEqual(["eingegeben", 0.5]);
  });
  it("gegliederte Liste hat dieselbe Gesamtmenge", () => {
    const d = doc(); placeNode(d, "b1", "g2", null); placeNode(d, "s1", "g1", null);
    const tags = bomTree(d, geom).map((r) => String(r.tag));
    expect(tags.some((t) => /^\d+\.\d+\.\d+$/.test(t))).toBe(true);
    expect(bomTotal(d, geom).reduce((n, r) => n + r.qty, 0)).toBe(5);
  });
  it("Schwerpunkt eines Würfels liegt in der Mitte", () => {
    const d = doc(); d.parts = [d.parts[0]]; d.groups = [];
    totalMass(d, geom).center!.forEach((x) => expect(x).toBeCloseTo(5, 4));
  });
  it("CSV schützt Sonderzeichen und führt keine Formeln aus", () => {
    const d = doc(); d.items["file:a"] = { name: '=1+1;"x"' };
    const line = bomCsv(bomTotal(d, geom)).split(/\r?\n/).find((l) => l.includes("1+1"))!;
    expect(line).toContain('""x""'); expect(line).not.toMatch(/;"?=1/);
  });
  it("Edelstahl hat eine andere Dichte als Stahl", () => expect(stdMaterial(spec("A2-70")).density).toBeGreaterThan(stdMaterial(spec("8.8")).density));
});

it("Explosion: Schritte laufen nacheinander, am Ende volle Strecke", () => {
  const s = [{ id: "1", name: "", parts: ["x"], dir: [0, 0, 1] as [number, number, number], dist: 40 }, { id: "2", name: "", parts: ["x", "y"], dir: [1, 0, 0] as [number, number, number], dist: 20 }];
  const len = (v?: number[]) => Math.hypot(...(v ?? [0]));
  expect(len(stepOffsets(s, 0).get("x"))).toBe(0);
  const end = stepOffsets(s, 1); expect(end.get("x")).toEqual([20, 0, 40]); expect(end.get("y")).toEqual([20, 0, 0]);
});
it("Montage läuft rückwärts: Grundteile, Schraube, dann Mutter", () => {
  const d = doc(); d.parts = [d.parts[0], part("m", "file:b"), part("s", "file:b")];
  const st = (id: string, name: string, p: string) => ({ id, name, parts: [p], dir: [0, 0, 1] as [number, number, number], dist: 40 });
  d.steps = [st("1", "Muttern nach unten", "m"), st("2", "Schrauben nach oben", "s")];
  expect(mountSteps(d).map((x) => x.name)).toEqual(["Grundteile bereitlegen", "Schrauben einsetzen", "Muttern einsetzen"]);
});
