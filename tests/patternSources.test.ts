import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC, measureShapeVolumeProperties } from "replicad";
import { emptyProject, makeContour, type Project } from "../src/model";
import { baseFromProject } from "../src/cad/base";
import { buildModel, setBuildOC } from "../src/cad/build";
import { emptyModel3D, makeFeature, makeSketchShape, type Model3D } from "../src/cad/model3d";

beforeAll(async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(oc as never);
  setBuildOC(oc);
}, 60000);

type F = Model3D["features"][number];
const plate = (): Project => {
  const p = emptyProject();
  p.meta.thickness = 20;
  p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }], true));
  return p;
};
const run = (m: Model3D) => { const p = plate(); const b = baseFromProject(p); return buildModel(m, b.spec, { dicke: 20 }, b.warnings, b.missing); };
const vol = (s: unknown) => measureShapeVolumeProperties(s as never).volume;
const model = (...f: F[]) => { const m = emptyModel3D("extrude"); m.features.push(...f); return m; };
const pattern = (source: string, o: Partial<Extract<F, { type: "pattern" }>>) => Object.assign(makeFeature("pattern", 1), { source }, o) as F;
const sketch = (op: "add" | "cut", height: string) => {
  const s = makeFeature("sketch", 1) as Extract<F, { type: "sketch" }>;
  const r = makeSketchShape("rect"); r.x = "20"; r.y = "50"; r.w = "10"; r.h = "80";
  Object.assign(s, { face: "top", level: "0", operation: op, height, through: false, shapes: [r] });
  return s;
};

describe("Muster aus Nut, Absatz und Bohrung mit Senkung", () => {
  it("Nut (Skizze ausgeschnitten) als Reihe: 3 gleiche Nuten", () => {
    const s = sketch("cut", "5");
    const one = vol(run(model(s)).shape), r = run(model(s, pattern(s.id, { kind: "rect", countX: "3", dx: "40", countY: "1", dy: "" })));
    expect(r.status.every((x) => x.ok)).toBe(true);
    const cut1 = 200 * 100 * 20 - one;
    expect(cut1).toBeCloseTo(10 * 80 * 5, 3);
    expect(200 * 100 * 20 - vol(r.shape)).toBeCloseTo(3 * cut1, 3);
  });
  it("Absatz (Skizze aufgesetzt) wird angefügt, nicht ausgeschnitten", () => {
    const s = sketch("add", "5");
    const r = run(model(s, pattern(s.id, { kind: "rect", countX: "2", dx: "50", countY: "1", dy: "" })));
    expect(r.status.every((x) => x.ok)).toBe(true);
    expect(vol(r.shape) - 200 * 100 * 20).toBeCloseTo(2 * 10 * 80 * 5, 3);
  });
  it("Bohrung mit Kegelsenkung: jede Kopie hat die Senkung", () => {
    const hl = Object.assign(makeFeature("hole", 1), { at: { face: "top", level: "0" }, x: "30", y: "30", diameter: "6", countersink: { diameter: "12", angle: "90" } }) as F;
    const one = 200 * 100 * 20 - vol(run(model(hl)).shape);
    const r = run(model(hl, pattern(hl.id, { kind: "circular", count: "4", cx: "60", cy: "50", angle: "360" })));
    expect(r.status.every((x) => x.ok)).toBe(true);
    expect(200 * 100 * 20 - vol(r.shape)).toBeCloseTo(4 * one, 2);
  });
});
