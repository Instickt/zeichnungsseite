/**
 * Maße: Ablesen, exakt setzen und Prüfen auf fehlende Angaben.
 * Alle Werte in mm. Reine Logik ohne Oberfläche – dadurch automatisch testbar.
 */
import { cornerIssues } from "./corners";
import { dist, roundTo, signedArea } from "./geometry";
import { edgeCount, edgeEnds, slotLength, type PlateStep, type Contour, type Hole, type HoleTemplate, type Notch, type Project, type Slot } from "./model";
import { partBox, sideSpan } from "./notch";
import { shaftIssues } from "./shaft";
import { discIssues } from "./disc";
import { isSlotAxisAligned, slotOutline, slotName } from "./slot";
import type { Point } from "./viewport";
import polygonClipping, { type Polygon } from "polygon-clipping";

const EPS = 1e-6;

export function edgeLength(c: Contour, i: number): number {
  const [a, b] = edgeEnds(c, i);
  return dist(a, b);
}

/** Kante ist waagrecht oder senkrecht (dann reicht ihre Länge zur Beschreibung). */
export function isAxisAligned(c: Contour, i: number): boolean {
  const [a, b] = edgeEnds(c, i);
  return Math.abs(a.x - b.x) < EPS || Math.abs(a.y - b.y) < EPS;
}

export interface EdgeChangeResult {
  ok: boolean;
  error?: string;
  /** Andere Kanten, deren Länge sich dadurch geändert hat (Index). */
  affected: number[];
  /** Davon waren diese vorher bestätigt und müssen neu bestätigt werden. */
  unconfirmed: number[];
}

/**
 * Setzt die Länge der Kante i exakt und bestätigt sie.
 *
 * Vorgehen („Strecken“ wie in CAD-Programmen): Alle Eckpunkte, die in Richtung
 * der Kante auf Höhe ihres Endpunkts oder dahinter liegen, werden um die
 * Längenänderung in Kantenrichtung verschoben. Bei einem Rechteck wird so die
 * gegenüberliegende Seite mitgenommen und die Form bleibt rechtwinklig.
 */
export function setEdgeLength(c: Contour, i: number, newLength: number): EdgeChangeResult {
  if (!(newLength > 0)) return { ok: false, error: "Die Länge muss größer als 0 sein.", affected: [], unconfirmed: [] };
  if (i < 0 || i >= edgeCount(c)) return { ok: false, error: "Diese Kante gibt es nicht.", affected: [], unconfirmed: [] };
  const [a, b] = edgeEnds(c, i);
  const len = dist(a, b);
  if (len < EPS) return { ok: false, error: "Die Kante hat die Länge 0 und keine Richtung.", affected: [], unconfirmed: [] };
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const delta = newLength - len;
  const before = Array.from({ length: edgeCount(c) }, (_, k) => edgeLength(c, k));
  const threshold = len - EPS;
  const startIdx = i;
  c.points = c.points.map((v, k) => {
    if (k === startIdx) return v; // Startpunkt der Kante bleibt immer
    const proj = (v.x - a.x) * u.x + (v.y - a.y) * u.y;
    if (proj >= threshold) return { x: roundTo(v.x + delta * u.x), y: roundTo(v.y + delta * u.y) };
    return v;
  });
  c.edgeStatus[i] = "confirmed";
  const affected: number[] = [];
  const unconfirmed: number[] = [];
  for (let k = 0; k < before.length; k++) {
    if (k === i) continue;
    if (Math.abs(edgeLength(c, k) - before[k]) > 1e-6) {
      affected.push(k);
      if (c.edgeStatus[k] === "confirmed") unconfirmed.push(k);
      c.edgeStatus[k] = "estimated";
    }
  }
  return { ok: true, affected, unconfirmed };
}

/** Die äußere Kontur = die geschlossene Kontur mit der größten Fläche. */
export function outerContour(p: Project): Contour | null {
  let best: Contour | null = null;
  let bestA = 0;
  for (const s of p.shapes) {
    if (s.kind !== "contour" || !s.closed || s.origin !== "user") continue;
    const a = Math.abs(signedArea(s.points));
    if (a > bestA) {
      bestA = a;
      best = s;
    }
  }
  return best;
}

const ringArea = (r: [number, number][]) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); };
const polyOf = (c: Contour): Polygon => [c.points.map((q) => [q.x, q.y] as [number, number])];

/** Geschlossene Konturen, die mit der Außenkontur zu einem Teil verschmelzen (angebaut, überlappend oder anliegend). */
export function attachedContours(p: Project): Contour[] {
  const outer = outerContour(p);
  if (!outer) return [];
  const rest = p.shapes.filter((s): s is Contour => s.kind === "contour" && s.closed && s.origin === "user" && s !== outer && s.points.length >= 3);
  const used: Contour[] = [];
  let cur: Polygon[] = [polyOf(outer)];
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of rest) {
      if (used.includes(c)) continue;
      let u;
      try { u = polygonClipping.union(cur as never, polyOf(c) as never); } catch { continue; }
      const before = cur.reduce((n, pg) => n + ringArea(pg[0]), 0), after = u.reduce((n, pg) => n + ringArea(pg[0]), 0);
      // muss am Teil hängen (ein Stück) und darf nicht ganz innen liegen (das wäre ein Ausschnitt)
      if (u.length !== 1 || after - before < 1e-6) continue;
      cur = [u[0] as Polygon];
      used.push(c);
      grew = true;
    }
  }
  return used;
}

/**
 * Umriss des ganzen Teils für Zeichnung und 3D: Außenkontur vereint mit allen angebauten Konturen
 * (z. B. ein zweites Rechteck an die Platte gezogen). Ohne Anbauten ist es die Außenkontur selbst.
 */
export function partContour(p: Project): Contour | null {
  const outer = outerContour(p);
  if (!outer) return null;
  const add = attachedContours(p);
  if (!add.length) return outer;
  const m = mergeContours([outer, ...add], outer);
  return m && m.length === 1 ? m[0] : outer;
}

/**
 * Vereinigt geschlossene Konturen zu Umrissen (je zusammenhängendem Stück einer). Ecken (Fase/Radius)
 * werden von den Quellkonturen übernommen, Punkte auf gerader Linie entfallen. null = Fehler.
 */
function mergeContours(srcs: Contour[], ref: Contour): Contour[] | null {
  if (srcs.length === 1) return [{ ...srcs[0] }];
  let u;
  try { u = polygonClipping.union(polyOf(srcs[0]) as never, ...srcs.slice(1).map(polyOf) as never[]); } catch { return null; }
  const allConfirmed = srcs.every((c) => c.edgeStatus.every((st) => st === "confirmed"));
  return u.map((pg) => {
    const ring = (pg[0] as [number, number][]).slice(0, -1);
    // Punkte auf gerader Linie weglassen (Stoßstelle zweier Rechtecke)
    let changed = true;
    while (changed && ring.length > 3) {
      changed = false;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[(i - 1 + ring.length) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
        if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-6) { ring.splice(i, 1); changed = true; break; }
      }
    }
    // gleiche Drehrichtung wie die Bezugskontur
    const pts = ring.map(([x, y]) => ({ x, y }));
    if (Math.sign(signedArea(pts)) !== Math.sign(signedArea(ref.points))) pts.reverse();
    const corners = pts.map((q) => {
      for (const c of srcs) { const i = c.points.findIndex((r) => Math.abs(r.x - q.x) < 1e-6 && Math.abs(r.y - q.y) < 1e-6); if (i >= 0 && c.corners?.[i]) return c.corners[i]; }
      return null;
    });
    return { ...ref, points: pts, edgeStatus: pts.map(() => (allConfirmed ? "confirmed" : "estimated") as Contour["edgeStatus"][number]), corners };
  });
}

/** Dicke eines Konturteils: eigene Angabe, sonst die Dicke der Platte. */
export function contourThickness(p: Project, c: Contour): number | null {
  return c.thickness != null && c.thickness > 0 ? c.thickness : p.meta.thickness;
}

/** Höhenstufe eines Teils mit verschieden dicken Konturen: von z0 bis z1 ist der Querschnitt `pieces`. */
export interface ThicknessLayer { z0: number; z1: number; pieces: Contour[] }

/**
 * Stufen, wenn Außenkontur und angebaute Konturen verschieden dick sind (sonst null).
 * Stufe k reicht von der vorigen Dicke bis zur k-ten Dicke; ihr Querschnitt sind alle Konturen,
 * die mindestens so dick sind. Die unterste Stufe ist der ganze Umriss.
 */
export function thicknessLayers(p: Project): ThicknessLayer[] | null {
  const outer = outerContour(p);
  if (!outer || !(p.meta.thickness !== null && p.meta.thickness > 0)) return null;
  const add = attachedContours(p);
  if (!add.length) return null;
  const srcs = [outer, ...add].map((c) => ({ c, h: contourThickness(p, c) as number }));
  const levels = [...new Set(srcs.map((s) => Math.round(s.h * 1e6) / 1e6))].sort((a, b) => a - b);
  if (levels.length < 2) return null;
  const out: ThicknessLayer[] = [];
  let z0 = 0;
  for (const h of levels) {
    const pieces = mergeContours(srcs.filter((s) => s.h >= h - 1e-9).map((s) => s.c), outer);
    if (!pieces || !pieces.length) return null;
    out.push({ z0, z1: h, pieces });
    z0 = h;
  }
  return out;
}

/** Größte Dicke des Teils (bei Stufen die dickste Stelle). */
export function maxThickness(p: Project): number | null {
  const L = thicknessLayers(p);
  return L ? L[L.length - 1].z1 : p.meta.thickness;
}

/** Dicke an einer Stelle (oberste Stufe, deren Querschnitt den Punkt enthält). */
export function thicknessAt(layers: ThicknessLayer[] | null, t: number, q: Point): number {
  if (!layers) return t;
  let top = layers[0].z1;
  for (const L of layers) if (L.pieces.some((c) => pointInPolygon(q, c.points))) top = L.z1;
  return top;
}

/**
 * Bezugspunkt für Bohrungspositionen: linke untere Ecke des umschreibenden
 * Rechtecks der Außenkontur (bei Rechteckplatten = linke untere Ecke).
 * Ohne Außenkontur: Nullpunkt (0|0).
 */
export function referencePoint(p: Project): Point {
  const c = partContour(p);
  if (!c) return { x: 0, y: 0 };
  return {
    x: Math.min(...c.points.map((q) => q.x)),
    y: Math.min(...c.points.map((q) => q.y)),
  };
}

export function holeOffset(p: Project, h: Hole): Point {
  const r = referencePoint(p);
  return { x: roundTo(h.center.x - r.x), y: roundTo(h.center.y - r.y) };
}

export function setHolePosition(p: Project, h: Hole, offsetX: number, offsetY: number): void {
  const r = referencePoint(p);
  h.center = { x: roundTo(r.x + offsetX), y: roundTo(r.y + offsetY) };
  h.positionStatus = "confirmed";
}

/** Lage des Startpunkts einer Nut, bezogen auf den Bezugspunkt. */
export function slotOffset(p: Project, s: Slot): Point {
  const r = referencePoint(p);
  return { x: roundTo(s.start.x - r.x), y: roundTo(s.start.y - r.y) };
}

/** Verschiebt die Nut so, dass ihr Startpunkt die angegebene Lage hat. */
export function setSlotPosition(p: Project, s: Slot, offsetX: number, offsetY: number): void {
  const r = referencePoint(p);
  const nx = roundTo(r.x + offsetX), ny = roundTo(r.y + offsetY);
  const dx = nx - s.start.x, dy = ny - s.start.y;
  s.start = { x: nx, y: ny };
  s.end = { x: roundTo(s.end.x + dx), y: roundTo(s.end.y + dy) };
  s.positionStatus = "confirmed";
}

export function setHoleDiameter(h: Hole, d: number): { ok: boolean; error?: string } {
  if (!(d > 0)) return { ok: false, error: "Der Durchmesser muss größer als 0 sein." };
  h.diameter = d;
  h.diameterStatus = "confirmed";
  return { ok: true };
}

/** Ändert die Bohrungsart. Bereits eingegebene Werte bleiben erhalten, soweit sie noch passen. */
export function setHoleType(h: Hole, t: HoleTemplate): void {
  h.depthType = t.depthType;
  if (t.depthType === "through") h.depth = null;
  h.counterbore = t.counterbore ? (h.counterbore ?? { diameter: null, depth: null }) : null;
  h.thread = t.thread ? (h.thread ?? { designation: "", depth: null }) : null;
  if (h.thread && t.depthType === "through") h.thread.depth = null;
}

export function holeTemplateOf(h: Hole): HoleTemplate {
  return { depthType: h.depthType, counterbore: !!h.counterbore, thread: !!h.thread };
}

/** Nenndurchmesser aus einer metrischen Gewindebezeichnung („M8“, „M10x1,25“). Sonst null. */
export function threadNominal(designation: string): number | null {
  const m = /^\s*M\s*(\d+(?:[.,]\d+)?)(?:\s*[x×]\s*\d+(?:[.,]\d+)?)?\s*$/i.exec(designation);
  return m ? Number(m[1].replace(",", ".")) : null;
}

/* ------------------------------------------------------------------ */
/* Fehlende Angaben                                                    */
/* ------------------------------------------------------------------ */

export type IssueLevel = "missing" | "warning" | "limit";

export interface Issue {
  level: IssueLevel;
  /** Kurztext für die Liste */
  text: string;
  /** Element, das beim Antippen ausgewählt wird (falls vorhanden) */
  target?: string;
  /** Welches Eingabefeld fokussiert werden soll */
  field?: string;
}

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function minDistToContour(p: Point, c: Contour): number {
  let best = Infinity;
  for (let i = 0; i < edgeCount(c); i++) {
    const [a, b] = edgeEnds(c, i);
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}

/** Ermittelt alle fehlenden Angaben und Warnungen. Erfindet keine Werte. */
export function findIssues(p: Project, fmt: (mm: number) => string): Issue[] {
  const issues: Issue[] = [];
  const m = p.meta;
  if (!m.title.trim()) issues.push({ level: "missing", text: "Benennung des Teils fehlt", field: "meta-title" });
  if (!m.material.trim()) issues.push({ level: "missing", text: "Werkstoff fehlt", field: "meta-material" });
  if (p.part === "shaft") {
    for (const si of shaftIssues(p, fmt)) issues.push(si);
    if (p.shapes.some((x) => x.origin === "user")) issues.push({ level: "warning", text: "Platten-Elemente (Kontur, Bohrungen, Nuten) werden bei einer Welle nicht gezeichnet. Sie bleiben erhalten, wenn du zurück auf „Platte“ wechselst." });
    return issues;
  }
  if (p.part === "disc") {
    for (const di of discIssues(p, fmt)) issues.push(di);
    if (p.shapes.some((x) => x.origin === "user")) issues.push({ level: "warning", text: "Platten-Elemente (Kontur, Bohrungen, Nuten) werden bei einer Scheibe nicht gezeichnet. Sie bleiben erhalten, wenn du zurück auf „Platte“ wechselst." });
    return issues;
  }
  if (m.thickness === null) issues.push({ level: "missing", text: "Dicke der Platte fehlt", field: "meta-thickness" });

  const contours = p.shapes.filter((s): s is Contour => s.kind === "contour" && s.origin === "user");
  const outer0 = outerContour(p);
  if (!outer0) {
    issues.push({ level: "missing", text: "Keine geschlossene Außenkontur vorhanden – zeichne sie mit „Kontur“ oder „Rechteck“" });
  }
  // angebaute Konturen gehören zum Teil (werden vereint gezeichnet und bemaßt)
  const loose = contours.length - (outer0 ? 1 + attachedContours(p).length : 0);
  if (loose > 0 && outer0) {
    issues.push({ level: "limit", text: `${loose} ${loose === 1 ? "Kontur liegt" : "Konturen liegen"} nicht am Teil an und ${loose === 1 ? "wird" : "werden"} nicht bemaßt.` });
  }
  const outer = outer0;
  if (outer) {
    if (signedArea(outer.points) === 0) issues.push({ level: "warning", text: "Die Außenkontur hat keine Fläche", target: outer.id });
    for (let i = 0; i < edgeCount(outer); i++) {
      if (outer.edgeStatus[i] !== "confirmed") {
        issues.push({ level: "missing", text: `Kante ${i + 1}: Länge nur geschätzt (≈ ${fmt(edgeLength(outer, i))})`, target: outer.id, field: `edge-${i}` });
      }
      if (!isAxisAligned(outer, i)) {
        issues.push({ level: "limit", text: `Kante ${i + 1} ist schräg. Ihr Winkel lässt sich im MVP noch nicht bemaßen – die Zeichnung ist dadurch nicht vollständig bestimmt.`, target: outer.id });
      }
    }
    for (const ci of cornerIssues(outer)) issues.push({ level: ci.level, text: ci.text, target: outer.id, field: `corner-${ci.index}` });
  }

  const holes = p.shapes.filter((s): s is Hole => s.kind === "hole" && s.origin === "user");
  holes.forEach((h, n) => {
    const name = `Bohrung ${n + 1}`;
    if (h.diameterStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: ${h.thread ? "Kernlochdurchmesser" : "Durchmesser"} nur geschätzt (≈ Ø ${fmt(h.diameter)})`, target: h.id, field: "hole-d" });
    if (h.positionStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Lage nur geschätzt`, target: h.id, field: "hole-x" });
    const t = m.thickness;
    if (h.depthType === "blind") {
      if (h.depth === null) issues.push({ level: "missing", text: `${name}: Bohrtiefe des Sacklochs fehlt`, target: h.id, field: "hole-depth" });
      else if (t !== null && h.depth >= t - EPS) issues.push({ level: "warning", text: `${name}: Bohrtiefe ist nicht kleiner als die Plattendicke – ist eine Durchgangsbohrung gemeint?`, target: h.id, field: "hole-depth" });
    }
    if (h.counterbore) {
      const cb = h.counterbore;
      if (cb.diameter === null) issues.push({ level: "missing", text: `${name}: Durchmesser der Flachsenkung fehlt`, target: h.id, field: "cb-d" });
      else if (cb.diameter <= h.diameter + EPS) issues.push({ level: "warning", text: `${name}: Flachsenkung muss größer sein als die Bohrung`, target: h.id, field: "cb-d" });
      if (cb.depth === null) issues.push({ level: "missing", text: `${name}: Tiefe der Flachsenkung fehlt`, target: h.id, field: "cb-depth" });
      else if (t !== null && cb.depth >= t - EPS) issues.push({ level: "warning", text: `${name}: Senktiefe ist nicht kleiner als die Plattendicke`, target: h.id, field: "cb-depth" });
      else if (h.depthType === "blind" && h.depth !== null && cb.depth >= h.depth - EPS) issues.push({ level: "warning", text: `${name}: Senktiefe ist nicht kleiner als die Bohrtiefe`, target: h.id, field: "cb-depth" });
    }
    if (h.thread) {
      const th = h.thread;
      const nom = threadNominal(th.designation);
      if (!th.designation.trim()) issues.push({ level: "missing", text: `${name}: Gewindebezeichnung fehlt (z. B. M8)`, target: h.id, field: "th-des" });
      else if (nom === null) issues.push({ level: "warning", text: `${name}: Gewindebezeichnung „${th.designation}“ ist kein metrisches Gewinde (M…) und wird nicht geprüft`, target: h.id, field: "th-des" });
      else if (h.diameter >= nom - EPS) issues.push({ level: "warning", text: `${name}: Kernlochdurchmesser muss kleiner sein als der Gewinde-Nenndurchmesser (${fmt(nom)})`, target: h.id, field: "hole-d" });
      if (h.depthType === "blind") {
        if (th.depth === null) issues.push({ level: "missing", text: `${name}: Gewindetiefe fehlt`, target: h.id, field: "th-depth" });
        else if (h.depth !== null && th.depth > h.depth + EPS) issues.push({ level: "warning", text: `${name}: Gewinde ist tiefer als die Bohrung`, target: h.id, field: "th-depth" });
      }
    }
    if (outer) {
      if (!pointInPolygon(h.center, outer.points)) issues.push({ level: "warning", text: `${name} liegt außerhalb der Außenkontur`, target: h.id });
      else if (minDistToContour(h.center, outer) < h.diameter / 2 - EPS) issues.push({ level: "warning", text: `${name} schneidet die Außenkontur`, target: h.id });
    }
  });
  for (let a = 0; a < holes.length; a++) {
    for (let b = a + 1; b < holes.length; b++) {
      if (dist(holes[a].center, holes[b].center) < (holes[a].diameter + holes[b].diameter) / 2 - EPS) {
        issues.push({ level: "warning", text: `Bohrung ${a + 1} und Bohrung ${b + 1} überschneiden sich`, target: holes[b].id });
      }
    }
  }

  const slots = p.shapes.filter((s): s is Slot => s.kind === "slot" && s.origin === "user");
  slots.forEach((s, n) => {
    const name = `${slotName(s)} ${n + 1}`;
    if (s.widthStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Breite nur geschätzt (≈ ${fmt(s.width)})`, target: s.id, field: "slot-w" });
    if (s.lengthStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Länge nur geschätzt (≈ ${fmt(slotLength(s))})`, target: s.id, field: "slot-l" });
    if (s.positionStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Lage nur geschätzt`, target: s.id, field: "slot-x" });
    if (s.depthType === "blind") {
      if (s.depth === null) issues.push({ level: "missing", text: `${name}: Nuttiefe fehlt`, target: s.id, field: "slot-depth" });
      else if (m.thickness !== null && s.depth >= m.thickness - EPS) issues.push({ level: "warning", text: `${name}: Nuttiefe ist nicht kleiner als die Plattendicke – ist eine durchgehende Nut gemeint?`, target: s.id, field: "slot-depth" });
    }
    if (!isSlotAxisAligned(s)) issues.push({ level: "limit", text: `${name} liegt schräg. Ihr Winkel lässt sich noch nicht bemaßen.`, target: s.id });
    if (outer && slotOutline(s, 8).some((q) => !pointInPolygon(q, outer.points))) issues.push({ level: "warning", text: `${name} ragt über die Außenkontur hinaus`, target: s.id });
  });

  const steps = p.shapes.filter((s): s is PlateStep => s.kind === "step");
  steps.forEach((s, n) => {
    const name = `Absatz ${n + 1}`;
    if (s.widthStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Breite nur geschätzt (≈ ${fmt(s.width)})`, target: s.id, field: "step-w" });
    if (s.depth === null) issues.push({ level: "missing", text: `${name}: Tiefe fehlt`, target: s.id, field: "step-depth" });
    else if (m.thickness !== null && s.depth >= m.thickness - EPS) issues.push({ level: "warning", text: `${name}: Tiefe ist nicht kleiner als die Plattendicke`, target: s.id, field: "step-depth" });
    if (outer && s.width >= sideSpan(partBox(outer), s.side).across - EPS) issues.push({ level: "warning", text: `${name} ist so breit wie das ganze Teil`, target: s.id, field: "step-w" });
  });
  const notches = p.shapes.filter((s): s is Notch => s.kind === "notch" && s.origin === "user");
  notches.forEach((s, n) => {
    const name = `Offene Nut ${n + 1}`;
    if (s.widthStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Breite nur geschätzt (≈ ${fmt(s.width)})`, target: s.id, field: "notch-w" });
    if (s.lengthStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Länge nur geschätzt (≈ ${fmt(s.length)})`, target: s.id, field: "notch-l" });
    if (s.positionStatus !== "confirmed") issues.push({ level: "missing", text: `${name}: Lage nur geschätzt`, target: s.id, field: "notch-o" });
    if (s.depthType === "blind") {
      if (s.depth === null) issues.push({ level: "missing", text: `${name}: Nuttiefe fehlt`, target: s.id, field: "notch-depth" });
      else if (m.thickness !== null && s.depth >= m.thickness - EPS) issues.push({ level: "warning", text: `${name}: Nuttiefe ist nicht kleiner als die Plattendicke – ist eine durchgehende Nut gemeint?`, target: s.id, field: "notch-depth" });
    }
    if (!outer) issues.push({ level: "warning", text: `${name}: keine Außenkontur, an deren Rand sie beginnen kann`, target: s.id });
    else {
      const span = sideSpan(partBox(outer), s.side);
      if (s.offset + s.width > span.along + EPS) issues.push({ level: "warning", text: `${name} ragt seitlich über das Teil hinaus`, target: s.id, field: "notch-o" });
      if (s.length >= span.across - EPS) issues.push({ level: "warning", text: `${name} ist so lang, dass sie das Teil durchtrennt`, target: s.id, field: "notch-l" });
    }
  });

  const suggestions = p.shapes.filter((s) => s.origin === "suggestion").length;
  if (suggestions > 0) issues.push({ level: "warning", text: `${suggestions} erkannte Vorschläge sind noch nicht übernommen oder verworfen` });
  return issues;
}
