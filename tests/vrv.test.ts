import { describe, expect, it } from "vitest";
import { DAIKIN_VRV4, moveEnd, percent, planVrv, spread, spreadOn, type VrvInput } from "../src/plan/vrv";

const u = (id: string, index: number | null, at: number, own = 0, height: number | null = 2500) => ({ id, index, at, own, height });
const base: VrvInput = { series: DAIKIN_VRV4, hp: 10, main: 30000, rise: 2000, height: 500, units: [u("a", 50, 0), u("b", 50, 5000, 2000), u("c", 63, 10000, 3000), u("d", 80, 20000, 1000)] };

describe("VRV: Rohrgrößen, Abzweiger und Grenzen", () => {
  it("Größe nach der Summe der Indizes dahinter, Hauptleitung nach dem Außengerät", () => {
    const r = planVrv(base);
    expect(r.pieces.map((p) => [p.to, p.pipes?.gas, p.pipes?.liquid])).toEqual([[5000, '1/2"', '1/4"'], [10000, '5/8"', '3/8"'], [20000, '3/4"', '3/8"'], [30000, '7/8"', '3/8"']]);
    expect(r.joints.map((j) => j.name)).toEqual(["KHRQ22M20T", "KHRQ22M20T", "KHRQ22M29T9"]);
    expect(r.unit.get("d")).toEqual({ gas: '5/8"', liquid: '3/8"' });
  });
  it("zwischen den Abzweigern nie größer als die Hauptleitung", () => {
    const r = planVrv({ ...base, hp: 8, units: [u("a", 125, 0), u("b", 125, 5000), u("c", 20, 9000)] });
    expect(r.pieces[1].pipes?.gas).toBe('3/4"'); expect(r.pieces[2].pipes?.gas).toBe('3/4"');
  });
  it("Flüssigkeit für sich begrenzt, auch wenn das Gasrohr gleich groß ist", () => {
    const r = planVrv({ ...base, hp: 16, units: [u("a", 250, 0), u("b", 200, 5000), u("c", 50, 9000)] }); expect(r.pieces[1].pipes).toEqual({ gas: '1 1/8"', liquid: '1/2"' });
  });
  it("prüft Längen, Höhen und Leistung", () => {
    const c = Object.fromEntries(planVrv(base).checks.map((x) => [x.text, x]));
    expect(c["Längster Weg"].value).toBe("32,0 m von 165 m"); expect(c["Ab dem ersten Abzweiger"].value).toBe("20,0 m von 40 m"); expect(c["Alle Rohre zusammen"].value).toBe("38,0 m von 1000 m");
    expect(c["Leistung"]).toMatchObject({ ok: true, value: "97 % (50 bis 130 %)" });
    const far = planVrv({ ...base, main: 80000, units: [u("a", 50, 0), u("b", 50, 60000, 2000, 34000)] }).checks;
    expect(far.find((x) => x.text === "Ab dem ersten Abzweiger")!.ok).toBe(false); expect(far.find((x) => x.text === "Innengeräte zueinander")!.ok).toBe(false); expect(far.find((x) => x.text === "Leistung")!.ok).toBe(false);
    expect(planVrv({ ...base, main: 92000 }).checks[0].note).toMatch(/Nummer größer/);
  });
  it("anderes System: nichts erfinden", () => {
    const r = planVrv({ ...base, series: null, hp: null });
    expect(r.pieces.every((p) => p.pipes === null)).toBe(true); expect(r.joints.every((j) => j.name === "")).toBe(true); expect(r.checks.every((c) => c.ok === null)).toBe(true);
  });
  it("Abzweiger bekommen Abstand", () => {
    expect(spread([1000, 1000, 1200], 9000)).toEqual([1000, 1500, 2000]); expect(spread([8900, 8900], 9000)).toEqual([8000, 8500]); expect(spread([0], 9000)).toEqual([500]);
    expect(moveEnd([{ x: 0, y: 1000 }, { x: 0, y: 0 }], { x: 300, y: 0 })).toEqual([{ x: 0, y: 1000 }, { x: 300, y: 1000 }, { x: 300, y: 0 }]);
  });
  it("Leistung knapp daneben zählt als daneben", () => {
    const c = (hp: number, l: number[]) => planVrv({ ...base, hp, units: l.map((x, i) => u(String(i), x, i * 1000)) }).checks.find((x) => x.text === "Leistung")!;
    expect(c(10, [100, 100, 63, 63])).toMatchObject({ ok: false, value: "130,4 % (50 bis 130 %)" }); expect(c(8, [32, 32, 20, 15]).ok).toBe(false); expect(percent(97.2, [50, 130])).toBe("97");
  });
  it("Abzweiger bleiben auf ihrem geraden Stück", () => {
    expect(spreadOn([{ at: 8800, seg: 0 }, { at: 8800, seg: 0 }], [9000], 14000)).toEqual([8250, 8750]);
    expect(moveEnd([{ x: 1200, y: -2000 }, { x: 1200, y: 0 }], { x: 1000, y: 300 })).toEqual([{ x: 1200, y: -2000 }, { x: 1200, y: 300 }, { x: 1000, y: 300 }]);
  });
});
