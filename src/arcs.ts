/**
 * Bögen in Konturen: Umrechnung zwischen „bulge“ (tan(Öffnungswinkel/4)) und Mitte/Radius/Winkel,
 * Auflösen in Punkte, genaue Grenzen sowie Kreis und Ellipse als Kontur.
 * Reine Rechnung ohne Oberfläche, alle Längen in mm.
 */
import { dist, roundTo } from "./geometry";
import { makeContour, type Contour, type EllipseSpec, type Origin } from "./model";
import type { Point } from "./viewport";

const TAU = Math.PI * 2;
const EPS = 1e-9;

/** Kreisbogen: Startwinkel a0 und Öffnungswinkel sweep (> 0 = gegen den Uhrzeigersinn), beide in rad. */
export interface ArcGeo { c: Point; r: number; a0: number; sweep: number }

export const bulgeAt = (c: Contour, i: number): number => c.bulges?.[i] ?? 0;
export const isArcEdge = (c: Contour, i: number): boolean => Math.abs(bulgeAt(c, i)) > EPS;
export const hasArcs = (c: Contour): boolean => !!c.bulges?.some((b) => Math.abs(b) > EPS);

/** Bogen von a nach b; null = gerade (oder Punkte fallen zusammen). */
export function arcOf(a: Point, b: Point, bulge: number): ArcGeo | null {
  const ch = dist(a, b);
  if (Math.abs(bulge) < EPS || ch < EPS) return null;
  const sweep = 4 * Math.atan(bulge);
  // Abstand Sehnenmitte → Kreismitte, links der Laufrichtung positiv
  const off = (ch * (1 - bulge * bulge)) / (4 * bulge);
  const n = { x: -(b.y - a.y) / ch, y: (b.x - a.x) / ch };
  const c = { x: (a.x + b.x) / 2 + n.x * off, y: (a.y + b.y) / 2 + n.y * off };
  return { c, r: (ch * (1 + bulge * bulge)) / (4 * Math.abs(bulge)), a0: Math.atan2(a.y - c.y, a.x - c.x), sweep };
}

export function edgeArc(c: Contour, i: number): ArcGeo | null {
  return arcOf(c.points[i], c.points[(i + 1) % c.points.length], bulgeAt(c, i));
}

export function arcPoint(g: ArcGeo, t: number): Point {
  const a = g.a0 + g.sweep * t;
  return { x: g.c.x + g.r * Math.cos(a), y: g.c.y + g.r * Math.sin(a) };
}

export const arcLength = (g: ArcGeo): number => g.r * Math.abs(g.sweep);

/** Bulge des Bogens von a über m nach b (0 = Punkte liegen auf einer Geraden). */
export function bulgeThrough(a: Point, m: Point, b: Point): number {
  const cross = (b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x);
  const ch = dist(a, b);
  if (ch < EPS || Math.abs(cross) < 1e-9 * ch) return 0;
  // Winkel a–m–b (Umfangswinkel) → Öffnungswinkel = 2·(π − Umfangswinkel)
  const u = { x: a.x - m.x, y: a.y - m.y }, v = { x: b.x - m.x, y: b.y - m.y };
  const ins = Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y));
  return Math.tan((Math.PI - ins) / 2) * (cross > 0 ? -1 : 1);
}

/** Bulge mit Radius r zwischen a und b; behält Seite und „großer/kleiner Bogen“ des bisherigen bei. null = Radius zu klein. */
export function bulgeForRadius(a: Point, b: Point, r: number, old: number): number | null {
  const h = dist(a, b) / 2;
  if (!(r > 0) || r < h - 1e-7) return null;
  const small = Math.asin(Math.min(1, h / r)) * 2;
  const sweep = Math.abs(old) > 1 + 1e-9 ? TAU - small : small;
  return Math.tan(sweep / 4) * (old < 0 ? -1 : 1);
}

/** Laufrichtung (Einheitsvektor) einer Kante am Anfang bzw. Ende. */
export function edgeDir(a: Point, b: Point, bulge: number, atEnd: boolean): Point {
  const g = arcOf(a, b, bulge);
  if (!g) { const l = dist(a, b) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; }
  const w = g.a0 + (atEnd ? g.sweep : 0), s = Math.sign(g.sweep);
  return { x: -Math.sin(w) * s, y: Math.cos(w) * s };
}

/** Bulge des Bogens, der in a mit Richtung `dir` beginnt und in b endet (tangentiale Fortsetzung). */
export function tangentBulge(a: Point, dir: Point, b: Point): number {
  const ch = { x: b.x - a.x, y: b.y - a.y };
  const ang = Math.atan2(dir.x * ch.y - dir.y * ch.x, dir.x * ch.x + dir.y * ch.y); // halber Öffnungswinkel
  return Math.abs(Math.abs(ang) - Math.PI) < 1e-6 ? 0 : Math.tan(ang / 2);
}

/** Zwischenpunkte eines Bogens (ohne Anfang und Ende); Viertelpunkte sind immer dabei, damit die Ausdehnung stimmt. */
export function arcInner(g: ArcGeo, stepDeg = 3): Point[] {
  const n = Math.max(2, Math.ceil(Math.abs(g.sweep) / ((stepDeg * Math.PI) / 180)));
  const ts = Array.from({ length: n - 1 }, (_, k) => (k + 1) / n);
  for (const q of quadrantParams(g)) if (!ts.some((t) => Math.abs(t - q) < 1e-6)) ts.push(q);
  return ts.sort((a, b) => a - b).map((t) => arcPoint(g, t));
}

/** Lage (0…1) der Punkte ganz rechts/oben/links/unten auf dem Bogen, soweit sie im Inneren liegen. */
function quadrantParams(g: ArcGeo): number[] {
  const out: number[] = [];
  for (let q = 0; q < 4; q++) {
    let d = ((q * Math.PI) / 2 - g.a0) * Math.sign(g.sweep);
    d = ((d % TAU) + TAU) % TAU;
    const t = d / Math.abs(g.sweep);
    if (t > 1e-6 && t < 1 - 1e-6) out.push(t);
  }
  return out;
}

/** Punkte der Kontur mit aufgelösten Bögen (Fasen/Radien an Ecken bleiben unberücksichtigt). */
export function flatPoints(c: Contour, stepDeg = 3): Point[] {
  if (!hasArcs(c)) return c.points;
  const out: Point[] = [];
  c.points.forEach((p, i) => {
    out.push(p);
    if (i === c.points.length - 1 && !c.closed) return;
    const g = edgeArc(c, i);
    if (g) out.push(...arcInner(g, stepDeg));
  });
  return out;
}

/** Genaue Ausdehnung der Kontur einschließlich der Bögen. */
export function exactBounds(c: Contour): { minX: number; minY: number; maxX: number; maxY: number } {
  const pts = [...c.points];
  if (hasArcs(c)) c.points.forEach((_, i) => { const g = isArcEdge(c, i) ? edgeArc(c, i) : null; if (g) pts.push(...quadrantParams(g).map((t) => arcPoint(g, t))); });
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { minX: roundTo(Math.min(...xs)), minY: roundTo(Math.min(...ys)), maxX: roundTo(Math.max(...xs)), maxY: roundTo(Math.max(...ys)) };
}

/** Ist die Kontur ein voller Kreis? */
export function circleOf(c: Contour): { c: Point; r: number } | null {
  if (!c.closed || !c.bulges || c.ellipse || c.points.length < 2) return null;
  const first = edgeArc(c, 0);
  if (!first) return null;
  let sum = 0;
  for (let i = 0; i < c.points.length; i++) {
    const g = edgeArc(c, i);
    if (!g || Math.abs(g.r - first.r) > 1e-4 || dist(g.c, first.c) > 1e-4) return null;
    sum += g.sweep;
  }
  if (Math.abs(Math.abs(sum) - TAU) > 1e-4) return null;
  // gleichmäßig gerundete Werte statt Rechenrauschen
  return { c: { x: roundTo(first.c.x, 5), y: roundTo(first.c.y, 5) }, r: roundTo(first.r, 5) };
}

const QUARTER = Math.tan(Math.PI / 8);
const rp = (p: Point): Point => ({ x: roundTo(p.x), y: roundTo(p.y) });

/** Punkte und Bögen eines Kreises (vier Viertelbögen, Punkte rechts/oben/links/unten). */
export function circleGeometry(m: Point, r: number): Pick<Contour, "points" | "bulges"> {
  return { points: [rp({ x: m.x + r, y: m.y }), rp({ x: m.x, y: m.y + r }), rp({ x: m.x - r, y: m.y }), rp({ x: m.x, y: m.y - r })], bulges: [QUARTER, QUARTER, QUARTER, QUARTER] };
}

export function makeCircle(m: Point, r: number, origin: Origin = "user"): Contour {
  const g = circleGeometry(m, r);
  return { ...makeContour(g.points, true, origin), bulges: g.bulges };
}

/** Bogenabschnitte je Ellipse (Vielfaches von 4, damit die Achspunkte genau getroffen werden). */
const ELLIPSE_ARCS = 32;

/** Ellipse als geschlossener Zug aus Bögen (Abweichung unter einem Tausendstel der Achslänge). */
export function ellipseGeometry(e: EllipseSpec): Pick<Contour, "points" | "bulges" | "ellipse"> {
  const w = (e.rot * Math.PI) / 180, cs = Math.cos(w), sn = Math.sin(w);
  const at = (t: number): Point => {
    const x = (e.w / 2) * Math.cos(t), y = (e.h / 2) * Math.sin(t);
    return { x: e.center.x + x * cs - y * sn, y: e.center.y + x * sn + y * cs };
  };
  const n = ELLIPSE_ARCS;
  const points = Array.from({ length: n }, (_, i) => rp(at((TAU * i) / n)));
  const bulges = points.map((p, i) => bulgeThrough(p, at((TAU * (i + 0.5)) / n), points[(i + 1) % n]));
  return { points, bulges, ellipse: { center: rp(e.center), w: roundTo(e.w), h: roundTo(e.h), rot: roundTo(e.rot) } };
}

export function makeEllipse(e: EllipseSpec, origin: Origin = "user"): Contour {
  const g = ellipseGeometry(e);
  return { ...makeContour(g.points, true, origin), bulges: g.bulges, ellipse: g.ellipse };
}

export type ContourKind = "circle" | "ellipse" | "line" | "arc" | "polyline" | "contour";
export function contourKind(c: Contour): ContourKind {
  if (c.ellipse) return "ellipse";
  if (circleOf(c)) return "circle";
  if (c.closed) return "contour";
  if (c.points.length === 2) return isArcEdge(c, 0) ? "arc" : "line";
  return "polyline";
}
export const CONTOUR_KIND_LABEL: Record<ContourKind, string> = { circle: "Kreis", ellipse: "Ellipse", line: "Linie", arc: "Bogen", polyline: "Polylinie", contour: "Kontur" };

/** Zusammenhängende Bogenkanten mit gleicher Mitte und gleichem Radius (für Beschriftungen: ein Radius je Bogen). */
export function arcRuns(c: Contour): { edges: number[]; geo: ArcGeo; mid: Point }[] {
  const n = c.closed ? c.points.length : c.points.length - 1;
  const runs: { edges: number[]; geo: ArcGeo }[] = [];
  for (let i = 0; i < n; i++) {
    const g = isArcEdge(c, i) ? edgeArc(c, i) : null;
    if (!g) continue;
    const last = runs[runs.length - 1];
    if (last && last.edges[last.edges.length - 1] === i - 1 && sameCircle(last.geo, g)) { last.edges.push(i); last.geo = { ...last.geo, sweep: last.geo.sweep + g.sweep }; }
    else runs.push({ edges: [i], geo: g });
  }
  // Bogen läuft über den Anfangspunkt hinweg
  if (c.closed && runs.length > 1) {
    const a = runs[0], z = runs[runs.length - 1];
    if (a.edges[0] === 0 && z.edges[z.edges.length - 1] === n - 1 && sameCircle(a.geo, z.geo)) { runs.pop(); a.edges.unshift(...z.edges); a.geo = { ...z.geo, sweep: z.geo.sweep + a.geo.sweep }; }
  }
  return runs.map((r) => ({ ...r, mid: arcPoint(r.geo, 0.5) }));
}
const sameCircle = (a: ArcGeo, b: ArcGeo) => Math.abs(a.r - b.r) < 1e-4 && dist(a.c, b.c) < 1e-4 && Math.sign(a.sweep) === Math.sign(b.sweep);

/** Ausgewähltes Element als Kreis neu setzen (Mitte/Radius), Kennungen bleiben. */
export function setCircle(c: Contour, m: Point, r: number): void {
  Object.assign(c, circleGeometry(m, r));
  if (c.edgeStatus.length !== 4) c.edgeStatus = c.points.map(() => c.edgeStatus[0] ?? "estimated");
}
export function setEllipse(c: Contour, e: EllipseSpec): void { Object.assign(c, ellipseGeometry(e)); }
