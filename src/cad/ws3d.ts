/**
 * bkbCAD X – 3D-Arbeitsbereich: Konstruktionsbaum (links), 3D-Fläche mit Ansichtswürfel (Mitte),
 * Eigenschaften (rechts), Assistent „3D-Modell erstellen“, Messen, Export (STEP/STL) und .bkbcadx.
 *
 * Alle Änderungen laufen über den Editor (Rückgängig/Wiederholen, automatische Sicherung).
 * Der Grundkörper hängt live an der 2D-Konstruktion.
 */
import { mouseHint } from "./mouseNav";
import type { Editor } from "../editor";
import { newId, type Project } from "../model";
import { baseFromProject, baseOf, baseSummary, kindOf, thicknessOf, type BaseResult } from "./base";
import { CadClient } from "./client";
import { tiltedDrillDir } from "./tilt";
import {
  formatPlane, parsePlane, sketchFrame, sketchPlaneLabel, EDGE_SET_LABEL, FEATURE_LABEL, HOLE_FACE_LABEL, MATERIALS, SKETCH_FACE_LABEL, bodyName, canMoveTo, dependencies, dependents, emptySolidModel, evalParameters, renameParam, evalExpr, faceFrame, makeEdgeRef, faceFromNormal, makeFeature, makeSketchShape,
  type Box3, type EdgeSet, type FaceFrame, type PlaneFeature, type Feature3D, type HoleFace, type Model3D, type SketchFace, type SketchFeature, type SketchShape,
} from "./model3d";
import type { FeatureStatus, ThreadCosmetic } from "./build";
import type { MeshCheck } from "./mesh";
import { bodyFeatureText } from "./featureText";
import { STL_QUALITY } from "./mesh";
import { loadTextFont, textFont, textPathData } from "./textFont";
import { ISO_COARSE, axisEndNames, formatAxis, parseAxis, suggestThread, threadProfile, threadSize } from "./threads";
import { polygonSizes, radiusFromFlats, regularPolygon } from "../polygon";
import { activeRegions, faceOutline, regionAt, regionPolygons, shapeRing } from "./regions";
import { applyDim, cornerOutline, defaultRef, fmtMm, geoOf, hitShape, liveDims, moveShape, refChoices, refDim, refDistance, segmentDims, shapeDims, type DimField, type DimItem, type Geo, type RefLine, type UV } from "./sketchDims";
import { openDimInput, renderDimItems } from "../dimsSvg";
import { DEFAULT_PART_COLOR, VIEW_LABEL, Viewer3D, type DisplayMode, type EdgeData, type MeshData, type ViewName } from "./viewer";
import { guidePanel } from "../guide";
import { areaClips } from "../videos/videos";
import { CMD_HELP_3D, STEPS_3D } from "./help3d";
import { loadBrand } from "../branding";
import { FemReiter } from "./fem/reiter";
import type { GeoAntwort } from "./fem/geo";
import { STEPS_FEM } from "./fem/hilfe";
import { BodyWindow, BODY_TYPES, opensWindow, type BodyFeatureType, type SketchTool } from "./bodyWin";
import { conBadges, conBar, type ConState } from "./conUi";
import { affectedDialog, treeMenu } from "./treeUi";
import { solve, valid, violated, hitRef } from "./constraints";
import { curvePoints } from "./sketchDims";
import { views3dStore, specKey, viewsKey, wants3DViews, type Views3D } from "./views3d";
import type { MeasureResult } from "./measure3d";

export interface Ws3DEnv {
  editor: Editor;
  toast: (t: string, kind?: "info" | "error") => void;
  download: (name: string, blob: Blob) => void;
  saveBkbcadx: () => void;
  /** zurück zur 2D-Skizze bzw. Zeichnung öffnen */
  show2D: () => void;
  showSheet: () => void;
}

interface Props { volume: number; area: number; center: [number, number, number]; bbox: [[number, number, number], [number, number, number]]; valid: boolean; faces: number; edgesCount: number }
interface BodyReply extends Props { id: string; faceIds: number[] }
interface BuildReply { bodies?: BodyReply[]; cosmetics?: ThreadCosmetic[]; featureFaces?: Record<string, number[]>; planes?: Record<string, FaceFrame>; baseBox: Box3 | null; status: FeatureStatus[]; paramValues: Record<string, number>; paramErrors: Record<string, string>; mesh: MeshData | null; edges: EdgeData | null; props: Props | null; ms: number }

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

/** Firmenname des Anwenders als Kennzeichen im 3D-Dateikopf (nur ASCII), leer wenn keiner hinterlegt. */
export function exportMark(): string {
  return loadBrand().name.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/'/g, "").trim();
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
  /** Fläche angetippt: passende Befehle direkt an der Maus */
  private planeKey = "";
  private pendingPlaneLook: string | null = null;
  private facePop = Object.assign(h("div", { class: "w3-edgepop w3-facepop", id: "w3-facepop" }), { hidden: true });
  private busy = h("div", { class: "w3-busy", id: "w3-busy", text: "CAD-Kern wird geladen …" });
  private info = h("div", { class: "w3-info", id: "w3-info" });
  private selected: string | null = null;
  private last: BuildReply | null = null;
  private lastBase: BaseResult | null = null;
  private building = false;
  private again = false;
  private timer = 0;
  private preview: Model3D | null = null;
  /** Assistent: Grundskizze mit „Fertig“ verlassen (Ansicht wieder drehbar, Vorschau sichtbar) */
  private wizardSketchDone = false;
  private fitNext = true;
  /** Messen: bis zu zwei angetippte Elemente (Kante/Fläche) und das Ergebnis aus dem CAD-Kern */
  private measure: { on: boolean; ents: { kind: "edge" | "face"; id: number; group?: number }[]; result: MeasureResult | null } = { on: false, ents: [], result: null };
  private pickedEdges: { group: number; point: [number, number, number] }[] = [];
  private pickedFace: { id: number; point: [number, number, number]; normal: [number, number, number] } | null = null;
  /** Angetippte Zylinderfläche (für „Gewinde“): Achse, Radius, innen/außen */
  private pickedCyl: { faceId: number; p: [number, number, number]; dir: [number, number, number]; r: number; internal: boolean } | null = null;
  /** Zeichenwerkzeug in der Flächenskizze */
  private sketchTool: "rect" | "circle" | "poly" | "line" | "curve" | "ngon" | "text" | "edges" | "region" | "cons" | null = null;
  /** Werkzeug „Bedingungen“: Auswahl, gerade eingetipptes Maß und Vorschau */
  private con: ConState = { sel: [], type: null, value: "", edit: null, trial: null, msg: "" };
  /** Fenster für Drehkörper, Bahnkörper, Übergang, Rippe, Formschräge, Spiegeln, Körper verrechnen */
  readonly bodyWin: BodyWindow;
  /** Reiter „FEM-Analyse“ */
  readonly fem: FemReiter;
  private femBaum = h("div", { class: "w3-tree fem-nur fem-baum", id: "fem-baum", role: "tree", "aria-label": "FEM-Analyse" });
  /** zurück ins 3D-CAD */
  stopFem(): void { if (!this.fem.aktiv) return; this.fem.stop(); this.cmdHelp = null; this.render(); }
  /** Strg/⌘ beim letzten Klick in der Skizze gedrückt (Bereiche dazuwählen) */
  private skCtrl = false;
  /** Text-Werkzeug: Text und Schrifthöhe (mm) für den nächsten Klick. */
  private textStr = "";
  private textH = "";
  /** Vieleck: Eckenzahl und eingetippte Schlüsselweite (Text, mm). */
  private ngonN = 6;
  private ngonSw = "";
  /** „Linien wählen“: gewählte Kanten eines Skizzenelements (für Radius/Fase an deren Ecke) */
  private skEdges: { fid: string; sid: string; edges: number[] } | null = null;
  private skEdgeOp: "radius" | "chamfer" | null = null;
  /** „Kanten hervorheben“: Kanten des Bauteils in der Skizzenebene als Bezugslinien (für Maße) */
  private skShowEdges = false;
  private skRefCache: { key: string; lines: RefLine[] } | null = null;
  /** zuletzt angetippter Punkt in Flächenkoordinaten (Hilfe beim Zeichnen) */
  private sketchHint: { face: SketchFace; plane?: string; u: number; v: number } | null = null;
  /** Skizze direkt auf dem Bauteil (Ebene über der 3D-Ansicht) */
  private skLayer = Object.assign(h("div", { class: "w3-sklayer", id: "w3-sklayer" }), { hidden: true });
  /** Bohrung/Tasche auf einer Fläche: Lage, Maße zu den Kanten, Ziehen */
  private plLayer = Object.assign(h("div", { class: "w3-sklayer", id: "w3-pllayer" }), { hidden: true });
  /** Muster-Assistent: Fenster an der Maus und Vorschau (goldene Umrisse) auf dem Teil */
  private patLayer = Object.assign(h("div", { class: "w3-sklayer", id: "w3-patlayer" }), { hidden: true });
  /** Extrudieren: kurze Schrägansicht mit goldener Vorschau, solange die Höhe eingetippt wird */
  private exLayer = Object.assign(h("div", { class: "w3-sklayer", id: "w3-exlayer" }), { hidden: true });
  /** Fenster „Wie hoch?“: fragt nach dem Zeichnen die Höhe ab (mit Schrägansicht und goldener Vorschau) */
  private hpWin = Object.assign(h("div", { class: "w3-patwiz w3-hpop", id: "w3-hpop", role: "dialog", "aria-label": "Höhe eingeben" }), { hidden: true });
  hp: { fid: string; isNew: boolean } | null = null;
  /** Neues Teil: Fenster mit Esc geschlossen – erst mit „Fertig“ wieder */
  private hpDismissed = false;
  private hpOutside: ((e: PointerEvent) => void) | null = null;
  exPeek: { fid: string; cam: ReturnType<Viewer3D["getCam"]>; height: string; input: HTMLInputElement; over?: { operation?: "add" | "cut"; through?: boolean; direction?: "up" | "down" | "symmetric" } } | null = null;
  private patWin = Object.assign(h("div", { class: "w3-patwiz", id: "w3-patwiz", role: "dialog", "aria-label": "Muster anlegen" }), { hidden: true });
  private patWiz: { step: 1 | 2 | 3; source: string | null; kind: "rect" | "circular"; countX: string; dx: string; countY: string; dy: string; count: string; cx: string; cy: string; angle: string; pos: { x: number; y: number } } | null = null;
  private lastPtr = { x: 0, y: 0 };
  /** Bohrung im Winkel: Fenster im linken Drittel (verschiebbar, etwas größer ziehbar) */
  private tiltWin = Object.assign(h("div", { class: "w3-patwiz w3-tiltwin", id: "w3-tilt", role: "dialog", "aria-label": "Bohrung im Winkel" }), { hidden: true });
  private tiltPos: { x: number; y: number } | null = null;
  private tiltPick: "edge" | "face" | null = null;
  private tiltDraft: { fid: string; on: boolean; ref: "edge" | "face" | null; dir: [number, number, number] | null; label: string; angle: string; flip: boolean; msg: string } | null = null;
  private tiltClosed = new Set<string>();
  private tiltKey = "";
  private plMatrix: DOMMatrix | null = null;
  private plDrag: { fid: string; id: number; start: { u: number; v: number }; du: number; dv: number } | null = null;
  private skActiveId: string | null = null;
  private skMatrix: DOMMatrix | null = null;
  /** Lage der kleinen Werkzeugleiste an der Maus (Pixel in der Ansicht) */
  private miniPos: { x: number; y: number } | null = null;
  isOpen = false;
  /** ganzes Bauteil markiert (Rahmen oder „Markieren“) */
  private partSel = false;
  /** Erklärung gezielt geöffnet (z. B. „Verrundung“ oben angetippt) */
  private helpFocus: { step: string; type?: "fillet" | "chamfer" } | null = null;
  /** zuletzt oben angeklickter Befehl: rechts sein Hinweisbild (bis zum nächsten Befehl oder ×) */
  private cmdHelp: string | null = null;
  /** Hinweisbild zu einem Knopf oben im Menüband zeigen */
  showCommandHelp(cmd: string): void {
    if (!CMD_HELP_3D[cmd]) return;
    this.cmdHelp = cmd;
    this.render();
    requestAnimationFrame(() => this.props.querySelector("#w3-cmdhelp")?.scrollIntoView({ block: "nearest" }));
  }
  private guideOpen = true;
  /** im Assistenten (Grundskizze) startet die Erklärung eingeklappt, damit das Skizzenfeld darunter sichtbar bleibt */
  private guideOpenWizard = false;
  private get guideShown(): boolean { return this.selected === "wizard" && !this.helpFocus ? this.guideOpenWizard : this.guideOpen; }
  /** Farbe/Durchsichtigkeit unter dem Knopf „Farbe“ */
  private colorPop = Object.assign(h("div", { class: "w3-colorpop", id: "w3-colorpop", role: "dialog", "aria-label": "Farbe" }), { hidden: true });

  constructor(host: HTMLElement, private env: Ws3DEnv) {
    this.root = host;
    this.bodyWin = new BodyWindow({
      view: this.viewHost,
      model: () => this.model,
      wizard: () => !!this.preview,
      values: () => this.last?.paramValues ?? {},
      volume: () => this.last?.props?.volume ?? null,
      frame: (f) => this.frameOf(f),
      baseBox: () => this.last?.baseBox ?? null,
      bodies: () => (this.last?.bodies ?? []).map((b) => b.id),
      bodyOfFace: (id) => this.bodyOfFace(id),
      statusOf: (id) => this.statusOf(id),
      pickedPlane: () => this.pickedPlane(),
      trial: (mutate, fid, done) => this.trialPreview(mutate, fid, 220, done),
      clearTrial: () => this.clearTrial(),
      commit: (label, fn) => this.change(label, fn),
      commitWizard: () => this.commitWizard(),
      select: (id) => { this.selected = id ?? (this.preview ? "wizard" : null); },
      drawSketch: (f, before, tool) => this.drawTemplate(f, before, tool),
      markFaces: (ids) => this.viewer?.markFaces(ids),
      faceAt: (p, n) => this.viewer?.faceAt(p, n)?.faceId ?? null,
      toScreen: (p) => this.viewer!.toScreen(p),
      toast: (t) => this.env.toast(t),
      render: () => this.render(),
    });
    this.fem = new FemReiter({
      view: this.viewHost, baum: this.femBaum,
      viewer: () => this.viewer,
      model: () => this.env.editor.project.model3d ?? null,
      formKey: () => this.builtKey,
      fertig: () => !this.preview && !!this.last?.mesh && !this.building && this.timer === 0 && this.builtKey === this.geomKey(),
      facetten: () => this.lastBase?.spec.kind === "import" && this.lastBase.spec.format === "stl",
      werte: () => this.last?.paramValues ?? {},
      geo: async (facetten) => (await this.client.request<{ geo: GeoAntwort }>({ type: "fem", facetten })).geo,
      change: (label, fn) => this.change(label, fn),
      toast: (t, kind) => this.env.toast(t, kind),
      download: (name, blob) => this.env.download(name, blob),
      hilfe: (cmd) => { this.cmdHelp = cmd; this.renderProps(); },
      render: () => this.render(),
      titel: () => this.env.editor.project.meta.title.trim() || "teil",
    });
    const left = h("aside", { class: "w3-left", "aria-label": "Konstruktionsbaum" },
      h("div", { class: "mb-head fem-nur" }, h("span", { text: "FEM-Analyse" })), this.femBaum,
      h("div", { class: "mb-head" }, h("span", { text: "Konstruktionsbaum" })), this.tree,
      h("div", { class: "mb-head" }, h("span", { text: "Parameter und Formeln" })), this.params);
    const right = h("aside", { class: "w3-right", "aria-label": "Eigenschaften 3D" }, this.props);
    this.viewHost.append(this.busy, this.info, this.skLayer, this.plLayer, this.patLayer, this.exLayer, this.patWin, this.hpWin, this.tiltWin, this.edgePop, this.facePop, this.polyAsk, this.bodyWin.layer, this.bodyWin.win);
    document.addEventListener("pointerdown", (e) => { this.lastPtr = { x: e.clientX, y: e.clientY }; }, true);
    this.patWin.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.tiltWin.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.tiltWin.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") { this.tiltPick = null; this.render(); } });
    this.patWin.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") this.closePatternWizard(); });
    this.bindSketchLayer();
    this.root.append(left, this.viewHost, right);
    document.body.append(this.colorPop);
    document.addEventListener("pointerdown", (e) => {
      if (this.colorPop.hidden) return;
      const t = e.target as Element;
      if (!this.colorPop.contains(t) && !t.closest("#btn-3d-color")) this.colorPop.hidden = true;
    });
    if (wants3DViews(env.editor.project)) this.schedule(0);
    env.editor.subscribe(() => {
      // Zeichnung mit Ansichten aus 3D gewählt: auch im 2D-Bereich im Hintergrund rechnen
      if (!this.isOpen) { if (wants3DViews(env.editor.project)) this.schedule(200); else views3dStore.set(null); return; }
      // „3D-Modell erstellen“ rückgängig gemacht → wieder der Assistent
      if (!this.preview && !env.editor.project.model3d) this.startWizard();
      // Projekt mit fertigem 3D-Teil geöffnet, während der Assistent für ein neues Teil lief → das Teil zeigen
      else if (this.preview && this.selected === "wizard" && env.editor.project.model3d) {
        this.preview = null; this.selected = null; this.sketchTool = null; this.wizardSketchDone = false; this.fitNext = true;
        this.viewer?.setExtraBounds(null); this.viewer?.setSketchMode(false); this.viewer?.setView("iso");
      }
      // nur das Aussehen geändert (Farbe, durchsichtig): nichts neu rechnen
      const m = this.model;
      if (m && this.last && !this.building && this.timer === 0 && this.builtKey === this.geomKey()) { this.viewer?.setLook(m.look); this.render(); return; }
      this.schedule();
    });
  }

  private get model(): Model3D | null { return this.preview ?? this.env.editor.project.model3d ?? null; }
  /** zuletzt berechnete Geometrie (ohne Aussehen) */
  private builtKey = "";
  private geomKey(): string { return `${this.preview ? "p" : "m"}|${viewsKey(this.env.editor.project)}|${JSON.stringify(this.model ? { ...this.model, look: undefined, fem: undefined, source: this.model.source ? specKey(this.model.source.spec) : undefined } : null)}`; }

  /** 3D-Bereich öffnen; ohne Modell startet der Assistent. */
  open(): void {
    this.isOpen = true;
    document.body.classList.add("mode-3d");
    this.root.hidden = false;
    if (!this.viewer) {
      this.viewer = new Viewer3D(this.viewHost);
      mouseHint(this.viewHost, "w3-mousehint");
      this.watchFree();
      this.viewer.onPickFace = (id, p, n) => this.onPick(id, p, n);
      this.viewer.onPickEdge = (g, p, add) => this.onPickEdge(g, [p.x, p.y, p.z], add);
      this.viewer.onViewChange = () => { this.placeEdgePop(); this.placeFacePop(); };
      this.viewer.onRender = () => { this.placeSketch(); this.placePlaceLayer(); this.placePatternLayer(); this.placeExtrudePeek(); this.bodyWin.place(); if (this.fem.aktiv) this.fem.nachfuehren(); };
      this.viewer.onBoxSelect = (hit) => { if (this.fem.aktiv || this.selected === "wizard" || this.bodyWin.open) return; this.selectPart(hit); if (!hit) this.env.toast("Im Rahmen lag kein Teil. Den Rahmen über das Teil ziehen."); };
    }
    if (!this.env.editor.project.model3d) this.startWizard();
    this.fitNext = true;
    this.render();
    this.schedule(0);
  }

  close(): void {
    this.stopFem();
    if (this.bodyWin.open && !this.preview) this.bodyWin.close();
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
    const src = this.preview?.source;
    this.lastBase = src ? { spec: src.spec, warnings: src.warnings, missing: src.missing } : this.preview ? baseFromProject(p) : baseOf(p);
    if (!m) { this.viewer?.setModel(null, null, false); this.render(); return; }
    this.building = true;
    this.busy.hidden = false;
    this.busy.textContent = this.last ? "Wird neu berechnet …" : "CAD-Kern wird geladen …";
    try {
      const gk = this.geomKey();
      const builtin: Record<string, number> = {};
      const th = this.preview ? this.preview.source?.thickness ?? null : thicknessOf(p);
      if (th) builtin.dicke = th;
      const r = await this.client.request<BuildReply>({ type: "build", model: JSON.parse(JSON.stringify(m)), spec: this.lastBase.spec, builtin, warnings: this.lastBase.warnings, missing: this.lastBase.missing, quality: { tolerance: 0.05, angular: 0.3 } });
      this.last = r; this.skRefCache = null;
      this.builtKey = gk;
      this.viewer?.setLook(m.look);
      if (r.mesh) { this.viewer?.setModel(r.mesh, r.edges, this.fitNext); this.viewer?.setThreads(r.cosmetics ?? []); }
      else this.viewer?.setModel(null, null, false);
      // neue Geometrie: angetippte Kanten gelten nicht mehr
      this.pickedEdges = [];
      if (this.selected === "edges") this.selected = null;
      if (this.measure.on) this.measure = { ...this.measure, ents: [], result: null };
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
      this.fem.teilNeu();
      this.render();
      if (this.again) { this.again = false; void this.rebuild(); }
    }
  }

  /** Für Tests und den Export: wartet, bis keine Berechnung mehr läuft. */
  async idle(): Promise<void> {
    while (this.building || this.timer !== 0 || this.again || this.pendingCommit || this.viewer?.pivot.animating) await new Promise((r) => setTimeout(r, 50));
  }
  private async buildDone(): Promise<void> {
    while (this.building || this.timer !== 0 || this.again) await new Promise((r) => setTimeout(r, 50));
  }
  /** Teil wird nach Enter in der Höhe gleich erstellt (für idle()) */
  private pendingCommit = false;

  /* ---------------- Fremdes 3D-Teil öffnen (STEP/STL) ---------------- */

  /** STEP- oder STL-Datei als Grundkörper öffnen. Danach lassen sich alle Schritte (Skizze, Bohrung, Fase …) anwenden. */
  async openFile(file: File): Promise<void> {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const format = ext === "step" || ext === "stp" ? "step" : ext === "stl" ? "stl" : null;
    if (!format) { this.env.toast("Bitte eine STEP- (.step, .stp) oder STL-Datei wählen.", "error"); return; }
    const max = format === "step" ? 8 : 3.5;
    if (file.size > max * 1024 * 1024) { this.env.toast(`Die Datei ist zu groß (über ${String(max).replace(".", ",")} MB). Bitte gröber oder als ${format === "stl" ? "STEP" : "einzelnes Teil"} exportieren.`, "error"); return; }
    let data: string;
    if (format === "step") {
      data = await file.text();
      if (!/ISO-10303-21/.test(data.slice(0, 2000))) { this.env.toast(`„${file.name}“ ist keine STEP-Datei.`, "error"); return; }
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      data = btoa(bin);
    }
    const m: Model3D = {
      source: { spec: { kind: "import", name: file.name, format, data }, warnings: [], missing: [], thickness: null, at: new Date().toISOString() },
      features: [{ id: newId("f"), type: "base", name: file.name.replace(/\.(step|stp|stl)$/i, ""), mode: "import", direction: "up", angle: "360" }],
      parameters: [],
      material: { name: "", density: null },
    };
    this.preview = null;
    this.selected = m.features[0].id;
    this.sketchTool = null;
    this.fitNext = true;
    this.env.editor.commit(`${format.toUpperCase()} öffnen`, (p) => { p.model3d = m; });
    await this.idle();
    if (this.last?.mesh) this.env.toast(`„${file.name}“ geöffnet. Jetzt weiterbearbeiten: Fläche antippen → Skizze, Bohrung, Radius, Fase …`);
  }

  /* ---------------- Assistent „3D-Modell erstellen“ ---------------- */

  private startWizard(): void {
    this.preview = emptySolidModel();
    this.selected = "wizard";
    this.sketchTool = "rect";
    this.wizardSketchDone = false;
    this.hpDismissed = false;
  }

  private commitWizard(): void {
    if (!this.preview) return;
    const m = this.preview;
    if (!this.last?.mesh) { this.env.toast("Es gibt noch keinen gültigen Körper – bitte die fehlenden Angaben eintragen."); return; }
    const fromSketch = !this.wizardSketchDone && (m.features[0] as Extract<Feature3D, { type: "base" }> | undefined)?.mode === "sketch";
    this.preview = null;
    this.selected = m.features[0].id;
    this.sketchTool = null;
    this.wizardSketchDone = false;
    this.viewer?.setExtraBounds(null);
    this.env.editor.commit("3D-Teil erstellen", (p) => { p.model3d = m; });
    // direkt aus der Grundskizze erstellt: von oben zurück in die Schrägansicht, damit das Teil räumlich zu sehen ist
    if (fromSketch) { this.viewer?.setSketchMode(false); this.viewer?.setView("iso"); }
    this.env.toast("3D-Teil erstellt. Weitere Schritte über das Menüband: Skizze auf einer Fläche, Bohrung, Radius, Fase …");
  }

  /** Neues Teil: Höhe eintragen und mit Enter bestätigen = Teil erstellen (wenn der Körper dann gültig ist). */
  private wizardHeightEnter(raw: string): void {
    if (!this.preview) return;
    const base = this.preview.features[0] as Extract<Feature3D, { type: "base" }>;
    if ((base.height ?? "") !== raw) this.change(`Höhe = ${raw}`, (mm) => { (mm.features[0] as typeof base).height = raw; });
    this.pendingCommit = true;
    void this.buildDone().then(() => {
      this.pendingCommit = false;
      if (!this.preview || this.preview.features[0] !== base) return;
      const st = this.statusOf(base.id);
      if (this.last?.mesh && (!st || st.ok)) this.commitWizard();
      else this.env.toast(st?.message ? `Noch nicht vollständig: ${st.message}` : "Zuerst die Grundform im Raster zeichnen.");
    });
  }

  /* ---------------- Änderungen am Modell ---------------- */

  private change(label: string, fn0: (m: Model3D, p: Project) => void): void {
    this.clearTrial();
    const fn = (m: Model3D, p: Project) => { const before = JSON.stringify(m); fn0(m, p); this.keepConstraints(JSON.parse(before) as Model3D, m); };
    if (this.preview) { fn(this.preview, this.env.editor.project); this.render(); this.schedule(); return; }
    // gleicher Wert noch einmal bestätigt (Enter + Verlassen des Felds): kein zusätzlicher Rückgängig-Schritt
    const p0 = this.env.editor.project;
    if (p0.model3d) {
      const before = JSON.stringify(p0.model3d);
      const probe = JSON.parse(before) as Model3D;
      fn(probe, p0);
      if (JSON.stringify(probe) === before && JSON.stringify(p0.model3d) === before) return;
    }
    this.env.editor.commit(label, (p) => { if (p.model3d) fn(p.model3d, p); });
  }

  /** Skizzen mit Bedingungen nach jeder Änderung (Maß, Verschieben, Parameter) wieder passend machen. */
  private keepConstraints(old: Model3D, m: Model3D): void {
    if (!m.features.some((f) => (f.type === "sketch" || f.type === "base") && f.constraints?.length)) return;
    const th = this.preview ? this.preview.source?.thickness ?? null : thicknessOf(this.env.editor.project);
    const vals = evalParameters(m.parameters, th ? { dicke: th } : {}).values;
    const num = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    for (const f of m.features) {
      if ((f.type !== "sketch" && f.type !== "base") || !f.constraints?.length || !f.shapes) continue;
      const o = old.features.find((x) => x.id === f.id) as SketchFeature | undefined;
      const oldShape = (id: string) => o?.shapes?.find((x) => x.id === id);
      const corners = (x: SketchShape) => (x.kind === "poly" ? x.pts?.length ?? 0 : x.kind === "rect" ? 4 : 1);
      // gelöschte Elemente oder andere Eckenzahl: diese Bedingungen gelten nicht mehr
      f.constraints = f.constraints.filter((c) => valid(c, f.shapes!) && c.refs.every((q) => { const a = oldShape(q.s), b = f.shapes!.find((x) => x.id === q.s); return q.k === "origin" || !a || !b || corners(a) === corners(b); }));
      if (!f.constraints.length) { delete f.constraints; continue; }
      if (!violated(f.shapes, f.constraints, num).length) continue;
      const moved = f.shapes.filter((x) => JSON.stringify(x) !== JSON.stringify(oldShape(x.id))).map((x) => x.id);
      const q = solve(f.shapes, f.constraints, num, moved);
      if (q.ok) f.shapes = q.shapes;
      else if (o?.shapes && o.constraints && JSON.stringify(o.constraints) === JSON.stringify(f.constraints) && moved.length) {
        // die Änderung widerspricht den Bedingungen: Skizze bleibt, wie sie war
        if (!violated(o.shapes, f.constraints, num).length) { f.shapes = o.shapes; queueMicrotask(() => this.env.toast("Das Maß ist durch eine Bedingung festgelegt. Unter „Bedingungen“ in der Skizze lässt es sich ändern oder lösen.")); }
      }
    }
  }

  /** Vorlage (Profil, Bahn, Linie) für das offene Fenster zeichnen; danach geht es dort weiter. */
  private drawTemplate(f: SketchFeature, before: string | null, tool: SketchTool): void {
    this.pickedFace = null; this.pickedCyl = null; this.viewer?.selectFace(null);
    this.selected = f.id;
    this.sketchTool = tool;
    this.env.editor.commit(`${f.name} zeichnen`, (p) => {
      const fs = p.model3d!.features, i = before ? fs.findIndex((x) => x.id === before) : -1;
      if (i > 0) fs.splice(i, 0, f); else fs.push(f);
    });
    this.lookAtSketch(f);
  }
  private bodyOfFace(id: number): string | null { return this.last?.bodies?.find((b) => b.faceIds.includes(id))?.id ?? null; }
  /** Körper der angetippten Fläche, wenn es nicht der Hauptkörper ist */
  private pickedBody(): string | undefined {
    const b = this.pickedFace ? this.bodyOfFace(this.pickedFace.id) : null;
    return b && b !== this.model?.features[0]?.id ? b : undefined;
  }
  /** Neuen Körper-Schritt im Fenster anlegen (Vorlage bzw. gewählter Schritt wird gleich eingesetzt) */
  private openBody(type: BodyFeatureType): void {
    if (this.preview) { this.env.toast("Zuerst das neue Teil fertig erstellen (Skizze und Höhe), dann geht es hier weiter."); return; }
    if (this.polyDraft) { this.guardDraft(() => this.openBody(type)); return; }
    const cur = this.model?.features.find((x) => x.id === this.selected) ?? null;
    if (this.measure.on) this.toggleMeasure();
    this.patWiz = null; this.sketchTool = null; this.clearPartSel();
    const body = this.pickedBody() ?? null;
    this.bodyWin.create(type, { sketch: cur?.type === "sketch" && cur.shapes.length ? cur : null, feature: cur, body });
  }

  addFeature(type: Exclude<Feature3D["type"], "base">): void {
    const m = this.env.editor.project.model3d;
    if (!m) { this.env.toast("Zuerst „3D-Modell erstellen“."); return; }
    if (this.bodyWin.open) this.bodyWin.close();
    if (BODY_TYPES.has(type)) { this.openBody(type as BodyFeatureType); return; }
    const n = m.features.filter((f) => f.type === type).length + 1;
    const f = makeFeature(type, n);
    if (f.type === "pattern") {
      // Muster: Schritt für Schritt im Fenster an der Maus (Vorlage wählen, Art, Anzahl/Abstand mit Vorschau)
      const cur = this.patternSources().find((x) => x.id === this.selected);
      this.openPatternWizard(cur?.id ?? null);
      return;
    }
    let placed = false;
    const onBody = this.pickedBody();
    if (onBody && this.selected === "face" && (f.type === "hole" || f.type === "pocket" || f.type === "sketch" || f.type === "thread")) f.body = onBody;
    if ((f.type === "hole" || f.type === "pocket") && this.pickedFace && this.selected === "face") {
      // wie eine Skizze: auf der angetippten Fläche, an der angetippten Stelle (1-mm-Raster)
      const pl = this.pickedPlane();
      if (pl) {
        f.at = { face: pl.face, level: pl.level, ...(pl.plane ? { plane: pl.plane, planeLabel: pl.label } : {}) };
        f.x = String(Math.round(pl.u)); f.y = String(Math.round(pl.v));
        placed = true;
      }
    }
    if (f.type === "thread") {
      const c = this.pickedCyl;
      if (!c) { this.env.toast("Für ein Gewinde zuerst eine runde Fläche (Bolzen oder Bohrung) antippen."); return; }
      f.axis = formatAxis(c.p, c.dir);
      f.cylR = String(Math.round(c.r * 1e6) / 1e6);
      f.kind = c.internal ? "internal" : "external";
      f.size = suggestThread(2 * c.r, c.internal)?.name ?? "";
      f.name = `Gewinde ${n}${f.size ? ` (${f.size})` : ""}`;
    }
    if (f.type === "plane") {
      const c = this.pickedCyl && this.pickedFace && this.pickedCyl.faceId === this.pickedFace.id ? this.pickedCyl : null;
      const pl = c ? null : this.pickedPlane();
      if (c) { f.mode = "axis"; f.axis = formatAxis(c.p, c.dir); f.offset = "0"; f.name = `Ebene ${n} (durch Achse)`; }
      else if (pl) {
        f.face = pl.face; f.level = pl.level;
        if (pl.plane) { f.plane = pl.plane; f.planeLabel = pl.label; }
        f.name = `Ebene ${n} (${sketchPlaneLabel(f)})`;
      } else { this.env.toast("Für eine Ebene zuerst eine ebene Fläche oder eine runde Fläche (Achse) antippen."); return; }
    }
    const selPlane = this.model?.features.find((x): x is PlaneFeature => x.id === this.selected && x.type === "plane");
    if (f.type === "sketch" && selPlane) {
      // Skizze auf der gewählten Hilfsebene
      f.planeRef = selPlane.id;
      // Ebene außerhalb des Teils: Körper zum Teil hin aufsetzen; im Teil: Hohlraum ausschneiden
      let off = 0;
      try { off = selPlane.mode === "face" && selPlane.offset.trim() ? evalExpr(selPlane.offset, this.last?.paramValues ?? {}) : 0; } catch { off = 0; }
      f.operation = off > 0 ? "add" : "cut"; f.side = "in";
      f.name = `Skizze ${n} (auf ${selPlane.name.replace(/ \(.*\)$/, "")})`;
      this.sketchTool = "rect";
    } else if (f.type === "sketch") {
      const pl = this.pickedPlane();
      if (pl) {
        f.face = pl.face; f.level = pl.level;
        if (pl.plane) { f.plane = pl.plane; f.planeLabel = pl.label; }
        this.sketchHint = { face: pl.face, plane: pl.plane, u: pl.u, v: pl.v };
      }
      f.name = `Skizze ${n} (${sketchPlaneLabel(f)})`;
      this.sketchTool = "rect";
    }
    this.selected = f.id;
    this.env.editor.commit(`${FEATURE_LABEL[type]} hinzufügen`, (p) => { p.model3d!.features.push(f); });
    // Skizze: Teil so drehen, dass man senkrecht auf die Fläche schaut
    if (f.type === "sketch") this.lookAtSketch(f);
    if (placed && (f.type === "hole" || f.type === "pocket") && f.at) {
      this.lookAtSketch(f.at);
      this.env.toast(f.type === "hole" ? "Bohrung an der angetippten Stelle gesetzt – Durchmesser rechts eintragen. Verschieben: auf der Fläche antippen oder ziehen; Maße am Teil doppelt antippen und ändern." : "Tasche an der angetippten Stelle (linke untere Ecke) – Breite, Länge und Tiefe rechts eintragen.");
    }
    if (f.type === "plane") this.pendingPlaneLook = f.id;
    setTimeout(() => (this.props.querySelector("input:not([role=switch]), select") as HTMLElement | null)?.focus(), 0);
  }

  /** Senkrecht auf eine Skizzenfläche schauen (Teil wird entsprechend gedreht). */
  lookAtFace(face: SketchFace): void {
    const view: Record<SketchFace, ViewName> = { top: "top", bottom: "bottom", front: "front", back: "back", left: "left", right: "right" };
    this.viewer?.setView(view[face]);
    this.viewer?.clearHover();
  }

  /** Senkrecht auf die Ebene einer Skizze schauen (Hauptfläche oder freie Ebene). */
  lookAtSketch(f: { face: SketchFace; plane?: string; planeRef?: string }): void {
    if ((f as unknown as Feature3D).type === "base") { this.viewer?.setView("top"); this.viewer?.clearHover(); return; }
    let nz = f.face === "top" || f.face === "bottom" ? 1 : 0;
    if (f.planeRef) {
      const fr = this.last?.planes?.[f.planeRef];
      if (!fr) return;
      this.viewer?.lookAlong(fr.normal, fr.yDir); nz = Math.abs(fr.normal[2]);
    } else {
      const fr = parsePlane(f.plane);
      if (fr) { this.viewer?.lookAlong(fr.normal, fr.yDir); nz = Math.abs(fr.normal[2]); } else this.lookAtFace(f.face);
    }
    // Vorlagen (Bahn, Profil, Linie) entstehen meist über oder neben dem Teil – dort Platz lassen, auch unter der Leiste
    if ((f as SketchFeature).profileOnly) {
      const phone = document.documentElement.classList.contains("m");
      this.viewer?.giveRoom(phone ? 0.85 : 0.75, nz > 0.9 ? 0.06 : phone ? 0.24 : 0.14);
    }
    this.viewer?.clearHover();
  }

  /* ---------------- Auswahl auf der 3D-Fläche ---------------- */

  private onPick(id: number | null, p: { x: number; y: number; z: number } | null, n: { x: number; y: number; z: number } | null): void {
    if (this.fem.aktiv) { this.fem.onPick(id, p ? [p.x, p.y, p.z] : null, n ? [n.x, n.y, n.z] : null); return; }
    if (this.bodyWin.active) {
      if (this.bodyWin.picking && id !== null && p && n) this.pickedFace = { id, point: [p.x, p.y, p.z], normal: [n.x, n.y, n.z] };
      this.bodyWin.onPick(id, p ? [p.x, p.y, p.z] : null, n ? [n.x, n.y, n.z] : null);
      return;
    }
    // Bohrung/Tasche gewählt: Antippen derselben Fläche setzt sie an diese Stelle
    if (this.patWiz) {
      // Muster-Assistent: angetippte Fläche gehört zu welcher Bohrung, Tasche, Nut …?
      if (this.patWiz.step === 1 && id !== null) {
        const ff = this.last?.featureFaces ?? {};
        const hit = this.patternSources().find((x) => (ff[x.id] ?? []).includes(id)) ?? (p ? this.patternSourceAt([p.x, p.y, p.z]) : null);
        this.pickPatternSource(hit ?? null);
      }
      return;
    }
    // Bohrung im Winkel: Bezugsfläche antippen
    if (this.tiltPick === "face" && this.tiltDraft) {
      if (n) { Object.assign(this.tiltDraft, { ref: "face", dir: [n.x, n.y, n.z], label: "angetippte Fläche", msg: "" }); this.tiltPick = null; this.render(); }
      return;
    }
    const pf0 = this.activePlaced();
    if (pf0 && p && n && this.placeAt(pf0, [p.x, p.y, p.z], [n.x, n.y, n.z])) return;
    this.clearPartSel();
    this.helpFocus = null;
    this.pickedFace = id !== null && p && n ? { id, point: [p.x, p.y, p.z], normal: [n.x, n.y, n.z] } : null;
    this.pickedCyl = null;
    if (!this.measure.on && this.pickedFace) this.lookupCylinder(this.pickedFace);
    if (this.measure.on) { this.addMeasure(id === null ? null : { kind: "face", id }); return; }
    if (!this.measure.on && this.selected === "wizard") { /* im Assistenten bleibt der Assistent offen */ }
    else if (!this.measure.on) this.selected = id !== null ? "face" : null;
    this.render();
  }

  /** Ist die angetippte Fläche eine Zylinderfläche? Exakt im CAD-Kern nachsehen (für „Gewinde“). */
  private lookupCylinder(pf: { id: number; point: [number, number, number]; normal: [number, number, number] }): void {
    void this.client.request<MeasureResult>({ type: "measure", entities: [{ kind: "face", id: pf.id }] }).then((r) => {
      const it = r.items[0];
      if (this.pickedFace !== pf || !it || it.role !== "axis" || it.kind !== "face" || !it.radius || !it.dir || !it.point) return;
      if (!it.full) { this.pickedCyl = null; return; } // Teilzylinder (z. B. abgerundete Ecke): kein Gewinde
      // innen (Bohrung) laut Ausrichtung der Fläche im CAD-Kern
      this.pickedCyl = { faceId: pf.id, p: it.point, dir: it.dir, r: it.radius, internal: !!it.internal };
      this.render();
    }).catch(() => { /* keine Zylinderfläche */ });
  }

  private onPickEdge(group: number, point: [number, number, number], add: boolean): void {
    if (this.fem.aktiv) { this.fem.onPickEdge(point); return; }
    if (this.bodyWin.active) return;
    // Muster-Assistent: Kante am Rand der Bohrung/Nut angetippt → diese Vorlage
    if (this.patWiz) { if (this.patWiz.step === 1) this.pickPatternSource(this.patternSourceAt(point)); return; }
    // Bohrung im Winkel: Bezugskante antippen (Richtung exakt aus dem CAD-Kern)
    if (this.tiltPick === "edge" && this.tiltDraft) {
      const d = this.tiltDraft;
      this.tiltPick = null;
      void this.client.request<{ edges: ({ mid: [number, number, number]; dir: [number, number, number]; kind: string } | null)[] }>({ type: "edges", points: [point] }).then((r) => {
        const e = r.edges[0];
        if (!e || e.kind.toUpperCase() !== "LINE") { d.msg = "Bitte eine gerade Kante antippen."; this.render(); return; }
        Object.assign(d, { ref: "edge", dir: e.dir, label: "angetippte Kante", msg: "" });
        this.render();
      }).catch(() => { d.msg = "Kante nicht gefunden – bitte erneut antippen."; this.render(); });
      this.render();
      return;
    }
    this.clearPartSel();
    if (this.helpFocus?.step === "edges" && this.helpFocus.type) this.edgePopType = this.helpFocus.type;
    this.helpFocus = null;
    if (this.measure.on) { const id = this.viewer?.edgeIdOf(group); if (id !== null && id !== undefined) this.addMeasure({ kind: "edge", id, group }); return; }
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
    this.clearTrial();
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
    const r = await this.client.request<{ edges: ({ mid: [number, number, number]; dir: [number, number, number]; kind: string; body: string } | null)[] }>({ type: "edges", points: this.pickedEdges.map((e) => e.point) });
    const on = [...new Set(r.edges.map((e) => e?.body))];
    if (on.length > 1 && on.every(Boolean)) { this.env.toast("Die Kanten gehören zu verschiedenen Körpern. Bitte je Körper einen eigenen Schritt anlegen.", "error"); return; }
    if (r.edges.some((e) => !e)) { this.env.toast("Eine angetippte Kante wurde nicht gefunden. Bitte erneut antippen.", "error"); return; }
    const refs = r.edges.map((e) => makeEdgeRef(e!.mid, e!.dir, e!.kind, box));
    const n = m.features.filter((f) => f.type === type).length + 1;
    const f = makeFeature(type, n) as Extract<Feature3D, { type: "fillet" | "chamfer" }>;
    f.edges = "picked";
    f.picked = refs;
    if (on[0] && on[0] !== m.features[0].id) f.body = on[0];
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
      const go = () => { this.clearTrial(); void this.edgeFeature(type, inp.value.trim()); };
      b.addEventListener("click", go);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); else if (e.key === "Escape") this.clearTrial(); });
      inp.addEventListener("input", () => this.trialEdge(type, inp.value.trim()));
      inp.addEventListener("blur", () => { if (!inp.value.trim()) this.clearTrial(); });
      return h("div", { class: "w3-edgerow" }, field(label, inp), b);
    };
    out.push(mk("w3-edge-r", "Radius (mm)", "Verrunden", "fillet"), mk("w3-edge-c", "Fase 45° (mm)", "Anfasen", "chamfer"));
    const clr = h("button", { type: "button", id: "w3-edge-clear", text: "Auswahl aufheben" });
    clr.addEventListener("click", () => this.clearEdges());
    out.push(h("div", { class: "edge-actions" }, clr));
    return out;
  }

  toggleMeasure(): void {
    this.measure = { on: !this.measure.on, ents: [], result: null };
    this.pickedEdges = []; this.viewer?.setSelectedEdges([]); this.viewer?.markFaces([]); this.viewer?.selectFace(null);
    document.getElementById("btn-3d-measure")?.setAttribute("aria-pressed", String(this.measure.on));
    this.selected = this.measure.on ? "measure" : null;
    this.render();
  }

  /* ---------------- Skizze auf Fläche ---------------- */

  private refPoint(): { x: number; y: number } {
    const sp = this.lastBase?.spec;
    return sp?.kind === "plate" ? sp.ref : { x: 0, y: 0 };
  }

  /** Hilfsebene schräg von vorn zeigen (Ebene und Teil gut sichtbar). */
  private lookAtPlane(id: string): void {
    const fr = this.last?.planes?.[id];
    if (!fr || !this.viewer) return;
    const d: [number, number, number] = [fr.normal[0] * 0.8 + fr.yDir[0] * 0.35 + fr.xDir[0] * 0.3, fr.normal[1] * 0.8 + fr.yDir[1] * 0.35 + fr.xDir[1] * 0.3, fr.normal[2] * 0.8 + fr.yDir[2] * 0.35 + fr.xDir[2] * 0.3];
    this.viewer.lookAlong(d, fr.yDir);
    this.viewer.clearHover();
  }

  /** Skizze auf einer Hilfsebene: als freie Ebene ausdrücken (Lage aus dem letzten Aufbau). */
  private effSketch<T extends { face: SketchFace; level: string; plane?: string; planeRef?: string; planeLabel?: string }>(f: T): T {
    if (!f.planeRef) return f;
    const fr = this.last?.planes?.[f.planeRef];
    if (!fr) return f;
    return { ...f, plane: formatPlane(fr.origin, fr.xDir, fr.normal), level: "0" };
  }

  private frameOf(f0: { face: SketchFace; level: string; plane?: string; planeRef?: string }) {
    if ((f0 as unknown as Feature3D).type === "base") return { origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] } as FaceFrame;
    const box = this.last?.baseBox;
    if (!box) return null;
    if (f0.planeRef && !this.last?.planes?.[f0.planeRef]) return null;
    const f = this.effSketch(f0);
    let lv = 0;
    try { lv = f.level.trim() ? evalExpr(f.level, this.last?.paramValues ?? {}) : 0; } catch { /* Fehler zeigt der Baum */ }
    return sketchFrame(f, lv, box, (this.lastBase ? kindOf(this.lastBase.spec) : "missing"), this.refPoint());
  }

  /** Angetippte Fläche als Skizzenebene: jede ebene Fläche. Achsparallele werden zur Hauptfläche (wandert mit dem
   * Grundkörper mit), schräge zu einer freien Ebene (fest im Raum). */
  private pickedPlane(): { face: SketchFace; level: string; u: number; v: number; plane?: string; label?: string } | null {
    const pf = this.pickedFace, r = this.last, box = r?.baseBox;
    if (!pf || !r?.mesh || !box) return null;
    // eben? alle Normalen der Fläche gleich
    const g = r.mesh.faceGroups.find((x) => x.faceId === pf.id);
    const tri = r.mesh.triangles, nn = r.mesh.normals, vv = r.mesh.vertices;
    if (g) {
      for (let k = g.start; k < g.start + g.count; k++) {
        const i = tri[k] * 3;
        if (Math.abs(nn[i] - pf.normal[0]) > 1e-3 || Math.abs(nn[i + 1] - pf.normal[1]) > 1e-3 || Math.abs(nn[i + 2] - pf.normal[2]) > 1e-3) return null;
      }
    }
    const face = faceFromNormal(pf.normal);
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (face) {
      const [[x0, y0, z0], [x1, y1, z1]] = box, [px, py, pz] = pf.point;
      const lv = { top: pz - z1, bottom: z0 - pz, front: y0 - py, back: py - y1, left: x0 - px, right: px - x1 }[face];
      const level = String(Math.round(lv * 1000) / 1000).replace(".", ",");
      const fr = faceFrame(face, lv, box, (this.lastBase ? kindOf(this.lastBase.spec) : "missing"), this.refPoint());
      const d = [px - fr.origin[0], py - fr.origin[1], pz - fr.origin[2]];
      return { face, level: level === "-0" ? "0" : level, u: dot(d, fr.xDir), v: dot(d, fr.yDir) };
    }
    // schräge Fläche: x waagrecht (aus Sicht vor der Fläche nach rechts), y nach oben; Ursprung links unten an der Fläche
    const n = pf.normal;
    let xd: [number, number, number] = [-n[1], n[0], 0]; // z × n
    if (Math.hypot(xd[0], xd[1]) < 1e-6) xd = [1, 0, 0];
    const xl = Math.hypot(...xd); xd = [xd[0] / xl, xd[1] / xl, xd[2] / xl];
    const yd = [n[1] * xd[2] - n[2] * xd[1], n[2] * xd[0] - n[0] * xd[2], n[0] * xd[1] - n[1] * xd[0]];
    let u0 = Infinity, v0 = Infinity;
    if (g) for (let k = g.start; k < g.start + g.count; k++) {
      const i = tri[k] * 3, q = [vv[i] - pf.point[0], vv[i + 1] - pf.point[1], vv[i + 2] - pf.point[2]];
      u0 = Math.min(u0, dot(q, xd)); v0 = Math.min(v0, dot(q, yd));
    }
    if (!Number.isFinite(u0)) { u0 = 0; v0 = 0; }
    const rd = (x: number) => Math.round(x * 1000) / 1000;
    const o: [number, number, number] = [rd(pf.point[0] + xd[0] * u0 + yd[0] * v0), rd(pf.point[1] + xd[1] * u0 + yd[1] * v0), rd(pf.point[2] + xd[2] * u0 + yd[2] * v0)];
    return { face: "front", level: "0", u: rd(-u0), v: rd(-v0), plane: formatPlane(o, xd, [n[0], n[1], n[2]]), label: "schräge Fläche" };
  }

  /** Bereich der Skizzenfläche (Hüllquader des Grundkörpers) in Flächenkoordinaten. */
  private faceExtent(f: SketchFeature): { u0: number; u1: number; v0: number; v1: number } | null {
    // Grundskizze des 3D-Teils: Grundebene ab dem Nullpunkt
    if ((f as unknown as Feature3D).type === "base") {
      let u0 = 0, u1 = 150, v0 = 0, v1 = 100;
      const vals = this.last?.paramValues ?? {};
      const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
      for (const sh of f.shapes ?? []) {
        const g = geoOf(sh, val);
        if (!g) continue;
        u0 = Math.min(u0, Math.floor((g.x0 - 10) / 10) * 10); u1 = Math.max(u1, Math.ceil((g.x1 + 10) / 10) * 10);
        v0 = Math.min(v0, Math.floor((g.y0 - 10) / 10) * 10); v1 = Math.max(v1, Math.ceil((g.y1 + 10) / 10) * 10);
      }
      return { u0, u1, v0, v1 };
    }
    const fr = this.frameOf(f), box = this.last?.baseBox;
    if (!fr || !box) return null;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    if (f.planeRef) {
      // Hilfsebene: Bereich = Teil (Hüllquader) auf die Ebene projiziert, mit etwas Rand
      for (const x of [box[0][0], box[1][0]]) for (const y of [box[0][1], box[1][1]]) for (const z of [box[0][2], box[1][2]]) {
        const d = [x - fr.origin[0], y - fr.origin[1], z - fr.origin[2]];
        const u = d[0] * fr.xDir[0] + d[1] * fr.xDir[1] + d[2] * fr.xDir[2], v = d[0] * fr.yDir[0] + d[1] * fr.yDir[1] + d[2] * fr.yDir[2];
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      return { u0, u1, v0, v1 };
    }
    // freie Ebene: Bereich aus den Punkten des Teils, die genau in der Ebene liegen (die angetippte Fläche)
    const mesh = this.last?.mesh;
    if (f.plane && mesh) {
      const vv = mesh.vertices;
      for (let i = 0; i < vv.length; i += 3) {
        const d = [vv[i] - fr.origin[0], vv[i + 1] - fr.origin[1], vv[i + 2] - fr.origin[2]];
        if (Math.abs(d[0] * fr.normal[0] + d[1] * fr.normal[1] + d[2] * fr.normal[2]) > 1e-3) continue;
        const u = d[0] * fr.xDir[0] + d[1] * fr.xDir[1] + d[2] * fr.xDir[2], v = d[0] * fr.yDir[0] + d[1] * fr.yDir[1] + d[2] * fr.yDir[2];
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      if (u1 - u0 > 1e-6 && v1 - v0 > 1e-6) return { u0, u1, v0, v1 };
      u0 = v0 = Infinity; u1 = v1 = -Infinity;
    }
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
    if (f.planeRef) {
      const pf = this.model?.features.find((x) => x.id === f.planeRef);
      out.push(h("p", { class: "help", id: "w3-sk-plane", text: `Liegt auf „${pf?.name ?? "Ebene fehlt"}“. Das Teil ist an der Ebene aufgeschnitten, damit man hineinsieht. Ursprung = Ursprung der Ebene.` }));
      out.push(sel("operation", "Danach", f.operation, [["add", "Aufsetzen (Material hinzufügen)"], ["cut", "Ausschneiden (Material entfernen, z. B. Hohlraum)"]], (x, v) => (x.operation = v)));
      out.push(sel("side", "Richtung ab der Ebene", f.side ?? (f.operation === "add" ? "out" : "in"), [["in", "nach innen (zum Teil hin)"], ["out", "nach außen (in Pfeilrichtung)"], ["both", "beidseitig (je halbe Länge)"]], (x, v) => (x.side = v)));
      if (f.operation === "cut") {
        const th = h("input", { type: "checkbox", id: "w3-through" }) as HTMLInputElement;
        th.checked = f.through;
        th.addEventListener("change", () => this.change(`${f.name}: durchgehend`, (mm) => { (mm.features.find((x) => x.id === f.id) as SketchFeature).through = th.checked; }));
        out.push(h("label", { class: "check" }, th, " durch den ganzen Körper"));
      }
      if (!(f.operation === "cut" && f.through)) out.push(this.withPeek(ex("height", f.operation === "add" ? "Höhe" : "Tiefe", f.height, (x, v) => (x.height = v)), f.id));
      out.push(...this.shapeEditor(f));
      return out;
    }
    out.push(h("p", { class: "help", text: f.face === "top" || f.face === "bottom" ? (part === "disc" ? "Lage ab der Mitte der Scheibe." : "Lage ab der linken vorderen Ecke des Teils (wie in der 2D-Skizze).") : part === "shaft" && (f.face === "left" || f.face === "right") ? "Stirnseite: Ursprung auf der Wellenachse." : "x waagrecht von links (aus Sicht vor der Fläche), y = Höhe ab der Unterseite." }));
    if (f.plane) out.push(h("p", { class: "help", id: "w3-sk-plane", text: `Fläche: ${sketchPlaneLabel(f)} (aus dem Antippen, fest im Raum). Ursprung links unten an der Fläche.` }));
    else out.push(sel("face", "Fläche", f.face, Object.entries(SKETCH_FACE_LABEL) as [SketchFace, string][], (x, v) => {
      x.face = v;
      this.lookAtFace(v as SketchFace);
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
    if (!(f.operation === "cut" && f.through)) out.push(this.withPeek(ex("height", f.operation === "add" ? "Höhe" : "Tiefe", f.height, (x, v) => (x.height = v)), f.id));
    out.push(...this.shapeEditor(f));
    return out;
  }

  /** Zeichenfläche und Elemente (Rechteck/Kreis mit Maßen) einer Skizze – auch für die Grundskizze des 3D-Teils. */
  private shapeEditor(f: SketchFeature): Node[] {
    const out: Node[] = [];
    const isBase = (f as unknown as Feature3D).type === "base";
    out.push(h("h2", { text: isBase ? "Grundskizze" : "Skizze" }));
    if (isBase && !this.preview) out.push(this.sketchCanvas(f));
    else if (isBase) {
      out.push(h("p", { class: "help", id: "w3-sk-onpart", text: this.activeSketch() ? "Gezeichnet wird direkt im Raster der 3D-Ansicht: Werkzeug oben links wählen und ziehen – Maße und Abstände zum Nullpunkt stehen an der Form und lassen sich per Doppelklick ändern. Zoomen mit dem Mausrad, Verschieben mit der rechten Maustaste. „Fertig“ gibt das Drehen frei." : "Grundskizze fertig – die Vorschau zeigt den Körper. Zum Weiterzeichnen „Grundskizze bearbeiten“." }));
      if (!this.activeSketch()) {
        const ed = h("button", { type: "button", id: "w3-sk-edit", text: "Grundskizze bearbeiten" });
        ed.addEventListener("click", () => { this.wizardSketchDone = false; this.skActiveId = null; this.render(); });
        out.push(h("div", { class: "edge-actions" }, ed));
      }
    }
    else out.push(h("p", { class: "help", id: "w3-sk-onpart", text: "Gezeichnet wird direkt auf dem Bauteil: Werkzeug oben links in der 3D-Ansicht wählen und auf der Fläche ziehen. Zoomen mit dem Mausrad, Verschieben mit der rechten Maustaste. Drehen ist erst nach „Fertig“ wieder möglich." }));
    // Elemente mit Maßen
    const counts = { rect: 0, circle: 0, poly: 0, text: 0 };
    const nRef = f.shapes.filter((x) => x.ref).length;
    if (nRef) out.push(h("p", { class: "help", id: "w3-sk-refinfo", text: `Übernommene Kanten: ${nRef === 1 ? "1 Umriss" : `${nRef} Umrisse`} der Fläche. ${activeRegions(f).length ? `Gewählt: ${activeRegions(f).length === 1 ? "1 Bereich" : `${activeRegions(f).length} Bereiche`} (orange).` : "Noch kein Bereich gewählt – „Bereich wählen“ und anklicken."}` }));
    f.shapes.forEach((sh) => {
      if (sh.ref) return;
      const k = ++counts[sh.kind];
      const upd = (label: string, fn: (q: SketchShape) => void) => this.change(`${f.name}: ${label}`, (mm) => { const q = (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.find((y) => y.id === sh.id); if (q) fn(q); });
      const box = h("div", { class: "w3-skshape", "data-shape": sh.id });
      const del = h("button", { type: "button", class: "w3-x", title: "Element löschen", "aria-label": "Element löschen", text: "×" });
      del.addEventListener("click", () => this.change(`${f.name}: Element löschen`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = ff.shapes.filter((y) => y.id !== sh.id); }));
      box.append(h("div", { class: "w3-skhead" }, h("strong", { text: sh.kind === "rect" ? `Rechteck ${k}` : sh.kind === "poly" ? `Kontur ${k}` : sh.kind === "text" ? `Text ${k}` : `Kreis ${k}` }), del));
      const idx = f.shapes.indexOf(sh);
      if (sh.kind === "poly") { box.append(...this.polyFields(f, sh, idx, upd)); out.push(box); return; }
      const num = (key: keyof SketchShape, label: string) => {
        const inp = h("input", { id: `w3-sk${idx}-${key}`, value: String(sh[key] ?? ""), inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
        inp.addEventListener("change", () => upd(`${label} = ${inp.value}`, (q) => { (q as unknown as Record<string, string>)[key] = inp.value; }));
        inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
        return field(`${label} (mm)`, inp);
      };
      if (sh.kind === "text") {
        const ti = h("input", { id: `w3-sk${idx}-text`, value: sh.text ?? "", autocomplete: "off", placeholder: "fehlt", maxlength: "200" }) as HTMLInputElement;
        ti.addEventListener("change", () => upd(`Text = ${ti.value}`, (q) => { q.text = ti.value; }));
        ti.addEventListener("keydown", (e) => e.key === "Enter" && ti.dispatchEvent(new Event("change")));
        box.append(field("Text", ti), h("div", { class: "w3-skgrid" }, num("x", "Anfang x"), num("y", "Grundlinie y"), num("h", "Schrifthöhe")));
        out.push(box);
        return;
      }
      const grid = h("div", { class: "w3-skgrid" }, num("x", "Mitte x"), num("y", "Mitte y"));
      if (sh.kind === "rect") grid.append(num("w", "Breite"), num("h", "Höhe"), num("r", "Eckenradius"));
      else grid.append(num("d", "Durchmesser"));
      box.append(grid);
      out.push(box);
    });
    const addR = h("button", { type: "button", id: "w3-sk-add-rect", text: "+ Rechteck mit Maßen" });
    const addC = h("button", { type: "button", id: "w3-sk-add-circle", text: "+ Kreis mit Maßen" });
    const addP = h("button", { type: "button", id: "w3-sk-add-poly", text: "+ Kontur mit Maßen" });
    addP.addEventListener("click", () => this.change(`${f.name}: Kontur`, (mm) => { const q = makeSketchShape("poly"); q.pts = [{ x: "", y: "" }, { x: "", y: "" }, { x: "", y: "" }]; (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(q); }));
    addR.addEventListener("click", () => this.change(`${f.name}: Rechteck`, (mm) => { (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(makeSketchShape("rect")); }));
    addC.addEventListener("click", () => this.change(`${f.name}: Kreis`, (mm) => { (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(makeSketchShape("circle")); }));
    const addT = h("button", { type: "button", id: "w3-sk-add-text", text: "+ Text mit Maßen" });
    addT.addEventListener("click", () => this.change(`${f.name}: Text`, (mm) => { const q = makeSketchShape("text"); q.text = ""; (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(q); }));
    out.push(h("div", { class: "edge-actions" }, addR, addC, addP, addT));
    return out;
  }

  /** Kontur: Eckpunkte mit Maßen, Zustand geschlossen/offen, Punkte hinzufügen/löschen. */
  private polyFields(f: SketchFeature, sh: SketchShape, idx: number, upd: (label: string, fn: (q: SketchShape) => void) => void): Node[] {
    const out: Node[] = [];
    const pts = sh.pts ?? [];
    out.push(h("p", { class: sh.closed ? "help w3-poly-ok" : "w3-poly-open", id: `w3-sk${idx}-state`, text: sh.closed ? `Geschlossen · ${pts.length} Punkte` : f.profileOnly || sh.aux ? `Offene Linie · ${pts.length} Punkte` : "Offen – ergibt noch keinen Körper. Nur geschlossene Konturen funktionieren." }));
    const list = h("div", { class: "w3-polypts" });
    pts.forEach((pt, j) => {
      const num = (key: "x" | "y") => {
        const inp = h("input", { id: `w3-sk${idx}-p${j}-${key}`, value: pt[key], inputmode: "decimal", autocomplete: "off", placeholder: "fehlt", "aria-label": `Punkt ${j + 1} ${key}` });
        inp.addEventListener("change", () => upd(`Punkt ${j + 1} ${key} = ${inp.value}`, (q) => { if (q.pts?.[j]) q.pts[j][key] = inp.value; }));
        inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
        return inp;
      };
      const del = h("button", { type: "button", class: "w3-x", title: `Punkt ${j + 1} löschen`, "aria-label": `Punkt ${j + 1} löschen`, text: "×" });
      del.addEventListener("click", () => upd(`Punkt ${j + 1} löschen`, (q) => { q.pts?.splice(j, 1); q.corners?.splice(j, 1); if ((q.pts?.length ?? 0) < 3) q.closed = false; }));
      list.append(h("div", { class: "w3-polypt" }, h("span", { text: `P${j + 1}` }), num("x"), num("y"), del));
      // Radius/Fase an diesem Eckpunkt (aus „Linien wählen“): Maß ändern oder entfernen
      const k = sh.corners?.[j];
      if (k) {
        const ki = h("input", { id: `w3-sk${idx}-c${j}`, value: k.size, inputmode: "decimal", autocomplete: "off", "aria-label": `P${j + 1} ${k.type === "radius" ? "Radius" : "Fase"}` });
        ki.addEventListener("change", () => upd(`P${j + 1} ${k.type === "radius" ? "Radius" : "Fase"} = ${ki.value}`, (q) => { const c = q.corners?.[j]; if (c) c.size = ki.value; }));
        ki.addEventListener("keydown", (e) => e.key === "Enter" && ki.dispatchEvent(new Event("change")));
        const kx = h("button", { type: "button", class: "w3-x", title: "Ecke wieder scharf", "aria-label": `P${j + 1}: ${k.type === "radius" ? "Radius" : "Fase"} entfernen`, text: "×" });
        kx.addEventListener("click", () => upd(`P${j + 1}: Ecke scharf`, (q) => { if (q.corners) q.corners[j] = null; }));
        list.append(h("div", { class: "w3-polypt w3-polycorner" }, h("span", { text: "" }), h("span", { class: "w3-corner-lab", text: k.type === "radius" ? "Radius" : "Fase" }), ki, kx));
      }
    });
    out.push(h("div", { class: "w3-polyhead" }, h("span", { text: "" }), h("span", { text: "x (mm)" }), h("span", { text: "y (mm)" }), h("span", { text: "" })), list);
    const add = h("button", { type: "button", id: `w3-sk${idx}-addpt`, text: "+ Punkt" });
    add.addEventListener("click", () => upd("Punkt hinzufügen", (q) => { q.pts = [...(q.pts ?? []), { x: "", y: "" }]; if (q.corners) q.corners = [...q.corners, null]; }));
    const acts = h("div", { class: "edge-actions" }, add);
    if (!sh.closed) {
      const cl = h("button", { type: "button", class: "btn-create", id: `w3-sk${idx}-close`, text: "Kontur schließen" });
      cl.addEventListener("click", () => {
        if (pts.length < 3) { this.env.toast("Eine Kontur braucht mindestens 3 Punkte."); return; }
        upd("Kontur schließen", (q) => { q.closed = true; });
      });
      acts.append(cl);
    } else {
      const op = h("button", { type: "button", id: `w3-sk${idx}-open`, text: "Wieder öffnen" });
      op.addEventListener("click", () => upd("Kontur öffnen", (q) => { q.closed = false; }));
      acts.append(op);
    }
    out.push(acts);
    void f;
    return out;
  }

  /* ---------------- Zeichnen in der Skizze (Grundskizze und auf dem Bauteil) ---------------- */

  /** Kontur, die gerade Punkt für Punkt gezeichnet wird (noch nicht im Modell). */
  private polyDraft: { fid: string; kind: "poly" | "line" | "curve"; pts: { u: number; v: number }[] } | null = null;
  /** Werkzeuge, die Punkt für Punkt zeichnen */
  private get penTool(): "poly" | "line" | "curve" | null { const t = this.sketchTool; return t === "poly" || t === "line" || t === "curve" ? t : null; }
  /** angeklicktes Skizzenelement (Maße + Verschieben) */
  private skSel: { fid: string; sid: string } | null = null;
  /** Verschieben mit gedrückter Maustaste */
  private skMoveSt: { fid: string; sid: string; from: UV; du: number; dv: number } | null = null;
  /** Maße beim Aufziehen bzw. Linienlängen der Kontur */
  private skLive: DimItem[] = [];
  /** mm je Bildschirmpixel der gerade benutzten Zeichenfläche */
  private skUnitPx = 1;
  private skIn: { start: { u: number; v: number } | null; px: { x: number; y: number } | null; cursor: { u: number; v: number } | null } = { start: null, px: null, cursor: null };
  private polyAsk = Object.assign(h("div", { class: "w3-polyask", id: "w3-polyask", role: "alertdialog", "aria-modal": "true" }), { hidden: true });

  /** Ecken eines Rechtecks bzw. einer geschlossenen Kontur (Zahlen), Kante i = Punkt i → i+1. */
  private skPolyPts(sh: SketchShape): UV[] | null {
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    const g = geoOf(sh, val);
    if (!g) return null;
    if (g.kind === "rect") return [{ u: g.x0, v: g.y0 }, { u: g.x1, v: g.y0 }, { u: g.x1, v: g.y1 }, { u: g.x0, v: g.y1 }];
    if (g.kind === "poly" && g.closed) return g.pts;
    return null;
  }
  private pickSkEdge(f: SketchFeature, p: UV): void {
    const tol = Math.max(0.5, 8 * this.skUnitPx);
    let best: { sid: string; e: number; d: number } | null = null;
    for (const sh of f.shapes) {
      const pts = this.skPolyPts(sh);
      if (!pts) continue;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const dx = b.u - a.u, dy = b.v - a.v, L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, ((p.u - a.u) * dx + (p.v - a.v) * dy) / L)) : 0;
        const d = Math.hypot(p.u - (a.u + t * dx), p.v - (a.v + t * dy));
        if (d <= tol && (!best || d < best.d)) best = { sid: sh.id, e: i, d };
      }
    }
    if (!best) this.skEdges = null;
    else {
      const cur = this.skEdges && this.skEdges.fid === f.id && this.skEdges.sid === best.sid ? this.skEdges.edges : [];
      const k = cur.indexOf(best.e);
      const edges = k >= 0 ? cur.filter((x) => x !== best!.e) : [...cur, best.e].slice(-2);
      this.skEdges = { fid: f.id, sid: best.sid, edges };
    }
    this.skEdgeOp = null;
    this.render();
  }
  /** Gemeinsame Ecke der zwei gewählten Linien. */
  private skCorner(f: SketchFeature): { sid: string; index: number } | null {
    const e = this.skEdges;
    if (!e || e.fid !== f.id || e.edges.length !== 2) return null;
    const sh = f.shapes.find((x) => x.id === e.sid);
    const pts = sh && this.skPolyPts(sh);
    if (!pts) return null;
    const n = pts.length, [a, b] = e.edges;
    if ((a + 1) % n === b) return { sid: e.sid, index: b };
    if ((b + 1) % n === a) return { sid: e.sid, index: a };
    return null;
  }
  private applySkCorner(f: SketchFeature, raw: string): void {
    const c = this.skCorner(f), op = this.skEdgeOp;
    const size = Number(raw.trim().replace(",", "."));
    if (!c || !op) return;
    if (!(size > 0)) { this.env.toast("Bitte ein Maß größer als 0 in mm eintragen."); return; }
    const sh = f.shapes.find((x) => x.id === c.sid)!;
    const pts = this.skPolyPts(sh)!;
    if (sh.kind === "rect" && sh.r.trim() && Number(sh.r.replace(",", ".")) > 0) { this.env.toast("Dieses Rechteck hat schon einen Eckenradius für alle Ecken. Bitte den Eckenradius auf 0 setzen, dann einzelne Ecken wählen."); return; }
    const str = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
    this.skEdges = null; this.skEdgeOp = null;
    this.change(`${f.name}: Ecke ${c.index + 1} ${op === "radius" ? "Radius" : "Fase"} ${str(size)}`, (mm) => {
      const ff = mm.features.find((x) => x.id === f.id) as SketchFeature;
      const q = ff.shapes.find((x) => x.id === c.sid)!;
      if (q.kind === "rect") {
        // Rechteck wird zur Kontur mit denselben Ecken, damit einzelne Ecken Radius/Fase bekommen können
        q.kind = "poly"; q.pts = pts.map((p) => ({ x: str(p.u), y: str(p.v) })); q.closed = true; q.x = ""; q.y = ""; q.w = ""; q.h = ""; q.r = "0";
      }
      const arr = (q.pts ?? []).map((_, k) => q.corners?.[k] ?? null);
      arr[c.index] = { type: op, size: str(size) };
      q.corners = arr;
    });
  }

  /** Skizzenelemente und Entwurf als SVG (Koordinaten u, −v). */
  private drawShapes(g: Element, f: SketchFeature, el: (tag: string, a: Record<string, string | number>) => Element, extra: Record<string, string | number>, span: number): void {
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    // gewählte Bereiche (orange), darunter die Elemente
    if ((f as unknown as Feature3D).type !== "base") for (const key of activeRegions(f)) {
      const d = regionPolygons(f.shapes, val, key).map((poly) => poly.map((ring) => `M${ring.map(([a, b]) => `${a} ${-b}`).join("L")}Z`).join("")).join("");
      if (d) g.append(el("path", { d, class: "w3-skregion", "fill-rule": "evenodd", "data-region": key, ...extra }));
    }
    f.shapes.forEach((sh) => {
      const x = val(sh.x), y = val(sh.y);
      if (sh.ref) {
        const pts = (sh.pts ?? []).map((q) => `${val(q.x)},${-val(q.y)}`).join(" ");
        g.append(el("polygon", { points: pts, class: "w3-skref-shape", "data-ref": sh.id, ...extra }));
        return;
      }
      const sel = this.skSel?.fid === f.id && this.skSel.sid === sh.id ? " is-sel" : "";
      const mv = this.skMoveSt?.fid === f.id && this.skMoveSt.sid === sh.id ? { transform: `translate(${this.skMoveSt.du} ${-this.skMoveSt.dv})` } as Record<string, string> : {} as Record<string, string>;
      const common: Record<string, string | number> = { "data-sid": sh.id, ...extra, ...mv };
      if (sh.kind === "text") {
        const hh = val(sh.h), fo = textFont();
        if (!fo) { void loadTextFont().then(() => this.render(), () => this.env.toast("Die Schrift für den Text konnte nicht geladen werden.")); return; }
        if ([x, y, hh].every(Number.isFinite) && hh > 0 && (sh.text ?? "").trim()) g.append(el("path", { d: textPathData(fo, sh.text ?? "", x, y, hh), class: `w3-skshape-svg w3-sktext${sel}`, ...common }));
        return;
      }
      if (sh.kind === "circle") { const d = val(sh.d); if ([x, y, d].every(Number.isFinite) && d > 0) g.append(el("circle", { cx: x, cy: -y, r: d / 2, class: `w3-skshape-svg${sh.aux ? " w3-skaux" : ""}${sel}`, ...common })); }
      else if (sh.kind === "poly") {
        const pts = (sh.pts ?? []).map((q) => [val(q.x), val(q.y)]).filter((q) => q.every(Number.isFinite));
        const outl = sh.curve ? curvePoints(pts.map(([u, w]) => ({ u, v: w })), !!sh.closed).map((q) => [q.u, q.v] as [number, number]) : sh.closed && sh.corners?.some(Boolean) && pts.length === (sh.pts ?? []).length ? cornerOutline(pts as [number, number][], (sh.corners ?? []).map((k) => (k ? { type: k.type, size: val(k.size) } : null))) : pts;
        if (pts.length >= 2) g.append(el(sh.closed ? "polygon" : "polyline", { points: outl.map((q) => `${q[0]},${-q[1]}`).join(" "), class: `${sh.closed ? "w3-skshape-svg" : "w3-skshape-open"}${sh.aux ? " w3-skaux" : ""}${!sh.closed && f.profileOnly ? " is-line" : ""}${sel}`, "data-poly": sh.id, ...common }));
      }
      else { const w = val(sh.w), hh = val(sh.h), r = Number.isFinite(val(sh.r)) ? val(sh.r) : 0; if ([x, y, w, hh].every(Number.isFinite) && w > 0 && hh > 0) g.append(el("rect", { x: x - w / 2, y: -y - hh / 2, width: w, height: hh, rx: r, class: `w3-skshape-svg${sh.aux ? " w3-skaux" : ""}${sel}`, ...common })); }
    });
    // gewählte Linien („Linien wählen“) und ihre gemeinsame Ecke
    const se = this.skEdges;
    if (se && se.fid === f.id) {
      const sh = f.shapes.find((x) => x.id === se.sid);
      const pts = sh && this.skPolyPts(sh);
      if (pts) for (const e of se.edges) { const a = pts[e], b = pts[(e + 1) % pts.length]; g.append(el("line", { x1: a.u, y1: -a.v, x2: b.u, y2: -b.v, class: "w3-skedge-picked", ...extra })); }
      const c = this.skCorner(f);
      if (c && pts) g.append(el("circle", { cx: pts[c.index].u, cy: -pts[c.index].v, r: span * 0.02, class: "w3-skedge-corner" }));
    }
    const d = this.polyDraft;
    if (d && d.fid === f.id && d.pts.length) {
      const raw = [...d.pts, ...(this.skIn.cursor ? [this.skIn.cursor] : [])];
      const pts = d.kind === "curve" ? curvePoints(raw, false) : raw;
      g.append(el("polyline", { points: pts.map((q) => `${q.u},${-q.v}`).join(" "), class: "w3-skdraft", id: "w3-skdraft", ...extra }));
      g.append(el("circle", { cx: d.pts[0].u, cy: -d.pts[0].v, r: span * 0.012, class: "w3-skfirst", id: "w3-skfirst" }));
    }
  }

  /** Werkzeugknöpfe + Hinweise (Rechteck, Kreis, Kontur). */
  private toolButtons(f: SketchFeature): HTMLElement[] {
    const out: HTMLElement[] = [];
    const isBase = (f as unknown as Feature3D).type === "base";
    for (const [t, label] of [["rect", "Rechteck ziehen"], ["circle", "Kreis ziehen"], ["poly", "Kontur"], ["line", "Linie"], ["curve", "Kurve"], ["ngon", "Vieleck"], ["text", "Text"], ["edges", "Linien wählen"], ["cons", "Bedingungen"], ...(isBase || f.profileOnly ? [] : [["region", "Bereich wählen"] as const])] as const) {
      const b = h("button", { type: "button", id: `w3-sk-${t}`, "aria-pressed": String(this.sketchTool === t), text: label, title: t === "poly" ? "Kontur Punkt für Punkt anklicken; zum Schließen auf den ersten Punkt klicken" : t === "line" ? "Offene Linie oder Linienzug Punkt für Punkt, z. B. als Bahn, Rippe oder Drehachse; auf den letzten Punkt klicken = fertig" : t === "curve" ? "Weiche Kurve durch die angeklickten Punkte; auf den letzten Punkt klicken = fertig" : t === "cons" ? "Bedingungen und Maße: waagrecht, parallel, gleich, Tangente, Länge, Winkel …" : t === "ngon" ? "Regelmäßiges Vieleck: Eckenzahl wählen, von der Mitte aus aufziehen" : t === "text" ? "Text eintragen, Schrifthöhe wählen, dann auf die Fläche klicken" : t === "edges" ? "Zwei Linien anklicken, die sich in einer Ecke treffen – dann Radius oder Fase" : t === "region" ? "Bereich anklicken, der extrudiert werden soll (z. B. die Fläche um einen Kreis oder den Kreis selbst). Mit gedrückter Strg-Taste mehrere Bereiche." : "" });
      b.addEventListener("click", () => this.guardDraft(() => { this.sketchTool = t; this.skEdges = null; this.skEdgeOp = null; this.resetCon(); this.render(); }));
      out.push(b);
    }
    if (this.sketchTool === "ngon") {
      const n = h("input", { id: "w3-ngon-n", type: "number", min: "3", max: "64", step: "1", value: String(this.ngonN), "aria-label": "Anzahl Ecken", title: "Anzahl Ecken (3 bis 64)" }) as HTMLInputElement;
      n.addEventListener("change", () => {
        const k = Math.round(Number(n.value));
        if (!(k >= 3 && k <= 64)) { this.env.toast("Ein Vieleck braucht mindestens 3 Ecken (höchstens 64)."); n.value = String(this.ngonN); return; }
        this.ngonN = k;
        const sw = document.getElementById("w3-ngon-sw");
        if (sw) { sw.setAttribute("placeholder", k % 2 === 0 ? "SW mm" : "Inkreis Ø mm"); sw.setAttribute("aria-label", k % 2 === 0 ? "Schlüsselweite in mm" : "Inkreis-Durchmesser in mm"); }
      });
      const even = this.ngonN % 2 === 0;
      const sw = h("input", { id: "w3-ngon-sw", type: "text", inputmode: "decimal", autocomplete: "off", value: this.ngonSw, placeholder: even ? "SW mm" : "Inkreis Ø mm", "aria-label": even ? "Schlüsselweite in mm" : "Inkreis-Durchmesser in mm", title: "Optional: Maß eintragen, dann nur die Mitte anklicken" }) as HTMLInputElement;
      sw.addEventListener("input", () => { this.ngonSw = sw.value; });
      out.push(h("span", { class: "w3-poly-entry" }, h("label", { for: "w3-ngon-n", text: "Ecken" }), n, sw));
    }
    if (this.sketchTool === "text") {
      if (!textFont()) void loadTextFont().catch(() => this.env.toast("Die Schrift für den Text konnte nicht geladen werden."));
      const ts = h("input", { id: "w3-text-str", type: "text", autocomplete: "off", value: this.textStr, placeholder: "Text", "aria-label": "Text", maxlength: "200" }) as HTMLInputElement;
      ts.addEventListener("input", () => { this.textStr = ts.value; });
      const th = h("input", { id: "w3-text-h", type: "text", inputmode: "decimal", autocomplete: "off", value: this.textH, placeholder: "Höhe mm", "aria-label": "Schrifthöhe in mm", title: "Schrifthöhe = Höhe der Großbuchstaben in mm" }) as HTMLInputElement;
      th.addEventListener("input", () => { this.textH = th.value; });
      out.push(h("span", { class: "w3-poly-entry" }, ts, th));
    }
    if (this.sketchTool === "edges") {
      const ok = this.skCorner(f) !== null;
      for (const [op, label] of [["radius", "Radius"], ["chamfer", "Fase"]] as const) {
        const b = h("button", { type: "button", id: `w3-edge-${op}`, class: ok ? "rb-hot" : "", "aria-pressed": String(this.skEdgeOp === op), text: label }) as HTMLButtonElement;
        b.disabled = !ok;
        b.addEventListener("click", () => { this.skEdgeOp = op; this.render(); setTimeout(() => document.getElementById("w3-edge-size")?.focus(), 0); });
        out.push(b);
      }
      if (ok && this.skEdgeOp) {
        const inp = h("input", { id: "w3-edge-size", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: this.skEdgeOp === "radius" ? "Radius mm" : "Fase mm", "aria-label": this.skEdgeOp === "radius" ? "Radius in mm" : "Fase in mm" }) as HTMLInputElement;
        const go = h("button", { type: "button", class: "btn-create", id: "w3-edge-apply", text: "Setzen" });
        const run = () => this.applySkCorner(f, inp.value);
        go.addEventListener("click", run);
        inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); run(); } });
        out.push(h("span", { class: "w3-poly-entry" }, inp, go));
      }
    }
    const d = this.polyDraft;
    if (d && d.fid === f.id) {
      const cl = h("button", { type: "button", class: d.kind === "poly" ? "btn-create" : "", id: "w3-poly-close", text: d.kind === "poly" ? "Kontur schließen" : "Schließen" });
      cl.addEventListener("click", () => this.closeDraft());
      if (d.kind !== "poly") {
        const fin = h("button", { type: "button", class: "btn-create", id: "w3-line-done", text: d.kind === "curve" ? "Kurve fertig" : "Linie fertig" });
        fin.addEventListener("click", () => this.finishLine());
        out.push(fin);
      }
      const cx = h("button", { type: "button", id: "w3-poly-cancel", text: "Verwerfen" });
      cx.addEventListener("click", () => { this.polyDraft = null; this.render(); });
      // nächsten Punkt genau setzen: Länge (mm) und Winkel (0° = nach rechts, 90° = nach oben)
      const len = h("input", { id: "w3-poly-len", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "Länge mm", "aria-label": "Länge in mm" }) as HTMLInputElement;
      const ang = h("input", { id: "w3-poly-ang", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "Winkel °", "aria-label": "Winkel in Grad" }) as HTMLInputElement;
      const add = h("button", { type: "button", id: "w3-poly-add", text: "Punkt setzen", title: "Nächsten Eckpunkt über Länge und Winkel setzen (0° = nach rechts, 90° = nach oben)" });
      const go = () => {
        const L = Number(len.value.trim().replace(",", "."));
        const At = ang.value.trim().replace(",", ".").replace("°", "");
        const A = At === "" ? 0 : Number(At);
        if (!(L > 0)) { this.env.toast("Bitte eine Länge größer als 0 in mm eintragen."); len.focus(); return; }
        if (!Number.isFinite(A)) { this.env.toast("Bitte den Winkel als Zahl in Grad eintragen, z. B. 45."); ang.focus(); return; }
        const dd = this.polyDraft;
        const last = dd?.pts.at(-1);
        if (!dd || !last) return;
        const r = (v: number) => Math.round(v * 1000) / 1000;
        const np = { u: r(last.u + L * Math.cos((A * Math.PI) / 180)), v: r(last.v + L * Math.sin((A * Math.PI) / 180)) };
        if (dd.pts.length >= 3 && Math.hypot(np.u - dd.pts[0].u, np.v - dd.pts[0].v) < 1e-6) { this.closeDraft(); return; }
        dd.pts.push(np);
        this.render();
        setTimeout(() => document.getElementById("w3-poly-len")?.focus(), 0);
      };
      add.addEventListener("click", go);
      for (const i of [len, ang]) i.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); go(); } });
      out.push(cl, cx, h("span", { class: "w3-poly-entry" }, len, ang, add));
    }
    return out;
  }

  private toolHelp(f: SketchFeature): string {
    const d = this.polyDraft;
    if (this.sketchTool === "line" || this.sketchTool === "curve") return d && d.fid === f.id ? `${d.kind === "curve" ? "Kurve" : "Linie"}: ${d.pts.length} ${d.pts.length === 1 ? "Punkt" : "Punkte"} – weitere anklicken; auf den letzten Punkt klicken = fertig` : this.sketchTool === "curve" ? "Kurve: Punkte nacheinander anklicken, sie werden weich verbunden." : "Linie: Anfang und Ende anklicken, mit weiteren Punkten wird es ein Linienzug. Gut als Bahn, Rippe oder Drehachse.";
    if (this.sketchTool === "cons") return "Bedingungen: ein oder zwei Teile der Skizze antippen, dann oben die Bedingung wählen. Die Zeichen an den Linien lassen sich antippen und wieder lösen.";
    if (this.sketchTool === "poly") return d && d.fid === f.id ? `Kontur: ${d.pts.length} ${d.pts.length === 1 ? "Punkt" : "Punkte"} – weitere Punkte anklicken, zum Schließen auf den ersten Punkt (gelb) klicken` : "Kontur: Eckpunkte nacheinander anklicken (Raster 1 mm). Nur geschlossene Konturen ergeben einen Körper.";
    if (this.sketchTool === "edges") {
      const n = this.skEdges?.fid === f.id ? this.skEdges.edges.length : 0;
      return n < 2 ? `Linien wählen: ${n === 0 ? "zwei Linien" : "die zweite Linie"} anklicken, die sich in einer Ecke treffen.` : this.skCorner(f) ? "Ecke gewählt: „Radius“ oder „Fase“ wählen und das Maß eintragen. Beim Extrudieren entsteht die Kante gleich mit." : "Die beiden Linien treffen sich nicht in einer Ecke. Bitte zwei benachbarte Linien wählen.";
    }
    if (this.sketchTool === "region") return activeRegions(f).length ? `${activeRegions(f).length === 1 ? "1 Bereich" : `${activeRegions(f).length} Bereiche`} gewählt (orange). Anderen Bereich anklicken = wechseln, mit Strg = dazu oder weg. Danach „Fertig“ – dann kommt die Höhe.` : "Bereich wählen: in die Fläche oder in ein Element klicken – nur dieser Bereich wird extrudiert. Mit Strg mehrere.";
    if (this.sketchTool === "text") return "Text: Text und Schrifthöhe (Höhe der Großbuchstaben) eintragen, dann auf die Fläche klicken – dort beginnt die Grundlinie. Aufsetzen = erhaben, Ausschneiden = graviert.";
    if (this.sketchTool === "ngon") return `Vieleck (${this.ngonN} Ecken): von der Mitte aus aufziehen – Seite und ${this.ngonN % 2 === 0 ? "Schlüsselweite" : "Inkreis-Ø"} stehen dabei. Oder das Maß eintragen und nur die Mitte anklicken.`;
    if (this.sketchTool === "rect") return "Rechteck: von Ecke zu Ecke ziehen (Raster 1 mm). Maße danach genau eintragen.";
    if (this.sketchTool === "circle") return "Kreis: von der Mitte nach außen ziehen (Raster 1 mm). Maße danach genau eintragen.";
    return "Werkzeug wählen (Rechteck, Kreis oder Kontur) – je Wahl wird ein Element gezeichnet. Oder ein Element mit Maßen anlegen.";
  }

  /** Offene Linie bzw. Kurve übernehmen. */
  private finishLine(): boolean {
    const d = this.polyDraft;
    if (!d) return false;
    if (d.pts.length < 2) { this.env.toast("Eine Linie braucht mindestens 2 Punkte."); return false; }
    return this.takeDraft(false);
  }
  /** Entwurf schließen und als Kontur übernehmen. */
  private closeDraft(): boolean { return this.takeDraft(true); }
  private takeDraft(closed: boolean): boolean {
    const d = this.polyDraft;
    const f = d && this.model?.features.find((x) => x.id === d.fid) as SketchFeature | undefined;
    if (!d || !f) return false;
    if (closed && d.pts.length < 3) { this.env.toast("Eine Kontur braucht mindestens 3 Punkte."); return false; }
    const str = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
    this.polyDraft = null; this.skIn.cursor = null;
    // ein Element je Werkzeugwahl: für das nächste Element das Werkzeug neu wählen
    this.sketchTool = null;
    const q = makeSketchShape("poly");
    q.pts = d.pts.map((p) => ({ x: str(p.u), y: str(p.v) }));
    q.closed = closed;
    if (d.kind === "curve" && d.pts.length > 2) q.curve = true;
    this.skSel = { fid: f.id, sid: q.id };
    this.skLive = [];
    this.change(`${f.name}: ${d.kind === "curve" ? "Kurve" : closed ? "Kontur" : "Linie"} gezeichnet`, (mm) => {
      (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(JSON.parse(JSON.stringify(q)));
    });
    return true;
  }

  /** Offene Kontur? Erst nachfragen (schließen, verwerfen, weiterzeichnen), dann `next` ausführen. */
  guardDraft(next: () => void): void {
    const d = this.polyDraft;
    if (!d || d.pts.length < 2) { this.polyDraft = null; next(); return; }
    if (d.kind !== "poly") { if (this.finishLine()) next(); return; } // Linie und Kurve dürfen offen bleiben
    const box = this.polyAsk;
    const msg = h("p", { text: d.pts.length >= 3 ? `Die Kontur ist noch offen (${d.pts.length} Punkte). Nur geschlossene Konturen ergeben einen Körper.` : "Die Kontur ist noch offen und hat erst 2 Punkte. Für eine geschlossene Kontur sind mindestens 3 Punkte nötig." });
    const acts = h("div", { class: "edge-actions" });
    if (d.pts.length >= 3) {
      const c = h("button", { type: "button", class: "btn-create", id: "w3-ask-close", text: "Kontur schließen" });
      c.addEventListener("click", () => { box.hidden = true; if (this.closeDraft()) next(); });
      acts.append(c);
    }
    const x = h("button", { type: "button", id: "w3-ask-drop", text: "Verwerfen" });
    x.addEventListener("click", () => { box.hidden = true; this.polyDraft = null; next(); });
    const w = h("button", { type: "button", id: "w3-ask-keep", text: "Weiterzeichnen" });
    w.addEventListener("click", () => { box.hidden = true; this.render(); });
    acts.append(x, w);
    box.replaceChildren(h("strong", { text: "Kontur nicht geschlossen" }), msg, acts);
    box.hidden = false;
    (box.querySelector("button") as HTMLElement | null)?.focus();
  }

  /** Zeiger gedrückt (Skizzenkoordinaten p, Bildschirm px). */
  /** Zeiger gedrückt. Ohne Werkzeug: Element anklicken (Maße zeigen) und mit gedrückter Taste verschieben. Liefert true, wenn der Zeiger weiter verfolgt werden soll. */
  private skDown(f: SketchFeature, p: { u: number; v: number }, px: { x: number; y: number }, root: ParentNode): boolean {
    if (this.sketchTool === "edges") { this.pickSkEdge(f, p); return false; }
    if (this.sketchTool === "region") { this.pickRegion(f, p); return false; }
    if (this.sketchTool === "cons") { this.pickCon(f, p); return false; }
    if (!this.sketchTool) {
      const vals = this.last?.paramValues ?? {};
      const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
      const hit = hitShape(f.shapes.filter((x) => !x.ref), val, p, 6 * this.skUnitPx);
      this.skSel = hit ? { fid: f.id, sid: hit } : null;
      this.skMoveSt = hit ? { fid: f.id, sid: hit, from: p, du: 0, dv: 0 } : null;
      root.querySelectorAll(".w3-skshape-svg, .w3-skshape-open").forEach((e) => e.classList.toggle("is-sel", !!hit && e.getAttribute("data-sid") === hit));
      this.refreshDims();
      return !!hit;
    }
    this.skIn.start = p; this.skIn.px = px;
    return true;
  }

  /** Zeiger bewegt: Vorschau (Rechteck/Kreis beim Ziehen, Gummiband bei der Kontur). */
  private skMove(f: SketchFeature, p: { u: number; v: number }, root: ParentNode): void {
    const pv = root.querySelector(".w3-skpreview");
    const ms = this.skMoveSt;
    if (ms && ms.fid === f.id) {
      ms.du = p.u - ms.from.u; ms.dv = p.v - ms.from.v;
      root.querySelector(`[data-sid="${CSS.escape(ms.sid)}"]`)?.setAttribute("transform", `translate(${ms.du} ${-ms.dv})`);
      this.refreshDims();
      return;
    }
    if (this.penTool) {
      const d = this.polyDraft;
      if (!d || d.fid !== f.id) return;
      this.skIn.cursor = p;
      const dl = root.querySelector("#w3-skdraft");
      dl?.setAttribute("points", (d.kind === "curve" ? curvePoints([...d.pts, p], false) : [...d.pts, p]).map((q) => `${q.u},${-q.v}`).join(" "));
      this.skLive = segmentDims([...d.pts, p], false);
      // aktueller Winkel als Text in der Skizze am Mauszeiger (verändert das Layout nicht)
      const lp = d.pts.at(-1);
      const draftEl = root.querySelector("#w3-skdraft");
      if (draftEl && lp && (lp.u !== p.u || lp.v !== p.v)) {
        let an = root.querySelector<SVGTextElement>("#w3-skangle");
        if (!an) { an = document.createElementNS("http://www.w3.org/2000/svg", "text"); an.id = "w3-skangle"; an.setAttribute("class", "w3-skangle"); draftEl.parentNode?.append(an); }
        const deg = (((Math.atan2(p.v - lp.v, p.u - lp.u) * 180) / Math.PI) % 360 + 360) % 360;
        const k = this.skUnitPx;
        an.setAttribute("x", String(p.u + 12 * k)); an.setAttribute("y", String(-p.v + 22 * k)); an.setAttribute("font-size", String(12 * k));
        an.textContent = `∠ ${(Math.round(deg * 10) / 10).toLocaleString("de-DE")}°`;
      }
      this.refreshDims();
      return;
    }
    const a = this.skIn.start;
    if (!a || !pv) return;
    if (this.sketchTool === "ngon") {
      const sw = this.ngonDragSw(a, p);
      const pts = sw > 0 ? regularPolygon({ x: a.u, y: a.v }, this.ngonN, radiusFromFlats(this.ngonN, sw)) : [];
      pv.setAttribute("d", pts.length ? `M${pts.map((q) => `${q.x} ${-q.y}`).join("L")}Z` : "");
      let an = root.querySelector<SVGTextElement>("#w3-skangle");
      if (!an) { an = document.createElementNS("http://www.w3.org/2000/svg", "text"); an.id = "w3-skangle"; an.setAttribute("class", "w3-skangle"); pv.parentNode?.append(an); }
      const k = this.skUnitPx;
      an.setAttribute("x", String(p.u + 12 * k)); an.setAttribute("y", String(-p.v + 22 * k)); an.setAttribute("font-size", String(12 * k));
      const { side } = polygonSizes(this.ngonN, radiusFromFlats(this.ngonN, sw));
      an.textContent = sw > 0 ? `Seite ${fmt(side)} mm · ${this.ngonN % 2 === 0 ? "SW" : "Inkreis Ø"} ${fmt(sw)} mm` : "";
      return;
    }
    const s2 = this.dragShape(a, p);
    this.skLive = liveDims(s2, 22 * this.skUnitPx);
    this.refreshDims();
    pv.setAttribute("d", s2.kind === "circle" ? `M${s2.x - s2.d / 2} ${-s2.y}a${s2.d / 2} ${s2.d / 2} 0 1 0 ${s2.d} 0a${s2.d / 2} ${s2.d / 2} 0 1 0 ${-s2.d} 0` : `M${s2.x - s2.w / 2} ${-s2.y - s2.h / 2}h${s2.w}v${s2.h}h${-s2.w}z`);
  }

  /** Zeiger losgelassen: Element übernehmen bzw. Konturpunkt setzen. `unitPx` = mm je Bildschirmpixel. */
  private skUp(f: SketchFeature, p: { u: number; v: number }, px: { x: number; y: number }, unitPx: number, root: ParentNode): void {
    const ms = this.skMoveSt;
    if (ms) {
      this.skMoveSt = null;
      const sh = f.shapes.find((x) => x.id === ms.sid);
      const vals = this.last?.paramValues ?? {};
      const g = sh ? geoOf(sh, (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } }) : null;
      if (sh && g && (ms.du || ms.dv)) {
        const q = moveShape(sh, g, ms.du, ms.dv);
        this.change(`${f.name}: Element verschoben`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = ff.shapes.map((x) => (x.id === q.id ? q : x)); });
      } else this.render();
      return;
    }
    this.skLive = [];
    const a = this.skIn.start, apx = this.skIn.px;
    this.skIn.start = null; this.skIn.px = null;
    if (!a || !apx) return;
    const str = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
    if (this.penTool) {
      if (Math.hypot(px.x - apx.x, px.y - apx.y) > 6) return; // gezogen = Ansicht, kein Punkt
      const d = this.polyDraft && this.polyDraft.fid === f.id ? this.polyDraft : (this.polyDraft = { fid: f.id, kind: this.penTool, pts: [] });
      const first = d.pts[0];
      if (first && d.pts.length >= 3 && Math.hypot(a.u - first.u, a.v - first.v) <= Math.max(1, 8 * unitPx)) { this.closeDraft(); return; }
      const last = d.pts.at(-1);
      // Linie/Kurve: noch einmal auf den letzten Punkt = fertig
      if (d.kind !== "poly" && last && d.pts.length >= 2 && Math.hypot(a.u - last.u, a.v - last.v) <= Math.max(0.5, 8 * unitPx)) { this.finishLine(); return; }
      if (last && last.u === a.u && last.v === a.v) return;
      d.pts.push(a);
      this.skIn.cursor = null;
      this.render();
      return;
    }
    if (this.sketchTool === "text") {
      if (Math.hypot(px.x - apx.x, px.y - apx.y) > 6) return; // gezogen = Ansicht
      const t = this.textStr.replace(/\s+$/, "");
      const hs = this.textH.trim().replace(",", ".");
      const hh = Number(hs);
      if (!t.trim()) { this.env.toast("Bitte zuerst den Text eintragen."); document.getElementById("w3-text-str")?.focus(); return; }
      if (hs === "" || !(hh > 0)) { this.env.toast("Bitte die Schrifthöhe in mm eintragen (größer als 0)."); document.getElementById("w3-text-h")?.focus(); return; }
      this.sketchTool = null;
      const q = makeSketchShape("text");
      q.text = t; q.x = str(a.u); q.y = str(a.v); q.h = str(hh);
      this.skSel = { fid: f.id, sid: q.id };
      this.change(`${f.name}: Text „${t}“ gesetzt`, (mm) => {
        (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(JSON.parse(JSON.stringify(q)));
      });
      return;
    }
    if (this.sketchTool === "ngon") {
      root.querySelector(".w3-skpreview")?.setAttribute("d", "");
      root.querySelector("#w3-skangle")?.remove();
      let sw: number;
      if (Math.hypot(px.x - apx.x, px.y - apx.y) <= 6) {
        const t = this.ngonSw.trim().replace(",", ".");
        sw = Number(t);
        if (t === "" || !(sw > 0)) { this.env.toast(t === "" ? "Von der Mitte aus aufziehen – oder zuerst das Maß eintragen und dann die Mitte anklicken." : "Das Maß muss eine Zahl größer als 0 sein (mm)."); return; }
      } else sw = this.ngonDragSw(a, p);
      if (!(sw > 0)) { this.env.toast("Zum Zeichnen von der Mitte aus weiter aufziehen."); return; }
      const n = this.ngonN;
      const pts = regularPolygon({ x: a.u, y: a.v }, n, radiusFromFlats(n, sw));
      this.sketchTool = null;
      const q = makeSketchShape("poly");
      q.pts = pts.map((c) => ({ x: str(c.x), y: str(c.y) }));
      q.closed = true;
      this.skSel = { fid: f.id, sid: q.id };
      this.change(`${f.name}: Vieleck (${n} Ecken, ${n % 2 === 0 ? "SW" : "Inkreis Ø"} ${fmt(sw)}) gezeichnet`, (mm) => {
        (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(JSON.parse(JSON.stringify(q)));
      });
      return;
    }
    const s2 = this.dragShape(a, p);
    const ok = s2.kind === "circle" ? s2.d > 0 : s2.w > 0 && s2.h > 0;
    if (!ok) { root.querySelector(".w3-skpreview")?.setAttribute("d", ""); this.env.toast("Zum Zeichnen auf der Fläche ziehen (gedrückt halten und bewegen)."); return; }
    this.sketchTool = null;
    const q = makeSketchShape(s2.kind);
    q.x = str(s2.x); q.y = str(s2.y);
    if (s2.kind === "circle") q.d = str(s2.d); else { q.w = str(s2.w); q.h = str(s2.h); }
    // neues Element gleich markieren: seine Maße und Abstände stehen am Teil
    this.skSel = { fid: f.id, sid: q.id };
    this.change(`${f.name}: ${s2.kind === "circle" ? "Kreis" : "Rechteck"} gezeichnet`, (mm) => {
      (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.push(JSON.parse(JSON.stringify(q)));
    });
  }

  private numNow = (e: string): number => { try { return evalExpr(e, this.last?.paramValues ?? {}); } catch { return NaN; } };
  private resetCon(): void { this.con = { sel: [], type: null, value: "", edit: null, trial: null, msg: "" }; }
  /** Werkzeug „Bedingungen“: Teil der Skizze dazuwählen oder abwählen (höchstens zwei) */
  private pickCon(f: SketchFeature, p: UV): void {
    const c = this.con, r = hitRef(f.shapes, this.numNow, p, Math.max(0.6, 11 * this.skUnitPx));
    c.type = null; c.trial = null; c.msg = ""; c.edit = null;
    if (!r) c.sel = [];
    else {
      const i = c.sel.findIndex((q) => q.s === r.s && q.k === r.k && q.i === r.i);
      c.sel = i >= 0 ? c.sel.filter((_, k) => k !== i) : c.sel.length >= 2 ? [r] : [...c.sel, r];
    }
    this.render();
  }
  private conHost(f: SketchFeature) {
    return {
      shapes: f.shapes, list: f.constraints ?? [], num: this.numNow, state: this.con, render: () => this.render(), redraw: () => this.redrawShapes(f),
      apply: (label: string, list: NonNullable<SketchFeature["constraints"]>, shapes: SketchShape[]) => {
        this.con.trial = null;
        this.change(`${f.name}: ${label}`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = shapes; if (list.length) ff.constraints = list; else delete ff.constraints; });
      },
    };
  }
  /** nur die Elemente in der Skizze neu zeichnen (Vorschau einer Bedingung beim Eintippen) */
  private redrawShapes(f: SketchFeature): void {
    const g = this.skLayer.querySelector("#w3-skshapes"), ext = this.faceExtent(f);
    if (!g || !ext) return;
    g.replaceChildren();
    const el = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
    this.drawShapes(g, this.con.trial ? { ...f, shapes: this.con.trial } : f, el, { "vector-effect": "non-scaling-stroke" }, Math.max(ext.u1 - ext.u0, ext.v1 - ext.v0));
    this.refreshDims();
  }

  /** Schlüsselweite beim Aufziehen: auf ganze mm gerundet (wie das 1-mm-Raster). */
  private ngonDragSw(a: { u: number; v: number }, b: { u: number; v: number }): number {
    return Math.round(2 * Math.hypot(b.u - a.u, b.v - a.v) * Math.cos(Math.PI / this.ngonN));
  }

  private dragShape(a: { u: number; v: number }, b: { u: number; v: number }) {
    return this.sketchTool === "circle"
      ? { kind: "circle" as const, x: a.u, y: a.v, d: 2 * Math.round(Math.hypot(b.u - a.u, b.v - a.v)), w: 0, h: 0 }
      : { kind: "rect" as const, x: (a.u + b.u) / 2, y: (a.v + b.v) / 2, w: Math.abs(b.u - a.u), h: Math.abs(b.v - a.v), d: 0 };
  }

  /** Zeichenfläche der Flächenskizze: Fläche des Grundkörpers, Elemente, Rechteck/Kreis aufziehen. */
  private sketchCanvas(f: SketchFeature): HTMLElement {
    const wrap = h("div", { class: "w3-sketch" });
    wrap.append(h("div", { class: "w3-sktools", role: "toolbar", "aria-label": "Skizzenwerkzeuge" }, ...this.toolButtons(f)));
    const ext = this.faceExtent(f);
    if (!ext) { wrap.append(h("p", { class: "help", text: "Fläche wird berechnet …" })); return wrap; }
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    let { u0, u1, v0, v1 } = ext;
    const grow = (x: number, y: number, rx = 0, ry = 0) => { if ([x, y, rx, ry].every(Number.isFinite)) { u0 = Math.min(u0, x - rx); u1 = Math.max(u1, x + rx); v0 = Math.min(v0, y - ry); v1 = Math.max(v1, y + ry); } };
    for (const sh of f.shapes) {
      if (sh.kind === "poly") for (const q of sh.pts ?? []) grow(val(q.x), val(q.y));
      else grow(val(sh.x), val(sh.y), sh.kind === "circle" ? val(sh.d) / 2 : val(sh.w) / 2, sh.kind === "circle" ? val(sh.d) / 2 : val(sh.h) / 2);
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
    const isBase = (f as unknown as Feature3D).type === "base";
    if (!isBase) svg.append(el("rect", { x: ext.u0, y: -ext.v1, width: ext.u1 - ext.u0, height: ext.v1 - ext.v0, class: "w3-skface", "stroke-width": sw * 1.5 }));
    else {
      // Grundebene: Raster alle 10 mm
      const g: string[] = [];
      for (let x = Math.floor((u0 - pad) / 10) * 10; x <= u1 + pad; x += 10) g.push(`M${x} ${-(v1 + pad)}V${-(v0 - pad)}`);
      for (let y = Math.floor((v0 - pad) / 10) * 10; y <= v1 + pad; y += 10) g.push(`M${u0 - pad} ${-y}H${u1 + pad}`);
      svg.append(el("path", { d: g.join(""), class: "w3-skgrid", "stroke-width": sw * 0.6 }));
    }
    svg.append(el("path", { d: `M${-pad / 2} 0H${pad / 2}M0 ${-pad / 2}V${pad / 2}`, class: "w3-skorigin", "stroke-width": sw }));
    const lab = el("text", { x: ext.u0, y: -ext.v1 - pad * 0.25, class: "w3-sklabel", "font-size": pad * 0.45 });
    lab.textContent = isBase ? "Grundebene (Raster 10 mm, Nullpunkt = Kreuz)" : `${sketchPlaneLabel(f)} ${fmt(ext.u1 - ext.u0)} × ${fmt(ext.v1 - ext.v0)} mm`;
    svg.append(lab);
    this.drawShapes(svg, f, el, { "stroke-width": sw * 1.5 }, Math.max(u1 - u0, v1 - v0));
    if (this.sketchHint && this.sketchHint.face === f.face && (this.sketchHint.plane ?? "") === (f.plane ?? "")) svg.append(el("circle", { cx: this.sketchHint.u, cy: -this.sketchHint.v, r: sw * 4, class: "w3-skhint" }));
    svg.append(el("path", { class: "w3-skpreview", "stroke-width": sw * 1.5, d: "" }));
    // Rechteck über zwei Ecken, Kreis über Mitte und Radius, Kontur Punkt für Punkt (1-mm-Raster)
    const toLocal = (ev: PointerEvent) => {
      const m = svg.getScreenCTM();
      if (!m) return null;
      const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
      return { u: Math.round(pt.x), v: Math.round(-pt.y) };
    };
    const unitPx = () => { const m = svg.getScreenCTM(); return m ? 1 / Math.hypot(m.a, m.b) : 1; };
    svg.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 || (ev.target as Element).closest?.(".dimx")) return;
      this.skCtrl = ev.ctrlKey || ev.metaKey;
      const p = toLocal(ev);
      if (!p) return;
      this.skUnitPx = unitPx();
      if (!this.skDown(f, p, { x: ev.clientX, y: ev.clientY }, svg)) return;
      svg.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    svg.addEventListener("pointermove", (ev) => { if (!this.sketchTool && !this.skMoveSt) return; const p = toLocal(ev); if (p) { this.skUnitPx = unitPx(); this.skMove(f, p, svg); } });
    svg.addEventListener("pointerup", (ev) => { const p = toLocal(ev); if (p) this.skUp(f, p, { x: ev.clientX, y: ev.clientY }, unitPx(), svg); });
    svg.append(el("g", { id: "w3-skdims-p", class: "w3-skdims" }));
    requestAnimationFrame(() => this.refreshDims());
    svg.addEventListener("dblclick", () => { if (this.penTool && this.polyDraft) this.guardDraft(() => this.render()); });
    wrap.append(svg, h("p", { class: "help", id: "w3-sk-help", text: this.toolHelp(f) }));
    return wrap;
  }

  /* ---------------- Skizze direkt auf dem Bauteil ---------------- */

  /** Gewählte Flächenskizze (nur fertiges Teil, nicht beim Messen) – dann wird auf dem Bauteil gezeichnet. */
  activeSketch(): SketchFeature | null {
    if (this.measure.on || !this.isOpen) return null;
    if (this.preview) {
      // neues Teil: Grundskizze direkt im Raster der 3D-Ansicht (wie jede andere Skizze)
      const b = this.preview.features[0] as Extract<Feature3D, { type: "base" }> | undefined;
      return this.selected === "wizard" && !this.wizardSketchDone && b?.mode === "sketch" ? (b as unknown as SketchFeature) : null;
    }
    const f = this.env.editor.project.model3d?.features.find((x) => x.id === this.selected);
    return f && f.type === "sketch" && !f.suppressed ? f : null;
  }

  /** Skizzenebene neu aufbauen (Elemente, Raster, Werkzeuge) und Ansicht sperren/freigeben. */
  private updateSketchLayer(): void {
    const f = this.activeSketch();
    const fr = f ? this.frameOf(f) : null;
    const ext = f ? this.faceExtent(f) : null;
    const isBase = (f as unknown as Feature3D | null)?.type === "base";
    this.viewer?.setExtraBounds(isBase && ext ? [[ext.u0, ext.v0, 0], [ext.u1, ext.v1, 0]] : null);
    if (!f || !fr || !ext) {
      this.skLayer.hidden = true; this.skLayer.replaceChildren(); this.skActiveId = null; this.skMatrix = null;
      this.viewer?.setSketchMode(false);
      return;
    }
    const entering = this.skActiveId !== f.id;
    this.skActiveId = f.id;
    this.viewer?.setSketchMode(true);
    if (entering) { this.resetCon(); if (!this.sketchTool) this.sketchTool = "rect"; this.skSel = null; this.lookAtSketch(f); }
    const NS = "http://www.w3.org/2000/svg";
    const el = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
    const svg = el("svg", { class: "w3-sksvg-part", id: "w3-sksvg" }) as SVGSVGElement;
    const g = el("g", { id: "w3-skg" });
    svg.append(g, el("g", { id: "w3-skcons", class: "w3-skcons" }), el("g", { id: "w3-skdims", class: "w3-skdims" }));
    const ns = { "vector-effect": "non-scaling-stroke" };
    // Zeichenfeld = Fläche des Teils, mit 10-mm-Raster
    g.append(el("rect", { x: ext.u0, y: -ext.v1, width: ext.u1 - ext.u0, height: ext.v1 - ext.v0, class: isBase ? "w3-skface-part w3-skbase-part" : "w3-skface-part", ...ns }));
    const gr: string[] = [];
    for (let x = Math.ceil(ext.u0 / 10) * 10; x <= ext.u1 + 1e-9; x += 10) gr.push(`M${x} ${-ext.v1}V${-ext.v0}`);
    for (let y = Math.ceil(ext.v0 / 10) * 10; y <= ext.v1 + 1e-9; y += 10) gr.push(`M${ext.u0} ${-y}H${ext.u1}`);
    g.append(el("path", { d: gr.join(""), class: "w3-skgrid-part", ...ns }));
    const span = Math.max(ext.u1 - ext.u0, ext.v1 - ext.v0);
    g.append(el("path", { d: `M${-span * 0.04} 0H${span * 0.04}M0 ${-span * 0.04}V${span * 0.04}`, class: "w3-skorigin", ...ns }));
    if (this.skShowEdges) {
      const refs = this.skRefLines(f);
      g.append(el("path", { d: refs.map((q) => `M${q.a.u} ${-q.a.v}L${q.b.u} ${-q.b.v}`).join(""), class: "w3-skref", id: "w3-skrefs", "data-count": refs.length, ...ns }));
    }
    const sg = el("g", { id: "w3-skshapes" });
    g.append(sg);
    this.drawShapes(sg, this.con.trial ? { ...f, shapes: this.con.trial } : f, el, ns, span);
    if (this.sketchHint && this.sketchHint.face === f.face && (this.sketchHint.plane ?? "") === (f.plane ?? "")) g.append(el("circle", { cx: this.sketchHint.u, cy: -this.sketchHint.v, r: span * 0.01, class: "w3-skhint" }));
    g.append(el("path", { class: "w3-skpreview", id: "w3-skpreview", d: "", ...ns }));
    // Werkzeugleiste oben links auf der Ansicht
    const bar = h("div", { class: "w3-skbar", role: "toolbar", "aria-label": "Skizze auf dem Bauteil" });
    // Werkzeuge in einer eigenen Reihe: am Handy eine wischbare Zeile (sonst verdeckt die Leiste die halbe Ansicht)
    const parts = this.toolButtons(f), isTool = (x: HTMLElement) => x.matches("button[id^='w3-sk-']");
    const row = h("span", { class: "w3-skrow" }, ...parts.filter(isTool));
    const oldRow = this.skLayer.querySelector<HTMLElement>(".w3-skrow"), rowX = oldRow?.scrollLeft ?? 0;
    bar.append(h("strong", { text: `${f.name}` }), row, ...parts.filter((x) => !isTool(x)));
    const refBtn = (id: string, text: string) => {
      const b = h("button", { type: "button", id, class: this.skShowEdges ? "" : "rb-hot", "aria-pressed": String(this.skShowEdges), text, title: "Rand der Fläche in die Skizze übernehmen: Danach „Bereich wählen“ – z. B. die Fläche um einen Kreis oder den Kreis selbst extrudieren. Die Kanten dienen auch als Bezug für Abstände. Nochmals klicken = wieder entfernen." });
      b.addEventListener("click", () => this.toggleTakeEdges(f));
      return b;
    };
    if (!isBase) bar.append(refBtn("w3-sk-refs", "Kanten übernehmen"));
    const done = h("button", { type: "button", class: "btn-create", id: "w3-sk-done", text: "Fertig", title: "Skizze verlassen – danach kann das Teil wieder gedreht werden" });
    done.addEventListener("click", () => this.leaveSketch());
    bar.append(done, h("span", { class: "w3-skbar-help", id: "w3-sk-help", text: `${this.toolHelp(f)} · Mausrad = Zoomen · rechte Maustaste = Verschieben` }));
    // Maß-Leiste: gewähltes Element mit seinen aktuellen Maßen (vorbelegt, änderbar)
    const selSh = this.skSel?.fid === f.id ? f.shapes.find((x) => x.id === this.skSel!.sid) : undefined;
    const vals0 = this.last?.paramValues ?? {};
    const selG = selSh ? geoOf(selSh, (e: string) => { try { return evalExpr(e, vals0); } catch { return NaN; } }) : null;
    if (this.sketchTool === "cons") bar.append(conBar(this.conHost(f)));
    else if (selSh && selG) {
      const kindName = { rect: "Rechteck", circle: "Kreis", poly: selSh.closed ? "Kontur" : "Linienzug", text: "Text", ngon: "Vieleck" } as Record<string, string>;
      bar.append(this.dimBar({ key: `${f.id}|${selSh.id}`, title: `Maße ${kindName[selSh.kind] ?? "Element"}:`, sh: selSh, g: selG, refs: isBase ? [] : this.skRefLines(f),
        apply: (q, label) => this.change(`${f.name}: ${label}`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as unknown as SketchFeature; ff.shapes = ff.shapes.map((x) => (x.id === q.id ? q : x)); }) }));
      bar.append(this.shapeOptions(f, selSh));
    } else if (f.shapes.length) {
      bar.append(h("div", { class: "w3-dimbar w3-dimbar-hint", id: "w3-dimbar-hint", text: "Element antippen: oben erscheinen seine Maße zum Ändern (Größe und Abstand zu Kante oder Nullpunkt)." }));
    }
    // kleine Leiste an der Maus (gleiche Werkzeuge, folgt dem Zeiger)
    const mini = h("div", { class: "w3-skmini", id: "w3-skmini", role: "toolbar", "aria-label": "Skizzenwerkzeuge an der Maus" });
    const icon: Record<string, string> = { rect: "▭", circle: "○", poly: "⬠", line: "╱", curve: "∿", ngon: "⬡", text: "T" };
    for (const [t, label] of [["rect", "Rechteck ziehen"], ["circle", "Kreis ziehen"], ["poly", "Kontur"], ["line", "Linie"], ["curve", "Kurve"], ["ngon", "Vieleck"], ["text", "Text"]] as const) {
      const b = h("button", { type: "button", id: `w3-mini-${t}`, "aria-pressed": String(this.sketchTool === t), title: label, "aria-label": label }, h("span", { class: "w3-mini-ic", text: icon[t] }), ["line", "curve", "ngon", "text"].includes(t) ? "" : h("span", { text: label.replace(" ziehen", "") }));
      b.addEventListener("click", () => this.guardDraft(() => { this.sketchTool = t; this.render(); }));
      mini.append(b);
    }
    if (this.polyDraft && this.polyDraft.fid === f.id) {
      const cl = h("button", { type: "button", class: "btn-create", id: "w3-mini-close", text: "Schließen", title: "Kontur schließen" });
      cl.addEventListener("click", () => this.closeDraft());
      mini.append(cl);
    }
    if (!isBase) mini.append(refBtn("w3-mini-refs", "Kanten"));
    const md = h("button", { type: "button", class: "btn-create", id: "w3-mini-done", text: "Fertig", title: "Skizze verlassen" });
    md.addEventListener("click", () => this.leaveSketch());
    mini.append(md);
    if (this.miniPos) { mini.style.left = `${this.miniPos.x}px`; mini.style.top = `${this.miniPos.y}px`; } else mini.hidden = true;
    // bei Bedingungen, Linie und Kurve wird direkt nebenan weitergeklickt – die kleine Leiste läge unter dem nächsten Punkt
    if (this.sketchTool === "cons" || (this.polyDraft?.fid === f.id && this.polyDraft.kind && this.polyDraft.kind !== "poly")) mini.classList.add("is-off");
    this.keepFocus(this.skLayer, () => this.skLayer.replaceChildren(svg, bar, mini));
    this.skLayer.hidden = false;
    if (row.scrollWidth > row.clientWidth) {
      row.scrollLeft = rowX;
      const on = row.querySelector<HTMLElement>("[aria-pressed='true']");
      if (on && (on.offsetLeft < row.scrollLeft || on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = on.offsetLeft - 24;
    }
    this.placeSketch();
  }

  /** Gewähltes Element: Hilfslinie (gibt keinen Körper) und bei Linienzügen gerade/weich */
  private shapeOptions(f: SketchFeature, sh: SketchShape): HTMLElement {
    const box = h("span", { class: "w3-skopts" });
    const set = (label: string, fn: (q: SketchShape) => void) => this.change(`${f.name}: ${label}`, (mm) => { const q = (mm.features.find((x) => x.id === f.id) as SketchFeature).shapes.find((x) => x.id === sh.id); if (q) fn(q); });
    const btn = (id: string, text: string, on: boolean, title: string, fn: () => void) => { const b = h("button", { type: "button", id, "aria-pressed": String(on), text, title }); b.addEventListener("click", fn); box.append(b); };
    if (sh.kind !== "text") btn("w3-sk-aux", "Hilfslinie", !!sh.aux, "Hilfslinie: ergibt keinen Körper, dient als Drehachse oder Bezug", () => set(sh.aux ? "keine Hilfslinie" : "Hilfslinie", (q) => { if (q.aux) delete q.aux; else q.aux = true; }));
    if (sh.kind === "poly" && (sh.pts?.length ?? 0) > 2 && !sh.corners?.some(Boolean)) btn("w3-sk-soft", "Weiche Kurve", !!sh.curve, "Punkte weich statt gerade verbinden", () => set(sh.curve ? "gerade Linien" : "weiche Kurve", (q) => { if (q.curve) delete q.curve; else q.curve = true; }));
    btn("w3-sk-del", "Löschen", false, "Element löschen", () => { this.skSel = null; this.change(`${f.name}: Element löschen`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = ff.shapes.filter((x) => x.id !== sh.id); }); });
    return box;
  }

  /* ---------------- Bohrung/Tasche auf der Fläche setzen ---------------- */

  /** Gewählte Bohrung oder Tasche, die auf einer Fläche sitzt */
  activePlaced(): Extract<Feature3D, { type: "hole" | "pocket" }> | null {
    if (this.preview || this.measure.on || !this.isOpen) return null;
    const f = this.env.editor.project.model3d?.features.find((x) => x.id === this.selected);
    return f && (f.type === "hole" || f.type === "pocket") && f.at && !f.suppressed ? f : null;
  }
  /** Fläche als Skizze ausgedrückt (für Lage, Bereich und Kanten) */
  private placeSketchOf(f: Extract<Feature3D, { type: "hole" | "pocket" }>): SketchFeature {
    return { id: `pl-${f.id}`, name: f.name, type: "sketch", face: f.at!.face, level: f.at!.level, plane: f.at!.plane, planeLabel: f.at!.planeLabel, shapes: [], operation: "cut", height: "", through: false } as SketchFeature;
  }
  /** Bohrung als Kreis, Tasche als Rechteck (Mitte) – für Maße zu den Kanten */
  private placedShape(f: Extract<Feature3D, { type: "hole" | "pocket" }>): { sh: SketchShape; ok: boolean } {
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    const x = val(f.x), y = val(f.y);
    const sh = makeSketchShape(f.type === "hole" ? "circle" : "rect");
    sh.id = f.id;
    if (f.type === "hole") { const d = val(f.diameter); sh.x = String(x); sh.y = String(y); sh.d = String(d > 0 ? d : 2); return { sh, ok: d > 0 }; }
    const w = val(f.width), l = val(f.length);
    const ww = w > 0 ? w : 0.001, ll = l > 0 ? l : 0.001;
    sh.x = String(x + ww / 2); sh.y = String(y + ll / 2); sh.w = String(ww); sh.h = String(ll);
    return { sh, ok: w > 0 && l > 0 };
  }
  /** Angetippten Punkt übernehmen, wenn er auf der Fläche der Bohrung/Tasche liegt */
  private placeAt(f: Extract<Feature3D, { type: "hole" | "pocket" }>, p: [number, number, number], n: [number, number, number]): boolean {
    const fr = this.frameOf(this.placeSketchOf(f));
    if (!fr) return false;
    const N = fr.normal, d = [p[0] - fr.origin[0], p[1] - fr.origin[1], p[2] - fr.origin[2]];
    if (Math.abs(d[0] * N[0] + d[1] * N[1] + d[2] * N[2]) > 0.05 || n[0] * N[0] + n[1] * N[1] + n[2] * N[2] < 0.999) return false;
    const u = d[0] * fr.xDir[0] + d[1] * fr.xDir[1] + d[2] * fr.xDir[2], v = d[0] * fr.yDir[0] + d[1] * fr.yDir[1] + d[2] * fr.yDir[2];
    const ru = Math.round(u), rv = Math.round(v);
    this.change(`${f.name}: an x ${ru} / y ${rv} gesetzt`, (mm) => { const x = mm.features.find((q) => q.id === f.id) as typeof f; x.x = String(ru); x.y = String(rv); });
    return true;
  }
  /* ---------------- Bohrung im Winkel ---------------- */
  private updateTiltWin(): void {
    const f = this.activePlaced();
    if (!f || f.type !== "hole" || this.activeSketch() || this.patWiz || this.tiltClosed.has(f.id)) {
      this.tiltWin.hidden = true; this.tiltPick = null; this.tiltKey = ""; return;
    }
    if (!this.tiltDraft || this.tiltDraft.fid !== f.id) {
      const t = f.tilt;
      this.tiltDraft = { fid: f.id, on: !!t, ref: t?.ref ?? null, dir: t?.dir ?? null, label: t ? (t.ref === "edge" ? "gespeicherte Kante" : "gespeicherte Fläche") : "", angle: t?.angle ?? "", flip: !!t?.flip, msg: "" };
      this.tiltPick = null;
    }
    const d = this.tiltDraft;
    const key = JSON.stringify([d, this.tiltPick, f.tilt ?? null]);
    if (!this.tiltPos) {
      // links im Drittel, unter der Leiste „Bohrung setzen“ (damit ihre Maße frei bleiben)
      const r = this.viewHost.getBoundingClientRect();
      const bar = this.viewHost.querySelector("#w3-plbar")?.getBoundingClientRect();
      this.tiltPos = { x: Math.max(8, Math.round(r.width * 0.03)), y: bar && bar.height ? Math.round(bar.bottom - r.top + 12) : 64 };
    }
    this.tiltWin.style.left = `${this.tiltPos.x}px`; this.tiltWin.style.top = `${this.tiltPos.y}px`;
    this.tiltWin.hidden = false;
    if (key === this.tiltKey) return;
    this.tiltKey = key;
    const a = document.activeElement as HTMLInputElement | null;
    const fid = a && this.tiltWin.contains(a) ? a.id : "";
    const head = h("div", { class: "w3-pw-head" }, h("strong", { text: `Bohrung im Winkel – ${f.name}` }));
    head.title = "Zum Verschieben hier gedrückt halten und ziehen";
    head.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "mouse" || (ev.target as Element).closest("button")) return; // Finger: nur am Griff (dragPopups)
      ev.preventDefault();
      const sx = ev.clientX, sy = ev.clientY, p0 = { ...this.tiltPos! };
      const r = this.viewHost.getBoundingClientRect();
      const mv = (e: PointerEvent) => {
        this.tiltPos = { x: Math.max(0, Math.min(r.width - 120, p0.x + e.clientX - sx)), y: Math.max(0, Math.min(r.height - 40, p0.y + e.clientY - sy)) };
        this.tiltWin.style.left = `${this.tiltPos.x}px`; this.tiltWin.style.top = `${this.tiltPos.y}px`;
      };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    });
    const x = h("button", { type: "button", class: "w3-pw-x", id: "w3-tilt-close", text: "×", title: "Fenster schließen (Bohrung bleibt, wie sie ist)", "aria-label": "Schließen" });
    x.addEventListener("click", () => { this.tiltClosed.add(f.id); this.tiltPick = null; this.render(); });
    head.append(x);
    const on = h("input", { type: "checkbox", id: "w3-tilt-on" }) as HTMLInputElement;
    on.checked = d.on;
    on.addEventListener("change", () => {
      d.on = on.checked; d.msg = "";
      if (!on.checked) { this.tiltPick = null; if (f.tilt) this.change(`${f.name}: wieder senkrecht`, (m) => { const q = m.features.find((y) => y.id === f.id) as typeof f; q.tilt = null; }); }
      this.render();
    });
    const body = h("div", { class: "w3-pw-body" }, h("label", { class: "toggle w3-tilt-on" }, on, " Bohrung in Winkel"));
    if (!d.on) body.append(h("p", { class: "w3-pw-note", text: "Haken setzen, dann eine Kante oder Fläche als Bezug antippen und den Winkel eintragen. Die Bohrung beginnt an ihrem gesetzten Punkt." }));
    else {
      const pickBtn = (id: string, kind: "edge" | "face", text: string) => {
        const b = h("button", { type: "button", id, class: this.tiltPick === kind || (!this.tiltPick && d.ref === kind) ? "is-on" : "", text });
        b.addEventListener("click", () => { this.tiltPick = this.tiltPick === kind ? null : kind; d.msg = ""; this.render(); });
        return b;
      };
      body.append(h("div", { class: "w3-pw-label", text: "1. Bezug wählen" }),
        h("div", { class: "w3-pw-row" }, pickBtn("w3-tilt-edge", "edge", "Kante"), pickBtn("w3-tilt-face", "face", "Fläche")),
        h("p", { class: "w3-pw-note", id: "w3-tilt-ref", text: this.tiltPick ? `Jetzt eine ${this.tiltPick === "edge" ? "gerade Kante" : "Fläche"} am Teil antippen …` : d.ref ? `Bezug: ${d.label}` : "Noch kein Bezug gewählt." }));
      const ang = h("input", { id: "w3-tilt-angle", inputmode: "decimal", autocomplete: "off", value: d.angle, placeholder: d.ref === "face" ? "0 = senkrecht" : "90 = senkrecht", "aria-label": "Winkel in Grad" }) as HTMLInputElement;
      ang.addEventListener("input", () => { d.angle = ang.value; });
      const flip = h("input", { type: "checkbox", id: "w3-tilt-flip" }) as HTMLInputElement;
      flip.checked = d.flip;
      flip.addEventListener("change", () => { d.flip = flip.checked; });
      const ok = h("button", { type: "button", id: "w3-tilt-ok", class: "btn-create", text: "Übernehmen" });
      const apply = () => {
        const fr = this.frameOf(this.placeSketchOf(f));
        if (!d.ref || !d.dir) { d.msg = "Bitte zuerst eine Kante oder Fläche als Bezug antippen."; this.render(); return; }
        let av = NaN;
        try { av = evalExpr(d.angle.trim(), this.last?.paramValues ?? {}); } catch { av = NaN; }
        if (!d.angle.trim() || !Number.isFinite(av)) { d.msg = "Bitte den Winkel in Grad eintragen."; this.render(); return; }
        const r = fr ? tiltedDrillDir(fr.normal, { ref: d.ref, dir: d.dir, flip: d.flip }, av) : "Fläche der Bohrung nicht gefunden.";
        if (typeof r === "string") { d.msg = r; this.render(); return; }
        d.msg = "";
        const t = { angle: d.angle.trim(), ref: d.ref, dir: d.dir, label: d.ref === "edge" ? "Kante" : "Fläche", ...(d.flip ? { flip: true } : {}) };
        this.change(`${f.name}: im Winkel ${d.angle.trim()}° zur ${t.label}`, (m) => { const q = m.features.find((y) => y.id === f.id) as typeof f; q.tilt = t; });
        this.env.toast(`Bohrung im Winkel ${d.angle.trim()}° zur ${t.label} – sie beginnt am gesetzten Punkt.`);
      };
      ok.addEventListener("click", apply);
      ang.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
      body.append(h("div", { class: "w3-pw-label", text: `2. Winkel zur ${d.ref === "face" ? "Fläche" : "Kante"} (°)` }),
        h("div", { class: "w3-pw-row" }, ang, h("label", { class: "toggle" }, flip, " andere Richtung")),
        h("p", { class: "w3-pw-note", text: d.ref === "face" ? "0° = senkrecht in die Fläche (bei einer Seitenfläche als Bezug)." : "90° = senkrecht in die Fläche, kleiner kippt zur Kante hin." }));
      if (d.msg) body.append(h("p", { class: "w3-pw-info w3-tilt-msg", id: "w3-tilt-msg", text: d.msg }));
      body.append(h("div", { class: "w3-pw-row w3-pw-nav" }, ok));
    }
    this.tiltWin.replaceChildren(head, body);
    if (fid) { const n = this.tiltWin.querySelector<HTMLInputElement>(`#${fid}`); if (n) { n.focus(); if (n.type !== "checkbox") n.setSelectionRange?.(n.value.length, n.value.length); } }
  }

  private updatePlaceLayer(): void {
    const f = this.activePlaced();
    const ps = f ? this.placeSketchOf(f) : null;
    const ext = ps ? this.faceExtent(ps) : null;
    if (!f || !ps || !ext || this.activeSketch()) { this.plLayer.hidden = true; this.plLayer.replaceChildren(); this.plMatrix = null; return; }
    const NS = "http://www.w3.org/2000/svg";
    const el = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
    const svg = el("svg", { class: "w3-sksvg-part", id: "w3-plsvg" }) as SVGSVGElement;
    const g = el("g", { id: "w3-plg" });
    const ns = { "vector-effect": "non-scaling-stroke" };
    g.append(el("rect", { x: ext.u0, y: -ext.v1, width: ext.u1 - ext.u0, height: ext.v1 - ext.v0, class: "w3-plface", ...ns }));
    const refs = this.placeRefs(f, ps);
    g.append(el("path", { d: refs.map((q) => `M${q.a.u} ${-q.a.v}L${q.b.u} ${-q.b.v}`).join(""), class: "w3-skref", id: "w3-plrefs", "data-count": refs.length, ...ns }));
    const { sh } = this.placedShape(f);
    const shapeEl = f.type === "hole"
      ? el("circle", { cx: Number(sh.x), cy: -Number(sh.y), r: Number(sh.d) / 2, class: "w3-plshape", id: "w3-plshape", ...ns })
      : el("rect", { x: Number(sh.x) - Number(sh.w) / 2, y: -Number(sh.y) - Number(sh.h) / 2, width: Number(sh.w), height: Number(sh.h), class: "w3-plshape", id: "w3-plshape", ...ns });
    const mark = el("g", { id: "w3-plmove" });
    const span = Math.max(ext.u1 - ext.u0, ext.v1 - ext.v0);
    const c = span * 0.03;
    mark.append(shapeEl, el("path", { d: `M${Number(sh.x) - c} ${-Number(sh.y)}H${Number(sh.x) + c}M${Number(sh.x)} ${-Number(sh.y) - c}V${-Number(sh.y) + c}`, class: "w3-plcross", ...ns }));
    g.append(mark);
    svg.append(g, el("g", { id: "w3-pldims", class: "w3-skdims" }));
    shapeEl.addEventListener("pointerdown", (ev) => {
      const e = ev as PointerEvent;
      if (e.button !== 0 || !this.plMatrix) return;
      e.preventDefault(); e.stopPropagation();
      const q = this.plMatrix.inverse().transformPoint(new DOMPoint(e.clientX - this.viewHost.getBoundingClientRect().left, e.clientY - this.viewHost.getBoundingClientRect().top));
      this.plDrag = { fid: f.id, id: e.pointerId, start: { u: q.x, v: -q.y }, du: 0, dv: 0 };
      (shapeEl as Element).setPointerCapture(e.pointerId);
    });
    shapeEl.addEventListener("pointermove", (ev) => {
      const e = ev as PointerEvent, dr = this.plDrag;
      if (!dr || dr.id !== e.pointerId || !this.plMatrix) return;
      const q = this.plMatrix.inverse().transformPoint(new DOMPoint(e.clientX - this.viewHost.getBoundingClientRect().left, e.clientY - this.viewHost.getBoundingClientRect().top));
      dr.du = Math.round(q.x - dr.start.u); dr.dv = Math.round(-q.y - dr.start.v);
      mark.setAttribute("transform", `translate(${dr.du} ${-dr.dv})`);
      this.placePlaceLayer();
    });
    const end = (ev: Event) => {
      const e = ev as PointerEvent, dr = this.plDrag;
      if (!dr || dr.id !== e.pointerId) return;
      this.plDrag = null;
      if (!dr.du && !dr.dv) return;
      const vals = this.last?.paramValues ?? {};
      const val = (x: string) => { try { return evalExpr(x, vals); } catch { return NaN; } };
      const nx = val(f.x) + dr.du, ny = val(f.y) + dr.dv;
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
      this.change(`${f.name}: verschoben`, (mm) => { const x = mm.features.find((q) => q.id === f.id) as typeof f; x.x = String(Math.round(nx * 1000) / 1000); x.y = String(Math.round(ny * 1000) / 1000); });
    };
    shapeEl.addEventListener("pointerup", end);
    shapeEl.addEventListener("pointercancel", end);
    const bar = h("div", { class: "w3-skbar w3-plbar", id: "w3-plbar" }, h("strong", { text: f.name }),
      h("span", { class: "w3-skbar-help", text: `${f.type === "hole" ? "Bohrung" : "Tasche"} setzen: auf der Fläche antippen oder ziehen · Maße unten in dieser Leiste ändern (Bezug wählbar)` }));
    const done = h("button", { type: "button", class: "btn-create", id: "w3-pl-done", text: "Fertig" });
    done.addEventListener("click", () => { this.selected = null; this.render(); });
    bar.append(done);
    // Maß-Leiste: Größe und Abstände zu Kante oder Nullpunkt der Fläche, vorbelegt mit der aktuellen Lage
    const pg = geoOf(sh, (e: string) => Number(e));
    if (pg) {
      const ok = this.placedShape(f).ok;
      bar.append(this.dimBar({ key: f.id, title: f.type === "hole" ? "Maße Bohrung:" : "Maße Tasche:", sh, g: pg, refs, sizeOk: ok,
        apply: (q, label) => {
          const qg = geoOf(q, (e: string) => Number(e));
          if (!qg) return;
          const r3 = (n: number) => String(Math.round(n * 1000) / 1000);
          this.change(`${f.name}: ${label}`, (mm) => {
            const x = mm.features.find((qq) => qq.id === f.id) as typeof f;
            if (x.type === "hole") {
              x.x = r3(qg.cx); x.y = r3(qg.cy);
              if (Math.abs(qg.d - pg.d) > 1e-9) x.diameter = r3(qg.d);
            } else {
              x.x = r3(qg.x0); x.y = r3(qg.y0);
              if (Math.abs((qg.x1 - qg.x0) - (pg.x1 - pg.x0)) > 1e-9) x.width = r3(qg.x1 - qg.x0);
              if (Math.abs((qg.y1 - qg.y0) - (pg.y1 - pg.y0)) > 1e-9) x.length = r3(qg.y1 - qg.y0);
            }
          });
        } }));
    }
    this.keepFocus(this.plLayer, () => this.plLayer.replaceChildren(svg, bar));
    this.plLayer.hidden = false;
    this.placePlaceLayer();
  }
  /** Kanten der Fläche ohne die Kanten der Bohrung/Tasche selbst */
  private placeRefs(f: Extract<Feature3D, { type: "hole" | "pocket" }>, ps: SketchFeature): RefLine[] {
    const { sh } = this.placedShape(f);
    const g = geoOf(sh, (e: string) => Number(e));
    const all = this.skRefLines(ps);
    if (!g) return all;
    const tol = 0.05;
    // Bohrung: auch Senkung und Fase gehören zur Bohrung
    let rOut = g.d / 2;
    if (f.type === "hole") {
      const vals = this.last?.paramValues ?? {};
      const val = (e: string | undefined | null) => { try { return e && e.trim() ? evalExpr(e, vals) : NaN; } catch { return NaN; } };
      for (const d of [val(f.counterbore?.diameter), val(f.countersink?.diameter), g.d + 2 * val(f.edgeChamfer)]) if (Number.isFinite(d)) rOut = Math.max(rOut, d / 2);
      // schräge Bohrung: Öffnung auf der Fläche ist eine Ellipse (länger in Kipprichtung)
      const fr = f.tilt ? this.frameOf(ps) : null;
      const dd = fr && f.tilt ? tiltedDrillDir(fr.normal, f.tilt, val(f.tilt.angle)) : null;
      if (dd && typeof dd !== "string") { const c = Math.abs(dd[0] * fr!.normal[0] + dd[1] * fr!.normal[1] + dd[2] * fr!.normal[2]); if (c > 1e-3) rOut /= c; }
    }
    const inside = (q: UV) => f.type === "hole" ? Math.hypot(q.u - g.cx, q.v - g.cy) <= rOut + tol : q.u >= g.x0 - tol && q.u <= g.x1 + tol && q.v >= g.y0 - tol && q.v <= g.y1 + tol;
    return all.filter((r) => !(inside(r.a) && inside(r.b)));
  }
  private placePlaceLayer(): void {
    const f = this.activePlaced();
    const g = this.plLayer.querySelector("#w3-plg"), dimsEl = this.plLayer.querySelector("#w3-pldims");
    if (!f || !g || !dimsEl || !this.viewer) return;
    const ps = this.placeSketchOf(f);
    const fr = this.frameOf(ps);
    if (!fr) return;
    const o = fr.origin;
    const at = (d: number[], k: number) => this.viewer!.toScreen([o[0] + d[0] * k, o[1] + d[1] * k, o[2] + d[2] * k]);
    const s0 = at(fr.xDir, 0), su = at(fr.xDir, 1), sv = at(fr.yDir, 1);
    const m = new DOMMatrix([su.x - s0.x, su.y - s0.y, -(sv.x - s0.x), -(sv.y - s0.y), s0.x, s0.y]);
    this.plMatrix = m;
    g.setAttribute("transform", `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
    const { sh } = this.placedShape(f);
    const dr = this.plDrag;
    if (dr) { sh.x = String(Number(sh.x) + dr.du); sh.y = String(Number(sh.y) + dr.dv); }
    const geo = geoOf(sh, (e: string) => Number(e));
    if (!geo) { dimsEl.replaceChildren(); return; }
    const prefs = this.placeRefs(f, ps);
    const items = (["x", "y"] as const).map((axis) => refDim(sh, geo, axis, this.refFor(f.id, sh, geo, prefs, axis))).filter((d): d is DimItem => !!d);
    renderDimItems(dimsEl, items, (q) => { const r = m.transformPoint(new DOMPoint(q.u, -q.v)); return { x: r.x, y: r.y }; }, 1, (it, anchor) => {
      if (!it.edit) return;
      openDimInput(anchor, it.value, (v, raw) => {
        try {
          const q = applyDim(sh, geo, it.edit!.field, v, it.edit!.ref);
          const du = Number(q.x) - Number(sh.x), dv = Number(q.y) - Number(sh.y);
          const vals = this.last?.paramValues ?? {};
          const val = (x: string) => { try { return evalExpr(x, vals); } catch { return NaN; } };
          const nx = Math.round((val(f.x) + du) * 1000) / 1000, ny = Math.round((val(f.y) + dv) * 1000) / 1000;
          this.change(`${f.name}: Abstand zur Kante = ${raw}`, (mm) => { const x = mm.features.find((qq) => qq.id === f.id) as typeof f; x.x = String(nx); x.y = String(ny); });
        } catch (e) { this.env.toast(e instanceof Error ? e.message : String(e)); }
      });
    });
  }

  /** gewählter Bezug je Element und Richtung („fid|sid|x“ → Lage der Kante, 0 = Nullpunkt) */
  private dimRefs = new Map<string, number>();
  private refFor(key: string, sh: SketchShape, g: Geo, refs: RefLine[], axis: "x" | "y"): number {
    const k = `${key}|${axis}`;
    const r = this.dimRefs.get(k);
    if (r !== undefined && (r === 0 || refChoices(refs, axis).some((c) => Math.abs(c.ref - r) < 1e-3))) return r;
    return defaultRef(sh, g, refs, axis);
  }

  /**
   * Maß-Leiste oben in der Ansicht: Größe und Abstände des gewählten Elements, mit den aktuellen Werten vorbelegt.
   * Bezug je Richtung wählbar (Nullpunkt oder eine Kante des Bauteils). Enter oder Verlassen des Felds übernimmt.
   */
  private dimBar(o: { key: string; title: string; sh: SketchShape; g: Geo; refs: RefLine[]; apply: (q: SketchShape, label: string) => void; sizeOk?: boolean }): HTMLElement {
    const { sh, g, refs } = o;
    const bar = h("div", { class: "w3-dimbar", id: "w3-dimbar", role: "group", "aria-label": "Maße des gewählten Elements" });
    bar.append(h("span", { class: "w3-dimbar-t", text: o.title }));
    const vals = this.last?.paramValues ?? {};
    const parse = (raw: string): number => {
      const t = raw.trim().replace(",", ".");
      if (t === "") return NaN;
      const n = Number(t);
      if (Number.isFinite(n)) return n;
      try { return evalExpr(raw, vals); } catch { return NaN; }
    };
    const field = (id: string, label: string, value: number | null, onSet: (v: number, raw: string) => void) => {
      const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", value: value === null ? "" : fmtMm(value).replace(/\./g, ""), placeholder: "fehlt", "aria-label": `${label} in mm` });
      let last = inp.value;
      const commit = () => {
        if (inp.value === last) return;
        const v = parse(inp.value);
        if (!Number.isFinite(v)) { this.env.toast("Bitte eine Zahl eingeben."); inp.value = last; return; }
        last = inp.value;
        onSet(v, inp.value.trim());
      };
      inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); commit(); } else if (e.key === "Escape") { inp.value = last; inp.blur(); } });
      inp.addEventListener("change", commit);
      return h("label", { class: "w3-dimf" }, h("span", { text: label }), inp, h("span", { class: "w3-dimu", text: "mm" }));
    };
    const size = (f: DimField, v: number, raw: string, label: string) => {
      try { o.apply(applyDim(sh, g, f, v), `${label} = ${raw}`); } catch (e) { this.env.toast(e instanceof Error ? e.message : String(e)); }
    };
    const ok = o.sizeOk !== false;
    if (g.kind === "circle") bar.append(field("w3-dim-d", "Ø", ok ? g.d : null, (v, raw) => size("d", v, raw, "Durchmesser")));
    else if (g.kind === "text") bar.append(field("w3-dim-h", "Schrifthöhe", g.y1 - g.y0, (v, raw) => size("h", v, raw, "Schrifthöhe")));
    else {
      bar.append(field("w3-dim-w", "Breite", ok ? g.x1 - g.x0 : null, (v, raw) => size("w", v, raw, "Breite")));
      bar.append(field("w3-dim-h", "Höhe", ok ? g.y1 - g.y0 : null, (v, raw) => size("h", v, raw, "Höhe")));
    }
    for (const axis of ["x", "y"] as const) {
      const choices = refChoices(refs, axis);
      const ref = this.refFor(o.key, sh, g, refs, axis);
      const sel = h("select", { id: `w3-dim-${axis}ref`, "aria-label": `Bezug ${axis === "x" ? "waagrecht" : "senkrecht"}`, title: "Von wo aus gemessen wird" });
      for (const c of choices) {
        sel.append(h("option", { value: String(c.ref), text: `ab ${c.label}` }));
      }
      sel.value = String(choices.find((c) => Math.abs(c.ref - ref) < 1e-3)?.ref ?? 0);
      sel.addEventListener("change", () => { this.dimRefs.set(`${o.key}|${axis}`, Number(sel.value)); this.render(); });
      const what = g.kind === "circle" ? "Mitte" : "Seite";
      const lab = axis === "x" ? `${what} waagrecht` : `${what} senkrecht`;
      const fld = field(`w3-dim-${axis}`, lab, refDistance(g, axis, ref), (v, raw) => {
        try { o.apply(applyDim(sh, g, axis === "x" ? "rx" : "ry", v, ref), `Abstand ${axis === "x" ? "waagrecht" : "senkrecht"} = ${raw}`); } catch (e) { this.env.toast(e instanceof Error ? e.message : String(e)); }
      });
      fld.append(sel);
      bar.append(fld);
    }
    return bar;
  }

  /** Fokus und Markierung eines Felds der Leiste über ein Neuzeichnen retten. */
  private keepFocus(root: HTMLElement, rebuild: () => void): void {
    const a = document.activeElement as HTMLInputElement | null;
    const id = a && root.contains(a) && a.id ? a.id : null;
    rebuild();
    if (!id) return;
    const n = root.querySelector<HTMLInputElement>(`#${id}`);
    if (n) { n.focus(); if (n.select) n.select(); }
  }


  /* ---------------- Muster: Schritt für Schritt an der Maus ---------------- */

  /** Schritte, die sich vervielfachen lassen: Bohrung, Tasche, Skizze (Nut, Absatz, Aufsatz), Einstich */
  private patternSources(): Feature3D[] {
    const m = this.env.editor.project.model3d;
    if (!m) return [];
    return m.features.filter((x) => !x.suppressed && (x.type === "hole" || x.type === "pocket" || x.type === "groove" || (x.type === "sketch" && x.shapes.length > 0 && !x.profileOnly && !x.newBody)) && (this.statusOf(x.id)?.ok ?? true));
  }
  private patternKindName(f: Feature3D): string {
    if (f.type === "hole") return "Bohrung";
    if (f.type === "pocket") return "Tasche";
    if (f.type === "groove") return "Einstich";
    if (f.type === "sketch") return f.operation === "add" ? "Absatz / Aufsatz" : "Nut / Ausschnitt";
    return "Element";
  }
  private pickPatternSource(f: Feature3D | null): void {
    if (!this.patWiz) return;
    if (!f) { this.env.toast("Das ist keine Bohrung, Tasche, Nut oder kein Absatz – bitte die Vorlage antippen oder im Fenster wählen."); return; }
    this.patWiz.source = f.id; this.patWiz.step = 2;
    this.render();
  }
  /** Vorlage an einem Punkt am Teil (Umriss in ihrer Fläche, 1 mm Spielraum) */
  private patternSourceAt(pt: [number, number, number]): Feature3D | null {
    const w = this.patWiz;
    if (!w) return null;
    const keep = w.source;
    try {
      for (const f of this.patternSources()) {
        w.source = f.id;
        const g = this.patternGeo();
        const fr = g ? this.frameOf(g.sk) : null;
        if (!g || !fr) continue;
        const d = [pt[0] - fr.origin[0], pt[1] - fr.origin[1], pt[2] - fr.origin[2]];
        const u = d[0] * fr.xDir[0] + d[1] * fr.xDir[1] + d[2] * fr.xDir[2], v = d[0] * fr.yDir[0] + d[1] * fr.yDir[1] + d[2] * fr.yDir[2];
        for (const o of g.outlines) {
          if ("c" in o) { if (Math.hypot(u - o.c.u, v - o.c.v) <= o.r + 1) return f; continue; }
          const us = o.pts.map((q) => q.u), vs = o.pts.map((q) => q.v);
          if (u >= Math.min(...us) - 1 && u <= Math.max(...us) + 1 && v >= Math.min(...vs) - 1 && v <= Math.max(...vs) + 1) return f;
        }
      }
      return null;
    } finally { w.source = keep; }
  }
  openPatternWizard(source: string | null): void {
    if (!this.patternSources().length) { this.env.toast("Ein Muster braucht zuerst eine Bohrung, Tasche, Nut oder einen Absatz."); return; }
    const r = this.viewHost.getBoundingClientRect();
    const pos = { x: Math.max(8, Math.min(r.width - 330, this.lastPtr.x - r.left + 14)), y: Math.max(8, Math.min(r.height - 260, this.lastPtr.y - r.top + 14)) };
    if (this.bodyWin.open) this.bodyWin.close();
    this.patWiz = { step: source ? 2 : 1, source, kind: "rect", countX: "2", dx: "", countY: "1", dy: "", count: "", cx: "", cy: "", angle: "360", pos };
    this.pickedFace = null;
    if (this.selected === "face") this.selected = null;
    this.render();
    if (source) this.lookAtPatternSource();
  }
  closePatternWizard(): void {
    if (!this.patWiz) return;
    this.patWiz = null;
    this.render();
  }
  /** Senkrecht auf die Fläche der Vorlage schauen (wie beim Setzen der Bohrung) */
  private lookAtPatternSource(): void {
    const g = this.patternGeo();
    if (g?.sk) this.lookAtSketch(g.sk);
  }
  /** Lage der Vorlage in ihrer Fläche: Umrisse in Flächenkoordinaten (für die Vorschau) */
  private patternGeo(): { sk: SketchFeature; outlines: ({ c: UV; r: number } | { pts: UV[] })[]; center: UV } | null {
    const m = this.env.editor.project.model3d, w = this.patWiz;
    const f = w?.source ? m?.features.find((x) => x.id === w.source) : null;
    if (!f) return null;
    const vals = this.last?.paramValues ?? {};
    const val = (e: string | null | undefined) => { try { return e && String(e).trim() ? evalExpr(String(e), vals) : NaN; } catch { return NaN; } };
    if (f.type === "hole" || f.type === "pocket") {
      const sk: SketchFeature = f.at ? this.placeSketchOf(f) : { id: `pl-${f.id}`, name: f.name, type: "sketch", face: "top", level: "0", shapes: [], operation: "cut", height: "", through: false } as unknown as SketchFeature;
      if (!f.at && f.type === "hole" && f.face && f.face !== "top") return null;
      const x = val(f.x), y = val(f.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (f.type === "hole") {
        let r = val(f.diameter) / 2;
        for (const d of [val(f.counterbore?.diameter), val(f.countersink?.diameter), 2 * r + 2 * val(f.edgeChamfer)]) if (Number.isFinite(d)) r = Math.max(r, d / 2);
        if (!(r > 0)) return null;
        return { sk, outlines: [{ c: { u: x, v: y }, r }], center: { u: x, v: y } };
      }
      const w0 = val(f.width), l0 = val(f.length);
      if (!(w0 > 0 && l0 > 0)) return null;
      return { sk, outlines: [{ pts: [{ u: x, v: y }, { u: x + w0, v: y }, { u: x + w0, v: y + l0 }, { u: x, v: y + l0 }] }], center: { u: x + w0 / 2, v: y + l0 / 2 } };
    }
    if (f.type === "sketch") {
      const out: ({ c: UV; r: number } | { pts: UV[] })[] = [];
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const sh of f.shapes) {
        const g = geoOf(sh, (e: string) => val(e));
        if (!g) continue;
        u0 = Math.min(u0, g.x0); u1 = Math.max(u1, g.x1); v0 = Math.min(v0, g.y0); v1 = Math.max(v1, g.y1);
        if (g.kind === "circle") out.push({ c: { u: g.cx, v: g.cy }, r: g.d / 2 });
        else if (g.kind === "poly") out.push({ pts: g.pts });
        else out.push({ pts: [{ u: g.x0, v: g.y0 }, { u: g.x1, v: g.y0 }, { u: g.x1, v: g.y1 }, { u: g.x0, v: g.y1 }] });
      }
      if (!out.length) return null;
      return { sk: f as unknown as SketchFeature, outlines: out, center: { u: (u0 + u1) / 2, v: (v0 + v1) / 2 } };
    }
    return null;
  }
  /** Verschiebungen/Drehungen der Kopien in Flächenkoordinaten (ohne die Vorlage selbst) */
  private patternCopies(): ({ du: number; dv: number } | { ang: number; c: UV })[] {
    const w = this.patWiz;
    if (!w) return [];
    const num = (e: string) => { const t = e.trim().replace(",", "."); if (!t) return NaN; const n = Number(t); if (Number.isFinite(n)) return n; try { return evalExpr(e, this.last?.paramValues ?? {}); } catch { return NaN; } };
    const out: ({ du: number; dv: number } | { ang: number; c: UV })[] = [];
    if (w.kind === "rect") {
      const nx = Math.round(num(w.countX)), ny = Math.round(num(w.countY || "1"));
      if (!(nx >= 1 && ny >= 1) || nx * ny > 400) return [];
      const dx = nx > 1 ? num(w.dx) : 0, dy = ny > 1 ? num(w.dy) : 0;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return [];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (i || j) out.push({ du: i * dx, dv: j * dy });
    } else {
      const n = Math.round(num(w.count)), ang = num(w.angle || "360"), cu = num(w.cx), cv = num(w.cy);
      if (!(n >= 2 && n <= 400) || !Number.isFinite(ang) || !Number.isFinite(cu) || !Number.isFinite(cv)) return [];
      const step = Math.abs(ang - 360) < 1e-9 ? 360 / n : ang / (n - 1);
      for (let k = 1; k < n; k++) out.push({ ang: step * k, c: { u: cu, v: cv } });
    }
    return out;
  }
  private updatePatternWizard(): void {
    const w = this.patWiz;
    if (w && (!this.env.editor.project.model3d || this.preview)) this.patWiz = null;
    if (!this.patWiz || !w) { this.patWin.hidden = true; this.patLayer.hidden = true; this.patLayer.replaceChildren(); return; }
    const m = this.env.editor.project.model3d!;
    const src = w.source ? m.features.find((x) => x.id === w.source) : undefined;
    const head = h("div", { class: "w3-pw-head" }, h("strong", { text: `Muster – Schritt ${w.step} von 3` }));
    head.title = "Zum Verschieben hier gedrückt halten und ziehen";
    head.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "mouse" || (ev.target as Element).closest("button")) return; // Finger: nur am Griff (dragPopups)
      ev.preventDefault();
      const sx = ev.clientX, sy = ev.clientY, p0 = { ...w.pos };
      const r = this.viewHost.getBoundingClientRect();
      const mv = (e: PointerEvent) => {
        w.pos = { x: Math.max(0, Math.min(r.width - 120, p0.x + e.clientX - sx)), y: Math.max(0, Math.min(r.height - 40, p0.y + e.clientY - sy)) };
        this.patWin.style.left = `${w.pos.x}px`; this.patWin.style.top = `${w.pos.y}px`;
      };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    });
    const x = h("button", { type: "button", class: "w3-pw-x", id: "w3-pw-close", text: "×", title: "Abbrechen", "aria-label": "Abbrechen" });
    x.addEventListener("click", () => this.closePatternWizard());
    head.append(x);
    const body = h("div", { class: "w3-pw-body" });
    const btn = (id: string, text: string, cls = "") => h("button", { type: "button", id, class: cls, text });
    const nav = h("div", { class: "w3-pw-nav" });
    if (w.step === 1) {
      body.append(h("p", { class: "w3-pw-q", text: "Welche Bohrung, Tasche, Nut oder welcher Absatz soll vervielfacht werden?" }),
        h("p", { class: "help", text: "Am Teil antippen – oder hier wählen:" }));
      const list = h("div", { class: "w3-pw-list" });
      for (const f of this.patternSources()) {
        const b = btn(`w3-pw-src-${f.id}`, `${f.name} · ${this.patternKindName(f)}`, f.id === w.source ? "is-on" : "");
        b.addEventListener("click", () => { w.source = f.id; w.step = 2; this.render(); this.lookAtPatternSource(); });
        list.append(b);
      }
      body.append(list);
    } else if (w.step === 2) {
      body.append(h("p", { class: "w3-pw-sel", id: "w3-pw-sel", text: `Vorlage: ${src?.name ?? "?"} (${src ? this.patternKindName(src) : ""}) – am Teil hervorgehoben` }),
        h("p", { class: "w3-pw-q", text: "Wie soll das Muster laufen?" }));
      const r = btn("w3-pw-rect", "▦ Rechteckig (Reihen)", w.kind === "rect" ? "is-on" : "");
      r.addEventListener("click", () => { w.kind = "rect"; w.step = 3; this.render(); });
      const c = btn("w3-pw-circ", "◌ Rund (Lochkreis)", w.kind === "circular" ? "is-on" : "");
      c.addEventListener("click", () => { w.kind = "circular"; w.step = 3; this.render(); });
      if (src?.type === "groove") { c.setAttribute("disabled", ""); c.title = "Einstiche nur als Reihe entlang der Welle"; }
      const pth = btn("w3-pw-path", "〰 Entlang einer Linie");
      pth.addEventListener("click", () => { const id = w.source!; this.patWiz = null; this.render(); this.bodyWin.createPathPattern(id); });
      if (src?.type === "groove") pth.setAttribute("disabled", "");
      body.append(h("div", { class: "w3-pw-row" }, r, c, pth));
      const back = btn("w3-pw-back", "Zurück");
      back.addEventListener("click", () => { w.step = 1; this.render(); });
      nav.append(back);
    } else {
      body.append(h("p", { class: "w3-pw-sel", id: "w3-pw-sel", text: `Vorlage: ${src?.name ?? "?"} · ${w.kind === "rect" ? "rechteckig" : "rund"}` }));
      const fld = (id: string, label: string, key: "countX" | "dx" | "countY" | "dy" | "count" | "cx" | "cy" | "angle", unit: string, ph = "fehlt") => {
        const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", value: w[key], placeholder: ph });
        // Vorschau sofort beim Tippen (nur Bild, das Teil ändert sich erst mit „Muster erstellen“)
        inp.addEventListener("input", () => { w[key] = inp.value; this.drawPatternPreview(); this.updatePatternInfo(); });
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); this.commitPattern(); } });
        return h("label", { class: "w3-pw-f" }, h("span", { text: label }), inp, h("span", { class: "w3-dimu", text: unit }));
      };
      if (w.kind === "rect") {
        body.append(h("div", { class: "w3-pw-grid" },
          fld("w3-pw-nx", "Anzahl in x", "countX", "Stk"), fld("w3-pw-dx", "Abstand x", "dx", "mm"),
          ...(src?.type === "groove" ? [] : [fld("w3-pw-ny", "Anzahl in y", "countY", "Stk"), fld("w3-pw-dy", "Abstand y", "dy", "mm")])),
          h("p", { class: "help", text: "Abstand von Mitte zu Mitte, negativ = in die andere Richtung." }));
      } else {
        body.append(h("div", { class: "w3-pw-grid" },
          fld("w3-pw-n", "Anzahl gesamt", "count", "Stk"), fld("w3-pw-ang", "Gesamtwinkel", "angle", "°", "360"),
          fld("w3-pw-cx", "Kreismitte x", "cx", "mm"), fld("w3-pw-cy", "Kreismitte y", "cy", "mm")),
          h("p", { class: "help", text: "Kreismitte auf der Fläche (wie x/y der Bohrung). 360° = gleichmäßig rundum." }));
      }
      body.append(h("p", { class: "w3-pw-info", id: "w3-pw-info" }),
        h("p", { class: "help", text: "Die goldenen Umrisse zeigen, wo die Kopien hinkommen. Jede Kopie übernimmt alles von der Vorlage: Gewinde, Senkung, Fase, Tiefe." }));
      const back = btn("w3-pw-back", "Zurück");
      back.addEventListener("click", () => { w.step = 2; this.render(); });
      const ok = btn("w3-pw-ok", "Muster erstellen", "btn-create");
      ok.addEventListener("click", () => this.commitPattern());
      nav.append(back, ok);
    }
    if (nav.childElementCount) body.append(nav);
    const a = document.activeElement as HTMLElement | null;
    const fid = a && this.patWin.contains(a) ? a.id : "";
    this.patWin.replaceChildren(head, body);
    this.patWin.style.left = `${w.pos.x}px`; this.patWin.style.top = `${w.pos.y}px`;
    this.patWin.hidden = false;
    if (fid) { const n = this.patWin.querySelector<HTMLInputElement>(`#${fid}`); if (n) { n.focus(); if (n.type === "text") n.setSelectionRange(n.value.length, n.value.length); } }
    this.updatePatternInfo();
    this.drawPatternPreview();
  }
  private updatePatternInfo(): void {
    const el = this.patWin.querySelector("#w3-pw-info");
    if (!el || !this.patWiz) return;
    const n = this.patternCopies().length;
    el.textContent = n ? `${n + 1} Stück insgesamt (Vorlage + ${n} ${n === 1 ? "Kopie" : "Kopien"})` : "Noch nicht vollständig: Anzahl und Abstand bzw. Kreismitte eintragen.";
    el.classList.toggle("is-missing", !n);
    this.patWin.querySelector("#w3-pw-ok")?.toggleAttribute("disabled", !n);
  }
  /** Vorschau auf dem Teil: Vorlage orange, Kopien als goldene Umrisse (nur Bild, keine Bohrungen) */
  private drawPatternPreview(): void {
    const w = this.patWiz, g = w && w.step >= 2 ? this.patternGeo() : null;
    if (!w || !g) { this.patLayer.hidden = true; this.patLayer.replaceChildren(); return; }
    const NS = "http://www.w3.org/2000/svg";
    const el = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
    const svg = el("svg", { class: "w3-sksvg-part", id: "w3-patsvg" });
    const grp = el("g", { id: "w3-patg" });
    const ns = { "vector-effect": "non-scaling-stroke" };
    const draw = (cls: string, tr: string) => {
      const gg = el("g", tr ? { transform: tr } : {});
      for (const o of g.outlines) {
        if ("c" in o) gg.append(el("circle", { cx: o.c.u, cy: -o.c.v, r: o.r, class: cls, ...ns }));
        else gg.append(el("polygon", { points: o.pts.map((p) => `${p.u},${-p.v}`).join(" "), class: cls, ...ns }));
      }
      return gg;
    };
    grp.append(draw("w3-pat-src", ""));
    const copies = this.patternCopies();
    for (const c of copies) grp.append(draw("w3-pat-copy", "du" in c ? `translate(${c.du} ${-c.dv})` : `rotate(${-c.ang} ${c.c.u} ${-c.c.v})`));
    svg.append(grp);
    svg.setAttribute("data-copies", String(copies.length));
    this.patLayer.replaceChildren(svg);
    this.patLayer.hidden = false;
    this.placePatternLayer();
  }
  private placePatternLayer(): void {
    const g = this.patLayer.querySelector("#w3-patg");
    const geo = g && this.patWiz ? this.patternGeo() : null;
    const fr = geo ? this.frameOf(geo.sk) : null;
    if (!g || !fr || !this.viewer) return;
    const o = fr.origin;
    const at = (d: number[], k: number) => this.viewer!.toScreen([o[0] + d[0] * k, o[1] + d[1] * k, o[2] + d[2] * k]);
    const s0 = at(fr.xDir, 0), su = at(fr.xDir, 1), sv = at(fr.yDir, 1);
    const m = new DOMMatrix([su.x - s0.x, su.y - s0.y, -(sv.x - s0.x), -(sv.y - s0.y), s0.x, s0.y]);
    g.setAttribute("transform", `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
  }
  private commitPattern(): void {
    const w = this.patWiz, m = this.env.editor.project.model3d;
    if (!w || !m || !w.source) return;
    if (!this.patternCopies().length) { this.env.toast("Bitte Anzahl und Abstand (bzw. Kreismitte) eintragen."); return; }
    const n = m.features.filter((f) => f.type === "pattern").length + 1;
    const f = makeFeature("pattern", n) as Extract<Feature3D, { type: "pattern" }>;
    f.source = w.source; f.kind = w.kind;
    f.countX = w.countX.trim(); f.dx = w.dx.trim(); f.countY = (w.countY.trim() || "1"); f.dy = w.dy.trim();
    f.count = w.count.trim(); f.cx = w.cx.trim(); f.cy = w.cy.trim(); f.angle = w.angle.trim() || "360";
    const src = m.features.find((x) => x.id === w.source);
    f.name = `Muster ${n}${src ? ` (${src.name})` : ""}`;
    this.patWiz = null;
    this.selected = f.id;
    this.change(`${f.name} anlegen`, (mm) => { mm.features.push(f); });
    this.env.toast(`${f.name} angelegt – die Werte stehen rechts und lassen sich dort weiter ändern.`);
  }




  /* ---------------- Vorschau am Teil beim Eintippen (Grundeinstellung) ---------------- */

  private trialTok = 0;
  private trialTimer = 0;
  /** Für Tests: läuft gerade eine Vorschau-Berechnung bzw. ist eine Vorschau sichtbar? */
  trialBusy = false;
  trialInfo: { ok: boolean; message?: string; volume?: number } | null = null;
  /** Geänderte Kopie des Modells probehalber berechnen und golden zeigen; das Teil selbst bleibt unverändert. */
  trialPreview(mutate: (m: Model3D) => void, fid: string | null, delay = 220, done?: (r: { ok: boolean; message?: string; volume?: number }) => void): void {
    const m0 = this.env.editor.project.model3d;
    if (!m0 || this.preview || !this.lastBase || !this.viewer) return;
    const tok = ++this.trialTok;
    clearTimeout(this.trialTimer);
    this.trialBusy = true;
    this.trialTimer = window.setTimeout(async () => {
      const m = JSON.parse(JSON.stringify(m0)) as Model3D;
      try { mutate(m); } catch { this.trialBusy = false; return; }
      const builtin: Record<string, number> = {};
      const th = thicknessOf(this.env.editor.project);
      if (th) builtin.dicke = th;
      try {
        const r = await this.client.request<BuildReply>({ type: "build", trial: true, model: m, spec: this.lastBase!.spec, builtin, warnings: this.lastBase!.warnings, missing: this.lastBase!.missing, quality: { tolerance: 0.05, angular: 0.3 } });
        if (tok !== this.trialTok) return;
        const st = fid ? r.status.find((x) => x.id === fid) : null;
        this.trialInfo = { ok: !st || st.ok, message: st?.message, volume: r.props?.volume };
        if (r.mesh && (!st || st.ok)) this.viewer?.setGhost(r.mesh, r.edges);
        else this.viewer?.setGhost(null, null);
        done?.(this.trialInfo);
      } catch (e) { done?.({ ok: false, message: e instanceof Error ? e.message : String(e) }); if (tok === this.trialTok) this.viewer?.setGhost(null, null); }
      finally { if (tok === this.trialTok) this.trialBusy = false; }
    }, delay);
  }
  clearTrial(): void {
    this.trialTok++;
    clearTimeout(this.trialTimer);
    this.trialBusy = false;
    this.trialInfo = null;
    if (this.viewer?.ghostOn) this.viewer.setGhost(null, null);
  }
  /** Feld rechts mit Vorschau verbinden: Tippen = Vorschau, Enter/Verlassen = übernehmen bzw. verwerfen */
  private trialField(inp: HTMLInputElement, fid: string, apply: (x: any, v: string) => void): void {
    inp.addEventListener("input", () => this.trialPreview((m) => { const ff = m.features.find((x) => x.id === fid); if (ff) apply(ff, inp.value); }, fid));
    inp.addEventListener("change", () => this.clearTrial());
    inp.addEventListener("blur", () => this.clearTrial());
    inp.addEventListener("keydown", (e) => { if (e.key === "Escape") this.clearTrial(); });
  }
  /** Angetippte Kanten: Radius/Fase probehalber */
  private edgeRefsCache: { key: string; refs: ReturnType<typeof makeEdgeRef>[]; body?: string } | null = null;
  private trialEdge(type: "fillet" | "chamfer", value: string): void {
    const box = this.last?.baseBox;
    if (!box || !this.pickedEdges.length) return;
    let ok = false;
    try { ok = evalExpr(value, this.last?.paramValues ?? {}) > 0; } catch { ok = false; }
    if (!ok) { this.clearTrial(); return; }
    const key = this.pickedEdges.map((e) => e.point.join(",")).join(";");
    const tok = this.trialTok + 1;
    this.trialBusy = true;
    const go = (refs: ReturnType<typeof makeEdgeRef>[], body?: string) => {
      if (this.trialTok >= tok + 1) { return; }
      const fid = "vorschau-kante";
      this.trialPreview((m) => {
        const f = makeFeature(type, 1) as Extract<Feature3D, { type: "fillet" | "chamfer" }>;
        f.id = fid; f.edges = "picked"; f.picked = refs;
        if (body && body !== m.features[0].id) f.body = body;
        if (f.type === "fillet") f.radius = value; else f.size = value;
        m.features.push(f);
      }, fid);
    };
    if (this.edgeRefsCache?.key === key) { go(this.edgeRefsCache.refs, this.edgeRefsCache.body); return; }
    void this.client.request<{ edges: ({ mid: [number, number, number]; dir: [number, number, number]; kind: string; body: string } | null)[] }>({ type: "edges", points: this.pickedEdges.map((e) => e.point) }).then((r) => {
      if (r.edges.some((e) => !e)) { this.trialBusy = false; return; }
      const refs = r.edges.map((e) => makeEdgeRef(e!.mid, e!.dir, e!.kind, box));
      this.edgeRefsCache = { key, refs, body: r.edges[0]?.body };
      go(refs, r.edges[0]?.body);
    });
  }

  /** Drehpunkt: gewählte Kante bzw. Fläche, sonst Mitte des Teils (nicht während Skizze, Vorschau oder Assistent) */
  private updatePivot(): void {
    const v = this.viewer;
    if (!v || !this.last?.mesh || this.preview || this.activeSketch() || this.exPeek || this.hp || this.bodyWin.open) return;
    const e = this.selected === "edges" ? this.pickedEdges.at(-1) : undefined, f = this.selected === "face" ? this.pickedFace : null;
    if (e) v.pivot.set(`e${e.group}|${this.last.ms}`, v.edgeCenter(e.group));
    else if (f) v.pivot.set(`f${f.id}|${this.last.ms}`, v.faceCenter(f.id));
    else v.pivot.set("teil", v.partCenter());
  }

  /* ---------------- Fenster „Wie hoch?“ ---------------- */

  /** Neues Teil: sobald eine Grundform da ist und die Höhe fehlt, kommt das Fenster von selbst. */
  private autoHeightPopup(): void {
    if (this.hp) {
      const hf = this.model?.features.find((x) => x.id === this.hp!.fid);
      if (!hf || this.measure.on || (this.hp.isNew && (!this.preview || ((hf as { height?: string }).height ?? "").trim()))) this.closeHeightPopup();
      return;
    }
    const m = this.preview;
    const base = m?.features[0] as Extract<Feature3D, { type: "base" }> | undefined;
    if (!base || base.turn || this.bodyWin.open || this.hpDismissed || this.polyDraft || this.skIn.start || (base.height ?? "").trim() || !(base.shapes ?? []).length) return;
    queueMicrotask(() => { if (!this.hp && this.preview?.features[0] === base) this.openHeightPopup(base.id); });
  }
  openHeightPopup(fid: string): void {
    const f = this.model?.features.find((x) => x.id === fid);
    if (!f || (f.type !== "base" && f.type !== "sketch") || !this.viewer) return;
    this.closeHeightPopup();
    const isNew = !!this.preview && f.type === "base";
    const sk = f as unknown as SketchFeature;
    const over: NonNullable<NonNullable<typeof this.exPeek>["over"]> = f.type === "base" ? { direction: f.direction } : { operation: sk.operation, through: sk.through };
    this.hp = { fid, isNew };
    const head = h("div", { class: "w3-pw-head" }, h("strong", { text: isNew ? "Neues Teil – wie hoch?" : `${f.name} – wie hoch?` }));
    const x = h("button", { type: "button", class: "w3-pw-x", id: "w3-hp-x", text: "×", title: "Abbrechen", "aria-label": "Abbrechen" });
    head.append(x);
    const inp = h("input", { id: "w3-hp-height", type: "text", inputmode: "decimal", autocomplete: "off", value: (f as { height?: string }).height ?? "", placeholder: "fehlt", "aria-label": "Höhe in mm" }) as HTMLInputElement;
    const lab = h("span", { id: "w3-hp-label" });
    const row = h("div", { class: "w3-pw-row" });
    const opts: [string, string, () => void, () => boolean][] = f.type === "base"
      ? [["up", "▲ nach oben", () => (over.direction = "up"), () => over.direction === "up"], ["down", "▼ nach unten", () => (over.direction = "down"), () => over.direction === "down"], ["sym", "⇕ symmetrisch", () => (over.direction = "symmetric"), () => over.direction === "symmetric"]]
      : [["add", "▲ Aufsetzen", () => { over.operation = "add"; over.through = false; }, () => over.operation === "add"], ["cut", "▼ Ausschneiden", () => { over.operation = "cut"; over.through = false; }, () => over.operation === "cut" && !over.through], ["through", "⇕ Durch alles", () => { over.operation = "cut"; over.through = true; }, () => over.operation === "cut" && !!over.through]];
    const sync = () => {
      for (const [id, , , on] of opts) row.querySelector(`#w3-hp-${id}`)?.classList.toggle("is-on", on());
      const thr = f.type === "sketch" && over.operation === "cut" && over.through;
      inp.disabled = !!thr;
      const or = this.hpWin.querySelector<HTMLElement>("#w3-hp-ownrow");
      if (or) or.hidden = over.operation === "cut";
      lab.textContent = f.type === "base" ? "Höhe des Teils" : thr ? "Durch den ganzen Körper" : over.operation === "cut" ? "Tiefe (Ausschneiden)" : "Höhe (Aufsetzen)";
      if (this.exPeek) { this.exPeek.height = inp.value; this.exPeek.over = { ...over }; }
      if (!this.exPeek) this.startPopupPeek(fid, inp, over);
      else this.drawExtrudePeek(false);
    };
    for (const [id, text, set] of opts) {
      const b = h("button", { type: "button", id: `w3-hp-${id}`, text });
      b.addEventListener("click", () => { set(); sync(); if (!inp.disabled) inp.focus(); });
      row.append(b);
    }
    // weitere Wege aus derselben Skizze: drehen, nur als Vorlage, eigener Körper
    const more = h("div", { class: "w3-pw-row w3-hp-more" });
    const alt = (id: string, text: string, title: string, fn: () => void) => { const b = h("button", { type: "button", id, text, title }); b.addEventListener("click", () => { this.closeHeightPopup(); fn(); }); more.append(b); };
    alt("w3-hp-turn", "⟳ Drehen statt hochziehen", "Skizze um eine Achse drehen: Welle, Scheibe, Flansch, Hülse", () => {
      if (f.type === "base") { if (isNew) this.hpDismissed = false; this.bodyWin.turnBase(f); }
      else { this.selected = f.id; this.openBody("revolve"); }
    });
    let ownBody: HTMLInputElement | null = null;
    if (f.type === "sketch") {
      if (!f.height.trim()) alt("w3-hp-template", "Nur als Vorlage", "Skizze ohne eigenen Körper – als Profil, Bahn oder Linie für Drehkörper, Bahnkörper, Übergang und Rippe", () => {
        this.change(`${f.name}: nur Vorlage`, (mm) => { (mm.features.find((q) => q.id === fid) as SketchFeature).profileOnly = true; });
        this.env.toast("Als Vorlage gemerkt. Jetzt oben Drehkörper, Bahnkörper, Übergang oder Rippe wählen.");
      });
      ownBody = h("input", { type: "checkbox", id: "w3-hp-own" }) as HTMLInputElement;
      ownBody.checked = !!f.newBody;
    }
    const ownRow = ownBody ? h("label", { class: "check w3-bw-check", id: "w3-hp-ownrow", title: "Bleibt als eigener, benannter Körper stehen und lässt sich später verrechnen" }, ownBody, " als eigener Körper") : null;
    const cancel = h("button", { type: "button", id: "w3-hp-cancel", text: "Abbrechen" });
    const ok = h("button", { type: "button", id: "w3-hp-ok", class: "btn-create", text: isNew ? "3D-Teil erstellen" : "Übernehmen" });
    const body = h("div", { class: "w3-pw-body" },
      h("label", { class: "w3-pw-f w3-hp-f" }, lab, inp, h("span", { class: "w3-dimu", text: "mm" })),
      row, ...(ownRow ? [ownRow] : []), more,
      h("p", { class: "help", text: document.documentElement.classList.contains("m") ? "Die goldenen Umrisse zeigen, wie das Teil wird. Die Höhe lässt sich später ändern." : "Goldene Umrisse = Vorschau. Enter übernimmt, Esc bricht ab. Rechts in der Leiste lässt sich die Höhe später ändern." }),
      h("div", { class: "w3-pw-nav" }, cancel, ok));
    const doCancel = () => { if (isNew) this.hpDismissed = true; this.closeHeightPopup(); };
    const doOk = () => {
      const v = inp.value.trim();
      this.closeHeightPopup();
      if (f.type === "base" && isNew) {
        if (over.direction !== f.direction) (this.preview!.features[0] as typeof f).direction = over.direction!;
        this.wizardHeightEnter(v);
        return;
      }
      this.change(`${f.name}: Höhe = ${v}`, (mm) => {
        const ff = mm.features.find((q) => q.id === fid) as Feature3D & { height: string };
        if (!ff) return;
        if (!(ff.type === "sketch" && over.operation === "cut" && over.through)) ff.height = v;
        if (ff.type === "base" && over.direction) ff.direction = over.direction;
        if (ff.type === "sketch") { ff.operation = over.operation!; ff.through = !!over.through; if (ownBody?.checked && ff.operation === "add") ff.newBody = true; else delete ff.newBody; }
      });
    };
    x.addEventListener("click", doCancel);
    cancel.addEventListener("click", doCancel);
    ok.addEventListener("click", doOk);
    inp.addEventListener("input", () => sync());
    this.hpWin.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); doCancel(); }
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); doOk(); }
    });
    const outside = (e: PointerEvent) => {
      if (!this.hp || this.hpWin.contains(e.target as Node)) return;
      document.removeEventListener("pointerdown", outside, true);
      doCancel();
    };
    setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
    this.hpOutside = outside;
    this.hpWin.replaceChildren(head, body);
    const r = this.viewHost.getBoundingClientRect();
    this.hpWin.style.left = `${Math.max(8, r.width - 340)}px`;
    this.hpWin.style.top = "64px";
    this.hpWin.hidden = false;
    sync();
    inp.focus(); inp.select();
  }
  private startPopupPeek(fid: string, inp: HTMLInputElement, over: NonNullable<NonNullable<typeof this.exPeek>["over"]>): void {
    if (!this.viewer) return;
    this.exPeek = { fid, cam: this.viewer.getCam(), height: inp.value, input: inp, over: { ...over } };
    if (!this.drawExtrudePeek(true)) { const c = this.exPeek.cam; this.exPeek = null; this.viewer.setCam(c); }
  }
  closeHeightPopup(): void {
    if (this.hpOutside) { document.removeEventListener("pointerdown", this.hpOutside, true); this.hpOutside = null; }
    if (!this.hp && this.hpWin.hidden) return;
    this.hp = null;
    // neues Fenster-Element, damit alte Tastatur-Handler weg sind
    const fresh = this.hpWin.cloneNode(false) as HTMLDivElement;
    this.hpWin.replaceWith(fresh);
    this.hpWin = Object.assign(fresh, { hidden: true });
    this.endExtrudePeek();
  }

  /* ---------------- Extrudieren: Schrägansicht mit Vorschau ---------------- */

  private withPeek(fieldEl: HTMLElement, fid: string): HTMLElement {
    const inp = fieldEl.querySelector("input");
    if (inp) this.extrudePeek(inp, fid);
    return fieldEl;
  }
  /** Höhenfeld: beim Hineintippen dreht die Ansicht kurz schräg und zeigt goldene Umrisse des Körpers mit der
   * eingetippten Höhe. Bestätigen (Enter) oder etwas anderes anklicken → Ansicht wie vorher. */
  private extrudePeek(inp: HTMLInputElement, fid: string): void {
    const start = () => {
      if (this.exPeek?.input === inp || !this.viewer || !this.isOpen) return;
      this.endExtrudePeek();
      this.exPeek = { fid, cam: this.viewer.getCam(), height: inp.value, input: inp };
      if (!this.drawExtrudePeek(true)) this.exPeek = null;
    };
    inp.addEventListener("input", () => {
      if (this.exPeek?.input !== inp) start();
      if (this.exPeek?.input !== inp) return;
      this.exPeek.height = inp.value;
      this.drawExtrudePeek(false);
    });
    // Enter = bestätigt: zuerst zurückdrehen, dann übernimmt das Feld wie gewohnt
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") this.endExtrudePeek(); }, { capture: true });
    inp.addEventListener("change", () => { if (this.exPeek?.input === inp) this.endExtrudePeek(); });
    inp.addEventListener("blur", () => { if (this.exPeek?.input === inp) this.endExtrudePeek(); });
  }
  endExtrudePeek(): void {
    const p = this.exPeek;
    if (!p) return;
    this.exPeek = null;
    this.exLayer.hidden = true;
    this.exLayer.replaceChildren();
    this.viewer?.setCam(p.cam);
  }
  /** Fußfläche, Richtung und Höhenbereich des zu extrudierenden Körpers (Flächenkoordinaten). */
  private extrudeGeo(): { fr: FaceFrame; polys: UV[][][]; a: number; b: number } | null {
    const p = this.exPeek;
    const f = p ? this.model?.features.find((x) => x.id === p.fid) : null;
    if (!p || !f || (f.type !== "base" && f.type !== "sketch")) return null;
    const vals = this.last?.paramValues ?? {};
    const val = (e: string | null | undefined) => { try { return e && String(e).trim() ? evalExpr(String(e).replace(",", "."), vals) : NaN; } catch { return NaN; } };
    const sk = f as unknown as SketchFeature;
    const fr = this.frameOf(sk);
    if (!fr) return null;
    const op = p.over?.operation ?? sk.operation, through = f.type === "sketch" && op === "cut" && (p.over?.through ?? sk.through);
    let hgt = val(p.height);
    if (through) {
      // durch alles: bis zur gegenüberliegenden Seite des Teils
      const bb = this.viewer?.bounds();
      if (!bb) return null;
      let lo = 0;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) lo = Math.min(lo, (x - fr.origin[0]) * fr.normal[0] + (y - fr.origin[1]) * fr.normal[1] + (z - fr.origin[2]) * fr.normal[2]);
      hgt = -lo;
    }
    // neues Teil ohne Höhe: der flache Umriss zeigt schon, was hochgezogen wird (nicht mitten beim Zeichnen)
    if (!(hgt > 0)) { if (f.type !== "base" || this.activeSketch()) return null; hgt = 0; }
    const polys: UV[][][] = [];
    const regs = f.type === "sketch" ? activeRegions(sk) : [];
    if (regs.length) {
      for (const k of regs) for (const poly of regionPolygons(sk.shapes, (e: string) => val(e), k)) polys.push(poly.map((ring) => ring.slice(0, -1).map(([u, v]) => ({ u, v }))));
    } else for (const sh of sk.shapes ?? []) {
      if (sh.ref) continue;
      const r = shapeRing(sh, (e: string) => val(e));
      if (r) polys.push([r]);
    }
    if (!polys.length) return null;
    let a = 0, b = hgt;
    if (f.type === "base") { const dir = p.over?.direction ?? f.direction; if (dir === "down") { a = -hgt; b = 0; } else if (dir === "symmetric") { a = -hgt / 2; b = hgt / 2; } }
    else if (sk.planeRef) { const side = sk.side ?? (op === "add" ? "out" : "in"); if (side === "in") { a = -hgt; b = 0; } else if (side === "both") { a = -hgt / 2; b = hgt / 2; } }
    else if (op === "cut") { a = -hgt; b = 0; }
    return { fr, polys, a, b };
  }
  /** Vorschau zeichnen; beim ersten Mal schräg auf die Fläche schauen. false = (noch) nichts zu zeigen. */
  private drawExtrudePeek(turn: boolean): boolean {
    const g = this.extrudeGeo();
    if (!g || !this.viewer) { this.exLayer.hidden = true; this.exLayer.replaceChildren(); return !!this.exPeek && !turn; }
    const { fr, polys, a, b } = g;
    const outlines = polys.flat();
    const P = (q: UV, k: number): [number, number, number] => [0, 1, 2].map((i) => fr.origin[i] + fr.xDir[i] * q.u + fr.yDir[i] * q.v + fr.normal[i] * k) as [number, number, number];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const o of outlines) for (const q of o) for (const k of [a, b]) { const x = P(q, k); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], x[i]); hi[i] = Math.max(hi[i], x[i]); } }
    const box = this.viewer.bounds();
    const all: [[number, number, number], [number, number, number]] = box ? [[Math.min(lo[0], box.min.x), Math.min(lo[1], box.min.y), Math.min(lo[2], box.min.z)], [Math.max(hi[0], box.max.x), Math.max(hi[1], box.max.y), Math.max(hi[2], box.max.z)]] : [lo as [number, number, number], hi as [number, number, number]];
    this.viewer.setExtraBounds(all);
    if (turn) {
      // schräg von vorne oben auf die Fläche: Fläche + Höhe gut zu sehen
      const n = fr.normal, z = [0, 0, 1];
      const dz = n[0] * z[0] + n[1] * z[1] + n[2] * z[2];
      let w = [z[0] - dz * n[0], z[1] - dz * n[1], z[2] - dz * n[2]];
      const wl = Math.hypot(w[0], w[1], w[2]);
      w = wl > 1e-6 ? w.map((x) => x / wl) : [0, -1, 0];
      let s = [n[1] * w[2] - n[2] * w[1], n[2] * w[0] - n[0] * w[2], n[0] * w[1] - n[1] * w[0]];
      if (wl <= 1e-6) s = [1, 0, 0];
      const d = [0, 1, 2].map((i) => n[i] * 1.0 + w[i] * 0.75 + s[i] * 0.55) as [number, number, number];
      this.viewer.lookAlong(d, wl > 1e-6 && Math.abs(dz) < 0.9 ? [0, 0, 1] : (n as [number, number, number]));
    } else this.viewer.fit(true);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "w3-sksvg-part w3-expeek");
    svg.setAttribute("id", "w3-exsvg");
    svg.setAttribute("data-height", String(b - a));
    this.exLayer.replaceChildren(svg);
    this.exLayer.hidden = false;
    this.placeExtrudePeek();
    return true;
  }
  /** Umrisse nach jedem Bild neu auf den Bildschirm rechnen */
  private placeExtrudePeek(): void {
    if (this.exPeek && !this.exPeek.input.isConnected) { queueMicrotask(() => { if (this.exPeek && !this.exPeek.input.isConnected) this.endExtrudePeek(); }); return; }
    const svg = this.exLayer.querySelector("#w3-exsvg");
    if (!svg || !this.viewer) return;
    const g = this.extrudeGeo();
    if (!g) { svg.replaceChildren(); return; }
    const { fr, polys, a, b } = g;
    const sc = (q: UV, k: number) => { const s = this.viewer!.toScreen([0, 1, 2].map((i) => fr.origin[i] + fr.xDir[i] * q.u + fr.yDir[i] * q.v + fr.normal[i] * k) as [number, number, number]); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; };
    const NS = "http://www.w3.org/2000/svg";
    const poly = (pts: string[], cls: string) => { const e = document.createElementNS(NS, "polygon"); e.setAttribute("points", pts.join(" ")); e.setAttribute("class", cls); return e; };
    const cap = (rings: UV[][], k: number, cls: string) => { const e = document.createElementNS(NS, "path"); e.setAttribute("d", rings.map((r) => `M${r.map((q) => sc(q, k)).join("L")}Z`).join("")); e.setAttribute("fill-rule", "evenodd"); e.setAttribute("class", cls); return e; };
    const kids: Element[] = [];
    for (const rings of polys) {
      for (const o of rings) {
        const n = o.length, round = n > 12;
        for (let i = 0; i < n; i++) { const p0 = o[i], p1 = o[(i + 1) % n]; kids.push(poly([sc(p0, a), sc(p1, a), sc(p1, b), sc(p0, b)], round ? "w3-ex-side w3-ex-smooth" : "w3-ex-side")); }
      }
      kids.push(cap(rings, a, "w3-ex-cap"), cap(rings, b, "w3-ex-cap w3-ex-top"));
    }
    const outlines = polys.flat();
    // Maß: Höhe an der ersten Ecke
    const q0 = outlines[0][0], s0 = sc(q0, a).split(",").map(Number), s1 = sc(q0, b).split(",").map(Number);
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", String((s0[0] + s1[0]) / 2 + 10)); t.setAttribute("y", String((s0[1] + s1[1]) / 2));
    t.setAttribute("class", "w3-ex-label"); t.setAttribute("id", "w3-ex-label");
    t.textContent = `${fmtMm(b - a)} mm`;
    if (b > a) kids.push(t);
    svg.replaceChildren(...kids);
  }

  /** Handy: Ein Fenster unten über dem Bild verdeckt das Teil nicht, das Teil rückt in den freien Bereich darüber. */
  private freeAbove(): void {
    if (!this.viewer || this.fem.aktiv) return;
    let u = 0;
    if (document.documentElement.classList.contains("m")) {
      const v = this.viewHost.getBoundingClientRect();
      for (const w of this.viewHost.querySelectorAll<HTMLElement>(".w3-patwiz:not([hidden])")) {
        const r = w.getBoundingClientRect();
        if (r.width > v.width * 0.6 && r.top > v.top + v.height * 0.3) u = Math.max(u, Math.min(v.bottom - r.top, v.height * 0.62));
      }
    }
    this.viewer.setRaum(0, Math.max(0, Math.round(u)));
  }
  private watchFree(): void {
    let sizes: ResizeObserver | null = null;
    const run = () => {
      sizes?.disconnect();
      sizes = new ResizeObserver(() => this.freeAbove());
      for (const w of this.viewHost.querySelectorAll(".w3-patwiz")) sizes.observe(w);
      sizes.observe(this.viewHost);
    };
    window.visualViewport?.addEventListener("resize", () => requestAnimationFrame(() => this.freeAbove())); // Bildschirmtastatur schiebt das Fenster hoch
    // Fenster werden beim Schließen ausgetauscht, darum auch auf neue achten (nur direkte Kinder)
    new MutationObserver(run).observe(this.viewHost, { childList: true });
    run();
  }

  /** Skizze verlassen: Werkzeug aus, Drehen wieder frei. */
  leaveSketch(): void {
    if (!this.activeSketch()) return;
    if (this.polyDraft) { this.guardDraft(() => this.leaveSketch()); return; }
    if (this.preview) {
      // Assistent bleibt offen: Drehen frei, schräg auf die Vorschau schauen, Höhe abfragen
      this.sketchTool = null; this.wizardSketchDone = true; this.hpDismissed = false;
      this.render();
      this.viewer?.setView("iso");
      const b0 = this.preview.features[0];
      if (b0.type === "base" && b0.turn) this.bodyWin.turnBase(b0); else this.openHeightPopup(b0.id);
      return;
    }
    const f = this.activeSketch();
    this.sketchTool = null;
    this.selected = null;
    this.render();
    if (f && (f as unknown as Feature3D).type === "sketch" && !f.profileOnly) this.openHeightPopup(f.id);
    else if (f?.profileOnly) this.viewer?.setView("iso");
  }

  /** Skizzenebene an die aktuelle Kamera anpassen (zoomt und verschiebt mit dem Bauteil). */
  private placeSketch(): void {
    const f = this.skActiveId ? this.activeSketch() : null;
    const g = this.skLayer.querySelector("#w3-skg");
    const fr = f ? this.frameOf(f) : null;
    if (!f || !fr || !g || !this.viewer) return;
    const o = fr.origin;
    const at = (d: number[], k: number) => this.viewer!.toScreen([o[0] + d[0] * k, o[1] + d[1] * k, o[2] + d[2] * k]);
    const s0 = at(fr.xDir, 0), su = at(fr.xDir, 1), sv = at(fr.yDir, 1);
    // Zeichnung in (u, −v): Bildschirm = s0 + u·(su−s0) − (−v)·(sv−s0)
    const m = new DOMMatrix([su.x - s0.x, su.y - s0.y, -(sv.x - s0.x), -(sv.y - s0.y), s0.x, s0.y]);
    this.skMatrix = m;
    g.setAttribute("transform", `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
    this.skUnitPx = 1 / (Math.hypot(m.a, m.b) || 1);
    this.refreshDims();
  }

  /** Element unter dem Punkt? (für Fingerbedienung: nur dann nicht drehen/verschieben) */
  private skDownHit(f: SketchFeature, p: UV): boolean {
    const vals = this.last?.paramValues ?? {};
    return !!hitShape(f.shapes.filter((x) => !x.ref), (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } }, p, 6 * this.skUnitPx);
  }

  /** Maße der Skizze, die gerade gezeigt werden sollen. */
  private dimItems(f: SketchFeature): DimItem[] {
    if (this.skLive.length && (this.skIn.start || (this.polyDraft && this.polyDraft.fid === f.id))) return this.skLive;
    const sel = this.skSel;
    if (!sel || sel.fid !== f.id) return [];
    const sh = f.shapes.find((x) => x.id === sel.sid);
    if (!sh) return [];
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    let g = geoOf(sh, val);
    if (!g) return [];
    const ms = this.skMoveSt;
    if (ms && ms.sid === sh.id && (ms.du || ms.dv)) { const moved = moveShape(sh, g, ms.du, ms.dv); g = geoOf(moved, val) ?? g; }
    // Größe am Element, Abstände zum gewählten Bezug (wie in der Maß-Leiste oben)
    const out = shapeDims(sh, g, 22 * this.skUnitPx).filter((d) => d.edit?.field !== "dx" && d.edit?.field !== "dy");
    const refs = (f as unknown as Feature3D).type !== "base" ? this.skRefLines(f) : [];
    for (const axis of ["x", "y"] as const) { const d = refDim(sh, g, axis, this.refFor(`${f.id}|${sh.id}`, sh, g, refs, axis)); if (d) out.push(d); }
    return out;
  }


  /** „Kanten übernehmen“: Rand der Fläche als Konturen in die Skizze (ein zweites Mal: wieder entfernen). */
  private toggleTakeEdges(f: SketchFeature): void {
    if (f.shapes.some((x) => x.ref)) {
      this.skShowEdges = false;
      if (this.sketchTool === "region") this.sketchTool = null;
      this.change(`${f.name}: übernommene Kanten entfernen`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = ff.shapes.filter((x) => !x.ref); ff.regions = activeRegions(ff); if (!ff.regions.length) delete ff.regions; });
      return;
    }
    this.skShowEdges = true;
    const rings = this.faceRings(f);
    if (!rings.length) { this.env.toast("In dieser Ebene liegt keine Fläche des Teils – die Kanten werden nur als Bezugslinien gezeigt."); this.render(); return; }
    const num = (n: number) => String(Math.round(n * 1000) / 1000);
    this.sketchTool = "region";
    this.change(`${f.name}: Kanten übernehmen`, (mm) => {
      const ff = mm.features.find((x) => x.id === f.id) as SketchFeature;
      for (const r of rings) { const sh = makeSketchShape("poly"); sh.ref = true; sh.closed = true; sh.pts = r.map((q) => ({ x: num(q.u), y: num(q.v) })); ff.shapes.push(sh); }
    });
    this.env.toast("Kanten übernommen. Jetzt den Bereich anklicken, der extrudiert werden soll – mit Strg mehrere.");
  }
  /** Dreiecke des Teils, die in der Skizzenebene liegen und nach außen zeigen → Umrisse in Skizzenkoordinaten */
  private faceRings(f: SketchFeature): UV[][] {
    const fr = this.frameOf(f), r = this.last;
    if (!fr || !r?.mesh) return [];
    const [ox, oy, oz] = fr.origin, N = fr.normal, X = fr.xDir, Y = fr.yDir;
    const V = r.mesh.vertices, T = r.mesh.triangles, tol = 0.02;
    const tris: [UV, UV, UV][] = [];
    for (let t = 0; t + 2 < T.length; t += 3) {
      const P = [T[t], T[t + 1], T[t + 2]].map((k) => [V[k * 3] - ox, V[k * 3 + 1] - oy, V[k * 3 + 2] - oz]);
      if (P.some((q) => Math.abs(q[0] * N[0] + q[1] * N[1] + q[2] * N[2]) > tol)) continue;
      const a = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], b = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(n[0], n[1], n[2]);
      if (!(l > 1e-12) || (n[0] * N[0] + n[1] * N[1] + n[2] * N[2]) / l < 0.999) continue;
      tris.push(P.map((q) => ({ u: q[0] * X[0] + q[1] * X[1] + q[2] * X[2], v: q[0] * Y[0] + q[1] * Y[1] + q[2] * Y[2] })) as [UV, UV, UV]);
    }
    return faceOutline(tris);
  }
  /** Bereich anklicken: wählen (Strg = dazu/weg) */
  private pickRegion(f: SketchFeature, p: UV): void {
    const vals = this.last?.paramValues ?? {};
    const val = (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } };
    const key = regionAt(f.shapes, val, p);
    if (!key) { this.env.toast("Dort ist kein Bereich – in die Fläche oder in ein Element klicken. Tipp: „Kanten übernehmen“ macht die ganze Fläche wählbar."); return; }
    const cur = activeRegions(f);
    const next = this.skCtrl ? (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]) : [key];
    this.change(`${f.name}: Bereich wählen`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; if (next.length) ff.regions = next; else delete ff.regions; });
  }

  /**
   * Kanten des Bauteils, die in der Skizzenebene liegen, und die Schnittlinien des Teils mit der Ebene
   * (Ebene im Inneren) – in Skizzenkoordinaten. Gerade Stücke in gleicher Flucht werden zusammengefasst.
   */
  private skRefLines(f: SketchFeature): RefLine[] {
    const fr = this.frameOf(f), r = this.last;
    if (!fr || !r?.mesh) return [];
    const key = `${f.id}|${r.ms}|${fr.origin.join(",")}|${fr.normal.join(",")}`;
    if (this.skRefCache?.key === key) return this.skRefCache.lines;
    const [ox, oy, oz] = fr.origin, N = fr.normal, X = fr.xDir, Y = fr.yDir;
    const dist = (x: number, y: number, z: number) => (x - ox) * N[0] + (y - oy) * N[1] + (z - oz) * N[2];
    const uv = (x: number, y: number, z: number): UV => ({ u: (x - ox) * X[0] + (y - oy) * X[1] + (z - oz) * X[2], v: (x - ox) * Y[0] + (y - oy) * Y[1] + (z - oz) * Y[2] });
    const segs: RefLine[] = [];
    const tol = 0.02;
    const L = r.edges?.lines;
    if (L) for (let i = 0; i + 5 < L.length; i += 6) {
      if (Math.abs(dist(L[i], L[i + 1], L[i + 2])) < tol && Math.abs(dist(L[i + 3], L[i + 4], L[i + 5])) < tol) segs.push({ a: uv(L[i], L[i + 1], L[i + 2]), b: uv(L[i + 3], L[i + 4], L[i + 5]) });
    }
    // Schnitt der Dreiecke mit der Ebene
    const V = r.mesh.vertices, T = r.mesh.triangles;
    for (let t = 0; t + 2 < T.length; t += 3) {
      const P = [T[t], T[t + 1], T[t + 2]].map((k) => [V[k * 3], V[k * 3 + 1], V[k * 3 + 2]]);
      const d = P.map((q) => dist(q[0], q[1], q[2]));
      if (Math.max(...d) <= tol || Math.min(...d) >= -tol) continue; // ganz auf einer Seite oder in der Ebene
      const pts: UV[] = [];
      for (let e = 0; e < 3; e++) {
        const a = P[e], b = P[(e + 1) % 3], da = d[e], db = d[(e + 1) % 3];
        if ((da > 0) !== (db > 0) && Math.abs(da - db) > 1e-12) { const k = da / (da - db); pts.push(uv(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)); }
      }
      if (pts.length === 2 && Math.hypot(pts[0].u - pts[1].u, pts[0].v - pts[1].v) > 1e-6) segs.push({ a: pts[0], b: pts[1] });
    }
    // senkrechte/waagrechte Stücke in gleicher Flucht zusammenfassen
    const out: RefLine[] = [];
    const vert = new Map<string, { c: number; lo: number; hi: number }[]>(), hor = new Map<string, { c: number; lo: number; hi: number }[]>();
    const add = (m: Map<string, { c: number; lo: number; hi: number }[]>, c: number, lo: number, hi: number) => {
      const k = (Math.round(c * 100) / 100).toFixed(2);
      const list = m.get(k) ?? [];
      // überlappende/anstoßende Bereiche verbinden
      let cur = { c, lo, hi };
      for (let i = list.length - 1; i >= 0; i--) { const q = list[i]; if (q.lo <= cur.hi + 1e-3 && cur.lo <= q.hi + 1e-3) { cur = { c, lo: Math.min(q.lo, cur.lo), hi: Math.max(q.hi, cur.hi) }; list.splice(i, 1); } }
      list.push(cur); m.set(k, list);
    };
    for (const s of segs) {
      if (Math.abs(s.a.u - s.b.u) < 1e-4) add(vert, (s.a.u + s.b.u) / 2, Math.min(s.a.v, s.b.v), Math.max(s.a.v, s.b.v));
      else if (Math.abs(s.a.v - s.b.v) < 1e-4) add(hor, (s.a.v + s.b.v) / 2, Math.min(s.a.u, s.b.u), Math.max(s.a.u, s.b.u));
      else out.push(s);
    }
    for (const l of vert.values()) for (const q of l) out.push({ a: { u: q.c, v: q.lo }, b: { u: q.c, v: q.hi } });
    for (const l of hor.values()) for (const q of l) out.push({ a: { u: q.lo, v: q.c }, b: { u: q.hi, v: q.c } });
    this.skRefCache = { key, lines: out };
    return out;
  }

  /** Maße neu zeichnen (auf dem Bauteil in Bildschirmpixeln, in der Grundskizze in mm). */
  private refreshDims(): void {
    const onPart = this.skLayer.querySelector("#w3-skdims");
    const f = this.activeSketch();
    if (onPart && f && this.skMatrix) {
      const m = this.skMatrix;
      this.renderDims(onPart, this.sketchTool === "cons" ? [] : this.dimItems(f), (q) => { const r = m.transformPoint(new DOMPoint(q.u, -q.v)); return { x: r.x, y: r.y }; }, 1);
      const cg = this.skLayer.querySelector("#w3-skcons");
      if (cg) conBadges(cg, { shapes: this.con.trial ?? f.shapes, list: f.constraints ?? [], num: this.numNow, state: this.sketchTool === "cons" ? this.con : null }, (q) => { const t = m.transformPoint(new DOMPoint(q.u, -q.v)); return { x: t.x, y: t.y }; }, (id) => { this.sketchTool = "cons"; this.resetCon(); this.con.edit = id; this.render(); });
      return;
    }
    const panel = this.props.querySelector("#w3-skdims-p");
    const svg = panel?.closest("svg") as SVGSVGElement | null;
    const pf = this.panelSketch();
    if (!panel || !svg || !pf) return;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    this.skUnitPx = 1 / (Math.hypot(ctm.a, ctm.b) || 1);
    this.renderDims(panel, this.sketchTool === "cons" ? [] : this.dimItems(pf), (q) => ({ x: q.u, y: -q.v }), this.skUnitPx);
  }

  /** Skizze, deren Zeichenfläche rechts im Eigenschaftenfeld steht (Grundskizze). */
  private panelSketch(): SketchFeature | null {
    const m = this.model;
    if (!m) return null;
    const f = this.preview ? m.features[0] : m.features.find((x) => x.id === this.selected);
    return f && (f.type === "base" && f.mode === "sketch") ? (f as unknown as SketchFeature) : null;
  }

  private renderDims(parent: Element, items: DimItem[], map: (q: UV) => { x: number; y: number }, px: number): void {
    renderDimItems(parent, items, map, px, (it, anchor) => { if (it.edit) this.openDimEdit(it.edit.sid, it.edit.field, it.value, anchor, it.edit.ref); });
  }

  /** Maß per Doppelklick ändern: Abstand verschiebt, Größe ändert das Element. */
  private openDimEdit(sid: string, field: DimField, value: number, anchor: Element, ref?: number): void {
    openDimInput(anchor, value, (v, raw) => {
      const f = this.model?.features.find((x) => ((x as unknown as SketchFeature).shapes ?? []).some((s) => s.id === sid)) as SketchFeature | undefined;
      const sh = f?.shapes.find((x) => x.id === sid);
      const vals = this.last?.paramValues ?? {};
      const g = sh ? geoOf(sh, (e: string) => { try { return evalExpr(e, vals); } catch { return NaN; } }) : null;
      if (!f || !sh || !g) return;
      try {
        const q = applyDim(sh, g, field, v, ref);
        const label = { w: "Breite", h: "Höhe", d: "Durchmesser", dx: "Abstand x", dy: "Abstand y", rx: "Abstand zur Kante (waagrecht)", ry: "Abstand zur Kante (senkrecht)" }[field];
        this.change(`${f.name}: ${label} = ${raw}`, (mm) => { const ff = mm.features.find((x) => x.id === f.id) as SketchFeature; ff.shapes = ff.shapes.map((x) => (x.id === q.id ? q : x)); });
      } catch (e) { this.env.toast(e instanceof Error ? e.message : String(e)); }
    });
  }

  /** Zeichnen auf dem Bauteil: linke Maustaste zieht Rechteck/Kreis; rechte/mittlere Taste und Mausrad bleiben bei der Ansicht. */
  private bindSketchLayer(): void {
    const host = this.viewHost;
    let pid = -1;
    const toLocal = (ev: PointerEvent) => {
      if (!this.skMatrix) return null;
      const r = host.querySelector("canvas")?.getBoundingClientRect() ?? host.getBoundingClientRect();
      const p = new DOMPoint(ev.clientX - r.left, ev.clientY - r.top).matrixTransform(this.skMatrix.inverse());
      return { u: Math.round(p.x), v: Math.round(-p.y) };
    };
    const unitPx = () => (this.skMatrix ? 1 / Math.hypot(this.skMatrix.a, this.skMatrix.b) : 1);
    host.addEventListener("pointerdown", (ev) => {
      const f = this.activeSketch();
      if (!f || ev.button !== 0 || !(ev.target instanceof HTMLCanvasElement)) return;
      this.skCtrl = ev.ctrlKey || ev.metaKey;
      const p = toLocal(ev);
      this.skUnitPx = unitPx();
      if (!this.sketchTool) {
        if (ev.pointerType === "touch" && !(p && this.skDownHit(f, p))) return;
        ev.stopPropagation();
        if (!p || !this.skDown(f, p, { x: ev.clientX, y: ev.clientY }, this.skLayer)) return;
        ev.preventDefault(); pid = ev.pointerId; host.setPointerCapture(ev.pointerId);
        return;
      }
      ev.stopPropagation(); ev.preventDefault();
      if (!p) return;
      this.skDown(f, p, { x: ev.clientX, y: ev.clientY }, this.skLayer); pid = ev.pointerId;
      host.setPointerCapture(ev.pointerId);
    }, { capture: true });
    host.addEventListener("pointermove", (ev) => {
      if (this.activeSketch() && ev.pointerType !== "touch") this.followMini(ev);
    });
    host.addEventListener("pointerleave", () => { const m = this.skLayer.querySelector<HTMLElement>("#w3-skmini"); if (m && !m.matches(":hover")) { m.hidden = true; this.miniPos = null; } });
    host.addEventListener("pointermove", (ev) => {
      const f = this.activeSketch();
      if (!f || (!this.sketchTool && !this.skMoveSt)) return;
      this.skUnitPx = unitPx();
      if (pid === ev.pointerId) ev.stopPropagation();
      else if (ev.buttons) return; // Verschieben mit der rechten Maustaste
      const p = toLocal(ev);
      if (p) this.skMove(f, p, this.skLayer);
    }, { capture: true });
    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      pid = -1;
      ev.stopPropagation();
      const f = this.activeSketch();
      const p = toLocal(ev);
      if (!f || !p || ev.type === "pointercancel") { this.skIn.start = null; this.skMoveSt = null; this.skLive = []; this.render(); return; }
      this.skUp(f, p, { x: ev.clientX, y: ev.clientY }, unitPx(), this.skLayer);
    };
    host.addEventListener("pointerup", finish, { capture: true });
    host.addEventListener("pointercancel", finish, { capture: true });
    host.addEventListener("dblclick", (ev) => { if (this.activeSketch() && this.penTool && this.polyDraft) { ev.stopPropagation(); this.guardDraft(() => this.render()); } }, { capture: true });
  }

  /** Kleine Leiste folgt der Maus; kommt der Zeiger in ihre Nähe, bleibt sie stehen (damit man sie anklicken kann). */
  private followMini(ev: PointerEvent): void {
    const mini = this.skLayer.querySelector<HTMLElement>("#w3-skmini");
    if (!mini) return;
    const hr = this.viewHost.getBoundingClientRect();
    const x = ev.clientX - hr.left, y = ev.clientY - hr.top;
    if (!mini.hidden) {
      // wie „Setzen“ in der Leitungsplanung: fährt man auf die Leiste zu, bleibt sie stehen
      const r = mini.getBoundingClientRect();
      const near = ev.clientX > r.left - 50 && ev.clientX < r.right + 20 && ev.clientY > r.top - 50 && ev.clientY < r.bottom + 20;
      if (near && !this.skIn.start) return;
    }
    if (this.skIn.start) { mini.classList.add("is-drawing"); } else mini.classList.remove("is-drawing");
    mini.hidden = false;
    const w = mini.offsetWidth || 220, hgt = mini.offsetHeight || 34;
    const px = Math.min(Math.max(4, x + 22), hr.width - w - 4), py = Math.min(Math.max(4, y + 22), hr.height - hgt - 4);
    this.miniPos = { x: px, y: py };
    mini.style.left = `${px}px`; mini.style.top = `${py}px`;
  }

  /** Körper-Eigenschaften (Maße, Volumen, Schwerpunkt, Werkstoff) anzeigen. */
  showBody(): void {
    if (this.polyDraft) { this.guardDraft(() => this.showBody()); return; }
    if (this.measure.on) this.toggleMeasure();
    if (this.selected === "wizard") return;
    this.clearPartSel();
    this.helpFocus = null;
    this.selected = null;
    this.render();
  }

  /* ---------------- Markieren, Farbe, Erklärung ---------------- */

  /** Ganzes Bauteil markieren (oder Markierung aufheben). */
  selectPart(on = true): void {
    if (!this.model || this.selected === "wizard" || !this.last?.mesh) { if (on) this.env.toast("Zuerst ein 3D-Teil erstellen."); return; }
    if (on) {
      this.pickedFace = null; this.pickedCyl = null; this.viewer?.selectFace(null);
      this.pickedEdges = []; this.viewer?.setSelectedEdges([]);
      this.selected = "part";
    } else if (this.selected === "part") this.selected = null;
    this.partSel = on;
    this.viewer?.setPartSelected(on);
    this.render();
  }

  private clearPartSel(): void {
    if (!this.partSel) return;
    this.partSel = false;
    this.viewer?.setPartSelected(false);
    if (this.selected === "part") this.selected = null;
  }

  /** Fläche, die gerade gefärbt würde (angetippt), sonst null = ganzes Bauteil */
  private colorTarget(): "face" | "part" { return this.selected === "face" && this.pickedFace && !this.partSel ? "face" : "part"; }

  private applyColor(target: "face" | "part", color: string): void {
    const pf = this.pickedFace;
    if (target === "face" && pf) {
      const v = this.viewer;
      this.change("Fläche einfärben", (m) => {
        const look = (m.look ??= {});
        // dieselbe Fläche nur einmal merken
        const faces = (look.faces ?? []).filter((x) => v?.faceAt(x.p, x.n)?.faceId !== pf.id);
        faces.push({ p: pf.point.map((n) => Math.round(n * 1e4) / 1e4) as [number, number, number], n: pf.normal.map((n) => Math.round(n * 1e4) / 1e4) as [number, number, number], color });
        look.faces = faces;
      });
    } else {
      this.change("Bauteil einfärben", (m) => {
        const look = (m.look ??= {});
        look.color = color;
        delete look.faces;
      });
    }
  }

  private setOpacity(pct: number): void {
    const op = Math.max(0.1, Math.min(1, 1 - pct / 100));
    this.change(`Durchsichtig ${pct} %`, (m) => { const look = (m.look ??= {}); if (op >= 1) delete look.opacity; else look.opacity = Math.round(op * 100) / 100; });
  }

  private resetLook(): void {
    this.change("Farben zurücksetzen", (m) => { delete m.look; });
  }

  /** Farbfelder (eigene Auswahl) und „Eigene Farbe“. */
  private colorRow(target: "face" | "part", idp: string): HTMLElement {
    const row = h("div", { class: "w3-swatches", role: "group", "aria-label": target === "face" ? "Farbe der Fläche" : "Farbe des Bauteils" });
    for (const [c, name] of SWATCHES) {
      const b = h("button", { type: "button", class: "w3-sw", "data-color": c, title: name, "aria-label": name, style: `background:${c}` });
      b.addEventListener("click", () => this.applyColor(target, c));
      row.append(b);
    }
    const cur = target === "part" ? this.model?.look?.color ?? DEFAULT_PART_COLOR : "#539bf5";
    const own = h("input", { type: "color", id: `${idp}-own`, value: cur, title: "Eigene Farbe wählen", "aria-label": "Eigene Farbe" }) as HTMLInputElement;
    own.addEventListener("change", () => this.applyColor(target, own.value));
    row.append(h("label", { class: "w3-sw-own", title: "Eigene Farbe" }, own, h("span", { text: "eigene" })));
    return row;
  }

  private opacityField(idp: string): HTMLElement {
    const pct = Math.round((1 - (this.model?.look?.opacity ?? 1)) * 100);
    const r = h("input", { type: "range", id: `${idp}-op`, min: "0", max: "90", step: "10", value: String(pct), "aria-label": "Durchsichtig in Prozent" }) as HTMLInputElement;
    const out = h("span", { class: "w3-op-val", text: `${pct} %` });
    r.addEventListener("input", () => { out.textContent = `${r.value} %`; });
    r.addEventListener("change", () => this.setOpacity(Number(r.value)));
    return h("div", { class: "field w3-op" }, h("label", { for: r.id, text: "Durchsichtig" }), h("div", { class: "w3-op-row" }, r, out));
  }

  private partFields(): Node[] {
    const clear = h("button", { type: "button", id: "w3-part-clear", text: "Markierung aufheben" });
    clear.addEventListener("click", () => this.selectPart(false));
    const reset = h("button", { type: "button", id: "w3-look-reset", text: "Farben zurücksetzen" });
    reset.addEventListener("click", () => this.resetLook());
    reset.disabled = !this.model?.look;
    return [h("h2", { text: "Ganzes Bauteil markiert" }),
      h("p", { class: "help", text: "Farbe und Durchsichtigkeit gelten für das ganze Teil. Das ist nur Darstellung: Maße, Zeichnung und STEP/STL bleiben unverändert." }),
      h("div", { class: "field" }, h("label", { text: "Farbe" }), this.colorRow("part", "w3-part")),
      this.opacityField("w3-part"),
      h("div", { class: "edge-actions" }, reset, clear)];
  }

  /** Knopf „Farbe“ oben: kleines Fenster unter dem Knopf. */
  toggleColorPop(anchor: HTMLElement): void {
    if (!this.colorPop.hidden) { this.colorPop.hidden = true; return; }
    if (!this.model || !this.last?.mesh || this.selected === "wizard") { this.env.toast("Zuerst ein 3D-Teil erstellen."); return; }
    this.renderColorPop();
    const r = anchor.getBoundingClientRect();
    this.colorPop.hidden = false;
    const w = this.colorPop.offsetWidth;
    this.colorPop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    this.colorPop.style.top = `${r.bottom + 6}px`;
  }

  private renderColorPop(): void {
    const t = this.colorTarget();
    const x = h("button", { type: "button", class: "w3-pop-close", id: "w3-cp-close", text: "×", title: "Schließen" });
    x.addEventListener("click", () => { this.colorPop.hidden = true; });
    const kids: Node[] = [h("div", { class: "w3-pop-head" }, h("span", { text: t === "face" ? "Farbe der angetippten Fläche" : "Farbe des ganzen Bauteils" }), x),
      this.colorRow(t, "w3-cp")];
    if (t === "part") kids.push(this.opacityField("w3-cp"));
    const reset = h("button", { type: "button", id: "w3-cp-reset", text: "Farben zurücksetzen" });
    reset.disabled = !this.model?.look;
    reset.addEventListener("click", () => this.resetLook());
    kids.push(h("div", { class: "edge-actions" }, reset),
      h("p", { class: "help", text: t === "face" ? "Für das ganze Teil: neben dem Teil einen Rahmen darüberziehen oder „Markieren“." : "Für eine einzelne Fläche: Fläche antippen, dann hier die Farbe wählen." }));
    this.colorPop.replaceChildren(...kids);
  }

  /** „Verrundung“/„Fase“ oben angetippt: angetippte Kanten bearbeiten oder erklären, wie es geht. */
  edgeHelp(type: "fillet" | "chamfer"): void {
    if (!this.model || this.selected === "wizard") { this.env.toast("Zuerst ein 3D-Teil erstellen."); return; }
    if (this.selected === "edges" && this.pickedEdges.length) {
      this.edgePopType = type;
      this.render();
      (this.edgePop.querySelector("#w3-pop-val") as HTMLInputElement | null)?.focus();
      return;
    }
    this.clearPartSel();
    this.helpFocus = { step: "edges", type };
    this.guideOpen = true;
    this.selected = null;
    this.render();
    this.env.toast(`${type === "fillet" ? "Verrundung" : "Fase"}: Jetzt die Kante am Teil antippen – rechts steht, wie es geht.`);
    this.props.querySelector("#w3-guide")?.scrollIntoView({ block: "start" });
  }

  /** Aktueller Schritt der Erklärung (aus dem Zustand des Modells). */
  private guideStep(): string {
    if (this.fem.aktiv) return this.fem.schritt();
    if (this.helpFocus) return this.helpFocus.step;
    if (this.patWiz) return "pattern";
    if (this.activePlaced()) return "place";
    const m = this.model;
    if (!m || this.selected === "wizard" || this.preview) {
      const base = m?.features[0] as { shapes?: unknown[] } | undefined;
      return base?.shapes?.length ? "height" : "sketch";
    }
    const types = new Set(m.features.map((f) => f.type));
    if (types.size <= 1) return "face";
    if (!types.has("fillet") && !types.has("chamfer")) return "edges";
    if (!m.look) return "look";
    return "drawing";
  }

  private guide3d(): HTMLElement {
    const extra: Node[] = [];
    const hf = this.helpFocus;
    if (hf?.step === "edges" && hf.type) {
      const all = h("button", { type: "button", id: "w3-edge-all", text: `${hf.type === "fillet" ? "Verrundung" : "Fase"} für alle Kanten anlegen` });
      all.addEventListener("click", () => { this.helpFocus = null; this.addFeature(hf.type!); });
      extra.push(all, h("p", { class: "help", text: "Legt einen Schritt für alle Kanten an. Welche Kanten, wählst du danach rechts." }));
    }
    const sec = guidePanel({ id: "w3-guide", toggleId: "w3-guide-toggle", steps: this.fem.aktiv ? STEPS_FEM : STEPS_3D, current: this.guideStep(), open: this.guideShown, extra, before: this.fem.aktiv ? [] : areaClips("3d"),
      onToggle: () => { if (this.selected === "wizard" && !this.helpFocus) this.guideOpenWizard = !this.guideOpenWizard; else this.guideOpen = !this.guideOpen; this.render(); } });
    if (hf) sec.classList.add("pl-guide-focus");
    const ch = this.cmdHelp ? CMD_HELP_3D[this.cmdHelp] : null;
    if (!ch) return sec;
    // Hinweisbild zum angeklickten Befehl oben (immer, unabhängig vom Schritt-für-Schritt)
    const x = h("button", { type: "button", class: "w3-cmdhelp-x", id: "w3-cmdhelp-close", text: "×", title: "Hinweis ausblenden", "aria-label": "Hinweis ausblenden" });
    x.addEventListener("click", () => { this.cmdHelp = null; this.render(); });
    const fig = h("div", { class: "pl-help-figure" });
    fig.innerHTML = ch.svg();
    const card = h("section", { class: "panel-section w3-cmdhelp", id: "w3-cmdhelp", "data-cmd": ch.id },
      h("div", { class: "w3-cmdhelp-head" }, h("h2", { text: `So geht’s: ${ch.title}` }), x), fig,
      h("p", { class: "pl-guide-text", text: ch.text }),
      h("p", { class: "pl-guide-why" }, h("strong", { text: "Warum? " }), ch.why),
      h("p", { class: "pl-guide-imp" }, h("strong", { text: "Wichtig: " }), ch.important));
    const wrap = h("div", { class: "w3-guidewrap" }, card, sec);
    return wrap;
  }

  setView(v: ViewName): void {
    if (this.activeSketch()) { this.env.toast("Während der Skizze ist Drehen gesperrt – erst „Fertig“ klicken."); return; }
    this.viewer?.setView(v);
  }
  setDisplay(m: DisplayMode): void {
    this.viewer?.setMode(m);
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-display]")) b.setAttribute("aria-pressed", String(b.dataset.display === m));
  }
  fit(): void { this.viewer?.fit(); }
  setSection(axis: "x" | "y" | "z" | null, pos: number, flip: boolean): void { this.viewer?.setSection(axis, pos, flip); }
  setGrid(on: boolean): void { this.viewer?.setGrid(on); }

  /* ---------------- Darstellung der Leisten ---------------- */

  render(): void {
    if (this.fem.aktiv) { this.renderFem(); return; }
    this.renderTree();
    this.updateSketchLayer();
    this.updatePlaceLayer();
    this.updateTiltWin();
    this.updatePatternWizard();
    this.bodyWin.sync(!!this.activeSketch());
    this.bodyWin.extra = this.isOpen && !this.preview ? this.freeTemplates() : [];
    this.bodyWin.drawLayer();
    this.autoHeightPopup();
    this.updatePivot();
    // gewählter Schritt im Konstruktionsbaum: seine Flächen am Teil leicht hervorheben
    const fid = this.patWiz?.source ?? (this.model && !this.measure.on && this.model.features.some((f) => f.id === this.selected) ? this.selected as string : null);
    this.viewer?.markFeature(fid ? this.last?.featureFaces?.[fid] ?? [] : []);
    this.renderParams();
    this.renderProps();
    this.renderInfo();
    this.renderEdgePop();
    this.renderFacePop();
    this.showPlanes();
    // Gewinde-Knopf im Menü leuchtet, sobald eine runde Fläche angetippt ist
    document.querySelector('[data-add3d="thread"]')?.classList.toggle("rb-hot", !!this.pickedCyl && this.isOpen);
  }

  /** Im Reiter „FEM-Analyse“ sind Baum, Fenster und Antippen Sache der Analyse; rechts steht nur Hilfe */
  private renderFem(): void {
    this.selected = null; this.pickedFace = null; this.pickedCyl = null; this.pickedEdges = [];
    if (this.measure.on) this.toggleMeasure();
    if (this.bodyWin.open) this.bodyWin.close();
    this.viewer?.selectFace(null); this.viewer?.setSelectedEdges([]); this.viewer?.markFeature([]);
    for (const l of [this.skLayer, this.plLayer, this.patLayer, this.exLayer, this.bodyWin.layer, this.hpWin, this.patWin, this.tiltWin, this.edgePop, this.facePop]) l.hidden = true;
    this.viewer?.setSketchMode(false);
    this.renderProps(); this.renderInfo();
    this.fem.render();
  }

  /** Vorlagen, die am Teil zu sehen sind: noch nirgends verwendet oder gerade gewählt (nicht während des Zeichnens) */
  private freeTemplates(): SketchFeature[] {
    const m = this.model, act = this.activeSketch();
    if (!m || act || this.measure.on) return [];
    const sel = m.features.find((x) => x.id === this.selected);
    const show = new Set(sel ? dependencies(m, sel).features : []);
    return m.features.filter((x): x is SketchFeature => x.type === "sketch" && !!x.profileOnly && !x.suppressed && (x.id === this.selected || show.has(x.id) || !dependents(m, x.id).length));
  }
  /** Gewählte Hilfsebene (oder die Ebene der aktiven Skizze) zeigen und das Teil dort aufschneiden. */
  private showPlanes(): void {
    if (!this.viewer) return;
    const f = this.model?.features.find((x) => x.id === this.selected);
    const id = f?.type === "plane" ? f.id : f?.type === "sketch" && f.planeRef ? f.planeRef : null;
    // Vorlage im Inneren des Teils: dort aufschneiden, damit man die Skizze sieht
    const inner = f?.type === "sketch" && f.profileOnly && !f.planeRef && !f.suppressed && this.isOpen && !this.measure.on && f.level.trim() !== "0" && this.activeSketch() === f ? this.frameOf(f) : null;
    const fr = inner ?? (id && this.isOpen && !this.measure.on ? this.last?.planes?.[id] ?? null : null);
    const key = fr ? `${id ?? f?.id}|${fr.origin.join(",")}|${fr.normal.join(",")}|${fr.xDir.join(",")}` : "";
    if (key === this.planeKey) return;
    this.planeKey = key;
    this.viewer.showPlane(fr);
    if (fr && id === this.pendingPlaneLook) { this.pendingPlaneLook = null; this.lookAtPlane(id as string); }
  }

  /** Fläche angetippt: „Skizze erstellen“, „Bohrung“ bzw. „Gewinde“ gleich an der Maus. */
  private renderFacePop(): void {
    const pf = this.pickedFace;
    const show = this.isOpen && !this.measure.on && !this.bodyWin.open && this.selected === "face" && !!pf;
    if (!show || !pf) { this.facePop.hidden = true; this.facePop.replaceChildren(); return; }
    const btn = (id: string, text: string, fn: () => void, hot = false) => {
      const b = h("button", { type: "button", id, text, class: hot ? "btn-create" : "" });
      b.addEventListener("click", fn);
      return b;
    };
    const items: HTMLElement[] = [];
    const c = this.pickedCyl && this.pickedCyl.faceId === pf.id ? this.pickedCyl : null;
    if (c) {
      items.push(btn("w3-fp-thread", `Gewinde (${c.internal ? "innen" : "außen"} Ø${fmt(2 * c.r)})`, () => this.addFeature("thread"), true));
      items.push(btn("w3-fp-axisplane", "Ebene durch Achse", () => this.addFeature("plane")));
    }
    if (this.pickedPlane()) {
      items.push(btn("w3-fp-sketch", "Skizze erstellen", () => this.addFeature("sketch"), !c));
      items.push(btn("w3-fp-plane", "Ebene erstellen von Fläche", () => this.addFeature("plane")));
      items.push(btn("w3-fp-hole", "Bohrung", () => this.addFeature("hole")));
      items.push(btn("w3-fp-pocket", "Tasche", () => this.addFeature("pocket")));
    }
    if (!items.length && !this.last?.mesh) { this.facePop.hidden = true; this.facePop.replaceChildren(); return; }
    const x = h("button", { type: "button", class: "w3-pop-close", id: "w3-fp-close", text: "×", title: "Schließen (Esc)" });
    x.addEventListener("click", () => { this.pickedFace = null; this.pickedCyl = null; this.viewer?.selectFace(null); this.showBody(); });
    this.facePop.replaceChildren(
      h("div", { class: "w3-pop-head" }, h("span", { text: c ? "Runde Fläche" : "Fläche" }), x),
      h("div", { class: "w3-fp-list" }, ...items),
      h("div", { class: "w3-fp-color" }, h("span", { class: "w3-fp-lab", text: "Farbe der Fläche" }), this.colorRow("face", "w3-fp")),
    );
    this.facePop.hidden = false;
    this.placeFacePop();
  }

  private placeFacePop(): void {
    if (this.facePop.hidden || !this.viewer || !this.pickedFace) return;
    const s = this.viewer.toScreen(this.pickedFace.point);
    const W = this.viewHost.clientWidth, H = this.viewHost.clientHeight;
    const w = this.facePop.offsetWidth || 180, hh = this.facePop.offsetHeight || 110;
    const x = Math.max(8, Math.min(W - w - 8, s.x + 16)), y = Math.max(8, Math.min(H - hh - 8, s.y + 16));
    this.facePop.style.left = `${x}px`; this.facePop.style.top = `${y}px`;
  }

  /** Kante angetippt: Radius/Fase gleich an der Kante eingeben. */
  private renderEdgePop(): void {
    const show = this.isOpen && this.selected === "edges" && this.pickedEdges.length > 0;
    if (!show) { this.edgePop.hidden = true; this.edgePop.replaceChildren(); return; }
    const n = this.pickedEdges.length;
    const keep = this.edgePop.querySelector<HTMLInputElement>("#w3-pop-val")?.value ?? "";
    const typeBtn = (t: "fillet" | "chamfer", text: string) => {
      const b = h("button", { type: "button", id: `w3-pop-${t}`, text, "aria-pressed": String(this.edgePopType === t) });
      b.addEventListener("click", () => { this.edgePopType = t; this.renderEdgePop(); const v = this.edgePop.querySelector("#w3-pop-val") as HTMLInputElement | null; v?.focus(); if (v?.value.trim()) this.trialEdge(t, v.value.trim()); });
      return b;
    };
    const inp = h("input", { id: "w3-pop-val", value: keep, inputmode: "decimal", autocomplete: "off", placeholder: this.edgePopType === "fillet" ? "Radius mm" : "Fase mm", "aria-label": this.edgePopType === "fillet" ? "Radius in mm" : "Fasenbreite in mm" });
    const ok = h("button", { type: "button", class: "btn-create", id: "w3-pop-ok", text: "OK" });
    const go = () => { this.clearTrial(); void this.edgeFeature(this.edgePopType, inp.value.trim()); };
    ok.addEventListener("click", go);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); if (e.key === "Escape") { this.clearTrial(); this.clearEdges(); } e.stopPropagation(); });
    // Vorschau am Teil beim Tippen
    inp.addEventListener("input", () => this.trialEdge(this.edgePopType, inp.value.trim()));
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

  private treeKey = "";
  private renderTree(): void {
    const m = this.model;
    const out: HTMLElement[] = [];
    if (!m) { this.tree.replaceChildren(h("p", { class: "help", text: "Noch kein 3D-Modell." })); return; }
    const nameOf = (id: string) => m.features.find((x) => x.id === id)?.name;
    m.features.forEach((f, i) => {
      const st = this.statusOf(f.id);
      const state = f.suppressed ? "off" : !st ? "wait" : !st.ok ? "error" : st.warnings.length ? "warn" : "ok";
      const b = h("button", { type: "button", class: `w3-node is-${state}${f.type === "sketch" && f.profileOnly ? " is-template" : ""}`, role: "treeitem", "data-id": f.id, "aria-selected": String(this.selected === f.id) });
      const nr = h("span", { class: "w3-nr", text: String(i + 1).padStart(2, "0") });
      const name = h("span", { class: "w3-name", text: f.name + (f.suppressed ? " (unterdrückt)" : "") });
      const det = h("span", { class: "w3-detail", text: this.summary(f) });
      const dot = h("span", { class: `mb-dot ${state === "error" ? "missing" : state === "warn" ? "warning" : "ok"}`, title: state === "error" ? st?.message ?? "" : state === "warn" ? st!.warnings.join(" ") : "in Ordnung" });
      b.append(dot, nr, name, det);
      b.addEventListener("click", () => this.guardDraft(() => { if (this.bodyWin.active) this.bodyWin.close(); this.selected = f.id; this.render(); }));
      b.addEventListener("dblclick", () => this.editFeature(f.id));
      const row = h("div", { class: "w3-treerow" }, b);
      if (!this.preview) {
        const more = h("button", { type: "button", class: "w3-more", "data-more": f.id, title: "Bearbeiten, umbenennen, unterdrücken …", "aria-label": `Menü für ${f.name}`, "aria-haspopup": "menu", text: "⋯" });
        more.addEventListener("click", () => this.openTreeMenu(f.id, more));
        b.addEventListener("contextmenu", (e) => { e.preventDefault(); this.openTreeMenu(f.id, more); });
        row.append(more);
      }
      out.push(row);
      if (st && !st.ok) {
        const err = h("div", { class: "w3-err", "data-err": f.id }, h("div", { text: st.message }));
        // Ursache und Folgen: welcher frühere Schritt schuld ist, welche späteren darunter leiden
        if (st.cause && nameOf(st.cause)) {
          const c = h("button", { type: "button", class: "w3-cause", "data-cause": st.cause, text: `Ursache: ${nameOf(st.cause)}` });
          c.addEventListener("click", () => { this.selected = st.cause!; this.render(); this.tree.querySelector(`[data-id="${CSS.escape(st.cause!)}"]`)?.scrollIntoView({ block: "nearest" }); });
          err.append(c);
        }
        const later = dependents(m, f.id).filter((x) => !x.suppressed);
        if (later.length) err.append(h("div", { class: "w3-later", text: `Betrifft auch: ${later.map((x) => x.name).join(", ")}` }));
        out.push(err);
      }
    });
    out.push(...this.bodyList(m));
    // Baum nur neu aufbauen, wenn sich etwas ändert – sonst ginge der Doppelklick auf einen Schritt verloren
    const key = out.map((e) => e.outerHTML).join("");
    if (key === this.treeKey && this.tree.childElementCount) return;
    if (this.tree.querySelector(".w3-rename")) return; // gerade wird umbenannt
    this.treeKey = key;
    this.tree.replaceChildren(...out);
  }
  /** Körperliste unter dem Baum (ab zwei Körpern): Name, Volumen, ausblenden */
  private bodyList(m: Model3D): HTMLElement[] {
    const bs = this.last?.bodies ?? [];
    if (this.preview || bs.length < 2) return [];
    const box = h("div", { class: "w3-bodies", id: "w3-bodies" }, h("div", { class: "w3-bodies-t", text: `Körper (${bs.length})` }));
    for (const b of bs) {
      const hidden = !!m.bodies?.[b.id]?.hidden, name = bodyName(m, b.id);
      const eye = h("button", { type: "button", class: "w3-eye", "data-eye": b.id, "aria-pressed": String(!hidden), title: hidden ? "Einblenden" : "Ausblenden (wird weiter berechnet und exportiert)", "aria-label": `${name} ${hidden ? "einblenden" : "ausblenden"}`, text: hidden ? "○" : "◉" });
      eye.addEventListener("click", () => this.change(`${name} ${hidden ? "einblenden" : "ausblenden"}`, (mm) => this.setBody(mm, b.id, { hidden: hidden ? undefined : true })));
      const nm = h("button", { type: "button", class: "w3-bodyname", "data-body": b.id, title: "Umbenennen" }, h("span", { text: name }), h("span", { class: "w3-detail", text: `${fmt(b.volume / 1000)} cm³` }));
      nm.addEventListener("click", () => this.inlineRename(nm, name, (v) => this.change(`Körper heißt ${v}`, (mm) => this.setBody(mm, b.id, { name: v }))));
      box.append(h("div", { class: `w3-bodyrow${hidden ? " is-hidden" : ""}` }, eye, nm));
    }
    return [box];
  }
  private setBody(m: Model3D, id: string, info: { name?: string; hidden?: true }): void {
    const all = { ...(m.bodies ?? {}) }, b = { ...(all[id] ?? {}), ...info };
    for (const k of ["name", "hidden"] as const) if (!b[k]) delete b[k];
    if (Object.keys(b).length) all[id] = b; else delete all[id];
    if (Object.keys(all).length) m.bodies = all; else delete m.bodies;
  }
  /** Name an Ort und Stelle ändern: Enter übernimmt, Esc verwirft */
  private inlineRename(at: HTMLElement, value: string, done: (v: string) => void): void {
    const inp = h("input", { class: "w3-rename", id: "w3-rename", value, autocomplete: "off", "aria-label": "Neuer Name", maxlength: "80" });
    let over = false;
    const end = (ok: boolean) => { if (over) return; over = true; const v = inp.value.trim(); inp.remove(); at.hidden = false; this.treeKey = ""; if (ok && v && v !== value) done(v); else this.renderTree(); };
    inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); });
    inp.addEventListener("blur", () => end(true));
    at.hidden = true; at.after(inp);
    inp.focus(); inp.select();
  }
  /** Schritt bearbeiten: im Fenster am Teil, in der Skizze bzw. in den Feldern rechts */
  editFeature(id: string): void {
    const f = this.model?.features.find((x) => x.id === id);
    if (!f || this.preview) return;
    this.selected = id;
    if (opensWindow(f) && !f.suppressed) { this.bodyWin.edit(f); return; }
    this.render();
    (this.props.querySelector("input:not([role=switch]), select") as HTMLElement | null)?.focus();
  }
  private openTreeMenu(id: string, at: HTMLElement): void {
    const m = this.model, f = m?.features.find((x) => x.id === id);
    if (!m || !f) return;
    const i = m.features.indexOf(f), base = f.type === "base";
    const node = () => this.tree.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const users = dependents(m, id);
    treeMenu(at, f.name, [
      { id: "edit", text: "Bearbeiten", run: () => this.editFeature(id), ...(f.suppressed ? { off: "Der Schritt ist unterdrückt – erst wieder aktivieren." } : {}) },
      { id: "rename", text: "Umbenennen", run: () => { const n = node(); if (n) this.inlineRename(n, f.name, (v) => this.change("Umbenennen", (mm) => { mm.features.find((x) => x.id === id)!.name = v; })); } },
      ...(base ? [] : [
        { id: "suppress", text: f.suppressed ? "Wieder aktivieren" : "Unterdrücken", run: () => this.suppressFeature(id) },
        { id: "up", text: "Nach oben", run: () => this.moveFeature(id, i - 1), ...(canMoveTo(m, id, i - 1) ? {} : { off: "Geht nicht: Der Schritt davor wird hier gebraucht." }) },
        { id: "down", text: "Nach unten", run: () => this.moveFeature(id, i + 1), ...(canMoveTo(m, id, i + 1) ? {} : { off: "Geht nicht: Ein späterer Schritt braucht diesen." }) },
        { id: "delete", text: users.length ? `Löschen … (${users.length} abhängig)` : "Löschen", danger: true, run: () => this.deleteFeature(id) },
      ]),
    ]);
  }
  private moveFeature(id: string, to: number): void { this.change("Reihenfolge ändern", (mm) => { const k = mm.features.findIndex((x) => x.id === id); const [x] = mm.features.splice(k, 1); mm.features.splice(to, 0, x); }); }
  private suppressFeature(id: string): void {
    const m = this.model!, f = m.features.find((x) => x.id === id)!;
    const set = (ids: string[], on: boolean) => this.change(on ? "Unterdrücken" : "Aktivieren", (mm) => { for (const x of mm.features) if (ids.includes(x.id)) { if (on) x.suppressed = true; else delete x.suppressed; } });
    if (f.suppressed) {
      // beim Aktivieren die unterdrückten Grundlagen mitnehmen, sonst bliebe der Schritt fehlerhaft
      const need = [id], add = (x: Feature3D) => { for (const d of dependencies(m, x).features) { const q = m.features.find((y) => y.id === d); if (q?.suppressed && !need.includes(d)) { need.push(d); add(q); } } };
      add(f);
      set(need, false);
      if (need.length > 1) this.env.toast(`Mit aktiviert: ${need.slice(1).map((d) => m.features.find((x) => x.id === d)?.name).join(", ")}`);
      return;
    }
    const later = dependents(m, id).filter((x) => !x.suppressed);
    if (!later.length) { set([id], true); return; }
    affectedDialog({ what: "suppress", name: f.name, affected: later, all: () => set([id, ...later.map((x) => x.id)], true), only: () => set([id], true) });
  }
  private deleteFeature(id: string): void {
    const m = this.model!, f = m.features.find((x) => x.id === id)!;
    const del = (ids: string[]) => { this.selected = null; this.change(ids.length > 1 ? `${f.name} und ${ids.length - 1} abhängige löschen` : `${f.name} löschen`, (mm) => { mm.features = mm.features.filter((x) => !ids.includes(x.id)); for (const k of ids) if (mm.bodies?.[k]) this.setBody(mm, k, { name: undefined, hidden: undefined }); }); };
    const later = dependents(m, id);
    if (!later.length) { del([id]); return; }
    affectedDialog({ what: "delete", name: f.name, affected: later, all: () => del([id, ...later.map((x) => x.id)]), only: () => del([id]) });
  }

  private summary(f: Feature3D): string {
    const v = (e: string) => { try { return fmt(evalExpr(e, this.last?.paramValues ?? {})); } catch { return e.trim() ? e : "?"; } };
    const own = this.model ? bodyFeatureText(f, this.model, v) : null;
    if (own !== null) return own;
    switch (f.type) {
      case "base": return f.mode === "import" && this.lastBase ? `${this.lastBase.spec.kind === "import" && this.lastBase.spec.format === "stl" ? "Netzmodell" : "Volumenmodell"} · ${baseSummary(this.lastBase.spec)}` : f.mode === "sketch" ? `Grundskizze · ${(f.shapes ?? []).length} El. · Höhe ${f.height ? v(f.height) : "fehlt"}` : this.lastBase ? `${f.mode === "revolve" ? "Rotation" : "Extrusion"} · ${baseSummary(this.lastBase.spec)}` : "";
      case "fillet": return `R ${v(f.radius)} · ${EDGE_SET_LABEL[f.edges]}`;
      case "chamfer": return `${v(f.size)} × 45° · ${EDGE_SET_LABEL[f.edges]}`;
      case "hole": return `Ø ${v(f.diameter)} · ${f.depthType === "through" ? "durch" : `tief ${v(f.depth)}`}${f.thread ? ` · ${f.thread}${f.threadDepth?.trim() ? ` × ${v(f.threadDepth)}` : ""}` : ""}${f.countersink ? " · Kegelsenkung" : f.counterbore ? " · Flachsenkung" : f.edgeChamfer != null ? " · Fase" : ""}${f.tilt ? ` · schräg ${f.tilt.angle}° zur ${f.tilt.label}` : ""} · ${f.at ? sketchPlaneLabel(f.at) : HOLE_FACE_LABEL[f.face ?? "top"]}`;
      case "pocket": return `${v(f.width)} × ${v(f.length)} × ${v(f.depth)}`;
      case "pattern": return f.kind === "rect" ? `${v(f.countX)} × ${v(f.countY)} Stück` : `${v(f.count)} Stück auf Kreis`;
      case "shell": return `Wand ${v(f.thickness)}`;
      case "groove": return `bei ${v(f.x)} · B ${v(f.width)} · T ${v(f.depth)}`;
      case "thread": return `${f.size || "Größe fehlt"} · ${f.kind === "internal" ? "innen" : "außen"} · ${f.lengthMode === "full" ? "ganze Fläche" : `L ${v(f.length)}`}`;
      case "sketch": return `${f.operation === "add" ? (f.newBody ? "Eigener Körper" : "Aufsetzen") : "Ausschneiden"} ${f.operation === "cut" && f.through ? "durch" : v(f.height)} · ${f.planeRef ? `auf ${this.model?.features.find((x) => x.id === f.planeRef)?.name ?? "?"}` : sketchPlaneLabel(f)} · ${f.shapes.length} El.`;
      case "plane": return f.mode === "axis" ? `durch Achse · ${v(f.angle || "0")}°${f.offset && f.offset !== "0" ? ` · ${v(f.offset)}` : ""}` : `${sketchPlaneLabel(f)} · Abstand ${f.offset.trim() ? v(f.offset) : "fehlt"}`;
      default: return "";
    }
  }

  private renderParams(): void {
    const m = this.model;
    const box: HTMLElement[] = [];
    const p = this.env.editor.project;
    { const th = this.preview ? this.preview.source?.thickness ?? null : thicknessOf(p); if (th) box.push(h("div", { class: "w3-param is-builtin" }, h("code", { text: "dicke" }), h("span", { text: `= ${fmt(th)} mm (aus 2D übernommen)` }))); }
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
          for (const f of mm.features) renameParam(f, (e) => e.replace(re, nu));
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
    this.info.textContent = `${fmt(b[1][0] - b[0][0])} × ${fmt(b[1][1] - b[0][1])} × ${fmt(b[1][2] - b[0][2])} mm · ${fmt(r.props.volume / 1000)} cm³ · ${!r.props.valid ? "UNGÜLTIG" : this.lastBase?.spec.kind === "import" && this.lastBase.spec.format === "stl" ? "Netzmodell (STL)" : "gültiger Volumenkörper"}${(r.bodies?.length ?? 1) > 1 ? ` · ${r.bodies!.length} Körper` : ""} · ${fmt(r.ms, 0)} ms`;
  }

  private guideCache: { key: string; el: HTMLElement } | null = null;
  /** Erklärung nur neu bauen, wenn sich etwas daran ändert (die Animationen laufen sonst weiter) */
  private guideKeyed(): HTMLElement {
    const key = `${this.guideStep()}|${this.guideShown}|${this.helpFocus?.step ?? ""}${this.helpFocus?.type ?? ""}|${this.cmdHelp ?? ""}`;
    if (this.guideCache?.key !== key) this.guideCache = { key, el: this.guide3d() };
    return this.guideCache.el;
  }

  private renderProps(): void {
    const m = this.model;
    const sec = h("section", { class: "panel-section" });
    if (this.fem.aktiv) sec.hidden = true;
    else if (this.selected === "wizard" && this.preview) sec.append(...this.wizardFields());
    else if (this.selected === "part" && this.partSel) sec.append(...this.partFields());
    else if (this.selected === "measure") sec.append(...this.measureFields());
    else if (this.selected === "edges" && this.pickedEdges.length) sec.append(...this.edgeFields());
    else {
      const f = m?.features.find((x) => x.id === this.selected);
      if (f) sec.append(...this.featureFields(f));
      else sec.append(...this.bodyFields());
    }
    const focus = document.activeElement?.id;
    // Erklärung immer oben (Wunsch des Betreibers: schneller und deutlicher erkennbar)
    const g = this.guideKeyed();
    this.props.replaceChildren(g, sec);
    if (focus && this.props.querySelector(`#${CSS.escape(focus)}`)) (document.getElementById(focus) as HTMLElement).focus();
  }

  /* --- Assistent --- */
  private wizardFields(): Node[] {
    const m = this.preview!;
    const base = m.features[0] as Extract<Feature3D, { type: "base" }>;
    const st = this.statusOf(base.id);
    const out: Node[] = [h("h2", { text: "Neues 3D-Teil" }),
      h("p", { class: "help", text: "Das 3D-Teil entsteht ganz im 3D-CAD: Grundform als Skizze zeichnen (Rechteck oder Kreis ziehen bzw. mit Maßen anlegen), Höhe eintragen, erstellen. Danach weitere Skizzen auf Flächen, Bohrungen, Radien, Fasen … Die Zeichnung entsteht aus dem 3D-Teil." })];
    const ex = (key: string, label: string, val: string, apply: (x: any, v: string) => void, unit = "mm") => {
      const inp = h("input", { id: `w3-${key}`, value: val, inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
      inp.addEventListener("change", () => this.change(`${label} = ${inp.value}`, (mm) => apply(mm.features[0], inp.value)));
      inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
      return field(`${label}${unit ? ` (${unit})` : ""}`, inp);
    };
    if (base.turn) out.push(...this.windowFields(base).slice(0, 1));
    const tb = h("button", { type: "button", id: "w3-wiz-turn", text: base.turn ? "Drehung einstellen" : "⟳ Drehen statt hochziehen (Drehteil)" });
    tb.addEventListener("click", () => { this.closeHeightPopup(); this.sketchTool = null; this.wizardSketchDone = true; this.bodyWin.turnBase(this.preview!.features[0] as Extract<Feature3D, { type: "base" }>); this.viewer?.setView("iso"); });
    if (base.shapes?.length) out.push(h("div", { class: "edge-actions" }, tb));
    const hf = ex("height", "Höhe", base.height ?? "", (x, v) => (x.height = v));
    const hin = hf.querySelector("input");
    if (hin) this.extrudePeek(hin, base.id);
    // Enter in der Höhe = Teil erstellen (Bestätigung), Verlassen des Felds übernimmt nur den Wert
    hin?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); this.wizardHeightEnter(hin.value.trim()); } }, { capture: true });
    if (hin) hin.title = "Höhe eintragen und mit Enter bestätigen – damit ist das Teil erstellt";
    if (!base.turn) out.push(hf);
    const dir = h("select", { id: "w3-direction" });
    for (const [v, l] of [["up", "nach oben"], ["down", "nach unten"], ["symmetric", "symmetrisch zur Grundebene"]]) dir.append(new Option(l, v));
    dir.value = base.direction;
    dir.addEventListener("change", () => { base.direction = dir.value as typeof base.direction; this.fitNext = true; this.schedule(); });
    if (!base.turn) out.push(field("Richtung", dir));
    out.push(...this.shapeEditor(base as unknown as SketchFeature));
    if (st && !st.ok) out.push(h("div", { class: "w3-missing", id: "w3-missing" }, h("strong", { text: "Noch nicht vollständig:" }), h("p", { text: st.message })));
    const ok = h("button", { type: "button", class: "btn-create", id: "w3-create", text: "3D-Teil erstellen" });
    ok.addEventListener("click", () => this.commitWizard());
    out.push(h("div", { class: "edge-actions" }, ok), h("p", { class: "help", text: this.last?.mesh ? "Vorschau: siehe 3D-Fläche." : "Vorschau erscheint, sobald Skizze und Höhe da sind." }));
    const openBtn = h("button", { type: "button", id: "w3-open-file", text: "STEP/STL-Datei öffnen …" });
    openBtn.addEventListener("click", () => document.getElementById("btn-3d-import")?.click());
    out.push(h("div", { class: "w3-open-alt" }, h("span", { text: "Teil schon in einem anderen CAD-Programm gezeichnet?" }), openBtn));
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
      // Vorschau am Teil beim Tippen (übernommen wird erst mit Enter bzw. beim Verlassen des Felds)
      if (key !== "height") this.trialField(inp, f.id, apply);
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
        if (f.mode === "import") {
          const sp = this.lastBase?.spec;
          const stl = sp?.kind === "import" && sp.format === "stl";
          if (sp?.kind === "import") out.push(h("span", { class: `w3-kind ${stl ? "is-mesh" : "is-solid"}`, id: "w3-import-kind", text: stl ? "Netzmodell (STL)" : "Volumenmodell (STEP)" }));
          out.push(h("p", { class: "help", id: "w3-import-info", text: sp?.kind === "import" ? `Grundkörper aus der ${sp.format.toUpperCase()}-Datei „${sp.name}“. ${stl ? "Das ist ein Dreiecksnetz: ebene Flächen sind ganze Flächen, Rundungen bleiben facettiert." : "Ebenen, Zylinder und Radien sind exakt. Die Schritte aus dem anderen Programm stehen nicht in der Datei, darum ist die Form selbst fest – alles Weitere geht wie gewohnt: Fläche antippen, dann Skizze, Bohrung, Tasche, Radius, Fase, Schale, Muster."}` : "" }));
          if (stl) out.push(...this.meshNote());
          const w = this.last?.status.find((x) => x.id === f.id)?.warnings ?? [];
          if (w.length) out.push(h("ul", { class: "w3-warn-list" }, ...w.map((t) => h("li", { text: t }))));
        } else if (f.mode === "sketch" && f.turn) {
          out.push(...this.windowFields(f), ...this.shapeEditor(f as unknown as SketchFeature));
        } else if (f.mode === "sketch") {
          out.push(h("p", { class: "help", text: "Grundform des 3D-Teils. Maße hier ändern – alle weiteren Schritte und die Zeichnung passen sich an." }));
          out.push(this.withPeek(ex("height", "Höhe", f.height ?? "", (x, v) => (x.height = v)), f.id));
          out.push(sel("direction", "Richtung", f.direction, [["up", "nach oben"], ["down", "nach unten"], ["symmetric", "symmetrisch"]], (x, v) => (x.direction = v)));
          out.push(...this.shapeEditor(f as unknown as SketchFeature));
        } else {
          out.push(h("p", { class: "help", text: `Grundform (${this.lastBase ? baseSummary(this.lastBase.spec) : ""}), früher einmalig aus einer 2D-Konstruktion übernommen. Sie ist von der 2D-Zeichnung unabhängig.` }));
          if (f.mode === "extrude") out.push(sel("direction", "Richtung", f.direction, [["up", "nach oben"], ["down", "nach unten"], ["symmetric", "symmetrisch"]], (x, v) => (x.direction = v)));
          else out.push(ex("angle", "Drehwinkel", f.angle, (x, v) => (x.angle = v), "°"));
        }
        break;
      case "fillet":
        out.push(ex("radius", "Radius", f.radius, (x, v) => (x.radius = v)), sel("edges", "Kanten", f.edges, edgeOpts, (x, v) => (x.edges = v)));
        break;
      case "chamfer":
        out.push(ex("size", "Fase (45°)", f.size, (x, v) => (x.size = v)), sel("edges", "Kanten", f.edges, edgeOpts, (x, v) => (x.edges = v)));
        break;
      case "hole": {
        if (f.at) {
          out.push(h("p", { class: "help", id: "w3-hole-at", text: `Sitzt auf: ${sketchPlaneLabel(f.at)}. Verschieben: auf der Fläche an die gewünschte Stelle tippen oder den Kreis ziehen (1-mm-Raster). Die Maße zu den Kanten stehen direkt am Teil – doppelt antippen und ändern.` }));
          const look = h("button", { type: "button", id: "w3-hole-look", text: "Senkrecht auf die Fläche schauen" });
          look.addEventListener("click", () => this.lookAtSketch(f.at!));
          out.push(h("div", { class: "edge-actions" }, look));
          out.push(ex("x", "x auf der Fläche", f.x, (x, v) => (x.x = v)), ex("y", "y auf der Fläche", f.y, (x, v) => (x.y = v)));
        } else {
          out.push(sel("face", "Fläche", f.face ?? "top", Object.entries(HOLE_FACE_LABEL) as [HoleFace, string][], (x, v) => (x.face = v)));
          out.push(h("p", { class: "help", text: (f.face ?? "top") === "top" ? (() => { const sp = this.lastBase?.spec; return sp?.kind === "import" ? "Lage ab dem Nullpunkt der Datei – x und y wie im Ursprungsprogramm (Nullpunkt: rote X- und grüne Y-Achse in der Ansicht)." : sp?.kind === "solid" ? "Lage ab dem Nullpunkt der Grundskizze." : "Lage ab der linken unteren Ecke des Teils (Scheibe: ab der Mitte)."; })() : "x = waagrecht auf der Fläche von links (aus Sicht vor der Fläche), y = Höhe ab der Unterseite." }));
          out.push(ex("x", "x", f.x, (x, v) => (x.x = v)), ex("y", "y", f.y, (x, v) => (x.y = v)));
          out.push(h("p", { class: "help", text: "Tipp: Fläche am Teil antippen und dort „Bohrung“ wählen – dann dreht sich die Ansicht auf die Fläche und die Bohrung lässt sich mit der Maus setzen." }));
        }
        out.push(ex("diameter", "Durchmesser (bei Gewinde: Kernloch)", f.diameter, (x, v) => (x.diameter = v)));
        out.push(sel("depthType", "Art", f.depthType, [["through", "Durchgangsbohrung"], ["blind", "Sacklochbohrung"]], (x, v) => (x.depthType = v)));
        if (f.depthType === "blind") {
          const ta = ex("tipAngle", "Spitzenwinkel des Bohrers", f.tipAngle ?? "", (x, v) => (x.tipAngle = v), "°");
          ta.querySelector("input")?.setAttribute("placeholder", "leer = 118");
          out.push(ex("depth", "Tiefe (ohne Spitze)", f.depth, (x, v) => (x.depth = v)), ta);
        }
        {
          type Sink = "none" | "cb" | "cs" | "chamfer";
          const cur: Sink = f.counterbore ? "cb" : f.countersink ? "cs" : f.edgeChamfer != null ? "chamfer" : "none";
          out.push(sel<Sink>("sink", "Senkung an der Oberfläche", cur, [["none", "keine"], ["cb", "Zylindrische Senkung (Flachsenkung)"], ["cs", "Kegelsenkung"], ["chamfer", "Fase 45° an der Kante"]], (x, v) => {
            x.counterbore = v === "cb" ? { diameter: "", depth: "" } : null;
            x.countersink = v === "cs" ? { diameter: "", angle: "" } : null;
            x.edgeChamfer = v === "chamfer" ? (x.edgeChamfer ?? "") : null;
          }));
          if (f.counterbore) out.push(ex("cbd", "Senkungs-Ø", f.counterbore.diameter, (x, v) => (x.counterbore.diameter = v)), ex("cbt", "Senkungstiefe", f.counterbore.depth, (x, v) => (x.counterbore.depth = v)));
          if (f.countersink) out.push(ex("csd", "Senkungs-Ø oben", f.countersink.diameter, (x, v) => (x.countersink.diameter = v)), ex("csa", "Senkwinkel (z. B. 90)", f.countersink.angle, (x, v) => (x.countersink.angle = v), "°"));
          if (cur === "chamfer") out.push(ex("hchamfer", "Fasenbreite", f.edgeChamfer ?? "", (x, v) => (x.edgeChamfer = v)));
          if (cur !== "none") out.push(h("p", { class: "help", text: "Maße der Senkung bitte z. B. aus der Schraubentabelle übernehmen – die App schlägt keine Werte vor." }));
          const th = h("input", { id: "w3-thread", value: f.thread, placeholder: "kein Gewinde – z. B. M8", autocomplete: "off", list: "w3-thread-list" });
          const dl = h("datalist", { id: "w3-thread-list" }, ...ISO_COARSE.map((t) => h("option", { value: t.name })));
          th.addEventListener("change", () => {
            const name = th.value.trim(), t = threadSize(name);
            this.change(`${f.name}: Gewinde ${name || "entfernt"}`, (mm) => {
              const x = mm.features.find((q) => q.id === f.id) as typeof f;
              x.thread = name;
              if (t) x.diameter = String(Math.round(threadProfile(t).tapDrill * 100) / 100);
            });
            if (t) this.env.toast(`${t.name}: Kernloch Ø ${fmt(threadProfile(t).tapDrill, 2)} mm nach ISO-Regelgewinde eingetragen.`);
          });
          out.push(field("Gewinde (Kernloch im Körper, Gewinde als Angabe)", th), dl);
          if (f.thread) {
            const td = ex("threadDepth", "Gewindetiefe", f.threadDepth ?? "", (x, v) => (x.threadDepth = v));
            td.querySelector("input")?.setAttribute("placeholder", "leer = ganze Bohrung");
            out.push(td);
          }
          out.push(h("p", { class: "help", text: "Im Körper wird bei Gewinde das Kernloch gebohrt; das Gewinde steht als Angabe in Zeichnung und Liste. Ein ausmodelliertes Gewinde gibt es über „Gewinde“ auf der Bohrungsfläche." }));
          const pat = h("button", { type: "button", id: "w3-hole-pattern", text: "Diese Bohrung vervielfachen (Muster)" });
          pat.addEventListener("click", () => this.addFeature("pattern"));
          out.push(h("div", { class: "edge-actions" }, pat));
        }
        break;
      }
      case "pocket":
        if (f.at) {
          out.push(h("p", { class: "help", id: "w3-pocket-at", text: `Sitzt auf: ${sketchPlaneLabel(f.at)}. x/y = linke untere Ecke der Tasche auf der Fläche. Verschieben: auf der Fläche antippen oder die Tasche ziehen. Die Maße zu den Kanten stehen am Teil – doppelt antippen und ändern.` }));
          const look = h("button", { type: "button", id: "w3-pocket-look", text: "Senkrecht auf die Fläche schauen" });
          look.addEventListener("click", () => this.lookAtSketch(f.at!));
          out.push(h("div", { class: "edge-actions" }, look));
        } else out.push(h("p", { class: "help", text: "Tasche von der Oberseite. x/y = linke untere Ecke der Tasche ab der linken unteren Ecke des Teils." }));
        out.push(ex("x", "x", f.x, (x, v) => (x.x = v)), ex("y", "y", f.y, (x, v) => (x.y = v)), ex("width", "Breite (x)", f.width, (x, v) => (x.width = v)), ex("length", "Länge (y)", f.length, (x, v) => (x.length = v)), ex("depth", "Tiefe", f.depth, (x, v) => (x.depth = v)), ex("radius", "Eckenradius", f.radius, (x, v) => (x.radius = v)));
        {
          const pat = h("button", { type: "button", id: "w3-pocket-pattern", text: "Diese Tasche vervielfachen (Muster)" });
          pat.addEventListener("click", () => this.addFeature("pattern"));
          out.push(h("div", { class: "edge-actions" }, pat));
        }
        break;
      case "pattern": {
        if (f.kind === "path") { out.push(...this.windowFields(f)); break; }
        const sources = m.features.filter((x) => (x.type === "hole" || x.type === "pocket" || x.type === "groove" || x.type === "sketch") && m.features.indexOf(x) < m.features.indexOf(f));
        out.push(sel("source", "Muster von", f.source, sources.map((x) => [x.id, x.name] as [string, string]), (x, v) => (x.source = v)));
        out.push(sel("kind", "Art", f.kind, [["rect", "Rechteckmuster"], ["circular", "Kreismuster"]], (x, v) => (x.kind = v)));
        {
          const src = m.features.find((x) => x.id === f.source);
          const onFace = src && (src.type === "hole" || src.type === "pocket") && src.at;
          out.push(h("p", { class: "help", id: "w3-pattern-help", text: onFace ? `Vervielfacht „${src!.name}“ auf ${sketchPlaneLabel(src!.at!)}: x und y wie bei der Bohrung auf dieser Fläche. Rechteckmuster: Anzahl und Abstand je Richtung (Abstand von Mitte zu Mitte). Kreismuster: Mitte des Lochkreises auf der Fläche und Anzahl.` : "Rechteckmuster: Anzahl und Abstand je Richtung (Mitte zu Mitte). Kreismuster: Mitte des Lochkreises und Anzahl, Gesamtwinkel 360° = gleichmäßig rundum." }));
        }
        if (f.kind === "rect") out.push(ex("countX", "Anzahl in x", f.countX, (x, v) => (x.countX = v), ""), ex("dx", "Abstand x", f.dx, (x, v) => (x.dx = v)), ex("countY", "Anzahl in y", f.countY, (x, v) => (x.countY = v), ""), ex("dy", "Abstand y", f.dy, (x, v) => (x.dy = v)));
        else out.push(ex("count", "Anzahl gesamt", f.count, (x, v) => (x.count = v), ""), ex("cx", "Mitte x", f.cx, (x, v) => (x.cx = v)), ex("cy", "Mitte y", f.cy, (x, v) => (x.cy = v)), ex("angle", "Gesamtwinkel", f.angle, (x, v) => (x.angle = v), "°"));
        break;
      }
      case "shell":
        out.push(h("p", { class: "help", text: "Höhlt den Körper aus, die Oberseite bleibt offen (Gehäuse)." }), ex("thickness", "Wandstärke", f.thickness, (x, v) => (x.thickness = v)));
        break;
      case "sketch":
        out.push(...(f.profileOnly ? this.templateFields(f) : this.sketchFields(f, ex, sel)));
        break;
      case "revolve": case "sweep": case "loft": case "rib": case "draft": case "mirror": case "combine":
        out.push(...this.windowFields(f));
        break;
      case "plane": {
        if (f.mode === "axis") {
          out.push(h("p", { class: "help", id: "w3-pl-help", text: "Ebene durch die Achse der runden Fläche. 0° = waagrecht davor (bei senkrechter Achse: Blick von vorn), 90° = um die Achse weitergedreht. Jeder Winkel von 0 bis 360° geht." }));
          out.push(ex("angle", "Winkel um die Achse", f.angle, (x, v) => (x.angle = v), "°"));
          out.push(ex("offset", "Abstand zur Achse (+/−)", f.offset, (x, v) => (x.offset = v)));
        } else {
          out.push(h("p", { class: "help", id: "w3-pl-help", text: `Parallel zur Fläche „${sketchPlaneLabel(f)}“. Positiver Abstand = vom Teil weg (für zusätzliche Körper), negativer Abstand = ins Teil hinein (für Hohlräume).` }));
          out.push(ex("offset", "Abstand (+ nach außen, − ins Teil)", f.offset, (x, v) => (x.offset = v)));
        }
        const sb = h("button", { type: "button", id: "w3-plane-sketch", class: "btn-create", text: "Skizze auf dieser Ebene" });
        sb.addEventListener("click", () => this.addFeature("sketch"));
        if (!this.last?.planes?.[f.id]) { sb.setAttribute("disabled", ""); sb.title = "Erst einen gültigen Abstand eintragen."; }
        out.push(h("div", { class: "edge-actions" }, sb), h("p", { class: "help", text: "Die Ebene ist nur sichtbar, solange sie oder eine Skizze darauf gewählt ist. Das Teil wird dabei an der Ebene aufgeschnitten." }));
        break;
      }
      case "thread": {
        const R = Number(f.cylR), D = 2 * R, inner = f.kind === "internal";
        const ax = parseAxis(f.axis);
        const names = ax ? axisEndNames(ax.dir) : { start: "Anfang", end: "Ende" };
        const sug = suggestThread(D, inner);
        const t = threadSize(f.size);
        out.push(h("p", { class: "help", id: "w3-thread-face", text: `${inner ? "Innengewinde in Bohrung" : "Außengewinde auf Bolzen"} Ø${fmt(D)} mm. ${sug ? `Vorschlag nach Durchmesser: ${sug.name}${inner ? ` (Kernloch ≈ Ø${fmt(threadProfile(sug).tapDrill)})` : ""}.` : `Kein Regelgewinde passt eindeutig zu Ø${fmt(D)} – bitte die Größe selbst wählen.`}` }));
        out.push(sel("size", "Gewinde (ISO-Regelgewinde)", f.size, [["", "– bitte wählen –"], ...ISO_COARSE.map((x) => [x.name, `${x.name} × ${String(x.P).replace(".", ",")}`] as [string, string])], (x, v) => { x.size = v; x.name = x.name.replace(/\s*\(M[\d,]+\)$/, "") + (v ? ` (${v})` : ""); }));
        out.push(sel("lengthMode", "Länge", f.lengthMode, [["full", "ganze Fläche"], ["start", `ab ${names.start}, mit Länge`], ["end", `ab ${names.end}, mit Länge`]], (x, v) => (x.lengthMode = v)));
        if (f.lengthMode !== "full") out.push(ex("length", "Gewindelänge", f.length, (x, v) => (x.length = v)));
        out.push(h("p", { class: "help", text: `Das Gewinde wird als Bild auf der Fläche gezeigt${t ? ` (Gänge mit Steigung ${String(t.P).replace(".", ",")} mm)` : ""} – wie in der technischen Zeichnung nach Norm. Das geht sofort; Körper, Volumen und STEP-Datei bleiben ohne ausmodellierte Gänge.` }));
        break;
      }
      case "groove":
        out.push(h("p", { class: "help", text: "Umlaufender Einstich (Rotationsausschnitt). Lage ab der linken Stirnseite." }), ex("x", "Lage", f.x, (x, v) => (x.x = v)), ex("width", "Breite", f.width, (x, v) => (x.width = v)), ex("depth", "Tiefe (radial)", f.depth, (x, v) => (x.depth = v)));
        break;
    }
    if (st && !st.ok) {
      const c = st.cause ? m.features.find((x) => x.id === st.cause) : null;
      if (c) { const b = h("button", { type: "button", id: "w3-goto-cause", text: `Zur Ursache: ${c.name}` }); b.addEventListener("click", () => { this.selected = c.id; this.render(); }); out.push(h("div", { class: "edge-actions" }, b)); }
    }
    if (st && !st.ok) out.push(h("div", { class: "w3-missing", id: "w3-feature-error" }, h("strong", { text: "Nicht berechnet: " }), st.message, h("p", { class: "help", text: "Das Modell bleibt beim letzten gültigen Stand; dieser Schritt wird übersprungen." })));
    if (st?.warnings.length) out.push(h("div", { class: "w3-warn" }, ...st.warnings.map((x) => h("p", { text: x }))));
    const deps = dependencies(m, f);
    const users = dependents(m, f.id).map((x) => x.name);
    out.push(h("p", { class: "help", id: "w3-deps", text: `Abhängig von: ${[...deps.features.map((id) => m.features.find((x) => x.id === id)?.name ?? "?"), ...deps.params.map((x) => `Parameter ${x}`)].join(", ") || "–"}${users.length ? ` · Davon abhängig: ${users.join(", ")}` : ""}` }));
    if (f.type !== "base") {
      const i = m.features.indexOf(f);
      const sup = h("button", { type: "button", id: "w3-suppress", text: f.suppressed ? "Wieder aktivieren" : "Unterdrücken" });
      sup.addEventListener("click", () => this.suppressFeature(f.id));
      const up = h("button", { type: "button", id: "w3-up", text: "Nach oben" });
      const down = h("button", { type: "button", id: "w3-down", text: "Nach unten" });
      if (!canMoveTo(m, f.id, i - 1)) up.setAttribute("disabled", "");
      if (!canMoveTo(m, f.id, i + 1)) down.setAttribute("disabled", "");
      up.addEventListener("click", () => this.moveFeature(f.id, i - 1));
      down.addEventListener("click", () => this.moveFeature(f.id, i + 1));
      const del = h("button", { type: "button", id: "w3-delete", class: "danger", text: "Löschen" });
      del.addEventListener("click", () => this.deleteFeature(f.id));
      out.push(h("div", { class: "edge-actions" }, sup, up, down, del));
      if (users.length) out.push(h("p", { class: "help", text: `Achtung: ${users.join(", ")} ${users.length === 1 ? "hängt" : "hängen"} davon ab. Vor dem Löschen oder Unterdrücken wird gefragt, was damit geschehen soll.` }));
    }
    return out;
  }

  /** Schritte mit eigenem Fenster: rechts nur die Beschreibung, bearbeitet wird am Teil */
  private windowFields(f: Feature3D): Node[] {
    const b = h("button", { type: "button", id: "w3-edit-window", class: "btn-create", text: f.type === "base" ? "Drehung bearbeiten" : "Bearbeiten (Fenster am Teil)" });
    b.addEventListener("click", () => this.editFeature(f.id));
    if (f.suppressed) b.setAttribute("disabled", "");
    return [h("p", { class: "help", id: "w3-window-info", text: this.summary(f) }), h("div", { class: "edge-actions" }, b)];
  }
  /** Vorlage (Profil, Bahn, Linie): kein eigener Körper */
  private templateFields(f: SketchFeature): Node[] {
    const users = dependents(this.model!, f.id).map((x) => x.name);
    const b = h("button", { type: "button", id: "w3-template-solid", text: "Doch hochziehen oder ausschneiden" });
    b.addEventListener("click", () => { this.change(`${f.name}: hochziehen`, (mm) => { delete (mm.features.find((x) => x.id === f.id) as SketchFeature).profileOnly; }); this.selected = null; this.sketchTool = null; this.render(); this.openHeightPopup(f.id); });
    if (users.length) { b.setAttribute("disabled", ""); b.title = `Wird verwendet von: ${users.join(", ")}`; }
    return [h("p", { class: "help", id: "w3-template-info", text: users.length ? `Vorlage für ${users.join(", ")}. Wird hier etwas geändert, passt sich der Körper an.` : "Vorlage ohne eigenen Körper. Oben Drehkörper, Bahnkörper, Übergang oder Rippe wählen und diese Skizze einsetzen." }), h("div", { class: "edge-actions" }, b), ...this.shapeEditor(f)];
  }

  /* --- Körper: Messen und Werkstoff --- */
  private bodyFields(): Node[] {
    const r = this.last;
    const out: Node[] = [h("h2", { text: "Körper" })];
    const m = this.model;
    if (!r?.props) { out.push(h("p", { class: "help", text: m ? "Kein gültiger Körper – siehe rote Schritte im Konstruktionsbaum." : "Noch kein 3D-Modell." })); return out; }
    const P = r.props, b = P.bbox;
    // Herkunft jedes Werts: berechnet (aus dem Körper), eingegeben (von dir) oder geschätzt (Richtwert bzw. Netz)
    type Src = "berechnet" | "eingegeben" | "geschätzt";
    const sp = this.lastBase?.spec, net = sp?.kind === "import" && sp.format === "stl";
    const calc: Src = net ? "geschätzt" : "berechnet";
    const why: Record<Src, string> = { berechnet: "Vom CAD-Kern aus der Form berechnet", eingegeben: "Von dir eingetragen", geschätzt: net ? "Angenähert: aus einem Dreiecksnetz (STL) gerechnet" : "Mit einem Richtwert gerechnet, bitte mit dem Datenblatt abgleichen" };
    const mat = m?.material;
    const table = MATERIALS.find((x) => x.name === mat?.name);
    const densSrc: Src = table && table.density === mat?.density ? "geschätzt" : "eingegeben";
    const rows: [string, string, Src | null][] = [
      ["Außenmaße (x × y × z)", `${fmt(b[1][0] - b[0][0])} × ${fmt(b[1][1] - b[0][1])} × ${fmt(b[1][2] - b[0][2])} mm`, "berechnet"],
      ["Volumen", `${fmt(P.volume / 1000, 3)} cm³`, calc],
      ["Oberfläche", `${fmt(P.area / 100, 2)} cm²`, calc],
      ["Schwerpunkt", `${fmt(P.center[0])} / ${fmt(P.center[1])} / ${fmt(P.center[2])} mm`, calc],
      ["Flächen / Kanten", `${P.faces} / ${P.edgesCount}`, null],
      ["Geometrie", !P.valid ? "UNGÜLTIG" : net ? "Netzmodell (STL): geschlossen, aus ebenen Dreiecksflächen" : "gültiger, geschlossener Volumenkörper (B-Rep)", null],
    ];
    if (mat?.name) rows.push(["Werkstoff", mat.name, "eingegeben"]);
    if (mat?.density) {
      rows.push(["Dichte", `${fmt(mat.density, 3)} g/cm³`, densSrc]);
      rows.push(["Masse (Gewicht)", mass((P.volume / 1000) * mat.density), net || densSrc === "geschätzt" ? "geschätzt" : "berechnet"]);
    }
    const tag = (x: Src | null) => (x ? [h("span", { class: `w3-src is-${x === "berechnet" ? "calc" : x === "eingegeben" ? "user" : "est"}`, title: why[x], text: x })] : []);
    out.push(h("dl", { class: "w3-dl", id: "w3-body" }, ...rows.flatMap(([k, v, x]) => [h("dt", { text: k }), h("dd", {}, h("span", { text: v }), ...tag(x))])));
    out.push(h("p", { class: "help", id: "w3-src-note", text: `berechnet = aus der Form gerechnet · eingegeben = von dir eingetragen · geschätzt = ${net ? "aus dem Dreiecksnetz bzw. einem Richtwert angenähert" : "mit einem Richtwert gerechnet"}.` }));
    if (!mat?.density) out.push(h("p", { class: "help", id: "w3-mass-missing", text: "Masse: erst mit Werkstoff oder Dichte (unten) – ohne Angabe wird nichts angenommen." }));
    if (net) out.push(...this.meshNote());
    const bs = r.bodies ?? [];
    if (m && bs.length > 1) {
      const t = h("table", { class: "w3-bodytable", id: "w3-bodytable" }, h("tr", {}, ...["Körper", "Volumen", ...(mat?.density ? ["Masse"] : []), "Schwerpunkt"].map((x) => h("th", { text: x }))));
      for (const q of bs) t.append(h("tr", {}, h("td", { text: bodyName(m, q.id) }), h("td", { text: `${fmt(q.volume / 1000)} cm³` }), ...(mat?.density ? [h("td", { text: mass((q.volume / 1000) * mat.density) })] : []), h("td", { text: q.center.map((x) => fmt(x, 1)).join(" / ") })));
      out.push(h("h2", { text: `Einzelne Körper (${bs.length})` }), t, h("p", { class: "help", text: "Oben stehen die Werte aller Körper zusammen. Überschneiden sich Körper, zählt der gemeinsame Bereich doppelt – dann mit „Körper verrechnen“ vereinigen." }));
    }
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
      out.push(field("Werkstoff", s), field("Dichte (g/cm³)", d), h("p", { class: "help", text: src ? `Richtwert (${src}); bitte mit dem Datenblatt abgleichen und bei Bedarf ändern.` : "Dichte eintragen, um die Masse zu berechnen." }));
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
      if (!planar) { sb.setAttribute("disabled", ""); sb.title = "Skizzen gehen nur auf ebenen Flächen (nicht auf runden)."; }
      const acts = h("div", { class: "edge-actions" }, sb, hb);
      const c = this.pickedCyl;
      if (c && c.faceId === f.id) {
        const tb = h("button", { type: "button", id: "w3-thread-here", class: "btn-create", text: "Gewinde" , title: `${c.internal ? "Innengewinde (Bohrung)" : "Außengewinde (Bolzen)"} auf diese Zylinderfläche Ø${fmt(2 * c.r)}` });
        tb.addEventListener("click", () => this.addFeature("thread"));
        acts.prepend(tb);
        out.push(h("p", { class: "help", id: "w3-cyl-info", text: `Runde Fläche: ${c.internal ? "Bohrung" : "Bolzen"} Ø${fmt(2 * c.r)} mm – „Gewinde“ setzt ein ISO-Regelgewinde darauf.` }));
      }
      out.push(acts);
      if (!planar) out.push(h("p", { class: "help", text: sb.title }));
    }
    return out;
  }

  /** STL offen beim Namen nennen: was mit einem Dreiecksnetz geht und was nicht */
  private meshNote(): Node[] {
    return [h("div", { class: "w3-meshnote", id: "w3-meshnote" }, h("strong", { text: "Netzmodell (STL) – nicht voll bearbeitbar" }),
      h("p", { text: "Eine STL-Datei enthält nur Dreiecke, keine Maße und keine echten Rundungen." }),
      h("ul", {},
        h("li", { text: "Geht: Skizzen, Bohrungen, Taschen und Körper auf ebenen Flächen dazusetzen oder abziehen." }),
        h("li", { text: "Geht nur eingeschränkt: Radius, Fase, Formschräge, Aushöhlen – an facettierten Rundungen meist nicht." }),
        h("li", { text: "Geht nicht: vorhandene Maße, Bohrungen oder Radien der Datei ändern; Gewinde auf runde Flächen." })),
      h("p", { text: "Gibt es das Teil auch als STEP, lieber die STEP-Datei öffnen: Dort bleiben Zylinder und Radien exakt." }))];
  }

  /** Element zum Messen hinzufügen (höchstens zwei; das dritte beginnt eine neue Messung). */
  private addMeasure(e: { kind: "edge" | "face"; id: number; group?: number } | null): void {
    const m = this.measure;
    if (!e) m.ents = [];
    else if (m.ents.some((x) => x.kind === e.kind && x.id === e.id)) m.ents = m.ents.filter((x) => !(x.kind === e.kind && x.id === e.id));
    else m.ents = m.ents.length >= 2 ? [e] : [...m.ents, e];
    m.result = null;
    this.viewer?.setSelectedEdges(m.ents.filter((x) => x.kind === "edge").map((x) => x.group!));
    this.viewer?.markFaces(m.ents.filter((x) => x.kind === "face").map((x) => x.id));
    this.viewer?.selectFace(null);
    this.selected = "measure";
    this.render();
    if (!m.ents.length) return;
    const ents = m.ents.map(({ kind, id }) => ({ kind, id }));
    void this.client.request<MeasureResult>({ type: "measure", entities: ents }).then((r) => {
      if (this.measure.ents.length !== ents.length || this.measure.ents.some((x, i) => x.id !== ents[i].id)) return;
      this.measure.result = r;
      this.render();
    }).catch((err) => this.env.toast(`Messen: ${err instanceof Error ? err.message : String(err)}`, "error"));
  }

  private measureFields(): Node[] {
    const out: Node[] = [h("h2", { text: "Messen" }), h("p", { class: "help", text: "Kanten, Radien oder Flächen antippen – ein Element zeigt seine Werte, zwei Elemente zusätzlich Abstand und Winkel. Gemessen wird exakt am Volumenkörper. Taste M oder Esc beendet." })];
    const m = this.measure;
    if (!m.ents.length) out.push(h("p", { class: "help", id: "w3-measure-empty", text: "Noch nichts gewählt." }));
    const r = m.result;
    m.ents.forEach((e, i) => {
      const it = r?.items[i];
      const box = h("div", { class: "w3-measure-item", "data-testid": `measure-item-${i}` });
      box.append(h("h3", { text: `${i + 1}. ${it ? it.type : e.kind === "edge" ? "Kante" : "Fläche"}` }));
      if (it) box.append(h("dl", {}, ...it.lines.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })])));
      else box.append(h("p", { class: "help", text: r ? "Element nicht mehr vorhanden." : "wird berechnet …" }));
      out.push(box);
    });
    if (r && r.pair.length) out.push(h("div", { class: "w3-measure-pair", id: "w3-measure-pair" }, h("h3", { text: "Zwischen 1 und 2" }), h("dl", {}, ...r.pair.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })]))));
    if (m.ents.length) { const c = h("button", { type: "button", id: "w3-measure-clear", text: "Neu messen" }); c.addEventListener("click", () => this.addMeasure(null)); out.push(h("div", { class: "edge-actions" }, c)); }
    return out;
  }

  /* ---------------- Export ---------------- */

  async exportSTEP(): Promise<{ name: string; text: string; check: { valid: boolean; volumeDiff: number; schema: string; cylinders: number; planes: number } } | null> {
    if (!this.last?.mesh) { this.env.toast("Kein gültiger Körper zum Exportieren."); return null; }
    const r = await this.client.request<{ text: string; check: { valid: boolean; volumeDiff: number; schema: string; cylinders: number; planes: number } }>({ type: "step", names: Object.fromEntries((this.last.bodies ?? []).map((b) => [b.id, stepName(bodyName(this.model!, b.id))])) });
    const mark = exportMark();
    const text = r.text.replace(/FILE_DESCRIPTION\(\('[^']*'\)/, mark ? `FILE_DESCRIPTION(('Volumenkoerper','${mark}')` : "FILE_DESCRIPTION(('Volumenkoerper')");
    return { name: fileBase(this.env.editor.project) + ".step", text, check: r.check };
  }

  async exportSTL(o: { tolerance: number; angular: number; binary: boolean; scale: number }): Promise<{ name: string; data: Uint8Array; check: MeshCheck; preview: { vertices: Float32Array; triangles: Uint32Array } } | null> {
    if (!this.last?.mesh) { this.env.toast("Kein gültiger Körper zum Exportieren."); return null; }
    const mark = exportMark();
    const label = (mark || "Volumenkoerper").replace(/\s+/g, "_").slice(0, 70);
    const r = await this.client.request<{ data: Uint8Array; check: MeshCheck; preview: { vertices: Float32Array; triangles: Uint32Array } }>({ type: "stl", ...o, name: label });
    const data = o.binary ? withStlHeader(r.data, (mark ? `${mark} Volumenkoerper` : "Volumenkoerper").slice(0, 80)) : r.data;
    return { name: fileBase(this.env.editor.project) + ".stl", data, check: r.check, preview: r.preview };
  }

  /** Export-Dialog. */
  openExport(): void {
    const dlg = document.getElementById("w3-export") as HTMLDialogElement;
    const body = dlg.querySelector<HTMLElement>(".w3-export-body")!;
    const msg = h("div", { class: "w3-export-msg", id: "w3-export-msg", role: "status" });
    const modelled = this.model?.features.filter((f) => f.type === "thread" && !f.suppressed).length ?? 0;
    const simple = this.model?.features.some((f) => f.type === "hole" && f.thread) || this.env.editor.project.shapes.some((s) => s.kind === "hole" && s.thread);
    const threadNote = simple || modelled ? `Gewinde: ${simple ? "Bohrungsgewinde vereinfacht (Kernloch). " : ""}Ausmodellierte Gewinde: ${modelled || "keine"}.` : "Gewinde: keine im Modell.";
    // STEP
    const stepBtn = h("button", { type: "button", class: "btn-create", id: "w3-step", text: "STEP exportieren (.step)" });
    stepBtn.addEventListener("click", async () => {
      msg.textContent = "STEP wird erzeugt und geprüft …";
      try {
        const r = await this.exportSTEP();
        if (!r) { msg.textContent = ""; return; }
        this.env.download(r.name, new Blob([r.text], { type: "application/step" }));
        msg.textContent = `STEP gespeichert: ${r.name}. Schema ${r.check.schema}, exakte Geometrie (${r.check.planes} Ebenen, ${r.check.cylinders} Zylinderflächen). Wieder eingelesen: ${r.check.valid ? "gültig" : "UNGÜLTIG"}, Volumenabweichung ${fmt(r.check.volumeDiff * 100, 4)} %. Einheit mm.`;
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
        msg.textContent = `STL gespeichert: ${r.name}. Netz geeignet für die Weiterverarbeitung.`;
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

/** Körpername für die STEP-Datei (nur ASCII, Umlaute ausgeschrieben) */
const stepName = (s: string) => s.replace(/[äöüÄÖÜß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" })[c]!).normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/'/g, "").trim() || "Koerper";
const mass = (g: number) => (g >= 1000 ? `${fmt(g / 1000, 3)} kg` : `${fmt(g, 1)} g`);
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

/** Farbfelder für „Farbe“ (eigene Auswahl, nur Darstellung) */
const SWATCHES: [string, string][] = [
  [DEFAULT_PART_COLOR, "Standardgrau"], ["#e5534b", "Rot"], ["#f0883e", "Orange"], ["#e3b341", "Gelb"], ["#57ab5a", "Grün"],
  ["#39c5cf", "Türkis"], ["#539bf5", "Blau"], ["#986ee2", "Violett"], ["#f4f4f4", "Weiß"], ["#3a3f46", "Anthrazit"],
];
