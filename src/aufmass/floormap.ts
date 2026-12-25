/** Grundriss von oben im Kamerabild: Wände, Türen, Standort, Blickrichtung und der Weg der Leitung. Zum Antippen, Schieben und Zoomen, wenn man seinen Standort wählt. */
import type { V3 } from "./geo";
import type { P2, Site } from "./walk";

export interface MapState { at?: P2 | null; /** Blickrichtung im Plan, Grad */ look?: number | null; runs?: V3[][]; live?: V3[]; holes?: V3[]; /** anzuzielende Ecken; `now` ist gerade dran */ corners?: P2[]; now?: number }
const NS = "http://www.w3.org/2000/svg", f = (n: number) => n.toFixed(0);
const path = (P: P2[], end = "") => (P.length ? `M${P.map((p) => `${f(p.x)} ${f(-p.y)}`).join("L")}${end}` : "");
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class FloorMap {
  readonly el = document.createElementNS(NS, "svg");
  private fixed = document.createElementNS(NS, "g");
  private live = document.createElementNS(NS, "g");
  private c: P2 = { x: 0, y: 0 };
  private span = 9000;
  private st: MapState = {};
  private shown = "";
  /** anderes Stockwerk zeigen */
  show(site: Site): void { this.site = site; this.walls(); this.shown = ""; this.paint(); }
  /** `px` = ungefähre Kantenlänge am Bildschirm, für gleich große Zeichen in jeder Zoomstufe */
  constructor(private site: Site, private px: number, cls = "au-floor") {
    this.el.setAttribute("class", cls); this.el.setAttribute("aria-hidden", "true"); this.el.append(this.fixed, this.live); this.walls();
  }
  private walls(): void {
    const { site } = this;
    this.fixed.innerHTML = `<path class="f-wall" d="${site.walls.map((w) => path(w.outline, "Z")).join("")}"/><path class="f-win" d="${site.gaps.filter((g) => !g.door).map((g) => path(g.rect, "Z")).join("")}"/><path class="f-door" d="${site.gaps.filter((g) => g.door).map((g) => path(g.rect, "Z")).join("")}"/>`;
  }
  view(c: P2, span = this.span): void { this.c = c; this.span = Math.min(200_000, Math.max(2500, span)); this.paint(); }
  get center(): P2 { return this.c; }
  get width(): number { return this.span; }
  set(s: MapState): void { this.st = s; this.paint(); }
  /** Bildschirmpunkt → Plan */
  at(x: number, y: number): P2 { const r = this.el.getBoundingClientRect(), k = this.span / Math.min(r.width, r.height); return { x: this.c.x + (x - r.left - r.width / 2) * k, y: this.c.y - (y - r.top - r.height / 2) * k }; }
  get mmPerPx(): number { const r = this.el.getBoundingClientRect(); return this.span / (Math.min(r.width, r.height) || this.px); }
  private paint(): void {
    const { st, span } = this, k = span / this.px, dot = (p: P2, r: number, cls: string) => `<circle class="${cls}" cx="${f(p.x)}" cy="${f(-p.y)}" r="${f(r * k)}"/>`;
    const text = (p: P2, t: string, size: number, dy: number, cls: string) => `<text class="${cls}" x="${f(p.x)}" y="${f(-p.y + dy * k)}" font-size="${f(size * k)}">${esc(t)}</text>`;
    let h = this.site.lines.map((l) => `<path class="f-plan" style="stroke:${/^#[0-9a-f]{3,8}$/i.test(l.color) ? l.color : "#3d9bff"}" d="${path(l.pts)}"/>`).join("");
    h += this.site.marks.map((m) => dot(m.p, 5, "f-mark") + (this.px > 250 ? text(m.p, m.label, 12, -9, "f-name") : "")).join("");
    h += (st.runs ?? []).filter((r) => r.length > 1).map((r) => `<path class="f-run" d="${path(r)}"/>`).join("") + (st.holes ?? []).map((p) => dot(p, 5, "f-hole")).join("");
    if (st.live && st.live.length > 1) h += `<path class="f-live" d="${path(st.live)}"/>` + dot(st.live.at(-1)!, 4, "f-tip");
    if (st.at) {
      const { x, y } = st.at, L = 52 * k;
      if (st.look != null) { const w = (a: number) => { const q = ((st.look! + a) * Math.PI) / 180; return { x: x + Math.cos(q) * L, y: y + Math.sin(q) * L }; }; h += `<path class="f-look" d="${path([st.at, w(-24), w(-8), w(8), w(24)], "Z")}"/>`; }
      if (st.corners) h += st.corners.map((c, i) => (i === (st.now ?? 0) ? `<path class="f-aim" d="${path([st.at!, c])}"/>` : "")).join("");
      h += dot(st.at, 9, "f-me") + dot({ x, y }, 4, "f-me-in");
    }
    (st.corners ?? []).forEach((c, i) => { h += dot(c, i === (st.now ?? 0) ? 11 : 8, i === (st.now ?? 0) ? "f-corner on" : "f-corner") + text(c, String(i + 1), 13, 4.6, "f-no"); });
    const box = `${f(this.c.x - span / 2)} ${f(-this.c.y - span / 2)} ${f(span)} ${f(span)}`;
    if (this.el.getAttribute("viewBox") !== box) this.el.setAttribute("viewBox", box);
    if (h !== this.shown) { this.shown = h; this.live.innerHTML = h; }
  }
}

/** Karte zum Antippen: Tippen setzt den Punkt, Ziehen verschiebt, zwei Finger oder + und − zoomen */
export function pickable(m: FloorMap, tap: (p: P2) => void): void {
  const on = new Map<number, { x: number; y: number }>(); let moved = false, gap = 0;
  const two = () => { const [a, b] = [...on.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  m.el.style.touchAction = "none";
  m.el.addEventListener("pointerdown", (e) => { m.el.setPointerCapture(e.pointerId); if (!on.size) moved = false; on.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (on.size === 2) { gap = two(); moved = true; } });
  m.el.addEventListener("pointermove", (e) => {
    const p = on.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!moved && Math.hypot(dx, dy) < 9) return; moved = true; p.x = e.clientX; p.y = e.clientY;
    if (on.size === 2) { const g = two(); m.view(m.center, m.width * (gap / Math.max(20, g))); gap = g; }
    else { const k = m.mmPerPx; m.view({ x: m.center.x - dx * k, y: m.center.y + dy * k }); }
  });
  const up = (e: PointerEvent, ok: boolean) => { if (on.delete(e.pointerId) && ok && !moved && !on.size) tap(m.at(e.clientX, e.clientY)); };
  m.el.addEventListener("pointerup", (e) => up(e, true)); m.el.addEventListener("pointercancel", (e) => up(e, false));
  m.el.addEventListener("wheel", (e) => { e.preventDefault(); m.view(m.center, m.width * (e.deltaY > 0 ? 1.2 : 1 / 1.2)); }, { passive: false });
}
