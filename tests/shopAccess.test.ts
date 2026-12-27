/** Preise des angemeldeten Kunden im Leitungsplan: gleiche Rechnung wie im Shop */
import { describe, expect, it } from "vitest";
import { VAT, readAccess, withAccess } from "../src/shop/access";
import { costOf, readCatalog } from "../src/shop/catalog";
import { matchAll, pieceOffer } from "../src/shop/match";

const one = (id: string, group: string, price: number) => [id, id, id, [], [`o:${group}`], "", price, price, 1, [], 0, [[`${id}-v`, "", price, 1, []]]];
const c = readCatalog({ stand: "2026-12-27", P: [one("a", "x", 19.99), one("b", "x", 10), one("muffe", "fittinge/Kupfer", 4.2)] });
const at = (data: unknown, id: string) => withAccess(c, readAccess(data)).articles.find((x) => x.id === id)!.variants[0];

describe("Kundenpreise", () => {
  it("zieht den Gewerberabatt je Stück ab, auf ganze Cent abgerundet", () => {
    const v = at({ art: "gewerbe", artikel: [[0.17, ["a"]]] }, "a");
    expect(v.price).toBe(16.6); expect(v.list).toBe(19.99); expect(Math.round((v.price / VAT) * 100) / 100).toBe(13.95);
  });
  it("lässt Artikel ohne Rabatt beim Shop-Preis", () => expect(at({ art: "gewerbe", artikel: [[0.17, ["a"]]] }, "b")).toMatchObject({ price: 10 }));
  it("nimmt bei mehreren Regeln nur den besten Rabatt", () => expect(at({ art: "gewerbe", artikel: [[0.2, ["b"]], [0.1, ["b"]]], eigene: [{ ids: ["b"], ab: 1, anteil: 0.15 }] }, "b").price).toBe(8));
  it("kennt feste Preise und Mengenstufen", () => {
    const v = at({ art: null, eigene: [{ ids: ["b"], ab: 1, preis: 9.5 }, { ids: ["b"], ab: 10, anteil: 0.3 }] }, "b");
    expect(costOf(v, 1)).toBe(9.5); expect(costOf(v, 9)).toBeCloseTo(85.5); expect(costOf(v, 10)).toBeCloseTo(70);
  });
  it("behält die Packungsgröße vom Shop-Preis, auch wenn der Rabatt unter die Grenze führt", () => {
    const a = withAccess(c, readAccess({ art: "gewerbe", artikel: [[0.2, ["muffe"]]] })).articles[2], o = pieceOffer(a, a.variants[0], 3);
    expect(o.takes[0].count).toBe(5); expect(o.price).toBeCloseTo(16.8);
  });
  it("nimmt mit Mengenrabatt lieber zwei kleine Rollen als eine große", () => {
    const rolls = readCatalog({ P: [["r", "Typ NYM-J 5x1,5mm²", "r", [], ["o:elektro/NYM-J"], "", 1, 1, 1, [["Länge", ["10 Meter", "20 Meter"]]], 0, [["r10", "", 100, 1, [0]], ["r20", "", 190, 1, [1]]]]] });
    const need = { key: "k", text: "", spec: "", unit: "m", qty: 20, pieces: [10000, 10000], split: false, what: { type: "power" as const, cores: "5x1.5" }, open: "" };
    const got = (a: unknown) => matchAll([need as never], withAccess(rolls, readAccess(a)), {}, 0)[0].offers[0];
    expect(got({ art: null }).takes.map((t) => [t.variant.id, t.count])).toEqual([["r20", 1]]);
    const o = got({ art: null, eigene: [{ ids: ["r"], ab: 2, anteil: 0.5 }] }); expect(o.takes.map((t) => [t.variant.id, t.count])).toEqual([["r10", 2]]); expect(o.price).toBe(100);
  });
  it("ohne Betrieb und ohne eigene Preise bleibt alles, wie es ist", () => { expect(readAccess({ art: null })).toBeNull(); expect(withAccess(c, null)).toBe(c); });
  it("eine Fehlermeldung vom Shop gilt nicht als „kein Rabatt“", () => expect(() => readAccess({ fehler: true })).toThrow());
});
