/**
 * Fremde 3D-Teile als Grundkörper: STEP (exakte Geometrie) und STL (Dreiecksnetz).
 * Läuft im Web Worker mit OpenCascade, die Datei verlässt den Rechner nicht.
 *
 * STL wird in einen Volumenkörper umgewandelt: jedes Dreieck eine Fläche, vernäht, dann werden
 * ebene Dreiecke in einer Ebene zu einer Fläche zusammengefasst. Ebene Flächen sind danach normal
 * anwählbar (Skizze, Bohrung, Tasche). Rundungen bleiben facettiert – so wie sie in der STL stehen.
 */
import { cast, importSTEP, measureShapeVolumeProperties, type Shape3D } from "replicad";
import { readSTL } from "./mesh";
import { importKey } from "./base";
export { importKey };

export interface ImportedBody { shape: Shape3D; warnings: string[] }

export const MAX_TRI = 60000;
const LIN_TOL = 1e-4;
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
  const path = `/import-${Date.now()}-${Math.random().toString(36).slice(2)}.stl`;
  oc.FS.writeFile(path, bytes);
  const reader = new oc.StlAPI_Reader(), raw = new oc.TopoDS_Shell();
  const ok = reader.Read(raw, path);
  reader.delete();
  try { oc.FS.unlink(path); } catch { /* egal */ }
  if (!ok) throw new Error("Die STL-Datei ließ sich nicht lesen.");
  let s: Shape3D;
  let v = 0;
  try {
    // Dreiecke vernähen → Hülle → Körper → gleiche Ebenen zusammenfassen
    const sew = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
    sew.Add(raw);
    sew.Perform(new oc.Message_ProgressRange());
    const sewed = sew.SewedShape();
    const fix = new oc.ShapeFix_Solid();
    const solid = fix.SolidFromShell(oc.TopoDS.Shell(sewed));
    const uni = new oc.ShapeUpgrade_UnifySameDomain(solid, true, true, false);
    // STL-Koordinaten sind gerundet (32-Bit): Ebenen mit kleiner Toleranz als gleich ansehen
    uni.SetLinearTolerance(LIN_TOL);
    uni.SetAngularTolerance(1e-4);
    uni.Build();
    s = cast(uni.Shape()) as Shape3D;
    sew.delete(); fix.delete(); uni.delete();
    v = measureShapeVolumeProperties(s).volume;
  } catch (e) {
    throw new Error(`Die STL-Datei ließ sich nicht in einen Körper umwandeln${e instanceof Error ? ` (${e.message})` : " – vermutlich ist das Netz nicht geschlossen"}.`);
  }
  if (!(v > 0)) throw new Error("Aus der STL ließ sich kein Volumenkörper bilden.");
  if (free) warnings.push(`Die STL hat ${free} offene Kanten (Lücken im Netz) – der Körper kann fehlerhaft sein. Bohrungen und Schnitte bitte prüfen.`);
  warnings.push("STL ist ein Dreiecksnetz: ebene Flächen sind wieder ganze Flächen, Rundungen bleiben facettiert.");
  return { shape: s, warnings };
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
