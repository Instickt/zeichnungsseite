/** Zeichnet die Bauteile der Planung auf die Zeichenfläche (Bildschirmkoordinaten). */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { FITTING_SHORT, bendCorners, manualBendAt, placeholderDevice, fittingSizeMm, PLACEHOLDER_PIPE_MM, autoLabel, deviceWorldSize, ductPlaceholder, ductPlanWidth, polylineLength, twinOf } from "./elements";
import type { Ceiling, Device, Duct, Fitting, Flow, Note, Opening, PlanElement, PlanPage, Pipe, Wall } from "./model";
import { levelOfElement } from "./levels";
import { shortSize } from "./lineSizes";
import { drawEl, type ElView } from "../elektro/draw";
import { flowOf, networkOf, type Network } from "./network";
import { roofText, stripOf, type Slope } from "./roof";
import { CEILING_COLOR, doorLeaf, openingGeo, openingSize, outlineOf } from "./building";

export interface DrawCtx {
  /** Elektro: heller Untergrund (Grundriss, Papier) und gerechneter Stand des Blatts */
  light?: boolean;
  el?: ElView | null;
  vp: Viewport;
  page: PlanPage;
  /** Wände nach Kennung (einmal je Zeichnung), damit Türen und Fenster ihre Wand nicht jedes Mal suchen */
  walls?: Map<string, Wall>;
  /** ist das Element ausgewählt (einzeln oder per Rahmen/Strg)? */
  isSelected: (id: string) => boolean;
  /** Leitungsnetz des ganzen Blatts (einmal je Zeichnung berechnet) */
  net?: Network;
  /** Fließrichtung zeigen (Standard: ja) */
  flow?: boolean;
  /** Länge (Welt) als Text */
  len: (world: number) => string;
  /** Maß in mm als Zahl mit Einheit der Anzeige */
  fmt: (mm: number) => string;
}

const pts = (vp: Viewport, p: Point[]) => p.map((q) => vp.toScreen(q));

/** Linienzug seitlich versetzen (Bildschirm-px, links in Zeichenrichtung positiv), mit Gehrung an den Ecken. */
export function offsetPolyline(S: Point[], d: number): Point[] {
  if (!d || S.length < 2) return S;
  const nrm = (a: Point, b: Point) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.y - a.y) / l, y: -(b.x - a.x) / l }; };
  return S.map((p, i) => {
    const n1 = i > 0 ? nrm(S[i - 1], p) : null, n2 = i < S.length - 1 ? nrm(p, S[i + 1]) : null;
    if (!n1) return { x: p.x + n2!.x * d, y: p.y + n2!.y * d };
    if (!n2) return { x: p.x + n1.x * d, y: p.y + n1.y * d };
    const mx = n1.x + n2.x, my = n1.y + n2.y, ml = Math.hypot(mx, my);
    if (ml < 1e-6) return { x: p.x + n1.x * d, y: p.y + n1.y * d };
    const cos = (mx / ml) * n1.x + (my / ml) * n1.y;
    const k = d / Math.max(cos, 0.3);
    return { x: p.x + (mx / ml) * k, y: p.y + (my / ml) * k };
  });
}
/** Abstand der Leitungen im Bündel (Bildschirmpunkte): eng, aber noch unterscheidbar */
export const LANE_PX = 5;
/** Leitung auf dem Bildschirm, im Bündel auf ihrer Spur */
export const lineScreen = (vp: Viewport, e: Pipe | Duct): Point[] => offsetPolyline(e.points.map((q) => vp.toScreen(q)), (e.lane ?? 0) * LANE_PX);
/** Strichbreite einer Leitung in px: maßstäblich (eingetragenes Maß oder Platzhalter), aber nie dünner als eine Linie */
export function lineWidthPx(e: Pipe | Duct, c: DrawCtx): number {
  if (e.type === "duct") {
    const w = ductPlanWidth(e);
    return c.page.calibration ? Math.max((w ?? ductPlaceholder(e)) * c.vp.scale, 3) : 12;
  }
  const base = e.kind === "kondensat" ? 2.5 : e.kind === "fussboden" ? 1.4 : 3.5;
  // im Bündel schlank zeichnen, damit die Leitungen eng nebeneinander passen
  const sw = e.bundle ? Math.min(base, 3) : c.page.calibration ? Math.max(base, (e.diameter ?? PLACEHOLDER_PIPE_MM) * c.vp.scale) : base;
  return e.kind === "elektro" ? Math.min(sw, 3) : sw;
}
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

/** Pfeile in Fließrichtung: gefüllt = eingetragen, hohl = aus dem Leitungsnetz berechnet */
function flowArrows(g: SVGGElement, S: Point[], flow: Flow, color: string, auto = false): void {
  if (flow === "none") return;
  for (let i = 1; i < S.length; i++) {
    let a = S[i - 1], b = S[i];
    if (flow === "backward") [a, b] = [b, a];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 40) continue;
    const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
    // auf langen Stücken neben der Beschriftung, die in der Mitte steht
    const k = l > 220 ? (flow === "backward" ? 0.7 : 0.3) : 0.5;
    const m = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    const tip = { x: m.x + ux * 8, y: m.y + uy * 8 };
    const p1 = { x: m.x - ux * 6 - uy * 6, y: m.y - uy * 6 + ux * 6 };
    const p2 = { x: m.x - ux * 6 + uy * 6, y: m.y - uy * 6 - ux * 6 };
    g.append(svgEl("polygon", { points: attr([tip, p1, p2]), fill: auto ? "#fff" : color, stroke: auto ? color : "#fff", "stroke-width": auto ? 1.6 : 1, class: auto ? "pl-flow pl-flow-auto" : "pl-flow" }));
  }
}

function label(g: SVGGElement, S: Point[], text: string, color: string, off: number): void {
  if (S.length < 2) return;
  const L = labelAt(S, off);
  const t = svgEl("text", { x: L.x, y: L.y, class: "pl-label pl-elabel", style: `fill:${color}`, "text-anchor": "middle", "dominant-baseline": "middle", transform: `rotate(${L.angle.toFixed(1)} ${L.x.toFixed(1)} ${L.y.toFixed(1)})` });
  t.textContent = shortSize(text);
  g.append(t);
}

/** „Doppelleitung 1/4" + 3/8"“, ohne Maße nur der Name */
function twinLabel(a: Pipe, b: Pipe): string {
  const [fl, sg] = a.kind === "kaelte-saug" ? [b, a] : [a, b];
  return fl.dimension && sg.dimension ? `Doppelleitung ${fl.dimension} + ${sg.dimension}` : "Doppelleitung";
}
function drawPipe(g: SVGGElement, e: Pipe, c: DrawCtx): void {
  const S = lineScreen(c.vp, e);
  const sel = c.isSelected(e.id);
  if (sel) g.append(svgEl("polyline", { points: attr(S), class: "pl-sel-halo" }));
  g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-width": lineWidthPx(e, c), fill: "none", "stroke-dasharray": e.kind === "kondensat" ? "10 5" : e.kind === "elektro" ? "3 4" : "none", "stroke-linejoin": "round", "stroke-linecap": "round", class: "pl-pipe", "data-id": e.id }));
  // Heizrohr im Boden: ruhige Linie, warm und kühl sieht man an der Farbe. Beschriftet wird nur, was der Nutzer einträgt
  if (e.kind === "fussboden") { if (e.label) label(g, S, e.label, e.color, 12); return; }
  const f = flowOf(c.net ?? networkOf(c.page), e);
  if (c.flow !== false) flowArrows(g, S, f.flow, e.color, f.auto);
  // Bündel: nur die Leitung in der Mitte bzw. die erste bekommt die Beschriftung, die anderen ihr Kürzel
  const twin = e.label ? null : twinOf(c.page.elements, e);
  // Leitung mit senkrechtem Stück: Die Beschriftung steht nur am längsten Teil, sonst liegt dreimal das Gleiche übereinander
  const len = polylineLength(e.points), own = (o: PlanElement | undefined): o is Pipe => o?.type === "pipe" && o.kind === e.kind && o.dimension === e.dimension && levelOfElement(c.page, o).id === levelOfElement(c.page, e).id;
  const short = (seen: Set<string>, x: Pipe): boolean => c.page.elements.some((o) => { if (seen.has(o.id) || !own(o) || !(o.join?.id === x.id || x.join?.id === o.id) || !(o.slope || x.slope)) return false; seen.add(o.id); return polylineLength(o.points) > len || short(seen, o); });
  if ((!e.bundle || !e.lane) && (e.label || !(e.slope || e.join || e.bundle) || !short(new Set([e.id]), e))) label(g, S, twin ? twinLabel(e, twin) : e.label || autoLabel(e, c.fmt), e.color, 12 + (twin ? 5 : Math.abs(e.lane ?? 0) * LANE_PX));
  drawRiders(g, e, c);
}

/** Eigene Leitungen, die neben dieser weiterlaufen: je Innengerät ein Strich mehr, dazu die Anzahl */
function drawRiders(g: SVGGElement, e: Pipe, c: DrawCtx): void {
  const list = (c.net ?? networkOf(c.page)).riders.get(e.id);
  if (!list?.length) return;
  const outer = Math.max(e.lane ?? 0, ...c.page.elements.map((x) => (x.type === "pipe" && e.bundle && x.bundle === e.bundle ? x.lane ?? 0 : 0)));
  list.forEach(({ line, points }, i) => {
    const up = points[0].f <= points[points.length - 1].f ? 1 : -1;
    g.append(svgEl("polyline", { points: attr(offsetPolyline(pts(c.vp, points), up * (outer + 1 + i) * LANE_PX)), stroke: line.color, "stroke-width": 3, fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round", class: "pl-rider", "data-rider": line.id }));
  });
  const last = list.reduce((a, b) => (polyLen(b.points) < polyLen(a.points) ? b : a));
  label(g, pts(c.vp, last.points), `${list.length + 1} Klimaleitungen`, e.color, -((outer + list.length) * LANE_PX + 13));
}
const polyLen = (P: Point[]): number => P.reduce((s, p, i) => (i ? s + Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) : 0), 0);

function drawDuct(g: SVGGElement, e: Duct, c: DrawCtx): void {
  const w = ductPlanWidth(e);
  // maßstäblich, wenn Maßstab und Breite bekannt; sonst feste Breite mit gestrichelter Kante
  const known = w !== null && c.page.calibration !== null;
  // Kabelkanal im Bündel ohne eingetragene Breite: umschließt die Leitungen eng
  let lanes: number[] | null = null;
  if (e.medium === "kabel" && e.bundle && !known) {
    lanes = c.page.elements.filter((x) => (x.type === "pipe" || x.type === "duct") && x.bundle === e.bundle && x.id !== e.id && x.level === e.level).map((x) => (x as Pipe).lane ?? 0);
    if (!lanes.length) lanes = null;
    else {
      const net = c.net ?? networkOf(c.page), more = Math.max(0, ...c.page.elements.map((x) => (x.type === "pipe" && x.bundle === e.bundle ? net.riders.get(x.id)?.length ?? 0 : 0)));
      if (more) lanes.push(Math.max(0, ...lanes) + more);
    }
  }
  const mid = lanes ? ((Math.min(...lanes) + Math.max(...lanes)) / 2) * LANE_PX : (e.lane ?? 0) * LANE_PX;
  const S = offsetPolyline(pts(c.vp, e.points), mid);
  const sel = c.isSelected(e.id);
  // Luftkanäle: Ecken rund wie ein Bogen, Kabelkanal eckig
  const join = e.medium === "kabel" ? "miter" : "round";
  // ohne eingetragene Breite: Platzhalterbreite maßstäblich (gestrichelt), damit der Kanal beim Zoomen mitwächst
  const px = lanes ? (Math.max(...lanes) - Math.min(...lanes)) * LANE_PX + 9 : known ? Math.max(w! * c.vp.scale, 3) : c.page.calibration ? Math.max(ductPlaceholder(e) * c.vp.scale, 3) : 12;
  if (sel) g.append(svgEl("polyline", { points: attr(S), class: "pl-sel-halo", "stroke-width": px + 10 }));
  g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-opacity": 0.28, "stroke-width": px, fill: "none", "stroke-linejoin": join, "stroke-linecap": "butt", class: "pl-duct", "data-id": e.id }));
  // Kanten als dünne Linien: zweite, schmalere Linie in Weiß ergibt die Kontur
  if (px > 6) {
    g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-width": px, fill: "none", "stroke-linejoin": join, "stroke-linecap": "butt", "stroke-opacity": 0.9, class: "pl-duct-edge" }));
    g.append(svgEl("polyline", { points: attr(S), stroke: "#ffffff", "stroke-opacity": 0.75, "stroke-width": px - 3, fill: "none", "stroke-linejoin": join, "stroke-linecap": "butt", "stroke-dasharray": known || lanes ? "none" : "6 4" }));
  }
  if (!lanes) g.append(svgEl("polyline", { points: attr(S), stroke: e.color, "stroke-width": 1, "stroke-dasharray": e.medium === "kabel" ? "3 3" : "14 4 3 4", fill: "none" }));
  if (e.medium !== "kabel" && c.flow !== false) { const f = flowOf(c.net ?? networkOf(c.page), e); flowArrows(g, S, f.flow, e.color, f.auto); }
  // Richtungswechsel: automatisch ein Bogen (zählt auch in der Stückliste), außer dort sitzt schon ein Bogen von Hand
  if (e.medium !== "kabel") for (const k of bendCorners(e.points)) {
    if (manualBendAt(c.page.elements, k.at, e.level)) continue;
    const A = S[k.i - 1], B = S[k.i], C = S[k.i + 1];
    if (!A || !B || !C) continue;
    const r = Math.min(Math.max(px * 1.2, 14), Math.hypot(A.x - B.x, A.y - B.y) / 2, Math.hypot(C.x - B.x, C.y - B.y) / 2);
    const u = (P: Point) => { const l = Math.hypot(P.x - B.x, P.y - B.y) || 1; return { x: B.x + ((P.x - B.x) / l) * r, y: B.y + ((P.y - B.y) / l) * r }; };
    const P1 = u(A), P2 = u(C);
    const d = `M${P1.x.toFixed(1)} ${P1.y.toFixed(1)} Q${B.x.toFixed(1)} ${B.y.toFixed(1)} ${P2.x.toFixed(1)} ${P2.y.toFixed(1)}`;
    g.append(svgEl("path", { d, stroke: "#fff", "stroke-width": 7, fill: "none" }));
    g.append(svgEl("path", { d, stroke: e.color, "stroke-width": 3.5, fill: "none", class: "pl-auto-bend", "data-bend": `${e.id}|${k.i}` }));
    for (const P of [P1, P2]) g.append(svgEl("circle", { cx: P.x, cy: P.y, r: 3, fill: e.color, stroke: "#fff", "stroke-width": 1.2 }));
    // Beschriftung außen an der Ecke
    const n1 = { x: (A.x - B.x) / (Math.hypot(A.x - B.x, A.y - B.y) || 1), y: (A.y - B.y) / (Math.hypot(A.x - B.x, A.y - B.y) || 1) };
    const n2 = { x: (C.x - B.x) / (Math.hypot(C.x - B.x, C.y - B.y) || 1), y: (C.y - B.y) / (Math.hypot(C.x - B.x, C.y - B.y) || 1) };
    const o = { x: -(n1.x + n2.x), y: -(n1.y + n2.y) }, ol = Math.hypot(o.x, o.y) || 1;
    const T = { x: B.x + (o.x / ol) * (px / 2 + 16), y: B.y + (o.y / ol) * (px / 2 + 16) };
    const t = svgEl("text", { x: T.x, y: T.y, class: "pl-label pl-bend-tag", style: `fill:${e.color}`, "text-anchor": o.x < -0.2 ? "end" : o.x > 0.2 ? "start" : "middle", "dominant-baseline": "middle" });
    t.textContent = `Bogen ${k.angle}°`;
    g.append(t);
  }
  label(g, S, e.label || autoLabel(e, c.fmt), e.color, px / 2 + 10);
}

function drawFitting(g: SVGGElement, e: Fitting, c: DrawCtx): void {
  const P = c.vp.toScreen(e.at);
  const sel = c.isSelected(e.id);
  const f = fittingScale(c, e);
  const grp = svgEl("g", { transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)}) rotate(${-e.rotation}) scale(${f.toFixed(4)})`, class: "pl-fitting", "data-id": e.id });
  const st = { stroke: e.color, "stroke-width": 3, fill: "#fff", "vector-effect": "non-scaling-stroke" };
  if (sel) grp.append(svgEl("circle", { r: 22, class: "pl-sel-halo-fill" }));
  if (e.kind === "bogen") grp.append(svgEl("path", { d: "M-14 14 V0 A14 14 0 0 1 0 -14 H14", ...st, fill: "none" }));
  // Abgänge wie in fittingPorts(): Hauptrichtung +x, links = oben (Bildschirm)
  else if (e.kind === "abzweig") grp.append(svgEl("path", { d: e.side === "rechts" ? "M-16 0 H16 M0 0 V16" : "M-16 0 H16 M0 0 V-16", ...st, fill: "none" }));
  else if (e.kind === "t-stueck") grp.append(svgEl("path", { d: "M-16 0 H0 M0 -16 V16", ...st, fill: "none" }));
  else if (e.kind === "kreuz") grp.append(svgEl("path", { d: "M-16 0 H16 M0 -16 V16", ...st, fill: "none" }));
  else if (e.kind === "hosenstueck") grp.append(svgEl("path", { d: "M-16 0 H0 L11 -11 M0 0 L11 11", ...st, fill: "none" }));
  else if (e.kind === "verbinder") grp.append(svgEl("path", { d: "M-16 0 H16 M-5 -8 V8 M5 -8 V8", ...st, fill: "none" }));
  else if (e.kind === "endkappe") grp.append(svgEl("path", { d: "M-16 0 H0 M0 -9 V9 M0 -9 H-6 M0 9 H-6", ...st, fill: "none" }));
  else if (e.kind === "uebergang" || e.kind === "reduzierung") grp.append(svgEl("polygon", { points: "-16,-10 16,-5 16,5 -16,10", ...st }));
  else if (e.kind === "erweiterung") grp.append(svgEl("polygon", { points: "-16,-5 16,-10 16,10 -16,5", ...st }));
  else grp.append(svgEl("rect", { x: -16, y: -6, width: 32, height: 12, ...st }));
  grp.append(svgEl("circle", { r: 2.5, fill: e.color }));
  g.append(grp);
  const t = svgEl("text", { x: P.x + 20 * f, y: P.y + (e.label === "Abzweigsatz" ? 34 : -16) * f, class: "pl-label pl-elabel", style: `fill:${e.color}` });
  t.textContent = (e.label === "Abzweigsatz" && e.dimension) || e.label || [FITTING_SHORT[e.kind] + (e.kind === "abzweig" && e.side ? ` ${e.side}` : ""), e.angle, e.dimension].filter(Boolean).join(" ");
  g.append(t);
}

/** Vergrößerung des Formteil-Symbols (32 px Grundgröße): mit Maßstab maßstäblich, sonst 1. */
export function fittingScale(c: { vp: Viewport; page: PlanPage }, e?: Fitting): number {
  if (!c.page.calibration) return 1;
  return Math.min(Math.max((fittingSizeMm(e) * c.vp.scale) / 32, e?.pipeKind ? 0.75 : 0.3), 40);
}

/** Symbolgröße auf dem Bildschirm (px) – maßstäblich, wenn Maße und Maßstab bekannt. */
export function deviceScreenSize(e: Device, c: { vp: Viewport; page: PlanPage }): { w: number; h: number; known: boolean } {
  const ws = deviceWorldSize(e, c.page.calibration !== null);
  if (ws) return { w: Math.max(ws.w * c.vp.scale, 8), h: Math.max(ws.h * c.vp.scale, 8), known: true };
  if (c.page.calibration) {
    // Größe noch offen: Platzhaltergröße maßstäblich (gestrichelt), wächst beim Zoomen mit
    const ph = placeholderDevice(e);
    return { w: Math.max(ph.w * c.vp.scale, 8), h: Math.max(ph.h * c.vp.scale, 8), known: false };
  }
  if (e.kind === "kondensatpumpe") return { w: 24, h: 24, known: false };
  if (e.kind === "truhengeraet") return { w: 56, h: 20, known: false };
  return e.kind === "wandgeraet" ? { w: 56, h: 22, known: false } : e.kind === "kassette" ? { w: 40, h: 40, known: false } : { w: 50, h: 34, known: false };
}

/** Gerätesymbol in lokalen Koordinaten (Mitte 0,0). */
export function deviceGlyph(e: Device, w: number, h: number, known: boolean): SVGElement[] {
  const st = { stroke: e.color, "stroke-width": 2, fill: "none" };
  if (e.part) return [svgEl("rect", { x: -w / 2, y: -h / 2, width: w, height: h, fill: "#fff", "fill-opacity": 0.01, stroke: "none" }), svgEl("polygon", { points: e.part.hull.map(([x, y]) => `${(x * w).toFixed(1)},${(-y * h).toFixed(1)}`).join(" "), fill: "#fff", "fill-opacity": 0.9, stroke: e.color, "stroke-width": 2.5, "stroke-linejoin": "round" }), svgEl("path", { d: `M${-w * 0.12} ${h * 0.3}L0 ${h * 0.42}L${w * 0.12} ${h * 0.3}`, ...st, "stroke-width": 1.5 })];
  const out: SVGElement[] = [svgEl("rect", { x: -w / 2, y: -h / 2, width: w, height: h, fill: "#fff", "fill-opacity": 0.9, stroke: e.color, "stroke-width": 2.5, "stroke-dasharray": known ? "none" : "5 3" })];
  const m = Math.min(w, h);
  if (e.kind === "aussengeraet" || e.kind === "aussengeraet-gross") {
    const r = m * 0.36;
    for (const cx of e.kind === "aussengeraet" ? [0] : [-w * 0.24, w * 0.24]) {
      out.push(svgEl("circle", { cx, r, ...st }));
      for (let k = 0; k < 3; k++) {
        const a = (k * 2 * Math.PI) / 3;
        out.push(svgEl("line", { x1: cx, y1: 0, x2: cx + Math.cos(a) * r * 0.85, y2: Math.sin(a) * r * 0.85, ...st }));
      }
    }
  } else if (e.kind === "einweg-kassette") {
    out.push(svgEl("rect", { x: -w * 0.4, y: h * 0.18, width: w * 0.8, height: h * 0.16, ...st, "stroke-width": 1.5 }), svgEl("rect", { x: -w * 0.4, y: -h * 0.34, width: w * 0.8, height: h * 0.36, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "deckengeraet") {
    out.push(svgEl("path", { d: `M${-w * 0.42} ${h * 0.34}H${w * 0.42}M${-w * 0.42} ${h * 0.24}H${w * 0.42}`, ...st, "stroke-width": 1.5 }), svgEl("rect", { x: -w * 0.4, y: -h * 0.36, width: w * 0.8, height: h * 0.34, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "kanalgeraet") {
    out.push(svgEl("path", { d: `M${-w * 0.36} ${h / 2}V${h * 0.3}H${w * 0.36}V${h / 2}M${-w * 0.36} ${-h / 2}V${-h * 0.3}H${w * 0.36}V${-h / 2}M0 ${-h * 0.18}V${h * 0.18}M${-m * 0.1} ${h * 0.06}L0 ${h * 0.18}L${m * 0.1} ${h * 0.06}`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "standgeraet") {
    out.push(svgEl("rect", { x: -w * 0.36, y: h * 0.16, width: w * 0.72, height: h * 0.18, ...st, "stroke-width": 1.5 }), svgEl("circle", { cy: -h * 0.12, r: m * 0.14, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "verteiler") {
    out.push(svgEl("path", { d: `M${-w / 2} 0H${-w * 0.1}M${-w * 0.1} ${-h * 0.3}V${h * 0.3}M${-w * 0.1} ${-h * 0.3}H${w / 2}M${-w * 0.1} 0H${w / 2}M${-w * 0.1} ${h * 0.3}H${w / 2}`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "wandgeraet") {
    out.push(svgEl("line", { x1: -w / 2 + 4, y1: h / 2 - h * 0.28, x2: w / 2 - 4, y2: h / 2 - h * 0.28, ...st }));
  } else if (e.kind === "kassette") {
    const i = m * 0.22, sl = m * 0.12;
    out.push(svgEl("rect", { x: -w / 2 + i, y: -h / 2 + i, width: w - 2 * i, height: h - 2 * i, ...st, "stroke-width": 1.5 }));
    out.push(svgEl("path", { d: `M${-w / 2 + i} ${-h / 2 + sl} H${w / 2 - i} M${-w / 2 + i} ${h / 2 - sl} H${w / 2 - i} M${-w / 2 + sl} ${-h / 2 + i} V${h / 2 - i} M${w / 2 - sl} ${-h / 2 + i} V${h / 2 - i}`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "truhengeraet") {
    // Truhe am Boden: Ausblasgitter oben (kurze Lamellen), Ansaugung unten (Linie)
    const n = 5, gx = w * 0.7;
    for (let k = 0; k < n; k++) {
      const x = -gx / 2 + (gx * k) / (n - 1);
      out.push(svgEl("line", { x1: x, y1: -h / 2 + 3, x2: x, y2: -h / 2 + h * 0.42, ...st, "stroke-width": 1.5 }));
    }
    out.push(svgEl("line", { x1: -w / 2 + 4, y1: h / 2 - h * 0.25, x2: w / 2 - 4, y2: h / 2 - h * 0.25, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "kondensatpumpe") {
    // Pumpensymbol: Kreis mit Dreieck (Förderrichtung)
    const r = m * 0.36;
    out.push(svgEl("circle", { r, ...st, "stroke-width": 1.5 }));
    out.push(svgEl("path", { d: `M${-r * 0.55} ${r * 0.45} L0 ${-r * 0.6} L${r * 0.55} ${r * 0.45} Z`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "waermepumpe") {
    const r = m * 0.34;
    out.push(svgEl("circle", { r, ...st }));
    for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5; out.push(svgEl("line", { x1: 0, y1: 0, x2: Math.cos(a) * r * 0.85, y2: Math.sin(a) * r * 0.85, ...st, "stroke-width": 1.5 })); }
    out.push(svgEl("path", { d: `M${-w / 2 + 3} ${h / 2 - h * 0.1} H${w / 2 - 3}`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "pufferspeicher" || e.kind === "warmwasserspeicher" || e.kind === "ausdehnungsgefaess") {
    // von oben rund: Kreis statt Kasten
    out[0] = svgEl("circle", { r: m / 2, fill: "#fff", "fill-opacity": 0.9, stroke: e.color, "stroke-width": 2.5, "stroke-dasharray": known ? "none" : "5 3" });
    if (e.kind === "pufferspeicher") out.push(svgEl("path", { d: `M${-m * 0.3} ${-m * 0.1} H${m * 0.3} M${-m * 0.3} ${m * 0.1} H${m * 0.3}`, ...st, "stroke-width": 1.5 }));
    else if (e.kind === "warmwasserspeicher") out.push(svgEl("path", { d: `M0 ${-m * 0.28} C${m * 0.3} ${m * 0.04} ${m * 0.18} ${m * 0.26} 0 ${m * 0.26} C${-m * 0.18} ${m * 0.26} ${-m * 0.3} ${m * 0.04} 0 ${-m * 0.28} Z`, ...st, "stroke-width": 1.5 }));
    else out.push(svgEl("path", { d: `M${-m * 0.42} 0 C${-m * 0.2} ${-m * 0.2} ${m * 0.2} ${m * 0.2} ${m * 0.42} 0`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "heizkreisverteiler") {
    const n = 5; for (let k = 0; k < n; k++) { const x = -w * 0.36 + (w * 0.72 * k) / (n - 1); out.push(svgEl("line", { x1: x, y1: -h * 0.3, x2: x, y2: h * 0.3, ...st, "stroke-width": 1.5 })); }
  } else if (e.kind === "heizkoerper") {
    out.push(svgEl("line", { x1: -w / 2 + 2, y1: 0, x2: w / 2 - 2, y2: 0, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "wp-innen") {
    out.push(svgEl("path", { d: `M${-m * 0.3} ${m * 0.2} V${-m * 0.2} L0 ${m * 0.05} L${m * 0.3} ${-m * 0.2} V${m * 0.2}`, ...st, "stroke-width": 1.5 }));
  } else if (e.kind === "lueftungsgeraet") {
    out.push(svgEl("path", { d: `M${-w / 2} ${-h / 2} L${w / 2} ${h / 2} M${-w / 2} ${h / 2} L${w / 2} ${-h / 2}`, ...st, "stroke-width": 1.5 }));
  }
  return out;
}

function drawDevice(g: SVGGElement, e: Device, c: DrawCtx): void {
  const P = c.vp.toScreen(e.at);
  const sel = c.isSelected(e.id);
  const { w, h, known } = deviceScreenSize(e, c);
  const grp = svgEl("g", { transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)}) rotate(${-e.rotation})`, class: "pl-device", "data-id": e.id });
  if (sel) grp.append(svgEl("rect", { x: -w / 2 - 6, y: -h / 2 - 6, width: w + 12, height: h + 12, rx: 6, class: "pl-sel-halo-fill" }));
  grp.append(...deviceGlyph(e, w, h, known));
  g.append(grp);
  const r = Math.hypot(w, h) / 2;
  const t = svgEl("text", { x: P.x, y: P.y + r + 14, class: "pl-label pl-elabel", style: `fill:${e.color}`, "text-anchor": "middle" });
  t.textContent = [e.label, e.model, (e.units ?? 1) > 1 ? `${e.units} Innengeräte` : ""].filter(Boolean).join(" · ");
  g.append(t);
}

function drawNote(g: SVGGElement, e: Note, c: DrawCtx): void {
  const T = c.vp.toScreen(e.tip), A = c.vp.toScreen(e.at);
  const sel = c.isSelected(e.id);
  const grp = svgEl("g", { class: "pl-note", "data-id": e.id });
  const lines = (e.text || "Hinweistext eingeben").split("\n").slice(0, 12);
  const lh = 16;
  const left = A.x <= T.x; // Text links vom Pfeil: rechtsbündig
  const t = svgEl("text", { x: A.x, y: A.y - ((lines.length - 1) * lh) / 2, class: "pl-label pl-note-text" + (e.text ? "" : " pl-unknown"), style: e.text ? `fill:${e.color}` : "", "text-anchor": left ? "end" : "start", "dominant-baseline": "middle" });
  lines.forEach((ln, i) => {
    const sp = svgEl("tspan", { x: A.x, dy: i === 0 ? 0 : lh });
    sp.textContent = ln || " ";
    t.append(sp);
  });
  // Pfeil vom Text zur Spitze
  const start = { x: A.x + (left ? 4 : -4), y: A.y };
  const L = Math.hypot(T.x - start.x, T.y - start.y);
  if (sel) grp.append(svgEl("line", { x1: start.x, y1: start.y, x2: T.x, y2: T.y, class: "pl-sel-halo" }));
  if (L > 6) {
    const ux = (T.x - start.x) / L, uy = (T.y - start.y) / L;
    grp.append(svgEl("line", { x1: start.x, y1: start.y, x2: T.x - ux * 8, y2: T.y - uy * 8, stroke: e.color, "stroke-width": 2 }));
    const p1 = { x: T.x - ux * 12 - uy * 5, y: T.y - uy * 12 + ux * 5 }, p2 = { x: T.x - ux * 12 + uy * 5, y: T.y - uy * 12 - ux * 5 };
    grp.append(svgEl("polygon", { points: attr([T, p1, p2]), fill: e.color }));
  }
  grp.append(t);
  g.append(grp);
}

/** Schraffur der Wände (einmal je Zeichenfläche angelegt) */
export function wallHatch(g: SVGGElement): string {
  const svg = g.ownerSVGElement;
  const id = "pl-wall-hatch";
  if (svg && !svg.querySelector(`#${id}`)) {
    let defs = svg.querySelector("defs");
    if (!defs) { defs = svgEl("defs", {}) as SVGDefsElement; svg.prepend(defs); }
    const pat = svgEl("pattern", { id, width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
    pat.append(svgEl("rect", { width: 8, height: 8, fill: "#9aa1ad" }), svgEl("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: "#646c79", "stroke-width": 3 }));
    defs.append(pat);
  }
  return svg ? `url(#${id})` : "#9aa1ad";
}

function drawWall(g: SVGGElement, e: Wall, c: DrawCtx): void {
  const S = pts(c.vp, outlineOf(e));
  const sel = c.isSelected(e.id);
  if (sel) g.append(svgEl("polygon", { points: attr(S), class: "pl-sel-halo" }));
  g.append(svgEl("polygon", { points: attr(S), fill: wallHatch(g), stroke: "#3d4450", "stroke-width": 1.5, "stroke-dasharray": e.height && !e.auto ? "none" : "6 4", ...(e.auto ? { opacity: 0.55 } : {}), class: "pl-wall", "data-id": e.id }));
}

/** Dachschräge: Fläche unter dem Dach, gestrichelt die Linie, ab der die Decke gerade ist */
export function drawRoofs(g: SVGGElement, S: Slope[], vp: Viewport): void {
  for (const s of S) {
    const P = pts(vp, stripOf(s)), grp = svgEl("g", { class: "pl-roof", "data-wall": s.wall.id, "pointer-events": "none" });
    grp.append(svgEl("polygon", { points: attr(P), fill: "#d9724a", "fill-opacity": 0.13 }), svgEl("line", { x1: P[2].x, y1: P[2].y, x2: P[3].x, y2: P[3].y, stroke: "#d9724a", "stroke-width": 2, "stroke-dasharray": "9 6" }));
    // Pfeil: hier geht es nach oben
    const a = { x: P[0].x + (P[1].x - P[0].x) * 0.25, y: P[0].y + (P[1].y - P[0].y) * 0.25 }, b = { x: a.x + P[3].x - P[0].x, y: a.y + P[3].y - P[0].y }, l = Math.hypot(b.x - a.x, b.y - a.y), long = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y);
    if (l > 44 && long > 90) {
      const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, A = { x: a.x + u.x * 10, y: a.y + u.y * 10 }, B = { x: b.x - u.x * 10, y: b.y - u.y * 10 };
      grp.append(svgEl("path", { d: `M${A.x} ${A.y}L${B.x} ${B.y}M${B.x - u.x * 9 - u.y * 6} ${B.y - u.y * 9 + u.x * 6}L${B.x} ${B.y}L${B.x - u.x * 9 + u.y * 6} ${B.y - u.y * 9 - u.x * 6}`, stroke: "#d9724a", "stroke-width": 2, fill: "none", "stroke-linecap": "round" }));
      const c = { x: (P[0].x + P[2].x) / 2, y: (P[0].y + P[2].y) / 2 }; let turn = (Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x) * 180) / Math.PI; if (turn > 90) turn -= 180; else if (turn <= -90) turn += 180;
      const t = svgEl("text", { x: c.x, y: c.y + 4, transform: `rotate(${turn} ${c.x} ${c.y})`, fill: "#e98a63", "font-size": 13, "font-weight": 700, "text-anchor": "middle" }); t.textContent = roofText(s.wall.roof!); grp.append(t);
    }
    g.append(grp);
  }
}

function drawOpening(g: SVGGElement, e: Opening, c: DrawCtx): void {
  const wall = c.walls ? c.walls.get(e.wallId) : c.page.elements.find((x): x is Wall => x.type === "wall" && x.id === e.wallId);
  if (!wall) return;
  const geo = openingGeo(e, wall);
  if (!geo) return;
  const sel = c.isSelected(e.id);
  // Öffnung genau in Wandstärke (ohne den Überstand für die 3D-Ansicht)
  const hw = geo.width / 2, a = geo.at, n = geo.n, u = geo.u, d = geo.depth;
  const R = [{ x: a.x - u.x * hw, y: a.y - u.y * hw }, { x: a.x + u.x * hw, y: a.y + u.y * hw }, { x: a.x + u.x * hw + n.x * d, y: a.y + u.y * hw + n.y * d }, { x: a.x - u.x * hw + n.x * d, y: a.y - u.y * hw + n.y * d }];
  const S = pts(c.vp, R);
  const grp = svgEl("g", { class: `pl-opening pl-${e.kind}`, "data-id": e.id });
  if (sel) grp.append(svgEl("polygon", { points: attr(S), class: "pl-sel-halo" }));
  const placeholder = openingSize(e).placeholder;
  if (e.kind === "window") {
    grp.append(svgEl("polygon", { points: attr(S), fill: "#e3f1ff", stroke: "#1e6fd0", "stroke-width": 1.5, "stroke-dasharray": placeholder ? "5 3" : "none" }));
    const m1 = c.vp.toScreen({ x: a.x - u.x * hw + n.x * d / 2, y: a.y - u.y * hw + n.y * d / 2 }), m2 = c.vp.toScreen({ x: a.x + u.x * hw + n.x * d / 2, y: a.y + u.y * hw + n.y * d / 2 });
    grp.append(svgEl("line", { x1: m1.x, y1: m1.y, x2: m2.x, y2: m2.y, stroke: "#1e6fd0", "stroke-width": 1.5 }));
  } else {
    grp.append(svgEl("polygon", { points: attr(S), fill: "#ffffff", stroke: "#555", "stroke-width": 1 }));
    const L = doorLeaf(e, geo);
    const H = c.vp.toScreen(L.hinge), O = c.vp.toScreen(L.open), C = c.vp.toScreen(L.closed);
    const r = Math.hypot(O.x - H.x, O.y - H.y);
    // Bogen vom offenen Flügel zur Schließkante
    const cross = (O.x - H.x) * (C.y - H.y) - (O.y - H.y) * (C.x - H.x);
    grp.append(svgEl("line", { x1: H.x, y1: H.y, x2: O.x, y2: O.y, stroke: "#333", "stroke-width": 2, class: "pl-door-leaf" }));
    grp.append(svgEl("path", { d: `M${O.x.toFixed(1)} ${O.y.toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${cross > 0 ? 1 : 0} ${C.x.toFixed(1)} ${C.y.toFixed(1)}`, fill: "none", stroke: "#555", "stroke-width": 1.2, "stroke-dasharray": "4 3", class: "pl-door-swing" }));
  }
  g.append(grp);
}

function drawCeiling(g: SVGGElement, e: Ceiling, c: DrawCtx): void {
  const S = pts(c.vp, outlineOf(e));
  const sel = c.isSelected(e.id);
  if (sel) g.append(svgEl("polygon", { points: attr(S), class: "pl-sel-halo" }));
  g.append(svgEl("polygon", { points: attr(S), fill: CEILING_COLOR, "fill-opacity": 0.18, stroke: CEILING_COLOR, "stroke-width": 2.5, "stroke-dasharray": "9 5", class: "pl-ceiling", "data-id": e.id }));
}

export function drawElement(g: SVGGElement, e: PlanElement, c: DrawCtx): void {
  if (e.type === "pipe") drawPipe(g, e, c);
  else if (e.type === "duct") drawDuct(g, e, c);
  else if (e.type === "fitting") drawFitting(g, e, c);
  else if (e.type === "device") drawDevice(g, e, c);
  else if (e.type === "edev") drawEl(g, e, c);
  else if (e.type === "note") drawNote(g, e, c);
  else if (e.type === "wall") drawWall(g, e, c);
  else if (e.type === "opening") drawOpening(g, e, c);
  else if (e.type === "ceiling") drawCeiling(g, e, c);
}

export function drawHandles(g: SVGGElement, vp: Viewport, handles: Point[]): void {
  for (const h of handles) {
    const P = vp.toScreen(h);
    g.append(svgEl("circle", { cx: P.x, cy: P.y, r: 7, class: "handle" }));
  }
}
