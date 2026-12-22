/**
 * Welle (Drehteil) aus Absätzen: Geometrie und Prüfungen. Alle Werte in mm.
 * Achse = Welt-x ab 0 nach rechts, Mitte bei y = 0. Nichts wird ergänzt oder geschätzt.
 */
import { threadNominal } from "./measure";
import { shaftCutIssues, type PlacedGroove } from "./shaftCuts";
import type { Project, Shaft, ShaftBore, ShaftSegment } from "./model";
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
  /** wirksame Fasen bzw. Radien (nur an freiliegenden Kanten) */
  cl: number;
  cr: number;
  /** Art der Kante links/rechts */
  tl: "chamfer" | "radius";
  tr: "chamfer" | "radius";
}

export const EDGE_LABEL = { chamfer: "Fase", radius: "Radius" } as const;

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
    out.push({ seg, index, x0: x, x1: x + len, r, placeholder, cl, cr, tl: seg.edgeLeft ?? "chamfer", tr: seg.edgeRight ?? "chamfer" });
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
export function upperProfile(placed: PlacedSegment[], grooves: PlacedGroove[] = []): Point[] {
  const pts: Point[] = [];
  if (!placed.length) return pts;
  pts.push({ x: placed[0].x0, y: 0 });
  const arc = (cx: number, cy: number, rr: number, a0: number, a1: number) => {
    const n = 8;
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      pts.push({ x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) });
    }
  };
  for (const s of placed) {
    if (s.cl > 0 && s.tl === "radius") arc(s.x0 + s.cl, s.r - s.cl, s.cl, Math.PI, Math.PI / 2);
    else if (s.cl > 0) pts.push({ x: s.x0, y: s.r - s.cl }, { x: s.x0 + s.cl, y: s.r });
    else pts.push({ x: s.x0, y: s.r });
    for (const g of grooves) if (g.index === s.index) pts.push({ x: g.x0, y: s.r }, { x: g.x0, y: g.rg }, { x: g.x1, y: g.rg }, { x: g.x1, y: s.r });
    if (s.cr > 0 && s.tr === "radius") arc(s.x1 - s.cr, s.r - s.cr, s.cr, Math.PI / 2, 0);
    else if (s.cr > 0) pts.push({ x: s.x1 - s.cr, y: s.r }, { x: s.x1, y: s.r - s.cr });
    else pts.push({ x: s.x1, y: s.r });
  }
  pts.push({ x: placed[placed.length - 1].x1, y: 0 });
  return pts;
}

/** Geschlossener Umriss der ganzen Welle (oben und gespiegelt unten). */
export function shaftOutline(placed: PlacedSegment[], grooves: PlacedGroove[] = []): Point[] {
  const up = upperProfile(placed, grooves);
  if (!up.length) return [];
  const top = up.slice(1, -1);
  const bottom = top.map((q) => ({ x: q.x, y: -q.y })).reverse();
  return [...top, ...bottom];
}

/** Senkrechte Kanten bzw. Fasenkanten, die quer über die Welle laufen (für die Darstellung). */
export function crossEdges(placed: PlacedSegment[], grooves: PlacedGroove[] = []): { x: number; r: number }[] {
  // Einstich: beide Flanken laufen quer über den Nutgrund durch
  const out: { x: number; r: number }[] = grooves.flatMap((g) => [{ x: g.x0, r: g.rg }, { x: g.x1, r: g.rg }]);
  for (const s of placed) {
    // Fasenkanten sind echte Kanten; Radien gehen tangential über (keine Linie)
    if (s.cl > 0 && s.tl === "chamfer") out.push({ x: s.x0 + s.cl, r: s.r });
    if (s.cr > 0 && s.tr === "chamfer") out.push({ x: s.x1 - s.cr, r: s.r });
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
  out.push(...boreIssues(sh, fmt), ...shaftCutIssues(sh, placeSegments(sh)));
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
      const where = `${name}: ${EDGE_LABEL[(side === "left" ? s.edgeLeft : s.edgeRight) ?? "chamfer"]} ${side === "left" ? "links" : "rechts"}`;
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

/* ---------------- Innenbohrungen ---------------- */

/** Durchmesser des Absatzes am betreffenden Wellenende. */
export function endDiameter(sh: Shaft, side: "left" | "right"): number | null {
  const s = side === "left" ? sh.segments[0] : sh.segments[sh.segments.length - 1];
  return s?.diameter ?? null;
}

/** Axiale Länge einer Kegelsenkung (aus Durchmessern und Winkel zur Achse). */
export function coneLength(sinkD: number, boreD: number, angleDeg: number): number {
  return (sinkD - boreD) / 2 / Math.tan((angleDeg * Math.PI) / 180);
}

/** Kleinster Durchmesser der Welle über den Bereich [0, depth] vom Ende aus. */
function minDiameterAlong(sh: Shaft, side: "left" | "right", depth: number): number | null {
  const segs = side === "left" ? sh.segments : [...sh.segments].reverse();
  let x = 0, min = Infinity;
  for (const s of segs) {
    if (s.diameter === null || s.length === null) return null;
    if (x >= depth - EPS) break;
    min = Math.min(min, s.diameter);
    x += s.length;
  }
  return min === Infinity ? null : min;
}

export function boreIssues(sh: Shaft, fmt: (mm: number) => string): ShaftIssue[] {
  const out: ShaftIssue[] = [];
  const L = shaftLength(sh);
  for (const b of sh.bores ?? []) {
    const name = `Innenbohrung ${b.side === "left" ? "links" : "rechts"}`;
    const f = (k: string) => `bo-${b.side}-${k}`;
    if (b.diameter === null) out.push({ level: "missing", text: `${name}: ${b.thread ? "Kernlochdurchmesser" : "Durchmesser"} fehlt`, field: f("d") });
    if (!b.through) {
      if (b.depth === null) out.push({ level: "missing", text: `${name}: Bohrtiefe fehlt`, field: f("depth") });
      else if (L !== null && b.depth >= L - EPS) out.push({ level: "warning", text: `${name}: Bohrtiefe ist nicht kleiner als die Wellenlänge – durchgehend gemeint?`, field: f("depth") });
    }
    const reach = b.through ? L : b.depth;
    if (b.diameter !== null && reach !== null) {
      const min = minDiameterAlong(sh, b.side, reach);
      if (min !== null && b.diameter >= min - EPS) out.push({ level: "warning", text: `${name}: Bohrung ist nicht kleiner als der Wellendurchmesser (${fmt(min)})`, field: f("d") });
    }
    const sk = b.sink;
    if (sk) {
      const kind = sk.type === "flat" ? "Flachsenkung" : "Kegelsenkung";
      if (sk.diameter === null) out.push({ level: "missing", text: `${name}: Durchmesser der ${kind} fehlt`, field: f("sd") });
      else {
        if (b.diameter !== null && sk.diameter <= b.diameter + EPS) out.push({ level: "warning", text: `${name}: ${kind} muss größer sein als die Bohrung`, field: f("sd") });
        const end = endDiameter(sh, b.side);
        if (end !== null && sk.diameter >= end - EPS) out.push({ level: "warning", text: `${name}: ${kind} ist nicht kleiner als der Wellendurchmesser am Ende`, field: f("sd") });
      }
      if (sk.type === "flat") {
        if (sk.depth === null) out.push({ level: "missing", text: `${name}: Tiefe der Flachsenkung fehlt`, field: f("sdepth") });
        else if (!b.through && b.depth !== null && sk.depth >= b.depth - EPS) out.push({ level: "warning", text: `${name}: Senktiefe ist nicht kleiner als die Bohrtiefe`, field: f("sdepth") });
      } else if (sk.angle === null) out.push({ level: "missing", text: `${name}: Winkel der Kegelsenkung fehlt`, field: f("sangle") });
    }
    const th = b.thread;
    if (th) {
      const nom = threadNominal(th.designation);
      if (!th.designation.trim()) out.push({ level: "missing", text: `${name}: Gewindebezeichnung fehlt (z. B. M10)`, field: f("tdes") });
      else if (nom === null) out.push({ level: "warning", text: `${name}: „${th.designation}“ ist kein metrisches Gewinde (M…) und wird nicht geprüft`, field: f("tdes") });
      else if (b.diameter !== null && b.diameter >= nom - EPS) out.push({ level: "warning", text: `${name}: Kernloch muss kleiner sein als der Gewinde-Nenndurchmesser (${fmt(nom)})`, field: f("d") });
      if (!b.through) {
        if (th.depth === null) out.push({ level: "missing", text: `${name}: Gewindetiefe fehlt`, field: f("tdepth") });
        else if (b.depth !== null && th.depth > b.depth + EPS) out.push({ level: "warning", text: `${name}: Gewinde ist tiefer als die Bohrung`, field: f("tdepth") });
      }
    }
  }
  return out;
}

/** Beschriftung einer Innenbohrung, nur aus eingetragenen Werten. */
export function boreCalloutLines(b: ShaftBore, f: (mm: number) => string): string[] {
  const lines: string[] = [];
  const depth = !b.through && b.depth !== null ? ` tief ${f(b.depth)}` : b.through ? " durchgehend" : "";
  if (b.thread) {
    if (b.thread.designation.trim()) {
      const td = b.through ? " durchgehend" : b.thread.depth !== null ? ` Gewindetiefe ${f(b.thread.depth)}` : "";
      lines.push(`${b.thread.designation.trim()}${td}`);
    }
    if (b.diameter !== null) lines.push(`Kernloch Ø${f(b.diameter)}${depth}`);
  } else if (b.diameter !== null) lines.push(`Ø${f(b.diameter)}${depth}`);
  const sk = b.sink;
  if (sk?.type === "flat" && (sk.diameter !== null || sk.depth !== null)) lines.push(`Flachsenkung${sk.diameter !== null ? ` Ø${f(sk.diameter)}` : ""}${sk.depth !== null ? ` tief ${f(sk.depth)}` : ""}`);
  if (sk?.type === "cone" && sk.diameter !== null) lines.push(`Senkung Ø${f(sk.diameter)}${sk.angle !== null ? ` × ${f(sk.angle)}°` : ""}`);
  return lines;
}

export function makeBore(side: "left" | "right"): ShaftBore {
  return { side, diameter: null, through: false, depth: null, sink: null, thread: null };
}
