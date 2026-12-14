/// <reference lib="webworker" />
/**
 * Hintergrund-Thread mit dem CAD-Kern. Die Oberfläche bleibt bedienbar, während gerechnet wird.
 * Nachrichten: build (Modell berechnen, Netz + Kanten + Eigenschaften zurück), step, stl.
 */
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { setOC, measureShapeVolumeProperties, measureShapeSurfaceProperties, importSTEP, type Shape3D } from "replicad";
import { buildModel, isValidSolid, setBuildOC } from "./build";
import { checkMesh, writeSTL } from "./mesh";
import type { BaseSpec } from "./base";
import type { Model3D } from "./model3d";

let ready: Promise<void> | null = null;
let current: Shape3D | null = null;

function init(): Promise<void> {
  ready ??= (async () => {
    const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasmUrl });
    setOC(oc as never);
    setBuildOC(oc);
  })();
  return ready;
}

export type WorkerRequest =
  | { id: number; type: "build"; model: Model3D; spec: BaseSpec; builtin: Record<string, number>; warnings: string[]; missing: string[]; quality: { tolerance: number; angular: number } }
  | { id: number; type: "step" }
  | { id: number; type: "stl"; tolerance: number; angular: number; binary: boolean; scale: number; name: string };

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    await init();
    if (msg.type === "build") {
      const t0 = performance.now();
      const r = buildModel(msg.model, msg.spec, msg.builtin, msg.warnings, msg.missing);
      current = r.shape;
      let mesh = null, edges = null, props = null;
      if (r.shape) {
        const m = r.shape.mesh({ tolerance: msg.quality.tolerance, angularTolerance: msg.quality.angular });
        const e = r.shape.meshEdges({ tolerance: msg.quality.tolerance, angularTolerance: msg.quality.angular });
        mesh = { vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), faceGroups: m.faceGroups };
        edges = { lines: new Float32Array(e.lines), edgeGroups: e.edgeGroups };
        const vp = measureShapeVolumeProperties(r.shape);
        const sp = measureShapeSurfaceProperties(r.shape);
        props = { volume: vp.volume, area: sp.area, center: vp.centerOfMass, bbox: r.shape.boundingBox.bounds, valid: isValidSolid(r.shape), faces: r.shape.faces.length, edgesCount: r.shape.edges.length };
        vp.delete?.(); sp.delete?.();
      }
      const transfer: Transferable[] = mesh ? [mesh.vertices.buffer, mesh.normals.buffer, mesh.triangles.buffer, edges!.lines.buffer] : [];
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, status: r.status, paramValues: r.paramValues, paramErrors: r.paramErrors, mesh, edges, props, zTop: r.zTop, zBottom: r.zBottom, baseBox: r.baseBox, ms: performance.now() - t0 }, transfer);
    } else if (msg.type === "step") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const blob = current.blobSTEP();
      const text = await blob.text();
      // erneut einlesen und prüfen: gültig und gleiches Volumen
      const back = await importSTEP(new Blob([text]));
      const v0 = measureShapeVolumeProperties(current).volume, v1 = measureShapeVolumeProperties(back as Shape3D).volume;
      const check = { valid: isValidSolid(back as Shape3D), volume: v1, volumeDiff: Math.abs(v1 - v0) / Math.max(v0, 1e-9), schema: /AP242/.test(text) ? "AP242" : /AUTOMOTIVE_DESIGN/.test(text) ? "AP214" : "unbekannt", cylinders: (text.match(/CYLINDRICAL_SURFACE/g) ?? []).length, planes: (text.match(/\bPLANE\(/g) ?? []).length };
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, text, check });
    } else if (msg.type === "stl") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const m = current.mesh({ tolerance: msg.tolerance, angularTolerance: msg.angular });
      const mesh = { vertices: m.vertices, triangles: m.triangles };
      const check = checkMesh(mesh);
      const data = writeSTL(mesh, { binary: msg.binary, scale: msg.scale, name: msg.name });
      const preview = { vertices: new Float32Array(m.vertices), triangles: new Uint32Array(m.triangles) };
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, data, check, preview }, [data.buffer, preview.vertices.buffer, preview.triangles.buffer]);
    }
  } catch (e) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
