/** Geometrie, die der Baugruppen-Bereich selbst erzeugt: vereinfachte Normteile und Beispielteile. */
import { makeCylinder, makeBox, drawPolysides, type Shape3D } from "replicad";
import { DATA, type StdSpec } from "./normteile";

/** Normteil vereinfacht: Achse = z, Auflage (Kopfunterseite bzw. Unterseite) bei z = 0 */
export function buildStd(spec: StdSpec): Shape3D {
  const D = DATA[spec.size];
  const hex = (s: number, h: number) => drawPolysides(s / Math.sqrt(3), 6).sketchOnPlane("XY").extrude(h) as Shape3D;
  const L = spec.length ?? 20;
  switch (spec.kind) {
    case "ISO4762": return makeCylinder(D.dk / 2, D.k, [0, 0, 0], [0, 0, 1]).fuse(makeCylinder(D.d / 2, L, [0, 0, -L], [0, 0, 1]));
    case "ISO4017": return hex(D.s4017, D.k4017).fuse(makeCylinder(D.d / 2, L, [0, 0, -L], [0, 0, 1]));
    case "ISO4032": return hex(D.sNut, D.m).cut(makeCylinder(D.d / 2, D.m + 2, [0, 0, -1], [0, 0, 1]));
    case "ISO7089": return makeCylinder(D.d2 / 2, D.h, [0, 0, 0], [0, 0, 1]).cut(makeCylinder(D.d1 / 2, D.h + 2, [0, 0, -1], [0, 0, 1]));
  }
}

/** Beispielteile (klar als Beispiel benannt) zum Ausprobieren */
export function demoParts(): { name: string; shape: Shape3D }[] {
  const holeZ = (x: number, y: number, d: number, z0: number, h: number) => makeCylinder(d / 2, h + 2, [x, y, z0 - 1], [0, 0, 1]);
  let plate: Shape3D = makeBox([0, 0, 0], [160, 100, 12]);
  for (const [x, y] of [[20, 20], [140, 20], [20, 80], [140, 80]]) plate = plate.cut(holeZ(x, y, 9, 0, 12));
  let bracket: Shape3D = makeBox([0, 0, 0], [50, 100, 10]).fuse(makeBox([0, 0, 0], [10, 100, 70]));
  for (const y of [20, 80]) bracket = bracket.cut(holeZ(30, y, 9, 0, 10));
  for (const y of [30, 70]) bracket = bracket.cut(makeCylinder(3.3, 14, [-2, y, 50], [1, 0, 0]));
  let strap: Shape3D = makeBox([0, 0, 0], [80, 40, 8]);
  for (const x of [20, 60]) strap = strap.cut(holeZ(x, 20, 6.6, 0, 8));
  return [{ name: "Grundplatte (Beispiel)", shape: plate }, { name: "Winkel (Beispiel)", shape: bracket }, { name: "Lasche (Beispiel)", shape: strap }];
}

