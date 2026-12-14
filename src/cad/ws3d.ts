/**
 * bkbCAD X – 3D-Arbeitsbereich: Konstruktionsbaum (links), 3D-Fläche mit Ansichtswürfel (Mitte),
 * Eigenschaften (rechts), Assistent „3D-Modell erstellen“, Messen, Export (STEP/STL) und .bkbcadx.
 *
 * Alle Änderungen laufen über den Editor (Rückgängig/Wiederholen, automatische Sicherung).
 * Der Grundkörper hängt live an der 2D-Konstruktion.
 */
import type { Editor } from "../editor";
import type { Project } from "../model";
import { baseFromProject, baseOf, baseSummary, sourceOutdated, takeSource, thicknessOf, type BaseResult } from "./base";
import { CadClient } from "./client";
import {
  EDGE_SET_LABEL, FEATURE_LABEL, HOLE_FACE_LABEL, MATERIALS, SKETCH_FACE_LABEL, dependencies, emptyModel3D, evalExpr, faceFrame, makeEdgeRef, faceFromNormal, makeFeature, makeSketchShape,
  type Box3, type EdgeSet, type Feature3D, type HoleFace, type Model3D, type SketchFace, type SketchFeature, type SketchShape,
} from "./model3d";
import type { FeatureStatus } from "./build";
import type { MeshCheck } from "./mesh";
import { STL_QUALITY } from "./mesh";
import { VIEW_LABEL, Viewer3D, type DisplayMode, type EdgeData, type MeshData, type ViewName } from "./viewer";
import type { Watermark } from "../watermark";
import { views3dStore, viewsKey, wants3DViews, type Views3D } from "./views3d";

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
interface BuildReply { baseBox: Box3 | null; status: FeatureStatus[]; paramValues: Record<string, number>; paramErrors: Record<string, string>; mesh: MeshData | null; edges: EdgeData | null; props: Props | null; ms: number }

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
  /** kleines Eingabefeld direkt an der angetippten Kante */
  private edgePop = Object.assign(h("div", { class: "w3-edgepop", id: "w3-edgepop" }), { hidden: true });
  private edgePopType: "fillet" | "chamfer" = "fillet";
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
  private pickedEdges: { group: number; point: [number, number, number] }[] = [];
  private pickedFace: { id: number; point: [number, number, number]; normal: [number, number, number] } | null = null;
  /** Zeichenwerkzeug in der Flächenskizze */
  private sketchTool: "rect" | "circle" | null = null;
  /** zuletzt angetippter Punkt in Flächenkoordinaten (Hilfe beim Zeichnen) */
  private sketchHint: { face: SketchFace; u: number; v: number } | null = null;
  isOpen = false;

  constructor(host: HTMLElement, private env: Ws3DEnv) {
    this.root = host;
    const left = h("aside", { class: "w3-left", "aria-label": "Konstruktionsbaum" },
      h("div", { class: "mb-head" }, h("span", { text: "Konstruktionsbaum" })), this.tree,
      h("div", { class: "mb-head" }, h("span", { text: "Parameter und Formeln" })), this.params);
    const right = h("aside", { class: "w3-right", "aria-label": "Eigenschaften 3D" }, this.props);
    this.viewHost.append(this.busy, this.info, this.edgePop);
    this.root.append(left, this.viewHost, right);
    if (wants3DViews(env.editor.project)) this.schedule(0);
    env.editor.subscribe(() => {
      // Zeichnung mit Ansichten aus 3D gewählt: auch im 2D-Bereich im Hintergrund rechnen
      if (!this.isOpen) { if (wants3DViews(env.editor.project)) this.schedule(200); else views3dStore.set(null); return; }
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
      this.viewer.onPickEdge = (g, p, add) => this.onPickEdge(g, [p.x, p.y, p.z], add);
      this.viewer.onViewChange = () => this.placeEdgePop();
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
    const key = viewsKey(p);
    this.lastBase = this.preview ? baseFromProject(p) : baseOf(p);
    if (!m) { this.viewer?.setModel(null, null, false); this.render(); return; }
    this.building = true;
    this.busy.hidden = false;
    this.busy.textContent = this.last ? "Wird neu berechnet …" : "CAD-Kern wird geladen …";
    try {
      const builtin: Record<string, number> = {};
      const th = this.preview ? p.meta.thickness : thicknessOf(p);
      if (th) builtin.dicke = th;
      const r = await this.client.request<BuildReply>({ type: "build", model: JSON.parse(JSON.stringify(m)), spec: this.lastBase.spec, builtin, warnings: this.lastBase.warnings, missing: this.lastBase.missing, quality: { tolerance: 0.05, angular: 0.3 } });
      this.last = r;
      if (r.mesh) this.viewer?.setModel(r.mesh, r.edges, this.fitNext);
      else this.viewer?.setModel(null, null, false);
      // neue Geometrie: angetippte Kanten gelten nicht mehr
      this.pickedEdges = [];
      if (this.selected === "edges") this.selected = null;
      if (r.mesh) this.fitNext = false;
      this.root.dataset.state = r.mesh ? "ok" : "empty";
      // Ansichten mit verdeckten Kanten für 2D-Ansicht und Zeichnung (nur wenn 3D-Schritte die Form ändern)
      if (!this.preview && r.mesh && wants3DViews(p) && !this.again) {
        const v = await this.client.request<Omit<Views3D, "key">>({ type: "views" });
        if (!this.again) views3dStore.set({ key, ...v });
      } else if (!wants3DViews(this.env.editor.project)) views3dStore.set(null);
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
    this.env.editor.commit("3D-Modell erstellen", (p) => { p.model3d = { source: takeSource(p), ...m }; });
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
    if (f.type === "sketch") {
      const pl = this.pickedPlane();
      if (pl) { f.face = pl.face; f.level = pl.level; this.sketchHint = { face: pl.face, u: pl.u, v: pl.v }; }
      f.name = `Skizze ${n} (${SKETCH_FACE_LABEL[f.face]})`;
      this.sketchTool = "rect";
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

  private onPickEdge(group: number, point: [number, number, number], add: boolean): void {
    if (this.selected === "wizard") return;
    const i = this.pickedEdges.findIndex((e) => e.group === group);
    if (add) { if (i >= 0) this.pickedEdges.splice(i, 1); else this.pickedEdges.push({ group, point }); }
    else this.pickedEdges = [{ group, point }];
    this.pickedFace = null;
    this.viewer?.selectFace(null);
    this.viewer?.setSelectedEdges(this.pickedEdges.map((e) => e.group));
    this.selected = this.pickedEdges.length ? "edges" : null;
    this.render();
  }

  clearEdges(): void {
    this.pickedEdges = [];
    this.viewer?.setSelectedEdges([]);
    if (this.selected === "edges") this.selected = null;
    this.render();
  }

  /** Verrundung/Fase auf die angetippten Kanten (gespeichert als Bezug zum Grundkörper). */
  async edgeFeature(type: "fillet" | "chamfer", value: string): Promise<void> {
    const m = this.env.editor.project.model3d, box = this.last?.baseBox;
    if (!m || !box || !this.pickedEdges.length) return;
    try { if (!(evalExpr(value, this.last?.paramValues ?? {}) > 0)) throw new Error(); }
    catch { this.env.toast(`${type === "fillet" ? "Radius" : "Fasenbreite"}: bitte einen Wert größer 0 eintragen.`, "error"); return; }
    const r = await this.client.request<{ edges: ({ mid: [number, number, number]; dir: [number, number, number]; kind: string } | null)[] }>({ type: "edges", points: this.pickedEdges.map((e) => e.point) });
    if (r.edges.some((e) => !e)) { this.env.toast("Eine angetippte Kante wurde nicht gefunden. Bitte erneut antippen.", "error"); return; }
    const refs = r.edges.map((e) => makeEdgeRef(e!.mid, e!.dir, e!.kind, box));
    const n = m.features.filter((f) => f.type === type).length + 1;
    const f = makeFeature(type, n) as Extract<Feature3D, { type: "fillet" | "chamfer" }>;
    f.edges = "picked";
    f.picked = refs;
    if (f.type === "fillet") f.radius = value; else f.size = value;
    this.selected = f.id;
    this.env.editor.commit(`${FEATURE_LABEL[type]} an ${refs.length} ${refs.length === 1 ? "Kante" : "Kanten"}`, (p) => { p.model3d!.features.push(f); });
  }

  private edgeFields(): Node[] {
    const n = this.pickedEdges.length;
    const out: Node[] = [h("h2", { text: `${n} ${n === 1 ? "Kante" : "Kanten"} gewählt` }),
      h("p", { class: "help", text: "Weitere Kanten mit Strg oder Umschalt + Antippen dazunehmen (oder wieder abwählen). Geht eine Kante tangential in eine Rundung über, läuft Radius bzw. Fase dort weiter – wie in CAD üblich." })];
    const mk = (id: string, label: string, btnText: string, type: "fillet" | "chamfer") => {
      const inp = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
      const b = h("button", { type: "button", class: "btn-create", id: `${id}-go`, text: btnText });
      const go = () => void this.edgeFeature(type, inp.value.trim());
      b.addEventListener("click", go);
      inp.addEventListener("keydown", (e) => e.key === "Enter" && go());
      return h("div", { class: "w3-edgerow" }, field(label, inp), b);
    };
    out.push(mk("w3-edge-r", "Radius (mm)", "Verrunden", "fillet"), mk("w3-edge-c", "Fase 45° (mm)", "Anfasen", "chamfer"));
    const clr = h("button", { type: "button", id: "w3-edge-clear", text: "Auswahl aufheben" });
    clr.addEventListener("click", () => this.clearEdges());
    out.push(h("div", { class: "edge-actions" }, clr));
    return out;
  }

  toggleMeasure(): void {
    this.measure = { on: !this.measure.on, pts: [] };
    if (this.viewer) this.viewer.edgePick = !this.measure.on;
    if (this.measure.on) { this.pickedEdges = []; this.viewer?.setSelectedEdges([]); }
    document.getElementById("btn-3d-measure")?.setAttribute("aria-pressed", String(this.measure.on));
    this.selected = this.measure.on ? "measure" : null;
    this.render();
  }

  /* ---------------- Skizze auf Fläche ---------------- */

  private refPoint(): { x: number; y: number } {
    const sp = this.lastBase?.spec;
    return sp?.kind === "plate" ? sp.ref : { x: 0, y: 0 };
  }

  private frameOf(f: { face: SketchFace; level: string }) {
    const box = this.last?.baseBox;
    if (!box) return null;
    let lv = 0;
    try { lv = f.level.trim() ? evalExpr(f.level, this.last?.paramValues ?? {}) : 0; } catch { /* Fehler zeigt der Baum */ }
    return faceFrame(f.face, lv, box, this.lastBase?.spec.kind ?? "missing", this.refPoint());
  }

  /** Angetippte Fläche als Skizzenebene: nur ebene, achsparallele Flächen. */
  private pickedPlane(): { face: SketchFace; level: string; u: number; v: number } | null {
    const pf = this.pickedFace, r = this.last, box = r?.baseBox;
    if (!pf || !r?.mesh || !box) return null;
    const face = faceFromNormal(pf.normal);
    if (!face) return null;
    // eben? alle Normalen der Fläche gleich
    const g = r.mesh.faceGroups.find((x) => x.faceId === pf.id);
    if (g) {
      const tri = r.mesh.triangles, n = r.mesh.normals;
      for (let k = g.start; k < g.start + g.count; k++) {
        const i = tri[k] * 3;
        if (Math.abs(n[i] - pf.normal[0]) > 1e-3 || Math.abs(n[i + 1] - pf.normal[1]) > 1e-3 || Math.abs(n[i + 2] - pf.normal[2]) > 1e-3) return null;
      }
    }
    const [[x0, y0, z0], [x1, y1, z1]] = box, [px, py, pz] = pf.point;
    const lv = { top: pz - z1, bottom: z0 - pz, front: y0 - py, back: py - y1, left: x0 - px, right: px - x1 }[face];
    const level = String(Math.round(lv * 1000) / 1000).replace(".", ",");
    const fr = faceFrame(face, lv, box, this.lastBase?.spec.kind ?? "missing", this.refPoint());
    const d = [px - fr.origin[0], py - fr.origin[1], pz - fr.origin[2]];
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return { face, level: level === "-0" ? "0" : level, u: dot(d, fr.xDir), v: dot(d, fr.yDir) };
  }

  /** Bereich der Skizzenfläche (Hüllquader des Grundkörpers) in Flächenkoordinaten. */
  private faceExtent(f: SketchFeature): { u0: number; u1: number; v0: number; v1: number } | null {
    const fr = this.frameOf(f), box = this.last?.baseBox;
    if (!fr || !box) return null;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const x of [box[0][0], box[1][0]]) for (const y of [box[0][1], box[1][1]]) for (const z of [box[0][2], box[1][2]]) {
      const d = [x - fr.origin[0], y - fr.origin[1], z - fr.origin[2]];
      const u = d[0] * fr.xDir[0] + d[1] * fr.xDir[1] + d[2] * fr.xDir[2], v = d[0] * fr.yDir[0] + d[1] * fr.yDir[1] + d[2] * fr.yDir[2];
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    return { u0, u1, v0, v1 };
  }

  private sketchFields(f: SketchFeature, ex: (key: string, label: string, val: string, apply: (x: any, v: string) => void, unit?: string) => HTMLElement, sel: <T extends string>(key: string, label: string, val: T, opts: [T, string][], apply: (x: any, v: T) => void) => HTMLElement): Node[] {
    const out: Node[] = [];
    const part = this.lastBase?.spec.kind;
    out.push(h("p", { class: "help", text: f.face === "top" || f.face === "bottom" ? (part === "disc" ? "Lage ab der Mitte der Scheibe." : "Lage ab der linken vorderen Ecke des Teils (wie in der 2D-Skizze).") : part === "shaft" && (f.face === "left" || f.face === "right") ? "Stirnseite: Ursprung auf der Wellenachse." : "x waagrecht von links (aus Sicht vor der Fläche), y = Höhe ab der Unterseite." }));
    out.push(sel("face", "Fläche", f.face, Object.entries(SKETCH_FACE_LABEL) as [SketchFace, string][], (x, v) => {
      x.face = v;
      // automatisch vergebenen Namen mitziehen
      if (/^Skizze \d+ \(.*\)$/.test(x.name)) x.name = x.name.replace(/\(.*\)$/, `(${SKETCH_FACE_LABEL[v as SketchFace]})`);
    }));
    out.push(ex("level", "Abstand zur Fläche des Grundkörpers", f.level, (x, v) => (x.level = v)));
    out.push(sel("operation", "Danach", f.operation, [["add", "Aufsetzen (Material hinzufügen)"], ["cut", "Ausschneiden (Material entfernen)"]], (x, v) => (x.operation = v)));
    if (f.operation === "cut") {
      const th = h("input", { type: "checkbox", id: "w3-through" }) as HTMLInputElement;
      th.checked = f.through;
      th.addEventListener("change", () => this.change(`${f.name}: durchgehend`, (mm) => { (mm.features.find((x) => x.id === f.id) as SketchFeature).through = th.checked; }));
      out.push(h("label", { class: "check" }, th, " durch den ganzen Körper"));
    }
    if (!(f.operation === "cut" && f.through)) out.push(ex("height", f.operation === "add" ? "Höhe" : "Tiefe", f.height, (x, v) => (x.height = v)));
    out.push(h("h2", { text: "Skizze" }), this.sketchCanvas(f));
    // Elemente mit Maßen
    const counts = { rect: 0, circle: 0 };
    f.shapes.forEach((sh) => {
      const k = ++counts[sh.kind];
      const upd = (label: string, fn: (q: SketchShape) => void) => this.change(`${f.name}: ${label}`, (mm) => { const q = (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.find((y) => y.id === sh.id); if (q) fn(q); });
      const box = h("div", { class: "w3-skshape", "data-shape": sh.id });
      const del = h("button", { type: "button", class: "w3-x", title: "Element löschen", "aria-label": "Element löschen", text: "×" });
      del.addEventListener("click", () => this.change(`${f.name}: Element löschen`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = ff.shapes.filter((y) => y.id !== sh.id); }));
      box.append(h("div", { class: "w3-skhead" }, h("strong", { text: sh.kind === "rect" ? `Rechteck ${k}` : `Kreis ${k}` }), del));
      const idx = f.shapes.indexOf(sh);
      const num = (key: keyof SketchShape, label: string) => {
        const inp = h("input", { id: `w3-sk${idx}-${key}`, value: sh[key], inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
        inp.addEventListener("change", () => upd(`${label} = ${inp.value}`, (q) => { (q as unknown as Record<string, string>)[key] = inp.value; }));
        inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
        return field(`${label} (mm)`, inp);
      };
      const grid = h("div", { class: "w3-skgrid" }, num("x", "Mitte x"), num("y", "Mitte y"));
      if (sh.kind === "rect") grid.append(num("w", "Breite"), num("h", "Höhe"), num("r", "Eckenradius"));
      else grid.append(num("d", "Durchmesser"));
      box.append(grid);
      out.push(box);
    });
    const addR = h("button", { type: "button", id: "w3-sk-add-rect", text: "+ Rechteck mit Maßen" });
    const addC = h("button", { type: "button", id: "w3-sk-add-circle", text: "+ Kreis mit Maßen" });
    addR.addEventListener("click", () => this.change(`${f.name}: Rechteck`, (mm) => { (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(makeSketchShape("rect")); }));
    addC.addEventListener("click", () => this.change(`${f.name}: Kreis`, (mm) => { (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(makeSketchShape("circle")); }));
    out.push(h("div", { class: "edge-actions" }, addR, addC));
    return out;
  }

  /** Zeichenfläche der Flächenskizze: Fläche des Grundkörpers, Elemente, Rechteck/Kreis aufziehen. */
  private sketchCanvas(f: SketchFeature): HTMLElement {
    const wrap = h("div", { class: "w3-sketch" });
    const tools = h("div", { class: "w3-sktools", role: "toolbar", "aria-label": "Skizzenwerkzeuge" });
    for (const [t, label] of [["rect", "Rechteck ziehen"], ["circle", "Kreis ziehen"]] as const) {
      const b = h("button", { type: "button", id: `w3-sk-${t}`, "aria-pressed": String(this.sketchTool === t), text: label });
      b.addEventListener("click", () => { this.sketchTool = this.sketchTool === t ? null : t; this.render(); });
      tools.append(b);
    }
    wrap.append(tools);
    const ext = this.faceExtent(f);
    if (!ext) { wrap.append(h("p", { class: "help", text: "Fläche wird berechnet …" })); return wrap; }
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    let { u0, u1, v0, v1 } = ext;
    for (const sh of f.shapes) {
      const x = val(sh.x), y = val(sh.y), rx = sh.kind === "circle" ? val(sh.d) / 2 : val(sh.w) / 2, ry = sh.kind === "circle" ? val(sh.d) / 2 : val(sh.h) / 2;
      if ([x, y, rx, ry].every(Number.isFinite)) { u0 = Math.min(u0, x - rx); u1 = Math.max(u1, x + rx); v0 = Math.min(v0, y - ry); v1 = Math.max(v1, y + ry); }
    }
    const pad = Math.max(u1 - u0, v1 - v0) * 0.08 + 2;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "w3-sksvg");
    svg.id = "w3-sksvg";
    svg.setAttribute("viewBox", `${u0 - pad} ${-(v1 + pad)} ${u1 - u0 + 2 * pad} ${v1 - v0 + 2 * pad}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const el = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
    const sw = Math.max(u1 - u0, v1 - v0) / 300;
    // y nach oben: Koordinaten mit −v zeichnen
    svg.append(el("rect", { x: ext.u0, y: -ext.v1, width: ext.u1 - ext.u0, height: ext.v1 - ext.v0, class: "w3-skface", "stroke-width": sw * 1.5 }));
    svg.append(el("path", { d: `M${-pad / 2} 0H${pad / 2}M0 ${-pad / 2}V${pad / 2}`, class: "w3-skorigin", "stroke-width": sw }));
    const lab = el("text", { x: ext.u0, y: -ext.v1 - pad * 0.25, class: "w3-sklabel", "font-size": pad * 0.45 });
    lab.textContent = `${SKETCH_FACE_LABEL[f.face]} ${fmt(ext.u1 - ext.u0)} × ${fmt(ext.v1 - ext.v0)} mm`;
    svg.append(lab);
    f.shapes.forEach((sh) => {
      const x = val(sh.x), y = val(sh.y);
      if (sh.kind === "circle") { const d = val(sh.d); if ([x, y, d].every(Number.isFinite) && d > 0) svg.append(el("circle", { cx: x, cy: -y, r: d / 2, class: "w3-skshape-svg", "stroke-width": sw * 1.5 })); }
      else { const w = val(sh.w), hh = val(sh.h), r = Number.isFinite(val(sh.r)) ? val(sh.r) : 0; if ([x, y, w, hh].every(Number.isFinite) && w > 0 && hh > 0) svg.append(el("rect", { x: x - w / 2, y: -y - hh / 2, width: w, height: hh, rx: r, class: "w3-skshape-svg", "stroke-width": sw * 1.5 })); }
    });
    if (this.sketchHint && this.sketchHint.face === f.face) svg.append(el("circle", { cx: this.sketchHint.u, cy: -this.sketchHint.v, r: sw * 4, class: "w3-skhint" }));
    const preview = el("path", { class: "w3-skpreview", "stroke-width": sw * 1.5, d: "" });
    svg.append(preview);
    // Aufziehen: Rechteck über zwei Ecken, Kreis über Mitte und Radius (1-mm-Raster)
    const toLocal = (ev: PointerEvent) => {
      const m = svg.getScreenCTM();
      if (!m) return null;
      const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
      return { u: Math.round(pt.x), v: Math.round(-pt.y) };
    };
    let start: { u: number; v: number } | null = null;
    const shapeOf = (a: { u: number; v: number }, b: { u: number; v: number }) => this.sketchTool === "circle"
      ? { kind: "circle" as const, x: a.u, y: a.v, d: 2 * Math.round(Math.hypot(b.u - a.u, b.v - a.v)) }
      : { kind: "rect" as const, x: (a.u + b.u) / 2, y: (a.v + b.v) / 2, w: Math.abs(b.u - a.u), h: Math.abs(b.v - a.v) };
    svg.addEventListener("pointerdown", (ev) => {
      if (!this.sketchTool) return;
      start = toLocal(ev);
      svg.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!start) return;
      const b = toLocal(ev);
      if (!b) return;
      const s2 = shapeOf(start, b);
      preview.setAttribute("d", s2.kind === "circle" ? `M${s2.x - s2.d / 2} ${-s2.y}a${s2.d / 2} ${s2.d / 2} 0 1 0 ${s2.d} 0a${s2.d / 2} ${s2.d / 2} 0 1 0 ${-s2.d} 0` : `M${s2.x - s2.w / 2} ${-s2.y - s2.h / 2}h${s2.w}v${s2.h}h${-s2.w}z`);
    });
    svg.addEventListener("pointerup", (ev) => {
      if (!start) return;
      const b = toLocal(ev);
      const a = start;
      start = null;
      if (!b) return;
      const s2 = shapeOf(a, b);
      const ok = s2.kind === "circle" ? s2.d > 0 : s2.w > 0 && s2.h > 0;
      if (!ok) { preview.setAttribute("d", ""); this.env.toast("Zum Zeichnen auf der Fläche ziehen (gedrückt halten und bewegen)."); return; }
      const str = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
      this.change(`${f.name}: ${s2.kind === "circle" ? "Kreis" : "Rechteck"} gezeichnet`, (mm) => {
        const q = makeSketchShape(s2.kind);
        q.x = str(s2.x); q.y = str(s2.y);
        if (s2.kind === "circle") q.d = str(s2.d); else { q.w = str(s2.w); q.h = str(s2.h); }
        (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(q);
      });
    });
    wrap.append(svg, h("p", { class: "help", text: this.sketchTool ? `${this.sketchTool === "rect" ? "Rechteck: von Ecke zu Ecke ziehen" : "Kreis: von der Mitte nach außen ziehen"} (Raster 1 mm). Maße danach unten genau eintragen.` : "Werkzeug wählen und auf der Fläche ziehen – oder unten ein Element mit Maßen anlegen." }));
    return wrap;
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
    this.renderEdgePop();
  }

  /** Kante angetippt: Radius/Fase gleich an der Kante eingeben. */
  private renderEdgePop(): void {
    const show = this.isOpen && this.selected === "edges" && this.pickedEdges.length > 0;
    if (!show) { this.edgePop.hidden = true; this.edgePop.replaceChildren(); return; }
    const n = this.pickedEdges.length;
    const keep = this.edgePop.querySelector<HTMLInputElement>("#w3-pop-val")?.value ?? "";
    const typeBtn = (t: "fillet" | "chamfer", text: string) => {
      const b = h("button", { type: "button", id: `w3-pop-${t}`, text, "aria-pressed": String(this.edgePopType === t) });
      b.addEventListener("click", () => { this.edgePopType = t; this.renderEdgePop(); (this.edgePop.querySelector("#w3-pop-val") as HTMLInputElement | null)?.focus(); });
      return b;
    };
    const inp = h("input", { id: "w3-pop-val", value: keep, inputmode: "decimal", autocomplete: "off", placeholder: this.edgePopType === "fillet" ? "Radius mm" : "Fase mm", "aria-label": this.edgePopType === "fillet" ? "Radius in mm" : "Fasenbreite in mm" });
    const ok = h("button", { type: "button", class: "btn-create", id: "w3-pop-ok", text: "OK" });
    const go = () => void this.edgeFeature(this.edgePopType, inp.value.trim());
    ok.addEventListener("click", go);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); if (e.key === "Escape") this.clearEdges(); e.stopPropagation(); });
    const x = h("button", { type: "button", class: "w3-pop-close", id: "w3-pop-close", text: "×", title: "Auswahl aufheben (Esc)" });
    x.addEventListener("click", () => this.clearEdges());
    this.edgePop.replaceChildren(
      h("div", { class: "w3-pop-head" }, h("span", { text: `${n} ${n === 1 ? "Kante" : "Kanten"}` }), x),
      h("div", { class: "w3-pop-seg" }, typeBtn("fillet", "Radius"), typeBtn("chamfer", "Fase")),
      h("div", { class: "w3-pop-row" }, inp, h("span", { class: "w3-pop-unit", text: "mm" }), ok),
    );
    this.edgePop.hidden = false;
    this.placeEdgePop();
    if (!this.edgePop.contains(document.activeElement)) requestAnimationFrame(() => inp.focus({ preventScroll: true }));
  }

  private placeEdgePop(): void {
    if (this.edgePop.hidden || !this.viewer || !this.pickedEdges.length) return;
    const s = this.viewer.toScreen(this.pickedEdges[this.pickedEdges.length - 1].point);
    const W = this.viewHost.clientWidth, H = this.viewHost.clientHeight;
    const w = this.edgePop.offsetWidth || 220, hh = this.edgePop.offsetHeight || 110;
    const x = Math.max(8, Math.min(W - w - 8, s.x + 16)), y = Math.max(8, Math.min(H - hh - 8, s.y + 16));
    this.edgePop.style.left = `${x}px`; this.edgePop.style.top = `${y}px`;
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
      case "sketch": return `${f.operation === "add" ? "Aufsetzen" : "Ausschneiden"} ${f.operation === "cut" && f.through ? "durch" : v(f.height)} · ${SKETCH_FACE_LABEL[f.face]} · ${f.shapes.length} El.`;
    }
  }

  private renderParams(): void {
    const m = this.model;
    const box: HTMLElement[] = [];
    const p = this.env.editor.project;
    { const th = this.preview ? p.meta.thickness : thicknessOf(p); if (th) box.push(h("div", { class: "w3-param is-builtin" }, h("code", { text: "dicke" }), h("span", { text: `= ${fmt(th)} mm (aus 2D übernommen)` }))); }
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
    else if (this.selected === "edges" && this.pickedEdges.length) sec.append(...this.edgeFields());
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
    const baseOpts: [EdgeSet, string][] = p.part === "shaft" ? [["all", EDGE_SET_LABEL.all]] : (Object.entries(EDGE_SET_LABEL) as [EdgeSet, string][]).filter(([k]) => k !== "picked");
    const edgeOpts: [EdgeSet, string][] = (f.type === "fillet" || f.type === "chamfer") && f.edges === "picked" ? [["picked", `angetippte Kanten (${f.picked?.length ?? 0})`], ...baseOpts] : baseOpts;
    switch (f.type) {
      case "base":
        {
          const src = p.model3d?.source;
          const when = src?.at ? new Date(src.at).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "";
          out.push(h("p", { class: "help", text: `Grundform aus der 2D-Konstruktion übernommen${when ? ` am ${when}` : ""} (${this.lastBase ? baseSummary(this.lastBase.spec) : ""}). 2D und 3D laufen getrennt: Änderungen in 2D wirken hier erst, wenn du „Aus 2D neu übernehmen“ drückst.` }));
          const outdated = sourceOutdated(p);
          if (outdated) out.push(h("div", { class: "w3-warn", id: "w3-outdated" }, h("p", { text: "Die 2D-Konstruktion wurde seit der Übernahme geändert." })));
          const rs = h("button", { type: "button", id: "w3-resync", text: "Aus 2D neu übernehmen" });
          rs.disabled = !outdated;
          rs.title = outdated ? "Grundform aus der aktuellen 2D-Konstruktion übernehmen (rückgängig machbar)" : "Die 2D-Konstruktion ist unverändert.";
          rs.addEventListener("click", () => { this.fitNext = true; this.change("Grundform aus 2D neu übernommen", (mm, pp) => { mm.source = takeSource(pp); }); });
          out.push(h("div", { class: "edge-actions" }, rs));
        }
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
      case "sketch":
        out.push(...this.sketchFields(f, ex, sel));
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
      const planar = this.pickedPlane();
      const sb = h("button", { type: "button", id: "w3-sketch-here", class: "btn-create", text: "Neue Skizze auf dieser Fläche" });
      sb.addEventListener("click", () => this.addFeature("sketch"));
      if (!planar) { sb.setAttribute("disabled", ""); sb.title = "Skizzen gehen auf ebenen, achsparallelen Flächen (oben, unten, vorn, hinten, links, rechts)."; }
      out.push(h("div", { class: "edge-actions" }, sb, hb));
      if (!planar) out.push(h("p", { class: "help", text: sb.title }));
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
