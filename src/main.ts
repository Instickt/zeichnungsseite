import "./pruefen";
import "./dragPopups";
import "./ribbonFit";
import { setupHeightPop2D } from "./heightPop2d";
import { setupShare } from "./share";
import { resetHelp } from "./guide";
import "./style.css";
import { dims2dHooks } from "./dims2d";
import "./bkb.css";
import { setupPanelToggle, setupViewBar } from "./layout";
import { flatPoints } from "./arcs";
import { DrawingCanvas } from "./canvas";
import { Editor } from "./editor";
import { bounds } from "./geometry";
import { renderProject } from "./render";
import { Panel } from "./panel";
import { SheetDialog, todayIso } from "./sheetDialog";
import { exportDrawing } from "./exporter";
import { loadPdf } from "./pdf";
import { loadBrand } from "./branding";
import { setupBranding } from "./brandingDialog";
import { sheetBrandSvg } from "./exporter";
import { setupSaveReminder } from "./saveReminder";
import { autosave, clearAutosave, loadAutosave, parseHistory, parseProject, projectFilename, serializeBkbcadx, serializeProject, ProjectFileError } from "./storage";
import type { Workspace3D } from "./cad/ws3d";
import type { DisplayMode, ViewName } from "./cad/viewer";
import type { Feature3D } from "./cad/model3d";
import { views3dStore } from "./cad/views3d";
import { emptyProject, makeShaftSegment } from "./model";
import { placeSegments } from "./shaft";
import { discSection, sectionOffset } from "./disc";
import { contourWithContent, ContourTool, EdgeCornerTool, HoleTool, PolygonTool, radiusFromFlats, NotchTool, RectTool, RefLineTool, SelectTool, SketchTool, SlotTool, ToolContext, type AnyTool, type ToolId } from "./tools";
import { ArcTool, LineTool, PolylineTool, RoundTool } from "./drawTools";
import { ExtendTool, JoinTool, MirrorTool, MoveTool, OffsetTool, RingPatternTool, RotateTool, RowPatternTool, SplitTool, TrimTool } from "./editTools";
import { setupDimsPop } from "./dimsPop";
import { ToolPop } from "./toolPop";
import { slotOutline } from "./slot";
import { UNITS, formatLength, mmPerUnit, parseLength, type Unit } from "./units";
import type { Point } from "./viewport";
import { applyIcons } from "./icons";
import { setupCommandSearch, setupRibbon, propertiesHeader } from "./ribbon";
import { ModelBrowser } from "./modelBrowser";
import "./mobile/shell";
import { countVisit } from "./live/visits";
import { onSave } from "./fresh";

// Direkt ins 3D-CAD geöffnet: 3D-Teil und CAD-Kern gleichzeitig holen, nicht erst nacheinander, wenn die Oberfläche steht
if (location.hash === "#3d") {
  void import("./cad/ws3d").catch(() => { /* Meldung kommt beim Öffnen */ });
  void import("./cad/client").then((c) => c.prewarmCad()).catch(() => { /* lädt dann beim Rechnen */ });
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// bkbCAD X: eigene Symbole in Menüband und Titelleiste
applyIcons();

const canvas = new DrawingCanvas($("canvas-host"));
const editor = new Editor();
let unit: Unit = "mm";

const hint = $("hint");
const ctx = new ToolContext(editor, canvas, (t) => (hint.textContent = t), () => renderAll(), () =>
  // nach dem Anlegen zurück auf „Auswählen“ (Auswahl bleibt), damit ein weiterer Klick nichts Neues setzt
  queueMicrotask(() => { const sel = editor.selection; setTool("select"); if (sel) editor.select(sel); }));

const tools: Record<ToolId, AnyTool> = {
  select: new SelectTool(ctx),
  sketch: new SketchTool(ctx),
  contour: new ContourTool(ctx),
  edges: new EdgeCornerTool(ctx, () => updateEdgeOps()),
  polygon: new PolygonTool(ctx, (mm) => formatLength(mm, unit)),
  rect: new RectTool(ctx),
  hole: new HoleTool(ctx),
  slot: new SlotTool(ctx),
  langloch: new SlotTool(ctx, "through"),
  notch: new NotchTool(ctx),
  step: new NotchTool(ctx, true),
  center: new RefLineTool(ctx, "center"),
  symmetry: new RefLineTool(ctx, "symmetry"),
  section: new RefLineTool(ctx, "section"),
  // Zeichnen & Ändern
  line: new LineTool(ctx),
  polyline: new PolylineTool(ctx),
  arc: new ArcTool(ctx),
  circle: new RoundTool(ctx, false),
  ellipse: new RoundTool(ctx, true),
  trim: new TrimTool(ctx),
  extend: new ExtendTool(ctx),
  split: new SplitTool(ctx),
  join: new JoinTool(ctx),
  offset: new OffsetTool(ctx),
  move: new MoveTool(ctx, false),
  copy: new MoveTool(ctx, true),
  rotate: new RotateTool(ctx),
  mirror: new MirrorTool(ctx),
  rowpattern: new RowPatternTool(ctx),
  ringpattern: new RingPatternTool(ctx),
};
let currentTool: ToolId = "select";
let edgeType: "radius" | "chamfer" | null = null;

function setTool(id: ToolId) {
  canvas.tool?.onCancel();
  currentTool = id;
  canvas.tool = tools[id];
  tools[id].activate();
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
    b.setAttribute("aria-pressed", String(b.dataset.tool === id));
  }
  $("contour-actions").hidden = id !== "contour";
  $("polygon-actions").hidden = id !== "polygon";
  document.body.dataset.activeTool = id;
  // Hinweisbild zum Befehl; beim Zurückspringen auf „Auswahl“ bleibt es stehen, bis ein anderer Befehl kommt
  if (id !== "select") panelRef?.showCommandHelp(id);
  edgeType = null;
  updateEdgeOps();
  renderAll();
  panelRef?.render();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
  b.addEventListener("click", () => { setTool(b.dataset.tool as ToolId); if (b.dataset.tool === "select") panelRef?.showCommandHelp(null); });
}

// Hinweis-Meldungen (verschwinden nach einigen Sekunden)
const toastEl = $("toast");
let toastTimer = 0;
dims2dHooks.toast = (m: string) => toast(m, "error");
dims2dHooks.unit = () => unit;
function toast(text: string, kind: "info" | "error" = "info") {
  toastEl.textContent = text;
  toastEl.className = "toast" + (kind === "error" ? " error" : "");
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.hidden = true), kind === "error" ? 8000 : 4000);
}

let panelRef: Panel | null = null;
// Eigenschaften-Leiste: Kopf mit Sprungregistern, darunter der eigentliche Inhalt
const panelRoot = $("panel");
const panelBody = document.createElement("div");
panelBody.id = "panel-body";
panelRoot.append(
  propertiesHeader(panelRoot, [
    { label: "Auswahl", find: () => panelBody.querySelector("section") },
    { label: "Prüfung", find: () => document.getElementById("issues-h") },
    { label: "Teil", find: () => [...panelBody.querySelectorAll("h2")].find((h) => h.textContent === "Angaben zum Teil") ?? null },
  ]),
  panelBody,
);
const panel = new Panel(panelBody, {
  editor,
  getUnit: () => unit,
  toast,
  isHoleTool: () => currentTool === "hole",
  getHoleTemplate: () => ctx.holeTemplate,
  setHoleTemplate: (t) => (ctx.holeTemplate = t),
  isSlotTool: () => currentTool === "slot" || currentTool === "notch",
  getSlotDepthType: () => ctx.slotDepthType,
  setSlotDepthType: (t) => (ctx.slotDepthType = t),
});
panelRef = panel;
const toolPop = new ToolPop($("canvas-host"), () => unit);
toolPop.onClosed = () => { if (!toolPop.isOpen) editor.notify(); };
const dimsPop = setupDimsPop({ editor, pop: toolPop, toScreen: (p) => canvas.viewport.toScreen(p), toast });
ctx.pop = toolPop;
ctx.openDims = dimsPop.open;
ctx.fmt = (mm) => formatLength(mm, unit);
ctx.toast = toast;
$("btn-keyway").addEventListener("click", () => { panel.showCommandHelp("keyway"); dimsPop.keyway(); });
// Bereich oder Teileart wechseln: offenes Eingabefenster ohne Änderung schließen
for (const id of ["area-3d", "tab-3d", "btn-part-plate", "btn-part-shaft", "btn-part-disc"]) $(id).addEventListener("click", () => { if (toolPop.isOpen) toolPop.cancel(); }, { capture: true });
$("btn-ringgroove").addEventListener("click", () => { panel.showCommandHelp("ringgroove"); dimsPop.groove(); });
// Hilfslinie: Auswahl umwandeln oder den Zeichenmodus umschalten
$("btn-construction").addEventListener("click", () => {
  panel.showCommandHelp("construction");
  // ist der Modus an, schaltet der Knopf ihn immer zuerst wieder aus
  const sel = !ctx.construction && currentTool === "select" ? editor.selectedItems().filter((x) => x.kind === "contour" && !x.locked) : [];
  if (sel.length) {
    const on = !sel.every((x) => x.kind === "contour" && x.construction), ids = new Set(sel.map((x) => x.id));
    editor.commit(on ? "In Hilfslinie umwandeln" : "In normale Linie umwandeln", (p) => { for (const s of p.shapes) if (s.kind === "contour" && ids.has(s.id)) { if (on) s.construction = true; else delete s.construction; } });
    toast(on ? "Jetzt Hilfslinie: erscheint nicht auf der Zeichnung und nicht im 3D-Teil." : "Jetzt wieder eine normale Linie.");
    return;
  }
  ctx.construction = !ctx.construction;
  $("btn-construction").setAttribute("aria-pressed", String(ctx.construction));
  toast(ctx.construction ? "Hilfslinien an: Alles, was du jetzt zeichnest, dient nur zum Konstruieren." : "Hilfslinien aus: Es wird wieder normal gezeichnet.");
});
setupHeightPop2D({ editor, host: $("canvas-host"), getUnit: () => unit, toast });

function renderAll() {
  renderProject(canvas, editor, (mm) => formatLength(mm, unit));
  const ov = canvas.overlayLayer;
  ov.replaceChildren();
  tools[currentTool].drawOverlay(ov);
  updateButtons();
}
canvas.onViewChange = () => {
  renderAll();
  updateZoomStatus();
};
// beim Verschieben und Zoomen wandert das fertige Bild mit, neu gezeichnet wird danach
canvas.onGlide = (t) => { if (t) updateZoomStatus(); };
editor.subscribe(() => {
  renderAll();
  panel.render();
});

function updateButtons() {
  const undo = $<HTMLButtonElement>("btn-undo");
  const redo = $<HTMLButtonElement>("btn-redo");
  undo.disabled = !editor.canUndo();
  redo.disabled = !editor.canRedo();
  undo.title = editor.canUndo() ? `Rückgängig: ${editor.undoLabel()} (Strg+Z)` : "Nichts rückgängig zu machen";
  redo.title = editor.canRedo() ? `Wiederholen: ${editor.redoLabel()} (Strg+Y)` : "Nichts zu wiederholen";
  const items = editor.selectedItems();
  $<HTMLButtonElement>("btn-delete").disabled = !items.some((x) => !x.locked);
  $<HTMLButtonElement>("btn-group").disabled = items.length < 2;
  $<HTMLButtonElement>("btn-ungroup").disabled = !items.some((x) => x.group);
  $<HTMLButtonElement>("btn-lock").disabled = !items.some((x) => !x.locked);
  $<HTMLButtonElement>("btn-unlock").disabled = !items.some((x) => x.locked);
  $<HTMLButtonElement>("btn-select-contour").disabled = editor.findItem(editor.selection)?.kind !== "contour";
  $<HTMLButtonElement>("btn-select-none").disabled = items.length === 0;
}

// Art des Teils: Platte oder Welle
function updatePart() {
  const part = editor.project.part;
  document.body.classList.toggle("part-shaft", part === "shaft");
  document.body.classList.toggle("part-disc", part === "disc");
  $("btn-part-plate").setAttribute("aria-pressed", String(part === "plate"));
  $("btn-part-shaft").setAttribute("aria-pressed", String(part === "shaft"));
  $("btn-part-disc").setAttribute("aria-pressed", String(part === "disc"));
  if (part !== "plate" && ["tab-arrange", "tab-modify"].some((t) => $(t).getAttribute("aria-selected") === "true")) $("tab-start").click();
  if (part === "shaft" && currentTool === "select") hint.textContent = "Welle: Durchmesser, Länge und Fasen der Absätze rechts eintragen. Ziehen auf der Fläche verschiebt die Ansicht.";
  if (part === "disc" && currentTool === "select") hint.textContent = "Scheibe: Außendurchmesser, Dicke, Bohrung, Lochkreise und Absätze rechts eintragen. Links die Draufsicht, rechts der Schnitt A–A.";
}
function setPart(part: "plate" | "shaft" | "disc") {
  if (editor.project.part === part) return;
  setTool("select");
  editor.select(null);
  editor.commit(part === "shaft" ? "Welle zeichnen" : part === "disc" ? "Scheibe zeichnen" : "Platte zeichnen", (p) => {
    p.part = part;
    if (part === "shaft" && p.shaft.segments.length === 0) p.shaft.segments.push(makeShaftSegment());
  });
  fitAll();
  if (part === "disc") {
    toast("Scheibe: Trage rechts Außendurchmesser und Dicke ein. Bohrung, Lochkreise, Absätze, Fasen und Passfedernut kannst du dazunehmen.");
    requestAnimationFrame(() => document.getElementById("dc-D")?.focus());
  }
  if (part === "shaft") {
    toast("Welle: Trage rechts für jeden Absatz Durchmesser und Länge ein. Mit „+ Absatz anhängen“ kommt der nächste Absatz dazu.");
    requestAnimationFrame(() => document.getElementById("sh-0-d")?.focus());
  }
}
$("btn-part-plate").addEventListener("click", () => setPart("plate"));
$("btn-part-shaft").addEventListener("click", () => setPart("shaft"));
$("btn-part-disc").addEventListener("click", () => setPart("disc"));
editor.subscribe(updatePart);

// Ansicht
function fitAll() {
  const pts: Point[] = [];
  if (editor.project.part === "disc") {
    const d = editor.project.disc;
    const R = (d.outerDiameter ?? 100) / 2;
    const sec = discSection(editor.project);
    const right = sectionOffset(d, sec) + (sec ? sec.xl + sec.xr : 2 * R);
    canvas.viewport.fitRect(-R - 10, -R - 10, right + 10, R + 10, 50);
    canvas.render();
    return;
  }
  if (editor.project.part === "shaft") {
    const placed = placeSegments(editor.project.shaft);
    if (placed.length) {
      const r = Math.max(...placed.map((q) => q.r));
      canvas.viewport.fitRect(0, -r, placed[placed.length - 1].x1, r, 90);
    } else canvas.viewport.fitRect(-10, -50, 200, 50);
    canvas.render();
    return;
  }
  for (const s of editor.project.shapes) {
    if (s.kind === "contour") pts.push(...flatPoints(s));
    else if (s.kind === "slot") pts.push(...slotOutline(s));
    else if (s.kind === "notch" || s.kind === "step") continue; // liegt immer im umschreibenden Rechteck der Kontur
    else pts.push({ x: s.center.x - s.diameter / 2, y: s.center.y - s.diameter / 2 }, { x: s.center.x + s.diameter / 2, y: s.center.y + s.diameter / 2 });
  }
  for (const st of editor.project.sketch) pts.push(...st.points);
  const b = bounds(pts);
  if (b) canvas.viewport.fitRect(b.minX, b.minY, b.maxX, b.maxY, 60);
  else canvas.viewport.fitRect(-10, -10, 200, 150);
  canvas.render();
}

$("btn-zoom-in").addEventListener("click", () => canvas.zoomBy(1.25));
$("btn-zoom-out").addEventListener("click", () => canvas.zoomBy(0.8));
$("btn-fit").addEventListener("click", fitAll);
$<HTMLInputElement>("chk-grid").addEventListener("change", (e) => {
  canvas.showGrid = (e.target as HTMLInputElement).checked;
  canvas.render();
});
$<HTMLInputElement>("chk-snap").addEventListener("change", (e) => {
  ctx.snapEnabled = (e.target as HTMLInputElement).checked;
});

$<HTMLInputElement>("chk-sketch").addEventListener("change", (e) => {
  canvas.svg.classList.toggle("hide-sketch", !(e.target as HTMLInputElement).checked);
});
$("btn-recognize").addEventListener("click", () => {
  if (editor.project.sketch.length === 0) {
    toast("Es gibt noch keine Skizze. Wähle „Skizze“ und zeichne die Form frei mit Maus oder Finger.");
    return;
  }
  const r = editor.recognizeSketch(1);
  if (r.created === 0 && r.failed.length === 0) {
    toast("Alle Skizzenstriche wurden bereits erkannt. Neue Striche werden beim nächsten Mal berücksichtigt.");
    return;
  }
  const parts: string[] = [];
  if (r.created > 0) parts.push(`${r.created} Vorschlag/Vorschläge erstellt (orange gestrichelt). Bitte prüfen und übernehmen oder verwerfen.`);
  if (r.failed.length > 0) parts.push(`${r.failed.length} Strich(e) nicht erkannt: ${[...new Set(r.failed)].join(" ")}`);
  toast(parts.join(" "), r.created === 0 ? "error" : "info");
  setTool("select");
});

// ---------- Export (mit dem Firmenlogo des Anwenders, falls hinterlegt) ----------
const sheetDialog = new SheetDialog({
  editor,
  brandSvg: (sheet) => sheetBrandSvg(sheet, loadBrand()),
});
// Eigenes Firmenlogo nur für die erzeugte Zeichnung (Knopf im Zeichnungsfenster, nicht auf der Webseite)
const branding = setupBranding(() => { if (sheetDialog.dialog.open) sheetDialog.render(); });
{
  const b = document.createElement("button");
  b.type = "button"; b.id = "btn-sheet-logo"; b.textContent = "Dein Logo";
  b.title = "Eigenes Firmenlogo für das Schriftfeld der Zeichnung hochladen (bleibt auf diesem Gerät)";
  b.addEventListener("click", () => branding.open());
  $("export-buttons").before(b);
}
$("btn-sheet").addEventListener("click", () => sheetDialog.open("2d"));

const exportHost = $("export-buttons");
const exportMsg = $("export-msg");
function renderExportButtons() {
  exportHost.replaceChildren();
  for (const fmt of ["pdf", "svg"] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = `btn-export-${fmt}`;
    b.textContent = fmt === "pdf" ? "PDF exportieren" : "SVG exportieren";
    b.className = fmt === "pdf" ? "primary" : "";
    b.addEventListener("click", () => void doExport(fmt));
    exportHost.append(b);
  }
  exportMsg.textContent = "";
  exportMsg.className = "";
}
async function doExport(fmt: "pdf" | "svg") {
  try {
    if (fmt === "pdf") await loadPdf();
    const brand = loadBrand();
    const r = exportDrawing(editor.project, brand, fmt, todayIso());
    const url = URL.createObjectURL(r.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = r.filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    exportMsg.className = "export-ok";
    exportMsg.textContent = `${r.filename} erstellt.${brand.logo || brand.name ? " Mit deinem Logo im Schriftfeld." : ""}`;
  } catch (e) {
    exportMsg.className = "field-error";
    exportMsg.textContent = e instanceof Error ? e.message : "Der Export ist fehlgeschlagen.";
  }
}
renderExportButtons();


// Bearbeiten
$("btn-undo").addEventListener("click", () => editor.undo());
$("btn-redo").addEventListener("click", () => editor.redo());
function deleteSelection() {
  const skipped = editor.deleteSelected();
  if (skipped) toast(`${skipped === 1 ? "Ein fixiertes Element wurde" : `${skipped} fixierte Elemente wurden`} nicht gelöscht. Zum Löschen zuerst „Fixierung lösen“.`);
}
$("btn-delete").addEventListener("click", deleteSelection);
// Anordnen: Auswahl, Gruppe, Fixierung
function selectAll() {
  if (editor.project.part !== "plate") return;
  editor.selectMany(editor.allItems().map((x) => x.id));
}
function selectWholeContour() {
  const id = editor.selection;
  const ids = id ? contourWithContent(editor, id) : [];
  if (!ids.length) return toast("Zuerst eine geschlossene Kontur antippen.");
  editor.selectMany(ids, true);
  editor.selection = id;
  editor.notify();
  toast(`Ganze Kontur: ${ids.length} Elemente ausgewählt.`);
}
function groupSelection() {
  if (!editor.groupSelected()) return toast("Zum Gruppieren mindestens zwei Elemente auswählen (Strg + Klick oder Auswahlrahmen).");
  toast(`Gruppe ${editor.groupNumber(editor.findItem(editor.selection)!.group!)} angelegt. Ein Klick auf ein Element wählt jetzt die ganze Gruppe.`);
}
function ungroupSelection() {
  if (!editor.ungroupSelected()) toast("Die Auswahl enthält keine Gruppe.");
}
$("btn-select-all").addEventListener("click", selectAll);
$("btn-select-contour").addEventListener("click", selectWholeContour);
$("btn-select-none").addEventListener("click", () => editor.select(null));
$("btn-group").addEventListener("click", groupSelection);
$("btn-ungroup").addEventListener("click", ungroupSelection);
$("btn-lock").addEventListener("click", () => editor.setLocked(true) && toast("Fixiert: Die Auswahl lässt sich nicht mehr verschieben, ändern oder löschen."));
$("btn-unlock").addEventListener("click", () => editor.setLocked(false) && toast("Fixierung aufgehoben."));

$("btn-contour-close").addEventListener("click", () => (tools.contour as ContourTool).finish());
$("btn-contour-back").addEventListener("click", () => (tools.contour as ContourTool).removeLast());
/* Ecke: zwei Linien gewählt → Radius oder Fase */
function updateEdgeOps(): void {
  const t = tools.edges as EdgeCornerTool;
  const ok = currentTool === "edges" && t.corner() !== null;
  for (const id of ["btn-edge-radius", "btn-edge-chamfer"]) {
    const b = $<HTMLButtonElement>(id);
    // leuchtet auf, sobald zwei Linien mit gemeinsamer Ecke gewählt sind
    b.classList.toggle("rb-hot", ok);
    b.setAttribute("aria-pressed", String(currentTool === "edges" && edgeType === (id === "btn-edge-radius" ? "radius" : "chamfer")));
  }
  const box = $("edge-actions");
  box.hidden = !(ok && edgeType);
  if (!box.hidden) $("edge-size-label").textContent = edgeType === "radius" ? "Radius" : "Fase (Schenkel)";
}
for (const [id, type] of [["btn-edge-radius", "radius"], ["btn-edge-chamfer", "chamfer"]] as const) {
  $(id).addEventListener("click", () => {
    // noch keine Linien gewählt: Linien-Wahl starten, die Art merken
    if (currentTool !== "edges") setTool("edges");
    edgeType = type;
    updateEdgeOps();
    if ((tools.edges as EdgeCornerTool).corner()) setTimeout(() => $<HTMLInputElement>("edge-size").focus(), 0);
  });
}
function applyEdge(): void {
  if (!edgeType) return;
  const inp = $<HTMLInputElement>("edge-size");
  const r = parseLength(inp.value, unit);
  if (!r.ok || r.mm <= 0) { toast(r.ok ? "Das Maß muss größer als 0 sein." : r.error, "error"); inp.focus(); return; }
  if ((tools.edges as EdgeCornerTool).apply(edgeType, r.mm)) { inp.value = ""; edgeType = null; updateEdgeOps(); }
}
$("edge-apply").addEventListener("click", applyEdge);
$<HTMLInputElement>("edge-size").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); applyEdge(); } });

/* Vieleck: Eckenzahl und Schlüsselweite */
$<HTMLInputElement>("pg-n").addEventListener("change", () => {
  const inp = $<HTMLInputElement>("pg-n");
  const n = Math.round(Number(inp.value));
  if (!(n >= 3 && n <= 64)) { toast("Ein Vieleck braucht mindestens 3 Ecken (höchstens 64).", "error"); inp.value = String((tools.polygon as PolygonTool).n); return; }
  (tools.polygon as PolygonTool).n = n;
  $("pg-sw-label").textContent = n % 2 === 0 ? "Schlüsselweite" : "Inkreis Ø";
  if (currentTool === "polygon") { (tools.polygon as PolygonTool).activate(); renderAll(); }
});
function polygonTyped(): void {
  const t = tools.polygon as PolygonTool;
  const inp = $<HTMLInputElement>("pg-sw");
  if (!t.center) { toast("Zuerst die Mitte des Vielecks anklicken.", "error"); return; }
  const r = parseLength(inp.value, unit);
  if (!r.ok || r.mm <= 0) { toast(r.ok ? "Die Schlüsselweite muss größer als 0 sein." : r.error, "error"); inp.focus(); return; }
  if (t.create(radiusFromFlats(t.n, r.mm), true)) inp.value = "";
}
$("pg-apply").addEventListener("click", polygonTyped);
$<HTMLInputElement>("pg-sw").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); polygonTyped(); } });

/* Kontur: nächsten Punkt über Länge und Winkel setzen */
function contourAddTyped(): void {
  const lenIn = $<HTMLInputElement>("ct-len"), angIn = $<HTMLInputElement>("ct-ang");
  const r = parseLength(lenIn.value, unit);
  if (!r.ok || r.mm <= 0) { toast(r.ok ? "Die Länge muss größer als 0 sein." : r.error, "error"); lenIn.focus(); return; }
  const angText = angIn.value.trim().replace(",", ".").replace("°", "");
  const ang = angText === "" ? 0 : Number(angText);
  if (!Number.isFinite(ang)) { toast("Bitte den Winkel als Zahl in Grad eintragen, z. B. 45.", "error"); angIn.focus(); return; }
  if ((tools.contour as ContourTool).addByLengthAngle(r.mm, ang)) { lenIn.value = ""; lenIn.focus(); }
}
$("ct-add").addEventListener("click", contourAddTyped);
for (const id of ["ct-len", "ct-ang"]) $<HTMLInputElement>(id).addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); contourAddTyped(); } });

// Einheiten
const selUnit = $<HTMLSelectElement>("sel-unit");
for (const u of UNITS) selUnit.append(new Option(u.label, u.id));
selUnit.value = unit;
selUnit.addEventListener("change", () => {
  unit = selUnit.value as Unit;
  canvas.gridUnitMm = mmPerUnit(unit);
  canvas.render();
  panel.render();
});

// Tastatur
const keyTools: Record<string, ToolId> = { v: "select", s: "sketch", k: "contour", r: "rect", b: "hole", n: "slot", l: "langloch", o: "notch", a: "step", t: "trim", c: "circle", p: "polyline", m: "move", d: "rotate" };
window.addEventListener("keydown", (ev) => {
  const target = ev.target as HTMLElement;
  if (target.matches("input, select, textarea")) return;
  const mod = ev.ctrlKey || ev.metaKey;
  const key = ev.key.toLowerCase();
  // im 3D-Bereich gelten nur Rückgängig/Wiederholen; die 2D-Werkzeugtasten sind dort aus
  if (document.body.classList.contains("mode-3d") && !(mod && (key === "z" || key === "y"))) return;
  if (mod && key === "z" && !ev.shiftKey) { ev.preventDefault(); editor.undo(); }
  else if (mod && (key === "y" || (key === "z" && ev.shiftKey))) { ev.preventDefault(); editor.redo(); }
  else if (mod && key === "g" && editor.project.part === "plate") { ev.preventDefault(); if (ev.shiftKey) ungroupSelection(); else groupSelection(); }
  else if (mod && key === "a" && editor.project.part === "plate") { ev.preventDefault(); selectAll(); }
  else if (key === "backspace" && currentTool === "polyline") { ev.preventDefault(); (tools.polyline as PolylineTool).removeLast(); }
  else if (key === "delete" || (key === "backspace" && currentTool !== "contour")) { ev.preventDefault(); deleteSelection(); }
  else if (key === "backspace" && currentTool === "contour") { ev.preventDefault(); (tools.contour as ContourTool).removeLast(); }
  else if (key === "escape" && toolPop.isOpen) { ev.preventDefault(); toolPop.cancel(); }
  else if (key === "enter" && toolPop.isOpen) { ev.preventDefault(); toolPop.ok(); }
  else if (key === "escape") { canvas.tool?.onCancel(); editor.select(null); }
  else if (key === "enter" && currentTool === "contour") (tools.contour as ContourTool).finish();
  else if (!mod && keyTools[key] && (editor.project.part === "plate" || keyTools[key] === "select")) setTool(keyTools[key]);
});

// Statuszeile
const statusCursor = $("status-cursor");
const statusZoom = $("status-zoom");
canvas.onCursor = (p) => {
  statusCursor.textContent = p ? `x ${formatLength(p.x, unit)}   y ${formatLength(p.y, unit)}` : "x –  y –";
};
function updateZoomStatus() {
  statusZoom.textContent = `Raster: ${formatLength(canvas.currentGridStep(), unit)}`;
}

// ---------- Speichern / Öffnen ----------
let savedSnapshot = serializeProject(editor.project);
let autosaveTimer = 0;
let autosaveWarned = false;
const statusSaved = $("status-saved");
function updateSavedStatus() {
  const dirty = serializeProject(editor.project) !== savedSnapshot;
  statusSaved.textContent = dirty ? "● Ungespeicherte Änderungen (im Browser gesichert)" : "Gespeichert";
  statusSaved.className = dirty ? "unsaved" : "";
}
const reminder = setupSaveReminder(() => saveFile(), "„Öffnen“");
editor.subscribe(() => {
  updateSavedStatus();
  if (serializeProject(editor.project) !== savedSnapshot) reminder.changed();
  clearTimeout(autosaveTimer);
  autosaveTimer = window.setTimeout(() => {
    const r = autosave(editor.project);
    if (!r.ok && !autosaveWarned) {
      autosaveWarned = true;
      toast(r.error, "error");
    }
    updateSavedStatus();
  }, 400);
});

// Seite verlassen (anderer Bereich, Neuladen): letzten Stand sofort sichern, nicht erst nach der Wartezeit
window.addEventListener("pagehide", () => { clearTimeout(autosaveTimer); autosave(editor.project); });

// Vor dem Neuladen nach einer Veröffentlichung (scripts/frisch.js)
onSave(() => { if (document.body.classList.contains("live-on")) return; clearTimeout(autosaveTimer); const r = autosave(editor.project); if (!r.ok) throw new Error(r.error); });

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
function saveFile() {
  try {
    const text = serializeProject(editor.project);
    download(projectFilename(editor.project), new Blob([text], { type: "application/json" }));
    savedSnapshot = text;
    updateSavedStatus();
    reminder.saved();
    toast(`Projekt als „${projectFilename(editor.project)}“ gespeichert${window.bkbDesktop ? "" : " (Download-Ordner)"}.`);
  } catch {
    toast("Speichern fehlgeschlagen. Bitte erneut versuchen oder Speicherplatz prüfen.", "error");
  }
}
$("btn-save").addEventListener("click", saveFile);
setupShare({
  what: "die Zeichnung", button: $("btn-share"), fileInput: $<HTMLInputElement>("file-open"),
  getFile: () => ({ name: projectFilename(editor.project), text: serializeProject(editor.project) }),
  save: saveFile, toast: (t, e) => toast(t, e ? "error" : "info"),
});
const fileInput = $<HTMLInputElement>("file-open");
$("btn-open").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  fileInput.value = "";
  if (!f) return;
  if (/\.(dxf|dwg)$/i.test(f.name)) { await openDxf(f); return; }
  if (f.size > 20 * 1024 * 1024) return toast("Die Datei ist zu groß für eine Projektdatei (über 20 MB).", "error");
  try {
    const text = await f.text();
    const p = parseProject(text);
    editor.load(p, parseHistory(text));
    savedSnapshot = serializeProject(editor.project);
    updateSavedStatus();
    fitAll();
    toast(`„${f.name}“ geöffnet.`);
  } catch (e) {
    toast(`Öffnen fehlgeschlagen: ${e instanceof ProjectFileError ? e.message : "Die Datei konnte nicht gelesen werden."}`, "error");
  }
});
// DXF öffnen (nur im Browser gelesen, nichts wird hochgeladen)
async function openDxf(f: File): Promise<void> {
  if (/\.dwg$/i.test(f.name)) return toast("DWG ist ein geschlossenes Herstellerformat und lässt sich hier nicht direkt lesen. Bitte im CAD-Programm „Speichern unter → DXF“ wählen und die DXF-Datei öffnen.", "error");
  if (f.size > 40 * 1024 * 1024) return toast("Die DXF-Datei ist zu groß (über 40 MB).", "error");
  try {
    const { parseDxf, summaryText } = await import("./dxfImport");
    const r = parseDxf(await f.text(), f.name.replace(/\.dxf$/i, ""));
    editor.load(r.project);
    savedSnapshot = "";
    updateSavedStatus();
    fitAll();
    $("dxf-h").textContent = `„${f.name}“ geöffnet`;
    $("dxf-summary").textContent = summaryText(r.summary);
    $("dxf-notes").replaceChildren(...r.summary.notes.map((n) => Object.assign(document.createElement("li"), { textContent: n })));
    $<HTMLDialogElement>("dxf-dialog").showModal();
  } catch (e) {
    toast(`DXF öffnen fehlgeschlagen: ${(e as Error).message}`, "error");
  }
}
$("dxf-ok").addEventListener("click", () => $<HTMLDialogElement>("dxf-dialog").close());
const confirmNew = $<HTMLDialogElement>("confirm-new");
$("btn-new").addEventListener("click", () => confirmNew.showModal());
$("btn-new-no").addEventListener("click", () => confirmNew.close());
$("btn-new-save").addEventListener("click", () => saveFile());
$("btn-new-yes").addEventListener("click", () => {
  confirmNew.close();
  resetHelp();
  editor.load(emptyProject());
  clearAutosave();
  savedSnapshot = serializeProject(editor.project);
  updateSavedStatus();
  fitAll();
});
window.addEventListener("keydown", (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
    ev.preventDefault();
    saveFile();
  }
});

// Letzten Stand aus dem Browser wiederherstellen
const restored = loadAutosave();
if (restored && (restored.project.shapes.length || restored.project.sketch.length || restored.project.meta.title || restored.project.part !== "plate" || restored.project.model3d)) {
  editor.load(restored.project);
  savedSnapshot = "";
  toast("Dein letzter Stand wurde aus dem Browser-Speicher wiederhergestellt. Für eine dauerhafte Sicherung bitte „Speichern“ nutzen.");
}

setupPanelToggle($<HTMLButtonElement>("btn-panel"));
setupViewBar();
// bkbCAD X: Menüband, Befehlssuche, Modellbrowser, Titel und Hilfen in der Statusleiste
setupRibbon();
setupCommandSearch($<HTMLInputElement>("cmd-search"), $<HTMLUListElement>("cmd-results"));
const browser = new ModelBrowser($("model-browser"), editor, () => (mm) => formatLength(mm, unit));
ModelBrowser.setupToggle($<HTMLButtonElement>("btn-browser"));
const docTitle = $("doc-title");
const statusAids = $("status-aids");
/** Aufruf mit #3d: direkt ins 3D-CAD (Adresse erst danach wieder anpassen) */
const START_3D = location.hash === "#3d";
let startDone = false;
function updateChrome() {
  const p = editor.project;
  const is3d = document.body.classList.contains("mode-3d");
  $("area-2d").toggleAttribute("aria-current", false); $("area-3d").toggleAttribute("aria-current", false);
  $(is3d ? "area-3d" : "area-2d").setAttribute("aria-current", "page");
  if (!(START_3D && !startDone) && location.hash !== (is3d ? "#3d" : "#2d") && (location.hash || is3d)) history.replaceState(null, "", is3d ? "#3d" : "#2d");
  docTitle.textContent = `${p.meta.title.trim() || "Unbenannt"} — ${p.part === "shaft" ? "Welle" : p.part === "disc" ? "Scheibe" : "Platte"} (${document.body.classList.contains("mode-3d") ? "3D" : "2D"})`;
  const on = (id: string) => ($<HTMLInputElement>(id).checked ? "ein" : "aus");
  statusAids.textContent = `Raster ${on("chk-grid")} · Fang ${on("chk-snap")} · Einheit ${unit}`;
}
editor.subscribe(updateChrome);
for (const id of ["chk-grid", "chk-snap", "sel-unit"]) $(id).addEventListener("change", () => { updateChrome(); browser.render(); });
updateChrome();
browser.render();
updatePart();
setTool("select");
fitAll();
panel.render();
updateSavedStatus();

// ---------- 3D-Modell (läuft komplett im Browser, CAD-Kern als WebAssembly) ----------
function saveBkbcadx() {
  try {
    const text = serializeBkbcadx(editor.project, editor.log);
    const name = projectFilename(editor.project).replace(/\.zeichnung\.json$/, "") + ".bkbcadx";
    download(name, new Blob([text], { type: "application/json" }));
    savedSnapshot = serializeProject(editor.project);
    updateSavedStatus();
    toast(`Projekt als „${name}“ gespeichert${window.bkbDesktop ? "" : " (Download-Ordner)"}.`);
  } catch {
    toast("Speichern fehlgeschlagen. Bitte erneut versuchen.", "error");
  }
}
// Der 3D-Teil (three.js, CAD-Kern) wird erst nach dem Start der Seite geladen – die 2D-Seite bleibt schlank.
// Sobald die Seite in Ruhe ist, werden 3D-Programmteil und CAD-Kern im Hintergrund vorgeladen,
// damit „3D-CAD“ beim ersten Klick sofort bereit ist (nicht bei aktivem Datensparmodus).
{
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const idle = (fn: () => void) => ("requestIdleCallback" in window ? (window as Window & { requestIdleCallback: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
  if (!saveData) window.addEventListener("load", () => setTimeout(() => idle(() => {
    void import("./cad/client").then((c) => c.prewarmCad()).catch(() => { /* lädt dann beim Öffnen */ });
    void import("./cad/ws3d").catch(() => { /* lädt dann beim Öffnen */ });
  }), 800));
}
let ws3d: Workspace3D | null = null;
let ws3dLoading: Promise<Workspace3D> | null = null;
function get3D(): Promise<Workspace3D> {
  ws3dLoading ??= import("./cad/ws3d").then(({ Workspace3D }) => (ws3d = new Workspace3D($("ws3d"), {
    editor, toast, download, saveBkbcadx,
    show2D: () => $("tab-start").click(),
    showSheet: () => sheetDialog.open("3d"),
  }))).catch((e) => {
    ws3dLoading = null;
    toast("Der 3D-Bereich konnte nicht geladen werden. Bitte Seite neu laden.", "error");
    throw e;
  });
  return ws3dLoading;
}
const with3D = (fn: (w: Workspace3D) => void) => () => void get3D().then(fn);
for (const t of document.querySelectorAll<HTMLButtonElement>("[data-ribbon]")) {
  t.addEventListener("click", () => {
    const r = t.dataset.ribbon;
    if (r === "model3d" || r === "fem") void get3D().then((w) => {
      if (t.getAttribute("aria-selected") !== "true") return;
      if (!w.isOpen) w.open();
      if (r === "fem") w.fem.start(); else w.stopFem();
      updateChrome();
    });
    else if (ws3d?.isOpen) { ws3d.close(); canvas.render(); }
    updateChrome();
  });
}
// oben in der Leiste: 2D-Zeichnung und 3D-CAD als eigene Bereiche
$("area-2d").addEventListener("click", (e) => { e.preventDefault(); if (ws3d?.isOpen || document.body.classList.contains("mode-3d")) $("tab-start").click(); updateChrome(); });
$("area-3d").addEventListener("click", (e) => { e.preventDefault(); if ($("tab-3d").getAttribute("aria-selected") !== "true") $("tab-3d").click(); });
// Aufruf mit #3d (z. B. aus der Leitungsplanung): nach dem Aufbau der Oberfläche ins 3D-CAD
if (START_3D) setTimeout(() => { $("tab-3d").click(); startDone = true; }, 0);
// Regel: Jeder Knopf oben im 3D-Menüband zeigt rechts ein bewegtes Hinweisbild, wie man damit vorgeht
for (const [sel, cmd] of [...[...document.querySelectorAll<HTMLButtonElement>("[data-add3d]")].map((b) => [b, b.dataset.add3d!] as const),
  ...(["new", "import", "body", "measure", "selall", "color", "sheet", "export"] as const).map((k) => [document.getElementById(`btn-3d-${k}`), k] as const)]) {
  sel?.addEventListener("click", () => { void get3D().then((w) => w.showCommandHelp(cmd)); });
}
// FEM-Analyse: jeder Knopf zeigt rechts sein Hinweisbild und startet den Befehl
{
  const fem = (sel: string, hilfe: (b: HTMLButtonElement) => string, fn: (w: Workspace3D, b: HTMLButtonElement) => void) => {
    for (const b of document.querySelectorAll<HTMLButtonElement>(sel)) b.addEventListener("click", with3D((w) => { if (!w.fem.aktiv) { if (!w.isOpen) w.open(); w.fem.start(); } w.showCommandHelp(hilfe(b)); fn(w, b); }));
  };
  fem("[data-fem-studie]", (b) => `fem-${b.dataset.femStudie}`, (w, b) => w.fem.setzeStudie(b.dataset.femStudie as never));
  fem("[data-fem]", (b) => `fem-${b.dataset.fem}`, (w, b) => w.fem.fenster(b.dataset.fem as never));
  fem("[data-fem-lager]", (b) => `fem-${b.dataset.femLager}`, (w, b) => w.fem.lager(b.dataset.femLager as never));
  fem("[data-fem-last]", (b) => `fem-${b.dataset.femLast}`, (w, b) => w.fem.last(b.dataset.femLast as never));
  fem("#btn-fem-rechnen", () => "fem-rechnen", (w) => w.fem.rechne());
  fem("#btn-fem-ergebnis", () => "fem-ergebnis", (w) => w.fem.zeigeErgebnis());
  fem("#btn-fem-bewegen", () => "fem-bewegen", (w) => w.fem.bewegenKnopf());
  fem("#btn-fem-schnitt", () => "fem-schnitt", (w) => w.fem.schnittKnopf());
  fem("#btn-fem-netzlinien", () => "fem-netzlinien", (w) => w.fem.netzKnopf());
  fem("#btn-fem-bericht", () => "fem-bericht", (w) => void w.fem.bericht());
  $("btn-fem-fit").addEventListener("click", with3D((w) => w.fit()));
}
$("btn-3d-new").addEventListener("click", () => { resetHelp(); if (editor.project.model3d) editor.commit("Neues 3D-Teil", (p) => { delete p.model3d; }); });
{
  const inp = $<HTMLInputElement>("w3-file-open");
  $("btn-3d-import").addEventListener("click", () => inp.click());
  inp.addEventListener("change", () => {
    const f = inp.files?.[0]; inp.value = "";
    if (f) void get3D().then((w) => { if (!w.isOpen) $("tab-3d").click(); return w.openFile(f); });
  });
}
$("btn-3d-body").addEventListener("click", with3D((w) => w.showBody()));
$("btn-3d-measure").addEventListener("click", with3D((w) => w.toggleMeasure()));
$("btn-3d-fit").addEventListener("click", with3D((w) => w.fit()));
$("btn-3d-export").addEventListener("click", with3D((w) => w.openExport()));
$("btn-3d-sheet").addEventListener("click", () => { if (editor.project.model3d) sheetDialog.open("3d"); });
$("btn-3d-save").addEventListener("click", saveBkbcadx);
$("w3-export-close").addEventListener("click", () => $<HTMLDialogElement>("w3-export").close());
// Verrundung/Fase oben: Kante antippen (rechts steht die Erklärung); alle anderen legen den Schritt direkt an
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-add3d]")) b.addEventListener("click", with3D((w) => {
  const t = b.dataset.add3d as Exclude<Feature3D["type"], "base">;
  if (t === "fillet" || t === "chamfer") w.edgeHelp(t); else w.addFeature(t);
}));
$("btn-3d-selall").addEventListener("click", with3D((w) => w.selectPart(true)));
$("btn-3d-color").addEventListener("click", with3D((w) => w.toggleColorPop($("btn-3d-color"))));
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-display]")) b.addEventListener("click", with3D((w) => w.setDisplay(b.dataset.display as DisplayMode)));
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view3d]")) b.addEventListener("click", with3D((w) => w.setView(b.dataset.view3d as ViewName)));
const secAxis = $<HTMLSelectElement>("w3-sec-axis"), secPos = $<HTMLInputElement>("w3-sec-pos"), secFlip = $<HTMLInputElement>("w3-sec-flip");
function applySection() {
  const axis = (secAxis.value || null) as "x" | "y" | "z" | null;
  secPos.disabled = secFlip.disabled = !axis;
  ws3d?.setSection(axis, Number(secPos.value) / 100, secFlip.checked);
}
for (const el of [secAxis, secPos, secFlip]) el.addEventListener("input", applySection);
secAxis.addEventListener("change", applySection);
/** 3D-Befehle passend zum Teil und zum Modell freigeben (keine Knöpfe ohne Wirkung). */
function update3DButtons() {
  const p = editor.project;
  const has = !!p.model3d;
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-add3d]")) {
    const t = b.dataset.add3d!;
    let off = !has ? "Zuerst „3D-Modell erstellen“." : "";
    if (!off && p.part === "shaft" && ["hole", "pocket", "shell"].includes(t)) off = "Bei Wellen in dieser Stufe nicht verfügbar.";
    if (!off && p.part !== "shaft" && t === "groove") off = "Einstiche gibt es nur bei Wellen.";
    if (!off && t === "pattern" && !p.model3d!.features.some((f) => f.type === "hole" || f.type === "pocket" || f.type === "groove" || (f.type === "sketch" && f.shapes.length > 0 && !f.profileOnly))) off = "Ein Muster braucht zuerst eine Bohrung, Tasche, Nut oder einen Absatz.";
    b.dataset.title ??= b.title;
    b.disabled = !!off;
    b.title = off ? `${b.dataset.title} – ${off}` : b.dataset.title;
  }
  for (const id of ["btn-3d-export", "btn-3d-measure", "btn-3d-body", "btn-3d-sheet", "btn-3d-selall", "btn-3d-color"]) $<HTMLButtonElement>(id).disabled = !has;
}
editor.subscribe(update3DButtons);
views3dStore.subscribe(() => { canvas.render(); if (sheetDialog.dialog.open) sheetDialog.render(); });
update3DButtons();
window.addEventListener("keydown", (ev) => {
  if (!ws3d?.isOpen || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const tg = ev.target as HTMLElement;
  // Esc wirkt auch nach Schieberegler/Haken/Farbfeld (dort tippt man keinen Text)
  if (tg.matches("input, select, textarea") && !(ev.key === "Escape" && tg.matches("input[type=range], input[type=checkbox], input[type=color]"))) return;
  const views: Record<string, ViewName> = { "1": "front", "3": "right", "7": "top", "0": "iso" };
  if (ev.key.toLowerCase() === "f") { ev.preventDefault(); ws3d.fit(); }
  else if (ev.key.toLowerCase() === "m" && !ws3d.fem.aktiv) { ev.preventDefault(); ws3d.toggleMeasure(); }
  else if (views[ev.key]) { ev.preventDefault(); ws3d.setView(views[ev.key]); }
  else if (ev.key === "Escape") { if (ws3d.fem.aktiv) ws3d.fem.escape(); else ws3d.showBody(); }
}, true);

// Für automatische Tests zugänglich (nur Zustand im Browser, nichts wird gesendet)
(window as unknown as { __app: unknown }).__app = { canvas, editor, setTool, tools, ctx, panel, sheetDialog, get ws3d() { return ws3d; } };

// DXF per Ziehen und Ablegen auf die Zeichenfläche
{
  const host = $("canvas-host");
  const isCad = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file");
  host.addEventListener("dragover", (e) => { if (isCad(e)) { e.preventDefault(); host.classList.add("dxf-drop"); } });
  host.addEventListener("dragleave", () => host.classList.remove("dxf-drop"));
  host.addEventListener("drop", (e) => {
    host.classList.remove("dxf-drop");
    const f = [...(e.dataTransfer?.files ?? [])].find((x) => /\.(dxf|dwg)$/i.test(x.name));
    if (!f) return;
    e.preventDefault();
    void openDxf(f);
  });
}

// STEP/STL per Ziehen und Ablegen auf die 3D-Fläche
{
  const host = $("ws3d");
  host.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file")) { e.preventDefault(); host.classList.add("dxf-drop"); } });
  host.addEventListener("dragleave", () => host.classList.remove("dxf-drop"));
  host.addEventListener("drop", (e) => {
    host.classList.remove("dxf-drop");
    const f = [...(e.dataTransfer?.files ?? [])].find((x) => /\.(step|stp|stl)$/i.test(x.name));
    if (!f) return;
    e.preventDefault();
    void get3D().then((w) => w.openFile(f));
  });
}

countVisit("zeichnen");
