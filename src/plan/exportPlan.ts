/**
 * Export der Leitungsplanung als PDF oder Bild (PNG).
 *
 * Ablauf: Blatt als SVG aufbauen (Papiermaß in mm) → in ein Bild umrechnen →
 * PDF: Bild als Seite, Wasserzeichen als eigenes PDF-Objekt darüber, danach Prüfung der Datei.
 * PNG: Wasserzeichen ins Bild zeichnen, danach Prüfung, dass es im Bild angekommen ist.
 * Ohne Wasserzeichen gibt es keinen Export.
 */
import { jsPDF, loadPdf } from "../pdf";
import { drawBrandInBox } from "../brandPdf";
import { loadBrand, type Brand } from "../branding";
import { STATUS_LABEL, computeBom, formatQty } from "./bom";
import { electroPages } from "../elektro/sheets";
import { crewText, period } from "./assembly";
import { activeLevel, hasLevels, levelLabel, levelView } from "./levels";
import type { PlanPage, PlanProject } from "./model";
import { buildPlanSheet, buildSheet, formatDate, planSheetSpecs, rasterize, type PaperFormat, type PlanExportOptions } from "./planSheet";

export { PAPER, SCALES, buildPlanSheet, buildSheet, contentBounds, pageBgRect, planSheetSpecs, rasterize, type PaperFormat, type PlanExportOptions, type PlanSheet, type SheetSpec } from "./planSheet";

/** Bildauflösung je Format (Punkte pro Zoll) – groß genug zum Drucken, klein genug für den Browser */
const DPI: Record<PaperFormat, number> = { A4: 200, A3: 200, A2: 150, A1: 120 };

function safeBase(p: PlanProject, page: PlanPage): string {
  const ascii = (t: string) => t.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");
  const clean = (t: string) => ascii(t).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  const rev = p.meta.revision ? `_Stand-${clean(p.meta.revision)}` : "";
  return `${clean(p.meta.name) || "Planung"}_${clean(page.name) || "Blatt"}${rev}_${p.meta.date || "ohne-Datum"}`;
}

export interface PlanExportResult { blob: Blob; filename: string; bytes?: Uint8Array; warnings: string[] }

export async function exportPlanPng(p: PlanProject, page: PlanPage, assets: Record<string, string>, o: PlanExportOptions, today: string): Promise<PlanExportResult> {
  // Bild: nur die aktuelle Ebene
  const lv = hasLevels(page) ? activeLevel(page) : null;
  const sheet = lv ? buildPlanSheet(p, levelView(page, lv.id), assets, { ...o, sheetTitle: `${page.name} · ${levelLabel(lv)}`, marksFrom: { page, levelId: lv.id } }, today) : buildPlanSheet(p, page, assets, o, today);
  const c = await rasterize(sheet, DPI[o.format]);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht erzeugt werden"))), "image/png"));
  return { blob, filename: `${safeBase(p, page)}.png`, warnings: sheet.warnings };
}

export async function exportPlanPdf(p: PlanProject, page: PlanPage, assets: Record<string, string>, o: PlanExportOptions, today: string): Promise<PlanExportResult> {
  await loadPdf();
  const brand = loadBrand();
  const specs = planSheetSpecs(page, o);
  let doc: jsPDF | null = null;
  const warnings: string[] = [];
  for (const spec of specs) {
    const sheet = await buildSheet(p, spec, assets, today);
    warnings.push(...sheet.warnings);
    const c = await rasterize(sheet, DPI[o.format]);
    if (!doc) {
      doc = new jsPDF({ orientation: sheet.width > sheet.height ? "landscape" : "portrait", unit: "mm", format: [sheet.width, sheet.height], compress: false });
      doc.setProperties({ title: `${p.meta.name || "Planung"} – ${page.name}`, creator: brand.name, subject: "Planungsunterlage, nicht geprüft und nicht verbindlich" });
    } else doc.addPage([sheet.width, sheet.height], sheet.width > sheet.height ? "landscape" : "portrait");
    doc.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, sheet.width, sheet.height, undefined, "FAST");
  }
  if (!doc) throw new Error("Keine Seite zum Exportieren.");
  const sheet = { warnings: [...new Set(warnings)] };
  if (o.electro !== false) electroPages(doc, p, brand, today);
  if (o.assembly && p.assembly.steps.length) assemblyPages(doc, p, brand, today);
  if (o.bom) bomPages(doc, p, brand, today);
  const bytes = new Uint8Array(doc.output("arraybuffer"));
  return { blob: new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }), bytes, filename: `${safeBase(p, page)}.pdf`, warnings: sheet.warnings };
}

/** Stückliste als Tabelle auf weiteren A4-Seiten (quer), jede mit dem Firmenlogo des Anwenders (falls hinterlegt). */
function bomPages(doc: jsPDF, p: PlanProject, brand: Brand, today: string): void {
  const rows = computeBom(p).filter((r) => !r.excluded);
  const W = 297, H = 210, x0 = 20, x1 = W - 10;
  const cols = [
    { t: "Pos.", w: 12 }, { t: "Bezeichnung", w: 70 }, { t: "Maß / Ausführung", w: 62 }, { t: "Menge", w: 20, right: true }, { t: "Einh.", w: 12 },
    { t: "Status", w: 26 }, { t: "Bemerkung", w: x1 - x0 - 12 - 70 - 62 - 20 - 12 - 26 },
  ];
  let y = 0, pageNo = 0;
  const header = () => {
    doc.addPage([W, H], "landscape");
    pageNo++;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text(`Stückliste – ${p.meta.name || "Planung"}`, x0, 18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Objekt: ${p.meta.object || "–"} · Planstand ${p.meta.revision || "–"} · Datum ${formatDate(p.meta.date)} · gedruckt ${formatDate(today)} · Seite ${pageNo}`, x0, 24);
    doc.setTextColor(140, 74, 0);
    doc.text("Neutrale Positionen ohne Preise und ohne Gewähr. Mengen nur aus gezeichneten und eingetragenen Werten, ohne Zuschläge. „offen“ = nicht ermittelbar.", x0, 29);
    doc.setTextColor(0, 0, 0);
    y = 36;
    doc.setFont("helvetica", "bold");
    let x = x0;
    for (const c of cols) { doc.text(c.t, c.right ? x + c.w - 2 : x, y, c.right ? { align: "right" } : undefined); x += c.w; }
    doc.setLineWidth(0.3);
    doc.line(x0, y + 1.5, x1, y + 1.5);
    doc.setFont("helvetica", "normal");
    y += 6;
    drawBrandInBox(doc, { x: W - 10 - 45, y: 5, w: 45, h: 10 }, brand);
    doc.setTextColor(0, 0, 0);
  };
  header();
  let group = "";
  rows.forEach((r, i) => {
    const cells = [String(i + 1), r.text, r.spec, formatQty(r), r.unit, STATUS_LABEL[r.status], r.note];
    const wrapped = cells.map((t, k) => doc.splitTextToSize(t || "", cols[k].w - 2) as string[]);
    const lines = Math.max(...wrapped.map((w) => w.length));
    const need = lines * 4 + (r.group !== group ? 6 : 0) + 2;
    if (y + need > H - 14) header();
    if (r.group !== group) {
      group = r.group;
      doc.setFont("helvetica", "bold");
      doc.setTextColor(11, 61, 117);
      doc.text(group, x0, y);
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "normal");
      y += 5;
    }
    let x = x0;
    wrapped.forEach((w, k) => {
      if (k === 5 && r.status === "offen") doc.setTextColor(140, 29, 24);
      doc.text(w, cols[k].right ? x + cols[k].w - 2 : x, y, cols[k].right ? { align: "right" } : undefined);
      doc.setTextColor(0, 0, 0);
      x += cols[k].w;
    });
    y += lines * 4;
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.15);
    doc.line(x0, y - 2.5, x1, y - 2.5);
    doc.setDrawColor(0, 0, 0);
    y += 1.5;
  });
  if (!rows.length) doc.text("Keine Positionen.", x0, y);
}

/** Montageplan als Tabelle auf A4-Seiten (quer), jede mit dem Firmenlogo des Anwenders (falls hinterlegt). */
function assemblyPages(doc: jsPDF, p: PlanProject, brand: Brand, today: string): void {
  const W = 297, H = 210, x0 = 20, x1 = W - 10;
  const cols = [{ t: "Nr.", w: 10 }, { t: "Arbeitsschritt", w: 55 }, { t: "Bauteile / Bereich", w: 60 }, { t: "Zeitraum", w: 38 }, { t: "Personal", w: 40 }, { t: "Notiz", w: x1 - x0 - 10 - 55 - 60 - 38 - 40 - 14 }, { t: "erl.", w: 14 }];
  let y = 0, pageNo = 0;
  const header = () => {
    doc.addPage([W, H], "landscape");
    pageNo++;
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(0, 0, 0);
    doc.text(`Montageplan – ${p.meta.name || "Planung"}`, x0, 18);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(`Objekt: ${p.meta.object || "–"} · Planstand ${p.meta.revision || "–"} · gedruckt ${formatDate(today)} · Seite ${pageNo}`, x0, 24);
    doc.setTextColor(140, 74, 0);
    doc.text("Planungshilfe, nicht geprüft und nicht verbindlich. „offen“ = noch nicht festgelegt.", x0, 29);
    doc.setTextColor(0, 0, 0);
    y = 36;
    doc.setFont("helvetica", "bold");
    let x = x0;
    for (const c of cols) { doc.text(c.t, x, y); x += c.w; }
    doc.setLineWidth(0.3); doc.line(x0, y + 1.5, x1, y + 1.5);
    doc.setFont("helvetica", "normal");
    y += 6;
    drawBrandInBox(doc, { x: W - 10 - 45, y: 5, w: 45, h: 10 }, brand);
    doc.setTextColor(0, 0, 0);
  };
  header();
  p.assembly.steps.forEach((st, i) => {
    const cells = [String(i + 1), st.title || "(ohne Titel)", st.scope, period(st), crewText(st), st.note, st.done ? "ja" : ""];
    const wrapped = cells.map((t, k) => doc.splitTextToSize(t || "", cols[k].w - 2) as string[]);
    const lines = Math.max(...wrapped.map((w) => w.length));
    if (y + lines * 4 + 2 > H - 14) header();
    let x = x0;
    wrapped.forEach((w, k) => {
      if ((k === 3 || k === 4) && (w[0] === "offen")) doc.setTextColor(140, 29, 24);
      doc.text(w, x, y);
      doc.setTextColor(0, 0, 0);
      x += cols[k].w;
    });
    y += lines * 4;
    doc.setDrawColor(200, 200, 200); doc.setLineWidth(0.15); doc.line(x0, y - 2.5, x1, y - 2.5); doc.setDrawColor(0, 0, 0);
    y += 1.5;
  });
  if (p.assembly.notes.trim()) {
    const lines = doc.splitTextToSize(p.assembly.notes, x1 - x0) as string[];
    if (y + 8 + lines.length * 4 > H - 14) header();
    y += 3;
    doc.setFont("helvetica", "bold"); doc.text("Hinweise zur Montage", x0, y); doc.setFont("helvetica", "normal");
    y += 5;
    doc.text(lines, x0, y);
  }
}

/** Montageplan und/oder Stückliste als eigenes PDF (ohne Planblatt). */
export async function exportListsPdf(p: PlanProject, today: string, what: { assembly: boolean; bom: boolean }): Promise<PlanExportResult> {
  await loadPdf();
  const brand = loadBrand();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: false });
  doc.setProperties({ title: `${p.meta.name || "Planung"} – Montageplan`, creator: brand.name, subject: "Planungsunterlage, nicht geprüft und nicht verbindlich" });
  if (what.assembly) assemblyPages(doc, p, brand, today);
  if (what.bom) bomPages(doc, p, brand, today);
  doc.deletePage(1); // leere Startseite von jsPDF
  const bytes = new Uint8Array(doc.output("arraybuffer"));
  const base = safeBase(p, { name: what.assembly ? "Montageplan" : "Stueckliste" } as PlanPage);
  return { blob: new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }), bytes, filename: `${base}.pdf`, warnings: [] };
}
