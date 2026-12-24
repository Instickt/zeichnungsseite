/** Protokoll als PDF (A4 hoch) mit Firmenlogo, Fotos und Unterschriften. Entsteht auf dem Gerät, nichts wird hochgeladen. */
import { jsPDF, loadPdf } from "../pdf";
import { loadBrand } from "../branding";
import { drawBrandInBox } from "../brandPdf";
import { loadCompany } from "../plan/sales";
import { dateDe } from "./dom";
import { failures, type KlimaProtocol, type Sign } from "./protocol";
import { OPEN, parts } from "./rows";

const L = 20, R = 190, BOTTOM = 280;
/** Helvetica im PDF kennt nur westeuropäische Zeichen */
const safe = (s: string): string => s.replace(/[−‐‑]/g, "-").replace(/₂/g, "2").replace(/[≤]/g, "<=").replace(/[≥]/g, ">=").replace(/[^\n\u0020-\u00ff\u20ac\u2013\u2014\u2018-\u201e\u2026\u2022]/g, "?");
const sizeOf = (url: string): Promise<{ w: number; h: number } | null> => new Promise((ok) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth || 1, h: i.naturalHeight || 1 }); i.onerror = () => ok(null); i.src = url; });

export async function protocolPdf(p: KlimaProtocol, images: Record<string, string>): Promise<{ blob: Blob; filename: string }> {
  await loadPdf();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true }), c = loadCompany(), brand = loadBrand();
  doc.setProperties({ title: safe(`Montageprotokoll ${p.title}`), creator: safe(c.name), author: safe(c.name) });
  let y = 0;
  const font = (s: number, bold = false, col: [number, number, number] = [20, 24, 30]) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(s); doc.setTextColor(...col); };
  const top = (first: boolean) => {
    drawBrandInBox(doc, { x: R - 50, y: 10, w: 50, h: 16 }, brand);
    if (first) {
      font(16, true); doc.text("Montage- und Inbetriebnahmeprotokoll", L, 18);
      font(8.5, false, [90, 96, 104]);
      const from = [c.name, c.street, `${c.zip} ${c.city}`.trim(), c.phone && `Tel. ${c.phone}`].filter(Boolean).join(" · ");
      if (from) doc.text(doc.splitTextToSize(safe(from), 112) as string[], L, 24);
      y = 38;
    } else { font(9, true, [90, 96, 104]); doc.text(safe(`Montageprotokoll ${p.title}`.trim()), L, 16); y = 32; }
  };
  const need = (mm: number) => { if (y + mm > BOTTOM) { doc.addPage(); top(false); } };
  top(true);
  const bad = failures(p);
  if (bad.length) {
    font(9.5, true, [150, 28, 20]);
    const lines = doc.splitTextToSize(safe(`Nicht in Ordnung: ${bad.join("; ")}`), R - L - 6) as string[], hh = lines.length * 4.4 + 4;
    doc.setFillColor(253, 232, 229); doc.rect(L, y - 5, R - L, hh, "F"); doc.text(lines, L + 3, y); y += hh + 3;
  }
  const W = 68;
  for (const part of parts(p)) {
    need(16); font(10.5, true, [16, 86, 150]); doc.text(safe(part.title), L, y); doc.setDrawColor(16, 86, 150); doc.setLineWidth(0.3); doc.line(L, y + 1.4, R, y + 1.4); y += 6;
    for (const [k, v] of part.rows) {
      const wide = !k; font(9);
      const a = doc.splitTextToSize(safe(k), W - 3) as string[], b = doc.splitTextToSize(safe(v), wide ? R - L : R - L - W) as string[], hh = Math.max(a.length, b.length) * 4 + 0.9;
      need(hh); font(9, false, [80, 86, 94]); if (!wide) doc.text(a, L, y);
      const no = v === "NEIN"; font(9, no, no ? [170, 30, 20] : v.replace(/^Typ /, "").startsWith(OPEN) ? [165, 92, 0] : [20, 24, 30]); doc.text(b, wide ? L : L + W, y); y += hh;
    }
    y += 2.6;
  }
  const pics = p.photos.filter((f) => images[f.assetId]);
  if (pics.length) {
    const w = 82, hMax = 62; let col = 0, rowH = 0;
    need(hMax + 20); font(10.5, true, [16, 86, 150]); doc.text("Fotos", L, y); doc.line(L, y + 1.4, R, y + 1.4); y += 5;
    for (const f of pics) {
      const s = await sizeOf(images[f.assetId]); if (!s) continue;
      if (col === 0) { need(hMax + 9); rowH = 0; }
      const k = Math.min(w / s.w, hMax / s.h), iw = s.w * k, ih = s.h * k, x = L + col * (w + 6);
      doc.addImage(images[f.assetId], /^data:image\/png/.test(images[f.assetId]) ? "PNG" : "JPEG", x, y, iw, ih);
      font(8, false, [80, 86, 94]); const cap = f.text ? (doc.splitTextToSize(safe(f.text), w) as string[]).slice(0, 2) : []; if (cap.length) doc.text(cap, x, y + ih + 3.6);
      rowH = Math.max(rowH, ih + 4 + cap.length * 3.6); col = 1 - col; if (col === 0) y += rowH + 2;
    }
    if (col === 1) y += rowH + 2;
    y += 2;
  }
  need(52); font(10.5, true, [16, 86, 150]); doc.text("Unterschriften", L, y); doc.line(L, y + 1.4, R, y + 1.4); y += 6;
  font(9, false, [80, 86, 94]);
  doc.text(safe(`Sachkundebescheinigung: ${p.tech.cert.trim() || OPEN}     Unternehmenszertifikat: ${p.tech.firmCert.trim() || OPEN}`), L, y); y += 3;
  const one = async (s: Sign | null, who: string, x: number) => {
    const url = s && images[s.assetId], d = url ? await sizeOf(url) : null;
    if (url && d) { const k = Math.min(70 / d.w, 20 / d.h); doc.addImage(url, "PNG", x, y + 22 - d.h * k, d.w * k, d.h * k); }
    doc.setDrawColor(120, 126, 134); doc.setLineWidth(0.2); doc.line(x, y + 23, x + 80, y + 23);
    font(8.5, false, [60, 66, 74]); doc.text(safe(`${who}: ${s ? `${s.name}, ${dateDe(s.date)}` : `${who === "Monteur" && p.tech.name ? `${p.tech.name}, ` : ""}nicht unterschrieben`}`), x, y + 27);
  };
  await one(p.signTech, "Monteur", L); await one(p.signCustomer, "Kunde", L + 90); y += 33;
  font(7.5, false, [110, 116, 124]); doc.text("Alle Werte hat der ausführende Betrieb eingetragen. „offen“ heißt: nicht eingetragen.", L, y);
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); font(8, false, [110, 116, 124]); doc.text(`Seite ${i} von ${pages}`, R, 290, { align: "right" }); }
  const name = `${[p.title, p.customer.name].filter(Boolean).join("-") || "Klimaanlage"}`.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return { blob: doc.output("blob"), filename: `Montageprotokoll_${name}_${p.date || "ohne-Datum"}.pdf` };
}
