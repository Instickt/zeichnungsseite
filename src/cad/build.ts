/**
 * Aufbau des Volumenkörpers im CAD-Kern (OpenCascade über replicad).
 * Läuft im Hintergrund-Thread (Web Worker) und in den Tests unter Node.
 *
 * Alle Körper sind exakte B-Rep-Volumen (Ebenen, Zylinder, Kegel, Tori); Dreiecksnetze entstehen
 * erst für Anzeige und STL-Export.
 */
import { EdgeFinder, Plane, draw, measureShapeSurfaceProperties, measureShapeVolumeProperties, getOC, drawCircle, drawRoundedRectangle, makeBox, makeCylinder, type Drawing, type Shape3D } from "replicad";
import { arcOf, arcPoint } from "../arcs";
import { kindOf, type BaseSpec, type HoleSpec } from "./base";
import { tiltedDrillDir } from "./tilt";
import { shapesDrawing } from "./sketchGeo";
export { polySelfIntersects } from "./sketchGeo";
import { cachedImport, importKey } from "./importBody";
import { axisEndNames, parseAxis, threadProfile, threadSize } from "./threads";
import { activeRegions, closedShapes, regionIds } from "./regions";
import { planeFeatureLabel, planeFrame, resolveSketchPlane, sketchFrame, sketchPlaneLabel, type FaceFrame, EDGE_SET_LABEL, ExprError, evalExpr, evalParameters, resolveEdgeRef, bodyName, makesBody, refsOf, type Feature3D, type Model3D, type SketchFeature } from "./model3d";
import { compoundOf, draftSolid, loftSolid, revolveSolid, ribSolid, solidsOf, sweepSolid, turnSolid, type SketchIn } from "./solids";
import { linePoints, pathCopies } from "./sketchDims";
import { pathShape } from "./regions";

type Box3 = [[number, number, number], [number, number, number]];
export interface FeatureStatus {
  id: string; ok: boolean; message: string; warnings: string[];
  /** Ursache liegt in diesem früheren Schritt (gelöscht, unterdrückt oder selbst fehlerhaft) */
  cause?: string;
}
/** Ein Körper des Teils; id = Schritt, der ihn erzeugt hat */
export interface BodyShape { id: string; shape: Shape3D }
/** Ein verwendeter Schritt fehlt, ist unterdrückt oder fehlerhaft */
class RefError extends ExprError { constructor(message: string, readonly cause: string) { super(message); } }
export interface BuildResult {
  /** ganzes Teil; bei mehreren Körpern als Verbund */
  shape: Shape3D | null;
  bodies: BodyShape[];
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
  /** Gewinde als Bild (Oberflächenmuster) statt ausmodellierter Schraubenlinie – schnell, wie in der Zeichnung nach Norm */
  cosmetics: ThreadCosmetic[];
}

/** Lage eines Gewindes für die Darstellung: Achse (Punkt + Richtung), Bereich [a, b] entlang der Achse, Fläche Radius R */
export interface ThreadCosmetic { id: string; p: [number, number, number]; dir: [number, number, number]; a: number; b: number; R: number; P: number; d: number; internal: boolean }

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
function prism(points: { x: number; y: number }[], corners: ({ type: "chamfer" | "radius"; size: number } | null)[], z0: number, h: number, prefix: string, warnings: string[], bulges?: number[]): Shape3D {
  let d = draw([points[0].x, points[0].y]);
  if (!bulges) for (const q of points.slice(1)) d = d.lineTo([q.x, q.y]);
  else points.forEach((a, i) => {
    // Bogenkanten als echte Kreisbögen (Zylinderflächen im Körper)
    const b = points[(i + 1) % points.length], g = arcOf(a, b, bulges[i] ?? 0);
    if (g) { const m = arcPoint(g, 0.5); d = d.threePointsArcTo([b.x, b.y], [m.x, m.y]); }
    else if (i < points.length - 1) d = d.lineTo([b.x, b.y]);
  });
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
    if (f.turn) {
      // Drehteil: Grundskizze um eine Achse in der Grundebene gedreht
      const fr: FaceFrame = { origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] };
      const sk = { f: { ...f, type: "sketch", face: "top", level: "0", operation: "add", through: false } as unknown as SketchFeature, fr };
      const shape = turnSolid(sk, f.turn, f.angle.trim() ? v(f.angle) : 360, false, v);
      const bb = shape.boundingBox.bounds as Box3;
      return { shape, zTop: bb[1][2], zBottom: bb[0][2] };
    }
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
    let shape = prism(spec.points, spec.corners, zBottom, t, "", warnings, spec.bulges);
    for (const x of spec.extra ?? []) {
      try {
        if (x.mode === "add") shape = shape.fuse(prism(x.points, x.corners, zBottom, x.h ?? t, `${x.label}, `, warnings, x.bulges));
        else shape = shape.cut(prism(x.points, x.corners, zBottom - BIG, tMax + 2 * BIG, `${x.label}, `, warnings, x.bulges));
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
    for (const g of spec.rings ?? []) {
      const ring = (makeCylinder(g.r + BIG, g.x1 - g.x0, [g.x0, 0, 0], [1, 0, 0]) as unknown as Shape3D).cut(makeCylinder(g.rg, g.x1 - g.x0, [g.x0, 0, 0], [1, 0, 0]) as unknown as Shape3D);
      try { shape = shape.cut(ring); } catch { warnings.push("Einstich: fehlgeschlagen."); }
    }
    for (const k of spec.keyways ?? []) {
      // Langloch-Körper in der Ebene XY, dann um die Wellenachse nach vorn (−y) gekippt
      const tool = slotTool({ start: { x: k.x0 + k.w / 2, y: 0 }, end: { x: k.x1 - k.w / 2, y: 0 }, width: k.w }, k.floor, spec.maxR + BIG - k.floor).rotate(90, [0, 0, 0], [1, 0, 0]);
      try { shape = shape.cut(tool); } catch { warnings.push("Passfedernut: Ausschnitt fehlgeschlagen."); }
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

/** Was ein Schritt am Teil geändert hat – für Muster und Spiegeln */
interface ToolUse { shape: Shape3D; add: boolean }
/** Zwischenstand nach einem Schritt (für das Wiederverwenden unveränderter Schritte). */
interface StepState {
  key: string;
  /** Zwischenstand davor (nur gleiche Vorgeschichte darf übernommen werden) */
  prevKey: StepState | null;
  bodies: BodyShape[]; zTop: number; zBottom: number; baseBox: Box3 | null;
  status: FeatureStatus;
  sig: { id: string; sigs: Set<string> } | null;
  cosmetic?: ThreadCosmetic | null;
  tool: ToolUse | null;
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
  // Namen verwendeter Schritte stehen in Meldungen, unterdrückt/aktiv entscheidet über das Ergebnis
  const extra = refsOf(f).map((id) => { const x = m.features.find((q) => q.id === id); return x ? [x.name, !!x.suppressed, m.bodies?.[id]?.name ?? ""] : null; });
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
  let bodies: BodyShape[] = [];
  let zTop = 0, zBottom = 0;
  let baseBox: Box3 | null = null;
  const ref = spec.kind === "plate" ? spec.ref : { x: 0, y: 0 };
  const tools = new Map<string, ToolUse>();
  const toolFrames = new Map<string, FaceFrame>();
  const stepSigs: { id: string; sigs: Set<string> }[] = [];
  const planes: Record<string, FaceFrame> = {};
  const cosmetics: ThreadCosmetic[] = [];
  let oc: any = null;
  try { oc = getOC(); } catch { oc = null; }
  const sigsOf = (bs: BodyShape[]) => new Set<string>(bs.flatMap((b) => (b.shape as any).faces.map((x: any) => `${b.id}|${faceSig(x, oc)}`)));
  for (const [i, f] of m.features.entries()) {
    const key = stepKey(f, m);
    const old = reuse ? chains.map((c) => c.steps[i]).find((st) => st && st.key === key && (i === 0 || st.prevKey === newSteps[i - 1])) : undefined;
    if (old) {
      // unverändert: Zwischenstand übernehmen
      bodies = old.bodies; zTop = old.zTop; zBottom = old.zBottom; baseBox = old.baseBox;
      status.push(old.status);
      if (old.sig) stepSigs.push(old.sig);
      if (old.tool) tools.set(f.id, old.tool);
      if (old.plane) planes[f.id] = old.plane;
      if (old.frame) toolFrames.set(f.id, old.frame);
      if (old.cosmetic) cosmetics.push(old.cosmetic);
      newSteps.push(old);
      reused++;
      continue;
    }
    reuse = false;
    const nStatus = status.length, nSigs = stepSigs.length, nCos = cosmetics.length;
    computeStep(f);
    newSteps.push({ cosmetic: cosmetics.length > nCos ? cosmetics[cosmetics.length - 1] : null, key, prevKey: newSteps[i - 1] ?? null, bodies, zTop, zBottom, baseBox, status: status[nStatus], sig: stepSigs.length > nSigs ? stepSigs[stepSigs.length - 1] : null, tool: tools.get(f.id) ?? null, plane: planes[f.id] ?? null, frame: toolFrames.get(f.id) ?? null });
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
        let shape = b.shape;
        zTop = b.zTop; zBottom = b.zBottom;
        // geteilte Flächen zusammenfassen (z. B. Kreis: zwei halbe Mantelflächen → eine durchgehende)
        try { const u = shape.simplify(); if (isValidSolid(u)) shape = u; } catch { /* Form bleibt wie sie ist */ }
        baseBox = shape.boundingBox.bounds as Box3;
        bodies = [{ id: f.id, shape }];
      } else {
        if (!bodies.length) throw new Error("Kein Grundkörper vorhanden");
        const own = targetBody(f);
        const shape = own.shape;
        // Ober-/Unterseite des bearbeiteten Körpers (Hauptkörper: wie bisher aus dem Grundkörper)
        const bb = own === bodies[0] ? null : (shape.boundingBox.bounds as Box3);
        const bTop = bb ? bb[1][2] : zTop, bBottom = bb ? bb[0][2] : zBottom;
        let next: Shape3D = shape;
        /** neuer Körper statt Änderung am vorhandenen */
        let fresh: Shape3D | null = null;
        /** Körper, die nach dem Schritt wegfallen (in einen anderen aufgegangen) */
        let gone: string[] = [];
        const place = (tool: Shape3D, use: { operation: "add" | "cut"; newBody?: boolean }): void => {
          tools.set(f.id, { shape: tool, add: use.operation === "add" });
          if (use.operation === "add" && use.newBody) { fresh = tool; return; }
          next = use.operation === "add" ? shape.fuse(tool) : shape.cut(tool);
          if (use.operation === "add" && solidCount(next) > solidCount(shape)) throw new Error("Der neue Körper berührt das Teil nicht (schwebt) – Lage prüfen oder „als eigener Körper“ wählen.");
          if (use.operation === "cut") checkCut(shape, next);
        };
        if (f.type === "fillet" || f.type === "chamfer") {
          const val = v(f.type === "fillet" ? f.radius : f.size);
          if (!(val > 0)) throw new ExprError("Wert muss größer als 0 sein");
          if (spec.kind === "shaft" && f.edges !== "all" && f.edges !== "picked") throw new Error("Bei Rotationskörpern nur „alle Kanten“ möglich");
          const pts = f.edges === "picked" && baseBox ? (f.picked ?? []).map((r) => resolveEdgeRef(r, baseBox!)) : [];
          const finder = edgeFinder(f.edges, bTop, bBottom, shape, pts);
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
          const tool = toolOf(f, v, ref, bTop, bBottom, shape.boundingBox.bounds as Box3, at)!;
          tools.set(f.id, { shape: tool, add: false });
          if (at) toolFrames.set(f.id, at);
          next = shape.cut(tool);
        } else if (f.type === "pattern") {
          const src = m.features.find((x) => x.id === f.source);
          if (!src) throw new RefError("Bezugsschritt fehlt (gelöscht?)", f.source);
          const use = tools.get(src.id);
          if (!use) throw new RefError(`Bezugsschritt „${src.name}“ ist fehlerhaft oder unterdrückt`, src.id);
          const tool = use.shape;
          const copies: Shape3D[] = [];
          if (src.type === "groove" && (f.kind !== "rect" || Math.round(v(f.countY || "1")) !== 1)) throw new ExprError("Einstiche lassen sich nur als Reihe entlang der Welle vervielfachen (Anzahl in y = 1)");
          if (f.kind === "path") {
            const p = sketchIn(f.path ?? "", "Bahn");
            const line = linePoints(pathShape(p.f), v);
            if (!line) throw new ExprError("Die Bahn hat noch keine vollständigen Maße.");
            const n = Math.round(v(f.count));
            if (!(n >= 2 && n <= 400)) throw new ExprError("Anzahl: 2 bis 400 Elemente");
            const gap = f.dx.trim() ? v(f.dx) : null;
            if (gap !== null && !(gap > 0)) throw new ExprError("Abstand muss größer als 0 sein");
            for (const k of pathCopies(line, n, gap, !!f.align)) {
              const fr = p.fr;
              const C = [0, 1, 2].map((i) => fr.origin[i] + k.c.u * fr.xDir[i] + k.c.v * fr.yDir[i]) as [number, number, number];
              let t = tool.clone();
              if (Math.abs(k.ang) > 1e-9) t = t.rotate(k.ang, C, fr.normal);
              copies.push(t.translate(k.du * fr.xDir[0] + k.dv * fr.yDir[0], k.du * fr.xDir[1] + k.dv * fr.yDir[1], k.du * fr.xDir[2] + k.dv * fr.yDir[2]));
            }
          } else if (f.kind === "rect") {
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
          const add = use.add;
          for (let k = 0; k < copies.length; k++) next = add ? next.fuse(copies[k]) : next.cut(copies[k]);
          if (add && solidCount(next) > solidCount(shape)) throw new Error("Mindestens eine Kopie berührt das Teil nicht (schwebt) – Anzahl oder Abstand prüfen.");
          tools.set(f.id, { shape: copies.length === 1 ? copies[0] : compoundOf(copies), add });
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
          tools.set(f.id, { shape: ring, add: false });
          toolFrames.set(f.id, { origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] });
          next = shape.cut(ring);
        } else if (f.type === "sketch") {
          if (!baseBox) throw new Error("Kein Grundkörper vorhanden");
          const fs = resolveSketchPlane(f, m, v, baseBox, kindOf(spec), ref);
          if (f.profileOnly) {
            // Vorlage: kein eigener Körper, nur prüfen, ob schon etwas gezeichnet ist
            if (!f.shapes.some((x) => !x.ref)) throw new Error("Die Skizze ist leer – Profil oder Linie zeichnen.");
            status.push({ id: f.id, ok: true, message: `Vorlage · ${sketchPlaneLabel(fs)} · ${f.shapes.length} ${f.shapes.length === 1 ? "Element" : "Elemente"}`, warnings });
            return;
          }
          const tool = sketchSolid(fs, v, baseBox, kindOf(spec), ref, shape.boundingBox.bounds as Box3);
          // für Muster: Nut, Absatz oder Aufsatz aus der Skizze vervielfachen (in der Skizzenebene)
          tools.set(f.id, { shape: tool, add: f.operation === "add" });
          toolFrames.set(f.id, sketchFrame(fs, v(fs.level || "0"), baseBox, kindOf(spec), ref));
          if (f.operation === "add" && f.newBody) fresh = tool;
          else next = f.operation === "add" ? shape.fuse(tool) : shape.cut(tool);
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
          // Gewinde nur als Bild auf der Fläche (kein Ausmodellieren der Schraubenlinie: das dauerte sehr lange)
          cosmetics.push({ id: f.id, p: ax.p, dir: ax.dir, a, b, R, P: t.P, d: t.d, internal });
          info = `${t.name} × ${fmtN(b - a)} · ${internal ? "Innengewinde" : "Außengewinde"} · ${f.lengthMode === "full" ? "ganze Fläche" : `ab ${f.lengthMode === "start" ? names.start : names.end}`}`;
        } else if (f.type === "plane") {
          if (!baseBox) throw new Error("Kein Grundkörper vorhanden");
          planes[f.id] = planeFrame(f, v, baseBox, kindOf(spec), ref);
          info = `Hilfsebene · ${planeFeatureLabel(f)}`;
        } else if (f.type === "shell") {
          const th = v(f.thickness);
          if (!(th > 0)) throw new ExprError("Wandstärke muss größer als 0 sein");
          next = shape.shell(th, (x: any) => x.inPlane("XY", bTop));
        }
        else if (f.type === "revolve") {
          const p = sketchIn(f.profile, "Profil");
          place(revolveSolid(f, p, v), f);
          toolFrames.set(f.id, p.fr);
          info = `${useLabel(f)} · ${Math.round(Math.min(360, f.angle.trim() ? v(f.angle) : 360) * 100) / 100}° um ${f.axis.at === "line" ? "gezeichnete Linie" : `Achse (${f.axis.at === "u0" || f.axis.at === "bottom" || f.axis.at === "top" ? "waagrecht" : "senkrecht"})`} · „${p.f.name}“`;
        } else if (f.type === "sweep") {
          const p = sketchIn(f.path, "Bahn");
          const pr = f.shape === "sketch" ? sketchIn(f.profile, "Profil") : null;
          if (pr && pr.f.id === p.f.id) throw new ExprError("Profil und Bahn müssen zwei verschiedene Skizzen sein.");
          place(sweepSolid(f, p, pr, v), f);
          toolFrames.set(f.id, p.fr);
          info = `${useLabel(f)} · entlang „${p.f.name}“`;
        } else if (f.type === "loft") {
          const ps = f.profiles.map((id) => sketchIn(id, "Profil"));
          place(loftSolid(f, ps, v), f);
          toolFrames.set(f.id, ps[0].fr);
          info = `${useLabel(f)} · ${ps.length} Profile`;
        } else if (f.type === "rib") {
          const p = sketchIn(f.line, "Linie");
          place(ribSolid(f, p, shape, v), { operation: "add" });
          toolFrames.set(f.id, p.fr);
          info = `${f.kind === "rib" ? "Rippe" : "Steg"} · Dicke ${fmtN(v(f.thickness))}`;
        } else if (f.type === "draft") {
          if (!baseBox) throw new Error("Kein Grundkörper vorhanden");
          const r = draftSolid(f, shape, bTop, bBottom, baseBox, v, oc);
          next = r.shape;
          info = `${fmtN(v(f.angle))}° · ${r.count} ${r.count === 1 ? "Fläche" : "Flächen"} · ${f.neutral === "bottom" ? "unten" : "oben"} maßhaltig`;
        } else if (f.type === "mirror") {
          const pl = mirrorPlane(f, v);
          const flip = (x: Shape3D) => x.clone().mirror(new Plane(pl.origin, null, pl.normal)) as Shape3D;
          if (f.scope === "body") {
            const t = flip(shape);
            place(t, { operation: "add", newBody: f.newBody });
            info = `ganzer Körper · ${pl.label}`;
          } else {
            if (!f.sources.length) throw new ExprError("Noch nichts zum Spiegeln gewählt.");
            const add: Shape3D[] = [], cut: Shape3D[] = [];
            for (const id of f.sources) {
              const x = m.features.find((q) => q.id === id), t = tools.get(id);
              if (!x) throw new RefError("Ein gespiegelter Schritt fehlt (gelöscht?)", id);
              if (!t) throw new RefError(`„${x.name}“ lässt sich nicht spiegeln – der Schritt ist fehlerhaft, unterdrückt oder verändert nur Kanten.`, id);
              (t.add ? add : cut).push(flip(t.shape));
            }
            for (const t of add) next = next.fuse(t);
            if (add.length && solidCount(next) > solidCount(shape)) throw new Error("Das Spiegelbild berührt das Teil nicht (schwebt) – Spiegelebene prüfen.");
            for (const t of cut) next = next.cut(t);
            info = `${f.sources.length} ${f.sources.length === 1 ? "Schritt" : "Schritte"} · ${pl.label}`;
            const all = [...add, ...cut];
            if (!add.length || !cut.length) tools.set(f.id, { shape: all.length === 1 ? all[0] : compoundOf(all), add: !!add.length });
          }
        } else if (f.type === "combine") {
          if (!f.tools.length) throw new ExprError("Zweiten Körper wählen.");
          for (const id of f.tools) {
            if (id === f.target) throw new ExprError("Ein Körper lässt sich nicht mit sich selbst verrechnen.");
            const t = bodyOf(id).shape;
            next = f.op === "union" ? next.fuse(t) : f.op === "subtract" ? next.cut(t) : (next.intersect(t) as Shape3D);
          }
          if (!solidCount(next)) throw new Error(f.op === "intersect" ? "Die Körper überschneiden sich nicht – es bliebe nichts übrig." : "Vom Körper bliebe nichts übrig.");
          if (f.op === "union" && solidCount(next) > 1) warnings.push("Die vereinigten Körper berühren sich nicht überall – sie zählen als ein Körper, bestehen aber aus getrennten Stücken.");
          if (!f.keep) gone = f.tools;
          info = `„${bodyName(m, f.target)}“ ${f.op === "union" ? "+" : f.op === "subtract" ? "−" : "∩"} ${f.tools.map((id) => `„${bodyName(m, id)}“`).join(", ")}`;
        }
        if (!isValidSolid(fresh ?? next)) throw new Error("Ergebnis ist geometrisch ungültig – Schritt verworfen");
        bodies = bodies.filter((b) => !gone.includes(b.id)).map((b) => (b === own && next !== shape ? { id: b.id, shape: next } : b));
        if (fresh) bodies = [...bodies, { id: f.id, shape: fresh }];
      }
      status.push({ id: f.id, ok: true, message: info, warnings });
      if (oc && bodies.length) { try { stepSigs.push({ id: f.id, sigs: sigsOf(bodies) }); } catch { /* nur Anzeige */ } }
    } catch (e) {
      tools.delete(f.id);
      status.push({ id: f.id, ok: false, message: kernelMessage(e, f), warnings, ...(e instanceof RefError ? { cause: e.cause } : {}) });
    }
  }

  /** Körper, an dem ein Schritt arbeitet */
  function bodyOf(id: string): BodyShape {
    const b = bodies.find((x) => x.id === id);
    if (b) return b;
    const src = m.features.find((x) => x.id === id);
    const used = m.features.find((x) => x.type === "combine" && !x.suppressed && !x.keep && x.tools.includes(id));
    throw new RefError(!src || !makesBody(src) ? "Den Körper für diesen Schritt gibt es nicht mehr." : used ? `Körper „${bodyName(m, id)}“ ist in „${used.name}“ aufgegangen.` : `Körper „${bodyName(m, id)}“ ist nicht vorhanden (Schritt fehlerhaft oder unterdrückt).`, id);
  }
  function targetBody(f: Feature3D): BodyShape {
    if (f.type === "combine") { if (!f.target) throw new ExprError("Ersten Körper wählen."); return bodyOf(f.target); }
    return f.body ? bodyOf(f.body) : bodies[0];
  }
  /** Vorlage-Skizze eines früheren Schritts mit ihrer Lage */
  function sketchIn(id: string, what: string): SketchIn {
    if (!id) throw new ExprError(`${what} wählen: eine Skizze dafür angeben.`);
    const x = m.features.find((q) => q.id === id);
    if (!x || x.type !== "sketch") throw new RefError(`${what}: Die Skizze gibt es nicht mehr (gelöscht?).`, id);
    if (x.suppressed) throw new RefError(`${what}: „${x.name}“ ist unterdrückt.`, id);
    const st = status.find((q) => q.id === id);
    if (!st) throw new RefError(`${what}: „${x.name}“ steht im Baum erst nach diesem Schritt.`, id);
    if (!st.ok) throw new RefError(`${what}: „${x.name}“ ist fehlerhaft – ${st.message}`, id);
    const vv = (e: string) => evalExpr(e, pr.values);
    const fs = resolveSketchPlane(x, m, vv, baseBox!, kindOf(spec), ref);
    return { f: fs, fr: sketchFrame(fs, vv(fs.level || "0"), baseBox!, kindOf(spec), ref) };
  }
  function mirrorPlane(f: Extract<Feature3D, { type: "mirror" }>, v: (e: string) => number): { origin: [number, number, number]; normal: [number, number, number]; label: string } {
    const [a, b] = baseBox!;
    if (f.plane === "ref") {
      const p = f.planeRef ? planes[f.planeRef] : null;
      if (!p) throw new RefError("Die Spiegelebene gibt es nicht mehr oder sie ist fehlerhaft.", f.planeRef ?? "");
      return { origin: p.origin, normal: p.normal, label: `an „${m.features.find((x) => x.id === f.planeRef)?.name}“` };
    }
    if (f.plane === "face") {
      if (!f.at) throw new ExprError("Fläche für die Spiegelebene antippen.");
      const p = sketchFrame(f.at, f.at.level.trim() ? v(f.at.level) : 0, baseBox!, kindOf(spec), ref);
      return { origin: p.origin, normal: p.normal, label: `an ${sketchPlaneLabel(f.at)}` };
    }
    const k = f.plane === "x" ? 0 : f.plane === "y" ? 1 : 2;
    return { origin: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], normal: [0, 1, 2].map((i) => (i === k ? 1 : 0)) as [number, number, number], label: `an der Mitte ${["links/rechts", "vorn/hinten", "oben/unten"][k]}` };
  }

  const shape: Shape3D | null = !bodies.length ? null : bodies.length === 1 ? bodies[0].shape : compoundOf(bodies.map((b) => b.shape));
  // Flächen des fertigen Körpers dem Schritt zuordnen, in dem sie zuerst entstanden sind
  const featureFaces: Record<string, number[]> = {};
  if (oc && shape) {
    try {
      for (const b of bodies) for (const fc of (b.shape as any).faces) {
        const sig = `${b.id}|${faceSig(fc, oc)}`;
        const owner = stepSigs.find((st) => st.sigs.has(sig)) ?? stepSigs.at(-1);
        if (owner) (featureFaces[owner.id] ??= []).push(fc.hashCode);
      }
    } catch { /* nur Anzeige */ }
  }
  // Gewindebilder auf die Fläche kürzen, wie sie am Ende ist (z. B. später Radius oder Fase an der Kante)
  const shown: ThreadCosmetic[] = [];
  for (const c of cosmetics) {
    if (!shape || !oc) { shown.push(c); continue; }
    let cyl: { t0: number; t1: number } | null = null;
    try { cyl = findCylinder(shape, { p: c.p, dir: c.dir }, c.R, oc); } catch { cyl = null; }
    if (!cyl) continue; // Fläche gibt es nicht mehr
    const a2 = Math.max(c.a, cyl.t0), b2 = Math.min(c.b, cyl.t1);
    if (b2 - a2 > 1e-6) shown.push({ ...c, a: a2, b: b2 });
  }
  return { shape, bodies, status, paramValues: pr.values, paramErrors: pr.errors, zTop, zBottom, baseBox, featureFaces, planes, reused, cosmetics: shown };
}

const useLabel = (f: { operation: "add" | "cut"; newBody?: boolean }) => (f.operation === "cut" ? "Ausschneiden" : f.newBody ? "eigener Körper" : "Aufsetzen");
/** Ausschneiden ohne Wirkung melden (Werkzeug liegt neben dem Teil) und nichts übrig lassen verhindern. */
function checkCut(before: Shape3D, after: Shape3D): void {
  if (!solidsOf(after).length && !solidCount(after)) throw new Error("Vom Teil bliebe nichts übrig.");
  const a = measureShapeVolumeProperties(before), b = measureShapeVolumeProperties(after);
  const same = Math.abs(a.volume - b.volume) < 1e-6 * Math.max(1, a.volume);
  (a as { delete?: () => void }).delete?.(); (b as { delete?: () => void }).delete?.();
  if (same) throw new Error("Hier wird nichts ausgeschnitten – der Körper liegt neben dem Teil.");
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

