/**
 * Standort im Grundriss: Punkt setzen, an dem man vor Ort steht, und dort in den Kameramodus wechseln.
 * Der Punkt gehört zum Blatt und kommt damit im gemeinsamen Raum von selbst auf das Handy.
 */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import type { PlanEditor } from "./editor";
import { firmWalls, standStorey, storeyNow, storeysOf } from "../aufmass/site";

export interface StandEnv {
  host: HTMLElement; editor: PlanEditor; viewport(): Viewport;
  canEdit(): boolean; touch(): boolean;
  /** im gemeinsamen Raum? null = hier nicht möglich */
  room(): boolean | null;
  camera(): void; share(): void; detect(): void; walls(): void;
  /** zurück zur Auswahl */
  done(): void;
  render(): void;
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function setupStand(env: StandEnv) {
  const pop = el("section", "pl-stand-pop"); pop.id = "pl-stand-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Standort"); pop.hidden = true;
  for (const t of ["pointerdown", "mousedown", "click", "wheel"]) pop.addEventListener(t, (e) => e.stopPropagation());
  env.host.append(pop);
  const page = () => env.editor.page, close = () => { pop.hidden = true; };
  const on = (label: string, fn: (g: ReturnType<typeof page>) => void) => env.editor.commit(label, (p) => { const g = p.pages.find((x) => x.id === p.activePageId); if (g) fn(g); });
  const btn = (id: string, text: string, fn: () => void, primary = false) => { const b = el("button", primary ? "primary" : "", text); b.type = "button"; b.id = id; b.addEventListener("click", fn); return b; };
  function open(): void {
    if (!page().stand) return;
    const row = el("div", "pl-stand-act"), body: HTMLElement[] = [], x = el("button", "", "✕"), head = el("header"); x.type = "button"; x.id = "pl-stand-close"; x.setAttribute("aria-label", "Schließen"); x.addEventListener("click", close);
    head.append(el("h4", "", storeysOf(page()).length > 1 ? `Hier stehst du: ${standStorey(page())!.name}` : "Hier stehst du"), x);
    if (!firmWalls(page()).length) {
      body.push(el("p", "", "Es fehlen noch die Wände. Mit ihnen weiß die Kamera, wo du abbiegen und wo du durchgehen kannst."));
      if (page().background) row.append(btn("pl-stand-detect", "Wände erkennen", () => { close(); env.detect(); }, true));
      row.append(btn("pl-stand-walls", "Wände zeichnen", () => { close(); env.walls(); }, !page().background));
    } else if (env.touch()) {
      body.push(el("p", "", "Stell dich dorthin. Die Kamera kennt dann alle Wände aus dem Plan."));
      row.append(btn("pl-stand-go", "Kameramodus starten", () => { close(); env.camera(); }, true));
    } else if (env.room()) body.push(el("p", "", "Der Punkt ist im gemeinsamen Raum. Öffne den Raum auf deinem Handy und tippe dort auf „Kamera ab Standort“. Was du misst, erscheint hier sofort."));
    else {
      body.push(el("p", "", "Gemessen wird mit dem Handy. Hol es in einen gemeinsamen Raum, dann machst du vor Ort genau hier weiter."));
      if (env.room() !== null) row.append(btn("pl-stand-share", "Handy dazuholen", () => { close(); env.share(); }, true));
    }
    if (env.canEdit()) row.append(btn("pl-stand-del", "Entfernen", () => { close(); on("Standort entfernen", (g) => { delete g.stand; }); }));
    pop.replaceChildren(head, ...body, row); pop.style.translate = ""; pop.hidden = false; place();
  }
  /** neben den Punkt, am Handy fest unten */
  function place(): void {
    const s = page().stand; if (pop.hidden) return; if (!s) { close(); return; }
    if (env.touch()) { pop.style.left = pop.style.top = ""; return; }
    const q = env.viewport().toScreen(s), W = env.host.clientWidth, H = env.host.clientHeight, w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(W - w - 8, q.x + 26))}px`; pop.style.top = `${Math.max(40, Math.min(H - h - 8, q.y - h / 2))}px`;
  }
  /** liegt der Standort auf dem Stockwerk, das man gerade ansieht? */
  const here = () => storeysOf(page()).length < 2 || standStorey(page())?.floor === storeyNow(page())?.floor;
  let hover: Point | null = null;
  const mark = (g: SVGGElement, p: Point, ghost = false) => {
    const q = env.viewport().toScreen(p), n = svgEl("g", { class: `pl-stand${ghost ? " pl-stand-ghost" : ""}`, transform: `translate(${q.x} ${q.y})`, "pointer-events": "none" });
    n.append(svgEl("circle", { r: 19, class: "pl-stand-ring" }), svgEl("circle", { r: 13, class: "pl-stand-dot" }), svgEl("circle", { cy: -4, r: 3.4, class: "pl-stand-man" }), svgEl("path", { d: "M-5.6 6.5c0-4 2.4-6 5.6-6s5.6 2 5.6 6z", class: "pl-stand-man" }));
    g.append(n);
  };
  const tool = {
    hint: "Standort: Tippe auf die Stelle, an der du vor Ort stehst.",
    onDown(w: Point): void { hover = w; env.render(); },
    onMove(w: Point): void { hover = w; env.render(); },
    onUp(w: Point): void { hover = null; const z = storeysOf(page()).length > 1 ? storeyNow(page())?.floor : undefined, p = { x: Math.round(w.x), y: Math.round(w.y), ...(z === undefined ? {} : { z }) }; on("Standort setzen", (g) => { g.stand = p; }); env.done(); open(); },
    onCancel(): void { hover = null; },
    overlay(g: SVGGElement): void { if (hover) mark(g, hover, true); },
  };
  return {
    tool, open, close,
    /** Punkt auf dem Blatt zeichnen */
    draw(g: SVGGElement): void { const s = page().stand; if (s) mark(g, s, !here()); place(); },
    /** Punkt angetippt? */
    tap(w: Point): boolean { const s = page().stand; if (!s || !here() || Math.hypot(s.x - w.x, s.y - w.y) * env.viewport().scale > (env.touch() ? 26 : 20)) return false; open(); return true; },
  };
}
