/**
 * Zeichenwerkzeuge. Jedes Werkzeug bekommt Zeiger-Ereignisse in mm-Koordinaten
 * und ändert das Projekt ausschließlich über den Editor (damit Rückgängig funktioniert).
 */
import { circleOf, exactBounds, flatPoints, setCircle, setEllipse } from "./arcs";
import type { DrawingCanvas, ToolHandler } from "./canvas";
import { svgEl } from "./canvas";
import type { Editor, Item } from "./editor";
import type { ToolPop } from "./toolPop";
import { dist, distToPolyline, distToSegment, roundTo, snapToGrid } from "./geometry";
import { DEFAULT_HOLE_TEMPLATE, makeContour, makeHole, makeNotch, makeSlot, newId, type NotchSide, type Contour, type Hole, type HoleDepthType, type HoleTemplate, type Slot, makePlateStep, makeRefLine, type RefLineType, edgeCount, edgeEnds } from "./model";
import { hitSlot, slotOutline } from "./slot";
import { notchRect, partBox, stepRect } from "./notch";
import { drawDims2d } from "./dims2d";
import { liveDims, segmentDims } from "./cad/sketchDims";
import { outerContour } from "./measure";
import type { Point } from "./viewport";

export type ToolId = "line" | "polyline" | "arc" | "circle" | "ellipse" | "trim" | "extend" | "split" | "join" | "offset" | "move" | "copy" | "rotate" | "mirror" | "rowpattern" | "ringpattern" | "select" | "edges" | "polygon" | "sketch" | "contour" | "rect" | "hole" | "slot" | "langloch" | "notch" | "step" | "center" | "symmetry" | "section";

export interface SnapResult {
  point: Point;
  kind: "vertex" | "grid" | "none";
}

/** Gemeinsamer Kontext für alle Werkzeuge. */
export class ToolContext {
  snapEnabled = true;
  /** Bohrungsart für neu gezeichnete Bohrungen (Auswahl in der Seitenleiste) */
  holeTemplate: HoleTemplate = { ...DEFAULT_HOLE_TEMPLATE };
  /** Neue Linien und Formen als Hilfsgeometrie zeichnen (Schalter „Hilfslinie“) */
  construction = false;
  /** Vorschau: Elemente, die noch nicht im Projekt liegen (Verschieben, Drehen, Muster …) */
  ghost: Item[] = [];
  /** kleines Eingabefenster der Werkzeuge; setzt die Seite */
  pop!: ToolPop;
  /** Fenster „Maße“ für ein Element öffnen; setzt die Seite */
  openDims: (id: string) => void = () => {};
  /** Länge in der eingestellten Einheit; setzt die Seite */
  fmt: (mm: number) => string = (mm) => String(mm);
  /** Meldung für den Nutzer; setzt die Seite */
  toast: (text: string, kind?: "info" | "error") => void = () => {};
  /** Art für neu gezeichnete Nuten */
  slotDepthType: HoleDepthType = "through";
  constructor(
    public editor: Editor,
    public canvas: DrawingCanvas,
    public setHint: (text: string) => void,
    public requestRender: () => void,
    /** wird nach dem Anlegen eines Elements aufgerufen (zurück auf „Auswählen“) */
    public afterCreate: () => void = () => {},
  ) {}

  /** Toleranz für Treffer und Fang: 10 Bildschirm-Pixel, umgerechnet in mm. */
  pickRadius(): number {
    return 10 / this.canvas.viewport.scale;
  }

  /**
   * Einrasten: zuerst auf vorhandene Eckpunkte/Bohrungsmitten, sonst aufs Raster.
   * `ignore` = Punkte, die nicht als Fangpunkt gelten (z. B. der gerade gezogene Punkt).
   */
  snap(p: Point, ignore: (pt: Point) => boolean = () => false): SnapResult {
    if (!this.snapEnabled) return { point: p, kind: "none" };
    const r = this.pickRadius();
    let best: Point | null = null;
    let bestD = r;
    for (const s of this.editor.project.shapes) {
      if (s.kind === "notch" || s.kind === "step") continue;
      const pts = s.kind === "contour" ? s.points : s.kind === "slot" ? [s.start, s.end] : [s.center];
      for (const q of pts) {
        if (ignore(q)) continue;
        const d = dist(p, q);
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
    }
    if (best) return { point: { ...best }, kind: "vertex" };
    return { point: snapToGrid(p, this.canvas.currentGridStep()), kind: "grid" };
  }
}

/* ------------------------------------------------------------------ */
/* Auswählen / Verschieben / Eckpunkte ziehen                          */
/* ------------------------------------------------------------------ */
export class SelectTool implements ToolHandler {
  private drag:
    | { type: "move"; ids: string[]; start: Point; last: Point; moved: boolean }
    | { type: "vertex"; id: string; index: number; moved: boolean }
    | { type: "pan"; lastScreen: Point }
    | { type: "box"; from: Point; to: Point; add: boolean }
    | null = null;

  constructor(private ctx: ToolContext) {}

  activate(): void {
    this.ctx.setHint(HINT_SELECT);
  }

  onDown(world: Point, ev: PointerEvent): void {
    const { editor } = this.ctx;
    const r = this.ctx.pickRadius() * (ev.pointerType === "touch" ? 2 : 1);
    const add = ev.ctrlKey || ev.metaKey;
    // 1. Eckpunkt der allein ausgewählten Kontur?
    const sel = editor.findItem(editor.selection);
    if (!add && sel && sel.kind === "contour" && editor.selected.length === 1) {
      const idx = handleIndices(sel).find((i) => dist(sel.points[i], world) <= r) ?? -1;
      if (idx >= 0) {
        if (sel.locked) { this.ctx.setHint(LOCKED_HINT); return; }
        editor.beginLive();
        this.drag = { type: "vertex", id: sel.id, index: idx, moved: false };
        return;
      }
    }
    // 2. Irgendein Element?
    const hit = hitTest(this.ctx, world, r);
    if (hit) {
      // Strg/⌘ + Klick: zur Auswahl hinzufügen bzw. entfernen
      if (add) { editor.toggleSelect(hit); return; }
      if (!editor.isSelected(hit)) editor.select(hit);
      else if (editor.selection !== hit) { editor.selection = hit; editor.notify(); }
      const ids = [...editor.selected];
      if (editor.lockedSelected().length) {
        this.ctx.setHint(LOCKED_HINT);
        return;
      }
      editor.beginLive();
      const start = this.ctx.snap(world).point;
      this.drag = { type: "move", ids, start, last: start, moved: false };
      return;
    }
    // 3. Leere Fläche: mit der Maus Auswahlrahmen aufziehen, mit Finger/Stift Ansicht verschieben
    if (ev.pointerType === "mouse") {
      this.drag = { type: "box", from: world, to: world, add };
      return;
    }
    if (!add) editor.select(null);
    this.drag = { type: "pan", lastScreen: this.ctx.canvas.viewport.toScreen(world) };
  }

  onMove(world: Point): void {
    const d = this.drag;
    if (!d) return;
    const { editor } = this.ctx;
    if (d.type === "pan") {
      const s = this.ctx.canvas.viewport.toScreen(world);
      this.ctx.canvas.viewport.panBy(s.x - d.lastScreen.x, s.y - d.lastScreen.y);
      // nach dem Verschieben liegt derselbe Bildschirmpunkt wieder unter dem Finger
      d.lastScreen = s;
      this.ctx.canvas.glide();
      return;
    }
    if (d.type === "box") {
      d.to = world;
      this.ctx.requestRender();
      return;
    }
    if (d.type === "vertex") {
      const item = editor.findItem(d.id);
      if (!item || item.kind !== "contour") return;
      if (resizeRound(item, d.index, this.ctx.snap(world, (q) => item.points.includes(q)).point)) { d.moved = true; editor.notify(); return; }
      const original = item.points[d.index];
      const p = this.ctx.snap(world, (q) => q === original).point;
      if (p.x === original.x && p.y === original.y) return;
      item.points[d.index] = p;
      // Angrenzende Kanten ändern ihre Länge -> nicht mehr bestätigt
      const n = item.points.length;
      const prev = item.closed ? (d.index - 1 + n) % n : d.index - 1;
      if (prev >= 0) item.edgeStatus[prev] = "estimated";
      if (d.index < item.edgeStatus.length) item.edgeStatus[d.index] = "estimated";
      d.moved = true;
      editor.notify();
      return;
    }
    const p = this.ctx.snap(world).point;
    const dx = roundTo(p.x - d.last.x);
    const dy = roundTo(p.y - d.last.y);
    if (dx === 0 && dy === 0) return;
    for (const id of d.ids) translateItem(editor.findItem(id), dx, dy);
    d.last = p;
    d.moved = true;
    editor.notify();
  }

  onUp(): void {
    const d = this.drag;
    this.drag = null;
    if (!d || d.type === "pan") return;
    if (d.type === "box") {
      const { editor } = this.ctx;
      const vp = this.ctx.canvas.viewport;
      const a = vp.toScreen(d.from), b = vp.toScreen(d.to);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 4) {
        // nur geklickt: Auswahl aufheben (mit Strg bleibt sie)
        if (!d.add) editor.select(null);
        this.ctx.requestRender();
        return;
      }
      const ids = boxSelect(editor, d.from, d.to);
      editor.selectMany(ids, d.add);
      this.ctx.requestRender();
      return;
    }
    const n = d.type === "move" ? d.ids.length : 1;
    this.ctx.editor.endLive(d.type === "vertex" ? "Eckpunkt verschieben" : n > 1 ? `${n} Elemente verschieben` : "Verschieben", d.moved);
  }

  onCancel(): void {
    if (this.drag && (this.drag.type === "move" || this.drag.type === "vertex")) this.ctx.editor.cancelLive();
    this.drag = null;
    this.ctx.requestRender();
  }

  drawOverlay(g: SVGGElement): void {
    const d = this.drag;
    if (!d || d.type !== "box") return;
    const vp = this.ctx.canvas.viewport;
    const a = vp.toScreen(d.from), b = vp.toScreen(d.to);
    // von links nach rechts: nur vollständig umschlossene Elemente; von rechts nach links: auch berührte
    const crossing = d.to.x < d.from.x;
    g.append(svgEl("rect", { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), class: "select-box" + (crossing ? " crossing" : "") }));
  }
}

export const HINT_SELECT = globalThis.document?.documentElement.classList.contains("m")
  ? "Antippen wählt aus, Ziehen verschiebt das Gewählte. Auf freier Fläche ziehen bewegt die Ansicht, mit zwei Fingern zoomst du."
  : "Antippen wählt aus, Strg + Klick wählt mehrere. Rahmen aufziehen: nach rechts = ganz innen, nach links = berührt. Ansicht verschieben: Strg + Ziehen, Umschalt + Ziehen oder mittlere Maustaste.";
export const LOCKED_HINT = "Fixiert: Die Auswahl enthält fixierte Elemente und wird nicht verschoben. Zum Ändern zuerst „Fixierung lösen“.";

/** Punkte, die die Lage eines Elements beschreiben (für Auswahlrahmen und „Inhalt“). */
export function itemPoints(editor: Editor, it: NonNullable<ReturnType<Editor["findItem"]>>): Point[] {
  if (it.kind === "contour") return flatPoints(it, 10);
  if (it.kind === "stroke") return it.points;
  if (it.kind === "refline") return [it.a, it.b];
  if (it.kind === "hole") {
    const r = it.diameter / 2;
    return [{ x: it.center.x - r, y: it.center.y - r }, { x: it.center.x + r, y: it.center.y + r }];
  }
  if (it.kind === "slot") return slotOutline(it, 8);
  const oc = outerContour(editor.project);
  if (!oc) return [];
  const q = it.kind === "step" ? stepRect(partBox(oc), it) : notchRect(partBox(oc), it);
  return [{ x: q.x0, y: q.y0 }, { x: q.x1, y: q.y1 }];
}

/** Auswahlrahmen: nach rechts gezogen = vollständig innen, nach links = berührt (Hüllrechteck). */
export function boxSelect(editor: Editor, from: Point, to: Point): string[] {
  if (editor.project.part !== "plate") return [];
  const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x), y0 = Math.min(from.y, to.y), y1 = Math.max(from.y, to.y);
  const crossing = to.x < from.x;
  const out: string[] = [];
  for (const it of editor.allItems()) {
    const pts = itemPoints(editor, it);
    if (!pts.length) continue;
    const inside = (q: Point) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1;
    if (crossing) {
      const bx0 = Math.min(...pts.map((q) => q.x)), bx1 = Math.max(...pts.map((q) => q.x));
      const by0 = Math.min(...pts.map((q) => q.y)), by1 = Math.max(...pts.map((q) => q.y));
      if (bx0 <= x1 && bx1 >= x0 && by0 <= y1 && by1 >= y0) out.push(it.id);
    } else if (pts.every(inside)) out.push(it.id);
  }
  return out;
}

/** Ganze Kontur: die Kontur und alles, was vollständig in ihr liegt. */
export function contourWithContent(editor: Editor, contourId: string): string[] {
  const c = editor.findItem(contourId);
  if (!c || c.kind !== "contour" || !c.closed) return [];
  const poly = flatPoints(c);
  const inPoly = (q: Point) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  const out = [c.id];
  for (const it of editor.allItems()) {
    if (it.id === c.id) continue;
    if (it.kind === "notch" || it.kind === "step") { if (outerContour(editor.project)?.id === c.id) out.push(it.id); continue; } // hängen an der Außenkontur
    const pts = itemPoints(editor, it);
    if (pts.length && pts.every(inPoly)) out.push(it.id);
  }
  return out;
}

/** Griffe einer Kontur: Kreis und Ellipse zeigen nur die vier Achspunkte. */
export function handleIndices(c: Contour): number[] {
  if (c.ellipse) { const q = c.points.length / 4; return [0, q, 2 * q, 3 * q]; }
  return c.points.map((_, i) => i);
}

/** Kreis/Ellipse am Griff größer oder kleiner ziehen (Mitte bleibt). false = andere Kontur. */
function resizeRound(c: Contour, index: number, p: Point): boolean {
  if (c.ellipse) {
    const e = c.ellipse, w = (e.rot * Math.PI) / 180, dx = p.x - e.center.x, dy = p.y - e.center.y;
    const alongW = index % (c.points.length / 2) === 0;
    const size = roundTo(2 * Math.abs(alongW ? dx * Math.cos(w) + dy * Math.sin(w) : -dx * Math.sin(w) + dy * Math.cos(w)));
    if (size > 0) { setEllipse(c, alongW ? { ...e, w: size } : { ...e, h: size }); c.edgeStatus = c.points.map(() => "estimated"); }
    return true;
  }
  const k = circleOf(c);
  if (!k) return false;
  const r = roundTo(dist(p, k.c));
  if (r > 0) { setCircle(c, k.c, r); c.edgeStatus = c.points.map(() => "estimated"); }
  return true;
}

export function translateItem(item: ReturnType<Editor["findItem"]>, dx: number, dy: number): void {
  if (!item) return;
  const mv = (p: Point) => ({ x: roundTo(p.x + dx), y: roundTo(p.y + dy) });
  if (item.kind === "contour" || item.kind === "stroke") {
    item.points = item.points.map(mv);
    if (item.kind === "contour") { if (item.ellipse) item.ellipse.center = mv(item.ellipse.center); delete item.positionStatus; }
  }
  else if (item.kind === "refline") {
    // Schnittverlauf bleibt waagrecht/senkrecht: nur quer zur Linie verschieben
    const horiz = Math.abs(item.b.y - item.a.y) < 1e-9, vert = Math.abs(item.b.x - item.a.x) < 1e-9;
    const ddx = item.type === "section" && horiz ? 0 : dx, ddy = item.type === "section" && vert ? 0 : dy;
    item.a = { x: roundTo(item.a.x + ddx), y: roundTo(item.a.y + ddy) };
    item.b = { x: roundTo(item.b.x + ddx), y: roundTo(item.b.y + ddy) };
  }
  else if (item.kind === "hole") {
    item.center = mv(item.center);
    item.positionStatus = "estimated";
  } else if (item.kind === "notch") {
    item.offset = roundTo(item.offset + (item.side === "bottom" || item.side === "top" ? dx : dy));
    item.positionStatus = "estimated";
  } else if (item.kind === "slot") {
    item.start = mv(item.start);
    item.end = mv(item.end);
    item.positionStatus = "estimated";
  }
}

/** Liefert die id des obersten Elements in der Nähe von `p` (Formen vor Skizze). */
export function hitTest(ctx: ToolContext, p: Point, r: number): string | null {
  const { shapes, sketch } = ctx.editor.project;
  // Welle/Scheibe: ausgeblendete Platten-Elemente und Skizze nicht anwählbar
  if (ctx.editor.project.part !== "plate") return null;
  const lines = ctx.editor.project.lines ?? [];
  for (let i = lines.length - 1; i >= 0; i--) if (distToPolyline(p, [lines[i].a, lines[i].b], false) <= r) return lines[i].id;
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (s.kind === "hole") {
      const d = dist(p, s.center);
      if (Math.abs(d - s.diameter / 2) <= r || d <= r) return s.id;
    } else if (s.kind === "slot") {
      if (hitSlot(s, p, r)) return s.id;
    } else if (s.kind === "notch" || s.kind === "step") {
      const oc = outerContour(ctx.editor.project);
      if (!oc) continue;
      const q = s.kind === "step" ? stepRect(partBox(oc), s) : notchRect(partBox(oc), s);
      if (p.x >= q.x0 - r && p.x <= q.x1 + r && p.y >= q.y0 - r && p.y <= q.y1 + r) return s.id;
    } else if (distToPolyline(p, flatPoints(s), s.closed) <= r) return s.id;
  }
  for (let i = sketch.length - 1; i >= 0; i--) {
    if (distToPolyline(p, sketch[i].points, false) <= r) return sketch[i].id;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Freihand-Skizze                                                     */
/* ------------------------------------------------------------------ */
export class SketchTool implements ToolHandler {
  private points: Point[] | null = null;
  constructor(private ctx: ToolContext) {}

  activate(): void {
    this.ctx.setHint("Frei skizzieren wie mit einem Stift. Die Skizze bleibt unverändert als eigene Ebene erhalten.");
  }
  onDown(world: Point): void {
    this.points = [world];
  }
  onMove(world: Point): void {
    if (!this.points) return;
    const last = this.points[this.points.length - 1];
    if (dist(last, world) * this.ctx.canvas.viewport.scale < 2) return; // weniger als 2 px: ignorieren
    this.points.push(world);
    this.ctx.requestRender();
  }
  onUp(world: Point): void {
    if (!this.points) return;
    this.onMove(world);
    const pts = this.points;
    this.points = null;
    if (pts.length < 2) {
      this.ctx.requestRender();
      return;
    }
    this.ctx.editor.commit("Skizzieren", (p) => {
      p.sketch.push({ id: newId("s"), kind: "stroke", recognized: false, points: pts.map((q) => ({ x: roundTo(q.x, 3), y: roundTo(q.y, 3) })) });
    });
  }
  onCancel(): void {
    this.points = null;
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    if (!this.points || this.points.length < 2) return;
    const vp = this.ctx.canvas.viewport;
    g.append(svgEl("polyline", { points: this.points.map((p) => { const s = vp.toScreen(p); return `${s.x},${s.y}`; }).join(" "), class: "sketch-stroke" }));
  }
}

/* ------------------------------------------------------------------ */
/* Kontur (Polygonzug)                                                 */
/* ------------------------------------------------------------------ */
export class ContourTool implements ToolHandler {
  points: Point[] = [];
  /** Kanten (Index = Startpunkt), deren Länge eingetippt wurde: gelten als bestätigt. */
  private typed = new Set<number>();
  private hover: SnapResult | null = null;
  constructor(private ctx: ToolContext) {}

  activate(): void {
    this.points = [];
    this.typed.clear();
    this.ctx.setHint("Eckpunkte nacheinander antippen. Zum Schließen den ersten Punkt erneut antippen oder „Kontur schließen“ wählen. Esc bricht ab, Rücktaste entfernt den letzten Punkt.");
  }
  onDown(): void {}
  onMove(world: Point): void {
    this.hover = this.ctx.snap(world);
    this.ctx.requestRender();
  }
  onUp(world: Point): void {
    const s = this.ctx.snap(world);
    const p = s.point;
    if (this.points.length >= 3 && dist(p, this.points[0]) <= this.ctx.pickRadius()) {
      this.finish();
      return;
    }
    const last = this.points[this.points.length - 1];
    if (last && dist(last, p) < 1e-9) return; // doppelter Punkt
    this.points.push(p);
    this.ctx.setHint(this.points.length < 3
      ? `Punkt ${this.points.length} gesetzt. Weitere Eckpunkte antippen.`
      : `${this.points.length} Punkte. Ersten Punkt antippen oder „Kontur schließen“, um fertigzustellen.`);
    this.ctx.requestRender();
  }
  /** Winkel (Grad, 0° = nach rechts, gegen den Uhrzeigersinn) der Strecke a→b. */
  static angleOf(a: Point, b: Point): number {
    const d = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return Math.round(((d % 360) + 360) % 360 * 100) / 100;
  }
  /** Nächsten Eckpunkt über Länge (mm) und Winkel (Grad) vom letzten Punkt aus setzen. */
  addByLengthAngle(lengthMm: number, angleDeg: number): boolean {
    const last = this.points[this.points.length - 1];
    if (!last) { this.ctx.setHint("Zuerst den Startpunkt antippen, dann Länge und Winkel eintragen."); return false; }
    if (!(lengthMm > 0) || !Number.isFinite(angleDeg)) return false;
    const a = (angleDeg * Math.PI) / 180;
    const r = (v: number) => Math.round(v * 1e6) / 1e6;
    const p = { x: r(last.x + lengthMm * Math.cos(a)), y: r(last.y + lengthMm * Math.sin(a)) };
    this.typed.add(this.points.length - 1);
    if (this.points.length >= 3 && dist(p, this.points[0]) < 1e-6) return this.finish();
    this.points.push(p);
    this.ctx.setHint(`${this.points.length} Punkte. Weiter mit Länge und Winkel oder Punkte antippen.`);
    this.ctx.requestRender();
    return true;
  }
  /** Schließt die Kontur und speichert sie. */
  finish(): boolean {
    if (this.points.length < 3) {
      this.ctx.setHint("Für eine geschlossene Kontur werden mindestens 3 Eckpunkte gebraucht.");
      return false;
    }
    const pts = this.points;
    this.points = [];
    const c = makeContour(pts, true);
    for (const i of this.typed) if (i < c.edgeStatus.length) c.edgeStatus[i] = "confirmed";
    if (this.ctx.construction) c.construction = true;
    this.typed.clear();
    this.ctx.editor.commit("Kontur zeichnen", (p) => p.shapes.push(c));
    this.ctx.editor.select(c.id); this.ctx.afterCreate();
    this.activate();
    return true;
  }
  removeLast(): void {
    this.points.pop();
    this.typed.delete(this.points.length - 1);
    this.ctx.requestRender();
  }
  onCancel(): void {
    this.points = [];
    this.typed.clear();
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    const vp = this.ctx.canvas.viewport;
    const pts = [...this.points];
    if (this.hover) pts.push(this.hover.point);
    if (pts.length >= 2) {
      g.append(svgEl("polyline", { points: pts.map((p) => { const s = vp.toScreen(p); return `${s.x},${s.y}`; }).join(" "), class: "preview-line" }));
    }
    for (const [i, p] of this.points.entries()) {
      const s = vp.toScreen(p);
      g.append(svgEl("circle", { cx: s.x, cy: s.y, r: i === 0 ? 7 : 4, class: i === 0 ? "handle handle-first" : "handle" }));
    }
    // Länge jeder Linie beim Zeichnen
    if (pts.length >= 2) drawDims2d(g, this.ctx.editor, vp, segmentDims(pts.map((q) => ({ u: q.x, v: q.y })), false), false);
    // Winkel der gerade gezogenen Linie
    const last = this.points[this.points.length - 1];
    if (last && this.hover && dist(last, this.hover.point) > 1e-9) {
      const s = vp.toScreen(this.hover.point);
      const t = svgEl("text", { x: s.x + 14, y: s.y + 22, class: "angle-label" });
      t.textContent = `∠ ${ContourTool.angleOf(last, this.hover.point).toLocaleString("de-DE")}°`;
      g.append(t);
    }
    drawSnapMarker(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Rechteck                                                            */
/* ------------------------------------------------------------------ */
export class RectTool implements ToolHandler {
  private start: Point | null = null;
  private current: Point | null = null;
  private hover: SnapResult | null = null;
  constructor(private ctx: ToolContext) {}

  activate(): void {
    this.ctx.setHint("Von einer Ecke zur gegenüberliegenden Ecke ziehen.");
  }
  onDown(world: Point): void {
    this.start = this.ctx.snap(world).point;
    this.current = this.start;
  }
  onMove(world: Point): void {
    this.hover = this.ctx.snap(world);
    if (this.start) this.current = this.hover.point;
    this.ctx.requestRender();
  }
  onUp(world: Point): void {
    if (!this.start) return;
    const a = this.start;
    const b = this.ctx.snap(world).point;
    this.start = this.current = null;
    if (Math.abs(a.x - b.x) < 1e-9 || Math.abs(a.y - b.y) < 1e-9) {
      this.ctx.setHint("Das Rechteck hat keine Fläche. Bitte von Ecke zu Ecke ziehen.");
      this.ctx.requestRender();
      return;
    }
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    const c: Contour = makeContour([{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }], true);
    if (this.ctx.construction) c.construction = true;
    this.ctx.editor.commit("Rechteck zeichnen", (p) => p.shapes.push(c));
    this.ctx.editor.select(c.id); this.ctx.afterCreate();
  }
  onCancel(): void {
    this.start = this.current = null;
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    if (this.start && this.current) {
      const vp = this.ctx.canvas.viewport;
      const a = vp.toScreen(this.start), b = vp.toScreen(this.current);
      g.append(svgEl("rect", { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), class: "preview-line" }));
      // Breite und Höhe beim Aufziehen
      const s0 = this.start, s1 = this.current;
      drawDims2d(g, this.ctx.editor, vp, liveDims({ kind: "rect", x: (s0.x + s1.x) / 2, y: (s0.y + s1.y) / 2, w: roundTo(Math.abs(s1.x - s0.x)), h: roundTo(Math.abs(s1.y - s0.y)), d: 0 }, 22 / vp.scale), false);
    }
    drawSnapMarker(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Bohrung (Kreis)                                                     */
/* ------------------------------------------------------------------ */
export class HoleTool implements ToolHandler {
  private center: Point | null = null;
  private radius = 0;
  private hover: SnapResult | null = null;
  constructor(private ctx: ToolContext) {}

  activate(): void {
    this.ctx.setHint("Zuerst rechts die Bohrungsart wählen. Dann auf den Mittelpunkt tippen und nach außen ziehen, bis der Kreis etwa passt. Die genauen Maße trägst du danach rechts ein.");
  }
  onDown(world: Point): void {
    this.center = this.ctx.snap(world).point;
    this.radius = 0;
  }
  onMove(world: Point): void {
    this.hover = this.ctx.snap(world);
    if (this.center) {
      // Radius auf halben Rasterschritt runden, damit der Durchmesser „glatt“ wird
      const step = this.ctx.snapEnabled ? this.ctx.canvas.currentGridStep() / 2 : 0;
      const r = dist(this.center, world);
      this.radius = step > 0 ? Math.max(step, Math.round(r / step) * step) : r;
    }
    this.ctx.requestRender();
  }
  onUp(world: Point): void {
    if (!this.center) return;
    this.onMove(world);
    const c = this.center;
    const d = roundTo(this.radius * 2);
    this.center = null;
    if (dist(c, world) * this.ctx.canvas.viewport.scale < 4) {
      this.ctx.setHint("Bitte vom Mittelpunkt aus nach außen ziehen, um die Größe festzulegen.");
      this.ctx.requestRender();
      return;
    }
    const h: Hole = makeHole(c, d, "user", this.ctx.holeTemplate);
    this.ctx.editor.commit("Bohrung zeichnen", (p) => p.shapes.push(h));
    this.ctx.editor.select(h.id); this.ctx.afterCreate();
  }
  onCancel(): void {
    this.center = null;
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    const vp = this.ctx.canvas.viewport;
    if (this.center && this.radius > 0) {
      const s = vp.toScreen(this.center);
      g.append(svgEl("circle", { cx: s.x, cy: s.y, r: this.radius * vp.scale, class: "preview-line" }));
      drawDims2d(g, this.ctx.editor, vp, liveDims({ kind: "circle", x: this.center.x, y: this.center.y, w: 0, h: 0, d: roundTo(this.radius * 2) }, 22 / vp.scale), false);
    }
    drawSnapMarker(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Nut mit runden Enden                                                */
/* ------------------------------------------------------------------ */
export class SlotTool implements ToolHandler {
  private start: Point | null = null;
  private current: Point | null = null;
  private hover: SnapResult | null = null;
  /** fixed = "through": Werkzeug „Langloch“ (immer durchgehend) */
  constructor(private ctx: ToolContext, private fixed: HoleDepthType | null = null) {}
  private get name(): string { return this.fixed === "through" ? "Langloch" : "Nut"; }

  activate(): void {
    this.ctx.setHint(this.fixed === "through"
      ? "Langloch: vom Mittelpunkt der einen Endrundung zum Mittelpunkt der anderen ziehen. Breite, Länge und Lage trägst du danach rechts ein."
      : "Zuerst rechts wählen, ob die Nut durchgeht. Dann vom Mittelpunkt der einen Endrundung zum Mittelpunkt der anderen ziehen. Breite, Länge und Lage trägst du danach rechts ein.");
  }
  onDown(world: Point): void {
    this.start = this.ctx.snap(world).point;
    this.current = this.start;
  }
  onMove(world: Point): void {
    this.hover = this.ctx.snap(world);
    if (this.start) {
      let p = this.hover.point;
      // waagrecht oder senkrecht einrasten, wenn fast gerade gezogen
      const dx = world.x - this.start.x, dy = world.y - this.start.y; // ungerundete Zeigerlage
      if (Math.abs(dy) < Math.abs(dx) * 0.15) p = { x: p.x, y: this.start.y };
      else if (Math.abs(dx) < Math.abs(dy) * 0.15) p = { x: this.start.x, y: p.y };
      this.current = p;
    }
    this.ctx.requestRender();
  }
  /** Vorläufige Breite (geschätzt, muss bestätigt werden): ein Viertel des Mittenabstands, auf das Raster gerundet. */
  private estimateWidth(len: number): number {
    const step = this.ctx.canvas.currentGridStep();
    return roundTo(Math.max(step, Math.round(len / 4 / step) * step));
  }
  onUp(world: Point): void {
    if (!this.start) return;
    this.onMove(world);
    const a = this.start, b = this.current ?? a;
    this.start = this.current = null;
    if (dist(a, b) * this.ctx.canvas.viewport.scale < 6) {
      this.ctx.setHint(`Bitte von einem Ende ${this.fixed === "through" ? "des Langlochs" : "der Nut"} zum anderen ziehen.`);
      this.ctx.requestRender();
      return;
    }
    const s: Slot = makeSlot(a, b, this.estimateWidth(dist(a, b)), this.fixed ?? this.ctx.slotDepthType);
    this.ctx.editor.commit(`${this.name} zeichnen`, (p) => p.shapes.push(s));
    this.ctx.editor.select(s.id); this.ctx.afterCreate();
  }
  onCancel(): void {
    this.start = this.current = null;
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    const vp = this.ctx.canvas.viewport;
    if (this.start && this.current && dist(this.start, this.current) > 0) {
      const tmp = makeSlot(this.start, this.current, this.estimateWidth(dist(this.start, this.current)));
      g.append(svgEl("polygon", { points: slotOutline(tmp).map((q) => { const s = vp.toScreen(q); return `${s.x},${s.y}`; }).join(" "), class: "preview-line" }));
    }
    drawSnapMarker(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Offene Nut vom Rand                                                 */
/* ------------------------------------------------------------------ */
export class NotchTool implements ToolHandler {
  private start: Point | null = null;
  private current: Point | null = null;
  private hover: SnapResult | null = null;
  /** step = Werkzeug „Absatz“: Stufe über die ganze Kante */
  constructor(private ctx: ToolContext, private step = false) {}

  activate(): void {
    this.ctx.setHint(this.step
      ? "Absatz: vom Rand aus ins Teil ziehen, so breit wie der Absatz werden soll. Er geht über die ganze Kante. Breite und Tiefe trägst du danach rechts ein."
      : "Zuerst rechts wählen, ob die Nut durchgeht. Dann ein Rechteck vom Rand ins Teil ziehen. Breite, Länge und Lage trägst du danach rechts ein.");
  }
  onDown(world: Point): void {
    this.start = this.ctx.snap(world).point;
    this.current = this.start;
  }
  onMove(world: Point): void {
    this.hover = this.ctx.snap(world);
    if (this.start) this.current = this.hover.point;
    this.ctx.requestRender();
  }
  onUp(world: Point): void {
    if (!this.start) return;
    this.onMove(world);
    const a = this.start, b = this.current ?? a;
    this.start = this.current = null;
    const oc = outerContour(this.ctx.editor.project);
    if (!oc) {
      this.ctx.setHint(this.step ? "Zeichne zuerst die Außenkontur. Ein Absatz beginnt immer an deren Rand." : "Zeichne zuerst die Außenkontur. Eine offene Nut beginnt immer an deren Rand.");
      this.ctx.requestRender();
      return;
    }
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    if (this.step ? Math.max(x1 - x0, y1 - y0) * this.ctx.canvas.viewport.scale < 6 : (x1 - x0) * this.ctx.canvas.viewport.scale < 6 || (y1 - y0) * this.ctx.canvas.viewport.scale < 6) {
      this.ctx.setHint("Bitte ein Rechteck vom Rand ins Teil ziehen.");
      this.ctx.requestRender();
      return;
    }
    const box = partBox(oc);
    // Seite: die Kante des umschreibenden Rechtecks, die der Nut am nächsten liegt
    const cands: [NotchSide, number][] = [["bottom", Math.abs(y0 - box.y0)], ["top", Math.abs(y1 - box.y1)], ["left", Math.abs(x0 - box.x0)], ["right", Math.abs(x1 - box.x1)]];
    const side = cands.sort((p, q) => p[1] - q[1])[0][0];
    const horiz = side === "bottom" || side === "top";
    const width = roundTo(horiz ? x1 - x0 : y1 - y0);
    const length = roundTo(side === "bottom" ? y1 - box.y0 : side === "top" ? box.y1 - y0 : side === "left" ? x1 - box.x0 : box.x1 - x0);
    const offset = roundTo(horiz ? x0 - box.x0 : y0 - box.y0);
    if (!(length > 0)) {
      this.ctx.setHint("Die Nut muss ins Teil hineinreichen.");
      this.ctx.requestRender();
      return;
    }
    if (this.step) {
      // Seite: der Rand, an dem das Ziehen begann
      const sides: [NotchSide, number][] = [["bottom", Math.abs(a.y - box.y0)], ["top", Math.abs(a.y - box.y1)], ["left", Math.abs(a.x - box.x0)], ["right", Math.abs(a.x - box.x1)]];
      const sd = sides.sort((p, q) => p[1] - q[1])[0][0];
      const w = roundTo(sd === "bottom" ? b.y - box.y0 : sd === "top" ? box.y1 - b.y : sd === "left" ? b.x - box.x0 : box.x1 - b.x);
      if (!(w > 0)) {
        this.ctx.setHint("Der Absatz muss vom Rand ins Teil hineinreichen.");
        this.ctx.requestRender();
        return;
      }
      const st = makePlateStep(sd, w);
      this.ctx.editor.commit("Absatz zeichnen", (p) => p.shapes.push(st));
      this.ctx.editor.select(st.id); this.ctx.afterCreate();
      return;
    }
    const n = makeNotch(side, offset, width, length, this.ctx.slotDepthType);
    this.ctx.editor.commit("Offene Nut zeichnen", (p) => p.shapes.push(n));
    this.ctx.editor.select(n.id); this.ctx.afterCreate();
  }
  onCancel(): void {
    this.start = this.current = null;
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    if (this.start && this.current) {
      const vp = this.ctx.canvas.viewport;
      const a = vp.toScreen(this.start), b = vp.toScreen(this.current);
      g.append(svgEl("rect", { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), class: "preview-line" }));
    }
    drawSnapMarker(g, this.ctx, this.hover);
  }
}

export function drawSnapMarker(g: SVGGElement, ctx: ToolContext, s: SnapResult | null): void {
  if (!s || s.kind === "none") return;
  const p = ctx.canvas.viewport.toScreen(s.point);
  if (s.kind === "vertex") g.append(svgEl("rect", { x: p.x - 6, y: p.y - 6, width: 12, height: 12, class: "snap-vertex" }));
  else g.append(svgEl("path", { d: `M${p.x - 5} ${p.y}H${p.x + 5}M${p.x} ${p.y - 5}V${p.y + 5}`, class: "snap-grid" }));
}

export interface AnyTool extends ToolHandler { activate(): void; drawOverlay(g: SVGGElement): void }

/* ------------------------------------------------------------------ */
/* Mittellinie, Symmetrielinie, Schnittverlauf                          */
/* ------------------------------------------------------------------ */
export class RefLineTool implements ToolHandler {
  private start: Point | null = null;
  private current: Point | null = null;
  constructor(private ctx: ToolContext, private type: RefLineType) {}

  activate(): void {
    this.ctx.setHint(this.type === "section"
      ? "Schnitt: quer über das Teil ziehen (waagrecht oder senkrecht). Der Verlauf wird über das ganze Teil verlängert; die Schnittansicht erscheint auf der Zeichnung."
      : `${this.type === "center" ? "Mittellinie" : "Symmetrielinie"}: von Anfang bis Ende ziehen. Rastet an Eckpunkten, Kantenmitten und Bohrungsmitten ein.`);
  }
  /** Fang zusätzlich an Kantenmitten und Bohrungsmitten (für Symmetrie- und Mittellinien). */
  private snap(world: Point): Point {
    if (this.ctx.snapEnabled) {
      const r = this.ctx.pickRadius();
      for (const sh of this.ctx.editor.project.shapes) {
        if (sh.kind === "contour" && sh.closed) for (let i = 0; i < edgeCount(sh); i++) {
          const [a, b] = edgeEnds(sh, i);
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          if (dist(m, world) <= r) return m;
        }
        if (sh.kind === "hole" && dist(sh.center, world) <= r) return { ...sh.center };
      }
    }
    return this.ctx.snap(world).point;
  }
  private target(world: Point): Point {
    const p = this.snap(world);
    if (!this.start || this.type !== "section") return p;
    // Schnitt: auf waagrecht/senkrecht zwingen
    return Math.abs(p.x - this.start.x) >= Math.abs(p.y - this.start.y) ? { x: p.x, y: this.start.y } : { x: this.start.x, y: p.y };
  }
  onDown(world: Point): void {
    this.start = this.snap(world);
    this.current = this.start;
  }
  onMove(world: Point): void {
    if (!this.start) return;
    this.current = this.target(world);
    this.ctx.requestRender();
  }
  onUp(world: Point): void {
    if (!this.start) return;
    let a = this.start, b = this.target(world);
    this.start = this.current = null;
    if (dist(a, b) * this.ctx.canvas.viewport.scale < 8) { this.ctx.requestRender(); return; }
    if (this.type === "section") {
      const oc = outerContour(this.ctx.editor.project);
      if (oc) {
        const eb = exactBounds(oc), xs = [eb.minX, eb.maxX], ys = [eb.minY, eb.maxY];
        const m = 5;
        if (Math.abs(a.y - b.y) < 1e-9) { a = { x: Math.min(...xs) - m, y: a.y }; b = { x: Math.max(...xs) + m, y: a.y }; }
        else { a = { x: a.x, y: Math.min(...ys) - m }; b = { x: a.x, y: Math.max(...ys) + m }; }
      }
      const vertical = Math.abs(a.x - b.x) < 1e-9;
      const other = this.ctx.editor.project.lines.find((l) => l.type === "section" && (Math.abs(l.a.x - l.b.x) < 1e-9) === vertical);
      if (other) {
        // je Richtung ein Schnitt: der neue ersetzt den alten
        this.ctx.editor.commit("Schnittverlauf ändern", (p) => { const l = p.lines.find((x) => x.id === other.id)!; l.a = { x: roundTo(a.x), y: roundTo(a.y) }; l.b = { x: roundTo(b.x), y: roundTo(b.y) }; });
        this.ctx.editor.select(other.id);
        this.ctx.afterCreate();
        return;
      }
    }
    const line = makeRefLine(this.type, { x: roundTo(a.x), y: roundTo(a.y) }, { x: roundTo(b.x), y: roundTo(b.y) });
    this.ctx.editor.commit(this.type === "section" ? "Schnittverlauf" : this.type === "center" ? "Mittellinie" : "Symmetrielinie", (p) => { p.lines.push(line); });
    this.ctx.editor.select(line.id);
    this.ctx.afterCreate();
  }
  onCancel(): void {
    this.start = this.current = null;
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    if (!this.start || !this.current) return;
    const vp = this.ctx.canvas.viewport;
    const a = vp.toScreen(this.start), b = vp.toScreen(this.current);
    g.append(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "preview-line" }));
  }
}

/* ------------------------------------------------------------------ */
/* Kanten wählen: zwei Linien einer Kontur → Radius oder Fase an ihrer Ecke */
/* ------------------------------------------------------------------ */
export class EdgeCornerTool implements ToolHandler {
  /** gewählte Kanten (Kontur-ID, Kantenindex), höchstens zwei */
  picked: { sid: string; edge: number }[] = [];
  constructor(private ctx: ToolContext, private onChange: () => void = () => {}) {}
  activate(): void {
    this.picked = [];
    this.ctx.setHint("Zwei Linien anklicken, die sich in einer Ecke treffen (z. B. links und unten beim Rechteck). Dann oben „Radius“ oder „Fase“ wählen.");
    this.onChange();
  }
  onDown(): void {}
  onMove(): void {}
  onUp(world: Point): void {
    const r = this.ctx.pickRadius();
    let best: { sid: string; edge: number; d: number } | null = null;
    for (const s of this.ctx.editor.project.shapes) {
      if (s.kind !== "contour" || !s.closed) continue;
      for (let i = 0; i < edgeCount(s); i++) {
        const [a, b] = edgeEnds(s, i);
        const d = distToSegment(world, a, b);
        if (d <= r && (!best || d < best.d)) best = { sid: s.id, edge: i, d };
      }
    }
    if (!best) { this.picked = []; this.onChange(); this.ctx.requestRender(); return; }
    const k = this.picked.findIndex((x) => x.sid === best!.sid && x.edge === best!.edge);
    if (k >= 0) this.picked.splice(k, 1);
    else {
      if (this.picked.length && this.picked[0].sid !== best.sid) this.picked = [];
      this.picked.push({ sid: best.sid, edge: best.edge });
      if (this.picked.length > 2) this.picked.shift();
    }
    const c = this.corner();
    this.ctx.setHint(this.picked.length < 2
      ? "Zweite Linie anklicken, die an dieselbe Ecke grenzt."
      : c ? `Ecke E${c.index + 1} gewählt. Oben „Radius“ oder „Fase“ wählen und das Maß eintragen.` : "Die beiden Linien treffen sich nicht in einer Ecke. Bitte zwei benachbarte Linien wählen.");
    this.onChange();
    this.ctx.requestRender();
  }
  /** Gemeinsame Ecke der zwei gewählten Kanten (Index des Eckpunkts) oder null. */
  corner(): { sid: string; index: number } | null {
    if (this.picked.length !== 2) return null;
    const [a, b] = this.picked;
    const c = this.ctx.editor.project.shapes.find((s) => s.id === a.sid);
    if (!c || c.kind !== "contour") return null;
    const n = c.points.length;
    if ((a.edge + 1) % n === b.edge) return { sid: a.sid, index: b.edge };
    if ((b.edge + 1) % n === a.edge) return { sid: a.sid, index: a.edge };
    return null;
  }
  /** Radius oder Fase an der gewählten Ecke setzen (Maß vom Nutzer, gilt als eingegeben). */
  apply(type: "radius" | "chamfer", size: number): boolean {
    const c = this.corner();
    if (!c || !(size > 0)) return false;
    this.ctx.editor.commit(`Ecke E${c.index + 1}: ${type === "radius" ? "Radius" : "Fase"}`, (p) => {
      const cc = p.shapes.find((s) => s.id === c.sid) as Contour;
      const arr = cc.points.map((_, k) => cc.corners?.[k] ?? null);
      arr[c.index] = { type, size };
      cc.corners = arr;
    });
    this.picked = [];
    this.onChange();
    this.ctx.setHint(`${type === "radius" ? "Radius" : "Fase"} gesetzt. Für die nächste Ecke wieder zwei Linien anklicken.`);
    this.ctx.requestRender();
    return true;
  }
  onCancel(): void { this.picked = []; this.onChange(); this.ctx.requestRender(); }
  drawOverlay(g: SVGGElement): void {
    const vp = this.ctx.canvas.viewport;
    for (const pk of this.picked) {
      const c = this.ctx.editor.project.shapes.find((s) => s.id === pk.sid);
      if (!c || c.kind !== "contour") continue;
      const [a, b] = edgeEnds(c, pk.edge);
      const A = vp.toScreen(a), B = vp.toScreen(b);
      g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "edge-picked" }));
    }
    const k = this.corner();
    if (k) {
      const c = this.ctx.editor.project.shapes.find((s) => s.id === k.sid) as Contour;
      const P = vp.toScreen(c.points[k.index]);
      g.append(svgEl("circle", { cx: P.x, cy: P.y, r: 9, class: "edge-corner" }));
    }
  }
}

/* ------------------------------------------------------------------ */
/* Vieleck: Eckenzahl wählen, Mitte anklicken, aufziehen, Klick bestätigt */
/* ------------------------------------------------------------------ */
export { regularPolygon, polygonSizes, radiusFromFlats } from "./polygon";
import { regularPolygon, polygonSizes } from "./polygon";

export class PolygonTool implements ToolHandler {
  n = 6;
  center: Point | null = null;
  private cur: Point | null = null;
  constructor(private ctx: ToolContext, private fmt: (mm: number) => string = (mm) => `${roundTo(mm)} mm`) {}
  activate(): void {
    this.center = null; this.cur = null;
    this.ctx.setHint(`Vieleck mit ${this.n} Ecken: Mitte anklicken, dann aufziehen. Seitenlänge und Schlüsselweite stehen am Vieleck. Ein Klick bestätigt.`);
  }
  onDown(): void {}
  onMove(world: Point): void { this.cur = this.ctx.snap(world).point; this.ctx.requestRender(); }
  onUp(world: Point): void {
    const p = this.ctx.snap(world).point;
    if (!this.center) {
      this.center = p;
      this.ctx.setHint("Jetzt aufziehen und mit einem Klick bestätigen – oder rechts die Schlüsselweite eintragen.");
      this.ctx.requestRender();
      return;
    }
    const R = dist(this.center, p);
    if (R < 1e-6) return;
    this.create(R);
  }
  /** Mit Umkreisradius R anlegen (aus Aufziehen oder eingetippter Schlüsselweite). */
  create(R: number, typed = false): boolean {
    if (!this.center || !(R > 0)) return false;
    const pts = regularPolygon(this.center, this.n, R);
    const c = makeContour(pts, true);
    // eingetippte Schlüsselweite = exakter Wert; aufgezogen = gezeichneter Wert (≈)
    if (typed) c.edgeStatus = c.edgeStatus.map(() => "confirmed");
    if (this.ctx.construction) c.construction = true;
    this.ctx.editor.commit(`Vieleck (${this.n} Ecken) zeichnen`, (p) => p.shapes.push(c));
    this.center = null; this.cur = null;
    this.ctx.editor.select(c.id); this.ctx.afterCreate();
    return true;
  }
  onCancel(): void { this.center = null; this.cur = null; this.ctx.requestRender(); }
  drawOverlay(g: SVGGElement): void {
    const vp = this.ctx.canvas.viewport;
    if (this.center) {
      const C = vp.toScreen(this.center);
      g.append(svgEl("circle", { cx: C.x, cy: C.y, r: 4, class: "handle" }));
    }
    if (!this.center || !this.cur) return;
    const R = dist(this.center, this.cur);
    if (R < 1e-6) return;
    const pts = regularPolygon(this.center, this.n, R).map((q) => vp.toScreen(q));
    g.append(svgEl("polygon", { points: pts.map((q) => `${q.x},${q.y}`).join(" "), class: "preview-line" }));
    const { side, flats } = polygonSizes(this.n, R);
    const C = vp.toScreen(this.center);
    const t1 = svgEl("text", { x: C.x, y: C.y - 6, class: "angle-label", "text-anchor": "middle" });
    t1.textContent = `Seite ${this.fmt(side)}`;
    const t2 = svgEl("text", { x: C.x, y: C.y + 14, class: "angle-label", "text-anchor": "middle" });
    t2.textContent = `${this.n % 2 === 0 ? "SW" : "Inkreis Ø"} ${this.fmt(flats)}`;
    g.append(t1, t2);
  }
}
