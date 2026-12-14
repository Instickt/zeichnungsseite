/**
 * Schnitt durch die Platte entlang eines waagrechten oder senkrechten Schnittverlaufs.
 * Ergebnis: Schnittfläche im (u, z)-System – u = Lage entlang der Schnittlinie (Welt-x bzw. Welt-y),
 * z = Höhe (0 = Unterseite, t = Oberseite). Bohrungen, Nuten und Absätze werden nur mit ihren
 * eingetragenen Angaben abgezogen; fehlt eine Tiefe, wird nichts angenommen (Element bleibt weg).
 */
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { threadNominal } from "./measure";
import type { Hole, RefLine, Slot } from "./model";
import { slotOutline } from "./slot";
import { isVertical } from "./refline";
import type { Point } from "./viewport";

const EPS = 1e-9;

export interface PlateSectionInput {
  contour: Point[];
  holes: Hole[];
  slots: Slot[];
  grooves: { rect: { x0: number; y0: number; x1: number; y1: number }; depth: number | null }[];
  t: number;
  line: RefLine;
}

export interface PlateSection {
  material: MultiPolygon;
  /** schmale Linien (Gewinde-Nenndurchmesser) als [u0, z0, u1, z1] */
  thin: [number, number, number, number][];
  /** Mittellinien von Bohrungen, die mittig geschnitten werden (u-Werte) */
  axes: number[];
  uMin: number;
  uMax: number;
  /** false = Schnittlinie trifft das Teil nicht */
  hit: boolean;
}

/** Abschnitte (u-Intervalle), in denen die Gerade w = w0 innerhalb eines Polygons liegt. */
function chords(poly: Point[], axis: "x" | "y", w0: number): [number, number][] {
  const other = axis === "x" ? "y" : "x";
  const us: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const wa = a[other], wb = b[other];
    if ((wa > w0) === (wb > w0)) continue;
    us.push(a[axis] + ((w0 - wa) / (wb - wa)) * (b[axis] - a[axis]));
  }
  us.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < us.length; i += 2) if (us[i + 1] - us[i] > EPS) out.push([us[i], us[i + 1]]);
  return out;
}

const rect = (u0: number, z0: number, u1: number, z1: number): Polygon => [[[u0, z0], [u1, z0], [u1, z1], [u0, z1], [u0, z0]]];

export function plateSection(v: PlateSectionInput): PlateSection {
  const vert = isVertical(v.line);
  const axis: "x" | "y" = vert ? "y" : "x";
  // eine Spur neben exakten Eckpunkten schneiden, damit die Schnittpunkte eindeutig sind
  let w0 = vert ? v.line.a.x : v.line.a.y;
  if (v.contour.some((q) => Math.abs((vert ? q.x : q.y) - w0) < 1e-7)) w0 += 1e-6;
  const t = v.t;
  const base = chords(v.contour, axis, w0);
  const us = v.contour.map((q) => q[axis]);
  const uMin = Math.min(...us), uMax = Math.max(...us);
  if (!base.length) return { material: [], thin: [], axes: [], uMin, uMax, hit: false };
  let mat: MultiPolygon = base.map(([a, b]) => rect(a, 0, b, t));
  const cuts: Polygon[] = [];
  const thin: PlateSection["thin"] = [];
  const axes: number[] = [];
  const along = (q: Point) => (vert ? q.y : q.x), across = (q: Point) => (vert ? q.x : q.y);
  for (const h of v.holes) {
    const d = Math.abs(across(h.center) - w0), r = h.diameter / 2;
    if (d >= r) continue;
    if (h.depthType === "blind" && h.depth === null) continue; // Tiefe fehlt: nichts annehmen
    const c = along(h.center);
    const w = Math.sqrt(r * r - d * d);
    const z0 = h.depthType === "blind" ? t - Math.min(h.depth as number, t) : -1;
    cuts.push(rect(c - w, z0, c + w, t + 1));
    if (h.depthType === "blind" && d < 1e-6) cuts.push([[[c - w, z0 + 1e-6], [c + w, z0 + 1e-6], [c, z0 - w / Math.tan((59 * Math.PI) / 180)], [c - w, z0 + 1e-6]]]);
    const cb = h.counterbore;
    if (cb?.diameter && cb.depth && cb.diameter > h.diameter && d < cb.diameter / 2) {
      const wc = Math.sqrt((cb.diameter / 2) ** 2 - d * d);
      cuts.push(rect(c - wc, t - cb.depth, c + wc, t + 1));
    }
    const nom = h.thread ? threadNominal(h.thread.designation) : null;
    if (nom !== null && nom > h.diameter && d < nom / 2) {
      const wn = Math.sqrt((nom / 2) ** 2 - d * d);
      const td = h.depthType === "through" ? t : h.thread!.depth !== null ? Math.min(h.thread!.depth, t) : null;
      if (td !== null) thin.push([c - wn, t, c - wn, t - td], [c + wn, t, c + wn, t - td]);
    }
    if (d < 1e-6) axes.push(c);
  }
  for (const s of v.slots) {
    if (s.depthType === "blind" && s.depth === null) continue;
    const z0 = s.depthType === "blind" ? t - Math.min(s.depth as number, t) : -1;
    for (const [a, b] of chords(slotOutline(s, 16), axis, w0)) cuts.push(rect(a, z0, b, t + 1));
  }
  for (const g of v.grooves) {
    if (g.depth === null) continue;
    const lo = vert ? g.rect.x0 : g.rect.y0, hi = vert ? g.rect.x1 : g.rect.y1;
    if (w0 <= lo || w0 >= hi) continue;
    const a = vert ? g.rect.y0 : g.rect.x0, b = vert ? g.rect.y1 : g.rect.x1;
    cuts.push(rect(a, t - Math.min(g.depth, t), b, t + 1));
  }
  if (cuts.length) mat = polygonClipping.difference(mat, ...cuts);
  // Blick in Gegenrichtung: Schnittbild gespiegelt
  if (v.line.flip) {
    const m = (u: number) => uMin + uMax - u;
    mat = mat.map((pg) => pg.map((ring) => ring.map(([u, z]) => [m(u), z] as [number, number])));
    for (const l of thin) { l[0] = m(l[0]); l[2] = m(l[2]); }
    for (let i = 0; i < axes.length; i++) axes[i] = m(axes[i]);
  }
  return { material: mat, thin, axes, uMin, uMax, hit: true };
}
