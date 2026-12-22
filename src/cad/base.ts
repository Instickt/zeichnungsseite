/**
 * Übergabe der 2D-Konstruktion an den 3D-Kern: aus dem Projekt wird eine reine Datenbeschreibung
 * des Grundkörpers (serialisierbar, für den Hintergrund-Thread). Fehlende Angaben werden gemeldet
 * und NICHT ergänzt: dann entsteht kein Körper bzw. das betroffene Element fehlt mit Hinweis.
 */
import { exactBounds, flatPoints, hasArcs } from "../arcs";
import { attachedContours, contourThickness, isPartContour, outerContour as mainContour, partContour as outerContour, pointInPolygon, referencePoint, thicknessAt, thicknessLayers, threadNominal } from "../measure";
import { cornerAt } from "../corners";
import { placedGrooves, placedKeyways } from "../shaftCuts";
import { notchRect, partBox, stepRect } from "../notch";
import { placeSegments, shaftComplete } from "../shaft";
import { holeCenters, flatX } from "../disc";
import type { Contour, Hole, Notch, PlateStep, Project, Slot } from "../model";
import type { Point } from "../viewport";

export interface HoleSpec {
  x: number; y: number;
  /** Bohrungsdurchmesser (bei Gewinde: Kernloch) */
  d: number;
  through: boolean;
  depth: number | null;
  /** Flachsenkung */
  cb: { d: number; depth: number } | null;
  /** Kegelsenkung: Durchmesser an der Oberfläche und ganzer Senkwinkel */
  cs: { d: number; angle: number } | null;
  thread: string;
  /** Spitzenwinkel bei Sacklochbohrung (Standard 118°) */
  tip?: number;
  /** von welcher Seite gebohrt wird (Scheibe/Platte: Oberseite) */
  label: string;
  /** Platte mit Stufen: Dicke an der Bohrstelle (fehlt = Plattendicke) */
  top?: number;
}
export type ProfileSeg = { k: "line"; x: number; y: number } | { k: "arc"; x: number; y: number; mx: number; my: number };
export interface BoreSpec { side: "left" | "right"; d: number; depth: number | null; through: boolean; sinkFlat: { d: number; depth: number } | null; sinkCone: { d: number; angle: number } | null; thread: string }

export type BaseSpec =
  | {
      kind: "plate"; t: number; ref: Point;
      /** größte Dicke, wenn angebaute Konturen dicker sind (fehlt = t) */
      tMax?: number;
      points: Point[]; corners: ({ type: "chamfer" | "radius"; size: number } | null)[];
      /** Bögen je Kante (tan(Öffnungswinkel/4)); fehlt = nur gerade Kanten */
      bulges?: number[];
      holes: HoleSpec[];
      slots: { start: Point; end: Point; width: number; depth: number | null; top?: number }[];
      cuts: { x0: number; y0: number; x1: number; y1: number; depth: number | null; label: string; top?: number }[];
      /** weitere geschlossene 2D-Konturen: innen liegend = Durchbruch, sonst zusätzlicher Körper */
      extra?: ExtraContour[];
    }
  | { kind: "shaft"; start: Point; profile: ProfileSeg[]; length: number; maxR: number; bores: BoreSpec[];
      /** Passfedernuten (x-Bereich, Breite, Nutgrund als Abstand zur Achse), offen nach vorn (−y) */
      keyways?: { x0: number; x1: number; w: number; floor: number }[];
      /** Einstiche (x-Bereich, Radius am Nutgrund) */
      rings?: { x0: number; x1: number; rg: number; r: number }[];
    }
  | {
      kind: "disc"; t: number; R: number;
      edgeTop: { type: "chamfer" | "radius"; size: number } | null; edgeBottom: { type: "chamfer" | "radius"; size: number } | null;
      bore: { r: number; keyway: { w: number; top: number } | null; edgeTop: { type: "chamfer" | "radius"; size: number } | null; edgeBottom: { type: "chamfer" | "radius"; size: number } | null; thread: string } | null;
      flats: { right: number | null; left: number | null };
      steps: { side: "top" | "bottom"; ri: number; ro: number; depth: number }[];
      holes: HoleSpec[];
    }
  /** eigenständiges 3D-Teil: Grundkörper aus der Grundskizze des 3D-CAD (nichts aus 2D) */
  | { kind: "solid" }
  /** fremdes 3D-Teil (STEP: Text, STL: Base64) als Grundkörper */
  | { kind: "import"; name: string; format: "step" | "stl"; data: string }
  | { kind: "missing" };

export type CornerSpec = { type: "chamfer" | "radius"; size: number } | null;
export interface ExtraContour { points: Point[]; bulges?: number[]; corners: CornerSpec[]; mode: "add" | "cut"; label: string; separate: boolean; /** eigene Höhe (dickeres angebautes Teil); fehlt = Plattendicke */ h?: number }

export interface BaseResult { spec: BaseSpec; missing: string[]; warnings: string[] }

const f = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

export function baseFromProject(p: Project): BaseResult {
  if (p.part === "shaft") return shaftBase(p);
  if (p.part === "disc") return discBase(p);
  return plateBase(p);
}

function plateBase(p: Project): BaseResult {
  const missing: string[] = [], warnings: string[] = [];
  const oc = outerContour(p);
  const t = p.meta.thickness;
  if (!oc) missing.push("Geschlossene Außenkontur fehlt (in 2D zeichnen).");
  if (t === null || !(t > 0)) missing.push("Materialstärke (Dicke) fehlt.");
  if (!oc || t === null || !(t > 0)) return { spec: { kind: "missing" }, missing, warnings };
  const cornerSpecs = (c: Contour, prefix: string): CornerSpec[] => c.points.map((_, i) => {
    const k = cornerAt(c, i);
    if (!k) return null;
    if (k.size === null) { warnings.push(`${prefix}Ecke E${i + 1}: ${k.type === "radius" ? "Radius" : "Fase"} ohne Maß – im 3D-Modell scharfkantig.`); return null; }
    return { type: k.type, size: k.size };
  });
  const corners = cornerSpecs(oc, "");
  const extra = extraContours(p, oc, cornerSpecs, warnings);
  // verschieden dicke Teile: Umriss in der kleinsten Dicke, dickere Teile als eigene Prismen dazu
  const layers = thicknessLayers(p);
  const tBase = layers ? layers[0].z1 : t;
  if (layers) {
    const all = p.shapes.filter(isPartContour);
    const own = [mainContour(p)!, ...attachedContours(p)];
    for (const c of own) {
      const h = contourThickness(p, c) as number;
      if (h <= tBase + 1e-9) continue;
      const label = `Kontur ${all.indexOf(c) + 1}`;
      extra.unshift({ points: c.points, ...arcsOf(c), corners: cornerSpecs(c, `${label}, `), mode: "add", label, separate: false, h });
    }
  }
  const topAt = (x: number, y: number) => (layers ? { top: thicknessAt(layers, t, { x, y }) } : {});
  const box = partBox(oc);
  const holes: HoleSpec[] = [];
  p.shapes.filter((s): s is Hole => s.kind === "hole" && s.origin === "user").forEach((h, i) => {
    if (h.depthType === "blind" && h.depth === null) { warnings.push(`Bohrung ${i + 1}: Tiefe fehlt – im 3D-Modell nicht gebohrt.`); return; }
    const cb = h.counterbore && h.counterbore.diameter && h.counterbore.depth ? { d: h.counterbore.diameter, depth: h.counterbore.depth } : null;
    if (h.counterbore && !cb) warnings.push(`Bohrung ${i + 1}: Senkung ohne vollständige Maße – nicht modelliert.`);
    holes.push({ x: h.center.x, y: h.center.y, d: h.diameter, through: h.depthType === "through", depth: h.depth, cb, cs: null, thread: h.thread?.designation ?? "", label: `Bohrung ${i + 1}`, ...topAt(h.center.x, h.center.y) });
  });
  const slots = p.shapes.filter((s): s is Slot => s.kind === "slot" && s.origin === "user").flatMap((s, i) => {
    if (s.depthType === "blind" && s.depth === null) { warnings.push(`Nut ${i + 1}: Tiefe fehlt – im 3D-Modell nicht ausgeschnitten.`); return []; }
    return [{ start: s.start, end: s.end, width: s.width, depth: s.depthType === "blind" ? s.depth : null, ...topAt((s.start.x + s.end.x) / 2, (s.start.y + s.end.y) / 2) }];
  });
  const cuts: Extract<BaseSpec, { kind: "plate" }>["cuts"] = [];
  p.shapes.filter((s): s is Notch => s.kind === "notch").forEach((n, i) => {
    if (n.depthType === "blind" && n.depth === null) { warnings.push(`Offene Nut ${i + 1}: Tiefe fehlt – nicht ausgeschnitten.`); return; }
    cuts.push({ ...notchRect(box, n, 1), depth: n.depthType === "blind" ? n.depth : null, label: `Offene Nut ${i + 1}` });
  });
  p.shapes.filter((s): s is PlateStep => s.kind === "step").forEach((st, i) => {
    if (st.depth === null) { warnings.push(`Absatz ${i + 1}: Tiefe fehlt – nicht abgesetzt.`); return; }
    const r = stepRect(box, st);
    cuts.push({ x0: r.x0 - 1, y0: r.y0 - 1, x1: r.x1 + 1, y1: r.y1 + 1, depth: st.depth, label: `Absatz ${i + 1}` });
    // innen bündig: nur über den Rand hinaus verlängern
    const c = cuts[cuts.length - 1];
    if (st.side === "bottom") c.y1 = r.y1; if (st.side === "top") c.y0 = r.y0;
    if (st.side === "left") c.x1 = r.x1; if (st.side === "right") c.x0 = r.x0;
  });
  if (layers) for (const c of cuts) Object.assign(c, topAt((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2));
  const spec: BaseSpec = { kind: "plate", t: tBase, ref: referencePoint(p), points: oc.points, ...arcsOf(oc), corners, holes, slots, cuts, extra };
  if (layers) spec.tMax = layers[layers.length - 1].z1;
  return { spec, missing, warnings };
}

/** Liegt Kontur a (überwiegend) innerhalb von b? */
function inside(a: Contour, b: Contour): boolean {
  const pa = flatPoints(a), pb = flatPoints(b);
  return pa.filter((q) => pointInPolygon(q, pb)).length * 2 > pa.length;
}
const arcsOf = (c: Contour): { bulges?: number[] } => (hasArcs(c) ? { bulges: c.points.map((_, i) => c.bulges![i] ?? 0) } : {});

/**
 * Alle übrigen geschlossenen Konturen des Nutzers. Verschachtelungstiefe entscheidet:
 * ungerade (in einer Kontur) = Durchbruch, gerade (z. B. Insel in einem Durchbruch) = Material.
 * Liegt eine Kontur in keiner anderen, wird sie ein eigener Körper (mit Hinweis).
 */
function extraContours(p: Project, oc: Contour, cornerSpecs: (c: Contour, prefix: string) => CornerSpec[], warnings: string[]): ExtraContour[] {
  const all = p.shapes.filter(isPartContour);
  const out: (ExtraContour & { depth: number })[] = [];
  // Außenkontur und angebaute Konturen stecken schon im Umriss oc
  const merged = new Set([mainContour(p)?.id, ...attachedContours(p).map((c) => c.id)]);
  all.forEach((c, i) => {
    if (c === oc || merged.has(c.id)) return;
    const label = `Kontur ${i + 1}`;
    const depth = all.filter((o) => o !== c && inside(c, o)).length;
    const separate = depth === 0;
    if (separate) warnings.push(`${label} liegt außerhalb der Außenkontur – im 3D-Modell ein eigener Körper.`);
    out.push({ points: c.points, ...arcsOf(c), corners: cornerSpecs(c, `${label}, `), mode: depth % 2 === 1 ? "cut" : "add", label, separate, depth });
  });
  // von außen nach innen: erst Durchbruch, dann die Insel darin
  return out.sort((a, b) => a.depth - b.depth).map(({ depth: _d, ...e }) => e);
}

function shaftBase(p: Project): BaseResult {
  const missing: string[] = [], warnings: string[] = [];
  const sh = p.shaft;
  if (!sh.segments.length || !shaftComplete(sh)) {
    missing.push("Welle: Durchmesser und Länge aller Absätze eintragen.");
    return { spec: { kind: "missing" }, missing, warnings };
  }
  const placed = placeSegments(sh);
  const profile: ProfileSeg[] = [];
  for (const s of placed) {
    if (s.cl > 0 && s.tl === "radius") {
      profile.push({ k: "line", x: s.x0, y: s.r - s.cl });
      const a = (3 * Math.PI) / 4; // Mitte des Viertelkreises
      profile.push({ k: "arc", x: s.x0 + s.cl, y: s.r, mx: s.x0 + s.cl + s.cl * Math.cos(a), my: s.r - s.cl + s.cl * Math.sin(a) });
    } else if (s.cl > 0) profile.push({ k: "line", x: s.x0, y: s.r - s.cl }, { k: "line", x: s.x0 + s.cl, y: s.r });
    else profile.push({ k: "line", x: s.x0, y: s.r });
    if (s.cr > 0 && s.tr === "radius") {
      profile.push({ k: "line", x: s.x1 - s.cr, y: s.r });
      const a = Math.PI / 4;
      profile.push({ k: "arc", x: s.x1, y: s.r - s.cr, mx: s.x1 - s.cr + s.cr * Math.cos(a), my: s.r - s.cr + s.cr * Math.sin(a) });
    } else if (s.cr > 0) profile.push({ k: "line", x: s.x1 - s.cr, y: s.r }, { k: "line", x: s.x1, y: s.r - s.cr });
    else profile.push({ k: "line", x: s.x1, y: s.r });
  }
  const L = placed[placed.length - 1].x1;
  profile.push({ k: "line", x: L, y: 0 });
  // doppelte Punkte (z. B. gleicher Durchmesser an der Stoßstelle) entfernen
  const clean: ProfileSeg[] = [];
  let last = { x: 0, y: 0 };
  for (const s of profile) {
    if (Math.abs(s.x - last.x) < 1e-9 && Math.abs(s.y - last.y) < 1e-9) continue;
    clean.push(s); last = { x: s.x, y: s.y };
  }
  const bores: BoreSpec[] = [];
  (sh.bores ?? []).forEach((b, i) => {
    if (b.diameter === null || (!b.through && b.depth === null)) { warnings.push(`Innenbohrung ${i + 1}: Durchmesser oder Tiefe fehlt – nicht gebohrt.`); return; }
    const sk = b.sink;
    bores.push({
      side: b.side, d: b.diameter, depth: b.depth, through: b.through,
      sinkFlat: sk?.type === "flat" && sk.diameter && sk.depth ? { d: sk.diameter, depth: sk.depth } : null,
      sinkCone: sk?.type === "cone" && sk.diameter && sk.angle ? { d: sk.diameter, angle: sk.angle } : null,
      thread: b.thread?.designation ?? "",
    });
  });
  const keyways = placedKeyways(sh, placed).map((k) => ({ x0: k.x0, x1: k.x1, w: k.w, floor: k.r - k.depth }));
  const rings = placedGrooves(sh, placed).map((g) => ({ x0: g.x0, x1: g.x1, rg: g.rg, r: g.r }));
  if (keyways.length < (sh.keyways?.length ?? 0)) warnings.push("Passfedernut: Maße fehlen oder passen nicht – nicht modelliert.");
  if (rings.length < (sh.grooves?.length ?? 0)) warnings.push("Einstich: Maße fehlen oder passen nicht – nicht modelliert.");
  return { spec: { kind: "shaft", start: { x: 0, y: 0 }, profile: clean, length: L, maxR: Math.max(...placed.map((s) => s.r)), bores, ...(keyways.length ? { keyways } : {}), ...(rings.length ? { rings } : {}) }, missing, warnings };
}

function discBase(p: Project): BaseResult {
  const missing: string[] = [], warnings: string[] = [];
  const d = p.disc;
  const t = p.meta.thickness;
  if (d.outerDiameter === null) missing.push("Scheibe: Außendurchmesser fehlt.");
  if (t === null || !(t > 0)) missing.push("Scheibe: Dicke fehlt.");
  if (d.outerDiameter === null || t === null || !(t > 0)) return { spec: { kind: "missing" }, missing, warnings };
  const edge = (e: { type: "chamfer" | "radius"; size: number | null }) => (e.size ? { type: e.type, size: e.size } : null);
  let bore: Extract<BaseSpec, { kind: "disc" }>["bore"] = null;
  if (d.bore) {
    if (d.bore.diameter === null) warnings.push("Mittelbohrung: Durchmesser fehlt – nicht gebohrt.");
    else {
      const kw = d.bore.keyway;
      const keyway = kw && kw.width && kw.hubDim && kw.width < d.bore.diameter && kw.hubDim > d.bore.diameter ? { w: kw.width, top: kw.hubDim - d.bore.diameter / 2 } : null;
      if (kw && !keyway) warnings.push("Passfedernut: Maße fehlen oder passen nicht – nicht modelliert.");
      bore = { r: d.bore.diameter / 2, keyway, edgeTop: edge(d.bore.edgeTop), edgeBottom: edge(d.bore.edgeBottom), thread: d.bore.thread?.designation ?? "" };
    }
  }
  const holes: HoleSpec[] = [];
  d.holeCircles.forEach((hc, i) => {
    const centers = holeCenters(hc);
    if (!centers.length || hc.diameter === null) { warnings.push(`Lochkreis ${i + 1}: Angaben fehlen – nicht gebohrt.`); return; }
    if (hc.depthType === "blind" && hc.depth === null) { warnings.push(`Lochkreis ${i + 1}: Tiefe fehlt – nicht gebohrt.`); return; }
    const sk = hc.sink;
    for (const c of centers) holes.push({
      x: c.x, y: c.y, d: hc.diameter, through: hc.depthType === "through", depth: hc.depth,
      cb: sk?.type === "flat" && sk.diameter && sk.depth ? { d: sk.diameter, depth: sk.depth } : null,
      cs: sk?.type === "cone" && sk.diameter && sk.angle ? { d: sk.diameter, angle: sk.angle } : null,
      thread: hc.thread?.designation ?? "", label: `Lochkreis ${i + 1}`,
    });
  });
  const steps = d.steps.flatMap((s, i) => {
    if (s.inner === null || s.outer === null || s.depth === null) { warnings.push(`Absatz ${i + 1}: Angaben fehlen – nicht abgesetzt.`); return []; }
    return [{ side: s.side, ri: s.inner / 2, ro: s.outer / 2, depth: s.depth }];
  });
  return { spec: { kind: "disc", t, R: d.outerDiameter / 2, edgeTop: edge(d.edgeTop), edgeBottom: edge(d.edgeBottom), bore, flats: flatX(d), steps, holes }, missing, warnings };
}

/** Kurzbeschreibung des Grundkörpers für den Konstruktionsbaum. */
/** kurzer Schlüssel für die Datei (Name, Länge, einfacher Hash) */
export function importKey(name: string, data: string): string {
  let h = 2166136261;
  for (let i = 0; i < data.length; i += Math.max(1, Math.floor(data.length / 20000))) h = Math.imul(h ^ data.charCodeAt(i), 16777619);
  return `${name}|${data.length}|${(h >>> 0).toString(36)}`;
}
/** Art des Grundkörpers für Flächen/Ebenen: fremde Teile verhalten sich wie eigenständige 3D-Teile */
export function kindOf(spec: BaseSpec): "plate" | "disc" | "shaft" | "solid" | "missing" { return spec.kind === "import" ? "solid" : spec.kind; }

export function baseSummary(spec: BaseSpec): string {
  if (spec.kind === "plate") {
    const b = exactBounds({ points: spec.points, bulges: spec.bulges, closed: true } as Contour);
    return `Platte ${f(b.maxX - b.minX)} × ${f(b.maxY - b.minY)} × ${f(spec.t)} mm, ${spec.holes.length} Bohrung(en)`;
  }
  if (spec.kind === "shaft") return `Welle L ${f(spec.length)} mm, größter Ø ${f(spec.maxR * 2)} mm`;
  if (spec.kind === "disc") return `Scheibe Ø ${f(spec.R * 2)} × ${f(spec.t)} mm, ${spec.holes.length} Bohrung(en)`;
  if (spec.kind === "solid") return "Grundskizze im 3D-CAD";
  if (spec.kind === "import") return `${spec.format.toUpperCase()}-Datei „${spec.name}“`;
  return "Angaben fehlen";
}
export { threadNominal };

/**
 * 2D und 3D sind getrennt: beim Erstellen des 3D-Modells wird die 2D-Konstruktion einmal übernommen
 * (Momentaufnahme). Spätere Änderungen in 2D wirken im 3D erst nach „Aus 2D neu übernehmen“.
 */
export interface BaseSource { spec: BaseSpec; warnings: string[]; missing: string[]; thickness: number | null; at: string }

export function takeSource(p: Project, at = new Date().toISOString()): BaseSource {
  const b = baseFromProject(p);
  return JSON.parse(JSON.stringify({ spec: b.spec, warnings: b.warnings, missing: b.missing, thickness: p.meta.thickness, at }));
}

/** Grundform für das 3D-Modell: die übernommene Momentaufnahme, ohne 3D-Modell die aktuelle 2D-Konstruktion. */
export function baseOf(p: Project): BaseResult {
  const s = p.model3d?.source;
  return s ? { spec: s.spec, warnings: s.warnings, missing: s.missing } : baseFromProject(p);
}
export function thicknessOf(p: Project): number | null {
  const s = p.model3d?.source;
  return s ? s.thickness : p.meta.thickness;
}
/** Wurde die 2D-Konstruktion seit der Übernahme geändert? */
export function sourceOutdated(p: Project): boolean {
  const s = p.model3d?.source;
  if (!s || s.spec.kind === "import" || s.spec.kind === "solid") return false;
  const now = takeSource(p, s.at);
  return JSON.stringify([now.spec, now.thickness]) !== JSON.stringify([s.spec, s.thickness]);
}
