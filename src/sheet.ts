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
import { bounds, signedArea } from "./geometry";
import { edgeLength, holeOffset, isAxisAligned, outerContour, referencePoint, threadNominal } from "./measure";
import { edgeCount, edgeEnds, type Hole, type Project, type SheetFormat } from "./model";
import { STATUS_LABEL, drawingStatus, type DrawingStatus } from "./status";
import type { Point } from "./viewport";

export type LineKind = "thick" | "thin" | "center" | "frame";
export type Primitive =
  | { t: "line"; a: Point; b: Point; kind: LineKind }
  | { t: "polyline"; pts: Point[]; kind: LineKind }
  | { t: "polygon"; pts: Point[]; kind: LineKind }
  | { t: "circle"; c: Point; r: number; kind: LineKind }
  | { t: "arrow"; tip: Point; dir: Point } // gefülltes Pfeilende, dir = Einheitsvektor zur Spitze
  | { t: "text"; p: Point; text: string; size: number; anchor: "start" | "middle" | "end"; rotate?: number; bold?: boolean; color?: string }
  | { t: "rect"; x: number; y: number; w: number; h: number; kind: LineKind; fill?: string };

/** Linienbreiten in mm (Liniengruppe 0,5). */
export const LINE_WIDTH: Record<LineKind, number> = { thick: 0.5, thin: 0.25, center: 0.25, frame: 0.7 };
/** Strichmuster für Mittellinien (lang-kurz). */
export const CENTER_DASH = [12, 3, 1.5, 3];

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
  const status = drawingStatus(p);

  // ---------- Rahmen ----------
  const fx = MARGIN.left, fy = MARGIN.top;
  const fw = size.w - MARGIN.left - MARGIN.right, fh = size.h - MARGIN.top - MARGIN.bottom;
  prim.push({ t: "rect", x: fx, y: fy, w: fw, h: fh, kind: "frame" });

  // Zeichenbereich (über dem Schriftfeld, mit Platz für Maße)
  const area = { x: fx + 5, y: fy + 14, w: fw - 10, h: fh - TITLE_H - 19 };

  // ---------- Teil ----------
  const outer = outerContour(p);
  const holes = p.shapes.filter((s): s is Hole => s.kind === "hole" && s.origin === "user");
  const allPts: Point[] = [];
  if (outer) allPts.push(...outer.points);
  for (const h of holes) allPts.push({ x: h.center.x - h.diameter / 2, y: h.center.y - h.diameter / 2 }, { x: h.center.x + h.diameter / 2, y: h.center.y + h.diameter / 2 });
  const bb = bounds(allPts) ?? { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const partW = Math.max(bb.maxX - bb.minX, 1), partH = Math.max(bb.maxY - bb.minY, 1);

  // Platz für Maßketten: unten/links je nach Anzahl Bohrungsmaße
  const nHoles = holes.length;
  const dimSpace = DIM_GAP + DIM_STEP * (nHoles + 1) + 6;
  const fitScale = Math.min((area.w - 2 * dimSpace) / partW, (area.h - 2 * dimSpace) / partH);
  const autoScale = SCALES.find((s) => s.value <= fitScale)?.value ?? SCALES[SCALES.length - 1].value;
  const scale = p.sheet.scale ?? autoScale;
  const scaleFits = scale <= fitScale + 1e-9;

  // Teil im Zeichenbereich zentrieren; Welt (y oben) -> Blatt (y unten)
  const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
  const mid = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
  const T = (q: Point): Point => ({ x: cx + (q.x - mid.x) * scale, y: cy - (q.y - mid.y) * scale });

  if (outer) {
    prim.push({ t: "polygon", pts: outer.points.map(T), kind: "thick" });
    dimensionContour(prim, outer, T);
  }
  const ref = referencePoint(p);
  // Gleiche Lagemaße (z. B. zwei Bohrungen auf gleicher Höhe) nur einmal bemaßen
  const doneX = new Map<string, number>(), doneY = new Map<string, number>();
  const labelBoxes: Box[] = [];
  // Konturkanten als Hindernisse, damit Beschriftungen nicht auf Linien liegen
  if (outer) {
    const pts = outer.points.map(T);
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      labelBoxes.push({ x0: Math.min(a.x, b.x) - 0.8, y0: Math.min(a.y, b.y) - 0.8, x1: Math.max(a.x, b.x) + 0.8, y1: Math.max(a.y, b.y) + 0.8 });
    });
  }
  holes.forEach((h) => {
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
    const lines = holeCalloutLines(h, fmtNum);
    if (lines.length) holeCallout(prim, c, outerR, lines, labelBoxes);
    if (h.positionStatus === "confirmed" && outer) {
      const off = holeOffset(p, h);
      const R = T(ref);
      const partBottom = T({ x: 0, y: bb.minY }).y;
      const partLeft = T({ x: bb.minX, y: 0 }).x;
      const kx = fmtNum(off.x), ky = fmtNum(off.y);
      if (!doneX.has(kx) && Math.abs(off.x) > 1e-9) {
        // waagrechtes Lagemaß unterhalb des Teils
        doneX.set(kx, doneX.size);
        const yDim = partBottom + DIM_GAP + DIM_STEP * doneX.size;
        linearDim(prim, { x: R.x, y: partBottom }, { x: c.x, y: c.y + r }, { x: R.x, y: yDim }, { x: c.x, y: yDim }, off.x, "h");
      }
      if (!doneY.has(ky) && Math.abs(off.y) > 1e-9) {
        // senkrechtes Lagemaß links des Teils
        doneY.set(ky, doneY.size);
        const xDim = partLeft - DIM_GAP - DIM_STEP * doneY.size;
        linearDim(prim, { x: partLeft, y: R.y }, { x: c.x - r, y: c.y }, { x: xDim, y: R.y }, { x: xDim, y: c.y }, off.y, "v");
      }
    }
  });
  if (!outer && holes.length === 0) {
    prim.push({ t: "text", p: { x: cx, y: cy }, text: "Noch keine bestätigte Geometrie vorhanden", size: 5, anchor: "middle", color: "#888888" });
  }
  if (p.meta.thickness !== null) {
    prim.push({ t: "text", p: { x: area.x, y: area.y + area.h + 2 }, text: `Dicke t = ${fmtNum(p.meta.thickness)}`, size: TEXT_H, anchor: "start" });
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

  // ---------- Schriftfeld ----------
  titleBlock(prim, p, { x: fx + fw - TITLE_W, y: fy + fh - TITLE_H }, scale, status, today);

  // Hinweis unterhalb des Rahmens
  prim.push({ t: "text", p: { x: fx, y: size.h - 4 }, text: "Erstellt mit Zeichnungsseite. Darstellung an ISO 128 / ISO 129-1 angelehnt, nicht normgeprüft.", size: 2.2, anchor: "start", color: "#555555" });

  return { width: size.w, height: size.h, primitives: prim, status, scale, scaleFits };
}

/* ------------------------------------------------------------------ */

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
  const allConfirmed = (ids: number[]) => ids.length > 1 && ids.every((i) => c.edgeStatus[i] === "confirmed");
  if (allConfirmed(horiz)) skip.add(horiz.reduce((best, i) => (edgeEnds(c, i)[0].y > edgeEnds(c, best)[0].y ? i : best))); // oberste weglassen
  if (allConfirmed(vert)) skip.add(vert.reduce((best, i) => (edgeEnds(c, i)[0].x < edgeEnds(c, best)[0].x ? i : best))); // linkeste weglassen

  const ccw = signedArea(c.points) > 0;
  for (let i = 0; i < n; i++) {
    if (c.edgeStatus[i] !== "confirmed" || skip.has(i)) continue;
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
    linearDim(prim, A, B, A2, B2, edgeLength(c, i), orient);
  }
}

/**
 * Lineares Maß: Hilfslinien von p1/p2 zu den Maßlinienpunkten d1/d2,
 * Maßlinie mit zwei Pfeilen, Maßzahl darüber (bei senkrechten Maßen links, gedreht).
 */
function linearDim(prim: Primitive[], p1: Point, p2: Point, d1: Point, d2: Point, value: number, orient: "h" | "v" | "a"): void {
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
  prim.push({ t: "arrow", tip: d2, dir: u }, { t: "arrow", tip: d1, dir: { x: -u.x, y: -u.y } });
  const mid = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
  const text = fmtNum(value);
  if (orient === "v") prim.push({ t: "text", p: { x: mid.x - 1, y: mid.y }, text, size: TEXT_H, anchor: "middle", rotate: -90 });
  else if (orient === "h") prim.push({ t: "text", p: { x: mid.x, y: mid.y - 1 }, text, size: TEXT_H, anchor: "middle" });
  else {
    let ang = (Math.atan2(u.y, u.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    prim.push({ t: "text", p: { x: mid.x, y: mid.y - 1 }, text, size: TEXT_H, anchor: "middle", rotate: ang });
  }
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
export function holeCalloutLines(h: Hole, f: (mm: number) => string): string[] {
  const lines: string[] = [];
  const depth = h.depthType === "blind" && h.depth !== null ? ` tief ${f(h.depth)}` : "";
  if (h.thread) {
    if (h.thread.designation) {
      const tdepth = h.depthType === "blind" && h.thread.depth !== null ? ` Gewindetiefe ${f(h.thread.depth)}` : h.depthType === "through" ? " durchgehend" : "";
      lines.push(`${h.thread.designation}${tdepth}`);
    }
    if (h.diameterStatus === "confirmed") lines.push(`Kernloch Ø${f(h.diameter)}${depth}`);
  } else if (h.diameterStatus === "confirmed") {
    lines.push(`Ø${f(h.diameter)}${depth}`);
  }
  if (h.counterbore && (h.counterbore.diameter !== null || h.counterbore.depth !== null)) {
    const d = h.counterbore.diameter !== null ? ` Ø${f(h.counterbore.diameter)}` : "";
    const t = h.counterbore.depth !== null ? ` tief ${f(h.counterbore.depth)}` : "";
    lines.push(`Flachsenkung${d}${t}`);
  }
  return lines;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Hinweislinie schräg nach oben mit einer oder mehreren Textzeilen. Versucht
 * rechts/links und verschiedene Längen, damit sich Beschriftungen nicht überdecken.
 */
function holeCallout(prim: Primitive[], c: Point, r: number, lines: string[], taken: Box[]): void {
  const tw = Math.max(...lines.map((l) => l.length)) * TEXT_H * 0.6;
  const th = lines.length * (TEXT_H + 1.2) + 1;
  let chosen: { u: Point; ext: number; box: Box; right: boolean } | null = null;
  outer: for (const ext of [6, 14, 22, 30, 38]) {
    for (const right of [true, false]) {
      const u = { x: right ? Math.SQRT1_2 : -Math.SQRT1_2, y: -Math.SQRT1_2 };
      const knee = { x: c.x + u.x * (r + ext), y: c.y + u.y * (r + ext) };
      const box = right
        ? { x0: knee.x - 1, y0: knee.y - th, x1: knee.x + tw + 2, y1: knee.y + 1 }
        : { x0: knee.x - tw - 2, y0: knee.y - th, x1: knee.x + 1, y1: knee.y + 1 };
      if (!taken.some((b) => overlaps(b, box))) {
        chosen = { u, ext, box, right };
        break outer;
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

function titleBlock(prim: Primitive[], p: Project, o: Point, scale: number, status: DrawingStatus, today: string): void {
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
  field(1, 1, "Dicke", m.thickness !== null ? `${fmtNum(m.thickness)} mm` : missing, m.thickness === null);
  field(2, 1, "Maßstab", scaleLabel(scale));
  field(0, 2, "Allgemeintoleranz", m.generalTolerance || "nicht angegeben", !m.generalTolerance);
  field(1, 2, "Maße", "in mm");
  field(2, 2, "Blatt", `${p.sheet.format}, 1/1`);
  field(0, 3, "Erstellt von", m.author || "-");
  field(1, 3, "Datum", today);
  field(2, 3, "Status", STATUS_LABEL[status], status !== "reviewed");
}

function clip(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, Math.max(n - 1, 1)) + "…";
}
