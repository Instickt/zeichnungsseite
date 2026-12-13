/** Zeichnet das Projekt (Skizze, Konturen, Bohrungen, Auswahl) auf die Zeichenfläche. */
import { svgEl, type DrawingCanvas } from "./canvas";
import type { Editor } from "./editor";
import type { Point } from "./viewport";

export function renderProject(canvas: DrawingCanvas, editor: Editor): void {
  const g = canvas.contentLayer;
  g.replaceChildren();
  const vp = canvas.viewport;
  const sp = (p: Point) => vp.toScreen(p);
  const ptsAttr = (pts: Point[]) => pts.map((p) => { const s = sp(p); return `${s.x.toFixed(2)},${s.y.toFixed(2)}`; }).join(" ");
  const sel = editor.selection;

  // 1. Skizze (unterste Ebene, grau)
  const sketchG = svgEl("g", { class: "sketch-layer" });
  for (const st of editor.project.sketch) {
    sketchG.append(svgEl("polyline", { points: ptsAttr(st.points), class: "sketch-stroke" + (st.id === sel ? " selected" : ""), "data-id": st.id }));
  }
  g.append(sketchG);

  // 2. Geometrie
  for (const s of editor.project.shapes) {
    const cls = `shape origin-${s.origin}` + (s.id === sel ? " selected" : "");
    if (s.kind === "contour") {
      const tag = s.closed ? "polygon" : "polyline";
      g.append(svgEl(tag, { points: ptsAttr(s.points), class: cls, "data-id": s.id }));
      if (s.id === sel) {
        for (const p of s.points) {
          const q = sp(p);
          g.append(svgEl("circle", { cx: q.x, cy: q.y, r: 6, class: "handle" }));
        }
      }
    } else {
      const c = sp(s.center);
      const r = (s.diameter / 2) * vp.scale;
      g.append(svgEl("circle", { cx: c.x, cy: c.y, r, class: cls, "data-id": s.id }));
      const e = r + 6;
      g.append(svgEl("path", { d: `M${c.x - e} ${c.y}H${c.x + e}M${c.x} ${c.y - e}V${c.y + e}`, class: "centerline" }));
    }
  }
}
