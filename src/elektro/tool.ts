/** Werkzeuge im Plan: Bauteil setzen (mit Vorschau und Abständen) und Raum aufziehen */
import { svgEl } from "../canvas";
import type { PlanPage } from "../plan/model";
import type { Point, Viewport } from "../viewport";
import { drawDims, drawGhosts, elView } from "./draw";
import type { Dev, Kind } from "./model";
import { asDev, snapTo } from "./place";

export interface ToolEnv { page(): PlanPage; vp(): Viewport; render(): void; /** nur die Vorschau neu zeichnen */ over(): void; place(d: Dev): void; room(a: Point, b: Point): void; light(): boolean }
/** Was gerade gesetzt wird; die Auswahl steht im kleinen Fenster an der Zeichenfläche */
export const picked: { kind: Kind; more: Partial<Dev> } = { kind: "steckdose2", more: {} };

export class ElTool {
  hint = "An die Wand fahren und klicken. Das Bauteil rastet ein, das Kabel legt sich danach von selbst. Esc beendet das Setzen.";
  private hover: Dev | null = null;
  constructor(private env: ToolEnv) {}
  private at(w: Point): Dev | null { const v = elView(this.env.page()); return v ? asDev(picked.kind, snapTo(v.site, picked.kind, w), picked.more) : null; }
  onDown(w: Point): void { this.onMove(w); }
  onMove(w: Point): void { this.hover = this.at(w); this.env.over(); }
  onUp(w: Point): void { const d = this.at(w); this.hover = null; if (d) this.env.place(d); }
  onCancel(): void { this.hover = null; }
  overlay(g: SVGGElement): void {
    if (!this.hover) return; const c = { vp: this.env.vp(), page: this.env.page(), light: this.env.light() };
    drawGhosts(g, c, [this.hover]); drawDims(g, c, this.hover);
  }
}

export class RoomTool {
  hint = "Von einer Ecke des Raums zur gegenüberliegenden ziehen. Danach Name und Art wählen.";
  private a: Point | null = null; private b: Point | null = null;
  constructor(private env: ToolEnv, private snap: (p: Point) => Point) {}
  onDown(w: Point): void { this.a = this.b = this.snap(w); }
  onMove(w: Point): void { if (this.a) { this.b = this.snap(w); this.env.over(); } }
  onUp(w: Point): void { const a = this.a, b = this.snap(w); this.a = this.b = null; if (a && Math.abs(b.x - a.x) > 500 && Math.abs(b.y - a.y) > 500) this.env.room(a, b); else this.env.render(); }
  onCancel(): void { this.a = this.b = null; }
  overlay(g: SVGGElement): void {
    if (!this.a || !this.b) return;
    const A = this.env.vp().toScreen(this.a), B = this.env.vp().toScreen(this.b), n = (v: number) => (Math.abs(v) / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    g.append(svgEl("rect", { x: Math.min(A.x, B.x), y: Math.min(A.y, B.y), width: Math.abs(B.x - A.x), height: Math.abs(B.y - A.y), fill: "#f57c00", "fill-opacity": 0.14, stroke: "#f57c00", "stroke-width": 2 }));
    const t = svgEl("text", { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, class: "pl-live-label", "text-anchor": "middle" }); t.textContent = `${n(this.b.x - this.a.x)} × ${n(this.b.y - this.a.y)} m`; g.append(t);
  }
}
