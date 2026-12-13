import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole, type Hole } from "../src/model";
import { findIssues, setHoleType, threadNominal } from "../src/measure";
import { buildSheet, fmtNum, holeCalloutLines } from "../src/sheet";
import { parseProject, serializeProject } from "../src/storage";

function plateWith(h: Hole) {
  const p = emptyProject();
  p.meta = { title: "P", material: "S235JR", thickness: 10, author: "", generalTolerance: "" };
  const c = makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }], true);
  c.edgeStatus = c.edgeStatus.map(() => "confirmed");
  h.diameterStatus = "confirmed";
  h.positionStatus = "confirmed";
  p.shapes.push(c, h);
  return p;
}
const missing = (p: ReturnType<typeof plateWith>) => findIssues(p, (mm) => `${mm}`).filter((i) => i.level === "missing").map((i) => i.text);
const all = (p: ReturnType<typeof plateWith>) => findIssues(p, (mm) => `${mm}`).map((i) => i.text).join("\n");

describe("Bohrungsarten", () => {
  it("Durchgangsbohrung braucht keine Tiefe", () => {
    expect(missing(plateWith(makeHole({ x: 20, y: 30 }, 9)))).toEqual([]);
  });

  it("Sackloch fragt nach der Tiefe und warnt bei Tiefe >= Dicke", () => {
    const h = makeHole({ x: 20, y: 30 }, 9, "user", { depthType: "blind", counterbore: false, thread: false });
    const p = plateWith(h);
    expect(missing(p)).toEqual(["Bohrung 1: Bohrtiefe des Sacklochs fehlt"]);
    h.depth = 12;
    expect(all(p)).toContain("nicht kleiner als die Plattendicke");
    h.depth = 6;
    expect(missing(p)).toEqual([]);
    expect(holeCalloutLines(h, fmtNum)).toEqual(["Ø9 tief 6"]);
  });

  it("Flachsenkung fragt Durchmesser und Tiefe ab, erfindet keine Werte", () => {
    const h = makeHole({ x: 20, y: 30 }, 9, "user", { depthType: "through", counterbore: true, thread: false });
    const p = plateWith(h);
    expect(missing(p)).toEqual(["Bohrung 1: Durchmesser der Flachsenkung fehlt", "Bohrung 1: Tiefe der Flachsenkung fehlt"]);
    expect(h.counterbore).toEqual({ diameter: null, depth: null });
    h.counterbore = { diameter: 8, depth: 5.4 };
    expect(all(p)).toContain("Flachsenkung muss größer sein");
    h.counterbore = { diameter: 15, depth: 9 };
    expect(missing(p)).toEqual([]);
    expect(holeCalloutLines(h, fmtNum)).toEqual(["Ø9", "Flachsenkung Ø15 tief 9"]);
  });

  it("Gewinde: Bezeichnung und (bei Sackloch) Gewindetiefe nötig, Kernloch kleiner als Nenndurchmesser", () => {
    const h = makeHole({ x: 20, y: 30 }, 6.8, "user", { depthType: "blind", counterbore: false, thread: true });
    h.depth = 8;
    const p = plateWith(h);
    expect(missing(p)).toEqual(["Bohrung 1: Gewindebezeichnung fehlt (z. B. M8)", "Bohrung 1: Gewindetiefe fehlt"]);
    h.thread = { designation: "M8", depth: 10 };
    expect(all(p)).toContain("Gewinde ist tiefer als die Bohrung");
    h.thread.depth = 6;
    h.diameter = 8;
    expect(all(p)).toContain("Kernlochdurchmesser muss kleiner sein");
    h.diameter = 6.8;
    expect(missing(p)).toEqual([]);
    expect(holeCalloutLines(h, fmtNum)).toEqual(["M8 Gewindetiefe 6", "Kernloch Ø6,8 tief 8"]);
    expect(all(p)).not.toContain("Warn");
  });

  it("erkennt metrische Gewindebezeichnungen", () => {
    expect(threadNominal("M8")).toBe(8);
    expect(threadNominal("m10x1,25")).toBe(10);
    expect(threadNominal("M 2,5")).toBe(2.5);
    expect(threadNominal("G1/4")).toBeNull();
    expect(threadNominal("")).toBeNull();
  });

  it("Art wechseln behält passende Werte", () => {
    const h = makeHole({ x: 0, y: 0 }, 9, "user", { depthType: "blind", counterbore: true, thread: false });
    h.depth = 5;
    h.counterbore = { diameter: 15, depth: 3 };
    setHoleType(h, { depthType: "through", counterbore: true, thread: true });
    expect(h.depth).toBeNull();
    expect(h.counterbore).toEqual({ diameter: 15, depth: 3 });
    expect(h.thread).toEqual({ designation: "", depth: null });
  });

  it("Blatt zeigt Gewinde-Dreiviertelkreis und Beschriftung; Datei speichert alles", () => {
    const h = makeHole({ x: 20, y: 30 }, 6.8, "user", { depthType: "through", counterbore: false, thread: true });
    h.thread = { designation: "M8", depth: null };
    const p = plateWith(h);
    const prim = buildSheet(p, "x").primitives;
    expect(prim.some((q) => q.t === "polyline")).toBe(true);
    const texts = prim.filter((q) => q.t === "text").map((q) => (q as { text: string }).text);
    expect(texts).toContain("M8 durchgehend");
    expect(texts).toContain("Kernloch Ø6,8");
    expect(parseProject(serializeProject(p))).toEqual(p);
  });

  it("ältere Projektdateien ohne Bohrungsart werden zu Durchgangsbohrungen", () => {
    const p = plateWith(makeHole({ x: 20, y: 30 }, 9));
    const raw = JSON.parse(serializeProject(p));
    for (const k of ["depthType", "depth", "counterbore", "thread"]) delete raw.shapes[1][k];
    const back = parseProject(JSON.stringify(raw)).shapes[1] as Hole;
    expect(back.depthType).toBe("through");
    expect(back.counterbore).toBeNull();
    expect(back.thread).toBeNull();
  });
});

describe("Kegelsenkung", () => {
  it("fehlende Werte werden gemeldet, nichts ergänzt; Beschriftung und Speichern", () => {
    const p = emptyProject();
    p.meta.thickness = 10;
    p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 40 }, { x: 0, y: 40 }], true));
    const h = makeHole({ x: 20, y: 20 }, 9);
    p.shapes.push(h);
    setHoleType(h, { depthType: "through", counterbore: true, countersink: true, thread: false });
    expect(h.counterbore).toBeNull();
    expect(h.countersink).toEqual({ diameter: null, angle: null });
    const texts = findIssues(p, (mm) => `${mm}`).map((i) => i.text).join(" | ");
    expect(texts).toMatch(/Durchmesser der Kegelsenkung fehlt/);
    expect(texts).toMatch(/Senkwinkel der Kegelsenkung fehlt/);
    h.countersink = { diameter: 18, angle: 90 };
    h.diameterStatus = "confirmed";
    expect(holeCalloutLines(h, fmtNum).join(" ")).toContain("Kegelsenkung Ø18 × 90°");
    const back = parseProject(serializeProject(p)).shapes.find((s) => s.kind === "hole") as Hole;
    expect(back.countersink).toEqual({ diameter: 18, angle: 90 });
    expect(buildSheet(p, "x").primitives.length).toBeGreaterThan(0);
  });
});
