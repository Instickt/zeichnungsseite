/**
 * „Haus aufzeichnen“ ohne Grundriss: Wände grob mit dem Finger ziehen → Breite, Tiefe, Wandstärken → Türen und Fenster hineinziehen.
 * Die Wände entstehen erst mit „Wände übernehmen“, als ein Rückgängig-Schritt.
 */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { DOOR_DEFAULT, snapToWall } from "./building";
import type { PlanEditor } from "./editor";
import { activeLevel, hasLevels, levelOfElement } from "./levels";
import { newId, type Opening, type PlanElement, type Wall } from "./model";
import { setupLock, type Hold } from "./planLock";
import { axesOf, houseOf, sortWalls, spanOf, type Axis } from "./sketch";
import { parsePlanLength } from "./units";

export interface SketchEnv {
  host: HTMLElement; editor: PlanEditor; viewport: () => Viewport; toast: (t: string, k?: "info" | "error") => void;
  render: () => void; renderOver: () => void; start: () => boolean; stop: () => void; devices: () => void; roof: () => void;
  drawPreview: (g: SVGGElement, e: PlanElement) => void; show: (a: Point, b: Point, bottom: number, left: number) => void;
  hold: (on: Hold) => void; isTouch: () => boolean; hasPlan: () => boolean;
}
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...c: (Node | string)[]) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
const PIC = {
  door: `<path d="M7 5V21M7 5H21M21 5A16 16 0 0 1 7 21"/>`, window: `<path d="M3 9H25V17H3ZM3 13H25"/>`,
};
const m = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 }), cm = (mm: number) => (mm / 10).toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function setupSketch(env: SketchEnv) {
  const { editor } = env;
  let step: "draw" | "size" | "open" | null = null, strokes: Point[][] = [], path: Point[] | null = null, axes: Axis[] = [], where = { page: "", level: "" };
  let ghost: { kind: "door" | "window"; at: Point | null } | null = null, pick: "door" | "window" | null = null, down: Point | null = null;
  /** zuletzt eingegebene Wandstärken und Höhe gelten beim nächsten Mal weiter */
  const last = { outer: 240, inner: 120, height: 2500 }, size = { width: 0, depth: 0 };
  const pop = h("div", { class: "pl-bld-pop pl-detect-pop pl-smart-pop", id: "pl-sketch-pop", role: "dialog", "aria-label": "Haus aufzeichnen" });
  pop.hidden = true; env.host.append(pop);
  const lock = setupLock(env.host, "pl-sketch-lock", env.hold, env.isTouch);
  const btn = (id: string, text: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id, text, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };
  const row = (...b: Node[]) => h("div", { class: "pl-bld-pop-actions" }, ...b), help = (text: string) => h("p", { class: "pl-bld-pop-help", text });
  const paint = (s: typeof step, ...c: Node[]) => { step = s; pop.dataset.state = s ?? ""; pop.style.translate = ""; pop.replaceChildren(...c); pop.hidden = false; env.render(); };
  const origin = (): Point => { const s = spanOf(axes), r = (v: number) => Math.round(v / 100) * 100; return { x: r(s.x0), y: r(s.y0) }; };
  const house = () => houseOf(axes, { ...size, outer: last.outer, inner: last.inner }, origin());

  function open(): void {
    reset();
    if (!env.start()) return;
    where = { page: editor.page.id, level: activeLevel(editor.page).id };
    lock("locked"); askDraw();
  }
  function askDraw(): void {
    const n = strokes.length, S = axes.length ? sortWalls(axes) : null;
    paint("draw", h("h4", { text: n ? (S!.closed ? "Außen ist zu. Fehlen noch Wände?" : "Weiter zeichnen") : "Zeichne die Wände grob auf" }),
      help(!n ? "Außen herum, dann die Wände dazwischen. Darf ruhig wackeln, absetzen und neu ansetzen geht." : S!.closed ? "Zieh die Wände dazwischen oder tipp auf „Weiter“." : "Gelb ist, was ich verstanden habe. Zieh die Außenwände noch ganz herum."),
      row(...(n ? [btn("pl-sketch-next", "Weiter", askSize, true), btn("pl-sketch-undo", "Strich zurück", () => { strokes.pop(); axes = axesOf(strokes); askDraw(); })] : []), btn("pl-sketch-cancel", "Abbrechen", cancel)));
  }
  function askSize(): void {
    lock(null);
    const s = spanOf(axes), scaled = env.hasPlan(), err = h("div", { class: "field-error", role: "alert", id: "pl-sketch-err" });
    // Der Strich hat noch keinen Maßstab: Erst die Breite macht ihn. Liegt schon ein Plan darunter, passt die Zeichnung dazu
    let typedDepth = scaled || size.depth > 0;
    const ratio = s.width && s.depth ? s.depth / s.width : 1, round = (v: number) => Math.round(v / 50) * 50;
    if (!size.width) { size.width = round(s.width); size.depth = round(s.depth); if (!scaled) typedDepth = false; }
    const field = (id: string, label: string, unit: "m" | "cm", value: string, hint = "") => { const i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", id, "aria-label": `${label} in ${unit}`, placeholder: hint }); i.value = value; i.addEventListener("focus", () => i.select()); i.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok(); }); i.addEventListener("input", () => { if (id === "pl-sketch-depth") typedDepth = true; read(false); }); return { i, unit, el: h("label", { class: "pl-bld-pop-field" }, h("span", { text: `${label} in ${unit}` }), i) }; };
    const F = { width: field("pl-sketch-width", "Breite außen", "m", scaled || known ? m(size.width) : "", "z. B. 9,00"), depth: field("pl-sketch-depth", "Tiefe außen", "m", scaled || known ? m(size.depth) : "", "aus der Skizze"), outer: field("pl-sketch-outer", "Außenwand", "cm", cm(last.outer)), inner: field("pl-sketch-inner", "Innenwand", "cm", cm(last.inner)), height: field("pl-sketch-height", "Wandhöhe", "m", m(last.height)) };
    const read = (strict: boolean): boolean => {
      const get = (f: (typeof F)["width"]): number | null => { const r = f.i.value.trim() ? parsePlanLength(f.i.value, f.unit) : null; return r?.ok && r.mm > 0 ? r.mm : null; };
      const bad = (f: (typeof F)["width"], text: string): false => { if (strict) { err.textContent = text; f.i.focus(); } return false; };
      const w = get(F.width); if (!w) return bad(F.width, "Bitte die Breite vom Haus eintragen. Daraus kommt der Maßstab.");
      if (!typedDepth) F.depth.i.value = m(round(w * ratio));
      const v = { depth: get(F.depth), outer: get(F.outer), inner: get(F.inner), height: get(F.height) };
      for (const k of ["depth", "outer", "inner", "height"] as const) if (!v[k]) return bad(F[k], "Bitte hier ein Maß eintragen.");
      if (Math.min(w, v.depth!) < 4 * v.outer!) return bad(F.outer, "Für diese Wandstärke ist das Haus zu klein.");
      size.width = w; size.depth = v.depth!; last.outer = v.outer!; last.inner = v.inner!; last.height = v.height!; err.textContent = ""; known = true;
      fit(); env.render(); return true;
    };
    const ok = (): void => { if (read(true)) build(); };
    paint("size", h("h4", { text: "Wie groß ist das Haus?" }), h("div", { class: "pl-smart-heights" }, ...Object.values(F).map((f) => f.el)), err, row(btn("pl-sketch-ok", "Wände übernehmen", ok, true), btn("pl-sketch-back", "Zurück", () => { lock("locked"); size.width = size.depth = 0; known = false; fitSketch(); askDraw(); })));
    if (scaled) fit();
    if (!env.isTouch()) F.width.i.focus();
  }
  /** Breite schon eingetragen? Vorher ist jede Zahl nur geraten */
  let known = false;
  const fit = (): void => { const o = origin(); env.show(o, { x: o.x + size.width, y: o.y + size.depth * (env.isTouch() ? 1.3 : 1) }, env.isTouch() ? 330 : 0, env.isTouch() ? 0 : 320); };
  const fitSketch = (): void => { const s = spanOf(axes); env.show({ x: s.x0, y: s.y0 }, { x: s.x0 + s.width, y: s.y0 + s.depth }, env.isTouch() ? 190 : 0, env.isTouch() ? 0 : 320); };
  function build(): void {
    if (!same()) { cancel(); env.toast("Der Plan hat sich geändert. Bitte noch einmal zeichnen.", "error"); return; }
    const level = hasLevels(editor.page) ? { level: activeLevel(editor.page).id } : {}, W = house().map((w): Wall => ({ id: newId("wand"), type: "wall", shape: "rect", points: w.points, height: last.height, sketched: true, ...level }));
    editor.commit("Haus aufzeichnen", (p) => { const pg = p.pages.find((x) => x.id === p.activePageId)!; pg.elements.push(...W); pg.layers.gebaeude = { visible: true, locked: false }; });
    strokes = []; axes = []; askOpenings();
  }
  function askOpenings(): void {
    const tile = (kind: "door" | "window", text: string) => {
      const b = h("button", { type: "button", id: `pl-sketch-${kind}`, class: "pl-sketch-tile" + (pick === kind ? " on" : ""), "aria-pressed": String(pick === kind) });
      b.innerHTML = `<svg viewBox="0 0 28 26" width="32" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${PIC[kind]}</svg>`; b.append(h("span", { text }));
      // aus dem Fenster heraus in die Wand ziehen; nur antippen wählt aus, dann setzt ein Tipp auf die Wand
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); ghost = { kind, at: null }; });
      b.addEventListener("pointermove", (e) => { if (!ghost) return; ghost.at = outside(e) ? world(e) : null; env.renderOver(); });
      b.addEventListener("pointerup", (e) => { const g = ghost; ghost = null; if (g && outside(e)) { place(kind, world(e)); return; } env.renderOver(); });
      b.addEventListener("pointercancel", () => { ghost = null; env.renderOver(); });
      b.addEventListener("click", () => { pick = pick === kind ? null : kind; askOpenings(); });
      return b;
    };
    paint("open", h("h4", { text: "In die Wand ziehen" }), h("div", { class: "pl-sketch-tiles" }, tile("door", "Tür"), tile("window", "Fenster")),
      help(pick ? `Tipp auf die Wand, wo ${pick === "door" ? "die Tür" : "das Fenster"} hinkommt.` : `Zieh Tür oder Fenster ${env.isTouch() ? "mit dem Finger" : "mit der Maus"} auf eine Wand. Tür antippen dreht sie.`),
      row(btn("pl-sketch-done", "Fertig", cancel, true), btn("pl-sketch-device", "Gerät setzen", () => { cancel(); env.devices(); })), row(btn("pl-sketch-roof", "Dachschräge", () => { cancel(); env.roof(); })));
  }
  const outside = (e: PointerEvent): boolean => { const r = pop.getBoundingClientRect(), k = env.host.getBoundingClientRect(); return (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) && e.clientX > k.left && e.clientX < k.right && e.clientY > k.top && e.clientY < k.bottom; };
  // Am Handy sitzt das Bauteil über dem Finger, sonst sieht man die Wand nicht
  const world = (e: PointerEvent): Point => { const r = env.host.getBoundingClientRect(); return env.viewport().toWorld({ x: e.clientX - r.left, y: e.clientY - r.top - (e.pointerType === "touch" ? 34 : 0) }); };
  function opening(kind: "door" | "window", w: Point): Opening | null {
    const width = kind === "door" ? DOOR_DEFAULT.width : null, s = snapToWall(editor.page, activeLevel(editor.page).id, w, (env.isTouch() ? 46 : 30) / env.viewport().scale, width ?? 1000);
    return s && { id: "preview", type: "opening", kind, wallId: s.wall.id, at: s.at, angle: s.angle, width, height: kind === "door" ? DOOR_DEFAULT.height : null, sill: kind === "door" ? 0 : null, flip: 0, ...(s.wall.level ? { level: s.wall.level } : {}) };
  }
  function place(kind: "door" | "window", w: Point): void {
    const o = opening(kind, w);
    if (!o) { env.toast("Bitte direkt auf eine Wand ziehen.", "error"); env.renderOver(); return; }
    o.id = newId(kind === "door" ? "tuer" : "fenster");
    editor.commit(kind === "door" ? "Tür setzen" : "Fenster setzen", (p) => { p.pages.find((x) => x.id === p.activePageId)!.elements.push(o); });
    pick = null; askOpenings();
  }
  /** Tür unter dem Finger: andere Öffnungsrichtung */
  function turn(w: Point): boolean {
    const r = (env.isTouch() ? 26 : 14) / env.viewport().scale, lv = activeLevel(editor.page).id, door = editor.page.elements.find((e): e is Opening => e.type === "opening" && e.kind === "door" && levelOfElement(editor.page, e).id === lv && Math.hypot(e.at.x - w.x, e.at.y - w.y) < Math.max(r, (e.width ?? 900) / 2));
    if (door) editor.commit("Tür drehen", (p) => { const e = p.pages.find((x) => x.id === p.activePageId)!.elements.find((x) => x.id === door.id); if (e?.type === "opening") e.flip = ((e.flip + 1) % 4) as Opening["flip"]; });
    return !!door;
  }
  const same = () => where.page === editor.page.id && where.level === activeLevel(editor.page).id;
  function reset(): void { step = null; strokes = []; axes = []; path = null; ghost = null; pick = null; down = null; known = false; size.width = size.depth = 0; pop.hidden = true; pop.style.visibility = ""; pop.replaceChildren(); lock(null); }
  function cancel(): void { if (!step) return; reset(); env.stop(); env.render(); }

  const tool = {
    get hint(): string { return step === "open" ? "Tür oder Fenster in die Wand ziehen." : "Haus aufzeichnen: Wände grob ziehen, außen herum und dazwischen."; },
    onDown(w: Point): void { down = w; if (step === "draw") path = [w]; },
    onMove(w: Point): void { if (path) { path.push(w); if (path.length > 2) pop.style.visibility = "hidden"; env.renderOver(); } else if (step === "open" && pick && !env.isTouch()) { ghost = { kind: pick, at: w }; env.renderOver(); } },
    onUp(w: Point): void {
      const P = path; path = null; pop.style.visibility = "";
      if (step === "open" && down) { down = null; ghost = null; if (pick) place(pick, w); else turn(w); return; }
      down = null;
      if (step !== "draw" || !P) return;
      const X = [...P, w].map((q) => q.x), Y = [...P, w].map((q) => q.y);
      if (Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) * env.viewport().scale < 24) { env.renderOver(); return; }
      strokes.push([...P, w]); const A = axesOf(strokes);
      if (A.length) axes = A; else strokes.pop();
      askDraw();
    },
    onCancel(): void { path = null; down = null; pop.style.visibility = ""; env.renderOver(); },
    overlay(g: SVGGElement): void {
      if (!step) return;
      const vp = env.viewport(), pts = (P: Point[]) => P.map((q) => { const s = vp.toScreen(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" ");
      const line = (P: Point[], stroke: string, width: number, op = 1) => g.append(svgEl("polyline", { points: pts(P), fill: "none", stroke, "stroke-width": width, "stroke-opacity": op, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      if (step === "draw") {
        for (const s of strokes) line(s, "#ffffff", 5, 0.28);
        for (const a of axes) line(a.flat ? [{ x: a.a, y: a.c }, { x: a.b, y: a.c }] : [{ x: a.c, y: a.a }, { x: a.c, y: a.b }], "#ffcd1e", 6);
        if (path && path.length > 1) line(path, "#ffffff", 6, 0.9);
      }
      if (step === "size") {
        for (const w of house()) g.append(svgEl("polygon", { points: pts(w.points), fill: "rgba(242,169,28,0.75)", stroke: "#ffcd1e", "stroke-width": 1.5, class: "pl-sketch-wall" }));
        if (known) {
          // Maßkette über dem Haus
          const o = origin(), A = vp.toScreen({ x: o.x, y: o.y + size.depth }), B = vp.toScreen({ x: o.x + size.width, y: o.y + size.depth }), y = A.y - 20, t = svgEl("text", { x: A.x + (B.x - A.x) * (env.isTouch() ? 0.28 : 0.5), y: y - 8, fill: "#fff", "font-size": 14, "font-weight": 700, "text-anchor": "middle" });
          t.textContent = `${m(size.width)} m`; g.append(svgEl("path", { d: `M${A.x} ${y - 6}V${y + 6}M${A.x} ${y}H${B.x}M${B.x} ${y - 6}V${y + 6}`, stroke: "#fff", "stroke-width": 2, fill: "none" }), t);
        }
      }
      if (step === "open" && ghost?.at) {
        const o = opening(ghost.kind, ghost.at), s = vp.toScreen(ghost.at);
        if (o) env.drawPreview(g, o);
        g.append(svgEl("circle", { cx: s.x, cy: s.y, r: 9, fill: "none", stroke: o ? "#ffcd1e" : "#ff8a80", "stroke-width": 3 }));
      }
    },
  };
  return {
    tool, open, cancel,
    get active() { return step !== null; },
    get state() { return { step, axes, size: { ...size } }; },
    escape(): boolean { if (!step) return false; cancel(); return true; },
    leave(): void { if (step) { const had = strokes.length; reset(); if (had) env.toast("Haus aufzeichnen beendet. Es wurde nichts gezeichnet."); } },
    check(): void { if (step && !same()) cancel(); },
  };
}
