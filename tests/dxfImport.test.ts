import { describe, expect, it } from "vitest";
import { parseDxf, summaryText, DxfImportError } from "../src/dxfImport";
import type { Contour, Hole, Slot } from "../src/model";

const pair = (c: number | string, v: number | string) => `${c}\n${v}\n`;
function dxf(entities: string, units = 4): string {
  return pair(0, "SECTION") + pair(2, "HEADER") + pair(9, "$INSUNITS") + pair(70, units) + pair(0, "ENDSEC") +
    pair(0, "SECTION") + pair(2, "ENTITIES") + entities + pair(0, "ENDSEC") + pair(0, "EOF");
}
const line = (x1: number, y1: number, x2: number, y2: number, lt = "", layer = "0") =>
  pair(0, "LINE") + pair(8, layer) + (lt ? pair(6, lt) : "") + pair(10, x1) + pair(20, y1) + pair(30, 0) + pair(11, x2) + pair(21, y2) + pair(31, 0);
const circle = (x: number, y: number, r: number) => pair(0, "CIRCLE") + pair(8, "0") + pair(10, x) + pair(20, y) + pair(30, 0) + pair(40, r);
const arc = (x: number, y: number, r: number, a0: number, a1: number) => pair(0, "ARC") + pair(8, "0") + pair(10, x) + pair(20, y) + pair(30, 0) + pair(40, r) + pair(50, a0) + pair(51, a1);
const lw = (pts: [number, number, number?][], closed: boolean) =>
  pair(0, "LWPOLYLINE") + pair(8, "0") + pair(90, pts.length) + pair(70, closed ? 1 : 0) + pts.map(([x, y, b]) => pair(10, x) + pair(20, y) + (b ? pair(42, b) : "")).join("");
const text = (s: string) => pair(0, "TEXT") + pair(8, "0") + pair(10, 0) + pair(20, 0) + pair(40, 3) + pair(1, s);

describe("DXF-Import", () => {
  it("Platte mit Radien (Polylinie mit Bögen), Bohrungen, Langloch, Mittellinie; Text ausgelassen", () => {
    const b = Math.tan(Math.PI / 8); // 90°-Bogen
    const outer = lw([[5, 0], [95, 0, b], [100, 5], [100, 55, b], [95, 60], [5, 60, b], [0, 55], [0, 5, b]], true);
    // Langloch Mitten (30,30)–(50,30), Breite 8
    const slot = line(30, 26, 50, 26) + arc(50, 30, 4, -90, 90) + line(50, 34, 30, 34) + arc(30, 30, 4, 90, 270);
    const r = parseDxf(dxf(outer + circle(10, 10, 4.5) + circle(90, 10, 4.5) + circle(90, 50, 4.5) + slot + line(-5, 30, 105, 30, "CENTER") + text("Hallo")), "Testteil");
    const cs = r.project.shapes.filter((s): s is Contour => s.kind === "contour");
    expect(cs).toHaveLength(1);
    expect(cs[0].closed).toBe(true);
    expect(cs[0].points).toHaveLength(4);
    expect(cs[0].corners?.every((c) => c?.type === "radius" && c.size === 5)).toBe(true);
    const corners = cs[0].points.map((p) => `${p.x},${p.y}`).sort();
    expect(corners).toEqual(["0,0", "0,60", "100,0", "100,60"]);
    const holes = r.project.shapes.filter((s): s is Hole => s.kind === "hole");
    expect(holes.map((h) => h.diameter)).toEqual([9, 9, 9]);
    expect(holes.every((h) => h.depthType === "through" && h.diameterStatus === "confirmed")).toBe(true);
    const slots = r.project.shapes.filter((s): s is Slot => s.kind === "slot");
    expect(slots).toHaveLength(1);
    expect(slots[0].width).toBe(8);
    expect([slots[0].start, slots[0].end]).toEqual([{ x: 30, y: 30 }, { x: 50, y: 30 }]);
    expect(r.project.lines).toHaveLength(1);
    expect(r.project.meta.thickness).toBeNull();
    expect(r.summary.skipped.Texte).toBe(1);
    expect(summaryText(r.summary)).toMatch(/1 Kontur, 3 Bohrungen, 1 Langloch, 4 Eckenradien, 1 Mittellinie/);
    expect(r.summary.notes.join(" ")).toMatch(/Materialstärke/);
  });

  it("Einzelne Linien und Bögen werden zu einer Kontur verkettet, Zoll wird umgerechnet", () => {
    const e = line(0, 0, 4, 0) + line(4, 0, 4, 1) + arc(3, 1, 1, 0, 90) + line(3, 2, 0, 2) + line(0, 0, 0, 2);
    const r = parseDxf(dxf(e, 1));
    const c = r.project.shapes.find((s): s is Contour => s.kind === "contour")!;
    expect(c.closed).toBe(true);
    expect(c.points.map((p) => `${p.x},${p.y}`).sort()).toEqual(["0,0", "0,50.8", "101.6,0", "101.6,50.8"]);
    expect(c.corners?.filter(Boolean)).toEqual([{ type: "radius", size: 25.4 }]);
    expect(r.summary.notes.join(" ")).toMatch(/Zoll/);
  });

  it("Konzentrische Kreise ergeben eine Bohrung mit Prüfhinweis; ohne Einheit Hinweis", () => {
    const r = parseDxf(dxf(lw([[0, 0], [50, 0], [50, 50], [0, 50]], true) + circle(25, 25, 3.3) + circle(25, 25, 5.5), 0));
    const holes = r.project.shapes.filter((s): s is Hole => s.kind === "hole");
    expect(holes).toHaveLength(1);
    expect(holes[0].diameter).toBe(6.6);
    expect(holes[0].note).toMatch(/Ø 11 mm/);
    expect(r.summary.notes.join(" ")).toMatch(/keine Einheit/);
  });

  it("DWG und Leeres werden verständlich abgelehnt", () => {
    expect(() => parseDxf("AC1032\u0000\u0000binär")).toThrow(DxfImportError);
    expect(() => parseDxf("AC1032")).toThrow(/als DXF speichern/);
    expect(() => parseDxf(dxf(text("nur Text")))).toThrow(/keine Linien/);
  });
});
