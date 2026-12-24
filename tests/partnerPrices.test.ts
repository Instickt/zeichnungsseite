import { describe, expect, it } from "vitest";
import { sample } from "../src/partner/config";
import { importFile, importPrices, readCsv, readPrices } from "../src/partner/importer";
import { missing, priceCent, sumLabel, totalOf } from "../src/partner/prices";
import { cleanSupplier, viewFor } from "../server/lieferant/worker.js";

const csv = (t: string) => new File([t], "preise.csv"), art = (no: string, cent?: number) => ({ no, name: no, group: "", use: "", size: "", pack: "Stück", per: 1, show: true, ...(cent ? { cent } : {}) });
describe("Preise der Lieferanten", () => {
  it("liest deutsche und englische Schreibweise", () => {
    expect(["1.234,50 €", "1,234.50", "1.200", "129", "49.99 EUR", "2,345"].map((t) => priceCent(t))).toEqual([123450, 123450, 120000, 12900, 4999, 235]);
    expect(["", "0", "-5", "auf Anfrage", "12,5,0"].map((t) => priceCent(t))).toEqual([null, null, null, null, null]);
  });
  it("rechnet die Summe und sagt, was darin fehlt", () => {
    const t = totalOf([{ article: art("1", 1050), packs: 3 }, { article: art("2"), packs: 1 }, { article: null, packs: null }, { article: art("3", 999), packs: 0 }]);
    expect(t).toEqual({ net: 3150, vat: 599, gross: 3749, ask: 1, open: 1 }); expect(sumLabel(t)).toBe("Zwischensumme netto"); expect(missing(t)).toBe("ohne 1 Artikel auf Anfrage und 1 offene Position");
    expect(sumLabel(totalOf([{ article: art("1", 1), packs: 1 }]))).toBe("Summe netto");
  });
  it("nimmt aus einer Liste nie Einkaufs- oder Bruttopreise", () => {
    const a = [art("1")];
    expect(readPrices("Artikelnummer;EK-Preis;Bruttopreis;Preis netto\n1;5,00;20,00;16,81", a).set.get("1")).toBe(1681);
    expect(() => readPrices("Artikelnummer;Preis inkl. MwSt.\n1;20,00", a)).toThrow(/Brutto/); expect(() => readPrices("Artikelnummer;Einkaufspreis\n1;5", a)).toThrow(/Preis netto/);
  });
  it("rechnet Meterpreise auf die Rolle um und lässt Unklares weg", () => {
    const roll = { ...art("1"), use: "drain", per: 25 }, a = [roll, art("2")];
    expect(readPrices("Nummer;Preis je m\n1;2,345\n2;3,00", a)).toEqual({ set: new Map([["1", 5863]]), unknown: 0, unclear: 1 });
    expect(readPrices("Nummer;Preis;Preiseinheit\n1;234,50;100\n2;3,00;1\n9;1;1", a)).toEqual({ set: new Map([["2", 300]]), unknown: 1, unclear: 1 });
  });
  it("ändert mit einer Preisliste nur Preise", async () => {
    const s = sample(), before = structuredClone(s.articles); expect(await importPrices(csv("Artikelnummer;Preis netto\n10-1438-20;99,00\nx;1"), s)).toMatch(/^1 Preis übernommen/);
    expect(s.articles).toEqual(before.map((a) => (a.no === "10-1438-20" ? { ...a, cent: 9900 } : a))); expect(s.priced).toMatch(/^\d{4}-\d\d-\d\d$/);
  });
  it("behält Preise bei einer neuen Artikelliste, solange die Verkaufseinheit gleich ist", async () => {
    const s = sample(); s.articles = [{ ...art("1", 500), pack: "Stück" }, { ...art("2", 700), pack: "Rolle 20 m", per: 20 }];
    await importFile(csv("Artikelnummer;Bezeichnung;Einheit\n1;Schelle;Stück\n2;Schelle groß;Karton"), s); expect(s.articles.map((a) => a.cent)).toEqual([500, undefined]);
    expect(readCsv("Artikelnummer;Bezeichnung;VK netto\n1;Schelle;4,20")[0].cent).toBe(420);
  });
  it("schickt Preise nur an Kunden, die sie sehen sollen", () => {
    const s = { ...sample(), priced: "2026-12-24" }, off = viewFor(cleanSupplier(s)!, s.clients[0].code)!;
    expect(JSON.stringify(off)).not.toMatch(/"cent"|"priced"/);
    s.clients[0].own = { areas: ["klima"], features: ["preise"] }; const c = cleanSupplier(s)!;
    expect(viewFor(c, s.clients[0].code)).toMatchObject({ priced: "2026-12-24", articles: [{ cent: 11900 }, {}, {}, {}, {}, {}, {}, {}, {}] }); expect(JSON.stringify(viewFor(c, s.clients[1].code))).not.toMatch(/"cent"/);
  });
});
