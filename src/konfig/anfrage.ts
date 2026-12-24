/** Anfrage an den Lieferanten: als E-Mail mit fertigem Text und als PDF mit Bild. Verschickt wird sie vom Kunden selbst. */
import { jsPDF, loadPdf } from "../pdf";
import { drawBrandInBox } from "../brandPdf";
import { ASK, euro, missing, sumLabel, totalOf, VAT } from "../partner/prices";
import type { View } from "./ansicht";
import type { Line } from "./kern";

export interface Who { name: string; no: string; mail: string; phone: string; text: string }
export interface Ask { title: string; facts: [string, string][]; lines: Line[]; who: Who; at: Date }
/** „3 × Rolle 50 m“; ohne Artikel die reine Menge */
export const amount = (l: Line): string => (l.article && l.packs ? (/^(stück|paar|meter)$/i.test(l.article.pack) ? `${l.packs} ${l.article.pack}` : `${l.packs} × ${l.article.pack}`) : l.need);
export const nameOf = (l: Line): string => l.article?.name ?? l.text;
export const sum = (lines: Line[]) => totalOf(lines.map((l) => ({ article: l.article, packs: l.article ? l.packs : null })));
export function mailOf(a: Ask): { subject: string; text: string } {
  const w = a.who, list = a.lines.map((l) => `- ${amount(l)}: ${nameOf(l)}${l.article ? `, Artikel ${l.article.no}` : ""}`), who = [w.name, w.no && `Kundennummer ${w.no}`, w.phone, w.mail].filter(Boolean);
  return { subject: `Anfrage ${a.title}${w.name ? `, ${w.name}` : ""}`, text: [`Guten Tag,`, ``, `ich möchte Folgendes anfragen:`, ...list, ``, ...a.facts.map(([k, t]) => `${k}: ${t}`), ...(w.text ? [``, w.text] : []), ``, `Bitte prüfen Sie die Angaben und schicken Sie mir ein Angebot.`, ``, ...who].join("\n") };
}
export async function askPdf(v: View, a: Ask, logo: string, picture: string): Promise<File> {
  await loadPdf();
  const d = new jsPDF({ unit: "mm", format: "a4" }), pics = v.konf.preise, T = (t: string, x: number, y: number, size = 10, bold = false, align: "left" | "right" = "left") => { d.setFont("helvetica", bold ? "bold" : "normal"); d.setFontSize(size); d.text(t.replace(/\u00a0/g, " "), x, y, { align }); };
  const img = new Image(); img.src = logo; await img.decode().catch(() => undefined);
  drawBrandInBox(d, { x: 130, y: 14, w: 60, h: 18 }, { name: v.name, logo: /^data:image\/(png|jpeg)/.test(logo) ? logo : "", logoFormat: /jpeg/.test(logo.slice(0, 20)) ? "JPEG" : "PNG", logoAspect: img.naturalHeight / (img.naturalWidth || 1) || 0.4 });
  const w = a.who; let y = 20; for (const [t, b] of [[w.name || "Kunde", true], [w.no && `Kundennummer ${w.no}`, false], [w.phone, false], [w.mail, false]] as const) if (t) { T(t, 20, y, b ? 12 : 10, b); y += 5.5; }
  T("An", 20, 48, 9); T(v.name, 20, 54, 11, true); T([v.email, v.phone].filter(Boolean).join(" · "), 20, 59.5);
  T(`Anfrage ${a.title}`, 20, 76, 17, true); T(`Datum: ${a.at.toLocaleDateString("de-DE")}`, 190, 76, 10, false, "right"); y = 84;
  if (picture) { const p = d.getImageProperties(picture), k = Math.min(170 / p.width, 88 / p.height), b = p.width * k, h = p.height * k; d.addImage(picture, "JPEG", 20 + (170 - b) / 2, y, b, h); y += h + 9; }
  a.facts.forEach(([k, t], i) => { const x = i % 2 ? 108 : 20; T(`${k}:`, x, y, 10, true); d.setFont("helvetica", "normal"); T(t, x + d.setFont("helvetica", "bold").getTextWidth(`${k}: `) + 1, y); if (i % 2 || i === a.facts.length - 1) y += 6; }); y += 6;
  d.setFillColor(238, 242, 246); d.rect(20, y - 5.5, 170, 8, "F"); T("Menge", 22, y, 9, true); T("Artikelnummer", 62, y, 9, true); T("Bezeichnung", 98, y, 9, true); if (pics) T("Netto", 188, y, 9, true, "right");
  for (const l of a.lines) {
    y += 9; if (y > 268) { d.addPage(); y = 24; } const q = d.setFont("helvetica", "bold").setFontSize(10).splitTextToSize(amount(l), 38) as string[], no = d.setFontSize(9.5).splitTextToSize(l.article?.no ?? "bitte anbieten", 34) as string[], n = d.setFont("helvetica", "normal").setFontSize(10).splitTextToSize(nameOf(l), pics ? 66 : 90) as string[];
    q.forEach((t, i) => T(t, 22, y + i * 4.6, 10, true)); no.forEach((t, i) => T(t, 62, y + i * 4.6, 9.5)); n.forEach((t, i) => T(t, 98, y + i * 4.6)); if (pics) T(l.article?.cent && l.packs ? euro(l.article.cent * l.packs) : ASK, 188, y, 10, true, "right");
    y += (Math.max(q.length, no.length, n.length) - 1) * 4.6; d.setDrawColor(213, 219, 225); d.line(20, y + 3, 190, y + 3);
  }
  const t = sum(a.lines); y += 11; if (y > 250) { d.addPage(); y = 24; }
  if (pics && t.net) { const gap = missing(t); for (const [k, c, b] of [[sumLabel(t), t.net, true], [`${VAT} % MwSt.`, t.vat, false], [gap ? "Zwischensumme mit MwSt." : "Summe mit MwSt.", t.gross, false]] as const) { T(k, 150, y, 10, b, "right"); T(euro(c), 188, y, 10, b, "right"); y += 5.5; } T(`${gap ? `${gap[0].toUpperCase()}${gap.slice(1)}. ` : ""}Ohne Lieferkosten.`, 188, y, 8.5, false, "right"); y += 9; }
  if (w.text) { for (const l of d.setFont("helvetica", "normal").setFontSize(10).splitTextToSize(w.text, 170) as string[]) { if (y > 280) { d.addPage(); y = 24; } T(l, 20, y); y += 5; } y += 4; }
  T("Unverbindliche Anfrage. Es gilt, was der Lieferant bestätigt.", 20, Math.min(y, 286), 9);
  d.setProperties({ title: `Anfrage ${a.title}`, creator: v.name }); return new File([d.output("arraybuffer")], `Anfrage-${a.title.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`, { type: "application/pdf" });
}
