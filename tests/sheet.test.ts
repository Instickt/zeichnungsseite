import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole, type Project } from "../src/model";
import { buildSheet } from "../src/sheet";
import { drawingStatus, fingerprint } from "../src/status";

function plate(): Project {
  const p = emptyProject();
  p.meta = { title: "Halteplatte", material: "S235JR", thickness: 5, author: "M. B.", generalTolerance: "" };
  const c = makeContour([{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 50.8 }, { x: 0, y: 50.8 }], true);
  const h = makeHole({ x: 20, y: 25.4 }, 8.5);
  p.shapes.push(c, h);
  return p;
}
const texts = (p: Project) => buildSheet(p, "2026-12-13").primitives.filter((x) => x.t === "text").map((x) => (x as { text: string }).text);

describe("Zeichnungsblatt", () => {
  it("zeigt gezeichnete, unbestätigte Maße mit ≈ und markiert den Status", () => {
    const p = plate();
    const t = texts(p);
    expect(t).not.toContain("120");
    expect(t).toContain("≈120");
    expect(t).not.toContain("Ø8,5");
    expect(t).toContain("≈Ø8,5");
    expect(t.some((x) => x.includes("noch nicht bestätigt"))).toBe(true);
    expect(t.some((x) => x.includes("ANGABEN FEHLEN"))).toBe(true);
    expect(drawingStatus(p)).toBe("missing");
  });

  it("zeigt bestätigte Maße mit Dezimalkomma, ohne doppelte Bemaßung", () => {
    const p = plate();
    const c = p.shapes[0] as ReturnType<typeof makeContour>;
    c.edgeStatus = ["confirmed", "confirmed", "confirmed", "confirmed"];
    const h = p.shapes[1] as ReturnType<typeof makeHole>;
    h.diameterStatus = "confirmed";
    h.positionStatus = "confirmed";
    const t = texts(p);
    expect(t.filter((x) => x === "120")).toHaveLength(1); // obere Kante weggelassen
    expect(t.filter((x) => x === "50,8")).toHaveLength(1);
    expect(t).toContain("Ø8,5");
    expect(t).toContain("20"); // Lage x
    expect(t).toContain("25,4"); // Lage y
    expect(drawingStatus(p)).toBe("draft");
    expect(t.some((x) => x.includes("ENTWURF"))).toBe(true);
    expect(t).toContain("nicht angegeben"); // Allgemeintoleranz wird nicht erfunden
  });

  it("Prüfvermerk verfällt bei Änderung", () => {
    const p = plate();
    (p.shapes[0] as ReturnType<typeof makeContour>).edgeStatus = ["confirmed", "confirmed", "confirmed", "confirmed"];
    Object.assign(p.shapes[1], { diameterStatus: "confirmed", positionStatus: "confirmed" });
    p.review = { by: "Prüfer", date: "2026-12-13", fingerprint: fingerprint(p) };
    expect(drawingStatus(p)).toBe("reviewed");
    p.meta.material = "S355J2";
    expect(drawingStatus(p)).toBe("changed-after-review");
  });

  it("wählt automatisch einen passenden Maßstab", () => {
    const p = plate();
    expect(buildSheet(p, "x").scale).toBe(1);
    const big = emptyProject();
    big.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 900, y: 0 }, { x: 900, y: 400 }, { x: 0, y: 400 }], true));
    const s = buildSheet(big, "x");
    expect(s.scale).toBe(0.2);
    expect(s.scaleFits).toBe(true);
    big.sheet.scale = 1;
    expect(buildSheet(big, "x").scaleFits).toBe(false);
  });
});
