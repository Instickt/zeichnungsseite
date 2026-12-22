/**
 * Bearbeiten-Werkzeuge der 2D-Zeichnung: Trimmen, Verlängern, Teilen, Verbinden, Versetzen,
 * Verschieben, Kopieren, Drehen, Spiegeln, Reihe und Kreismuster.
 * Alle zeigen zuerst eine Vorschau; geändert wird erst beim Antippen bzw. mit „Übernehmen“.
 */
import { flatPoints } from "./arcs";
import { svgEl } from "./canvas";
import { drawFineSnap, drawGhost, fineSnap, label, pathAttr, type FineSnap } from "./drawTools";
import { addItems, circularMoves, copies, extendAt, joinContours, keepOrientation, linearMoves, nearestOn, offsetContour, sideOf, splitAt, transformItem, trimAt, type Move } from "./edit2d";
import type { Item } from "./editor";
import { dist, distToPolyline, distToSegment, roundTo } from "./geometry";
import type { Contour } from "./model";
import { boxSelect, hitTest, itemPoints, LOCKED_HINT, type AnyTool, type ToolContext } from "./tools";
import type { PopValues } from "./toolPop";
import type { Point } from "./viewport";

const MAX_COPIES = 500;
const plural = (n: number) => `${n} ${n === 1 ? "Element" : "Elemente"}`;

/* ------------------------------------------------------------------ */
/* Antippen ändert sofort: Trimmen, Verlängern, Teilen                  */
/* ------------------------------------------------------------------ */
abstract class TapTool implements AnyTool {
  protected at: Point | null = null;
  constructor(protected ctx: ToolContext) {}
  abstract activate(): void;
  onDown(w: Point): void { this.at = w; this.ctx.requestRender(); }
  onMove(w: Point): void { this.at = w; this.ctx.requestRender(); }
  onUp(w: Point, e: PointerEvent): void {
    this.at = null;
    const c = this.pick(w, e.pointerType === "touch" ? 2 : 1);
    if (!c) this.ctx.setHint("Bitte genau auf eine Linie tippen.");
    else this.run(c, w);
    this.ctx.requestRender();
  }
  protected abstract run(c: Contour, w: Point): void;
  protected abstract accepts(c: Contour): boolean;
  /** nächste Linie oder Kontur unter dem Zeiger */
  protected pick(w: Point, f = 1): Contour | null {
    let best: Contour | null = null, d0 = this.ctx.pickRadius() * f;
    for (const s of this.ctx.editor.project.shapes) {
      if (s.kind !== "contour" || s.origin !== "user" || !this.accepts(s)) continue;
      const d = distToPolyline(w, flatPoints(s), s.closed);
      if (d < d0) { d0 = d; best = s; }
    }
    if (!best) {
      const id = hitTest(this.ctx, w, this.ctx.pickRadius()), it = id ? this.ctx.editor.findItem(id) : undefined;
      if (it && it.kind !== "contour" && it.kind !== "stroke") this.wrongKind(it);
    }
    return best;
  }
  protected wrongKind(_it: Item): void {}
  onCancel(): void { this.at = null; this.ctx.requestRender(); }
  abstract drawOverlay(g: SVGGElement): void;
}

export class TrimTool extends TapTool {
  activate(): void { this.ctx.setHint("Trimmen: auf das Stück tippen, das weg soll. Es wird bis zu den nächsten Schnittpunkten herausgetrennt (rot = das wird entfernt)."); }
  protected accepts(): boolean { return true; }
  protected run(c: Contour, w: Point): void {
    const r = trimAt(this.ctx.editor.project, c.id, w);
    if (!r.ok) { this.ctx.toast(r.error, "error"); return; }
    this.ctx.editor.commit("Trimmen", (p) => { const i = p.shapes.findIndex((s) => s.id === c.id); p.shapes.splice(i, 1, ...r.pieces); });
    this.ctx.setHint("Getrimmt. Nächstes Stück antippen oder „Auswahl“ wählen. Offene Enden schließt „Verbinden“.");
  }
  drawOverlay(g: SVGGElement): void {
    const c = this.at && this.pick(this.at);
    if (!c) return;
    const r = trimAt(this.ctx.editor.project, c.id, this.at!);
    if (r.ok) g.append(svgEl("polyline", { points: pathAttr(this.ctx, r.removed), class: "ghost-remove" }));
  }
}

export class ExtendTool extends TapTool {
  activate(): void { this.ctx.setHint("Verlängern: eine offene Linie nahe an dem Ende antippen, das weiterlaufen soll. Sie wächst bis zur nächsten Linie."); }
  protected accepts(c: Contour): boolean { return !c.closed; }
  protected run(c: Contour, w: Point): void {
    const r = extendAt(this.ctx.editor.project, c.id, w);
    if (!r.ok) { this.ctx.toast(r.error, "error"); return; }
    this.ctx.editor.commit("Verlängern", (p) => { p.shapes[p.shapes.findIndex((s) => s.id === c.id)] = r.contour; });
    this.ctx.setHint("Verlängert. Nächstes Linienende antippen oder „Auswahl“ wählen.");
  }
  drawOverlay(g: SVGGElement): void {
    const c = this.at && this.pick(this.at);
    if (!c) return;
    const r = extendAt(this.ctx.editor.project, c.id, this.at!);
    if (r.ok) g.append(svgEl("polyline", { points: pathAttr(this.ctx, r.added), class: "ghost" }));
  }
}

export class SplitTool extends TapTool {
  activate(): void { this.ctx.setHint("Teilen: auf die Stelle tippen, an der getrennt werden soll. Rastet an Mitten und Schnittpunkten ein."); }
  protected accepts(): boolean { return true; }
  /** Stelle auf der Linie, bevorzugt ein Fangpunkt, der auf ihr liegt */
  private place(c: Contour, w: Point): FineSnap {
    const s = fineSnap(this.ctx, w), on = nearestOn(c, s.point);
    if (s.kind !== "none" && dist(on, s.point) < 1e-4) return { ...s, point: on };
    return { point: nearestOn(c, w), kind: "vertex" };
  }
  protected run(c: Contour, w: Point): void {
    const r = splitAt(c, this.place(c, w).point);
    if (!r.ok) { this.ctx.toast(r.error, "error"); return; }
    this.ctx.editor.commit("Teilen", (p) => { p.shapes.splice(p.shapes.findIndex((s) => s.id === c.id), 1, ...r.pieces); });
    this.ctx.setHint(r.vertex ? "Neuer Eckpunkt gesetzt: Die Kante besteht jetzt aus zwei Stücken, die Form bleibt geschlossen." : "Geteilt: Es sind jetzt zwei Linien, die sich einzeln auswählen lassen.");
  }
  drawOverlay(g: SVGGElement): void {
    const c = this.at && this.pick(this.at);
    if (!c) return;
    const q = this.place(c, this.at!);
    drawFineSnap(g, this.ctx, q);
    const s = this.ctx.canvas.viewport.toScreen(q.point);
    g.append(svgEl("circle", { cx: s.x, cy: s.y, r: 5, class: "ghost-point" }));
  }
}

/* ------------------------------------------------------------------ */
/* Erst wählen, dann eintragen                                          */
/* ------------------------------------------------------------------ */
abstract class PickTool implements AnyTool {
  protected phase: "pick" | "set" = "pick";
  protected hover: FineSnap | null = null;
  protected down: Point | null = null;
  private box: { a: Point; b: Point } | null = null;
  constructor(protected ctx: ToolContext) {}
  protected abstract title: string;
  protected abstract pickText: string;
  /** Darf das Element mit? (Text = Grund, warum nicht) */
  protected accepts(it: Item): string | null { return it.kind === "notch" || it.kind === "step" ? "Offene Nuten und Absätze hängen an der Außenkontur und gehen mit ihr mit." : null; }
  /** Wahl fertig: Fenster öffnen */
  protected abstract start(): void;

  protected items(): Item[] { return this.ctx.editor.selectedItems().filter((x) => !this.accepts(x)); }

  activate(): void {
    this.phase = "pick"; this.hover = null; this.down = null; this.ctx.ghost = [];
    this.ctx.setHint(`${this.title}: ${this.pickText}`);
    if (this.items().length) this.next();
    else this.ctx.pop.open({ id: "pick", title: this.title, status: this.pickText, buttons: [{ id: "tp-next", label: "Weiter", primary: true, run: () => this.next() }], onCancel: () => this.ctx.afterCreate() });
  }
  protected next(): void {
    if (!this.items().length) { this.ctx.pop.error("Bitte zuerst mindestens ein Element antippen."); return; }
    this.phase = "set";
    this.start();
    this.ctx.requestRender();
  }
  protected snap(w: Point): FineSnap { return fineSnap(this.ctx, w, this.down); }
  onDown(w: Point, _e: PointerEvent): void { this.down = this.phase === "set" ? fineSnap(this.ctx, w).point : w; }
  onMove(w: Point, e: PointerEvent): void {
    if (this.phase === "pick") {
      if (this.down && e.pointerType === "mouse" && dist(this.down, w) * this.ctx.canvas.viewport.scale > 6) this.box = { a: this.down, b: w };
    } else {
      this.hover = this.snap(w);
      if (this.down && dist(this.down, w) * this.ctx.canvas.viewport.scale > 6) this.drag(this.down, this.hover.point, w);
    }
    this.ctx.requestRender();
  }
  onUp(w: Point, e: PointerEvent): void {
    const from = this.down;
    if (this.phase === "pick") {
      const { editor } = this.ctx;
      if (this.box) editor.selectMany(boxSelect(editor, this.box.a, this.box.b), true);
      else {
        const id = hitTest(this.ctx, w, this.ctx.pickRadius() * (e.pointerType === "touch" ? 2 : 1)), it = id ? editor.findItem(id) : undefined;
        const why = it && this.accepts(it);
        if (why) this.ctx.toast(why, "error"); else if (id) editor.toggleSelect(id);
      }
      this.box = null;
      const n = this.items().length;
      this.ctx.pop.error("");
      this.ctx.pop.status(n ? `${plural(n)} gewählt – weitere antippen oder „Weiter“` : this.pickText);
    } else if (from) {
      const p = this.snap(w).point;
      if (dist(from, w) * this.ctx.canvas.viewport.scale > 6) this.dragged(from, p); else this.tap(p, w);
    }
    this.down = null;
    this.ctx.requestRender();
  }
  /** während des Ziehens / danach / nur angetippt */
  protected drag(_a: Point, _b: Point, _raw: Point): void {}
  protected dragged(_a: Point, _b: Point): void {}
  protected tap(_p: Point, _raw: Point): void {}

  onAbort(): void { this.down = null; this.box = null; this.ctx.requestRender(); }
  onCancel(): void {
    this.down = null; this.box = null; this.hover = null; this.phase = "pick";
    this.ctx.ghost = [];
    if (this.ctx.pop.isOpen) this.ctx.pop.close();
    this.ctx.requestRender();
  }
  drawOverlay(g: SVGGElement): void {
    if (this.box) {
      const a = this.ctx.canvas.viewport.toScreen(this.box.a), b = this.ctx.canvas.viewport.toScreen(this.box.b);
      g.append(svgEl("rect", { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), class: "select-box" + (this.box.b.x < this.box.a.x ? " crossing" : "") }));
    }
    drawGhost(g, this.ctx, this.ctx.ghost);
    this.marks(g);
    if (this.phase === "set") drawFineSnap(g, this.ctx, this.hover);
  }
  protected marks(_g: SVGGElement): void {}

  protected cancelToSelect = (): void => { this.ctx.ghost = []; this.ctx.afterCreate(); };
  /** Kopien anlegen und auswählen */
  protected commitCopies(label: string, list: Item[], alsoSelect: string[] = []): void {
    this.ctx.ghost = [];
    this.ctx.editor.commit(label, (p) => addItems(p, structuredClone(list)));
    this.ctx.editor.selectMany([...alsoSelect, ...list.map((x) => x.id)]);
    this.ctx.afterCreate();
    const ids = [...this.ctx.editor.selected];
    // „Auswahl“ behält nur ein Element; danach alle neuen wieder markieren
    queueMicrotask(() => this.ctx.editor.selectMany(ids));
  }
  /** vorhandene Elemente bewegen */
  protected commitMove(label: string, m: Move): string | null {
    const items = this.items();
    if (items.some((x) => x.locked)) return LOCKED_HINT;
    const ids = items.map((x) => x.id);
    this.ctx.ghost = [];
    this.ctx.editor.commit(label, () => { for (const id of ids) { const it = this.ctx.editor.findItem(id); if (it) transformItem(it, m); } });
    this.ctx.afterCreate();
    queueMicrotask(() => this.ctx.editor.selectMany(ids));
    return null;
  }
  protected cross(g: SVGGElement, p: Point, text: string): void {
    const s = this.ctx.canvas.viewport.toScreen(p);
    g.append(svgEl("circle", { cx: s.x, cy: s.y, r: 6, class: "pivot" }), svgEl("path", { d: `M${s.x - 11} ${s.y}H${s.x + 11}M${s.x} ${s.y - 11}V${s.y + 11}`, class: "pivot" }));
    label(g, s.x + 12, s.y - 10, text, "snap-label");
  }
}

const num = (v: PopValues, id: string): number | null => (typeof v[id] === "number" ? (v[id] as number) : null);

/** Verschieben und Kopieren */
export class MoveTool extends PickTool {
  protected title: string;
  protected pickText: string;
  constructor(ctx: ToolContext, private copy: boolean) {
    super(ctx);
    this.title = copy ? "Kopieren" : "Verschieben";
    this.pickText = `Elemente antippen, die ${copy ? "kopiert" : "verschoben"} werden sollen`;
  }
  protected start(): void {
    this.ctx.setHint(`${this.title}: auf der Zeichenfläche von einem Punkt zum anderen ziehen oder die Strecke eintragen. Rastet an Ecken, Mitten und Schnittpunkten ein.`);
    this.ctx.pop.open({
      id: this.copy ? "copy" : "move", title: this.title, status: `${plural(this.items().length)} gewählt – ziehen oder eintragen`,
      fields: [{ id: "dx", label: "nach rechts →", kind: "length", signed: true, placeholder: "0" }, { id: "dy", label: "nach oben ↑", kind: "length", signed: true, placeholder: "0" }],
      note: "Minus = nach links bzw. nach unten.",
      onInput: (v) => this.preview(v),
      onOk: (v) => this.apply(v),
      onCancel: this.cancelToSelect,
    });
  }
  private move(v: PopValues): Move | null {
    const dx = num(v, "dx") ?? 0, dy = num(v, "dy") ?? 0;
    return dx || dy ? { type: "move", dx, dy } : null;
  }
  private preview(v: PopValues): void { const m = this.move(v); this.ctx.ghost = m ? copies(this.items(), [m]) : []; this.ctx.requestRender(); }
  protected drag(a: Point, b: Point): void {
    this.ctx.pop.set("dx", roundTo(b.x - a.x)); this.ctx.pop.set("dy", roundTo(b.y - a.y));
    this.preview(this.ctx.pop.read().values);
  }
  private apply(v: PopValues): string | null {
    const m = this.move(v);
    if (!m) return "Bitte eine Strecke eintragen oder auf der Zeichenfläche ziehen.";
    if (!this.copy) return this.commitMove("Verschieben", m);
    this.commitCopies("Kopieren", copies(this.items(), [m]));
    return null;
  }
}

/** Drehen (mit oder ohne Original) */
export class RotateTool extends PickTool {
  protected title = "Drehen";
  protected pickText = "Elemente antippen, die gedreht werden sollen";
  private c: Point | null = null;
  protected start(): void {
    this.c = null;
    this.ctx.setHint("Drehen: den Drehpunkt antippen, dann den Winkel eintragen oder um den Drehpunkt ziehen.");
    this.ctx.pop.open({
      id: "rotate", title: "Drehen", status: "Drehpunkt antippen (rastet an Ecken und Mitten ein)",
      fields: [{ id: "deg", label: "Winkel", kind: "angle" }, { id: "keep", label: "Original behalten (gedrehte Kopie)", kind: "check", value: false }],
      note: "Plus = gegen den Uhrzeigersinn, Minus = im Uhrzeigersinn.",
      onInput: (v) => this.preview(v), onOk: (v) => this.apply(v), onCancel: this.cancelToSelect,
    });
  }
  private preview(v: PopValues): void { const w = num(v, "deg"); this.ctx.ghost = this.c && w ? copies(this.items(), [{ type: "rotate", center: this.c, deg: w }]) : []; this.ctx.requestRender(); }
  protected snap(w: Point): FineSnap { return this.c && this.down ? { point: w, kind: "none" } : fineSnap(this.ctx, w); }
  protected tap(p: Point): void { this.c = p; this.ctx.pop.status("Drehpunkt gesetzt – Winkel eintragen oder ziehen"); this.preview(this.ctx.pop.read().values); if (!document.documentElement.classList.contains("m")) this.ctx.pop.focusFirst(); }
  protected drag(a: Point, _b: Point, raw: Point): void {
    if (!this.c) return;
    const w0 = Math.atan2(a.y - this.c.y, a.x - this.c.x), w1 = Math.atan2(raw.y - this.c.y, raw.x - this.c.x);
    let d = ((w1 - w0) * 180) / Math.PI;
    d = ((d + 540) % 360) - 180;
    this.ctx.pop.set("deg", this.ctx.snapEnabled ? Math.round(d / 5) * 5 : roundTo(d, 1));
    this.preview(this.ctx.pop.read().values);
  }
  private apply(v: PopValues): string | null {
    if (!this.c) return "Bitte zuerst den Drehpunkt antippen.";
    const deg = num(v, "deg");
    if (!deg) return "Bitte einen Winkel eintragen.";
    const m: Move = { type: "rotate", center: this.c, deg };
    if (!v.keep) return this.commitMove("Drehen", m);
    this.commitCopies("Gedrehte Kopie", copies(this.items(), [m]));
    return null;
  }
  protected marks(g: SVGGElement): void { if (this.c) this.cross(g, this.c, "Drehpunkt"); }
}

/** Spiegeln an einer Linie, Kante oder zwei Punkten */
export class MirrorTool extends PickTool {
  protected title = "Spiegeln";
  protected pickText = "Elemente antippen, die gespiegelt werden sollen";
  private axis: { a: Point; b: Point } | null = null;
  protected start(): void {
    this.axis = null;
    this.ctx.setHint("Spiegeln: eine gerade Linie oder Kante als Spiegelachse antippen – oder die Achse mit zwei Punkten aufziehen.");
    this.ctx.pop.open({
      id: "mirror", title: "Spiegeln", status: "Spiegelachse antippen oder aufziehen",
      fields: [{ id: "keep", label: "Original behalten", kind: "check", value: true }],
      onInput: () => this.preview(), onOk: (v) => this.apply(v), onCancel: this.cancelToSelect,
    });
  }
  private preview(): void { this.ctx.ghost = this.axis ? copies(this.items(), [{ type: "mirror", ...this.axis }]) : []; this.ctx.requestRender(); }
  protected tap(_p: Point, raw: Point): void {
    let best: { a: Point; b: Point } | null = null, d0 = this.ctx.pickRadius() * (document.documentElement.classList.contains("m") ? 2 : 1);
    const add = (a: Point, b: Point) => { const d = distToSegment(raw, a, b); if (d < d0) { d0 = d; best = { a, b }; } };
    const p = this.ctx.editor.project;
    for (const l of p.lines ?? []) add(l.a, l.b);
    for (const s of p.shapes) if (s.kind === "contour") {
      const n = s.closed ? s.points.length : s.points.length - 1;
      for (let i = 0; i < n; i++) if (!s.bulges?.[i]) add(s.points[i], s.points[(i + 1) % s.points.length]);
    }
    if (!best) { this.ctx.pop.error("Hier ist keine gerade Linie. Eine Linie antippen oder die Achse aufziehen."); return; }
    this.setAxis(best);
  }
  private setAxis(x: { a: Point; b: Point }): void { this.axis = x; this.ctx.pop.status("Achse gewählt – die Vorschau zeigt das Ergebnis"); this.ctx.pop.error(""); this.preview(); }
  protected drag(a: Point, b: Point): void { if (dist(a, b) > 1e-6) this.setAxis({ a, b }); }
  private apply(v: PopValues): string | null {
    if (!this.axis) return "Bitte zuerst die Spiegelachse antippen oder aufziehen.";
    const m: Move = { type: "mirror", ...this.axis }, items = this.items();
    if (!v.keep) return this.commitMove("Spiegeln", m);
    this.commitCopies("Spiegeln", copies(items, [m]), items.map((x) => x.id));
    return null;
  }
  protected marks(g: SVGGElement): void {
    if (!this.axis) return;
    const { a, b } = this.axis, l = dist(a, b) || 1, far = 4000 / this.ctx.canvas.viewport.scale, u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    g.append(svgEl("polyline", { points: pathAttr(this.ctx, [{ x: a.x - u.x * far, y: a.y - u.y * far }, { x: a.x + u.x * far, y: a.y + u.y * far }]), class: "mirror-axis" }));
  }
}

/** Reihe: gleiche Abstände nach rechts und nach oben */
export class RowPatternTool extends PickTool {
  protected title = "Reihe";
  protected pickText = "Elemente antippen, die mehrfach gebraucht werden";
  protected start(): void {
    this.ctx.setHint("Reihe: Anzahl (mit Original) und Abstand eintragen. Für ein Raster auch die zweite Richtung ausfüllen. Ziehen auf der Fläche setzt den Abstand.");
    this.ctx.pop.open({
      id: "rowpattern", title: "Reihe (Muster)", status: `${plural(this.items().length)} gewählt`,
      fields: [
        { id: "nx", label: "Anzahl →", kind: "count", placeholder: "1" }, { id: "dx", label: "Abstand →", kind: "length", signed: true, placeholder: "–" },
        { id: "ny", label: "Anzahl ↑", kind: "count", placeholder: "1" }, { id: "dy", label: "Abstand ↑", kind: "length", signed: true, placeholder: "–" },
      ],
      note: "Anzahl zählt das Original mit. Abstand von Mitte zu Mitte, Minus = nach links bzw. unten.",
      onInput: (v) => this.preview(v), onOk: (v) => this.apply(v), onCancel: this.cancelToSelect,
    });
  }
  private moves(v: PopValues): Move[] | string {
    const nx = num(v, "nx") ?? 1, ny = num(v, "ny") ?? 1, dx = num(v, "dx") ?? 0, dy = num(v, "dy") ?? 0;
    if (nx * ny < 2) return "Bitte eine Anzahl von mindestens 2 eintragen.";
    if ((nx > 1 && !dx) || (ny > 1 && !dy)) return "Es fehlt noch der Abstand.";
    if (nx * ny * this.items().length > MAX_COPIES) return `Das wären mehr als ${MAX_COPIES} Elemente. Bitte die Anzahl verkleinern.`;
    return linearMoves(nx, dx, ny, dy);
  }
  private preview(v: PopValues): void {
    const m = this.moves(v);
    this.ctx.ghost = typeof m === "string" ? [] : copies(this.items(), m);
    this.ctx.pop.status(typeof m === "string" ? `${plural(this.items().length)} gewählt` : `Ergibt ${m.length + 1} Stück`);
    this.ctx.requestRender();
  }
  protected drag(a: Point, b: Point): void {
    const v = this.ctx.pop.read().values;
    if (Math.abs(b.x - a.x) > 1e-6) { this.ctx.pop.set("dx", roundTo(b.x - a.x)); if (!v.nx) this.ctx.pop.set("nx", 2); }
    if (Math.abs(b.y - a.y) > 1e-6) { this.ctx.pop.set("dy", roundTo(b.y - a.y)); if (!v.ny) this.ctx.pop.set("ny", 2); }
    this.preview(this.ctx.pop.read().values);
  }
  private apply(v: PopValues): string | null {
    const m = this.moves(v);
    if (typeof m === "string") return m;
    const items = this.items();
    this.commitCopies(`Reihe (${m.length + 1} Stück)`, copies(items, m), items.map((x) => x.id));
    return null;
  }
}

/** Kreismuster um eine Mitte */
export class RingPatternTool extends PickTool {
  protected title = "Kreismuster";
  protected pickText = "Elemente antippen, die im Kreis verteilt werden sollen";
  private c: Point | null = null;
  protected start(): void {
    this.c = null;
    this.ctx.setHint("Kreismuster: die Mitte des Kreises antippen, dann die Anzahl eintragen.");
    this.ctx.pop.open({
      id: "ringpattern", title: "Kreismuster", status: "Mitte antippen (rastet an Ecken und Mitten ein)",
      fields: [{ id: "n", label: "Anzahl", kind: "count" }, { id: "deg", label: "über Winkel", kind: "angle", value: 360 }, { id: "turn", label: "Elemente mitdrehen", kind: "check", value: true }],
      note: "Anzahl zählt das Original mit. 360° = gleichmäßig auf dem ganzen Kreis.",
      onInput: (v) => this.preview(v), onOk: (v) => this.apply(v), onCancel: this.cancelToSelect,
    });
  }
  private moves(v: PopValues): Move[] | string {
    if (!this.c) return "Bitte zuerst die Mitte antippen.";
    const n = num(v, "n"), deg = num(v, "deg") ?? 360;
    if (!n || n < 2) return "Bitte eine Anzahl von mindestens 2 eintragen.";
    if (!deg || Math.abs(deg) > 360) return "Der Winkel muss zwischen 1° und 360° liegen.";
    if (n * this.items().length > MAX_COPIES) return `Das wären mehr als ${MAX_COPIES} Elemente. Bitte die Anzahl verkleinern.`;
    const m = circularMoves(this.c, n, deg);
    if (v.turn) return m;
    const pts = this.items().flatMap((it) => itemPoints(this.ctx.editor, it)), xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return keepOrientation(m, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
  }
  private preview(v: PopValues): void {
    const m = this.moves(v);
    this.ctx.ghost = typeof m === "string" ? [] : copies(this.items(), m);
    if (typeof m !== "string") this.ctx.pop.status(`Ergibt ${m.length + 1} Stück`);
    this.ctx.requestRender();
  }
  protected tap(p: Point): void {
    this.c = p;
    this.ctx.pop.status("Mitte gesetzt – jetzt die Anzahl eintragen"); this.ctx.pop.error("");
    this.preview(this.ctx.pop.read().values);
    if (!document.documentElement.classList.contains("m")) this.ctx.pop.focusFirst();
  }
  private apply(v: PopValues): string | null {
    const m = this.moves(v);
    if (typeof m === "string") return m;
    const items = this.items();
    this.commitCopies(`Kreismuster (${m.length + 1} Stück)`, copies(items, m), items.map((x) => x.id));
    return null;
  }
  protected marks(g: SVGGElement): void { if (this.c) this.cross(g, this.c, "Mitte"); }
}

/** Verbinden: offene Linien zu einem Zug */
export class JoinTool extends PickTool {
  protected title = "Verbinden";
  protected pickText = "Linien antippen, die zusammengehören";
  protected accepts(it: Item): string | null { return it.kind === "contour" && !it.closed ? null : "Verbinden geht mit offenen Linien, Bögen und Polylinien."; }
  activate(): void { super.activate(); if (this.phase === "pick") this.ctx.setHint("Verbinden: alle Linien antippen, die zusammengehören, dann „Weiter“. Treffen sich Anfang und Ende, wird daraus eine geschlossene Form."); }
  protected start(): void {
    const list = this.items() as Contour[], r = joinContours(list);
    if (!r.ok) {
      this.ctx.toast(r.error, "error");
      // weiter wählen lassen
      this.phase = "pick";
      this.ctx.pop.open({ id: "pick", title: this.title, status: `${plural(list.length)} gewählt – weitere antippen oder „Weiter“`, buttons: [{ id: "tp-next", label: "Weiter", primary: true, run: () => this.next() }], onCancel: () => this.ctx.afterCreate() });
      this.ctx.pop.error(r.error);
      return;
    }
    this.ctx.ghost = [r.contour];
    this.ctx.pop.open({
      id: "join", title: "Verbinden", okLabel: "Verbinden",
      status: r.contour.closed ? "Ergibt eine geschlossene Form" : `Ergibt einen offenen Zug mit ${r.contour.edgeStatus.length} ${r.contour.edgeStatus.length === 1 ? "Stück" : "Stücken"}`,
      note: r.bridged ? "Eine Lücke wird mit einer geraden Linie geschlossen (siehe Vorschau)." : undefined,
      onOk: () => {
        const ids = new Set(list.map((c) => c.id));
        this.ctx.ghost = [];
        this.ctx.editor.commit("Verbinden", (p) => { const i = p.shapes.findIndex((s) => s.id === r.contour.id); p.shapes[i] = r.contour; p.shapes = p.shapes.filter((s) => s.id === r.contour.id || !ids.has(s.id)); });
        this.ctx.editor.select(r.contour.id);
        this.ctx.afterCreate();
        return null;
      },
      onCancel: this.cancelToSelect,
    });
  }
}

/** Versetzen: Parallele zu einer Linie oder Form */
export class OffsetTool extends PickTool {
  protected title = "Versetzen";
  protected pickText = "Linie oder Form antippen, zu der eine Parallele entstehen soll";
  private side: 1 | -1 = 1;
  protected accepts(it: Item): string | null { return it.kind === "contour" ? null : "Versetzen geht mit Linien, Bögen, Kreisen und Konturen."; }
  private get c(): Contour | null { return (this.items()[0] as Contour | undefined) ?? null; }
  onUp(w: Point, e: PointerEvent): void {
    const pick = this.phase === "pick";
    super.onUp(w, e);
    if (pick && this.items().length) this.next(); // eine Form genügt
  }
  protected start(): void {
    const c = this.c!;
    if (this.ctx.editor.selected.length > 1) this.ctx.editor.select(c.id);
    // geschlossene Form: zuerst nach innen
    this.side = c.closed ? this.inner(c) : 1;
    this.ctx.setHint("Versetzen: Abstand eintragen und auf die Seite tippen, auf der die Parallele liegen soll.");
    this.ctx.pop.open({
      id: "offset", title: "Versetzen", status: "Abstand eintragen, Seite antippen",
      fields: [{ id: "d", label: "Abstand", kind: "length" }, { id: "side", label: "Seite", kind: "select", value: c.closed ? "in" : "1", options: c.closed ? [["in", "nach innen"], ["out", "nach außen"]] : [["1", "links der Linie"], ["-1", "rechts der Linie"]] }],
      onInput: (v) => { this.side = c.closed ? ((v.side === "in" ? 1 : -1) * this.inner(c)) as 1 | -1 : v.side === "1" ? 1 : -1; this.preview(v); },
      onOk: (v) => this.apply(v), onCancel: this.cancelToSelect,
    });
  }
  private inner(c: Contour): 1 | -1 {
    const pts = flatPoints(c);
    let a = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; });
    return a >= 0 ? 1 : -1;
  }
  private preview(v: PopValues): void {
    const d = num(v, "d"), c = this.c, r = d && c ? offsetContour(c, d, this.side) : null;
    this.ctx.ghost = r?.ok ? [r.contour] : [];
    this.ctx.pop.error(r && !r.ok ? r.error : "");
    this.ctx.requestRender();
  }
  protected tap(_p: Point, raw: Point): void {
    const c = this.c;
    if (!c) return;
    this.side = sideOf(c, raw);
    this.ctx.pop.set("side", c.closed ? (this.side === this.inner(c) ? "in" : "out") : String(this.side));
    this.preview(this.ctx.pop.read().values);
  }
  private apply(v: PopValues): string | null {
    const d = num(v, "d"), c = this.c;
    if (!d || !c) return "Bitte den Abstand eintragen.";
    const r = offsetContour(c, d, this.side);
    if (!r.ok) return r.error;
    if (this.ctx.construction) r.contour.construction = true;
    this.ctx.ghost = [];
    this.ctx.editor.commit("Versetzen", (p) => p.shapes.push(r.contour));
    this.ctx.editor.select(r.contour.id);
    this.ctx.afterCreate();
    return null;
  }
}
