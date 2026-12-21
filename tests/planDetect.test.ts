import { describe, expect, it } from "vitest";
import { detectPlan } from "../src/plan/planDetect";
import { buildDetected } from "../src/plan/detectBuild";
import { doorLeaf, openingGeo } from "../src/plan/building";

const S = 10; // mm je Bildpunkt
/** kleines Haus 8 × 6 m, frei gezeichnet: Außenwand 30 cm, Innenwand 12 cm */
function paint(style: "solid" | "double") {
  const w = 1000, h = 800, data = new Uint8ClampedArray(w * h * 4).fill(255);
  const px = (x: number, y: number, v = 20) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) { const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; } };
  const rect = (x: number, y: number, a: number, b: number, v = 20) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) px(x + i, y + j, v); };
  const wall = (x: number, y: number, a: number, b: number) => { rect(x, y, a, b); if (style === "double") rect(x + 2, y + 2, a - 4, b - 4, 255); };
  // außen, oben ein Fenster 1,50 m (x 300…450), unten eine Tür 1,00 m (x 500…600, Band links, nach innen)
  wall(100, 100, 200, 30); wall(450, 100, 450, 30); wall(100, 130, 30, 540); wall(870, 130, 30, 540); wall(100, 670, 400, 30); wall(600, 670, 300, 30);
  for (const y of [100, 113, 117, 128]) rect(300, y, 150, 2);
  rect(500, 570, 2, 100);
  for (let t = 0; t <= 90; t += 0.2) { const a = (t * Math.PI) / 180; px(500 + 100 * Math.cos(a), 670 - 100 * Math.sin(a)); px(500 + 101 * Math.cos(a), 670 - 101 * Math.sin(a)); }
  // Innenwand mit leerer Lücke 90 cm (ohne Türzeichen)
  wall(400, 130, 12, 200); wall(400, 420, 12, 250);
  // Beiwerk: Maßlinie, Möbel, Treppe
  rect(100, 740, 800, 1); rect(600, 200, 120, 1); rect(600, 280, 120, 1); rect(600, 200, 1, 80); rect(720, 200, 1, 81);
  for (let i = 0; i < 8; i++) rect(180 + i * 27, 250, 1, 90);
  rect(180, 250, 190, 1); rect(180, 340, 190, 1);
  return { width: w, height: h, data, mmPerPx: S };
}

describe("Wände, Türen und Fenster im Grundriss erkennen", () => {
  for (const style of ["solid", "double"] as const) it(`${style === "solid" ? "gefüllte Wände" : "Doppellinien"}: 5 Wände, 1 Fenster, 1 Tür, 1 unsichere Lücke`, () => {
    const r = detectPlan(paint(style));
    expect(r.walls).toHaveLength(5);
    const win = r.openings.filter((o) => o.kind === "window"), door = r.openings.filter((o) => o.kind === "door" && o.sure), gap = r.openings.filter((o) => !o.sure);
    expect([win.length, door.length, gap.length]).toEqual([1, 1, 1]);
    expect(Math.abs(win[0].width - 150)).toBeLessThanOrEqual(5);
    expect(Math.abs(door[0].width - 100)).toBeLessThanOrEqual(5);
    expect(Math.abs(gap[0].width - 90)).toBeLessThanOrEqual(4);
    expect(Math.abs(door[0].hinge!.x - 500)).toBeLessThanOrEqual(6);
    expect(Math.abs(door[0].hinge!.y - 670)).toBeLessThanOrEqual(3);
  });
  it("leeres Blatt und reiner Text: nichts erfinden", () => {
    const p = paint("solid");
    p.data.fill(255);
    expect(detectPlan(p).walls).toHaveLength(0);
    for (let i = 0; i < 40; i++) for (let y = 0; y < 14; y++) for (let x = 0; x < 3; x++) { const q = ((300 + y) * p.width + 200 + i * 9 + x) * 4; p.data[q] = p.data[q + 1] = p.data[q + 2] = 0; }
    expect(detectPlan(p)).toMatchObject({ walls: [], openings: [] });
  });
});

describe("Übernehmen in den Plan", () => {
  it("rechnet in mm um, dreht die Tür nach dem Bogen und lässt Vorhandenes weg", () => {
    const r = detectPlan(paint("solid"));
    let n = 0;
    const id = (p: string) => `${p}-${++n}`;
    const d = buildDetected(r, { x: 1000, y: 500 }, S, [], id);
    expect(d.walls).toHaveLength(5);
    const xs = d.walls.flatMap((w) => w.points.map((q) => q.x)), ys = d.walls.flatMap((w) => w.points.map((q) => q.y));
    expect(Math.abs(Math.max(...xs) - Math.min(...xs) - 8000)).toBeLessThanOrEqual(30);
    expect(Math.abs(Math.max(...ys) - Math.min(...ys) - 6000)).toBeLessThanOrEqual(30);
    expect(Math.abs(Math.min(...xs) - 2000)).toBeLessThanOrEqual(20);
    expect(Math.abs(Math.max(...ys) - -500)).toBeLessThanOrEqual(20);
    // Höhe wird nie erfunden: Wände und Fenster offen, Tür mit Standardhöhe
    expect(d.walls.every((w) => w.height === null)).toBe(true);
    const win = d.openings.find((o) => o.kind === "window")!, door = d.openings.find((o) => o.kind === "door" && !d.unsure.has(o.id))!;
    expect([win.height, win.sill, door.height]).toEqual([null, null, 2200]);
    const leaf = doorLeaf(door, openingGeo(door, d.walls.find((w) => w.id === door.wallId)!)!);
    expect(Math.hypot(leaf.hinge.x - 6000, leaf.hinge.y - -6200)).toBeLessThan(80);
    expect(leaf.open.y).toBeGreaterThan(leaf.hinge.y + 800); // geht nach innen (oben) auf
    const again = buildDetected(r, { x: 1000, y: 500 }, S, d.walls, id);
    expect([again.walls.length, again.skipped]).toEqual([0, 5]);
  });
});
