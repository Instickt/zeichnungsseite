/// <reference lib="webworker" />
/**
 * Hintergrund-Thread mit dem CAD-Kern. Die Oberfläche bleibt bedienbar, während gerechnet wird.
 * Nachrichten: build (Modell berechnen, Netz + Kanten + Eigenschaften zurück), step, stl.
 */
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { setOC, loadFont, measureShapeVolumeProperties, measureShapeSurfaceProperties, measureDistanceBetween, importSTEP, makeProjectedEdges, ProjectionCamera, type Shape3D } from "replicad";
import { measureInfo, type MeasureEntity } from "./measure3d";
import type { Poly, ViewLines } from "./views3d";
import { buildModel, isValidSolid, setBuildOC } from "./build";
import { checkMesh, writeSTL } from "./mesh";
import { loadImport } from "./importBody";
import type { BaseSpec } from "./base";
import type { Model3D } from "./model3d";
import { TEXT_FONT_URL } from "./textFont";

let ready: Promise<void> | null = null;
let current: Shape3D | null = null;
/** Körper für die Zeichnungsansichten: ohne ausmodellierte Gewinde (Zeichnung nach Norm vereinfacht; Schraubenlinien
 * würden das Berechnen der verdeckten Kanten sehr langsam machen). Wird erst bei Bedarf berechnet. */
let viewsShape: Shape3D | null = null;
let lastBuild: Extract<WorkerRequest, { type: "build" }> | null = null;
let ocRef: any = null;

function init(): Promise<void> {
  ready ??= (async () => {
    const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasmUrl });
    setOC(oc as never);
    setBuildOC(oc);
    ocRef = oc;
  })();
  return ready;
}

export type WorkerRequest =
  | { id: number; type: "build"; model: Model3D; spec: BaseSpec; builtin: Record<string, number>; warnings: string[]; missing: string[]; quality: { tolerance: number; angular: number }; trial?: boolean }
  | { id: number; type: "ping" }
  | { id: number; type: "step" }
  | { id: number; type: "views" }
  | { id: number; type: "edges"; points: [number, number, number][] }
  | { id: number; type: "measure"; entities: MeasureEntity[] }
  | { id: number; type: "stl"; tolerance: number; angular: number; binary: boolean; scale: number; name: string };

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    await init();
    if (msg.type === "ping") { (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true }); return; }
    if (msg.type === "build") {
      // Schrift nur laden, wenn eine Skizze Text enthält (Datei liegt bei der Anwendung, kein Internet)
      if (msg.model.features.some((f) => (f.type === "sketch" || f.type === "base") && ((f as { shapes?: { kind: string }[] }).shapes ?? []).some((s) => s.kind === "text"))) await loadFont(TEXT_FONT_URL);
      if (msg.spec.kind === "import") await loadImport(ocRef, msg.spec);
      const t0 = performance.now();
      const r = buildModel(msg.model, msg.spec, msg.builtin, msg.warnings, msg.missing);
      // Vorschau (trial): nur Netz liefern, das gültige Teil im Kern bleibt unverändert
      if (!msg.trial) {
        current = r.shape;
        viewsShape = null;
        lastBuild = msg;
      }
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
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, status: r.status, paramValues: r.paramValues, paramErrors: r.paramErrors, mesh, edges, props, zTop: r.zTop, zBottom: r.zBottom, baseBox: r.baseBox, featureFaces: r.featureFaces, planes: r.planes, reused: r.reused, ms: performance.now() - t0 }, transfer);
    } else if (msg.type === "step") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const blob = current.blobSTEP();
      const text = await blob.text();
      // erneut einlesen und prüfen: gültig und gleiches Volumen
      const back = await importSTEP(new Blob([text]));
      const v0 = measureShapeVolumeProperties(current).volume, v1 = measureShapeVolumeProperties(back as Shape3D).volume;
      const check = { valid: isValidSolid(back as Shape3D), volume: v1, volumeDiff: Math.abs(v1 - v0) / Math.max(v0, 1e-9), schema: /AP242/.test(text) ? "AP242" : /AUTOMOTIVE_DESIGN/.test(text) ? "AP214" : "unbekannt", cylinders: (text.match(/CYLINDRICAL_SURFACE/g) ?? []).length, planes: (text.match(/\bPLANE\(/g) ?? []).length };
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, text, check });
    } else if (msg.type === "edges") {
      if (!current) throw new Error("Kein Körper vorhanden");
      // je angetipptem Punkt die nächstgelegene Kante: Mitte, Richtung, Art
      const edges = current.edges.map((e: any) => {
        const pts: [number, number, number][] = [];
        for (let i = 0; i <= 32; i++) { const q = e.pointAt(i / 32); pts.push([q.x, q.y, q.z]); }
        return { e, pts };
      });
      const out = msg.points.map((p) => {
        let best: { e: any; d: number } | null = null;
        for (const { e, pts } of edges) {
          let d = Infinity;
          for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(p, pts[i], pts[i + 1]));
          if (!best || d < best.d) best = { e, d };
        }
        if (!best || best.d > 2) return null;
        const m = best.e.pointAt(0.5), t = best.e.tangentAt(0.5);
        return { mid: [m.x, m.y, m.z], dir: [t.x, t.y, t.z], kind: best.e.geomType as string, length: best.e.length as number };
      });
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, edges: out });
    } else if (msg.type === "measure") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const res = measureInfo(current, msg.entities, ocRef, (a, b) => measureDistanceBetween(a as never, b as never), (s) => measureShapeSurfaceProperties(s as never));
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, ...res });
    } else if (msg.type === "views") {
      if (!current) throw new Error("Kein Körper vorhanden");
      if (!viewsShape) {
        const m = lastBuild?.model;
        viewsShape = current;
        if (m && lastBuild && m.features.some((f) => f.type === "thread" && !f.suppressed)) {
          const plain = { ...m, features: m.features.map((f) => (f.type === "thread" ? { ...f, suppressed: true } : f)) };
          const r2 = buildModel(plain, lastBuild.spec, lastBuild.builtin, lastBuild.warnings, lastBuild.missing, "views");
          if (r2.shape) viewsShape = r2.shape;
        }
      }
      const shape = viewsShape;
      // Blickrichtung zum Betrachter (dir) und x-Achse der Ansicht; y wird für die Draufsicht gespiegelt (−Y)
      const view = (dir: [number, number, number], x: [number, number, number], flipY: boolean): ViewLines => {
        const pe = makeProjectedEdges(shape, new ProjectionCamera([0, 0, 0], dir, x), true);
        const poly = (e: any): Poly => {
          const out: number[] = [];
          const push = (q: { x: number; y: number }) => out.push(q.x, flipY ? -q.y : q.y);
          if (e.geomType === "LINE") { push(e.startPoint); push(e.endPoint); return out; }
          const k = Math.min(96, Math.max(8, Math.ceil(e.length / 1.5)));
          for (let i = 0; i <= k; i++) push(e.pointAt(i / k));
          return out;
        };
        return { visible: pe.visible.map(poly), hidden: pe.hidden.map(poly) };
      };
      const res = {
        front: view([0, -1, 0], [1, 0, 0], false),
        top: view([0, 0, 1], [1, 0, 0], true),
        left: view([-1, 0, 0], [0, -1, 0], false),
        bbox: shape.boundingBox.bounds,
      };
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, ...res });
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

/** Abstand Punkt–Strecke im Raum. */
function segDist(p: number[], a: number[], b: number[]): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t = l2 > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2)) : 0;
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}
