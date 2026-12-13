import { describe, expect, test } from "vitest";
import { ASSUMED, DISCLAIMER, airMass, calculate, directNormal, irradiance, requiredMissing, sunPosition } from "../src/kuehllast/calc";
import { emptyInput, type CoolingInput } from "../src/kuehllast/model";
import { parseCooling, serializeCooling } from "../src/kuehllast/storage";

function base(): CoolingInput {
  const i = emptyInput();
  i.area = 25; i.height = 2.7; i.exterior = ["S"];
  i.windows = [{ id: "a", orientation: "S", count: 2, width: 1.2, height: 1.4 }];
  i.shading = "nein"; i.persons = 2;
  return i;
}

describe("Sonne", () => {
  test("Mittag 21. Juni, 51° N: Sonnenhöhe ≈ 90 − 51 + 23,45", () => {
    const p = sunPosition(51, 172, 12);
    expect(p.altitude).toBeCloseTo(62.4, 0);
    expect(Math.abs(p.azimuth)).toBeLessThan(0.01);
  });
  test("Luftmasse im Zenit ≈ 1, bei 30° ≈ 2", () => {
    expect(airMass(90)).toBeCloseTo(1, 2);
    expect(airMass(30)).toBeCloseTo(2, 1);
  });
  test("Direktstrahlung nach Meinel bei AM 1: 1353 · 0,7 ≈ 947 W/m²", () => {
    expect(directNormal(90)).toBeCloseTo(947, 0);
    expect(directNormal(-1)).toBe(0);
  });
  test("Ostfenster morgens stärker als nachmittags, Westfenster umgekehrt", () => {
    expect(irradiance(51, 202, 8, -90)).toBeGreaterThan(irradiance(51, 202, 16, -90));
    expect(irradiance(51, 202, 16, 90)).toBeGreaterThan(irradiance(51, 202, 8, 90));
  });
});

describe("Berechnung", () => {
  test("Pflichtangaben fehlen: keine Berechnung", () => {
    const r = calculate(emptyInput());
    expect(r.ok).toBe(false);
    expect(requiredMissing(emptyInput())).toEqual(expect.arrayContaining(["Raumfläche", "Raumhöhe", "Anzahl der Personen"]));
  });
  test("nur Pflichtangaben: erste Orientierung, Volumen aus Fläche × Höhe", () => {
    const r = calculate(base());
    expect(r.ok).toBe(true);
    expect(r.volume).toBeCloseTo(67.5);
    expect(r.volumeFromInput).toBe(false);
    expect(r.quality.level).toBe("orientierung");
    expect(r.latent).toBe(2 * (ASSUMED.personTotal - ASSUMED.personSensible));
    expect(r.total).toBeCloseTo(r.sensible + r.latent);
    expect(r.missing.length).toBeGreaterThan(3);
    expect(r.assumptions.some((a) => a.text.includes("Speicherwirkung"))).toBe(true);
  });
  test("Sonnenschutz senkt die Sonnenlast um F_C", () => {
    const a = calculate(base());
    const b = base(); b.shading = "ja"; b.shadingType = "aussen-lamellen";
    const rb = calculate(b);
    const sa = a.lines.find((l) => l.label.startsWith("Sonne"))!.watts;
    const sb = rb.lines.find((l) => l.label.startsWith("Sonne"))!.watts;
    expect(sb / sa).toBeCloseTo(0.25, 5);
  });
  test("Ost + West: Spitze kleiner als Summe der Einzelmaxima", () => {
    const i = base(); i.exterior = ["O", "W"];
    i.windows = [{ id: "o", orientation: "O", count: 1, width: 2, height: 1.5 }, { id: "w", orientation: "W", count: 1, width: 2, height: 1.5 }];
    const both = calculate(i).lines.filter((l) => l.label.startsWith("Sonne")).reduce((s, l) => s + l.watts, 0);
    const onlyO = calculate({ ...i, windows: [i.windows[0]] }).lines.find((l) => l.label.startsWith("Sonne"))!.watts;
    expect(both).toBeLessThan(2 * onlyO);
  });
  test("Bauteile, Geräte, Lüftung und Zuschlag", () => {
    const i = base();
    i.components = [{ id: "w", kind: "aussenwand", orientation: "S", area: 10, u: 0.3, adjacentTemp: null, adjacentState: "" }];
    i.devicesW = 300; i.lightingW = 100; i.outdoorAir = 50; i.tInside = 24; i.tOutside = 32; i.safetyPercent = 10;
    const r = calculate(i);
    expect(r.lines.find((l) => l.label.startsWith("Außenwand"))!.watts).toBeCloseTo(0.3 * 10 * 8);
    expect(r.lines.find((l) => l.label.startsWith("Außenluft"))!.watts).toBeCloseTo(0.34 * 50 * 8);
    expect(r.required_kw).toBeCloseTo((r.total * 1.1) / 1000);
    expect(r.quality.score).toBeGreaterThan(calculate(base()).quality.score);
  });
  test("Bauteil ohne U-Wert wird nicht erfunden", () => {
    const i = base();
    i.components = [{ id: "w", kind: "aussenwand", orientation: "S", area: 10, u: null, adjacentTemp: null, adjacentState: "" }];
    const r = calculate(i);
    expect(r.lines.some((l) => l.label.startsWith("Außenwand"))).toBe(false);
    expect(r.warnings.some((w) => w.includes("U-Wert fehlt"))).toBe(true);
  });
  test("Hinweis behauptet keine Normkonformität", () => {
    expect(DISCLAIMER).toMatch(/nicht nach VDI 2078 geprüft/);
  });
});

test("Speichern und Laden", () => {
  const i = base(); i.roomName = "Büro"; i.devicesW = 0;
  const r = calculate(i);
  const { input, hadResult } = parseCooling(serializeCooling(i, r));
  expect(hadResult).toBe(true);
  expect(input.roomName).toBe("Büro");
  expect(input.devicesW).toBe(0);
  expect(input.lightingW).toBeNull();
  expect(calculate(input).total).toBeCloseTo(r.total);
  expect(() => parseCooling("{}")).toThrow();
});
