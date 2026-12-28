import { SUGGESTED, SUGGESTED_KONF } from "../src/partner/plans";
import { describe, expect, it } from "vitest";
import { centOf } from "../src/partner/money";
import { KONF_USES } from "../src/konfig/ansicht";
import { ARTEN } from "../src/konfig/kern";
import def from "./fixtures/eigener-konfigurator.json";
import { cleanEigen, KONF, VORHANG, START, konfInfo, konfOffen, konfOpen, konfStep, konfView, addWish, agreed, canCancel, canReopen, cancel, cleanCent, cleanSupplier, cleanTiers, isOpen, limitOf, months, note, offersFor, orderKind, priceOf, settle, subscribe, viewFor, type Meta } from "../server/lieferant/worker.js";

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
describe("Preisstufen und Jahresabo", () => {
  const s10 = { max: 10, cent: 4999, year: false }, s20 = { max: 20, cent: 6999, year: false }, jahr = { max: 0, cent: 99900, year: true }, on = subscribe({ stand: "ende", until: 0 }, s10, T), ids = (m: Meta, t: number) => months(m, t).map((x) => `${x.id} ${x.cent}`);
  it("eigener Preis gilt statt der Stufen", () => { const l = cleanTiers([s10, s20, jahr])!; expect(l.map((x) => x.id)).toEqual(["s10", "s20", "s0j"]); expect(offersFor({ ...test, cent: 3000 }, l)).toMatchObject([{ id: "eigen", max: 0, cent: 3000 }]); expect(offersFor(test, l)).toHaveLength(3); expect(cleanTiers([s10, s10])).toBeNull(); expect(cleanTiers([{ max: 5, cent: 0 }])).toBeNull(); });
  it("größere Stufe: Platz sofort, Preis ab dem nächsten Monat", () => {
    const m = subscribe(on, s20, T + 40 * day); expect(orderKind(on, T + 40 * day)).toBe("wechsel"); expect(limitOf(on, T + day)).toBe(10); expect(limitOf(m, T + 40 * day)).toBe(20);
    expect(ids(m, T + 70 * day)).toEqual(["2027-01-01 4999", "2027-02-01 4999", "2027-03-01 6999"]);
    const again = subscribe(m, jahr, T + 41 * day); expect(again.contracts).toHaveLength(2); expect(limitOf(again, T + 41 * day)).toBe(0); // noch einmal umentschieden
    const small = subscribe(subscribe({ stand: "ende", until: 0 }, s20, T), s10, T + 5 * day); expect(limitOf(small, T + 6 * day)).toBe(20); expect(limitOf(small, T + 40 * day)).toBe(10);
  });
  it("Kündigung nach einem Wechsel: der neue Preis wird nie fällig", () => { const m = cancel(subscribe(on, s20, T + 40 * day), T + 41 * day); expect(ids(m, T + 300 * day)).toEqual(["2027-01-01 4999", "2027-02-01 4999"]); expect(m).toMatchObject({ stand: "ende", until: T + 71 * day }); });
  it("ein Jahr wird einmal bezahlt, endet von allein und lässt sich verlängern", () => {
    const j = subscribe({ stand: "ende", until: 0 }, jahr, T), end = Date.UTC(2028, 0, 1, 9); expect(ids(j, T + 900 * day)).toEqual(["2027-01-01 99900"]); expect(canCancel(j, T + day)).toBe(false);
    expect(isOpen(j, end + 29 * day)).toBe(true); expect(isOpen(j, end + 31 * day)).toBe(false); expect(settle(j, end + day).stand).toBe("ende"); expect(canReopen(settle(j, end + day), end + day)).toBe(false);
    const k = subscribe(j, jahr, T + 300 * day); expect(ids(k, end + day)).toEqual(["2027-01-01 99900", "2028-01-01 99900"]); expect(canCancel(k, T + 301 * day)).toBe(true); expect(cancel(k, T + 301 * day)).toMatchObject({ stand: "abo", contracts: [{ end }] });
  });
  it("Jahr schon im Test bestellt: kostenlos bis zum Testende, bis dahin kündbar", () => { const m = subscribe(test, jahr, T + day); expect(months(m, T + 29 * day)).toEqual([]); expect(cancel(m, T + 2 * day)).toMatchObject({ stand: "test", until: test.until }); });
  it("die Links laufen nie kürzer als der bezahlte Monat", () => { const m = cancel(on, T + 1000); expect(m.until).toBe(Date.UTC(2027, 1, 1, 9)); });
  it("gesperrtes Konto lässt sich kündigen und bleibt zu", () => { const m = cancel({ ...on, stand: "gesperrt" }, T + 5 * day); expect(isOpen(m, T + 6 * day)).toBe(false); expect(ids(m, T + 90 * day)).toHaveLength(1); });
  it("Bestätigung hält fest, was vereinbart wurde", () => {
    expect(note(on, cancel(on, T + 5 * day), "gekuendigt", "lieferant", "ABC", T + 5 * day).log![0]).toEqual({ nr: "ABC", at: T + 5 * day, kind: "gekuendigt", by: "lieferant", cent: 4999, max: 10, until: T + 35 * day });
    expect(orderKind(cancel(on, T + 5 * day), T + 6 * day)).toBe("zurueck"); expect(orderKind(cancel(on, T + 5 * day), T + 60 * day)).toBe("bestellt");
  });
  it("Rechnungsanschrift bleibt vor Kunden verborgen", () => { const c = cleanSupplier({ name: "A", articles: [], clients: [{ code: "abcdefgh23", name: "Eins" }], bill: { firma: "A GmbH", geheim: 1 } })!; expect(c.bill).toMatchObject({ firma: "A GmbH", strasse: "" }); expect(c.bill).not.toHaveProperty("geheim"); expect(viewFor(c, "abcdefgh23")).not.toHaveProperty("bill"); });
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

describe("Konfiguratoren", () => {
  const T = Date.UTC(2027, 0, 1, 9), day = 86_400_000, abo: Meta = { stand: "abo", until: 0, contracts: [{ from: T - 90 * day, cent: 4999, at: T - 90 * day }] }, P = { cent: 9900, einmal: 45000 }, step = (m: Meta, tu: string, t: number, was?: string, p: Partial<typeof P> = {}) => konfStep(m, { tu, was, ...p }, P, "lieferant", "N1", t) as Meta;
  const s = { name: "A", source: "intern", bill: { firma: "geheim" }, articles: [{ no: "R1", name: "Regal", use: "k-regal", cent: 100, pic: "p" }, { no: "S1", name: "Scharnier", use: "k-scharnier" }, { no: "R2", name: "aus", use: "k-regal", show: false }, { no: "L1", name: "Leitung", use: "pair" }], pics: { p: "data:image/png;base64,AAAA" }, clients: [{ code: "abcdefgh23", name: "Kunde Eins" }], konf: { code: "konfcode23", an: ["regale", "quatsch"], preise: false } };
  it("ein Test für alle, danach nur, was bestellt ist, getrennt vom Leitungsplaner", () => {
    const t = step(abo, "test", T); expect(konfOpen(abo, T)).toBe(false); expect(konfOffen(t, T + 29 * day)).toBeNull(); expect(konfOpen(t, T + 31 * day)).toBe(false); expect(t.contracts).toBe(abo.contracts); expect(step(t, "test", T + 40 * day)).toBeTypeOf("string");
    const m = step(t, "abo", T + 5 * day, "regale", P), i = konfInfo(m, P, T + 100 * day).einzeln; expect(i.regale!.months.map((x) => [x.id, x.cent, x.einmal])).toEqual([["2027-01-31", 9900, 45000], ["2027-02-28", 9900, undefined], ["2027-03-31", 9900, undefined]]); expect(m.log![0]).toMatchObject({ konf: true, kind: "bestellt", was: "Regale", cent: 9900, einmal: 45000 });
    expect(konfOffen(m, T + 10 * day)).toBeNull(); expect(konfOffen(m, T + 31 * day)).toEqual(["regale"]); expect(i.scharniere).toMatchObject({ stand: "ohne", months: [], open: false, ...P });
    const z2 = step(m, "abo", T + 40 * day, "scharniere", P); expect(konfOffen(z2, T + 41 * day)).toEqual(["regale", "scharniere"]); expect(konfInfo(z2, P, T + 41 * day).einzeln.scharniere!.months).toMatchObject([{ id: "2027-02-10", einmal: 45000 }]);
    const c = step(m, "kuendigen", T + 100 * day, "regale"); expect(konfOpen(c, T + 129 * day)).toBe(true); expect(konfOpen(c, T + 131 * day)).toBe(false); expect(c.stand).toBe("abo"); expect(isOpen(c, T + 400 * day)).toBe(true);
    const z = step(c, "abo", T + 101 * day, "regale", { cent: 9900, einmal: 0 }); expect(z.konf!.einzeln!.regale!.contracts).toHaveLength(1); expect(z.log![0]!.kind).toBe("zurueck"); expect(z.log![0]).not.toHaveProperty("einmal");
  });
  it("der einmalige Betrag: nie nach Kündigung im Test, nie doppelt, nie bei eigenen", () => {
    const t = step(abo, "test", T), m = step(t, "abo", T + 5 * day, "regale", P), c = step(m, "kuendigen", T + 6 * day, "regale"); expect(konfInfo(c, P, T + 90 * day).einzeln.regale).toMatchObject({ stand: "ohne", months: [], einmal: 45000 }); expect(c.log![0]).toMatchObject({ test: true });
    const e = step(m, "kuendigen", T + 40 * day, "regale"), i = konfInfo(e, P, T + 200 * day).einzeln.regale!; expect(i).toMatchObject({ einmal: 0, cent: 9900 }); expect(step(e, "abo", T + 200 * day, "regale", P)).toBe("Preis"); const n = step(e, "abo", T + 200 * day, "regale", { cent: 9900, einmal: 0 }); expect(konfInfo(n, P, T + 201 * day).einzeln.regale!.months.filter((x) => x.einmal)).toHaveLength(1);
    const own = konfStep(t, { tu: "abo", was: "e-werkbank", cent: 9900, einmal: 0 }, P, "lieferant", "N", T, "Werkbank") as Meta; expect(own.log![0]).toMatchObject({ was: "Werkbank", cent: 9900 }); expect(konfOffen(own, T + 40 * day)).toEqual(["e-werkbank"]); expect(konfStep(t, { tu: "abo", was: "e-fremd", cent: 9900, einmal: 0 }, P, "lieferant", "N", T, "")).toBeTypeOf("string"); expect(step(t, "abo", T, "constructor", P)).toBeTypeOf("string");
  });
  it("kostet nur, was angezeigt wurde, und startet nie ohne Freigabe", () => {
    const t = step(abo, "test", T); expect(step(t, "abo", T, "regale", { cent: 100, einmal: 45000 })).toBe("Preis"); expect(step(t, "abo", T, "regale", { cent: 9900 })).toBe("Preis"); expect(step(t, "abo", T, undefined, P)).toBeTypeOf("string"); expect(step(abo, "abo", T, "regale", P)).toBeTypeOf("string"); expect(step({ stand: "neu", until: 0 }, "test", T)).toBeTypeOf("string"); expect(konfStep(abo, { tu: "test" }, { cent: 0, einmal: 0 }, "lieferant", "N", T)).toBeTypeOf("string");
    const only = konfStep({ stand: "neu", until: 0 }, { tu: "test" }, P, "betreiber", "N", T) as Meta; expect(konfOpen(only, T + day)).toBe(true); expect(isOpen(only, T + day)).toBe(false); expect(konfOpen({ ...only, stand: "gesperrt" }, T + day)).toBe(false);
  });
  it("ein alter Vertrag über alle zusammen läuft zum alten Preis weiter und ist kündbar", () => {
    const old: Meta = { ...abo, konf: { stand: "abo", until: 0, tested: T - 40 * day, contracts: [{ from: T - 10 * day, cent: 1999, at: T - 10 * day }] } }; expect(konfOffen(old, T)).toBeNull(); expect(konfInfo(old, P, T)).toMatchObject({ vertrag: 1999, kuendbar: true }); expect(step(old, "abo", T, "regale", P)).toBeTypeOf("string");
    const c = step(old, "kuendigen", T); expect(konfOffen(c, T + 29 * day)).toBeNull(); expect(konfOffen(c, T + 31 * day)).toEqual([]); expect(konfOffen(step(c, "abo", T + 31 * day, "regale", P), T + 32 * day)).toEqual(["regale"]);
  });
  it("nach dem Test zeigt der Link nur Artikel der bestellten Konfiguratoren", () => {
    const c = cleanSupplier({ ...s, konf: { ...s.konf, an: ["regale", "scharniere"] } })!; expect(konfView(c, "konfcode23", [], ["scharniere"])!.articles.map((a) => a.no)).toEqual(["S1"]); expect(konfView(c, "konfcode23", [], [])).toBeNull(); expect(konfView(c, "konfcode23", [], null)!.articles).toHaveLength(2);
  });
  it("zeigt nur eigene Artikel für eingeschaltete Konfiguratoren, nie Kunden oder Anschrift", () => {
    const c = cleanSupplier(s)!, v = konfView(c, "konfcode23")!; expect(v.articles.map((a) => a.no)).toEqual(["R1"]); expect(v.articles[0]).not.toHaveProperty("cent"); expect(JSON.stringify(v)).not.toMatch(/Kunde Eins|geheim|intern|L1/);
    expect(konfView(c, "abcdefgh23")).toBeNull(); expect(viewFor(c, "konfcode23")).toBeNull(); expect(viewFor(c, "abcdefgh23")).not.toHaveProperty("konf"); expect(cleanSupplier({ ...s, konf: { code: "abcdefgh23", an: [] } })).not.toHaveProperty("konf");
  });
  it("eigene Konfiguratoren nur, wenn sie diesem Lieferanten gehören und eingeschaltet sind", () => {
    const e = cleanEigen(def)!, art = [...s.articles, { no: "WB-buche", name: "Platte", use: "" }], on = cleanSupplier({ ...s, articles: art, konf: { ...s.konf, an: [], eigen: ["werkbank", "../x"] } })!, off = cleanSupplier({ ...s, articles: art, konf: { ...s.konf, eigen: [] } })!;
    expect(konfView(on, "konfcode23", [e])!.eigen!.map((x) => x.id)).toEqual(["werkbank"]); expect(konfView(on, "konfcode23", [e])!.articles.map((a) => a.no)).toEqual(["WB-buche"]);
    expect(konfView(off, "konfcode23", [e])).not.toHaveProperty("eigen"); expect(konfView(on, "konfcode23", [])).toBeNull(); expect(cleanEigen({ ...def, id: "../../x" })).toBeNull(); expect(cleanEigen({ ...def, koerper: "x" })).toBeNull();
  });
  it("Vorbelegte Preise sind in Server und Programm gleich", () => { expect(START).toEqual({ konf: SUGGESTED_KONF, tiers: SUGGESTED }); });
  it("Der Server startet: Cloudflare erlaubt nur Klassen, Funktionen und Objekte als Export", async () => { for (const [n, v] of Object.entries(await import("../server/lieferant/worker.js"))) expect(["function", "object"], n).toContain(typeof v); });
  it("Server und Programm kennen dieselben Zuordnungen", () => { expect(KONF).toEqual(KONF_USES); expect(VORHANG).toEqual(ARTEN.map((x) => x.id)); });
  it("Bauarten beim Streifenvorhang bleiben gespeichert, Unbekanntes fällt weg", () => { const k = (vorhang?: unknown) => cleanSupplier({ ...s, konf: { ...s.konf, ...(vorhang === undefined ? {} : { vorhang }) } })!.konf; expect(k(["tor", "x", "falt"])).toMatchObject({ vorhang: ["falt", "tor"] }); for (const x of [undefined, [], ["x"], "tor"]) expect(k(x)).not.toHaveProperty("vorhang"); });
});
