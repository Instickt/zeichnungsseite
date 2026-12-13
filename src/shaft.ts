/**
 * Welle (Drehteil) aus Absätzen: Geometrie und Prüfungen. Alle Werte in mm.
 * Achse = Welt-x ab 0 nach rechts, Mitte bei y = 0. Nichts wird ergänzt oder geschätzt.
 */
import { threadNominal } from "./measure";
import type { Project, Shaft, ShaftSegment } from "./model";
import type { Point } from "./viewport";

const EPS = 1e-6;

export interface PlacedSegment {
  seg: ShaftSegment;
  index: number;
  x0: number;
  x1: number;
  r: number;
  /** true = Durchmesser oder Länge fehlt; Lage/Größe nur Platzhalter zum Anzeigen */
  placeholder: boolean;
  /** wirksame Fasen (nur an freiliegenden Kanten) */
  cl: number;
  cr: number;
}

export function shaftComplete(sh: Shaft): boolean {
  return sh.segments.length > 0 && sh.segments.every((s) => s.diameter !== null && s.length !== null);
}

export function shaftLength(sh: Shaft): number | null {
  return shaftComplete(sh) ? sh.segments.reduce((a, s) => a + (s.length as number), 0) : null;
}

/** Größter angegebener Durchmesser (null, wenn keiner angegeben). */
export function shaftMaxDiameter(sh: Shaft): number | null {
  const ds = sh.segments.map((s) => s.diameter).filter((d): d is number => d !== null);
  return ds.length ? Math.max(...ds) : null;
}

/** Ist die linke bzw. rechte Stirnkante des Absatzes frei (Ende der Welle oder kleinerer Nachbar)? */
export function edgeExposed(sh: Shaft, i: number, side: "left" | "right"): boolean {
  const n = side === "left" ? sh.segments[i - 1] : sh.segments[i + 1];
  const d = sh.segments[i].diameter;
  if (!n) return true;
  if (d === null || n.diameter === null) return true;
  return n.diameter < d - EPS;
}

/**
 * Lage aller Absätze. Fehlende Werte werden NUR für die Anzeige auf der Zeichenfläche
 * durch Platzhalter ersetzt (placeholderSize) und als solche gekennzeichnet.
 */
export function placeSegments(sh: Shaft, placeholderSize = 20): PlacedSegment[] {
  const out: PlacedSegment[] = [];
  let x = 0;
  const known = shaftMaxDiameter(sh) ?? placeholderSize;
  sh.segments.forEach((seg, index) => {
    const placeholder = seg.diameter === null || seg.length === null;
    const len = seg.length ?? Math.max(placeholderSize, known * 0.6);
    const d = seg.diameter ?? known * 0.8;
    const r = d / 2;
    const cl = seg.chamferLeft && edgeExposed(sh, index, "left") && validChamfer(sh, index, "left") ? seg.chamferLeft : 0;
    const cr = seg.chamferRight && edgeExposed(sh, index, "right") && validChamfer(sh, index, "right") ? seg.chamferRight : 0;
    out.push({ seg, index, x0: x, x1: x + len, r, placeholder, cl, cr });
    x += len;
  });
  return out;
}

/** Stufenhöhe an einer Kante (Radius minus Nachbarradius bzw. Radius am Wellenende). */
function stepHeight(sh: Shaft, i: number, side: "left" | "right"): number | null {
  const d = sh.segments[i].diameter;
  if (d === null) return null;
  const n = side === "left" ? sh.segments[i - 1] : sh.segments[i + 1];
  if (!n) return d / 2;
  if (n.diameter === null) return null;
  return (d - n.diameter) / 2;
}

function validChamfer(sh: Shaft, i: number, side: "left" | "right"): boolean {
  const s = sh.segments[i];
  const c = side === "left" ? s.chamferLeft : s.chamferRight;
  if (c === null) return false;
  const other = side === "left" ? s.chamferRight ?? 0 : s.chamferLeft ?? 0;
  const h = stepHeight(sh, i, side);
  if (h === null || c > h - EPS) return false;
  if (s.length !== null && c + other > s.length + EPS) return false;
  return true;
}

/** Oberer Umriss (y ≥ 0) von links nach rechts, inklusive Fasen. */
export function upperProfile(placed: PlacedSegment[]): Point[] {
  const pts: Point[] = [];
  if (!placed.length) return pts;
  pts.push({ x: placed[0].x0, y: 0 });
  for (const s of placed) {
    if (s.cl > 0) pts.push({ x: s.x0, y: s.r - s.cl }, { x: s.x0 + s.cl, y: s.r });
    else pts.push({ x: s.x0, y: s.r });
    if (s.cr > 0) pts.push({ x: s.x1 - s.cr, y: s.r }, { x: s.x1, y: s.r - s.cr });
    else pts.push({ x: s.x1, y: s.r });
  }
  pts.push({ x: placed[placed.length - 1].x1, y: 0 });
  return pts;
}

/** Geschlossener Umriss der ganzen Welle (oben und gespiegelt unten). */
export function shaftOutline(placed: PlacedSegment[]): Point[] {
  const up = upperProfile(placed);
  if (!up.length) return [];
  const top = up.slice(1, -1);
  const bottom = top.map((q) => ({ x: q.x, y: -q.y })).reverse();
  return [...top, ...bottom];
}

/** Senkrechte Kanten bzw. Fasenkanten, die quer über die Welle laufen (für die Darstellung). */
export function crossEdges(placed: PlacedSegment[]): { x: number; r: number }[] {
  const out: { x: number; r: number }[] = [];
  for (const s of placed) {
    if (s.cl > 0) out.push({ x: s.x0 + s.cl, r: s.r });
    if (s.cr > 0) out.push({ x: s.x1 - s.cr, r: s.r });
  }
  for (let i = 1; i < placed.length; i++) {
    const a = placed[i - 1], b = placed[i];
    out.push({ x: a.x1, r: Math.min(a.r - a.cr, b.r - b.cl) });
  }
  return out;
}

export interface ShaftIssue {
  level: "missing" | "warning" | "limit";
  text: string;
  field?: string;
}

export function shaftIssues(p: Project, fmt: (mm: number) => string): ShaftIssue[] {
  const out: ShaftIssue[] = [];
  const sh = p.shaft;
  if (!sh.segments.length) {
    out.push({ level: "missing", text: "Die Welle hat noch keinen Absatz – „+ Absatz anhängen“ wählen", field: "sh-add" });
    return out;
  }
  sh.segments.forEach((s, i) => {
    const name = `Absatz ${i + 1}`;
    if (s.diameter === null) out.push({ level: "missing", text: `${name}: Durchmesser fehlt`, field: `sh-${i}-d` });
    if (s.length === null) out.push({ level: "missing", text: `${name}: Länge fehlt`, field: `sh-${i}-l` });
    const th = s.thread;
    if (th) {
      const nom = threadNominal(th.designation);
      if (!th.designation.trim()) out.push({ level: "missing", text: `${name}: Gewindebezeichnung fehlt (z. B. M20)`, field: `sh-${i}-tdes` });
      else if (nom === null) out.push({ level: "warning", text: `${name}: „${th.designation}“ ist kein metrisches Gewinde (M…) und wird nicht geprüft`, field: `sh-${i}-tdes` });
      else if (s.diameter !== null && Math.abs(nom - s.diameter) > EPS) out.push({ level: "warning", text: `${name}: Gewinde ${th.designation} passt nicht zum Durchmesser ${fmt(s.diameter)} des Absatzes`, field: `sh-${i}-d` });
      if (th.minor === null) out.push({ level: "missing", text: `${name}: Kerndurchmesser des Gewindes fehlt (Wert aus der Gewindenorm, wird nicht ergänzt)`, field: `sh-${i}-tmin` });
      else if (s.diameter !== null && th.minor >= s.diameter - EPS) out.push({ level: "warning", text: `${name}: Kerndurchmesser muss kleiner sein als der Absatzdurchmesser`, field: `sh-${i}-tmin` });
      if (th.length !== null && s.length !== null && th.length > s.length + EPS) out.push({ level: "warning", text: `${name}: Gewinde ist länger als der Absatz`, field: `sh-${i}-tlen` });
    }
    const n = sh.segments[i + 1];
    if (n && s.diameter !== null && n.diameter !== null && Math.abs(s.diameter - n.diameter) < EPS) {
      out.push({ level: "warning", text: `${name} und Absatz ${i + 2} haben denselben Durchmesser – dort ist kein Absatz. Zusammenfassen?`, field: `sh-${i + 1}-d` });
    }
    for (const side of ["left", "right"] as const) {
      const c = side === "left" ? s.chamferLeft : s.chamferRight;
      if (c === null) continue;
      const where = `${name}: Fase ${side === "left" ? "links" : "rechts"}`;
      const field = `sh-${i}-${side === "left" ? "cl" : "cr"}`;
      if (!edgeExposed(sh, i, side)) out.push({ level: "warning", text: `${where} liegt an einem größeren Nachbarabsatz und wird nicht gezeichnet`, field });
      else if (!validChamfer(sh, i, side)) {
        const h = stepHeight(sh, i, side);
        out.push({ level: "warning", text: `${where} (${fmt(c)}) ist zu groß${h !== null ? ` – höchstens ${fmt(h)} (Stufenhöhe)` : ""} bzw. länger als der Absatz; sie wird nicht gezeichnet`, field });
      }
    }
  });
  return out;
}

/** Lage des Gewindes auf einem platzierten Absatz (x-Bereich), oder null. */
export function threadSpan(s: PlacedSegment): { x0: number; x1: number; end: number | null } | null {
  const th = s.seg.thread;
  if (!th) return null;
  const segLen = s.x1 - s.x0;
  const len = th.length !== null ? Math.min(th.length, segLen) : segLen;
  if (th.side === "left") return { x0: s.x0, x1: s.x0 + len, end: len < segLen - EPS ? s.x0 + len : null };
  return { x0: s.x1 - len, x1: s.x1, end: len < segLen - EPS ? s.x1 - len : null };
}
