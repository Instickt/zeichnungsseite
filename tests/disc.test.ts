import { describe, expect, it } from "vitest";
import { emptyProject, makeDiscBore, makeHoleCircle, makeDiscStep } from "../src/model";
import { discIssues, discSection, holeCenters, outerOutline, holeCircleCallout } from "../src/disc";
import { parseProject, serializeProject } from "../src/storage";

const f = (n: number) => String(n).replace(".", ",");
function disc() {
  const p = emptyProject();
  p.part = "disc";
  return p;
}
const area = (mp: number[][][][]) => mp.reduce((s, pg) => s + pg.reduce((a, ring, i) => {
  let A = 0;
  for (let k = 0; k < ring.length - 1; k++) A += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
  return a + (i === 0 ? 1 : -1) * Math.abs(A / 2);
}, 0), 0);

describe("Scheibe", () => {
  it("meldet fehlende Grundmaße und erfindet nichts", () => {
    const p = disc();
    const t = discIssues(p, f).map((i) => i.text);
    expect(t).toContain("Scheibe: Außendurchmesser fehlt");
    expect(t).toContain("Dicke der Scheibe fehlt");
    expect(discSection(p)).toBeNull();
    expect(outerOutline(p.disc)).toEqual([]);
  });
  it("Lochkreis: Lage nur mit allen Angaben, Fehler bei Überschneidung", () => {
    const p = disc();
    p.disc.outerDiameter = 100; p.meta.thickness = 10;
    const hc = makeHoleCircle();
    p.disc.holeCircles.push(hc);
    expect(holeCenters(hc)).toEqual([]);
    expect(discIssues(p, f).filter((i) => i.level === "missing").map((i) => i.text)).toEqual(expect.arrayContaining(["Lochkreis: Winkellage der ersten Bohrung fehlt"]));
    Object.assign(hc, { pcd: 80, count: 4, diameter: 8, startAngle: 45 });
    const c = holeCenters(hc);
    expect(c).toHaveLength(4);
    expect(c[0].x).toBeCloseTo(40 * Math.SQRT1_2);
    expect(discIssues(p, f)).toHaveLength(0);
    hc.count = 40;
    expect(discIssues(p, f).map((i) => i.text)).toContain("Lochkreis: Bohrungen überschneiden sich");
    expect(holeCircleCallout({ ...hc, count: 4 }, f)).toEqual(["4 × Ø8 durchgehend", "auf Lochkreis Ø80", "gleichmäßig verteilt (90°)", "1. Bohrung bei 45°"]);
  });
  it("Schnitt: Fläche = Vollkreisschnitt minus Bohrung und Absatz", () => {
    const p = disc();
    p.disc.outerDiameter = 100; p.meta.thickness = 10;
    p.disc.bore = makeDiscBore(); p.disc.bore.diameter = 20;
    const st = makeDiscStep("top"); st.inner = 0; st.outer = 60; st.depth = 2;
    p.disc.steps.push(st);
    const s = discSection(p)!;
    // 100×10 − 20×10 − (60−20)×2
    expect(area(s.material as never)).toBeCloseTo(1000 - 200 - 80, 5);
  });
  it("Fase 45° nimmt je Ecke ein Dreieck weg", () => {
    const p = disc();
    p.disc.outerDiameter = 100; p.meta.thickness = 10;
    p.disc.edgeTop = { type: "chamfer", size: 2 };
    expect(area(discSection(p)!.material as never)).toBeCloseTo(1000 - 2 * 2, 5);
  });
  it("wird gespeichert und unverändert wieder gelesen", () => {
    const p = disc();
    p.disc.outerDiameter = 120; p.meta.thickness = 12; p.disc.outerTol = "h11";
    p.disc.bore = makeDiscBore(); p.disc.bore.diameter = 40; p.disc.bore.keyway = { width: 12, hubDim: 43.3 };
    const hc = makeHoleCircle(); Object.assign(hc, { pcd: 90, count: 6, diameter: 9, startAngle: 0, sink: { type: "cone", diameter: 15, angle: 90 } });
    p.disc.holeCircles.push(hc);
    p.disc.flats = { count: 2, size: 110 };
    const back = parseProject(serializeProject(p));
    expect(back.part).toBe("disc");
    expect(back.disc).toEqual(p.disc);
  });
});
