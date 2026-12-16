import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC, makeBaseBox, makeCylinder, measureShapeVolumeProperties, type Shape3D } from "replicad";
import { loadImport } from "../src/cad/importBody";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let OC: any;
beforeAll(async () => {
  OC = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(OC as never);
}, 60000);

const part = () => (makeBaseBox(80, 50, 10).cut(makeCylinder(5, 30, [10, 0, -5]) as Shape3D) as Shape3D);
const vol = (s: Shape3D) => measureShapeVolumeProperties(s).volume;

describe("Fremde 3D-Teile als Grundkörper", () => {
  it("STEP: exakter Körper mit gleichem Volumen", async () => {
    const p = part();
    const text = await p.blobSTEP().text();
    const r = await loadImport(OC, { name: "teil.step", format: "step", data: text });
    expect(Math.abs(vol(r.shape) - vol(p)) / vol(p)).toBeLessThan(1e-6);
    expect(r.warnings).toEqual([]);
  });
  it("STL: wird zum Volumenkörper, ebene Flächen werden zusammengefasst", async () => {
    const p = part();
    const bytes = new Uint8Array(await (p.blobSTL({ binary: true, tolerance: 0.05, angularTolerance: 0.2 }) as Blob).arrayBuffer());
    const b64 = Buffer.from(bytes).toString("base64");
    const r = await loadImport(OC, { name: "teil.stl", format: "stl", data: b64 });
    expect(vol(r.shape)).toBeGreaterThan(0);
    expect(Math.abs(vol(r.shape) - vol(p)) / vol(p)).toBeLessThan(0.01);
    // Oben, unten und vier Seiten sind je eine ganze Fläche (plus facettierte Bohrung)
    const planarTop = r.shape.faces.filter((f) => f.geomType === "PLANE" && Math.abs(f.center.z - 10) < 1e-6);
    expect(planarTop).toHaveLength(1);
    // weiterbearbeiten: Bohrung durch die Oberseite
    const cut = r.shape.cut(makeCylinder(4, 30, [25, 10, -5]) as Shape3D) as Shape3D;
    expect(vol(cut)).toBeLessThan(vol(r.shape) - 400);
    expect(r.warnings.join(" ")).toMatch(/facettiert/);
  }, 60000);
  it("STL mit zu vielen Dreiecken wird verständlich abgelehnt", async () => {
    const n = 60001, buf = Buffer.alloc(84 + n * 50); buf.writeUInt32LE(n, 80);
    await expect(loadImport(OC, { name: "gross.stl", format: "stl", data: buf.toString("base64") })).rejects.toThrow(/höchstens 60.000/);
  });
});
