/**
 * Fremde 3D-Teile als Grundkörper: STEP (exakte Geometrie) und STL (Dreiecksnetz).
 * Läuft im Web Worker mit OpenCascade, die Datei verlässt den Rechner nicht.
 *
 * STL wird in einen Volumenkörper umgewandelt: jedes Dreieck eine Fläche, vernäht, dann werden
 * ebene Dreiecke in einer Ebene zu einer Fläche zusammengefasst. Ebene Flächen sind danach normal
 * anwählbar (Skizze, Bohrung, Tasche). Rundungen bleiben facettiert – so wie sie in der STL stehen.
 */
import { assembleWire, cast, importSTEP, makeFace, makeLine, measureShapeVolumeProperties, type Face, type Shape3D } from "replicad";
import { readSTL } from "./mesh";
import { importKey } from "./base";
export { importKey };

export interface ImportedBody { shape: Shape3D; warnings: string[] }

export const MAX_TRI = 60000;
const cache = new Map<string, ImportedBody>();
export function cachedImport(key: string): ImportedBody | undefined { return cache.get(key); }

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadImport(oc: any, spec: { name: string; format: "step" | "stl"; data: string }): Promise<ImportedBody> {
  const key = importKey(spec.name, spec.data);
  const hit = cache.get(key);
  if (hit) return hit;
  const r = spec.format === "step" ? await fromStep(spec.data) : await fromStl(oc, base64ToBytes(spec.data));
  cache.clear(); // nur ein Grundkörper zur Zeit
  cache.set(key, r);
  return r;
}

async function fromStep(text: string): Promise<ImportedBody> {
  const warnings: string[] = [];
  let s: Shape3D;
  try { s = (await importSTEP(new Blob([text]))) as Shape3D; } catch (e) { throw new Error(`STEP-Datei ließ sich nicht lesen (${(e as Error).message}).`); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const solids = ((s as any).solids ?? []) as Shape3D[];
  if (!solids.length) throw new Error("In der STEP-Datei ist kein Volumenkörper (nur Flächen oder Linien).");
  if (solids.length > 1) {
    warnings.push(`Die STEP-Datei enthält ${solids.length} Körper – sie wurden zu einem Teil vereinigt. Für mehrere Teile den Bereich „Baugruppen“ nutzen.`);
    let u = solids[0];
    for (const o of solids.slice(1)) u = u.fuse(o) as Shape3D;
    s = u;
  } else s = solids[0];
  return { shape: s, warnings };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fromStl(oc: any, bytes: Uint8Array): Promise<ImportedBody> {
  const warnings: string[] = [];
  const mesh = readSTL(bytes);
  const nTri = mesh.triangles.length / 3;
  if (!nTri) throw new Error("Die STL-Datei enthält keine Dreiecke.");
  if (nTri > MAX_TRI) throw new Error(`Die STL-Datei hat ${nTri.toLocaleString("de-DE")} Dreiecke – zum Weiterbearbeiten sind höchstens ${MAX_TRI.toLocaleString("de-DE")} möglich. Bitte im Ursprungsprogramm gröber exportieren oder als STEP speichern.`);
  const free = openEdges(mesh);
  let s: Shape3D;
  let v = 0;
  try {
    s = meshToSolid(oc, mesh);
    v = measureShapeVolumeProperties(s).volume;
  } catch (e) {
    throw new Error(`Die STL-Datei ließ sich nicht in einen Körper umwandeln${e instanceof Error && e.message ? ` (${e.message})` : " – vermutlich ist das Netz nicht geschlossen"}.`);
  }
  if (!(v > 0)) throw new Error("Aus der STL ließ sich kein Volumenkörper bilden.");
  if (free) warnings.push(`Die STL hat ${free} offene Kanten (Lücken im Netz) – der Körper kann fehlerhaft sein. Bohrungen und Schnitte bitte prüfen.`);
  warnings.push("STL ist ein Dreiecksnetz: ebene Flächen sind wieder ganze Flächen, Rundungen bleiben facettiert.");
  return { shape: s, warnings };
}

type P3 = [number, number, number];
/** Kennzahlen der letzten Umwandlung (für Hinweise und Tests) */
export let lastInfo = { faces: 0, shells: 0, free: 0 };
/**
 * Dreiecksnetz → Volumenkörper. Ebene, zusammenhängende Dreiecke werden vorher zu einer Fläche
 * zusammengefasst (Randlinien je Fläche, mit Löchern). Gemeinsame Punkte bleiben exakt gleich, damit
 * das Vernähen saubere Kanten ergibt – das ist die Voraussetzung, dass später Bohren und Schneiden gelingt.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function meshToSolid(oc: any, mesh: { vertices: ArrayLike<number>; triangles: ArrayLike<number> }): Shape3D {
  // Punkte verschweißen
  const V: P3[] = [], idx = new Map<string, number>();
  const q = (x: number) => Math.round(x * 1e4);
  const vid = (i: number) => {
    const p: P3 = [mesh.vertices[3 * i], mesh.vertices[3 * i + 1], mesh.vertices[3 * i + 2]];
    const k = `${q(p[0])},${q(p[1])},${q(p[2])}`;
    let id = idx.get(k); if (id === undefined) { id = V.length; V.push(p); idx.set(k, id); }
    return id;
  };
  const T: [number, number, number][] = [];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const a = vid(mesh.triangles[t]), b = vid(mesh.triangles[t + 1]), c = vid(mesh.triangles[t + 2]);
    if (a !== b && b !== c && a !== c) T.push([a, b, c]);
  }
  const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const crs = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const N = T.map(([a, b, c]) => { const n = crs(sub3(V[b], V[a]), sub3(V[c], V[a])); const l = Math.hypot(...n) || 1; return { n: [n[0] / l, n[1] / l, n[2] / l] as P3, area: l / 2 }; });
  // Nachbarschaft über Kanten
  const ek = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const edgeTris = new Map<string, number[]>();
  T.forEach((t, i) => { for (let k = 0; k < 3; k++) { const e = ek(t[k], t[(k + 1) % 3]); const l = edgeTris.get(e); if (l) l.push(i); else edgeTris.set(e, [i]); } });
  // Gebiete: gleiche Ebene (Normale bis 0,01°, Abstand bis 1 µm)
  const region = new Int32Array(T.length).fill(-1);
  const regions: number[][] = [];
  for (let i = 0; i < T.length; i++) {
    if (region[i] >= 0) continue;
    const r = regions.length, list = [i]; region[i] = r;
    const n0 = N[i].n, d0 = dot3(n0, V[T[i][0]]);
    for (let j = 0; j < list.length; j++) {
      const t = T[list[j]];
      for (let k = 0; k < 3; k++) for (const o of edgeTris.get(ek(t[k], t[(k + 1) % 3])) ?? []) {
        if (region[o] >= 0) continue;
        if (dot3(N[o].n, n0) < 0.99999998) continue;
        if (T[o].some((v) => Math.abs(dot3(n0, V[v]) - d0) > 1e-3)) continue;
        region[o] = r; list.push(o);
      }
    }
    regions.push(list);
  }
  // Fläche je Gebiet aus Randlinien
  const faces: Face[] = [];
  for (const list of regions) {
    // gerichtete Randkanten (nur einmal im Gebiet)
    const inRegion = new Map<string, number>();
    for (const i of list) { const t = T[i]; for (let k = 0; k < 3; k++) { const e = ek(t[k], t[(k + 1) % 3]); inRegion.set(e, (inRegion.get(e) ?? 0) + 1); } }
    const next = new Map<number, number[]>();
    for (const i of list) { const t = T[i]; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; if (inRegion.get(ek(a, b)) === 1) { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); } } }
    const loops: number[][] = [];
    const used = new Set<string>();
    for (const [start, outs] of next) for (const first of outs) {
      if (used.has(`${start}>${first}`)) continue;
      const loop = [start]; used.add(`${start}>${first}`);
      let cur = first, guard = 0;
      while (cur !== start && guard++ < 1e6) {
        loop.push(cur);
        const cand = (next.get(cur) ?? []).find((x) => !used.has(`${cur}>${x}`));
        if (cand === undefined) break;
        used.add(`${cur}>${cand}`); cur = cand;
      }
      if (cur === start && loop.length >= 3) loops.push(loop);
    }
    if (!loops.length) continue;
    // Ebene: Normale des Gebiets, Punkte exakt hineinlegen
    const n = N[list[0]].n;
    const d = list.reduce((s0, i) => s0 + dot3(n, V[T[i][0]]), 0) / list.length;
    const proj = (p: P3): P3 => { const e = dot3(n, p) - d; return [p[0] - n[0] * e, p[1] - n[1] * e, p[2] - n[2] * e]; };
    const area = (l: number[]) => { let s0: P3 = [0, 0, 0]; for (let k = 0; k < l.length; k++) { const c = crs(V[l[k]], V[l[(k + 1) % l.length]]); s0 = [s0[0] + c[0], s0[1] + c[1], s0[2] + c[2]]; } return dot3(s0, n) / 2; };
    loops.sort((x, y) => Math.abs(area(y)) - Math.abs(area(x)));
    const wire = (l: number[]) => assembleWire(l.map((v, k) => makeLine(proj(V[v]), proj(V[l[(k + 1) % l.length]]))));
    try {
      faces.push(makeFace(wire(loops[0]), loops.slice(1).map(wire)));
    } catch {
      // Fläche ließ sich nicht bilden: Dreiecke einzeln
      for (const i of list) faces.push(makeFace(wire(T[i])));
    }
  }
  const sew = new oc.BRepBuilderAPI_Sewing(1e-4, true, true, true, false);
  for (const f of faces) sew.Add(f.wrapped);
  sew.Perform(new oc.Message_ProgressRange());
  const sewed = sew.SewedShape();
  const shells: unknown[] = [];
  const ex = new oc.TopExp_Explorer(sewed, oc.TopAbs_ShapeEnum.TopAbs_SHELL, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  for (; ex.More(); ex.Next()) shells.push(oc.TopoDS.Shell(ex.Current()));
  ex.delete();
  lastInfo = { faces: faces.length, shells: shells.length, free: sew.NbFreeEdges() };
  if (!shells.length) throw new Error("keine geschlossene Hülle");
  // größte Hülle nehmen
  const nFaces = (sh: unknown) => { let n = 0; const e = new oc.TopExp_Explorer(sh, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE); for (; e.More(); e.Next()) n++; e.delete(); return n; };
  shells.sort((x, y) => nFaces(y) - nFaces(x));
  const fix = new oc.ShapeFix_Solid();
  const solid = cast(fix.SolidFromShell(shells[0])) as Shape3D;
  fix.delete(); sew.delete();
  return solid;
}

/** Anzahl Kanten, die nur zu einem Dreieck gehören (Lücken) */
function openEdges(m: { vertices: ArrayLike<number>; triangles: ArrayLike<number> }): number {
  const key = (i: number) => `${Math.round(m.vertices[3 * i] * 1e4)},${Math.round(m.vertices[3 * i + 1] * 1e4)},${Math.round(m.vertices[3 * i + 2] * 1e4)}`;
  const cnt = new Map<string, number>();
  for (let t = 0; t < m.triangles.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = key(m.triangles[t + k]), b = key(m.triangles[t + ((k + 1) % 3)]);
    const e = a < b ? `${a}|${b}` : `${b}|${a}`; cnt.set(e, (cnt.get(e) ?? 0) + 1);
  }
  let n = 0; for (const c of cnt.values()) if (c === 1) n++;
  return n;
}
