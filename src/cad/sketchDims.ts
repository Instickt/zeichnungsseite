/**
 * Maße in der Skizze (3D-CAD): Breite/Höhe, Durchmesser und Abstände vom Nullpunkt der Skizze,
 * Verschieben und Ändern über ein angeklicktes Maß. Reine Rechnung ohne DOM (testbar).
 * Koordinaten u (nach rechts) und v (nach oben) in mm.
 */
import type { SketchShape } from "./model3d";
import { textFont, textWidth } from "./textFont";

export interface UV { u: number; v: number }
export type DimField = "w" | "h" | "d" | "dx" | "dy" | "rx" | "ry";
/** Maß: achsparallel ("x" = waagrecht gemessen, "y" = senkrecht) oder nur Beschriftung ("label"). */
export interface DimItem {
  axis: "x" | "y" | "label";
  a: UV; b: UV;
  /** Lage der Maßlinie: bei "x" der v-Wert, bei "y" der u-Wert */
  level: number;
  value: number;
  text: string;
  edit?: { sid: string; field: DimField; ref?: number };
}
export interface Geo { kind: SketchShape["kind"]; x0: number; x1: number; y0: number; y1: number; cx: number; cy: number; d: number; pts: UV[]; closed: boolean }

export const fmtMm = (n: number) => (Math.round(n * 100) / 100 + 0).toLocaleString("de-DE", { maximumFractionDigits: 2 });
const str = (n: number) => String(Math.round(n * 1000) / 1000 + 0).replace(".", ",");

/** Lage und Größe eines Elements (null, wenn Werte fehlen). */
export function geoOf(sh: SketchShape, val: (e: string) => number): Geo | null {
  if (sh.kind === "poly") {
    const pts = (sh.pts ?? []).map((p) => ({ u: val(p.x), v: val(p.y) }));
    if (pts.length < 2 || pts.some((p) => !Number.isFinite(p.u) || !Number.isFinite(p.v))) return null;
    const us = pts.map((p) => p.u), vs = pts.map((p) => p.v);
    const x0 = Math.min(...us), x1 = Math.max(...us), y0 = Math.min(...vs), y1 = Math.max(...vs);
    return { kind: "poly", x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, d: 0, pts, closed: !!sh.closed };
  }
  const x = val(sh.x), y = val(sh.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (sh.kind === "text") {
    // Rahmen: Grundlinie bis Versalhöhe, Breite aus der Schrift (null, solange sie nicht geladen ist)
    const f = textFont(), hh = val(sh.h);
    if (!f || !(hh > 0) || !(sh.text ?? "").trim()) return null;
    const w = textWidth(f, sh.text ?? "", hh);
    return { kind: "text", x0: x, x1: x + w, y0: y, y1: y + hh, cx: x, cy: y, d: 0, pts: [], closed: true };
  }
  if (sh.kind === "circle") {
    const d = val(sh.d);
    if (!(d > 0)) return null;
    return { kind: "circle", x0: x - d / 2, x1: x + d / 2, y0: y - d / 2, y1: y + d / 2, cx: x, cy: y, d, pts: [], closed: true };
  }
  const w = val(sh.w), h = val(sh.h);
  if (!(w > 0 && h > 0)) return null;
  return { kind: "rect", x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, cx: x, cy: y, d: 0, pts: [], closed: true };
}

/** Kante (bzw. beim Kreis der Mittelpunkt), auf die der Abstand vom Nullpunkt bezogen wird: die näher am Nullpunkt liegende. */
export function refEdge(g: Geo, axis: "x" | "y"): number {
  if (g.kind === "circle") return axis === "x" ? g.cx : g.cy;
  const [a, b] = axis === "x" ? [g.x0, g.x1] : [g.y0, g.y1];
  return Math.abs(a) <= Math.abs(b) ? a : b;
}

/** Maße eines angeklickten Elements: Größe und Abstände vom Nullpunkt. `gap` = Abstand der Maßlinien in mm. */
export function shapeDims(sh: SketchShape, g: Geo, gap: number): DimItem[] {
  const out = boxDims(sh.id, g, gap);
  // Text: Breite ergibt sich aus der Schrift (nicht änderbar), Höhe = Schrifthöhe
  if (g.kind === "text") for (const d of out) if (d.edit?.field === "w") delete d.edit;
  return out;
}

/** Maße zu einer Lage/Größe (auch für die 2D-Zeichnung): Breite/Höhe bzw. Ø und Abstände vom Nullpunkt. */
export function boxDims(id: string, g: Geo, gap: number): DimItem[] {
  const sh = { id };
  const out: DimItem[] = [];
  const ex = refEdge(g, "x"), ey = refEdge(g, "y");
  if (g.kind === "circle") {
    out.push({ axis: "x", a: { u: g.x0, v: g.cy }, b: { u: g.x1, v: g.cy }, level: g.y1 + gap, value: g.d, text: `Ø${fmtMm(g.d)}`, edit: { sid: sh.id, field: "d" } });
  } else {
    out.push({ axis: "x", a: { u: g.x0, v: g.y1 }, b: { u: g.x1, v: g.y1 }, level: g.y1 + gap, value: g.x1 - g.x0, text: fmtMm(g.x1 - g.x0), edit: { sid: sh.id, field: "w" } });
    out.push({ axis: "y", a: { u: g.x1, v: g.y0 }, b: { u: g.x1, v: g.y1 }, level: g.x1 + gap, value: g.y1 - g.y0, text: fmtMm(g.y1 - g.y0), edit: { sid: sh.id, field: "h" } });
  }
  // Abstände vom Nullpunkt (x waagrecht unterhalb, y senkrecht links)
  const vy = g.kind === "circle" ? g.cy : ey;
  const ux = g.kind === "circle" ? g.cx : ex;
  out.push({ axis: "x", a: { u: 0, v: 0 }, b: { u: ex, v: vy }, level: Math.min(0, g.y0) - gap, value: Math.abs(ex), text: fmtMm(Math.abs(ex)), edit: { sid: sh.id, field: "dx" } });
  out.push({ axis: "y", a: { u: 0, v: 0 }, b: { u: ux, v: ey }, level: Math.min(0, g.x0) - gap, value: Math.abs(ey), text: fmtMm(Math.abs(ey)), edit: { sid: sh.id, field: "dy" } });
  return out;
}

/** Maße beim Aufziehen (Rechteck: Breite/Höhe, Kreis: Durchmesser). */
export function liveDims(s: { kind: "rect" | "circle"; x: number; y: number; w: number; h: number; d: number }, gap: number): DimItem[] {
  if (s.kind === "circle") return s.d > 0 ? [{ axis: "x", a: { u: s.x - s.d / 2, v: s.y }, b: { u: s.x + s.d / 2, v: s.y }, level: s.y + s.d / 2 + gap, value: s.d, text: `Ø${fmtMm(s.d)}` }] : [];
  const x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, y0 = s.y - s.h / 2, y1 = s.y + s.h / 2;
  const out: DimItem[] = [];
  if (s.w > 0) out.push({ axis: "x", a: { u: x0, v: y1 }, b: { u: x1, v: y1 }, level: y1 + gap, value: s.w, text: fmtMm(s.w) });
  if (s.h > 0) out.push({ axis: "y", a: { u: x1, v: y0 }, b: { u: x1, v: y1 }, level: x1 + gap, value: s.h, text: fmtMm(s.h) });
  return out;
}

/** Längen der Linien einer Kontur (beim Zeichnen inklusive der Linie zum Mauszeiger). */
export function segmentDims(pts: UV[], closed: boolean): DimItem[] {
  const out: DimItem[] = [];
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const L = Math.hypot(b.u - a.u, b.v - a.v);
    if (L > 1e-9) out.push({ axis: "label", a, b, level: 0, value: L, text: fmtMm(L) });
  }
  return out;
}

/** Bezugslinie aus den Kanten des Bauteils (in Skizzenkoordinaten). */
export interface RefLine { a: UV; b: UV }

/**
 * Abstände eines Elements zur nächsten senkrechten bzw. waagrechten Bauteilkante (aus „Kanten hervorheben“).
 * Kreis: ab der Mitte, sonst ab der Seite, die der Kante zugewandt ist. Maßlinie auf halber Höhe bzw. Breite.
 */
export function edgeDims(sh: SketchShape, g: Geo, refs: RefLine[]): DimItem[] {
  const out: DimItem[] = [];
  for (const axis of ["x", "y"] as const) {
    const lo = axis === "x" ? g.x0 : g.y0, hi = axis === "x" ? g.x1 : g.y1, c = axis === "x" ? g.cx : g.cy;
    const mid = axis === "x" ? g.cy : g.cx;
    let best: { ref: number; side: number; dist: number } | null = null;
    for (const r of refs) {
      const [p, q] = axis === "x" ? [r.a.u, r.b.u] : [r.a.v, r.b.v];
      if (Math.abs(p - q) > 1e-6) continue; // nur Kanten quer zur Messrichtung
      // die Kante muss auf Höhe des Elements liegen (oder es überdecken)
      const [s0, s1] = axis === "x" ? [Math.min(r.a.v, r.b.v), Math.max(r.a.v, r.b.v)] : [Math.min(r.a.u, r.b.u), Math.max(r.a.u, r.b.u)];
      const [m0, m1] = axis === "x" ? [g.y0, g.y1] : [g.x0, g.x1];
      if (s1 < m0 - 1e-6 || s0 > m1 + 1e-6) continue;
      const side = g.kind === "circle" ? c : p <= lo + 1e-9 ? lo : p >= hi - 1e-9 ? hi : null;
      if (side === null) continue;
      const dist = Math.abs(side - p);
      if (dist < 1e-6) continue;
      if (!best || dist < best.dist) best = { ref: p, side, dist };
    }
    if (!best) continue;
    const a = axis === "x" ? { u: best.ref, v: mid } : { u: mid, v: best.ref };
    const b = axis === "x" ? { u: best.side, v: mid } : { u: mid, v: best.side };
    out.push({ axis, a, b, level: mid, value: best.dist, text: fmtMm(best.dist), edit: { sid: sh.id, field: axis === "x" ? "rx" : "ry", ref: best.ref } });
  }
  return out;
}

/** Element um (du, dv) verschieben. */
export function moveShape(sh: SketchShape, g: Geo, du: number, dv: number): SketchShape {
  const q: SketchShape = JSON.parse(JSON.stringify(sh));
  if (sh.kind === "poly") q.pts = g.pts.map((p) => ({ x: str(p.u + du), y: str(p.v + dv) }));
  else { q.x = str(g.cx + du); q.y = str(g.cy + dv); }
  return q;
}

/** Ein Maß auf einen neuen Wert setzen: Abstand verschiebt, Größe ändert (die Kante zum Nullpunkt bleibt stehen). */
export function applyDim(sh: SketchShape, g: Geo, field: DimField, value: number, ref?: number): SketchShape {
  if (!Number.isFinite(value)) throw new Error("Bitte eine Zahl eingeben.");
  if (field === "rx" || field === "ry") {
    // Abstand zur Bauteilkante: die zugewandte Seite (Kreis: Mitte) auf den neuen Abstand setzen
    if (value < 0) throw new Error("Abstand bitte ohne Vorzeichen eingeben.");
    if (ref === undefined) throw new Error("Bezugskante fehlt.");
    const ax = field === "rx" ? "x" : "y";
    const lo = ax === "x" ? g.x0 : g.y0, hi = ax === "x" ? g.x1 : g.y1, c = ax === "x" ? g.cx : g.cy;
    const side = g.kind === "circle" ? c : Math.abs(lo - ref) <= Math.abs(hi - ref) ? lo : hi;
    const sgn = side >= ref ? 1 : -1;
    const shift = ref + sgn * value - side;
    return moveShape(sh, g, ax === "x" ? shift : 0, ax === "y" ? shift : 0);
  }
  if (field === "dx" || field === "dy") {
    if (value < 0) throw new Error("Abstand bitte ohne Vorzeichen eingeben.");
    const e = refEdge(g, field === "dx" ? "x" : "y");
    const sgn = e < 0 ? -1 : 1;
    const shift = sgn * value - e;
    return moveShape(sh, g, field === "dx" ? shift : 0, field === "dy" ? shift : 0);
  }
  if (!(value > 0)) throw new Error("Das Maß muss größer als 0 sein.");
  const q: SketchShape = JSON.parse(JSON.stringify(sh));
  if (field === "d") { q.d = str(value); return q; }
  if (sh.kind === "text") { if (field === "h") q.h = str(value); return q; }
  const axis = field === "w" ? "x" : "y";
  const [lo, hi] = axis === "x" ? [g.x0, g.x1] : [g.y0, g.y1];
  const fixed = refEdge(g, axis);
  const fixedIsLo = fixed === lo;
  const nlo = fixedIsLo ? lo : hi - value, nhi = fixedIsLo ? lo + value : hi;
  if (sh.kind === "poly") {
    const k = value / (hi - lo || 1);
    q.pts = g.pts.map((p) => axis === "x" ? { x: str(fixed + (p.u - fixed) * k), y: str(p.v) } : { x: str(p.u), y: str(fixed + (p.v - fixed) * k) });
    return q;
  }
  if (axis === "x") { q.x = str((nlo + nhi) / 2); q.w = str(value); } else { q.y = str((nlo + nhi) / 2); q.h = str(value); }
  return q;
}

/** Element unter dem Punkt (innen oder nahe am Rand), oberstes zuerst. */
export function hitShape(shapes: SketchShape[], val: (e: string) => number, p: UV, tol: number): string | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const g = geoOf(shapes[i], val);
    if (!g) continue;
    if (g.kind === "circle") { if (Math.hypot(p.u - g.cx, p.v - g.cy) <= g.d / 2 + tol) return shapes[i].id; continue; }
    if (g.kind === "rect" || g.kind === "text") { if (p.u >= g.x0 - tol && p.u <= g.x1 + tol && p.v >= g.y0 - tol && p.v <= g.y1 + tol) return shapes[i].id; continue; }
    if (g.closed && inPoly(g.pts, p)) return shapes[i].id;
    const n = g.pts.length;
    for (let j = 0; j < (g.closed ? n : n - 1); j++) if (segDist(p, g.pts[j], g.pts[(j + 1) % n]) <= tol) return shapes[i].id;
  }
  return null;
}

function inPoly(pts: UV[], p: UV): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.v > p.v) !== (b.v > p.v) && p.u < ((b.u - a.u) * (p.v - a.v)) / (b.v - a.v) + a.u) inside = !inside;
  }
  return inside;
}
function segDist(p: UV, a: UV, b: UV): number {
  const dx = b.u - a.u, dy = b.v - a.v, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p.u - a.u) * dx + (p.v - a.v) * dy) / L)) : 0;
  return Math.hypot(p.u - (a.u + t * dx), p.v - (a.v + t * dy));
}

/** Umriss eines Polygons mit Radien (als Bogenpunkte) und Fasen an einzelnen Ecken – nur für die Anzeige. */
export function cornerOutline(pts: [number, number][], corners: ({ type: "radius" | "chamfer"; size: number } | null)[]): [number, number][] {
  const n = pts.length, out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const P = pts[i], c = corners[i];
    if (!c || !(c.size > 0)) { out.push(P); continue; }
    const A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    if (!la || !lb) { out.push(P); continue; }
    const u1 = [(A[0] - P[0]) / la, (A[1] - P[1]) / la], u2 = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
    const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (th < 1e-3 || Math.PI - th < 1e-3) { out.push(P); continue; }
    const d = c.type === "chamfer" ? c.size : c.size / Math.tan(th / 2);
    const t1: [number, number] = [P[0] + u1[0] * d, P[1] + u1[1] * d], t2: [number, number] = [P[0] + u2[0] * d, P[1] + u2[1] * d];
    if (c.type === "chamfer") { out.push(t1, t2); continue; }
    const bx = u1[0] + u2[0], by = u1[1] + u2[1], bl = Math.hypot(bx, by);
    const C = [P[0] + (bx / bl) * (c.size / Math.sin(th / 2)), P[1] + (by / bl) * (c.size / Math.sin(th / 2))];
    let a0 = Math.atan2(t1[1] - C[1], t1[0] - C[0]), a1 = Math.atan2(t2[1] - C[1], t2[0] - C[0]);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= 12; k++) { const a = a0 + (da * k) / 12; out.push([C[0] + c.size * Math.cos(a), C[1] + c.size * Math.sin(a)]); }
    void a1;
  }
  return out;
}

/** Bezug für einen Abstand: Nullpunkt (ref 0) oder eine Bauteilkante quer zur Messrichtung. */
export interface RefChoice { ref: number; label: string; edge: boolean }

/** Seite des Elements, von der aus gemessen wird: Kreis = Mitte, sonst die dem Bezug zugewandte Seite. */
export function measuredSide(g: Geo, axis: "x" | "y", ref: number): number {
  if (g.kind === "circle") return axis === "x" ? g.cx : g.cy;
  const lo = axis === "x" ? g.x0 : g.y0, hi = axis === "x" ? g.x1 : g.y1;
  return Math.abs(lo - ref) <= Math.abs(hi - ref) ? lo : hi;
}

/** Abstand des Elements zum Bezug (ohne Vorzeichen). */
export function refDistance(g: Geo, axis: "x" | "y", ref: number): number {
  return Math.abs(measuredSide(g, axis, ref) - ref);
}

/**
 * Mögliche Bezüge für eine Richtung: Nullpunkt und alle Kanten quer zur Messrichtung (gleiche Lage nur einmal).
 * Beschriftung: äußerste Kanten als „linke/rechte“ bzw. „untere/obere Kante“, sonst mit Lage.
 */
export function refChoices(refs: RefLine[], axis: "x" | "y"): RefChoice[] {
  const pos: number[] = [];
  for (const r of refs) {
    const [p, q] = axis === "x" ? [r.a.u, r.b.u] : [r.a.v, r.b.v];
    if (Math.abs(p - q) > 1e-6) continue;
    const c = Math.round(p * 1000) / 1000;
    if (!pos.some((x) => Math.abs(x - c) < 1e-3)) pos.push(c);
  }
  pos.sort((a, b) => a - b);
  const out: RefChoice[] = pos.some((c) => Math.abs(c) < 1e-3) ? [] : [{ ref: 0, label: "Nullpunkt (Kreuz)", edge: false }];
  pos.forEach((c, i) => {
    const name = i === 0 && pos.length > 1 ? (axis === "x" ? "linke Kante" : "untere Kante")
      : i === pos.length - 1 && pos.length > 1 ? (axis === "x" ? "rechte Kante" : "obere Kante") : "Kante";
    out.push({ ref: c, label: `${name} (${Math.abs(c) < 1e-3 ? "Nullpunkt" : `${axis} = ${fmtMm(c)}`})`, edge: true });
  });
  return out.sort((a, b) => a.ref - b.ref);
}

/** Vorgabe-Bezug: die nächste Kante auf Höhe des Elements (wie bei den Kantenmaßen), sonst der Nullpunkt. */
export function defaultRef(sh: SketchShape, g: Geo, refs: RefLine[], axis: "x" | "y"): number {
  const d = edgeDims(sh, g, refs).find((x) => x.axis === axis);
  return d?.edit?.ref ?? 0;
}

/** Maßlinie vom Bezug zum Element (änderbar wie ein Kantenmaß). */
export function refDim(sh: SketchShape, g: Geo, axis: "x" | "y", ref: number): DimItem | null {
  const side = measuredSide(g, axis, ref), dist = Math.abs(side - ref);
  if (dist < 1e-6) return null;
  const mid = axis === "x" ? g.cy : g.cx;
  const a = axis === "x" ? { u: ref, v: mid } : { u: mid, v: ref };
  const b = axis === "x" ? { u: side, v: mid } : { u: mid, v: side };
  return { axis, a, b, level: mid, value: dist, text: fmtMm(dist), edit: { sid: sh.id, field: axis === "x" ? "rx" : "ry", ref } };
}

/* ---------------- Kurven und Bahnen (Anzeige und CAD-Kern rechnen gleich) ---------------- */

/** Glatte Kurve durch Punkte: je Abschnitt zwei Stützpunkte (Bézier), Übergänge ohne Knick. */
export function curveHandles(pts: UV[], closed: boolean): { c1: UV; c2: UV }[] {
  const n = pts.length;
  const unit = (a: UV): UV => { const l = Math.hypot(a.u, a.v) || 1; return { u: a.u / l, v: a.v / l }; };
  const dir = (a: UV, b: UV) => unit({ u: b.u - a.u, v: b.v - a.v });
  const t = pts.map((_, i): UV => (closed || (i > 0 && i < n - 1) ? dir(pts[(i - 1 + n) % n], pts[(i + 1) % n]) : { u: 0, v: 0 }));
  if (!closed && n > 1) {
    // Enden: Sehne über die innere Tangente hinaus gespiegelt
    const end = (a: UV, b: UV, inner: UV): UV => { const s = dir(a, b); return unit({ u: 2 * s.u - inner.u, v: 2 * s.v - inner.v }); };
    if (n === 2) t[0] = t[1] = dir(pts[0], pts[1]);
    else { t[0] = end(pts[0], pts[1], t[1]); t[n - 1] = end(pts[n - 2], pts[n - 1], t[n - 2]); }
  }
  return Array.from({ length: closed ? n : n - 1 }, (_, i) => {
    const j = (i + 1) % n, a = pts[i], b = pts[j], k = Math.hypot(b.u - a.u, b.v - a.v) / 3;
    return { c1: { u: a.u + t[i].u * k, v: a.v + t[i].v * k }, c2: { u: b.u - t[j].u * k, v: b.v - t[j].v * k } };
  });
}

/** Kurve als Punktfolge (geschlossen: ohne doppelten Endpunkt). */
export function curvePoints(pts: UV[], closed: boolean, per = 24): UV[] {
  if (pts.length < 3) return pts;
  const out: UV[] = [];
  curveHandles(pts, closed).forEach(({ c1, c2 }, i) => {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    for (let k = 0; k < per; k++) {
      const t = k / per, s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t;
      out.push({ u: A * a.u + B * c1.u + C * c2.u + D * b.u, v: A * a.v + B * c1.v + C * c2.v + D * b.v });
    }
  });
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

/** Linie eines Elements als Punktfolge, wie gezeichnet (Radien, Kurven, Kreis); `closed` = Ring. null = Werte fehlen. */
export function linePoints(sh: SketchShape, val: (e: string) => number): { pts: UV[]; closed: boolean } | null {
  const g = geoOf(sh, val);
  if (!g || g.kind === "text") return null;
  if (g.kind === "circle") return { closed: true, pts: Array.from({ length: 180 }, (_, i) => ({ u: g.cx + (g.d / 2) * Math.cos((i / 90) * Math.PI), v: g.cy + (g.d / 2) * Math.sin((i / 90) * Math.PI) })) };
  if (g.kind === "rect") return { closed: true, pts: [{ u: g.x0, v: g.y0 }, { u: g.x1, v: g.y0 }, { u: g.x1, v: g.y1 }, { u: g.x0, v: g.y1 }] };
  if (sh.curve) return { closed: g.closed, pts: curvePoints(g.pts, g.closed) };
  const cs = g.pts.map((_, i) => { const c = sh.corners?.[i]; return c && (g.closed || (i > 0 && i < g.pts.length - 1)) ? { type: c.type, size: val(c.size) } : null; });
  return { closed: g.closed, pts: cornerOutline(g.pts.map((p) => [p.u, p.v]), cs).map(([u, v]) => ({ u, v })) };
}

/** Punkt und Richtung in der Entfernung s entlang einer Punktfolge. */
export function alongLine(l: { pts: UV[]; closed: boolean }, s: number): { p: UV; dir: UV } {
  const P = l.closed ? [...l.pts, l.pts[0]] : l.pts;
  let left = s;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], L = Math.hypot(b.u - a.u, b.v - a.v);
    if (L < 1e-12) continue;
    if (left <= L + 1e-9 || i === P.length - 2) { const k = Math.min(1, left / L); return { p: { u: a.u + (b.u - a.u) * k, v: a.v + (b.v - a.v) * k }, dir: { u: (b.u - a.u) / L, v: (b.v - a.v) / L } }; }
    left -= L;
  }
  return { p: P[0], dir: { u: 1, v: 0 } };
}
export function lineLength(l: { pts: UV[]; closed: boolean }): number {
  const P = l.closed ? [...l.pts, l.pts[0]] : l.pts;
  let s = 0;
  for (let i = 1; i < P.length; i++) s += Math.hypot(P[i].u - P[i - 1].u, P[i].v - P[i - 1].v);
  return s;
}
/** Lage der Kopien eines Pfadmusters: Verschiebung und Drehung gegenüber dem Anfang der Bahn (ohne die Vorlage). */
export function pathCopies(l: { pts: UV[]; closed: boolean }, count: number, spacing: number | null, align: boolean): { du: number; dv: number; ang: number; c: UV }[] {
  const L = lineLength(l), step = spacing ?? (l.closed ? L / count : L / (count - 1));
  const s0 = alongLine(l, 0), a0 = Math.atan2(s0.dir.v, s0.dir.u);
  return Array.from({ length: count - 1 }, (_, i) => {
    const q = alongLine(l, step * (i + 1));
    return { du: q.p.u - s0.p.u, dv: q.p.v - s0.p.v, ang: align ? ((Math.atan2(q.dir.v, q.dir.u) - a0) * 180) / Math.PI : 0, c: s0.p };
  });
}
