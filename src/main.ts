import "./style.css";
import { DrawingCanvas } from "./canvas";
import { UNITS, formatLength, type Unit } from "./units";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = new DrawingCanvas($("canvas-host"));
let unit: Unit = "mm";

// Startansicht: Bereich 0..200 x 0..150 mm sichtbar
function resetView() {
  canvas.viewport.fitRect(-10, -10, 200, 150);
  canvas.render();
}
resetView();

// Einheiten-Auswahl
const selUnit = $<HTMLSelectElement>("sel-unit");
for (const u of UNITS) selUnit.append(new Option(u.label, u.id));
selUnit.value = unit;
selUnit.addEventListener("change", () => {
  unit = selUnit.value as Unit;
  updateZoomStatus();
});

$("btn-zoom-in").addEventListener("click", () => canvas.zoomBy(1.25));
$("btn-zoom-out").addEventListener("click", () => canvas.zoomBy(0.8));
$("btn-fit").addEventListener("click", resetView);
$<HTMLInputElement>("chk-grid").addEventListener("change", (e) => {
  canvas.showGrid = (e.target as HTMLInputElement).checked;
  canvas.render();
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
canvas.onViewChange = updateZoomStatus;
updateZoomStatus();

// Für automatische Tests zugänglich machen (keine Daten, nur Zustand der Ansicht)
(window as unknown as { __app: unknown }).__app = { canvas };
