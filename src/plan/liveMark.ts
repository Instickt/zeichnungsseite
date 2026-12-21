/** Gelbe Hinterlegung für neue und geänderte Bauteile (Vorschau im gemeinsamen Raum). */
import { svgEl } from "../canvas";
import type { Viewport } from "../viewport";
import { outlineOf } from "./building";
import { deviceScreenSize } from "./draw";
import type { PlanElement, PlanPage } from "./model";

const YELLOW = "#ffd400";
export function drawMark(g: SVGGElement, e: PlanElement, vp: Viewport, page: PlanPage): void {
  const at = (p: { x: number; y: number }[]) => p.map((q) => vp.toScreen(q)).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");
  const line = (points: string) => svgEl("polyline", { points, fill: "none", stroke: YELLOW, "stroke-opacity": 0.6, "stroke-width": 20, "stroke-linejoin": "round", "stroke-linecap": "round" });
  let m: SVGElement;
  if (e.type === "pipe" || e.type === "duct") m = line(at(e.points));
  else if (e.type === "measure") m = line(at([e.a, e.b]));
  else if (e.type === "note") m = line(at([e.tip, e.at]));
  else if (e.type === "wall" || e.type === "ceiling") m = svgEl("polygon", { points: at(outlineOf(e)), fill: YELLOW, "fill-opacity": 0.35, stroke: YELLOW, "stroke-width": 10, "stroke-linejoin": "round" });
  else {
    const c = vp.toScreen(e.at);
    const r = e.type === "device" ? (() => { const s = deviceScreenSize(e, { vp, page }); return Math.hypot(s.w, s.h) / 2 + 10; })() : 26;
    m = svgEl("circle", { cx: c.x, cy: c.y, r, fill: YELLOW, "fill-opacity": 0.55, stroke: YELLOW, "stroke-width": 3 });
  }
  m.setAttribute("class", "pl-fresh"); m.setAttribute("data-fresh", e.id); m.setAttribute("pointer-events", "none");
  g.append(m);
}
