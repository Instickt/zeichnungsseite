/**
 * Fenster an der Arbeitsstelle für Drehkörper, Bahnkörper, Übergang, Rippe/Steg, Formschräge, Spiegeln, Pfadmuster und
 * „Körper verrechnen“. Es arbeitet auf einem Entwurf: Jede Eingabe zeigt sofort die Vorschau am Teil, ins Modell kommt
 * der Schritt erst mit „Erstellen“ bzw. „Übernehmen“ (oder Enter). Zum Bearbeiten öffnet sich dasselbe Fenster wieder.
 */
import {
  bodyName, evalExpr, makeFaceRef, makeFeature, sketchPlaneLabel, COMBINE_LABEL, FEATURE_LABEL, TURN_AXIS_LABEL,
  type Box3, type FaceFrame, type Feature3D, type Model3D, type PlaneFeature, type SketchFace, type SketchFeature, type TurnAxis,
} from "./model3d";
import { pathShape, turnAxis2d } from "./regions";
import { linePoints } from "./sketchDims";

export type BodyFeature = Extract<Feature3D, { type: "revolve" | "sweep" | "loft" | "rib" | "draft" | "mirror" | "combine" | "pattern" | "base" }>;
export type BodyFeatureType = Exclude<BodyFeature["type"], "base" | "pattern">;
export const BODY_TYPES = new Set<string>(["revolve", "sweep", "loft", "rib", "draft", "mirror", "combine"]);
/** Öffnet sich dieser Schritt im Fenster? (Pfadmuster und Grundkörper als Drehteil auch) */
export function opensWindow(f: Feature3D): boolean {
  return BODY_TYPES.has(f.type) || (f.type === "pattern" && f.kind === "path") || (f.type === "base" && f.mode === "sketch" && !!f.turn);
}

type V3 = [number, number, number];
export interface TrialResult { ok: boolean; message?: string; volume?: number }
export interface PickedPlane { face: SketchFace; level: string; plane?: string; label?: string }
export type SketchTool = "rect" | "circle" | "poly" | "line" | "curve";
export interface BodyHost {
  view: HTMLElement;
  model(): Model3D | null;
  /** neues Teil (Assistent): es gibt noch keinen fertigen Körper, Änderungen wirken sofort auf den Entwurf */
  wizard(): boolean;
  values(): Record<string, number>;
  volume(): number | null;
  frame(f: SketchFeature): FaceFrame | null;
  baseBox(): Box3 | null;
  bodies(): string[];
  bodyOfFace(face: number): string | null;
  statusOf(id: string): { ok: boolean; message: string } | undefined;
  pickedPlane(): PickedPlane | null;
  trial(mutate: (m: Model3D) => void, fid: string, done: (r: TrialResult) => void): void;
  clearTrial(): void;
  commit(label: string, fn: (m: Model3D) => void): void;
  commitWizard(): void;
  select(id: string | null): void;
  drawSketch(f: SketchFeature, before: string | null, tool: SketchTool): void;
  markFaces(ids: number[]): void;
  faceAt(p: V3, n: V3): number | null;
  toScreen(p: V3): { x: number; y: number };
  toast(t: string): void;
  render(): void;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children);
  return el;
}
const fmt = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("de-DE", { maximumFractionDigits: d });
const TITLE: Record<string, string> = { ...FEATURE_LABEL, base: "Drehteil", sweep: "Bahnkörper (Profil entlang einer Linie)", loft: "Übergang zwischen Profilen", rib: "Rippe oder Steg", mirror: "Spiegeln", combine: "Körper verrechnen", pattern: "Muster entlang einer Linie" };

/** Wohin eine neue Vorlage gezeichnet wird und wofür */
interface NewSketch { slot: string; index: number; what: string; where: string; dist: string; tool: SketchTool }

export class BodyWindow {
  readonly win = Object.assign(h("div", { class: "w3-patwiz w3-bodywin", id: "w3-bodywin", role: "dialog", "aria-label": "Körper bearbeiten" }), { hidden: true });
  /** Vorlagen, Bahnen und Achsen am Teil (über der 3D-Ansicht) */
  readonly layer = Object.assign(h("div", { class: "w3-sklayer", id: "w3-bodylayer" }), { hidden: true });
  private d: BodyFeature | null = null;
  private isNew = false;
  private back: string | null = null; // Assistent: Stand vor dem Öffnen
  private ask: NewSketch | null = null;
  /** gerade wird eine Vorlage gezeichnet; danach geht das Fenster damit weiter */
  private drawing: { ask: NewSketch; id: string } | null = null;
  private pick: "faces" | "plane" | null = null;
  private res: TrialResult | null = null;
  private wait = false;
  private wantCommit = false;

  constructor(private host: BodyHost) {
    this.win.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.win.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); this.cancel(); }
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLSelectElement)) { e.preventDefault(); if (this.ask) this.startSketch(); else this.apply(); }
    });
  }

  get open(): boolean { return !!this.d; }
  /** Fenster offen und sichtbar (nicht beim Zeichnen einer Vorlage) */
  get active(): boolean { return !!this.d && !this.drawing; }
  get picking(): boolean { return this.active && !!this.pick; }
  /** Schritt, der gerade bearbeitet wird */
  get draftId(): string | null { return this.d?.id ?? null; }

  /* ---------------- Öffnen und Schließen ---------------- */

  create(type: BodyFeatureType, pre: { sketch?: SketchFeature | null; feature?: Feature3D | null; body?: string | null } = {}): void {
    const m = this.host.model();
    if (!m) return;
    const f = makeFeature(type, m.features.filter((x) => x.type === type).length + 1) as BodyFeature;
    const sk = pre.sketch?.id ?? "";
    const main = m.features[0]?.id;
    if (pre.body && pre.body !== main && type !== "combine") f.body = pre.body;
    if (f.type === "revolve") { f.profile = sk; if (sk) this.guessAxis(f); }
    else if (f.type === "sweep") { if (sk && pre.sketch!.shapes.some((s) => s.kind === "poly" && !s.closed)) f.path = sk; else if (sk) { f.profile = sk; f.shape = "sketch"; } }
    else if (f.type === "loft") f.profiles = sk ? [sk] : [];
    else if (f.type === "rib") f.line = sk;
    else if (f.type === "mirror") { const id = pre.feature?.id; if (id && this.mirrorable().some((x) => x.id === id)) f.sources = [id]; }
    else if (f.type === "combine") { const b = this.host.bodies(); f.target = pre.body && b.includes(pre.body) ? pre.body : b[0] ?? ""; f.tools = b.length === 2 ? b.filter((x) => x !== f.target) : []; }
    this.start(f, true);
  }
  /** Pfadmuster aus dem Muster-Fenster heraus */
  createPathPattern(source: string): void {
    const m = this.host.model();
    if (!m) return;
    const f = makeFeature("pattern", m.features.filter((x) => x.type === "pattern").length + 1) as Extract<Feature3D, { type: "pattern" }>;
    f.kind = "path"; f.source = source; f.align = false;
    f.name += ` (${m.features.find((x) => x.id === source)?.name ?? ""})`;
    this.start(f, true);
  }
  edit(f: Feature3D): void { if (opensWindow(f)) this.start(JSON.parse(JSON.stringify(f)) as BodyFeature, false); }
  /** Grundskizze (oder vorhandene Grundform) drehen statt hochziehen */
  turnBase(f: Extract<Feature3D, { type: "base" }>): void {
    const c = JSON.parse(JSON.stringify(f)) as typeof f;
    if (!c.turn) { c.turn = { at: "left", offset: "" }; c.angle = "360"; this.guessLine(c.turn, c.shapes ?? []); }
    if (this.host.wizard()) this.back = JSON.stringify(f);
    this.start(c, false);
  }
  private start(f: BodyFeature, isNew: boolean): void {
    this.host.clearTrial();
    this.d = f; this.isNew = isNew; this.ask = null; this.drawing = null; this.pick = null; this.res = null; this.wantCommit = false;
    if (f.type !== "base" || !this.host.wizard()) this.back = null;
    const r = this.host.view.getBoundingClientRect();
    this.win.style.left = `${Math.max(8, r.width - 350)}px`;
    this.win.style.top = "64px";
    this.host.select(isNew ? null : f.id);
    this.host.render();
    this.refresh();
    if (matchMedia("(pointer: fine)").matches) this.win.querySelector<HTMLElement>("input[inputmode]")?.focus();
  }
  cancel(): void {
    if (this.ask) { this.ask = null; this.refresh(); return; }
    if (!this.d) return;
    if (this.back) { const old = JSON.parse(this.back) as Feature3D; this.host.commit("Drehen verwerfen", (m) => { m.features[0] = old; }); }
    this.close();
  }
  close(): void {
    if (!this.d) return;
    this.d = null; this.ask = null; this.drawing = null; this.pick = null; this.back = null; this.res = null;
    this.win.hidden = true; this.win.replaceChildren();
    this.host.markFaces([]);
    this.host.clearTrial();
    this.host.render();
  }

  /** Nach jeder Änderung am Modell: Gibt es alles noch? Ist die Vorlage fertig gezeichnet? */
  sync(sketching: boolean): void {
    const m = this.host.model();
    if (this.d && (!m || (!this.isNew && !m.features.some((x) => x.id === this.d!.id)))) { queueMicrotask(() => this.close()); return; }
    const w = this.drawing;
    if (this.d && w && !sketching) {
      this.drawing = null;
      const s = m!.features.find((x) => x.id === w.id);
      if (s && s.type === "sketch" && s.shapes.length) this.assign(w.ask, s);
      else if (s) this.host.toast("Es wurde nichts gezeichnet – die leere Skizze steht noch im Baum.");
      queueMicrotask(() => { this.host.select(this.isNew ? null : this.d?.id ?? null); this.refresh(); this.host.render(); });
      return;
    }
    if (this.d?.type === "base" && this.host.wizard()) this.showState();
  }

  /* ---------------- Vorschau und Übernehmen ---------------- */

  private put(m: Model3D): void {
    const d = JSON.parse(JSON.stringify(this.d)) as Feature3D;
    const i = m.features.findIndex((x) => x.id === d.id);
    if (i >= 0) m.features[i] = d; else m.features.push(d);
  }
  private preview(): void {
    const d = this.d;
    if (!d) return;
    this.drawLayer();
    if (d.type === "base" && this.host.wizard()) { this.host.commit("Drehen", (m) => this.put(m)); return; }
    if (this.pick) { this.host.clearTrial(); return; }
    this.wait = true; this.res = null; this.showState();
    this.host.trial((m) => this.put(m), d.id, (r) => {
      this.wait = false; this.res = r; this.showState();
      if (this.wantCommit) { this.wantCommit = false; if (r.ok) this.commitNow(); else this.host.toast(r.message ?? "Noch nicht vollständig."); }
    });
  }
  private showState(): void {
    const el = this.win.querySelector("#w3-bw-state"), ok = this.win.querySelector<HTMLButtonElement>("#w3-bw-ok");
    if (!el || !this.d) return;
    let bad = true, text: string;
    if (this.d.type === "base" && this.host.wizard()) {
      const st = this.host.statusOf(this.d.id);
      bad = !!st && !st.ok; text = bad ? st!.message : "Vorschau am Teil";
    } else if (this.wait) { text = "Vorschau wird gerechnet …"; bad = false; }
    else if (!this.res) { text = this.pick ? "Am Teil antippen …" : ""; bad = false; }
    else if (!this.res.ok) text = this.res.message ?? "Geht so noch nicht.";
    else {
      const v0 = this.host.volume(), v1 = this.res.volume;
      const dv = v0 !== null && v1 !== undefined ? (v1 - v0) / 1000 : null;
      bad = false;
      text = `Vorschau (golden): ${v1 !== undefined ? `${fmt(v1 / 1000)} cm³` : "in Ordnung"}${dv !== null && Math.abs(dv) > 5e-4 ? ` · ${dv > 0 ? "+" : "−"}${fmt(Math.abs(dv), 3)} cm³` : ""}`;
    }
    el.textContent = text;
    el.classList.toggle("is-missing", bad);
    ok?.toggleAttribute("disabled", bad && !this.wait);
  }
  private apply(): void {
    if (!this.d) return;
    if (this.pick) { this.pick = null; this.refresh(); this.wantCommit = true; return; }
    if (this.d.type === "base" && this.host.wizard()) { this.back = null; this.d = null; this.win.hidden = true; this.host.commitWizard(); this.drawLayer(); return; }
    if (this.wait) { this.wantCommit = true; return; }
    if (this.res?.ok) this.commitNow();
    else if (this.res) this.host.toast(this.res.message ?? "Noch nicht vollständig.");
  }
  private commitNow(): void {
    const d = this.d!, isNew = this.isNew, id = d.id;
    this.d = null; this.pick = null; this.win.hidden = true;
    this.host.markFaces([]);
    this.host.select(id);
    this.host.commit(isNew ? `${d.name} erstellen` : `${d.name} ändern`, (m) => {
      const c = JSON.parse(JSON.stringify(d)) as Feature3D;
      const i = m.features.findIndex((x) => x.id === id);
      if (i >= 0) m.features[i] = c; else m.features.push(c);
      // die verwendete Skizze ist ab jetzt Vorlage (kein eigener Aufsatz mehr) – nur wenn sie noch keine Höhe hatte
      const own = new Set("profile" in c ? [c.profile] : []);
      if ("path" in c && c.path) own.add(c.path);
      if ("line" in c) own.add(c.line);
      if (c.type === "loft") c.profiles.forEach((x) => own.add(x));
      for (const x of m.features) if (x.type === "sketch" && own.has(x.id) && !x.height.trim() && !x.through) x.profileOnly = true;
    });
    this.host.render();
  }

  /* ---------------- Antippen am Teil ---------------- */

  /** true = Antippen gehört dem Fenster */
  onPick(id: number | null, p: V3 | null, n: V3 | null): boolean {
    const d = this.d;
    if (!this.active || !d) return false;
    if (!this.pick) return true; // offenes Fenster: Auswahl am Teil bleibt, wie sie ist
    if (id === null || !p || !n) return true;
    if (this.pick === "faces" && d.type === "draft") {
      const box = this.host.baseBox();
      if (!box) return true;
      if (Math.abs(n[2]) > 0.02) { this.host.toast("Bitte eine senkrechte Seitenfläche antippen."); return true; }
      const body = this.host.bodyOfFace(id), main = this.host.model()?.features[0]?.id;
      const ids = this.pickedIds();
      const k = ids.indexOf(id);
      d.picked = d.picked ?? [];
      if (k >= 0) d.picked.splice(k, 1);
      else {
        if (d.picked.length && (d.body ?? main) !== (body ?? main)) { this.host.toast("Alle Flächen müssen zum selben Körper gehören."); return true; }
        d.picked.push(makeFaceRef(p, n, box));
        if (body && body !== main) d.body = body; else delete d.body;
      }
      this.refresh();
      return true;
    }
    if (this.pick === "plane" && d.type === "mirror") {
      const pl = this.host.pickedPlane();
      if (!pl) { this.host.toast("Bitte eine ebene Fläche antippen."); return true; }
      d.plane = "face"; d.at = { face: pl.face, level: pl.level, ...(pl.plane ? { plane: pl.plane, planeLabel: pl.label } : {}) };
      this.pick = null;
      this.refresh();
    }
    return true;
  }
  /** Flächen-IDs der angetippten Flächen (Reihenfolge wie im Entwurf) */
  private pickedIds(): (number | null)[] {
    const d = this.d, box = this.host.baseBox();
    if (d?.type !== "draft" || !box) return [];
    return (d.picked ?? []).map((r) => {
      const p = r.at.map((a, i) => ("frac" in a ? box[0][i] + a.frac * (box[1][i] - box[0][i]) : a.from === "min" ? box[0][i] + a.off : box[1][i] - a.off)) as V3;
      return this.host.faceAt(p, r.n);
    });
  }

  /* ---------------- Inhalt ---------------- */

  /** Schritte vor dem bearbeiteten (nur diese lassen sich verwenden) */
  private before(): Feature3D[] {
    const m = this.host.model();
    if (!m) return [];
    const i = this.isNew ? -1 : m.features.findIndex((x) => x.id === this.d?.id);
    return i < 0 ? m.features : m.features.slice(0, i);
  }
  private sketches(): SketchFeature[] { return this.before().filter((x): x is SketchFeature => x.type === "sketch" && !x.suppressed && x.shapes.length > 0); }
  private mirrorable(): Feature3D[] {
    return this.before().filter((x) => !x.suppressed && ["hole", "pocket", "groove", "pattern", "revolve", "sweep", "loft", "rib", "mirror", "sketch"].includes(x.type)
      && !(x.type === "sketch" && x.profileOnly) && !("newBody" in x && x.newBody) && (this.host.statusOf(x.id)?.ok ?? true));
  }
  private assign(a: NewSketch, s: SketchFeature): void {
    const d = this.d;
    if (!d) return;
    if (d.type === "loft") { if (a.index >= 0 && a.index < d.profiles.length) d.profiles[a.index] = s.id; else d.profiles.push(s.id); return; }
    (d as unknown as Record<string, unknown>)[a.slot] = s.id;
    if (d.type === "revolve") this.guessAxis(d);
  }
  /** Hilfslinie im Profil gezeichnet? Dann ist sie die Drehachse. */
  private guessAxis(d: Extract<Feature3D, { type: "revolve" }>): void {
    const s = this.host.model()?.features.find((x) => x.id === d.profile);
    if (s?.type === "sketch") this.guessLine(d.axis, s.shapes);
  }
  private guessLine(a: TurnAxis, shapes: SketchFeature["shapes"]): void {
    const l = shapes.filter((x) => x.kind === "poly" && !x.closed && (x.pts?.length ?? 0) === 2);
    const pick = l.find((x) => x.aux) ?? l[0];
    if (pick) { a.at = "line"; a.line = pick.id; } else if (a.at === "line") { a.at = "left"; delete a.line; }
  }

  refresh(): void {
    const d = this.d;
    if (!d || this.drawing) { this.win.hidden = true; this.drawLayer(); return; }
    const a = document.activeElement as HTMLElement | null;
    const fid = a && this.win.contains(a) ? a.id : "";
    const head = h("div", { class: "w3-pw-head", title: "Zum Verschieben hier gedrückt halten und ziehen" }, h("strong", { text: TITLE[d.type] }));
    const x = h("button", { type: "button", class: "w3-pw-x", id: "w3-bw-x", text: "×", title: "Abbrechen", "aria-label": "Abbrechen" });
    x.addEventListener("click", () => { this.ask = null; this.cancel(); });
    head.append(x);
    const body = h("div", { class: "w3-pw-body" });
    if (this.ask) body.append(...this.askView(this.ask));
    else {
      body.append(...this.fields(d));
      const cancel = h("button", { type: "button", id: "w3-bw-cancel", text: "Abbrechen" });
      cancel.addEventListener("click", () => this.cancel());
      const ok = h("button", { type: "button", id: "w3-bw-ok", class: "btn-create", text: this.host.wizard() ? "3D-Teil erstellen" : this.isNew ? "Erstellen" : "Übernehmen" });
      ok.addEventListener("click", () => this.apply());
      body.append(h("p", { class: "w3-pw-info", id: "w3-bw-state", role: "status" }), h("div", { class: "w3-pw-nav" }, cancel, ok));
    }
    this.win.replaceChildren(head, body);
    this.win.hidden = false;
    if (fid) { const n = this.win.querySelector<HTMLInputElement>(`#${CSS.escape(fid)}`); n?.focus(); if (n?.type === "text") n.setSelectionRange(n.value.length, n.value.length); }
    if (!this.ask) this.preview(); else this.host.clearTrial();
    const marks = d.type === "draft" && d.faces === "picked" ? this.pickedIds().filter((i): i is number => i !== null) : [];
    this.host.markFaces(marks);
  }

  /** Änderung mit Neuaufbau des Fensters (Umschalten, Auswahl) */
  private set(fn: () => void): void { fn(); this.refresh(); }

  /* --- Bausteine --- */
  private num(id: string, label: string, val: string, set: (v: string) => void, unit = "mm", ph = "fehlt"): HTMLElement {
    const inp = h("input", { id: `w3-bw-${id}`, type: "text", inputmode: "decimal", autocomplete: "off", value: val, placeholder: ph });
    inp.addEventListener("input", () => { set(inp.value.trim()); this.preview(); });
    return h("label", { class: "w3-pw-f" }, h("span", { text: label }), inp, h("span", { class: "w3-dimu", text: unit }));
  }
  private seg<T extends string>(id: string, val: T, opts: [T, string, string?][], set: (v: T) => void): HTMLElement {
    const row = h("div", { class: "w3-pw-row w3-bw-seg", role: "group" });
    for (const [k, label, tip] of opts) {
      const b = h("button", { type: "button", id: `w3-bw-${id}-${k}`, class: k === val ? "is-on" : "", "aria-pressed": String(k === val), text: label, ...(tip ? { title: tip } : {}) });
      b.addEventListener("click", () => this.set(() => set(k)));
      row.append(b);
    }
    return row;
  }
  private select(id: string, label: string, val: string, opts: [string, string][], set: (v: string) => void): HTMLElement {
    const s = h("select", { id: `w3-bw-${id}` });
    for (const [v, l] of opts) s.append(new Option(l, v));
    s.value = val;
    s.addEventListener("change", () => this.set(() => set(s.value)));
    return h("label", { class: "w3-bw-sel" }, h("span", { text: label }), s);
  }
  private check(id: string, label: string, on: boolean, set: (v: boolean) => void): HTMLElement {
    const c = h("input", { type: "checkbox", id: `w3-bw-${id}` }) as HTMLInputElement;
    c.checked = on;
    c.addEventListener("change", () => this.set(() => set(c.checked)));
    return h("label", { class: "check w3-bw-check" }, c, ` ${label}`);
  }
  private sketchName(s: SketchFeature): string { return `${s.name}${s.profileOnly ? "" : " (auch als Körper verwendet)"}`; }
  /** Vorlage wählen oder neu zeichnen */
  private slot(slot: string, label: string, val: string, what: string, tool: SketchTool, where: string, index = -1): HTMLElement[] {
    const list = this.sketches();
    const opts: [string, string][] = [["", list.length ? "– bitte wählen –" : "– noch keine gezeichnet –"], ...list.map((s): [string, string] => [s.id, this.sketchName(s)])];
    if (val && !list.some((s) => s.id === val)) opts.push([val, `${this.host.model()?.features.find((x) => x.id === val)?.name ?? "gelöschte Skizze"} (nicht verwendbar)`]);
    const b = h("button", { type: "button", id: `w3-bw-new-${slot}${index >= 0 ? index : ""}`, class: val ? "" : "btn-create", text: `✎ ${what} neu zeichnen` });
    b.addEventListener("click", () => this.set(() => { this.ask = { slot, index, what, where: this.host.pickedPlane() ? "picked" : where, dist: "0", tool }; }));
    return [this.select(slot, label, val, opts, (v) => { (this.d as unknown as Record<string, unknown>)[slot] = v; if (this.d?.type === "revolve") this.guessAxis(this.d); }), h("div", { class: "w3-pw-row" }, b)];
  }
  private use(d: { operation: "add" | "cut"; newBody?: boolean }): HTMLElement[] {
    const cur = d.operation === "cut" ? "cut" : d.newBody ? "body" : "add";
    return [h("div", { class: "w3-pw-label", text: "Was soll entstehen?" }), this.seg("use", cur, [["add", "▲ Aufsetzen", "Material mit dem Teil verbinden"], ["cut", "▼ Ausschneiden", "Material aus dem Teil entfernen"], ["body", "◫ Eigener Körper", "Als eigener, benannter Körper neben dem Teil"]], (v) => {
      d.operation = v === "cut" ? "cut" : "add";
      if (v === "body") d.newBody = true; else delete d.newBody;
    })];
  }
  /** Auf welchen Körper wirkt der Schritt? (nur bei mehreren) */
  private bodySel(d: BodyFeature): HTMLElement[] {
    const m = this.host.model()!, ids = this.host.bodies().filter((b) => b !== d.id), main = m.features[0].id;
    if (ids.length < 2 || ("newBody" in d && d.newBody && d.type !== "mirror")) return [];
    return [this.select("body", "Wirkt auf", d.body ?? main, ids.map((b) => [b, bodyName(m, b)]), (v) => { if (v === main) delete d.body; else d.body = v; })];
  }
  private note(text: string): HTMLElement { return h("p", { class: "w3-pw-note", text }); }
  private axisFields(a: TurnAxis, shapes: SketchFeature["shapes"]): HTMLElement[] {
    const lines = shapes.filter((x) => x.kind === "poly" && !x.closed && !x.ref);
    const opts: [string, string][] = (Object.entries(TURN_AXIS_LABEL) as [TurnAxis["at"], string][]).filter(([k]) => k !== "line").map(([k, l]) => [k, l]);
    lines.forEach((l, i) => opts.unshift([`line:${l.id}`, `gezeichnete ${l.aux ? "Hilfslinie" : "Linie"}${lines.length > 1 ? ` ${i + 1}` : ""}`]));
    const out = [this.select("axis", "Drehachse", a.at === "line" ? `line:${a.line}` : a.at, opts, (v) => { if (v.startsWith("line:")) { a.at = "line"; a.line = v.slice(5); a.offset = ""; } else { a.at = v as TurnAxis["at"]; delete a.line; } })];
    if (a.at !== "line") out.push(this.num("off", a.at === "v0" || a.at === "u0" ? "Abstand vom Nullpunkt" : "Abstand der Achse vom Profil", a.offset, (v) => (a.offset = v), "mm", "0"));
    return out;
  }

  private fields(d: BodyFeature): HTMLElement[] {
    const m = this.host.model()!;
    const out: HTMLElement[] = [];
    const grid = (...x: HTMLElement[]) => h("div", { class: "w3-pw-grid" }, ...x);
    switch (d.type) {
      case "base": {
        const [ax, off] = this.axisFields(d.turn!, d.shapes ?? []);
        out.push(this.note("Die Grundskizze wird um die blaue Achse gedreht – für Wellen, Scheiben, Flansche und Hülsen."), ax, grid(...(off ? [off] : []), this.num("angle", "Drehwinkel", d.angle, (v) => (d.angle = v), "°", "360")));
        if (!this.host.wizard()) {
          const b = h("button", { type: "button", id: "w3-bw-unturn", text: "Wieder hochziehen (Höhe)" });
          b.addEventListener("click", () => { const id = d.id; this.close(); this.host.commit("Grundskizze hochziehen", (mm) => { const x = mm.features[0]; if (x.id === id && x.type === "base") delete x.turn; }); });
          out.push(h("div", { class: "w3-pw-row" }, b));
        }
        break;
      }
      case "revolve": {
        out.push(...this.slot("profile", "Profil (geschlossene Form)", d.profile, "Profil", "rect", "my"));
        const s = this.sketches().find((x) => x.id === d.profile);
        if (s) {
          const [ax, off] = this.axisFields(d.axis, s.shapes);
          out.push(ax, grid(...(off ? [off] : []), this.num("angle", "Drehwinkel", d.angle, (v) => (d.angle = v), "°", "360")));
          if (d.angle.trim() && d.angle.trim() !== "360") out.push(this.check("sym", "nach beiden Seiten gleich weit", !!d.symmetric, (v) => { if (v) d.symmetric = true; else delete d.symmetric; }));
          out.push(...this.use(d), ...this.bodySel(d));
        } else out.push(this.note("Zuerst das halbe Profil neben der Achse zeichnen. Eine Hilfslinie darin wird automatisch zur Drehachse."));
        break;
      }
      case "sweep":
        out.push(...this.slot("path", "Bahn (Linie oder Kurve)", d.path, "Bahn", "line", "my"));
        out.push(h("div", { class: "w3-pw-label", text: "Querschnitt" }), this.seg("shape", d.shape, [["round", "● Rund"], ["tube", "◎ Rohr"], ["rect", "▬ Rechteck"], ["sketch", "✎ Eigenes Profil"]], (v) => (d.shape = v)));
        if (d.shape === "round") out.push(grid(this.num("d", "Durchmesser", d.d, (v) => (d.d = v))));
        if (d.shape === "tube") out.push(grid(this.num("d", "Außendurchmesser", d.d, (v) => (d.d = v)), this.num("wall", "Wandstärke", d.wall, (v) => (d.wall = v))));
        if (d.shape === "rect") out.push(grid(this.num("w", "Breite", d.w, (v) => (d.w = v)), this.num("h", "Höhe", d.h, (v) => (d.h = v))), this.note("Breite liegt in der Skizze der Bahn quer zur Linie."));
        if (d.shape === "sketch") out.push(...this.slot("profile", "Profil (geschlossene Form)", d.profile, "Profil", "rect", "mx"), this.note("Das Profil wird mit seiner Mitte an den Anfang der Bahn gesetzt."));
        out.push(...this.use(d), ...this.bodySel(d));
        break;
      case "loft": {
        const list = this.sketches();
        out.push(h("div", { class: "w3-pw-label", text: "Profile in der Reihenfolge" }));
        const box = h("div", { class: "w3-bw-list", id: "w3-bw-profiles" });
        d.profiles.forEach((id, i) => {
          const name = m.features.find((x) => x.id === id)?.name ?? "fehlt";
          const up = h("button", { type: "button", class: "w3-bw-mini", title: "nach oben", "aria-label": `${name} nach oben`, text: "↑" });
          if (!i) up.setAttribute("disabled", "");
          up.addEventListener("click", () => this.set(() => { d.profiles.splice(i - 1, 0, d.profiles.splice(i, 1)[0]); }));
          const del = h("button", { type: "button", class: "w3-bw-mini", title: "aus dem Übergang nehmen", "aria-label": `${name} entfernen`, text: "×" });
          del.addEventListener("click", () => this.set(() => { d.profiles.splice(i, 1); }));
          box.append(h("div", { class: "w3-bw-item" }, h("span", { class: "w3-bw-nr", text: String(i + 1) }), h("span", { text: name }), up, del));
        });
        if (!d.profiles.length) box.append(this.note("Noch kein Profil. Mindestens zwei auf verschiedenen Ebenen."));
        out.push(box);
        const rest = list.filter((s) => !d.profiles.includes(s.id));
        if (rest.length) out.push(this.select("add", "Vorhandene Skizze dazunehmen", "", [["", "– wählen –"], ...rest.map((s): [string, string] => [s.id, this.sketchName(s)])], (v) => { if (v) d.profiles.push(v); }));
        const b = h("button", { type: "button", id: "w3-bw-new-profiles", class: d.profiles.length < 2 ? "btn-create" : "", text: "✎ Profil neu zeichnen" });
        b.addEventListener("click", () => this.set(() => { this.ask = { slot: "profiles", index: -1, what: "Profil", where: this.host.pickedPlane() ? "picked" : "top", dist: d.profiles.length ? "" : "0", tool: "rect" }; }));
        out.push(h("div", { class: "w3-pw-row" }, b), this.check("ruled", "gerade Flächen (ohne Schwung)", d.ruled, (v) => (d.ruled = v)), ...this.use(d), ...this.bodySel(d));
        break;
      }
      case "rib":
        out.push(this.seg("kind", d.kind, [["rib", "◺ Rippe", "Linie von der Seite gezeichnet, Material füllt bis zum Teil"], ["web", "▤ Steg", "Linie von oben gezeichnet, Material geht nach unten bis zum Teil"]], (v) => (d.kind = v)),
          this.note(d.kind === "rib" ? "Linie von der Seite zeichnen (z. B. schräg in der Ecke). Das Material füllt von der Linie bis zum Teil." : "Linie von oben zeichnen. Das Material geht von dort nach unten bis zum Teil."),
          ...this.slot("line", "Linie", d.line, "Linie", "line", d.kind === "rib" ? "my" : "top"), grid(this.num("t", "Dicke", d.thickness, (v) => (d.thickness = v))));
        if (d.kind === "rib") out.push(this.check("flip", "auf der anderen Seite der Linie", !!d.flip, (v) => { if (v) d.flip = true; else delete d.flip; }));
        else out.push(this.check("extend", "Enden bis an die Wände verlängern", !!d.extend, (v) => { if (v) d.extend = true; else delete d.extend; }));
        out.push(...this.bodySel(d));
        break;
      case "draft": {
        out.push(this.note("Seitenflächen leicht neigen, damit sich das Teil aus der Form lösen lässt. Üblich sind 0,5° bis 5°."), grid(this.num("angle", "Winkel", d.angle, (v) => (d.angle = v), "°")),
          h("div", { class: "w3-pw-label", text: "Welche Seite behält ihr Maß?" }), this.seg("neutral", d.neutral, [["bottom", "⬓ Unterseite"], ["top", "⬒ Oberseite"]], (v) => (d.neutral = v)),
          h("div", { class: "w3-pw-label", text: "Welche Flächen?" }), this.seg("faces", d.faces, [["sides", "alle Seiten"], ["picked", "einzeln antippen"]], (v) => { d.faces = v; this.pick = v === "picked" && !d.picked?.length ? "faces" : null; }));
        if (d.faces === "picked") {
          const n = d.picked?.length ?? 0;
          const b = h("button", { type: "button", id: "w3-bw-pick", class: this.pick ? "btn-create" : "", text: this.pick ? "Auswahl fertig – Vorschau zeigen" : "Flächen ändern" });
          b.addEventListener("click", () => this.set(() => { this.pick = this.pick ? null : "faces"; }));
          out.push(h("p", { class: "w3-pw-sel", id: "w3-bw-count", text: `${n} ${n === 1 ? "Fläche" : "Flächen"} gewählt${this.pick ? " – Seitenflächen am Teil antippen" : ""}` }), h("div", { class: "w3-pw-row" }, b));
        }
        out.push(this.check("outward", "nach außen neigen (Material dazu)", !!d.outward, (v) => { if (v) d.outward = true; else delete d.outward; }));
        if (d.faces === "sides") out.push(...this.bodySel(d));
        break;
      }
      case "mirror": {
        out.push(this.seg("scope", d.scope, [["features", "Einzelne Schritte"], ["body", "Ganzer Körper"]], (v) => (d.scope = v)));
        if (d.scope === "features") {
          const list = this.mirrorable(), box = h("div", { class: "w3-bw-list", id: "w3-bw-sources" });
          for (const s of list) box.append(this.check(`src-${s.id}`, s.name, d.sources.includes(s.id), (v) => { d.sources = v ? [...d.sources, s.id] : d.sources.filter((x) => x !== s.id); }));
          if (!list.length) box.append(this.note("Dafür braucht das Teil zuerst eine Bohrung, Tasche, Skizze oder einen Körper."));
          out.push(h("div", { class: "w3-pw-label", text: "Was wird gespiegelt?" }), box);
        } else out.push(this.check("newbody", "Spiegelbild als eigener Körper", !!d.newBody, (v) => { if (v) d.newBody = true; else delete d.newBody; }));
        const planes = this.before().filter((x): x is PlaneFeature => x.type === "plane" && !x.suppressed);
        const cur = d.plane === "ref" ? `ref:${d.planeRef}` : d.plane;
        out.push(this.select("plane", "Spiegelebene", cur, [["x", "Mitte links / rechts"], ["y", "Mitte vorn / hinten"], ["z", "Mitte oben / unten"], ["face", d.at ? `Fläche: ${sketchPlaneLabel(d.at)}` : "Fläche am Teil antippen"], ...planes.map((p): [string, string] => [`ref:${p.id}`, `Hilfsebene: ${p.name}`])], (v) => {
          this.pick = null;
          if (v.startsWith("ref:")) { d.plane = "ref"; d.planeRef = v.slice(4); } else { d.plane = v as typeof d.plane; if (v === "face" && !d.at) this.pick = "plane"; }
        }));
        if (d.plane === "face") {
          const b = h("button", { type: "button", id: "w3-bw-pick", class: this.pick ? "btn-create" : "", text: this.pick ? "Jetzt Fläche am Teil antippen …" : "Andere Fläche antippen" });
          b.addEventListener("click", () => this.set(() => { this.pick = this.pick ? null : "plane"; }));
          out.push(h("div", { class: "w3-pw-row" }, b));
        }
        out.push(...this.bodySel(d));
        break;
      }
      case "combine": {
        const have = this.isNew ? this.host.bodies() : [...new Set([d.target, ...d.tools, ...this.host.bodies()])].filter(Boolean);
        if (have.length < 2) {
          out.push(this.note("Zum Verrechnen braucht es mindestens zwei Körper. Ein zweiter entsteht, wenn du bei „Wie hoch?“, Drehkörper, Bahnkörper, Übergang oder Spiegeln „Eigener Körper“ wählst."));
          break;
        }
        const nm = (id: string) => bodyName(m, id);
        out.push(this.seg("op", d.op, [["union", `∪ ${COMBINE_LABEL.union}`], ["subtract", `∖ ${COMBINE_LABEL.subtract}`], ["intersect", `∩ ${COMBINE_LABEL.intersect}`]], (v) => (d.op = v)),
          this.select("target", d.op === "subtract" ? "Von diesem Körper" : "Erster Körper", d.target, have.map((b) => [b, nm(b)]), (v) => { d.target = v; d.tools = d.tools.filter((x) => x !== v); }),
          h("div", { class: "w3-pw-label", text: d.op === "subtract" ? "wird abgezogen" : d.op === "union" ? "wird verbunden mit" : "gemeinsamer Teil mit" }));
        const box = h("div", { class: "w3-bw-list", id: "w3-bw-tools" });
        for (const b of have) if (b !== d.target) box.append(this.check(`tool-${b}`, nm(b), d.tools.includes(b), (v) => { d.tools = v ? [...d.tools, b] : d.tools.filter((x) => x !== b); }));
        out.push(box, this.check("keep", "den zweiten Körper behalten", !!d.keep, (v) => { if (v) d.keep = true; else delete d.keep; }));
        break;
      }
      case "pattern": {
        const src = m.features.find((x) => x.id === d.source);
        out.push(h("p", { class: "w3-pw-sel", text: `Vorlage: ${src?.name ?? "fehlt"}` }), ...this.slot("path", "Linie oder Kurve", d.path ?? "", "Bahn", "line", "top"),
          grid(this.num("count", "Anzahl gesamt", d.count, (v) => (d.count = v), "Stk"), this.num("gap", "Abstand", d.dx, (v) => (d.dx = v), "mm", "gleichmäßig")),
          this.check("align", "Kopien mit der Linie mitdrehen", !!d.align, (v) => (d.align = v)), this.note("Der Anfang der Linie gehört zur Vorlage. Abstand leer = gleichmäßig über die ganze Linie verteilt."), ...this.bodySel(d));
        break;
      }
    }
    return out;
  }

  /* --- neue Vorlage: Wo soll gezeichnet werden? --- */
  private askView(a: NewSketch): HTMLElement[] {
    const pk = this.host.pickedPlane();
    const planes = this.before().filter((x): x is PlaneFeature => x.type === "plane" && !x.suppressed);
    const opts: [string, string][] = [...(pk ? [["picked", `angetippte Fläche (${pk.label ?? sketchPlaneLabel(pk)})`] as [string, string]] : []),
      ["my", "Mitte, von vorn gesehen"], ["mx", "Mitte, von rechts gesehen"], ["mz", "Mitte, von oben gesehen"],
      ["top", "Oberseite"], ["bottom", "Unterseite"], ["front", "Vorderseite"], ["back", "Rückseite"], ["left", "linke Seite"], ["right", "rechte Seite"],
      ...planes.map((p): [string, string] => [`ref:${p.id}`, `Hilfsebene: ${p.name}`])];
    const s = h("select", { id: "w3-bw-where" });
    for (const [v, l] of opts) s.append(new Option(l, v));
    if (!opts.some(([v]) => v === a.where)) a.where = "my";
    s.value = a.where;
    s.addEventListener("change", () => this.set(() => { a.where = s.value; }));
    const back = h("button", { type: "button", id: "w3-bw-askback", text: "Zurück" });
    back.addEventListener("click", () => this.set(() => { this.ask = null; }));
    const go = h("button", { type: "button", id: "w3-bw-draw", class: "btn-create", text: `${a.what} zeichnen` });
    go.addEventListener("click", () => this.startSketch());
    const inp = h("input", { id: "w3-bw-dist", type: "text", inputmode: "decimal", autocomplete: "off", value: a.dist, placeholder: "fehlt" });
    inp.addEventListener("input", () => { a.dist = inp.value.trim(); this.drawLayer(); });
    this.drawLayer();
    return [h("p", { class: "w3-pw-q", text: `Wo soll ${a.what === "Profil" ? "das Profil" : a.what === "Bahn" ? "die Bahn" : "die Linie"} liegen?` }), h("label", { class: "w3-bw-sel" }, h("span", { text: "Zeichenebene" }), s),
      ...(a.where.startsWith("ref:") ? [] : [h("div", { class: "w3-pw-grid" }, h("label", { class: "w3-pw-f" }, h("span", { text: a.where.startsWith("m") ? "Versatz aus der Mitte" : "Abstand (+ nach außen)" }), inp, h("span", { class: "w3-dimu", text: "mm" })))]),
      this.note("Der blaue Rahmen am Teil zeigt die Ebene. Nach dem Zeichnen oben „Fertig“ – dann geht es hier weiter."), h("div", { class: "w3-pw-nav" }, back, go)];
  }
  private askSketch(a: NewSketch): SketchFeature | string {
    const m = this.host.model()!, box = this.host.baseBox();
    const n = m.features.filter((x) => x.type === "sketch").length + 1;
    const f = makeFeature("sketch", n) as SketchFeature;
    f.profileOnly = true;
    let off = 0;
    if (a.where.startsWith("ref:")) { f.planeRef = a.where.slice(4); f.name = `${a.what} ${n} (auf ${m.features.find((x) => x.id === f.planeRef)?.name ?? "Ebene"})`; return f; }
    if (!a.dist && !a.where.startsWith("m")) return "Bitte den Abstand der Ebene eintragen.";
    try { off = a.dist ? evalExpr(a.dist, this.host.values()) : 0; } catch { return "Der Abstand ist keine Zahl."; }
    const add = (lv: string) => { let v = 0; try { v = evalExpr(lv || "0", {}); } catch { v = 0; } return String(Math.round((v + off) * 1000) / 1000).replace(".", ","); };
    if (a.where === "picked") {
      const p = this.host.pickedPlane();
      if (!p) return "Bitte eine ebene Fläche antippen.";
      f.face = p.face; f.level = add(p.level);
      if (p.plane) { f.plane = p.plane; f.planeLabel = p.label; }
      f.name = `${a.what} ${n} (${sketchPlaneLabel(f)})`;
      return f;
    }
    if (a.where.startsWith("m")) {
      if (!box) return "Das Teil wird noch gerechnet.";
      const k = a.where === "mx" ? 0 : a.where === "my" ? 1 : 2;
      f.face = (["right", "front", "top"] as const)[k];
      f.level = add(String(-(box[1][k] - box[0][k]) / 2));
      f.name = `${a.what} ${n} (Mitte von ${["rechts", "vorn", "oben"][k]})`;
      return f;
    }
    f.face = a.where as SketchFace;
    f.level = add("0");
    f.name = `${a.what} ${n} (${sketchPlaneLabel(f)}${off ? ` ${off > 0 ? "+" : "−"}${fmt(Math.abs(off))}` : ""})`;
    return f;
  }
  private startSketch(): void {
    const a = this.ask;
    if (!a) return;
    const f = this.askSketch(a);
    if (typeof f === "string") { this.host.toast(f); return; }
    this.ask = null;
    this.win.hidden = true;
    this.host.clearTrial();
    this.drawing = { ask: a, id: f.id };
    this.drawLayer();
    this.host.drawSketch(f, this.isNew ? null : this.d!.id, a.tool);
  }

  /* ---------------- Vorlagen, Bahn und Achse am Teil zeigen ---------------- */

  /** immer sichtbare freie Vorlagen (noch nirgends verwendet) bzw. die gewählte Vorlage */
  extra: SketchFeature[] = [];
  drawLayer(): void {
    const show = this.active || this.extra.length > 0;
    this.layer.hidden = !show;
    if (!show) { this.layer.replaceChildren(); return; }
    this.place();
  }
  /** nach jedem Bild neu auf den Bildschirm rechnen */
  place(): void {
    if (this.layer.hidden) return;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "w3-sksvg-part"); svg.id = "w3-bodysvg";
    const vals = this.host.values();
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    const line = (fr: FaceFrame, pts: { u: number; v: number }[], closed: boolean, cls: string) => {
      if (pts.length < 2 || pts.some((p) => !Number.isFinite(p.u + p.v))) return;
      const e = document.createElementNS(NS, closed ? "polygon" : "polyline");
      e.setAttribute("points", pts.map((p) => { const s = this.host.toScreen([0, 1, 2].map((i) => fr.origin[i] + p.u * fr.xDir[i] + p.v * fr.yDir[i]) as V3); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" "));
      e.setAttribute("class", cls);
      svg.append(e);
    };
    const m = this.host.model(), d = this.active ? this.d : null;
    const sketch = (f: SketchFeature | undefined, cls: string, only?: string) => {
      const fr = f ? this.host.frame(f) : null;
      if (!f || !fr) return;
      for (const s of f.shapes) { if (s.ref || (only && s.id !== only)) continue; const l = linePoints(s, val); if (l) line(fr, l.pts, l.closed, s.aux ? "w3-bl-aux" : cls); }
    };
    const byId = (id: string | undefined) => m?.features.find((x): x is SketchFeature => x.id === id && x.type === "sketch");
    const used = new Set<string>();
    const axis = (fr: FaceFrame | null, a: TurnAxis, shapes: SketchFeature["shapes"]) => {
      if (!fr) return;
      try {
        const ax = turnAxis2d(shapes, a, val);
        let lo = 0, hi = 0;
        for (const s of shapes) for (const q of linePoints(s, val)?.pts ?? []) { const t = (q.u - ax.p.u) * ax.d.u + (q.v - ax.p.v) * ax.d.v; lo = Math.min(lo, t); hi = Math.max(hi, t); }
        const r = Math.max(5, (hi - lo) * 0.2);
        line(fr, [lo - r, hi + r].map((t) => ({ u: ax.p.u + t * ax.d.u, v: ax.p.v + t * ax.d.v })), false, "w3-bl-axis");
      } catch { /* Achse noch nicht vollständig */ }
    };
    if (d && !this.ask) {
      if (d.type === "revolve") { const s = byId(d.profile); used.add(d.profile); sketch(s, "w3-bl-prof"); if (s) axis(this.host.frame(s), d.axis, s.shapes); }
      if (d.type === "base" && d.turn) axis({ origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] }, d.turn, d.shapes ?? []);
      if (d.type === "sweep" || (d.type === "pattern" && d.path)) { const s = byId(d.path); used.add(d.path!); try { sketch(s, "w3-bl-path", s && pathShape(s).id); } catch { sketch(s, "w3-bl-path"); } }
      if (d.type === "sweep" && d.shape === "sketch") { used.add(d.profile); sketch(byId(d.profile), "w3-bl-prof"); }
      if (d.type === "loft") for (const id of d.profiles) { used.add(id); sketch(byId(id), "w3-bl-prof"); }
      if (d.type === "rib") { used.add(d.line); sketch(byId(d.line), "w3-bl-path"); }
    }
    if (this.ask && d) {
      // Ebene als blauer Rahmen um das Teil
      const f = this.askSketch(this.ask), box = this.host.baseBox();
      const fr = typeof f === "string" ? null : this.host.frame(f);
      if (fr && box) {
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
          const q = [box[x][0] - fr.origin[0], box[y][1] - fr.origin[1], box[z][2] - fr.origin[2]];
          const u = q[0] * fr.xDir[0] + q[1] * fr.xDir[1] + q[2] * fr.xDir[2], v = q[0] * fr.yDir[0] + q[1] * fr.yDir[1] + q[2] * fr.yDir[2];
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }
        const r = Math.max(u1 - u0, v1 - v0) * 0.08;
        line(fr, [{ u: u0 - r, v: v0 - r }, { u: u1 + r, v: v0 - r }, { u: u1 + r, v: v1 + r }, { u: u0 - r, v: v1 + r }], true, "w3-bl-plane");
      }
    }
    for (const s of this.extra) if (!used.has(s.id)) sketch(s, "w3-bl-free");
    this.layer.replaceChildren(svg);
  }
}
