/**
 * Offene Nut vom Rand: Lage, Umriss, Ausschnitt aus der Kontur, Beschriftung.
 */
import polygonClipping, { type Polygon } from "polygon-clipping";
import { exactBounds } from "./arcs";
import { signedArea } from "./geometry";
import type { Outline } from "./corners";
import type { Contour, Notch, NotchSide, PlateStep } from "./model";
import type { Point } from "./viewport";

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Umschreibendes Rechteck der Außenkontur (gedachte scharfe Ecken). */
export function partBox(c: Contour): Rect {
  const b = exactBounds(c);
  return { x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY };
}

/** Rechteck der Nut in Weltkoordinaten. `over` verlängert sie über die offene Kante hinaus. */
export function notchRect(box: Rect, n: Notch, over = 0): Rect {
  switch (n.side) {
    case "bottom": return { x0: box.x0 + n.offset, x1: box.x0 + n.offset + n.width, y0: box.y0 - over, y1: box.y0 + n.length };
    case "top": return { x0: box.x0 + n.offset, x1: box.x0 + n.offset + n.width, y0: box.y1 - n.length, y1: box.y1 + over };
    case "left": return { x0: box.x0 - over, x1: box.x0 + n.length, y0: box.y0 + n.offset, y1: box.y0 + n.offset + n.width };
    case "right": return { x0: box.x1 - n.length, x1: box.x1 + over, y0: box.y0 + n.offset, y1: box.y0 + n.offset + n.width };
  }
}

export const rectPts = (r: Rect): Point[] => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];

/** Die drei Flanken im Teil (ohne die offene Seite), als Linienzüge. */
export function notchInnerEdges(box: Rect, n: Notch): Point[] {
  const r = notchRect(box, n);
  switch (n.side) {
    case "bottom": return [{ x: r.x0, y: r.y0 }, { x: r.x0, y: r.y1 }, { x: r.x1, y: r.y1 }, { x: r.x1, y: r.y0 }];
    case "top": return [{ x: r.x0, y: r.y1 }, { x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }];
    case "left": return [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];
    case "right": return [{ x: r.x1, y: r.y0 }, { x: r.x0, y: r.y0 }, { x: r.x0, y: r.y1 }, { x: r.x1, y: r.y1 }];
  }
}

/** Mitte der inneren Flanke (Ansatzpunkt für die Beschriftung). */
export function notchInnerMid(box: Rect, n: Notch): Point {
  const r = notchRect(box, n);
  switch (n.side) {
    case "bottom": return { x: (r.x0 + r.x1) / 2, y: r.y1 };
    case "top": return { x: (r.x0 + r.x1) / 2, y: r.y0 };
    case "left": return { x: r.x1, y: (r.y0 + r.y1) / 2 };
    case "right": return { x: r.x0, y: (r.y0 + r.y1) / 2 };
  }
}

/**
 * Umrisslinie nach Abzug der durchgehenden offenen Nuten. Glatte Punkte (Bögen)
 * bleiben als glatt markiert. Zerfällt das Teil, wird das größte Stück genommen.
 */
export function cutOutline(o: Outline, box: Rect, notches: Notch[]): Outline {
  const through = notches.filter((n) => n.depthType === "through" && n.width > 0 && n.length > 0);
  if (!through.length) return o;
  const ring = (pts: Point[]): [number, number][] => pts.map((q) => [q.x, q.y] as [number, number]);
  const subject: Polygon = [ring(o.pts)];
  const clips: Polygon[] = through.map((n) => [ring(rectPts(notchRect(box, n, 1)))]);
  let result;
  try {
    result = polygonClipping.difference(subject, ...clips);
  } catch {
    return o;
  }
  if (!result.length) return { pts: [], smooth: [] };
  let best = result[0][0], bestA = 0;
  for (const poly of result) {
    const pts = poly[0].map(([x, y]) => ({ x, y }));
    const a = Math.abs(signedArea(pts));
    if (a > bestA) { bestA = a; best = poly[0]; }
  }
  const pts = best.slice(0, -1).map(([x, y]) => ({ x, y })); // letzter Punkt = erster
  const key = (q: Point) => `${q.x.toFixed(5)},${q.y.toFixed(5)}`;
  const smoothSet = new Set(o.pts.filter((_, k) => o.smooth[k]).map(key));
  const ccwIn = signedArea(o.pts) >= 0;
  const outPts = (signedArea(pts) >= 0) === ccwIn ? pts : pts.reverse();
  return { pts: outPts, smooth: outPts.map((q) => smoothSet.has(key(q))) };
}

export function notchCalloutLines(n: Notch, f: (mm: number) => string, drawn = false): string[] {
  const parts: string[] = [];
  if (n.widthStatus === "confirmed") parts.push(`Breite ${f(n.width)}`);
  else if (drawn) parts.push(`Breite ≈${f(n.width)}`);
  if (n.lengthStatus === "confirmed") parts.push(`Länge ${f(n.length)}`);
  else if (drawn) parts.push(`Länge ≈${f(n.length)}`);
  if (!parts.length) return [];
  const depth = n.depthType === "through" ? "durchgehend" : n.depth !== null ? `tief ${f(n.depth)}` : "";
  return [`offene Nut ${parts.join(" × ")}`, ...(depth ? [depth] : [])];
}

/** Lage der Nut als Abstand vom Bezugspunkt (x bei oben/unten, y bei links/rechts). */
export function notchOffsetVec(n: Notch): Point {
  return n.side === "bottom" || n.side === "top" ? { x: n.offset, y: 0 } : { x: 0, y: n.offset };
}

/** Ausdehnung des Teils entlang bzw. quer zur offenen Kante. */
export function sideSpan(box: Rect, side: NotchSide): { along: number; across: number } {
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  return side === "bottom" || side === "top" ? { along: w, across: h } : { along: h, across: w };
}

/** Absatz als gedachte offene Nut über die ganze Kantenlänge (gleiche Geometrie). */
export function stepAsNotch(box: Rect, s: PlateStep): Notch {
  return {
    id: s.id, kind: "notch", origin: "user", side: s.side, offset: 0, width: sideSpan(box, s.side).along, length: s.width,
    widthStatus: "confirmed", lengthStatus: s.widthStatus, positionStatus: "confirmed", depthType: "blind", depth: s.depth,
  };
}
export function stepRect(box: Rect, s: PlateStep): Rect {
  return notchRect(box, stepAsNotch(box, s));
}
/** Innere Absatzkante (die einzige neue Kante in der Draufsicht). */
export function stepInnerLine(box: Rect, s: PlateStep): [Point, Point] {
  const r = stepRect(box, s);
  switch (s.side) {
    case "bottom": return [{ x: r.x0, y: r.y1 }, { x: r.x1, y: r.y1 }];
    case "top": return [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }];
    case "left": return [{ x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }];
    case "right": return [{ x: r.x0, y: r.y0 }, { x: r.x0, y: r.y1 }];
  }
}
export function stepCalloutLines(s: PlateStep, f: (mm: number) => string, t: number | null): string[] {
  if (s.depth === null) return [];
  return [`Absatz tief ${f(s.depth)}${t !== null && s.depth < t ? ` (Restdicke ${f(t - s.depth)})` : ""}`];
}
