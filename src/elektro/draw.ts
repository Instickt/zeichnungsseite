/** Elektro im Grundriss: Schaltzeichen, gerechnete Kabelwege und Räume. Bildschirm und Druck benutzen dasselbe. */
import { svgEl } from "../canvas";
import type { PlanPage } from "../plan/model";
import type { Point, Viewport } from "../viewport";
import type { Circuit, Plan } from "./circuits";
import { KIND, area, devName, isHome, type Dev, type ElDevice, type Room, type Site } from "./model";
import { pointInPolygon } from "../plan/polygon";
import { alongSide, sideOf } from "./outfit";
import { innerPoint, isLink } from "./site";
import { dataOf } from "./store";
import { symbol } from "./symbols";

/** gemeinsamer Zustand der Fenster: Vorschau, hervorgehobener Stromkreis, Kabel an oder aus */
export const elState: { ghosts: Dev[]; hidden: Set<string>; room: string | null; focus: number | null; cables: boolean } = { ghosts: [], hidden: new Set(), room: null, focus: null, cables: true };

export interface ElView { site: Site; plan: Plan | null; devs: Map<string, Dev>; byDev: Map<string, Circuit>; lanes: Map<number, number> }
export interface ElCtx { vp: Viewport; page: PlanPage; isSelected?: (id: string) => boolean; /** heller Untergrund (Grundriss oder Papier) */ light?: boolean; el?: ElView | null }

const views = new WeakMap<object, ElView>();
export function elView(page: PlanPage): ElView | null {
  const d = dataOf(page); if (!d) return null;
  let v = views.get(d); if (v) return v;
  v = { site: d.site, plan: d.plan, devs: new Map(d.site.devs.map((x) => [x.id, x])), byDev: new Map(), lanes: d.plan ? lanesOf(d.plan) : new Map() };
  for (const c of d.plan?.circuits ?? []) for (const x of c.devs) v.byDev.set(x.id, c);
  views.set(d, v); return v;
}

/** Kabel, die ein Stück gemeinsam laufen, bekommen verschiedene Spuren (0, 1, −1, 2 …) */
export function lanesOf(p: Plan): Map<number, number> {
  const own = new Map<number, Set<string>>(), used: Set<string>[] = [], out = new Map<number, number>(), G = 160;
  for (const c of p.circuits) {
    const s = new Set<string>();
    for (const b of c.route.branches) for (let i = 1; i < b.pts.length; i++) { const a = b.pts[i - 1], e = b.pts[i], n = Math.max(1, Math.ceil(Math.hypot(e.x - a.x, e.y - a.y) / 80)); for (let j = 0; j <= n; j++) s.add(`${Math.round((a.x + ((e.x - a.x) * j) / n + 37) / G)},${Math.round((a.y + ((e.y - a.y) * j) / n + 37) / G)}`); }
    own.set(c.no, s);
  }
  for (const c of [...p.circuits].sort((a, b) => own.get(b.no)!.size - own.get(a.no)!.size)) {
    const s = own.get(c.no)!; let i = 0; for (; ; i++) { const u = (used[i] ??= new Set()); let hit = false; for (const k of s) if (u.has(k)) { hit = true; break; } if (!hit) break; }
    for (const k of s) used[i].add(k); out.set(c.no, i % 2 ? (i + 1) / 2 : -i / 2);
  }
  return out;
}

/** helle Farben auf Papier und Grundriss abdunkeln, sonst sind Gelb und Hellgrün nicht zu lesen */
export function ink(hex: string, light?: boolean): string {
  if (!light) return hex;
  const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.round(v * 0.62).toString(16).padStart(2, "0");
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const F = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const touch = () => document.documentElement.classList.contains("m");
const GAP = () => (touch() ? 2.1 : 2.6);

/** Kabelweg eines Abzweigs auf dem Bildschirm, seitlich um seine Spur versetzt und rechtwinklig angeschlossen */
function branchPath(P: Point[], off: number, fromBoard: boolean): Point[] {
  if (P.length < 2) return P;
  const o = { x: off, y: off }, side = (a: Point, b: Point): Point => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, k = o.x * u.x + o.y * u.y; return { x: a.x + o.x - u.x * k, y: a.y + o.y - u.y * k }; };
  const n = P.length - 1, mid = P.slice(1, n).map((q) => ({ x: q.x + o.x, y: q.y + o.y }));
  return [...(fromBoard ? [P[0], side(P[0], P[1])] : [{ x: P[0].x + o.x, y: P[0].y + o.y }]), ...mid, side(P[n], P[n - 1]), P[n]];
}
const paths = (v: ElView, c: Circuit, vp: Viewport): Point[][] => { const off = (v.lanes.get(c.no) ?? 0) * GAP(), b0 = v.plan!.board.at; return c.route.branches.map((b) => branchPath(b.pts.map((q) => vp.toScreen(q)), off, Math.hypot(b.pts[0].x - b0.x, b.pts[0].y - b0.y) < 5)); };

export function drawCables(g: SVGGElement, c: ElCtx): void {
  const v = c.el ?? elView(c.page), focus = elState.focus; if (!v?.plan || !elState.cables) return;
  const w = touch() ? 1.5 : 1.8; let o = "";
  for (const k of [...v.plan.circuits].sort((a, b) => Number(a.no === focus) - Number(b.no === focus))) {
    const on = focus === k.no, L = paths(v, k, c.vp), d = L.map((P) => `M${P.map((q) => F(q.x, q.y)).join("L")}`).join(""), col = ink(k.color, c.light);
    const dots = L.slice(1).map((P) => `<circle cx="${P[0].x.toFixed(1)}" cy="${P[0].y.toFixed(1)}" r="${on ? 3 : 2}" fill="${col}"/>`).join("");
    o += `<g class="el-cable${on ? " on" : ""}" data-circuit="${k.no}"${focus !== null && !on ? ' opacity=".14"' : ""} fill="none" stroke-linejoin="round" stroke-linecap="round">${on ? `<path d="${d}" stroke="${col}" stroke-width="9" stroke-opacity=".25"/>` : ""}<path d="${d}" stroke="${col}" stroke-width="${on ? w + 1.2 : w}"/>${dots}</g>`;
  }
  const G = svgEl("g", { class: "el-cables", "pointer-events": "none" }); G.innerHTML = o; g.append(G);
}
/** Stromkreis unter dem Finger */
export function cableAt(v: ElView | null, vp: Viewport, w: Point, tol: number): Circuit | null {
  if (!v?.plan || !elState.cables) return null;
  const s = vp.toScreen(w); let best: Circuit | null = null, bd = tol;
  for (const c of v.plan.circuits) for (const P of paths(v, c, vp)) for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], x = b.x - a.x, y = b.y - a.y, t = Math.max(0, Math.min(1, ((s.x - a.x) * x + (s.y - a.y) * y) / (x * x + y * y || 1))), d = Math.hypot(s.x - a.x - x * t, s.y - a.y - y * t);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/** Größe des Schaltzeichens in Bildpunkten: große Räume im Betrieb größer, nie kleiner als lesbar */
export function symbolSize(v: ElView | null, d: Pick<Dev, "room">, scale: number): number {
  const r = v?.site.rooms.find((x) => x.id === d.room), big = !!v && !isHome(v.site) && (!r || area(r) > 150);
  return Math.max((big ? 1050 : 330) * scale, touch() ? 15 : 17);
}
function devSvg(d: Dev, c: ElCtx, v: ElView | null, cls = ""): string {
  const k = v?.byDev.get(d.id), ghost = cls === "el-ghost", s = symbolSize(v, d, c.vp.scale), rot = d.dir === undefined ? 0 : -d.dir, p = c.vp.toScreen(d.at), sel = !ghost && c.isSelected?.(d.id);
  const col = ghost ? (c.light ? "#c25e00" : "#ffb74d") : k ? ink(k.color, c.light) : c.light ? "#3a4550" : KIND[d.kind].role === "daten" ? "#b9c4d0" : "#eef1f4", fill = c.light ? "#ffffff" : "#1a1d21";
  const dim = elState.focus !== null && k?.no !== elState.focus && !ghost && d.kind !== "verteiler" ? ' opacity=".25"' : "";
  // Text im Zeichen bleibt lesbar; Farben stehen fest am Zeichen, damit der Druck gleich aussieht
  const g = symbol(d).replace(/<text x="([-.\d]+)" y="([-.\d]+)"/g, (_, x, y) => `<text transform="translate(${x} ${y}) rotate(${-rot})"`).replace(/class="el-fill"/g, `fill="${fill}"`).replace(/class="(el-dot|el-solid)"/g, `fill="${col}"`)
    .replace(/class="el-glow"/g, `fill="${c.light ? "#ffe58a" : "#ffd54a"}" fill-opacity="${c.light ? 0.6 : 0.2}" stroke="none"`).replace(/class="el-t"/g, `fill="${col}" stroke="none" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="Helvetica,Arial,sans-serif"`);
  const ring = sel ? `<circle cx="${d.dir === undefined ? 0 : 0.4}" r=".78" fill="${col}" fill-opacity=".16" stroke="${c.light ? "#111" : "#fff"}" stroke-dasharray="${4 / s} ${3 / s}"/>` : ghost ? `<circle cx="${d.dir === undefined ? 0 : 0.4}" r=".72" fill="#f57c00" fill-opacity=".16" stroke="none"/>` : "";
  return `<g class="el-dev ${cls}" data-dev="${esc(d.id)}" transform="translate(${F(p.x, p.y)}) rotate(${rot}) scale(${s.toFixed(2)})" fill="none" stroke="${col}" stroke-width="${((touch() ? 1.6 : 1.9) / s).toFixed(4)}" stroke-linecap="round" stroke-linejoin="round"${dim}>${ring}${g}</g>`;
}
const append = (g: SVGGElement, html: string, attrs: Record<string, string> = {}) => { if (!html) return; const G = svgEl("g", attrs); G.innerHTML = html; g.append(G); };

export function drawEl(g: SVGGElement, e: ElDevice, c: ElCtx): void {
  if (elState.hidden.has(e.id)) return;
  const v = c.el === undefined ? elView(c.page) : c.el, d = v?.devs.get(e.id) ?? { ...e, room: "" };
  append(g, devSvg(d, c, v), { "data-id": e.id });
}
/** Nummern an festen Geräten und an Geräten aus den anderen Bereichen */
export function drawTags(g: SVGGElement, c: ElCtx): void {
  const v = c.el ?? elView(c.page); if (!v?.plan) return;
  let o = "";
  for (const d of v.site.devs) {
    const k = v.byDev.get(d.id); if (!k || (KIND[d.kind].role !== "fest" && !isLink(d.id)) || (elState.focus !== null && elState.focus !== k.no)) continue;
    const p = c.vp.toScreen(d.at), a = ((d.dir ?? (isLink(d.id) ? 270 : 90)) * Math.PI) / 180, s = symbolSize(v, d, c.vp.scale), r = isLink(d.id) ? 30 : s * 1.05 + 9, x = p.x + Math.cos(a) * r, y = p.y - Math.sin(a) * r, col = ink(k.color, c.light), t = isLink(d.id) ? `${k.id}${k.open ? " · kW fehlt" : ""}` : k.id, w = t.length * 6.3 + 10;
    o += `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - 8).toFixed(1)}" width="${w.toFixed(1)}" height="16" rx="8" fill="${c.light ? "#fff" : "#1a1d21"}" stroke="${col}"/><text x="${x.toFixed(1)}" y="${(y + 3.9).toFixed(1)}" font-family="Helvetica,Arial,sans-serif" font-size="11" font-weight="700" text-anchor="middle" fill="${col}">${esc(t)}</text>`;
  }
  append(g, o, { class: "el-tags", "pointer-events": "none" });
}
export function drawRooms(g: SVGGElement, c: ElCtx): void {
  const v = c.el ?? elView(c.page); if (!v) return;
  let o = ""; const P = (r: Room) => r.pts.map((q) => { const s = c.vp.toScreen(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" ");
  for (const r of v.site.rooms) {
    if (r.own || elState.room === r.id) o += `<polygon points="${P(r)}" fill="${elState.room === r.id ? "#f57c00" : "none"}" fill-opacity=".14" stroke="${elState.room === r.id ? "#f57c00" : c.light ? "#55606c" : "#7a8593"}" stroke-dasharray="7 5"/>`;
    const q = c.vp.toScreen(innerPoint(r.pts)), wpx = Math.sqrt(area(r)) * 1000 * c.vp.scale; if (wpx < 46) continue;
    const s = wpx < 110 ? 10.5 : 14, D = v.site.devs.filter((d) => d.room === r.id).map((d) => c.vp.toScreen(d.at));
    // Beschriftung dorthin, wo am wenigsten Schaltzeichen sitzen
    const free = (x: number, yy: number) => (pointInPolygon(c.vp.toWorld({ x, y: yy }), r.pts) ? Math.min(60, ...D.map((p) => Math.hypot((p.x - x) * 0.6, p.y - yy))) : -1), spots = [[0, -26], [0, 30], [0, -52], [0, 56], [-wpx / 4, -8], [wpx / 4, -8]].map(([x, yy]) => ({ x: q.x + x, y: q.y + yy, f: free(q.x + x, q.y + yy) })), top = spots.reduce((a, b) => (b.f > a.f + 6 ? b : a)); q.x = top.x; const y = top.y;
    o += `<g font-family="Helvetica,Arial,sans-serif" text-anchor="middle" paint-order="stroke" stroke="${c.light ? "#fff" : "#1a1d21"}" stroke-width="4" stroke-linejoin="round"><text x="${q.x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${s}" font-weight="600" fill="${c.light ? "#2b333b" : "#cfd6de"}">${esc(r.name)}</text><text x="${q.x.toFixed(1)}" y="${(y + s * 1.2).toFixed(1)}" font-size="${s * 0.8}" fill="${c.light ? "#5a6570" : "#98a3af"}">${area(r).toLocaleString("de-DE", { maximumFractionDigits: 1 })} m²</text></g>`;
  }
  append(g, o, { class: "el-rooms", "pointer-events": "none" });
}
export function drawGhosts(g: SVGGElement, c: ElCtx, list: Dev[] = elState.ghosts): void { const v = elView(c.page); append(g, list.map((d) => devSvg(d, c, v, "el-ghost")).join(""), { class: "el-ghosts", "pointer-events": "none" }); }

/** Abstände zu beiden Ecken, solange ein Bauteil bewegt wird */
export function drawDims(g: SVGGElement, c: ElCtx, d: Dev): void {
  const v = elView(c.page), s = v && sideOf(v.site, d); if (!s) return;
  const t = alongSide(s, d.at), n = (s.dir * Math.PI) / 180, k = 30 / c.vp.scale, at = (x: number) => c.vp.toScreen({ x: s.a.x + s.u.x * x + Math.cos(n) * k, y: s.a.y + s.u.y * x + Math.sin(n) * k });
  const one = (a: number, b: number) => { if (b - a < 20) return ""; const A = at(a), B = at(b), m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }; return `<path d="M${F(A.x, A.y)}L${F(B.x, B.y)}" stroke="#ff9f43" stroke-width="1.5" stroke-dasharray="4 3"/><rect x="${(m.x - 27).toFixed(1)}" y="${(m.y - 10).toFixed(1)}" width="54" height="20" rx="5" fill="#f57c00"/><text x="${m.x.toFixed(1)}" y="${(m.y + 4.3).toFixed(1)}" font-family="Helvetica,Arial,sans-serif" font-size="12" font-weight="700" text-anchor="middle" fill="#17130c">${((b - a) / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m</text>`; };
  append(g, one(0, t) + one(t, s.len), { class: "el-dims", "pointer-events": "none" });
}

/** Zeilen für die Legende im Druck: Schaltzeichen, die wirklich vorkommen */
export function legendOf(v: ElView): { d: Dev; text: string }[] {
  const seen = new Map<string, Dev>(); for (const d of v.site.devs) if (!isLink(d.id) && !seen.has(d.kind)) seen.set(d.kind, d);
  return [...seen.values()].map((d) => ({ d: { ...d, name: undefined, dir: undefined }, text: KIND[d.kind].name }));
}
export const legendSymbol = (d: Dev, x: number, y: number): string => `<g transform="translate(${x} ${y})">${devSvg({ ...d, at: { x: 0, y: 0 }, room: "", id: "" }, { vp: { scale: 0, toScreen: () => ({ x: 0, y: 0 }) } as unknown as Viewport, page: null as never, light: true }, null)}</g>`;
export { devName };
