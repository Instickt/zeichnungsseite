import { describe, expect, it } from "vitest";
import { dropKit, linesNow, linesPriced, loadKits, putKit, saveKits, storeKit, syncKits, type Kit, type KitLine } from "../src/plan/kits";
import { loadOwn, putOwn, saveOwn } from "../src/plan/ownPrices";

const store = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }; };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const line = (text: string, einzel: number | null, menge = 1, einheit = "Std."): KitLine => ({ text, einheit, menge, einzel });
const kit = (n: number, name: string, zeilen: KitLine[], more: Partial<Kit> = {}): Kit => ({ id: id(n), name, stern: false, immer: false, zeilen, ...more });
const names = (s: Storage) => loadKits(s).liste.map((k) => k.name);
/** Konto mit den Bausätzen, wie /api/app im Shop */
function account() {
  let list: Kit[] = []; const posts: string[] = [];
  return { posts, get list() { return structuredClone(list); }, set(l: Kit[]) { list = l; },
    async ask(_: string, b?: unknown): Promise<Record<string, unknown>> {
      const { art, ...k } = b as { art: string } & Kit; posts.push(art);
      if (art === "bausatz" && list.some((x) => x.id !== k.id && x.name === k.name)) throw new Error("doppelt");
      list = [...list.filter((x) => x.id !== k.id), ...(art === "bausatz" ? [k] : [])]; return { bausaetze: structuredClone(list) };
    } };
}

describe("Bausätze", () => {
  it("speichert mehrere Zeilen, macht neue Preise fest und geht mit ihnen mit", () => {
    const s = store(); expect(storeKit(kit(1, "Montage Satz 1", [line("Meister", 70, 4), line("Konsole", 35, 1, "Stück"), line("Sonstiges", null)]), s)).toBeNull();
    expect(loadOwn(s).liste.map((x) => [x.text, x.einzel, x.sorte])).toEqual([["Meister", 70, "stunden"], ["Konsole", 35, "artikel"]]);
    saveOwn(putOwn(loadOwn(s), { text: "Meister", einheit: "Std.", einzel: 80, sorte: "stunden" }), s);
    expect(linesNow(loadKits(s).liste[0], loadOwn(s)).map((z) => [z.einzel, z.menge])).toEqual([[80, 4], [35, 1], [null, 1]]);
  });
  it("ein abweichender Preis gilt nur im Bausatz", () => {
    const s = store(); saveOwn(putOwn(loadOwn(s), { text: "Meister", einheit: "Std.", einzel: 70, sorte: "stunden", stern: true }), s);
    storeKit(kit(1, "Notdienst", [line("Meister", 110)]), s);
    expect(loadOwn(s).liste[0]).toMatchObject({ einzel: 70, stern: true }); expect(linesNow(loadKits(s).liste[0], loadOwn(s))[0].einzel).toBe(110);
  });
  it("folgt dem festen Preis auch mit neuer Kennung und anderer Schreibweise der Einheit", () => {
    const s = store(); saveOwn(putOwn(loadOwn(s), { text: "Montage", einheit: "Std.", einzel: 58, sorte: "stunden" }), s); storeKit(kit(1, "S", [line("Montage", 58, 1, "h")]), s);
    const own = loadOwn(s); expect(linesNow(loadKits(s).liste[0], { ...own, liste: [{ ...own.liste[0], id: "neu", einzel: 70 }] })[0].einzel).toBe(70);
  });
  it("meldet fehlende und doppelte Namen und leere Bausätze", () => {
    const s = store(), own = loadOwn(s); storeKit(kit(1, "Satz", [line("a", 1)]), s); const d = loadKits(s);
    expect(putKit(d, own, kit(2, "satz", [line("a", 1)]))).toContain("gibt es schon"); expect(putKit(d, own, kit(2, " ", [line("a", 1)]))).toContain("Namen"); expect(putKit(d, own, kit(2, "Neu", []))).toContain("noch nichts");
  });
  it("Favoriten stehen vorn", () => { const s = store(); storeKit(kit(1, "A", [line("a", 1)]), s); storeKit(kit(2, "B", [line("a", 1)], { stern: true }), s); expect(names(s)).toEqual(["B", "A"]); });
  it("Shop-Artikel kommen mit dem Preis von heute, sonst mit Hinweis", async () => {
    const shop = (n: number) => ({ ...line("Leitung", 50, 2, "Stück"), artikel: id(n), variante: id(9), auf: 10 }), k = kit(1, "S", [shop(7), shop(8)]);
    const r = await linesPriced(k, async () => ({ preise: { [`${id(7)}|${id(9)}`]: { name: "Leitung", wahl: "25 m", ek: 60 } } }), loadOwn(store()));
    expect(r.zeilen.map((z) => [z.text, z.einzel])).toEqual([["Leitung, 25 m", 66], ["Leitung", null]]); expect(r.fort).toEqual(["Leitung"]);
    expect(await linesPriced(k, null, loadOwn(store()))).toMatchObject({ alt: 2, zeilen: [{ einzel: 50 }, { einzel: 50 }] });
    expect((await linesPriced(k, async () => { throw new Error("weg"); }, loadOwn(store()))).alt).toBe(2);
  });
  it("gleicht in beide Richtungen ab, auch gleiche Namen beim ersten Verbinden", async () => {
    const s = store(), t = store(), a = account(); a.set([kit(1, "Satz", [line("a", 1)])]); storeKit(kit(2, "Satz", [line("b", 2)]), s);
    expect(await syncKits(a.list, "k1", a.ask, s)).toBe(true); expect(names(s)).toEqual(["Satz", "Satz (2)"]);
    a.posts.length = 0; expect(await syncKits(a.list, "k1", a.ask, s)).toBe(false); expect(a.posts).toEqual([]);
    await syncKits(a.list, "k1", a.ask, t); saveKits(dropKit(loadKits(t), id(1)), t); storeKit(kit(3, "Neu", [line("c", 3)]), t); await syncKits(a.list, "k1", a.ask, t);
    await syncKits(a.list, "k1", a.ask, s); expect(names(s)).toEqual(["Neu", "Satz (2)"]);
  });
  it("behält, was während des Abgleichs geändert wird", async () => {
    const s = store(), a = account(); storeKit(kit(1, "A", [line("a", 1)]), s); let once = true;
    await syncKits([], "k1", async (q, b) => { if (once) { once = false; storeKit(kit(1, "A neu", [line("a", 1)]), s); storeKit(kit(2, "B", [line("b", 1)]), s); } return a.ask(q, b); }, s);
    expect(names(s)).toEqual(["A neu", "B"]); await syncKits(a.list, "k1", a.ask, s); expect(a.list.map((k) => k.name)).toEqual(["A neu", "B"]);
  });
  it("nimmt nichts in ein anderes Konto mit, und die alte Antwort ändert nichts", async () => {
    const s = store(), a = account(), b = account(); storeKit(kit(1, "A", [line("a", 1)]), s); expect(await syncKits(undefined, "k1", a.ask, s)).toBe(false); expect(names(s)).toEqual(["A"]);
    await syncKits(a.list, "k1", a.ask, s); await syncKits(b.list, "k2", b.ask, s); expect(b.list).toEqual([]); expect(names(s)).toEqual([]);
  });
});
