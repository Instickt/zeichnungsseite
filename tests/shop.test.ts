/** Warenkorb aus dem Plan: Zuordnung und Mengen mit einer kleinen erfundenen Artikelliste */
import { describe, expect, it } from "vitest";
import { readCatalog } from "../src/shop/catalog";
import { changes } from "../src/shop/cart";
import { chosen, matchAll, sticksFor } from "../src/shop/match";
import { byWay, inSet, withCompanions } from "../src/shop/climate";
import { needsOf, type Need, type What } from "../src/shop/needs";
import { makeDuct, makePipe } from "../src/plan/elements";
import { emptyPlanProject } from "../src/plan/model";

const one = (id: string, name: string, group: string, price: number, sku = "") => [id, name, id, [], [`o:${group}`], "", price, price, 1, [], 0, [[`${id}-v`, sku, price, 1, []]]];
const lengths = [1, 5, 9, 10];
const c = readCatalog({ stand: "2026-12-23", lang: [], P: [
  ["cut", 'Kältemittelleitung 1/4"+3/8" weiß - Zuschnitt', "cut", [], ["o:leitungen/Auf Länge"], "", 1, 1, 1, [["Länge", lengths.map((m) => `${m} Meter`)]], 0, lengths.map((m, i) => [`c${m}`, "", m * 10, 1, [i]])],
  one("alu", 'ISOLIERTE ALUMINIUMLEITUNG 1/4"+3/8" - 30 Meter', "leitungen/Aluminium", 20),
  one("nym", "Typ NYM-J 5x1,5mm² - 50 Meter", "elektro/NYM-J", 80),
  one("boden", "Fußbodenheizungsrohr PE-RT 16 x 2 mm - 200 Meter", "rohre/Heizrohr", 100),
  one("bogen", "Abflussrohr Bogen 90°, weiß, Ø 20 mm", "kondensat/Abflussrohr hart", 3), one("rohr", "Abflussrohr hart, weiß, 2 m lang - 10 Stück Ø 20 mm", "kondensat/Abflussrohr hart", 33),
  one("schwarz", 'Kältemittelleitung SCHWARZ 1/4"+3/8" - 30 Meter', "leitungen/Schwarz", 15), one("spiral", "Kondensatleitung glatte Innenseite - Ø 20 mm - 30 Meter", "kondensat/Kondensatleitung", 63),
  ["set", 'Kältemittelleitung 1/4" + 3/8" mit NYM-J 4x1,5mm² & Kondensatleitung', "set", [], ["o:leitungen/Sets"], "", 1, 1, 1, [["Länge", ["5 Meter", "9 Meter"]]], 0, [["s5", "", 80, 1, [0]], ["s9", "", 130, 1, [1]]]],
  one("pumpe", "Kondensatpumpe Mini", "kondensat/Pumpen", 130),
] }, "test");
const need = (what: What, pieces: number[], x: Partial<Need> = {}): Need => ({ key: JSON.stringify(what), text: "", spec: "", unit: pieces.length ? "m" : "Stk", qty: pieces.reduce((a, b) => a + b, 0) / 1000, pieces, split: false, what, open: "", ...x });
const pair: What = { type: "pair", suction: { inch: "3/8" }, liquid: { inch: "1/4" } };
const take = (n: Need[], spare = 0) => matchAll(n, c, {}, spare).map((m) => chosen(m, {})?.takes.map((t) => [t.variant.id, t.count]) ?? null);

describe("Zuordnung", () => {
  it("nimmt je Stück die nächste Länge und nie Aluminium ungefragt", () => expect(take([need(pair, [8400, 4500])])).toEqual([[["c9", 1], ["c5", 1]]]));
  it("rechnet die Reserve je Stück dazu", () => expect(take([need(pair, [8400, 4500])], 1)).toEqual([[["c10", 1], ["c9", 1]]]));
  it("ganze Meter gehen genau auf", () => expect(take([need(pair, [5000])])).toEqual([[["c5", 1]]]));
  it("verteilt Kabel auf Rollen, ohne ein Stück zu teilen", () => expect(take([need({ type: "power", cores: "5x1.5" }, [30000, 30000])])).toEqual([[["nym-v", 2]]]));
  it("sagt es, wenn ein Stück zu lang ist", () => { const [m] = matchAll([need({ type: "power", cores: "5x1.5" }, [60000])], c, {}); expect(m.offers).toEqual([]); expect(m.none).toContain("60 m"); });
  it("teilt Fußbodenrohr auf mehrere Rollen", () => expect(take([need({ type: "floor", size: { d: 16, s: 2 } }, [360000], { split: true })])).toEqual([[["boden-v", 2]]]));
  it("andere Größe wird nicht untergeschoben", () => expect(matchAll([need({ type: "pair", suction: { inch: "1/2" }, liquid: { inch: "1/4" } }, [5000])], c, {})[0].offers).toEqual([]));
  it("Pumpe muss man selbst wählen", () => { const [m] = matchAll([need({ type: "pump" }, [], { qty: 1 })], c, {}); expect(m.choose).toBe("bauart"); expect(chosen(m, {})).toBeNull(); });
  it("Kondensat ist der biegsame Schlauch, auch wenn starres Rohr billiger ist, und braucht keinen Bogen", () => {
    const list = matchAll([need({ type: "drain", size: { d: 20 } }, [9000]), need({ type: "part", part: "bogen", line: "kondensat", angle: 90, size: { d: 20 }, material: null }, [], { qty: 1 })], c, {});
    expect(list).toHaveLength(1); expect(chosen(list[0], {})?.article.id).toBe("spiral"); expect(list[0].offers.map((o) => o.article.id)).toContain("rohr");
  });
  it("nimmt die gewünschte Farbe und sonst, was es gibt", () => {
    const [p, d] = matchAll([need(pair, [8400]), need({ type: "drain", size: { d: 20 } }, [9000])], c, {}, 0, "schwarz");
    expect(chosen(p, {}, "schwarz")?.article.id).toBe("schwarz"); expect(chosen(p, {}, "weiss")?.article.id).toBe("cut"); expect(chosen(d, {}, "schwarz")?.article.id).toBe("spiral");
  });
  it("offene Größe bleibt offen", () => expect(matchAll([need(pair, [5000], { open: "Größe offen" })], c, {})[0].none).toBe("Größe offen"));
  it("Reststücke der Stangen werden weiterverwendet", () => { expect(sticksFor([2500, 1500], 2000)).toBe(2); expect(sticksFor([2000], 2000)).toBe(1); });
});
describe("Klimaleitung", () => {
  const main = need(pair, [8400, 4500]);
  it("ergänzt Kabel und Kondensatleitung in derselben Länge", () => {
    const l = withCompanions([main]); expect(l.map((n) => n.what)).toEqual([pair, { type: "power", cores: "5x1.5" }, { type: "drain", size: { d: 16 } }]); expect(l[1].pieces).toEqual(main.pieces); expect(l[1].added).toBe(true);
  });
  it("Gezeichnetes geht vor, andere Größen bleiben unberührt", () => {
    const own = need({ type: "drain", size: { d: 20 } }, [3000], { along: true, kind: "kondensat" }); expect(withCompanions([main, own]).filter((n) => n.what?.type === "drain")).toEqual([own]);
    const big = need({ type: "pair", suction: { inch: "5/8" }, liquid: { inch: "3/8" } }, [3000]); expect(withCompanions([big])).toEqual([big]);
  });
  it("Set oder einzeln, nie beides", () => {
    const [m] = matchAll([main], c, {}); expect(chosen(byWay(m, "set"), {})?.takes.map((t) => t.variant.id)).toEqual(["s9", "s5"]); expect(chosen(byWay(m, "einzeln"), {})?.article.id).toBe("cut");
    const set = chosen(byWay(m, "set"), {})!, l = withCompanions([main]); expect(l.map((n) => inSet(n, set))).toEqual([false, true, true]);
    expect(inSet(need({ type: "drain", size: { d: 16 } }, [20000], { along: true }), set)).toBe(false); expect(inSet(need({ type: "power", cores: "5x1.5" }, [3000]), set)).toBe(false);
  });
  it("keine Winkel für die Leitungen, Kabelkanal auch ohne Größe", () => {
    const p = emptyPlanProject(), g = p.pages[0], pts = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }]; g.calibration = { mmPerPx: 1, method: "blank", note: "" } as typeof g.calibration;
    const s = makePipe(pts, "kaelte-saug"), f = makePipe(pts, "kaelte-fluessig"), e = makePipe(pts, "elektro"), k = makePipe(pts, "kondensat"), d = makeDuct(pts, "kabel", "rect");
    s.dimension = '3/8"'; f.dimension = '1/4"'; s.twin = f.twin = true; s.bundle = f.bundle = "b"; e.dimension = "5×1,5 mm²"; d.width = d.height = null; g.elements.push(s, f, e, k, d);
    const l = needsOf(p).items; expect(l.some((n) => n.what?.type === "part" || /Bogen/.test(n.text) && !/Kabelkanal/.test(n.text))).toBe(false); expect(l.find((n) => n.what?.type === "cableduct")).toMatchObject({ open: "", what: { w: 0, h: 0 } });
  });
});
describe("Warenkorb nachführen", () => {
  const line = (key: string, quantity: number) => ({ id: `z-${key}`, key, quantity });
  it("legt Neues hinein und lässt eigene Ware liegen", () => expect(changes([line("eigen", 2)], {}, { a: 1 })).toEqual({ add: [["a", 1]], set: [], drop: [] }));
  it("zählt zu eigener Ware dazu", () => expect(changes([line("a", 2)], {}, { a: 1 })).toEqual({ add: [], set: [{ id: "z-a", quantity: 3 }], drop: [] }));
  it("nimmt nur den Anteil des Plans heraus", () => expect(changes([line("a", 3), line("b", 1)], { a: 1, b: 1 }, {})).toEqual({ add: [], set: [{ id: "z-a", quantity: 2 }], drop: ["z-b"] }));
  it("ändert nichts, wenn alles stimmt", () => expect(changes([line("a", 1)], { a: 1 }, { a: 1 })).toEqual({ add: [], set: [], drop: [] }));
});
