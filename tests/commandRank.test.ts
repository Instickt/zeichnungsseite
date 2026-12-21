import { describe, expect, it } from "vitest";
import { commandRank } from "../src/ribbon";

describe("Befehlssuche: Reihenfolge", () => {
  const hole = { label: "Bohrung", hint: "Bearbeitungen · Bohrung (B)" };
  it("Name am Anfang vor Name enthält vor Hinweis", () => {
    expect(commandRank("bohr", hole, "3D-CAD")).toBe(0);
    expect(commandRank("rung", hole, "3D-CAD")).toBe(1);
    expect(commandRank("bearbeit", hole, "3D-CAD")).toBe(2);
    expect(commandRank("kanal", hole, "3D-CAD")).toBe(-1);
  });
  it("Bereichsname zeigt den ganzen Bereich, aber nur von vorn", () => {
    expect(commandRank("3d", hole, "3D-CAD")).toBe(3);
    expect(commandRank("zeichnung", hole, "2D-Zeichnung")).toBe(-1);
  });
  it("Befehl und Bereich zusammen", () => {
    expect(commandRank("bohrung 3d", hole, "3D-CAD")).toBe(2);
    expect(commandRank("bohrung 3d", hole, "2D-Zeichnung")).toBe(-1);
  });
});
