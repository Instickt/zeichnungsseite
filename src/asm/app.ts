/** Was die einzelnen Fenster der Baugruppe voneinander brauchen (Zustand liegt in main.ts). */
import type { AsmClient } from "./client";
import type { AsmDoc, AsmPart, Constraint } from "./model";
import type { StdSpec } from "./normteile";
import type { Ctx, Freedom } from "./solver";
import type { PartGeom } from "./topo";
import type { Pose, V3 } from "./vec";
import type { AsmViewer } from "./viewer";
import { icon } from "../icons";

export interface App {
  readonly doc: AsmDoc;
  readonly host: HTMLElement;
  readonly viewer: AsmViewer;
  readonly client: AsmClient;
  readonly geoms: Map<string, PartGeom>;
  ctx(): Ctx;
  /** wirksame Abhängigkeiten ohne die gescheiterten und ohne die innerhalb starrer Unterbaugruppen */
  cons(): Constraint[];
  dof(id: string): Freedom | undefined;
  part(id: string): AsmPart | undefined;
  /** Änderung am Dokument mit Rückgängig-Schritt */
  change(fn: () => void): void;
  /** Rückgängig-Stand vor einer laufenden Bewegung merken; commit() schließt sie ab */
  begin(): () => void;
  visible(p: AsmPart): boolean;
  fixed(p: AsmPart): boolean;
  readonly selected: string | null;
  readonly marked: Set<string>;
  select(id: string | null): void;
  render(): void;
  setPoses(m: Map<string, Pose>): void;
  /** Bild so rücken, dass diese Teile (ohne Angabe: alle) nicht hinter einem Fenster liegen */
  uncover(ids?: string[]): void;
  /** Maßlinie und eingefärbte Teile eines Prüf-Fensters */
  setProbe(line: { a: V3; b: V3; text: string } | null, tint?: Map<string, string>): void;
  ensureGeom(p: AsmPart): Promise<void>;
  stdGeom(s: StdSpec): Promise<{ key: string; geom: PartGeom }>;
  toast(msg: string, error?: boolean): void;
  busy<T>(label: string, fn: () => Promise<T>): Promise<T>;
  download(name: string, data: Blob): void;
}

type Attrs = Record<string, string>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...children);
  return el;
}
export function button(text: string, fn: () => void, attrs: Attrs = {}, ic?: string): HTMLButtonElement {
  const b = h("button", { type: "button", ...attrs });
  if (ic) b.append(icon(ic, 16));
  if (text) b.append(document.createTextNode((ic ? " " : "") + text));
  b.addEventListener("click", fn);
  return b;
}
export function select(id: string, options: [string, string][], value: string, fn: (v: string) => void): HTMLSelectElement {
  const s = h("select", { id });
  for (const [v, t] of options) s.append(new Option(t, v));
  s.value = value;
  s.addEventListener("change", () => fn(s.value));
  return s;
}
export const field = (label: string, ...el: (Node | string)[]): HTMLLabelElement => h("label", { class: "asm-f" }, h("span", { text: label }), ...el);
export const numOf = (s: string): number => Number(s.trim().replace(",", "."));

/** Kleines Fenster an der Arbeitsstelle: auf dem PC unten links im Bild, auf dem Handy über dem Dock. Immer nur eins offen. */
export class Pop {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  private readonly title: HTMLElement;
  private static current: Pop | null = null;
  /** nach dem Schließen: Bild neu ausrichten */
  static closed: () => void = () => {};
  constructor(host: HTMLElement, id: string, private onClose: () => void) {
    this.title = h("strong");
    this.body = h("div", { class: "asm-pop-body" });
    this.el = h("div", { class: "asm-pop", id, role: "dialog", hidden: "" },
      h("header", { class: "asm-pop-head" }, this.title, button("×", () => this.close(), { class: "asm-pop-x", title: "Schließen (Esc)", "aria-label": "Schließen" })), this.body);
    // Klicks im Fenster sollen die 3D-Ansicht nicht treffen
    for (const t of ["pointerdown", "pointerup", "pointermove", "wheel"] as const) this.el.addEventListener(t, (e) => e.stopPropagation());
    // Esc schließt; andere Tasten (z. B. Entf) gelten nur im Fenster
    this.el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); this.close(); } else if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); });
    host.append(this.el);
  }
  get open(): boolean { return !this.el.hidden; }
  show(title: string): void {
    if (Pop.current && Pop.current !== this) Pop.current.close();
    Pop.current = this;
    this.title.textContent = title; this.el.setAttribute("aria-label", title);
    this.el.hidden = false;
  }
  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true; this.el.style.translate = "";
    if (Pop.current === this) Pop.current = null;
    this.onClose();
    Pop.closed();
  }
  static get any(): Pop | null { return Pop.current; }
  static closeAny(): boolean { const c = Pop.current; c?.close(); return !!c; }
}
