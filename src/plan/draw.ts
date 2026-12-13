/** Zeichnet die Bauteile der Planung auf die Zeichenfläche (Bildschirmkoordinaten). */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { autoLabel, deviceWorldSize, ductPlanWidth } from "./elements";
import type { Device, Duct, Fitting, Flow, PlanElement, PlanPage, Pipe } from "./model";

export interface DrawCtx {
  vp: Viewport;
  page: PlanPage;
  selected: string | null;
  /** Länge (Welt) als Text */
  len: (world: number) => string;
  /** Maß in mm als Zahl mit Einheit der Anzeige */
  fmt: (mm: number) => string;
}

const pts = (vp: Viewport, p: Point[]) => p.map((q) => vp.toScreen(q));
const attr = (p: Point[]) => p.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");

/** Textposition: Mitte des längsten Abschnitts, etwas seitlich versetzt. */
function labelAt(S: Point[], off: number): { x: number; y: number; angle: number } {
  let best = 0, bi = 1;
  for (let i = 1; i < S.length; i++) {
    const l = Math.hypot(S[i].x - S[i - 1].x, S[i].y - S[i - 1].y);
    if (l > best) { best = l; bi = i; }
  }
  const a = S[bi - 1] ?? S[0], b = S[bi] ?? S[0];
  let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l;
  const sgn = ny > 0 ? -1 : 1; // Text oberhalb der Linie
  return { x: (a.x + b.x) / 2 + nx * off * sgn, y: (a.y + b.y) / 2 + ny * off * sgn, angle: ang };
}

function flowArrows(g: SVGGElement, S: Point[], flow: Flow, color: string): void {
  if (flow === "none") return;
  for (let i = 1; i < S.length; i++) {
    let a = S[i - 1], b = S[i];
    if (flow === "backward") [a, b] = [b, a];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 40) continue;
    const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const tip = { x: m.x + ux * 8, y: m.y + uy * 8 };
    const p1 = { x: m.x - ux * 6 - uy * 6, y: m.y - uy * 6 + ux * 6 };
    const p2 = { x: m.x - ux * 6 + uy * 6, y: m.y - uy * 6 - ux * 6 };
    g.append(svgEl("polygon", { points: attr([tip, p1, p2]), fill: color, stroke: "#fff", "stroke-width": 1, class: "pl-flow" }));
  }
}

function label(g: SVGGElement, S: Point[], text: string, color: string, off: number): void {
  if (S.length < 2) return;
  const L = labelAt(S, off);
  const t = svgEl("text", { x: L.x, y: L.y, class: "pl-label pl-elabel", fill: color, "text-anchor": "middle", "dominant-baseline": "middle", transform: `rotate(${L.angle.toFixed(1)} ${L.x.toFixed(1)} ${L.y.toFixed(1)})` });
  t.textContent = text;
  g.append(t);
}

function drawPipe(g: SVGGElement, e: Pipe, c: DrawCtx): void {
  const S = pts(c.vp, e.points);
  const sel = e.id === c.selected;
  if (sel) g.append(svgEl("polyline", { points: attr(S), class: "pl-sel-halo" }));
  g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-width": e.kind === "kondensat" ? 2.5 : 3.5, fill: "none", "stroke-dasharray": e.kind === "kondensat" ? "10 5" : "none", "stroke-linejoin": "round", "stroke-linecap": "round", class: "pl-pipe", "data-id": e.id }));
  flowArrows(g, S, e.flow, e.color);
  label(g, S, e.label || autoLabel(e, c.fmt), e.color, 12);
}

function drawDuct(g: SVGGElement, e: Duct, c: DrawCtx): void {
  const S = pts(c.vp, e.points);
  const sel = e.id === c.selected;
  const w = ductPlanWidth(e);
  // maßstäblich, wenn Maßstab und Breite bekannt; sonst feste Breite mit gestrichelter Kante
  const known = w !== null && c.page.calibration !== null;
  const px = known ? Math.max(w! * c.vp.scale, 3) : 12;
  if (sel) g.append(svgEl("polyline", { points: attr(S), class: "pl-sel-halo", "stroke-width": px + 10 }));
  g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-opacity": 0.28, "stroke-width": px, fill: "none", "stroke-linejoin": "miter", "stroke-linecap": "butt", class: "pl-duct", "data-id": e.id }));
  // Kanten als dünne Linien: zweite, schmalere Linie in Weiß ergibt die Kontur
  if (px > 6) {
    g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-width": px, fill: "none", "stroke-linejoin": "miter", "stroke-linecap": "butt", "stroke-opacity": 0.9, class: "pl-duct-edge" }));
    g.append(svgEl("polyline", { points: attr(S), stroke: "#ffffff", "stroke-opacity": 0.75, "stroke-width": px - 3, fill: "none", "stroke-linejoin": "miter", "stroke-linecap": "butt", "stroke-dasharray": known ? "none" : "6 4" }));
  }
  g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-width": 1, "stroke-dasharray": "14 4 3 4", fill: "none" }));
  flowArrows(g, S, e.flow, e.color);
  label(g, S, e.label || autoLabel(e, c.fmt), e.color, px / 2 + 10);
}

function drawFitting(g: SVGGElement, e: Fitting, c: DrawCtx): void {
  const P = c.vp.toScreen(e.at);
  const sel = e.id === c.selected;
  const grp = svgEl("g", { transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)}) rotate(${-e.rotation})`, class: "pl-fitting", "data-id": e.id });
  const st = { stroke: e.color, "stroke-width": 3, fill: "#fff" };
  if (sel) grp.append(svgEl("circle", { r: 22, class: "pl-sel-halo-fill" }));
  if (e.kind === "bogen") grp.append(svgEl("path", { d: "M-14 14 V0 A14 14 0 0 1 0 -14 H14", ...st, fill: "none" }));
  else if (e.kind === "abzweig") grp.append(svgEl("path", { d: "M-16 6 H16 M0 6 V-16", ...st, fill: "none" }));
  else if (e.kind === "uebergang") grp.append(svgEl("polygon", { points: "-16,-10 16,-5 16,5 -16,10", ...st }));
  else grp.append(svgEl("rect", { x: -16, y: -6, width: 32, height: 12, ...st }));
  grp.append(svgEl("circle", { r: 2.5, fill: e.color }));
  g.append(grp);
  const t = svgEl("text", { x: P.x + 20, y: P.y - 16, class: "pl-label pl-elabel", fill: e.color });
  t.textContent = e.label || [e.kind === "bogen" ? "Bogen" : e.kind === "abzweig" ? "Abzweig" : e.kind === "uebergang" ? "Übergang" : "Passstück", e.angle, e.dimension].filter(Boolean).join(" ");
  g.append(t);
}

/** Symbolgröße auf dem Bildschirm (px) – maßstäblich, wenn Maße und Maßstab bekannt. */
export function deviceScreenSize(e: Device, c: { vp: Viewport; page: PlanPage }): { w: number; h: number; known: boolean } {
  const ws = deviceWorldSize(e, c.page.calibration !== null);
  if (ws) return { w: Math.max(ws.w * c.vp.scale, 8), h: Math.max(ws.h * c.vp.scale, 8), known: true };
  return e.kind === "wandgeraet" ? { w: 56, h: 22, known: false } : e.kind === "kassette" ? { w: 40, h: 40, known: false } : { w: 50, h: 34, known: false };
}

/** Gerätesymbol in lokalen Koordinaten (Mitte 0,0). */
export function deviceGlyph(e: Device, w: number, h: number, known: boolean): SVGElement[] {
  const st = { stroke: e.color, "stroke-width": 2, fill: "none" };
  const out: SVGElement[] = [svgEl("rect", { x: -w / 2, y: -h / 2, width: w, height: h, fill: "#fff", "fill-opacity": 0.9, stroke: e.color, "stroke-width": 2.5, "stroke-dasharray": known ? "none" : "5 3" })];
  const m = Math.min(w, h);
  if (e.kind === "aussengeraet") {
    const r = m * 0.36;
    out.push(svgEl("circle", { r, ...st }));
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3;
      out.push(svgEl("line", { x1: 0, y1: 0, x2: Math.cos(a) * r * 0.85, y2: Math.sin(a) * r * 0.85, ...st }));
    }
  } else if (e.kind === "wandgeraet") {
    out.push(svgEl("line", { x1: -w / 2 + 4, y1: h / 2 - h * 0.28, x2: w / 2 - 4, y2: h / 2 - h * 0.28, ...st }));
  } else if (e.kind === "kassette") {
    const i = m * 0.22, sl = m * 0.12;
    out.push(svgEl("rect", { x: -w / 2 + i, y: -h / 2 + i, width: w - 2 * i, height: h - 2 * i, ...st, "stroke-width": 1.5 }));
    out.push(svgEl("path", { d: `M${-w / 2 + i} ${-h / 2 + sl} H${w / 2 - i} M${-w / 2 + i} ${h / 2 - sl} H${w / 2 - i} M${-w / 2 + sl} ${-h / 2 + i} V${h / 2 - i} M${w / 2 - sl} ${-h / 2 + i} V${h / 2 - i}`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "lueftungsgeraet") {
    out.push(svgEl("path", { d: `M${-w / 2} ${-h / 2} L${w / 2} ${h / 2} M${-w / 2} ${h / 2} L${w / 2} ${-h / 2}`, ...st, "stroke-width": 1.5 }));
  }
  return out;
}

function drawDevice(g: SVGGElement, e: Device, c: DrawCtx): void {
  const P = c.vp.toScreen(e.at);
  const sel = e.id === c.selected;
  const { w, h, known } = deviceScreenSize(e, c);
  const grp = svgEl("g", { transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)}) rotate(${-e.rotation})`, class: "pl-device", "data-id": e.id });
  if (sel) grp.append(svgEl("rect", { x: -w / 2 - 6, y: -h / 2 - 6, width: w + 12, height: h + 12, rx: 6, class: "pl-sel-halo-fill" }));
  grp.append(...deviceGlyph(e, w, h, known));
  g.append(grp);
  const r = Math.hypot(w, h) / 2;
  const t = svgEl("text", { x: P.x, y: P.y + r + 14, class: "pl-label pl-elabel", fill: e.color, "text-anchor": "middle" });
  t.textContent = [e.label, e.model].filter(Boolean).join(" · ");
  g.append(t);
}

export function drawElement(g: SVGGElement, e: PlanElement, c: DrawCtx): void {
  if (e.type === "pipe") drawPipe(g, e, c);
  else if (e.type === "duct") drawDuct(g, e, c);
  else if (e.type === "fitting") drawFitting(g, e, c);
  else if (e.type === "device") drawDevice(g, e, c);
}

export function drawHandles(g: SVGGElement, vp: Viewport, handles: Point[]): void {
  for (const h of handles) {
    const P = vp.toScreen(h);
    g.append(svgEl("circle", { cx: P.x, cy: P.y, r: 7, class: "handle" }));
  }
}
