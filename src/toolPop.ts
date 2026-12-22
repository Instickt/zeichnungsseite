/**
 * Kleines Eingabefenster an der Arbeitsstelle für die 2D-Werkzeuge (Drehen, Spiegeln, Muster, Maße …).
 * Jede Eingabe wird sofort gemeldet (`onInput`), damit das Werkzeug eine Vorschau zeigen kann;
 * übernommen wird erst mit Enter oder dem Knopf. Werte trägt nur der Nutzer ein – leere Felder bleiben leer.
 */
import { fromMm, parseLength, type Unit } from "./units";

export interface PopField {
  id: string;
  label: string;
  kind: "length" | "angle" | "count" | "select" | "check";
  /** eingetragener Wert (Längen in mm) */
  value?: number | string | boolean | null;
  /** nur gezeichneter Wert – erscheint als „≈ …“ im leeren Feld */
  drawn?: number | null;
  placeholder?: string;
  options?: [string, string][];
  /** Länge darf negativ oder 0 sein (Verschiebung, Lage) */
  signed?: boolean;
}
export type PopValues = Record<string, number | string | boolean | null>;
export interface PopButton { id: string; label: string; primary?: boolean; run: () => void }
export interface PopSpec {
  id: string;
  title: string;
  status?: string;
  fields?: PopField[];
  /** kurzer Hinweis unter den Feldern */
  note?: string;
  okLabel?: string;
  buttons?: PopButton[];
  onInput?: (v: PopValues) => void;
  /** Rückgabe: Fehlermeldung (Fenster bleibt offen) oder null */
  onOk?: (v: PopValues) => string | null;
  onCancel: () => void;
  /** Klick auf die Zeichenfläche schließt das Fenster ohne Änderung (nur bei reinen Eingaben) */
  closeOutside?: boolean;
  /** Bildschirm-Rechteck des Elements (relativ zur Zeichenfläche): Fenster daneben setzen */
  near?: { x0: number; y0: number; x1: number; y1: number };
}

/* „Wie hoch?“ soll nicht aufgehen, solange ein Werkzeugfenster offen ist oder gleich aufgeht. */
let held = 0;
export const autoPopsHeld = (): boolean => held > 0;
export function holdAutoPops(): () => void {
  held++;
  let done = false;
  return () => { if (!done) { done = true; held--; } };
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}
const de = (v: number) => String(Math.round(v * 1e6) / 1e6).replace(".", ",");

export class ToolPop {
  private win: HTMLDivElement | null = null;
  private spec: PopSpec | null = null;
  private release: (() => void) | null = null;
  /** nach dem Schließen (z. B. damit „Wie hoch?“ jetzt fragen kann) */
  onClosed: () => void = () => {};
  private inputs = new Map<string, HTMLInputElement | HTMLSelectElement>();

  constructor(private host: HTMLElement, private unit: () => Unit) {
    document.addEventListener("pointerdown", (e) => {
      if (this.win && this.spec?.closeOutside && !this.win.contains(e.target as Node) && !(e.target as Element).closest?.(".m-picker, .m-picker-back")) this.cancel();
    }, { capture: true });
  }

  get isOpen(): boolean { return this.win !== null; }

  open(spec: PopSpec): void {
    this.close();
    this.spec = spec;
    this.release = holdAutoPops();
    const x = h("button", { type: "button", class: "w3-pw-x", id: "tp-schliessen", text: "×", title: "Schließen", "aria-label": "Schließen" });
    x.addEventListener("click", () => this.cancel());
    const body = h("div", { class: "w3-pw-body" }, h("p", { class: "w3-pw-sel", id: "tp-status", role: "status", text: spec.status ?? "" }));
    const list = spec.fields ?? [];
    const grid = h("div", { class: `w3-pw-grid tp-grid${list.length > 6 ? " tp-long" : ""}` });
    for (const f of list) grid.append(this.field(f));
    if (list.length) body.append(grid);
    body.append(h("div", { class: "field-error", id: "tp-err", role: "alert" }));
    if (spec.note) body.append(h("p", { class: "w3-pw-note", text: spec.note }));
    if (spec.buttons?.length) {
      const row = h("div", { class: "w3-pw-row tp-buttons" });
      for (const b of spec.buttons) {
        const el = h("button", { type: "button", id: b.id, text: b.label, ...(b.primary ? { class: "btn-create" } : {}) });
        el.addEventListener("click", b.run);
        row.append(el);
      }
      body.append(row);
    }
    const cancel = h("button", { type: "button", id: "tp-cancel", text: "Abbrechen" });
    cancel.addEventListener("click", () => this.cancel());
    const nav = h("div", { class: "w3-pw-nav" }, cancel);
    if (spec.onOk) {
      const ok = h("button", { type: "button", id: "tp-ok", class: "btn-create", text: spec.okLabel ?? "Übernehmen" });
      ok.addEventListener("click", () => this.ok());
      nav.append(ok);
    }
    body.append(nav);
    const w = h("div", { class: "w3-patwiz w3-hpop h2d-pop toolpop", id: "toolpop", role: "dialog", "aria-label": spec.title, "data-pop": spec.id },
      h("div", { class: "w3-pw-head" }, h("strong", { text: spec.title }), x), body);
    w.addEventListener("keydown", (e) => {
      e.stopPropagation();
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Escape") { e.preventDefault(); this.cancel(); }
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.ok(); }
      else if (mod && /^[zy]$/i.test(e.key) && !(e.target instanceof HTMLInputElement && e.target.value.trim())) {
        // Rückgängig wirkt wie gewohnt auf die Zeichnung
        e.preventDefault();
        this.cancel();
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, bubbles: true, cancelable: true }));
      }
    });
    for (const t of ["pointerdown", "mousedown", "click", "wheel", "dblclick"]) w.addEventListener(t, (e) => e.stopPropagation());
    this.host.append(w);
    this.win = w;
    if (spec.near) this.place(spec.near);
    // am Handy nicht von selbst fokussieren: sonst verdeckt das Drehrad sofort die Zeichnung
    if (!document.documentElement.classList.contains("m")) this.focusFirst();
  }

  private place(r: { x0: number; y0: number; x1: number; y1: number }): void {
    const w = this.win!, W = this.host.clientWidth, H = this.host.clientHeight, pw = w.offsetWidth, ph = w.offsetHeight;
    const left = r.x1 + 90 + pw <= W ? r.x1 + 90 : r.x0 - 90 - pw >= 8 ? r.x0 - 90 - pw : null;
    if (left === null) return; // kein Platz daneben: fester Platz oben links
    w.style.left = `${Math.round(left)}px`;
    w.style.top = `${Math.round(Math.max(58, Math.min(H - ph - 12, (r.y0 + r.y1) / 2 - ph / 2)))}px`;
  }

  private field(f: PopField): HTMLElement {
    const unit = this.unit(), id = `tp-${f.id}`;
    if (f.kind === "check") {
      const c = h("input", { type: "checkbox", id });
      c.checked = f.value === true;
      c.addEventListener("change", () => this.changed());
      this.inputs.set(f.id, c);
      return h("label", { class: "w3-pw-check tp-wide" }, c, h("span", { text: f.label }));
    }
    if (f.kind === "select") {
      const s = h("select", { id, "aria-label": f.label });
      for (const [v, t] of f.options ?? []) s.append(new Option(t, v, false, v === f.value));
      s.addEventListener("change", () => this.changed());
      this.inputs.set(f.id, s);
      return h("label", { class: "w3-pw-f tp-wide" }, h("span", { text: f.label }), s);
    }
    const shown = (v: number) => (f.kind === "length" ? de(fromMm(v, unit)) : de(v));
    const inp = h("input", { id, type: "text", inputmode: f.kind === "count" ? "numeric" : "decimal", autocomplete: "off", placeholder: f.placeholder ?? (f.drawn != null ? `≈ ${shown(Math.round(f.drawn * 1000) / 1000)}` : "fehlt"), "aria-describedby": "tp-err" });
    if (typeof f.value === "number") inp.value = shown(f.value);
    inp.addEventListener("input", () => this.changed());
    inp.addEventListener("change", () => this.changed());
    this.inputs.set(f.id, inp);
    return h("label", { class: "w3-pw-f w3-hp-f" }, h("span", { text: f.label }), inp, h("span", { class: "w3-dimu", text: f.kind === "length" ? unit : f.kind === "angle" ? "°" : "×" }));
  }

  focusFirst(): void {
    const el = [...this.inputs.values()].find((i) => i instanceof HTMLInputElement && i.type === "text") as HTMLInputElement | undefined;
    el?.focus(); el?.select();
  }

  /** Aktuelle Werte; leere Felder = null, Unlesbares meldet `error`. */
  read(): { values: PopValues; error: string | null } {
    const values: PopValues = {};
    let error: string | null = null;
    for (const f of this.spec?.fields ?? []) {
      const el = this.inputs.get(f.id)!;
      if (f.kind === "check") { values[f.id] = (el as HTMLInputElement).checked; continue; }
      if (f.kind === "select") { values[f.id] = el.value; continue; }
      const text = el.value.trim();
      values[f.id] = null;
      if (!text) continue;
      if (f.kind === "length") {
        const r = parseLength(text, this.unit());
        if (!r.ok) error ??= r.error;
        else if (!f.signed && !(r.mm > 0)) error ??= `${f.label}: Das Maß muss größer als 0 sein.`;
        else values[f.id] = r.mm;
      } else {
        const v = Number(text.replace(",", ".").replace(/[°×x]$/, ""));
        if (!Number.isFinite(v)) error ??= `${f.label}: „${text}“ ist keine Zahl.`;
        else if (f.kind === "count" && (!Number.isInteger(v) || v < 1)) error ??= `${f.label}: Bitte eine ganze Zahl ab 1 eintragen.`;
        else values[f.id] = v;
      }
    }
    return { values, error };
  }
  private changed(): void {
    this.error("");
    this.spec?.onInput?.(this.read().values);
  }
  /** Feld von außen setzen (z. B. beim Ziehen auf der Zeichenfläche). */
  set(id: string, v: number | string | boolean): void {
    const f = this.spec?.fields?.find((q) => q.id === id), el = this.inputs.get(id);
    if (!f || !el) return;
    if (typeof v === "boolean") (el as HTMLInputElement).checked = v;
    else el.value = typeof v === "number" ? de(f.kind === "length" ? fromMm(v, this.unit()) : v) : v;
    this.error("");
  }
  status(text: string): void { const el = this.win?.querySelector("#tp-status"); if (el) el.textContent = text; }
  error(text: string): void { const el = this.win?.querySelector("#tp-err"); if (el) el.textContent = text; }

  ok(): void {
    const s = this.spec;
    if (!s?.onOk) { s?.buttons?.find((b) => b.primary)?.run(); return; }
    const r = this.read();
    const err = r.error ?? s.onOk(r.values);
    if (err) this.error(err);
  }
  cancel(): void {
    const s = this.spec;
    this.close();
    s?.onCancel();
  }
  /** Schließt das Fenster ohne Rückmeldung. */
  close(): void {
    const was = this.win;
    this.win?.remove();
    this.win = null; this.spec = null;
    this.inputs.clear();
    this.release?.(); this.release = null;
    if (was) queueMicrotask(() => this.onClosed());
  }
}
