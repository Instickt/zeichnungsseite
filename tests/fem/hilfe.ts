/** Gemeinsame Helfer für die Prüfung des Rechenkerns (Tests und Skripte). */
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import loeser from "../../src/cad/fem/kern/loeser.mjs";
import netz from "../../src/cad/fem/kern/netz.mjs";
import { Rechner } from "../../src/cad/fem/rechner";
import type { KernAuftrag, KernErgebnis, KernKoerper, V3 } from "../../src/cad/fem/typen";

/* eslint-disable @typescript-eslint/no-explicit-any */
let cad: Promise<void> | null = null;
export const bereit = (): Promise<void> => (cad ??= (async () => { R.setOC((await (opencascade as any)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") })) as never); })());
const lies = (n: string) => readFileSync(`src/cad/fem/kern/${n}.wasm`);
export const kern = async (melden?: (f: number, w: string) => void): Promise<Rechner> => new Rechner({ loeser: await (loeser as any)({ wasmBinary: lies("loeser") }), netz: await (netz as any)({ wasmBinary: lies("netz"), print: () => {}, printErr: () => {} }) }, melden);

export interface Teil { k: KernKoerper; flaechen: { typ: string; mitte: V3; n: V3 }[] }
export function teil(s: any, ab = 0): Teil {
  const b = s.boundingBox.bounds, d = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]);
  const m = s.mesh({ tolerance: d * 2e-3, angularTolerance: 0.1 }), tag: number[] = [];
  m.faceGroups.forEach((g: any, i: number) => { for (let k = g.start / 3; k < (g.start + g.count) / 3; k++) tag[k] = ab + i; });
  return {
    k: { pos: m.vertices, nrm: m.normals, tri: m.triangles, tag, volumen: R.measureShapeVolumeProperties(s).volume, flaeche: R.measureShapeSurfaceProperties(s).area },
    flaechen: s.faces.map((f: any) => { const c = f.center, n = f.normalAt(); return { typ: f.geomType, mitte: [c.x, c.y, c.z], n: [n.x, n.y, n.z] }; }),
  };
}
/** Flächennummern nach Lage: fl(t, "x", 100) = ebene Flächen senkrecht zu x bei 100 */
export const fl = (t: Teil, a: "x" | "y" | "z", v: number): number[] => { const i = "xyz".indexOf(a); return t.flaechen.map((f, k) => ({ f, k })).filter(({ f }) => f.typ === "PLANE" && Math.abs(Math.abs(f.n[i]) - 1) < 1e-6 && Math.abs(f.mitte[i] - v) < 1e-6).map(({ k }) => k); };
export const art = (t: Teil, typ: string): number[] => t.flaechen.map((f, k) => (f.typ === typ ? k : -1)).filter((k) => k >= 0);
export const STAHL = { E: 210000, nu: 0.3, rho: 7.85e-9, alpha: 1.2e-5, k: 50, cp: 4.6e8, re: 0, H: 0 };
export const auftrag = (t: Teil | Teil[], x: Partial<KernAuftrag> & { studie: KernAuftrag["studie"] }, ziel = 20000): KernAuftrag => ({ koerper: (Array.isArray(t) ? t : [t]).map((q) => q.k), werkstoffe: (Array.isArray(t) ? t : [t]).map(() => STAHL), kontakt: null, netz: { ziel, auto: false }, lager: [], lasten: [], ...x });
export const lager = (id: number, art: any, flaechen: number[], rest: object = {}): any => ({ id, art, flaechen, kanten: [], ...rest });
export const box = (x: number, y: number, z: number): any => R.drawRectangle(x, y).translate(x / 2, y / 2).sketchOnPlane("XY").extrude(z);
export const zyl = (r: number, h: number, p: V3 = [0, 0, 0], d: V3 = [0, 0, 1]): any => R.makeCylinder(r, h, p, d);
export { R };
/** Knoten in der Nähe eines Punkts */
export function nahe(e: KernErgebnis, p: V3): number { let b = Infinity, o = 0; for (let i = 0; i < e.knoten; i++) { const d = (e.X[3 * i] - p[0]) ** 2 + (e.X[3 * i + 1] - p[1]) ** 2 + (e.X[3 * i + 2] - p[2]) ** 2; if (d < b) { b = d; o = i; } } return o; }
/** Feldwert an einem Punkt (genau im Element ausgewertet, geradlinig) */
export function wert(e: KernErgebnis, f: Float32Array, nc: number, p: V3): number[] {
  let best = -Infinity, out: number[] = [];
  for (let k = 0; k < e.elemente; k++) {
    const q = e.tets.subarray(10 * k, 10 * k + 10), P = [0, 1, 2, 3].map((i) => [e.X[3 * q[i]], e.X[3 * q[i] + 1], e.X[3 * q[i] + 2]]);
    const s = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], det = (a: number[], b: number[], c: number[]) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    const a = s(P[1], P[0]), b = s(P[2], P[0]), c = s(P[3], P[0]), d = s(p, P[0]), D = det(a, b, c), l1 = det(d, b, c) / D, l2 = det(a, d, c) / D, l3 = det(a, b, d) / D, L = [1 - l1 - l2 - l3, l1, l2, l3], m = Math.min(...L);
    if (m > best) { best = m; const N = [...L.map((x) => x * (2 * x - 1)), 4 * L[0] * L[1], 4 * L[1] * L[2], 4 * L[0] * L[2], 4 * L[0] * L[3], 4 * L[1] * L[3], 4 * L[2] * L[3]]; out = Array.from({ length: nc }, (_, z) => N.reduce((x, n, i) => x + n * f[nc * q[i] + z], 0)); if (m > 1e-9) break; }
  }
  return out;
}
