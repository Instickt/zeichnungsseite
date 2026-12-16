/**
 * Automatische Anordnung der Themen für die vier Ansichten.
 * Reine Rechnung ohne DOM (Textbreite wird hereingegeben), damit sie testbar ist.
 */
import { colorMap, numbering, type Topic, type ViewKind } from "./model";

export type NodeKind = "root" | "branch" | "leaf" | "bar" | "milestone" | "undated" | "lane" | "head" | "cause";
export interface LNode {
  id: string; x: number; y: number; w: number; h: number;
  kind: NodeKind; depth: number; color: string;
  lines: string[]; font: string; size: number;
  /** Nummer im Strukturplan */
  num?: string;
  /** Text neben dem Balken statt darin */
  outside?: boolean;
  /** Anzahl eingeklappter Unterthemen */
  hiddenKids?: number;
  side?: 1 | -1;
}
export interface LEdge { d: string; color: string; width: number; cls?: string }
export interface Layout { view: ViewKind; nodes: Map<string, LNode>; order: string[]; edges: LEdge[]; deco: string; box: { x: number; y: number; w: number; h: number } }
export type TextWidth = (s: string, font: string) => number;

/** Grobe Schätzung für Tests und als Rückfall */
export const estimateWidth: TextWidth = (s, font) => s.length * (parseFloat(/(\d+(\.\d+)?)px/.exec(font)?.[1] ?? "14") * 0.56);

const FONT = (w: number, s: number) => `${w} ${s}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
interface Style { font: string; size: number; padX: number; padY: number; maxW: number }
function style(view: ViewKind, depth: number): Style {
  if (depth === 0) return { font: FONT(700, view === "fishbone" ? 16 : 18), size: view === "fishbone" ? 16 : 18, padX: 22, padY: 13, maxW: view === "fishbone" ? 170 : 260 };
  if (depth === 1) return { font: FONT(600, 15), size: 15, padX: 16, padY: 9, maxW: 220 };
  return { font: FONT(500, 13.5), size: 13.5, padX: view === "struktur" ? 12 : 8, padY: view === "struktur" ? 8 : 5, maxW: 240 };
}
function wrap(text: string, font: string, maxW: number, tw: TextWidth): string[] {
  const words = (text || " ").split(/\s+/).filter(Boolean);
  if (!words.length) return [" "];
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && tw(next, font) > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}
function box(t: Topic, view: ViewKind, depth: number, tw: TextWidth, extraW = 0) {
  const s = style(view, depth);
  const lines = wrap(t.text, s.font, s.maxW, tw);
  const w = Math.max(...lines.map((l) => tw(l, s.font))) + s.padX * 2 + extraW + (t.mark ? 20 : 0) + (t.status ? 20 : 0) + (t.link ? 18 : 0);
  const h = lines.length * s.size * 1.3 + s.padY * 2;
  return { w: Math.max(w, depth === 0 ? 120 : 40), h, lines, font: s.font, size: s.size };
}
const visibleKids = (t: Topic) => (t.collapsed ? [] : t.children);
const hiddenCount = (t: Topic) => {
  if (!t.collapsed) return 0;
  let n = 0; const rec = (x: Topic) => { for (const c of x.children) { n++; rec(c); } }; rec(t); return n;
};
const f = (n: number) => Math.round(n * 10) / 10;

export function layout(root: Topic, view: ViewKind, tw: TextWidth = estimateWidth, today = new Date()): Layout {
  const L = view === "struktur" ? layoutStruktur(root, tw) : view === "roadmap" ? layoutRoadmap(root, tw, today) : view === "fishbone" ? layoutFishbone(root, tw) : layoutMindmap(root, tw);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of L.nodes.values()) { x0 = Math.min(x0, n.x - n.w / 2); x1 = Math.max(x1, n.x + n.w / 2 + (n.outside ? 240 : 0)); y0 = Math.min(y0, n.y - n.h / 2); y1 = Math.max(y1, n.y + n.h / 2); }
  if (L.extent) { x0 = Math.min(x0, L.extent.x0); x1 = Math.max(x1, L.extent.x1); y0 = Math.min(y0, L.extent.y0); y1 = Math.max(y1, L.extent.y1); }
  return { view, nodes: L.nodes, order: L.order, edges: L.edges, deco: L.deco, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
interface PL { nodes: Map<string, LNode>; order: string[]; edges: LEdge[]; deco: string; extent?: { x0: number; y0: number; x1: number; y1: number } }

/* ======================= Mindmap ======================= */
function layoutMindmap(root: Topic, tw: TextWidth): PL {
  const colors = colorMap(root);
  const nodes = new Map<string, LNode>(), order: string[] = [], edges: LEdge[] = [];
  const rb = box(root, "mindmap", 0, tw);
  nodes.set(root.id, { id: root.id, x: 0, y: 0, ...rb, kind: "root", depth: 0, color: colors.get(root.id)!, hiddenKids: hiddenCount(root) });
  order.push(root.id);
  const kids = visibleKids(root);
  // Gewicht = Blätter, damit beide Seiten etwa gleich hoch werden
  const weight = (t: Topic): number => { const k = visibleKids(t); return k.length ? k.reduce((s, c) => s + weight(c), 0) : 1; };
  const total = kids.reduce((s, c) => s + weight(c), 0);
  const right: Topic[] = [], left: Topic[] = [];
  let acc = 0;
  for (const c of kids) { if (acc < total / 2 || kids.length === 1) { right.push(c); acc += weight(c); } else left.push(c); }
  left.reverse(); // links von unten nach oben lesen wie im Uhrzeigersinn

  const GAPY = (d: number) => (d <= 1 ? 30 : 12);
  // Höhe eines Teilbaums
  const sizes = new Map<string, ReturnType<typeof box>>();
  const height = (t: Topic, d: number): number => {
    const b = box(t, "mindmap", d, tw); sizes.set(t.id, b);
    const k = visibleKids(t);
    const kh = k.reduce((s, c) => s + height(c, d + 1), 0) + Math.max(0, k.length - 1) * GAPY(d + 1);
    return Math.max(b.h, kh);
  };
  const place = (t: Topic, d: number, side: 1 | -1, xIn: number, yTop: number, hTot: number, parent: LNode) => {
    const b = sizes.get(t.id)!;
    const x = xIn + side * b.w / 2;
    const y = yTop + hTot / 2;
    const n: LNode = { id: t.id, x, y, ...b, kind: d === 1 ? "branch" : "leaf", depth: d, color: colors.get(t.id)!, side, hiddenKids: hiddenCount(t) };
    nodes.set(t.id, n); order.push(t.id);
    // Kante vom Elternteil
    const px = parent.depth === 0 ? parent.x + side * (parent.w / 2 - 6) : parent.x + side * parent.w / 2;
    const py = parent.depth >= 2 ? parent.y + parent.h / 2 : parent.y;
    const cx = x - side * b.w / 2;
    const cy = d >= 2 && (t.shape ?? "plain") === "plain" ? y + b.h / 2 : y;
    const mx = (px + cx) / 2;
    edges.push({ d: `M${f(px)} ${f(py)} C${f(mx)} ${f(py)} ${f(mx)} ${f(cy)} ${f(cx)} ${f(cy)}`, color: n.color, width: d === 1 ? 5 : d === 2 ? 3 : 2, cls: "sm-edge" });
    const k = visibleKids(t);
    const kh = k.reduce((s, c) => s + height(c, d + 1), 0) + Math.max(0, k.length - 1) * GAPY(d + 1);
    let yy = y - kh / 2;
    for (const c of k) {
      const ch = height(c, d + 1);
      place(c, d + 1, side, x + side * (b.w / 2 + (d === 1 ? 40 : 30)), yy, ch, n);
      yy += ch + GAPY(d + 1);
    }
  };
  const rootN = nodes.get(root.id)!;
  for (const [list, side] of [[right, 1], [left, -1]] as const) {
    const hs = list.map((c) => height(c, 1));
    const H = hs.reduce((s, v) => s + v, 0) + Math.max(0, list.length - 1) * GAPY(1);
    let y = -H / 2;
    list.forEach((c, i) => { place(c, 1, side, side * (rb.w / 2 + 56), y, hs[i], rootN); y += hs[i] + GAPY(1); });
  }
  return { nodes, order, edges, deco: "" };
}

/* ======================= Strukturplan ======================= */
function layoutStruktur(root: Topic, tw: TextWidth): PL {
  const colors = colorMap(root), num = numbering(root);
  const nodes = new Map<string, LNode>(), order: string[] = [], edges: LEdge[] = [];
  const rb = box(root, "struktur", 0, tw);
  const rootN: LNode = { id: root.id, x: 0, y: 0, ...rb, kind: "root", depth: 0, color: colors.get(root.id)!, hiddenKids: hiddenCount(root) };
  nodes.set(root.id, rootN); order.push(root.id);
  const IND = 26, GAP = 30, VG = 10;
  // Spalten (je Hauptast) vorbereiten
  const cols = visibleKids(root).map((b) => {
    const items: { t: Topic; d: number; b: ReturnType<typeof box> }[] = [];
    const rec = (t: Topic, d: number) => { items.push({ t, d, b: box(t, "struktur", d, tw, num.get(t.id)!.length * 7.5 + 10) }); for (const c of visibleKids(t)) rec(c, d + 1); };
    rec(b, 1);
    const width = Math.max(...items.map((i) => i.b.w + IND * (i.d - 1)));
    return { items, width };
  });
  const totalW = cols.reduce((s, c) => s + c.width, 0) + Math.max(0, cols.length - 1) * GAP;
  let x = -totalW / 2;
  const busY = rb.h / 2 + 34;
  const topY = busY + 30;
  if (cols.length) {
    const centers: number[] = [];
    for (const col of cols) {
      let y = topY;
      const parents: LNode[] = [];
      for (const it of col.items) {
        const nx = it.d === 1 ? x + col.width / 2 : x + IND * (it.d - 1) + it.b.w / 2;
        const n: LNode = { id: it.t.id, x: nx, y: y + it.b.h / 2, ...it.b, kind: it.d === 1 ? "branch" : "leaf", depth: it.d, color: colors.get(it.t.id)!, num: num.get(it.t.id), hiddenKids: hiddenCount(it.t) };
        // Spalte: Hauptast mittig, darunter eingerückt
        if (it.d === 1) { n.w = Math.max(n.w, Math.min(col.width, n.w)); centers.push(nx); }
        nodes.set(n.id, n); order.push(n.id);
        parents[it.d] = n;
        if (it.d >= 2) {
          const p = parents[it.d - 1];
          const ex = (p.depth === 1 ? x : p.x - p.w / 2) + 12;
          edges.push({ d: `M${f(ex)} ${f(p.y + p.h / 2)} V${f(n.y)} H${f(n.x - n.w / 2)}`, color: n.color, width: 1.6, cls: "sm-edge sm-elbow" });
        }
        y += it.b.h + VG + (it.d === 1 ? 8 : 0);
      }
      x += col.width + GAP;
    }
    const c0 = centers[0], c1 = centers[centers.length - 1];
    edges.push({ d: `M0 ${f(rb.h / 2)} V${f(busY)} M${f(c0)} ${f(busY)} H${f(c1)}`, color: "#8a94a0", width: 2, cls: "sm-edge" });
    for (const c of centers) edges.push({ d: `M${f(c)} ${f(busY)} V${f(topY)}`, color: "#8a94a0", width: 2, cls: "sm-edge" });
  }
  return { nodes, order, edges, deco: "" };
}

/* ======================= Roadmap ======================= */
const DAY = 86400000;
export const parseIso = (s?: string) => { if (!s) return null; const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

/** Zeitraum aller eingetragenen Termine; ohne Termine: dieser und die nächsten zwei Monate */
export function timeRange(root: Topic, today = new Date()): { from: number; to: number; hasDates: boolean } {
  let a = Infinity, b = -Infinity;
  const rec = (t: Topic) => { for (const v of [t.start, t.end]) { const p = parseIso(v); if (p !== null) { a = Math.min(a, p); b = Math.max(b, p); } } t.children.forEach(rec); };
  rec(root);
  const hasDates = a !== Infinity;
  const ty = today.getFullYear(), tm = today.getMonth();
  if (!hasDates) { a = Date.UTC(ty, tm, 1); b = Date.UTC(ty, tm + 3, 0); }
  const da = new Date(a), db = new Date(b);
  return { from: Date.UTC(da.getUTCFullYear(), da.getUTCMonth(), 1), to: Date.UTC(db.getUTCFullYear(), db.getUTCMonth() + 1, 1), hasDates };
}

function layoutRoadmap(root: Topic, tw: TextWidth, today: Date): PL {
  const colors = colorMap(root);
  const nodes = new Map<string, LNode>(), order: string[] = [], edges: LEdge[] = [];
  const { from, to } = timeRange(root, today);
  const days = Math.max(1, (to - from) / DAY);
  const ppd = Math.max(3, Math.min(30, 820 / days));
  const LABEL = 250, X0 = LABEL + 20, W = days * ppd;
  const xOf = (t: number) => X0 + ((t - from) / DAY) * ppd;
  const rb = box(root, "roadmap", 0, tw);
  nodes.set(root.id, { id: root.id, x: rb.w / 2, y: -rb.h / 2 - 46, ...rb, kind: "root", depth: 0, color: colors.get(root.id)!, hiddenKids: hiddenCount(root) });
  order.push(root.id);
  let deco = "";
  const ROW = 38, HEAD = 46;
  let y = 0;
  const lanes = visibleKids(root);
  const bands: string[] = [];
  lanes.forEach((lane, li) => {
    const color = colors.get(lane.id)!;
    const items: { t: Topic; d: number }[] = [];
    const rec = (t: Topic, d: number) => { for (const c of visibleKids(t)) { items.push({ t: c, d }); rec(c, d + 1); } };
    rec(lane, 2);
    const laneH = HEAD + items.length * ROW + 10;
    bands.push(`<rect x="0" y="${f(y)}" width="${f(X0 + W + 20)}" height="${f(laneH)}" class="sm-rm-band${li % 2 ? " alt" : ""}"/><rect x="0" y="${f(y)}" width="5" height="${f(laneH)}" fill="${color}"/>`);
    const lb = box(lane, "roadmap", 1, tw);
    lb.w = Math.min(Math.max(lb.w, 120), LABEL - 20);
    nodes.set(lane.id, { id: lane.id, x: 18 + lb.w / 2, y: y + HEAD / 2, ...lb, kind: "lane", depth: 1, color, hiddenKids: hiddenCount(lane) });
    order.push(lane.id);
    // Sammelbalken der Bahn: von frühestem bis spätestem Termin darunter
    let a = Infinity, b = -Infinity;
    for (const it of items) for (const v of [it.t.start, it.t.end]) { const p = parseIso(v); if (p !== null) { a = Math.min(a, p); b = Math.max(b, p); } }
    if (a !== Infinity) deco += `<rect x="${f(xOf(a))}" y="${f(y + HEAD / 2 - 3)}" width="${f(Math.max(6, xOf(b + DAY) - xOf(a)))}" height="6" rx="3" fill="${color}" opacity=".45"/>`;
    let ry = y + HEAD;
    for (const it of items) {
      const b0 = box(it.t, "roadmap", it.d, tw);
      const s = parseIso(it.t.start), e = parseIso(it.t.end);
      const cy = ry + ROW / 2;
      const c = colors.get(it.t.id)!;
      let n: LNode;
      if (s !== null && e !== null && e >= s) {
        const x1 = xOf(s), x2 = xOf(e + DAY);
        const w = Math.max(10, x2 - x1);
        const outside = b0.w + 6 > w;
        n = { id: it.t.id, x: x1 + w / 2, y: cy, w, h: 26, lines: [b0.lines.join(" ")], font: b0.font, size: b0.size, kind: "bar", depth: it.d, color: c, outside, hiddenKids: hiddenCount(it.t) };
      } else if (s !== null || e !== null) {
        const p = (e ?? s)!;
        n = { id: it.t.id, x: xOf(p + DAY / 2), y: cy, w: 20, h: 20, lines: [b0.lines.join(" ")], font: b0.font, size: b0.size, kind: "milestone", depth: it.d, color: c, outside: true, hiddenKids: hiddenCount(it.t) };
      } else {
        // ohne Termin: das Thema steht links in der Gliederung der Bahn, gestrichelt
        const w = Math.min(b0.w, LABEL - 30 - (it.d - 2) * 14);
        n = { id: it.t.id, x: 18 + (it.d - 2) * 14 + w / 2, y: cy, w, h: 26, lines: [clip(b0.lines.join(" "), Math.max(8, Math.floor((w - 16) / 7)))], font: b0.font, size: b0.size, kind: "undated", depth: it.d, color: c, hiddenKids: hiddenCount(it.t) };
        deco += `<text x="${f(X0 + 8)}" y="${f(cy + 4.5)}" class="sm-rm-none">ohne Termin</text>`;
      }
      // Beschriftung links (Gliederung der Bahn)
      if (n.kind !== "undated") deco += `<text x="${f(22 + (it.d - 2) * 14)}" y="${f(cy + 4.5)}" class="sm-rm-row">${esc(clip(it.t.text, 30 - (it.d - 2) * 2))}</text>`;
      nodes.set(n.id, n); order.push(n.id);
      ry += ROW;
    }
    y += laneH + 8;
  });
  // Monatsraster
  let grid = "";
  const d0 = new Date(from);
  for (let m = 0; ; m++) {
    const t = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + m, 1);
    if (t > to) break;
    const x = xOf(t);
    grid += `<line x1="${f(x)}" y1="-30" x2="${f(x)}" y2="${f(Math.max(y, 40))}" class="sm-rm-grid"/>`;
    if (t < to) { const dt = new Date(t); grid += `<text x="${f(x + 6)}" y="-12" class="sm-rm-month">${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}</text>`; }
  }
  const tt = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  let todayMark = "";
  if (tt >= from && tt <= to) { const x = xOf(tt + DAY / 2); todayMark = `<line x1="${f(x)}" y1="-34" x2="${f(x)}" y2="${f(Math.max(y, 40))}" class="sm-rm-today"/><text x="${f(x)}" y="-38" class="sm-rm-today-t">heute</text>`; }
  if (!lanes.length) deco += `<text x="${X0}" y="30" class="sm-rm-empty">Lege Hauptäste an – jeder wird eine Bahn.</text>`;
  return { nodes, order, edges, deco: bands.join("") + grid + deco + todayMark, extent: { x0: 0, y0: -110, x1: X0 + W + 20, y1: Math.max(y, 40) } };
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ======================= Fischgräte ======================= */
function layoutFishbone(root: Topic, tw: TextWidth): PL {
  const colors = colorMap(root);
  const nodes = new Map<string, LNode>(), order: string[] = [], edges: LEdge[] = [];
  const hb = box(root, "fishbone", 0, tw);
  const head: LNode = { id: root.id, x: 0, y: 0, ...hb, w: hb.w + 30, h: Math.max(hb.h, 70), kind: "head", depth: 0, color: colors.get(root.id)!, hiddenKids: hiddenCount(root) };
  nodes.set(root.id, head); order.push(root.id);
  const cats = visibleKids(root);
  const SLOPE = 0.55, ROWH = 30, BASE = 56;
  // je Gräte: Ursachen (alle Ebenen darunter) als Zeilen
  const bones = cats.map((c) => {
    const rows: { t: Topic; d: number; b: ReturnType<typeof box> }[] = [];
    const rec = (t: Topic, d: number) => { for (const k of visibleKids(t)) { rows.push({ t: k, d, b: box(k, "fishbone", d, tw) }); rec(k, d + 1); } };
    rec(c, 2);
    const V = BASE + rows.length * ROWH + 20;
    const reach = Math.max(0, ...rows.map((r) => r.b.w + 18 + (r.d - 2) * 16 - 40));
    return { c, rows, V, width: V * SLOPE + reach + 40, cb: box(c, "fishbone", 1, tw) };
  });
  const slots = Math.ceil(bones.length / 2);
  let x = -head.w / 2 - 40;
  const spineEnd = x;
  for (let s = 0; s < slots; s++) {
    const pair = bones.slice(s * 2, s * 2 + 2);
    const sw = Math.max(...pair.map((p) => p.width), 160);
    const sx = x - 30;
    pair.forEach((bn, k) => {
      const dir = k === 0 ? -1 : 1; // oben, unten
      const ex = sx - bn.V * SLOPE, ey = dir * bn.V;
      const n: LNode = { id: bn.c.id, x: ex, y: ey + dir * (bn.cb.h / 2 + 6), ...bn.cb, kind: "branch", depth: 1, color: colors.get(bn.c.id)!, hiddenKids: hiddenCount(bn.c) };
      nodes.set(n.id, n); order.push(n.id);
      edges.push({ d: `M${f(sx)} 0 L${f(ex)} ${f(ey)}`, color: n.color, width: 3.5, cls: "sm-edge" });
      bn.rows.forEach((r, i) => {
        // oben von oben nach unten lesen: erste Ursache am weitesten vom Rückgrat
        const slot = dir < 0 ? bn.rows.length - 1 - i : i;
        const yy = dir * (BASE + slot * ROWH + ROWH / 2);
        const bx = sx - Math.abs(yy) * SLOPE;
        const indent = (r.d - 2) * 16;
        const nx = bx - 14 - indent - r.b.w / 2;
        const cn: LNode = { id: r.t.id, x: nx, y: yy - r.b.h / 2 + 2, ...r.b, kind: "cause", depth: r.d, color: colors.get(r.t.id)!, hiddenKids: hiddenCount(r.t) };
        nodes.set(cn.id, cn); order.push(cn.id);
        edges.push({ d: `M${f(bx)} ${f(yy)} H${f(nx - r.b.w / 2)}`, color: cn.color, width: r.d === 2 ? 1.8 : 1.2, cls: "sm-edge sm-rib" });
      });
    });
    x -= sw;
  }
  const tail = Math.min(x, spineEnd - 200);
  edges.unshift({ d: `M${f(tail)} 0 H${f(-head.w / 2 - 4)}`, color: "#c9d1da", width: 6, cls: "sm-edge sm-spine" });
  const deco = `<path d="M${f(tail - 30)} -26 L${f(tail)} 0 L${f(tail - 30)} 26" class="sm-fb-tail"/><path d="M${f(-head.w / 2 - 18)} -9 L${f(-head.w / 2 - 2)} 0 L${f(-head.w / 2 - 18)} 9" class="sm-fb-arrow"/>`;
  return { nodes, order, edges, deco, extent: { x0: tail - 40, y0: -40, x1: head.w / 2, y1: 40 } };
}
