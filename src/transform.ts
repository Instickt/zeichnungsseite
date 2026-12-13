/**
 * Bearbeitungsfunktionen für Platten-Elemente: Verschieben, Spiegeln, Drehen,
 * Duplizieren, Muster (kreisförmig / entlang einer Kontur), Kontur versetzen,
 * Ausrichten und eine einfache Konturprüfung.
 *
 * Alle Werte kommen vom Nutzer (Abstände, Anzahl, Winkel). Hier wird nur
 * gerechnet, nichts geschätzt.
 */
import { roundTo, signedArea } from "./geometry";
import { newId, type Contour, type Hole, type Project, type Shape, type Slot } from "./model";
import type { Point } from "./viewport";

export type Movable = Contour | Hole | Slot;
export const isMovable = (s: Shape | undefined | null): s is Movable => !!s && (s.kind === "contour" || s.kind === "hole" || s.kind === "slot");

export interface Box { minX: number; minY: number; maxX: number; maxY: number }

const r6 = (p: Point): Point => ({ x: roundTo(p.x), y: roundTo(p.y) });

export function shapeBox(s: Movable): Box {
  if (s.kind === "hole") {
    const r = s.diameter / 2;
    return { minX: s.center.x - r, minY: s.center.y - r, maxX: s.center.x + r, maxY: s.center.y + r };
  }
  if (s.kind === "slot") {
    const r = s.width / 2;
    return { minX: Math.min(s.start.x, s.end.x) - r, minY: Math.min(s.start.y, s.end.y) - r, maxX: Math.max(s.start.x, s.end.x) + r, maxY: Math.max(s.start.y, s.end.y) + r };
  }
  const xs = s.points.map((p) => p.x), ys = s.points.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)), minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)), maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

/** Bezugspunkt eines Elements: Bohrungsmitte, Nutmitte, Mitte des Konturrahmens. */
export function anchorOf(s: Movable): Point {
  if (s.kind === "hole") return { ...s.center };
  if (s.kind === "slot") return { x: (s.start.x + s.end.x) / 2, y: (s.start.y + s.end.y) / 2 };
  const b = shapeBox(s);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

/** Wendet eine Punktabbildung an. Bei Nuten bleibt der Start links bzw. unten. */
function mapPoints(s: Movable, f: (p: Point) => Point): void {
  if (s.kind === "contour") s.points = s.points.map((p) => r6(f(p)));
  else if (s.kind === "hole") s.center = r6(f(s.center));
  else {
    let a = r6(f(s.start)), b = r6(f(s.end));
    if (b.x < a.x - 1e-9 || (Math.abs(b.x - a.x) < 1e-9 && b.y < a.y)) [a, b] = [b, a];
    s.start = a;
    s.end = b;
  }
}

export function translateShape(s: Movable, dx: number, dy: number): void {
  mapPoints(s, (p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** Kehrt die Punktreihenfolge einer Kontur um (Kantenstatus und Ecken wandern mit). */
function reverseContour(c: Contour): void {
  const n = c.points.length;
  c.points = c.points.slice().reverse();
  const es = c.edgeStatus.slice();
  if (c.closed) c.edgeStatus = es.map((_, k) => es[(((n - 2 - k) % n) + n) % n]);
  else c.edgeStatus = es.map((_, k) => es[n - 2 - k]);
  if (c.corners) c.corners = c.corners.slice().reverse();
}

export type MirrorAxis = "vertical" | "horizontal";

/** Spiegelt an einer senkrechten (x = at) oder waagerechten (y = at) Achse. */
export function mirrorShape(s: Movable, axis: MirrorAxis, at: number): void {
  mapPoints(s, (p) => (axis === "vertical" ? { x: 2 * at - p.x, y: p.y } : { x: p.x, y: 2 * at - p.y }));
  // Spiegeln dreht den Umlaufsinn um – wieder umkehren, damit Kantennummern stabil bleiben
  if (s.kind === "contour") reverseContour(s);
}

export function rotatePoint(p: Point, c: Point, deg: number): Point {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** Dreht um einen Punkt (Grad, gegen den Uhrzeigersinn). */
export function rotateShape(s: Movable, center: Point, deg: number): void {
  mapPoints(s, (p) => rotatePoint(p, center, deg));
}

/** Kopie mit neuer id (alle eingegebenen Werte bleiben erhalten). */
export function copyShape<T extends Movable>(s: T): T {
  const c = structuredClone(s);
  c.id = newId(s.kind === "contour" ? "k" : s.kind === "hole" ? "b" : "n");
  if ("sourceIds" in c) delete c.sourceIds;
  return c;
}

/**
 * Kreisförmiges Muster: `count` Exemplare insgesamt (das Original ist das erste).
 * totalAngle = 360 → gleichmäßig rundum; sonst verteilt von 0 bis totalAngle.
 */
export function circularPattern(s: Movable, center: Point, count: number, totalAngle = 360): Movable[] {
  if (!(count >= 2)) return [];
  const full = Math.abs(Math.abs(totalAngle) - 360) < 1e-9;
  const step = full ? totalAngle / count : totalAngle / (count - 1);
  const out: Movable[] = [];
  for (let i = 1; i < count; i++) {
    const c = copyShape(s);
    rotateShape(c, center, step * i);
    out.push(c);
  }
  return out;
}

/** Punkte gleichmäßig entlang eines Linienzugs (geschlossen: rundum, offen: von Anfang bis Ende). */
export function pointsAlong(path: Point[], closed: boolean, count: number, startDistance = 0): { p: Point; dir: Point }[] {
  const pts = closed ? [...path, path[0]] : path;
  const segs: { a: Point; b: Point; len: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (len > 1e-9) segs.push({ a: pts[i - 1], b: pts[i], len });
  }
  const total = segs.reduce((s, g) => s + g.len, 0);
  if (!(total > 0) || count < 1) return [];
  const spacing = closed ? total / count : count > 1 ? (total - startDistance) / (count - 1) : 0;
  const out: { p: Point; dir: Point }[] = [];
  for (let k = 0; k < count; k++) {
    let d = startDistance + k * spacing;
    if (closed) d = ((d % total) + total) % total;
    else d = Math.min(d, total);
    let acc = 0;
    for (const g of segs) {
      if (d <= acc + g.len + 1e-9) {
        const t = (d - acc) / g.len;
        out.push({ p: { x: g.a.x + (g.b.x - g.a.x) * t, y: g.a.y + (g.b.y - g.a.y) * t }, dir: { x: (g.b.x - g.a.x) / g.len, y: (g.b.y - g.a.y) / g.len } });
        break;
      }
      acc += g.len;
    }
  }
  return out;
}

/**
 * Muster entlang einer Kontur: `count` Exemplare gleichmäßig verteilt, jeweils
 * `inset` nach innen (geschlossene Kontur) bzw. nach links (offene Kontur)
 * versetzt. Das Original wird an die erste Stelle verschoben.
 */
export function contourPattern(s: Movable, path: Contour, count: number, inset = 0, startDistance = 0): { first: Point; copies: Movable[] } | null {
  const pos = pointsAlong(path.points, path.closed, count, startDistance);
  if (pos.length < 1) return null;
  // nach innen: bei Umlauf gegen den Uhrzeigersinn (Fläche > 0) liegt innen links
  const sign = path.closed ? (signedArea(path.points) >= 0 ? 1 : -1) : 1;
  const place = (q: { p: Point; dir: Point }) => ({ x: q.p.x + -q.dir.y * inset * sign, y: q.p.y + q.dir.x * inset * sign });
  const a0 = anchorOf(s);
  const copies: Movable[] = [];
  for (let i = 1; i < pos.length; i++) {
    const c = copyShape(s);
    const t = place(pos[i]);
    translateShape(c, t.x - a0.x, t.y - a0.y);
    copies.push(c);
  }
  return { first: place(pos[0]), copies };
}

/**
 * Kontur versetzen (Offset): jede Kante um `d` parallel verschoben,
 * d > 0 = nach außen (geschlossen) bzw. nach links (offen). Ecken als Spitzen.
 * Gibt null zurück, wenn das Ergebnis entartet (z. B. zu weit nach innen).
 */
export function offsetContourPoints(c: Contour, d: number): Point[] | null {
  const P = c.points, n = P.length;
  if (n < 2) return null;
  const sign = c.closed ? (signedArea(P) >= 0 ? -1 : 1) : 1; // außen = rechts bei Umlauf gegen den Uhrzeigersinn
  const edges: { a: Point; b: Point }[] = [];
  const m = c.closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) return null;
    const nx = (-(b.y - a.y) / len) * sign * d, ny = ((b.x - a.x) / len) * sign * d;
    edges.push({ a: { x: a.x + nx, y: a.y + ny }, b: { x: b.x + nx, y: b.y + ny } });
  }
  const inter = (e1: { a: Point; b: Point }, e2: { a: Point; b: Point }): Point => {
    const d1x = e1.b.x - e1.a.x, d1y = e1.b.y - e1.a.y, d2x = e2.b.x - e2.a.x, d2y = e2.b.y - e2.a.y;
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-12) return e1.b; // parallel: Punkt bleibt
    const t = ((e2.a.x - e1.a.x) * d2y - (e2.a.y - e1.a.y) * d2x) / den;
    return { x: e1.a.x + d1x * t, y: e1.a.y + d1y * t };
  };
  const out: Point[] = [];
  if (c.closed) for (let i = 0; i < n; i++) out.push(inter(edges[(i - 1 + n) % n], edges[i]));
  else {
    out.push(edges[0].a);
    for (let i = 1; i < m; i++) out.push(inter(edges[i - 1], edges[i]));
    out.push(edges[m - 1].b);
  }
  const res = out.map(r6);
  if (c.closed) {
    // Umlaufsinn muss erhalten bleiben und die Fläche darf nicht zusammenfallen
    const a0 = signedArea(P), a1 = signedArea(res);
    if (Math.sign(a0) !== Math.sign(a1) || Math.abs(a1) < 1e-6) return null;
  }
  if (selfIntersections(res, c.closed).length) return null;
  return res;
}

/* ---------------- Ausrichten ---------------- */

export type AlignMode = "left" | "hcenter" | "right" | "bottom" | "vcenter" | "top";
export const ALIGN_LABEL: Record<AlignMode, string> = { left: "Links", hcenter: "Mitte (waagerecht)", right: "Rechts", bottom: "Unten", vcenter: "Mitte (senkrecht)", top: "Oben" };

/** Verschiebung, damit `s` an der Bezugsbox ausgerichtet ist. Bohrungen/Nuten: Mittelpunkt auf Mittellinien. */
export function alignDelta(s: Movable, ref: Box, mode: AlignMode): Point {
  const b = shapeBox(s);
  switch (mode) {
    case "left": return { x: ref.minX - b.minX, y: 0 };
    case "right": return { x: ref.maxX - b.maxX, y: 0 };
    case "hcenter": return { x: (ref.minX + ref.maxX) / 2 - (b.minX + b.maxX) / 2, y: 0 };
    case "bottom": return { x: 0, y: ref.minY - b.minY };
    case "top": return { x: 0, y: ref.maxY - b.maxY };
    case "vcenter": return { x: 0, y: (ref.minY + ref.maxY) / 2 - (b.minY + b.maxY) / 2 };
  }
}

/* ---------------- Konturprüfung ---------------- */

function segInter(a: Point, b: Point, c: Point, d: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const eps = 1e-9;
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) return true;
  // Überlappung auf einer Linie (kollinear)
  const on = (p: Point, q: Point, r: Point) => Math.abs(o(p, q, r)) <= eps && Math.min(p.x, q.x) - eps <= r.x && r.x <= Math.max(p.x, q.x) + eps && Math.min(p.y, q.y) - eps <= r.y && r.y <= Math.max(p.y, q.y) + eps;
  const strictlyInside = (p: Point, q: Point, r: Point) => on(p, q, r) && Math.hypot(r.x - p.x, r.y - p.y) > 1e-6 && Math.hypot(r.x - q.x, r.y - q.y) > 1e-6;
  return strictlyInside(c, d, a) || strictlyInside(c, d, b) || strictlyInside(a, b, c) || strictlyInside(a, b, d);
}

function edgesOf(pts: Point[], closed: boolean): [Point, Point][] {
  const out: [Point, Point][] = [];
  const m = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < m; i++) out.push([pts[i], pts[(i + 1) % pts.length]]);
  return out;
}

/** Paare sich schneidender, nicht benachbarter Kanten (Kantennummern ab 0). */
export function selfIntersections(pts: Point[], closed: boolean): [number, number][] {
  const e = edgesOf(pts, closed);
  const out: [number, number][] = [];
  for (let i = 0; i < e.length; i++) {
    for (let j = i + 1; j < e.length; j++) {
      const adjacent = j === i + 1 || (closed && i === 0 && j === e.length - 1);
      if (adjacent) continue;
      if (segInter(e[i][0], e[i][1], e[j][0], e[j][1])) out.push([i, j]);
    }
  }
  return out;
}

export function contoursIntersect(a: Contour, b: Contour): boolean {
  for (const [p, q] of edgesOf(a.points, a.closed)) for (const [r, s] of edgesOf(b.points, b.closed)) if (segInter(p, q, r, s)) return true;
  return false;
}

export interface ContourProblem { target: string; text: string }

/** Einfache Prüfung: offene Konturen, Selbstüberschneidungen, sich schneidende Konturen. */
export function contourProblems(p: Project): ContourProblem[] {
  const cs = p.shapes.filter((s): s is Contour => s.kind === "contour" && s.origin === "user");
  const name = (c: Contour) => `Kontur ${cs.indexOf(c) + 1}`;
  const out: ContourProblem[] = [];
  for (const c of cs) {
    if (!c.closed) out.push({ target: c.id, text: `${name(c)} ist offen (nicht geschlossen).` });
    for (const [i, j] of selfIntersections(c.points, c.closed)) out.push({ target: c.id, text: `${name(c)} überschneidet sich selbst (Kante ${i + 1} und Kante ${j + 1}).` });
  }
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length; j++) {
      if (contoursIntersect(cs[i], cs[j])) out.push({ target: cs[j].id, text: `${name(cs[i])} und ${name(cs[j])} überschneiden sich.` });
    }
  }
  return out;
}
