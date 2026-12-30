import { describe, expect, it } from "vitest";
import { parse, serialize } from "../src/gebaeude/model";
import { level } from "../src/gebaeude/geo";
import { TEMPLATES } from "../src/gebaeude/templates";
import { itemClashes } from "../src/gebaeude/clash";
import { goodCut, section } from "../src/gebaeude/section";
import { addStorey, arcIds, bendWall, repeatStorey } from "../src/gebaeude/ops";

describe("Vorlagen", () => {
  for (const t of TEMPLATES) it(`${t.name}: Räume geschlossen, nichts liegt ineinander, Schnitt und Datei stimmen`, () => {
    const h = t.make();
    expect(h.storeys.reduce((s, q) => s + level(h, q.id).rooms.length, 0)).toBeGreaterThan(0);
    expect(h.items.filter((i) => itemClashes(h, i).length).map((i) => i.def)).toEqual([]);
    for (const dir of ["s", "o"] as const) { const s = section(h, dir, goodCut(h, dir)); expect(s.solid.filter((q) => q.kind === "wand").length).toBeGreaterThan(1); expect(s.z1).toBeGreaterThan(s.z0); }
    const back = parse(serialize({ house: h, assets: {} })).house;
    expect([back.walls.length, back.items.length, back.openings.length]).toEqual([h.walls.length, h.items.length, h.openings.length]);
  });
});

describe("Geschoss wiederholen", () => {
  it("setzt gleiche Geschosse darüber, jedes mit eigenen Teilen", () => {
    const h = TEMPLATES.find((t) => t.id === "wohnung")!.make(), id = h.storeys[0].id, W = h.walls.length, S = h.storeys.length;
    const neu = repeatStorey(h, id, 5);
    expect(neu).toHaveLength(5); expect(h.storeys).toHaveLength(S + 5); expect(h.walls).toHaveLength(W * 6);
    const ids = [...h.walls, ...h.items, ...h.openings].map((x) => x.id); expect(new Set(ids).size).toBe(ids.length);
    for (const s of neu) expect(level(h, s.id).rooms.length).toBe(level(h, id).rooms.length);
  });
  it("runde Wände gehören in jedem Geschoss nur zu sich selbst", () => {
    const h = TEMPLATES.find((t) => t.id === "wohnung")!.make(), id = h.storeys[0].id; bendWall(h, new Set([h.walls[0].id]), 600); const n = h.walls.filter((w) => w.arc).length; expect(n).toBeGreaterThan(1);
    repeatStorey(h, id, 2); addStorey(h, true, true); const A = h.walls.filter((w) => w.arc); expect(new Set(A.map((w) => w.arc)).size).toBe(4); for (const w of A) expect(arcIds(h, w.id)).toHaveLength(n);
  });
});
