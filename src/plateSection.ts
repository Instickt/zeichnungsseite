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
import { isVertical, viewDir } from "./refline";
import { edgeView, type Cutout } from "./views";
import type { Point } from "./viewport";

const EPS = 1e-9;

export interface PlateSectionInput {
  contour: Point[];
  /** true = Punkt auf einem Bogen (erzeugt keine Kante) */
  smooth?: boolean[];
  holes: Hole[];
  slots: Slot[];
  grooves: { rect: { x0: number; y0: number; x1: number; y1: number }; depth: number | null }[];
  /** Durchbrüche durch die ganze Dicke */
  cutouts?: Cutout[];
  t: number;
  line: RefLine;
}

export interface PlateSection {
  material: MultiPolygon;
  /** schmale Linien (Gewinde-Nenndurchmesser) als [u0, z0, u1, z1] */
  thin: [number, number, number, number][];
  /** Mittellinien von Bohrungen, die mittig geschnitten werden (u-Werte) */
  axes: number[];
  /**
   * Sichtbare Kanten hinter der Schnittebene (in Blickrichtung) als [u0, z0, u1, z1]:
   * Konturkanten, Nuten/Absätze sowie Innenkanten geschnittener Bohrungen
   * (Senkungsboden, Übergang zur Bohrspitze). Die Schnittfläche verdeckt, was hinter ihr liegt.
   */
  visible: [number, number, number, number][];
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
  if (!base.length) return { material: [], thin: [], axes: [], visible: [], uMin, uMax, hit: false };
  let mat: MultiPolygon = base.map(([a, b]) => rect(a, 0, b, t));
  const cuts: Polygon[] = [];
  const thin: PlateSection["thin"] = [];
  const axes: number[] = [];
  const along = (q: Point) => (vert ? q.y : q.x), across = (q: Point) => (vert ? q.x : q.y);
  // hinter der Schnittebene liegt die Seite in Blickrichtung
  const vd = viewDir(v.line);
  const sgn = vert ? vd.x : vd.y;
  const visible: PlateSection["visible"] = [];
  for (const h of v.holes) {
    const off = across(h.center) - w0, d = Math.abs(off), r = h.diameter / 2;
    const c = along(h.center);
    const axisBehind = off * sgn >= -1e-9;
    if (h.depthType === "blind" && h.depth === null) continue; // Tiefe fehlt: nichts annehmen
    const cb = h.counterbore;
    const hasCb = !!(cb?.diameter && cb.depth && cb.diameter > h.diameter);
    const z0 = h.depthType === "blind" ? t - Math.min(h.depth as number, t) : -1;
    // Senkungsboden: Kreisring, von der Seite gesehen eine Linie über die ganze sichtbare Breite
    if (hasCb && (d < cb!.diameter! / 2 || axisBehind)) {
      const R = cb!.diameter! / 2, zc = t - Math.min(cb!.depth!, t);
      if (d < R) cuts.push(rect(c - Math.sqrt(R * R - d * d), zc, c + Math.sqrt(R * R - d * d), t + 1));
      const wv = axisBehind ? R : Math.sqrt(R * R - d * d);
      if (d < R) visible.push([c - wv, zc, c + wv, zc]);
    }
    if (d >= r) continue;
    const w = Math.sqrt(r * r - d * d);
    cuts.push(rect(c - w, z0, c + w, t + 1));
    if (h.depthType === "blind" && z0 > 0) {
      // Bohrspitze 118° (Kegel); Schnitt durch den Kegel im Abstand d von der Achse
      const tip = r / Math.tan((59 * Math.PI) / 180);
      const zt = z0 - tip;
      const n = 24, left: [number, number][] = [], right: [number, number][] = [];
      for (let k = 0; k <= n; k++) {
        const z = z0 - (tip * k) / n;
        const rho = (r * (z - zt)) / tip;
        if (rho <= d) break;
        const hw = Math.sqrt(rho * rho - d * d);
        left.push([c - hw, z]); right.push([c + hw, z]);
      }
      // Spitze des Schnittbilds (Kegel bzw. Hyperbel) genau dort, wo der Kegelradius = d ist
      if (left.length) left.push([c, zt + (d * tip) / r]);
      if (left.length > 1) {
        const ring = [...left, ...right.reverse()];
        ring.push(ring[0]);
        cuts.push([ring.map(([u, z]) => [u, z + 1e-9] as [number, number])]);
      }
      // sichtbarer Übergang Zylinder/Kegel und – bei Achse hinter der Ebene – die Kegelumrisse
      const wv = axisBehind ? r : w;
      visible.push([c - wv, z0, c + wv, z0]);
      if (axisBehind) visible.push([c - r, z0, c, zt], [c, zt, c + r, z0]);
    }
    const nom = h.thread ? threadNominal(h.thread.designation) : null;
    if (nom !== null && nom > h.diameter && d < nom / 2) {
      const wn = Math.sqrt((nom / 2) ** 2 - d * d);
      const zTop = hasCb ? t - Math.min(cb!.depth!, t) : t;
      const td = h.depthType === "through" ? t : h.thread!.depth !== null ? Math.min(h.thread!.depth, t) : null;
      if (td !== null) thin.push([c - wn, zTop, c - wn, t - td], [c + wn, zTop, c + wn, t - td]);
    }
    if (d < 1e-6) axes.push(c);
  }
  for (const s of v.slots) {
    if (s.depthType === "blind" && s.depth === null) continue;
    const z0 = s.depthType === "blind" ? t - Math.min(s.depth as number, t) : -1;
    for (const [a, b] of chords(slotOutline(s, 16), axis, w0)) cuts.push(rect(a, z0, b, t + 1));
  }
  for (const c of v.cutouts ?? []) {
    const open = chords(c.pts, axis, w0);
    for (const [a, b] of open) cuts.push(rect(a, -1, b, t + 1));
    // Ecken der Öffnung hinter der Schnittebene sind durch sie hindurch zu sehen
    c.pts.forEach((q, i) => {
      const u = along(q);
      if (!c.smooth[i] && (across(q) - w0) * sgn > 1e-6 && open.some(([a, b]) => u > a + 1e-6 && u < b - 1e-6)) visible.push([u, 0, u, t]);
    });
  }
  for (const g of v.grooves) {
    if (g.depth === null) continue;
    const lo = vert ? g.rect.x0 : g.rect.y0, hi = vert ? g.rect.x1 : g.rect.y1;
    if (w0 <= lo || w0 >= hi) continue;
    const a = vert ? g.rect.y0 : g.rect.x0, b = vert ? g.rect.y1 : g.rect.x1;
    cuts.push(rect(a, t - Math.min(g.depth, t), b, t + 1));
  }
  if (cuts.length) mat = polygonClipping.difference(mat, ...cuts);
  visible.push(...backView(v, axis, w0, sgn));
  // Blick in Gegenrichtung: Schnittbild gespiegelt
  if (v.line.flip) {
    const m = (u: number) => uMin + uMax - u;
    mat = mat.map((pg) => pg.map((ring) => ring.map(([u, z]) => [m(u), z] as [number, number])));
    for (const l of thin) { l[0] = m(l[0]); l[2] = m(l[2]); }
    for (const l of visible) { l[0] = m(l[0]); l[2] = m(l[2]); }
    for (let i = 0; i < axes.length; i++) axes[i] = m(axes[i]);
  }
  return { material: mat, thin, axes, visible, uMin, uMax, hit: true };
}

/**
 * Ansicht des Teils hinter der Schnittebene: Kontur auf diese Seite beschneiden und wie eine
 * Vorder-/Seitenansicht zeichnen; nur sichtbare Kanten. Blickt man in Gegenrichtung, wird die
 * Querachse gespiegelt, damit der Betrachter wie bei `edgeView` auf der negativen Seite steht.
 */
function backView(v: PlateSectionInput, axis: "x" | "y", w0: number, sgn: number): [number, number, number, number][] {
  const other = axis === "x" ? "y" : "x";
  const BIG = 1e7;
  const half: Polygon = [[
    [-BIG, -BIG], [BIG, -BIG], [BIG, BIG], [-BIG, BIG], [-BIG, -BIG],
  ].map(([a, b]) => {
    // Halbebene other*sgn >= w0*sgn
    const lo = sgn > 0 ? w0 : -BIG, hi = sgn > 0 ? BIG : w0;
    const o = b < 0 ? lo : hi;
    return (axis === "x" ? [a, o] : [o, a]) as [number, number];
  })];
  const ring: [number, number][] = v.contour.map((q) => [q.x, q.y]);
  ring.push(ring[0]);
  let parts: MultiPolygon;
  try { parts = polygonClipping.intersection([ring], half); } catch { return []; }
  const tf = (q: Point): Point => (sgn > 0 ? q : (other === "y" ? { x: q.x, y: -q.y } : { x: -q.x, y: q.y }));
  const smoothAt = (q: Point) => {
    const k = v.contour.findIndex((o) => Math.abs(o.x - q.x) < 1e-7 && Math.abs(o.y - q.y) < 1e-7);
    return k < 0 ? true : !!v.smooth?.[k];
  };
  const grooves = v.grooves.flatMap((g) => {
    const lo = other === "y" ? g.rect.y0 : g.rect.x0, hi = other === "y" ? g.rect.y1 : g.rect.x1;
    const a = sgn > 0 ? Math.max(lo, w0) : lo, b = sgn > 0 ? hi : Math.min(hi, w0);
    if (b - a < 1e-9) return [];
    const r = other === "y" ? { ...g.rect, y0: a, y1: b } : { ...g.rect, x0: a, x1: b };
    // spiegeln
    const m = sgn > 0 ? r : other === "y" ? { x0: r.x0, x1: r.x1, y0: -r.y1, y1: -r.y0 } : { x0: -r.x1, x1: -r.x0, y0: r.y0, y1: r.y1 };
    return [{ rect: m, depth: g.depth, full: (g as { full?: boolean }).full }];
  });
  const out: [number, number, number, number][] = [];
  for (const pg of parts) {
    const pts = pg[0].slice(0, -1).map(([x, y]) => ({ x, y }));
    if (pts.length < 3) continue;
    const prims = edgeView({ contour: pts.map(tf), smooth: pts.map(smoothAt), holes: [], slots: [], grooves, t: v.t, axis, map: (u, z) => ({ x: u, y: z }) });
    for (const p of prims) {
      if (p.t === "line" && p.kind === "thick") out.push([p.a.x, p.a.y, p.b.x, p.b.y]);
      else if (p.t === "polygon" && p.kind === "thick") p.pts.forEach((a, i) => { const b = p.pts[(i + 1) % p.pts.length]; out.push([a.x, a.y, b.x, b.y]); });
    }
  }
  return out;
}
