import { describe, expect, it } from "vitest";
import { centOf } from "../src/partner/money";
import { addWish, agreed, cancel, cleanCent, cleanSupplier, isOpen, months, priceOf, subscribe, viewFor, type Meta } from "../server/lieferant/worker.js";

const day = 86_400_000, T = Date.UTC(2027, 0, 1, 9), test: Meta = { stand: "test", until: T + 30 * day };
describe("Vertrag der Lieferanten", () => {
  it("endet ohne Bestellung von allein und kostet nichts", () => {
    expect(isOpen(test, T + 29 * day)).toBe(true); expect(isOpen(test, T + 31 * day)).toBe(false); expect(months(test, T + 90 * day)).toEqual([]);
  });
  it("rechnet erst nach dem Test, auch wenn früher bestellt wird", () => {
    const m = subscribe(test, 100, T + 5 * day);
    expect(months(m, T + 29 * day)).toEqual([]); expect(isOpen(m, T + 40 * day)).toBe(true);
    expect(months(m, T + 30 * day).map((x) => x.id)).toEqual(["2027-01-31"]);
    expect(months(m, Date.UTC(2027, 3, 30, 12)).map((x) => x.id)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  it("Kündigung im Test: der Test läuft weiter, nichts wird fällig", () => {
    const m = cancel(subscribe(test, 100, T), T + day); expect(m).toMatchObject({ stand: "test", until: test.until }); expect(months(m, T + 90 * day)).toEqual([]);
  });
  it("nach der Kündigung kommt kein Monat dazu, die Links laufen 30 Tage", () => {
    const on = subscribe(test, 100, T), now = T + 40 * day, m = cancel(on, now);
    expect(months(m, T + 300 * day)).toHaveLength(1); expect(isOpen(m, now + 29 * day)).toBe(true); expect(isOpen(m, now + 31 * day)).toBe(false);
    const back = subscribe(m, 100, now + 2 * day); expect(back.contracts).toHaveLength(1); expect(months(back, now + 2 * day)).toHaveLength(1);
    expect(subscribe(m, 200, now + 60 * day).contracts).toHaveLength(2);
  });
});
describe("Daten der Lieferanten", () => {
  const s = { name: "A", source: "intern", articles: [{ no: "1", name: "x", pic: "p" }, { no: "2", name: "y", show: false, pic: "q" }, { no: "1", name: "doppelt" }], pics: { p: "data:image/png;base64,AAAA", q: "data:image/png;base64,AAAA" }, clients: [{ code: "abcdefgh23", name: "Eins" }, { code: "abcdefgh24", name: "Zwei", blocked: true }], geheim: 1 };
  it("lässt nur bekannte Felder durch", () => { const c = cleanSupplier(s)!; expect(c).not.toHaveProperty("geheim"); expect(c.articles).toHaveLength(2); expect(cleanSupplier({ ...s, clients: [{ code: "kurz", name: "x" }] })).toBeNull(); expect(cleanSupplier(null)).toBeNull(); });
  it("zeigt dem Kunden nur sich selbst", () => { const c = cleanSupplier(s)!, v = viewFor(c, "abcdefgh23")!; expect(v.clients).toHaveLength(1); expect(v.articles.map((a) => a.no)).toEqual(["1"]); expect(v).toMatchObject({ pics: { p: s.pics.p } }); expect(v).not.toHaveProperty("source"); expect(viewFor(c, "abcdefgh24")).toBeNull(); });
});

describe("Monatspreis je Lieferant", () => {
  const T = Date.UTC(2027, 0, 1), day = 86_400_000;
  it("liest Beträge, wie man sie tippt, und lehnt alles andere ab", () => {
    expect(["80", "79,5", "79,50 €", "49.99", "1.200", "1.200,50"].map(centOf)).toEqual([8000, 7950, 7950, 4999, 120000, 120050]);
    expect(["", "0", "-5", "abc", "1,2,3", "12,345", "99999999"].map(centOf)).toEqual(Array(7).fill(null));
    expect([undefined, 0, 4999, 1.5, -1, "80"].map(cleanCent)).toEqual([0, 0, 4999, null, null, null]);
  });
  it("neuer Preis ändert einen laufenden Vertrag nicht", () => {
    const test: Meta = { stand: "test", until: T + 30 * day, cent: 5000 }; expect(priceOf(test, T)).toBe(5000);
    const abo = { ...subscribe(test, 5000, T), cent: 9000 }; expect(priceOf(abo, T)).toBe(5000); expect(agreed({ ...abo, stand: "gesperrt" }, T)).toBe(5000);
    const end = cancel(abo, T + 40 * day); expect(priceOf(end, T + 41 * day)).toBe(5000); expect(priceOf(end, T + 80 * day)).toBe(9000);
    expect(priceOf({ stand: "test", until: T }, T)).toBe(0);
  });
});

describe("Wünsche der Lieferanten", () => {
  const now = Date.UTC(2027, 0, 1), old = (i: number, state: string) => ({ id: `w${i}`, kind: "wunsch", text: "x", at: now - (i + 2) * 86_400_000, state, answer: "" });
  it("nimmt nur gültige Angaben an, das Neueste steht oben", () => {
    const l = addWish([old(0, "neu")], { kind: "feedback", text: " Gut\r\n\r\n\r\nso " }, "neu1", now); expect(l).toHaveLength(2); expect(l).toMatchObject([{ id: "neu1", text: "Gut\n\nso", state: "neu", at: now }, {}]);
    expect(addWish([], { kind: "egal", text: "x" }, "a", now)).toBeNull(); expect(addWish([], { kind: "wunsch", text: " " }, "a", now)).toBeNull(); expect(addWish([], null, "a", now)).toBeNull();
  });
  it("bremst zu viele am Tag und verdrängt nie etwas Offenes", () => {
    const d = { kind: "wunsch", text: "x" }; expect(addWish(Array.from({ length: 10 }, (_, i) => ({ ...old(i, "neu"), at: now - 1000 })), d, "a", now)).toBe("viele");
    expect(addWish(Array.from({ length: 100 }, (_, i) => old(i, "neu")), d, "a", now)).toBe("voll");
    const l = addWish(Array.from({ length: 100 }, (_, i) => old(i, i === 40 ? "fertig" : "neu")), d, "a", now); expect(l).toHaveLength(100); expect(l).not.toContainEqual(expect.objectContaining({ id: "w40" }));
  });
});
