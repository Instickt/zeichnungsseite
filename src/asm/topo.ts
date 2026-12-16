/**
 * Netz und Geometrie-Steckbrief eines Bauteils aus dem CAD-Kern: je Fläche (Ebene, Zylinder) und je Kante
 * (Gerade, Kreis) die Lage in Bauteil-Koordinaten. Die Baugruppe rechnet nur mit diesen Steckbriefen –
 * das Bauteil selbst wird nie verändert.
 */
import type { V3 } from "./vec";

export interface FaceTopo {
  id: number;
  kind: "plane" | "cyl" | "other";
  /** Ebene: Flächenmitte; Zylinder: Punkt auf der Achse */
  p: V3;
  /** Ebene: Normale nach außen (aus dem Material heraus) */
  n?: V3;
  axis?: V3;
  r?: number;
  /** Zylinder innen = Bohrung */
  internal?: boolean;
  /** Ausdehnung entlang der Achse (vom Achspunkt p aus) */
  t0?: number;
  t1?: number;
  area: number;
}
export interface EdgeTopo {
  id: number;
  kind: "line" | "circle" | "other";
  a?: V3;
  b?: V3;
  c?: V3;
  axis?: V3;
  r?: number;
  /** voller Kreis (nicht nur ein Bogen) */
  full?: boolean;
  length: number;
}
export interface PartMesh {
  vertices: Float32Array;
  normals: Float32Array;
  triangles: Uint32Array;
  /** je Fläche: Bereich in triangles (Indizes, nicht Dreiecke) */
  faceGroups: { start: number; count: number; faceId: number }[];
  lines: Float32Array;
  /** je Kante: Bereich in lines (Punkte) */
  edgeGroups: { start: number; count: number; edgeId: number }[];
}
export interface PartGeom { mesh: PartMesh; faces: FaceTopo[]; edges: EdgeTopo[]; bbox: [V3, V3]; volume: number }

const v = (p: { X(): number; Y(): number; Z(): number }): V3 => [p.X(), p.Y(), p.Z()];

/** Netz und Steckbrief bauen (läuft im Hintergrund-Thread oder im Test mit dem echten Kern). */
export function analyse(shape: any, oc: any, volume: number, tol = 0.05, ang = 0.2): PartGeom {
  shape.mesh({ tolerance: tol, angularTolerance: ang });
  const V: number[] = [], N: number[] = [], T: number[] = [];
  const faceGroups: PartMesh["faceGroups"] = [];
  const faces: FaceTopo[] = [];
  (shape.faces as any[]).forEach((face, id) => {
    const m = face.mesh({ tolerance: tol, angularTolerance: ang });
    const base = V.length / 3, start = T.length;
    V.push(...m.vertices); N.push(...m.normals);
    for (const t of m.triangles) T.push(t + base);
    faceGroups.push({ start, count: m.triangles.length, faceId: id });
    // Mitte und mittlere Normale aus dem Netz (die Netz-Normalen zeigen nach außen)
    let area = 0; const c: V3 = [0, 0, 0]; const nn: V3 = [0, 0, 0];
    for (let i = 0; i < m.triangles.length; i += 3) {
      const [a, b, d] = [m.triangles[i], m.triangles[i + 1], m.triangles[i + 2]].map((k: number) => [m.vertices[3 * k], m.vertices[3 * k + 1], m.vertices[3 * k + 2]] as V3);
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const cr: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const ar = Math.hypot(...cr) / 2;
      area += ar;
      for (let k = 0; k < 3; k++) c[k] += ar * (a[k] + b[k] + d[k]) / 3;
    }
    for (let i = 0; i < m.normals.length; i += 3) { nn[0] += m.normals[i]; nn[1] += m.normals[i + 1]; nn[2] += m.normals[i + 2]; }
    if (area > 0) for (let k = 0; k < 3; k++) c[k] /= area;
    const g = face.geomType as string;
    if (g === "PLANE") {
      const ad = new oc.BRepAdaptor_Surface(face.wrapped, false);
      const d = v(ad.Plane().Axis().Direction());
      ad.delete?.();
      // Richtung des Kerns, Vorzeichen aus den Netz-Normalen (nach außen)
      const s = d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2] < 0 ? -1 : 1;
      faces.push({ id, kind: "plane", p: c, n: [d[0] * s, d[1] * s, d[2] * s], area });
    } else if (g === "CYLINDRE") {
      const ad = new oc.BRepAdaptor_Surface(face.wrapped, false);
      const cy = ad.Cylinder(); const ax = cy.Axis();
      const axis = v(ax.Direction()), p = v(ax.Location()), r = cy.Radius() as number;
      ad.delete?.();
      let t0 = Infinity, t1 = -Infinity, inward = 0;
      for (let i = 0; i < m.vertices.length; i += 3) {
        const q: V3 = [m.vertices[i] - p[0], m.vertices[i + 1] - p[1], m.vertices[i + 2] - p[2]];
        const t = q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2];
        t0 = Math.min(t0, t); t1 = Math.max(t1, t);
        const rad: V3 = [q[0] - t * axis[0], q[1] - t * axis[1], q[2] - t * axis[2]];
        inward += rad[0] * m.normals[i] + rad[1] * m.normals[i + 1] + rad[2] * m.normals[i + 2];
      }
      // Achspunkt in die Mitte der Fläche legen
      const mid = (t0 + t1) / 2;
      const pc: V3 = [p[0] + axis[0] * mid, p[1] + axis[1] * mid, p[2] + axis[2] * mid];
      faces.push({ id, kind: "cyl", p: pc, axis, r, internal: inward < 0, t0: t0 - mid, t1: t1 - mid, area });
    } else faces.push({ id, kind: "other", p: c, area });
  });
  const L: number[] = [];
  const edgeGroups: PartMesh["edgeGroups"] = [];
  const edges: EdgeTopo[] = [];
  (shape.edges as any[]).forEach((edge, id) => {
    const me = edge.meshEdges({ tolerance: tol, angularTolerance: ang });
    edgeGroups.push({ start: L.length / 3, count: me.lines.length / 3, edgeId: id });
    L.push(...me.lines);
    const g = edge.geomType as string, length = edge.length as number;
    if (g === "LINE") {
      const a = edge.startPoint, b = edge.endPoint;
      edges.push({ id, kind: "line", a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], length });
    } else if (g === "CIRCLE") {
      const ad = new oc.BRepAdaptor_Curve(edge.wrapped);
      const ci = ad.Circle(); const ax = ci.Axis();
      const r = ci.Radius() as number;
      edges.push({ id, kind: "circle", c: v(ax.Location()), axis: v(ax.Direction()), r, full: Math.abs(length - 2 * Math.PI * r) < 1e-3 * Math.max(1, r), length });
      ad.delete?.();
    } else edges.push({ id, kind: "other", length });
  });
  const bb = shape.boundingBox.bounds as [V3, V3];
  return {
    mesh: { vertices: new Float32Array(V), normals: new Float32Array(N), triangles: new Uint32Array(T), faceGroups, lines: new Float32Array(L), edgeGroups },
    faces, edges, bbox: bb, volume,
  };
}
