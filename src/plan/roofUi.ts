/** „Dachschräge“ an einer Wand: Wand antippen, Kniestock, Neigung und Raumhöhe eingeben. Vorschau sofort im Plan und von der Seite. */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import type { PlanEditor } from "./editor";
import type { PlanElement, Roof, Wall } from "./model";
import { canRoof, insideOf, oppositeOf, slopesOf } from "./roof";
import { parsePlanLength } from "./units";

export interface RoofEnv {
  host: HTMLElement; editor: PlanEditor; viewport: () => Viewport; toast: (t: string, k?: "info" | "error") => void; render: () => void;
  start: () => boolean; stop: () => void; hold: (on: boolean) => void; isTouch: () => boolean;
  /** Wand an dieser Stelle, auch knapp daneben */
  wallAt: (w: Point) => PlanElement | null;
  /** Leitung freihand zeichnen */
  draw: () => void;
  /** Haus zeigen, `bottom`/`left` px bleiben frei für das Fenster */
  show: (bottom: number, left: number) => void;
}
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...c: (Node | string)[]) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
const m = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export function setupRoof(env: RoofEnv) {
  const { editor } = env;
  let step: "wall" | "size" | "done" | null = null, id = "", live = false;
  /** zuletzt eingetragene Maße gelten beim nächsten Mal weiter */
  const last = { knee: 1000, angle: 35 };
  const pop = h("div", { class: "pl-bld-pop pl-detect-pop pl-smart-pop", id: "pl-roof-pop", role: "dialog", "aria-label": "Dachschräge" });
  pop.hidden = true; env.host.append(pop);
  const btn = (bid: string, text: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id: bid, text, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };
  const row = (...b: Node[]) => h("div", { class: "pl-bld-pop-actions" }, ...b), help = (text: string) => h("p", { class: "pl-bld-pop-help", text });
  const paint = (s: typeof step, ...c: Node[]) => { step = s; pop.dataset.state = s ?? ""; pop.style.translate = ""; pop.replaceChildren(...c); pop.hidden = false; env.render(); };
  const wall = (k = id): Wall | null => { const e = editor.findElement(k); return e?.type === "wall" ? e : null; };

  function open(wallId?: string): void {
    reset();
    if (!env.start()) return;
    const w = wallId ? wall(wallId) : null;
    if (w) { choose(w); return; }
    paint("wall", h("h4", { text: "An welcher Wand ist die Dachschräge?" }), help("Tipp auf die niedrige Wand, von der das Dach ansteigt."), btn("pl-roof-cancel", "Abbrechen", cancel));
  }
  function choose(w: Wall): void {
    if (!canRoof(w)) { env.toast("Eine Dachschräge geht nur an einer geraden Wand.", "error"); if (step !== "wall") cancel(); return; }
    id = w.id; askSize();
    // der Tipp auf die Wand darf nicht gleich ein Feld im neuen Fenster treffen
    pop.style.pointerEvents = "none"; setTimeout(() => { pop.style.pointerEvents = ""; }, 350);
    env.show(env.isTouch() ? pop.offsetHeight + 10 : 0, env.isTouch() ? 0 : 320); env.render();
  }
  function askSize(): void {
    const w = wall()!, had = w.roof, r: Roof = had ? { ...had } : { ...last, top: w.height && w.height > last.knee + 300 ? w.height : 2500, side: insideOf(editor.page, w) };
    const opp = oppositeOf(editor.page, w, r.side), twin = opp?.wall.roof;
    let both = !!(had && twin);
    editor.beginLive(); live = true; env.hold(true);
    const err = h("div", { class: "field-error", role: "alert", id: "pl-roof-err" }), side = sideOf();
    const field = (fid: string, label: string, unit: string, value: string) => { const i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", id: fid, "aria-label": `${label} in ${unit}` }); i.value = value; i.addEventListener("focus", () => i.select()); i.addEventListener("input", () => read(false)); i.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok(); else if (e.key === "Escape") cancel(); }); return { i, el: h("label", { class: "pl-bld-pop-field" }, h("span", { text: `${label} (${unit === "Grad" ? "°" : unit})` }), i) }; };
    const F = { knee: field("pl-roof-knee", "Wand", "m", m(r.knee)), angle: field("pl-roof-angle", "Neigung", "Grad", r.angle.toLocaleString("de-DE")), top: field("pl-roof-top", "Raum", "m", m(r.top)) };
    const show = (): void => {
      const put = (k: string, v: Roof | undefined): void => { const x = wall(k); if (x) { if (v) x.roof = v; else delete x.roof; } };
      const o = oppositeOf(editor.page, wall()!, r.side); put(id, { ...r }); if (opp) put(opp.wall.id, both && o ? { ...r, side: o.side } : had && twin ? undefined : twin);
      const s = slopesOf(editor.page).find((x) => x.wall.id === id); side.set(r, s?.run ?? 0); env.render();
    };
    const read = (strict: boolean): boolean => {
      const bad = (f: { i: HTMLInputElement }, text: string): false => { if (strict) { err.textContent = text; f.i.focus(); } return false; };
      const len = (f: { i: HTMLInputElement }): number | null => { const x = f.i.value.trim() ? parsePlanLength(f.i.value, "m") : null; return x?.ok ? x.mm : null; };
      const knee = len(F.knee), angle = Number(F.angle.i.value.replace(",", ".").replace("°", "").trim() || NaN), top = len(F.top);
      if (knee === null || knee < 0) return bad(F.knee, "Bitte die Höhe an der Wand eintragen, zum Beispiel 1,00.");
      if (!(angle >= 5 && angle <= 80)) return bad(F.angle, "Bitte eine Neigung zwischen 5 und 80 Grad eintragen.");
      if (top === null || top < knee + 100) return bad(F.top, "Die Raumhöhe muss höher sein als die Wand unter der Schräge.");
      Object.assign(r, { knee, angle, top }); err.textContent = ""; show(); return true;
    };
    const ok = (): void => {
      if (!read(true)) return;
      Object.assign(last, { knee: r.knee, angle: r.angle }); live = false; env.hold(false); editor.endLive("Dachschräge", true);
      paint("done", h("h4", { text: "Die Dachschräge steht im Plan" }), help("Zeichnest du eine Leitung mit Höhen darunter, kann sie genau der Schräge folgen."), row(btn("pl-roof-draw", "Leitung zeichnen", () => { cancel(); env.draw(); }, true), btn("pl-roof-done", "Fertig", cancel)));
    };
    const twinBox = h("input", { type: "checkbox", id: "pl-roof-both" }); twinBox.checked = both; twinBox.addEventListener("change", () => { both = twinBox.checked; show(); });
    paint("size", h("h4", { text: had ? "Dachschräge ändern" : "Wie ist die Dachschräge?" }), side.el, h("div", { class: "pl-smart-heights pl-roof-fields" }, F.knee.el, F.angle.el, F.top.el),
      ...(opp ? [h("label", { class: "pl-detect-swap", for: "pl-roof-both" }, twinBox, h("span", { text: "Gegenüber genauso (Satteldach)" }))] : []), err,
      row(btn("pl-roof-ok", "Übernehmen", ok, true), btn("pl-roof-side", "Andere Seite", () => { r.side = r.side === 1 ? -1 : 1; show(); })),
      row(btn("pl-roof-cancel", "Abbrechen", cancel), ...(had ? [btn("pl-roof-off", "Schräge entfernen", () => { const w2 = wall(); if (w2) delete w2.roof; if (both && opp) { const o = wall(opp.wall.id); if (o) delete o.roof; } live = false; env.hold(false); editor.endLive("Dachschräge entfernen", true); cancel(); })] : [])));
    show();
    if (!env.isTouch()) F.knee.i.focus();
  }
  /** Blick von der Seite, maßstäblich */
  function sideOf() {
    const W = 260, H = 118, el = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-smart-side pl-roof-side", id: "pl-roof-view", "aria-hidden": "true" });
    return {
      el,
      set(r: Roof, run: number): void {
        const top = r.knee + run * Math.tan((r.angle * Math.PI) / 180), s = Math.min(82 / Math.max(top, 1), 150 / Math.max(run, 1)), x0 = 52, y0 = H - 12, X = x0 + run * s, Yk = y0 - r.knee * s, Yt = y0 - top * s;
        const text = (x: number, y: number, t: string, a = "start") => { const e = svgEl("text", { x, y, fill: "#e6e8ec", "font-size": 12, "font-weight": 700, "text-anchor": a }); e.textContent = t; return e; };
        const len = Math.hypot(X - x0, Yt - Yk) || 1, ux = (X - x0) / len, uy = (Yt - Yk) / len;
        el.replaceChildren(svgEl("path", { d: `M${x0} ${y0}V${Yk}L${X} ${Yt}H${W}V${y0}Z`, fill: "#262c35" }), svgEl("path", { d: `M8 ${y0 + 2}H${W}`, stroke: "#8d95a1", "stroke-width": 4 }), svgEl("path", { d: `M${x0 - 5} ${y0}V${Yk}`, stroke: "#8d95a1", "stroke-width": 10 }),
          svgEl("path", { d: `M${x0 - ux * 22} ${Yk - uy * 22 - 5}L${X} ${Yt - 5}H${W}`, stroke: "#e07a55", "stroke-width": 9, fill: "none", "stroke-linejoin": "round" }),
          text(x0 + 8, y0 - 6, `${m(r.knee)} m`), text(x0 + Math.max(34, 26 + 14 / Math.max(0.3, Math.tan((r.angle * Math.PI) / 180))), Yk + 2, `${r.angle.toLocaleString("de-DE")}°`), text(W - 6, y0 - 6, `${m(Math.min(top, r.top))} m`, "end"));
      },
    };
  }
  function reset(): void { if (live) { live = false; editor.cancelLive(); env.hold(false); } step = null; id = ""; pop.hidden = true; pop.replaceChildren(); }
  function cancel(): void { if (!step) return; reset(); env.stop(); env.render(); }
  let down: Point | null = null;
  const tool = {
    hint: "Dachschräge: Tipp auf die niedrige Wand, von der das Dach ansteigt.",
    onDown(w: Point): void { down = w; }, onMove(): void { /* nichts zu ziehen */ },
    onUp(w: Point): void {
      const d = down; down = null;
      if (step !== "wall" || !d || Math.hypot(w.x - d.x, w.y - d.y) * env.viewport().scale > 12) return;
      const e = env.wallAt(w);
      if (e?.type === "wall") choose(e); else env.toast("Bitte direkt auf eine Wand tippen.", "error");
    },
    onCancel(): void { down = null; }, overlay(): void { /* die Vorschau steht im Plan */ },
  };
  return {
    tool, open, cancel,
    get active() { return step !== null; },
    escape(): boolean { if (!step) return false; cancel(); return true; },
    leave(): void { if (step) reset(); },
    check(): void { if (step === "size" && !wall()) cancel(); },
  };
}
