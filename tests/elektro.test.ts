import { describe, expect, it } from "vitest";
import { current, dropPercent, faultCurrent, groupFactor, iz, luminaires, sizeCable, tempFactor } from "../src/elektro/calc";
import { build, bom } from "../src/elektro/circuits";
import { halle, haus } from "../src/elektro/examples";
import { KIND, need, minCircuits } from "../src/elektro/model";
import { outfit } from "../src/elektro/outfit";

describe("Kabel berechnen", () => {
  it("trifft die Längen aus der ABB-Tabelle 11 (3 % Spannungsfall, 400 V, 16 A)", () => {
    for (const [a, l] of [[1.5, 34], [2.5, 56]]) { expect(dropPercent(16, l, a, 3)).toBeLessThanOrEqual(3.03); expect(dropPercent(16, l + 1, a, 3)).toBeGreaterThan(3); }
  });
  it("trifft die Längen aus der ABB-Tabelle 13 (B16 löst aus, Zv = 300 mΩ)", () => {
    for (const [a, l] of [[1.5, 82], [2.5, 137]]) { expect(faultCurrent(l, a, 0.3)).toBeGreaterThanOrEqual(79.8); expect(faultCurrent(l + 2, a, 0.3)).toBeLessThan(80); }
  });
  it("Tabellenwerte und Faktoren", () => {
    expect(iz("C", 2.5, 1)).toBe(29); expect(iz("B2", 1.5, 3)).toBe(16); expect(groupFactor(3)).toBe(0.7); expect(groupFactor(7)).toBe(0.52); expect(tempFactor(25)).toBe(1); expect(tempFactor(30)).toBeCloseTo(0.943, 3);
  });
  it("Ströme", () => { expect(current(2300, 1)).toBeCloseTo(10); expect(current(11000, 3)).toBeCloseTo(15.88, 2); });
  const base = { phases: 1 as const, length: 12, verlegeart: "C" as const, grouped: 1, temp: 25, curve: "B" as const, zv: 0.3, fuse: 16, watt: null };
  it("kurz und einzeln reicht 1,5 mm², gebündelt oder lang wird es dicker", () => {
    expect(sizeCable(base)).toMatchObject({ ok: true, section: 1.5 });
    expect(sizeCable({ ...base, grouped: 3 })).toMatchObject({ section: 2.5, reason: "belastbarkeit" });
    expect(sizeCable({ ...base, length: 26 })).toMatchObject({ section: 2.5, reason: "spannungsfall" });
    expect(sizeCable({ ...base, length: 90, curve: "C", watt: 200 })).toMatchObject({ reason: "abschaltung" });
    expect(sizeCable({ ...base, length: 900 }).ok).toBe(false);
  });
  it("maximale Länge ist wirklich die Grenze", () => {
    const m = sizeCable(base).maxLength;
    expect(sizeCable({ ...base, length: m - 0.1 }).section).toBe(1.5); expect(sizeCable({ ...base, length: m + 0.1 }).section).toBe(2.5);
  });
  it("Leuchten: 960 m² mit 300 lx", () => { const n = luminaires(300, 24, 40, 20000, 0.85, 0.8); expect(n.rows * n.cols).toBeGreaterThanOrEqual(n.need); expect(n.lux).toBeGreaterThanOrEqual(300); expect(n.lux).toBeLessThan(360); });
});

describe("Ausstattung", () => {
  it("setzt genau die geforderte Zahl", () => {
    const s = haus();
    for (const r of s.rooms) for (const l of [1, 2, 3] as const) {
      const d = outfit(s, r, l), n = need(r, l);
      expect(d.reduce((x, y) => x + (KIND[y.kind].sockets ?? 0), 0), `${r.name} ${l}`).toBeGreaterThanOrEqual(n.sockets + n.media);
      expect(d.filter((x) => KIND[x.kind].role === "licht").length).toBe(n.light);
      for (const x of d) { expect(x.at.x).toBeGreaterThanOrEqual(r.x - 1); expect(x.at.x).toBeLessThanOrEqual(r.x + r.w + 1); expect(x.at.y).toBeGreaterThanOrEqual(r.y - 1); expect(x.at.y).toBeLessThanOrEqual(r.y + r.h + 1); }
    }
  });
  it("Stromkreise nach Fläche", () => expect([50, 51, 100, 120, 130].map(minCircuits)).toEqual([3, 4, 5, 6, 7]));
});

for (const [name, make] of [["Haus", haus], ["Halle", halle]] as const) describe(name, () => {
  const p = build(make());
  it("jedes Bauteil mit Strom hängt an genau einem Kreis und ist verlegt", () => {
    for (const d of p.site.devs) if (!/daten|verteiler/.test(KIND[d.kind].role)) expect(p.circuits.filter((c) => c.route.branches.some((b) => b.dev === d.id)).length, d.id).toBe(1);
    for (const c of p.circuits) for (const b of c.route.branches) for (let i = 1; i < b.pts.length; i++) expect(b.pts[i].x === b.pts[i - 1].x || b.pts[i].y === b.pts[i - 1].y).toBe(true);
  });
  it("alle Kabel passen", () => expect(p.circuits.filter((c) => !c.cable.ok).map((c) => `${c.id} ${c.name} ${c.route.far} ${c.cable.reason}`)).toEqual([]));
  it("Verteiler: Reihen voll belegt, höchstens 6 Kreise je FI, 20 % Reserve", () => {
    const w = p.rows[0].reduce((s, m) => s + m.te, 0);
    for (const r of p.rows) expect(r.reduce((s, m) => s + m.te, 0)).toBe(w);
    expect(p.free).toBeGreaterThanOrEqual(0.2);
    expect(p.rows.flat().filter((m) => m.circuit).length).toBe(p.circuits.length);
    for (const f of new Set(p.circuits.map((c) => c.rcd))) if (f.startsWith("FI")) expect(p.circuits.filter((c) => c.rcd === f).length).toBeLessThanOrEqual(6);
  });
  it("Lasten halbwegs gleich verteilt, Stückliste vollständig", () => { expect(Math.max(...p.load.l) / Math.min(...p.load.l)).toBeLessThan(1.2); expect(bom(p).some((r) => r.group === "Kabel" && r.qty > 20)).toBe(true); });
});
