import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeNotch } from "../src/model";
import { outline } from "../src/corners";
import { findIssues } from "../src/measure";
import { cutOutline, notchCalloutLines, notchRect, partBox } from "../src/notch";
import { parseProject, serializeProject } from "../src/storage";

const rect = () => makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], true);

describe("Offene Nut", () => {
  it("Rechteck je Rand", () => {
    const b = partBox(rect());
    expect(notchRect(b, makeNotch("bottom", 40, 10, 20))).toEqual({ x0: 40, x1: 50, y0: 0, y1: 20 });
    expect(notchRect(b, makeNotch("right", 5, 10, 15))).toEqual({ x0: 85, x1: 100, y0: 5, y1: 15 });
  });
  it("durchgehende Nut wird aus der Kontur ausgeschnitten, Nut mit Tiefe nicht", () => {
    const c = rect();
    const o = outline(c);
    const cut = cutOutline(o, partBox(c), [makeNotch("bottom", 40, 10, 20)]);
    expect(cut.pts).toHaveLength(8);
    expect(cut.pts).toContainEqual({ x: 40, y: 20 });
    expect(cutOutline(o, partBox(c), [makeNotch("bottom", 40, 10, 20, "blind")]).pts).toHaveLength(4);
  });
  it("Beschriftung, Prüfungen, Speichern", () => {
    const n = makeNotch("bottom", 40, 10, 60, "blind");
    expect(notchCalloutLines(n, String)).toEqual([]);
    n.widthStatus = "confirmed";
    expect(notchCalloutLines(n, String)).toEqual(["offene Nut Breite 10"]);
    const p = emptyProject();
    p.shapes.push(rect(), n);
    const t = findIssues(p, String).map((i) => i.text);
    expect(t).toContain("Offene Nut 1: Nuttiefe fehlt");
    expect(t).toContain("Offene Nut 1 ist so lang, dass sie das Teil durchtrennt");
    expect(parseProject(serializeProject(p)).shapes[1]).toEqual(n);
  });
});
