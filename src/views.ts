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
import { signedArea } from "./geometry";
import { threadNominal } from "./measure";
import type { Hole, Slot } from "./model";
import { slotOutline } from "./slot";
import type { Primitive } from "./sheet";
import type { Point } from "./viewport";

const EPS = 1e-6;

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
    const front = Math.min(nearestDepth(contour, axis, u - 1e-4), nearestDepth(contour, axis, u + 1e-4));
    const visible = q[other] <= front + 1e-3;
    const key = u.toFixed(5);
    const g = groups.get(key);
    if (g) g.visible ||= visible;
    else groups.set(key, { u, visible });
  }
  for (const g of groups.values()) line(g.u, 0, g.u, t, g.visible ? "thick" : "hidden");

  // Bohrungen: immer verdeckt (liegen im Inneren der Platte)
  for (const h of v.holes) {
    const u0 = h.center[axis];
    const r = h.diameter / 2;
    const depth = h.depthType === "through" ? t : h.depth !== null ? Math.min(h.depth, t) : null;
    const cb = h.counterbore && h.counterbore.diameter !== null && h.counterbore.depth !== null ? { R: h.counterbore.diameter / 2, d: Math.min(h.counterbore.depth, t) } : null;
    // Kegelsenkung: Kegel von Ø Senkung an der Oberfläche bis Ø Bohrung (Tiefe aus Winkel berechnet)
    const cs = h.countersink && h.countersink.diameter !== null && h.countersink.angle !== null && h.countersink.diameter > h.diameter
      ? { R: h.countersink.diameter / 2, k: Math.min((h.countersink.diameter - h.diameter) / 2 / Math.tan(((h.countersink.angle / 2) * Math.PI) / 180), t) } : null;
    const holeTop = cb ? t - cb.d : cs ? t - cs.k : t;
    if (cs) {
      line(u0 - cs.R, t, u0 - r, t - cs.k, "hidden");
      line(u0 + cs.R, t, u0 + r, t - cs.k, "hidden");
    }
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

  // Nuten: äußere Begrenzung in Blickrichtung verdeckt, Boden bei nicht durchgehender Nut
  for (const s of v.slots ?? []) {
    const r = s.width / 2;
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
    if (g.full && (axis === "x" ? g.rect.y0 : g.rect.x0) <= wLo + EPS && (axis === "x" ? g.rect.y1 : g.rect.x1) >= wHi - EPS) continue; // schon im Umriss
    const d = Math.min(g.depth, t);
    const a = Math.max(axis === "x" ? g.rect.x0 : g.rect.y0, uMin), b = Math.min(axis === "x" ? g.rect.x1 : g.rect.y1, uMax);
    if (b - a < EPS) continue;
    const wMin = axis === "x" ? g.rect.y0 : g.rect.x0;
    const visible = wMin <= nearestDepth(contour, axis, (a + b) / 2) + 1e-3;
    const kind = visible ? "thick" : "hidden";
    line(a, t, a, t - d, kind);
    line(b, t, b, t - d, kind);
    line(a, t - d, b, t - d, kind);
  }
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

export function isoView(contourIn: Point[], holes: Hole[], t: number, box: IsoBox, smoothIn: boolean[] = [], slots: Slot[] = [], grooves: Point[][] = []): Primitive[] {
  const prim: Primitive[] = [];
  const ccw = signedArea(contourIn) >= 0;
  const contour = ccw ? contourIn : [...contourIn].reverse(); // gegen den Uhrzeigersinn
  const smoothArr = ccw ? smoothIn : [...smoothIn].reverse();
  const smooth = (k: number) => smoothArr[k] === true;
  const all = contour.flatMap((q) => [iso(q.x, q.y, 0), iso(q.x, q.y, t)]);
  const minX = Math.min(...all.map((p) => p.sx)), maxX = Math.max(...all.map((p) => p.sx));
  const minY = Math.min(...all.map((p) => p.sy)), maxY = Math.max(...all.map((p) => p.sy));
  const k = 0.9 * Math.min(box.w / Math.max(maxX - minX, EPS), box.h / Math.max(maxY - minY, EPS));
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P = (x: number, y: number, z: number): Point => {
    const s = iso(x, y, z);
    return { x: box.x + box.w / 2 + (s.sx - mx) * k, y: box.y + box.h / 2 - (s.sy - my) * k };
  };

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
      pts: [...pts.map((q) => P(q.x, q.y, 0)), ...[...pts].reverse().map((q) => P(q.x, q.y, t))],
      fill: dx >= -dy ? ISO_COLORS.front : ISO_COLORS.side,
    });
  }
  faces.sort((f1, f2) => f2.depth - f1.depth);
  for (const f of faces) prim.push({ t: "polygon", pts: f.pts, kind: "thin", fill: f.fill });

  // Oberseite mit Bohrungen
  prim.push({ t: "polygon", pts: contour.map((q) => P(q.x, q.y, t)), kind: "thin", fill: ISO_COLORS.top });
  const ellipse = (c: Point, r: number) =>
    Array.from({ length: 36 }, (_, i) => {
      const a = (i / 36) * Math.PI * 2;
      return P(c.x + r * Math.cos(a), c.y + r * Math.sin(a), t);
    });
  for (const g of grooves) prim.push({ t: "polygon", pts: g.map((q) => P(q.x, q.y, t)), kind: "thin", fill: ISO_COLORS.counterbore });
  for (const s of slots) prim.push({ t: "polygon", pts: slotOutline(s).map((q) => P(q.x, q.y, t)), kind: "thin", fill: ISO_COLORS.hole });
  for (const h of holes) {
    if (h.counterbore?.diameter) prim.push({ t: "polygon", pts: ellipse(h.center, h.counterbore.diameter / 2), kind: "thin", fill: ISO_COLORS.counterbore });
    if (h.countersink?.diameter) prim.push({ t: "polygon", pts: ellipse(h.center, h.countersink.diameter / 2), kind: "thin", fill: ISO_COLORS.counterbore });
    prim.push({ t: "polygon", pts: ellipse(h.center, h.diameter / 2), kind: "thin", fill: ISO_COLORS.hole });
  }
  return prim;
}
