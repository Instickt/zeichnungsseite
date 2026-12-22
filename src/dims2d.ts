/**
 * Maße in der 2D-Zeichnung: beim Aufziehen (Rechteck, Bohrung, Kontur), am angeklickten Element
 * (Breite/Höhe bzw. Ø und Abstände vom Nullpunkt) und Ändern per Doppelklick.
 * Eigene Umsetzung für den 2D-Bereich – unabhängig vom 3D-CAD.
 */
import { circleOf, exactBounds, flatPoints, hasArcs, setCircle, setEllipse } from "./arcs";
import { translateItem } from "./tools";
import type { Editor } from "./editor";
import type { Contour, Hole } from "./model";
import { boxDims, refEdge, type DimField, type DimItem, type Geo, type UV } from "./cad/sketchDims";
import { openDimInput, renderDimItems } from "./dimsSvg";
import { roundTo } from "./geometry";
import { formatLength, fromMm, parseLength, type Unit } from "./units";
import type { Viewport, Point } from "./viewport";

/** Meldungen (z. B. „Fixiert“) – wird von der Seite gesetzt. */
export const dims2dHooks: { toast: (m: string) => void; unit: () => Unit } = { toast: () => {}, unit: () => "mm" };

/** Achsparalleles Rechteck (4 Punkte)? */
export function isRect(c: Contour): boolean {
  if (!c.closed || c.points.length !== 4 || hasArcs(c)) return false;
  const p = c.points;
  for (let i = 0; i < 4; i++) {
    const a = p[i], b = p[(i + 1) % 4];
    if (Math.abs(a.x - b.x) > 1e-9 && Math.abs(a.y - b.y) > 1e-9) return false;
  }
  return true;
}

function geo2d(it: Contour | Hole): Geo {
  if (it.kind === "hole") {
    const r = it.diameter / 2;
    return { kind: "circle", x0: it.center.x - r, x1: it.center.x + r, y0: it.center.y - r, y1: it.center.y + r, cx: it.center.x, cy: it.center.y, d: it.diameter, pts: [], closed: true };
  }
  const { minX: x0, maxX: x1, minY: y0, maxY: y1 } = exactBounds(it);
  const k = circleOf(it);
  if (k) return { kind: "circle", x0, x1, y0, y1, cx: k.c.x, cy: k.c.y, d: 2 * k.r, pts: [], closed: true };
  return { kind: "rect", x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, d: 0, pts: flatPoints(it).map((p) => ({ u: p.x, v: p.y })), closed: it.closed };
}

/** Maße des allein ausgewählten Elements (geschlossene Kontur oder Bohrung) einer Platte. */
export function selectedDims(editor: Editor, gap: number): DimItem[] {
  if (editor.project.part !== "plate" || editor.selected.length !== 1) return [];
  const it = editor.findItem(editor.selection);
  if (!it || !(it.kind === "hole" || (it.kind === "contour" && it.closed))) return [];
  const unit = dims2dHooks.unit();
  const fmt = (mm: number) => formatLength(mm, unit);
  // Text in der eingestellten Einheit; noch nicht bestätigte Größen mit „≈“ wie bei den Kantenmaßen
  const est = (field: DimField): boolean => {
    if (it.kind === "hole") return field === "d" && it.diameterStatus !== "confirmed";
    if (field === "d" || ((field === "w" || field === "h") && hasArcs(it))) return it.edgeStatus.some((s) => s !== "confirmed");
    if (field !== "w" && field !== "h") return false;
    const n = it.points.length;
    return it.points.some((a, i) => {
      const b = it.points[(i + 1) % n];
      const along = field === "w" ? Math.abs(b.x - a.x) > 1e-9 : Math.abs(b.y - a.y) > 1e-9;
      return along && it.edgeStatus[i] !== "confirmed";
    });
  };
  // gedrehte Ellipse: Breite und Höhe des umschließenden Rechtecks wären irreführend (die Achsmaße stehen an der Form)
  const turned = it.kind === "contour" && !!it.ellipse && Math.abs(it.ellipse.rot % 180) > 1e-9;
  return boxDims(it.id, geo2d(it), gap).filter((d) => !(turned && (d.edit?.field === "w" || d.edit?.field === "h"))).map((d) => {
    const f = d.edit?.field;
    const core = (f === "d" ? "Ø " : "") + fmt(d.value);
    return { ...d, text: (f && est(f) ? "≈ " : "") + core };
  });
}

/** Maß übernehmen. Liefert eine Fehlermeldung oder null. */
export function apply2d(editor: Editor, id: string, field: DimField, value: number): string | null {
  const it = editor.findItem(id);
  if (!it || !(it.kind === "hole" || it.kind === "contour")) return "Element nicht gefunden.";
  if (it.locked) return "Fixiert: zuerst „Fixierung lösen“.";
  if (!Number.isFinite(value)) return "Bitte eine Zahl eingeben.";
  const g = geo2d(it);
  const label = { w: "Breite", h: "Höhe", d: "Durchmesser", dx: "Abstand x", dy: "Abstand y", rx: "Abstand zur Kante", ry: "Abstand zur Kante" }[field];
  if (field === "dx" || field === "dy") {
    if (value < 0) return "Abstand bitte ohne Vorzeichen eingeben.";
    const e = refEdge(g, field === "dx" ? "x" : "y");
    const shift = (e < 0 ? -1 : 1) * value - e;
    const dx = field === "dx" ? shift : 0, dy = field === "dy" ? shift : 0;
    editor.commit(`${label} = ${value}`, () => {
      const t = editor.findItem(id);
      if (t?.kind === "hole") t.center = { x: roundTo(t.center.x + dx), y: roundTo(t.center.y + dy) };
      else if (t?.kind === "contour") translateItem(t, dx, dy);
    });
    return null;
  }
  if (!(value > 0)) return "Das Maß muss größer als 0 sein.";
  if (field === "d") {
    editor.commit(`Durchmesser = ${value}`, () => { const t = editor.findItem(id); 
      const k = t?.kind === "contour" ? circleOf(t) : null;
      if (t?.kind === "hole") { t.diameter = roundTo(value); t.diameterStatus = "confirmed"; }
      else if (t?.kind === "contour" && k) { setCircle(t, k.c, value / 2); t.edgeStatus = t.points.map(() => "confirmed"); }
    });
    return null;
  }
  if (it.kind !== "contour") return "Maß gibt es hier nicht.";
  if (it.ellipse) {
    const e = it.ellipse;
    const turned = Math.abs(e.rot % 180) > 1e-9;
    if (turned) return "Die Ellipse ist gedreht. Breite, Höhe und Winkel stehen im Fenster „Maße“.";
    editor.commit(`${label} = ${value}`, () => { const t = editor.findItem(id); if (t?.kind === "contour") setEllipse(t, field === "w" ? { ...e, w: value } : { ...e, h: value }); });
    return null;
  }
  if (hasArcs(it)) return "Diese Form hat Bögen und lässt sich nicht einfach strecken. Radius und Längen stehen im Fenster „Maße“.";
  const axis = field === "w" ? "x" : "y";
  const lo = axis === "x" ? g.x0 : g.y0, hi = axis === "x" ? g.x1 : g.y1;
  if (!(hi - lo > 0)) return "Die Kontur hat in dieser Richtung keine Ausdehnung.";
  const fixed = refEdge(g, axis);
  const k = value / (hi - lo);
  const rect = isRect(it);
  editor.commit(`${label} = ${value}`, () => {
    const t = editor.findItem(id);
    if (t?.kind !== "contour") return;
    const before = t.points.map((p) => ({ ...p }));
    t.points = t.points.map((p) => axis === "x" ? { x: roundTo(fixed + (p.x - fixed) * k), y: p.y } : { x: p.x, y: roundTo(fixed + (p.y - fixed) * k) });
    // geänderte Kanten: beim Rechteck ist der eingegebene Wert die Kantenlänge (bestätigt), sonst geschätzt
    const n = t.points.length;
    for (let i = 0; i < t.edgeStatus.length; i++) {
      const a0 = before[i], b0 = before[(i + 1) % n], a1 = t.points[i], b1 = t.points[(i + 1) % n];
      const l0 = Math.hypot(b0.x - a0.x, b0.y - a0.y), l1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
      if (Math.abs(l0 - l1) > 1e-9) t.edgeStatus[i] = rect ? "confirmed" : "estimated";
    }
  });
  return null;
}

/** Maße in die Zeichenfläche (Bildschirmkoordinaten) zeichnen; Doppelklick ändert. */
export function drawDims2d(g: Element, editor: Editor, vp: Viewport, items: DimItem[], editable: boolean): void {
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  layer.setAttribute("class", "dims2d");
  g.append(layer);
  const map = (q: UV) => vp.toScreen({ x: q.u, y: q.v } as Point);
  // Live-Maße (beim Aufziehen) ebenfalls in der eingestellten Einheit
  const u = dims2dHooks.unit();
  items = items.map((d) => (d.edit ? d : { ...d, text: (d.text.startsWith("Ø") ? "Ø " : "") + formatLength(d.value, u) }));
  renderDimItems(layer, items, map, 1, editable ? (it, anchor) => {
    if (!it.edit) return;
    const ed = it.edit;
    const unit = dims2dHooks.unit();
    openDimInput(anchor, fromMm(it.value, unit), (_v, raw) => {
      const r = parseLength(raw, unit);
      if (!r.ok) { dims2dHooks.toast(r.error); return; }
      const err = apply2d(editor, ed.sid, ed.field, r.mm);
      if (err) dims2dHooks.toast(err);
    });
  } : undefined);
}
