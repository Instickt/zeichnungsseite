import { describe, expect, it } from "vitest";
import { checkDoc, emptyCompany, legalNotes, newDoc, newPos, nextNumber, offerToInvoice, totals, type Company, type SalesDoc } from "../src/plan/sales";

const company = (): Company => ({ ...emptyCompany(), name: "Muster Kälte GmbH", legalForm: "GmbH", owner: "Erika Muster", street: "Weg 1", zip: "12345", city: "Musterstadt", taxNo: "12/345/67890", register: "Amtsgericht Musterstadt HRB 1" });
const invoice = (c: Company, docs: SalesDoc[] = []): SalesDoc => {
  const d = newDoc("rechnung", c, docs, "2026-12-14");
  Object.assign(d.customer, { name: "Kunde AG", street: "Allee 2", zip: "54321", city: "Kundenort" });
  d.serviceDate = "01.12. – 12.12.2026";
  const a = newPos(19); Object.assign(a, { title: "Kupferrohr 1/4\"", qty: 12.5, unit: "m", price: 4.2 });
  const b = newPos(19); Object.assign(b, { title: "Montage", qty: 3, unit: "h", price: 65, kind: "arbeit" });
  const t = newPos(7); Object.assign(t, { title: "Fachbuch", qty: 1, unit: "Stk", price: 20 });
  d.positions = [a, b, t];
  return d;
};

describe("Angebot/Rechnung: Rechnen", () => {
  it("Netto, USt je Satz, brutto (kaufmännisch gerundet)", () => {
    const c = company();
    const t = totals(invoice(c), c);
    expect(t.net).toBe(52.5 + 195 + 20);
    expect(t.byRate).toEqual([{ rate: 19, net: 247.5, vat: 47.03 }, { rate: 7, net: 20, vat: 1.4 }]);
    expect(t.gross).toBe(315.93);
    expect(t.labor).toEqual({ net: 195, gross: 232.05 });
    expect(t.open).toBe(0);
  });
  it("Kleinunternehmer: keine USt, Hinweis § 19", () => {
    const c = { ...company(), smallBusiness: true };
    const d = invoice(c);
    const t = totals(d, c);
    expect(t.vat).toBe(0);
    expect(t.gross).toBe(267.5);
    expect(legalNotes(d, c, t).join(" ")).toContain("§ 19 UStG");
  });
  it("§ 13b: keine USt, Hinweis Steuerschuldnerschaft", () => {
    const c = company();
    const d = invoice(c); d.reverseCharge = true;
    const t = totals(d, c);
    expect(t.vat).toBe(0);
    expect(legalNotes(d, c, t).join(" ")).toContain("§ 13b UStG");
  });
  it("Privatkunde + Grundstück: Aufbewahrungshinweis; Arbeitskosten nur wenn gewünscht", () => {
    const c = company();
    const d = invoice(c); d.customer.private = true; d.property = true;
    let n = legalNotes(d, c, totals(d, c)).join(" ");
    expect(n).toContain("zwei Jahre aufzubewahren");
    expect(n).not.toContain("§ 35a");
    d.showLabor = true;
    n = legalNotes(d, c, totals(d, c)).join(" ");
    expect(n).toContain("195,00 € netto");
  });
  it("offener Preis: nicht in der Summe, gezählt, Export gesperrt", () => {
    const c = company();
    const d = invoice(c); d.positions[0].price = null;
    expect(totals(d, c).open).toBe(1);
    expect(checkDoc(d, c, []).some((x) => x.level === "fehlt" && x.text.includes("Einzelpreis"))).toBe(true);
  });
});

describe("Angebot/Rechnung: Pflichtangaben und Nummern", () => {
  it("vollständige Rechnung: keine fehlenden Angaben", () => {
    const c = company();
    expect(checkDoc(invoice(c), c, []).filter((x) => x.level === "fehlt")).toEqual([]);
  });
  it("fehlende Steuernummer, Anschrift, Leistungsdatum werden gemeldet", () => {
    const c = { ...company(), taxNo: "" };
    const d = invoice(c); d.customer.street = ""; d.serviceDate = "";
    const miss = checkDoc(d, c, []).filter((x) => x.level === "fehlt").map((x) => x.text).join(" | ");
    expect(miss).toContain("Steuernummer");
    expect(miss).toContain("Anschrift des Kunden");
    expect(miss).toContain("Leistungsdatum");
  });
  it("Nummern fortlaufend je Jahr und doppelte Nummer gesperrt", () => {
    const c = company();
    const d1 = invoice(c);
    expect(d1.number).toBe("RE-2026-001");
    expect(nextNumber("rechnung", [d1], "2026-12-20")).toBe("RE-2026-002");
    expect(nextNumber("rechnung", [d1], "2027-01-02")).toBe("RE-2027-001");
    const d2 = invoice(c, [d1]); d2.number = d1.number;
    expect(checkDoc(d2, c, [d1, d2]).some((x) => x.text.includes("schon vergeben"))).toBe(true);
  });
  it("Angebot → Rechnung: neue Nummer, Positionen übernommen, Bezug auf Angebot", () => {
    const c = company();
    const o = newDoc("angebot", c, [], "2026-12-01");
    o.positions = invoice(c).positions;
    const r = offerToInvoice(o, c, [o], "2026-12-14");
    expect(r.type).toBe("rechnung");
    expect(r.number).toBe("RE-2026-001");
    expect(r.fromOffer).toBe(o.number);
    expect(r.positions.length).toBe(3);
    expect(r.positions[0].id).not.toBe(o.positions[0].id);
  });
  it("§ 13b für Privatkunden wird abgelehnt", () => {
    const c = company();
    const d = invoice(c); d.reverseCharge = true; d.customer.private = true;
    expect(checkDoc(d, c, []).some((x) => x.level === "fehlt" && x.text.includes("Privatkunden"))).toBe(true);
  });
});

import { mergeDocs, parseSales, serializeSales } from "../src/plan/sales";
describe("Angebote/Rechnungen als Datei", () => {
  it("speichern und wieder öffnen", () => {
    const c: Company = { ...emptyCompany(), name: "Muster Klima" };
    const d = newDoc("angebot", c, [], "2026-12-20");
    const back = parseSales(serializeSales(c, [d]));
    expect(back.company.name).toBe("Muster Klima");
    expect(back.docs.map((x) => x.number)).toEqual([d.number]);
  });
  it("falsche Datei wird verständlich abgelehnt", () => {
    expect(() => parseSales("{}")).toThrow(/keine Datei mit Angeboten/);
    expect(() => parseSales("kein json")).toThrow(/keine gültige/);
  });
  it("zusammenführen: Datei gewinnt bei gleicher Kennung", () => {
    const c = emptyCompany();
    const a = newDoc("angebot", c, [], "2026-12-20"), b = newDoc("rechnung", c, [], "2026-12-20");
    const a2 = { ...a, subject: "neu" };
    const m = mergeDocs([a, b], [a2]);
    expect(m).toHaveLength(2);
    expect(m.find((x) => x.id === a.id)!.subject).toBe("neu");
  });
});
