/** Firmenlogo in PDF-Dateien. Eigene Datei, damit Berichte und Listen nicht den ganzen Zeichnungsteil mitladen. */
import { GState, type jsPDF } from "./pdf";
import { fitRight, type Brand } from "./branding";
import type { Watermark } from "./watermark";

const PT_PER_MM = 72 / 25.4;

export function drawMarkInBox(doc: jsPDF, r: { x: number; y: number; w: number; h: number }, wm: Watermark): void {
  doc.saveGraphicsState();
  if (wm.config.opacity < 1) doc.setGState(new GState({ opacity: wm.config.opacity, "stroke-opacity": wm.config.opacity }));
  if (wm.config.type === "image") {
    doc.addImage(wm.imageDataUrl!, wm.imageFormat!, r.x, r.y, r.w, r.h, "firmenlogo");
  } else {
    const text = wm.config.text!;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    const w10 = doc.getTextWidth(text);
    const size = Math.min((10 * r.w) / w10, r.h * PT_PER_MM * 0.9);
    doc.setFontSize(size);
    doc.setTextColor(0, 0, 0);
    const tw = doc.getTextWidth(text);
    doc.text(text, r.x + r.w - tw, r.y + r.h / 2 + (size / PT_PER_MM) * 0.35);
  }
  doc.restoreGraphicsState();
}

/** Firmenlogo (oder -name) eingepasst und rechtsbündig in eine Box (mm) zeichnen – für Berichte und Listen. */
export function drawBrandInBox(doc: jsPDF, box: { x: number; y: number; w: number; h: number }, b: Brand | null): void {
  if (!b || (!b.logo && !b.name)) return;
  if (b.logo) {
    const r = fitRight(box, b.logoAspect);
    drawMarkInBox(doc, r, { config: { version: 1, type: "image", image: "logo.png", position: "top-right", widthMm: r.w, opacity: 1 }, imageDataUrl: b.logo, imageFormat: b.logoFormat as "PNG" | "JPEG", aspect: b.logoAspect });
  } else drawMarkInBox(doc, box, { config: { version: 1, type: "text", text: b.name, position: "top-right", widthMm: box.w, opacity: 1 }, aspect: box.h / box.w });
}
