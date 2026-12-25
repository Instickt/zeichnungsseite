/// <reference lib="webworker" />
/**
 * Hintergrund-Thread mit dem CAD-Kern. Die Oberfläche bleibt bedienbar, während gerechnet wird.
 * Nachrichten: build (Modell berechnen, Netz + Kanten + Eigenschaften zurück), step, stl.
 */
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { setOC, loadFont, measureShapeVolumeProperties, measureShapeSurfaceProperties, measureDistanceBetween, importSTEP, exportSTEP, makeProjectedEdges, ProjectionCamera, type Shape3D } from "replicad";
import { measureInfo, type MeasureEntity } from "./measure3d";
import type { Poly, ViewLines } from "./views3d";
import { buildModel, isValidSolid, setBuildOC, type BodyShape } from "./build";
import { compoundOf } from "./solids";
import { checkMesh, writeSTL } from "./mesh";
import { loadImport } from "./importBody";
import type { BaseSpec } from "./base";
import type { Model3D } from "./model3d";
import { TEXT_FONT_URL } from "./textFont";
import { femGeo } from "./fem/geo";

let ready: Promise<void> | null = null;
let current: Shape3D | null = null;
/** Körper für die Zeichnungsansichten (Gewinde sind nur als Bild dargestellt, nicht ausmodelliert). */
let viewsShape: Shape3D | null = null;
/** einzelne Körper des Teils (für Auswahl, Eigenschaften und STEP mit Namen) */
let bodies: BodyShape[] = [];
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
  | { id: number; type: "step"; /** Körpernamen (Schlüssel = Körper) */ names?: Record<string, string> }
  | { id: number; type: "views" }
  | { id: number; type: "fem"; facetten: boolean }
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
        bodies = r.bodies;
        viewsShape = null;
      }
      let mesh = null, edges = null, props: ReturnType<typeof propsOf> | null = null;
      let list: (ReturnType<typeof propsOf> & { id: string; faceIds: number[] })[] = [];
      if (r.shape) {
        // ausgeblendete Körper nur in der Anzeige weglassen – berechnet und exportiert werden sie weiter
        const seen = r.bodies.filter((b) => !msg.model.bodies?.[b.id]?.hidden);
        const shown = seen.length === r.bodies.length || !seen.length ? r.shape : seen.length === 1 ? seen[0].shape : compoundOf(seen.map((b) => b.shape));
        const m = shown.mesh({ tolerance: msg.quality.tolerance, angularTolerance: msg.quality.angular });
        const e = shown.meshEdges({ tolerance: msg.quality.tolerance, angularTolerance: msg.quality.angular });
        mesh = { vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), faceGroups: m.faceGroups };
        edges = { lines: new Float32Array(e.lines), edgeGroups: e.edgeGroups };
        props = propsOf(r.shape);
        if (!msg.trial) list = r.bodies.map((b) => ({ id: b.id, faceIds: b.shape.faces.map((x) => x.hashCode), ...(r.bodies.length === 1 ? props! : propsOf(b.shape)) }));
      }
      const transfer: Transferable[] = mesh ? [mesh.vertices.buffer, mesh.normals.buffer, mesh.triangles.buffer, edges!.lines.buffer] : [];
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, status: r.status, paramValues: r.paramValues, paramErrors: r.paramErrors, mesh, edges, props, bodies: list, zTop: r.zTop, zBottom: r.zBottom, baseBox: r.baseBox, featureFaces: r.featureFaces, planes: r.planes, reused: r.reused, cosmetics: r.cosmetics, ms: performance.now() - t0 }, transfer);
    } else if (msg.type === "step") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const blob = bodies.length > 1 ? exportSTEP(bodies.map((b) => ({ shape: b.shape, name: msg.names?.[b.id] ?? b.id }))) : current.blobSTEP();
      const text = await blob.text();
      // erneut einlesen und prüfen: gültig und gleiches Volumen
      const back = await importSTEP(new Blob([text]));
      const v0 = measureShapeVolumeProperties(current).volume, v1 = measureShapeVolumeProperties(back as Shape3D).volume;
      const check = { valid: isValidSolid(back as Shape3D), volume: v1, volumeDiff: Math.abs(v1 - v0) / Math.max(v0, 1e-9), schema: /AP242/.test(text) ? "AP242" : /AUTOMOTIVE_DESIGN/.test(text) ? "AP214" : "unbekannt", cylinders: (text.match(/CYLINDRICAL_SURFACE/g) ?? []).length, planes: (text.match(/\bPLANE\(/g) ?? []).length };
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, text, check });
    } else if (msg.type === "edges") {
      if (!current) throw new Error("Kein Körper vorhanden");
      // je angetipptem Punkt die nächstgelegene Kante: Mitte, Richtung, Art
      const edges = bodies.flatMap((b) => b.shape.edges.map((e: any) => ({ e, body: b.id }))).map(({ e, body }) => {
        const pts: [number, number, number][] = [];
        for (let i = 0; i <= 32; i++) { const q = e.pointAt(i / 32); pts.push([q.x, q.y, q.z]); }
        return { e, pts, body };
      });
      const out = msg.points.map((p) => {
        let best: { e: any; d: number; body: string } | null = null;
        for (const { e, pts, body } of edges) {
          let d = Infinity;
          for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(p, pts[i], pts[i + 1]));
          if (!best || d < best.d) best = { e, d, body };
        }
        if (!best || best.d > 2) return null;
        const m = best.e.pointAt(0.5), t = best.e.tangentAt(0.5);
        return { mid: [m.x, m.y, m.z], dir: [t.x, t.y, t.z], kind: best.e.geomType as string, length: best.e.length as number, body: best.body };
      });
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, edges: out });
    } else if (msg.type === "measure") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const res = measureInfo(current, msg.entities, ocRef, (a, b) => measureDistanceBetween(a as never, b as never), (s) => measureShapeSurfaceProperties(s as never));
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, ...res });
    } else if (msg.type === "fem") {
      if (!current) throw new Error("Kein Körper vorhanden");
      const geo = femGeo(ocRef, bodies, msg.facetten, (s) => { const v = measureShapeVolumeProperties(s as Shape3D), a = measureShapeSurfaceProperties(s as never), r = { volumen: v.volume, flaeche: a.area }; v.delete?.(); a.delete?.(); return r; });
      (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, geo });
    } else if (msg.type === "views") {
      if (!current) throw new Error("Kein Körper vorhanden");
      viewsShape ??= current;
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

/** Volumen, Oberfläche, Schwerpunkt und Außenmaße eines Körpers. */
function propsOf(s: Shape3D) {
  const vp = measureShapeVolumeProperties(s), sp = measureShapeSurfaceProperties(s);
  const out = { volume: vp.volume, area: sp.area, center: vp.centerOfMass, bbox: s.boundingBox.bounds, valid: isValidSolid(s), faces: s.faces.length, edgesCount: s.edges.length };
  vp.delete?.(); sp.delete?.();
  return out;
}

/** Abstand Punkt–Strecke im Raum. */
function segDist(p: number[], a: number[], b: number[]): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t = l2 > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2)) : 0;
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}
