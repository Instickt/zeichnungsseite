/** Geometrie, die der Baugruppen-Bereich selbst erzeugt: vereinfachte Normteile und Beispielteile. */
import { draw, makeCylinder, makeBox, makeSphere, drawPolysides, type Shape3D } from "replicad";
import { DATA, type StdSpec } from "./normteile";

/** Normteil vereinfacht: Achse = z, Auflage (Kopfunterseite bzw. Unterseite) bei z = 0; Senkkopf: Oberseite bei z = 0 */
export function buildStd(spec: StdSpec): Shape3D {
  const D = DATA[spec.size], up: [number, number, number] = [0, 0, 1];
  const hex = (s: number, h: number) => drawPolysides(s / Math.sqrt(3), 6).sketchOnPlane("XY").extrude(h) as Shape3D;
  const L = spec.length ?? 20;
  const shaft = () => makeCylinder(D.d / 2, L, [0, 0, -L], up);
  /** Innensechskant von oben (z = top) */
  const socket = (s: Shape3D, sw: number, top: number, depth: number) => s.cut(hex(sw, depth + 1).translate([0, 0, top - depth]) as Shape3D);
  const nut = (s: number, h: number) => hex(s, h).cut(makeCylinder(D.d / 2, h + 2, [0, 0, -1], up));
  const washer = (out: number, h: number) => makeCylinder(out / 2, h, [0, 0, 0], up).cut(makeCylinder(D.d1 / 2, h + 2, [0, 0, -1], up));
  switch (spec.kind) {
    case "ISO4762": return socket(makeCylinder(D.dk / 2, D.k, [0, 0, 0], up).fuse(shaft()), D.sw, D.k, D.k / 2);
    case "ISO4017": case "ISO4014": return hex(D.s4017, D.k4017).fuse(shaft());
    case "ISO7380": {
      // runder Kopf: Kugelkappe, oben flach (halber Kopfdurchmesser)
      const [dk, k, sw] = D.btn ?? [D.dk, D.k / 2, D.sw];
      const r0 = dk / 2, r1 = dk / 4, c = (r1 * r1 + k * k - r0 * r0) / (2 * k), R = Math.hypot(r0, c);
      const head = makeSphere(R).translate([0, 0, c]).intersect(makeCylinder(r0, k, [0, 0, 0], up)) as Shape3D;
      return socket(head.fuse(shaft()), sw, k, k * 0.6);
    }
    case "ISO10642": {
      const [dk, , sw] = D.csk, k = (dk - D.d) / 2;
      const body = draw([0, 0]).lineTo([dk / 2, 0]).lineTo([D.d / 2, -k]).lineTo([D.d / 2, -L]).lineTo([0, -L]).close().sketchOnPlane("XZ").revolve(up) as Shape3D;
      return socket(body, sw, 0, k * 0.55);
    }
    case "ISO4032": return nut(D.sNut, D.m);
    case "ISO4035": return nut(D.sNut, D.mThin);
    case "DIN985": return nut(D.lock[0], D.lock[1]);
    case "ISO7089": return washer(D.d2, D.h);
    case "ISO7093": return washer(D.big[0], D.big[1]);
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

