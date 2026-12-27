import { describe, expect, it } from "vitest";
import { findOwn, kindOf, loadOwn, putOwn, readItems, replaceOwn, saveOwn, suggestions, syncOwn, type OwnItem, type OwnList } from "../src/plan/ownPrices";
import { readPapers } from "../src/plan/appSync";

const store = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }; };
const rate = (text: string, einzel: number | null, id?: string) => ({ id, text, einheit: "Std.", einzel, sorte: "stunden" as const });
const prices = (d: OwnList) => Object.fromEntries(d.liste.map((x) => [x.text, x.einzel]));

/** Konto mit der Liste, wie /api/app im Shop */
function account() {
  let list: OwnItem[] = [], n = 0, kept = false; const posts: string[] = [];
  const res = () => ({ positionen: structuredClone(list), am: `t${n}`, gepflegt: kept });
  return {
    posts, get list() { return list; }, set(l: OwnItem[]) { list = l; n++; },
    answer: () => ({ positionen: structuredClone(list), positionenAm: `t${n}`, positionenGepflegt: kept }),
    async ask(_: string, b?: unknown): Promise<Record<string, unknown>> {
      const x = b as { art: string; liste: OwnItem[]; basis: string } & OwnItem; posts.push(x.art);
      if (x.art === "positionen") { if (x.basis !== `t${n}`) return { anders: structuredClone(list), am: `t${n}` }; list = structuredClone(x.liste); kept = true; n++; return res(); }
      const old = list.find((y) => y.id === x.id), item = { id: old?.id ?? `s${n}`, text: x.text, einheit: x.einheit, einzel: x.einzel, sorte: x.sorte };
      list = old ? list.map((y) => (y === old ? item : y)) : [...list, item]; n++; return res();
    },
  };
}

describe("Eigene Artikel und Stundensätze", () => {
  it("schlägt Übliches ohne Preis vor, bis die Liste selbst gepflegt ist", () => {
    let d = loadOwn(store()); expect(suggestions(d)).toHaveLength(8); expect(suggestions(d).every((x) => x.einzel === null)).toBe(true);
    d = putOwn(d, rate("Montage Meister", 72)); expect(suggestions(d)).toHaveLength(7);
    const r = replaceOwn(d, [rate("Montage Meister", 75, d.liste[0].id)]) as OwnList; expect(suggestions(r)).toHaveLength(0); expect(prices(r)).toEqual({ "Montage Meister": 75 });
  });
  it("benannte Stundensätze bleiben gespeichert, doppelte und leere Namen fallen auf", () => {
    const s = store(); saveOwn(putOwn(putOwn(loadOwn(s), rate("Notdienst", 110)), rate("Azubi", 38.5)), s);
    expect(prices(loadOwn(s))).toEqual({ Notdienst: 110, Azubi: 38.5 }); expect(findOwn(loadOwn(s), " notdienst ", "Std.")?.einzel).toBe(110);
    expect(replaceOwn(loadOwn(s), [rate("A", 1), rate("a", 2)])).toContain("zweimal"); expect(replaceOwn(loadOwn(s), [rate(" ", 1)])).toContain("Namen");
    s.setItem("bkbcadx-eigene-preise-v1", "{kaputt"); expect(loadOwn(s).liste).toEqual([]);
  });
  it("liest nur Brauchbares und ordnet nach der Einheit", () => {
    expect(readItems([{ id: "1", text: "x", einheit: "Std." }, { id: "2", text: "y", plan: true }, { text: "z" }, { id: "3", text: "w", einzel: -1 }]).map((x) => [x.sorte, x.einzel])).toEqual([["stunden", null], ["artikel", null]]);
    expect(kindOf({ text: "Montage Meister", sorte: "stunden" })).toBe("arbeit"); expect(kindOf({ text: "Montagematerial", sorte: "pauschal" })).toBe("material");
  });
  it("beim ersten Verbinden kommt beides zusammen, im Konto Festgelegtes gilt", async () => {
    const s = store(), a = account(); a.set([{ ...rate("Montage Meister", 80), id: "k" }, { ...rate("Anfahrt", null), id: "l" }]);
    saveOwn(putOwn(putOwn(putOwn(loadOwn(s), rate("Montage Meister", 70)), rate("Anfahrt", 45)), rate("Notdienst", 110)), s);
    expect(await syncOwn(a.answer(), "k1", a.ask, s)).toBe(true);
    expect(prices(loadOwn(s))).toEqual({ "Montage Meister": 80, Anfahrt: 45, Notdienst: 110 }); expect(a.list).toHaveLength(3); expect(a.posts).toEqual(["satz", "satz"]);
    a.posts.length = 0; expect(await syncOwn(a.answer(), "k1", a.ask, s)).toBe(false); expect(a.posts).toEqual([]);
  });
  it("Ändern und Löschen gehen in beide Richtungen", async () => {
    const s = store(), t = store(), a = account(); saveOwn(putOwn(putOwn(loadOwn(s), rate("Meister", 70)), rate("Helfer", 40)), s);
    await syncOwn(a.answer(), "k1", a.ask, s); await syncOwn(a.answer(), "k1", a.ask, t);
    const m = loadOwn(t).liste.find((x) => x.text === "Meister")!; saveOwn(replaceOwn(loadOwn(t), [{ ...m, text: "Meisterstunde", einzel: 77 }]) as OwnList, t);
    await syncOwn(a.answer(), "k1", a.ask, t); await syncOwn(a.answer(), "k1", a.ask, s);
    expect(prices(loadOwn(s))).toEqual({ Meisterstunde: 77 }); expect(loadOwn(s).gepflegt).toBe(true);
  });
  it("gleichzeitig geändert: nichts geht verloren", async () => {
    const s = store(), a = account(); saveOwn(replaceOwn(loadOwn(s), [rate("Meister", 70)]) as OwnList, s); await syncOwn(a.answer(), "k1", a.ask, s);
    const old = a.answer(); a.set([...a.list, { ...rate("Notdienst", 120), id: "n" }]); saveOwn(putOwn(loadOwn(s), rate("Azubi", 35)), s);
    await syncOwn(old, "k1", a.ask, s); expect(prices(loadOwn(s))).toEqual({ Meister: 70, Notdienst: 120, Azubi: 35 });
  });
  it("behält, was während des ersten Hochladens geändert, angelegt oder gelöscht wird", async () => {
    const s = store(), a = account(); saveOwn(putOwn(putOwn(loadOwn(s), rate("Meister", 70)), rate("Helfer", 40)), s);
    let once = true;
    await syncOwn(a.answer(), "k1", async (q, b) => {
      if (once) { once = false; const d = loadOwn(s); saveOwn(replaceOwn(d, [{ ...d.liste[0], einzel: 80 }, rate("Azubi", 30)]) as OwnList, s); }
      return a.ask(q, b);
    }, s);
    expect(prices(loadOwn(s))).toEqual({ Meister: 80, Azubi: 30 });
    await syncOwn(a.answer(), "k1", a.ask, s); expect(prices(loadOwn(s))).toEqual({ Meister: 80, Azubi: 30 }); expect(a.list.map((x) => x.einzel)).toEqual([80, 30]);
  });
  it("gleicher Name mit anderer Einheit ist ein eigener Preis", () => {
    const d = putOwn(loadOwn(store()), rate("Montage", 60)); expect(findOwn(d, "Montage", "pauschal")).toBeUndefined(); expect(findOwn(d, "montage", "h")?.einzel).toBe(60);
    expect(putOwn(d, { text: "Montage", einheit: "pauschal", einzel: 300, sorte: "pauschal" }).liste.map((x) => x.einzel)).toEqual([60, 300]);
  });
  it("nimmt Preise nie in ein anderes Konto mit", async () => {
    const s = store(), a = account(), b = account(); saveOwn(putOwn(loadOwn(s), rate("Meister", 70)), s); await syncOwn(a.answer(), "k1", a.ask, s);
    await syncOwn(b.answer(), "k2", b.ask, s); expect(b.list).toEqual([]); expect(loadOwn(s).liste).toEqual([]);
  });
  it("ohne Preise in der Antwort (alte Fassung oder kein Recht) bleibt die Liste auf dem Gerät", async () => {
    const s = store(), a = account(); saveOwn(putOwn(loadOwn(s), rate("Meister", 70)), s);
    expect(await syncOwn({}, "k1", a.ask, s)).toBe(false); expect(prices(loadOwn(s))).toEqual({ Meister: 70 }); expect(a.posts).toEqual([]);
  });
  it("Belege aus der App führen nur in die App", () => {
    expect(readPapers([{ id: "1", summe: 5, ziel: "/app#kunde/ab-1" }, { id: "2", summe: 5, ziel: "https://boese.example" }, { id: "3", summe: 5, ziel: "/app#x\" onclick" }]).map((x) => x.id)).toEqual(["1"]);
    expect(readPapers(undefined)).toEqual([]);
  });
});
