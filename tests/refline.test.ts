import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole, makeRefLine, type Project } from "../src/model";
import { plateSection } from "../src/plateSection";
import { sectionLetter, symmetryMarks, viewDir } from "../src/refline";
import { buildSheet } from "../src/sheet";
import { fingerprint } from "../src/status";
import { parseProject, serializeProject } from "../src/storage";

const area = (mp: number[][][][]) => mp.reduce((s, pg) => s + pg.reduce((a, ring, i) => {
  let A = 0;
  for (let k = 0; k < ring.length - 1; k++) A += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
  return a + (i === 0 ? 1 : -1) * Math.abs(A / 2);
}, 0), 0);
const box = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }];

function plate(): Project {
  const p = emptyProject();
  p.meta.thickness = 10;
  p.shapes.push(makeContour(box, true));
  return p;
}

describe("Schnitt durch die Platte", () => {
  it("volle Schnittfläche ohne Bohrungen", () => {
    const s = plateSection({ contour: box, holes: [], slots: [], grooves: [], t: 10, line: makeRefLine("section", { x: -5, y: 30 }, { x: 105, y: 30 }) });
    expect(s.hit).toBe(true);
    expect(area(s.material)).toBeCloseTo(1000, 6);
  });
  it("Durchgangsbohrung mittig geschnitten: Ø × t fehlt, Mittellinie vorhanden", () => {
    const h = makeHole({ x: 50, y: 30 }, 10);
    h.depthType = "through";
    const s = plateSection({ contour: box, holes: [h], slots: [], grooves: [], t: 10, line: makeRefLine("section", { x: -5, y: 30 }, { x: 105, y: 30 }) });
    expect(area(s.material)).toBeCloseTo(1000 - 100, 6);
    expect(s.material.length).toBe(2);
    expect(s.axes).toEqual([50]);
  });
  it("Sacklochbohrung ohne Tiefe wird nicht angenommen", () => {
    const h = makeHole({ x: 50, y: 30 }, 10);
    h.depthType = "blind"; h.depth = null;
    const s = plateSection({ contour: box, holes: [h], slots: [], grooves: [], t: 10, line: makeRefLine("section", { x: -5, y: 30 }, { x: 105, y: 30 }) });
    expect(area(s.material)).toBeCloseTo(1000, 6);
  });
  it("senkrechter Schnitt und Linie außerhalb", () => {
    const v = plateSection({ contour: box, holes: [], slots: [], grooves: [], t: 10, line: makeRefLine("section", { x: 40, y: -5 }, { x: 40, y: 65 }) });
    expect(area(v.material)).toBeCloseTo(600, 6);
    const miss = plateSection({ contour: box, holes: [], slots: [], grooves: [], t: 10, line: makeRefLine("section", { x: -5, y: 80 }, { x: 105, y: 80 }) });
    expect(miss.hit).toBe(false);
  });
  it("Blickrichtung umkehren spiegelt das Schnittbild", () => {
    const h = makeHole({ x: 20, y: 30 }, 10);
    h.depthType = "through";
    const l = makeRefLine("section", { x: -5, y: 30 }, { x: 105, y: 30 });
    expect(viewDir(l)).toEqual({ x: 0, y: 1 });
    l.flip = true;
    expect(viewDir(l)).toEqual({ x: 0, y: -1 });
    const s = plateSection({ contour: box, holes: [h], slots: [], grooves: [], t: 10, line: l });
    expect(s.axes).toEqual([80]);
  });
  it("Symmetriezeichen: vier Striche quer zur Linie", () => {
    const m = symmetryMarks({ x: 0, y: 0 }, { x: 100, y: 0 }, 4, 1);
    expect(m.length).toBe(4);
    for (const [a, b] of m) expect(a.x).toBeCloseTo(b.x, 9);
  });
});

describe("Linien auf dem Blatt", () => {
  it("Schnitt ersetzt die Vorderansicht, Buchstaben und Schraffur erscheinen", () => {
    const p = plate();
    const h = makeHole({ x: 50, y: 30 }, 10);
    h.depthType = "through";
    p.shapes.push(h);
    const before = buildSheet(p, "2026-12-14").primitives;
    const fp = fingerprint(p);
    p.lines.push(makeRefLine("section", { x: -5, y: 30 }, { x: 105, y: 30 }), makeRefLine("center", { x: 50, y: -5 }, { x: 50, y: 65 }), makeRefLine("symmetry", { x: -5, y: 30 }, { x: 105, y: 30 }));
    expect(fingerprint(p)).not.toBe(fp);
    expect(sectionLetter(p, p.lines[0])).toBe("A");
    const prim = buildSheet(p, "2026-12-14").primitives;
    const texts = prim.filter((x) => x.t === "text").map((x) => (x as { text: string }).text);
    expect(texts).toContain("Schnitt A–A");
    expect(texts).not.toContain("Vorderansicht");
    expect(texts).toContain("Seitenansicht von links");
    expect(texts.filter((x) => x === "A").length).toBe(2);
    expect(prim.filter((x) => x.t === "arrow").length).toBeGreaterThanOrEqual(2);
    const thin = (ps: typeof prim) => ps.filter((x) => x.t === "line" && x.kind === "thin").length;
    expect(thin(prim) - thin(before)).toBeGreaterThan(10); // Schraffur + Symmetriezeichen
    const center = (ps: typeof prim) => ps.filter((x) => x.t === "line" && x.kind === "center").length;
    expect(center(prim) - center(before)).toBeGreaterThanOrEqual(4);
  });
  it("Linien werden gespeichert und wieder geladen", () => {
    const p = plate();
    const l = makeRefLine("section", { x: 40, y: -5 }, { x: 40, y: 65 });
    l.flip = true;
    p.lines.push(l, makeRefLine("symmetry", { x: 0, y: 30 }, { x: 100, y: 30 }));
    const q = parseProject(serializeProject(p));
    expect(q.lines.map((x) => [x.type, x.flip ?? false])).toEqual([["section", true], ["symmetry", false]]);
    expect(q.lines[0].a).toEqual({ x: 40, y: -5 });
  });
});

describe("Schnitt: Innenkanten und Hohlräume", () => {
  const line = () => makeRefLine("section", { x: -5, y: 30 }, { x: 105, y: 30 });
  it("Senkung mittig geschnitten: Stufe in der Schnittfläche, Senkungsboden als sichtbare Kante", () => {
    const h = makeHole({ x: 50, y: 30 }, 10);
    h.depthType = "through"; h.counterbore = { diameter: 18, depth: 4 };
    const s = plateSection({ contour: box, holes: [h], slots: [], grooves: [], t: 10, line: line() });
    expect(area(s.material)).toBeCloseTo(1000 - 10 * 10 - 8 * 4, 6);
    expect(s.visible.some(([u0, z0, u1, z1]) => z0 === 6 && z1 === 6 && Math.abs(u0 - 41) < 1e-9 && Math.abs(u1 - 59) < 1e-9)).toBe(true);
  });
  it("Senkung neben der Bohrung geschnitten wird nicht vergessen", () => {
    const h = makeHole({ x: 50, y: 36 }, 10);
    h.depthType = "through"; h.counterbore = { diameter: 18, depth: 4 };
    const s = plateSection({ contour: box, holes: [h], slots: [], grooves: [], t: 10, line: line() });
    // Abstand 6: nur die Senkung (Ø18) wird getroffen, Breite 2·√(81−36)
    expect(area(s.material)).toBeCloseTo(1000 - 2 * Math.sqrt(45) * 4, 6);
  });
  it("Sackloch: Hohlraum frei, Bohrspitze geschnitten, Übergangskante sichtbar, kein erfundener Boden", () => {
    const h = makeHole({ x: 50, y: 30 }, 10);
    h.depthType = "blind"; h.depth = 6;
    const s = plateSection({ contour: box, holes: [h], slots: [], grooves: [], t: 10, line: line() });
    const tip = 5 / Math.tan((59 * Math.PI) / 180);
    expect(area(s.material)).toBeCloseTo(1000 - 10 * 6 - 5 * tip, 2);
    // Übergang Zylinder/Kegel bei z = 4
    expect(s.visible.some(([, z0, , z1]) => Math.abs(z0 - 4) < 1e-9 && Math.abs(z1 - 4) < 1e-9)).toBe(true);
    // ein zusammenhängendes Stück Material (Boden unter dem Sackloch bleibt erhalten)
    expect(s.material.length).toBe(1);
  });
  it("Kanten hinter der Schnittebene: L-förmige Platte zeigt die Stufe", () => {
    const L = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 30 }, { x: 100, y: 30 }, { x: 100, y: 60 }, { x: 0, y: 60 }];
    const s = plateSection({ contour: L, holes: [], slots: [], grooves: [], t: 10, line: makeRefLine("section", { x: -5, y: 10 }, { x: 105, y: 10 }) });
    // hinter y=10 wird das Teil breiter: sichtbare Kante bei u=50 und Umriss bis 100
    expect(s.visible.some(([u0, , u1]) => Math.abs(u0 - 50) < 1e-6 && Math.abs(u1 - 50) < 1e-6)).toBe(true);
    expect(Math.max(...s.visible.flatMap(([u0, , u1]) => [u0, u1]))).toBeCloseTo(100, 6);
    expect(area(s.material)).toBeCloseTo(500, 6);
    // Blickrichtung umkehren: hinter der Ebene liegt nur der schmale Teil – nichts reicht über die Schnittfläche hinaus
    const l2 = makeRefLine("section", { x: -5, y: 10 }, { x: 105, y: 10 }); l2.flip = true;
    const s2 = plateSection({ contour: L, holes: [], slots: [], grooves: [], t: 10, line: l2 });
    expect(Math.max(...s2.visible.flatMap(([u0, , u1]) => [u0, u1]))).toBeCloseTo(100, 6); // gespiegelt: 0..50 -> 50..100
    expect(Math.min(...s2.visible.flatMap(([u0, , u1]) => [u0, u1]))).toBeCloseTo(50, 6);
  });
});

import { edgeView } from "../src/views";
describe("Vorderansicht: Stufenkante", () => {
  it("Kante an einer nach hinten versetzten Stufe ist sichtbar (nicht verdeckt)", () => {
    const L = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 30 }, { x: 100, y: 30 }, { x: 100, y: 60 }, { x: 0, y: 60 }];
    const prim = edgeView({ contour: L, holes: [], t: 10, axis: "x", map: (u, z) => ({ x: u, y: z }) });
    const e = prim.find((p) => p.t === "line" && Math.abs(p.a.x - 50) < 1e-9 && Math.abs(p.b.x - 50) < 1e-9);
    expect(e && e.t === "line" ? e.kind : null).toBe("thick");
  });
});
