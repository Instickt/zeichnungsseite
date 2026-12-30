/**
 * Zeichen des Leitungsnetzes in der Draufsicht: automatische Formteile, Kreuzungen, Höhenangaben.
 * Gemeinsam genutzt von der Zeichenfläche und vom Export.
 */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { passThroughs, type PassThrough } from "./building";
import { LANE_PX, lineScreen, lineWidthPx, offsetPolyline, type DrawCtx } from "./draw";
import { FITTING_SHORT } from "./elements";
import { shortSize } from "./lineSizes";
import { formatHeight, levelOfElement, type Line } from "./levels";
import type { PlanPage } from "./model";
import { networkOf, type AutoPart, type Crossing, type Network } from "./network";

export const PART_NAME = (k: AutoPart["kind"]): string => (k === "dose" ? "Abzweigdose" : FITTING_SHORT[k]);

/** Beschreibung eines Formteils, z. B. „T-Stück 28×1,5 / 15×1 / 28×1,5“ oder „Bogen 90°“ */
export function partText(p: AutoPart, withDims = true): string {
  const size = p.dims.length ? p.dims.map((d) => d ?? "offen") : [];
  const known = p.dims.some(Boolean);
  const same = size.length > 1 && size.every((s) => s === size[0]);
  const dims = !withDims || !known ? "" : p.kind === "reduzierung" ? size.join(" auf ") : same ? size[0] : size.join(" / ");
  return [PART_NAME(p.kind), p.angle && p.kind !== "t-stueck" ? `${p.angle}°` : "", dims].filter(Boolean).join(" ");
}

/** Lage eines Formteils auf dem Bildschirm, samt Spur im Leitungspaket */
function partScreen(p: AutoPart, vp: Viewport): Point {
  if (p.vertex !== undefined) return lineScreen(vp, p.line)[p.vertex];
  const P = vp.toScreen(p.at), lane = p.line.lane ?? 0;
  if (!lane) return P;
  const S = p.line.points.map((q) => vp.toScreen(q)), O = offsetPolyline(S, lane * LANE_PX);
  let best = 0;
  S.forEach((q, i) => { if (Math.hypot(q.x - P.x, q.y - P.y) < Math.hypot(S[best].x - P.x, S[best].y - P.y)) best = i; });
  return { x: P.x + O[best].x - S[best].x, y: P.y + O[best].y - S[best].y };
}
const unit = (a: Point, b: Point): Point => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
/** Richtung der Leitung (Bildschirm) an dieser Stelle */
function dirAt(l: Line, at: Point, vp: Viewport): Point {
  const S = l.points.map((q) => vp.toScreen(q)), P = vp.toScreen(at);
  let best = 1, bd = Infinity;
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1], b = S[i], l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((P.x - a.x) * (b.x - a.x) + (P.y - a.y) * (b.y - a.y)) / l2));
    const d = Math.hypot(a.x + (b.x - a.x) * t - P.x, a.y + (b.y - a.y) * t - P.y);
    if (d < bd) { bd = d; best = i; }
  }
  return unit(S[best - 1], S[best]);
}

export interface NetDrawOptions {
  levelId: string;
  visible: (e: Line) => boolean;
  /** Formteile und Kreuzungen beschriften (Prüfung „Leitungsnetz“) */
  labels: boolean;
}

/** Kreuzungen: Die untere Leitung wird unter der oberen unterbrochen gezeichnet. */
export function drawCrossings(g: SVGGElement, net: Network, c: DrawCtx, o: NetDrawOptions): void {
  for (const x of net.crossings) {
    if (x.levelId !== o.levelId || !x.upper || !o.visible(x.a) || !o.visible(x.b)) continue;
    const top = x.upper === x.a.id ? x.a : x.b, low = top === x.a ? x.b : x.a, seg = top === x.a ? x.segA : x.segB;
    const pack = (l: Line): Line[] => (l.bundle ? c.page.elements.filter((e): e is Line => (e.type === "pipe" || e.type === "duct") && e.bundle === l.bundle && o.visible(e) && levelOfElement(c.page, e).id === o.levelId) : [l]);
    const P = c.vp.toScreen(x.at), u = unit(c.vp.toScreen(top.points[seg]), c.vp.toScreen(top.points[seg + 1])), w = lineWidthPx(low, c);
    const half = (l: Line) => Math.abs(l.lane ?? 0) * LANE_PX + lineWidthPx(l, c) / 2;
    // schräg geschnitten: Lücke länger, damit die untere Leitung ganz unterbrochen ist
    const lu = dirAt(low, x.at, c.vp), sin = Math.max(0.35, Math.abs(u.x * lu.y - u.y * lu.x));
    const len = Math.max(w / 2, ...pack(low).map(half)) / sin + 5, wide = Math.max(...pack(top).map(half)) * 2;
    const at = (off: number, k: number): Point => ({ x: P.x + u.x * k + u.y * off, y: P.y + u.y * k - u.x * off });
    const line = (off: number, k: number, a: Record<string, string | number>) => { const A = at(off, -k), B = at(off, k); g.append(svgEl("line", { x1: A.x.toFixed(1), y1: A.y.toFixed(1), x2: B.x.toFixed(1), y2: B.y.toFixed(1), "pointer-events": "none", ...a })); };
    line(0, len, { stroke: "#fff", "stroke-width": wide + 9, class: "pl-cross-gap" });
    for (const l of pack(top).sort((a, b) => Number(a.type === "pipe") - Number(b.type === "pipe"))) {
      const lw = lineWidthPx(l, c), off = (l.lane ?? 0) * LANE_PX;
      if (l.type === "duct") { line(off, len, { stroke: l.color, "stroke-width": lw }); line(off, len, { stroke: "#fff", "stroke-width": Math.max(1, lw - 3), "stroke-opacity": 0.75 }); }
      else line(off, len, { stroke: l.color, "stroke-width": lw, "stroke-dasharray": l.kind === "kondensat" ? "10 5" : l.kind === "elektro" ? "3 4" : "none" });
    }
  }
}

/** Automatische Formteile an Rohren und Kanälen (Bögen der Kanäle zeichnet weiterhin draw.ts). */
export function drawParts(g: SVGGElement, net: Network, c: DrawCtx, o: NetDrawOptions): void {
  const placed: { x: number; y: number }[] = [];
  for (const p of net.parts) {
    if (p.levelId !== o.levelId || p.counted || p.riser || !o.visible(p.line)) continue;
    const P = partScreen(p, c.vp), w = lineWidthPx(p.line, c), col = p.line.color, r = Math.min(Math.max(w * 0.9, 4.5), 16);
    const grp = svgEl("g", { class: "pl-part", "data-part": p.key });
    const S = lineScreen(c.vp, p.line);
    if (p.kind === "bogen" && p.vertex !== undefined) {
      const A = S[p.vertex - 1], C = S[p.vertex + 1], len = Math.min(r * 2.4, Math.hypot(A.x - P.x, A.y - P.y) / 2, Math.hypot(C.x - P.x, C.y - P.y) / 2);
      const a = unit(P, A), b = unit(P, C), P1 = { x: P.x + a.x * len, y: P.y + a.y * len }, P2 = { x: P.x + b.x * len, y: P.y + b.y * len };
      for (const [Q, d] of [[P1, a], [P2, b]] as const) grp.append(tick(Q, d, w / 2 + 3.5, col));
    } else if (p.kind === "reduzierung") {
      const d = dirAt(p.line, p.at, c.vp), n = { x: -d.y, y: d.x }, L = r * 1.5, big = r * 1.15, small = r * 0.55;
      const q = (k: number, s: number) => `${(P.x + d.x * k + n.x * s).toFixed(1)},${(P.y + d.y * k + n.y * s).toFixed(1)}`;
      grp.append(svgEl("polygon", { points: [q(-L, big), q(L, small), q(L, -small), q(-L, -big)].join(" "), fill: "#fff", stroke: col, "stroke-width": 2 }));
    } else if (p.kind === "verbinder") {
      const d = dirAt(p.line, p.at, c.vp);
      for (const k of [-3, 3]) grp.append(tick({ x: P.x + d.x * k, y: P.y + d.y * k }, d, w / 2 + 3.5, col));
    } else if (p.kind === "dose") {
      grp.append(svgEl("rect", { x: P.x - 5, y: P.y - 5, width: 10, height: 10, rx: 2, fill: "#fff", stroke: col, "stroke-width": 2 }));
    } else {
      grp.append(svgEl("circle", { cx: P.x, cy: P.y, r: r + 1.5, fill: "#fff" }), svgEl("circle", { cx: P.x, cy: P.y, r, fill: col }));
    }
    g.append(grp);
    if (!o.labels || placed.some((q) => Math.hypot(q.x - P.x, q.y - P.y) < 34)) continue;
    placed.push(P);
    tag(g, { x: P.x + r + 12, y: P.y + r + 11 }, shortSize(partText(p)), col, "pl-part-tag");
  }
}
function tick(P: Point, d: Point, h: number, color: string): SVGElement {
  return svgEl("line", { x1: P.x + d.y * h, y1: P.y - d.x * h, x2: P.x - d.y * h, y2: P.y + d.x * h, stroke: color, "stroke-width": 2.2, "stroke-linecap": "round" });
}
function tag(g: SVGGElement, P: Point, text: string, color: string, cls: string, anchor = "start"): void {
  const t = svgEl("text", { x: P.x.toFixed(1), y: P.y.toFixed(1), class: `pl-label pl-elabel ${cls}`, style: `fill:${color}`, "text-anchor": anchor, "pointer-events": "none" });
  t.textContent = text;
  g.append(t);
}

/** Eingetragene Höhen an den Leitungsenden, bei Gefälle oder Steigung mit Pfeil in der Mitte. */
export function drawHeights(g: SVGGElement, c: DrawCtx, o: NetDrawOptions): void {
  for (const e of c.page.elements) {
    if ((e.type !== "pipe" && e.type !== "duct") || (e.type === "pipe" && e.kind === "fussboden") || !o.visible(e) || levelOfElement(c.page, e).id !== o.levelId) continue;
    const { start, end } = e.heights;
    if (start === null && end === null) continue;
    const S = lineScreen(c.vp, e), n = S.length - 1, off = lineWidthPx(e, c) / 2 + 9;
    const total = S.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - S[i].x, p.y - S[i].y), 0);
    if (total < 110) continue;
    const mark = (P: Point, Q: Point, h: number) => {
      // Höhenzeichen mit Zahl neben der Leitung
      const d = unit(P, Q), A = { x: P.x + d.x * 24, y: P.y + d.y * 24 }, s = Math.abs(d.x) > Math.abs(d.y) ? { x: 0, y: 1 } : { x: 1, y: 0 };
      const T = { x: A.x + s.x * off, y: A.y + s.y * off };
      tag(g, { x: T.x, y: T.y + 5 }, `▼ ${formatHeight(h)}`, "#37474f", "pl-height-tag");
    };
    if (start !== null) mark(S[0], S[1], start);
    if (end !== null && end !== start) mark(S[n], S[n - 1], end);
  }
}

const passSize = (page: PlanPage, lineId: string, gap = page.passGap): { d: number; h: number; round: boolean } | null => {
  const l = page.elements.find((e): e is Line => e.id === lineId && (e.type === "pipe" || e.type === "duct"));
  if (!l || gap === undefined || gap === null) return null;
  if (l.type === "pipe" || l.shape === "round") return l.diameter === null ? null : { d: l.diameter + 2 * gap, h: l.diameter + 2 * gap, round: true };
  return l.width === null || l.height === null ? null : { d: l.width + 2 * gap, h: l.height + 2 * gap, round: false };
};
const num = (v: number, digits = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: digits, useGrouping: false });
const passSizeText = (s: ReturnType<typeof passSize>, digits = 1): string => (!s ? "Größe offen" : s.round ? `Ø ${num(s.d, digits)} mm` : `${num(s.d, digits)} × ${num(s.h, digits)} mm`);

/** alle Leitungen an diesem Durchbruch, jede mit ihrer Größe */
export const passSizes = (page: PlanPage, p: PassThrough): { lineId: string; text: string }[] => [p.lineId, ...(p.alsoIds ?? [])].map((lineId) => ({ lineId, text: passSizeText(passSize(page, lineId)) }));

/** eingetragene Größe der Leitung oder des Kanals selbst, ohne Spalt */
export const lineSizeText = (page: PlanPage, lineId: string): string => passSizeText(passSize(page, lineId, 0), 2);

/** Durchbrüche mit fortlaufender Nummer (erst Wände, dann Decken) */
export function numberedPasses(page: PlanPage): (PassThrough & { no: number })[] {
  const all = passThroughs(page);
  return [...all.filter((p) => p.kind === "wand"), ...all.filter((p) => p.kind === "decke")].map((p, i) => ({ ...p, no: i + 1 }));
}
/** Ebene, auf der ein Durchbruch im Plan steht (die seiner Leitung) */
export const passLevel = (page: PlanPage, p: PassThrough): string => { const l = page.elements.find((e) => e.id === p.lineId); return l ? levelOfElement(page, l).id : ""; };

export function drawPasses(g: SVGGElement, c: DrawCtx, levelId: string): void {
  for (const p of numberedPasses(c.page)) {
    if (passLevel(c.page, p) !== levelId) continue;
    const P = c.vp.toScreen(p), col = "#b71c1c";
    const grp = svgEl("g", { class: "pl-pass", "data-pass": String(p.no) });
    if (p.kind === "wand") grp.append(svgEl("circle", { cx: P.x, cy: P.y, r: 11, fill: "none", stroke: col, "stroke-width": 2.5, "stroke-dasharray": "4 2.5" }));
    else grp.append(svgEl("rect", { x: P.x - 13, y: P.y - 13, width: 26, height: 26, fill: "none", stroke: col, "stroke-width": 2.5, "stroke-dasharray": "4 2.5" }));
    const text = `${p.kind === "wand" ? "WD" : "DD"} ${p.no}`;
    grp.append(svgEl("rect", { x: P.x - 20, y: P.y - 33, width: 40, height: 17, rx: 3, fill: col }));
    const t = svgEl("text", { x: P.x, y: P.y - 21, "text-anchor": "middle", style: "font:700 11px Helvetica,Arial,sans-serif;fill:#fff" });
    t.textContent = text;
    grp.append(t);
    g.append(grp);
  }
}

/**
 * Beschriftungen des Netzes ordnen: Liegt eine auf einer anderen, rückt sie daneben. Findet sich kein Platz, entfällt
 * sie im Plan (sie steht weiter in der Übersicht); die Angabe zur Steigleitung bleibt immer stehen.
 */
export function tidyLabels(g: SVGGElement): void {
  type Box = { x: number; y: number; w: number; h: number; text: string };
  const num = (t: Element, k: string) => Number(t.getAttribute(k) ?? 0);
  const boxOf = (t: Element, x = num(t, "x"), y = num(t, "y")): Box => {
    const text = t.textContent ?? "", w = text.length * 6.7, a = t.getAttribute("text-anchor");
    const left = a === "middle" ? x - w / 2 : a === "end" ? x - w : x, mid = t.getAttribute("dominant-baseline") === "middle" ? y : y - 4;
    const turned = /rotate\((-?[\d.]+)/.exec(t.getAttribute("transform") ?? "");
    return turned && Math.abs(Math.sin((Number(turned[1]) * Math.PI) / 180)) > 0.7 ? { x: x - 7, y: y - w / 2, w: 14, h: w, text } : { x: left, y: mid - 7, w, h: 14, text };
  };
  const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const mine = (t: Element) => t.matches(".pl-part-tag, .pl-height-tag, .pl-riser-tag");
  const all = [...g.querySelectorAll("text.pl-label")].filter((t) => !t.closest(".pl-level-ghost"));
  const taken = all.filter((t) => !mine(t)).map((t) => boxOf(t));
  for (const r of g.querySelectorAll(".pl-pass rect")) if (num(r, "height") < 20) taken.push({ x: num(r, "x"), y: num(r, "y"), w: num(r, "width"), h: num(r, "height"), text: "" });
  for (const m of g.querySelectorAll(".pl-cross-open circle")) taken.push({ x: num(m, "cx") - 11, y: num(m, "cy") - 11, w: 22, h: 22, text: "" });
  // Beschriftungen liegen über Leitungen und Kreuzungen
  for (const t of all) if (t.parentNode === g) g.append(t);
  const rank = (t: Element) => (t.matches(".pl-riser-tag") ? 0 : t.matches(".pl-height-tag") ? 1 : 2);
  for (const t of all.filter(mine).sort((a, b) => rank(a) - rank(b))) {
    const x = num(t, "x"), y = num(t, "y"), w = (t.textContent ?? "").length * 6.7, own = boxOf(t);
    // dieselbe Höhe an der Verbindung zweier Leitungen nur einmal
    if (rank(t) === 1 && taken.some((b) => b.text === own.text && Math.hypot(b.x - own.x, b.y - own.y) < 90)) { t.remove(); continue; }
    const spots = [[0, 0], [0, 16], [0, -16], [-w - 24, 0], [0, 32], [0, -32], [-w - 24, 16], [-w - 24, -16]];
    if (!rank(t)) spots.splice(3, spots.length, [0, 32], [0, -32], [0, 48], [0, -48], [0, 64]);
    if (rank(t) === 1) spots.length = 4; // Höhen bleiben nah an ihrem Ende
    const free = spots.find(([dx, dy]) => { const b = boxOf(t, x + dx, y + dy); return !taken.some((o) => hit(b, o)); });
    if (!free && rank(t) > 0) { t.remove(); continue; }
    if (free && (free[0] || free[1])) { t.setAttribute("x", (x + free[0]).toFixed(1)); t.setAttribute("y", (y + free[1]).toFixed(1)); }
    taken.push(boxOf(t));
  }
}

/** Kreuzung in Worten */
export function crossingText(x: Crossing, name: (l: Line) => string): string {
  if (x.gap !== null && x.gap < 0) return "stoßen zusammen: Höhen ändern";
  if (!x.upper) return "noch offen, wer oben läuft";
  const top = x.upper === x.a.id ? x.a : x.b;
  return `${name(top)} läuft oben${x.gap !== null ? `, ${Math.round(x.gap)} mm Abstand` : x.source === "hand" ? " (von dir festgelegt)" : ""}`;
}

/** Alles, was immer zu sehen ist – auch im Export. */
export function drawNet(g: SVGGElement, c: DrawCtx, o: NetDrawOptions): void {
  const net = c.net ?? networkOf(c.page);
  drawCrossings(g, net, c, o);
  drawParts(g, net, c, o);
  drawHeights(g, c, o);
}
