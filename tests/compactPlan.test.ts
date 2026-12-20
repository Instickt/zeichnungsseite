import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compactPlan } from "../src/plan/compactPlan";
import { parsePlan } from "../src/plan/storage";

const strip = (o: unknown): unknown => JSON.parse(JSON.stringify(o, (k, v) => (k === "id" || k === "level" || k === "deviceId" || k === "endDeviceId" || k === "activePageId" ? undefined : v)));

function bigPlan(): string {
  const f = JSON.parse(readFileSync("tests/e2e/assets/kundenansicht.planung.json", "utf8"));
  const pg = f.project.pages[0];
  const lvl = pg.elements.find((e: { type: string }) => e.type === "pipe").level;
  for (let i = 0; i < 80; i++) {
    pg.elements.push({ id: `r-${Math.random().toString(36).slice(2, 10)}-${i}-abcd`, type: "pipe", points: [{ x: 1000.123456 + i * 37.77777, y: 2000.98765 }, { x: 1000.123456 + i * 37.77777, y: 4000.5555 + i }], label: "", material: "", insulation: "", flow: "none", heights: { start: 2400, end: 2400, vertical: null, reference: "" }, kind: "kaelte-saug", color: "#1565c0", diameter: null, dimension: "", deviceId: null, endDeviceId: null, level: lvl });
  }
  return JSON.stringify(f);
}

describe("compactPlan", () => {
  it("liest sich wie das Original (bis auf Kennungen und Rundung)", () => {
    const text = bigPlan();
    const a = parsePlan(text);
    const b = parsePlan(JSON.stringify(compactPlan(JSON.parse(text))));
    expect(b.project.pages[0].elements.length).toBe(a.project.pages[0].elements.length);
    expect(b.project.pages[0].levels?.length).toBe(a.project.pages[0].levels?.length);
    const pipesA = a.project.pages[0].elements.filter((e) => e.type === "pipe");
    const pipesB = b.project.pages[0].elements.filter((e) => e.type === "pipe");
    pipesB.forEach((p, i) => {
      const q = pipesA[i];
      expect(p.type).toBe(q.type);
      if (p.type === "pipe" && q.type === "pipe") {
        p.points.forEach((pt, j) => { expect(Math.abs(pt.x - q.points[j].x)).toBeLessThan(0.06); expect(Math.abs(pt.y - q.points[j].y)).toBeLessThan(0.06); });
        expect(p.heights).toEqual(q.heights);
      }
    });
    // Ebenen-Zuordnung bleibt erhalten
    const lv = (f: ReturnType<typeof parsePlan>) => f.project.pages[0].elements.map((e) => f.project.pages[0].levels?.findIndex((l) => l.id === (e as { level?: string }).level));
    expect(lv(b)).toEqual(lv(a));
    expect(strip(b.project.meta)).toEqual(strip(a.project.meta));
  });
  it("ist deutlich kleiner", () => {
    const text = bigPlan();
    const small = JSON.stringify(compactPlan(JSON.parse(text)));
    expect(small.length).toBeLessThan(text.length * 0.6);
  });
});
