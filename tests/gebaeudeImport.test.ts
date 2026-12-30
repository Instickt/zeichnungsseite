/** Pläne aus anderen Programmen: was wir selbst als IFC und DXF schreiben, kommt gleich wieder herein, dazu eine fremd aufgebaute IFC-Datei */
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { toDxf, toIfc } from "../src/gebaeude/cadfiles";
import { level } from "../src/gebaeude/geo";
import { dxfSvg, fromDxf, readDxf, wallLayers } from "../src/gebaeude/importDxf";
import { fromIfc } from "../src/gebaeude/importIfc";
import type { House } from "../src/gebaeude/model";
import { TEMPLATES } from "../src/gebaeude/templates";

const rooms = (h: House) => h.storeys.map((s) => level(h, s.id).rooms.length), area = (h: House) => h.storeys.reduce((n, s) => n + level(h, s.id).rooms.reduce((m, r) => m + r.area, 0), 0);
if (process.env.IMPORT_OUT) { mkdirSync(process.env.IMPORT_OUT, { recursive: true }); const h = TEMPLATES[0].make(); writeFileSync(`${process.env.IMPORT_OUT}/haus.ifc`, toIfc(h)); writeFileSync(`${process.env.IMPORT_OUT}/haus.dxf`, toDxf(h)); }

describe("Hin und zurück", () => {
  for (const t of TEMPLATES) {
    test(`IFC: ${t.id}`, () => { const h = t.make(), g = fromIfc(toIfc(h), "x.ifc").house; expect(rooms(g)).toEqual(rooms(h)); expect(Math.abs(area(g) / area(h) - 1)).toBeLessThan(0.01); expect(g.walls.length).toBe(h.walls.length); expect(g.openings.length).toBe(h.openings.length); expect(g.roofs.map((r) => r.kind)).toEqual(h.roofs.map((r) => r.kind)); }, 30000);
    test(`DXF: ${t.id}`, () => { const h = t.make(), p = readDxf(toDxf(h)), g = fromDxf(p, { k: p.guess, layers: wallLayers(p), walls: true }, "x.dxf").house; expect(p.guess).toBe(1); expect(rooms(g)).toEqual(rooms(h)); expect(Math.abs(area(g) / area(h) - 1)).toBeLessThan(0.02); }, 30000);
  }
});

test("DXF als Unterlage: beide Enden einer Linie gehören ins Bild", () => {
  const v = dxfSvg({ segs: [{ a: { x: 0, y: 0 }, b: { x: 10000, y: 5000 }, layer: "0" }] } as never, 1, { x: 0, y: 0 }, () => true)!; expect(v.w * v.k).toBeCloseTo(10400, -1); expect(v.h * v.k).toBeCloseTo(5200, -1);
});

/** So schreiben es andere: Meter statt Millimeter, Wand mit Achse, Fenster als Loch, Umlaute verschlüsselt, weit vom Nullpunkt */
function foreign(): string {
  const L: string[] = []; let n = 100; const add = (s: string) => { L.push(`#${++n}=${s};`); return `#${n}`; }, pt = (...v: number[]) => add(`IFCCARTESIANPOINT((${v.map((x) => x.toFixed(4)).join(",")}))`), dir = (...v: number[]) => add(`IFCDIRECTION((${v.map((x) => x.toFixed(4)).join(",")}))`);
  const ax = (x: number, y: number, z: number, d = [1, 0]) => add(`IFCAXIS2PLACEMENT3D(${pt(x, y, z)},${dir(0, 0, 1)},${dir(d[0], d[1], 0)})`), place = (on: string, a: string) => add(`IFCLOCALPLACEMENT(${on},${a})`);
  const unit = add("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)"), units = add(`IFCUNITASSIGNMENT((${unit}))`), ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax(0, 0, 0)},$)`); add(`IFCPROJECT('p',$,'Haus M\\X2\\00FC\\X0\\ller',$,$,$,$,(${ctx}),${units})`);
  const site = place("$", ax(3500000, 5400000, 0)), st = place(site, ax(0, 0, 0)), storey = add(`IFCBUILDINGSTOREY('s',$,'Erdgeschoss',$,$,${st},$,$,.ELEMENT.,0.)`), els: string[] = [];
  const box = (l: number, t: number, h: number, dy = 0) => { const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${add(`IFCAXIS2PLACEMENT2D(${pt(l / 2, dy)},$)`)},${l.toFixed(3)},${t.toFixed(3)})`), sol = add(`IFCEXTRUDEDAREASOLID(${prof},${ax(0, 0, 0)},${dir(0, 0, 1)},${h.toFixed(3)})`), rep = add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${sol}))`); return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`); };
  const wall = (x: number, y: number, dx: number, dy: number, l: number, t: number) => { const p = place(st, ax(x, y, 0, [dx, dy])), w = add(`IFCWALLSTANDARDCASE('w${n}',$,'Wand',$,$,${p},${box(l, t, 2.6)},$)`); els.push(w); return { w, p }; };
  const south = wall(0, 0, 1, 0, 10, 0.36); wall(10, 0, 0, 1, 8, 0.36); wall(10, 8, -1, 0, 10, 0.36); wall(0, 8, 0, -1, 8, 0.36); wall(6, 0, 0, 1, 8, 0.12);
  const hole = place(south.p, ax(2, 0, 0.9)), o = add(`IFCOPENINGELEMENT('o',$,'Loch',$,$,${hole},${box(1.5, 0.6, 1.3)},$)`), f = add(`IFCWINDOW('f',$,'Fenster',$,$,${hole},$,$,1.3,1.5)`); add(`IFCRELVOIDSELEMENT('v',$,$,$,${south.w},${o})`); add(`IFCRELFILLSELEMENT('g',$,$,$,${o},${f})`);
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('c',$,$,$,(${els.join(",")}),${storey})`);
  return `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;\n${L.join("\n")}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

test("fremde IFC-Datei in Metern, weit weg vom Nullpunkt", () => {
  const r = fromIfc(foreign(), "fremd.ifc"), h = r.house, l = level(h, h.storeys[0].id);
  expect(h.meta.name).toContain("Müller"); expect(h.walls.length).toBe(5); expect(l.rooms.length).toBe(2); expect(l.rooms.reduce((n, x) => n + x.area, 0)).toBeCloseTo((10 - 0.36 - 0.12) * (8 - 0.36), 0);
  expect(h.openings.length).toBe(1); expect(h.openings[0].w).toBe(1500); expect(h.openings[0].h).toBe(1300); expect(h.openings[0].sill).toBe(900); expect(Math.max(...h.walls.map((w) => Math.abs(w.a.x)))).toBeLessThan(100000);
});

test("kaputte Dateien geben eine verständliche Meldung", () => { expect(() => fromIfc("Quatsch", "a.ifc")).toThrow(/IFC|Datei|Wände/); expect(() => readDxf("Quatsch")).toThrow(/DXF|Datei|Plan/); });
