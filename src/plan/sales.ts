/**
 * Angebot und Rechnung aus der Leitungsplanung.
 *
 * - Firmendaten und Logo des Nutzers bleiben auf dem Gerät (localStorage), nichts wird hochgeladen.
 * - Positionen kommen auf Wunsch aus der Stückliste; Preise werden NIE erfunden: fehlt ein Preis,
 *   bleibt er „offen“ und der Export ist gesperrt.
 * - Pflichtangaben nach § 14 Abs. 4 UStG werden geprüft (Rechnung). Das ist eine Hilfe, keine Rechtsberatung.
 */
import { jsPDF } from "jspdf";
import { drawWatermarkOnPdf, verifyPdfWatermark } from "../exporter";
import { WatermarkError, placeWatermark, type Watermark } from "../watermark";
import { computeBom } from "./bom";
import type { PlanProject } from "./model";

export type DocType = "angebot" | "rechnung";
export type VatRate = 19 | 7 | 0;
export type PosKind = "material" | "arbeit" | "sonstiges";

export interface Company {
  name: string;
  /** Inhaber bzw. Geschäftsführer */
  owner: string;
  legalForm: string;
  street: string; zip: string; city: string; country: string;
  phone: string; email: string; web: string;
  taxNo: string; vatId: string;
  bankName: string; iban: string; bic: string;
  /** Registergericht und Registernummer (z. B. „Amtsgericht Köln HRB 12345“) */
  register: string;
  /** Kleinunternehmer nach § 19 UStG: keine Umsatzsteuer */
  smallBusiness: boolean;
  logo: string; // data:-URL oder leer
  logoFormat: "PNG" | "JPEG" | "";
  logoAspect: number; // Höhe / Breite
  accent: string; // #rrggbb
  logoPos: "left" | "right";
  style: "linie" | "balken";
  defaultVat: VatRate;
  paymentTerms: string;
}

export interface Customer { name: string; contact: string; street: string; zip: string; city: string; country: string; customerNo: string; vatId: string; private: boolean }

export interface DocPos {
  id: string;
  /** text = reine Textzeile ohne Preis (z. B. Zwischenüberschrift) */
  line: "item" | "text";
  qty: number | null;
  unit: string;
  title: string;
  detail: string;
  /** Einzelpreis netto in Euro; null = offen */
  price: number | null;
  vat: VatRate;
  kind: PosKind;
}

export interface SalesDoc {
  id: string;
  type: DocType;
  number: string;
  date: string; // JJJJ-MM-TT
  /** Leistungsdatum oder -zeitraum (Rechnung), als Text */
  serviceDate: string;
  validUntil: string; // Angebot
  customer: Customer;
  subject: string;
  intro: string;
  outro: string;
  paymentTerms: string;
  /** § 13b UStG: Steuerschuldnerschaft des Leistungsempfängers (Bauleistung an Bauleistenden) */
  reverseCharge: boolean;
  /** Leistung im Zusammenhang mit einem Grundstück (Hinweis Aufbewahrungspflicht bei Privatkunden) */
  property: boolean;
  /** Arbeitskosten getrennt ausweisen (für Privatkunden, § 35a EStG) */
  showLabor: boolean;
  positions: DocPos[];
  /** Angebot, aus dem die Rechnung entstand */
  fromOffer?: string;
  project: string;
}

export const DOC_LABEL: Record<DocType, string> = { angebot: "Angebot", rechnung: "Rechnung" };
export const KIND_LABEL: Record<PosKind, string> = { material: "Material", arbeit: "Arbeit", sonstiges: "Sonstiges" };

const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function emptyCompany(): Company {
  return {
    name: "", owner: "", legalForm: "", street: "", zip: "", city: "", country: "Deutschland", phone: "", email: "", web: "",
    taxNo: "", vatId: "", bankName: "", iban: "", bic: "", register: "", smallBusiness: false,
    logo: "", logoFormat: "", logoAspect: 0.4, accent: "#0b5cad", logoPos: "right", style: "linie", defaultVat: 19, paymentTerms: "",
  };
}
export function emptyCustomer(): Customer { return { name: "", contact: "", street: "", zip: "", city: "", country: "", customerNo: "", vatId: "", private: false }; }

export function newPos(vat: VatRate, line: DocPos["line"] = "item"): DocPos {
  return { id: uid("pos"), line, qty: line === "item" ? null : null, unit: line === "item" ? "Stk" : "", title: "", detail: "", price: null, vat, kind: "material" };
}

export function newDoc(type: DocType, company: Company, docs: SalesDoc[], today: string, project = ""): SalesDoc {
  return {
    id: uid("doc"), type, number: nextNumber(type, docs, today), date: today, serviceDate: "", validUntil: "",
    customer: emptyCustomer(), subject: "", intro: "", outro: "", paymentTerms: type === "rechnung" ? company.paymentTerms : "",
    reverseCharge: false, property: false, showLabor: false, positions: [], project,
  };
}

/** Nächste freie Nummer: AN-JJJJ-001 / RE-JJJJ-001 (fortlaufend je Jahr; frei änderbar). */
export function nextNumber(type: DocType, docs: SalesDoc[], today: string): string {
  const year = today.slice(0, 4);
  const prefix = `${type === "angebot" ? "AN" : "RE"}-${year}-`;
  const max = docs.filter((d) => d.type === type && d.number.startsWith(prefix)).map((d) => Number(d.number.slice(prefix.length))).filter((n) => Number.isInteger(n)).reduce((a, b) => Math.max(a, b), 0);
  return prefix + String(max + 1).padStart(3, "0");
}

/** Aus einem Angebot eine Rechnung machen (neue Nummer, Positionen übernommen). */
export function offerToInvoice(offer: SalesDoc, company: Company, docs: SalesDoc[], today: string): SalesDoc {
  const d = newDoc("rechnung", company, docs, today, offer.project);
  return { ...structuredClone(offer), id: d.id, type: "rechnung", number: d.number, date: today, validUntil: "", paymentTerms: company.paymentTerms || offer.paymentTerms, fromOffer: offer.number,
    intro: offer.intro, positions: offer.positions.map((p) => ({ ...p, id: uid("pos") })) };
}

/** Positionen aus der Stückliste (ohne ausgeschlossene). Mengen wie in der Stückliste, Preise offen. */
export function positionsFromBom(p: PlanProject, vat: VatRate): DocPos[] {
  return computeBom(p).filter((r) => !r.excluded).map((r) => ({
    id: uid("pos"), line: "item" as const, qty: r.qty, unit: r.unit, title: r.text, detail: [r.spec, r.note].filter(Boolean).join(" · "),
    price: null, vat, kind: "material" as const,
  }));
}

export const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

export interface Totals {
  net: number;
  /** je Steuersatz: Netto und Steuer */
  byRate: { rate: VatRate; net: number; vat: number }[];
  vat: number;
  gross: number;
  /** Arbeitskosten (netto / brutto), für den Hinweis nach § 35a EStG */
  labor: { net: number; gross: number };
  /** Positionen ohne Menge oder Preis */
  open: number;
  /** keine Umsatzsteuer (Kleinunternehmer oder § 13b) */
  noVat: boolean;
}

export function lineNet(p: DocPos): number | null {
  if (p.line !== "item" || p.qty === null || p.price === null) return null;
  return round2(p.qty * p.price);
}

export function totals(d: SalesDoc, c: Company): Totals {
  const noVat = c.smallBusiness || d.reverseCharge;
  const items = d.positions.filter((p) => p.line === "item");
  const open = items.filter((p) => lineNet(p) === null).length;
  const rates = new Map<VatRate, number>();
  let labNet = 0, labVat = 0;
  for (const p of items) {
    const n = lineNet(p);
    if (n === null) continue;
    const r: VatRate = noVat ? 0 : p.vat;
    rates.set(r, round2((rates.get(r) ?? 0) + n));
    if (p.kind === "arbeit") { labNet += n; labVat += n * r / 100; }
  }
  const byRate = [...rates.entries()].sort((a, b) => b[0] - a[0]).map(([rate, net]) => ({ rate, net, vat: round2(net * rate / 100) }));
  const net = round2(byRate.reduce((s, r) => s + r.net, 0));
  const vat = round2(byRate.reduce((s, r) => s + r.vat, 0));
  return { net, byRate, vat, gross: round2(net + vat), labor: { net: round2(labNet), gross: round2(labNet + labVat) }, open, noVat };
}

export interface Check { level: "fehlt" | "hinweis"; text: string }

/**
 * Prüft die Angaben. Rechnung: Pflichtangaben nach § 14 Abs. 4 UStG. Angebot: was für ein sinnvolles Angebot fehlt.
 * „fehlt“ sperrt den Export, „hinweis“ nicht.
 */
export function checkDoc(d: SalesDoc, c: Company, docs: SalesDoc[]): Check[] {
  const out: Check[] = [];
  const miss = (text: string) => out.push({ level: "fehlt", text });
  const hint = (text: string) => out.push({ level: "hinweis", text });
  const inv = d.type === "rechnung";
  if (!c.name.trim()) miss("Eigener Firmenname (Firmendaten)");
  if (!c.street.trim() || !c.zip.trim() || !c.city.trim()) miss("Eigene vollständige Anschrift (Firmendaten)");
  if (!d.customer.name.trim()) miss("Name des Kunden");
  if (inv && (!d.customer.street.trim() || !d.customer.zip.trim() || !d.customer.city.trim())) miss("Vollständige Anschrift des Kunden");
  if (inv && !c.taxNo.trim() && !c.vatId.trim()) miss("Steuernummer oder USt-IdNr. (Firmendaten)");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) miss("Datum");
  if (!d.number.trim()) miss(`${DOC_LABEL[d.type]}snummer`);
  else if (docs.some((x) => x.id !== d.id && x.type === d.type && x.number.trim() === d.number.trim())) miss(`Die Nummer ${d.number} ist schon vergeben (Rechnungsnummern müssen einmalig sein)`);
  if (inv && !d.serviceDate.trim()) miss("Leistungsdatum oder Leistungszeitraum");
  const items = d.positions.filter((p) => p.line === "item");
  if (!items.length) miss("Mindestens eine Position");
  items.forEach((p, i) => {
    const n = d.positions.indexOf(p) + 1;
    if (!p.title.trim()) miss(`Position ${n}: Bezeichnung`);
    if (p.qty === null) miss(`Position ${n}: Menge`);
    if (p.price === null) miss(`Position ${n}: Einzelpreis`);
    void i;
  });
  if (d.reverseCharge && c.smallBusiness) miss("§ 13b und Kleinunternehmer gleichzeitig ist nicht möglich – bitte eines abwählen");
  if (inv && d.reverseCharge && !d.customer.vatId.trim() && !d.customer.private) hint("§ 13b: USt-IdNr. bzw. Steuernummer des Kunden angeben ist üblich");
  if (inv && d.reverseCharge && d.customer.private) miss("§ 13b gilt nicht für Privatkunden");
  if (c.legalForm.match(/gmbh|ug|ag\b|kg|ohg/i) && !c.register.trim()) hint("Bei GmbH/UG/AG/KG/OHG gehören Registergericht und -nummer auf Geschäftsbriefe");
  if (c.legalForm.match(/gmbh|ug/i) && !c.owner.trim()) hint("Bei GmbH/UG gehört der Geschäftsführer auf Geschäftsbriefe");
  if (inv && !d.customer.private) hint("Rechnungen an Unternehmen: Ab 2027/2028 ist die E-Rechnung (XRechnung/ZUGFeRD) Pflicht. Diese Seite erzeugt ein PDF – das ist in der Übergangszeit bis Ende 2026 (bzw. 2027 bei kleinerem Umsatz) noch zulässig.");
  return out;
}

/** Pflichthinweise, die je nach Fall auf das Dokument gedruckt werden. */
export function legalNotes(d: SalesDoc, c: Company, t: Totals): string[] {
  const notes: string[] = [];
  if (c.smallBusiness) notes.push("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmerregelung).");
  if (d.reverseCharge) notes.push("Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG).");
  if (d.type === "rechnung" && d.property && d.customer.private && !c.smallBusiness)
    notes.push("Sie sind gesetzlich verpflichtet, diese Rechnung zwei Jahre aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).");
  if (d.showLabor && t.labor.net > 0)
    notes.push(`Enthaltene Arbeitskosten: ${euro(t.labor.net)} netto${t.noVat ? "" : `, ${euro(t.labor.gross)} brutto`} (für die Steuerermäßigung nach § 35a EStG).`);
  return notes;
}

export function euro(x: number): string {
  return x.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
export function num(x: number | null, digits = 2): string {
  if (x === null) return "offen";
  return x.toLocaleString("de-DE", { maximumFractionDigits: digits });
}
export function dateDe(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

/* ---------------- Speicher (nur auf diesem Gerät) ---------------- */
const K_COMPANY = "bkbcadx-company-v1";
const K_DOCS = "bkbcadx-sales-docs-v1";

export function loadCompany(s: Storage = localStorage): Company {
  try {
    const raw = JSON.parse(s.getItem(K_COMPANY) ?? "null");
    if (!raw || typeof raw !== "object") return emptyCompany();
    const c = emptyCompany();
    for (const k of Object.keys(c) as (keyof Company)[]) if (typeof raw[k] === typeof c[k]) (c as unknown as Record<string, unknown>)[k] = raw[k];
    if (!/^#[0-9a-f]{6}$/i.test(c.accent)) c.accent = "#0b5cad";
    if (![19, 7, 0].includes(c.defaultVat)) c.defaultVat = 19;
    if (c.logo && !/^data:image\/(png|jpeg);base64,/.test(c.logo)) { c.logo = ""; c.logoFormat = ""; }
    return c;
  } catch { return emptyCompany(); }
}
export function saveCompany(c: Company, s: Storage = localStorage): string | null {
  try { s.setItem(K_COMPANY, JSON.stringify(c)); return null; } catch { return "Firmendaten konnten nicht gespeichert werden (Speicher des Browsers voll? Logo kleiner wählen)."; }
}
export function loadDocs(s: Storage = localStorage): SalesDoc[] {
  try {
    const raw = JSON.parse(s.getItem(K_DOCS) ?? "[]");
    return Array.isArray(raw) ? raw.filter((d) => d && typeof d === "object" && (d.type === "angebot" || d.type === "rechnung") && Array.isArray(d.positions)) : [];
  } catch { return []; }
}
export function saveDocs(docs: SalesDoc[], s: Storage = localStorage): string | null {
  try { s.setItem(K_DOCS, JSON.stringify(docs)); return null; } catch { return "Dokumente konnten nicht gespeichert werden (Speicher des Browsers voll?)."; }
}

/* ---------------- PDF ---------------- */
const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

/** PDF erzeugen (A4 hoch, Anschriftfeld nach DIN 5008). Mit `strict` wird bei fehlenden Pflichtangaben abgebrochen. */
export function salesPdf(d: SalesDoc, c: Company, docs: SalesDoc[], wm: Watermark | null, strict = true): { bytes: Uint8Array; filename: string } {
  if (!wm) throw new WatermarkError("Export nicht möglich: Das Wasserzeichen des Betreibers ist nicht geladen. Bitte Seite neu laden.");
  const problems = checkDoc(d, c, docs).filter((x) => x.level === "fehlt");
  if (strict && problems.length) throw new Error(`Es fehlen noch Angaben: ${problems.map((p) => p.text).join("; ")}.`);
  const W = 210, H = 297, L = 25, R = W - 20;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: false });
  doc.setProperties({ title: `${DOC_LABEL[d.type]} ${d.number}`, creator: "bkbCAD X", author: c.name });
  const acc = hex(c.accent);
  const t = totals(d, c);
  // Bereich des Betreiber-Wasserzeichens frei halten
  const wr = placeWatermark(W, H, wm);
  const wmBottom = wr.y > H / 2;
  const footerY = wmBottom ? Math.min(272, wr.y - 16) : 272;
  const topShift = !wmBottom && wr.y + wr.h > 12 ? Math.max(0, wr.y + wr.h - 8) : 0;
  const contentBottom = footerY - 8;
  let page = 0;

  const footer = () => {
    doc.setDrawColor(...acc); doc.setLineWidth(0.3);
    doc.line(L, footerY, R, footerY);
    doc.setFontSize(7); doc.setTextColor(80, 80, 80); doc.setFont("helvetica", "normal");
    const colW = (R - L) / 4;
    const cols = [
      [c.name, c.legalForm && !c.name.includes(c.legalForm) ? c.legalForm : "", c.street, `${c.zip} ${c.city}`.trim(), c.owner ? `${/gmbh|ug|ag\b/i.test(c.legalForm) ? "Geschäftsführung" : "Inhaber"}: ${c.owner}` : ""],
      [c.phone ? `Tel. ${c.phone}` : "", c.email, c.web],
      [c.taxNo ? `Steuernr. ${c.taxNo}` : "", c.vatId ? `USt-IdNr. ${c.vatId}` : "", c.register],
      [c.bankName, c.iban ? `IBAN ${c.iban}` : "", c.bic ? `BIC ${c.bic}` : ""],
    ];
    cols.forEach((col, i) => {
      let y = footerY + 4;
      for (const line of col.filter(Boolean)) { doc.text(doc.splitTextToSize(line, colW - 2) as string[], L + i * colW, y); y += 3.2; }
    });
    doc.text(`Seite ${page}`, R, footerY - 2, { align: "right" });
  };

  const newPage = () => {
    if (page > 0) doc.addPage("a4", "portrait");
    page++;
    if (c.style === "balken") { doc.setFillColor(...acc); doc.rect(0, 0, W, 6 + topShift, "F"); }
    else { doc.setDrawColor(...acc); doc.setLineWidth(0.8); doc.line(L, 10 + topShift, R, 10 + topShift); }
    footer();
    drawWatermarkOnPdf(doc, W, H, wm);
    doc.setTextColor(0, 0, 0);
  };

  newPage();
  // Logo
  const y0 = 14 + topShift;
  if (c.logo && c.logoFormat) {
    let lw = 55, lh = lw * c.logoAspect;
    if (lh > 24) { lh = 24; lw = lh / c.logoAspect; }
    const lx = c.logoPos === "left" ? L : R - lw;
    doc.addImage(c.logo, c.logoFormat, lx, y0, lw, lh, "firmenlogo");
  }
  // Firmenname neben/unter dem Logo
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...acc);
  if (!c.logo) doc.text(c.name || "", c.logoPos === "left" ? L : R, y0 + 6, c.logoPos === "left" ? undefined : { align: "right" });
  // Absenderzeile und Anschrift (DIN 5008 Form B: Anschriftfeld ab 45 mm)
  const ay = 50 + topShift;
  doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(90, 90, 90);
  doc.text([c.name, c.street, `${c.zip} ${c.city}`.trim()].filter(Boolean).join(" · "), L, ay - 3);
  doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.1); doc.line(L, ay - 2, L + 85, ay - 2);
  doc.setFontSize(10); doc.setTextColor(0, 0, 0);
  const cu = d.customer;
  doc.text([cu.name, cu.contact, cu.street, `${cu.zip} ${cu.city}`.trim(), cu.country].filter((x) => x && x.trim()), L, ay + 3);
  // Infoblock rechts
  const info: [string, string][] = [[`${DOC_LABEL[d.type]}snr.`, d.number], ["Datum", dateDe(d.date)]];
  if (d.type === "rechnung" && d.serviceDate) info.push([/ bis |–| - /.test(d.serviceDate) ? "Leistungszeitraum" : "Leistungsdatum", d.serviceDate]);
  if (d.type === "angebot" && d.validUntil) info.push(["Gültig bis", dateDe(d.validUntil)]);
  if (cu.customerNo) info.push(["Kundennr.", cu.customerNo]);
  if (d.reverseCharge && cu.vatId) info.push(["USt-IdNr. Kunde", cu.vatId]);
  if (d.fromOffer) info.push(["Zu Angebot", d.fromOffer]);
  if (d.project) info.push(["Projekt", d.project]);
  doc.setFontSize(9);
  info.forEach(([k, v], i) => { doc.setTextColor(90, 90, 90); doc.text(k, 125, ay + 3 + i * 4.6); doc.setTextColor(0, 0, 0); doc.text(doc.splitTextToSize(v, 40) as string[], 158, ay + 3 + i * 4.6); });
  // Titel
  let y = Math.max(ay + 40, ay + 3 + info.length * 4.6 + 8);
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...acc);
  doc.text(`${DOC_LABEL[d.type]} ${d.number}`, L, y);
  doc.setTextColor(0, 0, 0);
  y += 6;
  if (d.subject) { doc.setFontSize(10.5); doc.text(doc.splitTextToSize(d.subject, R - L) as string[], L, y); y += 5.5 * (doc.splitTextToSize(d.subject, R - L) as string[]).length; }
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  const para = (text: string) => {
    if (!text.trim()) return;
    for (const ln of doc.splitTextToSize(text, R - L) as string[]) { if (y > contentBottom) { newPage(); y = 25 + topShift; } doc.text(ln, L, y); y += 4.6; }
    y += 2;
  };
  y += 1;
  para(d.intro);

  // Positionstabelle
  const cols = [
    { k: "pos", t: "Pos.", w: 11, right: false },
    { k: "qty", t: "Menge", w: 17, right: true },
    { k: "unit", t: "Einh.", w: 12, right: false },
    { k: "title", t: "Bezeichnung", w: 0, right: false },
    { k: "price", t: "Einzelpreis", w: 24, right: true },
    { k: "vat", t: "USt", w: 11, right: true },
    { k: "sum", t: "Gesamt", w: 25, right: true },
  ];
  cols[3].w = R - L - cols.reduce((s, x) => s + x.w, 0);
  const head = () => {
    doc.setFillColor(acc[0], acc[1], acc[2]);
    doc.rect(L, y - 4, R - L, 6.2, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(9);
    let x = L;
    for (const col of cols) { doc.text(col.t, col.right ? x + col.w - 1.5 : x + 1.5, y, col.right ? { align: "right" } : undefined); x += col.w; }
    doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal");
    y += 6;
  };
  if (y > contentBottom - 20) { newPage(); y = 25 + topShift; }
  head();
  let nr = 0;
  d.positions.forEach((p) => {
    doc.setFontSize(9);
    if (p.line === "text") {
      const lines = doc.splitTextToSize(p.title || "", R - L - 14) as string[];
      if (y + lines.length * 4.2 > contentBottom) { newPage(); y = 25 + topShift; head(); }
      doc.setFont("helvetica", "bold"); doc.text(lines, L + cols[0].w + cols[1].w + cols[2].w, y); doc.setFont("helvetica", "normal");
      y += lines.length * 4.2 + 1.5;
      return;
    }
    nr++;
    const n = lineNet(p);
    const titleLines = doc.splitTextToSize(p.title || "", cols[3].w - 3) as string[];
    const detailLines = p.detail ? (doc.splitTextToSize(p.detail, cols[3].w - 3) as string[]) : [];
    const hgt = (titleLines.length + detailLines.length) * 4 + 2;
    if (y + hgt > contentBottom) { newPage(); y = 25 + topShift; head(); }
    const cells: Record<string, string> = {
      pos: String(nr), qty: num(p.qty, 3), unit: p.unit, price: p.price === null ? "offen" : euro(p.price),
      vat: t.noVat ? "–" : `${p.vat} %`, sum: n === null ? "offen" : euro(n),
    };
    let x = L;
    for (const col of cols) {
      if (col.k === "title") {
        doc.text(titleLines, x + 1.5, y);
        if (detailLines.length) { doc.setTextColor(95, 95, 95); doc.setFontSize(8); doc.text(detailLines, x + 1.5, y + titleLines.length * 4); doc.setFontSize(9); doc.setTextColor(0, 0, 0); }
      } else {
        if (cells[col.k] === "offen") doc.setTextColor(170, 30, 20);
        doc.text(cells[col.k], col.right ? x + col.w - 1.5 : x + 1.5, y, col.right ? { align: "right" } : undefined);
        doc.setTextColor(0, 0, 0);
      }
      x += col.w;
    }
    y += hgt;
    doc.setDrawColor(215, 215, 215); doc.setLineWidth(0.15); doc.line(L, y - 3, R, y - 3);
  });

  // Summen
  const rows: [string, string, boolean][] = [["Summe netto", euro(t.net), false]];
  if (!t.noVat) for (const r of t.byRate) rows.push([`zzgl. ${r.rate} % USt auf ${euro(r.net)}`, euro(r.vat), false]);
  rows.push([t.noVat ? "Gesamtbetrag" : "Gesamtbetrag brutto", euro(t.gross), true]);
  if (y + rows.length * 5.5 + 4 > contentBottom) { newPage(); y = 25 + topShift; }
  y += 2;
  rows.forEach(([k, v, bold]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(bold ? 10.5 : 9.5);
    if (bold) { doc.setDrawColor(...acc); doc.setLineWidth(0.4); doc.line(120, y - 4, R, y - 4); }
    doc.text(k, 120, y); doc.text(v, R - 1.5, y, { align: "right" });
    y += 5.5;
  });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
  y += 3;
  const notes = legalNotes(d, c, t);
  if (t.open) notes.unshift(`Achtung: ${t.open} Position(en) ohne Menge oder Preis – nicht in der Summe enthalten.`);
  for (const nt of notes) para(nt);
  if (d.paymentTerms) para(d.paymentTerms);
  para(d.outro);

  const bytes = new Uint8Array(doc.output("arraybuffer"));
  const wmProblems = verifyPdfWatermark(bytes, wm);
  if (wmProblems.length) throw new WatermarkError(`Export abgebrochen, das PDF wurde nicht gespeichert: ${wmProblems.join(" ")}`);
  const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return { bytes, filename: `${DOC_LABEL[d.type]}_${safe(d.number) || "ohne-Nummer"}.pdf` };
}

/** Logo verkleinern (max. 800 px Breite) und als PNG/JPEG-data:-URL liefern. */
export async function prepareLogo(file: File): Promise<{ dataUrl: string; format: "PNG" | "JPEG"; aspect: number }> {
  if (file.size > 8 * 1024 * 1024) throw new Error("Das Logo ist zu groß (höchstens 8 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Das Bild konnte nicht gelesen werden (PNG, JPG oder SVG verwenden).")); img.src = url; });
    const w0 = img.naturalWidth || 400, h0 = img.naturalHeight || 160;
    const k = Math.min(1, 800 / w0);
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
    const png = file.type !== "image/jpeg";
    return { dataUrl: cv.toDataURL(png ? "image/png" : "image/jpeg", 0.9), format: png ? "PNG" : "JPEG", aspect: cv.height / cv.width };
  } finally { URL.revokeObjectURL(url); }
}
