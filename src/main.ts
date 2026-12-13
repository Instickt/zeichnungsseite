import "./style.css";
import { DrawingCanvas } from "./canvas";
import { Editor } from "./editor";
import { bounds } from "./geometry";
import { renderProject } from "./render";
import { Panel } from "./panel";
import { SheetDialog, todayIso } from "./sheetDialog";
import { exportDrawing } from "./exporter";
import { loadWatermark, watermarkSvg, type Watermark } from "./watermark";
import { ContourTool, HoleTool, RectTool, SelectTool, SketchTool, ToolContext, type AnyTool, type ToolId } from "./tools";
import { UNITS, formatLength, mmPerUnit, type Unit } from "./units";
import type { Point } from "./viewport";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = new DrawingCanvas($("canvas-host"));
const editor = new Editor();
let unit: Unit = "mm";

const hint = $("hint");
const ctx = new ToolContext(editor, canvas, (t) => (hint.textContent = t), () => renderAll());

const tools: Record<ToolId, AnyTool> = {
  select: new SelectTool(ctx),
  sketch: new SketchTool(ctx),
  contour: new ContourTool(ctx),
  rect: new RectTool(ctx),
  hole: new HoleTool(ctx),
};
let currentTool: ToolId = "select";

function setTool(id: ToolId) {
  canvas.tool?.onCancel();
  currentTool = id;
  canvas.tool = tools[id];
  tools[id].activate();
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
    b.setAttribute("aria-pressed", String(b.dataset.tool === id));
  }
  $("contour-actions").hidden = id !== "contour";
  renderAll();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
  b.addEventListener("click", () => setTool(b.dataset.tool as ToolId));
}

// Hinweis-Meldungen (verschwinden nach einigen Sekunden)
const toastEl = $("toast");
let toastTimer = 0;
function toast(text: string, kind: "info" | "error" = "info") {
  toastEl.textContent = text;
  toastEl.className = "toast" + (kind === "error" ? " error" : "");
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.hidden = true), kind === "error" ? 8000 : 4000);
}

const panel = new Panel($("panel"), { editor, getUnit: () => unit, toast });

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
  $<HTMLButtonElement>("btn-delete").disabled = !editor.selection;
}

// Ansicht
function fitAll() {
  const pts: Point[] = [];
  for (const s of editor.project.shapes) {
    if (s.kind === "contour") pts.push(...s.points);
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

// ---------- Wasserzeichen + Export ----------
let watermark: Watermark | null = null;
let watermarkError = "Das Wasserzeichen wird noch geladen …";
const sheetDialog = new SheetDialog({
  editor,
  watermarkSvg: (sheet) => (watermark ? watermarkSvg(sheet.width, sheet.height, watermark) : ""),
});
$("btn-sheet").addEventListener("click", () => sheetDialog.open());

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
    b.disabled = !watermark;
    b.addEventListener("click", () => doExport(fmt));
    exportHost.append(b);
  }
  exportMsg.textContent = watermark ? "" : watermarkError;
  exportMsg.className = watermark ? "" : "field-error";
}
function doExport(fmt: "pdf" | "svg") {
  try {
    const r = exportDrawing(editor.project, watermark, fmt, todayIso());
    const url = URL.createObjectURL(r.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = r.filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    exportMsg.className = "export-ok";
    exportMsg.textContent = `${r.filename} erstellt. Wasserzeichen in der Datei geprüft.`;
  } catch (e) {
    exportMsg.className = "field-error";
    exportMsg.textContent = e instanceof Error ? e.message : "Der Export ist fehlgeschlagen.";
  }
}
renderExportButtons();
loadWatermark(new URL(import.meta.env.BASE_URL, location.href).href)
  .then((wm) => {
    watermark = wm;
  })
  .catch((e) => {
    watermark = null;
    watermarkError = `Export gesperrt: ${e instanceof Error ? e.message : "Wasserzeichen konnte nicht geladen werden."}`;
  })
  .finally(() => {
    renderExportButtons();
    if (sheetDialog.dialog.open) sheetDialog.render();
  });

// Bearbeiten
$("btn-undo").addEventListener("click", () => editor.undo());
$("btn-redo").addEventListener("click", () => editor.redo());
$("btn-delete").addEventListener("click", () => editor.deleteSelected());
$("btn-contour-close").addEventListener("click", () => (tools.contour as ContourTool).finish());
$("btn-contour-back").addEventListener("click", () => (tools.contour as ContourTool).removeLast());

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
const keyTools: Record<string, ToolId> = { v: "select", s: "sketch", k: "contour", r: "rect", b: "hole" };
window.addEventListener("keydown", (ev) => {
  const target = ev.target as HTMLElement;
  if (target.matches("input, select, textarea")) return;
  const mod = ev.ctrlKey || ev.metaKey;
  const key = ev.key.toLowerCase();
  if (mod && key === "z" && !ev.shiftKey) { ev.preventDefault(); editor.undo(); }
  else if (mod && (key === "y" || (key === "z" && ev.shiftKey))) { ev.preventDefault(); editor.redo(); }
  else if (key === "delete" || (key === "backspace" && currentTool !== "contour")) { ev.preventDefault(); editor.deleteSelected(); }
  else if (key === "backspace" && currentTool === "contour") { ev.preventDefault(); (tools.contour as ContourTool).removeLast(); }
  else if (key === "escape") { canvas.tool?.onCancel(); editor.select(null); }
  else if (key === "enter" && currentTool === "contour") (tools.contour as ContourTool).finish();
  else if (!mod && keyTools[key]) setTool(keyTools[key]);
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

setTool("select");
fitAll();
panel.render();

// Für automatische Tests zugänglich (nur Zustand im Browser, nichts wird gesendet)
(window as unknown as { __app: unknown }).__app = { canvas, editor, setTool, panel, sheetDialog, getWatermark: () => watermark };
