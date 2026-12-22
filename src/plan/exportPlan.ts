/**
 * Export der Leitungsplanung als PDF oder Bild (PNG).
 *
 * Ablauf: Blatt als SVG aufbauen (Papiermaß in mm) → in ein Bild umrechnen →
 * PDF: Bild als Seite, Wasserzeichen als eigenes PDF-Objekt darüber, danach Prüfung der Datei.
 * PNG: Wasserzeichen ins Bild zeichnen, danach Prüfung, dass es im Bild angekommen ist.
 * Ohne Wasserzeichen gibt es keinen Export.
 */
import { jsPDF } from "jspdf";
import { svgEl } from "../canvas";
import { drawBrandInBox } from "../exporter";
import { loadBrand, type Brand } from "../branding";
import { Viewport, type Point } from "../viewport";
import { STATUS_LABEL, computeBom, formatQty } from "./bom";
import { crewText, period } from "./assembly";
import { drawElement, type DrawCtx } from "./draw";
import { handlesOf, legendEntries, type LegendEntry } from "./elements";
import { layerOf, type PlanElement, type PlanPage, type PlanProject } from "./model";
import { formatPlanLength, formatPlanNumber } from "./units";
import { activeLevel, hasLevels, levelLabel, levelsOf, levelView } from "./levels";
import { drawLevelMarks } from "./levelDraw";
import { drawNet, tidyLabels } from "./netDraw";
import { networkOf } from "./network";

export type PaperFormat = "A4" | "A3" | "A2" | "A1";
export const PAPER: Record<PaperFormat, [number, number]> = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };
/** Bildauflösung je Format (Punkte pro Zoll) – groß genug zum Drucken, klein genug für den Browser */
const DPI: Record<PaperFormat, number> = { A4: 200, A3: 200, A2: 150, A1: 120 };
export const SCALES = [20, 25, 50, 100, 200, 250, 500, 1000];

export interface PlanExportOptions {
  format: PaperFormat;
  orientation: "landscape" | "portrait";
  /** Maßstabszahl (100 = 1:100) oder "fit" = auf das Blatt eingepasst */
  scale: number | "fit";
  /** Ausschnitt: ganzer Inhalt oder die Mitte der aktuellen Ansicht */
  area: "content" | "view";
  viewCenter?: Point;
  background: boolean;
  legend: boolean;
  /** Stückliste als weitere Seite(n) im PDF */
  bom: boolean;
  /** Montageplan als weitere Seite(n) im PDF */
  assembly?: boolean;
  /** ab zwei Ebenen: 3D-Gesamtansicht als erste Seite (Standard: ja) */
  view3d?: boolean;
  /** Text hinter „Blatt:“ im Schriftfeld (Standard: Name des Blatts) */
  sheetTitle?: string;
  /** fertiges 3D-Bild statt des Plans (3D-Gesamtansicht) */
  image3d?: { url: string; width: number; height: number };
  /** Ebenen-Zeichen (senkrechte Stücke) aus dem ganzen Blatt */
  marksFrom?: { page: PlanPage; levelId: string };
}

export interface PlanSheet {
  svg: string;
  width: number;
  height: number;
  /** Text für den Maßstab im Schriftfeld */
  scaleText: string;
  /** Inhalt passt nicht vollständig auf das Blatt */
  clipped: boolean;
  warnings: string[];
}

/** 1 Zeicheneinheit = 0,2 mm Papier (Strichstärken und Schriften der Bildschirmdarstellung passen so gut). */
const U = 0.2;
const MARGIN = { left: 20, right: 10, top: 10, bottom: 10 };
const STRIP = 30;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Stile der Planzeichen (sonst aus plan.css) – im Export eingebettet. */
const EXPORT_STYLE = `
.pl-label{font:600 13px Helvetica,Arial,sans-serif;fill:#0b3d75;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}
.pl-label.pl-unknown{fill:#8c4a00;font-style:italic}
.pl-elabel{font-size:12px}
.pl-note-text{font-size:13px}
.pl-sel-halo,.pl-sel-halo-fill{display:none}
`;

export function pageBgRect(page: PlanPage): { minX: number; maxX: number; minY: number; maxY: number } | null {
  const bg = page.background;
  if (!bg) return null;
  const s = page.calibration?.mmPerPx ?? 1;
  const x = bg.x ?? 0, y = bg.y ?? 0;
  return { minX: x, maxX: x + bg.widthPx * s, minY: y - bg.heightPx * s, maxY: y };
}

function visibleElements(page: PlanPage): PlanElement[] {
  return page.elements.filter((e) => page.layers[layerOf(e)].visible);
}

/** Umgebendes Rechteck (Welt) des zu druckenden Inhalts. */
export function contentBounds(page: PlanPage, withBackground: boolean): { minX: number; maxX: number; minY: number; maxY: number } | null {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const add = (p: Point) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); };
  for (const e of visibleElements(page)) for (const q of handlesOf(e)) add(q);
  const bg = withBackground && page.backgroundVisible ? pageBgRect(page) : null;
  if (bg) { add({ x: bg.minX, y: bg.minY }); add({ x: bg.maxX, y: bg.maxY }); }
  if (!Number.isFinite(minX)) return null;
  return { minX, maxX, minY, maxY };
}

/** größte „runde“ Zahl (1, 2, 5 × 10ⁿ), die nicht größer als v ist */
function niceStep(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [5, 2, 1]) if (m * p <= v) return m * p;
  return p;
}

export function buildPlanSheet(p: PlanProject, page: PlanPage, assets: Record<string, string>, o: PlanExportOptions, today: string): PlanSheet {
  const [a, b] = PAPER[o.format];
  const W = o.orientation === "landscape" ? a : b, H = o.orientation === "landscape" ? b : a;
  const warnings: string[] = [];
  // Planbereich in mm
  // Änderungstabelle über dem Schriftfeld: frühere Stände (höchstens 4) und der aktuelle
  const revRows = p.revisions.length ? [...p.revisions.slice(-4).map((r) => ({ rev: r.revision, date: r.date, note: r.note })), { rev: p.meta.revision, date: p.meta.date, note: "aktueller Stand" }] : [];
  const REV_H = revRows.length ? 5 + revRows.length * 4.5 : 0;
  const ax = MARGIN.left, ay = MARGIN.top, aw = W - MARGIN.left - MARGIN.right, ah = H - MARGIN.top - MARGIN.bottom - STRIP - REV_H;
  const uw = aw / U, uh = ah / U;
  const scaled = page.calibration !== null;
  const box = contentBounds(page, o.background);
  const vp = new Viewport();
  vp.setSize(uw, uh);
  let scaleText: string;
  let ratio: number | null = null;
  if (o.scale === "fit" || !scaled) {
    if (o.scale !== "fit" && !scaled) warnings.push("Dieses Blatt hat keinen Maßstab. Es wird eingepasst und als „ohne Maßstab“ gekennzeichnet.");
    if (box) {
      const bw = Math.max(box.maxX - box.minX, 1), bh = Math.max(box.maxY - box.minY, 1);
      vp.scale = Math.min(uw / bw, uh / bh) * 0.94;
      vp.center = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
    } else { vp.scale = 1; vp.center = { x: 0, y: 0 }; }
    if (scaled) {
      ratio = 1 / (vp.scale * U); // 1 Welt-mm = scale Einheiten = scale·U Papier-mm
      scaleText = `1:${Math.round(ratio).toLocaleString("de-DE")} (eingepasst)`;
    } else scaleText = "ohne Maßstab – Längen nicht abgreifbar";
  } else {
    ratio = o.scale;
    vp.scale = 1 / (o.scale * U);
    const c = o.area === "view" && o.viewCenter ? o.viewCenter : box ? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 } : { x: 0, y: 0 };
    vp.center = c;
    scaleText = `1:${o.scale.toLocaleString("de-DE")}`;
  }
  // abgeschnitten?
  let clipped = false;
  if (box) {
    const tl = vp.toScreen({ x: box.minX, y: box.maxY }), br = vp.toScreen({ x: box.maxX, y: box.minY });
    clipped = tl.x < -0.5 || tl.y < -0.5 || br.x > uw + 0.5 || br.y > uh + 0.5;
    if (clipped) warnings.push(`Der Inhalt passt im Maßstab ${scaleText} nicht vollständig auf ${o.format}. Gedruckt wird der Ausschnitt um die ${o.area === "view" ? "Mitte der aktuellen Ansicht" : "Mitte des Inhalts"}. Größeres Format oder kleineren Maßstab wählen.`);
  }

  // Planinhalt (Einheiten-Koordinaten)
  const root = svgEl("svg", { xmlns: "http://www.w3.org/2000/svg", x: ax, y: ay, width: aw, height: ah, viewBox: `0 0 ${uw} ${uh}`, overflow: "hidden" });
  const st = svgEl("style", {});
  st.textContent = EXPORT_STYLE;
  root.append(st, svgEl("rect", { x: 0, y: 0, width: uw, height: uh, fill: "#fff" }));
  const bgr = o.background && page.backgroundVisible ? pageBgRect(page) : null;
  if (bgr && page.background && assets[page.background.assetId]) {
    const tl = vp.toScreen({ x: bgr.minX, y: bgr.maxY });
    root.append(svgEl("image", { x: tl.x, y: tl.y, width: (bgr.maxX - bgr.minX) * vp.scale, height: (bgr.maxY - bgr.minY) * vp.scale, href: assets[page.background.assetId], opacity: page.background.opacity, preserveAspectRatio: "none" }));
  }
  if (o.image3d) {
    // 3D-Ansicht einpassen (statt Grundriss und Plan)
    root.querySelector("image")?.remove();
    const r = Math.min(uw / o.image3d.width, uh / o.image3d.height);
    const iw = o.image3d.width * r, ih = o.image3d.height * r;
    root.append(svgEl("image", { x: (uw - iw) / 2, y: (uh - ih) / 2, width: iw, height: ih, href: o.image3d.url, preserveAspectRatio: "xMidYMid meet" }));
    scaleText = "ohne Maßstab (3D-Ansicht)";
    ratio = null;
    warnings.length = 0;
    clipped = false;
  }
  const g = svgEl("g", {});
  const dctx: DrawCtx = { vp, page, net: networkOf(o.marksFrom?.page ?? page), isSelected: () => false, len: (l) => formatPlanLength(l, page, p.unit), fmt: (mm) => formatPlanNumber(mm, "mm") };
  const ORDER: Record<PlanElement["type"], number> = { ceiling: -3, wall: -2, opening: -1, duct: 0, pipe: 1, fitting: 2, device: 3, measure: 4, note: 5 };
  const els = visibleElements(page).map((e, i) => ({ e, i })).sort((x, y) => ORDER[x.e.type] - ORDER[y.e.type] || x.i - y.i).map((x) => x.e);
  let netDone = false;
  const netOnce = () => { if (!netDone) { netDone = true; drawNet(g, dctx, { levelId: o.marksFrom?.levelId ?? activeLevel(page).id, visible: (l) => page.layers[layerOf(l)].visible, labels: false }); } };
  for (const e of o.image3d ? [] : els) {
    if (ORDER[e.type] > ORDER.pipe) netOnce(); // Formteile und Geräte liegen über den Leitungen
    if (e.type !== "measure") { drawElement(g, e, dctx); continue; }
    const A = vp.toScreen(e.a), B = vp.toScreen(e.b);
    g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, stroke: "#0b5cad", "stroke-width": 2 }));
    const t = svgEl("text", { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 - 8, class: "pl-label" + (scaled ? "" : " pl-unknown"), "text-anchor": "middle" });
    t.textContent = formatPlanLength(Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y), page, p.unit);
    g.append(t);
  }
  if (!o.image3d) netOnce();
  if (o.marksFrom && !o.image3d) drawLevelMarks(g, o.marksFrom.page, o.marksFrom.levelId, vp, { highlight: false });
  tidyLabels(g);
  root.append(g);

  // Legende oben rechts im Planbereich
  const entries = o.legend ? legendEntries(els) : [];
  if (entries.length) root.append(legendGroup(entries, uw));

  // Blatt mit Rahmen und Schriftfeld (mm)
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`);
  parts.push(new XMLSerializer().serializeToString(root));
  parts.push(`<rect x="${ax}" y="${ay}" width="${aw}" height="${ah + REV_H + STRIP}" fill="none" stroke="#000" stroke-width="0.5"/>`);
  const sy = ay + ah + REV_H;
  parts.push(`<line x1="${ax}" y1="${sy}" x2="${ax + aw}" y2="${sy}" stroke="#000" stroke-width="0.35"/>`);
  // Schriftfeld rechts unten (max. 180 mm breit), links davon Platz für das Firmenlogo des Anwenders
  const tbw = Math.min(180, aw);
  const tx = ax + aw - tbw;
  parts.push(brandSvgIn(loadBrand(), tx - ax > 24 ? { x: ax + 3, y: sy + 3, w: Math.min(80, tx - ax - 6), h: STRIP - 6 } : { x: ax + 3, y: ay + 3, w: 50, h: 14 }));
  const col1 = tbw * 0.42, col2 = tbw * 0.31;
  if (tx > ax) parts.push(`<line x1="${tx}" y1="${sy}" x2="${tx}" y2="${sy + STRIP}" stroke="#000" stroke-width="0.35"/>`);
  parts.push(`<line x1="${tx + col1}" y1="${sy}" x2="${tx + col1}" y2="${sy + STRIP}" stroke="#000" stroke-width="0.25"/>`);
  parts.push(`<line x1="${tx + col1 + col2}" y1="${sy}" x2="${tx + col1 + col2}" y2="${sy + STRIP}" stroke="#000" stroke-width="0.25"/>`);
  const txt = (x: number, y: number, t: string, size = 2.8, weight = 400, fill = "#000") => `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(t)}</text>`;
  const m = p.meta;
  const fit = (t: string, maxMm: number, size: number) => (t.length * size * 0.55 > maxMm ? t.slice(0, Math.max(3, Math.floor(maxMm / (size * 0.55)) - 1)) + "…" : t);
  parts.push(txt(tx + 2, sy + 5.5, fit(m.name || "Projektname fehlt", col1 - 4, 4.2), 4.2, 700, m.name ? "#000" : "#8c1d18"));
  parts.push(txt(tx + 2, sy + 11, fit(`Objekt: ${m.object || "–"}`, col1 - 4, 3), 3));
  parts.push(txt(tx + 2, sy + 16, fit(`Blatt: ${o.sheetTitle ?? page.name}`, col1 - 4, 3), 3));
  parts.push(txt(tx + 2, sy + 21, fit(`Planstand ${m.revision || "–"} · Datum ${formatDate(m.date)}${m.author ? ` · ${m.author}` : ""}`, col1 - 4, 3), 3));
  parts.push(txt(tx + 2, sy + 26.5, `Gedruckt am ${formatDate(today)}`, 2.4, 400, "#444"));
  if (revRows.length) {
    const ry = ay + ah;
    parts.push(`<line x1="${ax}" y1="${ry}" x2="${ax + aw}" y2="${ry}" stroke="#000" stroke-width="0.35"/>`);
    parts.push(txt(tx + 2, ry + 3.6, "Stand", 2.4, 700) + txt(tx + 18, ry + 3.6, "Datum", 2.4, 700) + txt(tx + 40, ry + 3.6, "Änderung", 2.4, 700));
    revRows.forEach((r, i) => {
      const yy = ry + 5 + i * 4.5 + 3.3;
      parts.push(`<line x1="${tx}" y1="${ry + 5 + i * 4.5}" x2="${tx + tbw}" y2="${ry + 5 + i * 4.5}" stroke="#999" stroke-width="0.15"/>`);
      parts.push(txt(tx + 2, yy, r.rev || "–", 2.6, i === revRows.length - 1 ? 700 : 400) + txt(tx + 18, yy, formatDate(r.date), 2.6) + txt(tx + 40, yy, fit(r.note || "–", tbw - 42, 2.6), 2.6));
    });
  }
  const c2 = tx + col1 + 2;
  parts.push(txt(c2, sy + 5.5, "Maßstab", 2.4, 400, "#444"));
  parts.push(txt(c2, sy + 10.5, fit(scaleText, col2 - 4, 3.4), 3.4, 700));
  if (ratio && scaled) {
    // Maßstabsbalken: ca. 40 mm Papier, runde Länge
    const realMm = niceStep(Math.min(40, col2 - 10) * ratio);
    const barMm = realMm / ratio;
    const bx = c2, by = sy + 15;
    parts.push(`<rect x="${bx}" y="${by}" width="${barMm / 2}" height="1.6" fill="#000"/><rect x="${bx + barMm / 2}" y="${by}" width="${barMm / 2}" height="1.6" fill="#fff" stroke="#000" stroke-width="0.25"/>`);
    parts.push(`<rect x="${bx}" y="${by}" width="${barMm}" height="1.6" fill="none" stroke="#000" stroke-width="0.25"/>`);
    parts.push(txt(bx, by + 5, "0", 2.4) + txt(bx + barMm - 1, by + 5, formatReal(realMm), 2.4));
  }
  const c3 = tx + col1 + col2 + 2, w3 = tbw - col1 - col2 - 4;
  parts.push(txt(c3, sy + 5.5, "Planungsunterlage", 3, 700));
  const disclaimer = ["Nicht geprüft,", "nicht verbindlich.", "Maße und Höhen", "vor Ort prüfen."];
  disclaimer.forEach((d, i) => parts.push(txt(c3, sy + 10.5 + i * 4.2, fit(d, w3, 2.7), 2.7)));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
  return { svg, width: W, height: H, scaleText, clipped, warnings };
}

function legendGroup(entries: LegendEntry[], uw: number): SVGGElement {
  const g = svgEl("g", {});
  const lh = 18, pad = 8, w = 260;
  const h = pad * 2 + 16 + entries.length * lh;
  const x = uw - w - 10, y = 10;
  g.append(svgEl("rect", { x, y, width: w, height: h, fill: "#fff", "fill-opacity": 0.94, stroke: "#9aa3ad", "stroke-width": 1, rx: 4 }));
  const head = svgEl("text", { x: x + pad, y: y + pad + 11, "font-family": "Helvetica, Arial, sans-serif", "font-size": 13, "font-weight": 700, fill: "#000" });
  head.textContent = "Legende";
  g.append(head);
  entries.forEach((e, i) => {
    const cy = y + pad + 16 + i * lh + lh / 2;
    const sx = x + pad;
    if (e.kind === "duct") g.append(svgEl("rect", { x: sx, y: cy - 5, width: 32, height: 10, fill: e.color, "fill-opacity": 0.3, stroke: e.color, "stroke-width": 1.5 }));
    else if (e.kind === "pipe") g.append(svgEl("line", { x1: sx, y1: cy, x2: sx + 32, y2: cy, stroke: e.color, "stroke-width": 3, "stroke-dasharray": e.dashed ? "6 3" : "none" }));
    else if (e.kind === "device") g.append(svgEl("rect", { x: sx + 6, y: cy - 7, width: 20, height: 14, fill: "#fff", stroke: e.color, "stroke-width": 2 }));
    else g.append(svgEl("circle", { cx: sx + 16, cy, r: 5, fill: "#fff", stroke: e.color, "stroke-width": 2 }));
    const t = svgEl("text", { x: sx + 40, y: cy + 4, "font-family": "Helvetica, Arial, sans-serif", "font-size": 11, fill: "#000" });
    t.textContent = e.text;
    g.append(t);
  });
  return g;
}

function formatReal(mm: number): string {
  return mm >= 1000 ? `${(mm / 1000).toLocaleString("de-DE")} m` : `${mm.toLocaleString("de-DE")} mm`;
}
function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso || "–";
}

/** SVG → Canvas in der gewünschten Auflösung. */
export async function rasterize(sheet: PlanSheet, dpi: number): Promise<HTMLCanvasElement> {
  const pxW = Math.round((sheet.width / 25.4) * dpi), pxH = Math.round((sheet.height / 25.4) * dpi);
  const svg = sheet.svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${pxW}" height="${pxH}"`);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = pxW;
    c.height = pxH;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Zeichenfläche nicht verfügbar");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pxW, pxH);
    ctx.drawImage(img, 0, 0, pxW, pxH);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Firmenlogo (oder -name) als SVG, linksbündig in eine Box eingepasst. */
function brandSvgIn(b: Brand, box: { x: number; y: number; w: number; h: number }): string {
  if (b.logo) {
    let w = box.w, h = w * b.logoAspect;
    if (h > box.h) { h = box.h; w = h / b.logoAspect; }
    return `<image id="firmenlogo" x="${box.x}" y="${box.y + (box.h - h) / 2}" width="${w}" height="${h}" preserveAspectRatio="xMinYMid meet" href="${b.logo}"/>`;
  }
  if (!b.name) return "";
  const size = Math.min(box.h * 0.5, box.w / (b.name.length * 0.6));
  return `<text id="firmenlogo" x="${box.x}" y="${box.y + box.h / 2 + size * 0.35}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="700" fill="#000">${esc(b.name)}</text>`;
}

function safeBase(p: PlanProject, page: PlanPage): string {
  const ascii = (t: string) => t.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");
  const clean = (t: string) => ascii(t).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  const rev = p.meta.revision ? `_Stand-${clean(p.meta.revision)}` : "";
  return `${clean(p.meta.name) || "Planung"}_${clean(page.name) || "Blatt"}${rev}_${p.meta.date || "ohne-Datum"}`;
}

export interface PlanExportResult { blob: Blob; filename: string; bytes?: Uint8Array; warnings: string[] }

export interface SheetSpec { title: string; page: PlanPage; o: PlanExportOptions }

/**
 * Seiten des Plans: ohne Ebenen ein Blatt wie bisher. Ab zwei Ebenen zuerst die 3D-Gesamtansicht
 * (abschaltbar), danach je Ebene eine Seite mit ihren Bauteilen, Maßen und Hinweisen.
 */
export function planSheetSpecs(page: PlanPage, o: PlanExportOptions): SheetSpec[] {
  if (!hasLevels(page)) return [{ title: page.name, page, o }];
  const out: SheetSpec[] = [];
  if (o.view3d !== false) out.push({ title: `${page.name} · 3D-Gesamtansicht`, page, o: { ...o, sheetTitle: `${page.name} · 3D-Gesamtansicht` } });
  for (const l of levelsOf(page)) {
    const t = `${page.name} · ${levelLabel(l)}`;
    out.push({ title: t, page: levelView(page, l.id), o: { ...o, sheetTitle: t, marksFrom: { page, levelId: l.id } } });
  }
  return out;
}

/** Ein Blatt bauen; die 3D-Ansicht wird dafür auf diesem Gerät berechnet. */
export async function buildSheet(p: PlanProject, spec: SheetSpec, assets: Record<string, string>, today: string): Promise<PlanSheet> {
  if (spec.o.sheetTitle?.endsWith("3D-Gesamtansicht") && hasLevels(spec.page)) {
    const { renderLevels3d } = await import("./render3d");
    const [a, b] = PAPER[spec.o.format];
    const landscape = spec.o.orientation === "landscape";
    const W = (landscape ? a : b) - 30, H = (landscape ? b : a) - 50;
    const img = await renderLevels3d(spec.page, assets, Math.round(2400 * Math.min(1, W / H)), Math.round(2400 * Math.min(1, H / W)));
    return buildPlanSheet(p, spec.page, assets, { ...spec.o, image3d: img }, today);
  }
  return buildPlanSheet(p, spec.page, assets, spec.o, today);
}

export async function exportPlanPng(p: PlanProject, page: PlanPage, assets: Record<string, string>, o: PlanExportOptions, today: string): Promise<PlanExportResult> {
  // Bild: nur die aktuelle Ebene
  const lv = hasLevels(page) ? activeLevel(page) : null;
  const sheet = lv ? buildPlanSheet(p, levelView(page, lv.id), assets, { ...o, sheetTitle: `${page.name} · ${levelLabel(lv)}`, marksFrom: { page, levelId: lv.id } }, today) : buildPlanSheet(p, page, assets, o, today);
  const c = await rasterize(sheet, DPI[o.format]);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht erzeugt werden"))), "image/png"));
  return { blob, filename: `${safeBase(p, page)}.png`, warnings: sheet.warnings };
}

export async function exportPlanPdf(p: PlanProject, page: PlanPage, assets: Record<string, string>, o: PlanExportOptions, today: string): Promise<PlanExportResult> {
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
