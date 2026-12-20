import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC, measureShapeVolumeProperties } from "replicad";
import { emptyProject, makeContour, makeHole, makeShaftSegment, makeDiscBore, makeHoleCircle, type Project } from "../src/model";
import { baseFromProject } from "../src/cad/base";
import { buildModel, setBuildOC } from "../src/cad/build";
import { emptyModel3D, makeFeature, type Model3D } from "../src/cad/model3d";

beforeAll(async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(oc as never);
  setBuildOC(oc);
}, 60000);

const run = (p: Project, m: Model3D) => {
  const b = baseFromProject(p);
  return buildModel(m, b.spec, p.meta.thickness ? { dicke: p.meta.thickness } : {}, b.warnings, b.missing);
};
const vol = (r: ReturnType<typeof run>) => measureShapeVolumeProperties(r.shape!).volume;

function grundplatte(): Project {
  const p = emptyProject();
  p.meta.thickness = 15;
  const c = makeContour([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }], true);
  c.corners = [0, 1, 2, 3].map(() => ({ type: "radius" as const, size: 5 }));
  p.shapes.push(c);
  for (const [x, y] of [[15, 15], [185, 15], [15, 85], [185, 85]]) { const h = makeHole({ x, y }, 10); h.depthType = "through"; p.shapes.push(h); }
  return p;
}

describe("Testbauteil 1 – Grundplatte", () => {
  it("200 × 100 × 15, 4 × Ø10 durch, R5: Volumen exakt", () => {
    const r = run(grundplatte(), emptyModel3D("extrude"));
    expect(r.status.every((s) => s.ok)).toBe(true);
    const exp = 200 * 100 * 15 - 4 * Math.PI * 25 * 15 - 4 * (25 - Math.PI * 25 / 4) * 15;
    expect(vol(r)).toBeCloseTo(exp, 3);
    expect(r.shape!.boundingBox.bounds).toEqual([[0, 0, 0], [200, 100, 15]].map((a) => a.map((x) => expect.closeTo(x, 5))));
  });
  it("Maß ändern: Dicke 20 → Volumen passt sich an", () => {
    const p = grundplatte(); p.meta.thickness = 20;
    const r = run(p, emptyModel3D("extrude"));
    const exp = (200 * 100 - 4 * Math.PI * 25 - 4 * (25 - Math.PI * 25 / 4)) * 20;
    expect(vol(r)).toBeCloseTo(exp, 3);
  });
  it("fehlende Dicke: kein Körper, verständliche Meldung, nichts erfunden", () => {
    const p = grundplatte(); p.meta.thickness = null;
    const r = run(p, emptyModel3D("extrude"));
    expect(r.shape).toBeNull();
    expect(r.status[0].ok).toBe(false);
    expect(r.status[0].message).toContain("Dicke");
  });
  it("Tasche + Rechteckmuster aus Formeln, fehlerhafter Schritt zerstört das Modell nicht", () => {
    const m = emptyModel3D("extrude");
    m.parameters.push({ name: "rand", expr: "20" }, { name: "tiefe", expr: "dicke / 3" });
    const pocket = makeFeature("pocket", 1) as Extract<Model3D["features"][number], { type: "pocket" }>;
    Object.assign(pocket, { x: "60", y: "30", width: "80", length: "40", depth: "tiefe", radius: "5" });
    const bad = makeFeature("fillet", 1) as Extract<Model3D["features"][number], { type: "fillet" }>;
    bad.radius = "200"; bad.edges = "top";
    const hole = makeFeature("hole", 2) as Extract<Model3D["features"][number], { type: "hole" }>;
    Object.assign(hole, { x: "rand", y: "50", diameter: "8", depthType: "blind", depth: "10" });
    const pat = makeFeature("pattern", 1) as Extract<Model3D["features"][number], { type: "pattern" }>;
    Object.assign(pat, { source: hole.id, kind: "rect", countX: "2", countY: "1", dx: "160", dy: "" });
    m.features.push(pocket, bad, hole, pat);
    const r = run(grundplatte(), m);
    expect(r.status.map((s) => s.ok)).toEqual([true, true, false, true, true]);
    const base = 200 * 100 * 15 - 4 * Math.PI * 25 * 15 - 4 * (25 - Math.PI * 25 / 4) * 15;
    const pocketV = (80 * 40 - (4 - Math.PI) * 25) * 5;
    const tip = 4 / Math.tan((59 * Math.PI) / 180);
    const holeV = Math.PI * 16 * 10 + (Math.PI * 16 * tip) / 3;
    expect(vol(r)).toBeCloseTo(base - pocketV - 2 * holeV, 2);
    // Muster ohne Bezug -> Fehler mit Hinweis
    m.features = m.features.filter((f) => f.id !== hole.id);
    const r2 = run(grundplatte(), m);
    expect(r2.status.at(-1)!.ok).toBe(false);
    expect(r2.status.at(-1)!.message).toContain("Bezugsschritt");
  });
});

describe("Testbauteil 2 – Abgestufte Welle", () => {
  it("3 × 50 mm, Ø20/30/40, beidseitige Fasen, umlaufende Nut", () => {
    const p = emptyProject();
    p.part = "shaft";
    p.shaft.segments = [20, 30, 40].map((d) => { const s = makeShaftSegment(); s.diameter = d; s.length = 50; return s; });
    p.shaft.segments[0].chamferLeft = 1;
    p.shaft.segments[2].chamferRight = 1;
    const m = emptyModel3D("revolve");
    const g = makeFeature("groove", 1) as Extract<Model3D["features"][number], { type: "groove" }>;
    Object.assign(g, { x: "70", width: "3", depth: "1" });
    m.features.push(g);
    const r = run(p, m);
    expect(r.status.every((s) => s.ok)).toBe(true);
    const cyl = (d: number, l: number) => Math.PI * (d / 2) ** 2 * l;
    const cham = (R: number, c: number) => Math.PI * c * (R * R - (R - c) * (R - c)) - (Math.PI * c * c * (3 * R - 2 * c)) / 3 * 0; // nur grob
    void cham;
    const full = cyl(20, 50) + cyl(30, 50) + cyl(40, 50);
    // Fase 1×45°: Ring-Dreieck um die Achse (Pappus): A = 0,5 · c², Schwerpunktradius R − c/3
    const fase = (R: number) => 2 * Math.PI * (R - 1 / 3) * 0.5;
    const groove = Math.PI * (15 * 15 - 14 * 14) * 3;
    expect(vol(r)).toBeCloseTo(full - fase(10) - fase(20) - groove, 2);
    expect(r.shape!.boundingBox.bounds[1][0]).toBeCloseTo(150, 6);
  });
});

describe("Testbauteil 3 – Flansch", () => {
  it("Ø160 × 20, Bohrung Ø60, 6 × Ø12 auf LK 120", () => {
    const p = emptyProject();
    p.part = "disc";
    p.meta.thickness = 20;
    p.disc.outerDiameter = 160;
    p.disc.bore = makeDiscBore(); p.disc.bore.diameter = 60;
    const hc = makeHoleCircle(); hc.pcd = 120; hc.count = 6; hc.diameter = 12; hc.startAngle = 0;
    p.disc.holeCircles.push(hc);
    const r = run(p, emptyModel3D("extrude"));
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(vol(r)).toBeCloseTo(Math.PI * (80 * 80 - 30 * 30) * 20 - 6 * Math.PI * 36 * 20, 2);
  });
});

describe("Testbauteil 4 – Gehäuse", () => {
  it("150 × 100 × 60, Wand 3, oben offen, verrundet, seitliche Bohrungen", () => {
    const p = emptyProject();
    p.meta.thickness = 60;
    p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 100 }, { x: 0, y: 100 }], true));
    const m = emptyModel3D("extrude");
    const fil = makeFeature("fillet", 1) as Extract<Model3D["features"][number], { type: "fillet" }>;
    fil.radius = "8"; fil.edges = "vertical";
    const sh = makeFeature("shell", 1) as Extract<Model3D["features"][number], { type: "shell" }>;
    sh.thickness = "3";
    const h1 = makeFeature("hole", 1) as Extract<Model3D["features"][number], { type: "hole" }>;
    Object.assign(h1, { face: "front", x: "75", y: "30", diameter: "10", depthType: "blind", depth: "3" });
    const h2 = makeFeature("hole", 2) as Extract<Model3D["features"][number], { type: "hole" }>;
    Object.assign(h2, { face: "left", x: "50", y: "30", diameter: "8", depthType: "blind", depth: "3" });
    m.features.push(fil, sh, h1, h2);
    const r = run(p, m);
    expect(r.status.map((s) => [s.ok, s.message])).toEqual(m.features.map(() => [true, expect.any(String)]));
    const bb = r.shape!.boundingBox.bounds;
    expect(bb[1][0] - bb[0][0]).toBeCloseTo(150, 4);
    expect(bb[1][2] - bb[0][2]).toBeCloseTo(60, 4);
    // Wand 3 mm: Volumen deutlich kleiner als der Vollkörper, Bohrungen durch die Wand
    const v = vol(r);
    const outer = (150 * 100 - (4 - Math.PI) * 64) * 60;
    const inner = (144 * 94 - (4 - Math.PI) * 25) * 57;
    expect(v).toBeGreaterThan(outer - inner - 2 * Math.PI * 25 * 3 - 200);
    expect(v).toBeLessThan(outer - inner + 200);
    // Konstruktionsbaum: jede Fläche gehört genau einem Schritt; Bohrungen bekommen ihre Zylinderfläche
    const ff = r.featureFaces;
    const all = Object.values(ff).flat();
    expect(all.length).toBe(r.shape!.faces.length);
    expect(new Set(all).size).toBe(all.length);
    const facesOf = (id: string) => r.shape!.faces.filter((f: any) => (ff[id] ?? []).includes(f.hashCode));
    expect(facesOf(h1.id).some((f: any) => f.geomType === "CYLINDRE")).toBe(true);
    expect(facesOf(h2.id).some((f: any) => f.geomType === "CYLINDRE")).toBe(true);
    expect(facesOf(fil.id).length).toBeGreaterThanOrEqual(4);
    expect(facesOf(sh.id).length).toBeGreaterThanOrEqual(5);
    expect(facesOf(m.features[0].id).length).toBeGreaterThanOrEqual(5);
    // ohne die beiden Bohrungen: Unterschied = zwei Zylinder durch die 3-mm-Wand
    const m2 = { ...m, features: m.features.slice(0, 3) };
    const v2 = vol(run(p, m2));
    expect(v2 - v).toBeCloseTo(Math.PI * 25 * 3 + Math.PI * 16 * 3, 1);
  });
});

import { checkMesh, readSTL, writeSTL, STL_QUALITY } from "../src/cad/mesh";
import { importSTEP } from "replicad";
import { isValidSolid } from "../src/cad/build";

describe("Export: STL mit Netzprüfung, STEP mit erneuter Prüfung", () => {
  for (const [q, cfg] of Object.entries(STL_QUALITY)) {
    it(`STL ${q}: geschlossen, Normalen außen, keine Selbstüberschneidung, Volumen passt`, () => {
      const r = run(grundplatte(), emptyModel3D("extrude"));
      const mesh = r.shape!.mesh({ tolerance: cfg.tolerance, angularTolerance: cfg.angular });
      const c = checkMesh(mesh);
      expect(c.closed).toBe(true);
      expect(c.normalsOutward).toBe(true);
      expect(c.degenerate).toBe(0);
      expect(c.selfIntersectionChecked).toBe(true);
      expect(c.selfIntersections).toBe(0);
      expect(Math.abs(c.volume - vol(r)) / vol(r)).toBeLessThan(0.01);
      for (const binary of [true, false]) {
        const back = checkMesh(readSTL(writeSTL(mesh, { binary, scale: 1, name: "test" })));
        expect(back.triangles).toBe(c.triangles);
        expect(back.closed).toBe(true);
        expect(Math.abs(back.volume - c.volume) / c.volume).toBeLessThan(1e-5);
      }
    }, 60000);
  }
  it("Netzprüfung erkennt Löcher und falsche Normalen", () => {
    const tet = { vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], triangles: [0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2] };
    expect(checkMesh(tet).ok).toBe(true);
    expect(checkMesh({ ...tet, triangles: tet.triangles.slice(0, 9) }).boundaryEdges).toBe(3);
    const flipped = [...tet.triangles]; [flipped[0], flipped[1]] = [flipped[1], flipped[0]];
    expect(checkMesh({ ...tet, triangles: flipped }).flippedEdges).toBeGreaterThan(0);
  });
  it("STEP: exakter Körper, wieder eingelesen gleiches Volumen und gültig", async () => {
    const m = emptyModel3D("extrude");
    const r = run(grundplatte(), m);
    const blob = r.shape!.blobSTEP();
    const txt = await blob.text();
    expect(txt).toContain("CYLINDRICAL_SURFACE");
    expect(txt).toMatch(/AP242|AUTOMOTIVE_DESIGN|AP214/);
    const back = await importSTEP(blob);
    expect(isValidSolid(back as never)).toBe(true);
    expect(measureShapeVolumeProperties(back as never).volume).toBeCloseTo(vol(r), 2);
  }, 60000);
});

describe("Verrundung/Fase: nur echte Kanten", () => {
  const fil = (edges: "vertical" | "top", r: string) => {
    const m = emptyModel3D("extrude");
    const f = makeFeature("fillet", 1) as Extract<Model3D["features"][number], { type: "fillet" }>;
    f.radius = r; f.edges = edges;
    m.features.push(f);
    return m;
  };
  it("Platte mit R5-Ecken: senkrecht keine scharfen Kanten → verständliche Meldung", () => {
    const r = run(grundplatte(), fil("vertical", "2"));
    expect(r.status[1].ok).toBe(false);
    expect(r.status[1].message).toContain("Keine passenden scharfen Kanten");
  });
  it("Oberkanten R1 inkl. Bohrungsränder: gültig, Volumen kleiner", () => {
    const base = vol(run(grundplatte(), emptyModel3D("extrude")));
    const r = run(grundplatte(), fil("top", "1"));
    expect(r.status[1].ok).toBe(true);
    expect(r.status[1].message).toMatch(/\d+ Kanten/);
    expect(vol(r)).toBeLessThan(base);
  });
  it("zu großer Radius: Meldung ohne Kern-Fachbegriffe", () => {
    const r = run(grundplatte(), fil("top", "40"));
    expect(r.status[1].ok).toBe(false);
    expect(r.status[1].message).not.toMatch(/WebAssembly|object/);
  });
});

import { makeSketchShape, type SketchFeature } from "../src/cad/model3d";
describe("Skizze auf Fläche: Aufsetzen und Ausschneiden", () => {
  const sketch = (face: SketchFeature["face"], operation: "add" | "cut", height: string, shapes: Partial<ReturnType<typeof makeSketchShape>>[], level = "0") => {
    const f = makeFeature("sketch", 1) as SketchFeature;
    Object.assign(f, { face, operation, height, level });
    f.shapes = shapes.map((s) => Object.assign(makeSketchShape(s.kind ?? "rect"), s));
    return f;
  };
  const base = () => vol(run(grundplatte(), emptyModel3D("extrude")));
  it("Bolzen Ø20 × 30 auf der Oberseite", () => {
    const m = emptyModel3D("extrude");
    m.features.push(sketch("top", "add", "30", [{ kind: "circle", x: "100", y: "50", d: "20" }]));
    const r = run(grundplatte(), m);
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(vol(r)).toBeCloseTo(base() + Math.PI * 100 * 30, 2);
    const bb = r.shape!.boundingBox.bounds;
    expect(bb[1][2]).toBeCloseTo(45, 5);
    expect((bb[0][0] + bb[1][0]) / 2).toBeCloseTo(100, 5);
  });
  it("Dicke ändern: Bolzen wandert mit", () => {
    const p = grundplatte(); p.meta.thickness = 20;
    const m = emptyModel3D("extrude");
    m.features.push(sketch("top", "add", "30", [{ kind: "circle", x: "100", y: "50", d: "20" }]));
    expect(run(p, m).shape!.boundingBox.bounds[1][2]).toBeCloseTo(50, 5);
  });
  it("Rechteck in der Vorderseite ausschneiden (Tiefe 5) und durchgehend", () => {
    const m = emptyModel3D("extrude");
    m.features.push(sketch("front", "cut", "5", [{ kind: "rect", x: "100", y: "7,5", w: "40", h: "5", r: "0" }]));
    const r = run(grundplatte(), m);
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(vol(r)).toBeCloseTo(base() - 40 * 5 * 5, 2);
    const f = m.features[1] as SketchFeature; f.through = true;
    const r2 = run(grundplatte(), m);
    expect(vol(r2)).toBeCloseTo(base() - 40 * 5 * 100, 1);
  });
  it("Rechteck und Kreis auf der rechten Seite aufsetzen", () => {
    const m = emptyModel3D("extrude");
    m.features.push(sketch("right", "add", "10", [{ kind: "rect", x: "50", y: "7,5", w: "20", h: "10", r: "2" }]));
    const r = run(grundplatte(), m);
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(r.shape!.boundingBox.bounds[1][0]).toBeCloseTo(210, 5);
    expect(vol(r)).toBeCloseTo(base() + (200 - (4 - Math.PI) * 4) * 10, 2);
  });
  it("schwebender Körper wird abgelehnt, leere Skizze gemeldet", () => {
    const m = emptyModel3D("extrude");
    m.features.push(sketch("top", "add", "10", [{ kind: "circle", x: "100", y: "50", d: "20" }], "5"));
    m.features.push(sketch("top", "add", "10", []));
    const r = run(grundplatte(), m);
    expect(r.status[1].ok).toBe(false);
    expect(r.status[1].message).toContain("schwebt");
    expect(r.status[2].message).toContain("leer");
    expect(vol(r)).toBeCloseTo(base(), 2);
  });
  it("Welle: Zapfen an der rechten Stirnseite (Ursprung auf der Achse)", () => {
    const p = emptyProject(); p.part = "shaft";
    p.shaft.segments = [20, 30, 40].map((d) => { const s = makeShaftSegment(); s.diameter = d; s.length = 50; return s; });
    const m = emptyModel3D("revolve");
    m.features.push(sketch("right", "add", "20", [{ kind: "circle", x: "0", y: "0", d: "10" }]));
    const r = run(p, m);
    expect(r.status.every((s) => s.ok)).toBe(true);
    const bb = r.shape!.boundingBox.bounds;
    expect(bb[1][0]).toBeCloseTo(170, 5);
  });
});

import { makeEdgeRef } from "../src/cad/model3d";
describe("Angetippte Kanten: Radius und Fase", () => {
  const refFor = (p: Project, pick: [number, number, number]) => {
    const r = run(p, emptyModel3D("extrude"));
    const e = r.shape!.edges.map((x: any) => ({ x, m: x.pointAt(0.5) })).sort((a: any, b: any) => Math.hypot(a.m.x - pick[0], a.m.y - pick[1], a.m.z - pick[2]) - Math.hypot(b.m.x - pick[0], b.m.y - pick[1], b.m.z - pick[2]))[0];
    const t = e.x.tangentAt(0.5);
    return makeEdgeRef([e.m.x, e.m.y, e.m.z], [t.x, t.y, t.z], e.x.geomType, r.baseBox!);
  };
  it("eine Kante oben vorn verrunden R3: Volumen exakt; folgt Dickenänderung", () => {
    const ref = refFor(grundplatte(), [100, 0, 15]);
    const m = emptyModel3D("extrude");
    const f = makeFeature("fillet", 1) as Extract<Model3D["features"][number], { type: "fillet" }>;
    Object.assign(f, { radius: "3", edges: "picked", picked: [ref] });
    m.features.push(f);
    const r = run(grundplatte(), m);
    expect(r.status[1].ok).toBe(true);
    // Die Kante geht tangential in die R5-Ecken über: wie in CAD üblich läuft die Verrundung
    // ringsum (Tangentenkette). Abtrag ≈ (1 − π/4)·r²·Umfang
    const removed = vol(run(grundplatte(), emptyModel3D("extrude"))) - vol(r);
    const perim = 2 * (190 + 90) + 2 * Math.PI * 5;
    expect(removed).toBeGreaterThan((1 - Math.PI / 4) * 9 * perim * 0.9);
    expect(removed).toBeLessThan((1 - Math.PI / 4) * 9 * perim * 1.25);
    const p2 = grundplatte(); p2.meta.thickness = 20;
    expect(run(p2, m).status[1].ok).toBe(true);
  });
  it("scharfe Einzelkante (Quader): nur diese Kante, Volumen exakt", () => {
    const box = () => { const p = emptyProject(); p.meta.thickness = 60; p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 100 }, { x: 0, y: 100 }], true)); return p; };
    const ref = refFor(box(), [0, 0, 30]);
    const m = emptyModel3D("extrude");
    const f = makeFeature("fillet", 1) as Extract<Model3D["features"][number], { type: "fillet" }>;
    Object.assign(f, { radius: "8", edges: "picked", picked: [ref] });
    m.features.push(f);
    const r = run(box(), m);
    expect(r.status[1].ok).toBe(true);
    expect(150 * 100 * 60 - vol(r)).toBeCloseTo((1 - Math.PI / 4) * 64 * 60, 3);
  });
  it("Fase an einem Bohrungsrand oben; fehlende Kante wird gemeldet", () => {
    const ref = refFor(grundplatte(), [10, 15, 15]);
    expect(ref.kind).toBe("CIRCLE");
    const m = emptyModel3D("extrude");
    const f = makeFeature("chamfer", 1) as Extract<Model3D["features"][number], { type: "chamfer" }>;
    Object.assign(f, { size: "1", edges: "picked", picked: [ref] });
    m.features.push(f);
    const r = run(grundplatte(), m);
    expect(r.status[1].ok).toBe(true);
    expect(vol(r)).toBeLessThan(vol(run(grundplatte(), emptyModel3D("extrude"))));
    f.picked = [{ at: [{ frac: 0.5 }, { frac: 0.5 }, { frac: 0.5 }], kind: "LINE" }];
    const r2 = run(grundplatte(), m);
    expect(r2.status[1].ok).toBe(false);
    expect(r2.status[1].message).toContain("neu wählen");
  });
});

describe("Mehrere 2D-Konturen im 3D-Modell", () => {
  const rect = (x0: number, y0: number, x1: number, y1: number) => makeContour([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], true);
  const plate = () => { const p = emptyProject(); p.meta.thickness = 10; p.shapes.push(rect(0, 0, 100, 50)); return p; };
  it("innere Kontur wird Durchbruch (Volumen exakt)", () => {
    const p = plate(); p.shapes.push(rect(20, 10, 60, 30));
    const r = run(p, emptyModel3D("extrude"));
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(vol(r)).toBeCloseTo((100 * 50 - 40 * 20) * 10, 3);
  });
  it("innere Kontur mit R5-Ecken: Durchbruch mit Radien", () => {
    const p = plate(); const c = rect(20, 10, 60, 30); c.corners = [0, 1, 2, 3].map(() => ({ type: "radius" as const, size: 5 })); p.shapes.push(c);
    const r = run(p, emptyModel3D("extrude"));
    expect(vol(r)).toBeCloseTo((100 * 50 - (40 * 20 - 4 * (25 - Math.PI * 25 / 4))) * 10, 3);
  });
  it("Insel im Durchbruch wird wieder Material", () => {
    const p = plate(); p.shapes.push(rect(10, 10, 90, 40), rect(40, 20, 60, 30));
    const r = run(p, emptyModel3D("extrude"));
    expect(vol(r)).toBeCloseTo((100 * 50 - 80 * 30 + 20 * 10) * 10, 3);
  });
  it("zweite Kontur daneben: eigener Körper mit Hinweis, beide im Modell", () => {
    const p = plate(); p.shapes.push(rect(150, 0, 180, 30));
    const b = baseFromProject(p);
    expect(b.warnings.some((w) => w.includes("eigener Körper"))).toBe(true);
    const r = run(p, emptyModel3D("extrude"));
    expect(vol(r)).toBeCloseTo((100 * 50 + 30 * 30) * 10, 3);
    expect(r.shape!.boundingBox.bounds[1][0]).toBeCloseTo(180, 5);
  });
  it("Skizze auf getrenntem Teil gilt nicht als schwebend", () => {
    const p = plate(); p.shapes.push(rect(150, 0, 180, 30));
    const m = emptyModel3D("extrude");
    const f = makeFeature("sketch", 1) as SketchFeature;
    Object.assign(f, { face: "top", operation: "add", height: "5", level: "0" });
    f.shapes = [Object.assign(makeSketchShape("circle"), { x: "20", y: "20", d: "10" })];
    m.features.push(f);
    const r = run(p, m);
    expect(r.status.every((st) => st.ok)).toBe(true);
  });
});

import { parseProject, serializeProject } from "../src/storage";
import { baseOf, sourceOutdated, takeSource, thicknessOf } from "../src/cad/base";
describe("2D und 3D getrennt: übernommene Grundform", () => {
  it("3D nutzt die Momentaufnahme, 2D-Änderung wirkt erst nach Neu-Übernahme", () => {
    const p = grundplatte();
    p.model3d = { source: takeSource(p), ...emptyModel3D("extrude") };
    p.meta.thickness = 20;
    expect(thicknessOf(p)).toBe(15);
    expect(sourceOutdated(p)).toBe(true);
    const b = baseOf(p);
    const r = buildModel(p.model3d, b.spec, { dicke: thicknessOf(p)! }, b.warnings, b.missing);
    expect(r.shape!.boundingBox.bounds[1][2]).toBeCloseTo(15, 5);
    p.model3d.source = takeSource(p);
    expect(sourceOutdated(p)).toBe(false);
    expect(thicknessOf(p)).toBe(20);
  });
  it("Speichern/Öffnen behält Grundform und Ansichten-Wahl der Zeichnung", () => {
    const p = grundplatte();
    p.model3d = { source: takeSource(p), ...emptyModel3D("extrude") };
    p.sheet.views = "3d"; p.sheet.format = "A3";
    p.meta.thickness = 25;
    const back = parseProject(serializeProject(p));
    expect(back.model3d?.source?.thickness).toBe(15);
    expect(baseOf(back).spec).toEqual(p.model3d.source!.spec);
    expect(back.sheet).toMatchObject({ views: "3d", format: "A3" });
  });
  it("ältere Datei ohne Grundform: aktuelle 2D-Konstruktion wird übernommen", () => {
    const p = grundplatte();
    p.model3d = emptyModel3D("extrude");
    const back = parseProject(serializeProject(p));
    expect(back.model3d?.source?.thickness).toBe(15);
    expect(sourceOutdated(back)).toBe(false);
  });
  it("manipulierte Grundform in der Datei wird verworfen", () => {
    const p = grundplatte();
    p.model3d = { source: takeSource(p), ...emptyModel3D("extrude") };
    const raw = JSON.parse(serializeProject(p));
    raw.model3d.source.spec.kind = "boese";
    const back = parseProject(JSON.stringify(raw));
    expect(back.model3d?.source?.spec.kind).toBe("plate"); // neu aus 2D übernommen
  });
});

import { measureInfo } from "../src/cad/measure3d";
import { measureDistanceBetween, measureShapeSurfaceProperties, getOC } from "replicad";
describe("Messen am 3D-Teil", () => {
  const m = (shape: any, ents: { kind: "edge" | "face"; id: number }[]) => measureInfo(shape, ents, getOC(), (a, b) => measureDistanceBetween(a as never, b as never), (s) => measureShapeSurfaceProperties(s as never) as never);
  it("Bohrung: Zylinderfläche R5 / Ø10; Kreiskante; Ober- und Unterseite 15 mm parallel", () => {
    const r = run(grundplatte(), emptyModel3D("extrude"));
    const s: any = r.shape!;
    const cyl = s.faces.find((f: any) => f.geomType === "CYLINDRE" && Math.abs(measureShapeSurfaceProperties(f).area - Math.PI * 10 * 15) < 1e-6);
    const res1 = m(s, [{ kind: "face", id: cyl.hashCode }]);
    expect(res1.items[0]!.type).toContain("Zylinder");
    expect(res1.items[0]!.lines.find(([k]) => k === "Durchmesser")![1]).toBe("Ø 10 mm");
    const planes = s.faces.filter((f: any) => f.geomType === "PLANE" && Math.abs(Math.abs(f.normalAt().z) - 1) < 1e-9);
    const res2 = m(s, [{ kind: "face", id: planes[0].hashCode }, { kind: "face", id: planes[1].hashCode }]);
    expect(res2.pair.find(([k]) => k === "Abstand der parallelen Ebenen")![1]).toBe("15 mm");
    expect(res2.pair.find(([k]) => k === "Winkel zwischen den Flächen")![1]).toBe("0°");
    const circ = s.edges.find((e: any) => e.geomType === "CIRCLE" && Math.abs(e.length - Math.PI * 10) < 1e-6);
    const res3 = m(s, [{ kind: "edge", id: circ.hashCode }]);
    expect(res3.items[0]!.lines[0]).toEqual(["Radius", "R 5 mm"]);
    // Kante senkrecht zur Ebene: 90°
    const vline = s.edges.find((e: any) => e.geomType === "LINE" && Math.abs(Math.abs(e.tangentAt(0.5).z) - 1) < 1e-9);
    const res4 = m(s, [{ kind: "edge", id: vline.hashCode }, { kind: "face", id: planes[0].hashCode }]);
    expect(res4.pair.find(([k]) => k === "Winkel Kante zu Fläche")![1]).toBe("90°");
    // zwei Bohrungen: Achsabstand 170 (15 → 185)
    const cyls = s.faces.filter((f: any) => f.geomType === "CYLINDRE" && Math.abs(measureShapeSurfaceProperties(f).area - Math.PI * 10 * 15) < 1e-6);
    const pairs = cyls.flatMap((a: any) => cyls.map((b: any) => m(s, [{ kind: "face", id: a.hashCode }, { kind: "face", id: b.hashCode }]).pair.find(([k]: [string, string]) => k === "Achsabstand")?.[1]));
    expect(pairs).toContain("170 mm");
    expect(pairs).toContain("70 mm");
  });
});

import { emptySolidModel } from "../src/cad/model3d";
import { polySelfIntersects } from "../src/cad/build";
describe("Kontur (freie Linienzüge) in der Skizze", () => {
  const poly = (pts: [number, number][], closed: boolean) => { const q = makeSketchShape("poly"); q.pts = pts.map(([x, y]) => ({ x: String(x), y: String(y) })); q.closed = closed; return q; };
  const L: [number, number][] = [[0, 0], [100, 0], [100, 30], [40, 30], [40, 80], [0, 80]];
  it("geschlossene L-Kontur als Grundskizze: Volumen exakt", () => {
    const m = emptySolidModel();
    const b = m.features[0] as any; b.shapes = [poly(L, true)]; b.height = "10";
    const r = buildModel(m, { kind: "solid" }, {});
    expect(r.status[0].ok).toBe(true);
    expect(measureShapeVolumeProperties(r.shape!).volume).toBeCloseTo((100 * 30 + 40 * 50) * 10, 4);
  });
  it("offene Kontur: kein Körper, verständliche Meldung", () => {
    const m = emptySolidModel();
    const b = m.features[0] as any; b.shapes = [poly(L, false)]; b.height = "10";
    const r = buildModel(m, { kind: "solid" }, {});
    expect(r.status[0].ok).toBe(false);
    expect(r.status[0].message).toContain("nicht geschlossen");
    expect(r.shape).toBeNull();
  });
  it("sich selbst überschneidende Kontur wird abgelehnt", () => {
    expect(polySelfIntersects([[0, 0], [10, 10], [10, 0], [0, 10]])).not.toBeNull();
    expect(polySelfIntersects(L)).toBeNull();
    const m = emptySolidModel();
    const b = m.features[0] as any; b.shapes = [poly([[0, 0], [10, 10], [10, 0], [0, 10]], true)]; b.height = "5";
    const r = buildModel(m, { kind: "solid" }, {});
    expect(r.status[0].message).toContain("überschneidet");
  });
  it("Kontur als Ausschnitt auf der Oberseite (Dreieck)", () => {
    const m = emptySolidModel();
    const b = m.features[0] as any; const R0 = makeSketchShape("rect"); Object.assign(R0, { x: "50", y: "50", w: "100", h: "100" }); b.shapes = [R0]; b.height = "20";
    const sk = makeFeature("sketch", 1) as SketchFeature;
    Object.assign(sk, { face: "top", level: "0", operation: "cut", height: "5", through: false });
    sk.shapes = [poly([[10, 10], [50, 10], [10, 40]], true)];
    m.features.push(sk);
    const r = buildModel(m, { kind: "solid" }, {});
    expect(r.status.every((s) => s.ok)).toBe(true);
    expect(measureShapeVolumeProperties(r.shape!).volume).toBeCloseTo(100 * 100 * 20 - 0.5 * 40 * 30 * 5, 3);
  });
  it("Kontur übersteht Speichern/Öffnen", () => {
    const p = emptyProject();
    const m = emptySolidModel();
    const b = m.features[0] as any; b.shapes = [poly(L, true)]; b.height = "10";
    p.model3d = m;
    const back = parseProject(serializeProject(p));
    const s0 = (back.model3d!.features[0] as any).shapes[0];
    expect(s0.kind).toBe("poly");
    expect(s0.closed).toBe(true);
    expect(s0.pts.length).toBe(6);
  });
});

describe("Zwischenspeicher der Schritte", () => {
  const model = (): Model3D => {
    const m = emptyModel3D("extrude");
    const h = makeFeature("hole", 1) as Extract<Model3D["features"][number], { type: "hole" }>;
    Object.assign(h, { id: "zh", x: "100", y: "50", diameter: "20", depthType: "through" });
    const f = makeFeature("fillet", 1) as Extract<Model3D["features"][number], { type: "fillet" }>;
    Object.assign(f, { id: "zf", radius: "2", edges: "top" });
    m.features.push(h, f);
    return m;
  };
  const runC = (m: Model3D, chain: string) => { const p = grundplatte(); const b = baseFromProject(p); return buildModel(m, b.spec, { dicke: 15 }, b.warnings, b.missing, chain); };
  it("Name geändert: gleiches Ergebnis ohne Neuberechnung", () => {
    const m = model();
    const r1 = runC(m, "t1");
    m.features[1].name = "Umbenannt";
    const r2 = runC(m, "t1");
    expect(r2.shape).toBe(r1.shape);
    expect(r2.status).toEqual(r1.status);
  });
  it("späterer Schritt geändert: Ergebnis wie ganz neu berechnet, frühere Schritte übernommen", () => {
    const m = model();
    runC(m, "t2");
    (m.features[2] as { radius: string }).radius = "3";
    const r2 = runC(m, "t2");
    const fresh = runC(JSON.parse(JSON.stringify(m)), "t2-neu");
    expect(vol(r2)).toBeCloseTo(vol(fresh), 6);
    expect(r2.status).toEqual(fresh.status);
    expect(Object.values(r2.featureFaces).flat().length).toBe(Object.values(fresh.featureFaces).flat().length);
  });
  it("früherer Schritt geändert: alles danach neu", () => {
    const m = model();
    const r1 = runC(m, "t3");
    (m.features[1] as { diameter: string }).diameter = "30";
    const r2 = runC(m, "t3");
    const fresh = runC(JSON.parse(JSON.stringify(m)), "t3-neu");
    expect(r2.shape).not.toBe(r1.shape);
    expect(vol(r2)).toBeCloseTo(vol(fresh), 6);
    expect(vol(r1) - vol(r2)).toBeGreaterThan(5000);
  });
});

describe("Platte mit verschieden dicken Teilen (eigene Dicke)", () => {
  it("5 mm Platte + 8 mm angebautes Stück: Volumen und Höhe exakt, Bohrung im dicken Teil durch", () => {
    const p = emptyProject();
    p.meta.thickness = 5;
    p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }], true));
    const add = makeContour([{ x: 100, y: 0 }, { x: 130, y: 0 }, { x: 130, y: 40 }, { x: 100, y: 40 }], true);
    add.thickness = 8;
    p.shapes.push(add);
    const h = makeHole({ x: 115, y: 20 }, 6); h.depthType = "through"; p.shapes.push(h);
    const r = run(p, emptyModel3D("extrude"));
    expect(r.shape).toBeTruthy();
    const v = 100 * 40 * 5 + 30 * 40 * 8 - Math.PI * 9 * 8;
    expect(Math.abs(vol(r) - v)).toBeLessThan(0.05);
    const bb = r.shape!.boundingBox.bounds;
    expect(bb[1][2] - bb[0][2]).toBeCloseTo(8, 6);
  });
});
