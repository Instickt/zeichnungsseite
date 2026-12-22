/**
 * Weitere Zeichenwerkzeuge der 2D-Zeichnung: Linie, Polylinie, Bogen, Kreis und Ellipse,
 * dazu der feine Fang (Endpunkt, Mitte, Schnittpunkt …), den auch die Bearbeiten-Werkzeuge nutzen.
 */
import { arcOf, bulgeThrough, circleOf, edgeArc, edgeDir, makeCircle, makeEllipse, tangentBulge } from "./arcs";
import { svgEl } from "./canvas";
import { itemSegs, segHits, segPoly, type Seg } from "./edit2d";
import type { Item } from "./editor";
import { dist, distToPolyline, roundTo, snapToGrid } from "./geometry";
import { outline } from "./corners";
import { makeContour, type Contour } from "./model";
import { slotOutline } from "./slot";
import { holdAutoPops } from "./toolPop";
import { handleIndices, type AnyTool, type ToolContext } from "./tools";
import type { Point } from "./viewport";

/* ------------------------------------------------------------------ */
/* Feiner Fang                                                         */
/* ------------------------------------------------------------------ */
export interface FineSnap { point: Point; kind: "vertex" | "grid" | "none"; label?: string }

/** Rastet auf Endpunkte, Mitten, Kreismitten, Achspunkte und Schnittpunkte ein, sonst aufs Raster. */
export function fineSnap(ctx: ToolContext, p: Point, from?: Point | null, extra: Point[] = []): FineSnap {
  if (!ctx.snapEnabled) return { point: { x: roundTo(p.x, 3), y: roundTo(p.y, 3) }, kind: "none" };
  const r = ctx.pickRadius();
  let best: FineSnap | null = null, bestD = r;
  // Endpunkte gewinnen gegen gleich weit entfernte andere Fangpunkte
  const add = (q: Point, label: string, weight = 1) => { const d = dist(p, q) * weight; if (d < bestD) { bestD = d; best = { point: { x: roundTo(q.x), y: roundTo(q.y) }, kind: "vertex", label }; } };
  for (const q of extra) add(q, "Endpunkt");
  const near: Seg[] = [];
  const proj = ctx.editor.project;
  for (const it of [...proj.shapes, ...(proj.lines ?? [])] as Item[]) {
    if (it.kind === "contour") {
      const k = circleOf(it), mid = k?.c ?? it.ellipse?.center;
      if (mid) { add(mid, "Mitte"); for (const i of handleIndices(it)) add(it.points[i], "Achspunkt"); }
      else {
        for (const q of it.points) add(q, "Endpunkt", 0.9);
        const n = it.closed ? it.points.length : it.points.length - 1;
        for (let i = 0; i < n; i++) {
          const a = it.points[i], b = it.points[(i + 1) % it.points.length], g = edgeArc(it, i);
          if (g) add(g.c, "Bogenmitte"); else add({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, "Kantenmitte");
        }
      }
    } else if (it.kind === "hole") {
      const q = it.diameter / 2;
      add(it.center, "Bohrungsmitte");
      for (const [x, y] of [[q, 0], [0, q], [-q, 0], [0, -q]]) add({ x: it.center.x + x, y: it.center.y + y }, "Achspunkt");
    } else if (it.kind === "slot") { add(it.start, "Mitte"); add(it.end, "Mitte"); }
    else if (it.kind === "refline") { add(it.a, "Endpunkt"); add(it.b, "Endpunkt"); }
    if (it.kind !== "stroke") for (const s of itemSegs(it)) if (nearSeg(s, p, r)) near.push(s);
  }
  for (let i = 0; i < near.length && i < 12; i++) for (let j = i + 1; j < near.length && j < 12; j++) for (const q of segHits(near[i], near[j])) add(q, "Schnittpunkt", 0.95);
  if (best) return best;
  let g = snapToGrid(p, ctx.canvas.currentGridStep());
  // waagrecht/senkrecht zum Startpunkt halten
  if (from) {
    const dx = p.x - from.x, dy = p.y - from.y;
    if (Math.abs(dy) < Math.abs(dx) * 0.05) { g = { x: g.x, y: from.y }; return { point: g, kind: "grid", label: "waagrecht" }; }
    if (Math.abs(dx) < Math.abs(dy) * 0.05) { g = { x: from.x, y: g.y }; return { point: g, kind: "grid", label: "senkrecht" }; }
  }
  return { point: g, kind: "grid" };
}
function nearSeg(s: Seg, p: Point, r: number): boolean {
  const c = Math.max(dist(s.a, s.b), 0) + (arcOf(s.a, s.b, s.k)?.r ?? 0) * 2;
  if (dist(p, s.a) > c + r) return false;
  return distToPolyline(p, segPoly(s), false) <= r;
}

export function drawFineSnap(g: SVGGElement, ctx: ToolContext, s: FineSnap | null): void {
  if (!s || s.kind === "none") return;
  const p = ctx.canvas.viewport.toScreen(s.point);
  if (s.kind === "vertex") g.append(svgEl("rect", { x: p.x - 6, y: p.y - 6, width: 12, height: 12, class: "snap-vertex" }));
  else g.append(svgEl("path", { d: `M${p.x - 5} ${p.y}H${p.x + 5}M${p.x} ${p.y - 5}V${p.y + 5}`, class: "snap-grid" }));
  if (s.label) label(g, p.x + 12, p.y - 12, s.label, "snap-label");
}
export function label(g: SVGGElement, x: number, y: number, text: string, cls = "dim-label dim-est", anchor = "start"): void {
  const t = svgEl("text", { x, y, class: cls, "text-anchor": anchor });
  t.textContent = text;
  g.append(t);
}
export const pathAttr = (ctx: ToolContext, pts: Point[]): string => pts.map((p) => { const s = ctx.canvas.viewport.toScreen(p); return `${s.x.toFixed(2)},${s.y.toFixed(2)}`; }).join(" ");

/** Elemente als Vorschau zeichnen (noch nicht im Projekt). */
export function drawGhost(g: SVGGElement, ctx: ToolContext, items: Item[], cls = "ghost"): void {
  const vp = ctx.canvas.viewport;
  for (const it of items) {
    if (it.kind === "contour") g.append(svgEl(it.closed ? "polygon" : "polyline", { points: pathAttr(ctx, outline(it).pts), class: cls }));
    else if (it.kind === "hole") { const s = vp.toScreen(it.center); g.append(svgEl("circle", { cx: s.x, cy: s.y, r: (it.diameter / 2) * vp.scale, class: cls })); }
    else if (it.kind === "slot") g.append(svgEl("polygon", { points: pathAttr(ctx, slotOutline(it)), class: cls }));
    else if (it.kind === "refline") g.append(svgEl("polyline", { points: pathAttr(ctx, [it.a, it.b]), class: cls }));
    else if (it.kind === "stroke") g.append(svgEl("polyline", { points: pathAttr(ctx, it.points), class: cls }));
  }
}

/* ------------------------------------------------------------------ */
/* Gemeinsames der Zeichenwerkzeuge                                    */
/* ------------------------------------------------------------------ */
abstract class DrawBase implements AnyTool {
  protected hover: FineSnap | null = null;
  constructor(protected ctx: ToolContext) {}
  abstract activate(): void;
  onDown(_w: Point, _e: PointerEvent): void {}
  abstract onUp(w: Point, e: PointerEvent): void;
  onMove(world: Point, _e?: PointerEvent): void { this.hover = this.snap(world); this.ctx.requestRender(); }
  onAbort(): void { this.hover = null; this.ctx.requestRender(); }
  abstract onCancel(): void;
  abstract drawOverlay(g: SVGGElement): void;
  protected snap(world: Point): FineSnap { return fineSnap(this.ctx, world); }

  /** Element anlegen, auswählen und das Fenster „Maße“ öffnen. */
  protected create(c: Contour, name: string): void {
    if (this.ctx.construction) c.construction = true;
    const release = holdAutoPops(); // „Wie hoch?“ erst nach den Maßen fragen
    this.ctx.editor.commit(`${c.construction ? "Hilfsgeometrie" : name} zeichnen`, (p) => p.shapes.push(c));
    this.ctx.editor.select(c.id);
    this.ctx.afterCreate();
    queueMicrotask(() => { this.ctx.openDims(c.id); release(); });
  }
  protected ghost(g: SVGGElement, c: Contour): void { drawGhost(g, this.ctx, [c], "preview-line"); }
  protected dot(g: SVGGElement, p: Point, first = false): void {
    const s = this.ctx.canvas.viewport.toScreen(p);
    g.append(svgEl("circle", { cx: s.x, cy: s.y, r: first ? 7 : 4, class: first ? "handle handle-first" : "handle" }));
  }
  /** Bildschirmabstand in Pixeln */
  protected px(a: Point, b: Point): number { return dist(a, b) * this.ctx.canvas.viewport.scale; }
}
const deg = (a: Point, b: Point) => (Math.round(((((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 360) + 360) % 360 * 100) / 100).toLocaleString("de-DE");

/* ------------------------------------------------------------------ */
/* Linie                                                               */
/* ------------------------------------------------------------------ */
export class LineTool extends DrawBase {
  private a: Point | null = null;
  private dragging = false;
  activate(): void { this.a = null; this.ctx.setHint("Linie: Anfang antippen, dann das Ende antippen (oder in einem Zug ziehen). Länge und Winkel trägst du danach im Fenster „Maße“ ein."); }
  protected snap(w: Point): FineSnap { return fineSnap(this.ctx, w, this.a); }
  onDown(w: Point): void { if (!this.a) { this.a = this.snap(w).point; this.dragging = true; } }
  onUp(w: Point): void {
    const b = this.snap(w).point, a = this.a;
    const first = this.dragging;
    this.dragging = false;
    if (!a || this.px(a, b) < 6) { if (first) this.ctx.setHint("Anfang gesetzt. Jetzt das Ende antippen."); this.ctx.requestRender(); return; }
    this.a = null;
    this.create(makeContour([a, b], false), "Linie");
  }
  onAbort(): void { if (this.dragging) { this.a = null; this.dragging = false; } super.onAbort(); }
  onCancel(): void { this.a = null; this.hover = null; this.dragging = false; this.ctx.requestRender(); }
  drawOverlay(g: SVGGElement): void {
    if (this.a) this.dot(g, this.a);
    if (this.a && this.hover && dist(this.a, this.hover.point) > 1e-9) {
      this.ghost(g, makeContour([this.a, this.hover.point], false));
      const s = this.ctx.canvas.viewport.toScreen({ x: (this.a.x + this.hover.point.x) / 2, y: (this.a.y + this.hover.point.y) / 2 });
      label(g, s.x + 10, s.y + 20, `${this.ctx.fmt(dist(this.a, this.hover.point))}  ∠ ${deg(this.a, this.hover.point)}°`);
    }
    drawFineSnap(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Polylinie (gerade Stücke und Bögen)                                 */
/* ------------------------------------------------------------------ */
export class PolylineTool extends DrawBase {
  pts: Point[] = [];
  private k: number[] = [];
  private typed = new Set<number>();
  private mode: "line" | "arc" = "line";
  activate(): void {
    this.pts = []; this.k = []; this.typed.clear(); this.mode = "line";
    this.ctx.setHint("Polylinie: Punkte nacheinander antippen. „Bogen“ setzt runde Stücke, die ohne Knick weiterlaufen. Ersten Punkt antippen = schließen.");
    this.openPop();
  }
  private openPop(): void {
    const btn = (id: string, text: string, run: () => void) => ({ id, label: text, run });
    this.ctx.pop.open({
      id: "polyline", title: "Polylinie", status: this.text(),
      fields: [
        { id: "mode", label: "Nächstes Stück", kind: "select", value: this.mode, options: [["line", "Gerade"], ["arc", "Bogen (läuft ohne Knick weiter)"]] },
        { id: "len", label: "Länge", kind: "length", placeholder: "antippen oder eintragen" }, { id: "ang", label: "Winkel", kind: "angle", placeholder: "0 = rechts" },
      ],
      onInput: (v) => { this.mode = v.mode === "arc" ? "arc" : "line"; this.ctx.requestRender(); },
      buttons: [btn("pl-back", "Letzten Punkt entfernen", () => this.removeLast()), btn("pl-close", "Schließen", () => this.finish(true)), btn("pl-done", "Fertig (offen)", () => this.finish(false))],
      okLabel: "Punkt setzen",
      onOk: (v) => (typeof v.len === "number" ? this.addTyped(v.len, typeof v.ang === "number" ? v.ang : 0) : this.pts.length > 1 ? (this.finish(false), null) : "Bitte Punkte antippen oder eine Länge eintragen."),
      onCancel: () => this.ctx.afterCreate(),
    });
  }
  private text(): string { return this.pts.length ? `${this.pts.length} ${this.pts.length === 1 ? "Punkt" : "Punkte"} gesetzt` : "Ersten Punkt antippen"; }
  protected snap(w: Point): FineSnap { return fineSnap(this.ctx, w, this.mode === "line" ? this.pts[this.pts.length - 1] : null, this.pts); }
  /** Krümmung des nächsten Stücks bis b (Bogen: tangential an das vorige Stück). */
  private bulgeTo(b: Point): number {
    if (this.mode === "line" || !this.pts.length) return 0;
    const n = this.pts.length, a = this.pts[n - 1];
    const dir = n > 1 ? edgeDir(this.pts[n - 2], a, this.k[n - 2], true) : { x: 1, y: 0 };
    const v = tangentBulge(a, dir, b);
    return Math.abs(v) < 1e-9 || Math.abs(v) > 50 ? 0 : v;
  }
  onUp(w: Point): void { this.add(this.snap(w).point); }
  private add(p: Point): boolean {
    const last = this.pts[this.pts.length - 1];
    if (last && dist(last, p) < 1e-9) return false;
    if (last) this.k.push(this.bulgeTo(p));
    if (this.pts.length >= 2 && this.px(p, this.pts[0]) < 4) { this.finish(true, true); return true; }
    this.pts.push(p);
    this.ctx.pop.status(this.text());
    this.ctx.requestRender();
    return true;
  }
  private addTyped(len: number, ang: number): string | null {
    const last = this.pts[this.pts.length - 1];
    if (!last) return "Zuerst den ersten Punkt antippen.";
    const w = (ang * Math.PI) / 180;
    const straight = this.mode === "line";
    if (straight) this.typed.add(this.pts.length - 1);
    this.add({ x: roundTo(last.x + len * Math.cos(w)), y: roundTo(last.y + len * Math.sin(w)) });
    if (this.pts.length) { const f = document.getElementById("tp-len") as HTMLInputElement | null; if (f) { f.value = ""; if (!document.documentElement.classList.contains("m")) f.focus(); } }
    return null;
  }
  removeLast(): void { this.pts.pop(); this.k.pop(); this.typed.delete(this.pts.length - 1); this.ctx.pop.status(this.text()); this.ctx.requestRender(); }
  /** `reached` = das letzte Stück endet schon auf dem ersten Punkt (Krümmung liegt vor). */
  finish(closed: boolean, reached = false): void {
    const n = this.pts.length;
    if (n < 2 || (closed && n < 3 && !this.k.some((v) => v))) { this.ctx.pop.error(closed ? "Zum Schließen braucht es mindestens drei Punkte." : "Es fehlen noch Punkte."); return; }
    if (closed && !reached) this.k.push(0);
    const c = makeContour(this.pts, closed);
    c.edgeStatus = c.edgeStatus.map((s, i) => (this.typed.has(i) ? "confirmed" : s));
    if (this.k.some((v) => v)) c.bulges = this.k.slice(0, c.edgeStatus.length);
    this.pts = []; this.k = []; this.typed.clear();
    this.ctx.pop.close();
    this.create(c, "Polylinie");
  }
  onCancel(): void { this.pts = []; this.k = []; this.typed.clear(); this.hover = null; if (this.ctx.pop.isOpen) this.ctx.pop.close(); this.ctx.requestRender(); }
  drawOverlay(g: SVGGElement): void {
    const pts = [...this.pts], k = [...this.k];
    if (this.hover && pts.length) { k.push(this.bulgeTo(this.hover.point)); pts.push(this.hover.point); }
    if (pts.length > 1 && dist(pts[pts.length - 1], pts[pts.length - 2]) > 1e-9) {
      this.ghost(g, { ...makeContour(pts, false), bulges: k });
      const a = pts[pts.length - 2], b = pts[pts.length - 1], arc = arcOf(a, b, k[k.length - 1]), s = this.ctx.canvas.viewport.toScreen(b);
      if (this.hover) label(g, s.x + 14, s.y + 24, arc ? `R ${this.ctx.fmt(roundTo(arc.r, 2))}` : `${this.ctx.fmt(roundTo(dist(a, b), 2))}  ∠ ${deg(a, b)}°`);
    }
    this.pts.forEach((p, i) => this.dot(g, p, i === 0));
    drawFineSnap(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Bogen durch drei Punkte                                             */
/* ------------------------------------------------------------------ */
export class ArcTool extends DrawBase {
  private a: Point | null = null;
  private b: Point | null = null;
  activate(): void { this.a = this.b = null; this.ctx.setHint("Bogen: Anfang antippen, Ende antippen, dann die Wölbung aufziehen und antippen. Den Radius trägst du danach im Fenster „Maße“ ein."); }
  protected snap(w: Point): FineSnap { return this.b ? { point: w, kind: "none" } : fineSnap(this.ctx, w, this.a); }
  private arc(m: Point): Contour | null {
    if (!this.a || !this.b) return null;
    const k = bulgeThrough(this.a, m, this.b);
    if (Math.abs(k) < 1e-3 || Math.abs(k) > 60) return null;
    const c = { ...makeContour([this.a, this.b], false), bulges: [k] };
    // gezeichneten Radius auf halbe Rasterschritte runden, damit er glatt wird
    const g = edgeArc(c, 0)!, step = this.ctx.canvas.currentGridStep() / 2, half = dist(this.a, this.b) / 2, r = Math.round(g.r / step) * step;
    if (this.ctx.snapEnabled && r >= half) { const small = 2 * Math.asin(Math.min(1, half / r)); c.bulges = [Math.tan((Math.abs(k) > 1 ? 2 * Math.PI - small : small) / 4) * Math.sign(k)]; }
    return c;
  }
  onUp(w: Point): void {
    const p = this.snap(w).point;
    if (!this.a) { this.a = p; this.ctx.setHint("Anfang gesetzt. Jetzt das Ende des Bogens antippen."); }
    else if (!this.b) { if (this.px(p, this.a) < 6) return; this.b = p; this.ctx.setHint("Jetzt zur Seite ziehen, bis der Bogen etwa passt, und antippen."); }
    else {
      const c = this.arc(w);
      if (!c) { this.ctx.setHint("Der Punkt liegt auf der geraden Verbindung. Bitte weiter zur Seite antippen."); return; }
      this.a = this.b = null;
      this.create(c, "Bogen");
      return;
    }
    this.ctx.requestRender();
  }
  onCancel(): void { this.a = this.b = null; this.hover = null; this.ctx.requestRender(); }
  drawOverlay(g: SVGGElement): void {
    if (this.a) this.dot(g, this.a);
    if (this.b) this.dot(g, this.b);
    if (this.a && !this.b && this.hover) this.ghost(g, makeContour([this.a, this.hover.point], false));
    const c = this.b && this.hover ? this.arc(this.hover.point) : null;
    if (c) {
      this.ghost(g, c);
      const s = this.ctx.canvas.viewport.toScreen(this.hover!.point);
      label(g, s.x + 14, s.y + 24, `R ${this.ctx.fmt(roundTo(edgeArc(c, 0)!.r, 3))}`);
    }
    drawFineSnap(g, this.ctx, this.hover);
  }
}

/* ------------------------------------------------------------------ */
/* Kreis und Ellipse                                                   */
/* ------------------------------------------------------------------ */
export class RoundTool extends DrawBase {
  private m: Point | null = null;
  private dragging = false;
  constructor(ctx: ToolContext, private ellipse: boolean) { super(ctx); }
  activate(): void {
    this.m = null;
    this.ctx.setHint(this.ellipse
      ? "Ellipse: Mitte antippen und nach außen ziehen – zur Seite für die Breite, nach oben für die Höhe. Maße und Drehung trägst du danach ein."
      : "Kreis: Mitte antippen und nach außen ziehen. Innerhalb eines Teils wird der Kreis zum Ausschnitt, allein ist er die Außenform. Für Schraubenlöcher „Bohrung“ verwenden.");
  }
  private shape(w: Point): Contour | null {
    if (!this.m) return null;
    const step = this.ctx.snapEnabled ? this.ctx.canvas.currentGridStep() / 2 : 0;
    const round = (v: number) => (step ? Math.round(v / step) * step : roundTo(v, 3));
    if (this.ellipse) { const a = round(Math.abs(w.x - this.m.x)), b = round(Math.abs(w.y - this.m.y)); return a > 0 && b > 0 ? makeEllipse({ center: this.m, w: 2 * a, h: 2 * b, rot: 0 }) : null; }
    const r = round(dist(this.m, w));
    return r > 0 ? makeCircle(this.m, r) : null;
  }
  private cur: Point | null = null;
  onMove(w: Point): void { this.cur = w; super.onMove(w); }
  onDown(w: Point): void { this.cur = w; if (!this.m) { this.m = this.snap(w).point; this.dragging = true; } }
  onUp(w: Point): void {
    const first = this.dragging;
    this.dragging = false;
    if (!this.m) return;
    const c = this.px(this.m, w) >= 6 ? this.shape(w) : null;
    if (!c) { this.ctx.setHint(first ? "Mitte gesetzt. Jetzt außen antippen, um die Größe festzulegen." : "Bitte weiter außen antippen."); this.ctx.requestRender(); return; }
    this.m = null;
    this.create(c, this.ellipse ? "Ellipse" : "Kreis");
  }
  onAbort(): void { if (this.dragging) { this.m = null; this.dragging = false; } super.onAbort(); }
  onCancel(): void { this.m = null; this.hover = null; this.dragging = false; this.ctx.requestRender(); }
  drawOverlay(g: SVGGElement): void {
    if (this.m) this.dot(g, this.m);
    const c = this.cur && this.m ? this.shape(this.cur) : null;
    if (c) {
      this.ghost(g, c);
      const k = circleOf(c), s = this.ctx.canvas.viewport.toScreen(this.cur!);
      label(g, s.x + 14, s.y + 24, k ? `Ø ${this.ctx.fmt(2 * k.r)}` : `${this.ctx.fmt(c.ellipse!.w)} × ${this.ctx.fmt(c.ellipse!.h)}`);
    } else drawFineSnap(g, this.ctx, this.hover);
  }
}
