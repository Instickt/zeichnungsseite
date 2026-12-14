/**
 * Export als PDF und SVG.
 *
 * Es gibt genau EINEN Weg zum Export: `exportDrawing()`. Er
 *  1. verlangt ein geladenes Wasserzeichen (sonst Abbruch mit Meldung),
 *  2. erzeugt die Datei inkl. Wasserzeichen,
 *  3. prüft die fertige Datei, ob das Wasserzeichen wirklich enthalten ist,
 *  4. gibt die Datei nur bei bestandener Prüfung heraus.
 */
import { GState, jsPDF } from "jspdf";
import type { Project } from "./model";
import { views3dStore } from "./cad/views3d";
import { LINE_WIDTH, buildSheet, dashOf, type Primitive, type SheetResult } from "./sheet";
import { ARROW_HALF, ARROW_LEN, sheetToSvg } from "./sheetSvg";
import { WatermarkError, placeWatermark, watermarkSvg, type Watermark } from "./watermark";

const PT_PER_MM = 72 / 25.4;

export interface ExportResult {
  blob: Blob;
  filename: string;
  bytes: Uint8Array;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

function drawPrimitive(doc: jsPDF, p: Primitive): void {
  const stroke = (kind: keyof typeof LINE_WIDTH) => {
    doc.setLineWidth(LINE_WIDTH[kind]);
    doc.setLineDashPattern(dashOf(kind), 0);
    doc.setDrawColor(0, 0, 0);
  };
  switch (p.t) {
    case "line":
      stroke(p.kind);
      doc.line(p.a.x, p.a.y, p.b.x, p.b.y);
      break;
    case "polyline": {
      stroke(p.kind);
      const d = p.pts.slice(1).map((q, i) => [q.x - p.pts[i].x, q.y - p.pts[i].y]);
      doc.lines(d, p.pts[0].x, p.pts[0].y, [1, 1], "S", false);
      break;
    }
    case "polygon": {
      stroke(p.kind);
      const d = p.pts.slice(1).map((q, i) => [q.x - p.pts[i].x, q.y - p.pts[i].y]);
      if (p.fill) doc.setFillColor(...hexToRgb(p.fill));
      doc.lines(d, p.pts[0].x, p.pts[0].y, [1, 1], p.fill ? "FD" : "S", true);
      break;
    }
    case "circle":
      stroke(p.kind);
      doc.circle(p.c.x, p.c.y, p.r, "S");
      break;
    case "rect":
      stroke(p.kind);
      if (p.fill) {
        doc.setFillColor(...hexToRgb(p.fill));
        doc.rect(p.x, p.y, p.w, p.h, "FD");
      } else doc.rect(p.x, p.y, p.w, p.h, "S");
      break;
    case "arrow": {
      const { tip, dir } = p;
      const bx = tip.x - dir.x * ARROW_LEN, by = tip.y - dir.y * ARROW_LEN;
      const nx = -dir.y * ARROW_HALF, ny = dir.x * ARROW_HALF;
      doc.setFillColor(0, 0, 0);
      doc.triangle(tip.x, tip.y, bx + nx, by + ny, bx - nx, by - ny, "F");
      break;
    }
    case "text": {
      doc.setFont("helvetica", p.bold ? "bold" : "normal");
      doc.setFontSize(p.size * PT_PER_MM);
      doc.setTextColor(...hexToRgb(p.color ?? "#000000"));
      // Ausrichtung selbst berechnen (funktioniert auch bei gedrehtem Text)
      const w = doc.getTextWidth(p.text);
      const shift = p.anchor === "middle" ? w / 2 : p.anchor === "end" ? w : 0;
      const a = ((p.rotate ?? 0) * Math.PI) / 180; // SVG-Drehung (im Uhrzeigersinn, y nach unten)
      const x = p.p.x - Math.cos(a) * shift;
      const y = p.p.y - Math.sin(a) * shift;
      doc.text(p.text, x, y, { angle: -(p.rotate ?? 0) });
      break;
    }
  }
}

function drawWatermarkPdf(doc: jsPDF, sheet: { width: number; height: number }, wm: Watermark): void {
  drawWatermarkOnPdf(doc, sheet.width, sheet.height, wm);
}

/** Wasserzeichen auf die aktuelle PDF-Seite (Breite × Höhe in mm) – auch von der Planung genutzt. */
export function drawWatermarkOnPdf(doc: jsPDF, width: number, height: number, wm: Watermark): void {
  const r = placeWatermark(width, height, wm);
  doc.saveGraphicsState();
  const gs = new GState({ opacity: wm.config.opacity, "stroke-opacity": wm.config.opacity });
  doc.setGState(gs);
  if (wm.config.type === "image") {
    doc.addImage(wm.imageDataUrl!, wm.imageFormat!, r.x, r.y, r.w, r.h, "betreiber-wasserzeichen");
  } else {
    const text = wm.config.text!;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const w10 = doc.getTextWidth(text);
    doc.setFontSize((10 * r.w) / w10);
    doc.setTextColor(0, 0, 0);
    doc.text(text, r.x, r.y + r.h * 0.8);
  }
  doc.restoreGraphicsState();
}

export function sheetToPdf(sheet: SheetResult, wm: Watermark, title: string): Uint8Array {
  const doc = new jsPDF({ orientation: sheet.width > sheet.height ? "landscape" : "portrait", unit: "mm", format: [sheet.width, sheet.height], compress: false });
  doc.setProperties({ title: title || "Technische Zeichnung", creator: "Zeichnungsseite" });
  for (const p of sheet.primitives) drawPrimitive(doc, p);
  drawWatermarkPdf(doc, sheet, wm);
  return new Uint8Array(doc.output("arraybuffer"));
}

/* ------------------------------------------------------------------ */
/* Prüfung der fertigen Datei                                          */
/* ------------------------------------------------------------------ */

function latin1(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

function pdfEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Prüft, ob das PDF das Wasserzeichen enthält:
 * - Transparenz-Zustand mit der eingestellten Deckkraft,
 * - bei Bild: ein eingebettetes Bild UND dessen Zeichenbefehl auf der Seite,
 * - bei Text: der Wasserzeichentext im Seiteninhalt.
 * Gibt eine Liste von Problemen zurück (leer = bestanden).
 */
export function verifyPdfWatermark(bytes: Uint8Array, wm: Watermark): string[] {
  const s = latin1(bytes);
  const problems: string[] = [];
  if (!s.startsWith("%PDF-")) problems.push("Die Datei ist kein PDF.");
  const pages = (s.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  if (pages < 1) problems.push("Das PDF enthält keine Seite.");
  const ca = [...s.matchAll(/\/ca\s+([\d.]+)/g)].map((m) => Number(m[1]));
  if (!ca.some((v) => Math.abs(v - wm.config.opacity) < 0.005)) problems.push("Die Transparenz des Wasserzeichens fehlt im PDF.");
  if (wm.config.type === "image") {
    if (!/\/Subtype\s*\/Image/.test(s)) problems.push("Das Wasserzeichen-Bild ist nicht im PDF eingebettet.");
    const draws = (s.match(/\/I\d+\s+Do/g) ?? []).length;
    if (draws < pages) problems.push("Das Wasserzeichen-Bild wird nicht auf jeder Seite gezeichnet.");
  } else {
    const needle = `(${pdfEscape(wm.config.text!)}) Tj`;
    const count = s.split(needle).length - 1;
    if (count < pages) problems.push("Der Wasserzeichen-Text fehlt im PDF.");
  }
  return problems;
}

export function verifySvgWatermark(svg: string, wm: Watermark): string[] {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.querySelector("parsererror")) return ["Die SVG-Datei ist fehlerhaft."];
  const g = doc.getElementById("betreiber-wasserzeichen");
  if (!g) return ["Das Wasserzeichen fehlt in der SVG-Datei."];
  // muss das letzte Element sein (liegt über der Zeichnung)
  if (doc.documentElement.lastElementChild !== g) return ["Das Wasserzeichen liegt nicht über der Zeichnung."];
  if (wm.config.type === "image") {
    const img = g.querySelector("image");
    if (!img || !(img.getAttribute("href") ?? "").startsWith("data:image/")) return ["Das Wasserzeichen-Bild fehlt in der SVG-Datei."];
  } else if (g.textContent !== wm.config.text) return ["Der Wasserzeichen-Text fehlt in der SVG-Datei."];
  return [];
}

/* ------------------------------------------------------------------ */

function safeName(title: string): string {
  const base = (title || "zeichnung").replace(/ß/g, "ss").replace(/[Øø]/g, "O").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");
  return base || "zeichnung";
}

/** Der einzige Export-Weg. Wirft eine verständliche Fehlermeldung, wenn etwas nicht stimmt. */
export function exportDrawing(project: Project, wm: Watermark | null, format: "pdf" | "svg", today: string): ExportResult {
  if (!wm) throw new WatermarkError("Export nicht möglich: Das Wasserzeichen des Betreibers ist nicht geladen. Bitte Seite neu laden; besteht das Problem weiter, ist die Webseite falsch eingerichtet.");
  if (project.sheet.views !== "2d" && views3dStore.pending(project)) throw new WatermarkError("Die Ansichten aus dem 3D-Modell werden noch berechnet. Bitte einen Moment warten und erneut exportieren.");
  const sheet = buildSheet(project, today);
  const name = `${safeName(project.meta.title)}_${today}`;
  if (format === "pdf") {
    const bytes = sheetToPdf(sheet, wm, project.meta.title);
    const problems = verifyPdfWatermark(bytes, wm);
    if (problems.length) throw new WatermarkError(`Export abgebrochen, das PDF wurde nicht gespeichert: ${problems.join(" ")}`);
    return { bytes, blob: new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }), filename: `${name}.pdf` };
  }
  const svg = sheetToSvg(sheet, watermarkSvg(sheet.width, sheet.height, wm));
  const problems = verifySvgWatermark(svg, wm);
  if (problems.length) throw new WatermarkError(`Export abgebrochen, die SVG-Datei wurde nicht gespeichert: ${problems.join(" ")}`);
  const bytes = new TextEncoder().encode(svg);
  return { bytes, blob: new Blob([svg], { type: "image/svg+xml" }), filename: `${name}.svg` };
}
