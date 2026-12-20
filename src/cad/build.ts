/**
 * Aufbau des Volumenkörpers im CAD-Kern (OpenCascade über replicad).
 * Läuft im Hintergrund-Thread (Web Worker) und in den Tests unter Node.
 *
 * Alle Körper sind exakte B-Rep-Volumen (Ebenen, Zylinder, Kegel, Tori); Dreiecksnetze entstehen
 * erst für Anzeige und STL-Export.
 */
import { EdgeFinder, Plane, draw, measureShapeSurfaceProperties, measureShapeVolumeProperties, getOC, getFont, drawText, makeHelix, genericSweep, assembleWire, makeLine, drawCircle, drawRoundedRectangle, makeBox, makeCylinder, type Drawing, type Shape3D } from "replicad";
import { kindOf, type BaseSpec, type HoleSpec } from "./base";
import { tiltedDrillDir } from "./tilt";
import { fontSizeFor, missingChars } from "./textFont";
import { cachedImport, importKey } from "./importBody";
import { axisEndNames, parseAxis, threadProfile, threadSize } from "./threads";
import type { Font } from "opentype.js";
import { activeRegions, closedShapes, regionIds } from "./regions";
import { planeFeatureLabel, planeFrame, resolveSketchPlane, sketchFrame, sketchPlaneLabel, type FaceFrame, EDGE_SET_LABEL, ExprError, evalExpr, evalParameters, resolveEdgeRef, type Feature3D, type Model3D, type SketchFeature } from "./model3d";

type Box3 = [[number, number, number], [number, number, number]];
export interface FeatureStatus { id: string; ok: boolean; message: string; warnings: string[] }
export interface BuildResult {
  shape: Shape3D | null;
  status: FeatureStatus[];
  paramValues: Record<string, number>;
  paramErrors: Record<string, string>;
  /** Lage des Körpers: Unterseite/Oberseite (Extrusion) */
  zTop: number; zBottom: number;
  /** Hüllquader des Grundkörpers (Bezug für Skizzenflächen) */
  baseBox: Box3 | null;
  /** je Schritt die Flächen des fertigen Körpers, die dieser Schritt erzeugt hat (Flächen-IDs = hashCode) */
  featureFaces: Record<string, number[]>;
  /** Hilfsebenen (Schritt „Ebene“): Koordinatensystem je Schritt-ID */
  planes: Record<string, FaceFrame>;
  /** Anzahl der aus dem Zwischenspeicher übernommenen Schritte (nur zur Kontrolle) */
  reused: number;
}

/**
 * Geometrische Kennung einer Fläche: Ebene = Normale + Abstand, Zylinder = Achse + Radius.
 * Bleibt gleich, wenn ein späterer Schritt die Fläche nur beschneidet (z. B. Bohrung in der Oberseite).
 * Andere Flächenarten: eigene Kennung (hashCode).
 */
function faceSig(face: any, oc: any): string {
  const r = (x: number) => (Math.round(x * 1e4) / 1e4 + 0).toFixed(4);
  const canon = (d: [number, number, number]): [number, number, number] => {
    const k = [0, 1, 2].find((i) => Math.abs(d[i]) > 1e-9) ?? 0;
    return d[k] < 0 ? [-d[0], -d[1], -d[2]] : d;
  };
  try {
    const g = face.geomType as string;
    if (g === "PLANE" || g === "CYLINDRE") {
      const a = new oc.BRepAdaptor_Surface(face.wrapped, false);
      try {
        if (g === "PLANE") {
          const ax = a.Plane().Axis(); const d = ax.Direction(), q = ax.Location();
          const n = canon([d.X(), d.Y(), d.Z()]);
          return `P:${n.map(r).join(",")}:${r(n[0] * q.X() + n[1] * q.Y() + n[2] * q.Z())}`;
        }
        const c = a.Cylinder(); const ax = c.Axis(); const d = ax.Direction(), q = ax.Location();
        const n = canon([d.X(), d.Y(), d.Z()]);
        const t = n[0] * q.X() + n[1] * q.Y() + n[2] * q.Z();
        return `C:${n.map(r).join(",")}:${[q.X() - t * n[0], q.Y() - t * n[1], q.Z() - t * n[2]].map(r).join(",")}:${r(c.Radius())}`;
      } finally { a.delete?.(); }
    }
  } catch { /* Kennung über hashCode */ }
  return `H:${face.hashCode}`;
}

/** Anzahl der Volumenkörper in einer Form (1 = zusammenhängend). */
function solidCount(s: Shape3D): number {
  const w = (s as unknown as { wrapped: { ShapeType(): { value: number } } }).wrapped;
  const t = w.ShapeType().value;
  if (t === 2) return 1; // TopAbs_SOLID
  return ((s as unknown as { solids?: unknown[] }).solids ?? []).length || (t === 1 ? 1 : 0);
}

/** Skizzenkörper: Elemente der Skizze auf der Fläche, als Prisma nach außen (Aufsetzen) oder innen (Ausschneiden). */
/** Elemente einer Skizze (Rechtecke, Kreise) zu einer gemeinsamen Zeichnung vereinigen. */
function shapesDrawing(shapes: SketchFeature["shapes"], v: (e: string) => number): Drawing {
  if (!shapes.length) throw new Error("Die Skizze ist leer – Rechteck oder Kreis hinzufügen.");
  let dr: Drawing | null = null;
  shapes.forEach((sh, i) => {
    const x = sh.kind === "poly" ? 0 : v(sh.x), y = sh.kind === "poly" ? 0 : v(sh.y);
    let d: Drawing;
    if (sh.kind === "poly") {
      const raw = (sh.pts ?? []).map((p, j) => {
        const px = v(p.x), py = v(p.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) throw new ExprError(`Kontur (Element ${i + 1}), Punkt ${j + 1}: Wert fehlt`);
        return [px, py] as [number, number];
      });
      // doppelte Punkte (auch letzter = erster) entfernen
      const pts = raw.filter((p, j) => { const q = raw[(j + 1) % raw.length]; return j === raw.length - 1 ? Math.hypot(p[0] - raw[0][0], p[1] - raw[0][1]) > 1e-9 : Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; });
      if (!sh.closed) throw new ExprError(`Element ${i + 1}: Die Kontur ist nicht geschlossen – nur geschlossene Konturen ergeben einen Körper. Bitte „Kontur schließen“.`);
      if (pts.length < 3) throw new ExprError(`Element ${i + 1}: Eine Kontur braucht mindestens 3 Punkte.`);
      const si = polySelfIntersects(pts);
      if (si) throw new ExprError(`Element ${i + 1}: Die Kontur überschneidet sich selbst (Linie ${si[0] + 1} und ${si[1] + 1}).`);
      // Radien/Fasen an den Ecken (Index wie sh.pts); doppelte Punkte wurden oben entfernt
      const keep = raw.map((p, j) => pts.includes(p) ? j : -1).filter((j) => j >= 0);
      const corners = keep.map((j, k) => {
        const c = sh.corners?.[j];
        if (!c || !c.size.trim()) return null;
        const size = v(c.size);
        if (!(size > 0)) throw new ExprError(`Kontur (Element ${i + 1}), Ecke ${j + 1}: ${c.type === "radius" ? "Radius" : "Fase"} muss größer als 0 sein`);
        return { type: c.type, size, k };
      });
      d = polyWithCorners(pts, corners, i) as unknown as Drawing;
    } else if (sh.kind === "text") {
      const txt = (sh.text ?? "").replace(/\s+$/, "");
      if (!txt.trim()) throw new ExprError(`Element ${i + 1}: Der Text fehlt.`);
      const hh = v(sh.h);
      if (!(hh > 0)) throw new ExprError(`Element ${i + 1}: Schrifthöhe muss größer als 0 sein`);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new ExprError(`Element ${i + 1}: Lage des Textes fehlt`);
      const font = getFont() as unknown as Font | undefined;
      if (!font) throw new Error("Die Schrift für den Text ist noch nicht geladen.");
      const miss = missingChars(font, txt);
      if (miss.length) throw new ExprError(`Element ${i + 1}: Diese Zeichen gibt es in der Schrift nicht: ${miss.join(" ")}`);
      d = drawText(txt, { fontSize: fontSizeFor(font, hh) }).translate(x, y);
    } else if (sh.kind === "circle") {
      const dia = v(sh.d);
      if (!(dia > 0)) throw new ExprError(`Element ${i + 1}: Durchmesser muss größer als 0 sein`);
      d = drawCircle(dia / 2).translate(x, y);
    } else {
      const w = v(sh.w), h = v(sh.h), r = sh.r.trim() ? v(sh.r) : 0;
      if (!(w > 0 && h > 0)) throw new ExprError(`Element ${i + 1}: Breite und Höhe müssen größer als 0 sein`);
      if (r < 0 || r * 2 > Math.min(w, h) + 1e-9) throw new ExprError(`Element ${i + 1}: Eckenradius zu groß`);
      d = drawRoundedRectangle(w, h, r > 0 ? r : 0).translate(x, y);
    }
    dr = dr ? dr.fuse(d) : d;
  });
  return dr as unknown as Drawing;
}

/**
 * Geschlossenes Polygon mit Radien/Fasen an einzelnen Ecken zeichnen. Radius: Kreisbogen tangential an
 * beide Linien (Rückversatz R / tan(θ/2)); Fase: gleiche Schenkellänge auf beiden Linien.
 */
function polyWithCorners(pts: [number, number][], corners: ({ type: "radius" | "chamfer"; size: number } | null)[], el: number) {
  const n = pts.length;
  type C = { inP: [number, number]; outP: [number, number]; mid: [number, number] | null; d: number };
  const cs: C[] = pts.map((P, i) => {
    const c = corners[i];
    const A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
    if (!c) return { inP: P, outP: P, mid: null, d: 0 };
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    const u1 = [(A[0] - P[0]) / la, (A[1] - P[1]) / la], u2 = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
    const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (th < 1e-3 || Math.PI - th < 1e-3) throw new ExprError(`Kontur (Element ${el + 1}), Ecke ${i + 1}: gerade Linie – dort ist kein ${c.type === "radius" ? "Radius" : "Fase"} möglich`);
    const d = c.type === "chamfer" ? c.size : c.size / Math.tan(th / 2);
    const inP: [number, number] = [P[0] + u1[0] * d, P[1] + u1[1] * d];
    const outP: [number, number] = [P[0] + u2[0] * d, P[1] + u2[1] * d];
    let mid: [number, number] | null = null;
    if (c.type === "radius") {
      const bx = u1[0] + u2[0], by = u1[1] + u2[1], bl = Math.hypot(bx, by);
      const b = [bx / bl, by / bl];
      const cd = c.size / Math.sin(th / 2);
      mid = [P[0] + b[0] * (cd - c.size), P[1] + b[1] * (cd - c.size)];
    }
    return { inP, outP, mid, d };
  });
  // Platz auf jeder Linie prüfen
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const len = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
    if (cs[i].d + cs[j].d > len + 1e-9) throw new ExprError(`Kontur (Element ${el + 1}): Radius/Fase an Ecke ${i + 1} oder ${j + 1} ist zu groß für die Linie dazwischen`);
  }
  // Start in der Mitte der ersten Linie, dann jede Ecke (1 … n-1, 0), zurück zum Start
  const s0: [number, number] = [(cs[0].outP[0] + cs[1 % n].inP[0]) / 2, (cs[0].outP[1] + cs[1 % n].inP[1]) / 2];
  let pen = draw(s0);
  const same = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
  let cur = s0;
  for (let k = 1; k <= n; k++) {
    const c = cs[k % n];
    if (!same(cur, c.inP)) { pen = pen.lineTo(c.inP); cur = c.inP; }
    if (c.d > 0) {
      pen = c.mid ? pen.threePointsArcTo(c.outP, c.mid) : pen.lineTo(c.outP);
      cur = c.outP;
    }
  }
  return pen.close();
}

/** Schneiden sich zwei nicht benachbarte Linien eines geschlossenen Polygons? Liefert deren Nummern. */
export function polySelfIntersects(p: [number, number][]): [number, number] | null {
  const n = p.length;
  const cr = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a: number[], b: number[], c: number[]) => Math.min(a[0], b[0]) - 1e-9 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-9;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n];
    const d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
    if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return [i, j];
    if ((Math.abs(d1) <= 1e-9 && on(c, d, a)) || (Math.abs(d2) <= 1e-9 && on(c, d, b)) || (Math.abs(d3) <= 1e-9 && on(a, b, c)) || (Math.abs(d4) <= 1e-9 && on(a, b, d))) return [i, j];
  }
  return null;
}

function sketchSolid(f: SketchFeature, v: (e: string) => number, box: Box3, kind: "plate" | "disc" | "shaft" | "solid" | "missing", ref: { x: number; y: number }, bodyBox: Box3): Shape3D {
  if (!f.shapes.length) throw new Error("Die Skizze ist leer – Rechteck oder Kreis hinzufügen.");
  const regions = activeRegions(f);
  const own = f.shapes.filter((s) => !s.ref);
  if (!regions.length && !own.length && f.shapes.length) throw new ExprError("Bereich wählen: auf die Fläche oder in ein Element klicken, das extrudiert werden soll.");
  const fr = sketchFrame(f, v(f.level || "0"), box, kind, ref);
  const [[a0, b0, c0], [a1, b1, c1]] = bodyBox;
  const span = Math.hypot(a1 - a0, b1 - b0, c1 - c0) + 2 * BIG;
  let len: number, shift: number;
  if (f.planeRef) {
    // eigene Ebene (auch im Inneren): genau an der Ebene beginnen, Richtung frei wählbar
    const side = f.side ?? (f.operation === "add" ? "out" : "in");
    const L = f.operation === "cut" && f.through ? span : v(f.height);
    if (!(L > 0)) throw new ExprError(f.operation === "add" ? "Höhe muss größer als 0 sein" : "Tiefe muss größer als 0 sein");
    if (side === "both") { len = L; shift = -L / 2; }
    else { len = side === "out" ? L : -L; shift = 0; }
  } else if (f.operation === "add") {
    len = v(f.height);
    if (!(len > 0)) throw new ExprError("Höhe muss größer als 0 sein");
    shift = 0;
  } else {
    const dep = f.through ? span : v(f.height);
    if (!(dep > 0)) throw new ExprError("Tiefe muss größer als 0 sein");
    // Werkzeug beginnt BIG mm außerhalb, damit die Fläche sauber geschnitten wird
    len = -(dep + BIG); shift = BIG;
  }
  const o = fr.origin.map((c, k) => c + fr.normal[k] * shift) as [number, number, number];
  const prism = (shapes: SketchFeature["shapes"]) => ((shapesDrawing(shapes, v) as unknown as Drawing).sketchOnPlane(new Plane(o, fr.xDir, fr.normal)) as unknown as { extrude(h: number): Shape3D }).extrude(len);
  if (!regions.length) return prism(own);
  // Bereiche exakt: Schnitt der Elemente, in denen der Bereich liegt, minus alle anderen geschlossenen Elemente
  const closed = closedShapes(f.shapes);
  const one = new Map<string, Shape3D>();
  const get = (sh: SketchFeature["shapes"][number]) => { let p = one.get(sh.id); if (!p) { p = prism([sh]); one.set(sh.id, p); } return p; };
  let out: Shape3D | null = null;
  for (const key of regions) {
    const ids = new Set(regionIds(key));
    const ins = closed.filter((s) => ids.has(s.id));
    let r: Shape3D = get(ins[0]);
    for (const sh of ins.slice(1)) r = r.intersect(get(sh)) as Shape3D;
    for (const sh of closed) if (!ids.has(sh.id)) r = r.cut(get(sh)) as Shape3D;
    out = out ? (out.fuse(r) as Shape3D) : r;
  }
  return out!;
}

const BIG = 1; // Überstand der Werkzeugkörper (mm), damit Schnitte sauber durchgehen
const TIP_HALF_ANGLE = 59; // Bohrspitze 118° (übliche Bohrerspitze)

type OC = { BRepCheck_Analyzer: new (s: unknown, g?: boolean) => { IsValid(): boolean; delete(): void } };
let ocRef: OC | null = null;
export function setBuildOC(oc: unknown): void { ocRef = oc as OC; }

/** Geometrische Gültigkeit (BRepCheck). */
export function isValidSolid(s: Shape3D): boolean {
  if (!ocRef) return true;
  const a = new ocRef.BRepCheck_Analyzer((s as unknown as { wrapped: unknown }).wrapped, true);
  const ok = a.IsValid();
  a.delete();
  return ok;
}

/** Werkzeugkörper einer Bohrung (Halbprofil um die Bohrachse gedreht), Oberseite bei zTop. */
/** Querschnitt der Bohrung (Radius, Höhe) – Achse z, Fläche bei zTop, Körper darunter */
function holeProfile(h: HoleSpec, zTop: number, zBottom: number): [number, number][] {
  const r = h.d / 2;
  const top = zTop + BIG;
  const pts: [number, number][] = [];
  if (h.through) pts.push([0, zBottom - BIG], [r, zBottom - BIG]);
  else {
    const depth = h.depth as number;
    const zb = zTop - depth;
    const tip = r / Math.tan((((h.tip ?? 2 * TIP_HALF_ANGLE) / 2) * Math.PI) / 180);
    pts.push([0, zb - tip], [r, zb]);
  }
  if (h.cb) {
    const zc = zTop - h.cb.depth;
    pts.push([r, zc], [h.cb.d / 2, zc], [h.cb.d / 2, top]);
  } else if (h.cs) {
    const rs = h.cs.d / 2;
    const zc = zTop - (rs - r) / Math.tan((h.cs.angle / 2) * Math.PI / 180);
    pts.push([r, zc], [rs, zTop], [rs, top]);
  } else pts.push([r, top]);
  pts.push([0, top]);
  return pts;
}
export function holeTool(h: HoleSpec, zTop: number, zBottom: number): Shape3D {
  const pts = holeProfile(h, zTop, zBottom);
  let d = draw(pts[0]);
  for (const q of pts.slice(1)) d = d.lineTo(q);
  const solid = d.close().sketchOnPlane("XZ").revolve([0, 0, 1]) as Shape3D;
  return solid.translate(h.x, h.y, 0);
}
/** Bohrung auf einer beliebigen Fläche: Mitte bei (u, v) der Fläche, gebohrt gegen die Flächennormale */
function holeToolOn(h: HoleSpec, fr: FaceFrame, span: number, drill: [number, number, number] | null = null): Shape3D {
  const pts = holeProfile({ ...h, x: 0, y: 0 }, 0, -span);
  const c: [number, number, number] = [0, 1, 2].map((i) => fr.origin[i] + h.x * fr.xDir[i] + h.y * fr.yDir[i]) as [number, number, number];
  // Achse: gegen die Flächennormale bzw. schräg (Bohrung im Winkel); x = eine Richtung senkrecht zur Achse
  const n: [number, number, number] = drill ? [-drill[0], -drill[1], -drill[2]] : fr.normal;
  let x: [number, number, number] = fr.xDir;
  if (drill) {
    const k = x[0] * n[0] + x[1] * n[1] + x[2] * n[2];
    let q: [number, number, number] = [x[0] - k * n[0], x[1] - k * n[1], x[2] - k * n[2]];
    if (Math.hypot(...q) < 1e-6) { const y = fr.yDir, k2 = y[0] * n[0] + y[1] * n[1] + y[2] * n[2]; q = [y[0] - k2 * n[0], y[1] - k2 * n[1], y[2] - k2 * n[2]]; }
    const l = Math.hypot(...q);
    x = [q[0] / l, q[1] / l, q[2] / l];
  }
  // Zeichenebene durch die Achse: 2D-x = xDir, 2D-y = Flächennormale
  const N: [number, number, number] = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]];
  let d = draw(pts[0]);
  for (const q of pts.slice(1)) d = d.lineTo(q);
  return (d.close().sketchOnPlane(new Plane(c, x, N)) as unknown as { revolve(a: [number, number, number], o: { origin: [number, number, number] }): Shape3D }).revolve(n, { origin: c });
}

function boxTool(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): Shape3D {
  return makeBox([x0, y0, z0], [x1, y1, z1]) as unknown as Shape3D;
}

function slotTool(s: { start: { x: number; y: number }; end: { x: number; y: number }; width: number }, z0: number, h: number): Shape3D {
  const L = Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y);
  const ang = (Math.atan2(s.end.y - s.start.y, s.end.x - s.start.x) * 180) / Math.PI;
  const shape = L < 1e-9 ? drawCircle(s.width / 2) : drawRoundedRectangle(L + s.width, s.width, s.width / 2).rotate(ang, [0, 0]);
  return (shape.translate((s.start.x + s.end.x) / 2, (s.start.y + s.end.y) / 2).sketchOnPlane("XY", z0) as { extrude(h: number): Shape3D }).extrude(h);
}

/** Gerades Prisma aus einer geschlossenen Kontur, Ecken als echte Verrundung/Fase an der senkrechten Kante. */
function prism(points: { x: number; y: number }[], corners: ({ type: "chamfer" | "radius"; size: number } | null)[], z0: number, h: number, prefix: string, warnings: string[]): Shape3D {
  let d = draw([points[0].x, points[0].y]);
  for (const q of points.slice(1)) d = d.lineTo([q.x, q.y]);
  let shape = (d.close().sketchOnPlane("XY", z0) as { extrude(h: number): Shape3D }).extrude(h);
  corners.forEach((c, i) => {
    if (!c) return;
    const q = points[i];
    try {
      const finder = (e: any) => e.inDirection("Z").containsPoint([q.x, q.y, z0 + h / 2]);
      shape = c.type === "radius" ? shape.fillet(c.size, finder) : shape.chamfer(c.size, finder);
    } catch { warnings.push(`${prefix}Ecke E${i + 1}: ${c.type === "radius" ? "Radius" : "Fase"} ${c.size} mm lässt sich nicht erzeugen (zu groß?).`); }
  });
  return shape;
}

/** Grundkörper aus der 2D-Beschreibung. Wirft bei unlösbaren Fehlern; Teilfehler als Warnungen. */
export function buildBase(spec: BaseSpec, f: Extract<Feature3D, { type: "base" }>, vars: Record<string, number>, warnings: string[]): { shape: Shape3D; zTop: number; zBottom: number } {
  if (spec.kind === "missing") throw new Error("Angaben für den Grundkörper fehlen");
  if (spec.kind === "solid") {
    const v = (e: string) => evalExpr(e, vars);
    if (!(f.height ?? "").trim()) throw new ExprError("Höhe des Grundkörpers fehlt");
    const t = v(f.height!);
    if (!(t > 0)) throw new ExprError("Höhe muss größer als 0 sein");
    const dr = shapesDrawing(f.shapes ?? [], v);
    const zBottom = f.direction === "up" ? 0 : f.direction === "down" ? -t : -t / 2;
    const shape = (dr.sketchOnPlane("XY", zBottom) as unknown as { extrude(h: number): Shape3D }).extrude(t);
    if (solidCount(shape) > 1) warnings.push("Die Elemente der Grundskizze berühren sich nicht – es entstehen getrennte Körper.");
    return { shape, zTop: zBottom + t, zBottom };
  }
  if (spec.kind === "import") {
    const b = cachedImport(importKey(spec.name, spec.data));
    if (!b) throw new Error("Die Datei des Grundkörpers ist noch nicht geladen");
    warnings.push(...b.warnings);
    const shape = b.shape.clone() as Shape3D;
    const bb = shape.boundingBox.bounds as Box3;
    return { shape, zTop: bb[1][2], zBottom: bb[0][2] };
  }
  if (spec.kind === "plate") {
    const t = spec.t;
    const tMax = spec.tMax ?? t;
    const zBottom = f.direction === "up" ? 0 : f.direction === "down" ? -tMax : -tMax / 2;
    const zTop = zBottom + tMax;
    // Platte mit Stufen: Oberseite an der jeweiligen Stelle
    const topOf = (x: { top?: number }) => zBottom + (x.top ?? t);
    let shape = prism(spec.points, spec.corners, zBottom, t, "", warnings);
    for (const x of spec.extra ?? []) {
      try {
        if (x.mode === "add") shape = shape.fuse(prism(x.points, x.corners, zBottom, x.h ?? t, `${x.label}, `, warnings));
        else shape = shape.cut(prism(x.points, x.corners, zBottom - BIG, tMax + 2 * BIG, `${x.label}, `, warnings));
      } catch { warnings.push(`${x.label}: ${x.mode === "add" ? "Hinzufügen" : "Durchbruch"} fehlgeschlagen.`); }
    }
    for (const c of spec.cuts) {
      const z0 = c.depth === null ? zBottom - BIG : topOf(c) - c.depth;
      try { shape = shape.cut(boxTool(c.x0, c.y0, c.x1, c.y1, z0, zTop + BIG)); } catch { warnings.push(`${c.label}: Ausschnitt fehlgeschlagen.`); }
    }
    for (const s of spec.slots) {
      const z0 = s.depth === null ? zBottom - BIG : topOf(s) - s.depth;
      try { shape = shape.cut(slotTool(s, z0, zTop + BIG - z0)); } catch { warnings.push("Nut: Ausschnitt fehlgeschlagen."); }
    }
    for (const h of spec.holes) {
      try { shape = shape.cut(holeTool(h, topOf(h), zBottom)); } catch { warnings.push(`${h.label}: Bohrung fehlgeschlagen.`); }
    }
    return { shape, zTop, zBottom };
  }
  if (spec.kind === "shaft") {
    const angle = evalExpr(f.angle || "360", vars);
    if (!(angle > 0 && angle <= 360)) throw new ExprError("Drehwinkel muss zwischen 0 und 360° liegen");
    let d = draw([0, 0]);
    for (const s of spec.profile) d = s.k === "line" ? d.lineTo([s.x, s.y]) : d.threePointsArcTo([s.x, s.y], [s.mx, s.my]);
    let shape = (d.close().sketchOnPlane("XY") as { revolve(a: [number, number, number], o: { angle: number }): Shape3D }).revolve([1, 0, 0], { angle });
    for (const b of spec.bores) {
      const L = spec.length;
      const depth = b.through ? L + 2 * BIG : (b.depth as number) + BIG;
      const r = b.d / 2;
      // Profil in (Länge ab Stirnseite, Radius), danach an die richtige Seite gelegt
      const pts: [number, number][] = [[-BIG, 0]];
      if (b.sinkFlat) pts.push([-BIG, b.sinkFlat.d / 2], [b.sinkFlat.depth, b.sinkFlat.d / 2], [b.sinkFlat.depth, r]);
      else if (b.sinkCone) { const rs = b.sinkCone.d / 2; pts.push([-BIG, rs], [0, rs], [(rs - r) / Math.tan((b.sinkCone.angle * Math.PI) / 180), r]); }
      else pts.push([-BIG, r]);
      if (b.through) pts.push([depth, r], [depth, 0]);
      else { const tip = r / Math.tan((TIP_HALF_ANGLE * Math.PI) / 180); pts.push([b.depth as number, r], [(b.depth as number) + tip, 0]); }
      let pd = draw(pts[0]);
      for (const q of pts.slice(1)) pd = pd.lineTo(q);
      let tool = (pd.close().sketchOnPlane("XY") as { revolve(a: [number, number, number]): Shape3D }).revolve([1, 0, 0]);
      if (b.side === "right") tool = tool.mirror("YZ", [0, 0, 0]).translate(L, 0, 0);
      try { shape = shape.cut(tool); } catch { warnings.push(`Innenbohrung (${b.side === "left" ? "links" : "rechts"}): fehlgeschlagen.`); }
    }
    return { shape, zTop: spec.maxR, zBottom: -spec.maxR };
  }
  // Scheibe
  const t = spec.t;
  const zBottom = f.direction === "up" ? 0 : f.direction === "down" ? -t : -t / 2;
  const zTop = zBottom + t;
  let shape = makeCylinder(spec.R, t, [0, 0, zBottom], [0, 0, 1]) as unknown as Shape3D;
  const edgeOp = (e: { type: "chamfer" | "radius"; size: number } | null, r: number, z: number, what: string) => {
    if (!e) return;
    try {
      const finder = (x: any) => x.inPlane("XY", z).atDistance(r, [0, 0, z], 1e-3);
      shape = e.type === "radius" ? shape.fillet(e.size, finder) : shape.chamfer(e.size, finder);
    } catch { warnings.push(`${what}: ${e.type === "radius" ? "Radius" : "Fase"} lässt sich nicht erzeugen.`); }
  };
  // Außenkanten zuerst (bevor Abflachungen den Kreis unterbrechen)
  edgeOp(spec.edgeTop, spec.R, zTop, "Außenkante oben");
  edgeOp(spec.edgeBottom, spec.R, zBottom, "Außenkante unten");
  if (spec.flats.right !== null) shape = shape.cut(boxTool(spec.flats.right, -spec.R - BIG, spec.R + BIG, spec.R + BIG, zBottom - BIG, zTop + BIG));
  if (spec.flats.left !== null) shape = shape.cut(boxTool(-spec.R - BIG, -spec.R - BIG, -spec.flats.left, spec.R + BIG, zBottom - BIG, zTop + BIG));
  for (const s of spec.steps) {
    const z0 = s.side === "top" ? zTop - s.depth : zBottom - BIG;
    const h = s.depth + BIG;
    const ring = (makeCylinder(s.ro + (s.ro >= spec.R - 1e-9 ? BIG : 0), h, [0, 0, z0], [0, 0, 1]) as unknown as Shape3D).cut(makeCylinder(s.ri, h, [0, 0, z0], [0, 0, 1]) as unknown as Shape3D);
    try { shape = shape.cut(ring); } catch { warnings.push("Absatz: fehlgeschlagen."); }
  }
  if (spec.bore) {
    const b = spec.bore;
    let tool = makeCylinder(b.r, t + 2 * BIG, [0, 0, zBottom - BIG], [0, 0, 1]) as unknown as Shape3D;
    if (b.keyway) tool = tool.fuse(boxTool(-b.keyway.w / 2, 0, b.keyway.w / 2, b.keyway.top, zBottom - BIG, zTop + BIG));
    shape = shape.cut(tool);
    edgeOp(b.edgeTop, b.r, zTop, "Bohrungskante oben");
    edgeOp(b.edgeBottom, b.r, zBottom, "Bohrungskante unten");
  }
  for (const h of spec.holes) {
    try { shape = shape.cut(holeTool(h, zTop, zBottom)); } catch { warnings.push(`${h.label}: Bohrung fehlgeschlagen.`); }
  }
  return { shape, zTop, zBottom };
}

/**
 * Kanten für Verrundung/Fase auswählen. Gerade Kanten auf gekrümmten Flächen (Nahtlinien von Bohrungen,
 * tangentiale Übergänge an schon verrundeten Ecken) sind keine echten Körperkanten und werden ausgelassen.
 */
function edgeFinder(set: string, zTop: number, zBottom: number, shape: Shape3D, picked: [number, number, number][] = []) {
  if (set === "picked") {
    // angetippte Kanten: Kantenmitte stimmt mit dem gespeicherten Punkt überein
    const hit = ({ element }: { element: any }) => { const m = element.pointAt(0.5); return picked.some((q) => Math.hypot(m.x - q[0], m.y - q[1], m.z - q[2]) < 0.01); };
    return (e: any) => e.when(hit);
  }
  const soft: any[] = [];
  for (const f of shape.faces) if (f.geomType !== "PLANE") for (const e of f.edges) if (e.geomType === "LINE") soft.push(e);
  const sharp = ({ element }: { element: any }) => !soft.some((x) => x.isSame(element));
  return (e: any) => (set === "vertical" ? e.inDirection("Z") : set === "top" ? e.inPlane("XY", zTop) : set === "bottom" ? e.inPlane("XY", zBottom) : e).when(sharp);
}

/** Fehler des CAD-Kerns in eine verständliche Meldung übersetzen. */
function kernelMessage(e: unknown, f: Feature3D): string {
  if (e instanceof Error && e.message && !/WebAssembly|^\d+$|Standard_|BRep|StdFail/.test(e.message)) return e.message;
  if (f.type === "fillet" || f.type === "chamfer") return `Der CAD-Kern kann ${f.type === "fillet" ? "diese Verrundung" : "diese Fase"} nicht erzeugen – meist ist der Wert zu groß für die angrenzenden Flächen. Bitte kleiner wählen oder andere Kanten.`;
  if (f.type === "shell") return "Aushöhlen nicht möglich – meist ist die Wand zu dick oder ein Radius kleiner als die Wandstärke.";
  return "Der CAD-Kern konnte diesen Schritt nicht berechnen. Bitte die Werte prüfen.";
}

/** Werkzeugkörper eines Schritts (für Bohrung/Tasche und Muster). */
function toolOf(f: Feature3D, v: (e: string) => number, ref: { x: number; y: number }, zTop: number, zBottom: number, box: Box3, at: FaceFrame | null = null): Shape3D | null {
  if (f.type === "hole") {
    const d = v(f.diameter);
    if (!(d > 0)) throw new ExprError("Durchmesser muss größer als 0 sein");
    const cb = f.counterbore ? { d: v(f.counterbore.diameter), depth: v(f.counterbore.depth) } : null;
    if (cb && !(cb.d > d)) throw new ExprError("Senkungs-Ø muss größer als der Bohrungs-Ø sein");
    const depth = f.depthType === "blind" ? v(f.depth) : null;
    if (depth !== null && !(depth > 0)) throw new ExprError("Tiefe muss größer als 0 sein");
    let cs: { d: number; angle: number } | null = null;
    if (f.countersink) {
      cs = { d: v(f.countersink.diameter), angle: v(f.countersink.angle) };
      if (!(cs.d > d)) throw new ExprError("Senkungs-Ø muss größer als der Bohrungs-Ø sein");
      if (!(cs.angle > 0 && cs.angle < 180)) throw new ExprError("Senkwinkel zwischen 0° und 180°");
    } else if (f.edgeChamfer !== undefined && f.edgeChamfer !== null) {
      if (!f.edgeChamfer.trim()) throw new ExprError("Fasenbreite fehlt");
      const c = v(f.edgeChamfer);
      if (!(c > 0)) throw new ExprError("Fase muss größer als 0 sein");
      cs = { d: d + 2 * c, angle: 90 };
    }
    if ((cs && cb)) throw new ExprError("Nur eine Senkung je Bohrung (zylindrisch, Kegel oder Fase)");
    const tip = f.tipAngle && f.tipAngle.trim() ? v(f.tipAngle) : undefined;
    if (tip !== undefined && !(tip > 0 && tip < 180)) throw new ExprError("Spitzenwinkel zwischen 0° und 180°");
    if (f.threadDepth && f.threadDepth.trim()) {
      const td = v(f.threadDepth);
      if (!(td > 0)) throw new ExprError("Gewindetiefe muss größer als 0 sein");
      if (depth !== null && td > depth + 1e-9) throw new ExprError("Gewinde tiefer als die Bohrung");
    }
    if (f.at && at) {
      const [[a0, b0, c0], [a1, b1, c1]] = box;
      let drill: [number, number, number] | null = null;
      if (f.tilt) {
        if (!f.tilt.angle.trim()) throw new ExprError("Winkel der schrägen Bohrung fehlt");
        const r = tiltedDrillDir(at.normal, f.tilt, v(f.tilt.angle));
        if (typeof r === "string") throw new ExprError(r);
        drill = r;
      }
      return holeToolOn({ x: v(f.x), y: v(f.y), d, through: depth === null, depth, cb, cs, thread: f.thread, tip, label: f.name }, at, 2 * Math.hypot(a1 - a0, b1 - b0, c1 - c0) + 2, drill);
    }
    const face = f.face ?? "top";
    if (face === "top") return holeTool({ x: ref.x + v(f.x), y: ref.y + v(f.y), d, through: depth === null, depth, cb, cs, thread: f.thread, tip, label: f.name }, zTop, zBottom);
    // Seitenflächen: Bohrung zuerst senkrecht (Fläche bei z = 0, Körper darunter) aufbauen, dann drehen
    const [[x0, y0, z0], [x1, y1]] = box;
    const span = face === "front" || face === "back" ? y1 - y0 : x1 - x0;
    const tool = holeTool({ x: 0, y: 0, d, through: depth === null, depth, cb, cs, thread: f.thread, tip, label: f.name }, 0, -span);
    // x = waagrecht von links (aus Sicht vor der Fläche), y = Höhe ab Unterseite
    const u = v(f.x), h = z0 + v(f.y);
    if (face === "front") return tool.rotate(90, [0, 0, 0], [1, 0, 0]).translate(x0 + u, y0, h);
    if (face === "back") return tool.rotate(-90, [0, 0, 0], [1, 0, 0]).translate(x1 - u, y1, h);
    if (face === "left") return tool.rotate(-90, [0, 0, 0], [0, 1, 0]).translate(x0, y1 - u, h);
    return tool.rotate(90, [0, 0, 0], [0, 1, 0]).translate(x1, y0 + u, h);
  }
  if (f.type === "pocket") {
    const w = v(f.width), l = v(f.length), dep = v(f.depth), r = f.radius.trim() ? v(f.radius) : 0;
    if (!(w > 0 && l > 0 && dep > 0)) throw new ExprError("Breite, Länge und Tiefe müssen größer als 0 sein");
    if (r < 0 || r * 2 > Math.min(w, l) + 1e-9) throw new ExprError("Eckenradius zu groß");
    if (f.at && at) {
      const o: [number, number, number] = [0, 1, 2].map((i) => at.origin[i] - dep * at.normal[i]) as [number, number, number];
      const sk = drawRoundedRectangle(w, l, r > 0 ? r : 0).translate(v(f.x) + w / 2, v(f.y) + l / 2).sketchOnPlane(new Plane(o, at.xDir, at.normal)) as { extrude(h: number): Shape3D };
      return sk.extrude(dep + BIG);
    }
    const x = ref.x + v(f.x), y = ref.y + v(f.y);
    const sk = drawRoundedRectangle(w, l, r > 0 ? r : 0).translate(x + w / 2, y + l / 2).sketchOnPlane("XY", zTop - dep) as { extrude(h: number): Shape3D };
    return sk.extrude(dep + BIG);
  }
  return null;
}

/** Zwischenstand nach einem Schritt (für das Wiederverwenden unveränderter Schritte). */
interface StepState {
  key: string;
  /** Zwischenstand davor (nur gleiche Vorgeschichte darf übernommen werden) */
  prevKey: StepState | null;
  shape: Shape3D | null; zTop: number; zBottom: number; baseBox: Box3 | null;
  status: FeatureStatus;
  sig: { id: string; sigs: Set<string> } | null;
  tool: Shape3D | null;
  plane: FaceFrame | null;
  /** Bohrung/Tasche auf einer Fläche: deren Lage (für Muster) */
  frame?: FaceFrame | null;
}
/** Je Rechenkette (Modell, Zeichnungsansichten) die Zwischenstände des letzten Aufbaus. */
const stepCache = new Map<string, { ctx: string; steps: StepState[] }>();

/**
 * Kennung eines Schritts für den Zwischenspeicher: alle Eingaben ohne den Namen (der ändert die Geometrie nicht).
 * Wo ein Name in einer Meldung erscheint (Ebene einer Skizze, Quelle eines Musters), zählt er mit.
 */
function stepKey(f: Feature3D, m: Model3D): string {
  const { name: _name, ...rest } = f;
  const extra = f.type === "sketch" && f.planeRef ? m.features.find((x) => x.id === f.planeRef)?.name ?? "" : f.type === "pattern" ? m.features.find((x) => x.id === f.source)?.name ?? "" : "";
  return JSON.stringify([rest, extra]);
}

/**
 * Konstruktionsbaum berechnen. Fehlerhafte Schritte werden übersprungen und gemeldet;
 * der zuletzt gültige Körper bleibt erhalten. Schritte, deren Eingaben (und alle davor) seit dem letzten Aufbau
 * gleich geblieben sind, werden aus dem Zwischenspeicher übernommen – das Ergebnis ist dasselbe, nur schneller.
 */
export function buildModel(m: Model3D, spec: BaseSpec, builtin: Record<string, number>, baseWarnings: string[] = [], baseMissing: string[] = [], chain = "model"): BuildResult {
  const pr = evalParameters(m.parameters, builtin);
  const ctx = JSON.stringify([spec, builtin, pr.values, pr.errors, baseWarnings, baseMissing]);
  // eigene Kette zuerst; die Zeichnungsansichten können auch die Zwischenstände des Modells nutzen
  const chains = [stepCache.get(chain), chain !== "model" ? stepCache.get("model") : undefined].filter((c): c is { ctx: string; steps: StepState[] } => !!c && c.ctx === ctx);
  const newSteps: StepState[] = [];
  let reuse = true, reused = 0;
  const status: FeatureStatus[] = [];
  let shape: Shape3D | null = null;
  let zTop = 0, zBottom = 0;
  let baseBox: Box3 | null = null;
  const ref = spec.kind === "plate" ? spec.ref : { x: 0, y: 0 };
  const tools = new Map<string, Shape3D>();
  const toolFrames = new Map<string, FaceFrame>();
  const stepSigs: { id: string; sigs: Set<string> }[] = [];
  const planes: Record<string, FaceFrame> = {};
  let oc: any = null;
  try { oc = getOC(); } catch { oc = null; }
  const sigsOf = (sh: Shape3D) => new Set<string>((sh as any).faces.map((x: any) => faceSig(x, oc)));
  for (const [i, f] of m.features.entries()) {
    const key = stepKey(f, m);
    const old = reuse ? chains.map((c) => c.steps[i]).find((st) => st && st.key === key && (i === 0 || st.prevKey === newSteps[i - 1])) : undefined;
    if (old) {
      // unverändert: Zwischenstand übernehmen
      shape = old.shape; zTop = old.zTop; zBottom = old.zBottom; baseBox = old.baseBox;
      status.push(old.status);
      if (old.sig) stepSigs.push(old.sig);
      if (old.tool) tools.set(f.id, old.tool);
      if (old.plane) planes[f.id] = old.plane;
      if (old.frame) toolFrames.set(f.id, old.frame);
      newSteps.push(old);
      reused++;
      continue;
    }
    reuse = false;
    const nStatus = status.length, nSigs = stepSigs.length;
    computeStep(f);
    newSteps.push({ key, prevKey: newSteps[i - 1] ?? null, shape, zTop, zBottom, baseBox, status: status[nStatus], sig: stepSigs.length > nSigs ? stepSigs[stepSigs.length - 1] : null, tool: tools.get(f.id) ?? null, plane: planes[f.id] ?? null, frame: toolFrames.get(f.id) ?? null });
  }
  stepCache.set(chain, { ctx, steps: newSteps });

  function computeStep(f: Feature3D): void {
    const warnings: string[] = [];
    let info = "";
    if (f.suppressed) { status.push({ id: f.id, ok: true, message: "unterdrückt", warnings }); return; }
    const v = (e: string) => evalExpr(e, pr.values);
    try {
      if (f.type === "base") {
        if (baseMissing.length) throw new Error(baseMissing.join(" "));
        const b = buildBase(spec, f, pr.values, warnings);
        warnings.unshift(...baseWarnings);
        shape = b.shape; zTop = b.zTop; zBottom = b.zBottom;
        // geteilte Flächen zusammenfassen (z. B. Kreis: zwei halbe Mantelflächen → eine durchgehende)
        try { const u = shape.simplify(); if (isValidSolid(u)) shape = u; } catch { /* Form bleibt wie sie ist */ }
        baseBox = shape.boundingBox.bounds as Box3;
      } else {
        if (!shape) throw new Error("Kein Grundkörper vorhanden");
        let next: Shape3D = shape;
        if (f.type === "fillet" || f.type === "chamfer") {
          const val = v(f.type === "fillet" ? f.radius : f.size);
          if (!(val > 0)) throw new ExprError("Wert muss größer als 0 sein");
          if (spec.kind === "shaft" && f.edges !== "all" && f.edges !== "picked") throw new Error("Bei Rotationskörpern nur „alle Kanten“ möglich");
          const pts = f.edges === "picked" && baseBox ? (f.picked ?? []).map((r) => resolveEdgeRef(r, baseBox!)) : [];
          const finder = edgeFinder(f.edges, zTop, zBottom, shape, pts);
          const n = finder(new EdgeFinder()).find(shape).length;
          if (f.edges === "picked") {
            if (!pts.length) throw new Error("Noch keine Kanten gewählt – Kanten auf dem Teil antippen und übernehmen.");
            if (n < pts.length) throw new Error(`${pts.length - n} von ${pts.length} angetippten Kanten gibt es nicht mehr (Teil geändert?). Bitte die Kanten neu wählen.`);
          } else if (n === 0) throw new Error(`Keine passenden scharfen Kanten (${EDGE_SET_LABEL[f.edges]}) – z. B. sind die Ecken schon verrundet.`);
          info = `${EDGE_SET_LABEL[f.edges]} · ${n} ${n === 1 ? "Kante" : "Kanten"}`;
          next = f.type === "fillet" ? shape.fillet(val, finder) : shape.chamfer(val, finder);
        } else if (f.type === "hole" || f.type === "pocket") {
          if (spec.kind === "shaft") throw new Error("Bohrungen/Taschen von oben gibt es bei Wellen in dieser Stufe nicht");
          let at: FaceFrame | null = null;
          if (f.at) {
            if (!baseBox) throw new Error("Kein Grundkörper vorhanden");
            const lv = f.at.level.trim() ? v(f.at.level) : 0;
            at = sketchFrame(f.at, lv, baseBox, kindOf(spec), ref);
          }
          const tool = toolOf(f, v, ref, zTop, zBottom, shape.boundingBox.bounds as Box3, at)!;
          tools.set(f.id, tool);
          if (at) toolFrames.set(f.id, at);
          next = shape.cut(tool);
        } else if (f.type === "pattern") {
          const src = m.features.find((x) => x.id === f.source);
          if (!src) throw new Error("Bezugsschritt fehlt (gelöscht?)");
          const tool = tools.get(src.id);
          if (!tool) throw new Error(`Bezugsschritt „${src.name}“ ist fehlerhaft oder unterdrückt`);
          const copies: Shape3D[] = [];
          if (src.type === "groove" && (f.kind !== "rect" || Math.round(v(f.countY || "1")) !== 1)) throw new ExprError("Einstiche lassen sich nur als Reihe entlang der Welle vervielfachen (Anzahl in y = 1)");
          if (f.kind === "rect") {
            const nx = Math.round(v(f.countX)), ny = Math.round(v(f.countY));
            if (!(nx >= 1 && ny >= 1) || nx * ny < 2 || nx * ny > 400) throw new ExprError("Anzahl: 2 bis 400 Elemente");
            const dx = nx > 1 ? v(f.dx) : 0, dy = ny > 1 ? v(f.dy) : 0;
            const fr = toolFrames.get(src.id);
            const ux: [number, number, number] = fr ? fr.xDir : [1, 0, 0], uy: [number, number, number] = fr ? fr.yDir : [0, 1, 0];
            for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (i || j) copies.push(tool.clone().translate(i * dx * ux[0] + j * dy * uy[0], i * dx * ux[1] + j * dy * uy[1], i * dx * ux[2] + j * dy * uy[2]));
          } else {
            const fr = toolFrames.get(src.id);
            const n = Math.round(v(f.count)), ang = v(f.angle || "360");
            const cu = v(f.cx), cv = v(f.cy);
            const C: [number, number, number] = fr ? [0, 1, 2].map((i) => fr.origin[i] + cu * fr.xDir[i] + cv * fr.yDir[i]) as [number, number, number] : [ref.x + cu, ref.y + cv, 0];
            const A: [number, number, number] = fr ? fr.normal : [0, 0, 1];
            if (!(n >= 2 && n <= 400)) throw new ExprError("Anzahl: 2 bis 400 Elemente");
            const step = Math.abs(ang - 360) < 1e-9 ? 360 / n : ang / (n - 1);
            for (let k = 1; k < n; k++) copies.push(tool.clone().rotate(step * k, C, A));
          }
          // aufgesetzte Skizze (Absatz/Aufsatz) wird angefügt, alles andere ausgeschnitten
          const add = src.type === "sketch" && src.operation === "add";
          for (let k = 0; k < copies.length; k++) next = add ? next.fuse(copies[k]) : next.cut(copies[k]);
          info = `${copies.length + 1} Stück (mit allen Angaben von „${src.name}“)`;
        } else if (f.type === "groove") {
          if (spec.kind !== "shaft") throw new Error("Einstiche gibt es nur bei Wellen (Rotationskörpern)");
          const x = v(f.x), w = v(f.width), dep = v(f.depth);
          if (!(w > 0 && dep > 0)) throw new ExprError("Breite und Tiefe müssen größer als 0 sein");
          if (x < 0 || x + w > spec.length + 1e-9) throw new ExprError("Einstich liegt außerhalb der Welle");
          const rOut = radiusAt(spec, x, w);
          if (rOut === null) throw new Error("Einstich muss auf einem zylindrischen Absatz liegen");
          if (!(dep < rOut)) throw new ExprError("Einstich tiefer als der Radius");
          const ring = (draw([x, rOut - dep]).lineTo([x + w, rOut - dep]).lineTo([x + w, spec.maxR + BIG]).lineTo([x, spec.maxR + BIG]).close().sketchOnPlane("XY") as { revolve(a: [number, number, number]): Shape3D }).revolve([1, 0, 0]);
          // für Muster: Einstich entlang der Wellenachse vervielfachen
          tools.set(f.id, ring);
          toolFrames.set(f.id, { origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] });
          next = shape.cut(ring);
        } else if (f.type === "sketch") {
          if (!baseBox) throw new Error("Kein Grundkörper vorhanden");
          const fs = resolveSketchPlane(f, m, v, baseBox, kindOf(spec), ref);
          const tool = sketchSolid(fs, v, baseBox, kindOf(spec), ref, shape.boundingBox.bounds as Box3);
          // für Muster: Nut, Absatz oder Aufsatz aus der Skizze vervielfachen (in der Skizzenebene)
          tools.set(f.id, tool);
          toolFrames.set(f.id, sketchFrame(fs, v(fs.level || "0"), baseBox, kindOf(spec), ref));
          next = f.operation === "add" ? shape.fuse(tool) : shape.cut(tool);
          if (f.operation === "add" && solidCount(next) > solidCount(shape)) throw new Error("Der aufgesetzte Körper berührt das Teil nicht (schwebt) – Abstand zur Fläche oder Lage prüfen.");
          info = `${f.operation === "add" ? "Aufsetzen" : "Ausschneiden"} · ${sketchPlaneLabel(fs)} · ${f.shapes.length} ${f.shapes.length === 1 ? "Element" : "Elemente"}`;
        } else if (f.type === "thread") {
          const t = threadSize(f.size);
          if (!t) throw new Error("Gewindegröße wählen (z. B. M8).");
          const ax = parseAxis(f.axis), R = Number(f.cylR);
          if (!ax || !(R > 0)) throw new Error("Zylinderfläche fehlt – Fläche antippen und „Gewinde“ wählen.");
          const cyl = findCylinder(shape, ax, R, oc);
          if (!cyl) throw new Error("Die Zylinderfläche für das Gewinde gibt es nicht mehr (Teil geändert?). Bitte die Fläche neu antippen.");
          const internal = f.kind === "internal";
          const pr = threadProfile(t);
          if (internal) {
            if (2 * R >= t.d - 1e-6) throw new Error(`Bohrung Ø${fmtN(2 * R)} ist für ${t.name} zu groß – das Kernloch für ${t.name} ist etwa Ø${fmtN(pr.tapDrill)}.`);
            if (2 * R < pr.D1 - 0.3) throw new Error(`Bohrung Ø${fmtN(2 * R)} ist für ${t.name} zu klein – das Kernloch für ${t.name} ist etwa Ø${fmtN(pr.tapDrill)}.`);
          } else if (Math.abs(2 * R - t.d) > 0.5) throw new Error(`Zylinder Ø${fmtN(2 * R)} passt nicht zu ${t.name} (Nenndurchmesser ${fmtN(t.d)}).`);
          let a = cyl.t0, b = cyl.t1;
          const names = axisEndNames(ax.dir);
          if (f.lengthMode !== "full") {
            const L = v(f.length);
            if (!(L > 0)) throw new ExprError("Gewindelänge muss größer als 0 sein");
            if (L > b - a + 1e-6) throw new ExprError(`Gewindelänge ist länger als die Fläche (${fmtN(b - a)} mm)`);
            if (f.lengthMode === "start") b = a + L; else a = b - L;
          }
          next = threadOn(shape, t.d, t.P, R, internal, ax.p, ax.dir, a, b);
          info = `${t.name} × ${fmtN(b - a)} · ${internal ? "Innengewinde" : "Außengewinde"} · ${f.lengthMode === "full" ? "ganze Fläche" : `ab ${f.lengthMode === "start" ? names.start : names.end}`}`;
        } else if (f.type === "plane") {
          if (!baseBox) throw new Error("Kein Grundkörper vorhanden");
          planes[f.id] = planeFrame(f, v, baseBox, kindOf(spec), ref);
          info = `Hilfsebene · ${planeFeatureLabel(f)}`;
        } else if (f.type === "shell") {
          const th = v(f.thickness);
          if (!(th > 0)) throw new ExprError("Wandstärke muss größer als 0 sein");
          next = shape.shell(th, (x: any) => x.inPlane("XY", zTop));
        }
        if (!isValidSolid(next)) throw new Error("Ergebnis ist geometrisch ungültig – Schritt verworfen");
        shape = next;
      }
      status.push({ id: f.id, ok: true, message: info, warnings });
      if (oc && shape) { try { stepSigs.push({ id: f.id, sigs: sigsOf(shape) }); } catch { /* nur Anzeige */ } }
    } catch (e) {
      status.push({ id: f.id, ok: false, message: kernelMessage(e, f), warnings });
    }
  }
  // Flächen des fertigen Körpers dem Schritt zuordnen, in dem sie zuerst entstanden sind
  const featureFaces: Record<string, number[]> = {};
  if (oc && shape) {
    try {
      for (const fc of (shape as any).faces) {
        const sig = faceSig(fc, oc);
        const owner = stepSigs.find((st) => st.sigs.has(sig)) ?? stepSigs.at(-1);
        if (owner) (featureFaces[owner.id] ??= []).push(fc.hashCode);
      }
    } catch { /* nur Anzeige */ }
  }
  return { shape, status, paramValues: pr.values, paramErrors: pr.errors, zTop, zBottom, baseBox, featureFaces, planes, reused };
}

/** Radius der Welle über dem Bereich [x, x+w], wenn dort ein einziger Absatz liegt (sonst null). */
function radiusAt(spec: Extract<BaseSpec, { kind: "shaft" }>, x: number, w: number): number | null {
  // Profilpunkte mit gleichem Radius links und rechts des Bereichs suchen
  let prev = { x: 0, y: 0 };
  for (const s of spec.profile) {
    if (Math.abs(s.y - prev.y) < 1e-9 && s.y > 0 && prev.x <= x + 1e-9 && s.x >= x + w - 1e-9) return s.y;
    prev = { x: s.x, y: s.y };
  }
  return null;
}

const fmtN = (x: number) => (Math.round(x * 100) / 100).toLocaleString("de-DE");

/** Zylinderflächen mit gleicher Achse und gleichem Radius suchen; Bereich [t0, t1] entlang der Achse (ab ax.p). */
function findCylinder(shape: Shape3D, ax: { p: [number, number, number]; dir: [number, number, number] }, R: number, oc: any): { t0: number; t1: number } | null {
  if (!oc) return null;
  let t0 = Infinity, t1 = -Infinity, area = 0;
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const fc of (shape as any).faces) {
    if (fc.geomType !== "CYLINDRE") continue;
    const ad = new oc.BRepAdaptor_Surface(fc.wrapped, false);
    const cy = ad.Cylinder();
    const r = cy.Radius() as number;
    const a = cy.Axis(), d = a.Direction(), l = a.Location();
    const dir = [d.X(), d.Y(), d.Z()], p = [l.X(), l.Y(), l.Z()];
    cy.delete?.(); ad.delete?.();
    if (Math.abs(r - R) > 1e-3 || Math.abs(Math.abs(dot(dir, ax.dir)) - 1) > 1e-6) continue;
    const w = [p[0] - ax.p[0], p[1] - ax.p[1], p[2] - ax.p[2]];
    const along = dot(w, ax.dir);
    if (Math.hypot(w[0] - along * ax.dir[0], w[1] - along * ax.dir[1], w[2] - along * ax.dir[2]) > 1e-3) continue;
    for (const e of fc.edges) for (const q of [e.startPoint, e.endPoint]) {
      const t = dot([q.x - ax.p[0], q.y - ax.p[1], q.z - ax.p[2]], ax.dir);
      t0 = Math.min(t0, t); t1 = Math.max(t1, t);
    }
    const sp = measureShapeSurfaceProperties(fc);
    area += sp.area;
    (sp as { delete?: () => void }).delete?.();
  }
  // nur ganz herumgehende Zylinder (keine abgerundeten Ecken)
  return t1 - t0 > 1e-6 && area >= 0.99 * 2 * Math.PI * R * (t1 - t0) ? { t0, t1 } : null;
}

/**
 * Gewinde als echte Schraubenlinie (Grundprofil ISO 68-1, 60°): die Gewinderille wird als Profil entlang einer
 * Schraubenlinie gezogen, auf den Bereich [a, b] gekürzt und aus dem Körper geschnitten.
 * Außen: Rille zwischen den Zähnen (Kern d3, Zahnspitze P/8 breit). Innen: Rille in der Bohrungswand bis zum Nenndurchmesser.
 */
function threadOn(shape0: Shape3D, d: number, P: number, R: number, internal: boolean, p: [number, number, number], dir: [number, number, number], a: number, b: number): Shape3D {
  const len = b - a;
  // geteilte Flächen (z. B. zwei halbe Mantelflächen eines Kreises) zusammenfassen – sonst scheitert der Schnitt
  let shape = shape0;
  try { shape = shape0.simplify(); } catch { shape = shape0; }
  const H = (Math.sqrt(3) / 2) * P, tan30 = Math.tan(Math.PI / 6);
  const rMaj = d / 2;
  let rIn: number, rOut: number, half: (rx: number) => number;
  if (internal) {
    // Rille = Raum eines Bolzenzahns: am Nenndurchmesser P/8 breit, nach innen breiter
    rIn = R - 0.02 * P; rOut = rMaj;
    half = (rx) => P / 16 + (rMaj - rx) * tan30;
  } else {
    // Rille zwischen zwei Zähnen: am Nenndurchmesser 7P/8 breit, zum Kern d3 schmaler
    rIn = rMaj - (17 / 24) * H; rOut = Math.max(R, rMaj) + 0.05 * P;
    half = (rx) => (7 * P) / 16 - (rMaj - rx) * tan30;
  }
  if (!(2 * half(rIn) > 0 && 2 * half(rOut) < P)) throw new Error("Gewinde passt nicht zu diesem Durchmesser");
  // Sollwert des abgetragenen Volumens (Pappus): je mm Länge 2π ∫ r · Rillenbreite(r) dr / P über den Werkstoff
  const lo = internal ? R : rIn, hi = internal ? rMaj : Math.min(R, rMaj);
  let perMm = 0;
  for (let k = 0, n = 400; k < n; k++) { const rr = lo + ((k + 0.5) * (hi - lo)) / n; perMm += 2 * Math.PI * rr * 2 * half(rr) * ((hi - lo) / n); }
  const expected = (perMm / P) * len;
  const v0 = measureShapeVolumeProperties(shape).volume;
  // lokale z-Achse auf die Zylinderachse drehen und an den Anfang des Bereichs schieben
  const place = (s0: Shape3D): Shape3D => {
    let g = s0;
    const c = dir[2];
    if (c < 1 - 1e-12) {
      if (c < -1 + 1e-12) g = g.rotate(180, [0, 0, 0], [1, 0, 0]);
      else g = g.rotate((Math.acos(c) * 180) / Math.PI, [0, 0, 0], [-dir[1], dir[0], 0]);
    }
    return g.translate(p[0] + dir[0] * a, p[1] + dir[1] * a, p[2] + dir[2] * a);
  };
  // Der Boolesche Schnitt mit Schraubenflächen scheitert im CAD-Kern manchmal still – je nach Lage des Anfangs der
  // Schraubenlinie. Darum mehrere Lagen versuchen und das Ergebnis am Sollvolumen prüfen.
  for (const phi of [0, 0.3, 0.5, 0.7, 0.15]) {
    const z0 = -P * (1 + phi);
    const pts: [number, number, number][] = [[rIn, 0, z0 - half(rIn)], [rOut, 0, z0 - half(rOut)], [rOut, 0, z0 + half(rOut)], [rIn, 0, z0 + half(rIn)]];
    const wire = assembleWire(pts.map((q, i) => makeLine(q, pts[(i + 1) % pts.length])));
    const helix = makeHelix(P, len - z0 + P, rIn, [0, 0, z0], [0, 0, 1]);
    let groove = genericSweep(wire, helix, { frenet: true }) as Shape3D;
    groove = place(groove.intersect(makeCylinder(rOut + 1, len, [0, 0, 0], [0, 0, 1])));
    try {
      const out = shape.cut(groove);
      const removed = v0 - measureShapeVolumeProperties(out).volume;
      if (Math.abs(removed - expected) <= 0.02 * expected && isValidSolid(out)) return out;
    } catch { /* nächste Lage versuchen */ }
  }
  throw new Error("Das Gewinde konnte an dieser Fläche nicht sauber berechnet werden (CAD-Kern). Bitte Länge oder Fläche ändern.");
}
