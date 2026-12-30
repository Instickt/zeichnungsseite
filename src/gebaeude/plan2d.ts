/** Grundriss auf der Zeichenfläche: zeichnet Räume mit ihren Böden, Wände, Türen, Möbel und Maße und findet, was unter dem Zeiger liegt */
import { isTouch } from "../pace";
import { drawFlow, drawSetbacks, over } from "./overlay";
import { Viewport, type Point } from "../viewport";
import { pointInPolygon, polygonArea } from "../plan/polygon";
import { colorsOf, defOf, itemName, opsOf, shapeKey } from "./catalog";
import { arcOf } from "./ops";
import { axis, contours, hillCenter, hilly, dist, floorHoles, inRoom, isStair, itemLocal, itemQuad, itemWorld, level, onWall, openingSpans, rad, roofFaces, roofWorld, segDist, stair, wallQuad, type Level, type Room } from "./geo";
import { footprint, type Foot } from "./kit";
import { mix, parseMat, picture, shade } from "./materials";
import { ZONE, below, elevation, storeyOf, wallLen, type Dim, type House, type Item, type Opening, type Wall, type Zone } from "./model";
import { openingColor, slides, swing } from "./openings";
import { WALL_TYPES } from "./wallTypes";
import type { Walker } from "./people";

export interface Snap { x: number; y: number; kind: "ecke" | "linie" | "wand" | "raster" | "mitte" }
export interface Ghost { walls?: Wall[]; items?: Item[]; opening?: { wall: Wall; o: Opening }; poly?: Point[]; closed?: boolean; dims?: Dim[]; snap?: Snap | null; guides?: [Point, Point][]; bad?: boolean; color?: string; text?: { at: Point; text: string }[] }
export interface PlanOpts { floor: boolean; dims: boolean; items: boolean; lines: boolean; below: boolean; grid: boolean; roof: boolean; stamps: boolean }
export interface PlanState { storey: string; sel: ReadonlySet<string>; room: string | null; hover: string | null; bad: ReadonlySet<string>; opts: PlanOpts; images: Map<string, HTMLImageElement>; ghost: Ghost | null; people?: ReadonlyMap<string, Walker>; marks?: { at: Point; n: number }[]; paper?: boolean }
export type Handle = { kind: "a" | "b" | "rot" | "size" | "pt" | "mid" | "w0" | "w1" | "scale" | "bend"; i?: number; at: Point };
export type Hit2 = { kind: "handle"; id: string; handle: Handle } | { kind: "item" | "opening" | "wall" | "zone" | "dim" | "label" | "roof" | "underlay" | "line"; id: string } | { kind: "room"; id: string; room: Room };

export const meters = (mm: number): string => (Math.abs(mm) >= 995 ? (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: Math.round(mm) % 10 ? 3 : 2 }) : (mm / 10).toLocaleString("de-DE", { maximumFractionDigits: 1 }));
/** Höhe über dem Fußboden vom Erdgeschoss, wie im Bauplan mit ± */
export const height = (mm: number): string => `${Math.abs(mm) < 5 ? "±" : mm > 0 ? "+" : "−"}${(Math.abs(mm) / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const m2 = (a: number): string => a.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const feet = new Map<string, Foot[]>();
export const footOf = (h: House, it: Item): Foot[] => { const k = shapeKey(it); let f = feet.get(k); if (!f) { f = footprint(opsOf(h, it), Math.max(16, Math.min(it.w, it.d) / 22)); if (feet.size > 1500) feet.clear(); feet.set(k, f); } return f; };

export class Plan2 {
  readonly vp = new Viewport(); readonly canvas = document.createElement("canvas"); private g: CanvasRenderingContext2D; private raf = 0; private dpr = 1; private patterns = new Map<string, CanvasPattern>(); /** Zeit der letzten Bilder in ms */ times: number[] = [];
  private h: House | null = null; private s: PlanState | null = null; onDraw: () => void = () => {};
  constructor(private host: HTMLElement) {
    this.canvas.className = "gb-plan"; this.canvas.setAttribute("aria-label", "Grundriss"); this.g = this.canvas.getContext("2d")!; host.append(this.canvas); this.vp.scale = 0.06; this.vp.minScale = 0.002; this.vp.maxScale = 3;
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
  }
  resize(): void { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.dpr = Math.min(2, devicePixelRatio || 1); this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr); this.vp.setSize(w, h); this.need(); }
  set(h: House, s: PlanState): void { this.h = h; this.s = s; this.need(); }
  private shot = { x: 0, y: 0, s: 1 }; private gliding = false; private rest = 0; private cost = 0;
  /** Schieben und Zoomen mit dem Finger: das fertige Bild wandert mit, neu gezeichnet wird erst bei größerem Weg oder in Ruhe */
  glide(): void {
    if (!this.h || (!isTouch() && this.cost < 8)) { this.need(); return; } if (this.raf) return; const v = this.vp, k = v.scale / this.shot.s, dx = (this.shot.x - v.center.x) * v.scale, dy = (v.center.y - this.shot.y) * v.scale;
    clearTimeout(this.rest); if (k > 1.35 || k < 0.8 || Math.abs(dx) > v.width * 0.16 || Math.abs(dy) > v.height * 0.16) { this.need(); return; }
    this.gliding = true; this.canvas.style.transform = `translate(${dx}px,${dy}px) scale(${k})`; this.rest = window.setTimeout(() => this.need(), 110);
  }
  need(): void { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.h || !this.s || !this.host.clientWidth) return; const t = performance.now(); clearTimeout(this.rest); if (this.gliding) { this.gliding = false; this.canvas.style.transform = ""; } this.shot = { x: this.vp.center.x, y: this.vp.center.y, s: this.vp.scale }; this.draw(this.g, this.h, this.s, this.vp, this.dpr); this.cost = performance.now() - t; this.times.push(this.cost); if (this.times.length > 200) this.times.shift(); this.onDraw(); }); }
  box(h: House, storey: string): { x0: number; y0: number; x1: number; y1: number } | null {
    const P: Point[] = [...h.walls.filter((w) => w.storey === storey).flatMap((w) => wallQuad(w)), ...h.items.filter((i) => i.storey === storey && !h.walls.length).flatMap((i) => itemQuad(i)), ...h.underlays.filter((u) => u.storey === storey).flatMap((u) => [{ x: u.x, y: u.y }, { x: u.x + u.w * u.k, y: u.y - u.h * u.k }])];
    if (!P.length) return null; return { x0: Math.min(...P.map((p) => p.x)), x1: Math.max(...P.map((p) => p.x)), y0: Math.min(...P.map((p) => p.y)), y1: Math.max(...P.map((p) => p.y)) };
  }
  fit(h: House, storey: string, wide = false): void {
    let b = this.box(h, storey) ?? h.storeys.map((s) => this.box(h, s.id)).find((x) => x) ?? { x0: -1000, y0: -1000, x1: 11000, y1: 9000 }; if (wide) for (const z of h.zones) for (const p of z.pts) b = { x0: Math.min(b.x0, p.x), x1: Math.max(b.x1, p.x), y0: Math.min(b.y0, p.y), y1: Math.max(b.y1, p.y) };
    const { width: W, height: H } = this.vp, pad = Math.min(96, W * 0.12), side = W > 420 ? 26 : 20, k = Math.min((W - pad * 2 - side * 2) / Math.max(1, b.x1 - b.x0), (H - pad * 2) / Math.max(1, b.y1 - b.y0)); this.vp.scale = Math.max(this.vp.minScale, Math.min(this.vp.maxScale, k)); this.vp.center = { x: (b.x0 + b.x1) / 2 - side / this.vp.scale, y: (b.y0 + b.y1) / 2 }; this.need();
  }

  /** Punkte neben ein offenes Fenster ins Bild holen: genommen wird die größere freie Fläche */
  beside(P: readonly Point[], win: HTMLElement | null): void {
    if (!P.length) return; const a = this.host.getBoundingClientRect(), w = win?.getBoundingClientRect(), W = this.vp.width, H = this.vp.height, all = { l: 0, t: 0, r: W, b: H }, hit = w && w.left < a.right && w.right > a.left && w.top < a.bottom && w.bottom > a.top; let R = all;
    if (hit) { const L = [{ ...all, r: w.left - a.left }, { ...all, l: w.right - a.left }, { ...all, b: w.top - a.top - 26 }, { ...all, t: w.bottom - a.top }], size = (q: typeof all) => Math.max(0, q.r - q.l) * Math.max(0, q.b - q.t); R = L.reduce((x, y) => (size(y) > size(x) ? y : x)); }
    const l = R.l + (R.l ? 40 : Math.min(84, (R.r - R.l) * 0.2)), t = R.t + (R.t ? 40 : 76), r = R.r - 40, b = R.b - 48; if (r - l < 60 || b - t < 50) return;
    const x0 = Math.min(...P.map((p) => p.x)), x1 = Math.max(...P.map((p) => p.x)), y0 = Math.min(...P.map((p) => p.y)), y1 = Math.max(...P.map((p) => p.y)), k = Math.min((r - l) / Math.max(4000, x1 - x0), (b - t) / Math.max(3000, y1 - y0)); this.vp.scale = Math.max(this.vp.minScale, Math.min(this.vp.maxScale, k)); this.vp.center = { x: (x0 + x1) / 2 - ((l + r) / 2 - W / 2) / this.vp.scale, y: (y0 + y1) / 2 + ((t + b) / 2 - H / 2) / this.vp.scale }; this.need();
  }

  /* ---------- Zeichnen ---------- */
  private pattern(g: CanvasRenderingContext2D, id: string, vp: Viewport, k: number): CanvasPattern | string {
    const { fam, color } = parseMat(id); const px = fam.w * vp.scale * k; if (px < 12) return mix(color, "#8a8a86", 0.06); const size = px > 300 ? 512 : px > 110 ? 256 : 128, key = `${id}|${size}`; let p = this.patterns.get(key); if (!p) { p = g.createPattern(picture(id, size), "repeat")!; if (this.patterns.size > 120) this.patterns.clear(); this.patterns.set(key, p); }
    const o = vp.toScreen({ x: 0, y: 0 }), pic = picture(id, size); p.setTransform(new DOMMatrix().translate(o.x, o.y).scale((fam.w * vp.scale) / pic.width, (fam.h * vp.scale) / pic.height)); return p;
  }
  draw(g: CanvasRenderingContext2D, h: House, s: PlanState, vp: Viewport, k: number): void {
    const S = vp.scale, W = vp.width, H = vp.height, to = (p: Point) => ({ x: (p.x - vp.center.x) * S + W / 2, y: H / 2 - (p.y - vp.center.y) * S }), dark = !s.paper, ink = dark ? "#e8ebee" : "#1c1f22", soft = dark ? "#aab3bd" : "#5a6066", line = "#23272b";
    const path = (P: Point[], close = true) => { P.forEach((p, i) => { const q = to(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); if (close) g.closePath(); }, seen = (x: number, y: number, r: number) => { const q = to({ x, y }), R = r * S + 4; return q.x > -R && q.y > -R && q.x < W + R && q.y < H + R; };
    g.setTransform(k, 0, 0, k, 0, 0); if (s.paper) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); } else g.clearRect(0, 0, W, H); g.lineJoin = "round"; g.lineCap = "butt";
    if (s.opts.grid && !s.paper) { const st = [100, 500, 1000, 5000, 10000, 50000].find((q) => q * S >= 14) ?? 100000, a = vp.toWorld({ x: 0, y: H }), b = vp.toWorld({ x: W, y: 0 }); for (const big of [false, true]) { g.beginPath(); for (let i = Math.ceil(a.x / st); i * st <= b.x; i++) if ((i % 5 === 0) === big) { const q = Math.round(to({ x: i * st, y: 0 }).x) + 0.5; g.moveTo(q, 0); g.lineTo(q, H); } for (let i = Math.ceil(a.y / st); i * st <= b.y; i++) if ((i % 5 === 0) === big) { const q = Math.round(to({ x: 0, y: i * st }).y) + 0.5; g.moveTo(0, q); g.lineTo(W, q); } g.strokeStyle = big ? "rgba(255,255,255,.075)" : "rgba(255,255,255,.032)"; g.lineWidth = 1; g.stroke(); } }
    for (const u of h.underlays) if (u.storey === s.storey) { const im = s.images.get(u.asset), a = to({ x: u.x, y: u.y }); if (im?.complete && im.naturalWidth) { g.globalAlpha = u.op; g.drawImage(im, a.x, a.y, u.w * u.k * S, u.h * u.k * S); g.globalAlpha = 1; } if (s.sel.has(u.id)) { g.strokeStyle = "#36a3ff"; g.lineWidth = 2; g.strokeRect(a.x, a.y, u.w * u.k * S, u.h * u.k * S); } }
    const lv = level(h, s.storey), low = below(h, s.storey);
    if (s.storey === h.ground) this.land(g, h, s, vp, to);
    for (const z of h.zones) if (z.storey === s.storey && z.type === "grundstueck") this.plot(g, z, s, S, to, path); else if (z.storey === s.storey) this.zone(g, z, vp, k, to, path);
    if (s.opts.below && low) { g.beginPath(); for (const P of level(h, low.id).outline) path(P); g.strokeStyle = "rgba(120,170,220,.55)"; g.setLineDash([7, 5]); g.lineWidth = 1.2; g.stroke(); g.setLineDash([]); }
    // Böden
    for (const r of lv.rooms) { g.beginPath(); path(r.pts); for (const q of r.holes) path(q); g.fillStyle = s.opts.floor ? this.pattern(g, r.info?.floor ?? h.floor, vp, k) : s.paper ? "#fff" : "#f3f4f3"; g.fill("evenodd"); if (s.opts.floor) { g.fillStyle = "rgba(255,255,255,.2)"; g.fill("evenodd"); } if (s.room === r.key || s.hover === r.key) { g.fillStyle = s.room === r.key ? "rgba(54,163,255,.26)" : "rgba(54,163,255,.1)"; g.fill("evenodd"); if (s.room === r.key) { g.strokeStyle = "#36a3ff"; g.lineWidth = 2.5; g.stroke(); } } }
    for (const q of floorHoles(h, s.storey)) { g.beginPath(); path(q); g.fillStyle = "rgba(230,233,236,.94)"; g.fill(); g.strokeStyle = "#6b737b"; g.lineWidth = 1.2; g.stroke(); const c = q.map(to), n = c.length; g.beginPath(); g.moveTo(c[0].x, c[0].y); g.lineTo(c[Math.floor(n / 2)].x, c[Math.floor(n / 2)].y); if (n === 4) { g.moveTo(c[1].x, c[1].y); g.lineTo(c[3].x, c[3].y); } g.globalAlpha = 0.45; g.stroke(); g.globalAlpha = 1; }
    if (low) for (const it of h.items) if (it.storey === low.id && isStair(it.def) && it.z + it.h > low.h - 300) this.stairs(g, it, to, path, S, true);
    const items = s.opts.items ? h.items.filter((i) => i.storey === s.storey && seen(i.x, i.y, Math.hypot(i.w, i.d) / 2)) : h.items.filter((i) => i.storey === s.storey && isStair(i.def)); const order = (i: Item) => { const d = defOf(h, i.def); return d.person ? 1e9 : (d.flat ? -1e6 : 0) + (d.mount === "decke" ? 1e6 : 0) + i.z + i.h; };
    for (const it of items.sort((a, b) => order(a) - order(b))) { const w = s.people?.get(it.id); if (w && w.storey !== s.storey) continue; this.item(g, h, w ? { ...it, x: w.x, y: w.y, rot: w.rot } : it, s, vp, k, to, path); }
    if (s.people) for (const it of h.items) if (it.storey !== s.storey) { const w = s.people.get(it.id); if (w?.storey === s.storey) this.item(g, h, { ...it, x: w.x, y: w.y, rot: w.rot }, s, vp, k, to, path); }
    this.walls(g, h, lv, s, S, to, path, line);
    if (s.opts.roof) this.roofs(g, h, s, to, path);
    if (s.opts.lines) this.lines(g, h, s, S, to);
    if (s.opts.stamps) this.stamps(g, h, lv, s, S, to);
    if (s.opts.dims) this.autoDims(g, h, lv, S, to, ink, soft);
    for (const d of h.dims) if (d.storey === s.storey) this.dim(g, d.a, d.b, d.off, to, s.sel.has(d.id) ? "#36a3ff" : dark ? "#ffd38a" : "#1c1f22", S);
    for (const l of h.labels) if (l.storey === s.storey) { const q = to(l.at); g.font = `600 ${Math.max(11, Math.min(20, 260 * S))}px system-ui, sans-serif`; g.textAlign = "left"; g.textBaseline = "middle"; const T = l.text.split("\n"), w = Math.max(...T.map((t) => g.measureText(t).width)) + 14, lh = Math.max(14, Math.min(24, 330 * S)); g.fillStyle = s.sel.has(l.id) ? "#cfe6ff" : "rgba(255,248,222,.95)"; g.strokeStyle = "#c9a24a"; g.lineWidth = 1; g.beginPath(); g.roundRect(q.x, q.y - lh / 2, w, lh * T.length, 5); g.fill(); g.stroke(); g.fillStyle = "#33290f"; T.forEach((t, i) => g.fillText(t, q.x + 7, q.y + i * lh)); }
    if (over.setbacks && !s.paper) drawSetbacks(g, over.setbacks, over.allowed, to, false); if (over.flow && !s.paper) drawFlow(g, h, s.storey, to, false);
    if (s.ghost) this.ghost(g, h, s.ghost, vp, k, to, path, S);
    this.selection(g, h, s, to, path);
    for (const m of s.marks ?? []) { const q = to(m.at); g.beginPath(); g.arc(q.x, q.y, 11, 0, 7); g.fillStyle = "#e5372b"; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#fff"; g.font = "700 12px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(m.n > 1 ? String(m.n) : "!", q.x, q.y + 0.5); }
  }
  /** Höhenlinien und gemessene Punkte */
  private lines2: { k: string; L: ReturnType<typeof contours> } | null = null;
  private land(g: CanvasRenderingContext2D, h: House, s: PlanState, vp: Viewport, to: (p: Point) => Point): void {
    if (!hilly(h)) return; const a = vp.toWorld({ x: 0, y: vp.height }), b = vp.toWorld({ x: vp.width, y: 0 }), q = Math.max(2000, (b.x - a.x) / 6), box = { x0: Math.floor(a.x / q) * q, y0: Math.floor(a.y / q) * q, x1: Math.ceil(b.x / q) * q, y1: Math.ceil(b.y / q) * q }, k = JSON.stringify([box, h.slope, h.spots, h.terrain, hillCenter(h)]); if (this.lines2?.k !== k) this.lines2 = { k, L: contours(h, box) };
    g.strokeStyle = s.paper ? "#a9825a" : "rgba(214,170,116,.6)"; g.lineWidth = 1; for (const { z, seg } of this.lines2.L) { g.beginPath(); for (const [p, r] of seg) { const u = to(p), v = to(r); g.moveTo(u.x, u.y); g.lineTo(v.x, v.y); } g.stroke(); const m = to(seg[Math.floor(seg.length / 2)][0]); this.halo(g, height(z), m.x, m.y, 10, s.paper ? "#7a5a36" : "#e8c79a", s.paper ? "#fff" : "rgba(18,21,24,.9)", 500); }
    for (const p of h.spots) { const u = to(p); g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(u.x - 5, u.y - 9); g.lineTo(u.x + 5, u.y - 9); g.closePath(); g.fillStyle = "#ffb02e"; g.fill(); this.halo(g, height(p.z), u.x, u.y - 18, 11, s.paper ? "#1c1f22" : "#ffd38a", s.paper ? "#fff" : "rgba(18,21,24,.9)", 700); }
  }
  private plot(g: CanvasRenderingContext2D, z: Zone, s: PlanState, S: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void): void {
    const on = s.sel.has(z.id); g.beginPath(); path(z.pts); if (!s.paper) { g.fillStyle = "rgba(120,190,120,.07)"; g.fill(); } g.setLineDash([14, 4, 3, 4]); g.strokeStyle = on ? "#36a3ff" : "#e5533d"; g.lineWidth = on ? 2.6 : 1.8; g.stroke(); g.setLineDash([]);
    z.pts.forEach((a, i) => { const c = z.pts[(i + 1) % z.pts.length], L = dist(a, c), u = to(a), v = to(c); g.beginPath(); g.arc(u.x, u.y, 3.4, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 1.4; g.stroke(); if (L * S > 70) this.halo(g, `${meters(L)} m${z.roads?.includes(i) ? " · Straße" : ""}`, (u.x + v.x) / 2, (u.y + v.y) / 2, 11, s.paper ? "#8e2f20" : "#ffb3a5", s.paper ? "#fff" : "rgba(18,21,24,.9)", 600); });
    const Y = Math.max(...z.pts.map((p) => p.y)), t = to(z.pts.find((p) => p.y === Y)!); this.halo(g, `${z.name || "Grundstück"} ${m2(Math.abs(polygonArea(z.pts)) / 1e6)} m²`, t.x, t.y - 16, 12, s.paper ? "#8e2f20" : "#ffb3a5", s.paper ? "#fff" : "rgba(18,21,24,.9)", 700);
  }
  private zone(g: CanvasRenderingContext2D, z: Zone, vp: Viewport, k: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void): void {
    const line = ZONE[z.type].line, col = parseMat(z.mat).color; g.beginPath(); path(z.pts, !line);
    if (line) { g.lineCap = "round"; if (z.type === "hecke") { g.strokeStyle = shade(col, -0.25); g.lineWidth = Math.max(3, 700 * vp.scale); g.stroke(); g.strokeStyle = shade(col, 0.12); g.lineWidth = Math.max(2, 520 * vp.scale); g.setLineDash([Math.max(3, 260 * vp.scale), Math.max(2, 90 * vp.scale)]); g.stroke(); g.setLineDash([]); } else { g.strokeStyle = z.type === "zaun" ? shade(col, 0.25) : "#cfd4d7"; g.lineWidth = Math.max(1.5, 60 * vp.scale); g.stroke(); for (const p of z.pts) { const q = to(p); g.fillStyle = g.strokeStyle; g.fillRect(q.x - 3, q.y - 3, 6, 6); } } g.lineCap = "butt"; return; }
    g.fillStyle = this.pattern(g, z.mat, vp, k); g.fill(); if (z.type === "pool") { g.fillStyle = "rgba(54,170,220,.5)"; g.fill(); g.strokeStyle = "#e9eef0"; g.lineWidth = Math.max(2, 250 * vp.scale); g.stroke(); } if (z.type === "beet") for (let i = 0; i < z.pts.length; i++) { const a = z.pts[i], b = z.pts[(i + 1) % z.pts.length], n = Math.floor(dist(a, b) / 450); g.fillStyle = "#6fa24d"; for (let j = 0; j < n; j++) { const q = to({ x: a.x + ((b.x - a.x) * (j + 0.5)) / n, y: a.y + ((b.y - a.y) * (j + 0.5)) / n }); g.beginPath(); g.arc(q.x, q.y, 170 * vp.scale, 0, 7); g.fill(); } }
    g.strokeStyle = z.type === "koerper" ? "#ffb066" : "rgba(20,24,28,.55)"; g.lineWidth = z.type === "koerper" ? 1.8 : 1; g.beginPath(); path(z.pts); g.stroke();
    if (z.name && vp.scale > 0.025) { const c = to({ x: z.pts.reduce((s, p) => s + p.x, 0) / z.pts.length, y: z.pts.reduce((s, p) => s + p.y, 0) / z.pts.length }); this.halo(g, z.name, c.x, c.y, 11, "#fff", "rgba(20,24,28,.75)"); }
  }
  private halo(g: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, fill: string, back: string, weight = 600): void { g.font = `${weight} ${size}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 3; g.strokeStyle = back; g.strokeText(t, x, y); g.fillStyle = fill; g.fillText(t, x, y); }
  private stairs(g: CanvasRenderingContext2D, it: Item, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void, S: number, from = false): void {
    const st = stair(it), W = (p: Point) => itemWorld(it, p); g.lineWidth = 1; st.treads.forEach((t) => { g.beginPath(); path(t.pts.map(W)); const up = !from && t.z > 1250; g.fillStyle = from ? "rgba(240,236,228,.95)" : up ? "rgba(240,236,228,.55)" : "rgba(240,236,228,.97)"; g.fill(); g.setLineDash(up ? [4, 3] : []); g.strokeStyle = "#565d64"; g.stroke(); }); g.setLineDash([]);
    const P = st.path.slice(1, -1).map(W).map(to); if (P.length > 1) { g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.strokeStyle = "#30363b"; g.lineWidth = 1.4; g.stroke(); const a = P[P.length - 2], b = P[P.length - 1], w = Math.atan2(b.y - a.y, b.x - a.x); g.beginPath(); g.moveTo(b.x, b.y); for (const q of [2.6, -2.6]) { g.lineTo(b.x + Math.cos(w + q) * 9, b.y + Math.sin(w + q) * 9); if (q > 0) g.moveTo(b.x, b.y); } g.stroke(); g.beginPath(); g.arc(P[0].x, P[0].y, 3, 0, 7); g.fillStyle = "#30363b"; g.fill(); }
    if (S > 0.045 && !from) { const c = to(W({ x: 0, y: 0 })); this.halo(g, `${st.n} Stg. ${(st.rise / 10).toFixed(1).replace(".", ",")}/${(st.going / 10).toFixed(1).replace(".", ",")}`, c.x, c.y, 10, "#30363b", "rgba(245,242,236,.9)"); }
  }
  private item(g: CanvasRenderingContext2D, h: House, it: Item, s: PlanState, vp: Viewport, k: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void): void {
    if (isStair(it.def)) { this.stairs(g, it, to, path, vp.scale); return; } const d = defOf(h, it.def), S = vp.scale, c = to(it); if (Math.max(it.w, it.d) * S < 3) return;
    g.save(); g.translate(c.x, c.y); g.rotate(-rad(it.rot)); g.scale(S, -S); const px = 1 / S;
    if (d.mat || it.mat) { const m = parseMat(it.mat ?? d.mat!), pic = picture(it.mat ?? d.mat!, 512); g.beginPath(); g.rect(-it.w / 2, -it.d / 2, it.w, it.d); if (m.fam.w * S > 26) { const p = g.createPattern(pic, "repeat")!; p.setTransform(new DOMMatrix().translate(-it.w / 2, -it.d / 2).scale(m.fam.w / pic.width, m.fam.h / pic.height)); g.fillStyle = p; } else g.fillStyle = m.color; g.fill(); g.strokeStyle = shade(m.color, -0.35); g.lineWidth = px; g.stroke(); g.restore(); return; }
    const F = footOf(h, it), high = d.mount === "decke", big = !d.person && it.w * S > 14; g.globalAlpha = high ? 0.7 : 1; if (!high && big && !s.paper) { g.shadowColor = "rgba(0,0,0,.28)"; g.shadowBlur = 5 * k; g.shadowOffsetX = 1.5 * k; g.shadowOffsetY = 2 * k; }
    F.forEach((f, i) => { if (i === 1 || i === F.length) g.shadowColor = "transparent"; g.beginPath(); if (f.k === "oval") g.ellipse(f.x, f.y, f.a, f.b, 0, 0, 7); else { f.pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.fillStyle = f.m === "glas" ? "rgba(190,220,232,.6)" : f.m === "licht" ? "#fff3c4" : f.c; g.fill(); g.strokeStyle = shade(f.c, -0.45); g.lineWidth = Math.min(px * 0.9, 14); g.globalAlpha = (high ? 0.7 : 1) * 0.75; g.stroke(); g.globalAlpha = high ? 0.7 : 1; }); g.shadowColor = "transparent";
    if (!F.length) { g.strokeStyle = colorsOf(d, it)[0] ?? "#888"; g.lineWidth = px * 1.4; g.strokeRect(-it.w / 2, -it.d / 2, it.w, it.d); }
    g.restore(); g.globalAlpha = 1; if ((it.label || ((d.dev || d.edev) && d.cat !== "licht")) && Math.max(it.w, it.d) * S > 34) this.halo(g, itemName(h, it), c.x, c.y + (it.d * S) / 2 + 8, 10, "#1b2a38", "rgba(255,255,255,.85)");
  }
  private walls(g: CanvasRenderingContext2D, h: House, lv: Level, s: PlanState, S: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void, line: string): void {
    const trenn = lv.walls.filter((w) => w.type === "trenner"); if (!s.paper) { g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 7; }
    g.beginPath(); for (const P of lv.solid) for (const r of P) path(r); g.fillStyle = s.paper ? "#3a3f44" : "#f4f5f6"; g.fill("evenodd"); g.shadowColor = "transparent"; g.shadowBlur = 0;
    if (S > 0.018) { g.save(); g.beginPath(); for (const P of lv.solid) for (const r of P) path(r); g.clip("evenodd"); const out = new Map(lv.faces.filter((f) => f.side && !f.room).map((f) => [f.wall.id, f.side])); for (const w of lv.walls) this.hatch(g, w, S, to, path, !!s.paper, out.get(w.id) === -1); g.restore(); }
    g.beginPath(); for (const P of lv.solid) for (const r of P) path(r); g.strokeStyle = line; g.lineWidth = S > 0.03 ? 1.6 : 1; g.stroke();
    for (const w of lv.walls) if (w.h !== undefined && w.h < 1500) { g.beginPath(); path(wallQuad(w)); g.fillStyle = "rgba(210,216,220,.75)"; g.fill(); }
    g.setLineDash([6, 5]); g.strokeStyle = "#5d7387"; g.lineWidth = 1.5; g.beginPath(); for (const w of trenn) path([w.a, w.b], false); g.stroke(); g.setLineDash([]);
    for (const o of h.openings) { const w = lv.walls.find((x) => x.id === o.wall); if (w) this.opening(g, w, o, S, to, path); }
  }
  private hatch(g: CanvasRenderingContext2D, w: Wall, S: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void, paper: boolean, flip: boolean): void {
    const T = WALL_TYPES[w.type], L = wallLen(w); if (!T.layers.length) return; let off = -w.t / 2; const tot = T.layers.reduce((s, l) => s + l.t, 0) || 1, band = (a: number, b: number): Point[] => [onWall(w, 0, a), onWall(w, L, a), onWall(w, L, b), onWall(w, 0, b)];
    const layers = flip ? [...T.layers].reverse() : T.layers;
    for (const l of layers) {
      const t = (l.t / tot) * w.t, a = off, b = off + t; off = b; const daemm = /Dämm|Mineralwolle|Holzrahmen|Installation/.test(l.name), stein = !!l.stone, beton = /beton$/i.test(l.name) && !stein, col = paper ? null : daemm ? "#f6e7b4" : stein ? (/Backstein|ziegel/i.test(l.name) ? "#e0a184" : "#d5d9dc") : beton ? "#b9c0c5" : T.hatch === "glas" ? "#bfe0ee" : "#eceef0";
      if (col) { g.beginPath(); path(band(a, b)); g.fillStyle = col; g.fill(); } if (t * S < 5) continue;
      g.beginPath(); if (stein) { const step = Math.max(90, 6 / S); for (let q = -t; q < L; q += step) { const p = to(onWall(w, Math.max(0, q), a + Math.max(0, -q))), r = to(onWall(w, Math.min(L, q + t), a + Math.min(t, L - q))); g.moveTo(p.x, p.y); g.lineTo(r.x, r.y); } } else if (daemm) { const st = Math.max(t * 0.45, 5 / S); let up = false; for (let q = 0; q <= L; q += st) { const p = to(onWall(w, q, up ? b - t * 0.1 : a + t * 0.1)); if (q) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); up = !up; } }
      g.strokeStyle = paper ? "rgba(255,255,255,.35)" : "rgba(60,66,72,.42)"; g.lineWidth = 0.8; g.stroke();
    }
  }
  private opening(g: CanvasRenderingContext2D, w: Wall, o: Opening, S: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void): void {
    const { a, b } = openingSpans(w, o), q = wallQuad(w, a, b, w.t + 2 / S), c = onWall(w, o.s), { u, n } = axis(w), at = (x: number, y: number): Point => ({ x: c.x + u.x * x + n.x * y, y: c.y + u.y * x + n.y * y });
    g.beginPath(); path(q); g.fillStyle = o.sill > 1300 && o.kind === "durchgang" ? "#e4e7ea" : "#fdfdfc"; g.fill(); g.strokeStyle = "#2a2f34"; g.lineWidth = 1; g.beginPath(); path([onWall(w, a, -w.t / 2), onWall(w, a, w.t / 2)], false); path([onWall(w, b, -w.t / 2), onWall(w, b, w.t / 2)], false); g.stroke();
    if (o.kind === "fenster") { g.beginPath(); path(wallQuad(w, a, b, Math.min(80, w.t * 0.4))); g.fillStyle = "#a9d8ee"; g.fill(); g.strokeStyle = "#2f6f8f"; g.lineWidth = 1.1; g.stroke(); g.beginPath(); if (o.sill > 100) { path([onWall(w, a, -w.t / 2), onWall(w, b, -w.t / 2)], false); path([onWall(w, a, w.t / 2), onWall(w, b, w.t / 2)], false); } if (/2fl|boden2|3fl|hebeschiebe/.test(o.style)) for (const f of o.style === "3fl" ? [1 / 3, 2 / 3] : [0.5]) path([onWall(w, a + (b - a) * f, -w.t * 0.2), onWall(w, a + (b - a) * f, w.t * 0.2)], false); g.stroke(); }
    else if (o.kind === "durchgang") { g.setLineDash([4, 3]); g.beginPath(); path([onWall(w, a, -w.t / 2), onWall(w, b, -w.t / 2)], false); path([onWall(w, a, w.t / 2), onWall(w, b, w.t / 2)], false); g.strokeStyle = "#8b949c"; g.stroke(); g.setLineDash([]); }
    else if (o.kind === "tor") { g.beginPath(); path(wallQuad(w, a, b, 60)); g.fillStyle = openingColor(o); g.fill(); g.strokeStyle = "#444b52"; g.stroke(); }
    else if (slides(o)) { const f = o.flip & 1 ? 1 : -1, y = o.style === "schiebe" ? (o.flip & 2 ? -1 : 1) * (w.t / 2 + 35) : 0; g.beginPath(); path([at(-o.w / 2 + f * o.w * 0.55, y - 20), at(o.w / 2 + f * o.w * 0.55, y - 20), at(o.w / 2 + f * o.w * 0.55, y + 20), at(-o.w / 2 + f * o.w * 0.55, y + 20)]); g.fillStyle = openingColor(o); g.fill(); g.strokeStyle = "#444b52"; g.stroke(); }
    for (const { hinge, shut, open, r } of swing(o)) { const y0 = (Math.sign(open[1]) * w.t) / 2, H = to(at(hinge[0], y0)), O = to(at(open[0], open[1] + y0)), E = to(at(shut[0], y0)), a0 = Math.atan2(E.y - H.y, E.x - H.x), a1 = Math.atan2(O.y - H.y, O.x - H.x); let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; g.beginPath(); g.moveTo(H.x, H.y); g.arc(H.x, H.y, r * S, a0, a1, da < 0); g.closePath(); g.fillStyle = "rgba(90,150,205,.13)"; g.fill(); g.beginPath(); g.arc(H.x, H.y, r * S, a0, a1, da < 0); g.strokeStyle = "rgba(50,70,90,.65)"; g.lineWidth = 0.9; g.stroke(); g.beginPath(); g.moveTo(H.x, H.y); g.lineTo(O.x, O.y); g.strokeStyle = "#23272b"; g.lineWidth = Math.max(2, 42 * S); g.stroke(); g.strokeStyle = openingColor(o); g.lineWidth = Math.max(0.8, 42 * S - 1.6); g.stroke(); }
  }
  private stamps(g: CanvasRenderingContext2D, h: House, lv: Level, s: PlanState, S: number, to: (p: Point) => Point): void {
    for (const r of lv.rooms) { const c = to(r.center), size = Math.sqrt(r.area) * 1000 * S; if (size < 46) continue; const big = Math.min(15, Math.max(10, size / 11)), T = [r.name, `${m2(r.area)} m²`], w = Math.max(...T.map((t, i) => { g.font = `${i ? 500 : 700} ${i ? big - 2 : big}px system-ui, sans-serif`; return g.measureText(t).width; })) + 16; g.fillStyle = s.paper ? "rgba(255,255,255,.85)" : "rgba(255,255,255,.86)"; g.beginPath(); g.roundRect(c.x - w / 2, c.y - big - 4, w, big * 2 + 8, 7); g.fill(); g.textAlign = "center"; g.textBaseline = "middle"; T.forEach((t, i) => { g.font = `${i ? 500 : 700} ${i ? big - 2 : big}px system-ui, sans-serif`; g.fillStyle = i ? "#4a525a" : "#15191d"; g.fillText(t, c.x, c.y + (i ? big * 0.58 : -big * 0.52)); }); }
    void h;
  }
  dim(g: CanvasRenderingContext2D, a: Point, b: Point, off: number, to: (p: Point) => Point, color: string, S: number, text = meters(dist(a, b))): void {
    const L = dist(a, b); if (L * S < 7) return; const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L }, p = to({ x: a.x + n.x * off, y: a.y + n.y * off }), q = to({ x: b.x + n.x * off, y: b.y + n.y * off }), A = to(a), B = to(b), ux = (q.x - p.x) / (L * S), uy = (q.y - p.y) / (L * S);
    g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); for (const [e, w] of [[p, A], [q, B]] as const) { const d = Math.hypot(e.x - w.x, e.y - w.y) || 1, k = Math.min(1, 14 / d); g.moveTo(e.x + (w.x - e.x) * k, e.y + (w.y - e.y) * k); g.lineTo(e.x - ((w.x - e.x) / d) * 4, e.y - ((w.y - e.y) / d) * 4); g.moveTo(e.x - (ux - uy) * 4.2, e.y - (uy + ux) * 4.2); g.lineTo(e.x + (ux - uy) * 4.2, e.y + (uy + ux) * 4.2); } g.stroke();
    g.font = "600 11px system-ui, sans-serif"; const w = g.measureText(text).width; if (w > L * S + 26) return; let ang = Math.atan2(q.y - p.y, q.x - p.x); if (ang > Math.PI / 2 + 0.01 || ang <= -Math.PI / 2 + 0.01) ang += Math.PI; g.save(); g.translate((p.x + q.x) / 2, (p.y + q.y) / 2); g.rotate(ang); g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(text, 0, -4); g.restore();
  }
  /** Maßketten außen: Öffnungen, Achsen und Gesamtmaß je Seite */
  private autoDims(g: CanvasRenderingContext2D, h: House, lv: Level, S: number, to: (p: Point) => Point, ink: string, soft: string): void {
    const P = lv.outline.flat(); if (!P.length || S < 0.012) return; const x0 = Math.min(...P.map((p) => p.x)), x1 = Math.max(...P.map((p) => p.x)), y0 = Math.min(...P.map((p) => p.y)), y1 = Math.max(...P.map((p) => p.y)), gap = 30 / S, out = lv.faces.filter((f) => !f.room && f.side);
    const side = (nx: number, ny: number) => { const horiz = ny !== 0, C = new Set<number>(), D = new Set<number>(); for (const f of out) { const L = dist(f.p0, f.p1), ux = (f.p1.x - f.p0.x) / L, uy = (f.p1.y - f.p0.y) / L; if (uy * nx - ux * ny < 0.99) continue; const v = (p: Point) => Math.round(horiz ? p.x : p.y); C.add(v(f.p0)).add(v(f.p1)); D.add(v(f.p0)).add(v(f.p1)); for (const o of h.openings) if (o.wall === f.wall.id) { const s = openingSpans(f.wall, o); for (const q of [s.a, s.b]) { const p = onWall(f.wall, q); if (segDist(p, f.p0, f.p1) < f.wall.t / 2 + 6) C.add(v(p)); } } }
      const base = horiz ? (ny < 0 ? y0 : y1) : nx < 0 ? x0 : x1, sg = horiz ? ny : nx, chain = (set: Set<number>, row: number, col: string) => { const V = [...set].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 3); for (let i = 1; i < V.length; i++) { const a = horiz ? { x: V[i - 1], y: base + sg * gap * row } : { x: base + sg * gap * row, y: V[i - 1] }, b = horiz ? { x: V[i], y: a.y } : { x: a.x, y: V[i] }; this.dim(g, a, b, 0, to, col, S); } return V.length; };
      const n = chain(C, 1, soft), all = horiz ? new Set([Math.round(x0), Math.round(x1)]) : new Set([Math.round(y0), Math.round(y1)]); if (n > 2 && D.size > 2 && D.size < C.size) { chain(D, 2, soft); chain(all, 3, ink); } else chain(all, n > 2 ? 2 : 1, ink); };
    side(0, -1); side(0, 1); side(-1, 0); side(1, 0);
  }
  private roofs(g: CanvasRenderingContext2D, h: House, s: PlanState, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void): void {
    for (const r of h.roofs) { if (r.storey !== s.storey && !(s.sel.has(r.id))) continue; g.beginPath(); for (const f of roofFaces(r)) path(f.pts.map((p) => roofWorld(r, p))); g.strokeStyle = s.sel.has(r.id) ? "#36a3ff" : "rgba(226,130,90,.8)"; g.lineWidth = s.sel.has(r.id) ? 2.2 : 1.2; g.setLineDash([10, 5]); g.stroke(); g.setLineDash([]); if (s.sel.has(r.id)) { g.fillStyle = "rgba(54,163,255,.08)"; g.fill(); } }
    void to;
  }
  private lines(g: CanvasRenderingContext2D, h: House, s: PlanState, S: number, to: (p: Point) => Point): void {
    const st = storeyOf(h, s.storey), e = elevation(h, st.id); g.lineCap = "round"; g.lineJoin = "round";
    for (const l of h.lines) { let on = false; for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], z = (a[2] + b[2]) / 2; if (z < e - st.slab || z > e + st.h) continue; const p = to({ x: a[0], y: a[1] }), q = to({ x: b[0], y: b[1] }); on = true; for (const [w, c] of [[Math.max(3.4, l.w * S + 1.6), "rgba(20,24,28,.75)"], [Math.max(2, l.w * S), l.color]] as const) { g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } if (s.sel.has(l.id) || s.bad.has(l.id)) { g.lineWidth = Math.max(5, l.w * S + 5); g.strokeStyle = s.bad.has(l.id) ? "rgba(229,55,43,.5)" : "rgba(54,163,255,.5)"; g.stroke(); } } void on; } g.lineCap = "butt";
  }
  private ghost(g: CanvasRenderingContext2D, h: House, G: Ghost, vp: Viewport, k: number, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void, S: number): void {
    const col = G.color ?? (G.bad ? "#ff5a4d" : "#36a3ff"); for (const [a, b] of G.guides ?? []) { g.beginPath(); path([a, b], false); g.setLineDash([5, 5]); g.strokeStyle = "#ff9f1c"; g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
    for (const w of G.walls ?? []) { g.beginPath(); path(wallQuad(w)); g.fillStyle = "rgba(255,209,102,.72)"; g.fill(); g.strokeStyle = "#ff9f1c"; g.lineWidth = 1.4; g.stroke(); }
    if (G.poly?.length) { g.beginPath(); path(G.poly, !!G.closed); if (G.closed) { g.fillStyle = "rgba(255,209,102,.25)"; g.fill(); } g.strokeStyle = "#ff9f1c"; g.lineWidth = 2; g.stroke(); for (const p of G.poly) { const q = to(p); g.beginPath(); g.arc(q.x, q.y, 4, 0, 7); g.fillStyle = "#fff"; g.fill(); g.stroke(); } }
    for (const it of G.items ?? []) { g.globalAlpha = 0.85; this.item(g, h, it, { sel: new Set(), paper: false } as unknown as PlanState, vp, k, to, path); g.globalAlpha = 1; g.beginPath(); path(itemQuad(it)); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); g.globalAlpha = 0.14; g.fillStyle = col; g.fill(); g.globalAlpha = 1; }
    if (G.opening) { this.opening(g, G.opening.wall, G.opening.o, S, to, path); g.beginPath(); path(wallQuad(G.opening.wall, G.opening.o.s - G.opening.o.w / 2, G.opening.o.s + G.opening.o.w / 2)); g.strokeStyle = col; g.lineWidth = 2.5; g.stroke(); }
    for (const d of G.dims ?? []) this.dim(g, d.a, d.b, d.off, to, "#ffb347", S); for (const t of G.text ?? []) { const q = to(t.at); this.halo(g, t.text, q.x, q.y, 13, "#ffd38a", "rgba(15,18,21,.85)", 700); }
    if (G.snap) { const q = to(G.snap); g.strokeStyle = "#37d67a"; g.lineWidth = 2; g.beginPath(); if (G.snap.kind === "ecke") g.rect(q.x - 6, q.y - 6, 12, 12); else if (G.snap.kind === "mitte") { g.moveTo(q.x - 7, q.y + 5); g.lineTo(q.x + 7, q.y + 5); g.lineTo(q.x, q.y - 7); g.closePath(); } else if (G.snap.kind !== "raster") { g.moveTo(q.x - 6, q.y - 6); g.lineTo(q.x + 6, q.y + 6); g.moveTo(q.x + 6, q.y - 6); g.lineTo(q.x - 6, q.y + 6); } else g.arc(q.x, q.y, 2.5, 0, 7); g.stroke(); }
  }
  /** Griffe zum Ziehen für die Auswahl */
  handles(h: House, s: PlanState): { id: string; handle: Handle }[] {
    const A = arcOf(h, s.sel); if (A && !A.ring && A.chain[0].storey === s.storey && A.chain[0].type !== "trenner") { const id = A.chain[0].id; return [{ id, handle: { kind: "a", at: A.a } }, { id, handle: { kind: "b", at: A.b } }, { id, handle: { kind: "bend", at: A.mid } }]; } if (s.sel.size !== 1) return []; const id = [...s.sel][0], out: { id: string; handle: Handle }[] = [], w = h.walls.find((x) => x.id === id); if (w) return [{ id, handle: { kind: "a", at: w.a } }, { id, handle: { kind: "b", at: w.b } }];
    const it = h.items.find((x) => x.id === id && x.storey === s.storey); if (it && !defOf(h, it.def).person) { const r = 24 / this.vp.scale; return [{ id, handle: { kind: "rot", at: itemWorld(it, { x: 0, y: -it.d / 2 - r }) } }, { id, handle: { kind: "size", at: itemWorld(it, { x: it.w / 2, y: it.d / 2 }) } }]; }
    const z = h.zones.find((x) => x.id === id); if (z) { z.pts.forEach((p, i) => out.push({ id, handle: { kind: "pt", i, at: p } })); const n = ZONE[z.type].line ? z.pts.length - 1 : z.pts.length; for (let i = 0; i < n; i++) { const a = z.pts[i], b = z.pts[(i + 1) % z.pts.length]; if (dist(a, b) * this.vp.scale > 60) out.push({ id, handle: { kind: "mid", i, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } }); } return out; }
    const o = h.openings.find((x) => x.id === id), ow = o && h.walls.find((x) => x.id === o.wall); if (o && ow) return [{ id, handle: { kind: "w0", at: onWall(ow, o.s - o.w / 2) } }, { id, handle: { kind: "w1", at: onWall(ow, o.s + o.w / 2) } }];
    const u = h.underlays.find((x) => x.id === id); if (u) return [{ id, handle: { kind: "scale", at: { x: u.x + u.w * u.k, y: u.y - u.h * u.k } } }]; return out;
  }
  private selection(g: CanvasRenderingContext2D, h: House, s: PlanState, to: (p: Point) => Point, path: (P: Point[], c?: boolean) => void): void {
    const mark = (P: Point[], id: string) => { const sel = s.sel.has(id), bad = s.bad.has(id), hov = s.hover === id; if (!sel && !bad && !hov) return; g.beginPath(); path(P); if (sel || hov) { g.fillStyle = sel ? "rgba(54,163,255,.24)" : "rgba(54,163,255,.12)"; g.fill(); } else { g.fillStyle = "rgba(229,55,43,.16)"; g.fill(); } g.strokeStyle = bad ? "#ff4b3e" : "#36a3ff"; g.lineWidth = sel ? 2.4 : bad ? 2 : 1.3; g.stroke(); };
    for (const w of h.walls) if (w.storey === s.storey) mark(wallQuad(w), w.id); for (const i of h.items) { const p = s.people?.get(i.id); if ((p?.storey ?? i.storey) === s.storey) mark(itemQuad(p ? { ...i, x: p.x, y: p.y, rot: p.rot } : i), i.id); }
    for (const o of h.openings) { const w = h.walls.find((x) => x.id === o.wall); if (w?.storey === s.storey) mark(wallQuad(w, o.s - o.w / 2, o.s + o.w / 2, w.t + 40), o.id); } for (const z of h.zones) if (z.storey === s.storey && !ZONE[z.type].line) mark(z.pts, z.id); else if (s.sel.has(z.id)) { g.beginPath(); path(z.pts, false); g.strokeStyle = "#36a3ff"; g.lineWidth = 3; g.stroke(); }
    if (s.paper) return; for (const { handle: q } of this.handles(h, s)) { const p = to(q.at); g.beginPath(); if (q.kind === "bend") { g.arc(p.x, p.y, 8, 0, 7); g.fillStyle = "#ffb02e"; } else if (q.kind === "mid") { g.arc(p.x, p.y, 5, 0, 7); g.fillStyle = "rgba(54,163,255,.5)"; } else if (q.kind === "rot") { g.arc(p.x, p.y, 9, 0, 7); g.fillStyle = "#36a3ff"; } else { g.rect(p.x - 6, p.y - 6, 12, 12); g.fillStyle = "#fff"; } g.fill(); g.strokeStyle = q.kind === "rot" || q.kind === "mid" || q.kind === "bend" ? "#fff" : "#1478d4"; g.lineWidth = 2; g.stroke(); if (q.kind === "rot") { g.beginPath(); g.arc(p.x, p.y, 4, -2.4, 1.6); g.strokeStyle = "#fff"; g.lineWidth = 1.6; g.stroke(); } }
  }

  /* ---------- Finden ---------- */
  pick(h: House, s: PlanState, p: Point, tolPx = 7, skip?: (id: string) => boolean): Hit2 | null {
    const t = tolPx / this.vp.scale, no = (id: string) => !!skip?.(id); for (const q of this.handles(h, s)) if (dist(q.handle.at, p) < t * (q.handle.kind === "rot" ? 2 : 1.7)) return { kind: "handle", ...q };
    for (const l of h.labels) if (l.storey === s.storey && !no(l.id)) { const a = this.vp.toScreen(l.at), b = this.vp.toScreen(p); if (b.x > a.x - 3 && b.x < a.x + 20 + l.text.length * 7 && Math.abs(b.y - a.y) < 14) return { kind: "label", id: l.id }; }
    for (const [id, w] of s.people ?? []) if (w.storey === s.storey && dist(w, p) < Math.max(300, t * 1.6) && !no(id)) return { kind: "item", id };
    const I = s.opts.items ? h.items.filter((i) => i.storey === s.storey && !no(i.id) && !defOf(h, i.def).person) : [], on = (i: Item, e: number) => { const q = itemLocal(i, p); return Math.abs(q.x) <= i.w / 2 + e && Math.abs(q.y) <= i.d / 2 + e; }, small = (a: Item, b: Item) => a.w * a.d - b.w * b.d, rank = (i: Item) => (defOf(h, i.def).flat || isStair(i.def) ? 1 : 0);
    const hit = I.filter((i) => on(i, Math.min(i.w, i.d) * this.vp.scale < 14 ? t : 0)).sort((a, b) => rank(a) - rank(b) || small(a, b))[0]; if (hit && !rank(hit)) return { kind: "item", id: hit.id };
    for (const o of h.openings) { const w = h.walls.find((x) => x.id === o.wall); if (w?.storey !== s.storey || no(o.id)) continue; const a = axis(w), d = { x: p.x - w.a.x, y: p.y - w.a.y }, x = d.x * a.u.x + d.y * a.u.y, y = d.x * a.n.x + d.y * a.n.y; if (Math.abs(x - o.s) < o.w / 2 && Math.abs(y) < w.t / 2 + t) return { kind: "opening", id: o.id }; }
    for (const w of h.walls) if (w.storey === s.storey && !no(w.id) && segDist(p, w.a, w.b) < Math.max(w.t / 2, t)) return { kind: "wall", id: w.id };
    if (hit) return { kind: "item", id: hit.id };
    if (s.opts.lines) for (const l of h.lines) for (let i = 1; i < l.pts.length; i++) if (segDist(p, { x: l.pts[i - 1][0], y: l.pts[i - 1][1] }, { x: l.pts[i][0], y: l.pts[i][1] }) < l.w / 2 + t / 2) return { kind: "line", id: l.id };
    for (const d of h.dims) if (d.storey === s.storey && !no(d.id)) { const L = dist(d.a, d.b) || 1, n = { x: (-(d.b.y - d.a.y) / L) * d.off, y: ((d.b.x - d.a.x) / L) * d.off }; if (segDist(p, { x: d.a.x + n.x, y: d.a.y + n.y }, { x: d.b.x + n.x, y: d.b.y + n.y }) < t) return { kind: "dim", id: d.id }; }
    const r = level(h, s.storey).rooms.find((q) => inRoom(q, p)); if (r) return { kind: "room", id: r.key, room: r };
    for (const z of [...h.zones].reverse()) if (z.storey === s.storey && !no(z.id)) { if (z.type === "grundstueck" ? z.pts.some((a, i) => segDist(p, a, z.pts[(i + 1) % z.pts.length]) < Math.max(t, 80)) : ZONE[z.type].line ? z.pts.some((a, i) => i && segDist(p, z.pts[i - 1], a) < Math.max(t, z.type === "hecke" ? 350 : 60)) : pointInPolygon(p, z.pts)) return { kind: "zone", id: z.id }; }
    if (s.opts.roof) for (const q of h.roofs) if (q.storey === s.storey && !no(q.id) && roofFaces(q).some((f) => f.pts.some((a, i) => segDist(p, roofWorld(q, a), roofWorld(q, f.pts[(i + 1) % f.pts.length])) < t))) return { kind: "roof", id: q.id };
    for (const u of h.underlays) if (u.storey === s.storey && !no(u.id) && p.x > u.x && p.x < u.x + u.w * u.k && p.y < u.y && p.y > u.y - u.h * u.k) return { kind: "underlay", id: u.id };
    return null;
  }
}
