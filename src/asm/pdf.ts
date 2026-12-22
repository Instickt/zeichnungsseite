/** PDF-Ausgaben: Baugruppen-Zeichnung (A3), Stückliste (A4 quer) und Montageanleitung (A4). */
import type { jsPDF as PDF } from "jspdf";
import { BOM_HEAD, bomCells, kg, type BomRow, type MassSum } from "./bom";
import { dirName, mountSteps, type MountStep } from "./explode";
import { type AsmDoc, type AsmPart } from "./model";
import { DATA, KIND_INFO } from "./normteile";
import { add, scale, type V3 } from "./vec";
import { layoutBalloons, type AsmViewer } from "./viewer";

const newPdf = async (orientation: "landscape" | "portrait", format: "a3" | "a4"): Promise<PDF> => { const { jsPDF } = await import("jspdf"); return new jsPDF({ orientation, unit: "mm", format, compress: true }); };
/** Die eingebaute Schrift kennt nur westeuropäische Zeichen */
const safe = (s: string) => s.replace(/\u2212/g, "-").replace(/[^\u0000-\u00ff–—…„“”‚‘’•€™]/g, "?");
const fit = (pdf: PDF, s: string, w: number): string => { let t = safe(s); if (pdf.getTextWidth(t) <= w) return t; while (t.length > 1 && pdf.getTextWidth(`${t}…`) > w) t = t.slice(0, -1); return `${t}…`; };
const today = () => new Date().toLocaleDateString("de-DE");
const ISO: V3 = [-1, -1.2, 0.9];

/** Ansicht als Bild mit Positionsnummern links und rechts */
function picture(pdf: PDF, viewer: AsmViewer, b: { x: number; y: number; w: number; h: number }, view: { dir: V3; up: V3 }, balloons: { part: string; text: string }[], px = 5): void {
  const side = balloons.length ? 10 : 0, iw = b.w - 2 * side;
  const snap = viewer.snapshot(view.dir, view.up, Math.round(iw * px), Math.round(b.h * px));
  pdf.addImage(snap.url, "PNG", b.x + side, b.y, iw, b.h, undefined, "FAST");
  const pts = balloons.flatMap((k) => { const c = viewer.centerOf(k.part); if (!c) return []; const s = snap.project(c); return [{ x: b.x + side + s.x / px, y: b.y + s.y / px, text: k.text }]; });
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.setTextColor(30);
  for (const { p, bx, by } of layoutBalloons(pts, { x0: b.x + 4, x1: b.x + b.w - 4, y0: b.y + 5, y1: b.y + b.h - 5 }, 8.5)) {
    pdf.setDrawColor(30); pdf.setLineWidth(0.25); pdf.line(bx, by, p.x, p.y);
    pdf.setFillColor(30, 30, 30); pdf.circle(p.x, p.y, 0.6, "F");
    pdf.setFillColor(255, 255, 255); pdf.circle(bx, by, 3.4, "FD");
    pdf.text(p.text, bx, by + 1.1, { align: "center" });
  }
}
/** jede Position einmal, am ersten sichtbaren Teil */
function onePerPos(parts: AsmPart[], posOf: Map<string, string>): { part: string; text: string }[] {
  const seen = new Set<string>();
  return parts.flatMap((p) => { const t = posOf.get(p.id); if (!t || seen.has(t)) return []; seen.add(t); return [{ part: p.id, text: t }]; });
}

/** Zeichnung A3 quer: vier Ansichten (Bilder in Parallelprojektion, ohne Maße, nicht maßstäblich), Stückliste, Schriftfeld */
export async function assemblyPdf(doc: AsmDoc, viewer: AsmViewer, visible: AsmPart[], rows: BomRow[], posOf: Map<string, string>, sum: MassSum): Promise<Blob> {
  const pdf = await newPdf("landscape", "a3");
  const W = 420, H = 297, m = 10;
  pdf.setDrawColor(40); pdf.setLineWidth(0.5); pdf.rect(m, m, W - 2 * m, H - 2 * m);
  const vx = m + 4, vy = m + 4, vw = 272, vh = H - 2 * m - 8, cw = vw / 2, ch = vh / 2;
  const views: { label: string; dir: V3; up: V3; balloons: boolean }[] = [
    { label: "Isometrie", dir: ISO, up: [0, 0, 1], balloons: true },
    { label: "Vorderansicht", dir: [0, -1, 0], up: [0, 0, 1], balloons: false },
    { label: "Draufsicht", dir: [0, 0, 1], up: [0, 1, 0], balloons: false },
    { label: "Rechtsansicht", dir: [1, 0, 0], up: [0, 0, 1], balloons: false },
  ];
  views.forEach((v, i) => {
    const x = vx + (i % 2) * cw, y = vy + Math.floor(i / 2) * ch;
    picture(pdf, viewer, { x: x + 3, y: y + 8, w: cw - 6, h: ch - 12 }, v, v.balloons ? onePerPos(visible, posOf) : []);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(30); pdf.text(v.label, x + 3, y + 5);
    pdf.setDrawColor(200); pdf.setLineWidth(0.2); pdf.rect(x + 1, y + 1, cw - 2, ch - 2);
  });
  // Stückliste rechts: je Position zwei Zeilen, damit alle Angaben Platz haben
  const tx = vx + vw + 4, tw = W - m - 4 - tx; let ty = m + 4;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(30); pdf.text("Stückliste", tx, ty + 4); ty += 8;
  const cols = [8, 12, 42, 30, tw - 92], rowH = 8.4;
  const draw = (cells: [string, string][], head: boolean) => {
    let cx = tx;
    cells.forEach(([a, b], k) => {
      pdf.setDrawColor(150); pdf.setLineWidth(0.2); pdf.rect(cx, ty, cols[k], rowH);
      pdf.setFont("helvetica", head ? "bold" : "normal"); pdf.setFontSize(7.5); pdf.setTextColor(30); pdf.text(fit(pdf, a, cols[k] - 2), cx + 1, ty + 3.6);
      if (b) { pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.5); pdf.setTextColor(95); pdf.text(fit(pdf, b, cols[k] - 2), cx + 1, ty + 7); }
      cx += cols[k];
    });
    ty += rowH;
  };
  draw([["Pos", ""], ["Menge", ""], ["Benennung", "Teilnummer"], ["Norm / Datei", "Ausführung"], ["Werkstoff", "Gewicht je Stück"]], true);
  const max = Math.floor((H - m - 52 - ty) / rowH);
  for (const r of rows.slice(0, max)) draw([[String(r.pos), ""], [String(r.qty), ""], [r.name, r.no], [r.norm, r.exec], [r.material || "–", r.mass === null ? "" : `${kg(r.mass)} ${r.massSrc}`]], false);
  pdf.setTextColor(30);
  if (rows.length > max) { pdf.setFont("helvetica", "italic"); pdf.setFontSize(7); pdf.text(`… ${rows.length - max} weitere Positionen – vollständig in der Stückliste (PDF, Excel, CSV)`, tx, ty + 4); }
  // Schriftfeld
  const sy = H - m - 44;
  pdf.setDrawColor(40); pdf.setLineWidth(0.4); pdf.rect(tx, sy, tw, 40);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.text(fit(pdf, doc.title || "Baugruppe", tw - 6), tx + 3, sy + 8);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
  pdf.text(`Baugruppe · ${visible.length} Teile · ${rows.length} Positionen`, tx + 3, sy + 14);
  pdf.text(`Gesamtgewicht ${kg(sum.mass)} (${sum.src}${sum.missing ? `, ${sum.missing} Teile ohne Gewicht` : ""})`, tx + 3, sy + 19);
  pdf.text(`Stand ${today()}`, tx + 3, sy + 24);
  pdf.text("Ansichten ohne Maße, nicht maßstäblich", tx + 3, sy + 29);
  pdf.setTextColor(110); pdf.text("Erstellt mit bkbCAD X", tx + 3, sy + 36);
  return pdf.output("blob");
}

/** einfache Tabelle mit Seitenumbruch; gibt die Höhe danach zurück */
function table(pdf: PDF, o: { x: number; y: number; cols: number[]; head: string[]; rows: { cells: string[]; bold?: boolean; indent?: number }[]; right?: number[]; bottom: number; top: number; size?: number; onPage?: () => void }): number {
  const hgt = 6, size = o.size ?? 8; let y = o.y;
  const row = (cells: string[], bold: boolean, fill: boolean, indent = 0) => {
    let x = o.x;
    if (fill) { pdf.setFillColor(238, 240, 243); pdf.rect(o.x, y, o.cols.reduce((a, b) => a + b, 0), hgt, "F"); }
    pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size); pdf.setTextColor(30); pdf.setDrawColor(185); pdf.setLineWidth(0.15);
    cells.forEach((c, k) => { pdf.rect(x, y, o.cols[k], hgt); const r = o.right?.includes(k), ind = k === 2 ? indent * 3 : 0; pdf.text(fit(pdf, c, o.cols[k] - 2 - ind), r ? x + o.cols[k] - 1 : x + 1 + ind, y + 4.1, r ? { align: "right" } : undefined); x += o.cols[k]; });
    y += hgt;
  };
  row(o.head, true, true);
  for (const r of o.rows) {
    if (y + hgt > o.bottom) { pdf.addPage(); o.onPage?.(); y = o.top; row(o.head, true, true); }
    row(r.cells, !!r.bold, !!r.bold, r.indent);
  }
  return y;
}
function footers(pdf: PDF, title: string): void {
  const n = pdf.getNumberOfPages(), W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(120); pdf.text(`${fit(pdf, title, W / 2)} · Stand ${today()} · Erstellt mit bkbCAD X`, 12, H - 7); pdf.text(`Seite ${i} von ${n}`, W - 12, H - 7, { align: "right" }); }
}

/** Stückliste A4 quer: Gesamtliste und (bei Unterbaugruppen) die gegliederte Liste */
export async function bomPdf(title: string, total: BomRow[], tree: BomRow[] | null, sum: MassSum): Promise<Blob> {
  const pdf = await newPdf("landscape", "a4");
  const de = (x: number) => x.toLocaleString("de-DE", { maximumFractionDigits: 4 });
  const page = (sub: string, rows: BomRow[]) => {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(14); pdf.setTextColor(30); pdf.text(fit(pdf, `Stückliste: ${title}`, 200), 12, 16);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.text(sub, 12, 22);
    const y = table(pdf, { x: 12, y: 26, cols: [13, 13, 60, 28, 40, 44, 28, 16, 16, 15], head: ["Pos", "Menge", "Benennung", "Teilnummer", "Werkstoff", "Norm / Datei", "Ausführung", "kg/Stück", "kg ges.", "Herkunft"], right: [1, 7, 8], size: 7.5, top: 14, bottom: 192,
      rows: rows.map((r) => ({ cells: bomCells(r).map((c, k) => (c === null ? "–" : k === 9 ? String(c).replace("berechnet", "berechn.").replace("eingegeben", "eingeg.").replace("geschätzt", "geschätzt") : typeof c === "number" ? de(c) : c)), bold: !!r.group, indent: r.level })) });
    let ty = y + 6; if (ty > 188) { pdf.addPage(); ty = 18; }
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.text(`Gesamtgewicht ${kg(sum.mass)} (${sum.src}${sum.missing ? `, ${sum.missing} Teile ohne Gewicht` : ""})`, 12, ty);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(110); pdf.text("Berechnet = Volumen × Dichte. Geschätzt = Werkstoff fehlt (Stahl angenommen) oder Normteil ohne Gewinde. Eingegeben = von Hand eingetragen.", 12, ty + 5);
  };
  page("Gesamtliste: jedes Bauteil einmal mit der Menge der ganzen Baugruppe", total);
  if (tree) { pdf.addPage(); page("Nach Unterbaugruppen gegliedert: Mengen je Unterbaugruppe", tree); }
  footers(pdf, title);
  return pdf.output("blob");
}

/** Schlüssel für die Schrauben und Muttern eines Schritts */
function tools(parts: AsmPart[]): string[] {
  const out = new Set<string>();
  for (const p of parts) {
    if (!p.std) continue;
    const D = DATA[p.std.size], k = p.std.kind;
    if (k === "ISO4762") out.add(`Innensechskant SW ${D.sw}`);
    else if (k === "ISO7380" && D.btn) out.add(`Innensechskant SW ${D.btn[2]}`);
    else if (k === "ISO10642") out.add(`Innensechskant SW ${D.csk[2]}`);
    else if (k === "ISO4017" || k === "ISO4014") out.add(`Schraubenschlüssel SW ${D.s4017}`);
    else if (k === "DIN985") out.add(`Schraubenschlüssel SW ${D.lock[0]}`);
    else if (KIND_INFO[k].type === "nut") out.add(`Schraubenschlüssel SW ${D.sNut}`);
  }
  return [...out].map((s) => s.replace(".", ","));
}
/** Montageanleitung A4: Übersicht mit Positionsnummern und Stückliste, dann je Schritt ein Bild (zwei je Seite) */
export async function mountPdf(doc: AsmDoc, viewer: AsmViewer, visible: AsmPart[], rows: BomRow[], posOf: Map<string, string>, sum: MassSum, offsets: (t: number) => { off: Map<string, V3>; paths: V3[][] }): Promise<Blob> {
  const pdf = await newPdf("portrait", "a4");
  const part = (id: string) => doc.parts.find((p) => p.id === id)!, vis = new Set(visible.map((p) => p.id));
  const view = { dir: ISO, up: [0, 0, 1] as V3 };
  // Übersicht
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(18); pdf.setTextColor(30); pdf.text(fit(pdf, `Montageanleitung: ${doc.title}`, 186), 12, 20);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(90);
  const steps: MountStep[] = mountSteps(doc);
  pdf.text(`${visible.length} Teile · ${rows.length} Positionen · ${steps.length} Schritte · Gesamtgewicht ${kg(sum.mass)} (${sum.src})`, 12, 26);
  const full = offsets(1);
  viewer.setOffsets(full.off); viewer.setPaths(full.paths);
  picture(pdf, viewer, { x: 12, y: 30, w: 186, h: 128 }, view, onePerPos(visible, posOf));
  table(pdf, { x: 12, y: 164, cols: [10, 13, 58, 28, 45, 32], head: ["Pos", "Menge", "Benennung", "Teilnummer", BOM_HEAD[5], BOM_HEAD[6]], right: [1], top: 16, bottom: 282, rows: rows.map((r) => ({ cells: [String(r.pos), String(r.qty), r.name, r.no, r.norm, r.exec] })) });
  // Schritte
  steps.forEach((s, i) => {
    if (i % 2 === 0) pdf.addPage();
    const y = 14 + (i % 2) * 137, now = s.parts.filter((id) => vis.has(id)), before = new Set(s.before);
    for (const p of doc.parts) viewer.setLook(p.id, now.includes(p.id) ? p.color : "#d9dde1", !(vis.has(p.id) && (now.includes(p.id) || before.has(p.id))));
    viewer.setOffsets(s.offsets);
    viewer.setPaths([...s.offsets].filter(([id]) => now.includes(id)).flatMap(([id, o]) => { const c = viewer.homeCenter(id); return c ? [[c, add(c, o)]] : []; }));
    pdf.setFillColor(245, 124, 0); pdf.circle(17, y + 4, 5, "F");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(255); pdf.text(String(s.no), 17, y + 5.4, { align: "center" });
    pdf.setTextColor(30); pdf.setFontSize(13); pdf.text(fit(pdf, s.name, 170), 25, y + 5.6);
    picture(pdf, viewer, { x: 12, y: y + 12, w: 118, h: 108 }, view, onePerPos(now.map(part), posOf));
    pdf.setDrawColor(205); pdf.setLineWidth(0.2); pdf.rect(12, y + 12, 118, 108);
    // was gebraucht wird
    const need = new Map<string, number>(); for (const id of now) { const k = posOf.get(id)!; need.set(k, (need.get(k) ?? 0) + 1); }
    let ty = table(pdf, { x: 134, y: y + 12, cols: [9, 10, 45], head: ["Pos", "Mge", "Benennung"], right: [1], size: 7.5, top: 16, bottom: y + 78, rows: [...need].slice(0, 9).map(([k, n]) => { const r = rows.find((x) => String(x.pos) === k)!; return { cells: [k, String(n), r.std ? `${r.name.split(" ")[0]} ${r.norm.split(" – ")[1] ?? ""}` : r.name] }; }) }) + 6;
    if (need.size > 9) { pdf.setFontSize(7.5); pdf.text(`… ${need.size - 9} weitere Positionen`, 134, ty - 2); ty += 3; }
    const lines = [s.step ? `Einsetzen ${dirName(scale(s.step.dir, -1))} (gestrichelte Linie = Weg).`.replace("schräg", "entlang der Linie") : "Teile bereitlegen und ausrichten.", ...tools(now.map(part)).map((t) => `Werkzeug: ${t}`)];
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(50);
    for (const l of lines) for (const t of pdf.splitTextToSize(safe(l), 64) as string[]) { pdf.text(t, 134, ty); ty += 4.4; }
    if (now.some((id) => { const k = part(id).std?.kind; return k && KIND_INFO[k].type !== "washer"; })) { ty += 2; pdf.text("Anzugsmoment (eintragen): ________ Nm", 134, ty); ty += 4.4; }
    pdf.setTextColor(120); pdf.setFontSize(8); pdf.text("Hinweis:", 134, Math.max(ty + 4, y + 104)); pdf.setDrawColor(170); for (const d of [110, 117]) pdf.line(134, y + d + 2, 198, y + d + 2);
  });
  footers(pdf, doc.title);
  return pdf.output("blob");
}
