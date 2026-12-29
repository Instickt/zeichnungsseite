/** Blick von der Seite für die Schräge: Der grüne Pfeil im Ring lässt sich mit Finger oder Maus drehen. */
import { svgEl } from "../canvas";

const W = 260, H = 132, R = 84;
export interface SideView { el: SVGElement; set: (angle: number, rise: string, roof?: RoofLine) => void }
/** Dach von der Seite: Punkte ab dem gelben Punkt (mm, `x` in Laufrichtung, `z` nach oben), `len` = Länge der Schräge */
export interface RoofLine { points: { x: number; z: number }[][]; len: number }
/** `up`: Die Leitung steigt vom gelben Punkt aus, sonst fällt sie. `turn` bekommt den Winkel zur Waagrechten in Grad (0 bis 90). */
export function sideView(up: boolean, turn: (angle: number) => void, roofed = false): SideView {
  const O = { x: 66, y: up ? H - 22 : roofed ? 40 : 22 }, k = up ? -1 : 1;
  const el = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-smart-side", id: "pl-smart-side", role: "slider", tabindex: "0", "aria-label": "Winkel der Schräge", "aria-valuemin": "0", "aria-valuemax": "85" });
  const arc = svgEl("path", { d: `M${O.x + R} ${O.y}A${R} ${R} 0 0 ${up ? 0 : 1} ${O.x} ${O.y + k * R}`, fill: "none", stroke: "#4b5563", "stroke-width": 2, "stroke-dasharray": "3 5" });
  const ticks = [30, 45, 60].map((a) => { const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180) * k; return svgEl("path", { d: `M${O.x + c * (R - 5)} ${O.y + s * (R - 5)}L${O.x + c * (R + 5)} ${O.y + s * (R + 5)}`, stroke: "#8b95a3", "stroke-width": 2 }); });
  const flat = svgEl("path", { d: `M8 ${O.y}H${O.x}`, stroke: "#ffcd1e", "stroke-width": 6, "stroke-linecap": "round" }), base = svgEl("path", { d: `M${O.x} ${O.y}H${W - 10}`, stroke: "#6b7683", "stroke-width": 1.5, "stroke-dasharray": "5 5" });
  const wedge = svgEl("path", { fill: "none", stroke: "#fff", "stroke-width": 1.5 }), pipe = svgEl("path", { stroke: "#5fd068", "stroke-width": 6, "stroke-linecap": "round", fill: "none" }), ring = svgEl("circle", { r: 15, fill: "#1c1f24", stroke: "#5fd068", "stroke-width": 3 }), tip = svgEl("path", { d: "M-6 -5L8 0L-6 5L-3 0Z", fill: "#5fd068" });
  const deg = svgEl("text", { fill: "#fff", "font-size": 15, "font-weight": 700 }), high = svgEl("text", { x: W - 10, y: up ? 18 : H - 8, fill: "#c9d0d8", "font-size": 12, "text-anchor": "end" });
  const roof = svgEl("path", { class: "pl-side-roof", fill: "none", stroke: "#d9724a", "stroke-width": 8, "stroke-linejoin": "round", "stroke-opacity": 0.9 });
  el.append(roof, arc, ...ticks, base, flat, wedge, pipe, svgEl("circle", { cx: O.x, cy: O.y, r: 7, fill: "#1c1f24", stroke: "#ffcd1e", "stroke-width": 3 }), ring, tip, deg, high);
  let now = 45, down = false;
  const at = (e: PointerEvent): number => {
    const r = el.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W - O.x, y = (((e.clientY - r.top) / r.height) * H - O.y) * k;
    return Math.max(1, Math.min(85, (Math.atan2(Math.max(0, y), Math.max(0.01, x)) * 180) / Math.PI));
  };
  el.addEventListener("pointerdown", (e) => { down = true; el.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); turn(at(e)); });
  el.addEventListener("pointermove", (e) => { if (down) { e.stopPropagation(); turn(at(e)); } });
  for (const t of ["pointerup", "pointercancel"] as const) el.addEventListener(t, () => { down = false; });
  el.addEventListener("keydown", (e) => { const d = { ArrowUp: 1, ArrowRight: -1, ArrowDown: -1, ArrowLeft: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); turn(now + d * 5); } });
  return {
    el,
    set(angle, rise, line) {
      // die Schräge ist im Bild immer gleich lang, das Dach passt sich dem Maßstab an; 4 px höher, damit die Unterkante stimmt
      roof.setAttribute("d", line ? line.points.map((P) => "M" + P.map((q) => `${(O.x + (q.x * R) / line.len).toFixed(1)} ${(O.y - (q.z * R) / line.len - 4).toFixed(1)}`).join("L")).join("") : "");
      now = angle;
      const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180) * k, x = O.x + c * R, y = O.y + s * R;
      pipe.setAttribute("d", `M${O.x + c * 9} ${O.y + s * 9}L${O.x + c * (R - 15)} ${O.y + s * (R - 15)}`);
      ring.setAttribute("cx", String(x)); ring.setAttribute("cy", String(y)); tip.setAttribute("transform", `translate(${x} ${y}) rotate(${angle * k})`);
      wedge.setAttribute("d", `M${O.x + 34} ${O.y}A34 34 0 0 ${up ? 0 : 1} ${O.x + c * 34} ${O.y + s * 34}`);
      const half = (angle * Math.PI) / 360; deg.setAttribute("x", String(O.x + Math.cos(half) * 44)); deg.setAttribute("y", String(O.y + Math.sin(half) * 44 * k + 5));
      deg.textContent = `${Math.round(angle)}°`; high.textContent = `Höhe ${rise}`;
      el.setAttribute("aria-valuenow", String(Math.round(angle)));
    },
  };
}
