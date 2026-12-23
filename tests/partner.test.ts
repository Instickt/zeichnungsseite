import { describe, expect, it } from "vitest";
import { sample, type Article } from "../src/partner/config";
import { guess, importFile, readCsv } from "../src/partner/importer";
import { offerOf, orderLines, packText, rollsFor, search } from "../src/partner/match";
import type { Need, What } from "../src/shop/needs";
import { emptyPlanProject, type Device } from "../src/plan/model";
import { makeDevice } from "../src/plan/elements";
import { needsOf } from "../src/shop/needs";
import { parsePlan } from "../src/plan/storage";

const need = (what: What | null, qty: number | null, pieces: number[] = [], unit: "m" | "Stk" = "m"): Need => ({ key: JSON.stringify(what), text: "Leitung", spec: "", unit, qty, pieces, split: false, what, open: "" });
const PAIR: What = { type: "pair", liquid: { inch: "1/4" }, suction: { inch: "3/8" } }, A = sample().articles;
const art = (no: string, use: string, size: string, pack: string, per: number): Article => ({ no, name: no, group: "", use, size, pack, per, show: true });

describe("Bestellliste eines Lieferanten", () => {
  it("rundet auf ganze Rollen auf und nennt den Rest", () => {
    const [l] = orderLines([need(PAIR, 20.5, [10500, 10000])], A, {}, {}).lines;
    expect(l.packs).toBe(2); expect(l.rest).toBeCloseTo(19.5); expect(packText(l)).toBe("2 × Rolle 20 m");
  });
  it("nimmt bei genau passender Länge keine Rolle zu viel", () => { expect(orderLines([need(PAIR, 20, [20000])], A, {}, {}).lines[0].packs).toBe(1); });
  it("teilt Rollen so auf, dass jede Strecke aus einem Stück kommt", () => {
    expect(rollsFor([15000, 15000], 25000)).toEqual({ n: 2, joints: 0 }); expect(rollsFor([15000, 10000, 12000, 13000], 25000)).toEqual({ n: 2, joints: 0 });
    const [l] = orderLines([need(PAIR, 30, [30000])], A, {}, {}).lines; expect(l.packs).toBe(2); expect(l.note).toMatch(/länger als 20 m/);
  });
  it("zählt Konsolen je gewählter Ausführung, jedes Gerät einzeln", () => {
    const list = [art("S4", "boden", "", "Stück", 0.5), art("S6", "boden", "", "Stück", 0.5)], p = emptyPlanProject();
    const ag = (no?: string): Device => ({ ...makeDevice({ x: 0, y: 0 }, "aussengeraet", ""), mount: "boden", ...(no ? { mountItem: { no, name: no } } : {}) });
    p.pages[0].elements.push(ag("S4"), ag("S6"), ag("S6"), ag(), ag("weg"));
    const back = parsePlan(JSON.stringify({ format: "zeichnungsseite-planung", version: 1, project: p })).project, lines = orderLines(needsOf(back).items, list, {}, {}).lines;
    expect(lines.map((l) => `${l.article?.no ?? "offen"} ${l.packs}`).sort()).toEqual(["S4 2", "S6 4", "offen null", "offen null"]); // ohne Wahl oder nicht mehr im Angebot: offen
  });
  it("verschweißt bei Stangenware keine Reste", () => { expect(orderLines([need({ type: "cold", size: { d: 28 } }, 9, [3000, 3000, 3000])], [art("K", "cold", "28 mm", "Stange 5 m", 5)], {}, {}).lines[0].packs).toBe(3); });
  it("erkennt metrische Paare, Bögen und den doppelten Bedarf an Sockeln", () => {
    const l = orderLines([need({ type: "pair", liquid: { d: 6 }, suction: { d: 10 } }, 5, [5000]), need({ type: "part", part: "bogen", line: "kaelte", angle: 90, size: { inch: "1 1/8" }, material: null }, 3, [], "Stk"), need({ type: "bracket", mount: "boden" }, 2, [], "Stk")],
      [art("MD", "pair", "6 mm + 10 mm", "Ring 25 m", 25), art("ZB", "bogen", '90° 1 1/8"', "Stück", 1), art("RF", "boden", "", "Stück", 0.5)], {}, {}).lines;
    expect(l.map((x) => [x.article?.no, x.packs])).toEqual([["MD", 1], ["ZB", 3], ["RF", 4]]);
  });
  it("lässt die Bauart offen, wenn es mehrere Pumpen gibt", () => {
    const l = orderLines([need({ type: "pump" }, 1, [], "Stk")], [art("P1", "pump", "", "Stück", 1), art("P2", "pump", "", "Stück", 1)], {}, {}).lines[0];
    expect(l.article).toBeNull(); expect(packText(l)).toBe("offen");
  });
  it("lässt offene Länge offen", () => { expect(orderLines([need({ type: "drain", size: { d: 20 } }, null)], A, {}, {}).lines[0].packs).toBeNull(); });
  it("übernimmt gewählten Artikel und eigene Menge", () => {
    const [l] = orderLines([need(PAIR, 10, [10000])], A, { 'pair|1/4" + 3/8"': "10-1438-25" }, { [JSON.stringify(PAIR)]: 3 }).lines;
    expect(l.article?.no).toBe("10-1438-25"); expect(l.packs).toBe(3);
  });
  it("bestellt nichts, was es dort nicht gibt oder ausgeblendet ist", () => {
    const hidden = A.map((a) => ({ ...a, show: false }));
    expect(orderLines([need({ type: "drain", size: { d: 20 } }, 5, [5000])], hidden, {}, {})).toMatchObject({ lines: [], other: [{ qty: 5 }] });
    expect(orderLines([need({ type: "cold", size: { inch: "7/8" } }, 5, [5000])], A, {}, {}).lines).toHaveLength(0);
  });
  it("bietet beim Zeichnen nur Größen an, für die es Artikel gibt", () => {
    const o = offerOf(A); expect(o.pairs.map((p) => `${p.fluessig}+${p.saug}`)).toEqual(['1/4"+3/8"', '1/4"+1/2"', '3/8"+5/8"']); expect(o.boxes).toEqual([{ w: 80, h: 60 }]); expect(o.drain).toEqual(["20 mm"]); expect(o.cold).toEqual([]);
  });
  it("bleibt mit dem Plan gespeichert", () => {
    const p = emptyPlanProject(); p.order = { choice: { a: "b" }, amount: { x: 2 }, extra: [{ no: "KM-006", n: 3 }] };
    expect(parsePlan(JSON.stringify({ project: p, assets: {}, format: p.format, version: p.version })).project.order).toEqual(p.order);
  });
});
describe("Artikelsuche und Einlesen", () => {
  it("findet Größen genau und nicht als Teil einer anderen", () => {
    const l = [art('Muffe 5/8"', "", "", "", 1), art("Bogen 10 mm", "", "", "", 1), art("Bogen 100 mm", "", "", "", 1)];
    expect(search(l, "muffe 5/8").map((a) => a.no)).toEqual(['Muffe 5/8"']); expect(search([art('Muffe 1 3/8"', "", "", "", 1), ...l], "3/8")).toEqual([]); expect(search([art('Muffe 1 3/8"', "", "", "", 1)], '1 3/8"')).toHaveLength(1); expect(search(l, "bogen 10").map((a) => a.no)).toEqual(["Bogen 10 mm"]);
  });
  it("schlägt vor, wozu ein Artikel gehört", () => {
    expect(guess('Duo-Kupferrohr isoliert, Kältemittelleitung 1/4" x 0,8 + 3/8" x 0,8 mm')).toEqual({ use: "pair", size: '1/4" + 3/8"' });
    expect(guess("Duo-Kupferrohr isoliert, Kältemittelleitung 6/10 x 1,0 mm")).toEqual({ use: "pair", size: "6 mm + 10 mm" });
    expect(guess('Kupfer Bogen 90° ACR, 1 1/8" i/i')).toEqual({ use: "bogen", size: '90° 1 1/8"' }); expect(guess("Kupfer Muffe, 22 mm i/i")).toEqual({ use: "verbinder", size: "22 mm" });
    expect(guess("Kupfer Reduziermuffe 54 x 28 mm i/i").use).toBe(""); expect(guess("Edelstahl-Auffangwanne 320 x 900 mm").use).toBe("");
  });
  it("liest eine Liste aus Excel", () => {
    const l = readCsv('Artikelnummer;Bezeichnung;Einheit\r\n1;"Kältemittelleitung isoliert 1/4"" + 3/8""";Rolle 25 m\r\n2;Kondensatschlauch 16 mm;Rolle 30 m\r\n1;doppelt;x\r\n');
    expect(l).toHaveLength(2); expect(l[1]).toMatchObject({ no: "2", use: "drain", size: "16 mm", per: 30 });
    expect(() => readCsv("a;b\n1;2")).toThrow(/Artikelnummer/);
  });
  it("übernimmt aus einer Lieferantendatei nur sichere Bilder und behält die Kunden", async () => {
    const s = sample(), n = s.clients.length, f = new File([JSON.stringify({ format: "lieferant-1", name: "Test", short: "T", color: "#123456", logo: "javascript:alert(1)", pics: { a: "data:image/svg+xml,<svg/>" }, articles: [{ no: "1", name: "Rohr", use: "quatsch" }] })], "x.json");
    await importFile(f, s); expect(s).toMatchObject({ name: "Test", logo: "", pics: {}, articles: [{ no: "1", use: "", per: 1 }] }); expect(s.clients).toHaveLength(n);
  });
});
