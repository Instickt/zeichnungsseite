import { expect, it } from "vitest";
import { emptyProject } from "../src/model";
import { parseProject, serializeProject } from "../src/storage";
import { emptySolidModel, makeFeature, type Feature3D } from "../src/cad/model3d";

const round = (fs: Feature3D[], more: object = {}) => {
  const p = emptyProject();
  p.model3d = { ...emptySolidModel(), ...more };
  p.model3d.features.push(...fs);
  return { want: JSON.parse(JSON.stringify(p.model3d)), got: JSON.parse(JSON.stringify(parseProject(serializeProject(p)).model3d)) };
};
const f = <T extends object>(type: Exclude<Feature3D["type"], "base">, o: T) => Object.assign(makeFeature(type, 1), o) as Feature3D;

it("Speichern und Öffnen erhält Bohrung auf Fläche mit Senkung/Fase/Winkel, Ebene und Farben", () => {
  const { want, got } = round([
    f("hole", { at: { face: "front", level: "0", plane: "0;0;0;1;0;0;0;-1;0", planeLabel: "schräge Fläche" }, x: "5", y: "6", diameter: "4", countersink: { diameter: "8", angle: "90" }, edgeChamfer: null, tilt: { angle: "60", ref: "edge", dir: [1, 0, 0], label: "Kante", flip: true } }),
    f("pocket", { at: { face: "top", level: "0" }, width: "5" }),
    f("plane", { offset: "10" }),
  ], { look: { color: "#e5534b", opacity: 0.5, faces: [{ p: [1, 2, 3], n: [0, 0, 1], color: "#57ab5a" }] } });
  expect(got).toEqual(want);
});
it("Speichern und Öffnen erhält eine eingelesene STEP-Datei als Grundkörper", () => {
  const data = "ISO-10303-21;" + "x".repeat(5000);
  const { got } = round([], { source: { spec: { kind: "import", name: "a.step", format: "step", data }, warnings: [], missing: [], thickness: null, at: "" } });
  expect(got.source.spec).toEqual({ kind: "import", name: "a.step", format: "step", data });
});
