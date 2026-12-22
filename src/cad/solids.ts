/**
 * Körper aus Skizzen und Änderungen am ganzen Körper (läuft im CAD-Kern): Drehkörper, Bahnkörper, Übergang,
 * Rippe/Steg, Formschräge, Spiegelebene. Alles wird exakt gerechnet (B-Rep), nichts als Netz angenähert.
 * Lässt sich etwas nicht bauen, kommt eine verständliche Meldung statt eines geratenen Ergebnisses.
 */
import { Plane, cast, draw, drawCircle, drawRectangle, genericSweep, getOC, loft, makeVertex, measureDistanceBetween, measureShapeVolumeProperties, type Drawing, type Shape3D, type Wire } from "replicad";
import { closedShapes, pathShape, shapeRing, turnAxis2d } from "./regions";
import { alongLine, geoOf, linePoints, type UV } from "./sketchDims";
import { openPen, polyNumbers, shapesDrawing } from "./sketchGeo";
import { ExprError, resolveEdgeRef, type DraftFeature, type FaceFrame, type LoftFeature, type RevolveFeature, type RibFeature, type SketchFeature, type SketchShape, type SweepFeature, type TurnAxis } from "./model3d";

export type V3 = [number, number, number];
type Box3 = [V3, V3];
type Val = (e: string) => number;
/** Vorlage-Skizze mit ihrer Lage im Raum */
export interface SketchIn { f: SketchFeature; fr: FaceFrame }

const at3 = (fr: FaceFrame, u: number, v: number, n = 0): V3 => [0, 1, 2].map((i) => fr.origin[i] + u * fr.xDir[i] + v * fr.yDir[i] + n * fr.normal[i]) as V3;
const dir3 = (fr: FaceFrame, u: number, v: number): V3 => [0, 1, 2].map((i) => u * fr.xDir[i] + v * fr.yDir[i]) as V3;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const planeOf = (fr: FaceFrame, shift = 0) => new Plane(at3(fr, 0, 0, shift), fr.xDir, fr.normal);
const safe = (v: Val): Val => (e) => { try { return v(e); } catch { return NaN; } };
export const volumeOf = (s: Shape3D): number => { const p = measureShapeVolumeProperties(s); const x = p.volume; (p as { delete?: () => void }).delete?.(); return x; };
export const solidsOf = (s: Shape3D): Shape3D[] => ((s as unknown as { solids?: Shape3D[] }).solids ?? []) as Shape3D[];

/** Mehrere Körper als Verbund (die einzelnen Formen bleiben gültig). */
export function compoundOf(list: Shape3D[]): Shape3D {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any, b = new oc.TopoDS_Builder(), c = new oc.TopoDS_Compound();
  b.MakeCompound(c);
  for (const s of list) b.Add(c, (s as unknown as { wrapped: unknown }).wrapped);
  b.delete();
  return cast(c) as Shape3D;
}

/** Geschlossene Elemente einer Vorlage (ohne Hilfslinien und offene Linien). */
export function profileShapes(f: SketchFeature): SketchShape[] {
  const own = closedShapes(f.shapes).filter((s) => !s.aux && !s.ref);
  if (!own.length) throw new ExprError(`„${f.name}“ enthält keine geschlossene Form – für das Profil ein Rechteck, einen Kreis oder eine geschlossene Kontur zeichnen.`);
  return own;
}
/** Profil als Zeichnung: äußere Formen zusammen, ganz innen liegende Formen als Loch. */
function profileDrawing(f: SketchFeature, v: Val): Drawing {
  const own = profileShapes(f);
  const rings = own.map((s) => shapeRing(s, safe(v)));
  const inside = (a: UV[] | null, b: UV[] | null) => !!a && !!b && a !== b && a.every((p) => inRing(b, p));
  const holes = own.filter((_, i) => rings.some((r, j) => j !== i && inside(rings[i], r)));
  const outer = own.filter((s) => !holes.includes(s));
  let d = shapesDrawing(outer, v);
  for (const h of holes) d = d.cut(shapesDrawing([h], v));
  return d;
}
function inRing(r: UV[], p: UV): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a.v > p.v) !== (b.v > p.v) && p.u < ((b.u - a.u) * (p.v - a.v)) / (b.v - a.v) + a.u) inside = !inside;
  }
  return inside;
}

/** Drehkörper: Profil um die Achse in der Skizzenebene. */
export function turnSolid(sk: SketchIn, axis: TurnAxis, angle: number, symmetric: boolean, v: Val): Shape3D {
  if (!(angle > 0 && angle <= 360 + 1e-9)) throw new ExprError("Drehwinkel muss zwischen 0 und 360° liegen");
  const ax = turnAxis2d(sk.f.shapes, axis, v);
  let lo = 0, hi = 0;
  for (const s of profileShapes(sk.f)) for (const q of linePoints(s, safe(v))?.pts ?? []) {
    const k = (q.u - ax.p.u) * ax.d.v - (q.v - ax.p.v) * ax.d.u;
    lo = Math.min(lo, k); hi = Math.max(hi, k);
  }
  if (lo < -1e-4 && hi > 1e-4) throw new ExprError("Das Profil liegt auf beiden Seiten der Drehachse. Bitte die Achse an den Rand oder daneben legen – sonst überschneidet sich der Körper selbst.");
  const origin = at3(sk.fr, ax.p.u, ax.p.v), d = dir3(sk.fr, ax.d.u, ax.d.v);
  const s = (profileDrawing(sk.f, v).sketchOnPlane(planeOf(sk.fr)) as unknown as { revolve(a: V3, o: { origin: V3; angle: number }): Shape3D }).revolve(d, { origin, angle: Math.min(360, angle) });
  return symmetric && angle < 360 ? s.rotate(-angle / 2, origin, d) : s;
}
export const revolveSolid = (f: RevolveFeature, sk: SketchIn, v: Val): Shape3D => turnSolid(sk, f.axis, f.angle.trim() ? v(f.angle) : 360, !!f.symmetric, v);

/** Umrisse (außen, dann Löcher) einer Zeichnung auf einer Ebene. */
function wiresOn(d: Drawing, pl: Plane, what: string): Wire[] {
  type Sk = { wire?: Wire; sketches?: Sk[] };
  let sk = d.sketchOnPlane(pl) as unknown as Sk;
  while (!sk.wire && sk.sketches?.length === 1) sk = sk.sketches[0];
  if (sk.wire) return [sk.wire];
  const l = sk.sketches ?? [];
  // mehrere getrennte Formen: Liste aus Listen bzw. einzelne Umrisse nebeneinander (kein Verbund mit Löchern)
  if (!l.length || l.some((x) => !x.wire) || !("extrude" in (sk as object))) throw new ExprError(`${what}: Das Profil besteht aus mehreren getrennten Formen – bitte je Profil nur eine Form (Löcher darin sind erlaubt).`);
  return l.map((x) => x.wire!);
}

/** Bahnkörper: Profil entlang einer Linie oder Kurve. */
export function sweepSolid(f: SweepFeature, path: SketchIn, prof: SketchIn | null, v: Val): Shape3D {
  const sh = pathShape(path.f);
  const line = linePoints(sh, safe(v));
  if (!line) throw new ExprError("Die Bahn hat noch keine vollständigen Maße.");
  const ring = line.closed;
  let start = alongLine(line, 0);
  const spineD = sh.kind === "poly" && !sh.closed ? (openPen(sh, v).pen.done() as unknown as Drawing) : shapesDrawing([{ ...sh, aux: false }], v);
  const spine = () => (spineD.sketchOnPlane(planeOf(path.fr)) as unknown as { wire: Wire }).wire;
  if (ring) {
    // Ring: exakter Anfang und Richtung aus dem Kern (Umlaufsinn und Startpunkt bestimmt die Zeichnung)
    const w = spine() as unknown as { startPoint: { x: number; y: number; z: number }; tangentAt(k: number): { x: number; y: number; z: number } };
    const s0 = w.startPoint, t0 = w.tangentAt(1e-9);
    const rel = [s0.x - path.fr.origin[0], s0.y - path.fr.origin[1], s0.z - path.fr.origin[2]], T = [t0.x, t0.y, t0.z];
    const l = Math.hypot(...T);
    start = { p: { u: dot(rel, path.fr.xDir), v: dot(rel, path.fr.yDir) }, dir: { u: dot(T, path.fr.xDir) / l, v: dot(T, path.fr.yDir) / l } };
  } else if (sh.curve && (sh.pts?.length ?? 0) > 2) {
    // Kurve: Anfangsrichtung exakt aus dem ersten Stützpunkt
    const w = spine() as unknown as { tangentAt(k: number): { x: number; y: number; z: number } };
    const t0 = w.tangentAt(1e-9), T = [t0.x, t0.y, t0.z], l = Math.hypot(...T);
    start = { p: start.p, dir: { u: dot(T, path.fr.xDir) / l, v: dot(T, path.fr.yDir) / l } };
  }
  const o = at3(path.fr, start.p.u, start.p.v), t = dir3(path.fr, start.dir.u, start.dir.v);
  const x = cross(path.fr.normal, t); // y des Profils = Normale der Bahnebene
  let pl = new Plane(o, x, t);
  let d: Drawing;
  const pos = (e: string, what: string) => { if (!e.trim()) throw new ExprError(`${what} fehlt`); const n = v(e); if (!(n > 0)) throw new ExprError(`${what} muss größer als 0 sein`); return n; };
  if (f.shape === "round") d = drawCircle(pos(f.d, "Durchmesser") / 2);
  else if (f.shape === "tube") {
    const D = pos(f.d, "Außendurchmesser"), w = pos(f.wall, "Wandstärke");
    if (2 * w >= D - 1e-9) throw new ExprError("Wandstärke ist zu groß für den Durchmesser");
    d = drawCircle(D / 2).cut(drawCircle(D / 2 - w));
  } else if (f.shape === "rect") d = drawRectangle(pos(f.w, "Breite"), pos(f.h, "Höhe"));
  else {
    if (!prof) throw new ExprError("Profil wählen");
    d = profileDrawing(prof.f, v);
    // schon passend am Anfang gezeichnet (Ebene senkrecht zur Bahn durch ihren Anfang)? Dann bleibt es genau dort
    const rel = o.map((c, i) => c - prof.fr.origin[i]);
    const fits = Math.abs(Math.abs(dot(prof.fr.normal, t)) - 1) < 1e-6 && Math.abs(dot(rel, prof.fr.normal)) < 1e-3;
    const [[a, b], [c, e]] = d.boundingBox.bounds, pu = dot(rel, prof.fr.xDir), pv = dot(rel, prof.fr.yDir);
    const near = pu >= a - (c - a) && pu <= c + (c - a) && pv >= b - (e - b) && pv <= e + (e - b);
    if (fits && near) pl = planeOf(prof.fr);
    else { d = d.translate(-(a + c) / 2, -(b + e) / 2); }
  }
  if (sh.kind === "circle") {
    // Kreisbahn = Drehung um die Kreismitte: exakte Ringfläche
    const g = geoOf(sh, safe(v))!;
    const c = at3(path.fr, g.cx, g.cy);
    return (d.sketchOnPlane(pl) as unknown as { revolve(a: V3, o: { origin: V3 }): Shape3D }).revolve(path.fr.normal as V3, { origin: c });
  }
  let out: Shape3D | null = null;
  wiresOn(d, pl, "Bahnkörper").forEach((w, i) => {
    let s: Shape3D;
    try { s = genericSweep(w, spine(), { transitionMode: "right" }) as Shape3D; } catch { throw new Error(BEND); }
    if (volumeOf(s) < 0) s = reversed(s);
    out = i === 0 ? s : (out!.cut(s) as Shape3D);
  });
  if (!(volumeOf(out!) > 1e-9)) throw new Error(BEND);
  return out!;
}
const BEND = "Das Profil passt nicht um die Biegungen der Bahn. Bitte den Radius an den Ecken größer oder das Profil kleiner wählen.";
function reversed(s: Shape3D): Shape3D { return cast((s as unknown as { wrapped: { Reversed(): unknown } }).wrapped.Reversed() as never) as Shape3D; }

/** Übergang: Profile der Reihe nach verbinden (Löcher werden mitgeführt, wenn jedes Profil gleich viele hat). */
export function loftSolid(f: LoftFeature, profs: SketchIn[], v: Val): Shape3D {
  if (profs.length < 2) throw new ExprError("Für einen Übergang mindestens zwei Profile wählen.");
  const all = profs.map((p) => wiresOn(profileDrawing(p.f, v), planeOf(p.fr), `„${p.f.name}“`));
  for (let i = 1; i < profs.length; i++) {
    const a = profs[i - 1].fr, b = profs[i].fr;
    const rel = b.origin.map((c, k) => c - a.origin[k]);
    if (Math.abs(Math.abs(dot(a.normal, b.normal)) - 1) < 1e-9 && Math.abs(dot(rel, a.normal)) < 1e-6) throw new ExprError(`„${profs[i - 1].f.name}“ und „${profs[i].f.name}“ liegen in derselben Ebene – ein Übergang braucht Abstand dazwischen.`);
  }
  const holes = all[0].length;
  if (all.some((w) => w.length !== holes)) throw new ExprError("Die Profile haben unterschiedlich viele Löcher – bitte überall gleich viele zeichnen.");
  let out: Shape3D | null = null;
  for (let k = 0; k < holes; k++) {
    let s = loft(all.map((w) => w[k]), { ruled: f.ruled }) as Shape3D;
    if (volumeOf(s) < 0) s = reversed(s);
    out = k === 0 ? s : (out!.cut(s) as Shape3D);
  }
  if (!(volumeOf(out!) > 1e-9)) throw new Error("Aus diesen Profilen entsteht kein Körper – Reihenfolge und Lage der Profile prüfen.");
  return out!;
}

/** Rippe oder Steg: Material zwischen der Linie und dem Teil. */
export function ribSolid(f: RibFeature, sk: SketchIn, body: Shape3D, v: Val): Shape3D {
  if (!f.thickness.trim()) throw new ExprError("Dicke fehlt");
  const t = v(f.thickness);
  if (!(t > 0)) throw new ExprError("Dicke muss größer als 0 sein");
  const lines = sk.f.shapes.filter((s) => s.kind === "poly" && !s.closed && !s.ref && !s.aux);
  if (!lines.length) throw new ExprError(`„${sk.f.name}“ enthält keine offene Linie – für ${f.kind === "rib" ? "die Rippe" : "den Steg"} eine Linie zeichnen.`);
  let out: Shape3D | null = null;
  for (const l of lines) {
    // Rippe: die Seite, auf der das Teil liegt, von selbst finden (passen beide, die mit weniger Material)
    let s: Shape3D;
    if (f.kind === "web") s = ribPiece(f, sk.fr, l, t, f.flip ? 1 : -1, body, v);
    else {
      const tries = [1, -1].map((sg) => { try { const q = ribPiece(f, sk.fr, l, t, sg, body, v); return { q, vol: volumeOf(q) }; } catch (e) { return { err: e as Error }; } });
      const fit = tries.filter((x): x is { q: Shape3D; vol: number } => "q" in x).sort((a, b) => a.vol - b.vol);
      if (!fit.length) throw (tries[0] as { err: Error }).err;
      if (f.flip && fit.length < 2) throw new Error("Auf der anderen Seite der Linie trifft die Rippe nicht auf das Teil.");
      s = fit[f.flip ? 1 : 0].q;
    }
    out = out ? (out.fuse(s) as Shape3D) : s;
  }
  return out!;
}
/** Ein Linienzug nach einer Seite (sg) bis zum Teil gefüllt. */
function ribPiece(f: RibFeature, fr: FaceFrame, l: SketchShape, t: number, sg: number, body: Shape3D, v: Val): Shape3D {
  const [b0, b1] = body.boundingBox.bounds as Box3;
  const span = 2 * Math.hypot(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]) + 100;
  const name = f.kind === "rib" ? "Die Rippe" : "Der Steg";
  const { pts } = polyNumbers(l, v);
  if (pts.length < 2) throw new ExprError("Die Linie braucht mindestens 2 Punkte.");
  const lp = linePoints(l, safe(v))?.pts;
  if (!lp) throw new ExprError("Die Linie hat noch keine vollständigen Maße.");
  let tool: Shape3D, dir: V3, n: UV = { u: 0, v: 0 };
  if (f.kind === "rib") {
    // senkrecht zur Verbindung Anfang–Ende füllen
    const a = pts[0], e = pts[pts.length - 1], L = Math.hypot(e[0] - a[0], e[1] - a[1]);
    if (L < 1e-9) throw new ExprError("Anfang und Ende der Linie liegen aufeinander.");
    n = { u: (-sg * (e[1] - a[1])) / L, v: (sg * (e[0] - a[0])) / L };
    const d = openPen(l, v).pen.lineTo([e[0] + n.u * span, e[1] + n.v * span]).lineTo([a[0] + n.u * span, a[1] + n.v * span]).close();
    tool = (d.sketchOnPlane(planeOf(fr, -t / 2)) as unknown as { extrude(h: number): Shape3D }).extrude(t);
    dir = dir3(fr, n.u, n.v);
  } else {
    const q = [...lp];
    if (f.extend) {
      const ext = (p: UV, o: UV): UV => { const L = Math.hypot(p.u - o.u, p.v - o.v) || 1; return { u: p.u + ((p.u - o.u) / L) * span, v: p.v + ((p.v - o.v) / L) * span }; };
      q[0] = ext(lp[0], lp[1]); q[q.length - 1] = ext(lp[lp.length - 1], lp[lp.length - 2]);
    }
    tool = (band(q, t).sketchOnPlane(planeOf(fr)) as unknown as { extrude(h: number): Shape3D }).extrude(sg * span);
    dir = fr.normal.map((c) => c * sg) as V3;
  }
  const probe = lp.slice(1).map((b, i) => at3(fr, (lp[i].u + b.u) / 2 + n.u * 0.01, (lp[i].v + b.v) / 2 + n.v * 0.01, f.kind === "web" ? sg * 0.01 : 0));
  // nur die Stücke zwischen Linie und Teil behalten (hinter der Wand geht es nicht weiter)
  const keep = solidsOf(tool.cut(body) as Shape3D).filter((s) => probe.some((p) => measureDistanceBetween(s, makeVertex(p)) < 1e-3));
  if (!keep.length) throw new Error(`${name} liegt ganz im Teil – die Linie muss außerhalb des Materials liegen.`);
  const o0 = at3(fr, pts[0][0], pts[0][1]);
  let out: Shape3D | null = null;
  for (const s of keep) {
    if (f.kind === "web" && f.extend) {
      const [s0, s1] = s.boundingBox.bounds as Box3;
      if ([0, 1, 2].some((i) => Math.abs(fr.normal[i]) < 0.5 && (s0[i] < b0[i] - 0.01 || s1[i] > b1[i] + 0.01))) throw new Error("Der Steg findet keine Wand, an der er enden kann. „Bis an die Wände verlängern“ ausschalten oder die Skizze tiefer legen (unter die Oberkante der Wände).");
    }
    const far = Math.max(...(s as unknown as { edges: { startPoint: { x: number; y: number; z: number } }[] }).edges.map((e) => dot([e.startPoint.x - o0[0], e.startPoint.y - o0[1], e.startPoint.z - o0[2]], dir)));
    if (far > span * 0.6) throw new Error(`${name} trifft nicht überall auf das Teil. Die Linie so zeichnen, dass das Teil auf ganzer Länge dahinter liegt.`);
    out = out ? (out.fuse(s) as Shape3D) : s;
  }
  return out!;
}
/** Linienzug mit Dicke (Ecken auf Gehrung) als Zeichnung. */
function band(p: UV[], t: number): Drawing {
  const n = p.length, L: [number, number][] = [], R: [number, number][] = [];
  const nrm = (a: UV, b: UV): UV => { const l = Math.hypot(b.u - a.u, b.v - a.v) || 1; return { u: -(b.v - a.v) / l, v: (b.u - a.u) / l }; };
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? nrm(p[i - 1], p[i]) : nrm(p[0], p[1]), b = i < n - 1 ? nrm(p[i], p[i + 1]) : a;
    const k = (t / 2) / Math.max(0.2, 1 + a.u * b.u + a.v * b.v);
    const o = { u: (a.u + b.u) * k, v: (a.v + b.v) * k };
    L.push([p[i].u + o.u, p[i].v + o.v]); R.push([p[i].u - o.u, p[i].v - o.v]);
  }
  const all = [...L, ...R.reverse()];
  let d = draw(all[0]);
  for (const q of all.slice(1)) d = d.lineTo(q);
  return d.close() as unknown as Drawing;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Formschräge an Seitenflächen; die neutrale Seite (unten oder oben) behält ihr Maß. */
export function draftSolid(f: DraftFeature, body: Shape3D, zTop: number, zBottom: number, baseBox: Box3, v: Val, oc: any): { shape: Shape3D; count: number } {
  if (!f.angle.trim()) throw new ExprError("Winkel fehlt");
  const a = v(f.angle);
  if (!(a > 0 && a < 45)) throw new ExprError("Winkel der Formschräge: größer als 0° und kleiner als 45° (üblich sind 0,5° bis 5°)");
  const faces = (body as any).faces as any[];
  const upright = (fc: any): boolean => {
    if (fc.geomType === "PLANE") return Math.abs(fc.normalAt().z) < 1e-6;
    if (fc.geomType !== "CYLINDRE") return false;
    const ad = new oc.BRepAdaptor_Surface(fc.wrapped, false), z = Math.abs(ad.Cylinder().Axis().Direction().Z());
    ad.delete?.();
    return z > 1 - 1e-9;
  };
  let sel: any[];
  if (f.faces === "picked") {
    const refs = f.picked ?? [];
    if (!refs.length) throw new Error("Noch keine Flächen gewählt – Seitenflächen am Teil antippen.");
    sel = refs.map((r) => {
      const p = resolveEdgeRef({ at: r.at, kind: "" }, baseBox), vx = makeVertex(p);
      const hit = faces.find((fc) => measureDistanceBetween(fc, vx) < 0.05 && (() => { const n = fc.normalAt(p); return n.x * r.n[0] + n.y * r.n[1] + n.z * r.n[2] > 0.9; })());
      if (!hit) throw new Error("Eine angetippte Fläche gibt es nicht mehr (Teil geändert?). Bitte die Flächen neu wählen.");
      if (!upright(hit)) throw new Error("Formschräge geht nur an senkrechten Seitenflächen (eben oder rund).");
      return hit;
    });
    sel = sel.filter((x, i) => sel.findIndex((y) => y.isSame(x)) === i);
  } else sel = faces.filter(upright);
  if (!sel.length) throw new Error("Das Teil hat keine senkrechten Seitenflächen.");
  const z0 = f.neutral === "bottom" ? zBottom : zTop;
  const up = f.neutral === "bottom" ? 1 : -1;
  const pl = new oc.gp_Pln(new oc.gp_Pnt(0, 0, z0), new oc.gp_Dir(0, 0, 1));
  const run = (sign: number): Shape3D => {
    const b = new oc.BRepOffsetAPI_DraftAngle((body as any).wrapped);
    try {
      for (const fc of sel) {
        b.Add(fc.wrapped, new oc.gp_Dir(0, 0, up), (sign * a * Math.PI) / 180, pl, true);
        if (!b.AddDone()) throw new Error(DRAFT_ERR);
      }
      b.Build(new oc.Message_ProgressRange());
      if (!b.IsDone()) throw new Error(DRAFT_ERR);
      return cast(b.Shape()) as Shape3D;
    } catch (e) { throw e instanceof Error && e.message === DRAFT_ERR ? e : new Error(DRAFT_ERR); } finally { b.delete?.(); }
  };
  // Richtung am Ergebnis prüfen: nach innen = weniger Material, nach außen = mehr
  const v0 = volumeOf(body), wantLess = !f.outward;
  let s = run(1);
  if (volumeOf(s) < v0 !== wantLess) s = run(-1);
  return { shape: s, count: sel.length };
}
const DRAFT_ERR = "Der CAD-Kern kann diese Formschräge nicht erzeugen. Meist stören schon vorhandene Radien oder der Winkel ist zu groß – Formschräge im Baum vor die Verrundungen schieben oder einzelne Flächen wählen.";
