import { describe, expect, it } from "vitest";
import { formatLength, fromMm, parseLength, toMm } from "../src/units";

describe("Einheiten", () => {
  it("rechnet exakt zwischen mm, cm und Zoll um", () => {
    expect(toMm(1, "in")).toBe(25.4);
    expect(toMm(2.5, "cm")).toBe(25);
    expect(fromMm(50.8, "in")).toBeCloseTo(2, 12);
  });

  it("liest Eingaben mit Komma, Punkt und Einheit", () => {
    expect(parseLength("12,5", "mm")).toEqual({ ok: true, mm: 12.5 });
    expect(parseLength("1.2 cm", "mm")).toEqual({ ok: true, mm: 12 });
    expect(parseLength("2in", "mm")).toEqual({ ok: true, mm: 50.8 });
    expect(parseLength("3", "cm")).toEqual({ ok: true, mm: 30 });
    expect(parseLength(",5", "mm")).toEqual({ ok: true, mm: 0.5 });
  });

  it("lehnt ungültige Eingaben mit verständlicher Meldung ab", () => {
    const r = parseLength("zwölf", "mm");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("keine gültige Länge");
    expect(parseLength("", "mm").ok).toBe(false);
    expect(parseLength("12 m", "mm").ok).toBe(false); // Meter bewusst nicht unterstützt
  });

  it("formatiert mit deutschem Dezimalkomma", () => {
    expect(formatLength(12.5, "mm")).toBe("12,5 mm");
    expect(formatLength(10, "mm")).toBe("10 mm");
    expect(formatLength(25.4, "in")).toBe("1 in");
    expect(formatLength(125, "cm")).toBe("12,5 cm");
  });
});
