/**
 * bkbCAD X – 3D-Arbeitsbereich: Konstruktionsbaum (links), 3D-Fläche mit Ansichtswürfel (Mitte),
 * Eigenschaften (rechts), Assistent „3D-Modell erstellen“, Messen, Export (STEP/STL) und .bkbcadx.
 *
 * Alle Änderungen laufen über den Editor (Rückgängig/Wiederholen, automatische Sicherung).
 * Der Grundkörper hängt live an der 2D-Konstruktion.
 */
import type { Editor } from "../editor";
import type { Project } from "../model";
import { baseFromProject, baseSummary, type BaseResult } from "./base";
import { CadClient } from "./client";
import {
  EDGE_SET_LABEL, FEATURE_LABEL, HOLE_FACE_LABEL, MATERIALS, dependencies, emptyModel3D, evalExpr, makeFeature,
  type EdgeSet, type Feature3D, type HoleFace, type Model3D,
} from "./model3d";
import type { FeatureStatus } from "./build";
import type { MeshCheck } from "./mesh";
import { STL_QUALITY } from "./mesh";
import { VIEW_LABEL, Viewer3D, type DisplayMode, type EdgeData, type MeshData, type ViewName } from "./viewer";
import type { Watermark } from "../watermark";

export interface Ws3DEnv {
  editor: Editor;
  toast: (t: string, kind?: "info" | "error") => void;
  getWatermark: () => Watermark | null;
  download: (name: string, blob: Blob) => void;
  saveBkbcadx: () => void;
  /** zurück zur 2D-Skizze bzw. Zeichnung öffnen */
  show2D: () => void;
  showSheet: () => void;
}

interface Props { volume: number; area: number; center: [number, number, number]; bbox: [[number, number, number], [number, number, number]]; valid: boolean; faces: number; edgesCount: number }
interface BuildReply { status: FeatureStatus[]; paramValues: Record<string, number>; paramErrors: Record<string, string>; mesh: MeshData | null; edges: EdgeData | null; props: Props | null; ms: number }

const fmt = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("de-DE", { maximumFractionDigits: d });
export const DISPLAY_MODES: { id: DisplayMode; label: string }[] = [
  { id: "shaded-edges", label: "Schattiert mit Kanten" }, { id: "shaded", label: "Schattiert" }, { id: "wire", label: "Drahtmodell" },
  { id: "transparent", label: "Transparent" }, { id: "hidden", label: "Verdeckte Kanten" },
];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

/** Ausgabe-Kennzeichen des Betreibers für 3D-Dateien (Text im Dateikopf, nur ASCII). */
export function exportMark(wm: Watermark): string {
  const what = wm.config.type === "text" ? wm.config.text ?? "" : `Logo ${wm.config.image ?? ""}`;
  return `Betreiber-Wasserzeichen: ${what}`.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/'/g, "");
}

export class Workspace3D {
  private client = new CadClient();
  private viewer: Viewer3D | null = null;
  private root: HTMLElement;
  private tree = h("div", { class: "w3-tree", id: "w3-tree", role: "tree" });
  private params = h("div", { class: "w3-params", id: "w3-params" });
  private props = h("div", { class: "w3-props", id: "w3-props" });
  private viewHost = h("div", { class: "w3-view", id: "w3-view" });
  private busy = h("div", { class: "w3-busy", id: "w3-busy", text: "CAD-Kern wird geladen …" });
  private info = h("div", { class: "w3-info", id: "w3-info" });
  private selected: string | null = null;
  private last: BuildReply | null = null;
  private lastBase: BaseResult | null = null;
  private building = false;
  private again = false;
  private timer = 0;
  private preview: Model3D | null = null;
  private fitNext = true;
  private measure: { on: boolean; pts: [number, number, number][] } = { on: false, pts: [] };
  private pickedFace: { id: number; point: [number, number, number]; normal: [number, number, number] } | null = null;
  isOpen = false;

  constructor(host: HTMLElement, private env: Ws3DEnv) {
    this.root = host;
    const left = h("aside", { class: "w3-left", "aria-label": "Konstruktionsbaum" },
      h("div", { class: "mb-head" }, h("span", { text: "Konstruktionsbaum" })), this.tree,
      h("div", { class: "mb-head" }, h("span", { text: "Parameter und Formeln" })), this.params);
    const right = h("aside", { class: "w3-right", "aria-label": "Eigenschaften 3D" }, this.props);
    this.viewHost.append(this.busy, this.info);
    this.root.append(left, this.viewHost, right);
    env.editor.subscribe(() => {
      if (!this.isOpen) return;
      // „3D-Modell erstellen“ rückgängig gemacht → wieder der Assistent
      if (!this.preview && !env.editor.project.model3d) this.startWizard();
      this.schedule();
    });
  }

  private get model(): Model3D | null { return this.preview ?? this.env.editor.project.model3d ?? null; }

  /** 3D-Bereich öffnen; ohne Modell startet der Assistent. */
  open(): void {
    this.isOpen = true;
    document.body.classList.add("mode-3d");
    this.root.hidden = false;
    if (!this.viewer) {
      this.viewer = new Viewer3D(this.viewHost);
      this.viewer.onPickFace = (id, p, n) => this.onPick(id, p, n);
    }
    if (!this.env.editor.project.model3d) this.startWizard();
    this.fitNext = true;
    this.render();
    this.schedule(0);
  }

  close(): void {
    this.isOpen = false;
    this.preview = null;
    document.body.classList.remove("mode-3d");
    this.root.hidden = true;
  }

  /* ---------------- Berechnung ---------------- */

  private schedule(delay = 120): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.timer = 0; void this.rebuild(); }, delay);
  }

  private async rebuild(): Promise<void> {
    if (this.building) { this.again = true; return; }
    const m = this.model;
    const p = this.env.editor.project;
    this.lastBase = baseFromProject(p);
    if (!m) { this.viewer?.setModel(null, null, false); this.render(); return; }
    this.building = true;
    this.busy.hidden = false;
    this.busy.textContent = this.last ? "Wird neu berechnet …" : "CAD-Kern wird geladen …";
    try {
      const builtin: Record<string, number> = {};
      if (p.meta.thickness) builtin.dicke = p.meta.thickness;
      const r = await this.client.request<BuildReply>({ type: "build", model: JSON.parse(JSON.stringify(m)), spec: this.lastBase.spec, builtin, warnings: this.lastBase.warnings, missing: this.lastBase.missing, quality: { tolerance: 0.05, angular: 0.3 } });
      this.last = r;
      if (r.mesh) this.viewer?.setModel(r.mesh, r.edges, this.fitNext);
      else this.viewer?.setModel(null, null, false);
      if (r.mesh) this.fitNext = false;
      this.root.dataset.state = r.mesh ? "ok" : "empty";
    } catch (e) {
      this.env.toast(`3D: ${e instanceof Error ? e.message : String(e)}`, "error");
      this.root.dataset.state = "error";
    } finally {
      this.building = false;
      this.busy.hidden = true;
      this.render();
      if (this.again) { this.again = false; void this.rebuild(); }
    }
  }

  /** Für Tests und den Export: wartet, bis keine Berechnung mehr läuft. */
  async idle(): Promise<void> {
    while (this.building || this.timer !== 0 || this.again) await new Promise((r) => setTimeout(r, 50));
  }

  /* ---------------- Assistent „3D-Modell erstellen“ ---------------- */

  private startWizard(): void {
    const p = this.env.editor.project;
    this.preview = emptyModel3D(p.part === "shaft" ? "revolve" : "extrude");
    this.selected = "wizard";
  }

  private commitWizard(): void {
    if (!this.preview) return;
    const m = this.preview;
    if (!this.last?.mesh) { this.env.toast("Es gibt noch keinen gültigen Körper – bitte die fehlenden Angaben eintragen."); return; }
    this.preview = null;
    this.selected = m.features[0].id;
    this.env.editor.commit("3D-Modell erstellen", (p) => { p.model3d = m; });
    this.env.toast("3D-Modell erstellt. Weitere Schritte über das Menüband „3D-Modell“ hinzufügen.");
  }

  /* ---------------- Änderungen am Modell ---------------- */

  private change(label: string, fn: (m: Model3D, p: Project) => void): void {
    if (this.preview) { fn(this.preview, this.env.editor.project); this.render(); this.schedule(); return; }
    this.env.editor.commit(label, (p) => { if (p.model3d) fn(p.model3d, p); });
  }

  addFeature(type: Exclude<Feature3D["type"], "base">): void {
    const m = this.env.editor.project.model3d;
    if (!m) { this.env.toast("Zuerst „3D-Modell erstellen“."); return; }
    const n = m.features.filter((f) => f.type === type).length + 1;
    const f = makeFeature(type, n);
    if (f.type === "pattern") {
      const src = [...m.features].reverse().find((x) => x.type === "hole" || x.type === "pocket");
      if (!src) { this.env.toast("Ein Muster braucht zuerst eine Bohrung oder Tasche."); return; }
      f.source = src.id;
    }
    if (f.type === "hole" && this.pickedFace) {
      // angetippte Fläche vorschlagen (nur wenn sie eindeutig eine Hauptrichtung hat)
      const [nx, ny, nz] = this.pickedFace.normal;
      const face: HoleFace | null = nz > 0.99 ? "top" : ny < -0.99 ? "front" : ny > 0.99 ? "back" : nx < -0.99 ? "left" : nx > 0.99 ? "right" : null;
      if (face) f.face = face;
    }
    this.selected = f.id;
    this.env.editor.commit(`${FEATURE_LABEL[type]} hinzufügen`, (p) => { p.model3d!.features.push(f); });
    setTimeout(() => (this.props.querySelector("input, select") as HTMLElement | null)?.focus(), 0);
  }

  /* ---------------- Auswahl auf der 3D-Fläche ---------------- */

  private onPick(id: number | null, p: { x: number; y: number; z: number } | null, n: { x: number; y: number; z: number } | null): void {
    this.pickedFace = id !== null && p && n ? { id, point: [p.x, p.y, p.z], normal: [n.x, n.y, n.z] } : null;
    if (this.measure.on && p) {
      this.measure.pts.push([p.x, p.y, p.z]);
      if (this.measure.pts.length > 2) this.measure.pts = this.measure.pts.slice(-1);
    }
    if (!this.measure.on && this.selected === "wizard") { /* im Assistenten bleibt der Assistent offen */ }
    else if (!this.measure.on) this.selected = id !== null ? "face" : null;
    this.render();
  }

  toggleMeasure(): void {
    this.measure = { on: !this.measure.on, pts: [] };
    document.getElementById("btn-3d-measure")?.setAttribute("aria-pressed", String(this.measure.on));
    this.selected = this.measure.on ? "measure" : null;
    this.render();
  }

  /** Körper-Eigenschaften (Maße, Volumen, Schwerpunkt, Werkstoff) anzeigen. */
  showBody(): void {
    if (this.measure.on) this.toggleMeasure();
    if (this.selected === "wizard") return;
    this.selected = null;
    this.render();
  }

  setView(v: ViewName): void { this.viewer?.setView(v); }
  setDisplay(m: DisplayMode): void {
    this.viewer?.setMode(m);
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-display]")) b.setAttribute("aria-pressed", String(b.dataset.display === m));
  }
  fit(): void { this.viewer?.fit(); }
  setSection(axis: "x" | "y" | "z" | null, pos: number, flip: boolean): void { this.viewer?.setSection(axis, pos, flip); }
  setGrid(on: boolean): void { this.viewer?.setGrid(on); }

  /* ---------------- Darstellung der Leisten ---------------- */

  render(): void {
    this.renderTree();
    this.renderParams();
    this.renderProps();
    this.renderInfo();
  }

  private statusOf(id: string): FeatureStatus | undefined { return this.last?.status.find((s) => s.id === id); }

  private renderTree(): void {
    const m = this.model;
    const out: HTMLElement[] = [];
    if (!m) { this.tree.replaceChildren(h("p", { class: "help", text: "Noch kein 3D-Modell." })); return; }
    m.features.forEach((f, i) => {
      const st = this.statusOf(f.id);
      const state = f.suppressed ? "off" : !st ? "wait" : !st.ok ? "error" : st.warnings.length ? "warn" : "ok";
      const b = h("button", { type: "button", class: `w3-node is-${state}`, role: "treeitem", "data-id": f.id, "aria-selected": String(this.selected === f.id) });
      const nr = h("span", { class: "w3-nr", text: String(i + 1).padStart(2, "0") });
      const name = h("span", { class: "w3-name", text: f.name + (f.suppressed ? " (unterdrückt)" : "") });
      const det = h("span", { class: "w3-detail", text: this.summary(f) });
      const dot = h("span", { class: `mb-dot ${state === "error" ? "missing" : state === "warn" ? "warning" : "ok"}`, title: state === "error" ? st?.message ?? "" : state === "warn" ? st!.warnings.join(" ") : "in Ordnung" });
      b.append(dot, nr, name, det);
      b.addEventListener("click", () => { this.selected = f.id; this.render(); });
      b.addEventListener("dblclick", () => { this.selected = f.id; this.render(); (this.props.querySelector("input, select") as HTMLElement | null)?.focus(); });
      out.push(b);
      if (st && !st.ok) out.push(h("div", { class: "w3-err", text: st.message }));
    });
    this.tree.replaceChildren(...out);
  }

  private summary(f: Feature3D): string {
    const v = (e: string) => { try { return fmt(evalExpr(e, this.last?.paramValues ?? {})); } catch { return e.trim() ? e : "?"; } };
    switch (f.type) {
      case "base": return this.lastBase ? `${f.mode === "revolve" ? "Rotation" : "Extrusion"} · ${baseSummary(this.lastBase.spec)}` : "";
      case "fillet": return `R ${v(f.radius)} · ${EDGE_SET_LABEL[f.edges]}`;
      case "chamfer": return `${v(f.size)} × 45° · ${EDGE_SET_LABEL[f.edges]}`;
      case "hole": return `Ø ${v(f.diameter)} · ${f.depthType === "through" ? "durch" : `tief ${v(f.depth)}`}${f.thread ? ` · ${f.thread}` : ""} · ${HOLE_FACE_LABEL[f.face ?? "top"]}`;
      case "pocket": return `${v(f.width)} × ${v(f.length)} × ${v(f.depth)}`;
      case "pattern": return f.kind === "rect" ? `${v(f.countX)} × ${v(f.countY)} Stück` : `${v(f.count)} Stück auf Kreis`;
      case "shell": return `Wand ${v(f.thickness)}`;
      case "groove": return `bei ${v(f.x)} · B ${v(f.width)} · T ${v(f.depth)}`;
    }
  }

  private renderParams(): void {
    const m = this.model;
    const box: HTMLElement[] = [];
    const p = this.env.editor.project;
    if (p.meta.thickness) box.push(h("div", { class: "w3-param is-builtin" }, h("code", { text: "dicke" }), h("span", { text: `= ${fmt(p.meta.thickness)} mm (aus 2D)` })));
    if (m && !this.preview) {
      m.parameters.forEach((q, i) => {
        const name = h("input", { id: `w3-pn-${i}`, value: q.name, "aria-label": "Name", autocomplete: "off" });
        const expr = h("input", { id: `w3-pe-${i}`, value: q.expr, "aria-label": "Formel", autocomplete: "off", inputmode: "decimal" });
        const val = this.last?.paramValues[q.name];
        const err = this.last?.paramErrors[q.name];
        name.addEventListener("change", () => this.change(`Parameter umbenennen`, (mm) => {
          const old = mm.parameters[i].name, nu = name.value.trim();
          mm.parameters[i].name = nu;
          // Verwendungen mit umbenennen
          const re = new RegExp(`(?<![A-Za-z0-9_ÄÖÜäöüß])${old}(?![A-Za-z0-9_ÄÖÜäöüß])`, "g");
          for (const pp of mm.parameters) pp.expr = pp.expr.replace(re, nu);
          for (const f of mm.features) for (const [k, v] of Object.entries(f)) if (typeof v === "string" && !["id", "name", "type", "mode", "direction", "edges", "depthType", "kind", "face", "thread", "source"].includes(k)) (f as unknown as Record<string, string>)[k] = v.replace(re, nu);
        }));
        expr.addEventListener("change", () => this.change(`Parameter ${q.name} = ${expr.value}`, (mm) => { mm.parameters[i].expr = expr.value; }));
        const del = h("button", { type: "button", class: "w3-x", title: "Parameter löschen", "aria-label": "Parameter löschen", text: "×" });
        del.addEventListener("click", () => this.change(`Parameter ${q.name} löschen`, (mm) => { mm.parameters.splice(i, 1); }));
        const used = m.features.filter((f) => dependencies(m, f).params.includes(q.name)).map((f) => f.name);
        box.push(h("div", { class: "w3-param" + (err ? " has-error" : "") }, name, h("span", { text: "=" }), expr, del,
          h("span", { class: "w3-pval", text: err ? err : val !== undefined ? `= ${fmt(val, 4)}` : "" }),
          h("span", { class: "w3-pused", text: used.length ? `verwendet in: ${used.join(", ")}` : "nicht verwendet" })));
      });
      const add = h("button", { type: "button", id: "w3-param-add", text: "+ Parameter" });
      add.addEventListener("click", () => this.change("Parameter hinzufügen", (mm) => {
        let k = mm.parameters.length + 1;
        while (mm.parameters.some((q) => q.name === `p${k}`)) k++;
        mm.parameters.push({ name: `p${k}`, expr: "" });
      }));
      box.push(add, h("p", { class: "help", text: "Formeln mit + − × ÷ und Klammern, z. B. „dicke / 2“. In jedem Zahlenfeld der Schritte verwendbar." }));
    }
    this.params.replaceChildren(...box);
  }

  private renderInfo(): void {
    const r = this.last;
    if (!r?.props) { this.info.textContent = ""; return; }
    const b = r.props.bbox;
    this.info.textContent = `${fmt(b[1][0] - b[0][0])} × ${fmt(b[1][1] - b[0][1])} × ${fmt(b[1][2] - b[0][2])} mm · ${fmt(r.props.volume / 1000)} cm³ · ${r.props.valid ? "gültiger Volumenkörper" : "UNGÜLTIG"} · ${fmt(r.ms, 0)} ms`;
  }

  private renderProps(): void {
    const m = this.model;
    const sec = h("section", { class: "panel-section" });
    if (this.selected === "wizard" && this.preview) sec.append(...this.wizardFields());
    else if (this.selected === "measure") sec.append(...this.measureFields());
    else {
      const f = m?.features.find((x) => x.id === this.selected);
      if (f) sec.append(...this.featureFields(f));
      else sec.append(...this.bodyFields());
    }
    const focus = document.activeElement?.id;
    this.props.replaceChildren(sec);
    if (focus && this.props.querySelector(`#${CSS.escape(focus)}`)) (document.getElementById(focus) as HTMLElement).focus();
  }

  /* --- Assistent --- */
  private wizardFields(): Node[] {
    const p = this.env.editor.project;
    const base = this.preview!.features[0] as Extract<Feature3D, { type: "base" }>;
    const b = this.lastBase ?? baseFromProject(p);
    const kind = p.part === "shaft" ? "Welle (abgestufter Rotationskörper)" : p.part === "disc" ? "Scheibe / Flansch" : "Platte bzw. geschlossene Kontur";
    const out: Node[] = [h("h2", { text: "3D-Modell erstellen" }), h("p", { class: "help", text: `Erkannt: ${kind}.` })];
    const method = h("select", { id: "w3-method" });
    if (p.part === "shaft") method.append(new Option("Rotation um die Wellenachse (Mittellinie)", "revolve"));
    else method.append(new Option("Extrusion (Kontur auf Materialstärke ziehen)", "extrude"));
    out.push(field("Vorgeschlagene Modellierung", method));
    if (p.part === "shaft") {
      out.push(h("p", { class: "help", text: "Die Achse ist die Mittellinie der Welle (x-Achse). Aus den Durchmessern wird das Halbprofil abgeleitet und um 360° gedreht – Durchmesser werden als Durchmesser übernommen." }));
      const ang = h("input", { id: "w3-angle", value: base.angle, inputmode: "decimal" });
      ang.addEventListener("change", () => { base.angle = ang.value; this.schedule(); });
      out.push(field("Drehwinkel (°)", ang));
    } else {
      const t = h("input", { id: "w3-thickness", value: p.meta.thickness ? String(p.meta.thickness).replace(".", ",") : "", inputmode: "decimal", placeholder: "fehlt" });
      t.addEventListener("change", () => {
        const v = Number(t.value.replace(",", "."));
        if (!(v > 0)) { this.env.toast("Materialstärke: bitte eine Zahl größer 0 in mm eintragen."); return; }
        this.env.editor.commit(`Dicke = ${v} mm`, (pp) => { pp.meta.thickness = v; });
      });
      t.addEventListener("keydown", (e) => e.key === "Enter" && t.dispatchEvent(new Event("change")));
      out.push(field("Materialstärke (mm)", t));
      const dir = h("select", { id: "w3-direction" });
      for (const [v, l] of [["up", "nach oben (Skizze = Unterseite)"], ["down", "nach unten (Skizze = Oberseite)"], ["symmetric", "symmetrisch zur Skizze"]]) dir.append(new Option(l, v));
      dir.value = base.direction;
      dir.addEventListener("change", () => { base.direction = dir.value as typeof base.direction; this.fitNext = true; this.schedule(); });
      out.push(field("Richtung", dir));
    }
    if (b.missing.length) out.push(h("div", { class: "w3-missing", id: "w3-missing" }, h("strong", { text: "Es fehlen noch Angaben:" }), ...b.missing.map((x) => h("p", { text: x }))));
    if (b.warnings.length) out.push(h("div", { class: "w3-warn" }, ...b.warnings.map((x) => h("p", { text: x }))));
    out.push(h("p", { class: "help", text: "Durchgangsbohrungen, Senkungen, Nuten, Absätze, Fasen und Radien aus der 2D-Konstruktion werden übernommen. Nichts wird ergänzt: fehlt ein Maß, fehlt das Element (mit Hinweis)." }));
    const ok = h("button", { type: "button", class: "btn-create", id: "w3-create", text: "3D-Modell erstellen" });
    ok.addEventListener("click", () => this.commitWizard());
    const cancel = h("button", { type: "button", id: "w3-cancel", text: "Abbrechen" });
    cancel.addEventListener("click", () => { this.preview = null; this.env.show2D(); });
    out.push(h("div", { class: "edge-actions" }, ok, cancel), h("p", { class: "help", text: this.last?.mesh ? "Vorschau: siehe 3D-Fläche." : "Vorschau erscheint, sobald alle Angaben da sind." }));
    return out;
  }

  /* --- Schritt bearbeiten --- */
  private featureFields(f: Feature3D): Node[] {
    const m = this.model!;
    const st = this.statusOf(f.id);
    const out: Node[] = [h("h2", { text: `${FEATURE_LABEL[f.type]}` })];
    const name = h("input", { id: "w3-name", value: f.name, autocomplete: "off" });
    name.addEventListener("change", () => this.change("Umbenennen", (mm) => { mm.features.find((x) => x.id === f.id)!.name = name.value.trim() || f.name; }));
    out.push(field("Name", name));
    const ex = (key: string, label: string, val: string, apply: (x: any, v: string) => void, unit = "mm") => {
      const inp = h("input", { id: `w3-${key}`, value: val, inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
      inp.addEventListener("change", () => this.change(`${f.name}: ${label} = ${inp.value}`, (mm) => apply(mm.features.find((x) => x.id === f.id)!, inp.value)));
      inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
      let shown = "";
      try { if (val.trim() && !/^-?\d+([.,]\d+)?$/.test(val.trim())) shown = ` = ${fmt(evalExpr(val, this.last?.paramValues ?? {}), 4)}`; } catch (e) { shown = ` – ${e instanceof Error ? e.message : ""}`; }
      return field(`${label}${unit ? ` (${unit})` : ""}${shown}`, inp);
    };
    const sel = <T extends string>(key: string, label: string, val: T, opts: [T, string][], apply: (x: any, v: T) => void) => {
      const s = h("select", { id: `w3-${key}` });
      for (const [v, l] of opts) s.append(new Option(l, v));
      s.value = val;
      s.addEventListener("change", () => this.change(`${f.name}: ${label}`, (mm) => apply(mm.features.find((x) => x.id === f.id)!, s.value as T)));
      return field(label, s);
    };
    const p = this.env.editor.project;
    const edgeOpts: [EdgeSet, string][] = p.part === "shaft" ? [["all", EDGE_SET_LABEL.all]] : (Object.entries(EDGE_SET_LABEL) as [EdgeSet, string][]);
    switch (f.type) {
      case "base":
        out.push(h("p", { class: "help", text: `Übernimmt die 2D-Konstruktion (${this.lastBase ? baseSummary(this.lastBase.spec) : ""}). Maße änderst du in der 2D-Skizze – das 3D-Modell und die Zeichnung folgen automatisch.` }));
        if (f.mode === "extrude") out.push(sel("direction", "Richtung", f.direction, [["up", "nach oben"], ["down", "nach unten"], ["symmetric", "symmetrisch"]], (x, v) => (x.direction = v)));
        else out.push(ex("angle", "Drehwinkel", f.angle, (x, v) => (x.angle = v), "°"));
        { const b2 = h("button", { type: "button", id: "w3-to2d", text: "2D-Skizze bearbeiten" }); b2.addEventListener("click", () => this.env.show2D()); out.push(h("div", { class: "edge-actions" }, b2)); }
        break;
      case "fillet":
        out.push(ex("radius", "Radius", f.radius, (x, v) => (x.radius = v)), sel("edges", "Kanten", f.edges, edgeOpts, (x, v) => (x.edges = v)));
        break;
      case "chamfer":
        out.push(ex("size", "Fase (45°)", f.size, (x, v) => (x.size = v)), sel("edges", "Kanten", f.edges, edgeOpts, (x, v) => (x.edges = v)));
        break;
      case "hole":
        out.push(sel("face", "Fläche", f.face ?? "top", Object.entries(HOLE_FACE_LABEL) as [HoleFace, string][], (x, v) => (x.face = v)));
        out.push(h("p", { class: "help", text: (f.face ?? "top") === "top" ? "Lage ab der linken unteren Ecke des Teils (Scheibe: ab der Mitte)." : "x = waagrecht auf der Fläche von links (aus Sicht vor der Fläche), y = Höhe ab der Unterseite." }));
        out.push(ex("x", "x", f.x, (x, v) => (x.x = v)), ex("y", "y", f.y, (x, v) => (x.y = v)), ex("diameter", "Durchmesser (bei Gewinde: Kernloch)", f.diameter, (x, v) => (x.diameter = v)));
        out.push(sel("depthType", "Art", f.depthType, [["through", "Durchgangsbohrung"], ["blind", "Sacklochbohrung (Bohrspitze 118°)"]], (x, v) => (x.depthType = v)));
        if (f.depthType === "blind") out.push(ex("depth", "Tiefe", f.depth, (x, v) => (x.depth = v)));
        {
          const cb = h("input", { type: "checkbox", id: "w3-cb-on" }) as HTMLInputElement;
          cb.checked = !!f.counterbore;
          cb.addEventListener("change", () => this.change(`${f.name}: Senkung`, (mm) => { (mm.features.find((x) => x.id === f.id) as typeof f).counterbore = cb.checked ? { diameter: "", depth: "" } : null; }));
          out.push(h("label", { class: "check" }, cb, " Zylindersenkung"));
          if (f.counterbore) out.push(ex("cbd", "Senkungs-Ø", f.counterbore.diameter, (x, v) => (x.counterbore.diameter = v)), ex("cbt", "Senkungstiefe", f.counterbore.depth, (x, v) => (x.counterbore.depth = v)));
          const th = h("input", { id: "w3-thread", value: f.thread, placeholder: "z. B. M10", autocomplete: "off" });
          th.addEventListener("change", () => this.change(`${f.name}: Gewinde`, (mm) => { (mm.features.find((x) => x.id === f.id) as typeof f).thread = th.value.trim(); }));
          out.push(field("Gewinde (vereinfacht dargestellt)", th), h("p", { class: "help", text: "Gewinde werden vereinfacht modelliert (Kernloch, Bezeichnung als Angabe). Ausmodellierte Gewinde gibt es in dieser Stufe nicht – der Export weist darauf hin." }));
        }
        break;
      case "pocket":
        out.push(h("p", { class: "help", text: "Tasche von der Oberseite. x/y = linke untere Ecke der Tasche ab der linken unteren Ecke des Teils." }));
        out.push(ex("x", "x", f.x, (x, v) => (x.x = v)), ex("y", "y", f.y, (x, v) => (x.y = v)), ex("width", "Breite (x)", f.width, (x, v) => (x.width = v)), ex("length", "Länge (y)", f.length, (x, v) => (x.length = v)), ex("depth", "Tiefe", f.depth, (x, v) => (x.depth = v)), ex("radius", "Eckenradius", f.radius, (x, v) => (x.radius = v)));
        break;
      case "pattern": {
        const sources = m.features.filter((x) => (x.type === "hole" || x.type === "pocket") && m.features.indexOf(x) < m.features.indexOf(f));
        out.push(sel("source", "Muster von", f.source, sources.map((x) => [x.id, x.name] as [string, string]), (x, v) => (x.source = v)));
        out.push(sel("kind", "Art", f.kind, [["rect", "Rechteckmuster"], ["circular", "Kreismuster"]], (x, v) => (x.kind = v)));
        if (f.kind === "rect") out.push(ex("countX", "Anzahl in x", f.countX, (x, v) => (x.countX = v), ""), ex("dx", "Abstand x", f.dx, (x, v) => (x.dx = v)), ex("countY", "Anzahl in y", f.countY, (x, v) => (x.countY = v), ""), ex("dy", "Abstand y", f.dy, (x, v) => (x.dy = v)));
        else out.push(ex("count", "Anzahl gesamt", f.count, (x, v) => (x.count = v), ""), ex("cx", "Mitte x", f.cx, (x, v) => (x.cx = v)), ex("cy", "Mitte y", f.cy, (x, v) => (x.cy = v)), ex("angle", "Gesamtwinkel", f.angle, (x, v) => (x.angle = v), "°"));
        break;
      }
      case "shell":
        out.push(h("p", { class: "help", text: "Höhlt den Körper aus, die Oberseite bleibt offen (Gehäuse)." }), ex("thickness", "Wandstärke", f.thickness, (x, v) => (x.thickness = v)));
        break;
      case "groove":
        out.push(h("p", { class: "help", text: "Umlaufender Einstich (Rotationsausschnitt). Lage ab der linken Stirnseite." }), ex("x", "Lage", f.x, (x, v) => (x.x = v)), ex("width", "Breite", f.width, (x, v) => (x.width = v)), ex("depth", "Tiefe (radial)", f.depth, (x, v) => (x.depth = v)));
        break;
    }
    if (st && !st.ok) out.push(h("div", { class: "w3-missing", id: "w3-feature-error" }, h("strong", { text: "Nicht berechnet: " }), st.message, h("p", { class: "help", text: "Das Modell bleibt beim letzten gültigen Stand; dieser Schritt wird übersprungen." })));
    if (st?.warnings.length) out.push(h("div", { class: "w3-warn" }, ...st.warnings.map((x) => h("p", { text: x }))));
    const deps = dependencies(m, f);
    const users = m.features.filter((x) => x.type === "pattern" && x.source === f.id).map((x) => x.name);
    out.push(h("p", { class: "help", id: "w3-deps", text: `Abhängig von: ${[...deps.features.map((id) => m.features.find((x) => x.id === id)?.name ?? "?"), ...deps.params.map((x) => `Parameter ${x}`)].join(", ") || "–"}${users.length ? ` · Davon abhängig: ${users.join(", ")}` : ""}` }));
    if (f.type !== "base") {
      const i = m.features.indexOf(f);
      const sup = h("button", { type: "button", id: "w3-suppress", text: f.suppressed ? "Wieder aktivieren" : "Unterdrücken" });
      sup.addEventListener("click", () => this.change(f.suppressed ? "Aktivieren" : "Unterdrücken", (mm) => { const x = mm.features.find((y) => y.id === f.id)!; x.suppressed = !x.suppressed || undefined; }));
      const up = h("button", { type: "button", id: "w3-up", text: "Nach oben" });
      const down = h("button", { type: "button", id: "w3-down", text: "Nach unten" });
      const canMove = (to: number) => {
        if (to < 1 || to >= m.features.length) return false;
        const arr = [...m.features];
        arr.splice(i, 1); arr.splice(to, 0, f);
        return arr.every((x, k) => x.type !== "pattern" || arr.findIndex((y) => y.id === x.source) < k);
      };
      if (!canMove(i - 1)) up.setAttribute("disabled", "");
      if (!canMove(i + 1)) down.setAttribute("disabled", "");
      const move = (to: number) => this.change("Reihenfolge ändern", (mm) => { const k = mm.features.findIndex((x) => x.id === f.id); const [x] = mm.features.splice(k, 1); mm.features.splice(to, 0, x); });
      up.addEventListener("click", () => move(i - 1));
      down.addEventListener("click", () => move(i + 1));
      const del = h("button", { type: "button", id: "w3-delete", class: "danger", text: "Löschen" });
      del.addEventListener("click", () => { this.selected = null; this.change(`${f.name} löschen`, (mm) => { mm.features = mm.features.filter((x) => x.id !== f.id); }); });
      out.push(h("div", { class: "edge-actions" }, sup, up, down, del));
      if (users.length) out.push(h("p", { class: "help", text: `Achtung: ${users.join(", ")} hängt davon ab und wird beim Löschen als fehlerhaft markiert.` }));
    }
    return out;
  }

  /* --- Körper: Messen und Werkstoff --- */
  private bodyFields(): Node[] {
    const r = this.last;
    const out: Node[] = [h("h2", { text: "Körper" })];
    const m = this.model;
    if (!r?.props) { out.push(h("p", { class: "help", text: m ? "Kein gültiger Körper – siehe rote Schritte im Konstruktionsbaum." : "Noch kein 3D-Modell." })); return out; }
    const P = r.props, b = P.bbox;
    const rows: [string, string][] = [
      ["Außenmaße (x × y × z)", `${fmt(b[1][0] - b[0][0])} × ${fmt(b[1][1] - b[0][1])} × ${fmt(b[1][2] - b[0][2])} mm`],
      ["Volumen", `${fmt(P.volume / 1000, 3)} cm³`],
      ["Oberfläche", `${fmt(P.area / 100, 2)} cm²`],
      ["Schwerpunkt", `${fmt(P.center[0])} / ${fmt(P.center[1])} / ${fmt(P.center[2])} mm`],
      ["Flächen / Kanten", `${P.faces} / ${P.edgesCount}`],
      ["Geometrie", P.valid ? "gültiger, geschlossener Volumenkörper (B-Rep)" : "UNGÜLTIG"],
    ];
    const mat = m?.material;
    if (mat?.density) rows.push(["Gewicht", `${fmt((P.volume / 1000) * mat.density, 1)} g (Dichte ${fmt(mat.density, 3)} g/cm³)`]);
    out.push(h("dl", { class: "w3-dl", id: "w3-body" }, ...rows.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })])));
    if (m && !this.preview) {
      const s = h("select", { id: "w3-material" });
      s.append(new Option("– Werkstoff wählen –", ""));
      for (const x of MATERIALS) s.append(new Option(`${x.name} (${fmt(x.density, 3)} g/cm³)`, x.name));
      s.append(new Option("Eigener Werkstoff", "__own"));
      s.value = MATERIALS.some((x) => x.name === m.material.name) ? m.material.name : m.material.name ? "__own" : "";
      s.addEventListener("change", () => this.change("Werkstoff", (mm) => {
        const x = MATERIALS.find((y) => y.name === s.value);
        mm.material = x ? { name: x.name, density: x.density } : s.value === "__own" ? { name: mm.material.name || "Eigener Werkstoff", density: mm.material.density } : { name: "", density: null };
      }));
      const d = h("input", { id: "w3-density", value: m.material.density ? String(m.material.density).replace(".", ",") : "", inputmode: "decimal", placeholder: "nicht angegeben" });
      d.addEventListener("change", () => this.change("Dichte", (mm) => { const v = Number(d.value.replace(",", ".")); mm.material.density = v > 0 ? v : null; }));
      const src = MATERIALS.find((x) => x.name === m.material.name)?.source;
      out.push(field("Werkstoff", s), field("Dichte (g/cm³)", d), h("p", { class: "help", text: src ? `Richtwert (${src}); bitte mit dem Datenblatt abgleichen und bei Bedarf ändern.` : "Dichte eintragen, um das Gewicht zu berechnen." }));
    }
    if (this.pickedFace) {
      const f = this.pickedFace;
      out.push(h("h2", { text: "Angetippte Fläche" }), h("dl", { class: "w3-dl", id: "w3-face" },
        h("dt", { text: "Punkt" }), h("dd", { text: f.point.map((x) => fmt(x)).join(" / ") + " mm" }),
        h("dt", { text: "Normale" }), h("dd", { text: f.normal.map((x) => fmt(x, 3)).join(" / ") })));
      const hb = h("button", { type: "button", id: "w3-hole-here", text: "Bohrung in diese Fläche" });
      hb.addEventListener("click", () => this.addFeature("hole"));
      out.push(h("div", { class: "edge-actions" }, hb));
    }
    return out;
  }

  private measureFields(): Node[] {
    const out: Node[] = [h("h2", { text: "Abstand messen" }), h("p", { class: "help", text: "Zwei Punkte auf dem Körper antippen. Gemessen wird die gerade Strecke zwischen den angetippten Punkten auf der Darstellung (Genauigkeit der Darstellung ca. 0,05 mm)." })];
    const pts = this.measure.pts;
    pts.forEach((q, i) => out.push(h("p", { text: `Punkt ${i + 1}: ${q.map((x) => fmt(x)).join(" / ")} mm` })));
    if (pts.length === 2) {
      const [a, b] = pts;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      out.push(h("p", { class: "w3-result", id: "w3-distance", text: `Abstand: ${fmt(d, 3)} mm (Δx ${fmt(b[0] - a[0])}, Δy ${fmt(b[1] - a[1])}, Δz ${fmt(b[2] - a[2])})` }));
    }
    return out;
  }

  /* ---------------- Export ---------------- */

  async exportSTEP(): Promise<{ name: string; text: string; check: { valid: boolean; volumeDiff: number; schema: string; cylinders: number; planes: number } } | null> {
    const wm = this.env.getWatermark();
    if (!wm) { this.env.toast("Export gesperrt: Das Betreiber-Wasserzeichen ist nicht geladen.", "error"); return null; }
    if (!this.last?.mesh) { this.env.toast("Kein gültiger Körper zum Exportieren."); return null; }
    const r = await this.client.request<{ text: string; check: { valid: boolean; volumeDiff: number; schema: string; cylinders: number; planes: number } }>({ type: "step" });
    const mark = exportMark(wm);
    const text = r.text.replace(/FILE_DESCRIPTION\(\('[^']*'\)/, `FILE_DESCRIPTION(('bkbCAD X Volumenkoerper','${mark}')`);
    if (!text.includes(mark)) throw new Error("Das Wasserzeichen-Kennzeichen fehlt in der STEP-Datei – Export abgebrochen.");
    return { name: fileBase(this.env.editor.project) + ".step", text, check: r.check };
  }

  async exportSTL(o: { tolerance: number; angular: number; binary: boolean; scale: number }): Promise<{ name: string; data: Uint8Array; check: MeshCheck; preview: { vertices: Float32Array; triangles: Uint32Array } } | null> {
    const wm = this.env.getWatermark();
    if (!wm) { this.env.toast("Export gesperrt: Das Betreiber-Wasserzeichen ist nicht geladen.", "error"); return null; }
    if (!this.last?.mesh) { this.env.toast("Kein gültiger Körper zum Exportieren."); return null; }
    const mark = exportMark(wm);
    const r = await this.client.request<{ data: Uint8Array; check: MeshCheck; preview: { vertices: Float32Array; triangles: Uint32Array } }>({ type: "stl", ...o, name: mark.replace(/\s+/g, "_").slice(0, 70) });
    // Kennzeichen prüfen: binär im Kopf (80 Byte), ASCII als Name des Körpers
    const head = new TextDecoder().decode(r.data.slice(0, o.binary ? 80 : 200));
    const data = o.binary ? withStlHeader(r.data, `bkbCAD X ${mark}`.slice(0, 80)) : r.data;
    const check = new TextDecoder().decode(data.slice(0, o.binary ? 80 : 200));
    if (!check.includes(o.binary ? "Betreiber" : mark.replace(/\s+/g, "_").slice(0, 70))) throw new Error("Das Wasserzeichen-Kennzeichen fehlt in der STL-Datei – Export abgebrochen.");
    void head;
    return { name: fileBase(this.env.editor.project) + ".stl", data, check: r.check, preview: r.preview };
  }

  /** Export-Dialog. */
  openExport(): void {
    const dlg = document.getElementById("w3-export") as HTMLDialogElement;
    const body = dlg.querySelector<HTMLElement>(".w3-export-body")!;
    const msg = h("div", { class: "w3-export-msg", id: "w3-export-msg", role: "status" });
    const threadNote = this.model?.features.some((f) => f.type === "hole" && f.thread) || this.env.editor.project.shapes.some((s) => s.kind === "hole" && s.thread) ? "Gewinde: alle vereinfacht (Kernloch). Ausmodellierte Gewinde: keine." : "Gewinde: keine im Modell.";
    // STEP
    const stepBtn = h("button", { type: "button", class: "btn-create", id: "w3-step", text: "STEP exportieren (.step)" });
    stepBtn.addEventListener("click", async () => {
      msg.textContent = "STEP wird erzeugt und geprüft …";
      try {
        const r = await this.exportSTEP();
        if (!r) { msg.textContent = ""; return; }
        this.env.download(r.name, new Blob([r.text], { type: "application/step" }));
        msg.textContent = `STEP gespeichert: ${r.name}. Schema ${r.check.schema}, exakte Geometrie (${r.check.planes} Ebenen, ${r.check.cylinders} Zylinderflächen). Wieder eingelesen: ${r.check.valid ? "gültig" : "UNGÜLTIG"}, Volumenabweichung ${fmt(r.check.volumeDiff * 100, 4)} %. Einheit mm. Wasserzeichen-Kennzeichen im Dateikopf geprüft.`;
      } catch (e) { msg.textContent = `STEP-Export fehlgeschlagen: ${e instanceof Error ? e.message : e}`; }
    });
    // STL
    const q = h("select", { id: "w3-stl-quality" });
    for (const [k, v] of Object.entries(STL_QUALITY)) q.append(new Option(v.label, k));
    q.append(new Option("Individuell", "custom"));
    q.value = "mittel";
    const tol = h("input", { id: "w3-stl-tol", value: "0,02", inputmode: "decimal" });
    const ang = h("input", { id: "w3-stl-ang", value: "14", inputmode: "decimal" });
    q.addEventListener("change", () => {
      const c = STL_QUALITY[q.value as keyof typeof STL_QUALITY];
      if (c) { tol.value = String(c.tolerance).replace(".", ","); ang.value = String(Math.round((c.angular * 180) / Math.PI)); }
    });
    tol.addEventListener("input", () => (q.value = "custom"));
    ang.addEventListener("input", () => (q.value = "custom"));
    const fmtSel = h("select", { id: "w3-stl-format" });
    fmtSel.append(new Option("Binär (kleiner, Standard)", "bin"), new Option("ASCII (Text)", "ascii"));
    const scale = h("select", { id: "w3-stl-scale" });
    scale.append(new Option("Millimeter (Faktor 1) – Standard für 3D-Druck", "1"), new Option("Zentimeter (Faktor 0,1)", "0.1"), new Option("Meter (Faktor 0,001)", "0.001"), new Option("Zoll (Faktor 1/25,4)", String(1 / 25.4)));
    const stlBtn = h("button", { type: "button", class: "btn-create", id: "w3-stl", text: "STL prüfen und exportieren (.stl)" });
    const prev = h("div", { class: "w3-stl-preview", id: "w3-stl-preview" });
    stlBtn.addEventListener("click", async () => {
      const t = Number(tol.value.replace(",", ".")), a = Number(ang.value.replace(",", "."));
      if (!(t > 0 && t <= 5) || !(a > 0 && a <= 90)) { msg.textContent = "Abweichung (0–5 mm) und Winkeltoleranz (0–90°) prüfen."; return; }
      msg.textContent = "Netz wird erzeugt und geprüft …";
      try {
        const r = await this.exportSTL({ tolerance: t, angular: (a * Math.PI) / 180, binary: fmtSel.value === "bin", scale: Number(scale.value) });
        if (!r) { msg.textContent = ""; return; }
        const c = r.check;
        const lines = [
          `Geschlossen: ${c.closed ? "ja" : `NEIN (${c.boundaryEdges} offene Kanten)`}`,
          `Normalen nach außen: ${c.normalsOutward ? "ja" : "NEIN"}`,
          `Selbstüberschneidungen: ${c.selfIntersectionChecked ? (c.selfIntersections ? `${c.selfIntersections} – NICHT geeignet` : "keine") : "nicht vollständig geprüft (Netz zu groß)"}`,
          `Entartete Dreiecke: ${c.degenerate}`,
          `${c.triangles.toLocaleString("de-DE")} Dreiecke, Netzvolumen ${fmt(c.volume / 1000, 3)} cm³`,
          `Ausgabe in ${scale.selectedOptions[0].text.split(" (")[0]} – STL speichert keine Einheit!`,
        ];
        prev.replaceChildren(...lines.map((l) => h("p", { text: l })));
        if (!c.ok) { msg.textContent = "Netzprüfung nicht bestanden – keine Datei gespeichert."; return; }
        this.env.download(r.name, new Blob([r.data as BlobPart], { type: "model/stl" }));
        msg.textContent = `STL gespeichert: ${r.name}. Netz geeignet für die Weiterverarbeitung. Wasserzeichen-Kennzeichen im Dateikopf geprüft.`;
        this.viewer?.setModel({ vertices: r.preview.vertices, normals: new Float32Array(r.preview.vertices.length), triangles: r.preview.triangles, faceGroups: [] }, null, false);
        this.setDisplay("wire");
        msg.textContent += " Die 3D-Fläche zeigt jetzt das exportierte Dreiecksnetz (Darstellung wechseln zum Zurückstellen).";
      } catch (e) { msg.textContent = `STL-Export fehlgeschlagen: ${e instanceof Error ? e.message : e}`; }
    });
    const proj = h("button", { type: "button", id: "w3-bkbcadx", text: "Projekt speichern (.bkbcadx)" });
    proj.addEventListener("click", () => { this.env.saveBkbcadx(); msg.textContent = "Projekt mit 2D, Konstruktionsbaum, Parametern, Werkstoff und Verlauf gespeichert."; });
    body.replaceChildren(
      h("p", { class: "help", text: `STEP und STL dienen der Weitergabe – zum Weiterbearbeiten das Projekt als .bkbcadx speichern. ${threadNote}` }),
      h("h3", { text: "STEP – CAD-Austausch und Fertigung" }),
      h("p", { class: "help", text: "Exakte Volumengeometrie aus dem CAD-Kern (Ebenen, Zylinder, Kegel bleiben analytisch), Einheit Millimeter, Schema AP242. Die Datei wird nach dem Erzeugen wieder eingelesen und geprüft." }),
      h("div", { class: "edge-actions" }, stepBtn),
      h("h3", { text: "STL – 3D-Druck" }),
      field("Auflösung", q), field("Max. Abweichung (mm)", tol), field("Winkeltoleranz (°)", ang), field("Format", fmtSel), field("Skalierung / Einheit", scale),
      h("div", { class: "edge-actions" }, stlBtn), prev,
      h("h3", { text: "Projekt" }), h("div", { class: "edge-actions" }, proj), msg);
    dlg.showModal();
  }
}

function field(label: string, input: HTMLElement): HTMLElement {
  if (!input.id) input.id = `w3f-${Math.random().toString(36).slice(2, 8)}`;
  return h("div", { class: "field" }, h("label", { for: input.id, text: label }), input);
}

function fileBase(p: Project): string {
  return (p.meta.title || "bauteil").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "bauteil";
}

/** Binäres STL: Kopf (80 Byte) mit dem Kennzeichen überschreiben. */
function withStlHeader(data: Uint8Array, text: string): Uint8Array {
  const out = new Uint8Array(data);
  for (let i = 0; i < 80; i++) out[i] = i < text.length ? text.charCodeAt(i) & 0x7f : 0x20;
  return out;
}

export { VIEW_LABEL };
