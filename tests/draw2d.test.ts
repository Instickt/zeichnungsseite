// Neue 2D-Formen auf dem Weg durchs Programm: Maße eintragen, speichern, Werkstattzeichnung, 3D-Übergabe, DXF.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { measureShapeVolumeProperties, setOC } from "replicad";
import { circleOf, contourKind, exactBounds, makeCircle, makeEllipse } from "../src/arcs";
import { baseFromProject } from "../src/cad/base";
import { buildModel, setBuildOC } from "../src/cad/build";
import { emptyModel3D } from "../src/cad/model3d";
import { parseDxf } from "../src/dxfImport";
import { findIssues } from "../src/measure";
import { emptyProject, makeContour, makeShaftSegment, type Contour, type Project } from "../src/model";
import { acceptDrawn, applyDims, dimFields } from "../src/shapeDims";
import { placeSegments } from "../src/shaft";
import { keywayError } from "../src/shaftCuts";
import { buildSheet } from "../src/sheet";
import { parseProject, serializeProject } from "../src/storage";

beforeAll(async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(oc as never);
  setBuildOC(oc);
}, 60000);
const vol = (p: Project) => {
  const b = baseFromProject(p), r = buildModel(emptyModel3D("extrude"), b.spec, p.meta.thickness ? { dicke: p.meta.thickness } : {}, b.warnings, b.missing);
  expect(r.status.map((s) => s.message + s.ok)).toEqual(r.status.map((s) => s.message + true));
  return measureShapeVolumeProperties(r.shape!).volume;
};
const ok = (c: Contour) => { acceptDrawn(c); return c; };
const rect = (w: number, h: number) => ok(makeContour([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], true));
const plate = (...s: Contour[]) => { const p = emptyProject(); p.meta.thickness = 10; p.shapes.push(...s); return p; };
const texts = (p: Project) => buildSheet(p, "2026-12-22").primitives.filter((x) => x.t === "text").map((x) => (x as { text: string }).text);
const shaft = () => {
  const p = emptyProject();
  p.part = "shaft";
  const s = [[30, 40], [40, 80], [30, 50]].map(([d, l]) => { const q = makeShaftSegment(); q.diameter = d; q.length = l; return q; });
  p.shaft.segments = s;
  return p;
};

describe("Maße im Fenster", () => {
  it("Kreis: Durchmesser und Lage exakt, erst eingetragen = bestätigt", () => {
    const c = makeCircle({ x: 41, y: 39 }, 11), ref = { x: 0, y: 0 };
    expect(dimFields(c, ref).every((f) => f.value == null)).toBe(true);
    expect(applyDims(c, { d: 24, x: 40, y: 40 }, ref)).toBeNull();
    expect(circleOf(c)).toMatchObject({ c: { x: 40, y: 40 }, r: 12 });
    expect(c.edgeStatus.every((s) => s === "confirmed") && c.positionStatus === "confirmed").toBe(true);
  });
  it("leere Felder bestätigen nichts", () => {
    const c = makeCircle({ x: 41, y: 39 }, 11);
    expect(applyDims(c, { d: null, x: null, y: null }, { x: 0, y: 0 })).toBeNull();
    expect(c.edgeStatus.some((s) => s === "confirmed")).toBe(false);
  });
});

describe("Speichern und Laden", () => {
  it("Bögen, Ellipse, Hilfslinie, Passfedernut und Einstich bleiben erhalten", () => {
    const p = plate(rect(100, 60), ok(makeCircle({ x: 30, y: 30 }, 10)), ok(makeEllipse({ center: { x: 70, y: 30 }, w: 30, h: 16, rot: 20 })));
    p.shapes.push({ ...makeContour([{ x: 0, y: 30 }, { x: 100, y: 30 }], false), construction: true });
    p.shaft = shaft().shaft;
    p.shaft.keyways = [{ id: "k", seg: p.shaft.segments[1].id, from: 15, length: 50, width: 12, depth: 5 }];
    p.shaft.grooves = [{ id: "e", seg: p.shaft.segments[2].id, from: 40, width: 1.6, diameter: 28.6 }];
    const q = parseProject(serializeProject(p));
    expect(q.shapes).toEqual(p.shapes);
    expect(q.shaft).toEqual(p.shaft);
  });
});

describe("Werkstattzeichnung und 3D-Übergabe", () => {
  it("runder Ausschnitt: Ø auf dem Blatt, Volumen genau", () => {
    const p = plate(rect(100, 60), ok(makeCircle({ x: 50, y: 30 }, 15)));
    expect(texts(p).some((t) => t.includes("Ø30"))).toBe(true);
    expect(vol(p)).toBeCloseTo((6000 - Math.PI * 225) * 10, 1);
  });
  it("runde Außenform", () => { expect(vol(plate(ok(makeCircle({ x: 0, y: 0 }, 25))))).toBeCloseTo(Math.PI * 625 * 10, 1); });
  it("Ellipse als Ausschnitt", () => {
    const p = plate(rect(100, 60), ok(makeEllipse({ center: { x: 50, y: 30 }, w: 60, h: 30, rot: 20 })));
    expect(Math.abs(vol(p) - (6000 - Math.PI * 450) * 10)).toBeLessThan(30);
    expect(texts(p).some((t) => t.includes("60") && t.includes("30"))).toBe(true);
  });
  it("Kontur mit Halbkreis-Ende", () => {
    const c = makeContour([{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 40 }, { x: 0, y: 40 }], true);
    c.bulges = [0, 1, 0, 0];
    const p = plate(ok(c));
    expect(exactBounds(c).maxX).toBeCloseTo(100, 6);
    expect(vol(p)).toBeCloseTo((3200 + Math.PI * 200) * 10, 1);
    expect(texts(p).some((t) => t.includes("R20"))).toBe(true);
  });
  it("Hilfslinien erscheinen weder auf dem Blatt noch im 3D-Teil", () => {
    const a = plate(rect(100, 60)), b = structuredClone(a);
    b.shapes.push({ ...makeCircle({ x: 50, y: 30 }, 20), construction: true }, { ...makeContour([{ x: -20, y: 30 }, { x: 120, y: 30 }], false), construction: true });
    expect(texts(b)).toEqual(texts(a));
    expect(vol(b)).toBeCloseTo(vol(a), 6);
    expect(findIssues(b, String).length).toBe(findIssues(a, String).length);
  });
  it("Welle mit Passfedernut und Einstich: Schnitt A–A und weniger Volumen", () => {
    const p = shaft(), v0 = vol(p), seg = p.shaft.segments;
    expect(v0).toBeCloseTo(Math.PI * (225 * 90 + 400 * 80), 1);
    p.shaft.grooves = [{ id: "e", seg: seg[2].id, from: 40, width: 2, diameter: 28 }];
    const v1 = vol(p);
    expect(v0 - v1).toBeCloseTo(Math.PI * (225 - 196) * 2, 1);
    p.shaft.keyways = [{ id: "k", seg: seg[1].id, from: 15, length: 50, width: 12, depth: 5 }];
    // Nut: Grundfläche (Rechteck + zwei Halbkreise) × Tiefe, abzüglich der fehlenden Rundung oben
    const area = 38 * 12 + Math.PI * 36;
    expect(v1 - vol(p)).toBeGreaterThan(area * 4.4);
    expect(v1 - vol(p)).toBeLessThan(area * 5);
    const t = texts(p);
    expect(t.some((x) => /A\s*[–-]\s*A/.test(x))).toBe(true);
    expect(t).toContain("50");
    expect(t).toContain("12");
  });
  it("unmögliche Nut wird erklärt", () => {
    const p = shaft(), s = placeSegments(p.shaft)[1];
    expect(keywayError({ id: "k", seg: s.seg.id, from: 40, length: 50, width: 12, depth: 5 }, s)).toBeTruthy();
    expect(keywayError({ id: "k", seg: s.seg.id, from: 10, length: 50, width: 12, depth: 5 }, s)).toBeNull();
  });
});

describe("DXF: Bögen und Ellipsen bleiben genau", () => {
  const pair = (c: number | string, v: number | string) => `${c}\n${v}\n`;
  const dxf = (e: string) => pair(0, "SECTION") + pair(2, "HEADER") + pair(9, "$INSUNITS") + pair(70, 4) + pair(0, "ENDSEC") + pair(0, "SECTION") + pair(2, "ENTITIES") + e + pair(0, "ENDSEC") + pair(0, "EOF");
  it("Halbkreis-Ende wird ein echter Bogen, Ellipse eine Ellipse", () => {
    const poly = pair(0, "LWPOLYLINE") + pair(8, "0") + pair(90, 4) + pair(70, 1) + ([[0, 0], [80, 0, 1], [80, 40], [0, 40]] as [number, number, number?][]).map(([x, y, b]) => pair(10, x) + pair(20, y) + (b ? pair(42, b) : "")).join("");
    const ell = pair(0, "ELLIPSE") + pair(8, "0") + pair(10, 40) + pair(20, 20) + pair(30, 0) + pair(11, 15) + pair(21, 0) + pair(31, 0) + pair(40, 0.5) + pair(41, 0) + pair(42, 2 * Math.PI);
    const cs = parseDxf(dxf(poly + ell), "T").project.shapes.filter((s): s is Contour => s.kind === "contour");
    const o = cs.find((c) => !c.ellipse)!, e = cs.find((c) => c.ellipse)!;
    expect(o.points).toHaveLength(4);
    expect(o.bulges!.some((b) => Math.abs(Math.abs(b) - 1) < 1e-6)).toBe(true);
    expect(e.ellipse).toMatchObject({ w: 30, h: 15 });
    expect(contourKind(e)).toBe("ellipse");
  });
});
