import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC, measureShapeVolumeProperties } from "replicad";
import { emptyProject, makeContour, type Project } from "../src/model";
import { baseFromProject } from "../src/cad/base";
import { buildModel, setBuildOC } from "../src/cad/build";
import { emptyModel3D, makeFeature, makeSketchShape, type Model3D } from "../src/cad/model3d";
import { activeRegions, allRegions, faceOutline, regionAt, regionKey, regionPolygons } from "../src/cad/regions";
import { parseModel3D } from "../src/storage";

beforeAll(async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(oc as never);
  setBuildOC(oc);
}, 60000);

type F = Model3D["features"][number];
type SK = Extract<F, { type: "sketch" }>;
const plate = (): Project => {
  const p = emptyProject();
  p.meta.thickness = 20;
  p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }], true));
  return p;
};
const run = (m: Model3D) => { const p = plate(); const b = baseFromProject(p); return buildModel(m, b.spec, { dicke: 20 }, b.warnings, b.missing); };
const vol = (s: unknown) => measureShapeVolumeProperties(s as never).volume;
const V0 = 200 * 100 * 20, CIRC = Math.PI * 20 * 20;
const val = (e: string) => Number(e);
/** Skizze oben: übernommener Flächenrand + Kreis Ø40 in der Mitte */
const sketch = (op: "add" | "cut", height: string, regions?: (ids: { face: string; circle: string }) => string[]) => {
  const s = makeFeature("sketch", 1) as SK;
  const face = makeSketchShape("poly"); face.ref = true; face.closed = true;
  face.pts = [[0, 0], [200, 0], [200, 100], [0, 100]].map(([x, y]) => ({ x: String(x), y: String(y) }));
  const c = makeSketchShape("circle"); c.x = "100"; c.y = "50"; c.d = "40";
  Object.assign(s, { face: "top", level: "0", operation: op, height, through: false, shapes: [face, c] });
  if (regions) s.regions = regions({ face: face.id, circle: c.id });
  return s;
};
const model = (...f: F[]) => { const m = emptyModel3D("extrude"); m.features.push(...f); return m; };

describe("Bereiche einer Skizze", () => {
  it("Fläche mit Kreis: zwei Bereiche, Punkt im Kreis / daneben", () => {
    const s = sketch("cut", "5");
    const [face, c] = s.shapes;
    expect(allRegions(s.shapes, val).sort()).toEqual([regionKey([face.id]), regionKey([face.id, c.id])].sort());
    expect(regionAt(s.shapes, val, { u: 100, v: 50 })).toBe(regionKey([face.id, c.id]));
    expect(regionAt(s.shapes, val, { u: 10, v: 10 })).toBe(regionKey([face.id]));
    expect(regionAt(s.shapes, val, { u: 300, v: 10 })).toBeNull();
    const ring = regionPolygons(s.shapes, val, regionKey([face.id]));
    expect(ring.length).toBe(1);
    expect(ring[0].length).toBe(2); // außen + Loch
  });
  it("gelöschtes Element: Bereich gilt nicht mehr", () => {
    const s = sketch("cut", "5", (i) => [regionKey([i.face, i.circle])]);
    expect(activeRegions(s)).toHaveLength(1);
    s.shapes = s.shapes.slice(0, 1);
    expect(activeRegions(s)).toHaveLength(0);
  });
  it("Kreis-Bereich ausschneiden: nur der Kreis (exakt)", () => {
    const r = run(model(sketch("cut", "5", (i) => [regionKey([i.face, i.circle])])));
    expect(r.status.every((x) => x.ok)).toBe(true);
    expect(V0 - vol(r.shape)).toBeCloseTo(CIRC * 5, 2);
  });
  it("Fläche ums Loch ausschneiden: alles außer dem Kreis", () => {
    const r = run(model(sketch("cut", "5", (i) => [regionKey([i.face])])));
    expect(r.status.every((x) => x.ok)).toBe(true);
    expect(V0 - vol(r.shape)).toBeCloseTo(200 * 100 * 5 - CIRC * 5, 2);
  });
  it("beide Bereiche (Strg): ganze Fläche", () => {
    const r = run(model(sketch("cut", "5", (i) => [regionKey([i.face]), regionKey([i.face, i.circle])])));
    expect(V0 - vol(r.shape)).toBeCloseTo(200 * 100 * 5, 2);
  });
  it("Fläche ums Loch aufsetzen: Rand hochgezogen, Kreis frei", () => {
    const r = run(model(sketch("add", "5", (i) => [regionKey([i.face])])));
    expect(vol(r.shape) - V0).toBeCloseTo(200 * 100 * 5 - CIRC * 5, 2);
  });
  it("ohne gewählten Bereich: nur eigene Elemente wie bisher (Kreis)", () => {
    const r = run(model(sketch("add", "5")));
    expect(vol(r.shape) - V0).toBeCloseTo(CIRC * 5, 2);
  });
  it("nur übernommene Kanten, kein Bereich: verständlicher Hinweis", () => {
    const s = sketch("add", "5");
    s.shapes = s.shapes.slice(0, 1);
    const r = run(model(s));
    const st = r.status.find((x) => x.id === s.id)!;
    expect(st.ok).toBe(false);
    expect(st.message).toMatch(/Bereich wählen/);
  });
  it("speichern/laden: Bereiche und übernommene Kanten bleiben", () => {
    const s = sketch("cut", "5", (i) => [regionKey([i.face])]);
    const back = parseModel3D(JSON.parse(JSON.stringify(model(s))))!;
    const b = back.features[1] as SK;
    expect(b.regions).toEqual(s.regions);
    expect(b.shapes[0].ref).toBe(true);
  });
});

describe("Flächenrand aus Dreiecken", () => {
  const T = (a: number[], b: number[], c: number[]) => [a, b, c].map(([u, v]) => ({ u, v })) as [{ u: number; v: number }, { u: number; v: number }, { u: number; v: number }];
  it("zwei Dreiecke → ein Rechteck mit 4 Ecken", () => {
    const r = faceOutline([T([0, 0], [100, 0], [100, 50]), T([0, 0], [100, 50], [0, 50])]);
    expect(r).toHaveLength(1);
    expect(r[0]).toHaveLength(4);
  });
  it("Rahmen (Fläche mit Loch) → außen und innen", () => {
    const tris = [
      T([0, 0], [100, 0], [100, 10]), T([0, 0], [100, 10], [0, 10]),
      T([0, 40], [100, 40], [100, 50]), T([0, 40], [100, 50], [0, 50]),
      T([0, 10], [10, 10], [10, 40]), T([0, 10], [10, 40], [0, 40]),
      T([90, 10], [100, 10], [100, 40]), T([90, 10], [100, 40], [90, 40]),
    ];
    const r = faceOutline(tris);
    expect(r).toHaveLength(2);
    expect(r.every((x) => x.length === 4)).toBe(true);
  });
});
