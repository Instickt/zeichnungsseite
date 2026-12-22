/**
 * Fenster „Maße“ für gezeichnete Formen (Linie, Bogen, Kreis, Ellipse, Polylinie, Ausschnitt):
 * welche Felder es gibt und wie eingetragene Werte die Form exakt setzen. Reine Rechnung ohne Oberfläche.
 * Nur eingetragene Werte gelten als bestätigt; leere Felder lassen das gezeichnete Maß stehen.
 */
import { circleOf, contourKind, edgeArc, exactBounds, isArcEdge, setCircle, setEllipse } from "./arcs";
import { isRect } from "./dims2d";
import { dist, roundTo } from "./geometry";
import { edgeLength, outerContour, referencePoint, setEdgeLength, setEdgeRadius } from "./measure";
import type { Contour, Project } from "./model";
import type { PopField, PopValues } from "./toolPop";
import { transformItem } from "./edit2d";
import type { Point } from "./viewport";

const MAX_EDGES = 16;
const angleOf = (a: Point, b: Point) => roundTo(((((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 360) + 360) % 360, 4);

/** Bezugspunkt für die Lage (linke untere Ecke des Teils); null = die Form ist selbst die Außenkontur. */
export function dimsRef(p: Project, c: Contour): Point | null {
  const o = outerContour(p);
  return o && o.id !== c.id ? referencePoint(p) : null;
}
/** Punkt, dessen Lage angegeben wird: Mitte bei Kreis/Ellipse, sonst linke untere Ecke. */
function anchor(c: Contour): Point {
  const k = circleOf(c);
  if (k) return k.c;
  if (c.ellipse) return c.ellipse.center;
  const b = exactBounds(c);
  return { x: b.minX, y: b.minY };
}

export function dimFields(c: Contour, ref: Point | null): PopField[] {
  const all = c.edgeStatus.every((s) => s === "confirmed");
  const val = (v: number, ok: boolean) => (ok ? { value: roundTo(v, 4) } : { drawn: v });
  const out: PopField[] = [];
  const kind = contourKind(c), k = circleOf(c);
  if (k) out.push({ id: "d", label: "Durchmesser Ø", kind: "length", ...val(2 * k.r, all) });
  else if (c.ellipse) out.push(
    { id: "w", label: "Breite", kind: "length", ...val(c.ellipse.w, all) }, { id: "h", label: "Höhe", kind: "length", ...val(c.ellipse.h, all) },
    { id: "rot", label: "Drehung", kind: "angle", value: c.ellipse.rot });
  else if (isRect(c)) {
    const b = exactBounds(c);
    out.push({ id: "w", label: "Breite", kind: "length", ...val(b.maxX - b.minX, all) }, { id: "h", label: "Höhe", kind: "length", ...val(b.maxY - b.minY, all) });
  } else if (kind === "line") out.push({ id: "len", label: "Länge", kind: "length", ...val(edgeLength(c, 0), all) }, { id: "ang", label: "Winkel", kind: "angle", drawn: angleOf(c.points[0], c.points[1]) });
  else if (kind === "arc") {
    const g = edgeArc(c, 0)!;
    out.push({ id: "r", label: "Radius", kind: "length", ...val(g.r, all) }, { id: "sweep", label: "Öffnungswinkel", kind: "angle", drawn: Math.abs((g.sweep * 180) / Math.PI) });
  } else if (c.edgeStatus.length <= MAX_EDGES) c.edgeStatus.forEach((s, i) =>
    out.push(isArcEdge(c, i) ? { id: `e${i}`, label: `K${i + 1} Radius`, kind: "length", ...val(edgeArc(c, i)!.r, s === "confirmed") } : { id: `e${i}`, label: `K${i + 1} Länge`, kind: "length", ...val(edgeLength(c, i), s === "confirmed") }));
  if (ref && c.closed) {
    const a = anchor(c), ok = c.positionStatus === "confirmed", mid = !!k || !!c.ellipse;
    out.push({ id: "x", label: mid ? "Mitte von links" : "Abstand von links", kind: "length", signed: true, ...val(a.x - ref.x, ok) },
      { id: "y", label: mid ? "Mitte von unten" : "Abstand von unten", kind: "length", signed: true, ...val(a.y - ref.y, ok) });
  }
  return out;
}

/** Setzt die eingetragenen Werte (verändert `c`). Liefert eine Fehlermeldung oder null. */
export function applyDims(c: Contour, v: PopValues, ref: Point | null): string | null {
  const n = (id: string): number | null => (typeof v[id] === "number" ? (v[id] as number) : null);
  const confirm = () => { c.edgeStatus = c.edgeStatus.map(() => "confirmed"); };
  const k = circleOf(c), kind = contourKind(c);
  if (k) { const d = n("d"); if (d !== null) { setCircle(c, k.c, d / 2); confirm(); } }
  else if (c.ellipse) {
    const w = n("w"), h = n("h"), rot = n("rot");
    if (w !== null || h !== null || rot !== null) setEllipse(c, { ...c.ellipse, w: w ?? c.ellipse.w, h: h ?? c.ellipse.h, rot: rot ?? c.ellipse.rot });
    if (w !== null && h !== null) confirm();
  } else if (isRect(c)) {
    const b = exactBounds(c), w = n("w"), h = n("h");
    c.points = c.points.map((p) => ({ x: w !== null && p.x > b.minX + 1e-9 ? roundTo(b.minX + w) : p.x, y: h !== null && p.y > b.minY + 1e-9 ? roundTo(b.minY + h) : p.y }));
    c.points.forEach((p, i) => { const horiz = Math.abs(p.y - c.points[(i + 1) % 4].y) < 1e-9; if ((horiz ? w : h) !== null) c.edgeStatus[i] = "confirmed"; });
  } else if (kind === "line") {
    const len = n("len"), ang = n("ang"), [a, b] = c.points;
    if (len !== null || ang !== null) {
      const l = len ?? dist(a, b), w = ((ang ?? angleOf(a, b)) * Math.PI) / 180;
      c.points = [a, { x: roundTo(a.x + l * Math.cos(w)), y: roundTo(a.y + l * Math.sin(w)) }];
    }
    if (len !== null) confirm();
  } else if (kind === "arc") {
    const r = n("r"), sw = n("sweep");
    if (sw !== null) {
      if (!(sw > 0 && sw < 360)) return "Der Öffnungswinkel muss zwischen 0° und 360° liegen.";
      // Anfang und Mitte der Richtung bleiben, das Ende wandert
      const g = edgeArc(c, 0)!, rr = r ?? g.r, half = (sw * Math.PI) / 360, ch = 2 * rr * Math.sin(half);
      const [a, b] = c.points, l = dist(a, b);
      c.points = [a, { x: roundTo(a.x + ((b.x - a.x) / l) * ch), y: roundTo(a.y + ((b.y - a.y) / l) * ch) }];
      c.bulges = [Math.tan(half / 2) * Math.sign(g.sweep)];
      if (r !== null) confirm();
    } else if (r !== null) { const e = setEdgeRadius(c, 0, r); if (e) return e; }
  } else {
    // zuerst Längen, dann Radien (Radien brauchen die endgültigen Endpunkte)
    const ids = c.edgeStatus.map((_, i) => i);
    const lines = ids.filter((i) => !isArcEdge(c, i) && n(`e${i}`) !== null);
    for (const i of lines) if (Math.abs(edgeLength(c, i) - n(`e${i}`)!) > 1e-9) { const r = setEdgeLength(c, i, n(`e${i}`)!); if (!r.ok) return `K${i + 1}: ${r.error}`; }
    for (const i of lines) if (Math.abs(edgeLength(c, i) - n(`e${i}`)!) > 1e-4) return `K${i + 1} passt nicht zu den anderen Längen. Bitte die Maße prüfen.`;
    for (const i of lines) c.edgeStatus[i] = "confirmed";
    for (const i of ids.filter((q) => isArcEdge(c, q) && n(`e${q}`) !== null)) { const e = setEdgeRadius(c, i, n(`e${i}`)!); if (e) return `K${i + 1}: ${e}`; }
  }
  if (ref) {
    const x = n("x"), y = n("y"), a = anchor(c);
    if (x !== null || y !== null) transformItem(c, { type: "move", dx: x !== null ? ref.x + x - a.x : 0, dy: y !== null ? ref.y + y - a.y : 0 });
    if (x !== null && y !== null) c.positionStatus = "confirmed"; else delete c.positionStatus;
  }
  return null;
}

/** Alle gezeichneten Werte so übernehmen (Knopf „≈ Werte übernehmen“). */
export function acceptDrawn(c: Contour): void {
  c.edgeStatus = c.edgeStatus.map(() => "confirmed");
  c.positionStatus = "confirmed";
}
