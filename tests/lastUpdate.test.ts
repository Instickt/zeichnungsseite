import { describe, expect, it } from "vitest";
import { firstSentence, nextState } from "../src/home/lastUpdate";
import { bytes } from "../src/home/recentFiles";
import { NEWS } from "../src/home/news";

describe("Letztes Update (Windows-Programm)", () => {
  const first = nextState(null, "a", ["C", "B", "A"], ["C"], 1);
  it("zeigt beim ersten Start die neuesten Einträge", () => { expect(first.shown).toEqual(["C"]); });
  it("ändert sich ohne Update nicht", () => { expect(nextState(first, "a", ["D", "C"], [], 2)).toBe(first); });
  it("zeigt nach einem Update nur, was dazukam", () => { expect(nextState(first, "b", ["E", "D", "C", "B", "A"], [], 2)).toMatchObject({ version: "b", at: 2, shown: ["E", "D"], quiet: false }); });
  it("behält ohne neue Einträge die vorigen, aber mit neuem Datum", () => { expect(nextState(first, "b", ["C", "B", "A"], [], 2)).toMatchObject({ at: 2, shown: ["C"], quiet: true }); });
});

it("nimmt den ersten Satz, auch mit Abkürzungen", () => {
  expect(firstSentence("Maße, z. B. Höhe, stehen am Teil. Mehr dazu später.")).toBe("Maße, z. B. Höhe, stehen am Teil.");
  for (const n of NEWS) expect(firstSentence(n.text).length).toBeGreaterThan(10);
});

it("schreibt Größen lesbar", () => { expect([bytes(312), bytes(2048), bytes(1.5 * 1024 ** 2), bytes(312 * 1024 ** 3)]).toEqual(["312 Byte", "2 KB", "1,5 MB", "312 GB"]); });
