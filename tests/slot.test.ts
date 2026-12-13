import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeSlot, slotLength } from "../src/model";
import { findIssues } from "../src/measure";
import { setSlotLength, setSlotWidth, slotCalloutLines, slotOutline } from "../src/slot";
import { parseProject, serializeProject } from "../src/storage";

describe("Nut mit runden Enden", () => {
  it("Startpunkt ist immer das linke Ende", () => {
    const s = makeSlot({ x: 50, y: 10 }, { x: 20, y: 10 }, 8);
    expect(s.start).toEqual({ x: 20, y: 10 });
  });
  it("Länge und Breite setzen", () => {
    const s = makeSlot({ x: 0, y: 0 }, { x: 30, y: 0 }, 8);
    expect(slotLength(s)).toBe(38);
    expect(setSlotLength(s, 40)).toBeNull();
    expect(s.end).toEqual({ x: 32, y: 0 });
    expect(setSlotWidth(s, 10)).toBeNull(); // Gesamtlänge bleibt 40
    expect(slotLength(s)).toBeCloseTo(40);
    expect(setSlotLength(s, 9)).not.toBeNull();
    const xs = slotOutline(s).map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(-5);
    expect(Math.max(...xs)).toBeCloseTo(35);
  });
  it("Beschriftung nur aus bestätigten Werten", () => {
    const s = makeSlot({ x: 0, y: 0 }, { x: 30, y: 0 }, 8, "blind");
    expect(slotCalloutLines(s, String)).toEqual([]);
    setSlotWidth(s, 8);
    expect(slotCalloutLines(s, String)).toEqual(["Nut Breite 8"]);
    s.depth = 3;
    setSlotLength(s, 40);
    expect(slotCalloutLines(s, String)).toEqual(["Nut Breite 8 × Länge 40", "tief 3"]);
  });
  it("Prüfungen und Speichern", () => {
    const p = emptyProject();
    p.meta.thickness = 5;
    p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], true));
    const s = makeSlot({ x: 90, y: 10 }, { x: 120, y: 10 }, 8, "blind");
    p.shapes.push(s);
    const t = findIssues(p, String).map((i) => i.text);
    expect(t).toContain("Nut 1: Nuttiefe fehlt");
    expect(t).toContain("Nut 1 ragt über die Außenkontur hinaus");
    const back = parseProject(serializeProject(p));
    expect(back.shapes[1]).toEqual(s);
  });
});
