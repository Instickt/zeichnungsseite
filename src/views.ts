/**
 * Weitere Ansichten auf dem Zeichnungsblatt.
 *
 * Die bearbeitete Ansicht ist die Draufsicht (Blick auf die Plattenfläche,
 * Welt-x nach rechts, Welt-y nach oben). Die Platte hat die Dicke t in z-Richtung,
 * die Oberseite liegt bei z = t. Bohrungen und Senkungen beginnen an der Oberseite.
 *
 * - `edgeView`: Vorder- bzw. Seitenansicht als Rechteck mit sichtbaren und
 *   verdeckten Kanten (nur aus vorhandenen Angaben, nichts wird ergänzt).
 * - `isoView`: kleine isometrische 3D-Ansicht, nur zur Veranschaulichung.
 */
import polygonClipping, { type Polygon } from "polygon-clipping";
import { signedArea } from "./geometry";
import { threadNominal } from "./measure";
import type { Hole, Slot } from "./model";
import { slotOutline } from "./slot";
import type { Primitive } from "./sheet";
import type { Point } from "./viewport";

const EPS = 1e-6;

/** Umrisslinie eines Durchbruchs; smooth = Punkt auf einem Bogen (keine Kante) */
export interface Cutout { pts: Point[]; smooth: boolean[] }

export interface EdgeViewInput {
  /** Außenkontur in Weltkoordinaten (Umrisslinie inkl. Fasen und Radien) */
  contour: Point[];
  /** true = Punkt auf einem Bogen/tangentialen Übergang, erzeugt keine Kante */
  smooth?: boolean[];
  holes: Hole[];
  slots?: Slot[];
  /** Nicht durchgehende offene Nuten (Rechteck in Weltkoordinaten, Tiefe) */
  /** full = Absatz über die ganze Kante (ändert in Querrichtung den Umriss) */
  grooves?: { rect: { x0: number; y0: number; x1: number; y1: number }; depth: number | null; full?: boolean }[];
  /** Durchbrüche (Ausschnitte) durch die ganze Dicke */
  cutouts?: Cutout[];
  /** Plattendicke (mm) */
  t: number;
  /**
   * Achse, die in der Ansicht waagrecht bzw. senkrecht abgebildet wird.
   * Der Betrachter blickt entlang der jeweils anderen Achse aus negativer Richtung
   * („x“: Blick von vorne, also aus −y; „y“: Blick von links, also aus −x).
   */
  axis: "x" | "y";
  /** Abbildung (Lage entlang der Achse, Höhe z) -> Blattpunkt */
  map: (u: number, z: number) => Point;
}

/** Kleinster Tiefenwert w der Kontur auf der Linie u = konstant (Infinity, wenn keine). */
export function nearestDepth(contour: Point[], axis: "x" | "y", u: number): number {
  const other = axis === "x" ? "y" : "x";
  let best = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i], b = contour[(i + 1) % contour.length];
    const au = a[axis], bu = b[axis];
    if (Math.abs(bu - au) < EPS) continue;
    if ((u - au) * (u - bu) > 0) continue;
    const w = a[other] + ((u - au) / (bu - au)) * (b[other] - a[other]);
    best = Math.min(best, w);
  }
  return best;
}

export function edgeView(v: EdgeViewInput): Primitive[] {
  const prim: Primitive[] = [];
  const { contour, t, axis, map } = v;
  const other = axis === "x" ? "y" : "x";
  const us = contour.map((q) => q[axis]);
  const uMin = Math.min(...us), uMax = Math.max(...us);
  const line = (u0: number, z0: number, u1: number, z1: number, kind: "thick" | "hidden" | "center") =>
    prim.push({ t: "line", a: map(u0, z0), b: map(u1, z1), kind });

  // Umriss: Unter- und Oberseite sowie die beiden äußeren Kanten.
  // Absätze, die in Blickrichtung über das ganze Teil gehen, senken die Oberkante ab.
  const ws = contour.map((q) => q[other]);
  const wLo = Math.min(...ws), wHi = Math.max(...ws);
  const cuts = (v.grooves ?? []).filter((g) => g.full && g.depth !== null && (axis === "x" ? g.rect.y0 : g.rect.x0) <= wLo + EPS && (axis === "x" ? g.rect.y1 : g.rect.x1) >= wHi - EPS)
    .map((g) => ({ a: Math.max(axis === "x" ? g.rect.x0 : g.rect.y0, uMin), b: Math.min(axis === "x" ? g.rect.x1 : g.rect.y1, uMax), d: Math.min(g.depth as number, t) }));
  if (!cuts.length) prim.push({ t: "polygon", pts: [map(uMin, 0), map(uMax, 0), map(uMax, t), map(uMin, t)], kind: "thick" });
  else {
    const brk = [...new Set([uMin, uMax, ...cuts.flatMap((c) => [c.a, c.b])].map((u) => +u.toFixed(6)))].filter((u) => u >= uMin - EPS && u <= uMax + EPS).sort((p, q) => p - q);
    const topZ = (u: number) => t - Math.max(0, ...cuts.filter((c) => u > c.a + EPS && u < c.b - EPS).map((c) => c.d));
    const top: Point[] = [];
    for (let k = brk.length - 1; k > 0; k--) {
      const z = topZ((brk[k] + brk[k - 1]) / 2);
      top.push(map(brk[k], z), map(brk[k - 1], z));
    }
    prim.push({ t: "polygon", pts: [map(uMin, 0), map(uMax, 0), ...top], kind: "thick" });
  }

  // Kanten an inneren Eckpunkten der Kontur (z. B. Absätze, Schrägen)
  const groups = new Map<string, { u: number; visible: boolean }>();
  for (const [k, q] of contour.entries()) {
    if (v.smooth?.[k]) continue;
    const u = q[axis];
    if (u - uMin < EPS || uMax - u < EPS) continue;
    // sichtbar, wenn der Eckpunkt auf mindestens einer Seite die vorderste Fläche begrenzt (Umrisskante)
    const front = Math.max(nearestDepth(contour, axis, u - 1e-4), nearestDepth(contour, axis, u + 1e-4));
    const visible = q[other] <= front + 1e-3;
    const key = u.toFixed(5);
    const g = groups.get(key);
    if (g) g.visible ||= visible;
    else groups.set(key, { u, visible });
  }
  for (const g of groups.values()) line(g.u, 0, g.u, t, g.visible ? "thick" : "hidden");

  featureLines(v, line, (u) => nearestDepth(contour, axis, u), () => t, (g) => !!(g.full && (axis === "x" ? g.rect.y0 : g.rect.x0) <= wLo + EPS && (axis === "x" ? g.rect.y1 : g.rect.x1) >= wHi - EPS));
  return prim;
}

type LineFn = (u0: number, z0: number, u1: number, z1: number, kind: "thick" | "hidden" | "center") => void;
type Groove = NonNullable<EdgeViewInput["grooves"]>[number];

/** Bohrungen, Nuten und offene Nuten in einer Ansicht; tAt = Oberseite (Dicke) an der Stelle. */
function featureLines(v: EdgeViewInput, line: LineFn, front: (u: number) => number, tAt: (q: Point) => number, inOutline: (g: Groove) => boolean): void {
  const { axis } = v;
  const us = v.contour.map((q) => q[axis]);
  const uMin = Math.min(...us), uMax = Math.max(...us);
  // Bohrungen: immer verdeckt (liegen im Inneren der Platte)
  for (const h of v.holes) {
    const u0 = h.center[axis];
    const r = h.diameter / 2;
    const t = tAt(h.center);
    const depth = h.depthType === "through" ? t : h.depth !== null ? Math.min(h.depth, t) : null;
    const cb = h.counterbore && h.counterbore.diameter !== null && h.counterbore.depth !== null ? { R: h.counterbore.diameter / 2, d: Math.min(h.counterbore.depth, t) } : null;
    const holeTop = cb ? t - cb.d : t;
    if (cb) {
      line(u0 - cb.R, t, u0 - cb.R, t - cb.d, "hidden");
      line(u0 + cb.R, t, u0 + cb.R, t - cb.d, "hidden");
      line(u0 - cb.R, t - cb.d, u0 + cb.R, t - cb.d, "hidden");
    }
    if (depth !== null && t - depth < holeTop) {
      line(u0 - r, holeTop, u0 - r, t - depth, "hidden");
      line(u0 + r, holeTop, u0 + r, t - depth, "hidden");
      if (depth < t - EPS) line(u0 - r, t - depth, u0 + r, t - depth, "hidden");
    }
    // Gewinde: Nenndurchmesser bis zur Gewindetiefe (verdeckt)
    const nom = h.thread ? threadNominal(h.thread.designation) : null;
    if (nom !== null && nom > h.diameter) {
      const td = h.depthType === "through" ? t : h.thread?.depth != null ? Math.min(h.thread.depth, t) : null;
      if (td !== null && t - td < holeTop) {
        line(u0 - nom / 2, holeTop, u0 - nom / 2, t - td, "hidden");
        line(u0 + nom / 2, holeTop, u0 + nom / 2, t - td, "hidden");
      }
    }
    const zEnd = depth !== null ? t - depth : 0;
    line(u0, t + 2, u0, zEnd - 2, "center");
  }

  // Ausschnitte: verdeckte Kanten an den Ecken und an den äußersten Stellen
  for (const c of v.cutouts ?? []) {
    const cu = c.pts.map((q) => q[axis]), lo = Math.min(...cu), hi = Math.max(...cu);
    const t = tAt({ x: c.pts.reduce((s, q) => s + q.x, 0) / c.pts.length, y: c.pts.reduce((s, q) => s + q.y, 0) / c.pts.length });
    const at = new Set([lo, hi, ...cu.filter((_, i) => !c.smooth[i])].map((u) => u.toFixed(5)));
    for (const u of at) line(Number(u), t, Number(u), 0, "hidden");
    if (c.smooth.every((s) => s)) line((lo + hi) / 2, t + 2, (lo + hi) / 2, -2, "center");
  }

  // Nuten: äußere Begrenzung in Blickrichtung verdeckt, Boden bei nicht durchgehender Nut
  for (const s of v.slots ?? []) {
    const r = s.width / 2;
    const t = tAt({ x: (s.start.x + s.end.x) / 2, y: (s.start.y + s.end.y) / 2 });
    const a = Math.min(s.start[axis], s.end[axis]) - r, b = Math.max(s.start[axis], s.end[axis]) + r;
    const depth = s.depthType === "through" ? t : s.depth !== null ? Math.min(s.depth, t) : null;
    if (depth !== null) {
      line(a, t, a, t - depth, "hidden");
      line(b, t, b, t - depth, "hidden");
      if (depth < t - EPS) line(a, t - depth, b, t - depth, "hidden");
    }
    const zEnd = depth !== null ? t - depth : 0;
    const centers = Math.abs(s.start[axis] - s.end[axis]) < EPS ? [s.start[axis]] : [s.start[axis], s.end[axis]];
    for (const u0 of centers) line(u0, t + 2, u0, zEnd - 2, "center");
  }
  // offene Nuten mit Tiefe: sichtbar, wenn die Nut zum Betrachter hin offen ist
  for (const g of v.grooves ?? []) {
    if (g.depth === null) continue;
    if (inOutline(g)) continue; // schon im Umriss
    const t = tAt({ x: (g.rect.x0 + g.rect.x1) / 2, y: (g.rect.y0 + g.rect.y1) / 2 });
    const d = Math.min(g.depth, t);
    const a = Math.max(axis === "x" ? g.rect.x0 : g.rect.y0, uMin), b = Math.min(axis === "x" ? g.rect.x1 : g.rect.y1, uMax);
    if (b - a < EPS) continue;
    const wMin = axis === "x" ? g.rect.y0 : g.rect.x0;
    const visible = wMin <= front((a + b) / 2) + 1e-3;
    const kind = visible ? "thick" : "hidden";
    line(a, t, a, t - d, kind);
    line(b, t, b, t - d, kind);
    line(a, t - d, b, t - d, kind);
  }
}

/** Höhenstufe für Ansichten: Querschnitt (Umrisse mit Bogenmarken) zwischen z0 und z1. */
export interface ViewLayer { pieces: { pts: Point[]; smooth?: boolean[] }[]; z0: number; z1: number }

const ringPoly = (pts: Point[]): Polygon => [[...pts.map((q) => [q.x, q.y] as [number, number]), [pts[0].x, pts[0].y]]];

/**
 * Vorder- bzw. Seitenansicht einer Platte mit verschieden dicken Teilen (Stufen).
 * Je Stufe die senkrechten Kanten, an jeder Stufe die Oberkanten der freien Flächen –
 * verdeckt, wenn ein höheres Teil davor steht. Bohrungen beginnen an der Oberseite ihrer Stelle.
 */
export function steppedView(v: EdgeViewInput, layers: ViewLayer[], tAt: (q: Point) => number): Primitive[] {
  const prim: Primitive[] = [];
  const { axis, map } = v;
  const other = axis === "x" ? "y" : "x";
  const line: LineFn = (u0, z0, u1, z1, kind) => prim.push({ t: "line", a: map(u0, z0), b: map(u1, z1), kind });
  const depthOf = (l: ViewLayer, u: number) => Math.min(...l.pieces.map((pc) => nearestDepth(pc.pts, axis, u)));
  const span = (l: ViewLayer) => { const us = l.pieces.flatMap((pc) => pc.pts.map((q) => q[axis])); return [Math.min(...us), Math.max(...us)]; };

  // Unterseite
  const [b0, b1] = span(layers[0]);
  line(b0, 0, b1, 0, "thick");

  // senkrechte Kanten je Stufe
  for (const l of layers) {
    const groups = new Map<string, { u: number; visible: boolean }>();
    for (const pc of l.pieces) {
      const us = pc.pts.map((q) => q[axis]);
      const lo = Math.min(...us), hi = Math.max(...us);
      pc.pts.forEach((q, k) => {
        const u = q[axis];
        const extreme = u - lo < EPS || hi - u < EPS;
        if (pc.smooth?.[k] && !extreme) return;
        const front = Math.max(depthOf(l, u - 1e-4), depthOf(l, u + 1e-4));
        const visible = q[other] <= front + 1e-3;
        const key = u.toFixed(5);
        const g = groups.get(key);
        if (g) g.visible ||= visible;
        else groups.set(key, { u, visible });
      });
    }
    for (const g of groups.values()) line(g.u, l.z0, g.u, l.z1, g.visible ? "thick" : "hidden");
  }

  // Oberkanten: freie Fläche jeder Stufe = Querschnitt ohne den der nächsthöheren Stufe
  layers.forEach((l, k) => {
    const up = layers[k + 1];
    let free: [number, number][][][];
    try {
      const mine = l.pieces.map((pc) => ringPoly(pc.pts));
      const u = polygonClipping.union(mine[0] as never, ...mine.slice(1) as never[]);
      free = up ? polygonClipping.difference(u as never, ...up.pieces.map((pc) => ringPoly(pc.pts)) as never[]) as never : u as never;
    } catch { return; }
    const edges: { a: number; b: number; wa: number; wb: number }[] = [];
    const brk = new Set<number>();
    for (const pg of free) for (const ring of pg) for (let i = 0; i + 1 < ring.length; i++) {
      const A = { x: ring[i][0], y: ring[i][1] }, B = { x: ring[i + 1][0], y: ring[i + 1][1] };
      if (Math.abs(A[axis] - B[axis]) < EPS) continue;
      const e = A[axis] < B[axis] ? { a: A[axis], b: B[axis], wa: A[other], wb: B[other] } : { a: B[axis], b: A[axis], wa: B[other], wb: A[other] };
      edges.push(e);
      brk.add(+e.a.toFixed(6)); brk.add(+e.b.toFixed(6));
    }
    if (up) for (const pc of up.pieces) for (const q of pc.pts) brk.add(+q[axis].toFixed(6));
    const xs = [...brk].sort((p, q) => p - q);
    let run: { u0: number; u1: number; kind: "thick" | "hidden" } | null = null;
    const flush = () => { if (run) line(run.u0, l.z1, run.u1, l.z1, run.kind); run = null; };
    for (let i = 0; i + 1 < xs.length; i++) {
      const u0 = xs[i], u1 = xs[i + 1], um = (u0 + u1) / 2;
      const cover = edges.filter((e) => e.a <= um && e.b >= um);
      if (!cover.length) { flush(); continue; }
      const blocker = up ? depthOf(up, um) : Infinity;
      const kind = cover.some((e) => e.wa + ((um - e.a) / (e.b - e.a)) * (e.wb - e.wa) <= blocker + 1e-3) ? "thick" : "hidden";
      if (run && run.kind === kind && Math.abs(run.u1 - u0) < EPS) run.u1 = u1;
      else { flush(); run = { u0, u1, kind }; }
    }
    flush();
  });

  featureLines(v, line, (u) => depthOf(layers[0], u), tAt, () => false);
  return prim;
}

/* ------------------------------------------------------------------ */

export interface IsoBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Isometrische Projektion; Betrachter vorne links oben (aus Richtung −x, −y, +z). */
function iso(x: number, y: number, z: number): { sx: number; sy: number } {
  return { sx: (x - y) * Math.cos(Math.PI / 6), sy: (x + y) * 0.5 + z };
}

export const ISO_COLORS = { top: "#e8ecf1", front: "#c5ccd6", side: "#a9b3c1", hole: "#3d4652", counterbore: "#6b7684" };

export function isoView(contourIn: Point[], holes: Hole[], t: number, box: IsoBox, smoothIn: boolean[] = [], slots: Slot[] = [], grooves: Point[][] = [], layers?: ViewLayer[], tAt?: (q: Point) => number, cutouts: Cutout[] = []): Primitive[] {
  const prim: Primitive[] = [];
  const L: ViewLayer[] = layers ?? [{ pieces: [{ pts: contourIn, smooth: smoothIn }], z0: 0, z1: t }];
  const all = L.flatMap((l) => l.pieces.flatMap((pc) => pc.pts.flatMap((q) => [iso(q.x, q.y, l.z0), iso(q.x, q.y, l.z1)])));
  const minX = Math.min(...all.map((p) => p.sx)), maxX = Math.max(...all.map((p) => p.sx));
  const minY = Math.min(...all.map((p) => p.sy)), maxY = Math.max(...all.map((p) => p.sy));
  const k = 0.9 * Math.min(box.w / Math.max(maxX - minX, EPS), box.h / Math.max(maxY - minY, EPS));
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P = (x: number, y: number, z: number): Point => {
    const s = iso(x, y, z);
    return { x: box.x + box.w / 2 + (s.sx - mx) * k, y: box.y + box.h / 2 - (s.sy - my) * k };
  };
  const topOf = tAt ?? (() => t);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  // von unten nach oben: jede Stufe mit Seitenflächen und Oberseite, darauf die Elemente, die dort beginnen
  L.forEach((l, li) => {
    for (const pc of l.pieces) prism(prim, pc.pts, pc.smooth ?? [], l.z0, l.z1, P);
    const here = (q: Point) => (layers ? near(topOf(q), l.z1) : true);
    const z = l.z1;
    const ellipse = (c: Point, r: number) =>
      Array.from({ length: 36 }, (_, i) => {
        const a = (i / 36) * Math.PI * 2;
        return P(c.x + r * Math.cos(a), c.y + r * Math.sin(a), z);
      });
    const mid = (pts: Point[]) => ({ x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length });
    for (const c of cutouts) if (here(mid(c.pts))) opening(prim, c.pts, 0, z, P);
    for (const g of grooves) if (here(mid(g)) || (!layers && li === 0)) prim.push({ t: "polygon", pts: g.map((q) => P(q.x, q.y, z)), kind: "thin", fill: ISO_COLORS.counterbore });
    for (const s of slots) if (here({ x: (s.start.x + s.end.x) / 2, y: (s.start.y + s.end.y) / 2 })) prim.push({ t: "polygon", pts: slotOutline(s).map((q) => P(q.x, q.y, z)), kind: "thin", fill: ISO_COLORS.hole });
    for (const h of holes) {
      if (!here(h.center)) continue;
      if (h.counterbore?.diameter) prim.push({ t: "polygon", pts: ellipse(h.center, h.counterbore.diameter / 2), kind: "thin", fill: ISO_COLORS.counterbore });
      prim.push({ t: "polygon", pts: ellipse(h.center, h.diameter / 2), kind: "thin", fill: ISO_COLORS.hole });
    }
  });
  return prim;
}

/** Durchbruch in der 3D-Ansicht: freie Öffnung mit den sichtbaren Innenwänden. */
function opening(prim: Primitive[], ptsIn: Point[], z0: number, z1: number, P: (x: number, y: number, z: number) => Point): void {
  const pts = signedArea(ptsIn) >= 0 ? ptsIn : [...ptsIn].reverse();
  const top = pts.map((q) => P(q.x, q.y, z1));
  prim.push({ t: "polygon", pts: top, kind: "thin", fill: "#ffffff" });
  const walls: Record<string, Polygon[]> = { front: [], side: [] };
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y;
    if (dy - dx <= EPS) return; // Wand zeigt vom Betrachter weg
    walls[-dx >= dy ? "front" : "side"].push([[P(a.x, a.y, z0), P(b.x, b.y, z0), P(b.x, b.y, z1), P(a.x, a.y, z1), P(a.x, a.y, z0)].map((q) => [q.x, q.y] as [number, number])]);
  });
  for (const [k, list] of Object.entries(walls)) {
    if (!list.length) continue;
    try {
      const u = polygonClipping.union(list[0] as never, ...list.slice(1) as never[]);
      for (const pg of polygonClipping.intersection(u as never, ringPoly(top) as never)) prim.push({ t: "polygon", pts: pg[0].slice(0, -1).map(([x, y]) => ({ x, y })), kind: "thin", fill: k === "front" ? ISO_COLORS.front : ISO_COLORS.side });
    } catch { /* Wand bleibt weg, die Öffnung ist trotzdem richtig */ }
  }
}

/** Ein Prisma (Seitenflächen von hinten nach vorne, dann die Oberseite) in die 3D-Ansicht zeichnen. */
function prism(prim: Primitive[], contourIn: Point[], smoothIn: boolean[], z0: number, t: number, P: (x: number, y: number, z: number) => Point): void {
  const ccw = signedArea(contourIn) >= 0;
  const contour = ccw ? contourIn : [...contourIn].reverse(); // gegen den Uhrzeigersinn
  const smoothArr = ccw ? smoothIn : [...smoothIn].reverse();
  const smooth = (k: number) => smoothArr[k] === true;
  // Sichtbare Seitenflächen (Außennormale zeigt zum Betrachter), von hinten nach vorne.
  // Aufeinanderfolgende Abschnitte eines Bogens werden zu einer Fläche zusammengefasst.
  const n = contour.length;
  const visible = (i: number) => {
    const a = contour[i], b = contour[(i + 1) % n];
    // Außennormale bei Kontur gegen den Uhrzeigersinn: (dy, −dx); Betrachter aus (−1, −1)
    return -(b.y - a.y) + (b.x - a.x) > EPS;
  };
  const faces: { depth: number; pts: Point[]; fill: string }[] = [];
  const used = new Array<boolean>(n).fill(false);
  for (let i0 = 0; i0 < n; i0++) {
    if (used[i0] || !visible(i0)) continue;
    // Anfang der Kette suchen (rückwärts über glatte Übergänge)
    let start = i0;
    for (let guard = 0; guard < n && smooth(start) && visible((start - 1 + n) % n) && !used[(start - 1 + n) % n]; guard++) start = (start - 1 + n) % n;
    const chain: number[] = [];
    let i = start;
    while (!used[i] && visible(i)) {
      used[i] = true;
      chain.push(i);
      const next = (i + 1) % n;
      if (!smooth(next)) break;
      i = next;
    }
    const pts = chain.map((j) => contour[j]);
    pts.push(contour[(chain[chain.length - 1] + 1) % n]);
    const a = pts[0], b = pts[pts.length - 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    faces.push({
      depth: pts.reduce((sum, q) => sum + q.x + q.y, 0) / pts.length,
      pts: [...pts.map((q) => P(q.x, q.y, z0)), ...[...pts].reverse().map((q) => P(q.x, q.y, t))],
      fill: dx >= -dy ? ISO_COLORS.front : ISO_COLORS.side,
    });
  }
  faces.sort((f1, f2) => f2.depth - f1.depth);
  for (const f of faces) prim.push({ t: "polygon", pts: f.pts, kind: "thin", fill: f.fill });

  prim.push({ t: "polygon", pts: contour.map((q) => P(q.x, q.y, t)), kind: "thin", fill: ISO_COLORS.top });
}
