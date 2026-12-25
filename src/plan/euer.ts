/**
 * Einnahmenüberschussrechnung (EÜR, Gewinnermittlung nach § 4 Abs. 3 EStG) als Übersicht zur Vorbereitung.
 *
 * - Alles bleibt auf diesem Gerät (localStorage), außer man verbindet die Betriebs-App (appSync.ts). PDF-Belege werden nur im Browser gelesen,
 *   weder hochgeladen noch gespeichert; übernommen werden nur die erkannten Zahlen.
 * - Es wird nichts erfunden: Erkanntes aus PDFs ist „zu prüfen“, fehlende Angaben bleiben leer und
 *   werden gemeldet. Der PDF-Export ist erst ohne offene Punkte möglich.
 * - Zufluss-/Abflussprinzip (§ 11 EStG): maßgeblich ist das Zahlungsdatum.
 * - Hilfe, keine Steuerberatung. Beim Finanzamt wird die amtliche Anlage EÜR elektronisch
 *   (ELSTER) übermittelt; diese Übersicht dient als Grundlage und Beleg-Aufstellung.
 */
import { jsPDF } from "../pdf";
import { round2, totals, type Company, type SalesDoc } from "./sales";

export type EntryKind = "einnahme" | "ausgabe";
export type EuerVat = 19 | 7 | 0;

export const INCOME_CATS = {
  umsatz: "Umsatzerlöse (umsatzsteuerpflichtig)",
  klein: "Umsatzerlöse als Kleinunternehmer (§ 19 UStG)",
  steuerfrei: "Steuerfreie / nicht steuerbare Umsätze",
  ust_erstattung: "Vom Finanzamt erstattete Umsatzsteuer",
  sonstige: "Sonstige Betriebseinnahmen (z. B. Verkauf von Anlagegütern)",
} as const;
export const EXPENSE_CATS = {
  waren: "Waren, Material, Rohstoffe",
  fremd: "Fremdleistungen (Subunternehmer)",
  personal: "Löhne, Gehälter, Sozialabgaben",
  gwg: "Geringwertige Wirtschaftsgüter (bis 800 € netto)",
  afa: "Abschreibungen (AfA)",
  raum: "Raumkosten (Miete, Nebenkosten)",
  kfz: "Fahrzeugkosten",
  reise: "Reisekosten",
  telekom: "Telefon, Internet",
  fortbildung: "Fortbildung, Fachliteratur",
  beratung: "Rechts- und Steuerberatung, Buchführung",
  versicherung: "Betriebliche Versicherungen, Beiträge",
  werbung: "Werbung",
  buero: "Bürobedarf, Porto, Software",
  bewirtung: "Bewirtung (70 % abziehbar)",
  geschenke: "Geschenke an Geschäftspartner",
  zinsen: "Zinsen, Kontoführung",
  ust_zahlung: "An das Finanzamt gezahlte Umsatzsteuer",
  sonstige: "Sonstige Betriebsausgaben",
} as const;
export type IncomeCat = keyof typeof INCOME_CATS;
export type ExpenseCat = keyof typeof EXPENSE_CATS;

export interface EuerEntry {
  id: string;
  kind: EntryKind;
  /** Zahlungsdatum (Zufluss/Abfluss), JJJJ-MM-TT; leer = fehlt */
  paid: string;
  /** Belegdatum (Rechnungsdatum), JJJJ-MM-TT; leer = unbekannt */
  docDate: string;
  /** Belegnummer */
  number: string;
  /** Kunde bzw. Lieferant */
  party: string;
  text: string;
  /** Nettobetrag in Euro; null = fehlt */
  net: number | null;
  vat: EuerVat;
  /** Steuerbetrag (bei Übernahme exakt vom Beleg); null = aus Netto × Satz */
  vatAmount: number | null;
  category: string;
  /** app = bezahlte Rechnung aus der Betriebs-App, nur zum Lesen und nie hier gespeichert */
  source: "hand" | "rechnung" | "pdf" | "app";
  /** Rechnung aus der App (id), damit sie nicht doppelt übernommen wird */
  ref?: string;
  /** aus PDF erkannt und noch nicht bestätigt */
  check: boolean;
  /** Dateiname des gelesenen PDFs (nur zur Erinnerung, die Datei selbst wird nicht gespeichert) */
  file?: string;
}

export interface EuerData {
  year: number;
  /** Art des Betriebs / Tätigkeit (Pflichtangabe) */
  activity: string;
  entries: EuerEntry[];
}

const uid = () => `eu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Tag, an dem eine Rechnung bezahlt wurde; leer = offen. Steht nur in der EÜR, damit es nie zwei Angaben gibt. */
export const invoicePaid = (data: EuerData, id: string): string => data.entries.find((e) => e.ref === id)?.paid ?? "";
/** Zahlung einer eigenen Rechnung eintragen oder (leer) zurücknehmen. false: in der Rechnung fehlen noch Preise. */
export function setInvoicePaid(data: EuerData, d: SalesDoc, c: Company, paid: string): boolean {
  const have = data.entries.find((e) => e.ref === d.id);
  if (have) { have.paid = paid; return true; }
  const [e] = entriesFromInvoices([d], c, data);
  if (!paid) return true;
  if (!e) return false;
  data.entries.push({ ...e, paid }); return true;
}

export function newEntry(kind: EntryKind, small: boolean): EuerEntry {
  return { id: uid(), kind, paid: "", docDate: "", number: "", party: "", text: "", net: null, vat: small ? 0 : 19, vatAmount: null, category: kind === "einnahme" ? (small ? "klein" : "umsatz") : "waren", source: "hand", check: false };
}

export const entryVat = (e: EuerEntry, small: boolean): number =>
  small || e.net === null ? 0 : e.vatAmount !== null ? e.vatAmount : round2((e.net * e.vat) / 100);
export const entryGross = (e: EuerEntry, small: boolean): number | null => (e.net === null ? null : round2(e.net + entryVat(e, small)));

/* ---------------- Rechnen ---------------- */

export interface EuerResult {
  income: { cat: string; label: string; amount: number }[];
  expense: { cat: string; label: string; amount: number; note?: string }[];
  incomeSum: number;
  expenseSum: number;
  profit: number;
  /** Einträge des Jahres (nach Zahlungsdatum) */
  inYear: EuerEntry[];
}

const inYear = (e: EuerEntry, y: number) => e.paid.startsWith(`${y}-`);

/**
 * Summen je Kategorie. Kleinunternehmer: keine Umsatzsteuer, Vorsteuer nicht abziehbar
 * (Ausgaben zählen brutto). Sonst: vereinnahmte USt ist Einnahme, gezahlte Vorsteuer ist Ausgabe.
 */
export function compute(data: EuerData, small: boolean): EuerResult {
  const list = data.entries.filter((e) => inYear(e, data.year) && e.net !== null);
  const inc = new Map<string, number>(), exp = new Map<string, number>();
  let vatIn = 0, vatOut = 0;
  for (const e of list) {
    const net = e.net as number;
    if (e.kind === "einnahme") {
      inc.set(e.category, round2((inc.get(e.category) ?? 0) + net));
      if (e.category !== "ust_erstattung") vatIn += entryVat(e, small);
    } else {
      const v = entryVat(e, small);
      const base = e.category === "bewirtung" ? round2(net * 0.7) : net;
      exp.set(e.category, round2((exp.get(e.category) ?? 0) + base));
      if (e.category !== "ust_zahlung") vatOut += v;
    }
  }
  const income: EuerResult["income"] = (Object.keys(INCOME_CATS) as IncomeCat[]).filter((k) => inc.has(k)).map((k) => ({ cat: k, label: INCOME_CATS[k], amount: inc.get(k)! }));
  if (vatIn > 0) income.push({ cat: "ust_ein", label: "Vereinnahmte Umsatzsteuer", amount: round2(vatIn) });
  const expense: EuerResult["expense"] = (Object.keys(EXPENSE_CATS) as ExpenseCat[]).filter((k) => exp.has(k)).map((k) => ({
    cat: k, label: EXPENSE_CATS[k], amount: exp.get(k)!,
    note: k === "bewirtung" ? "30 % nicht abziehbar (§ 4 Abs. 5 Nr. 2 EStG)" : undefined,
  }));
  if (vatOut > 0) expense.push({ cat: "vorsteuer", label: "Gezahlte Vorsteuer", amount: round2(vatOut) });
  const incomeSum = round2(income.reduce((s, r) => s + r.amount, 0));
  const expenseSum = round2(expense.reduce((s, r) => s + r.amount, 0));
  return { income, expense, incomeSum, expenseSum, profit: round2(incomeSum - expenseSum), inYear: data.entries.filter((e) => inYear(e, data.year)) };
}

/* ---------------- Prüfen ---------------- */

export interface EuerCheck { level: "fehlt" | "hinweis"; text: string; entry?: string }

export function checkEuer(data: EuerData, c: Company): EuerCheck[] {
  const out: EuerCheck[] = [];
  const need = (ok: boolean, text: string) => { if (!ok) out.push({ level: "fehlt", text }); };
  need(!!c.name.trim() || !!c.owner.trim(), "Name bzw. Firma (Firmendaten)");
  need(!!c.street.trim() && !!c.zip.trim() && !!c.city.trim(), "Anschrift (Firmendaten)");
  need(!!c.taxNo.trim(), "Steuernummer (Firmendaten)");
  need(!!data.activity.trim(), "Art des Betriebs / Tätigkeit");
  need(Number.isInteger(data.year) && data.year > 1990 && data.year < 2100, "Wirtschaftsjahr");
  const label = (e: EuerEntry) => `${e.kind === "einnahme" ? "Einnahme" : "Ausgabe"} ${e.number || e.text || e.file || "ohne Bezeichnung"}`;
  for (const e of data.entries) {
    if (e.paid && !inYear(e, data.year)) continue;
    if (e.check) out.push({ level: "fehlt", text: `${label(e)}: aus PDF erkannt – bitte prüfen und bestätigen`, entry: e.id });
    if (!e.paid) out.push({ level: "fehlt", text: `${label(e)}: Zahlungsdatum fehlt`, entry: e.id });
    if (e.net === null) out.push({ level: "fehlt", text: `${label(e)}: Betrag fehlt`, entry: e.id });
    if (!e.number.trim()) out.push({ level: "fehlt", text: `${label(e)}: Belegnummer fehlt`, entry: e.id });
    if (!e.text.trim() && !e.party.trim()) out.push({ level: "fehlt", text: `${label(e)}: Beschreibung oder Kunde/Lieferant fehlt`, entry: e.id });
    if (e.kind === "ausgabe" && e.category === "gwg" && e.net !== null && e.net > 800) out.push({ level: "hinweis", text: `${label(e)}: über 800 € netto – kein GWG, sondern über die Nutzungsdauer abschreiben (AfA)`, entry: e.id });
    if (e.kind === "ausgabe" && e.category === "geschenke") out.push({ level: "hinweis", text: `${label(e)}: Geschenke sind nur bis 50 € je Empfänger und Jahr abziehbar – Empfänger auf dem Beleg notieren`, entry: e.id });
  }
  if (!data.entries.some((e) => inYear(e, data.year))) out.push({ level: "hinweis", text: `Noch keine Einnahmen oder Ausgaben mit Zahlungsdatum in ${data.year}` });
  return out;
}

/* ---------------- Rechnungen aus der App ---------------- */

/** Ausgangsrechnungen der App als Einnahmen (ohne Zahlungsdatum: das kennt nur der Nutzer). Bereits übernommene werden übersprungen. */
export function entriesFromInvoices(docs: SalesDoc[], c: Company, data: EuerData): EuerEntry[] {
  const have = new Set(data.entries.map((e) => e.ref).filter(Boolean));
  return docs.filter((d) => d.type === "rechnung" && !have.has(d.id)).flatMap((d) => {
    const t = totals(d, c);
    if (t.open || !d.positions.some((p) => p.line === "item")) return [];
    const rate: EuerVat = t.noVat ? 0 : (t.byRate[0]?.rate ?? 19);
    return [{
      id: `eu-r-${d.id}`, kind: "einnahme" as const, paid: "", docDate: d.date, number: d.number, party: d.customer.name, text: d.subject || "Rechnung",
      net: t.net, vat: rate, vatAmount: t.noVat ? 0 : t.vat, category: c.smallBusiness ? "klein" : d.reverseCharge ? "steuerfrei" : "umsatz",
      source: "rechnung" as const, ref: d.id, check: false,
    }];
  });
}

/* ---------------- PDF-Belege lesen (nur im Browser) ---------------- */

const amountRe = /(\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d+,\d{2}|\d{1,3}(?:,\d{3})*\.\d{2})/;
const toNum = (s: string): number => {
  const t = s.replace(/\s/g, "");
  return /,\d{2}$/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t.replace(/,/g, ""));
};
const isoDate = (s: string): string => {
  const m = /(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/.exec(s);
  if (!m) return "";
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  const mo = Number(m[2]), d = Number(m[1]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
/** Betrag in derselben Zeile nach einem Stichwort (letzter Betrag der Zeile). */
function amountAfter(lines: string[], words: RegExp): number | null {
  for (const ln of lines) {
    if (!words.test(ln)) continue;
    const all = [...ln.matchAll(new RegExp(amountRe, "g"))].map((m) => toNum(m[1]));
    if (all.length) return all[all.length - 1];
  }
  return null;
}

export interface PdfGuess { number: string; docDate: string; net: number | null; vat: EuerVat; vatAmount: number | null; gross: number | null; party: string; found: boolean }

/**
 * Rechnungsdaten aus dem Text eines PDFs heraussuchen. Nur was eindeutig dasteht wird übernommen;
 * passen Netto, Steuer und Brutto nicht zusammen, bleibt der Betrag leer.
 */
export function guessFromText(text: string): PdfGuess {
  const lines = text.split(/\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const all = lines.join("\n");
  const num = /(?:Rechnungs?|Beleg|Invoice)[\s-]*(?:nr\.?|nummer|no\.?|number)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/_.]{1,30})/i.exec(all)?.[1] ?? "";
  const dateLine = lines.find((l) => /(Rechnungs|Beleg)?datum|Date/i.test(l) && isoDate(l)) ?? lines.find((l) => isoDate(l)) ?? "";
  const docDate = isoDate(dateLine);
  const gross = amountAfter(lines, /(gesamtbetrag|rechnungsbetrag|endbetrag|brutto|zu zahlen|zahlbetrag|gesamtsumme|total)/i);
  let net = amountAfter(lines, /(netto|nettobetrag|zwischensumme|summe netto|subtotal)/i);
  const vatLine = lines.find((l) => /(mwst|ust|umsatzsteuer|mehrwertsteuer|vat)/i.test(l) && amountRe.test(l));
  const rateM = vatLine ? /(19|7|0)\s*%/.exec(vatLine) : null;
  let vat: EuerVat = rateM ? (Number(rateM[1]) as EuerVat) : 19;
  let vatAmount = vatLine ? amountAfter([vatLine], /./) : null;
  // stimmige Kombination suchen
  if (net === null && gross !== null && vatAmount !== null) net = round2(gross - vatAmount);
  if (net !== null && vatAmount === null && gross !== null) vatAmount = round2(gross - net);
  if (net !== null && gross !== null && vatAmount !== null && Math.abs(net + vatAmount - gross) > 0.02) { net = null; vatAmount = null; }
  if (net === null && gross !== null && !vatLine) { net = gross; vat = 0; vatAmount = 0; }
  if (net !== null && vatAmount !== null && net > 0 && !rateM) {
    const r = (vatAmount / net) * 100;
    vat = Math.abs(r - 19) < 0.3 ? 19 : Math.abs(r - 7) < 0.3 ? 7 : r < 0.1 ? 0 : vat;
  }
  const party = lines.find((l) => /\b(GmbH|UG|AG|KG|OHG|GbR|e\.K\.|Inh\.)\b/.test(l) && l.length < 80) ?? "";
  return { number: num, docDate, net, vat, vatAmount, gross, party, found: !!(num || docDate || net !== null || gross !== null) };
}

/** Text eines PDFs im Browser auslesen (pdf.js). Die Datei wird danach verworfen. */
export async function pdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let lastY: number | null = null, line = "";
    for (const it of tc.items as { str: string; transform: number[] }[]) {
      const y = Math.round(it.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 2) { out.push(line); line = ""; }
      line += (line && !line.endsWith(" ") ? " " : "") + it.str;
      lastY = y;
    }
    if (line) out.push(line);
  }
  await doc.cleanup();
  return out.join("\n");
}

export function entryFromPdf(kind: EntryKind, g: PdfGuess, file: string, small: boolean): EuerEntry {
  const e = newEntry(kind, small);
  // Kleinunternehmer: keine Vorsteuer – die Ausgabe zählt brutto
  const net = small ? (g.gross ?? g.net) : g.net;
  return { ...e, docDate: g.docDate, number: g.number, party: g.party, text: file.replace(/\.pdf$/i, ""), net, vat: small ? 0 : g.vat, vatAmount: small ? 0 : g.vatAmount, source: "pdf", check: true, file };
}

/* ---------------- Speicher ---------------- */

const K = "bkbcadx-euer-v1";
export function emptyEuer(year: number): EuerData { return { year, activity: "", entries: [] }; }
export function loadEuer(year: number, s: Storage = localStorage): EuerData {
  try {
    const raw = JSON.parse(s.getItem(K) ?? "null");
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.entries)) return emptyEuer(year);
    return { year: Number.isInteger(raw.year) ? raw.year : year, activity: typeof raw.activity === "string" ? raw.activity : "", entries: raw.entries.filter((e: EuerEntry) => e && (e.kind === "einnahme" || e.kind === "ausgabe")) };
  } catch { return emptyEuer(year); }
}
export function saveEuer(d: EuerData, s: Storage = localStorage): string | null {
  try { s.setItem(K, JSON.stringify(d)); return null; } catch { return "EÜR konnte nicht gespeichert werden (Speicher des Browsers voll?)."; }
}

const EUER_FORMAT = "bkbcadx-euer";
export function serializeEuer(d: EuerData, savedAt = new Date().toISOString()): string {
  return JSON.stringify({ format: EUER_FORMAT, version: 1, savedAt, data: d }, null, 1);
}
/** EÜR-Datei lesen; einzelne Einträge mit gleicher Kennung kommen aus der Datei, alle anderen bleiben. */
export function parseEuer(text: string, local: EuerData): EuerData {
  let raw: { format?: string; data?: unknown };
  try { raw = JSON.parse(text); } catch { throw new Error("Die Datei ist keine gültige EÜR-Datei."); }
  if (!raw || raw.format !== EUER_FORMAT) throw new Error("Das ist keine EÜR-Datei aus bkbCAD X.");
  const mem = new Map<string, string>([[K, JSON.stringify(raw.data ?? {})]]);
  const d = loadEuer(local.year, { getItem: (k: string) => mem.get(k) ?? null } as unknown as Storage);
  const ids = new Set(d.entries.map((e) => e.id));
  return { year: d.year, activity: d.activity || local.activity, entries: [...local.entries.filter((e) => !ids.has(e.id)), ...d.entries] };
}

/* ---------------- PDF-Ausgabe ---------------- */

const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const eur = (x: number) => x.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const de = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${m[3]}.${m[2]}.${m[1]}` : iso; };

export function euerPdf(data: EuerData, c: Company, today: string, strict = true): { bytes: Uint8Array; filename: string } {
  const problems = checkEuer(data, c).filter((x) => x.level === "fehlt");
  if (strict && problems.length) throw new Error(`Es fehlen noch Angaben (${problems.length}): ${problems.slice(0, 4).map((p) => p.text).join("; ")}${problems.length > 4 ? " …" : ""}`);
  const small = c.smallBusiness;
  const r = compute(data, small);
  const W = 210, L = 20, R = W - 20;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  doc.setProperties({ title: `Einnahmenüberschussrechnung ${data.year}`, author: c.name || c.owner, creator: "bkbCAD X" });
  const acc = hex(c.accent);
  const soft: [number, number, number] = [Math.round(acc[0] + (255 - acc[0]) * 0.9), Math.round(acc[1] + (255 - acc[1]) * 0.9), Math.round(acc[2] + (255 - acc[2]) * 0.9)];
  let page = 0, y = 0;
  const bottom = 270;
  const footer = () => {
    doc.setDrawColor(...acc); doc.setLineWidth(0.3); doc.line(L, 280, R, 280);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(100, 100, 100);
    doc.text(`${c.name || c.owner} · Einnahmenüberschussrechnung ${data.year} · erstellt am ${de(today)}`, L, 284);
    doc.text(`Seite ${page}`, R, 284, { align: "right" });
    doc.text("Übersicht zur Gewinnermittlung. Die amtliche Anlage EÜR wird elektronisch über ELSTER übermittelt. Keine Steuerberatung.", L, 288);
  };
  const newPage = () => {
    if (page) doc.addPage("a4", "portrait");
    page++;
    doc.setFillColor(...acc); doc.rect(0, 0, W, 5, "F");
    footer();
    doc.setTextColor(0, 0, 0);
    y = 18;
  };
  newPage();
  // Kopf: Logo rechts, Titel links
  if (c.logo && c.logoFormat) {
    let lw = 50, lh = lw * c.logoAspect;
    if (lh > 22) { lh = 22; lw = lh / c.logoAspect; }
    doc.addImage(c.logo, c.logoFormat, R - lw, 12, lw, lh, "firmenlogo");
  }
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...acc);
  doc.text("Einnahmenüberschussrechnung", L, 24);
  doc.setFontSize(12); doc.setTextColor(60, 60, 60);
  doc.text(`Wirtschaftsjahr ${data.year} · 01.01.${data.year} – 31.12.${data.year}`, L, 31);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text("Gewinnermittlung nach § 4 Abs. 3 EStG (Zufluss-/Abflussprinzip, § 11 EStG)", L, 36);
  // Angaben zum Steuerpflichtigen
  y = 46;
  doc.setFillColor(...soft); doc.roundedRect(L, y - 5, R - L, 30, 2, 2, "F");
  const info: [string, string][] = [
    ["Name / Firma", [c.name, c.legalForm && !c.name.includes(c.legalForm) ? c.legalForm : ""].filter(Boolean).join(" ") || c.owner],
    ["Inhaber/in", c.owner],
    ["Anschrift", [c.street, `${c.zip} ${c.city}`.trim()].filter(Boolean).join(", ")],
    ["Steuernummer", c.taxNo],
    ["USt-IdNr.", c.vatId],
    ["Art des Betriebs", data.activity],
    ["Umsatzsteuer", small ? "Kleinunternehmer nach § 19 UStG" : "Regelbesteuerung (Netto-Methode)"],
  ].filter(([, v]) => v) as [string, string][];
  doc.setFontSize(8.5);
  info.forEach(([k, v], i) => {
    const col = i < 4 ? 0 : 1, row = i < 4 ? i : i - 4;
    const x = L + 4 + col * 86;
    doc.setTextColor(100, 100, 100); doc.text(k, x, y + row * 6);
    doc.setTextColor(0, 0, 0); doc.text(doc.splitTextToSize(v, 52) as string[], x + 28, y + row * 6);
  });
  y += 34;

  // Summentabelle
  const block = (title: string, rows: { label: string; amount: number; note?: string }[], sum: number, sumLabel: string) => {
    if (y > bottom - 30) newPage();
    doc.setFillColor(...acc); doc.rect(L, y - 4.5, R - L, 7, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(255, 255, 255);
    doc.text(title, L + 3, y); doc.text("Betrag", R - 3, y, { align: "right" });
    y += 7;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(0, 0, 0);
    if (!rows.length) { doc.setTextColor(120, 120, 120); doc.text("keine", L + 3, y); doc.setTextColor(0, 0, 0); y += 6; }
    rows.forEach((row, i) => {
      if (y > bottom) newPage();
      if (i % 2 === 1) { doc.setFillColor(247, 248, 250); doc.rect(L, y - 4.2, R - L, 6.4, "F"); }
      doc.text(row.label, L + 3, y);
      if (row.note) { doc.setFontSize(7.5); doc.setTextColor(110, 110, 110); doc.text(row.note, L + 3, y + 3.2); doc.setFontSize(9.5); doc.setTextColor(0, 0, 0); }
      doc.text(eur(row.amount), R - 3, y, { align: "right" });
      y += row.note ? 8 : 6.4;
    });
    doc.setDrawColor(...acc); doc.setLineWidth(0.4); doc.line(L, y - 3.5, R, y - 3.5);
    doc.setFont("helvetica", "bold"); doc.text(sumLabel, L + 3, y + 1); doc.text(eur(sum), R - 3, y + 1, { align: "right" });
    doc.setFont("helvetica", "normal");
    y += 11;
  };
  block("Betriebseinnahmen", r.income, r.incomeSum, "Summe Betriebseinnahmen");
  block("Betriebsausgaben", r.expense, r.expenseSum, "Summe Betriebsausgaben");

  // Ergebnis
  if (y > bottom - 26) newPage();
  const win = r.profit >= 0;
  doc.setFillColor(...(win ? ([232, 245, 236] as [number, number, number]) : ([253, 236, 234] as [number, number, number])));
  doc.roundedRect(L, y - 2, R - L, 22, 2, 2, "F");
  doc.setFontSize(9.5); doc.setTextColor(60, 60, 60);
  doc.text(`Betriebseinnahmen ${eur(r.incomeSum)}  abzüglich  Betriebsausgaben ${eur(r.expenseSum)}`, L + 4, y + 5);
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...(win ? ([17, 99, 41] as [number, number, number]) : ([179, 38, 30] as [number, number, number])));
  doc.text(win ? "Gewinn" : "Verlust", L + 4, y + 14);
  doc.text(eur(Math.abs(r.profit)), R - 4, y + 14, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setTextColor(0, 0, 0);
  y += 30;

  // Belegliste
  const list = (kind: EntryKind, title: string) => {
    const items = r.inYear.filter((e) => e.kind === kind).sort((a, b) => a.paid.localeCompare(b.paid));
    if (!items.length) return;
    if (y > bottom - 25) newPage();
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...acc);
    doc.text(title, L, y); y += 5;
    const cols = [{ t: "Zahlung", w: 19 }, { t: "Beleg", w: 25 }, { t: "Kunde / Lieferant · Text", w: 0 }, { t: "Netto", w: 22, r: true }, { t: "USt", w: 18, r: true }, { t: "Brutto", w: 22, r: true }];
    cols[2].w = R - L - cols.reduce((s, x) => s + x.w, 0);
    const head = () => {
      doc.setFillColor(...soft); doc.rect(L, y - 3.8, R - L, 5.6, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(40, 40, 40);
      let x = L; for (const col of cols) { doc.text(col.t, col.r ? x + col.w - 1.5 : x + 1.5, y, col.r ? { align: "right" } : undefined); x += col.w; }
      doc.setFont("helvetica", "normal"); doc.setTextColor(0, 0, 0); y += 5.4;
    };
    head();
    for (const e of items) {
      const desc = doc.splitTextToSize([e.party, e.text].filter(Boolean).join(" · ") + (e.kind === "ausgabe" ? ` (${(EXPENSE_CATS as Record<string, string>)[e.category] ?? e.category})` : ""), cols[2].w - 3) as string[];
      const hgt = Math.max(1, desc.length) * 3.6 + 1.6;
      if (y + hgt > bottom) { newPage(); head(); }
      doc.setFontSize(8);
      const v = entryVat(e, small), g = entryGross(e, small);
      const cells = [de(e.paid), e.number, "", e.net === null ? "" : eur(e.net), small ? "–" : eur(v), g === null ? "" : eur(g)];
      let x = L;
      cols.forEach((col, i) => {
        if (i === 2) doc.text(desc, x + 1.5, y);
        else doc.text(doc.splitTextToSize(cells[i], col.w - 2)[0] ?? "", col.r ? x + col.w - 1.5 : x + 1.5, y, col.r ? { align: "right" } : undefined);
        x += col.w;
      });
      y += hgt;
      doc.setDrawColor(225, 225, 225); doc.setLineWidth(0.1); doc.line(L, y - 3.2, R, y - 3.2);
    }
    y += 5;
  };
  list("einnahme", "Einnahmen (Belege)");
  list("ausgabe", "Ausgaben (Belege)");

  const bytes = new Uint8Array(doc.output("arraybuffer"));
  return { bytes, filename: `EUER_${data.year}.pdf` };
}
