import { describe, expect, it } from "vitest";
import { wayTo } from "../src/aufmass/hold";
import { EMPTY, FAULT, FURNISHED, walk } from "./aufmassGang";

describe("Festhalten an Bezugspunkten im Kamerabild", () => {
  // Zwei Runden durch den Raum: Drehsensor, Neigung, Blickwinkel, Zeitversatz und Standort haben Fehler wie am echten Handy
  for (const [name, room, seed] of [["möblierter Raum", FURNISHED, 5], ["fast leerer Raum", EMPTY, 15]] as const) it(`${name}: Ecken liegen beim Wiederkommen auf den echten Ecken`, () => {
    const old = walk(room, FAULT, false, seed, 40, 8), now = walk(room, FAULT, true, seed, 40, 8);
    expect(Math.min(...old.miss)).toBeGreaterThan(4);
    expect(Math.max(...now.miss)).toBeLessThan(1); expect(Math.max(...now.skew.map(Math.abs))).toBeLessThan(1.5);
    // nebenbei bestimmt: Blickwinkel, Zeitversatz und Fehler des Drehsensors
    expect(Math.abs(now.hold.fov - FAULT.fov)).toBeLessThan(3.5); expect(Math.abs(now.hold.lag - FAULT.lag)).toBeLessThan(0.03); expect(Math.abs(now.hold.gain - FAULT.gain)).toBeLessThan(0.012);
  }, 60_000);
  it("ordnet eine Ecke kurz vor der Startrichtung dem Anfang oder dem Ende der Runde zu", () => {
    expect(wayTo(340, -1, 365)).toBe(340); expect(wayTo(340, -22, 365)).toBe(-20); expect(wayTo(355, 0, 365)).toBe(-5);
    // andersherum gedreht
    expect(wayTo(20, -365, 1)).toBe(-340); expect(wayTo(5, -365, 1)).toBe(5); expect(wayTo(90, 0, 365)).toBe(90);
  });
});
