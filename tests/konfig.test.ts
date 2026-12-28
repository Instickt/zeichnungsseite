import { describe, expect, it } from "vitest";
import { CURTAIN, DOOR0, ROOM, curtain, curtainLines, curtainText, doorLoad, fill, foldSizes, hingeLines, place, rackLines, rackSizes, stripFor, stripSizes, type Room } from "../src/konfig/kern";
import { formula, problems, solve, startOf, unknownNos, valuesFor, type Eigen } from "../src/konfig/eigen";
import type { Article } from "../src/partner/config";
import { guess } from "../src/partner/importer";

const A = (no: string, use: string, size: string, pack = "Stück", per = 1): Article => ({ no, name: no, group: "", use, size, pack, per, show: true });
const room = (o: Partial<Room>): Room => ({ ...ROOM, ...o, wand: { ...ROOM.wand, ...o.wand } });
describe("Regale", () => {
  it("füllt die Wand mit möglichst wenig Lücke und wenigen Regalen", () => { expect(fill(2960, [800, 1000, 1200, 1500])).toEqual([1500, 1200]); expect(fill(790, [800])).toEqual([]); expect(fill(2420, [1200, 800])).toEqual([1200, 1200]); });
  it("nichts überlappt, nichts steht in der Wand oder vor der Tür", () => {
    for (const b of [1500, 2000, 3100, 5230, 9000]) for (const t of [1200, 2400, 4170, 8000]) for (const tuer of ["links", "mitte", "rechts"] as const) for (const tief of [400, 600]) {
      const r = room({ b, t, tuer, tief, wand: { h: true, l: true, r: true, m: true } }), u = place(r, [800, 1000, 1200, 1500]).units;
      for (const x of u) { expect(x.x >= 0 && x.y >= 0 && x.x + x.bx <= b && x.y + x.by <= t).toBe(true); for (const y of u) if (y.nr > x.nr) expect(x.x + x.bx <= y.x || y.x + y.bx <= x.x || x.y + x.by <= y.y || y.y + y.by <= x.y, JSON.stringify([r, x, y])).toBe(true); }
      if (b >= 2 * tief + 900 && u.some((x) => x.w === "l") && tuer === "links") expect(Math.max(...u.filter((x) => x.w === "l").map((x) => x.y + x.by))).toBeLessThanOrEqual(t - 900);
    }
  });
  it("nimmt die Maße des Lieferanten und zählt seine Artikel", () => {
    const l = [A("R12", "k-regal", "1200 × 500 × 1800 mm"), A("R8", "k-regal", "800 × 500 × 1800 mm"), A("R8b", "k-regal", "800 × 500 × 1800 mm"), A("B12", "k-boden", "1200 × 500 mm", "Paar", 2)], z = rackSizes(l), r = room({ b: 3260, mehr: 1, wand: { h: true, l: false, r: false, m: false } });
    expect(z).toMatchObject({ own: true, tief: [500], hoch: [1800], lang: [800, 1200] }); const p = place(r, z.lang), k = rackLines(r, p, l, {}); expect(p.units.map((u) => u.l)).toEqual([1200, 1200, 800]);
    expect(k.map((x) => [x.key, x.article?.no, x.packs])).toEqual([["regal-1200", "R12", 2], ["boden-1200", "B12", 1], ["regal-800", undefined, null]]); expect(rackLines(r, p, l, { "regal-800": "R8b" })[2].packs).toBe(1);
  });
});
describe("Scharniere", () => {
  const l = [A("S90", "k-scharnier", "90 kg", "Paar"), A("S40", "k-scharnier", "40 kg", "Paar"), A("S20", "k-scharnier", "20 kg", "Paar")];
  it("nimmt nur, was mit Reserve trägt, das kleinste zuerst", () => { expect(doorLoad(DOOR0)).toMatchObject({ kg: 26, n: 2, need: 35 }); expect(hingeLines(DOOR0, l, "")[0]).toMatchObject({ article: { no: "S40" }, packs: 1 }); expect(hingeLines(DOOR0, l, "S20")[0].article!.no).toBe("S40"); expect(hingeLines({ ...DOOR0, kg: 200 }, l, "")[0]).toMatchObject({ article: null, packs: null }); });
  it("breite Türen brauchen mehr, schwere ein drittes", () => { expect(doorLoad({ ...DOOR0, kg: 50, b: 2000 }).need).toBeGreaterThan(doorLoad({ ...DOOR0, kg: 50 }).need); expect(doorLoad({ ...DOOR0, kg: 120 }).n).toBe(3); expect(hingeLines({ ...DOOR0, h: 2300, kg: 30 }, l, "")[0].packs).toBe(2); });
});
describe("Streifenvorhang", () => {
  it("deckt die ganze Breite mit der gewünschten Überlappung", () => { for (const b of [400, 900, 1500, 3333]) for (const dicht of ["wenig", "normal", "viel"] as const) { const c = { ...CURTAIN, b, dicht }, v = curtain(c); expect((v.n - 1) * v.step + c.w).toBeCloseTo(v.schiene); expect(v.step).toBeLessThanOrEqual(c.w * 0.751); } });
  it("schneidet jeden Streifen aus einem Stück", () => {
    const c = { ...CURTAIN, h: 2950 }, n = curtain(c).n, l = (per: number) => curtainLines(c, [A("P", "k-streifen", "200 × 2 mm", "Rolle", per), A("X", "k-streifen", "300 × 3 mm", "Rolle", 50), A("Z", "k-schiene", "", "Stange 2 m", 2)], {}); expect(l(25)[0].packs).toBe(Math.ceil(n / 8)); expect(l(2)[0].packs).toBeNull(); expect(l(1)[0].packs).toBe(Math.ceil(n * 3)); expect(l(25)[1]).toMatchObject({ article: { no: "Z" }, packs: 1 });
    expect(stripFor(2200, stripSizes([]).list)).toEqual([200, 2]); expect(stripFor(4000, stripSizes([]).list)).toEqual([400, 4]);
  });
});
describe("Schieben, Falten, Pendeltor", () => {
  const all = [600, 1500, 3333, 8000].flatMap((b) => (["wenig", "normal", "viel"] as const).flatMap((dicht) => (["in", "vor"] as const).flatMap((lage) => (["links", "rechts", "beide"] as const).flatMap((auf) => [1, 2, 3].flatMap((gleise) => (["schiebe", "falt"] as const).map((art) => ({ ...CURTAIN, b, dicht, lage, auf, gleise, art, w: 300, s: 3 })))))));
  it("ist geschlossen dicht und bleibt offen auf seiner Schiene", () => {
    for (const c of all) {
      const v = curtain(c), x = v.strips.map((s) => s.zu).sort((p, q) => p - q), half = c.b / 2, name = JSON.stringify(c); expect(x[0] - 150, name).toBeLessThanOrEqual(-half + 0.01); expect(x[x.length - 1] + 150, name).toBeGreaterThanOrEqual(half - 0.01); for (let i = 1; i < x.length; i++) expect(x[i] - x[i - 1], name).toBeLessThanOrEqual(300 * 0.751);
      if (c.art === "schiebe" && c.b > 1000) for (const s of v.strips) for (const m of [s.zu, s.auf]) { expect(m - 150, name).toBeGreaterThanOrEqual(v.von - 0.01); expect(m + 150, name).toBeLessThanOrEqual(v.bis + 0.01); }
      if (c.lage === "vor") { expect(v.frei).toBe(c.b); if (c.b > 1000) for (const s of v.strips) expect(Math.abs(s.auf) + 0.01, name).toBeGreaterThanOrEqual(half + (c.art === "falt" ? 0 : 149)); } else expect(v.frei).toBeLessThan(c.b);
    }
  });
  it("mehr Gleise brauchen weniger Wand, unter dem Sturz gibt es mindestens zwei", () => { const p = (gleise: number) => curtain({ ...CURTAIN, art: "schiebe", b: 3000, gleise }).platz.links; expect(p(1)).toBeGreaterThan(p(2)); expect(p(2)).toBeGreaterThan(p(3)); expect(curtain({ ...CURTAIN, art: "schiebe", lage: "in" }).gleise).toBe(2); expect(curtain({ ...CURTAIN, art: "schiebe", b: 3000 })).toMatchObject({ schiene: 6300, platz: { links: 3200, rechts: 100 } }); });
  it("nennt alle Teile und nimmt nur passende Artikel", () => {
    const art = [A("P", "k-streifen", "200 × 2 mm", "Rolle", 50), A("L", "k-lauf", "", "Stange 3 m", 3), A("T25", "k-tor", "2500 × 2500 mm"), A("T20", "k-tor", "2000 × 2200 mm")], keys = (o: Partial<typeof CURTAIN>) => curtainLines({ ...CURTAIN, ...o }, art, {}).map((l) => [l.key, l.article?.no, l.packs]);
    expect(keys({ art: "schiebe", antrieb: "motor" })).toEqual([["streifen", "P", 1], ["lauf", "L", 2], ["wagen", undefined, null], ["motor", undefined, null]]); expect(keys({ art: "falt" }).map((x) => x[0])).toEqual(["streifen", "falt"]); expect(keys({ antrieb: "motor" }).map((x) => x[0])).toEqual(["streifen", "schiene"]);
    expect(curtainLines({ ...CURTAIN, art: "tor" }, art, {})[0].options.map((a) => a.no)).toEqual(["T20"]); expect(keys({ art: "tor", b: 2300 })).toEqual([["tor", "T25", 1]]); const T = (name: string) => [A(name, "k-tor", "2500 × 2500 mm")].map((a) => ({ ...a, name })), hit = (name: string, o: Partial<typeof CURTAIN>) => curtainLines({ ...CURTAIN, art: "tor", ...o }, T(name), {})[0].options.length;
    expect(hit("Pendeltor einflügelig PVC 5 mm, 2500 × 2500 mm", {})).toBe(0); expect(hit("Pendeltor einflügelig PVC 5 mm", { fluegel: 1, blatt: 5 })).toBe(1); expect(hit("Pendeltor 2-flügelig, 10 mm", { blatt: 10 })).toBe(1); expect(hit("Pendeltor 2-flügelig, 10 mm", { blatt: 7 })).toBe(0); expect(hit("Pendeltor bis 2500 × 2500 mm", { fluegel: 1 })).toBe(1);
    expect(foldSizes([[100, 2]])).toEqual([[300, 3], [400, 4]]); expect(foldSizes([[100, 2], [200, 2]])).toEqual([[200, 2]]);
    expect(keys({ art: "tor", b: 2600 })).toEqual([["tor", undefined, null]]); expect(keys({ kalt: true })[0]).toEqual(["streifen", undefined, null]);
    expect(curtainText({ ...CURTAIN, art: "schiebe", lage: "in", b: 2000 }).hints[1]).toMatch(/Offen bleiben 9\d.cm frei/);
  });
});
describe("Vorschläge beim Hochladen", () => it("erkennt Maße in der Bezeichnung", () => {
  expect(guess("Lagerregal 1200x500x1800 mm, verzinkt")).toEqual({ use: "k-regal", size: "1200 × 500 × 1800 mm" }); expect(guess("Fachboden für Regal 1200 x 500 mm")).toEqual({ use: "k-boden", size: "1200 × 500 mm" }); expect(guess("Kühltürscharnier steigend bis 80 kg")).toEqual({ use: "k-scharnier", size: "80 kg" }); expect(guess("PVC-Streifen 200 x 2 mm, Rolle 50 m")).toEqual({ use: "k-streifen", size: "200 × 2 mm" }); expect(guess("Pendeltor PVC 2500 x 2500 mm")).toEqual({ use: "k-tor", size: "2500 × 2500 mm" }); expect(guess("Laufschiene für Streifenvorhang 3 m").use).toBe("k-lauf"); expect(guess("Regalbeschriftung")).toEqual({ use: "", size: "" });
}));
import raw from "./fixtures/eigener-konfigurator.json";
describe("Eigene Konfiguratoren", () => {
  const d = raw as unknown as Eigen, f = (s: string, e: Record<string, number | string> = {}) => formula(s)(new Map(Object.entries(e)));
  it("rechnet wie gewohnt", () => { expect(f("2 + 3 * 4 - 6 / 2")).toBe(11); expect(f("10 - 3 - 2")).toBe(5); expect(f("-(2 - 5) * 2")).toBe(6); expect(f('a == "x" && b >= 2 ? 1 : 0', { a: "x", b: 2 })).toBe(1); expect(f("auf(7 / 2) + max(1, 5, 3)")).toBe(9); expect(f("a > 5 ? 1 : a > 2 ? 2 : 3", { a: 3 })).toBe(2); });
  it("führt nie fremden Programmcode aus", () => { for (const s of ["constructor", "alert(1)", "a.b", "a[0]", "x = 1", "1; 2", "`a`", "constructor(1)", "", "1 +", "(1"]) expect(() => f(s, { a: 1 }), s).toThrow(); expect(() => f("1 / 0")).toThrow(); expect(() => f(`${"(".repeat(200)}1${")".repeat(200)}`)).toThrow(); });
  it("Beispiel: Liste, Artikel, Regeln und Körper", () => {
    expect(problems(d)).toEqual([]); const art = [A("WB-buche", "", "", "Meter", 1), A("WB-FUSS", "", "")], v = solve(d, startOf(d), art); expect(v.lines.map((l) => [l.text, l.need, l.article?.no, l.packs])).toEqual([["Arbeitsplatte Buche, 2.000 mm", "2 m", "WB-buche", 2], ["Fußgestell, 850 mm hoch", "2 Stück", "WB-FUSS", 2], ["Schubladenblock mit 3 Schubladen", "1 Stück", undefined, null]]);
    const g = solve(d, { ...startOf(d), b: 2400, schub: 0 }, art); expect(g.hints).toHaveLength(2); expect(g.felder.has("schloss")).toBe(false); expect(g.lines).toHaveLength(2); expect(g.shapes.length).toBeLessThan(v.shapes.length + 2); expect(unknownNos(d, art)).toEqual(["WB-stahl", "WB-SCHLOSS"]);
    expect(valuesFor(d, { b: 99999, platte: "stahl", schub: 4 })).toMatchObject({ b: 2000, platte: "stahl", schub: 3 });
  });
  it("findet Fehler, bevor ein Kunde sie sieht", () => { expect(problems(null)).toHaveLength(1); expect(problems({ ...d, zeilen: [{ name: "x", menge: "b / schub", einheit: "Stück" }] })).toEqual(["keine Zahl"]); expect(problems({ ...d, hinweise: [{ text: "{fehlt}" }] })).toEqual(["Unbekannt: fehlt"]); expect(problems({ ...d, koerper: [{ ...d.koerper[0], mal: "b", wenn: undefined }] })[0]).toMatch(/Zu viele/); });
});
