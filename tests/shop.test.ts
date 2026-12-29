/** Warenkorb aus dem Plan: Zuordnung und Mengen mit einer kleinen erfundenen Artikelliste */
import { describe, expect, it } from "vitest";
import { projectDiscount, readCatalog } from "../src/shop/catalog";
import { changes } from "../src/shop/cart";
import { chosen, matchAll, sticksFor } from "../src/shop/match";
import { byWay, inSet, withCompanions } from "../src/shop/climate";
import { advice, readAnswers, situation, withAnswers, type Answers } from "../src/shop/ask";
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
  it("KlimaSET in der gewählten Farbe, sobald der Shop es führt", () => {
    const black = { ...c, articles: [...c.articles, ...readCatalog({ P: [["bset", 'Kältemittelleitung schwarz 1/4"+3/8" KlimaSET mit Stromkabel & Kondensatleitung', "bset", [], ["o:leitungen/Sets"], "", 1, 1, 1, [["Überwurfmutter", ["Ja", "Nein"]], ["Länge", ["5 Meter", "9 Meter"]]], 0, [["b5j", "", 80, 1, [0, 0]], ["b5n", "", 70, 1, [1, 0]], ["b9j", "", 130, 1, [0, 1]], ["b9n", "", 120, 1, [1, 1]]]]] }).articles] };
    const [m] = matchAll([main], black, {}), ids = (x: typeof m) => chosen(x, {})?.takes.map((t) => t.variant.id);
    expect(ids(byWay(m, "set", "schwarz"))).toEqual(["b9j", "b5j"]); expect(ids(byWay(m, "set", "weiss"))).toEqual(["s9", "s5"]);
    expect(byWay(m, "set", "schwarz").offers[0].note).toContain("NYM-J 4 × 1,5");
    expect(byWay(matchAll([main], c, {})[0], "set", "schwarz").offers).toEqual([]); expect(byWay(m, "einzeln", "schwarz").offers.some((o) => o.article.id === "bset")).toBe(false);
  });
  it("erkennt das Set am Namen, auch wenn der Shop es anders einsortiert", () => {
    const moved = readCatalog({ P: [["w", 'Kältemittelleitung 1/4" + 3/8", isoliert, mit NYM-J 4x1,5 und Kondensatleitung', "w", [], ["o:leitungen/Doppelleitung"], "", 1, 1, 1, [["Länge", ["5 Meter", "9 Meter"]]], 0, [["w5", "", 80, 1, [0]], ["w9", "", 130, 1, [1]]]], one("roll", 'Doppelleitung 1/4" + 3/8" - 20 Meter', "leitungen/Doppelleitung", 60)] }), [m] = matchAll([main], moved, {});
    expect(chosen(byWay(m, "set"), {})?.takes.map((t) => t.variant.id)).toEqual(["w9", "w5"]); expect(byWay(m, "einzeln").offers.map((o) => o.article.id)).toEqual(["roll"]);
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
describe("Fragen vor dem Warenkorb", () => {
  const device = (id: string, kind: "aussengeraet" | "waermepumpe" | "wandgeraet" | "kassette", mount?: "wand" | "boden") => ({ id, type: "device" as const, kind, label: id, at: { x: 0, y: 0 }, rotation: 0, width: 800, depth: 300, mountHeight: null, mountReference: "", color: "#000", model: "", note: "", ...(mount ? { mount } : {}) });
  const planOf = (...e: ReturnType<typeof device>[]) => { const p = emptyPlanProject(); p.pages[0].elements.push(...e); const items = needsOf(p).items; return { items, s: situation(p, items) }; };
  const count = (l: Need[]) => Object.fromEntries(l.flatMap((n) => (n.what?.type === "bracket" ? [[n.what.mount, n.qty]] : n.what?.type === "pump" ? [["pumpe", n.qty]] : [])));
  const say = (x: Partial<Answers>): Answers => ({ tier: {}, seen: "", ...x });
  it("fragt nur bei einer Klimaanlage", () => { expect(planOf().s).toBeNull(); expect(planOf(device("wp", "waermepumpe", "boden")).s).toBeNull(); expect(planOf(device("a", "aussengeraet")).s?.drawn).toBe(""); });
  it("zählt eine Konsole je Außengerät und lässt die Wärmepumpe in Ruhe", () => {
    const { items, s } = planOf(device("a", "aussengeraet", "boden"), device("b", "aussengeraet"), device("wp", "waermepumpe", "boden"));
    expect(count(items)).toEqual({ boden: 2 }); expect(s?.drawn).toBe("plan"); expect(count(withAnswers(items, s, say({ place: "wand" })))).toEqual({ boden: 1, wand: 2 });
    expect(count(withAnswers(items, s, say({ place: "keine" })))).toEqual({ boden: 1 }); expect(count(withAnswers(items, s, say({ place: "plan" })))).toEqual({ boden: 2 }); expect(withAnswers(items, s, null)).toBe(items);
  });
  it("Pumpe je Innengerät, bei Deckenkassetten nicht empfohlen", () => {
    const { items, s } = planOf(device("w1", "wandgeraet"), device("w2", "wandgeraet"), device("k", "kassette")); expect(count(withAnswers(items, s, say({ pump: true })))).toEqual({ pumpe: 2 }); expect(count(withAnswers(items, s, say({ pump: false })))).toEqual({});
    const only = planOf(device("k", "kassette")).s!; expect(advice(only).pump).toBe(false); expect(advice(only).why).toContain("eingebaut");
  });
  it("beschädigte Antworten fallen weg", () => { expect(readAnswers("x")).toBeNull(); expect(readAnswers({ place: "mond", pump: 1, tier: { pump: "beste", bracket: "teuer" } })).toEqual({ tier: { pump: "beste" }, seen: "" }); });
});
describe("Projektrabatt", () => {
  const project = readCatalog({ P: [], projekt: { stufen: [[600, 10], [75, 3], [150, 5], [300, 8]], ohne: ["ohneohne"] } }).project!, on = (price: number, count: number, id = "mitrabatt") => ({ id, price, count });
  // Beträge aus dem echten Warenkorb des Shops, 29.12.2026
  it.each([
    [[on(37.01, 2)], null], [[on(25.5, 3)], [3, 2.28]], [[on(121.38, 2)], [5, 12.12]], [[on(3.33, 60), on(7.77, 30), on(12.3, 7)], [8, 41.06]], [[on(333.37, 2)], [10, 66.66]],
    [[on(59.98, 1), on(99.8, 1, "ohneohne-1")], [5, 2.99]], [[on(199.92, 1), on(150.77, 1, "ohneohne-1")], [8, 15.99]], [[on(309.72, 1), on(399.99, 1, "ohneohne-1")], [10, 30.97]], [[on(199.99, 2, "ohneohne-1")], null],
  ] as const)("rechnet wie der Shop %#", (lines, want) => { const d = projectDiscount(project, [...lines]); expect(d ? [d.percent, d.amount] : null).toEqual(want); });
  it("genau auf der Stufe zählt sie, ohne Angaben vom Shop gibt es nichts", () => {
    expect(projectDiscount(project, [on(75, 1)])?.percent).toBe(3); expect(projectDiscount(project, [on(74.99, 1)])).toBeNull(); expect(projectDiscount(undefined, [on(500, 1)])).toBeNull();
    expect(readCatalog({ P: [], projekt: { stufen: "x" } }).project).toBeUndefined(); expect(projectDiscount(project, [on(100, 1), on(9, 1, "ohneohne")])?.partly).toBe(true);
  });
});
