/** Zeichnet das Projekt (Skizze, Konturen, Bohrungen, Auswahl) auf die Zeichenfläche. */
import { svgEl, type DrawingCanvas } from "./canvas";
import type { Editor } from "./editor";
import { edgeLength } from "./measure";
import { edgeCount, edgeEnds } from "./model";
import { signedArea } from "./geometry";
import type { Point } from "./viewport";

export function renderProject(canvas: DrawingCanvas, editor: Editor, fmt: (mm: number) => string): void {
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
      if (s.origin === "user" && s.closed) {
        // Maßbeschriftung je Kante, außen neben der Kante
        const orient = signedArea(s.points) >= 0 ? 1 : -1; // gegen Uhrzeigersinn: außen = rechts der Kante
        for (let i = 0; i < edgeCount(s); i++) {
          const [a, b] = edgeEnds(s, i);
          const A = sp(a), B = sp(b);
          const len = Math.hypot(B.x - A.x, B.y - A.y);
          if (len < 30) continue; // zu kurz zum Beschriften
          // Normale in Bildschirmkoordinaten (y nach unten) nach außen
          const nx = ((B.y - A.y) / len) * orient, ny = (-(B.x - A.x) / len) * orient;
          const vertical = Math.abs(nx) > Math.abs(ny);
          const outside = vertical ? (nx > 0 ? "start" : "end") : "middle";
          const inside = vertical ? (nx > 0 ? "end" : "start") : "middle";
          const mx = (A.x + B.x) / 2 + nx * (vertical ? 8 : 14), my = (A.y + B.y) / 2 + ny * 14;
          const ok = s.edgeStatus[i] === "confirmed";
          const t = svgEl("text", { x: mx, y: vertical ? (A.y + B.y) / 2 : my, class: `dim-label ${ok ? "dim-ok" : "dim-est"}`, "text-anchor": outside, "dominant-baseline": "middle" });
          t.textContent = (ok ? "" : "≈ ") + fmt(edgeLength(s, i));
          g.append(t);
          if (s.id === sel) {
            const n = svgEl("text", { x: (A.x + B.x) / 2 - nx * (vertical ? 8 : 12), y: (A.y + B.y) / 2 - ny * 12, class: "edge-num", "text-anchor": inside, "dominant-baseline": "middle" });
            n.textContent = `K${i + 1}`;
            g.append(n);
          }
        }
      }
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
      const ok = s.diameterStatus === "confirmed";
      const t = svgEl("text", { x: c.x + r * 0.75 + 4, y: c.y - r * 0.75 - 4, class: `dim-label ${ok ? "dim-ok" : "dim-est"}` });
      t.textContent = (ok ? "Ø " : "≈ Ø ") + fmt(s.diameter);
      g.append(t);
    }
  }
}
