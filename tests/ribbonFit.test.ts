import { describe, expect, it } from "vitest";
import { SMALLEST, fitFactor, foldOrder } from "../src/ribbonFit";

describe("Menüband passt in die Fensterbreite", () => {
  it("bleibt gleich groß, wenn der Platz reicht", () => {
    expect(fitFactor(1366, 1200)).toBe(1);
    expect(fitFactor(1366, 1367)).toBe(1);
  });
  it("wird so viel kleiner, dass der letzte Knopf hineinpasst", () => {
    for (const [room, need] of [[1536, 1710], [1366, 1482], [1280, 1400]]) {
      const f = fitFactor(room, need);
      expect(need * f).toBeLessThanOrEqual(room);
      expect(f).toBeGreaterThan(SMALLEST);
    }
  });
  it("wird nie unlesbar klein", () => expect(fitFactor(900, 1700)).toBe(SMALLEST));
  it("klappt seltene Gruppen zuerst zu, nie die mit dem Hauptknopf oder nur einem Knopf", () => {
    const g = (name: string, buttons: number, fold?: number, main = false) => ({ name, buttons, fold, main });
    expect(foldOrder([g("Datei", 4, 2), g("Zeichnen", 7), g("Löschen", 1), g("Prüfen", 2, 1), g("Mehr", 3), g("Ausgabe", 8, undefined, true)]).map((x) => x.name)).toEqual(["Prüfen", "Datei", "Mehr", "Zeichnen"]);
  });
});
