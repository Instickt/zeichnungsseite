import { beforeAll, describe, expect, it } from "vitest";
import { loadPdf } from "../src/pdf";
import { emptyCompany, newDoc, newPos, type Company } from "../src/plan/sales";
import { checkEuer, compute, emptyEuer, entriesFromInvoices, entryFromPdf, euerPdf, guessFromText, newEntry, type EuerData, type EuerEntry } from "../src/plan/euer";

beforeAll(loadPdf);

const firm = (small = false): Company => ({ ...emptyCompany(), name: "Muster Klima", owner: "M. Muster", street: "Weg 1", zip: "12345", city: "Ort", taxNo: "12/345/67890", smallBusiness: small });
const e = (kind: "einnahme" | "ausgabe", net: number, cat: string, paid = "2026-03-01", vat: 19 | 7 | 0 = 19): EuerEntry =>
  ({ ...newEntry(kind, false), net, category: cat, paid, vat, number: "B1", text: "x" });
const data = (...entries: EuerEntry[]): EuerData => ({ ...emptyEuer(2026), activity: "Klimatechnik", entries });

describe("EÜR rechnen", () => {
  it("Regelbesteuerung: USt als Einnahme, Vorsteuer als Ausgabe, Gewinn", () => {
    const r = compute(data(e("einnahme", 1000, "umsatz"), e("ausgabe", 200, "waren"), e("ausgabe", 100, "ust_zahlung", "2026-04-10", 0)), false);
    expect(r.income.map((x) => [x.cat, x.amount])).toEqual([["umsatz", 1000], ["ust_ein", 190]]);
    expect(r.expense.map((x) => [x.cat, x.amount])).toEqual([["waren", 200], ["ust_zahlung", 100], ["vorsteuer", 38]]);
    expect(r.incomeSum).toBe(1190);
    expect(r.expenseSum).toBe(338);
    expect(r.profit).toBe(852);
  });
  it("Zuflussprinzip: nur Zahlungen im Jahr zählen", () => {
    const r = compute(data(e("einnahme", 500, "umsatz", "2025-12-30"), e("einnahme", 300, "umsatz", "2026-01-02")), false);
    expect(r.income[0].amount).toBe(300);
  });
  it("Bewirtung: 70 % abziehbar", () => {
    const r = compute(data(e("ausgabe", 100, "bewirtung")), false);
    expect(r.expense.find((x) => x.cat === "bewirtung")!.amount).toBe(70);
  });
  it("Kleinunternehmer: keine Umsatzsteuer", () => {
    const r = compute(data(e("einnahme", 1000, "klein"), e("ausgabe", 119, "waren")), true);
    expect(r.incomeSum).toBe(1000);
    expect(r.expenseSum).toBe(119);
    expect(r.profit).toBe(881);
  });
  it("Verlust wird negativ", () => {
    expect(compute(data(e("ausgabe", 50, "buero")), false).profit).toBeLessThan(0);
  });
});

describe("EÜR prüfen", () => {
  it("meldet fehlende Pflichtangaben und unbestätigte PDF-Werte", () => {
    const d = data({ ...e("einnahme", 10, "umsatz"), paid: "", check: true, number: "" });
    d.activity = "";
    const t = checkEuer(d, { ...emptyCompany() }).filter((c) => c.level === "fehlt").map((c) => c.text).join("|");
    for (const w of ["Name bzw. Firma", "Anschrift", "Steuernummer", "Art des Betriebs", "bitte prüfen", "Zahlungsdatum fehlt", "Belegnummer fehlt"]) expect(t).toContain(w);
  });
  it("vollständig: keine fehlenden Angaben, PDF geht", () => {
    const d = data(e("einnahme", 1000, "umsatz"), e("ausgabe", 200, "waren"));
    expect(checkEuer(d, firm()).filter((c) => c.level === "fehlt")).toEqual([]);
    const p = euerPdf(d, firm(), "2026-12-20");
    expect(p.filename).toBe("EUER_2026.pdf");
    expect(p.bytes.length).toBeGreaterThan(1000);
  });
  it("PDF ist gesperrt, solange etwas fehlt", () => {
    expect(() => euerPdf(data({ ...e("einnahme", 5, "umsatz"), paid: "" }), firm(), "2026-12-20")).toThrow(/fehlen/);
  });
  it("Hinweise: GWG über 800 €, Geschenke", () => {
    const t = checkEuer(data(e("ausgabe", 900, "gwg"), e("ausgabe", 30, "geschenke")), firm()).filter((c) => c.level === "hinweis").map((c) => c.text).join("|");
    expect(t).toContain("kein GWG");
    expect(t).toContain("50 €");
  });
});

describe("Übernahme", () => {
  it("eigene Rechnungen ohne Zahlungsdatum, nicht doppelt", () => {
    const c = firm();
    const d = newDoc("rechnung", c, [], "2026-05-02");
    d.customer.name = "Kunde A";
    d.positions.push({ ...newPos(19), qty: 2, price: 50 });
    const off = newDoc("angebot", c, [], "2026-05-01");
    const ed = data();
    const got = entriesFromInvoices([d, off], c, ed);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: "einnahme", paid: "", docDate: "2026-05-02", net: 100, vatAmount: 19, party: "Kunde A", category: "umsatz", ref: d.id });
    ed.entries.push(...got);
    expect(entriesFromInvoices([d], c, ed)).toHaveLength(0);
  });
  it("liest Rechnungsdaten aus PDF-Text, nur stimmige Beträge", () => {
    const g = guessFromText("Kälte Handel GmbH\nRechnungsnummer: RE-2026-117\nRechnungsdatum 14.03.2026\nNettobetrag 1.200,00 €\nzzgl. 19 % MwSt 228,00 €\nGesamtbetrag 1.428,00 €");
    expect(g).toMatchObject({ number: "RE-2026-117", docDate: "2026-03-14", net: 1200, vat: 19, vatAmount: 228, gross: 1428, party: "Kälte Handel GmbH", found: true });
    const bad = guessFromText("Netto 100,00\nMwSt 19 % 19,00\nGesamtbetrag 150,00");
    expect(bad.net).toBeNull();
    const en = entryFromPdf("ausgabe", g, "beleg.pdf", false);
    expect(en).toMatchObject({ check: true, source: "pdf", paid: "", net: 1200, file: "beleg.pdf" });
    expect(entryFromPdf("ausgabe", g, "beleg.pdf", true)).toMatchObject({ net: 1428, vat: 0, vatAmount: 0 });
  });
  it("PDF ohne Text wird nicht als Beleg erkannt", () => {
    expect(guessFromText("").found).toBe(false);
  });
});

import { parseEuer, serializeEuer } from "../src/plan/euer";
describe("EÜR als Datei", () => {
  it("speichern und öffnen, Einträge zusammengeführt", () => {
    const a = e("einnahme", 100, "umsatz"), b = e("ausgabe", 20, "buero");
    const file = serializeEuer(data(a));
    const back = parseEuer(file, data(b));
    expect(back.entries.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    expect(back.activity).toBe("Klimatechnik");
  });
  it("falsche Datei abgelehnt", () => {
    expect(() => parseEuer("{}", data())).toThrow(/keine EÜR-Datei/);
  });
});
