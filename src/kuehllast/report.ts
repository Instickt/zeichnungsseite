/**
 * Bericht der Kühllast-Abschätzung als HTML-Datei und als PDF.
 * Beide Wege setzen das Wasserzeichen des Betreibers ein und prüfen die fertige
 * Datei; ohne bestandene Prüfung wird nichts herausgegeben.
 */
import { jsPDF } from "jspdf";
import { drawWatermarkOnPdf, verifyPdfWatermark } from "../exporter";
import { WatermarkError, placeWatermark, type Watermark } from "../watermark";
import { DISCLAIMER, QUELLEN, formatSolarHour, sourceText, windowArea, type CoolingResult } from "./calc";
import { COMPONENT_LABEL, ORIENTATIONS, WINDOW_ORIENTATION_LABEL, type CoolingInput } from "./model";
import { SHADING } from "./calc";

const fmt = (n: number, d = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const kw = (w: number) => `${fmt(w / 1000, 2)} kW`;
const val = (v: number | null, unit: string, d = 2) => (v === null ? "nicht angegeben" : `${fmt(v, d).replace(/,00$/, "")} ${unit}`.trim());
const txt = (s: string) => (s.trim() ? s.trim() : "nicht angegeben");

export const DEVICE_NOTE =
  "Kühllast und Gerätenennleistung sind nicht dasselbe: Die Kühllast ist die Wärme, die dem Raum zur Spitzenzeit entzogen werden muss. Die Nennleistung eines Klimageräts gibt der Hersteller für festgelegte Prüfbedingungen an (z. B. nach DIN EN 14511). Bei anderen Außen- und Raumtemperaturen, Leitungslängen oder Teillast liefert ein Gerät mehr oder weniger. Die Geräteauswahl muss der Fachbetrieb anhand der Herstellerdaten für die tatsächlichen Bedingungen treffen.";

export const VDI_NOTE =
  "Eine detaillierte, normgerechte Kühllastberechnung erfolgt nach VDI 2078:2015-06 (aktuelle Fassung). Die Richtlinie verlangt ein dynamisches Rechenverfahren (Rechenkern VDI 6007 Blatt 1) mit Wetterdaten, Speicherwirkung der Bauteile und Anlagenbetrieb sowie für Software ein Validierungsverfahren mit Testbeispielen. Dieses Werkzeug erfüllt das nicht und ist nicht validiert; es liefert nur eine vereinfachte Abschätzung.";

export interface ReportSection {
  title: string;
  rows?: [string, string][];
  items?: string[];
  table?: { head: string[]; rows: string[][] };
  text?: string;
}

export function reportSections(inp: CoolingInput, r: CoolingResult): ReportSection[] {
  const sections: ReportSection[] = [];
  sections.push({
    title: "Ergebnis",
    rows: [
      ["Kühllast des Raums", `${kw(r.total)} (trocken ${kw(r.sensible)}, feucht ${kw(r.latent)})`],
      ["Erforderliche Kühlleistung", `${kw(r.required_kw * 1000)}${r.safetyPercent ? ` (inkl. ${fmt(r.safetyPercent, 0)} % Zuschlag, vom Fachbetrieb gewählt)` : " (ohne Zuschlag)"}`],
      ["Bezogen auf die Fläche", r.perM2 !== null ? `${fmt(r.perM2, 0)} W/m²` : "–"],
      ["Spitzenzeit (Sonne)", r.peak ? `${r.peak.dayLabel}, ${formatSolarHour(r.peak.solarHour)} wahre Ortszeit (Sonnenzeit)` : "keine Fenster – keine Sonnenlast"],
      ["Ergebnisqualität", `${r.quality.label} (${r.quality.score} von ${r.quality.max} Zusatzbereichen angegeben)`],
    ],
    text: r.quality.text,
  });
  sections.push({ title: "Kühllast und Geräteleistung", text: DEVICE_NOTE });
  sections.push({
    title: "Lastanteile zur Spitzenzeit",
    table: { head: ["Anteil", "Leistung", "Rechenweg"], rows: r.lines.map((l) => [l.label, `${fmt(l.watts, 0)} W`, l.detail]).concat([["Summe", `${fmt(r.total, 0)} W`, ""]]) },
  });
  const winRows = inp.noWindows ? [["keine Fenster", "", "", ""]] : inp.windows.map((w) => [WINDOW_ORIENTATION_LABEL[w.orientation], val(w.count, "", 0), `${val(w.width, "m")} × ${val(w.height, "m")}`, windowArea(w) !== null ? `${fmt(windowArea(w)!, 2)} m²` : "–"]);
  sections.push({
    title: "Pflichtangaben",
    rows: [
      ["Raumfläche", val(inp.area, "m²")],
      ["Raumhöhe", val(inp.height, "m")],
      ["Raumvolumen", r.volume !== null ? `${fmt(r.volume, 1)} m³${r.volumeFromInput ? " (eingegeben)" : " (berechnet aus Fläche × Höhe)"}` : "–"],
      ["Außenflächen", [...inp.exterior.map((o) => ORIENTATIONS.find((x) => x.id === o)?.label ?? o), ...(inp.roofExterior ? ["Dach"] : [])].join(", ") || "–"],
      ["Sonnenschutz", inp.noWindows ? "–" : inp.shading === "ja" ? "ja" : inp.shading === "nein" ? "nein" : "nicht angegeben"],
      ["Personen", val(inp.persons, "", 0)],
    ],
    table: { head: ["Fenster", "Anzahl", "Größe je Fenster", "Fläche gesamt"], rows: winRows },
  });
  const opt: [string, string][] = [
    ["Raumname", txt(inp.roomName)],
    ["Raumnutzung", txt(inp.usage)],
    ["Standort", txt(inp.location)],
    ["Geografische Breite", val(inp.latitude, "° N", 1)],
    ["Verglasung", inp.glazing === "2fach" ? "Zweifach-Wärmeschutzverglasung" : inp.glazing === "3fach" ? "Dreifach-Wärmeschutzverglasung" : inp.glazing === "eigen" ? `eigener g-Wert: ${val(inp.gValue, "")}` : "nicht angegeben"],
    ["U-Wert Fenster", val(inp.uWindow, "W/(m²·K)")],
    ["Art des Sonnenschutzes", inp.shadingType ? SHADING[inp.shadingType].label : "nicht angegeben"],
    ["Aufenthaltsdauer", txt(inp.presence)],
    ["Geräte", val(inp.devicesW, "W", 0)],
    ["Beleuchtung", val(inp.lightingW, "W", 0)],
    ["Sonstige Wärmequellen", val(inp.otherW, "W", 0)],
    ["Außenluft", inp.outdoorAir !== null ? val(inp.outdoorAir, "m³/h", 0) : inp.airChange !== null ? val(inp.airChange, "1/h", 1) : "nicht angegeben"],
    ["Fenstertüren, Luftzufuhr", txt(inp.ventilationNote)],
    ["Gewünschte Raumtemperatur", val(inp.tInside, "°C", 1)],
    ["Gewünschte Luftfeuchte", val(inp.rhInside, "%", 0)],
    ["Außentemperatur (Auslegung)", val(inp.tOutside, "°C", 1)],
    ["Typische Nutzungszeiten", txt(inp.usageTimes)],
    ["Zuschlag", val(inp.safetyPercent, "%", 0)],
    ["Notizen", txt(inp.notes)],
  ];
  sections.push({
    title: "Optionale Angaben",
    rows: opt,
    table: inp.components.length
      ? { head: ["Bauteil", "Fläche", "U-Wert", "Nachbarraum"], rows: inp.components.map((c) => [`${COMPONENT_LABEL[c.kind]}${c.orientation ? ` ${ORIENTATIONS.find((o) => o.id === c.orientation)?.label}` : ""}`, val(c.area, "m²"), val(c.u, "W/(m²·K)"), c.kind === "aussenwand" || c.kind === "dach" ? "außen" : `${c.adjacentState || "?"}, ${val(c.adjacentTemp, "°C", 1)}`]) }
      : undefined,
  });
  sections.push({ title: "Verwendete Annahmen", items: r.assumptions.map((a) => `${a.text} – ${sourceText(a.source)}`) });
  sections.push({ title: "Fehlende optionale Angaben (für eine genauere Berechnung)", items: r.missing.length ? r.missing.map((m) => m.text) : ["Keine – alle Zusatzbereiche angegeben."] });
  if (r.warnings.length) sections.push({ title: "Hinweise zu den Eingaben", items: r.warnings });
  sections.push({ title: "Verfahren und Normbezug", text: VDI_NOTE });
  sections.push({ title: "Quellen", items: QUELLEN.map((q, i) => `[${i + 1}] ${q.text}`) });
  return sections;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function watermarkHtml(wm: Watermark): string {
  const style = `position:fixed;bottom:12mm;right:12mm;width:${wm.config.widthMm}mm;opacity:${wm.config.opacity};pointer-events:none;z-index:10`;
  if (wm.config.type === "image") return `<div id="betreiber-wasserzeichen" style="${style}"><img alt="" src="${wm.imageDataUrl}" style="width:100%"></div>`;
  return `<div id="betreiber-wasserzeichen" style="${style};font:600 14px Helvetica,Arial,sans-serif;white-space:nowrap">${esc(wm.config.text!)}</div>`;
}

export function reportHtml(inp: CoolingInput, r: CoolingResult, wm: Watermark, today: string): string {
  const title = `Kühllast-Abschätzung${inp.roomName ? ` – ${inp.roomName}` : ""}`;
  const body = reportSections(inp, r)
    .map((s) => {
      let h = `<section><h2>${esc(s.title)}</h2>`;
      if (s.rows) h += `<table class="kv">${s.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
      if (s.table) h += `<table class="grid"><thead><tr>${s.table.head.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${s.table.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      if (s.text) h += `<p>${esc(s.text)}</p>`;
      if (s.items) h += `<ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
      return h + "</section>";
    })
    .join("\n");
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
body{font:14px/1.45 Helvetica,Arial,sans-serif;color:#23272d;max-width:58rem;margin:2rem auto;padding:0 1.2rem}
h1{font-size:1.5rem;margin:0 0 .3rem}h2{font-size:1.05rem;margin:1.4rem 0 .4rem;border-bottom:1px solid #d2d6db;padding-bottom:.2rem}
.warn{background:#fdf6ec;border-left:4px solid #c08a3e;padding:.6rem .8rem;border-radius:6px}
table{border-collapse:collapse;width:100%;margin:.3rem 0}th,td{text-align:left;vertical-align:top;padding:.25rem .4rem;border-bottom:1px solid #e6e8eb}
.kv th{width:16rem;font-weight:600}.grid thead th{background:#f0f1f3}
@media print{body{margin:0}}
</style></head><body>
<h1>${esc(title)}</h1>
<p>Erstellt am ${esc(today)} mit Zeichnungsseite (Kühllast-Werkzeug). Alle Daten wurden nur lokal im Browser verarbeitet.</p>
<p class="warn"><strong>${esc(DISCLAIMER)}</strong></p>
${body}
${watermarkHtml(wm)}
</body></html>`;
}

export function verifyHtmlWatermark(html: string, wm: Watermark): string[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const el = doc.getElementById("betreiber-wasserzeichen");
  if (!el) return ["Das Wasserzeichen fehlt im Bericht."];
  if (wm.config.type === "image") {
    const img = el.querySelector("img");
    if (!img || !(img.getAttribute("src") ?? "").startsWith("data:image/")) return ["Das Wasserzeichen-Bild fehlt im Bericht."];
  } else if (el.textContent !== wm.config.text) return ["Der Wasserzeichen-Text fehlt im Bericht."];
  return [];
}

/* ---------------- PDF ---------------- */

/** Zeichen, die die PDF-Standardschrift nicht kennt, lesbar ersetzen. */
export function pdfSafe(t: string): string {
  return t.replace(/≈/g, "ca. ").replace(/Φ/g, "Q").replace(/Δ/g, "Delta ").replace(/\u0307/g, "").replace(/[^\x00-\xff€„“‚‘’”–—•…·]/g, "?");
}

export function reportPdf(inp: CoolingInput, r: CoolingResult, wm: Watermark, today: string): Uint8Array {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: false });
  const W = 210, H = 297, L = 18, R = 192;
  // Platz für das Wasserzeichen freihalten, damit es keinen Text verdeckt
  const wmBox = placeWatermark(W, H, wm);
  const TOP = wm.config.position.startsWith("top") ? Math.max(18, wmBox.y + wmBox.h + 6) : 18;
  const BOTTOM = wm.config.position.startsWith("bottom") ? Math.min(276, wmBox.y - 4) : 276;
  doc.setProperties({ title: "Kühllast-Abschätzung", creator: "Zeichnungsseite" });
  let y = TOP;
  const newPage = () => { doc.addPage(); y = TOP; };
  const ensure = (h: number) => { if (y + h > BOTTOM) newPage(); };
  const para = (text: string, size = 9.5, bold = false, color: [number, number, number] = [35, 39, 45]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(pdfSafe(text), R - L) as string[];
    const lh = size * 0.42;
    for (const ln of lines) { ensure(lh); doc.text(ln, L, y); y += lh; }
    y += 1.2;
  };
  const kvRow = (k: string, v: string) => {
    doc.setFontSize(9.5);
    const vl = doc.splitTextToSize(pdfSafe(v), R - L - 62) as string[];
    const h = vl.length * 4 + 1.5;
    ensure(h);
    doc.setFont("helvetica", "bold"); doc.setTextColor(35, 39, 45);
    doc.text(doc.splitTextToSize(pdfSafe(k), 58) as string[], L, y);
    doc.setFont("helvetica", "normal");
    doc.text(vl, L + 62, y);
    y += h;
  };
  const table = (head: string[], rows: string[][]) => {
    const widths = head.length === 3 ? [50, 24, R - L - 74] : head.map(() => (R - L) / head.length);
    const xs = widths.map((_, i) => L + widths.slice(0, i).reduce((s, w) => s + w, 0));
    const row = (cells: string[], bold: boolean) => {
      doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(9);
      const wrapped = cells.map((c, i) => doc.splitTextToSize(pdfSafe(c), widths[i] - 2) as string[]);
      const h = Math.max(...wrapped.map((w) => w.length)) * 3.8 + 1.6;
      ensure(h);
      if (bold) { doc.setFillColor(240, 241, 243); doc.rect(L, y - 3.4, R - L, h, "F"); }
      wrapped.forEach((w, i) => doc.text(w, xs[i] + 1, y));
      doc.setDrawColor(220, 223, 227); doc.line(L, y + h - 3.4, R, y + h - 3.4);
      y += h;
    };
    row(head, true);
    for (const r2 of rows) row(r2, false);
    y += 1.5;
  };

  para(`Kühllast-Abschätzung${inp.roomName ? ` – ${inp.roomName}` : ""}`, 16, true);
  para(`Erstellt am ${today} mit Zeichnungsseite (Kühllast-Werkzeug). Alle Daten wurden nur lokal im Browser verarbeitet.`, 9, false, [92, 99, 109]);
  doc.setFillColor(253, 246, 236);
  const dl = doc.splitTextToSize(DISCLAIMER, R - L - 6) as string[];
  doc.rect(L, y - 3.5, R - L, dl.length * 4.2 + 3, "F");
  doc.setFillColor(192, 138, 62); doc.rect(L, y - 3.5, 1.2, dl.length * 4.2 + 3, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(35, 39, 45);
  doc.text(dl, L + 4, y + 0.5);
  y += dl.length * 4.2 + 4;

  for (const s of reportSections(inp, r)) {
    ensure(14);
    y += 2;
    para(s.title, 12, true);
    if (s.rows) for (const [k, v] of s.rows) kvRow(k, v);
    if (s.table) table(s.table.head, s.table.rows);
    if (s.text) para(s.text);
    if (s.items) for (const it of s.items) para(`•  ${it}`, 9);
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(92, 99, 109);
    doc.text(`Erste Orientierung – keine normgerechte Berechnung nach VDI 2078 · Seite ${i} von ${pages}`, L, H - 10);
    drawWatermarkOnPdf(doc, W, H, wm);
  }
  return new Uint8Array(doc.output("arraybuffer"));
}

export interface ReportFile { blob: Blob; bytes: Uint8Array; filename: string }

export function exportReport(kind: "pdf" | "html", inp: CoolingInput, r: CoolingResult, wm: Watermark | null, today: string, filename: string): ReportFile {
  if (!wm) throw new WatermarkError("Export nicht möglich: Das Wasserzeichen des Betreibers ist nicht geladen. Bitte Seite neu laden.");
  if (kind === "pdf") {
    const bytes = reportPdf(inp, r, wm, today);
    const problems = verifyPdfWatermark(bytes, wm);
    if (problems.length) throw new WatermarkError(`Export abgebrochen, das PDF wurde nicht gespeichert: ${problems.join(" ")}`);
    return { bytes, blob: new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }), filename };
  }
  const html = reportHtml(inp, r, wm, today);
  const problems = verifyHtmlWatermark(html, wm);
  if (problems.length) throw new WatermarkError(`Export abgebrochen, der Bericht wurde nicht gespeichert: ${problems.join(" ")}`);
  const bytes = new TextEncoder().encode(html);
  return { bytes, blob: new Blob([html], { type: "text/html" }), filename };
}
