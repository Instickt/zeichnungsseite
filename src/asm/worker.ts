/// <reference lib="webworker" />
/**
 * Hintergrund-Thread der Baugruppe: liest STEP-Dateien (nur lokal, nichts wird gesendet), baut vereinfachte
 * Normteile, prüft Überschneidungen und schreibt die ganze Baugruppe als STEP. Bauteile werden nie verändert.
 */
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { setOC, importSTEP, exportSTEP, measureShapeVolumeProperties, type Shape3D } from "replicad";
import { buildStd, demoParts } from "./shapes";
import { analyse, type PartGeom } from "./topo";
import type { StdSpec } from "./normteile";
import { qAxisAngle, type Pose } from "./vec";

let ready: Promise<void> | null = null;
let OC: any = null;
const shapes = new Map<string, Shape3D>();

function init(): Promise<void> {
  ready ??= (async () => {
    const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasmUrl });
    setOC(oc as never);
    OC = oc;
  })();
  return ready;
}

export type AsmRequest =
  | { id: number; type: "ping" }
  | { id: number; type: "import"; key: string; text: string }
  | { id: number; type: "std"; key: string; spec: StdSpec }
  | { id: number; type: "demo" }
  | { id: number; type: "step"; items: { key: string; pose: Pose; name: string; color: string }[] }
  /** kleinster Abstand je Teilepaar; Paare, deren Quader weiter als limit auseinander liegen, werden übersprungen */
  | { id: number; type: "distance"; items: { id: string; key: string; pose: Pose }[]; pairs: [string, string][]; limit: number }
  | { id: number; type: "collide"; items: { id: string; key: string; pose: Pose }[] };

export interface DistanceHit { a: string; b: string; dist: number; volume: number; pa: [number, number, number]; pb: [number, number, number] }
const post = (m: object, t: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, t);
const vol = (s: Shape3D) => { const p = measureShapeVolumeProperties(s); const v = p.volume; p.delete?.(); return v; };
const transfer = (g: PartGeom): Transferable[] => [g.mesh.vertices.buffer, g.mesh.normals.buffer, g.mesh.triangles.buffer, g.mesh.lines.buffer];

function placed(key: string, pose: Pose): Shape3D {
  const s = shapes.get(key);
  if (!s) throw new Error("Teil nicht geladen: " + key);
  const { axis, deg } = qAxisAngle(pose.q);
  let c = s.clone() as Shape3D;
  if (deg > 1e-9) c = c.rotate(deg, [0, 0, 0], axis) as Shape3D;
  return c.translate(pose.p) as Shape3D;
}

self.onmessage = async (ev: MessageEvent<AsmRequest>) => {
  const msg = ev.data;
  try {
    await init();
    if (msg.type === "ping") return post({ id: msg.id, ok: true });
    if (msg.type === "import") {
      const shape = (await importSTEP(new Blob([msg.text]))) as Shape3D;
      const solids = ((shape as any).solids ?? []) as Shape3D[];
      const list = solids.length > 1 ? solids : [shape];
      const geoms: PartGeom[] = [];
      list.forEach((s, i) => {
        const key = list.length > 1 ? `${msg.key}#${i}` : msg.key;
        shapes.set(key, s);
        geoms.push(analyse(s, OC, vol(s)));
      });
      const keys = list.map((_, i) => (list.length > 1 ? `${msg.key}#${i}` : msg.key));
      return post({ id: msg.id, ok: true, keys, geoms }, geoms.flatMap(transfer));
    }
    if (msg.type === "std") {
      const s = buildStd(msg.spec);
      shapes.set(msg.key, s);
      const g = analyse(s, OC, vol(s));
      return post({ id: msg.id, ok: true, geom: g }, transfer(g));
    }
    if (msg.type === "demo") {
      const parts = demoParts().map((d) => ({ name: d.name, text: "" , shape: d.shape }));
      const out: { name: string; text: string }[] = [];
      for (const p of parts) out.push({ name: p.name, text: await (p.shape as any).blobSTEP().text() });
      return post({ id: msg.id, ok: true, parts: out });
    }
    if (msg.type === "step") {
      const cfg = msg.items.map((it) => ({ shape: placed(it.key, it.pose), name: it.name, color: it.color }));
      const text = await exportSTEP(cfg as never).text();
      return post({ id: msg.id, ok: true, text });
    }
    if (msg.type === "distance") {
      const items = new Map(msg.items.map((it) => { const s = placed(it.key, it.pose); return [it.id, { s, bb: (s as any).boundingBox.bounds as [number[], number[]] }]; }));
      const out: DistanceHit[] = [];
      for (const [a, b] of msg.pairs) {
        const A = items.get(a), B = items.get(b);
        if (!A || !B) continue;
        const gap = Math.hypot(...[0, 1, 2].map((k) => Math.max(0, A.bb[0][k] - B.bb[1][k], B.bb[0][k] - A.bb[1][k])));
        if (gap > msg.limit) continue;
        const d = new OC.BRepExtrema_DistShapeShape((A.s as any).wrapped, (B.s as any).wrapped);
        const dist = d.Value() as number, n = d.NbSolution() as number;
        const pt = (p: any): [number, number, number] => [p.X(), p.Y(), p.Z()];
        const hit: DistanceHit = { a, b, dist, volume: 0, pa: n ? pt(d.PointOnShape1(1)) : [0, 0, 0], pb: n ? pt(d.PointOnShape2(1)) : [0, 0, 0] };
        d.delete?.();
        if (dist < 1e-4) { try { hit.volume = vol(A.s.intersect(B.s) as Shape3D); } catch { /* berühren sich nur */ } }
        out.push(hit);
      }
      for (const it of items.values()) (it.s as any).delete?.();
      return post({ id: msg.id, ok: true, hits: out });
    }
    if (msg.type === "collide") {
      const items = msg.items.map((it) => {
        const s = placed(it.key, it.pose);
        const bb = (s as any).boundingBox.bounds as [number[], number[]];
        return { ...it, s, bb };
      });
      const hits: { a: string; b: string; volume: number }[] = [];
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const A = items[i], B = items[j];
        if ([0, 1, 2].some((k) => A.bb[1][k] < B.bb[0][k] - 1e-6 || B.bb[1][k] < A.bb[0][k] - 1e-6)) continue;
        try {
          const x = A.s.intersect(B.s);
          const v = vol(x as Shape3D);
          if (v > 1e-3) hits.push({ a: A.id, b: B.id, volume: v });
        } catch { /* keine Schnittmenge berechenbar */ }
      }
      return post({ id: msg.id, ok: true, hits });
    }
  } catch (e) {
    post({ id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
