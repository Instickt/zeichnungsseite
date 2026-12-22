/**
 * Technisches Zeichnungsblatt.
 *
 * Erzeugt aus dem Projekt eine Liste einfacher Zeichenbefehle („Primitive“)
 * in Blatt-Millimetern (Ursprung oben links, y nach unten). Dieselbe Liste wird
 * für Vorschau (SVG), SVG-Export und PDF-Export verwendet – so zeigen alle drei
 * garantiert dasselbe.
 *
 * Darstellung angelehnt an gängige Konventionen (ISO 128 Linienarten,
 * ISO 129-1 Bemaßung, ISO 5455 Maßstäbe, ISO 5457 Blatt). NICHT normgeprüft.
 */
import { arcRuns, circleOf, exactBounds, flatPoints, hasArcs, isArcEdge } from "./arcs";
import { cornerGeometry, cornerLabel, outline } from "./corners";
import { bounds, signedArea } from "./geometry";
import { cutoutContours, edgeLength, holeOffset, slotOffset, isAxisAligned, partContour as outerContour, referencePoint, thicknessAt, thicknessLayers, threadNominal } from "./measure";
import { edgeCount, edgeEnds, type PlateStep, type Hole, type Project, type Notch, type SheetFormat, type Slot, type SheetNote, type SheetFont, type Contour } from "./model";
import { isRect } from "./dims2d";
import { keywayLetter, placedGrooves, placedKeyways } from "./shaftCuts";
import { slotCalloutLines, slotOutline } from "./slot";
import { stepCalloutLines, stepInnerLine, stepRect, type Rect, cutOutline, notchCalloutLines, notchInnerEdges, notchInnerMid, notchOffsetVec, notchRect, partBox, rectPts } from "./notch";
import { STATUS_LABEL, drawingStatus, type DrawingStatus } from "./status";
import type { Point } from "./viewport";
import { edgeView, isoView, steppedView, type Cutout, type ViewLayer } from "./views";
import { plateSection } from "./plateSection";
import polygonClipping from "polygon-clipping";
import { isHorizontal, isVertical, sectionLetter, symmetryMarks, viewDir } from "./refline";
import { discIssues, discSection, discTopView, edgeText, holeCenters, holeCircleCallout, flatX, type DShape } from "./disc";
import { sheetFrom3D, views3dStore, type Views3D } from "./cad/views3d";
import { boreCalloutLines, coneLength, crossEdges, threadSpan, placeSegments, shaftComplete, shaftIssues, shaftLength, shaftMaxDiameter, shaftOutline } from "./shaft";

export type LineKind = "thick" | "thin" | "center" | "frame" | "hidden";
export type Primitive =
  | { t: "line"; a: Point; b: Point; kind: LineKind }
  | { t: "polyline"; pts: Point[]; kind: LineKind }
  | { t: "polygon"; pts: Point[]; kind: LineKind; fill?: string }
  | { t: "circle"; c: Point; r: number; kind: LineKind }
  | { t: "arrow"; tip: Point; dir: Point } // gefülltes Pfeilende, dir = Einheitsvektor zur Spitze
  | { t: "text"; p: Point; text: string; size: number; anchor: "start" | "middle" | "end"; rotate?: number; bold?: boolean; color?: string; font?: SheetFont; italic?: boolean; underline?: boolean; strike?: boolean }
  | { t: "rect"; x: number; y: number; w: number; h: number; kind: LineKind; fill?: string };

/** Linienbreiten in mm (Liniengruppe 0,5). */
export const LINE_WIDTH: Record<LineKind, number> = { thick: 0.5, thin: 0.25, center: 0.25, frame: 0.7, hidden: 0.25 };
/** Strichmuster für Mittellinien (lang-kurz). */
export const CENTER_DASH = [12, 3, 1.5, 3];
/** Strichmuster für verdeckte Kanten (Strichlinie). */
export const HIDDEN_DASH = [3, 1];
/** Strichmuster je Linienart (leer = durchgezogen). */
export function dashOf(kind: LineKind): number[] {
  return kind === "center" ? CENTER_DASH : kind === "hidden" ? HIDDEN_DASH : [];
}

export const SHEET_SIZE: Record<SheetFormat, { w: number; h: number }> = {
  A4: { w: 297, h: 210 },
  A3: { w: 420, h: 297 },
};

/** Maßstabsreihe, größter zuerst. Werte = Zeichnung/Wirklichkeit. */
export const SCALES: { value: number; label: string }[] = [
  { value: 5, label: "5:1" },
  { value: 2, label: "2:1" },
  { value: 1, label: "1:1" },
  { value: 0.5, label: "1:2" },
  { value: 0.2, label: "1:5" },
  { value: 0.1, label: "1:10" },
  { value: 0.05, label: "1:20" },
];

export function scaleLabel(v: number): string {
  return SCALES.find((s) => Math.abs(s.value - v) < 1e-9)?.label ?? `${v}`;
}

const MARGIN = { left: 20, top: 10, right: 10, bottom: 10 };
const TITLE_W = 180;
const TITLE_H = 36;
const TEXT_H = 3.5; // Maßzahlhöhe in mm
const DIM_GAP = 8; // Abstand Maßlinie <-> Kante
const DIM_STEP = 7; // Abstand gestapelter Maßlinien
const VIEW_GAP = 22; // Abstand zwischen den Ansichten
const SEC_GAP = 20; // Abstand vor jedem Querschnitt der Welle
const ISO_W = 65; // Feld für die 3D-Ansicht
const ISO_H = 50;
const LABEL_H = 2.5; // Schrifthöhe der Ansichtsnamen

/** Zahl mit Dezimalkomma, ohne überflüssige Nullen. */
export function fmtNum(mm: number): string {
  return (Math.round(mm * 1000) / 1000).toString().replace(".", ",");
}

export interface SheetResult {
  width: number;
  height: number;
  primitives: Primitive[];
  status: DrawingStatus;
  scale: number;
  scaleFits: boolean;
  /** Bereich, in dem das Wasserzeichen liegen darf (ganzes Blatt) */
}

export function buildSheet(p: Project, today: string): SheetResult {
  const size = SHEET_SIZE[p.sheet.format];
  const prim: Primitive[] = [];
  // Zeichnung aus dem 3D-CAD: Ansichten des 3D-Teils (unabhängig von der 2D-Zeichnung)
  const from3D = sheetFrom3D();
  const v3 = from3D ? views3dStore.for(p) : null;
  const status: DrawingStatus = from3D ? (v3 && p.meta.title.trim() && p.meta.material.trim() ? "draft" : "missing") : drawingStatus(p);

  // ---------- Rahmen ----------
  const fx = MARGIN.left, fy = MARGIN.top;
  const fw = size.w - MARGIN.left - MARGIN.right, fh = size.h - MARGIN.top - MARGIN.bottom;
  prim.push({ t: "rect", x: fx, y: fy, w: fw, h: fh, kind: "frame" });

  // Zeichenbereich (über dem Schriftfeld, mit Platz für Maße)
  const area = { x: fx + 5, y: fy + 14, w: fw - 10, h: fh - TITLE_H - 19 };

  const { scale, scaleFits } = v3 ? model3dViews(prim, p, area, v3) : from3D ? { scale: 1, scaleFits: true } : p.part === "shaft" ? shaftViews(prim, p, area) : p.part === "disc" ? discViews(prim, p, area) : plateViews(prim, p, area);
  if (!v3 && views3dStore.pending(p)) {
    prim.push({ t: "text", p: { x: area.x, y: area.y + area.h - 2 }, text: "Ansichten aus dem 3D-Modell werden berechnet …", size: 3, anchor: "start", color: "#b3261e" });
  }

  // ---------- Status oben ----------
  const statusText =
    status === "reviewed" && p.review
      ? `Status: ${STATUS_LABEL[status]} (${p.review.by}, ${p.review.date})`
      : status === "missing"
        ? "Status: ANGABEN FEHLEN - nicht für die Fertigung"
        : `Status: ${STATUS_LABEL[status].toUpperCase()} - vor Fertigung fachlich prüfen lassen`;
  prim.push({ t: "text", p: { x: fx + 4, y: fy + 7 }, text: statusText, size: 4.5, anchor: "start", bold: true, color: status === "reviewed" ? "#116329" : "#b3261e" });
  if (!scaleFits) {
    prim.push({ t: "text", p: { x: fx + fw - 4, y: fy + 7 }, text: "Achtung: Teil passt im gewählten Maßstab nicht aufs Blatt", size: 3, anchor: "end", color: "#b3261e" });
  }

  // ---------- von Hand ergänzte Maße, Mittellinien und Hinweise ----------
  for (const n of p.sheet.notes ?? []) if (n.src === (from3D ? "3d" : "2d")) prim.push(...notePrims(n, scale));

  // ---------- Schriftfeld ----------
  titleBlock(prim, p, { x: fx + fw - TITLE_W, y: fy + fh - TITLE_H }, scale, status, today, from3D ? v3 : undefined);

  // Hinweis unterhalb des Rahmens
  prim.push({ t: "text", p: { x: fx, y: size.h - 4 }, text: "Darstellung an ISO 128 / ISO 129-1 angelehnt, nicht normgeprüft.", size: 2.2, anchor: "start", color: "#555555" });

  return { width: size.w, height: size.h, primitives: prim, status, scale, scaleFits };
}

/* ------------------------------------------------------------------ */

type Area = { x: number; y: number; w: number; h: number };

/**
 * Ansichten aus dem 3D-Modell (Projektionsmethode 1): Vorderansicht, Draufsicht darunter, Seitenansicht von links rechts daneben.
 * Kanten und verdeckte Kanten kommen aus dem CAD-Kern. Bemaßt werden die Außenmaße; die Liste der Konstruktionsschritte steht nicht auf dem Blatt.
 */
function model3dViews(prim: Primitive[], p: Project, area: Area, v: Views3D): { scale: number; scaleFits: boolean } {
  const ext = (l: Views3D["front"]) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const poly of [...l.visible, ...l.hidden]) for (let i = 0; i < poly.length; i += 2) { x0 = Math.min(x0, poly[i]); x1 = Math.max(x1, poly[i]); y0 = Math.min(y0, poly[i + 1]); y1 = Math.max(y1, poly[i + 1]); }
    return Number.isFinite(x0) ? { x0, x1, y0, y1, w: Math.max(x1 - x0, 1e-3), h: Math.max(y1 - y0, 1e-3) } : { x0: 0, x1: 1, y0: 0, y1: 1, w: 1, h: 1 };
  };
  const F = ext(v.front), T = ext(v.top), L = ext(v.left);
  const tableH = 0;
  const dimL = DIM_GAP + DIM_STEP + 6, dimB = DIM_GAP + DIM_STEP + 4, top = 8, gap = VIEW_GAP;
  const fit = Math.min((area.w - dimL - gap - 4) / (F.w + L.w), (area.h - tableH - top - dimB - gap) / (F.h + T.h));
  const auto = SCALES.find((q) => q.value <= fit)?.value ?? SCALES[SCALES.length - 1].value;
  const scale = p.sheet.scale ?? auto;
  const scaleFits = scale <= fit + 1e-9;
  const ox = area.x + dimL, oy = area.y + top;
  const place = (E: ReturnType<typeof ext>, x: number, y: number) => (u: number, w: number): Point => ({ x: x + (u - E.x0) * scale, y: y + (E.y1 - w) * scale });
  const pF = place(F, ox, oy);
  const pT = place(T, ox + (T.x0 - F.x0) * scale, oy + F.h * scale + gap);
  const pL = place(L, ox + F.w * scale + gap, oy + (F.y1 - L.y1) * scale);
  const draw = (l: Views3D["front"], P: (u: number, w: number) => Point) => {
    const pl = (poly: number[], kind: LineKind) => { const pts: Point[] = []; for (let i = 0; i < poly.length; i += 2) pts.push(P(poly[i], poly[i + 1])); prim.push({ t: "polyline", pts, kind }); };
    for (const q of l.hidden) pl(q, "hidden");
    for (const q of l.visible) pl(q, "thick");
  };
  draw(v.front, pF); draw(v.top, pT); draw(v.left, pL);
  const label = (P: (u: number, w: number) => Point, E: ReturnType<typeof ext>, text: string) => { const a = P(E.x0, E.y1); prim.push({ t: "text", p: { x: a.x, y: a.y - 3 }, text, size: LABEL_H, anchor: "start", color: "#555555" }); };
  label(pF, F, "Vorderansicht"); label(pT, T, "Draufsicht"); label(pL, L, "Seitenansicht von links");
  // Außenmaße aus dem Hüllquader des Körpers
  const [[bx0, by0, bz0], [bx1, by1, bz1]] = v.bbox;
  const fl = pF(F.x0, F.y0), fh = pF(F.x0, F.y1);
  linearDim(prim, fh, fl, { x: fl.x - DIM_GAP - 4, y: fh.y }, { x: fl.x - DIM_GAP - 4, y: fl.y }, bz1 - bz0, "v");
  const tl = pT(T.x0, T.y0), tr = pT(T.x1, T.y0);
  linearDim(prim, tl, tr, { x: tl.x, y: tl.y + DIM_GAP + 2 }, { x: tr.x, y: tr.y + DIM_GAP + 2 }, bx1 - bx0, "h");
  const tt = pT(T.x0, T.y1);
  linearDim(prim, tt, tl, { x: tl.x - DIM_GAP - 4, y: tt.y }, { x: tl.x - DIM_GAP - 4, y: tl.y }, by1 - by0, "v");
  prim.push({ t: "text", p: { x: area.x + area.w, y: area.y + 2 }, text: "Ansichten aus dem 3D-Modell (verdeckte Kanten gestrichelt)", size: 2.5, anchor: "end", color: "#555555" });
  return { scale, scaleFits };
}

/** Platte: Draufsicht mit Vorder-, Seiten- und 3D-Ansicht. */
function plateViews(prim: Primitive[], p: Project, area: Area): { scale: number; scaleFits: boolean } {
  // ---------- Teil ----------
  const outer = outerContour(p);
  const notches = p.shapes.filter((s): s is Notch => s.kind === "notch" && s.origin === "user");
  const pbox = outer ? partBox(outer) : null;
  let ol = outer ? cutOutline(outline(outer), pbox!, notches) : null;
  if (ol && ol.pts.length < 3) ol = outline(outer!); // Nut trennt das Teil vollständig: ohne Ausschnitt zeichnen
  const holes = p.shapes.filter((s): s is Hole => s.kind === "hole" && s.origin === "user");
  const slots = p.shapes.filter((s): s is Slot => s.kind === "slot" && s.origin === "user");
  const allPts: Point[] = [];
  const cutouts = outer ? cutoutContours(p) : [];
  const cutShapes: Cutout[] = cutouts.map((c) => { const o = outline(c); return { pts: o.pts, smooth: o.smooth }; });
  if (outer) { const b = exactBounds(outer); allPts.push({ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }); }
  for (const h of holes) allPts.push({ x: h.center.x - h.diameter / 2, y: h.center.y - h.diameter / 2 }, { x: h.center.x + h.diameter / 2, y: h.center.y + h.diameter / 2 });
  for (const s of slots) allPts.push(...slotOutline(s, 8));
  const bb = bounds(allPts) ?? { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const partW = Math.max(bb.maxX - bb.minX, 1), partH = Math.max(bb.maxY - bb.minY, 1);

  // Weitere Ansichten nur mit eingetragener Dicke (wird nie geschätzt).
  // Verschieden dicke Teile: Stufen; maßgeblich für Platz und Ansichten ist die größte Dicke.
  const layers = outer ? thicknessLayers(p) : null;
  const t = layers ? layers[layers.length - 1].z1 : p.meta.thickness;
  const views = outer !== null && t !== null && t > 0;
  const tt = views ? (t as number) : 0;
  const gap = views ? VIEW_GAP : 0;

  // Platz für Maßketten: unten/links je nach Anzahl Bohrungsmaße
  // (je verschiedener Lage eine Maßlinie, dazu eine für die Kontur)
  const uniq = (vals: number[]) => new Set(vals.map((v) => v.toFixed(3))).size;
  const dimBottom = DIM_GAP + DIM_STEP * (uniq([...holes.map((h) => h.center.x), ...slots.map((s) => s.start.x), ...cutouts.map((c) => cutAnchor(c).x)]) + 1 + (outer && hasArcs(outer) ? 1 : 0)) + 6;
  const dimLeft = DIM_GAP + DIM_STEP * (uniq([...holes.map((h) => h.center.y), ...slots.map((s) => s.start.y), ...cutouts.map((c) => cutAnchor(c).y)]) + 1 + (outer && hasArcs(outer) ? 1 : 0) + (layers ? layers.length - 1 : 0)) + 6;
  const topSpace = views ? 8 : dimBottom, rightSpace = views ? 8 : dimLeft;
  const isoBox = { x: area.x + area.w - ISO_W, y: area.y + area.h - ISO_H, w: ISO_W, h: ISO_H };
  /**
   * Anordnung berechnen. Zuerst wird die ganze Breite versucht (Ansichten links
   * ausgerichtet); überdecken sie dabei das 3D-Feld unten rechts, wird rechts eine
   * Spalte für die 3D-Ansicht freigehalten.
   */
  const layout = (reserve: boolean) => {
    const ortho = { x: area.x, y: area.y, w: area.w - (reserve ? ISO_W + 5 : 0), h: area.h };
    const fitScale = Math.min((ortho.w - dimLeft - rightSpace - gap) / (partW + tt), (ortho.h - dimBottom - topSpace - gap) / (partH + tt));
    const autoScale = SCALES.find((s) => s.value <= fitScale)?.value ?? SCALES[SCALES.length - 1].value;
    const scale = p.sheet.scale ?? autoScale;
    // Vorderansicht über der Draufsicht, Seitenansicht von links rechts daneben (Projektionsmethode 1)
    const groupW = (partW + tt) * scale + gap, groupH = (partH + tt) * scale + gap;
    const availX0 = ortho.x + dimLeft, availX1 = ortho.x + ortho.w - rightSpace;
    const availY0 = ortho.y + topSpace, availY1 = ortho.y + ortho.h - dimBottom;
    const gx0 = views && !reserve ? availX0 : availX0 + (availX1 - availX0 - groupW) / 2;
    const gy0 = availY0 + (availY1 - availY0 - groupH) / 2;
    // belegte Flächen: Draufsicht mit Maßen sowie die Seitenansicht
    const mainTop = gy0 + tt * scale + gap, mainRight = gx0 + partW * scale, mainBottom = mainTop + partH * scale;
    const used: Box[] = [
      { x0: area.x, y0: area.y, x1: mainRight + DIM_GAP + 6, y1: mainBottom + dimBottom },
      { x0: mainRight + gap - 2, y0: mainTop - 2, x1: mainRight + gap + tt * scale + 4, y1: mainBottom + 2 },
    ];
    const clash = views && !reserve && used.some((b) => overlaps(b, { x0: isoBox.x, y0: isoBox.y, x1: isoBox.x + isoBox.w, y1: isoBox.y + isoBox.h }));
    return { fitScale, scale, gx0, gy0, clash };
  };
  let L = layout(false);
  if (L.clash || (views && L.fitScale < (p.sheet.scale ?? 0))) L = layout(true);
  const { fitScale, scale, gx0, gy0 } = L;
  const scaleFits = scale <= fitScale + 1e-9;
  const mainTop = gy0 + tt * scale + gap;
  const mainRight = gx0 + partW * scale;
  // Welt (y oben) -> Blatt (y unten)
  const T = (q: Point): Point => ({ x: gx0 + (q.x - bb.minX) * scale, y: mainTop + (bb.maxY - q.y) * scale });
  const cx = gx0 + (partW * scale) / 2, cy = mainTop + (partH * scale) / 2;

  if (outer) {
    prim.push({ t: "polygon", pts: ol!.pts.map(T), kind: "thick" });
    // Gedachte scharfe Ecken bei Fasen/Radien als schmale Linien (Bezug für die Längenmaße)
    outer.points.forEach((q, i) => {
      const g = cornerGeometry(outer, i);
      if (!g) return;
      prim.push({ t: "line", a: T(g.t1), b: T(q), kind: "thin" }, { t: "line", a: T(g.t2), b: T(q), kind: "thin" });
    });
    // Stufenkanten (dickere Teile) in der Draufsicht
    for (const L of layers?.slice(1) ?? []) for (const c of L.pieces) prim.push({ t: "polygon", pts: outline(c).pts.map(T), kind: "thick" });
    dimensionContour(prim, outer, T);
    refLinesTop(prim, p, T, bounds(ol!.pts.map(T))!);
  }
  const ref = referencePoint(p);
  // Gleiche Lagemaße (z. B. zwei Bohrungen auf gleicher Höhe) nur einmal bemaßen
  const doneX = new Map<string, number>(), doneY = new Map<string, number>();
  const labelBoxes: Box[] = [];
  // Konturkanten als Hindernisse, damit Beschriftungen nicht auf Linien liegen
  if (outer) {
    const pts = ol!.pts.map(T);
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      labelBoxes.push({ x0: Math.min(a.x, b.x) - 0.8, y0: Math.min(a.y, b.y) - 0.8, x1: Math.max(a.x, b.x) + 0.8, y1: Math.max(a.y, b.y) + 0.8, edge: true });
    });
  }
  const steps = p.shapes.filter((s): s is PlateStep => s.kind === "step");
  const grooves: { rect: Rect; depth: number | null; full?: boolean }[] = notches.filter((n) => n.depthType === "blind").map((n) => ({ rect: notchRect(pbox!, n), depth: n.depth }));
  if (pbox) for (const st of steps) grooves.push({ rect: stepRect(pbox, st), depth: st.depth, full: true });
  if (views && outer) {
    const th = t as number;
    const ob = exactBounds(outer);
    const vLayers: ViewLayer[] | null = layers ? layers.map((L, i) => ({ z0: L.z0, z1: L.z1, pieces: i === 0 ? [{ pts: ol!.pts, smooth: ol!.smooth }] : L.pieces.map((c) => { const o = outline(c); return { pts: o.pts, smooth: o.smooth }; }) })) : null;
    const tAt = (q: Point) => thicknessAt(layers, th, q);
    const TA = (u: number, z: number): Point => ({ x: T({ x: u, y: 0 }).x, y: mainTop - gap - z * scale });
    const TR = (u: number, z: number): Point => ({ x: mainRight + gap + z * scale, y: T({ x: 0, y: u }).y });
    // Schnittverlauf waagrecht -> ersetzt die Vorderansicht, senkrecht -> ersetzt die Seitenansicht
    const secH = (p.lines ?? []).find((l) => l.type === "section" && isHorizontal(l)) ?? null;
    const secV = (p.lines ?? []).find((l) => l.type === "section" && isVertical(l)) ?? null;
    const drawView = (axis: "x" | "y", map: (u: number, z: number) => Point, sec: typeof secH): string | null => {
      if (sec) {
        const s = vLayers ? layeredSection(vLayers, holes, slots, grooves, tAt, sec, cutShapes) : plateSection({ contour: ol!.pts, smooth: ol!.smooth, holes, slots, grooves, cutouts: cutShapes, t: th, line: sec });
        if (s.hit && s.material.length) {
          // 1. sichtbare Kanten hinter der Schnittebene, 2. Schnittfläche deckend darüber, 3. Schraffur
          for (const [u0, z0, u1, z1] of s.visible) prim.push({ t: "line", a: map(u0, z0), b: map(u1, z1), kind: "thick" });
          for (const pg of s.material) {
            const rings = pg.map((ring) => ring.slice(0, -1).map(([u, z]) => map(u, z)));
            prim.push({ t: "polygon", pts: rings[0], kind: "thick", fill: "#ffffff" });
            // Hohlräume innerhalb der Schnittfläche bleiben frei
            for (const hole of rings.slice(1)) prim.push({ t: "polygon", pts: hole, kind: "thick" });
          }
          const rings = s.material.flatMap((pg) => pg.map((ring) => ring.slice(0, -1).map(([u, z]) => map(u, z))));
          hatch(prim, rings, Math.max(1, Math.min(2.5, (th * scale) / 3)));
          for (const [u0, z0, u1, z1] of s.thin) prim.push({ t: "line", a: map(u0, z0), b: map(u1, z1), kind: "thin" });
          const ez = 2 / scale;
          for (const u of s.axes) prim.push({ t: "line", a: map(u, -ez), b: map(u, th + ez), kind: "center" });
          return `Schnitt ${sectionLetter(p, sec)}–${sectionLetter(p, sec)}`;
        }
      }
      const ev = { contour: ol!.pts, smooth: ol!.smooth, holes, slots, grooves, cutouts: cutShapes, t: th, axis, map };
      prim.push(...(vLayers ? steppedView(ev, vLayers, tAt) : edgeView(ev)));
      return null;
    };
    const nameA = drawView("x", TA, secH);
    const nameR = drawView("y", TR, secV);
    // Mittel- und Symmetrielinien, die parallel zu einer Ansicht stehen, dort mit eintragen
    for (const l of p.lines ?? []) {
      if (l.type === "section") continue;
      const ez = 2 / scale;
      if (isVertical(l)) prim.push({ t: "line", a: TA(l.a.x, -ez), b: TA(l.a.x, th + ez), kind: "center" });
      else if (isHorizontal(l)) prim.push({ t: "line", a: TR(l.a.y, -ez), b: TR(l.a.y, th + ez), kind: "center" });
    }
    const a0 = TA(ob.minX, th + 2), a1 = TA(ob.maxX, -2);
    labelBoxes.push({ x0: a0.x - 1, y0: a0.y - 1, x1: a1.x + 1, y1: a1.y + 1 });
    const r0 = TR(ob.maxY, -2), r1 = TR(ob.minY, th + 2);
    labelBoxes.push({ x0: r0.x - 1, y0: r0.y - 1, x1: r1.x + 1, y1: r1.y + 1 });
    // Dickenmaß links neben der Vorderansicht (bei Stufen je Dicke eines, von innen nach außen)
    const p1 = TA(ob.minX, 0);
    (vLayers ?? [{ z0: 0, z1: th, pieces: [{ pts: ol!.pts }] }]).forEach((L, i) => {
      const u = Math.min(...L.pieces.flatMap((pc) => pc.pts.map((q) => q.x)));
      const p2 = TA(u, L.z1);
      const xd = p1.x - DIM_GAP - i * DIM_STEP;
      linearDim(prim, p1, p2, { x: xd, y: p1.y }, { x: xd, y: p2.y }, L.z1, "v");
    });
    // Ansichtsnamen
    const label = (pt: Point, text: string) => {
      prim.push({ t: "text", p: pt, text, size: LABEL_H, anchor: "start", color: "#555555" });
      labelBoxes.push({ x0: pt.x - 0.5, y0: pt.y - LABEL_H - 0.5, x1: pt.x + text.length * LABEL_H * 0.55, y1: pt.y + 0.8 });
    };
    label({ x: TA(ob.minX, th).x, y: TA(ob.minX, th).y - 3 }, nameA ?? "Vorderansicht");
    label({ x: T({ x: ob.minX, y: ob.maxY }).x, y: mainTop - 3 }, "Draufsicht");
    label({ x: TR(ob.maxY, 0).x, y: mainTop - 3 }, nameR ?? "Seitenansicht von links");
    // Kleine 3D-Ansicht unten rechts über dem Schriftfeld
    const box = { ...isoBox, h: ISO_H - 5 };
    labelBoxes.push({ x0: isoBox.x, y0: isoBox.y, x1: isoBox.x + isoBox.w, y1: isoBox.y + isoBox.h });
    prim.push(...isoView(ol!.pts, holes, th, box, ol!.smooth, slots, grooves.map((g) => rectPts(g.rect)), vLayers ?? undefined, tAt, cutShapes));
    prim.push({ t: "text", p: { x: box.x + box.w / 2, y: area.y + area.h - 1 }, text: "3D-Ansicht (nur zur Veranschaulichung, nicht bemaßt)", size: 2, anchor: "middle", color: "#555555" });
  }
  // Bereits gezeichnete Maßzahlen und Maßlinien sind ebenfalls Hindernisse
  labelBoxes.push(...obstaclesOf(prim));
  // Bohrungen selbst sind Hindernisse für Beschriftungen
  const holeBoxes: Box[] = holes.map((h) => {
    const c = T(h.center);
    const rr = (Math.max(h.diameter, h.counterbore?.diameter ?? 0, (h.thread && threadNominal(h.thread.designation)) || 0) / 2) * scale + 0.8;
    return { x0: c.x - rr, y0: c.y - rr, x1: c.x + rr, y1: c.y + rr };
  });
  labelBoxes.push(...holeBoxes);
  const slotBoxes: Box[] = slots.map((s) => {
    const b = bounds(slotOutline(s, 8).map(T))!;
    return { x0: b.minX - 0.8, y0: b.minY - 0.8, x1: b.maxX + 0.8, y1: b.maxY + 0.8 };
  });
  labelBoxes.push(...slotBoxes);
  // Lagemaße (waagrecht unter dem Teil, senkrecht links davon); gleiche Werte nur einmal
  const positionDims = (c: Point, r: number, off: Point, est = false) => {
    const R = T(ref);
    const partBottom = T({ x: 0, y: bb.minY }).y;
    const partLeft = T({ x: bb.minX, y: 0 }).x;
    const kx = fmtNum(off.x), ky = fmtNum(off.y);
    if (!doneX.has(kx) && Math.abs(off.x) > 1e-9) {
      doneX.set(kx, doneX.size);
      const yDim = partBottom + DIM_GAP + DIM_STEP * doneX.size;
      linearDim(prim, { x: R.x, y: partBottom }, { x: c.x, y: c.y + r }, { x: R.x, y: yDim }, { x: c.x, y: yDim }, off.x, "h", "", false, 0, est ? "≈" + fmtNum(off.x) : "");
    }
    if (!doneY.has(ky) && Math.abs(off.y) > 1e-9) {
      doneY.set(ky, doneY.size);
      const xDim = partLeft - DIM_GAP - DIM_STEP * doneY.size;
      linearDim(prim, { x: partLeft, y: R.y }, { x: c.x - r, y: c.y }, { x: xDim, y: R.y }, { x: xDim, y: c.y }, off.y, "v", "", false, 0, est ? "≈" + fmtNum(off.y) : "");
    }
  };
  // Außenform mit Bögen: Gesamtmaße (die Bögen selbst bekommen Radien)
  if (outer && hasArcs(outer) && !circleOf(outer) && !outer.ellipse) {
    const b = exactBounds(outer), est = outer.edgeStatus.some((s) => s !== "confirmed");
    const lo = T({ x: b.minX, y: b.minY }), hi = T({ x: b.maxX, y: b.maxY });
    const text = (v: number) => (est ? `(≈${fmtNum(v)})` : `(${fmtNum(v)})`);
    // Läuft schon eine gerade Kante über die ganze Breite bzw. Höhe, steht das Maß bereits dort
    const spans = (k: "x" | "y", full: number) => outer.edgeStatus.some((_, i) => {
      const p = outer.points[i], q = outer.points[(i + 1) % outer.points.length], o = k === "x" ? "y" : "x";
      return !isArcEdge(outer, i) && Math.abs(p[o] - q[o]) < 1e-6 && Math.abs(Math.abs(p[k] - q[k]) - full) < 1e-6;
    });
    const W = b.maxX - b.minX, H = b.maxY - b.minY;
    if (!spans("x", W)) { doneX.set("gesamt", 1); linearDim(prim, lo, { x: hi.x, y: lo.y }, { x: lo.x, y: lo.y + DIM_GAP + DIM_STEP }, { x: hi.x, y: lo.y + DIM_GAP + DIM_STEP }, W, "h", "", false, 0, text(W)); }
    if (!spans("y", H)) { doneY.set("gesamt", 1); linearDim(prim, lo, { x: lo.x, y: hi.y }, { x: lo.x - DIM_GAP - DIM_STEP, y: lo.y }, { x: lo.x - DIM_GAP - DIM_STEP, y: hi.y }, H, "v", "", false, 0, text(H)); }
    labelBoxes.push(...obstaclesOf(prim.slice(-20)));
  }
  // Ausschnitte (Durchbrüche): Umriss, Mittellinien, Maße, Lage
  cutouts.forEach((_, i) => {
    prim.push({ t: "polygon", pts: cutShapes[i].pts.map(T), kind: "thick" });
    const b = bounds(cutShapes[i].pts.map(T))!;
    labelBoxes.push({ x0: b.minX - 0.8, y0: b.minY - 0.8, x1: b.maxX + 0.8, y1: b.maxY + 0.8, edge: true });
  });
  for (const c of cutouts) {
    const a = T(cutAnchor(c)), b = exactBounds(c);
    if (circleOf(c) || c.ellipse) centerCross(prim, c, T, scale);
    const at = circleOf(c) || c.ellipse ? roundTip(c, T) : T({ x: (b.minX + b.maxX) / 2, y: b.maxY });
    const lines = shapeCalloutLines(c, fmtNum);
    if (lines.length) holeCallout(prim, at, 0, lines, labelBoxes);
    else dimensionContour(prim, c, T);
    arcCallouts(prim, c, T, labelBoxes);
    c.points.forEach((_, i) => { const g = cornerGeometry(c, i), text = cornerLabel(c, i, fmtNum); if (g && text) holeCallout(prim, T(g.mid), 0, [text], labelBoxes); });
    positionDims(a, 0, { x: cutAnchor(c).x - ref.x, y: cutAnchor(c).y - ref.y }, c.positionStatus !== "confirmed");
  }
  // Offene Nuten: Flanken (bei nicht durchgehender Nut; durchgehende sind Teil der Kontur), Beschriftung, Lage
  if (outer) {
    const before = prim.length;
    for (const n of notches) {
      if (n.depthType === "blind") prim.push({ t: "polyline", pts: notchInnerEdges(pbox!, n).map(T), kind: "thick" });
      const lines = notchCalloutLines(n, fmtNum, true);
      if (lines.length) holeCallout(prim, T(notchInnerMid(pbox!, n)), 0, lines, labelBoxes);
      {
        const r = notchRect(pbox!, n);
        const anchor = n.side === "bottom" ? { x: r.x0, y: pbox!.y0 } : n.side === "top" ? { x: r.x0, y: r.y0 } : n.side === "left" ? { x: pbox!.x0, y: r.y0 } : { x: r.x0, y: r.y0 };
        positionDims(T(anchor), 0, notchOffsetVec(n), n.positionStatus !== "confirmed");
      }
    }
    labelBoxes.push(...obstaclesOf(prim.slice(before)));
  }
  // Absätze: innere Kante, Beschriftung, Lage der Kante
  if (outer && pbox) {
    const before = prim.length;
    for (const st of steps) {
      const [a, b] = stepInnerLine(pbox, st);
      prim.push({ t: "line", a: T(a), b: T(b), kind: "thick" });
      const lines = stepCalloutLines(st, fmtNum, p.meta.thickness);
      if (lines.length) holeCallout(prim, T({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), 0, lines, labelBoxes);
      {
        const horiz = st.side === "bottom" || st.side === "top";
        const anchor = horiz ? { x: pbox.x0, y: a.y } : { x: a.x, y: pbox.y0 };
        positionDims(T(anchor), 0, horiz ? { x: 0, y: a.y - ref.y } : { x: a.x - ref.x, y: 0 }, st.widthStatus !== "confirmed");
      }
    }
    labelBoxes.push(...obstaclesOf(prim.slice(before)));
  }
  holes.forEach((h, hi) => {
    const c = T(h.center);
    const r = (h.diameter / 2) * scale;
    prim.push({ t: "circle", c, r, kind: "thick" });
    // Flachsenkung: zweiter sichtbarer Kreis
    let outerR = r;
    if (h.counterbore?.diameter) {
      outerR = Math.max(outerR, (h.counterbore.diameter / 2) * scale);
      prim.push({ t: "circle", c, r: (h.counterbore.diameter / 2) * scale, kind: "thick" });
    }
    // Gewinde (Draufsicht): Kernloch als breite Linie, Nenndurchmesser als schmaler Dreiviertelkreis
    const nom = h.thread ? threadNominal(h.thread.designation) : null;
    if (nom !== null && nom > h.diameter) {
      const rn = (nom / 2) * scale;
      outerR = Math.max(outerR, rn);
      prim.push({ t: "polyline", pts: arcPoints(c, rn, 100, 370), kind: "thin" });
    }
    const e = outerR + 3; // Mittellinien 3 mm über den Kreis hinaus
    prim.push({ t: "line", a: { x: c.x - e, y: c.y }, b: { x: c.x + e, y: c.y }, kind: "center" });
    prim.push({ t: "line", a: { x: c.x, y: c.y - e }, b: { x: c.x, y: c.y + e }, kind: "center" });
    const lines = holeCalloutLines(h, fmtNum, true);
    if (lines.length) holeCallout(prim, c, outerR, lines, labelBoxes, holeBoxes[hi]);
    if (outer) positionDims(c, r, holeOffset(p, h), h.positionStatus !== "confirmed");
  });
  // Nuten mit runden Enden
  slots.forEach((s) => {
    prim.push({ t: "polygon", pts: slotOutline(s).map(T), kind: "thick" });
    const a = T(s.start), b = T(s.end);
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, nrm = { x: -u.y, y: u.x };
    const r = (s.width / 2) * scale, e = r + 3;
    prim.push({ t: "line", a: { x: a.x - u.x * e, y: a.y - u.y * e }, b: { x: b.x + u.x * e, y: b.y + u.y * e }, kind: "center" });
    for (const c of [a, b]) prim.push({ t: "line", a: { x: c.x - nrm.x * e, y: c.y - nrm.y * e }, b: { x: c.x + nrm.x * e, y: c.y + nrm.y * e }, kind: "center" });
    const lines = slotCalloutLines(s, fmtNum, true);
    if (lines.length) holeCallout(prim, b, r, lines, labelBoxes);
    if (outer) positionDims(a, r, slotOffset(p, s), s.positionStatus !== "confirmed");
  });
  // Fasen und Radien beschriften
  if (outer) {
    if (circleOf(outer) || outer.ellipse) { centerCross(prim, outer, T, scale); holeCallout(prim, roundTip(outer, T), 0, shapeCalloutLines(outer, fmtNum), labelBoxes); }
    arcCallouts(prim, outer, T, labelBoxes);
    outer.points.forEach((_, i) => {
      const g = cornerGeometry(outer, i);
      const text = cornerLabel(outer, i, fmtNum);
      if (g && text) holeCallout(prim, T(g.mid), 0, [text], labelBoxes);
    });
  }
  if (!outer && holes.length === 0) {
    prim.push({ t: "text", p: { x: cx, y: cy }, text: "Noch keine bestätigte Geometrie vorhanden", size: 5, anchor: "middle", color: "#888888" });
  }
  if (prim.some((q) => q.t === "text" && q.text.includes("≈"))) {
    prim.push({ t: "text", p: { x: area.x + area.w, y: area.y + area.h + 2 }, text: "≈ = gezeichneter Wert, noch nicht bestätigt", size: TEXT_H * 0.8, anchor: "end", color: "#555555" });
  }
  if (!views && p.meta.thickness !== null) {
    prim.push({ t: "text", p: { x: area.x, y: area.y + area.h + 2 }, text: `Dicke t = ${fmtNum(p.meta.thickness)}`, size: TEXT_H, anchor: "start" });
  }
  if (outer && p.meta.thickness === null) {
    prim.push({ t: "text", p: { x: area.x, y: area.y + area.h + 2 }, text: "Vorder-, Seiten- und 3D-Ansicht erscheinen, sobald die Höhe eingetragen ist.", size: 2.8, anchor: "start", color: "#b3261e" });
  }

  return { scale, scaleFits };
}

/**
 * Welle: Vorderansicht (Achse waagrecht) mit Durchmessern und Längen,
 * rechts daneben die Seitenansicht von links (Projektionsmethode 1).
 * Gezeichnet wird nur, wenn alle Durchmesser und Längen eingetragen sind.
 */
function shaftViews(prim: Primitive[], p: Project, area: Area): { scale: number; scaleFits: boolean } {
  const sh = p.shaft;
  if (!shaftComplete(sh)) {
    const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
    prim.push({ t: "text", p: { x: cx, y: cy - 6 }, text: "Welle: Angaben fehlen", size: 5, anchor: "middle", color: "#b3261e" });
    shaftIssues(p, fmtNum).filter((i) => i.level === "missing").slice(0, 4).forEach((i, k) =>
      prim.push({ t: "text", p: { x: cx, y: cy + 2 + k * 5 }, text: i.text, size: 3, anchor: "middle", color: "#888888" }));
    return { scale: p.sheet.scale ?? 1, scaleFits: true };
  }
  const placed = placeSegments(sh);
  const L = shaftLength(sh)!, D = shaftMaxDiameter(sh)!;
  const grooves = placedGrooves(sh, placed), keyways = placedKeyways(sh, placed);
  // Querschnitt je Passfedernut rechts neben der Seitenansicht (gleiche Nuten auf gleichem Ø nur einmal)
  const sections = keyways.filter((k, i) => keyways.findIndex((q) => q.w === k.w && q.depth === k.depth && q.r === k.r) === i).slice(0, 3);
  const secW = sections.reduce((a, k) => a + 2 * k.r, 0), secGap = sections.length * SEC_GAP;
  const gap = VIEW_GAP, left = 10, right = 8 + (sections.length ? 8 : 0), top = 12 + (keyways.length ? DIM_GAP + 6 : 0);
  const dimBottom = DIM_GAP + DIM_STEP * (placed.length > 1 ? 2 : 1) + 6;
  const availW = area.w - left - right - gap - secGap, availH = area.h - top - dimBottom;
  const fitScale = Math.min(availW / (L + D + secW), availH / D);
  const autoScale = SCALES.find((q) => q.value <= fitScale)?.value ?? SCALES[SCALES.length - 1].value;
  const scale = p.sheet.scale ?? autoScale;
  const groupW = (L + D + secW) * scale + gap;
  const gx0 = area.x + left + Math.max(0, (availW + gap - groupW) / 2);
  const cy = area.y + top + Math.max(0, (availH - D * scale) / 2) + (D * scale) / 2;
  const T = (q: Point): Point => ({ x: gx0 + q.x * scale, y: cy - q.y * scale });

  // Vorderansicht
  const outlinePts = shaftOutline(placed, grooves).map(T);
  prim.push({ t: "polygon", pts: outlinePts, kind: "thick" });
  for (const e of crossEdges(placed, grooves)) prim.push({ t: "line", a: T({ x: e.x, y: e.r }), b: T({ x: e.x, y: -e.r }), kind: "thick" });
  prim.push({ t: "line", a: { x: T({ x: 0, y: 0 }).x - 4, y: cy }, b: { x: T({ x: L, y: 0 }).x + 4, y: cy }, kind: "center" });
  prim.push({ t: "text", p: { x: gx0, y: cy - (D * scale) / 2 - 4 }, text: "Vorderansicht", size: LABEL_H, anchor: "start", color: "#555555" });
  // Durchmesser je Absatz (Maßlinie quer über den Absatz)
  let threadDims = false;
  for (const s of placed) {
    const mx = (s.x0 + s.x1) / 2;
    const a = T({ x: mx, y: -s.r }), b = T({ x: mx, y: s.r });
    const th = s.seg.thread;
    // Gewinde: Bezeichnung statt Ø, Kerndurchmesser als schmale Linie, Gewindeende als breite Linie
    linearDim(prim, a, b, a, b, s.r * 2, "v", "Ø", false, Math.max(0, s.r * scale * 0.5 - 1), th?.designation.trim() ? th.designation.trim() : "");
    const span = threadSpan(s);
    if (th && span) {
      if (th.minor !== null && th.minor < s.r * 2) {
        const rm = th.minor / 2;
        prim.push({ t: "line", a: T({ x: span.x0, y: rm }), b: T({ x: span.x1, y: rm }), kind: "thin" }, { t: "line", a: T({ x: span.x0, y: -rm }), b: T({ x: span.x1, y: -rm }), kind: "thin" });
      }
      if (span.end !== null) {
        prim.push({ t: "line", a: T({ x: span.end, y: s.r }), b: T({ x: span.end, y: -s.r }), kind: "thick" });
        if (th.length !== null) {
          const y = cy - (D * scale) / 2 - DIM_GAP;
          const p1 = T({ x: span.x0, y: s.r }), p2 = T({ x: span.x1, y: s.r });
          linearDim(prim, p1, p2, { x: p1.x, y }, { x: p2.x, y }, th.length, "h");
          threadDims = true;
        }
      }
    }
  }
  // Passfedernuten: Umriss, Länge und Abstand über der Welle, Schnittverlauf mit Kennbuchstabe
  const yTop = cy - (D * scale) / 2 - DIM_GAP;
  for (const k of keyways) {
    prim.push({ t: "polygon", pts: slotOutline({ start: { x: k.x0 + k.w / 2, y: 0 }, end: { x: k.x1 - k.w / 2, y: 0 }, width: k.w } as Slot).map(T), kind: "thick" });
    const s = placed[k.index], a = T({ x: k.x0, y: 0 }), b = T({ x: k.x1, y: 0 }), e = T({ x: s.x0, y: s.r });
    linearDim(prim, { x: a.x, y: a.y - 1 }, { x: b.x, y: b.y - 1 }, { x: a.x, y: yTop }, { x: b.x, y: yTop }, k.x1 - k.x0, "h");
    if (k.x0 - s.x0 > 1e-6) linearDim(prim, e, { x: a.x, y: a.y - 1 }, { x: e.x, y: yTop }, { x: a.x, y: yTop }, k.x0 - s.x0, "h");
    threadDims = true;
    const i = sections.findIndex((q) => q.w === k.w && q.depth === k.depth && q.r === k.r);
    if (i < 0) continue;
    const x = b.x - Math.min((k.w / 2) * scale + 1.5, (b.x - a.x) / 3), y0 = T({ x: 0, y: k.r }).y - 2, y1 = T({ x: 0, y: -k.r }).y + 2;
    for (const [y, d] of [[y0, -1], [y1, 1]] as const) {
      prim.push({ t: "line", a: { x, y }, b: { x, y: y + d * 3 }, kind: "thick" }, { t: "line", a: { x, y: y + d * 3 }, b: { x: x + 5, y: y + d * 3 }, kind: "thin" }, { t: "arrow", tip: { x: x + 5, y: y + d * 3 }, dir: { x: 1, y: 0 } });
      prim.push({ t: "text", p: { x: x - 2.2, y: y + d * 3 + (d > 0 ? 1.5 : 1) }, text: keywayLetter(i), size: TEXT_H, anchor: "middle", bold: true });
    }
  }
  if (threadDims) {
    const lbl = prim.find((q) => q.t === "text" && q.text === "Vorderansicht");
    if (lbl && lbl.t === "text") lbl.p = { x: lbl.p.x, y: lbl.p.y - DIM_GAP - 4 };
  }
  // Längen als Kette unter der Welle, Gesamtlänge als Hilfsmaß in Klammern
  const yChain = cy + (D * scale) / 2 + DIM_GAP;
  for (const s of placed) {
    const a = T({ x: s.x0, y: -s.r }), b = T({ x: s.x1, y: -s.r });
    linearDim(prim, a, b, { x: a.x, y: yChain }, { x: b.x, y: yChain }, s.x1 - s.x0, "h");
  }
  if (placed.length > 1) {
    const a = T({ x: 0, y: -placed[0].r }), b = T({ x: L, y: -placed[placed.length - 1].r });
    const y = yChain + DIM_STEP;
    linearDim(prim, a, b, { x: a.x, y }, { x: b.x, y }, L, "h", "", true);
  }
  // Innenbohrungen (verdeckt, Strichlinien)
  const bores = (sh.bores ?? []).filter((b) => b.diameter !== null && (b.through || b.depth !== null));
  const boreEntries: { b: (typeof bores)[number]; tip: Point }[] = [];
  for (const b of bores) {
    const X = (a: number) => (b.side === "left" ? a : L - a);
    const rb = (b.diameter as number) / 2;
    const end = b.through ? L : Math.min(b.depth as number, L);
    const hl = (a0: number, y0: number, a1: number, y1: number, kind: LineKind = "hidden") => {
      prim.push({ t: "line", a: T({ x: X(a0), y: y0 }), b: T({ x: X(a1), y: y1 }), kind });
      prim.push({ t: "line", a: T({ x: X(a0), y: -y0 }), b: T({ x: X(a1), y: -y1 }), kind });
    };
    let start = 0, rEntry = rb;
    const sk = b.sink;
    if (sk?.type === "flat" && sk.diameter !== null && sk.depth !== null && sk.diameter > b.diameter!) {
      const rs = sk.diameter / 2, d = Math.min(sk.depth, end);
      hl(0, rs, d, rs);
      hl(d, rs, d, rb);
      start = d; rEntry = rs;
    } else if (sk?.type === "cone" && sk.diameter !== null && sk.angle !== null && sk.diameter > b.diameter!) {
      const rs = sk.diameter / 2, d = Math.min(coneLength(sk.diameter, b.diameter!, sk.angle), end);
      hl(0, rs, d, rb);
      prim.push({ t: "line", a: T({ x: X(d), y: rb }), b: T({ x: X(d), y: -rb }), kind: "hidden" });
      start = d; rEntry = rs;
    }
    hl(start, rb, end, rb);
    if (!b.through) prim.push({ t: "line", a: T({ x: X(end), y: rb }), b: T({ x: X(end), y: -rb }), kind: "hidden" });
    // Innengewinde: Nenndurchmesser schmal bis zur Gewindetiefe
    const nom = b.thread ? threadNominal(b.thread.designation) : null;
    if (nom !== null && nom / 2 > rb) {
      const td = b.through ? L : b.thread!.depth !== null ? Math.min(b.thread!.depth, end) : null;
      if (td !== null && td > start) hl(start, nom / 2, td, nom / 2, "hidden");
    }
    boreEntries.push({ b, tip: T({ x: X(0), y: rEntry }) });
  }
  // Fasen beschriften
  const taken: Box[] = obstaclesOf(prim);
  outlinePts.forEach((a, i) => {
    const b = outlinePts[(i + 1) % outlinePts.length];
    taken.push({ x0: Math.min(a.x, b.x) - 0.8, y0: Math.min(a.y, b.y) - 0.8, x1: Math.max(a.x, b.x) + 0.8, y1: Math.max(a.y, b.y) + 0.8, edge: true });
  });
  { // Platz der Seitenansicht freihalten (wird erst danach gezeichnet)
    const sx = gx0 + L * scale + gap, half = (D * scale) / 2 + 4;
    taken.push({ x0: sx - 4, y0: cy - half - 6, x1: sx + (D + secW) * scale + secGap + 4, y1: cy + half });
  }
  const K = 1 - Math.SQRT1_2;
  for (const s of placed) {
    if (s.cl > 0) holeCallout(prim, s.tl === "radius" ? T({ x: s.x0 + s.cl * K, y: s.r - s.cl * K }) : T({ x: s.x0 + s.cl / 2, y: s.r - s.cl / 2 }), 0, [s.tl === "radius" ? `R${fmtNum(s.cl)}` : `Fase ${fmtNum(s.cl)} × 45°`], taken);
    if (s.cr > 0) holeCallout(prim, s.tr === "radius" ? T({ x: s.x1 - s.cr * K, y: s.r - s.cr * K }) : T({ x: s.x1 - s.cr / 2, y: s.r - s.cr / 2 }), 0, [s.tr === "radius" ? `R${fmtNum(s.cr)}` : `Fase ${fmtNum(s.cr)} × 45°`], taken);
  }
  for (const g of grooves) {
    holeCallout(prim, T({ x: (g.x0 + g.x1) / 2, y: -g.rg }), 0, [`Einstich ${fmtNum(g.x1 - g.x0)} × Ø${fmtNum(g.rg * 2)}`, `Abstand ${fmtNum(g.x0 - placed[g.index].x0)}`], taken);
  }
  for (const { b, tip } of boreEntries) {
    const lines = boreCalloutLines(b, fmtNum);
    if (lines.length) holeCallout(prim, tip, 0, lines, taken);
  }
  // Seitenansicht von links: sichtbar sind Stirnflächen, die größer sind als alles links davon
  const C = { x: gx0 + L * scale + gap + (D * scale) / 2, y: cy };
  let runMax = 0;
  const drawn = new Set<string>();
  for (const s of placed) {
    const key = s.r.toFixed(4);
    if (s.r > runMax + 1e-9) {
      prim.push({ t: "circle", c: C, r: s.r * scale, kind: "thick" });
      if (s.cl > 0) prim.push({ t: "circle", c: C, r: (s.r - s.cl) * scale, kind: "thick" });
      // Außengewinde von links sichtbar: Kerndurchmesser als schmaler Dreiviertelkreis
      if (s.seg.thread?.side === "left" && s.seg.thread.minor !== null && s.seg.thread.minor < s.r * 2) prim.push({ t: "polyline", pts: arcPoints(C, (s.seg.thread.minor / 2) * scale, 100, 370), kind: "thin" });
      runMax = s.r;
      drawn.add(key);
    } else if (!drawn.has(key)) {
      prim.push({ t: "circle", c: C, r: s.r * scale, kind: "hidden" });
      drawn.add(key);
    }
  }
  // Innenbohrungen in der Seitenansicht: links sichtbar, rechts verdeckt
  for (const b of bores) {
    const kind: LineKind = b.side === "left" ? "thick" : "hidden";
    prim.push({ t: "circle", c: C, r: ((b.diameter as number) / 2) * scale, kind });
    if (b.sink?.diameter && b.sink.diameter > (b.diameter as number)) prim.push({ t: "circle", c: C, r: (b.sink.diameter / 2) * scale, kind });
    const nom = b.thread ? threadNominal(b.thread.designation) : null;
    if (nom !== null && nom > (b.diameter as number)) {
      if (b.side === "left") prim.push({ t: "polyline", pts: arcPoints(C, (nom / 2) * scale, 100, 370), kind: "thin" });
      else prim.push({ t: "circle", c: C, r: (nom / 2) * scale, kind: "hidden" });
    }
  }
  const e = (D * scale) / 2 + 3;
  prim.push({ t: "line", a: { x: C.x - e, y: C.y }, b: { x: C.x + e, y: C.y }, kind: "center" }, { t: "line", a: { x: C.x, y: C.y - e }, b: { x: C.x, y: C.y + e }, kind: "center" });
  prim.push({ t: "text", p: { x: C.x - (D * scale) / 2, y: cy - (D * scale) / 2 - 4 }, text: "Seitenansicht von links", size: LABEL_H, anchor: "start", color: "#555555" });
  // Querschnitte durch die Passfedernuten (Blick nach rechts: die vorn liegende Nut steht rechts)
  let sx = gx0 + (L + D) * scale + gap;
  sections.forEach((k, i) => {
    sx += SEC_GAP + k.r * scale;
    const Q = (q: Point): Point => ({ x: sx + q.x * scale, y: cy - q.y * scale });
    const hw = k.w / 2, w = Math.asin(hw / k.r), floor = k.r - k.depth, n = 72;
    const ring = Array.from({ length: n + 1 }, (_, j) => { const a = w + ((2 * Math.PI - 2 * w) * j) / n; return Q({ x: k.r * Math.cos(a), y: k.r * Math.sin(a) }); });
    ring.push(Q({ x: floor, y: -hw }), Q({ x: floor, y: hw }));
    const rings = [ring];
    prim.push({ t: "polygon", pts: ring, kind: "thick" });
    // Innenbohrung, die bis hierher reicht
    const xm = (k.x0 + k.x1) / 2;
    const rb = Math.max(0, ...bores.filter((b) => b.through || (b.side === "left" ? xm < (b.depth as number) : L - xm < (b.depth as number))).map((b) => (b.diameter as number) / 2));
    if (rb > 0 && rb < floor) { rings.push(arcPoints(Q({ x: 0, y: 0 }), rb * scale, 0, 360).slice(0, -1)); prim.push({ t: "circle", c: Q({ x: 0, y: 0 }), r: rb * scale, kind: "thick" }); }
    hatch(prim, rings, Math.max(1, Math.min(2.5, (k.r * scale) / 6)));
    const m = Q({ x: 0, y: 0 }), ea = k.r * scale + 3;
    prim.push({ t: "line", a: { x: m.x - ea, y: m.y }, b: { x: m.x + ea, y: m.y }, kind: "center" }, { t: "line", a: { x: m.x, y: m.y - ea }, b: { x: m.x, y: m.y + ea }, kind: "center" });
    // Nutbreite rechts, Restmaß d − t unten
    const b1 = Q({ x: k.r * Math.cos(w), y: -hw }), b2 = Q({ x: k.r * Math.cos(w), y: hw }), xd = Q({ x: k.r, y: 0 }).x + DIM_GAP;
    linearDim(prim, b1, b2, { x: xd, y: b1.y }, { x: xd, y: b2.y }, k.w, "v");
    const l = Q({ x: -k.r, y: 0 }), f = Q({ x: floor, y: -hw }), yd = Q({ x: 0, y: -k.r }).y + DIM_GAP;
    linearDim(prim, l, f, { x: l.x, y: yd }, { x: f.x, y: yd }, k.r + floor, "h");
    prim.push({ t: "text", p: { x: m.x, y: cy - k.r * scale - 6 }, text: `${keywayLetter(i)}–${keywayLetter(i)}`, size: TEXT_H, anchor: "middle", bold: true });
    sx += k.r * scale;
  });
  return { scale, scaleFits: scale <= fitScale + 1e-9 };
}

/**
 * Mittel-, Symmetrielinien und Schnittverläufe in der Draufsicht (Linienarten nach ISO 128,
 * nicht normgeprüft): Schnittverlauf als Strich-Punkt-Linie mit breiten Enden, Pfeilen in
 * Blickrichtung und Kennbuchstaben.
 */
function refLinesTop(prim: Primitive[], p: Project, T: (q: Point) => Point, bb: { minX: number; minY: number; maxX: number; maxY: number }): void {
  for (const l of p.lines ?? []) {
    let A = T(l.a), B = T(l.b);
    if (l.type !== "section") {
      prim.push({ t: "line", a: A, b: B, kind: "center" });
      if (l.type === "symmetry") for (const [a, b] of symmetryMarks(A, B, 4, 1.2)) prim.push({ t: "line", a, b, kind: "thin" });
      continue;
    }
    // Schnittverlauf knapp über das Teil hinaus (Blatt-mm), damit er die Maßketten nicht kreuzt
    const ext = 4;
    if (isVertical(l)) { A = { x: A.x, y: bb.maxY + ext }; B = { x: A.x, y: bb.minY - ext }; }
    else { A = { x: bb.minX - ext, y: A.y }; B = { x: bb.maxX + ext, y: A.y }; }
    const L = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
    const v = viewDir(l), vs = { x: v.x, y: -v.y };
    const letter = sectionLetter(p, l);
    prim.push({ t: "line", a: A, b: B, kind: "center" });
    for (const [E, dir] of [[A, 1], [B, -1]] as const) {
      prim.push({ t: "line", a: E, b: { x: E.x + u.x * dir * 3, y: E.y + u.y * dir * 3 }, kind: "thick" });
      const tip = { x: E.x + vs.x * 6, y: E.y + vs.y * 6 };
      prim.push({ t: "line", a: E, b: tip, kind: "thin" }, { t: "arrow", tip, dir: vs });
      const lp = { x: tip.x + vs.x * 2.5, y: tip.y + vs.y * 2.5 + TEXT_H / 2 };
      prim.push({ t: "text", p: lp, text: letter, size: TEXT_H + 1, anchor: "middle", bold: true });
    }
  }
}

/** Schraffur (45°, schmale Linien) innerhalb von Polygonen in Blattkoordinaten. */
/**
 * Schnitt durch eine Platte mit Stufen: je Stufe geschnitten und die Flächen vereint.
 * Bohrungen zählen in jeder Stufe nur mit dem Stück, das dort liegt (von ihrer Oberseite aus).
 */
function layeredSection(layers: ViewLayer[], holes: Hole[], slots: Slot[], grooves: { rect: Rect; depth: number | null }[], tAt: (q: Point) => number, line: Parameters<typeof plateSection>[0]["line"], cutouts: Cutout[] = []): ReturnType<typeof plateSection> {
  const mats: [number, number][][][] = [];
  const out: ReturnType<typeof plateSection> = { material: [], thin: [], axes: [], visible: [], uMin: Infinity, uMax: -Infinity, hit: false };
  layers.forEach((L, i) => {
    const bh = L.z1 - L.z0;
    const bandHoles: Hole[] = [];
    for (const h of holes) {
      const T = tAt(h.center);
      if (T < L.z1 - 1e-9) continue;
      const D = h.depthType === "through" ? T : h.depth;
      if (D === null) continue;
      const lo = Math.max(T - D, L.z0);
      if (L.z1 - lo <= 1e-9) continue;
      const thr = h.thread ? (() => {
        const td = h.depthType === "through" ? T : h.thread!.depth;
        if (td === null) return null;
        const lt = Math.max(T - td, L.z0);
        return L.z1 - lt > 1e-9 ? { ...h.thread!, depth: L.z1 - lt } : null;
      })() : null;
      bandHoles.push({ ...h, depthType: lo <= L.z0 + 1e-9 ? "through" : "blind", depth: lo <= L.z0 + 1e-9 ? null : L.z1 - lo,
        counterbore: Math.abs(T - L.z1) < 1e-9 ? h.counterbore : null, thread: thr });
    }
    for (const pc of L.pieces) {
      const s = plateSection({ contour: pc.pts, smooth: pc.smooth, holes: bandHoles, slots: i === 0 ? slots : [], grooves: i === 0 ? grooves : [], cutouts, t: bh, line });
      if (!s.hit) continue;
      out.hit = true;
      out.uMin = Math.min(out.uMin, s.uMin); out.uMax = Math.max(out.uMax, s.uMax);
      for (const pg of s.material) mats.push(pg.map((ring) => ring.map(([u, z]) => [u, z + L.z0] as [number, number])));
      for (const [u0, z0, u1, z1] of s.thin) out.thin.push([u0, z0 + L.z0, u1, z1 + L.z0]);
      for (const u of s.axes) if (!out.axes.includes(u)) out.axes.push(u);
      for (const [u0, z0, u1, z1] of s.visible) {
        // Trennfugen zwischen den Stufen gibt es am Teil nicht
        const flat = Math.abs(z0 - z1) < 1e-9;
        if (flat && ((i > 0 && Math.abs(z0) < 1e-9) || (i < layers.length - 1 && Math.abs(z0 - bh) < 1e-9))) continue;
        out.visible.push([u0, z0 + L.z0, u1, z1 + L.z0]);
      }
    }
  });
  if (mats.length) {
    try { out.material = polygonClipping.union(mats[0] as never, ...mats.slice(1) as never[]) as never; } catch { out.material = mats as never; }
  }
  return out;
}

function hatch(prim: Primitive[], rings: Point[][], spacing = 2): void {
  const ys = rings.flat();
  if (!ys.length) return;
  // Linien x - y = k (45°): Schnittpunkte je Linie mit allen Kanten, paarweise verbinden
  const ks = ys.map((q) => q.x - q.y);
  const kmin = Math.min(...ks), kmax = Math.max(...ks);
  for (let k = Math.ceil(kmin / spacing) * spacing; k <= kmax; k += spacing) {
    const hits: number[] = [];
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const fa = a.x - a.y - k, fb = b.x - b.y - k;
        if ((fa < 0) === (fb < 0) || fa === fb) continue;
        const tt = fa / (fa - fb);
        hits.push(a.x + (b.x - a.x) * tt);
      }
    }
    hits.sort((x, y) => x - y);
    for (let i = 0; i + 1 < hits.length; i += 2) prim.push({ t: "line", a: { x: hits[i], y: hits[i] - k }, b: { x: hits[i + 1], y: hits[i + 1] - k }, kind: "thin" });
  }
}

function pushShape(prim: Primitive[], sh: DShape, T: (q: Point) => Point, scale: number): void {
  const kind: LineKind = sh.s;
  if (sh.k === "circle") prim.push({ t: "circle", c: T(sh.c), r: sh.r * scale, kind });
  else if (sh.closed) prim.push({ t: "polygon", pts: sh.pts.map(T), kind });
  else prim.push({ t: "polyline", pts: sh.pts.map(T), kind });
}

/** Scheibe: Draufsicht links, Schnitt A–A rechts, mit Bemaßung. */
function discViews(prim: Primitive[], p: Project, area: Area): { scale: number; scaleFits: boolean } {
  const d = p.disc;
  const sec = discSection(p);
  if (!sec || d.outerDiameter === null) {
    const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
    prim.push({ t: "text", p: { x: cx, y: cy - 6 }, text: "Scheibe: Angaben fehlen", size: 5, anchor: "middle", color: "#b3261e" });
    discIssues(p, fmtNum).filter((i) => i.level === "missing").slice(0, 4).forEach((i, k) =>
      prim.push({ t: "text", p: { x: cx, y: cy + 2 + k * 5 }, text: i.text, size: 3, anchor: "middle", color: "#888888" }));
    return { scale: p.sheet.scale ?? 1, scaleFits: true };
  }
  const D = d.outerDiameter, R = D / 2, t = sec.t;
  const W = sec.xl + sec.xr;
  // Absatz-Durchmesser, die bemaßt werden müssen (Ø innen > 0 und ≠ Bohrung, Ø außen < Außen-Ø)
  const boreD = d.bore?.diameter ?? null;
  const stepDias = (side: "top" | "bottom") => {
    const out: number[] = [];
    for (const st of d.steps) {
      if (st.side !== side || st.inner === null || st.outer === null || st.depth === null) continue;
      if (st.inner > 1e-9 && (boreD === null || Math.abs(st.inner - boreD) > 1e-9)) out.push(st.inner);
      if (st.outer < D - 1e-9) out.push(st.outer);
    }
    return [...new Set(out)].sort((a, b) => a - b);
  };
  const diasTop = stepDias("top"), diasBot = stepDias("bottom");
  const stepsTop = diasTop.length, stepsBot = diasBot.length;
  const hasBore = !!d.bore && d.bore.diameter !== null;
  const dimsAbove = (hasBore ? 1 : 0) + stepsTop + 1; // +1 Außendurchmesser/Breite
  const dimsBelow = stepsBot;
  const left = 22, right = 22 + 7 * d.steps.length, gap = VIEW_GAP + 6;
  const topSpace = 12 + DIM_STEP * dimsAbove, bottomSpace = 12 + DIM_STEP * dimsBelow;
  const availW = area.w - left - right - gap, availH = area.h - 14;
  const fitScale = Math.min(availW / (D + W), availH / D, (availH - topSpace - bottomSpace) / Math.max(t, 1));
  const autoScale = SCALES.find((q) => q.value <= fitScale)?.value ?? SCALES[SCALES.length - 1].value;
  const scale = p.sheet.scale ?? autoScale;
  const groupW = (D + W) * scale + gap;
  const gx0 = area.x + left + Math.max(0, (availW + gap - groupW) / 2);
  const cy = area.y + 10 + Math.max(0, (availH - D * scale) / 2) + (D * scale) / 2;
  const C1 = { x: gx0 + R * scale, y: cy };
  const T1 = (q: Point): Point => ({ x: C1.x + q.x * scale, y: C1.y - q.y * scale });
  // ---------- Draufsicht ----------
  for (const sh of discTopView(d)) pushShape(prim, sh, T1, scale);
  prim.push({ t: "text", p: { x: C1.x - R * scale, y: cy - R * scale - 6 }, text: "Draufsicht", size: LABEL_H, anchor: "start", color: "#555555" });
  // Schnittverlauf A–A (waagrechte Mittellinie), Kennbuchstaben mit Blickrichtung nach oben
  for (const sgn of [-1, 1]) {
    const e = T1({ x: sgn * (R + 6), y: 0 });
    prim.push({ t: "line", a: { x: e.x - sgn * 4, y: e.y }, b: e, kind: "thick" });
    prim.push({ t: "line", a: e, b: { x: e.x, y: e.y - 5 }, kind: "thin" }, { t: "arrow", tip: { x: e.x, y: e.y - 5 }, dir: { x: 0, y: -1 } });
    prim.push({ t: "text", p: { x: e.x + sgn * 2.5, y: e.y - 3 }, text: "A", size: 4, anchor: "middle", bold: true });
  }
  // Außendurchmesser senkrecht links neben der Draufsicht
  {
    const a = T1({ x: 0, y: -R }), b = T1({ x: 0, y: R });
    const x = C1.x - R * scale - DIM_GAP - 4;
    linearDim(prim, { x: a.x - R * scale, y: a.y }, { x: b.x - R * scale, y: b.y }, { x, y: a.y }, { x, y: b.y }, D, "v", "Ø", false, 0, `Ø${fmtNum(D)}${d.outerTol.trim() ? " " + d.outerTol.trim() : ""}`);
  }
  // Abflachungen: unter der Draufsicht
  const fx = flatX(d);
  if (fx.right !== null) {
    const y = cy + R * scale + DIM_GAP;
    const xa = fx.left !== null ? -fx.left : 0;
    const a = T1({ x: xa, y: 0 }), b = T1({ x: fx.right, y: 0 });
    const yb = T1({ x: 0, y: -Math.sqrt(Math.max(R * R - fx.right * fx.right, 0)) }).y;
    linearDim(prim, { x: a.x, y: fx.left !== null ? yb : cy }, { x: b.x, y: yb }, { x: a.x, y }, { x: b.x, y }, fx.left !== null ? d.flats!.size! : fx.right, "h", "", false, 0, fx.left !== null ? `SW ${fmtNum(d.flats!.size!)}` : "");
  }
  const taken: Box[] = obstaclesOf(prim);
  taken.push({ x0: C1.x - R * scale, y0: cy - R * scale, x1: C1.x + R * scale, y1: cy + R * scale, edge: true });
  { // Platz für den Schnitt A–A samt Maßen freihalten (wird danach gezeichnet)
    const sx0 = gx0 + D * scale + gap, zb = cy + (t * scale) / 2;
    taken.push({ x0: sx0 - 6, y0: zb - t * scale - DIM_GAP - DIM_STEP * dimsAbove - 12, x1: sx0 + W * scale + DIM_GAP + DIM_STEP * (d.steps.length + 1) + 4, y1: zb + DIM_GAP + DIM_STEP * dimsBelow + 12 });
  }
  // Lochkreise: Hinweislinie an der ersten Bohrung
  for (const hc of d.holeCircles) {
    const cs = holeCenters(hc);
    const lines = holeCircleCallout(hc, fmtNum);
    if (!cs.length || hc.diameter === null || !lines.length) continue;
    holeCallout(prim, T1(cs[0]), (Math.max(hc.diameter, hc.sink?.diameter ?? 0) / 2) * scale, lines, taken);
  }
  // Passfedernut
  const kw = d.bore?.keyway;
  if (kw && kw.width !== null && kw.hubDim !== null && d.bore!.diameter !== null) {
    const top = kw.hubDim - d.bore!.diameter / 2;
    holeCallout(prim, T1({ x: kw.width / 2, y: top }), 0, ["Passfedernut", `Breite ${fmtNum(kw.width)}`, `d + t2 = ${fmtNum(kw.hubDim)}`], taken);
  }
  // ---------- Schnitt A–A ----------
  const x0 = gx0 + D * scale + gap;
  const zBase = cy + (t * scale) / 2;
  const T2 = (q: Point): Point => ({ x: x0 + (q.x + sec.xl) * scale, y: zBase - q.y * scale });
  const rings: Point[][] = [];
  for (const pg of sec.material) for (const ring of pg) {
    const pts = ring.slice(0, -1).map(([x, z]) => T2({ x, y: z }));
    rings.push(pts);
    prim.push({ t: "polygon", pts, kind: "thick" });
  }
  hatch(prim, rings, Math.max(1.5, Math.min(3, t * scale / 4)));
  for (const sh of sec.lines) pushShape(prim, sh, T2, scale);
  prim.push({ t: "text", p: { x: x0, y: zBase - t * scale - DIM_STEP * dimsAbove - 8 }, text: "Schnitt A–A", size: LABEL_H + 0.5, anchor: "start", bold: true });
  if (sec.holesRotated) prim.push({ t: "text", p: { x: x0, y: zBase + DIM_STEP * dimsBelow + 10 }, text: "Lochkreisbohrungen in die Schnittebene gedreht dargestellt", size: 2.2, anchor: "start", color: "#555555" });
  // Durchmesser über dem Schnitt (gestapelt)
  let lvl = 0;
  const above = (xa: number, xb: number, value: number, text: string, zTopA: number, zTopB: number) => {
    const y = zBase - t * scale - DIM_GAP - DIM_STEP * lvl++;
    const a = T2({ x: xa, y: zTopA }), b = T2({ x: xb, y: zTopB });
    linearDim(prim, a, b, { x: a.x, y }, { x: b.x, y }, value, "h", "", false, 0, text);
  };
  if (hasBore) {
    const rb = d.bore!.diameter! / 2;
    const th = d.bore!.thread?.designation.trim();
    above(-rb, rb, rb * 2, th ? `${th} (Kernloch Ø${fmtNum(rb * 2)})` : `Ø${fmtNum(rb * 2)}${d.bore!.tol.trim() ? " " + d.bore!.tol.trim() : ""}`, t, t);
  }
  for (const dd of diasTop) above(-dd / 2, dd / 2, dd, `Ø${fmtNum(dd)}`, t, t);
  if (fx.right === null && fx.left === null) above(-R, R, D, `Ø${fmtNum(D)}${d.outerTol.trim() ? " " + d.outerTol.trim() : ""}`, t, t);
  else above(-sec.xl, sec.xr, W, fx.left !== null ? `SW ${fmtNum(W)}` : "", t, t);
  let lvlB = 0;
  for (const dd of diasBot) {
    const y = zBase + DIM_GAP + DIM_STEP * lvlB++;
    const a = T2({ x: -dd / 2, y: 0 }), b = T2({ x: dd / 2, y: 0 });
    linearDim(prim, a, b, { x: a.x, y }, { x: b.x, y }, dd, "h", "Ø");
  }
  // Dicke und Absatztiefen rechts (gestapelt)
  let lvlR = 0;
  const rightDim = (z0: number, z1: number, value: number, xAt: number) => {
    const x = x0 + W * scale + DIM_GAP + DIM_STEP * lvlR++;
    const a = T2({ x: xAt, y: z0 }), b = T2({ x: xAt, y: z1 });
    linearDim(prim, a, b, { x, y: a.y }, { x, y: b.y }, value, "v");
  };
  rightDim(0, t, t, sec.xr);
  for (const st of d.steps) {
    if (st.outer === null || st.depth === null || st.inner === null) continue;
    const xAt = Math.min(st.outer / 2, sec.xr);
    if (st.side === "top") rightDim(t - st.depth, t, st.depth, xAt);
    else rightDim(0, st.depth, st.depth, xAt);
  }
  // Kanten (Fasen/Radien) beschriften
  const taken2: Box[] = obstaclesOf(prim);
  for (const r of rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length]; taken2.push({ x0: Math.min(a.x, b.x) - 0.6, y0: Math.min(a.y, b.y) - 0.6, x1: Math.max(a.x, b.x) + 0.6, y1: Math.max(a.y, b.y) + 0.6, edge: true }); });
  const K = 1 - Math.SQRT1_2;
  const edgeAt = (e: typeof d.edgeTop, x: number, z: number, sx: number, sz: number) => {
    if (e.size === null) return;
    const c = e.size;
    const q = e.type === "radius" ? { x: x + sx * c * K, y: z + sz * c * K } : { x: x + (sx * c) / 2, y: z + (sz * c) / 2 };
    holeCallout(prim, T2(q), 0, [edgeText(e, fmtNum)], taken2);
  };
  edgeAt(d.edgeTop, sec.xr, t, -1, -1);
  edgeAt(d.edgeBottom, sec.xr, 0, -1, 1);
  if (hasBore) {
    const rb = d.bore!.diameter! / 2;
    edgeAt(d.bore!.edgeTop, rb, t, 1, -1);
    edgeAt(d.bore!.edgeBottom, rb, 0, 1, 1);
  }
  return { scale, scaleFits: scale <= fitScale + 1e-9 };
}

/* ---------- Kreise, Ellipsen, Bögen und Ausschnitte ---------- */
/** Punkt, dessen Lage bemaßt wird: Mitte bei Kreis/Ellipse, sonst linke untere Ecke. */
function cutAnchor(c: Contour): Point {
  const k = circleOf(c);
  if (k) return k.c;
  if (c.ellipse) return c.ellipse.center;
  const b = exactBounds(c);
  return { x: b.minX, y: b.minY };
}
/** Punkt schräg oben rechts auf dem Umriss (Ansatz der Hinweislinie) */
function roundTip(c: Contour, T: (q: Point) => Point): Point {
  const m = cutAnchor(c), pts = flatPoints(c);
  const best = pts.reduce((q, r) => { const s = (v: Point) => { const l = Math.hypot(v.x - m.x, v.y - m.y) || 1; return (v.x - m.x + v.y - m.y) / l; }; return s(r) > s(q) ? r : q; });
  return T(best);
}
function centerCross(prim: Primitive[], c: Contour, T: (q: Point) => Point, scale: number): void {
  const m = cutAnchor(c), M = T(m), k = circleOf(c), e = c.ellipse;
  const arm = (len: number, deg: number) => {
    const l = (len / 2) * scale + 3, w = (deg * Math.PI) / 180, d = { x: Math.cos(w) * l, y: -Math.sin(w) * l };
    prim.push({ t: "line", a: { x: M.x - d.x, y: M.y - d.y }, b: { x: M.x + d.x, y: M.y + d.y }, kind: "center" });
  };
  if (k) { arm(2 * k.r, 0); arm(2 * k.r, 90); }
  else if (e) { arm(e.w, e.rot); arm(e.h, e.rot + 90); }
}
/** Maße einer Form als Hinweistext (Kreis, Ellipse, Rechteck); leer = Kanten einzeln bemaßen. */
export function shapeCalloutLines(c: Contour, f: (mm: number) => string): string[] {
  const est = c.edgeStatus.every((s) => s === "confirmed") ? "" : "≈";
  const k = circleOf(c);
  if (k) return [`${est}Ø${f(2 * k.r)}`];
  if (c.ellipse) return [`Ellipse ${est}${f(c.ellipse.w)} × ${f(c.ellipse.h)}`, ...(Math.abs(c.ellipse.rot % 180) > 1e-6 ? [`um ${f(c.ellipse.rot)}° gedreht`] : [])].reverse();
  if (isRect(c)) { const b = exactBounds(c); return [`${est}${f(b.maxX - b.minX)} × ${f(b.maxY - b.minY)}`]; }
  return [];
}
/** Radien der Bögen; gleiche Radien nur einmal mit Anzahl („2× R20“). */
function arcCallouts(prim: Primitive[], c: Contour, T: (q: Point) => Point, taken: Box[]): void {
  if (circleOf(c) || c.ellipse) return;
  const groups = new Map<string, { mid: Point; n: number }>();
  const runs = arcRuns(c);
  if (runs.length > 12) return; // viele kleine Bögen (z. B. versetzte Ellipse): Form nicht mit Radien überladen
  for (const r of runs) {
    const est = r.edges.every((i) => c.edgeStatus[i] === "confirmed") ? "" : "≈";
    const key = `${est}R${fmtNum(r.geo.r)}`, g = groups.get(key);
    if (g) g.n++; else groups.set(key, { mid: r.mid, n: 1 });
  }
  for (const [text, g] of groups) holeCallout(prim, T(g.mid), 0, [g.n > 1 ? `${g.n}× ${text}` : text], taken);
}

/**
 * Bemaßt die bestätigten Kanten der Außenkontur. Bei vollständig bestätigten
 * waagrechten (bzw. senkrechten) Kanten wird je Richtung eine Kante weggelassen,
 * weil sie sich aus den anderen ergibt (keine doppelte Bemaßung).
 */
function dimensionContour(prim: Primitive[], c: NonNullable<ReturnType<typeof outerContour>>, T: (q: Point) => Point): void {
  const n = edgeCount(c);
  const horiz: number[] = [], vert: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = edgeEnds(c, i);
    if (!isAxisAligned(c, i)) continue;
    if (Math.abs(a.y - b.y) < 1e-9) horiz.push(i);
    else vert.push(i);
  }
  const skip = new Set<number>();
  const allConfirmed = (ids: number[]) => ids.length > 1;
  if (allConfirmed(horiz)) skip.add(horiz.reduce((best, i) => (edgeEnds(c, i)[0].y > edgeEnds(c, best)[0].y ? i : best))); // oberste weglassen
  if (allConfirmed(vert)) skip.add(vert.reduce((best, i) => (edgeEnds(c, i)[0].x < edgeEnds(c, best)[0].x ? i : best))); // linkeste weglassen

  const ccw = signedArea(flatPoints(c)) > 0;
  for (let i = 0; i < n; i++) {
    if (skip.has(i) || isArcEdge(c, i)) continue;
    const est = c.edgeStatus[i] !== "confirmed";
    const [a, b] = edgeEnds(c, i);
    const A = T(a), B = T(b);
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    if (len < 1e-6) continue;
    // Außennormale im Blatt (y nach unten): bei ccw-Kontur (Welt) liegt außen rechts der Laufrichtung
    let nx = (B.y - A.y) / len, ny = -(B.x - A.x) / len;
    // Welt-ccw wird durch die y-Spiegelung im Blatt zu cw -> Vorzeichen umdrehen
    if (ccw) { nx = -nx; ny = -ny; }
    const off = DIM_GAP;
    const A2 = { x: A.x + nx * off, y: A.y + ny * off };
    const B2 = { x: B.x + nx * off, y: B.y + ny * off };
    const orient: "h" | "v" | "a" = Math.abs(A.y - B.y) < 1e-9 ? "h" : Math.abs(A.x - B.x) < 1e-9 ? "v" : "a";
    linearDim(prim, A, B, A2, B2, edgeLength(c, i), orient, "", false, 0, est ? "≈" + fmtNum(edgeLength(c, i)) : "");
  }
}

/**
 * Lineares Maß: Hilfslinien von p1/p2 zu den Maßlinienpunkten d1/d2,
 * Maßlinie mit zwei Pfeilen, Maßzahl darüber (bei senkrechten Maßen links, gedreht).
 */
function linearDim(prim: Primitive[], p1: Point, p2: Point, d1: Point, d2: Point, value: number, orient: "h" | "v" | "a", prefix = "", wrap = false, along = 0, override = ""): void {
  const ext = (from: Point, to: Point) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) return;
    const ux = dx / l, uy = dy / l;
    // 1 mm Lücke zur Kontur, 2 mm Überstand über die Maßlinie
    prim.push({ t: "line", a: { x: from.x + ux * 1, y: from.y + uy * 1 }, b: { x: to.x + ux * 2, y: to.y + uy * 2 }, kind: "thin" });
  };
  ext(p1, d1);
  ext(p2, d2);
  prim.push({ t: "line", a: d1, b: d2, kind: "thin" });
  const l = Math.hypot(d2.x - d1.x, d2.y - d1.y);
  if (l < 1e-6) return;
  const u = { x: (d2.x - d1.x) / l, y: (d2.y - d1.y) / l };
  if (l < 8) {
    // kurzes Maß: Pfeile von außen, Maßlinie verlängert
    prim.push({ t: "line", a: d2, b: { x: d2.x + u.x * 5, y: d2.y + u.y * 5 }, kind: "thin" });
    prim.push({ t: "line", a: d1, b: { x: d1.x - u.x * 5, y: d1.y - u.y * 5 }, kind: "thin" });
    prim.push({ t: "arrow", tip: d2, dir: { x: -u.x, y: -u.y } }, { t: "arrow", tip: d1, dir: u });
  } else prim.push({ t: "arrow", tip: d2, dir: u }, { t: "arrow", tip: d1, dir: { x: -u.x, y: -u.y } });
  const mid = { x: (d1.x + d2.x) / 2 + u.x * along, y: (d1.y + d2.y) / 2 + u.y * along };
  const text = override || (wrap ? `(${prefix}${fmtNum(value)})` : prefix + fmtNum(value));
  if (orient === "v") prim.push({ t: "text", p: { x: mid.x - 1, y: mid.y }, text, size: TEXT_H, anchor: "middle", rotate: -90 });
  else if (orient === "h") prim.push({ t: "text", p: { x: mid.x, y: mid.y - 1 }, text, size: TEXT_H, anchor: "middle" });
  else {
    let ang = (Math.atan2(u.y, u.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    prim.push({ t: "text", p: { x: mid.x, y: mid.y - 1 }, text, size: TEXT_H, anchor: "middle", rotate: ang });
  }
}

/** Automatischer Wert eines ergänzten Maßes in mm (aus dem Abstand auf dem Blatt und dem Maßstab). */
export function noteValue(n: SheetNote, scale: number): number | null {
  if (n.kind === "dim") return (n.orient === "h" ? Math.abs(n.b.x - n.a.x) : Math.abs(n.b.y - n.a.y)) / scale;
  if (n.kind === "diam") return (2 * n.r) / scale;
  return null;
}

/** Angezeigter Text: eigener Text oder automatisch (mit „Ø“ beim Durchmesser). */
export function noteText(n: SheetNote, scale: number): string {
  if (n.kind === "center") return "";
  if (n.kind === "text") return n.text;
  if (n.text.trim()) return n.text.trim();
  const v = noteValue(n, scale);
  return v === null ? "" : (n.kind === "diam" ? "Ø" : "") + fmtNum(Math.round(v * 100) / 100);
}

/** Zeichenelemente einer von Hand ergänzten Angabe (Blattkoordinaten). */
export function notePrims(n: SheetNote, scale: number): Primitive[] {
  const prim: Primitive[] = [];
  if (n.kind === "center") {
    prim.push({ t: "line", a: n.a, b: n.b, kind: "center" });
    return prim;
  }
  if (n.kind === "text") {
    // mehrzeilig: jede Zeile eine Textzeile, Zeilenabstand 1,4 × Schrifthöhe
    n.text.split("\n").forEach((line, i) => prim.push({ t: "text", p: { x: n.at.x, y: n.at.y + i * n.size * 1.4 }, text: line, size: n.size, anchor: "start", font: n.font, bold: n.bold, italic: n.italic, underline: n.underline, strike: n.strike }));
    return prim;
  }
  if (n.kind === "dim") {
    const d1 = n.orient === "h" ? { x: n.a.x, y: n.at.y } : { x: n.at.x, y: n.a.y };
    const d2 = n.orient === "h" ? { x: n.b.x, y: n.at.y } : { x: n.at.x, y: n.b.y };
    linearDim(prim, n.a, n.b, d1, d2, noteValue(n, scale) ?? 0, n.orient, "", false, 0, noteText(n, scale));
    return prim;
  }
  // Durchmesser und Hinweis: Pfeil an der Spitze, schräge Hinweislinie, waagerechte Schulter mit Text darüber
  const text = noteText(n, scale);
  let tip: Point;
  if (n.kind === "diam") {
    const dx = n.at.x - n.c.x, dy = n.at.y - n.c.y, l = Math.hypot(dx, dy) || 1;
    tip = { x: n.c.x + (dx / l) * n.r, y: n.c.y + (dy / l) * n.r };
  } else tip = n.tip;
  const dx = n.at.x - tip.x, dy = n.at.y - tip.y, l = Math.hypot(dx, dy);
  if (l > 1e-6) {
    prim.push({ t: "line", a: tip, b: n.at, kind: "thin" });
    prim.push({ t: "arrow", tip, dir: { x: -dx / l, y: -dy / l } });
  }
  const right = n.at.x >= tip.x;
  const w = Math.max(6, text.length * TEXT_H * 0.6 + 2);
  const end = { x: n.at.x + (right ? w : -w), y: n.at.y };
  prim.push({ t: "line", a: n.at, b: end, kind: "thin" });
  prim.push({ t: "text", p: { x: (n.at.x + end.x) / 2, y: n.at.y - 1 }, text, size: TEXT_H, anchor: "middle" });
  return prim;
}

/** Punkte eines Kreisbogens (Winkel in Grad, Blattkoordinaten mit y nach unten). */
function arcPoints(c: Point, r: number, fromDeg: number, toDeg: number): Point[] {
  const n = 48;
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / n) * Math.PI) / 180;
    return { x: c.x + r * Math.cos(a), y: c.y - r * Math.sin(a) };
  });
}

/**
 * Beschriftung einer Bohrung, nur aus bestätigten bzw. eingegebenen Werten.
 * Fehlt ein Wert, fehlt auch die zugehörige Angabe (nichts wird erfunden).
 * Schreibweise: Klartext („tief“), an verbreitete Praxis angelehnt, nicht normgeprüft.
 */
export function holeCalloutLines(h: Hole, f: (mm: number) => string, drawn = false): string[] {
  const lines: string[] = [];
  const depth = h.depthType === "blind" && h.depth !== null ? ` tief ${f(h.depth)}` : "";
  if (h.thread) {
    if (h.thread.designation) {
      const tdepth = h.depthType === "blind" && h.thread.depth !== null ? ` Gewindetiefe ${f(h.thread.depth)}` : h.depthType === "through" ? " durchgehend" : "";
      lines.push(`${h.thread.designation}${tdepth}`);
    }
    if (h.diameterStatus === "confirmed") lines.push(`Kernloch Ø${f(h.diameter)}${depth}`);
    else if (drawn) lines.push(`Kernloch ≈Ø${f(h.diameter)}${depth}`);
  } else if (h.diameterStatus === "confirmed") {
    lines.push(`Ø${f(h.diameter)}${depth}`);
  } else if (drawn) {
    lines.push(`≈Ø${f(h.diameter)}${depth}`);
  }
  if (h.counterbore && (h.counterbore.diameter !== null || h.counterbore.depth !== null)) {
    const d = h.counterbore.diameter !== null ? ` Ø${f(h.counterbore.diameter)}` : "";
    const t = h.counterbore.depth !== null ? ` tief ${f(h.counterbore.depth)}` : "";
    lines.push(`Flachsenkung${d}${t}`);
  }
  return lines;
}

type Box = { x0: number; y0: number; x1: number; y1: number; edge?: boolean };
/** Hindernisflächen für Texte und dünne Linien (Linien dürfen notfalls gekreuzt werden). */
function obstaclesOf(prims: Primitive[]): Box[] {
  const out: Box[] = [];
  for (const q of prims) {
    if (q.t === "text") {
      const w = q.text.length * q.size * 0.55, h = q.size;
      const x0 = q.anchor === "middle" ? -w / 2 : q.anchor === "end" ? -w : 0;
      if (q.rotate && Math.abs(Math.abs(q.rotate) - 90) < 1e-6) out.push({ x0: q.p.x - h, y0: q.p.y + x0, x1: q.p.x + 0.5, y1: q.p.y + x0 + w });
      else out.push({ x0: q.p.x + x0, y0: q.p.y - h, x1: q.p.x + x0 + w, y1: q.p.y + 0.5 });
    } else if (q.t === "line" && q.kind === "thin") {
      out.push({ x0: Math.min(q.a.x, q.b.x) - 0.5, y0: Math.min(q.a.y, q.b.y) - 0.5, x1: Math.max(q.a.x, q.b.x) + 0.5, y1: Math.max(q.a.y, q.b.y) + 0.5, edge: true });
    }
  }
  return out;
}
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Hinweislinie schräg nach oben mit einer oder mehreren Textzeilen. Versucht
 * rechts/links und verschiedene Längen, damit sich Beschriftungen nicht überdecken.
 */
function holeCallout(prim: Primitive[], c: Point, r: number, lines: string[], taken: Box[], own?: Box): void {
  const tw = Math.max(...lines.map((l) => l.length)) * TEXT_H * 0.6;
  const th = lines.length * (TEXT_H + 1.2) + 1;
  let chosen: { u: Point; ext: number; box: Box; right: boolean } | null = null;
  // 1. Durchgang: keine Überdeckung mit Linien, Bohrungen und anderen Texten.
  // 2. Durchgang: Konturlinien dürfen gekreuzt werden, Texte und Bohrungen nicht.
  const strict = taken.filter((b) => b !== own);
  const relaxed = strict.filter((b) => !b.edge);
  pass: for (const obstacles of [strict, relaxed])
  for (const ext of [6, 14, 22, 30, 38, 46, 54]) {
    for (const [right, up] of [[true, true], [false, true], [true, false], [false, false]]) {
      const u = { x: right ? Math.SQRT1_2 : -Math.SQRT1_2, y: up ? -Math.SQRT1_2 : Math.SQRT1_2 };
      const knee = { x: c.x + u.x * (r + ext), y: c.y + u.y * (r + ext) };
      const box = right
        ? { x0: knee.x - 1, y0: knee.y - th, x1: knee.x + tw + 2, y1: knee.y + 1 }
        : { x0: knee.x - tw - 2, y0: knee.y - th, x1: knee.x + 1, y1: knee.y + 1 };
      if (!obstacles.some((b) => overlaps(b, box))) {
        chosen = { u, ext, box, right };
        break pass;
      }
    }
  }
  if (!chosen) {
    const u = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
    const knee = { x: c.x + u.x * (r + 6), y: c.y + u.y * (r + 6) };
    chosen = { u, ext: 6, box: { x0: knee.x, y0: knee.y - th, x1: knee.x + tw, y1: knee.y }, right: true };
  }
  taken.push(chosen.box);
  const { u, ext, right } = chosen;
  const tip = { x: c.x + u.x * r, y: c.y + u.y * r };
  const knee = { x: c.x + u.x * (r + ext), y: c.y + u.y * (r + ext) };
  prim.push({ t: "line", a: tip, b: knee, kind: "thin" }, { t: "arrow", tip, dir: { x: -u.x, y: -u.y } });
  const lineEnd = right ? knee.x + tw + 1 : knee.x - tw - 1;
  prim.push({ t: "line", a: knee, b: { x: lineEnd, y: knee.y }, kind: "thin" });
  // erste Zeile direkt über der Bezugslinie, weitere darüber
  lines.forEach((text, i) => {
    const y = knee.y - 1 - (lines.length - 1 - i) * (TEXT_H + 1.2);
    prim.push({ t: "text", p: { x: right ? knee.x + 0.5 : knee.x - 0.5, y }, text, size: TEXT_H, anchor: right ? "start" : "end" });
  });
}

/** Feld für das Firmenlogo des Anwenders: rechter Teil der ersten Schriftfeld-Zeile (mm, Ursprung oben links). */
export function brandBox(sheetW: number, sheetH: number): { x: number; y: number; w: number; h: number } {
  const ox = sheetW - MARGIN.right - TITLE_W, oy = sheetH - MARGIN.bottom - TITLE_H;
  return { x: ox + 121, y: oy + 0.8, w: TITLE_W - 122, h: TITLE_H / 4 - 1.6 };
}

function titleBlock(prim: Primitive[], p: Project, o: Point, scale: number, status: DrawingStatus, today: string, v3?: Views3D | null): void {
  prim.push({ t: "rect", x: o.x, y: o.y, w: TITLE_W, h: TITLE_H, kind: "frame", fill: "#ffffff" });
  const row = TITLE_H / 4;
  const cols = [0, 60, 120, TITLE_W];
  for (let r = 1; r < 4; r++) prim.push({ t: "line", a: { x: o.x, y: o.y + r * row }, b: { x: o.x + TITLE_W, y: o.y + r * row }, kind: "thin" });
  for (const cx of cols.slice(1, -1)) prim.push({ t: "line", a: { x: o.x + cx, y: o.y + row }, b: { x: o.x + cx, y: o.y + TITLE_H }, kind: "thin" });
  const missing = "fehlt";
  const field = (col: number, r: number, label: string, value: string, warn = false) => {
    const x = o.x + cols[col] + 1.5, y = o.y + r * row;
    prim.push({ t: "text", p: { x, y: y + 2.6 }, text: label, size: 1.8, anchor: "start", color: "#555555" });
    const maxChars = Math.floor(((cols[col + 1] ?? TITLE_W) - cols[col] - 3) / (3 * 0.55));
    prim.push({ t: "text", p: { x, y: y + row - 1.6 }, text: clip(value, maxChars), size: 3, anchor: "start", color: warn ? "#b3261e" : "#000000" });
  };
  const m = p.meta;
  // Zeile 0: Benennung über die ganze Breite
  prim.push({ t: "text", p: { x: o.x + 1.5, y: o.y + 2.6 }, text: "Benennung", size: 1.8, anchor: "start", color: "#555555" });
  prim.push({ t: "text", p: { x: o.x + 1.5, y: o.y + row - 1.4 }, text: clip(m.title || missing, 52), size: 4, anchor: "start", bold: true, color: m.title ? "#000000" : "#b3261e" });
  field(0, 1, "Werkstoff", m.material || missing, !m.material);
  if (v3 !== undefined) {
    const b = v3?.bbox;
    field(1, 1, "Abmessungen L × B × H", b ? `${fmtNum(b[1][0] - b[0][0])} × ${fmtNum(b[1][1] - b[0][1])} × ${fmtNum(b[1][2] - b[0][2])} mm` : missing, !b);
  } else if (p.part === "shaft") {
    const L = shaftLength(p.shaft);
    field(1, 1, "Gesamtlänge", L !== null ? `${fmtNum(L)} mm` : missing, L === null);
  } else if (p.part === "disc") {
    field(1, 1, "Außen-Ø / Dicke", p.disc.outerDiameter !== null && m.thickness !== null ? `Ø${fmtNum(p.disc.outerDiameter)} × ${fmtNum(m.thickness)} mm` : missing, p.disc.outerDiameter === null || m.thickness === null);
  } else {
    // Stufen: alle Dicken nennen (z. B. „5 / 8 mm“)
    const L = p.part === "plate" ? thicknessLayers(p) : null;
    field(1, 1, "Dicke", m.thickness !== null ? `${L ? L.map((l) => fmtNum(l.z1)).join(" / ") : fmtNum(m.thickness)} mm` : missing, m.thickness === null);
  }
  field(2, 1, "Maßstab", scaleLabel(scale));
  field(0, 2, "Allgemeintoleranz", m.generalTolerance || "nicht angegeben", !m.generalTolerance);
  field(1, 2, "Maße", "in mm, Projektionsmethode 1");
  field(2, 2, "Blatt", `${p.sheet.format}, 1/1`);
  field(0, 3, "Erstellt von", m.author || "-");
  field(1, 3, "Datum", today);
  field(2, 3, "Status", STATUS_LABEL[status], status !== "reviewed");
}

function clip(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, Math.max(n - 1, 1)) + "…";
}
