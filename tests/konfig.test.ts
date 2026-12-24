import { describe, expect, it } from "vitest";
import { CURTAIN, DOOR0, ROOM, curtain, curtainLines, doorLoad, fill, hingeLines, place, rackLines, rackSizes, stripFor, stripSizes, type Room } from "../src/konfig/kern";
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
describe("Vorschläge beim Hochladen", () => it("erkennt Maße in der Bezeichnung", () => {
  expect(guess("Lagerregal 1200x500x1800 mm, verzinkt")).toEqual({ use: "k-regal", size: "1200 × 500 × 1800 mm" }); expect(guess("Fachboden für Regal 1200 x 500 mm")).toEqual({ use: "k-boden", size: "1200 × 500 mm" }); expect(guess("Kühltürscharnier steigend bis 80 kg")).toEqual({ use: "k-scharnier", size: "80 kg" }); expect(guess("PVC-Streifen 200 x 2 mm, Rolle 50 m")).toEqual({ use: "k-streifen", size: "200 × 2 mm" }); expect(guess("Regalbeschriftung")).toEqual({ use: "", size: "" });
}));
