/**
 * Sehr viele Wände, Türen und Fenster zeichnen: statt eines Elements je Wand nur wenige große Pfade, nichts außerhalb des
 * Bildes, und winzige Türen ohne Türblatt. So lassen sich auch Pläne mit zehntausenden Wänden flüssig bewegen.
 */
import { svgEl } from "../canvas";
import type { Point } from "../viewport";
import { openingGeo, openingSize, outlineOf } from "./building";
import { drawElement, wallHatch, type DrawCtx } from "./draw";
import type { PlanElement, Wall } from "./model";

/** ab so vielen Gebäudeelementen wird zusammengefasst (darunter bleibt alles wie bisher) */
export const MANY = 600;
/** Rand um das Bild, der mitgezeichnet wird: beim Verschieben ist dort schon etwas zu sehen */
const MARGIN = 0.6;
/** Türen und Fenster schmaler als so viele Bildpunkte nur als Fläche */
const TINY = 12;

export const isMany = (page: { elements: PlanElement[] }): boolean => {
  let n = 0;
  for (const e of page.elements) if ((e.type === "wall" || e.type === "opening") && ++n > MANY) return true;
  return false;
};
export const wallMap = (elements: PlanElement[]): Map<string, Wall> => new Map(elements.filter((e): e is Wall => e.type === "wall").map((w) => [w.id, w]));

export function drawMany(g: SVGGElement, list: PlanElement[], c: DrawCtx): void {
  const { vp } = c, mx = vp.width * MARGIN, my = vp.height * MARGIN, walls = c.walls ?? wallMap(c.page.elements);
  const off = (S: Point[]) => S.every((q) => q.x < -mx) || S.every((q) => q.x > vp.width + mx) || S.every((q) => q.y < -my) || S.every((q) => q.y > vp.height + my);
  const d = (S: Point[]) => "M" + S.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("L") + "Z";
  const paths = { halo: [] as string[], full: [] as string[], open: [] as string[], auto: [] as string[], door: [] as string[], window: [] as string[] };
  const single: PlanElement[] = [];
  for (const e of list) {
    if (e.type === "wall") {
      const S = outlineOf(e).map((q) => vp.toScreen(q));
      if (off(S)) continue;
      const p = d(S);
      if (c.isSelected(e.id)) paths.halo.push(p);
      paths[e.auto ? "auto" : e.height ? "full" : "open"].push(p);
    } else if (e.type === "opening") {
      const w = openingSize(e).width, a = vp.toScreen(e.at), r = w * vp.scale * 1.5 + 60;
      if (a.x < -mx - r || a.x > vp.width + mx + r || a.y < -my - r || a.y > vp.height + my + r) continue;
      if (w * vp.scale >= TINY || c.isSelected(e.id)) { single.push(e); continue; }
      const wall = walls.get(e.wallId), o = wall && openingGeo(e, wall);
      if (o) paths[e.kind].push(d(o.rect.map((q) => vp.toScreen(q))));
    } else single.push(e);
  }
  const put = (p: string[], a: Record<string, string | number>) => { if (p.length) g.append(svgEl("path", { d: p.join(""), ...a })); };
  // weit weg sieht man die Schraffur nicht, sie kostet aber am meisten Zeit
  const far = vp.scale * 240 < 9;
  const wall = { fill: far ? "#7d8492" : wallHatch(g), stroke: "#3d4450", "stroke-width": far ? 0.6 : 1.5, "shape-rendering": far ? "optimizeSpeed" : "auto", class: "pl-wall" };
  put(paths.halo, { class: "pl-sel-halo" });
  put(paths.full, wall);
  put(paths.open, { ...wall, "stroke-dasharray": "6 4" });
  put(paths.auto, { ...wall, "stroke-dasharray": "6 4", opacity: 0.55 });
  put(paths.door, { fill: "#fff", class: "pl-door" });
  put(paths.window, { fill: "#e3f1ff", stroke: "#1e6fd0", "stroke-width": 0.75, class: "pl-window" });
  for (const e of single) drawElement(g, e, { ...c, walls });
}
