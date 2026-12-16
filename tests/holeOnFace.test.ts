import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC, measureShapeVolumeProperties } from "replicad";
import { emptyProject, makeContour, type Project } from "../src/model";
import { baseFromProject } from "../src/cad/base";
import { buildModel, setBuildOC } from "../src/cad/build";
import { emptyModel3D, makeFeature, type Model3D } from "../src/cad/model3d";

beforeAll(async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(oc as never);
  setBuildOC(oc);
}, 60000);

type Hole = Extract<Model3D["features"][number], { type: "hole" }>;
type Pocket = Extract<Model3D["features"][number], { type: "pocket" }>;
const plate = (): Project => {
  const p = emptyProject();
  p.meta.thickness = 20;
  p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }], true));
  return p;
};
const run = (m: Model3D) => { const p = plate(); const b = baseFromProject(p); return buildModel(m, b.spec, { dicke: 20 }, b.warnings, b.missing); };
const vol = (s: unknown) => measureShapeVolumeProperties(s as never).volume;
const BASE = 200 * 100 * 20;
const hole = (o: Partial<Hole>): Hole => Object.assign(makeFeature("hole", 1) as Hole, o);
const model = (...f: Model3D["features"]) => { const m = emptyModel3D("extrude"); m.features.push(...f); return m; };

describe("Bohrung auf einer angetippten Fläche (wie Skizze)", () => {
  it("Vorderseite: gleiche Lage wie die bisherige Seitenbohrung", () => {
    const a = run(model(hole({ at: { face: "front", level: "0" }, x: "50", y: "8", diameter: "6", depthType: "blind", depth: "30" })));
    const b = run(model(hole({ face: "front", x: "50", y: "8", diameter: "6", depthType: "blind", depth: "30" })));
    expect(a.status.every((s) => s.ok)).toBe(true);
    expect(vol(a.shape)).toBeCloseTo(vol(b.shape), 3);
    expect(vol((a.shape as any).cut(b.shape))).toBeLessThan(1e-3);
  });
  it("Oberseite: Kegelsenkung 90°, Fase an der Kante, Spitzenwinkel", () => {
    const cs = run(model(hole({ at: { face: "top", level: "0" }, x: "50", y: "50", diameter: "6", countersink: { diameter: "12", angle: "90" } })));
    const r = 3, R = 6, hh = 3; // 90°: Tiefe = R − r
    expect(BASE - vol(cs.shape)).toBeCloseTo(Math.PI * r * r * 20 + (Math.PI * hh / 3) * (R * R + R * r + r * r) - Math.PI * r * r * hh, 2);
    const ch = run(model(hole({ at: { face: "top", level: "0" }, x: "50", y: "50", diameter: "6", edgeChamfer: "1" })));
    expect(BASE - vol(ch.shape)).toBeCloseTo(Math.PI * 9 * 20 + (Math.PI / 3) * (16 + 12 + 9) - Math.PI * 9, 2);
    const tip = run(model(hole({ at: { face: "top", level: "0" }, x: "50", y: "50", diameter: "6", depthType: "blind", depth: "10", tipAngle: "90" })));
    expect(BASE - vol(tip.shape)).toBeCloseTo(Math.PI * 9 * 10 + (Math.PI * 9 * 3) / 3, 2);
  });
  it("Fehler verständlich: zwei Senkungen, Gewinde tiefer als Bohrung", () => {
    const a = run(model(hole({ at: { face: "top", level: "0" }, x: "50", y: "50", diameter: "6", counterbore: { diameter: "11", depth: "6" }, countersink: { diameter: "12", angle: "90" } })));
    expect(a.status[1].ok).toBe(false);
    expect(a.status[1].message).toContain("Nur eine Senkung");
    const b = run(model(hole({ at: { face: "top", level: "0" }, x: "50", y: "50", diameter: "6.8", thread: "M8", threadDepth: "15", depthType: "blind", depth: "12" })));
    expect(b.status[1].message).toContain("Gewinde tiefer");
  });
  it("Muster folgt der Fläche (Vorderseite: Abstand entlang der Fläche)", () => {
    const h = hole({ at: { face: "front", level: "0" }, x: "20", y: "10", diameter: "6", depthType: "blind", depth: "10" });
    const pat = Object.assign(makeFeature("pattern", 1), { source: h.id, kind: "rect", countX: "4", countY: "1", dx: "50", dy: "" }) as Model3D["features"][number];
    const r = run(model(h, pat));
    expect(r.status.every((s) => s.ok)).toBe(true);
    const one = Math.PI * 9 * 10 + (Math.PI * 9 * (3 / Math.tan((59 * Math.PI) / 180))) / 3;
    expect(BASE - vol(r.shape)).toBeCloseTo(4 * one, 2);
    const bb = (r.shape as any).boundingBox.bounds;
    expect(bb[0][1]).toBeCloseTo(0, 6);
  });
  it("Tasche auf der Vorderseite", () => {
    const pk = Object.assign(makeFeature("pocket", 1) as Pocket, { at: { face: "front", level: "0" }, x: "20", y: "5", width: "40", length: "10", depth: "8", radius: "0" });
    const r = run(model(pk));
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(BASE - vol(r.shape)).toBeCloseTo(40 * 10 * 8, 2);
  });
});
