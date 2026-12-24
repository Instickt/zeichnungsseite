import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TRAININGS, sample, type Supplier } from "../src/partner/config";
import { isLight, onDark } from "../src/partner/logo";
import { fits, onPaper } from "../src/partner/schulung";

describe("Schulungsunterlagen der Lieferanten", () => {
  const s = sample(), own: Supplier = { ...s, articles: [...s.articles, { no: "g", name: "Gerät", group: "", use: "g-wandgeraet", size: "", pack: "Stück", per: 1, show: true }] };
  it("zeigt nur Teile, die zu Artikeln und Funktionen passen", () => {
    expect(fits({ wenn: { geraete: true } }, s)).toBe(false); expect(fits({ wenn: { geraete: true } }, own)).toBe(true); expect(fits({ wenn: { geraete: false } }, own)).toBe(false);
    expect(fits({ wenn: { feature: "d3" } }, s)).toBe(true); expect(fits({ wenn: { feature: "d3" } }, { ...s, rights: { ...s.rights, features: [] } })).toBe(false);
  });
  it("hält Schrift in jeder Firmenfarbe lesbar", () => {
    expect(isLight("#ffd400")).toBe(true); expect(isLight("#c8181e")).toBe(false); for (const c of ["#ffd400", "#ffffff", "#0e7c86"]) expect(onDark(...onPaper(c))).toBeLessThanOrEqual(4.2); expect(onPaper("#12285a")).toEqual([18, 40, 90]);
  });
  it("hat zu jedem Bereich fertige Unterlagen ohne fremde Namen", () => {
    for (const [id, title] of Object.entries(TRAININGS)) {
      const t = readFileSync(`public/schulung/${id}.json`, "utf8"), b = JSON.parse(t) as { titel: string; lektionen: { wenn: object; schritte: unknown[] }[] };
      expect(b.titel).toBe(title); expect(b.lektionen.filter((l) => fits(l, own)).length).toBeGreaterThan(0); expect(t).not.toMatch(/Musterklima|bkbCAD|Shop-BKB/);
    }
  });
});
