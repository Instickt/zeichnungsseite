/** Feine Oberfläche je Körper und Angaben zu den Flächen für die FEM-Analyse (läuft im Hintergrund-Thread mit dem CAD-Kern). */
import type { Shape3D } from "replicad";
import type { FemGeo, GeoFlaeche } from "./auftrag";
import type { V3 } from "./typen";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface GeoAntwort extends FemGeo {
  /** Kennung der Fläche im CAD-Kern → Nummern der zusammengehörigen Flächen (z. B. beide Hälften einer Bohrung) */
  gruppe: [number, number[]][];
  /** alle Kanten: Mitte, Richtung dort und Linienzug */
  kanten: { m: V3; d: V3; art: string; p: Float32Array }[];
  facetten: boolean;
}
const v3 = (p: any): V3 => [p.x, p.y, p.z];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function achse(oc: any, f: any): GeoFlaeche["achse"] {
  if (f.geomType !== "CYLINDRE") return undefined;
  const ad = new oc.BRepAdaptor_Surface(f.wrapped, false), cy = ad.Cylinder(), ax = cy.Axis(), d = ax.Direction(), l = ax.Location();
  const r = { p: [l.X(), l.Y(), l.Z()] as V3, d: [d.X(), d.Y(), d.Z()] as V3, r: cy.Radius() as number };
  cy.delete?.(); ad.delete?.();
  return r;
}

export function femGeo(oc: any, koerper: { id: string; shape: Shape3D }[], facetten: boolean, masse: (s: unknown) => { volumen: number; flaeche: number }): GeoAntwort {
  const out: GeoAntwort = { koerper: [], flaechen: [], box: [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]], gruppe: [], kanten: [], facetten };
  koerper.forEach((k, ki) => {
    const s = k.shape as any, b = s.boundingBox.bounds as [V3, V3], d = Math.hypot(...sub(b[1], b[0]));
    for (let i = 0; i < 3; i++) { out.box[0][i] = Math.min(out.box[0][i], b[0][i]); out.box[1][i] = Math.max(out.box[1][i], b[1][i]); }
    const m = s.mesh({ tolerance: d * 2e-3, angularTolerance: 0.1 }) as { vertices: number[]; normals: number[]; triangles: number[]; faceGroups: { start: number; count: number; faceId: number }[] };
    const tag = new Int32Array(m.triangles.length / 3), ab = out.flaechen.length;
    if (facetten) facettiert(m, tag, ab, ki, out);
    else {
      const faces = new Map<number, any>((s.faces as any[]).map((f) => [f.hashCode, f]));
      m.faceGroups.forEach((g, i) => {
        tag.fill(ab + i, g.start / 3, (g.start + g.count) / 3);
        const f = faces.get(g.faceId), t = m.triangles.slice(g.start, g.start + g.count);
        const a = flaechenwerte(m.vertices, t), ax = f ? achse(oc, f) : undefined;
        out.flaechen.push({ tag: ab + i, koerper: ki, typ: f?.geomType ?? "", mitte: a.mitte, n: a.n, inhalt: a.inhalt, ...(ax ? { achse: ax } : {}) });
      });
      // halbe Zylinderflächen mit gleicher Achse und gleichem Radius, die aneinanderstoßen, gehören zusammen
      const ecken = m.faceGroups.map((g) => { const q = new Set<string>(); for (let i = g.start; i < g.start + g.count; i++) { const v = m.triangles[i] * 3; q.add([0, 1, 2].map((c) => Math.round(m.vertices[v + c] * 1e4)).join()); } return q; });
      m.faceGroups.forEach((g, i) => {
        const a = out.flaechen[ab + i].achse, zu = [ab + i];
        if (a) m.faceGroups.forEach((_, j) => {
          const c = out.flaechen[ab + j].achse;
          if (j === i || !c || Math.abs(c.r - a.r) > 1e-6 || Math.abs(Math.abs(dot(a.d, c.d)) - 1) > 1e-6 || Math.hypot(...cross(sub(c.p, a.p), a.d)) > 1e-5) return;
          let n = 0; for (const e of ecken[j]) if (ecken[i].has(e) && ++n > 1) break;
          if (n > 1) zu.push(ab + j);
        });
        out.gruppe.push([g.faceId, zu]);
      });
    }
    const v = masse(k.shape);
    out.koerper.push({ id: k.id, pos: Float64Array.from(m.vertices), nrm: Float64Array.from(m.normals), tri: Int32Array.from(m.triangles), tag, volumen: v.volumen, flaeche: v.flaeche });
  });
  if (!facetten) for (const k of koerper) for (const e of (k.shape as any).edges as any[]) {
    try {
      const n = e.geomType === "LINE" ? 1 : 64, p = new Float32Array(3 * n + 3);
      for (let i = 0; i <= n; i++) p.set(v3(e.pointAt(i / n)), 3 * i);
      out.kanten.push({ m: v3(e.pointAt(0.5)), d: v3(e.tangentAt(0.5)), art: String(e.geomType), p });
    } catch { /* Kante ohne Länge (Spitze eines Kegels) */ }
  }
  return out;
}

function flaechenwerte(pos: number[], t: number[]): { mitte: V3; n: V3; inhalt: number } {
  let A = 0; const c: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, d] = [0, 1, 2].map((k) => pos.slice(t[i + k] * 3, t[i + k] * 3 + 3) as V3), x = cross(sub(b, a), sub(d, a)), l = Math.hypot(...x) / 2;
    A += l; for (let k = 0; k < 3; k++) { c[k] += (l * (a[k] + b[k] + d[k])) / 3; n[k] += x[k] / 2; }
  }
  const l = Math.hypot(...n) || 1;
  return { mitte: [c[0] / A, c[1] / A, c[2] / A], n: [n[0] / l, n[1] / l, n[2] / l], inhalt: A };
}

/** Netzmodell (STL): Facetten mit kleinem Knick zu einer Fläche zusammenfassen und dort die Normalen mitteln */
function facettiert(m: { vertices: number[]; normals: number[]; triangles: number[]; faceGroups: { start: number; count: number; faceId: number }[] }, tag: Int32Array, ab: number, ki: number, out: GeoAntwort): void {
  const nt = tag.length, key = (v: number) => [0, 1, 2].map((c) => Math.round(m.vertices[3 * v + c] * 1e4)).join(), id = new Map<string, number>(), vid = m.triangles.map((v) => { const k = key(v); let i = id.get(k); if (i === undefined) id.set(k, (i = id.size)); return i; });
  const N: V3[] = [], par = Int32Array.from({ length: nt }, (_, i) => i), find = (x: number): number => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let i = 0; i < nt; i++) { const [a, b, c] = [0, 1, 2].map((k) => m.vertices.slice(m.triangles[3 * i + k] * 3, m.triangles[3 * i + k] * 3 + 3) as V3), x = cross(sub(b, a), sub(c, a)), l = Math.hypot(...x) || 1; N.push([x[0] / l, x[1] / l, x[2] / l]); }
  const kante = new Map<string, number>(), lim = Math.cos((24 * Math.PI) / 180);
  for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) { const a = vid[3 * i + k], b = vid[3 * i + ((k + 1) % 3)], q = a < b ? `${a},${b}` : `${b},${a}`, j = kante.get(q); if (j === undefined) kante.set(q, i); else if (dot(N[i], N[j]) > lim) par[find(i)] = find(j); }
  const nr = new Map<number, number>(), tri = new Map<number, number[]>();
  for (let i = 0; i < nt; i++) { const f = find(i); let t = nr.get(f); if (t === undefined) { t = ab + nr.size; nr.set(f, t); tri.set(t, []); } tag[i] = t; tri.get(t)!.push(...m.triangles.slice(3 * i, 3 * i + 3)); }
  for (const [t, q] of tri) { const w = flaechenwerte(m.vertices, q); let eben = true; for (let i = 0; i < nt && eben; i++) if (tag[i] === t && dot(N[i], w.n) < 0.9999) eben = false; out.flaechen.push({ tag: t, koerper: ki, typ: eben ? "PLANE" : "", ...w }); }
  // Ecken je Fläche neu anlegen, damit die gemittelten Normalen nicht über scharfe Kanten laufen
  const pos: number[] = [], nrm: number[] = [], neu = new Map<string, number>(), T: number[] = [];
  for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) { const q = `${tag[i]},${vid[3 * i + k]}`, v = m.triangles[3 * i + k]; let j = neu.get(q); if (j === undefined) { j = pos.length / 3; neu.set(q, j); pos.push(...m.vertices.slice(3 * v, 3 * v + 3)); nrm.push(0, 0, 0); } T.push(j); for (let c = 0; c < 3; c++) nrm[3 * j + c] += N[i][c]; }
  for (let j = 0; j < nrm.length; j += 3) { const l = Math.hypot(nrm[j], nrm[j + 1], nrm[j + 2]) || 1; nrm[j] /= l; nrm[j + 1] /= l; nrm[j + 2] /= l; }
  for (const g of m.faceGroups) out.gruppe.push([g.faceId, [...new Set(tag.slice(g.start / 3, (g.start + g.count) / 3))]]);
  m.vertices = pos; m.normals = nrm; m.triangles = T;
}
